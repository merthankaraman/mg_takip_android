import type { Sample } from './types';

/**
 * Trips are derived from the stored polls: a trip starts at the first sample
 * that reports the car switched on, and ends at the first sample that reports
 * it off again.
 *
 * Remote climate starts the car without moving it, so "switched on" alone is
 * not enough. A session is only a trip when the odometer or the
 * mileage-since-charge counter grew; stationary sessions are returned as idle
 * / climate runs instead.
 *
 * Distance comes from the odometer difference between those two samples, so it
 * does not depend on the polling interval; duration and SOC are read at the
 * same two points. The real switch-on moment is somewhere between the previous
 * poll and the first "on" sample, hence the "yaklaşık" note in the UI.
 *
 * SAIC's REST API has no trip-history endpoint (only `currentJourneyId` /
 * `currentJourneyDistance` for the trip in progress), so this local
 * reconstruction is the only option — same approach as mg-saic-ha.
 */
export interface TripSession {
  startTs: number;
  /** null while the trip is still in progress. */
  endTs: number | null;
  /** Timestamp of the last sample that still reported the car as on. */
  lastTs: number;
  startOdometerKm: number | null;
  endOdometerKm: number | null;
  distanceKm: number | null;
  startMileageKm: number | null;
  endMileageKm: number | null;
  startSoc: number | null;
  endSoc: number | null;
  socUsed: number | null;
  /** Climate was on at some point during the run. */
  climate: boolean;
  startCabinC: number | null;
  endCabinC: number | null;
  /** Highest GPS speed the car reported during the run (km/h). */
  maxSpeedKmh: number | null;
  /** Distance the car itself reported for its current journey (km). */
  maxJourneyDistanceKm: number | null;
  /** Energy counters at both ends (kWh since last charge). */
  startEnergyKwh: number | null;
  endEnergyKwh: number | null;
  energyUsedKwh: number | null;
  /** kWh per 100 km derived from the energy/mileage counter difference. */
  consumptionKwhPer100: number | null;
  /** SAIC journey id seen during the run, when available. */
  journeyId: number | null;
  /** Any car-reported journey/speed value was seen in this run. */
  carSignals: boolean;
  /** The car actually moved; false for remote-climate / accessory runs. */
  moved: boolean;
  samples: number;
}

/** A switched-on period where the car never moved (remote climate, idle). */
export interface IdleSession {
  startTs: number;
  endTs: number | null;
  lastTs: number;
  climate: boolean;
  startCabinC: number | null;
  endCabinC: number | null;
  socUsed: number | null;
  samples: number;
}

const MAX_PLAUSIBLE_KM = 800;

export function isDrivingSample(sample: Sample): boolean {
  // Plugging in ends the drive even if the car still reports power mode > 0
  // while it charges; otherwise the charge session keeps extending the trip
  // and its "end SOC" climbs with the battery.
  if (sample.charging === 1) return false;
  return sample.engineOn === 1 || (sample.powerMode ?? 0) > 0;
}

function distanceOf(start: number | null, end: number | null): number | null {
  if (start === null || end === null) return null;
  const delta = end - start;
  if (!Number.isFinite(delta) || delta < 0 || delta > MAX_PLAUSIBLE_KM) return null;
  return Math.round(delta * 10) / 10;
}

function counterDelta(start: number | null, end: number | null): number | null {
  if (start === null || end === null) return null;
  const delta = end - start;
  if (!Number.isFinite(delta) || delta < 0) return null;
  return delta;
}

function movedBetween(session: TripSession): boolean {
  // The car's own signals first: currentJourneyDistance/speed come from the
  // live status, so they say directly whether it was driven.
  if ((session.maxSpeedKmh ?? 0) > 0) return true;
  if ((session.maxJourneyDistanceKm ?? 0) > 0) return true;
  if (session.carSignals) return false;

  // Legacy rows (cached copies and old data) do not carry those fields; fall
  // back to the odometer counters so real trips are not lost.
  const odo = counterDelta(session.startOdometerKm, session.endOdometerKm);
  const mileage = counterDelta(session.startMileageKm, session.endMileageKm);
  if (odo !== null && odo > 0) return true;
  if (mileage !== null && mileage > 0) return true;
  // No movement evidence at all: keep the run rather than hiding data.
  return odo === null && mileage === null;
}

function finish(session: TripSession): void {
  const odo = distanceOf(session.startOdometerKm, session.endOdometerKm);
  const journey = session.maxJourneyDistanceKm;
  session.distanceKm =
    odo !== null && odo > 0 ? odo : journey !== null && journey > 0 ? journey : odo;
  session.socUsed =
    session.startSoc !== null && session.endSoc !== null
      ? Math.round((session.startSoc - session.endSoc) * 10) / 10
      : null;
  const energy = counterDelta(session.startEnergyKwh, session.endEnergyKwh);
  session.energyUsedKwh =
    energy !== null && energy > 0 ? Math.round(energy * 100) / 100 : null;
  session.consumptionKwhPer100 =
    session.energyUsedKwh !== null && session.distanceKm !== null && session.distanceKm >= 1
      ? (() => {
          const value = (session.energyUsedKwh / session.distanceKm) * 100;
          return value >= 1 && value <= 60 ? Math.round(value * 10) / 10 : null;
        })()
      : null;
  session.moved = movedBetween(session);
}

function finalize(session: TripSession, ts: number, odometer: number | null, soc: number | null) {
  session.endTs = ts;
  session.endOdometerKm = odometer ?? session.endOdometerKm;
  session.endSoc = soc ?? session.endSoc;
  finish(session);
}

/** A notified start can precede the confirming live sample by a few minutes. */
const START_HINT_WINDOW_MS = 15 * 60_000;

function applyStartHints(sessions: TripSession[], hints?: number[]): void {
  if (!hints || hints.length === 0) return;
  const sortedHints = hints
    .filter((value) => typeof value === 'number' && Number.isFinite(value))
    .sort((a, b) => a - b);
  let cursor = 0;
  for (const session of sessions) {
    while (
      cursor < sortedHints.length &&
      sortedHints[cursor] < session.startTs - START_HINT_WINDOW_MS
    ) {
      cursor += 1;
    }
    if (cursor < sortedHints.length && sortedHints[cursor] <= session.startTs) {
      session.startTs = sortedHints[cursor];
      cursor += 1;
    }
  }
}

function collectSessions(samples: Sample[], startHints?: number[]): TripSession[] {
  const sorted = [...samples].sort((a, b) => a.ts - b.ts);
  const sessions: TripSession[] = [];
  let current: TripSession | null = null;

  for (const sample of sorted) {
    if (isDrivingSample(sample)) {
      if (!current) {
        current = {
          startTs: sample.ts,
          endTs: null,
          lastTs: sample.ts,
          startOdometerKm: sample.odometerKm,
          endOdometerKm: sample.odometerKm,
          distanceKm: null,
          startMileageKm: sample.mileageSinceChargeKm,
          endMileageKm: sample.mileageSinceChargeKm,
          startSoc: sample.soc,
          endSoc: sample.soc,
          socUsed: null,
          climate: sample.climateOn === 1,
          startCabinC: sample.intTempC,
          endCabinC: sample.intTempC,
          maxSpeedKmh: sample.speedKmh,
          maxJourneyDistanceKm: sample.journeyDistanceKm,
          startEnergyKwh: sample.energySinceChargeKwh,
          endEnergyKwh: sample.energySinceChargeKwh,
          energyUsedKwh: null,
          consumptionKwhPer100: null,
          journeyId: sample.journeyId,
          carSignals:
            sample.speedKmh !== null ||
            sample.journeyDistanceKm !== null ||
            sample.journeyId !== null,
          moved: false,
          samples: 0,
        };
      }
      current.samples += 1;
      current.lastTs = sample.ts;
      if (sample.odometerKm !== null) current.endOdometerKm = sample.odometerKm;
      if (sample.soc !== null) current.endSoc = sample.soc;
      if (sample.mileageSinceChargeKm !== null) {
        current.endMileageKm = sample.mileageSinceChargeKm;
      }
      if (sample.energySinceChargeKwh !== null) {
        current.endEnergyKwh = sample.energySinceChargeKwh;
      }
      if (sample.climateOn === 1) current.climate = true;
      if (sample.intTempC !== null) current.endCabinC = sample.intTempC;
      if (sample.speedKmh !== null) {
        current.maxSpeedKmh = Math.max(current.maxSpeedKmh ?? 0, sample.speedKmh);
        current.carSignals = true;
      }
      if (sample.journeyId !== null) {
        current.journeyId = sample.journeyId;
        current.carSignals = true;
      }
      if (sample.journeyDistanceKm !== null) {
        current.maxJourneyDistanceKm = Math.max(
          current.maxJourneyDistanceKm ?? 0,
          sample.journeyDistanceKm,
        );
        current.carSignals = true;
      }
    } else if (current) {
      // The car is off now: this sample is the closest reading to arrival, so
      // its counters close the trip accurately even if the polling gap is long.
      if (sample.mileageSinceChargeKm !== null) {
        current.endMileageKm = sample.mileageSinceChargeKm;
      }
      if (sample.energySinceChargeKwh !== null) {
        current.endEnergyKwh = sample.energySinceChargeKwh;
      }
      finalize(current, sample.ts, sample.odometerKm, sample.soc);
      sessions.push(current);
      current = null;
    }
  }

  if (current) {
    const open = current as TripSession;
    finish(open);
    sessions.push(open);
  }

  applyStartHints(sessions, startHints);
  return sessions;
}

/** Real trips: the car was on and moved. */
export function buildTrips(samples: Sample[], startHints?: number[]): TripSession[] {
  return collectSessions(samples, startHints).filter((session) => session.moved);
}

/** All switched-on periods, moved or not (used by the run-time counter). */
export function allPowerSessions(samples: Sample[], startHints?: number[]): TripSession[] {
  return collectSessions(samples, startHints);
}

/** Stationary switched-on periods: remote climate or accessory idle. */
export function buildIdleSessions(samples: Sample[], startHints?: number[]): IdleSession[] {
  const powerSessions = collectSessions(samples, startHints);
  const idle: IdleSession[] = powerSessions
    .filter((session) => !session.moved)
    .map((session) => ({
      startTs: session.startTs,
      endTs: session.endTs,
      lastTs: session.lastTs,
      climate: session.climate,
      startCabinC: session.startCabinC,
      endCabinC: session.endCabinC,
      socUsed: session.socUsed,
      samples: session.samples,
    }));

  // Climate can run with the car reporting itself off; add those runs unless
  // another power session already covers them (climate while driving/idling).
  for (const run of climateRuns(samples)) {
    const overlaps = powerSessions.find((session) => {
      const end = session.endTs ?? Number.POSITIVE_INFINITY;
      return run.startTs <= end && (run.endTs ?? Number.POSITIVE_INFINITY) >= session.startTs;
    });
    if (overlaps) {
      if (!overlaps.moved) {
        const target = idle.find((item) => item.startTs === overlaps.startTs);
        if (target) target.climate = true;
      }
      continue;
    }
    idle.push(run);
  }

  return idle.sort((a, b) => a.startTs - b.startTs);
}

function climateRuns(samples: Sample[]): IdleSession[] {
  interface ClimateRun extends IdleSession {
    startSoc: number | null;
    endSoc: number | null;
  }
  const sorted = [...samples].sort((a, b) => a.ts - b.ts);
  const runs: ClimateRun[] = [];
  let current: ClimateRun | null = null;

  for (const sample of sorted) {
    if (sample.climateOn === 1) {
      if (!current) {
        current = {
          startTs: sample.ts,
          endTs: null,
          lastTs: sample.ts,
          climate: true,
          startCabinC: sample.intTempC,
          endCabinC: sample.intTempC,
          socUsed: null,
          samples: 0,
          startSoc: sample.soc,
          endSoc: sample.soc,
        };
      }
      current.samples += 1;
      current.lastTs = sample.ts;
      if (sample.intTempC !== null) current.endCabinC = sample.intTempC;
      if (sample.soc !== null) current.endSoc = sample.soc;
    } else if (current) {
      current.endTs = sample.ts;
      current.socUsed =
        current.startSoc !== null && current.endSoc !== null
          ? Math.round((current.startSoc - current.endSoc) * 10) / 10
          : null;
      runs.push(current);
      current = null;
    }
  }

  if (current) {
    current.socUsed =
      current.startSoc !== null && current.endSoc !== null
        ? Math.round((current.startSoc - current.endSoc) * 10) / 10
        : null;
    runs.push(current);
  }

  return runs;
}

export interface TripSummary {
  trips: number;
  completed: number;
  distanceKm: number;
  hours: number;
  avgStartSoc: number | null;
  avgEndSoc: number | null;
  /** Weighted average consumption over completed trips (kWh/100 km). */
  avgConsumptionKwhPer100: number | null;
}

export function summarizeTrips(trips: TripSession[]): TripSummary {
  const completed = trips.filter((trip) => trip.endTs !== null);
  const distanceKm = completed.reduce((total, trip) => total + (trip.distanceKm ?? 0), 0);
  const hours = completed.reduce(
    (total, trip) => total + ((trip.endTs ?? trip.startTs) - trip.startTs) / 3.6e6,
    0,
  );
  const starts = trips
    .map((trip) => trip.startSoc)
    .filter((value): value is number => value !== null);
  const ends = completed
    .map((trip) => trip.endSoc)
    .filter((value): value is number => value !== null);
  const energyKm = completed.reduce(
    (total, trip) =>
      trip.consumptionKwhPer100 !== null && trip.distanceKm !== null
        ? { kwh: total.kwh + (trip.consumptionKwhPer100 * trip.distanceKm) / 100, km: total.km + trip.distanceKm }
        : total,
    { kwh: 0, km: 0 },
  );
  return {
    trips: trips.length,
    completed: completed.length,
    distanceKm: Math.round(distanceKm * 10) / 10,
    hours: Math.round(hours * 10) / 10,
    avgStartSoc: starts.length
      ? Math.round((starts.reduce((a, b) => a + b, 0) / starts.length) * 10) / 10
      : null,
    avgEndSoc: ends.length
      ? Math.round((ends.reduce((a, b) => a + b, 0) / ends.length) * 10) / 10
      : null,
    avgConsumptionKwhPer100:
      energyKm.km > 0
        ? Math.round((energyKm.kwh / energyKm.km) * 100 * 10) / 10
        : null,
  };
}

export function tripDurationHours(trip: TripSession): number | null {
  if (trip.endTs === null) return null;
  return (trip.endTs - trip.startTs) / 3.6e6;
}

import type { Sample } from './types';

/**
 * Charging sessions are derived from the stored samples: a session starts at
 * the first poll that reports `charging = 1` and ends at the first poll that
 * reports it stopped.
 *
 * Only measured values are kept — start/end SOC, peak power, times. Energy in
 * kWh is deliberately NOT calculated: with a 5–30 minute sampling interval the
 * integration of power would be a guess presented as a fact.
 */
export type ChargeKind = 'AC' | 'DC';

/** AC/DC from the car's own bmsChrgSts code (1/3 = AC, 10/11/12 = DC). */
export function chargeKindFromCode(code: number | null | undefined): ChargeKind | null {
  if (code === 1 || code === 3) return 'AC';
  if (code === 10 || code === 11 || code === 12) return 'DC';
  return null;
}

export interface ChargeSession {
  startTs: number;
  /** Timestamp of the last poll that still reported charging. */
  lastTs: number;
  /** null while the car is still charging. */
  endTs: number | null;
  startSoc: number | null;
  endSoc: number | null;
  targetSoc: number | null;
  peakKw: number | null;
  acDc: ChargeKind | null;
  samples: number;
}

export function buildChargeSessions(samples: Sample[]): ChargeSession[] {
  const sorted = [...samples].sort((a, b) => a.ts - b.ts);
  const sessions: ChargeSession[] = [];
  let current: ChargeSession | null = null;
  let acCount = 0;
  let dcCount = 0;

  const close = (ts: number, soc: number | null) => {
    if (!current) return;
    current.endTs = ts;
    if (soc !== null) current.endSoc = soc;
    current.acDc = dcCount > acCount ? 'DC' : acCount > 0 ? 'AC' : null;
    sessions.push(current);
    current = null;
    acCount = 0;
    dcCount = 0;
  };

  for (const sample of sorted) {
    if (sample.charging === 1) {
      if (!current) {
        current = {
          startTs: sample.ts,
          lastTs: sample.ts,
          endTs: null,
          startSoc: sample.soc,
          endSoc: sample.soc,
          targetSoc: sample.targetSoc,
          peakKw: sample.chargingPowerKw,
          acDc: null,
          samples: 0,
        };
      }
      current.samples += 1;
      current.lastTs = sample.ts;
      if (sample.soc !== null) current.endSoc = sample.soc;
      if (sample.targetSoc !== null) current.targetSoc = sample.targetSoc;
      if (sample.chargingPowerKw !== null) {
        current.peakKw = Math.max(current.peakKw ?? 0, sample.chargingPowerKw);
      }
      const kind = chargeKindFromCode(sample.chargeCode);
      if (kind === 'AC') acCount += 1;
      if (kind === 'DC') dcCount += 1;
    } else if (current) {
      // The stop poll is the closest reading to the end of the session.
      close(sample.ts, sample.soc);
    }
  }

  if (current) {
    const session = current as ChargeSession;
    session.acDc = dcCount > acCount ? 'DC' : acCount > 0 ? 'AC' : null;
    sessions.push(session);
  }
  // A completed charge that lasted under half a minute displays as "0 dk";
  // those transient charging flags are noise, not real sessions.
  return sessions.filter(
    (session) =>
      session.endTs === null ||
      Math.round((session.endTs - session.startTs) / 60_000) > 0,
  );
}

export interface ChargeSummary {
  sessions: number;
  completed: number;
  totalHours: number;
  avgStartSoc: number | null;
  avgEndSoc: number | null;
  maxKw: number | null;
}

export function summarizeSessions(sessions: ChargeSession[]): ChargeSummary {
  const completed = sessions.filter((session) => session.endTs !== null);
  const totalHours = completed.reduce(
    (total, session) => total + ((session.endTs ?? session.startTs) - session.startTs) / 3.6e6,
    0,
  );
  const starts = completed.map((session) => session.startSoc).filter((value): value is number => value !== null);
  const ends = completed.map((session) => session.endSoc).filter((value): value is number => value !== null);
  const peaks = sessions.map((session) => session.peakKw).filter((value): value is number => value !== null);
  return {
    sessions: sessions.length,
    completed: completed.length,
    totalHours: Math.round(totalHours * 10) / 10,
    avgStartSoc: starts.length ? Math.round((starts.reduce((a, b) => a + b, 0) / starts.length) * 10) / 10 : null,
    avgEndSoc: ends.length ? Math.round((ends.reduce((a, b) => a + b, 0) / ends.length) * 10) / 10 : null,
    maxKw: peaks.length ? Math.max(...peaks) : null,
  };
}

export function sessionDurationHours(session: ChargeSession): number | null {
  if (session.endTs === null) return null;
  return (session.endTs - session.startTs) / 3.6e6;
}


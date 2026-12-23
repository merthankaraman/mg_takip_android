import {
  applyCommandControlState,
  getAccount,
  getPollState,
  getSettings,
  isDemoVin,
  latestSample,
  listVehicles,
  metaGet,
  oldestSampleTs,
  recentPowerTransitions,
  samplesBetween,
  samplesForMetrics,
} from '../local/repo';
import { buildChargeSessions, summarizeSessions, type ChargeSession } from './charging';
import { allPowerSessions, buildIdleSessions, buildTrips, isDrivingSample, summarizeTrips, type TripSession } from './trips';
import { metricColumns, metricValueFromRow, METRIC_BY_KEY, type MetricKey } from './metrics';
import type { PollState, Sample, VehicleRow } from './types';

export type RangeKey = '24h' | '7d' | '30d' | '90d' | '365d' | 'all';

export const RANGES: { key: RangeKey; label: string; days: number }[] = [
  { key: '24h', label: '24 saat', days: 1 },
  { key: '7d', label: '7 gün', days: 7 },
  { key: '30d', label: '30 gün', days: 30 },
  { key: '90d', label: '90 gün', days: 90 },
  { key: '365d', label: '365 gün', days: 365 },
  { key: 'all', label: 'Tümü', days: 0 },
];

const DAY_MS = 86_400_000;

/** SAIC "vehicle started" notification timestamps used to sharpen trip starts. */
function startHintsFor(userId: string, vin: string): number[] {
  const raw = metaGet<unknown>(`startHints.${userId}.${vin}`, null);
  if (!Array.isArray(raw)) return [];
  return raw.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
}

/** True when the car ever reported a fuel level (PHEV/ICE, not a pure EV). */
export function hasFuelData(userId: string, vin: string): boolean {
  return samplesBetween(userId, vin, 0, Date.now() + 86_400_000).some(
    (sample) => sample.fuelPct !== null,
  );
}

export function normalizeRange(value: string | undefined): RangeKey {
  return RANGES.some((range) => range.key === value) ? (value as RangeKey) : '365d';
}

export function rangeStart(userId: string, key: RangeKey, vin?: string | null): number {
  if (key === 'all') {
    // The caller passes vin to keep this cheap; without one we use the oldest row.
    return vin ? 0 : oldestSampleTs(userId) ?? Date.now() - 365 * DAY_MS;
  }
  const days = RANGES.find((range) => range.key === key)?.days ?? 7;
  return Date.now() - days * DAY_MS;
}

export function samplesForRange(userId: string, vin: string, key: RangeKey): Sample[] {
  const from = rangeStart(userId, key, vin);
  return samplesBetween(userId, vin, key === 'all' ? 0 : from, Date.now());
}

export interface Bounds {
  from: number;
  to: number;
}

/** Parses `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm` query values into local bounds. */
export function parseBounds(from?: string, to?: string): Bounds | null {
  const parse = (value: string | undefined, end: boolean): number | null => {
    if (!value) return null;
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    const withTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value);
    if (!dateOnly && !withTime) return null;
    const [datePart, timePart] = value.split('T');
    const [year, month, day] = datePart.split('-').map(Number);
    let hours = 0;
    let minutes = 0;
    if (withTime) {
      [hours, minutes] = timePart.split(':').map(Number);
      if (hours > 23 || minutes > 59) return null;
    }
    const date = dateOnly
      ? new Date(year, month - 1, day, end ? 23 : 0, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0)
      : new Date(year, month - 1, day, hours, minutes, 0, 0);
    return Number.isNaN(date.getTime()) ? null : date.getTime();
  };
  const start = parse(from, false);
  const end = parse(to, true);
  if (start === null || end === null || start >= end) return null;
  return { from: start, to: end };
}

/** `YYYY-MM-DDTHH:mm` in local time, for `<input type="datetime-local">`. */
export function isoDateTime(ts: number): string {
  const date = new Date(ts);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function isoDay(ts: number): string {
  const date = new Date(ts);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export interface Context {
  account: ReturnType<typeof getAccount> | null;
  vehicles: VehicleRow[];
  vehicle: VehicleRow | null;
  sample: Sample | null;
  state: PollState | null;
}

export function visibleVehicles(userId: string): VehicleRow[] {
  const demo = getSettings(userId).demo;
  return listVehicles(userId).filter((vehicle) =>
    demo ? isDemoVin(vehicle.vin) : !isDemoVin(vehicle.vin),
  );
}

const TEMP_FRESH_MS = 60 * 60_000;

function latestFreshTemp(
  userId: string,
  vin: string,
  column: 'int_temp_c' | 'ext_temp_c',
  fromTs: number,
  now: number,
): number | null {
  const samples = samplesBetween(userId, vin, fromTs, now);
  for (let index = samples.length - 1; index >= 0; index -= 1) {
    const sample = samples[index];
    const statusMs =
      sample.statusTs === null
        ? sample.ts
        : sample.statusTs > 1e12
          ? sample.statusTs
          : sample.statusTs * 1000;
    if (statusMs < fromTs) continue;
    const value = column === 'int_temp_c' ? sample.intTempC : sample.extTempC;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return null;
}

function sampleDataTs(sample: Sample): number {
  if (sample.statusTs === null || !Number.isFinite(sample.statusTs)) return sample.ts;
  return sample.statusTs > 1e12 ? sample.statusTs : sample.statusTs * 1000;
}

/**
 * A cached status frame can occasionally drop or corrupt cabin/outside
 * temperature. Fall back to the newest valid reading within the last hour;
 * older values are deliberately hidden instead of shown as current.
 */
function applyFreshTemperatureFallback(
  userId: string,
  vin: string,
  sample: Sample,
): Sample {
  const now = Date.now();
  const cutoff = now - TEMP_FRESH_MS;
  const sampleIsFresh = sample.ts >= cutoff && sampleDataTs(sample) >= cutoff;
  let intTempC = sampleIsFresh ? sample.intTempC : null;
  let extTempC = sampleIsFresh ? sample.extTempC : null;
  if (intTempC === null) intTempC = latestFreshTemp(userId, vin, 'int_temp_c', cutoff, now);
  if (extTempC === null) extTempC = latestFreshTemp(userId, vin, 'ext_temp_c', cutoff, now);
  if (intTempC === sample.intTempC && extTempC === sample.extTempC) return sample;
  return { ...sample, intTempC, extTempC };
}

export function getContext(userId: string, vin?: string | null): Context {
  const account = getAccount(userId);
  const vehicles = visibleVehicles(userId);
  const vehicle = vehicles.find((item) => item.vin === vin) ?? vehicles[0] ?? null;
  const latest = vehicle ? latestSample(userId, vehicle.vin) : null;
  const sample =
    vehicle && latest
      ? applyFreshTemperatureFallback(
          userId,
          vehicle.vin,
          applyCommandControlState(userId, vehicle.vin, latest),
        )
      : latest;
  return {
    account,
    vehicles,
    vehicle,
    sample,
    state: vehicle ? getPollState(userId, vehicle.vin) : null,
  };
}

export function chargingView(
  userId: string,
  range: RangeKey,
  vin?: string | null,
  bounds?: Bounds | null,
) {
  const { vehicle } = getContext(userId, vin);
  if (!vehicle) return null;
  const from = bounds?.from ?? (range === 'all' ? 0 : rangeStart(userId, range, vehicle.vin));
  const to = bounds?.to ?? Date.now();
  const samples = samplesBetween(userId, vehicle.vin, from, to);
  const sessions = buildChargeSessions(samples).reverse();
  const summary = summarizeSessions(sessions);
  const chartSession: ChargeSession | null = sessions[0] ?? null;
  const chartSamples = chartSession
    ? samples.filter(
        (sample) =>
          sample.ts >= chartSession.startTs &&
          (chartSession.endTs === null || sample.ts <= chartSession.endTs),
      )
    : [];
  return { sessions, summary, chartSession, chartSamples };
}

export function drivingView(
  userId: string,
  range: RangeKey,
  vin?: string | null,
  bounds?: Bounds | null,
) {
  const { vehicle } = getContext(userId, vin);
  if (!vehicle) return null;
  const from = bounds?.from ?? (range === 'all' ? 0 : rangeStart(userId, range, vehicle.vin));
  const to = bounds?.to ?? Date.now();
  const samples = samplesBetween(userId, vehicle.vin, from, to);
  const startHints = startHintsFor(userId, vehicle.vin);
  const trips = buildTrips(samples, startHints).reverse();
  return {
    trips,
    summary: summarizeTrips(trips),
    idle: buildIdleSessions(samples, startHints).reverse(),
  };
}

export interface DayBalance {
  ts: number;
  driveMin: number;
  idleMin: number;
  /** Driving share of the switched-on time, percent. */
  ratio: number | null;
}

/** Daily driving vs climate/idle time, derived from the same sessions. */
export function balanceView(
  userId: string,
  range: RangeKey,
  vin?: string | null,
  bounds?: Bounds | null,
) {
  const { vehicle } = getContext(userId, vin);
  if (!vehicle) return null;
  const samples = bounds
    ? samplesBetween(userId, vehicle.vin, bounds.from, bounds.to)
    : samplesForRange(userId, vehicle.vin, range);
  const now = Math.min(Date.now(), bounds?.to ?? Number.POSITIVE_INFINITY);
  const buckets = new Map<number, { drive: number; idle: number }>();

  const add = (start: number, end: number, key: 'drive' | 'idle') => {
    let cursor = start;
    const stop = Math.min(end, now);
    while (cursor < stop) {
      const day = new Date(cursor);
      day.setHours(0, 0, 0, 0);
      const dayStart = day.getTime();
      const next = new Date(dayStart);
      next.setDate(next.getDate() + 1);
      const sliceEnd = Math.min(stop, next.getTime());
      if (sliceEnd <= cursor) break;
      const bucket = buckets.get(dayStart) ?? { drive: 0, idle: 0 };
      bucket[key] += (sliceEnd - cursor) / 60_000;
      buckets.set(dayStart, bucket);
      cursor = sliceEnd;
    }
  };

  const startHints = startHintsFor(userId, vehicle.vin);
  for (const trip of buildTrips(samples, startHints)) add(trip.startTs, trip.endTs ?? now, 'drive');
  for (const item of buildIdleSessions(samples, startHints)) {
    add(item.startTs, item.endTs ?? now, 'idle');
  }

  const days: DayBalance[] = [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([ts, bucket]) => {
      const driveMin = Math.round(bucket.drive * 10) / 10;
      const idleMin = Math.round(bucket.idle * 10) / 10;
      const total = driveMin + idleMin;
      return {
        ts,
        driveMin,
        idleMin,
        ratio: total > 0 ? Math.round((driveMin / total) * 1000) / 10 : null,
      };
    });

  return {
    days,
    drivePoints: days.map((day) => ({ ts: day.ts, value: day.driveMin })),
    idlePoints: days.map((day) => ({ ts: day.ts, value: day.idleMin })),
    ratioPoints: days
      .filter((day): day is DayBalance & { ratio: number } => day.ratio !== null)
      .map((day) => ({ ts: day.ts, value: day.ratio })),
    totalDriveMin: Math.round(days.reduce((sum, day) => sum + day.driveMin, 0)),
    totalIdleMin: Math.round(days.reduce((sum, day) => sum + day.idleMin, 0)),
  };
}

export interface PowerInfo {
  /** The car is on in the latest sample. */
  powered: boolean;
  lastOnTs: number | null;
  lastOffTs: number | null;
  /** Last completed run, or the run in progress so far. */
  lastRunMinutes: number | null;
  /** Time spent switched on since local midnight, clipped to now. */
  todayMinutes: number;
}

/**
 * "Çalıştırma saati": SAIC does not expose an hour meter, so the run times are
 * reconstructed from the on/off transitions the poller already records.
 */
export function powerInfo(userId: string, vin: string, now = Date.now()): PowerInfo | null {
  const latest = latestSample(userId, vin);
  if (!latest) return null;

  const powered = isDrivingSample(latest);
  const transitions = recentPowerTransitions(userId, vin, 8);
  const lastOnTs = transitions.find((item) => item.on)?.ts ?? null;
  const lastOffTs = transitions.find((item) => !item.on)?.ts ?? null;

  let lastRunMinutes: number | null = null;
  if (powered && lastOnTs !== null) {
    lastRunMinutes = Math.max(0, (now - lastOnTs) / 60_000);
  } else if (lastOnTs !== null && lastOffTs !== null && lastOffTs > lastOnTs) {
    lastRunMinutes = (lastOffTs - lastOnTs) / 60_000;
  }

  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const dayStart = midnight.getTime();
  // Start a little before midnight so a run that began yesterday still counts
  // for the part that falls inside today.
  const samples = samplesBetween(userId, vin, dayStart - 12 * 3_600_000, now);
  const startHints = startHintsFor(userId, vin);
  let todayMinutes = 0;
  for (const trip of allPowerSessions(samples, startHints)) {
    const start = Math.max(trip.startTs, dayStart);
    const end = trip.endTs ?? now;
    if (end > start) todayMinutes += (end - start) / 60_000;
  }

  return { powered, lastOnTs, lastOffTs, lastRunMinutes, todayMinutes };
}

export interface ChartPoint {
  ts: number;
  value: number;
}

export interface ChartView {
  metric: (typeof METRIC_BY_KEY)[MetricKey];
  points: ChartPoint[];
  rawCount: number;
  min: number | null;
  max: number | null;
  avg: number | null;
  from: number | null;
  to: number | null;
}

function buildView(metric: MetricKey, rows: Record<string, unknown>[]): ChartView {
  const points: ChartPoint[] = [];
  for (const row of rows) {
    const value = metricValueFromRow(metric, row);
    if (value !== null) points.push({ ts: Number(row.ts), value });
  }
  const downsampled = downsample(points, 700);
  const values = downsampled.map((point) => point.value);
  const first = rows[0]?.ts;
  const last = rows[rows.length - 1]?.ts;
  return {
    metric: METRIC_BY_KEY[metric],
    points: downsampled,
    rawCount: points.length,
    min: values.length ? Math.min(...values) : null,
    max: values.length ? Math.max(...values) : null,
    avg: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
    from: typeof first === 'number' ? first : null,
    to: typeof last === 'number' ? last : null,
  };
}

/**
 * Builds several chart views from ONE projected query: the columns are read
 * once, shared by every selected metric.
 */
export function chartViews(
  userId: string,
  metrics: MetricKey[],
  range: RangeKey,
  vin?: string | null,
  bounds?: Bounds | null,
): ChartView[] {
  const { vehicle } = getContext(userId, vin);
  if (!vehicle || metrics.length === 0) return [];

  const from = bounds ? bounds.from : range === 'all' ? 0 : rangeStart(userId, range, vin);
  const to = bounds ? bounds.to : Date.now();
  const columns = [...new Set(metrics.flatMap(metricColumns))];
  const rows = samplesForMetrics(userId, vehicle.vin, from, to, columns, 4000);

  return metrics.map((metric) => buildView(metric, rows));
}

export function chartView(
  userId: string,
  metric: MetricKey,
  range: RangeKey,
  vin?: string | null,
  bounds?: Bounds | null,
): ChartView | null {
  return chartViews(userId, [metric], range, vin, bounds)[0] ?? null;
}

export function downsample(points: ChartPoint[], limit: number): ChartPoint[] {
  if (points.length <= limit) return points;
  const step = Math.ceil(points.length / limit);
  const out: ChartPoint[] = [];
  for (let index = 0; index < points.length; index += step) out.push(points[index]);
  const last = points[points.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

/** Charge/trip payload for the phone API. */
export function sessionsForRange(userId: string, range: RangeKey, vin?: string | null) {
  const { vehicle } = getContext(userId, vin);
  if (!vehicle) return { charges: [] as ChargeSession[], trips: [] as TripSession[] };
  const from = range === 'all' ? 0 : rangeStart(userId, range, vehicle.vin);
  const samples = samplesBetween(userId, vehicle.vin, from, Date.now());
  const startHints = startHintsFor(userId, vehicle.vin);
  return {
    charges: buildChargeSessions(samples),
    trips: buildTrips(samples, startHints),
    idle: buildIdleSessions(samples, startHints),
  };
}

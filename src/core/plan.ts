import type { PollSettings, Sample } from './types';

export const MIN_INTERVAL_MIN = 5;
export const MIN_HOLIDAY_INTERVAL_MIN = 15;
export const MAX_INTERVAL_MIN = 24 * 60;
/** Cached status watches are lighter but still hit the API; never below 2 min. */
export const MIN_CACHE_WATCH_MIN = 2;
/** Poll cadence for a mode that the user disabled (state-change watchdog). */
export const WATCHDOG_MINUTES = 6 * 60;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function parseHHMM(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function inQuietHours(now: Date, start: string, end: string): boolean {
  const startMin = parseHHMM(start);
  const endMin = parseHHMM(end);
  if (startMin === null || endMin === null || startMin === endMin) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  if (startMin < endMin) return current >= startMin && current < endMin;
  return current >= startMin || current < endMin;
}

export function isChargingSample(sample: Sample | null): boolean {
  return sample?.charging === 1;
}

export function isPowered(sample: Sample | null): boolean {
  return !!sample && (sample.engineOn === 1 || (sample.powerMode ?? 0) > 0);
}

/** Active states keep polling through quiet hours so charge/drive history is not lost. */
export function isActiveForQuietHours(sample: Sample | null): boolean {
  return isChargingSample(sample) || isPowered(sample) || sample?.climateOn === 1;
}

export function intervalMinutes(settings: PollSettings, sample: Sample | null): number | null {
  // Climate on: the car is awake and the 12V battery is being charged by the
  // pack, so a live read every 5 minutes is safe and keeps the panel fresh.
  if (sample?.climateOn === 1) return MIN_INTERVAL_MIN;
  if (isChargingSample(sample)) {
    return settings.chargingOff ? null : clamp(settings.chargingMin, MIN_INTERVAL_MIN, MAX_INTERVAL_MIN);
  }
  if (isPowered(sample)) {
    return settings.poweredOff ? null : clamp(settings.poweredMin, MIN_INTERVAL_MIN, MAX_INTERVAL_MIN);
  }
  if (settings.holiday) {
    return clamp(settings.holidayMin, MIN_HOLIDAY_INTERVAL_MIN, MAX_INTERVAL_MIN);
  }
  return settings.idleOff ? null : clamp(settings.idleMin, MIN_INTERVAL_MIN, MAX_INTERVAL_MIN);
}

export function backoffMinutes(interval: number, failures: number): number {
  if (failures <= 0) return interval;
  return clamp(interval * Math.pow(2, Math.min(failures, 4)), interval, 180);
}

export function nextPollAt(now: number, interval: number, failures: number): number {
  const base = backoffMinutes(interval, failures);
  const jitter = base < 15 ? base : base * (0.97 + Math.random() * 0.06);
  return now + Math.round(jitter * 60_000);
}

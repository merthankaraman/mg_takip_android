import type { AutomationAction, QuickAction } from '@/lib/mobile-types';
import { COMMAND_LABELS, type CommandKind } from '../core/saic/commands';
import { normalizeVehicleColorHex, vehicleColorHex } from '@/lib/vehicle-color';
import { buildSample } from '../core/metrics';
import { metricColumns, metricValueFromRow, type MetricKey } from '../core/metrics';
import {
  getLocalState,
  getSamples,
  getVehicleImage as storeGetVehicleImage,
  latestSampleFor,
  metaGet as storeMetaGet,
  metaSet as storeMetaSet,
  notifyLocalStore,
  sampleCount,
  type LocalCommandJob,
  type LocalEvent,
  type LocalStoreState,
} from './store';
import type { PollSettings, PollState, Sample, VehicleRow } from '../core/types';
import { vehicleTrim, type VehicleTrim } from '../core/types';

export { metaGet, metaSet } from './store';

export function getSettings(_userId = 'local'): PollSettings {
  return getLocalState().settings;
}

export function getAccount(_userId = 'local') {
  const profile = getLocalState().profile;
  if (profile.ismart) {
    return {
      userId: profile.userId ?? 'local',
      username: profile.ismart.username,
      usernameIsEmail: profile.ismart.usernameIsEmail,
      phoneCountryCode: profile.ismart.phoneCountryCode,
      region: profile.ismart.region,
      status: profile.ismart.status,
      lastError: profile.ismart.lastError,
    };
  }
  if (profile.mode === 'server' && profile.userId) {
    return {
      userId: profile.userId,
      username: profile.email ?? '',
      usernameIsEmail: true,
      phoneCountryCode: null,
      region: 'TR',
      status: 'ok',
      lastError: null,
    };
  }
  return null;
}

export function listVehicles(_userId = 'local'): VehicleRow[] {
  return getLocalState().vehicles;
}

export function isDemoVin(vin: string): boolean {
  return /^DEMO/i.test(vin);
}

export function visibleVehicles(_userId = 'local'): VehicleRow[] {
  const demo = getSettings().demo;
  return listVehicles().filter((vehicle) =>
    vehicle.active === 1 && (demo ? isDemoVin(vehicle.vin) : !isDemoVin(vehicle.vin)),
  );
}

export function selectedVehicleVin(): string {
  const value = storeMetaGet<unknown>('selectedVin', '');
  return typeof value === 'string' ? value : '';
}

export function rememberSelectedVehicle(vin: string): void {
  if (!vin) return;
  if (selectedVehicleVin() === vin) return;
  storeMetaSet('selectedVin', vin);
}

/** Manual paint override stored locally per VIN; null means use iSmart colour. */
export function getVehicleColorOverride(vin: string): string | null {
  return normalizeVehicleColorHex(storeMetaGet<unknown>(`vehicleColor.${vin}`, null));
}

/** Effective paint hex for a vehicle, honouring the manual palette override. */
export function resolveVehicleColorHex(vin: string, colour?: string | null): string {
  return vehicleColorHex(getVehicleColorOverride(vin) ?? colour);
}

/** Optional user-uploaded photo shown on the home hero and home-screen widget. */
export function getVehicleImage(vin: string): string | null {
  return storeGetVehicleImage(vin);
}

export function latestSample(_userId: string, vin: string): Sample | null {
  return latestSampleFor(vin);
}

export function oldestSampleTs(_userId = 'local'): number | null {
  const samples = getSamplesForAll();
  if (samples.length === 0) return null;
  let oldest = samples[0].ts;
  for (const sample of samples) {
    if (sample.ts < oldest) oldest = sample.ts;
  }
  return oldest;
}

export { sampleCount };

function getSamplesForAll(): Sample[] {
  const state = getLocalState();
  const all: Sample[] = [];
  for (const vehicle of state.vehicles) all.push(...getSamples(vehicle.vin));
  // Local demo/old VINs may not be in vehicles anymore; include any loaded VIN buckets.
  const vins = new Set(state.vehicles.map((vehicle) => vehicle.vin));
  for (const vin of vins) {
    // already included
  }
  return all;
}

export function samplesBetween(
  _userId: string,
  vin: string,
  fromTs: number,
  toTs: number,
): Sample[] {
  const list = getSamples(vin);
  if (list.length === 0) return [];
  let low = 0;
  let high = list.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (list[mid].ts < fromTs) low = mid + 1;
    else high = mid;
  }
  const start = low;
  high = list.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (list[mid].ts <= toTs) low = mid + 1;
    else high = mid;
  }
  return list.slice(start, low);
}

const SNAKE_BY_FIELD: Record<string, string> = {
  chargeAcVoltageV: 'charge_ac_v',
  chargeAcCurrentA: 'charge_ac_a',
  chargeRequestedCurrentA: 'charge_req_a',
  chargingPowerKw: 'charging_power_kw',
  chargingVoltageV: 'charging_voltage_v',
  chargingCurrentA: 'charging_current_a',
  chargeCode: 'charge_code',
  chargeCurrentLimitA: 'charge_current_limit_a',
  chargeRemainingMin: 'charge_remaining_min',
  chargingDurationMin: 'charging_duration_min',
  mileageSinceChargeKm: 'mileage_since_charge_km',
  energySinceChargeKwh: 'energy_since_charge_kwh',
  batteryCapacityKwh: 'battery_capacity_kwh',
};

function snakeColumn(field: string): string {
  return SNAKE_BY_FIELD[field] ?? field.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
}

export function samplesForMetrics(
  _userId: string,
  vin: string,
  fromTs: number,
  toTs: number,
  columns: string[],
  maxRows = 4000,
): Record<string, unknown>[] {
  const samples = samplesBetween('local', vin, fromTs, toTs);
  if (samples.length === 0) return [];
  const stride = Math.max(1, Math.ceil(samples.length / maxRows));
  const rows: Record<string, unknown>[] = [];
  for (let i = 0; i < samples.length; i += stride) {
    const sample = samples[i];
    const row: Record<string, unknown> = { ts: sample.ts };
    for (const column of columns) {
      const field = Object.keys(SNAKE_BY_FIELD).find((key) => SNAKE_BY_FIELD[key] === column) ??
        column.replace(/_([a-z])/g, (_, char: string) => char.toUpperCase());
      row[column] = (sample as unknown as Record<string, unknown>)[field] ?? null;
    }
    rows.push(row);
  }
  const last = samples[samples.length - 1];
  if (rows.length === 0 || rows[rows.length - 1].ts !== last.ts) {
    const row: Record<string, unknown> = { ts: last.ts };
    for (const column of columns) {
      const field = Object.keys(SNAKE_BY_FIELD).find((key) => SNAKE_BY_FIELD[key] === column) ??
        column.replace(/_([a-z])/g, (_, char: string) => char.toUpperCase());
      row[column] = (last as unknown as Record<string, unknown>)[field] ?? null;
    }
    rows.push(row);
  }
  return rows;
}

export function getPollState(_userId: string, vin: string): PollState {
  const saved = storeMetaGet<PollState | null>(`pollState.${vin}`, null);
  return (
    saved ?? {
      vin,
      lastPollAt: null,
      nextPollAt: null,
      lastOkAt: null,
      failures: 0,
      chargingFails: 0,
      chargingProbeAt: null,
      lastError: null,
      lastSource: null,
      reachability: 'unknown',
      freshness: 'unknown',
    }
  );
}

export function savePollState(_userId: string, state: PollState): void {
  storeMetaSet(`pollState.${state.vin}`, state);
}

export function recentPowerTransitions(
  _userId: string,
  vin: string,
  limit = 8,
): { ts: number; on: boolean }[] {
  const samples = getSamples(vin);
  const transitions: { ts: number; on: boolean }[] = [];
  let prev: boolean | null = null;
  for (const sample of samples) {
    const on = sample.engineOn === 1 || (sample.powerMode ?? 0) > 0;
    if (prev !== null && on !== prev) transitions.push({ ts: sample.ts, on });
    prev = on;
  }
  return transitions.reverse().slice(0, limit);
}

export function applyCommandControlState(
  _userId: string,
  vin: string,
  sample: Sample,
): Sample {
  const state = storeMetaGet<{ ts: number; basic?: Record<string, unknown> } | null>(
    `commandControlState.${vin}`,
    null,
  );
  if (!state?.basic) return sample;
  if (state.ts < sample.ts) return sample;
  if (Date.now() - state.ts > 10 * 60_000) return sample;
  const built = buildSample({
    vin,
    ts: state.ts,
    source: 'live',
    status: { basicVehicleStatus: state.basic },
    charging: null,
  });
  return {
    ...sample,
    locked: built.locked,
    climateOn: built.climateOn,
    seatHeatLeft: built.seatHeatLeft,
    seatHeatRight: built.seatHeatRight,
    steeringHeat: built.steeringHeat,
    charging: built.charging,
    chargeCode: built.chargeCode,
  };
}

export function getVehicleTrimOverride(vin: string): VehicleTrim | null {
  const value = storeMetaGet<string | null>(`vehicleTrim.${vin}`, null);
  return value === 'luxury' || value === 'comfort' ? value : null;
}

export function effectiveVehicleTrim(_userId: string, vehicle: VehicleRow): VehicleTrim {
  return getVehicleTrimOverride(vehicle.vin) ?? vehicleTrim(vehicle);
}

export function getQuickAction(_userId: string, vin: string): QuickAction | null {
  const saved = storeMetaGet<QuickAction | null>(`quickAction.${vin}`, null);
  if (!saved || !Array.isArray(saved.actions) || saved.actions.length === 0) return null;
  return {
    name: String(saved.name ?? 'Kısayol').slice(0, 40),
    actions: saved.actions as AutomationAction[],
  };
}

export function setQuickAction(_userId: string, vin: string, value: QuickAction): void {
  storeMetaSet(`quickAction.${vin}`, {
    name: value.name.slice(0, 40),
    actions: value.actions,
  });
  notifyLocalStore();
}

export function clearQuickAction(_userId: string, vin: string): void {
  storeMetaSet(`quickAction.${vin}`, undefined);
  notifyLocalStore();
}

export function getVirtualChargeLimit(
  _userId: string,
  vin: string,
): { enabled: boolean; soc: number } {
  const saved = storeMetaGet<{ enabled?: boolean; soc?: number } | null>(
    `virtualLimit.${vin}`,
    null,
  );
  return {
    enabled: saved?.enabled === true,
    soc: Math.min(100, Math.max(40, Math.round(Number(saved?.soc ?? 80)))),
  };
}

export function setVirtualChargeLimit(
  _userId: string,
  vin: string,
  value: { enabled: boolean; soc: number },
): { enabled: boolean; soc: number } {
  const next = {
    enabled: value.enabled === true,
    soc: Math.min(100, Math.max(40, Math.round(Number(value.soc)))),
  };
  storeMetaSet(`virtualLimit.${vin}`, next);
  return next;
}

export function getCapability(
  _userId: string,
  vehicle: VehicleRow,
  key: 'steeringWheelHeat' | 'rearSeatHeat' | 'windows' | 'frontSeatHeat',
): 'unknown' | 'yes' | 'no' {
  const override = storeMetaGet<'yes' | 'no' | null>(`capability.${vehicle.vin}.${key}`, null);
  if (override === 'yes' || override === 'no') return override;
  const fromModel = storeMetaGet<'yes' | 'no' | null>(
    `modelFeature.${vehicle.vin}.${key}`,
    null,
  );
  if (fromModel === 'yes' || fromModel === 'no') return fromModel;
  if (storeMetaGet<boolean>(`capabilityAuto.${vehicle.vin}.${key}`, false)) return 'yes';
  const samples = getSamples(vehicle.vin);
  if (key === 'windows') {
    if (vehicleTrim(vehicle) === 'comfort') return 'no';
    if (samples.some((sample) => sample.windowsOpen !== null)) return 'yes';
    return 'no';
  }
  if (key === 'frontSeatHeat') {
    if (samples.some((sample) => (sample.seatHeatLeft ?? 0) > 0 || (sample.seatHeatRight ?? 0) > 0)) {
      return 'yes';
    }
    return 'unknown';
  }
  return 'no';
}

export function unsupportedAutomationActions(
  _userId: string,
  vehicle: VehicleRow,
): Set<string> {
  const blocked = new Set<string>();
  const comfort = effectiveVehicleTrim('local', vehicle) === 'comfort';
  const frontSeat = getCapability('local', vehicle, 'frontSeatHeat');
  if (frontSeat === 'no' || comfort) blocked.add('heated_seats');
  if (comfort) {
    blocked.add('heated_seats_rear');
    blocked.add('steering_wheel_heat');
  } else {
    if (getCapability('local', vehicle, 'steeringWheelHeat') !== 'yes') {
      blocked.add('steering_wheel_heat');
    }
    if (getCapability('local', vehicle, 'rearSeatHeat') !== 'yes') {
      blocked.add('heated_seats_rear');
    }
  }
  return blocked;
}

export function getChargeEnergy(_userId: string, vin: string, sessionStart: number): number | null {
  const value = storeMetaGet<unknown>(`chargeEnergy.${vin}.${Math.round(sessionStart)}`, null);
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

export function getChargeUnitPrice(
  _userId: string,
  vin: string,
  sessionStart: number,
): number | null {
  const value = storeMetaGet<unknown>(`chargeUnitPrice.${vin}.${Math.round(sessionStart)}`, null);
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

export function getChargeCost(_userId: string, vin: string, sessionStart: number): number | null {
  const energy = getChargeEnergy('local', vin, sessionStart);
  const price = getChargeUnitPrice('local', vin, sessionStart);
  if (energy !== null && price !== null) return Math.round(energy * price * 100) / 100;
  const value = storeMetaGet<unknown>(`chargeCost.${vin}.${Math.round(sessionStart)}`, null);
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

export function setChargeEnergy(
  _userId: string,
  vin: string,
  sessionStart: number,
  energy: number | null,
): void {
  storeMetaSet(`chargeEnergy.${vin}.${Math.round(sessionStart)}`, energy);
}

export function setChargeUnitPrice(
  _userId: string,
  vin: string,
  sessionStart: number,
  price: number | null,
): void {
  storeMetaSet(`chargeUnitPrice.${vin}.${Math.round(sessionStart)}`, price);
  if (price !== null) storeMetaSet(`chargeCost.${vin}.${Math.round(sessionStart)}`, undefined);
}

export function recordEvent(
  _userId: string,
  kind: string,
  message: string,
  vin?: string | null,
): void {
  import('./store').then(({ appendEvent }) => appendEvent(kind, message, vin ?? null));
}

export function recentCommandJobs(_userId: string, _vin: string, limit = 25): LocalCommandJob[] {
  const state = getLocalState();
  return state.commandJobs
    .filter((job) => job.vin === _vin)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit);
}

export function pendingCommandJobCount(_userId: string, vin: string): number {
  return getLocalState().commandJobs.filter(
    (job) =>
      job.vin === vin &&
      (job.status === 'pending' || job.status === 'running' || job.status === 'verifying'),
  ).length;
}

export function latestCommandStatus(_userId: string, vin: string, now = Date.now()) {
  const jobs = recentCommandJobs('local', vin, 25);
  const activeJobs = jobs.filter(
    (job) => job.status === 'pending' || job.status === 'running' || job.status === 'verifying',
  );
  const job = activeJobs[0] ?? jobs[0];
  if (!job) return null;
  const isActive =
    job.status === 'pending' || job.status === 'running' || job.status === 'verifying';
  const visibleMs = job.status === 'demo' ? 2_000 : 4_000;
  if (!isActive && (job.finishedAt === null || now - job.finishedAt > visibleMs)) return null;
  return {
    command: job.command,
    label: COMMAND_LABELS[job.command as CommandKind] ?? job.command,
    status: job.status,
    message: job.message,
    active: isActive,
    activeCount: activeJobs.length,
    finishedAt: job.finishedAt,
  };
}

export function isPublicDemoUser(_user?: unknown): boolean {
  return false;
}

export function getLocalEvents(): LocalEvent[] {
  return getLocalState().events;
}

export function getLocalStateSnapshot(): LocalStoreState {
  return getLocalState();
}

import type { ChargingResp, StatusResp } from './saic/client';
import type { Sample, SampleSource } from './types';
import { chargeKindFromCode } from './charging';

/** SAIC's sentinels, taken from the mg-saic-ha integration. */
const NO_VALUE = -128;
const ELECTRIC_RANGE_SENTINEL = 65535;

/** Raw field corrections (also from mg-saic-ha const.py). */
const SOC_FACTOR = 0.1;
const DISTANCE_FACTOR = 0.1;
const VOLTAGE_FACTOR = 0.1;
const PACK_VOLTAGE_FACTOR = 0.25;
const PACK_CURRENT_FACTOR = 0.05;
const PRESSURE_TO_BAR = 0.04;

export type MetricKey =
  | 'soc'
  | 'rangeKm'
  | 'fuelPct'
  | 'fuelRangeKm'
  | 'odometerKm'
  | 'auxV'
  | 'extTempC'
  | 'intTempC'
  | 'tyreFlBar'
  | 'tyreFrBar'
  | 'tyreRlBar'
  | 'tyreRrBar'
  | 'charging'
  | 'chargingPowerKw'
  | 'chargingVoltageV'
  | 'chargingCurrentA'
  | 'chargeAcVoltageV'
  | 'chargeAcCurrentA'
  | 'acInputKw'
  | 'chargeLossKw'
  | 'chargeRequestedCurrentA'
  | 'expectedPowerKw'
  | 'chargeCurrentLimitA'
  | 'gunConnected'
  | 'chargeRemainingMin'
  | 'chargingDurationMin'
  | 'mileageSinceChargeKm'
  | 'energySinceChargeKwh'
  | 'targetSoc'
  | 'batteryCapacityKwh'
  | 'speedKmh'
  | 'locked'
  | 'engineOn'
  | 'powerMode'
  | 'climateOn'
  | 'seatHeatLeft'
  | 'seatHeatRight'
  | 'doorsOpen'
  | 'windowsOpen';

export interface MetricDef {
  key: MetricKey;
  label: string;
  unit: string;
  decimals: number;
  color: string;
  /** Boolean/step metrics are drawn without smoothing and with 0/1 labels. */
  kind: 'line' | 'step';
  group: 'enerji' | 'konfor' | 'durum' | 'lastik';
  /** Human text for enum-like values (0/1/2 …) instead of raw numbers. */
  valueLabels?: Record<number, string>;
}

/** Metric → DB column(s). Derived metrics need more than one column. */
const METRIC_EXTRA_COLUMNS: Partial<Record<MetricKey, string[]>> = {
  chargeAcVoltageV: ['charge_ac_v'],
  chargeAcCurrentA: ['charge_ac_a'],
  chargeRequestedCurrentA: ['charge_req_a'],
  acInputKw: ['charge_ac_v', 'charge_ac_a'],
  chargeLossKw: ['charge_ac_v', 'charge_ac_a', 'charging_power_kw'],
  expectedPowerKw: ['charge_req_a', 'charging_voltage_v'],
  charging: ['charging', 'charge_code'],
};

export function metricColumn(metric: MetricKey): string {
  return METRIC_EXTRA_COLUMNS[metric]?.[0] ?? metric.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
}

export function metricColumns(metric: MetricKey): string[] {
  return METRIC_EXTRA_COLUMNS[metric] ?? [metricColumn(metric)];
}

/** Plain numeric column value, or null for empty/sentinel cells. */
export function columnNumber(row: Record<string, unknown>, column: string): number | null {
  const value = row[column];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** One metric value out of a projected row (used by the chart queries). */
export function metricValueFromRow(
  metric: MetricKey,
  row: Record<string, unknown>,
): number | null {
  if (metric === 'acInputKw') {
    const volts = columnNumber(row, 'charge_ac_v');
    const amps = columnNumber(row, 'charge_ac_a');
    if (volts === null || amps === null || volts <= 0 || amps <= 0) return null;
    return Math.round((volts * amps) / 10) / 100;
  }
  if (metric === 'chargeLossKw') {
    const input = metricValueFromRow('acInputKw', row);
    const pack = columnNumber(row, 'charging_power_kw');
    if (input === null || pack === null) return null;
    return Math.max(0, Math.round((input - pack) * 1000) / 1000);
  }
  if (metric === 'expectedPowerKw') {
    const amps = columnNumber(row, 'charge_req_a');
    const volts = columnNumber(row, 'charging_voltage_v');
    if (amps === null || volts === null || amps <= 0 || volts <= 0) return null;
    return Math.round((amps * volts) / 10) / 100;
  }
  if (metric === 'charging') {
    const state = columnNumber(row, 'charging');
    if (state === null) return null;
    if (state !== 1) return 0;
    const kind = chargeKindFromCode(columnNumber(row, 'charge_code'));
    return kind === 'DC' ? 2 : 1;
  }
  return columnNumber(row, metricColumn(metric));
}

/** Resolve enum-like values to their labels (0/1 → "Kapalı/Açık"). */
export function metricLabel(metric: MetricKey, value: number | null): string | null {
  if (value === null) return null;
  return METRIC_BY_KEY[metric]?.valueLabels?.[Math.round(value)] ?? null;
}

export const METRICS: MetricDef[] = [
  { key: 'soc', label: 'Pil yüzdesi', unit: '%', decimals: 1, color: '#3DDC97', kind: 'line', group: 'enerji' },
  { key: 'rangeKm', label: 'Menzil', unit: 'km', decimals: 0, color: '#5AC8FA', kind: 'line', group: 'enerji' },
  { key: 'chargingPowerKw', label: 'Şarj gücü', unit: 'kW', decimals: 2, color: '#FFB020', kind: 'line', group: 'enerji' },
  { key: 'chargingVoltageV', label: 'DC voltaj', unit: 'V', decimals: 0, color: '#FF8F6B', kind: 'line', group: 'enerji' },
  { key: 'chargingCurrentA', label: 'DC akım', unit: 'A', decimals: 1, color: '#C792EA', kind: 'line', group: 'enerji' },
  { key: 'chargeAcVoltageV', label: 'AC voltaj', unit: 'V', decimals: 0, color: '#FF9F7A', kind: 'line', group: 'enerji' },
  { key: 'chargeAcCurrentA', label: 'AC akım', unit: 'A', decimals: 1, color: '#C8A2FF', kind: 'line', group: 'enerji' },
  { key: 'acInputKw', label: 'AC güç', unit: 'kW', decimals: 2, color: '#5AC8FA', kind: 'line', group: 'enerji' },
  { key: 'chargeLossKw', label: 'Isıtma / kayıp', unit: 'kW', decimals: 2, color: '#F87171', kind: 'line', group: 'enerji' },
  { key: 'chargeRequestedCurrentA', label: 'Beklenen akım', unit: 'A', decimals: 1, color: '#7BD3EA', kind: 'line', group: 'enerji' },
  { key: 'expectedPowerKw', label: 'Beklenen güç', unit: 'kW', decimals: 2, color: '#8FA6FF', kind: 'line', group: 'enerji' },
  { key: 'chargeCurrentLimitA', label: 'Şarj sınırı', unit: 'A', decimals: 1, color: '#9BE564', kind: 'line', group: 'enerji' },
  { key: 'targetSoc', label: 'Hedef SOC', unit: '%', decimals: 0, color: '#7CD6A8', kind: 'line', group: 'enerji' },
  { key: 'batteryCapacityKwh', label: 'Batarya kapasitesi', unit: 'kWh', decimals: 1, color: '#8FA6FF', kind: 'line', group: 'enerji' },
  { key: 'energySinceChargeKwh', label: 'Son şarjdan beri tüketim', unit: 'kWh', decimals: 2, color: '#F6C26B', kind: 'line', group: 'enerji' },
  { key: 'odometerKm', label: 'Araç toplam km', unit: 'km', decimals: 1, color: '#9BA8B5', kind: 'line', group: 'konfor' },
  { key: 'auxV', label: '12V akü', unit: 'V', decimals: 1, color: '#7BD3EA', kind: 'line', group: 'konfor' },
  { key: 'extTempC', label: 'Dış sıcaklık', unit: '°C', decimals: 1, color: '#FF9F7A', kind: 'line', group: 'konfor' },
  { key: 'climateOn', label: 'Klima durumu', unit: '', decimals: 0, color: '#5AC8FA', kind: 'step', group: 'konfor', valueLabels: { 0: 'Kapalı', 1: 'Açık' } },
  { key: 'seatHeatLeft', label: 'Sol koltuk ısıtma', unit: '', decimals: 0, color: '#FF8F6B', kind: 'line', group: 'konfor' },
  { key: 'seatHeatRight', label: 'Sağ koltuk ısıtma', unit: '', decimals: 0, color: '#FFB020', kind: 'line', group: 'konfor' },
  { key: 'intTempC', label: 'İç sıcaklık', unit: '°C', decimals: 1, color: '#E0A3FF', kind: 'line', group: 'konfor' },
  { key: 'speedKmh', label: 'Hız', unit: 'km/s', decimals: 1, color: '#FFD166', kind: 'line', group: 'konfor' },
  { key: 'fuelPct', label: 'Yakıt', unit: '%', decimals: 0, color: '#D4E157', kind: 'line', group: 'konfor' },
  { key: 'fuelRangeKm', label: 'Yakıt menzili', unit: 'km', decimals: 0, color: '#B0BEC5', kind: 'line', group: 'konfor' },
  { key: 'tyreFlBar', label: 'Sol ön lastik', unit: 'bar', decimals: 2, color: '#80CBC4', kind: 'line', group: 'lastik' },
  { key: 'tyreFrBar', label: 'Sağ ön lastik', unit: 'bar', decimals: 2, color: '#4DD0E1', kind: 'line', group: 'lastik' },
  { key: 'tyreRlBar', label: 'Sol arka lastik', unit: 'bar', decimals: 2, color: '#A5D6A7', kind: 'line', group: 'lastik' },
  { key: 'tyreRrBar', label: 'Sağ arka lastik', unit: 'bar', decimals: 2, color: '#FFCC80', kind: 'line', group: 'lastik' },
  { key: 'charging', label: 'Şarj durumu', unit: '', decimals: 0, color: '#3DDC97', kind: 'step', group: 'durum', valueLabels: { 0: 'Şarj yok', 1: 'AC', 2: 'DC' } },
  { key: 'gunConnected', label: 'Şarj kablosu durumu', unit: '', decimals: 0, color: '#FFB020', kind: 'step', group: 'durum', valueLabels: { 0: 'Takılı değil', 1: 'Takılı' } },
  { key: 'locked', label: 'Kilit', unit: '', decimals: 0, color: '#7E9EFF', kind: 'step', group: 'durum', valueLabels: { 0: 'Açık', 1: 'Kilitli' } },
  { key: 'engineOn', label: 'Motor', unit: '', decimals: 0, color: '#FF7A7A', kind: 'step', group: 'durum', valueLabels: { 0: 'Kapalı', 1: 'Çalışıyor' } },
  { key: 'powerMode', label: 'Çalışma modu', unit: '', decimals: 0, color: '#9AD0FF', kind: 'step', group: 'durum', valueLabels: { 0: 'Kapalı', 1: 'Aksesuar', 2: 'Çalışıyor' } },
  { key: 'doorsOpen', label: 'Açık kapı', unit: '', decimals: 0, color: '#FFD166', kind: 'step', group: 'durum', valueLabels: { 0: 'Kapalı', 1: 'Açık' } },
  { key: 'windowsOpen', label: 'Açık cam', unit: '', decimals: 0, color: '#8ECAE6', kind: 'step', group: 'durum', valueLabels: { 0: 'Kapalı', 1: 'Açık' } },
  { key: 'chargeRemainingMin', label: 'Kalan şarj süresi', unit: 'dk', decimals: 0, color: '#C3F584', kind: 'line', group: 'enerji' },
  { key: 'chargingDurationMin', label: 'Geçen şarj süresi', unit: 'dk', decimals: 0, color: '#F4A261', kind: 'line', group: 'enerji' },
  { key: 'mileageSinceChargeKm', label: 'Şarjdan beri yol', unit: 'km', decimals: 1, color: '#90A4AE', kind: 'line', group: 'konfor' },
];

export const METRIC_BY_KEY: Record<MetricKey, MetricDef> = Object.fromEntries(
  METRICS.map((metric) => [metric.key, metric]),
) as Record<MetricKey, MetricDef>;

function isNoValue(raw: number | null | undefined): boolean {
  return raw === null || raw === undefined || raw === NO_VALUE;
}

/** Grid-side power during AC charging (V × A), in kW. */
export function acInputKw(sample: {
  chargeAcVoltageV: number | null;
  chargeAcCurrentA: number | null;
}): number | null {
  const volts = sample.chargeAcVoltageV;
  const amps = sample.chargeAcCurrentA;
  if (volts === null || amps === null || volts <= 0 || amps <= 0) return null;
  return Math.round((volts * amps) / 10) / 100;
}

/**
 * Power that reaches the grid but not the pack: charger losses plus battery
 * heating (PTC). Large values while charging mean the car is warming the pack.
 */
export function chargeLossKw(sample: {
  chargeAcVoltageV: number | null;
  chargeAcCurrentA: number | null;
  chargingPowerKw: number | null;
}): number | null {
  const input = acInputKw(sample);
  if (input === null || sample.chargingPowerKw === null) return null;
  // Rounding noise can make the pack look slightly ahead of the wall.
  return Math.max(0, Math.round((input - sample.chargingPowerKw) * 1000) / 1000);
}

/** Power the car asks the charger for: requested current × pack voltage. */
export function expectedPowerKw(sample: {
  chargeRequestedCurrentA: number | null;
  chargingVoltageV: number | null;
}): number | null {
  const amps = sample.chargeRequestedCurrentA;
  const volts = sample.chargingVoltageV;
  if (amps === null || volts === null || amps <= 0 || volts <= 0) return null;
  return Math.round((amps * volts) / 10) / 100;
}

function scaled(raw: number | null | undefined, factor: number): number | null {
  if (isNoValue(raw)) return null;
  return Math.round((raw as number) * factor * 1000) / 1000;
}

function flag(raw: number | null | undefined): number | null {
  if (isNoValue(raw)) return null;
  return raw && raw > 0 ? 1 : 0;
}

/** Seat heat level is reported as 0–3; anything else means unavailable. */
function heatLevel(raw: number | null | undefined): number | null {
  if (isNoValue(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 3 ? Math.round(value) : null;
}

function batterySoc(status: StatusResp | null | undefined, charging: ChargingResp | null | undefined): number | null {
  const pack = charging?.chrgMgmtData?.bmsPackSOCDsp;
  if (!isNoValue(pack)) {
    const raw = pack as number;
    // 1020–1023 (102.0–102.3%) are "no data" sentinels in SAIC's 10-bit BMS
    // fields, not a real full pack. Only a small calibration overshoot
    // (100.1–100.9) is clamped to 100.
    if (raw >= 0 && raw < 1010) {
      const value = Math.round(raw * SOC_FACTOR * 10) / 10;
      return value > 100 ? 100 : value;
    }
  }
  const extended = status?.basicVehicleStatus?.extendedData1;
  if (!isNoValue(extended) && extended !== -1 && (extended as number) >= 0 && (extended as number) <= 100) {
    return extended as number;
  }
  return null;
}

function electricRange(
  status: StatusResp | null | undefined,
  charging: ChargingResp | null | undefined,
  soc: number | null,
): number | null {
  const basic = status?.basicVehicleStatus;
  const rvs = charging?.rvsChargeStatus;
  const socCap = soc !== null && soc >= 0 ? soc * MAX_KM_PER_SOC_POINT + 100 : null;
  const plausible = (km: number): boolean =>
    km > 0 && km <= MAX_ELECTRIC_RANGE_KM && (socCap === null || km <= socCap);

  const candidates: Array<number | null | undefined> = [rvs?.fuelRangeElec, basic?.fuelRangeElec];
  for (const raw of candidates) {
    if (raw !== null && raw !== undefined && raw > 0 && raw !== ELECTRIC_RANGE_SENTINEL) {
      const km = Math.round(raw * DISTANCE_FACTOR * 10) / 10;
      if (plausible(km)) return km;
    }
  }
  const imcu = charging?.chrgMgmtData?.imcuVehElecRng;
  if (imcu !== null && imcu !== undefined && imcu > 0 && imcu !== ELECTRIC_RANGE_SENTINEL) {
    if (plausible(imcu)) return imcu;
  }
  const decoded = basic?.vehElecRngDsp;
  if (decoded !== null && decoded !== undefined && decoded > 0 && decoded !== ELECTRIC_RANGE_SENTINEL) {
    const km = Math.round(decoded * DISTANCE_FACTOR * 10) / 10;
    if (plausible(km)) return km;
  }

  // No plausible candidate: return the primary reading so the caller can log
  // and discard it instead of silently hiding the field.
  for (const raw of candidates) {
    if (raw !== null && raw !== undefined && raw > 0 && raw !== ELECTRIC_RANGE_SENTINEL) {
      return Math.round(raw * DISTANCE_FACTOR * 10) / 10;
    }
  }
  if (imcu !== null && imcu !== undefined && imcu > 0 && imcu !== ELECTRIC_RANGE_SENTINEL) {
    return imcu;
  }
  if (decoded !== null && decoded !== undefined && decoded > 0 && decoded !== ELECTRIC_RANGE_SENTINEL) {
    return Math.round(decoded * DISTANCE_FACTOR * 10) / 10;
  }
  return null;
}

function packPower(charging: ChargingResp | null | undefined): {
  powerKw: number | null;
  voltageV: number | null;
  currentA: number | null;
} {
  const rawCurrent = charging?.chrgMgmtData?.bmsPackCrnt;
  const rawVoltage = charging?.chrgMgmtData?.bmsPackVol;

  // 0 and 4095 are sentinels in the cached charging frame; showing
  // "1023.8 V · -2276.7 A" is worse than showing nothing.
  const voltageV =
    rawVoltage !== null && rawVoltage !== undefined && rawVoltage > 0 && rawVoltage < 4000
      ? Math.round(rawVoltage * PACK_VOLTAGE_FACTOR * 10) / 10
      : null;
  const amps =
    rawCurrent !== null && rawCurrent !== undefined && rawCurrent > 0 && rawCurrent < 65000
      ? Math.round((1000 - rawCurrent * PACK_CURRENT_FACTOR) * 10) / 10
      : null;
  const currentA = amps !== null && Math.abs(amps) <= 700 ? amps : null;

  return {
    // Keep the sign: a negative value means the pack is being drained (for
    // example battery heating while the car is plugged in).
    powerKw:
      voltageV !== null && currentA !== null
        ? Math.round(((voltageV * currentA) / 1000) * 1000) / 1000
        : null,
    voltageV,
    currentA,
  };
}

const CHARGING_STATES = new Set([1, 3, 10, 12]);

/** bmsChrgSts (or the cached extendedData2 flag) as 1/0/null. */
export function chargingFlag(code: number | null | undefined): number | null {
  if (code === null || code === undefined || code === -128) return null;
  return CHARGING_STATES.has(code) ? 1 : 0;
}

export function buildSample(args: {
  vin: string;
  ts: number;
  source: SampleSource;
  status?: StatusResp | null;
  charging?: ChargingResp | null;
}): Sample {
  const { vin, ts, source } = args;
  const status = args.status ?? null;
  const charging = args.charging ?? null;
  const basic = status?.basicVehicleStatus ?? null;
  const chrg = charging?.chrgMgmtData ?? null;
  const rvs = charging?.rvsChargeStatus ?? null;
  const pack = packPower(charging);
  const cached = source === 'cached';

  const known = (value: number | null | undefined): value is number => !isNoValue(value);
  const doorEntries: Array<[number, number | null | undefined]> = [
    [1, basic?.driverDoor],
    [2, basic?.passengerDoor],
    [4, basic?.rearLeftDoor],
    [8, basic?.rearRightDoor],
  ];
  const windowEntries: Array<[number, number | null | undefined]> = [
    [1, basic?.driverWindow],
    [2, basic?.passengerWindow],
    [4, basic?.rearLeftWindow],
    [8, basic?.rearRightWindow],
  ];
  const doorFields = doorEntries.map(([, value]) => value).filter(known);
  const windowFields = windowEntries.map(([, value]) => value).filter(known);
  const openMask = (entries: Array<[number, number | null | undefined]>): number | null => {
    const knownEntries = entries.filter(([, value]) => known(value));
    if (knownEntries.length === 0) return null;
    return knownEntries.reduce(
      (mask, [bit, value]) => ((value as number) > 0 ? mask | bit : mask),
      0,
    );
  };

  const doors = doorFields.length > 0 ? doorFields.filter((value) => value > 0).length : null;
  const windows = windowFields.length > 0 ? windowFields.filter((value) => value > 0).length : null;
  const doorsMask = openMask(doorEntries);
  const windowsMask = openMask(windowEntries);

  const tyre = (raw: number | null | undefined) => {
    const value = scaled(raw, PRESSURE_TO_BAR);
    // A raw 0 means "not reported", not an actual flat tyre.
    return value !== null && value > 0 ? value : null;
  };

  const temps = (raw: number | null | undefined) => {
    if (isNoValue(raw)) return null;
    const value = raw as number;
    if (value < -60 || value > 100) return null;
    return Math.round(value * 10) / 10;
  };

  const chargingState = isNoValue(chrg?.bmsChrgSts)
    ? basic?.extendedData2
    : chrg?.bmsChrgSts;
  const isCharging = chargingFlag(chargingState as number | null | undefined);
  const isDcCharge = chargingState === 10 || chargingState === 11 || chargingState === 12;

  const gps = status?.gpsPosition?.wayPoint?.position;
  const lat = gps?.latitude ? gps.latitude / 1e6 : null;
  const lon = gps?.longitude ? gps.longitude / 1e6 : null;

  // The car reports speed in 0.1 km/h steps (e.g. 972 = 97.2 km/h).
  const rawSpeed = status?.gpsPosition?.wayPoint?.speed;
  const speedKmh =
    rawSpeed !== null && rawSpeed !== undefined && Number.isFinite(rawSpeed) && rawSpeed >= 0 && rawSpeed <= 3000
      ? Math.round(rawSpeed) / 10
      : null;

  const rawJourneyId = basic?.currentJourneyId;
  const journeyId =
    rawJourneyId !== null && rawJourneyId !== undefined && Number.isFinite(rawJourneyId) && rawJourneyId > 0
      ? Math.round(rawJourneyId)
      : null;
  const rawJourneyDistance = basic?.currentJourneyDistance;
  const journeyDistanceKm =
    rawJourneyDistance !== null &&
    rawJourneyDistance !== undefined &&
    Number.isFinite(rawJourneyDistance) &&
    rawJourneyDistance >= 0 &&
    rawJourneyDistance < 100_000
      ? Math.round(rawJourneyDistance) / 10
      : null;

  // totalBatteryCapacity is reported in 0.1 kWh steps on the MG4; guard the
  // range so a sentinel cannot show a nonsense capacity.
  const capacityRaw = rvs?.totalBatteryCapacity;
  const batteryCapacityKwh =
    capacityRaw !== null &&
    capacityRaw !== undefined &&
    capacityRaw >= 100 &&
    capacityRaw <= 1500
      ? Math.round((capacityRaw as number)) / 10
      : null;

  const targetCode = chrg?.bmsOnBdChrgTrgtSOCDspCmd;
  const targetSoc =
    targetCode !== null && targetCode !== undefined && targetCode >= 1 && targetCode <= 7
      ? 30 + targetCode * 10
      : null;

  const mileage = basic?.mileage;  const odometerFromStatus =
    mileage !== null && mileage !== undefined && mileage > 0 && mileage !== 65535
      ? Math.round(mileage * DISTANCE_FACTOR * 10) / 10
      : null;
  const chargingMileage = rvs?.mileage;
  const odometerFromCharging =
    odometerFromStatus === null && chargingMileage !== null && chargingMileage !== undefined && chargingMileage > 0
      ? Math.round(chargingMileage * DISTANCE_FACTOR * 10) / 10
      : null;
  const odometer = odometerFromStatus ?? odometerFromCharging;

  const soc = batterySoc(status, charging);
  const electricRangeKm = electricRange(status, charging, soc);
  const rawFuelPct =
    basic?.fuelLevelPrc !== null &&
    basic?.fuelLevelPrc !== undefined &&
    basic.fuelLevelPrc >= 0 &&
    basic.fuelLevelPrc <= 100
      ? basic.fuelLevelPrc
      : null;
  const rawFuelRange = scaled(basic?.fuelRange, DISTANCE_FACTOR);
  // EVs report 0 for fuel fields; hide them when the car also reports an
  // electric range instead of showing a meaningless "Yakıt %0" tile.
  const fuelPct = electricRangeKm !== null && rawFuelPct === 0 ? null : rawFuelPct;
  const fuelRangeKm =
    rawFuelRange !== null && rawFuelRange > 0 && rawFuelRange <= 1500 ? rawFuelRange : null;

  const auxV = scaled(basic?.batteryVoltage, VOLTAGE_FACTOR);
  return {
    vin,
    ts,
    source,
    statusTs: status?.statusTime ?? null,
    soc,
    rangeKm: electricRangeKm,
    fuelPct,
    fuelRangeKm,
    odometerKm: odometer,
    auxV: auxV !== null && auxV > 0 ? auxV : null,
    extTempC: temps(basic?.exteriorTemperature),
    intTempC: temps(basic?.interiorTemperature),
    tyreFlBar: tyre(basic?.frontLeftTyrePressure),
    tyreFrBar: tyre(basic?.frontRightTyrePressure),
    tyreRlBar: tyre(basic?.rearLeftTyrePressure),
    tyreRrBar: tyre(basic?.rearRightTyrePressure),
    locked: isNoValue(basic?.lockStatus) ? null : (basic?.lockStatus as number) > 0 ? 1 : 0,
    doorsOpen: cached ? null : doors,
    windowsOpen: cached ? null : windows,
    doorsOpenMask: cached ? null : doorsMask,
    windowsOpenMask: cached ? null : windowsMask,
    bonnetOpen: cached ? null : flag(basic?.bonnetStatus),
    bootOpen: cached ? null : flag(basic?.bootStatus),
    sunroofOpen: cached ? null : flag(basic?.sunroofStatus),
    handbrake: cached ? null : flag(basic?.handBrake),
    engineOn: isNoValue(basic?.engineStatus) ? null : (basic?.engineStatus as number) === 1 ? 1 : 0,
    powerMode: isNoValue(basic?.powerMode) ? null : (basic?.powerMode as number),
    speedKmh,
    journeyId,
    journeyDistanceKm,
    climateOn: flag(basic?.remoteClimateStatus),
    seatHeatLeft: heatLevel(basic?.frontLeftSeatHeatLevel),
    seatHeatRight: heatLevel(basic?.frontRightSeatHeatLevel),
    steeringHeat: flag(basic?.steeringHeatLevel),
    charging: isCharging,
    chargeCode: isNoValue(chargingState) ? null : (chargingState as number),
    gunConnected: rvs?.chargingGunState === null || rvs?.chargingGunState === undefined
      ? null
      : rvs.chargingGunState > 0
        ? 1
        : 0,
    chargingPowerKw: pack.powerKw,
    chargingVoltageV: pack.voltageV,
    chargingCurrentA: pack.currentA,
    chargeAcVoltageV:
      chrg?.onBdChrgrAltrCrntInptVol !== null && chrg?.onBdChrgrAltrCrntInptVol !== undefined
        ? (() => {
            const value = scaled(chrg.onBdChrgrAltrCrntInptVol, 2);
            return value !== null && value > 0 && value < 400 ? value : null;
          })()
        : null,
    chargeAcCurrentA:
      chrg?.onBdChrgrAltrCrntInptCrnt !== null && chrg?.onBdChrgrAltrCrntInptCrnt !== undefined
        ? (() => {
            const value = scaled(chrg.onBdChrgrAltrCrntInptCrnt, 0.2);
            return value !== null && value > 0 && value < 200 ? value : null;
          })()
        : null,
    // SAIC reports the requested current with two scales: AC charging in 0.1 A
    // steps (130 → 13 A), DC charging in 0.5 A steps (400 → 200 A).
    chargeRequestedCurrentA:
      chrg?.bmsChrgOtptCrntReq !== null &&
      chrg?.bmsChrgOtptCrntReq !== undefined &&
      (chrg.bmsChrgOtptCrntReq as number) > 0 &&
      (chrg.bmsChrgOtptCrntReq as number) < 1023
        ? scaled(chrg.bmsChrgOtptCrntReq, isDcCharge ? 0.5 : 0.1)
        : null,
    chargeCurrentLimitA: (() => {
      const code = chrg?.bmsAltngChrgCrntDspCmd;
      if (isNoValue(code)) return null;
      if (code === 1) return 6;
      if (code === 2) return 8;
      if (code === 3) return 16;
      if (code === 4) return 0;
      return null;
    })(),
    batteryHeat: (() => {
      // SAIC reports the battery heater request as 1 = on, 2 = off.
      const state = chrg?.bmsPTCHeatReqDspCmd;
      if (state === 1) return 1;
      if (state === 2) return 0;
      return null;
    })(),
    chargeRemainingMin:
      chrg?.chrgngRmnngTime !== null &&
      chrg?.chrgngRmnngTime !== undefined &&
      (chrg.chrgngRmnngTime as number) > 0 &&
      (chrg.chrgngRmnngTime as number) < 1023
        ? (chrg.chrgngRmnngTime as number)
        : null,
    targetSoc,
    chargingDurationMin: (() => {
      if (rvs?.chargingDuration === null || rvs?.chargingDuration === undefined) return null;
      const minutes = Math.round((rvs.chargingDuration as number) / 60);
      return minutes >= 0 && minutes <= 10_080 ? minutes : null;
    })(),
    mileageSinceChargeKm: scaled(rvs?.mileageSinceLastCharge, DISTANCE_FACTOR),
    energySinceChargeKwh: scaled(rvs?.powerUsageSinceLastCharge, DISTANCE_FACTOR),
    batteryCapacityKwh,
    lat,
    lon,
    bytes: 0,
  };
}

/* ------------------------------------------------------- data plausibility */

/**
 * SAIC occasionally returns corrupt values, most often in the cached status
 * copy (e.g. an electric range of 2046 km). These limits are deliberately
 * generous: they only reject values a real car cannot produce, not merely
 * unusual ones.
 */
const MAX_ELECTRIC_RANGE_KM = 1000;
const MAX_FUEL_RANGE_KM = 1500;
const MAX_ODOMETER_KM = 2_000_000;
const MAX_MILEAGE_SINCE_CHARGE_KM = 5000;
/** A BEV cannot travel more than this many km per SOC point. */
const MAX_KM_PER_SOC_POINT = 8;

export interface SampleIssue {
  field: string;
  label: string;
  value: number;
  /** Core reading (SOC/range/odometer); any issue discards the sample. */
  critical: boolean;
}

type NumericField =
  | 'soc'
  | 'rangeKm'
  | 'fuelRangeKm'
  | 'odometerKm'
  | 'mileageSinceChargeKm'
  | 'auxV'
  | 'tyreFlBar'
  | 'tyreFrBar'
  | 'tyreRlBar'
  | 'tyreRrBar';

export interface SanitizedSample {
  sample: Sample;
  issues: SampleIssue[];
}

/**
 * Checks a freshly read sample against plausibility limits. The sanitized copy
 * (bad fields nulled) is only used by the last-resort path; the poller discards
 * the whole sample while any issue is present.
 */
export function sanitizeSample(sample: Sample): SanitizedSample {
  const out: Sample = { ...sample };
  const issues: SampleIssue[] = [];
  const drop = (field: NumericField, label: string, value: number, critical = false): void => {
    out[field] = null;
    issues.push({ field, label, value, critical });
  };

  if (out.soc !== null && (out.soc < 0 || out.soc > 100)) {
    drop('soc', 'Batarya', out.soc, true);
  }

  if (out.rangeKm !== null) {
    const range = out.rangeKm;
    const socCap = out.soc !== null ? out.soc * MAX_KM_PER_SOC_POINT + 100 : null;
    if (range < 0 || range > MAX_ELECTRIC_RANGE_KM) {
      drop('rangeKm', 'Menzil', range, true);
    } else if (socCap !== null && range > socCap) {
      // e.g. 2046 km at 80% SOC — the cached copy sometimes reports garbage.
      drop('rangeKm', 'Menzil', range, true);
    }
  }

  if (out.odometerKm !== null && (out.odometerKm < 0 || out.odometerKm > MAX_ODOMETER_KM)) {
    drop('odometerKm', 'Toplam km', out.odometerKm, true);
  }

  if (out.fuelRangeKm !== null && (out.fuelRangeKm < 0 || out.fuelRangeKm > MAX_FUEL_RANGE_KM)) {
    drop('fuelRangeKm', 'Yakıt menzili', out.fuelRangeKm);
  }

  if (
    out.mileageSinceChargeKm !== null &&
    (out.mileageSinceChargeKm < 0 ||
      out.mileageSinceChargeKm > MAX_MILEAGE_SINCE_CHARGE_KM ||
      (out.odometerKm !== null && out.mileageSinceChargeKm > out.odometerKm + 50))
  ) {
    drop('mileageSinceChargeKm', 'Şarjdan beri yol', out.mileageSinceChargeKm);
  }

  if (out.auxV !== null && (out.auxV < 5 || out.auxV > 20)) {
    drop('auxV', 'Yardımcı akü', out.auxV);
  }

  const tyres: Array<[NumericField, string, number | null]> = [
    ['tyreFlBar', 'Sol ön lastik', out.tyreFlBar],
    ['tyreFrBar', 'Sağ ön lastik', out.tyreFrBar],
    ['tyreRlBar', 'Sol arka lastik', out.tyreRlBar],
    ['tyreRrBar', 'Sağ arka lastik', out.tyreRrBar],
  ];
  for (const [field, label, value] of tyres) {
    if (value !== null && value > 6) drop(field, label, value);
  }

  return { sample: out, issues };
}

export function isPowered(sample: Sample | null): boolean {
  if (!sample) return false;
  return sample.engineOn === 1 || (sample.powerMode ?? 0) > 0;
}

export function isChargingSample(sample: Sample | null): boolean {
  return sample?.charging === 1;
}

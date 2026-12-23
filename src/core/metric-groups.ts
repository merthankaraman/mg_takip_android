import { METRIC_BY_KEY, type MetricKey } from './metrics';

/** Metrics shown as one pressure unit in the charts (bar is the stored unit). */
export const TYRE_KEYS = new Set<MetricKey>(['tyreFlBar', 'tyreFrBar', 'tyreRlBar', 'tyreRrBar']);

/**
 * Picker groups are finer than the metric "group" field: a single long
 * "Batarya ve şarj" list was hard to scan.
 */
export const PICKER_GROUPS: { key: string; label: string; icon: string; keys: MetricKey[] }[] = [
  {
    key: 'batarya',
    label: 'Batarya',
    icon: '🔋',
    keys: ['soc', 'rangeKm', 'energySinceChargeKwh', 'mileageSinceChargeKm'],
  },
  {
    key: 'sarj-guc',
    label: 'Şarj gücü',
    icon: '⚡',
    keys: [
      'chargingVoltageV',
      'chargeAcVoltageV',
      'chargingCurrentA',
      'chargeAcCurrentA',
      'chargingPowerKw',
      'acInputKw',
      'expectedPowerKw',
      'chargeLossKw',
    ],
  },
  {
    key: 'sarj-durum',
    label: 'Şarj durumu',
    icon: '🔌',
    keys: ['charging', 'gunConnected', 'chargeRemainingMin', 'chargingDurationMin'],
  },
  {
    key: 'arac',
    label: 'Araç',
    icon: '🚗',
    keys: ['odometerKm', 'speedKmh', 'intTempC', 'extTempC', 'auxV', 'fuelPct', 'fuelRangeKm'],
  },
  {
    key: 'konfor',
    label: 'Konfor',
    icon: '🌡️',
    keys: ['seatHeatLeft', 'seatHeatRight', 'climateOn'],
  },
  {
    key: 'durum',
    label: 'Durum',
    icon: '🔒',
    keys: ['locked', 'engineOn', 'powerMode', 'doorsOpen', 'windowsOpen'],
  },
  {
    key: 'lastik',
    label: 'Lastikler',
    icon: '🛞',
    keys: ['tyreFlBar', 'tyreFrBar', 'tyreRlBar', 'tyreRrBar'],
  },
];

/** `metrics=a,b,c` -> at most three known metric keys, duplicates removed. */
export function parseMetricKeys(raw?: string): MetricKey[] {
  const keys = (raw ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter((value): value is MetricKey => value in METRIC_BY_KEY);
  return Array.from(new Set(keys)).slice(0, 3);
}

export interface PollSettings {
  /** Minutes between polls while the car is parked and switched off. */
  idleMin: number;
  /** Minutes between polls while charging. */
  chargingMin: number;
  /** Minutes between polls while switched on / driving. */
  poweredMin: number;
  /** Minutes between polls while holiday mode is on. */
  holidayMin: number;
  /** Disable scheduled polling per mode; a 6h watchdog keeps state in sync. */
  idleOff: boolean;
  chargingOff: boolean;
  poweredOff: boolean;
  holiday: boolean;
  quietEnabled: boolean;
  /** "HH:MM", local time. */
  quietStart: string;
  quietEnd: string;
  retentionDays: number;
  pressureUnit: PressureUnit;
  /** Charts: overlay the selected metrics in a single chart by default. */
  chartsCombine: boolean;
  /** Panel theme selected by the user (classic or the Tesla-style home). */
  theme: ThemeName;
  /** Minutes between non-waking cached status reads; 0 disables it. */
  cacheWatchMin: number;
  /** Show generated demo data instead of the real account. */
  demo: boolean;
  /** Master switch for future vehicle commands; off = strictly read-only. */
  allowWrite: boolean;
  /** Allows unlock, tailgate release and horn/lights; off by default. */
  allowSensitive: boolean;
  /** Opt-in: admins may view this user's data read-only. */
  shareWithAdmin: boolean;
  /** Opt-in: save coordinates when the car starts/stops and when charging starts. */
  saveLocations: boolean;
  /** Stop all iSmart polling and telemetry for this user (keeps stored data). */
  dataPaused: boolean;
  /** The intro tour is shown once per account, on any browser. */
  tourSeen: boolean;
  /** The mobile "install as app" note is dismissed per account, on any device. */
  installHintSeen: boolean;
  /** ABRP (A Better Route Planner) live telemetry. */
  abrpEnabled: boolean;
  abrpToken: string;
  abrpApiKey: string;
  /** Token used by Siri Shortcuts / IFTTT to call /api/voice. */
  voiceToken: string;
  /** Actions the voice token is allowed to run. */
  voiceScopes: string[];
}

export const DEFAULT_SETTINGS: PollSettings = {
  idleMin: 120,
  chargingMin: 10,
  poweredMin: 10,
  holidayMin: 720,
  idleOff: false,
  chargingOff: false,
  poweredOff: false,
  holiday: false,
  quietEnabled: false,
  quietStart: '22:00',
  quietEnd: '07:00',
  retentionDays: 365,
  pressureUnit: 'psi',
  chartsCombine: true,
  theme: 'tesla',
  cacheWatchMin: 2,
  demo: false,
  allowWrite: false,
  allowSensitive: false,
  shareWithAdmin: false,
  saveLocations: false,
  dataPaused: false,
  tourSeen: false,
  installHintSeen: false,
  abrpEnabled: false,
  abrpToken: '',
  abrpApiKey: '',
  voiceToken: '',
  voiceScopes: [
    'climate_on',
    'climate_off',
    'defrost',
    'heated_seats',
    'charge_start',
    'charge_stop',
    'target_soc',
    'charge_current',
    'battery_heat_on',
    'battery_heat_off',
    'quick',
  ],
};

export type SampleSource = 'live' | 'cached' | 'demo';

export type PressureUnit = 'bar' | 'psi' | 'kPa';
export type ThemeName = 'classic' | 'tesla';

export interface Sample {
  id?: number;
  vin: string;
  ts: number;
  source: SampleSource;
  statusTs: number | null;
  soc: number | null;
  rangeKm: number | null;
  fuelPct: number | null;
  fuelRangeKm: number | null;
  odometerKm: number | null;
  auxV: number | null;
  extTempC: number | null;
  intTempC: number | null;
  tyreFlBar: number | null;
  tyreFrBar: number | null;
  tyreRlBar: number | null;
  tyreRrBar: number | null;
  locked: number | null;
  doorsOpen: number | null;
  windowsOpen: number | null;
  /** Bitmask of open doors: 1 FL, 2 FR, 4 RL, 8 RR. */
  doorsOpenMask: number | null;
  /** Bitmask of open windows: 1 FL, 2 FR, 4 RL, 8 RR. */
  windowsOpenMask: number | null;
  bonnetOpen: number | null;
  bootOpen: number | null;
  sunroofOpen: number | null;
  handbrake: number | null;
  engineOn: number | null;
  powerMode: number | null;
  /** GPS speed in km/h (0.1 km/h steps from the car). */
  speedKmh: number | null;
  /** SAIC journey id; a new one starts every time the car powers up. */
  journeyId: number | null;
  /** Distance of that journey in km (car reports 0.1 km steps). */
  journeyDistanceKm: number | null;
  climateOn: number | null;
  /** Front seat heat level reported by the car (0–3). */
  seatHeatLeft: number | null;
  seatHeatRight: number | null;
  /** Heated steering wheel state (0/1). */
  steeringHeat: number | null;
  charging: number | null;
  /** Raw bmsChrgSts code (1/3 = AC, 10/12 = DC, 11 = off-board). */
  chargeCode: number | null;
  gunConnected: number | null;
  chargingPowerKw: number | null;
  chargingVoltageV: number | null;
  chargingCurrentA: number | null;
  /** On-board charger AC input (voltage/current), when the car reports it. */
  chargeAcVoltageV: number | null;
  chargeAcCurrentA: number | null;
  /** Current the car asks the charger for (bmsChrgOtptCrntReq; AC x0.1, DC x0.5). */
  chargeRequestedCurrentA: number | null;
  /** SAIC charge-current limit setting: 6/8/16 A, 0 = maximum, null = unknown. */
  chargeCurrentLimitA: number | null;
  /** Battery pre-heating state reported by the car: 1 on, 0 off, null unknown. */
  batteryHeat: number | null;
  chargeRemainingMin: number | null;
  targetSoc: number | null;
  chargingDurationMin: number | null;
  mileageSinceChargeKm: number | null;
  energySinceChargeKwh: number | null;
  batteryCapacityKwh: number | null;
  lat: number | null;
  lon: number | null;
  bytes: number;
}

export interface VehicleInput {
  vin: string;
  accountId: string;
  name?: string | null;
  brand?: string | null;
  model?: string | null;
  modelYear?: string | null;
  colour?: string | null;
  series?: string | null;
}

export interface VehicleRow {
  vin: string;
  accountId: string;
  name: string | null;
  brand: string | null;
  model: string | null;
  modelYear: string | null;
  colour: string | null;
  series: string | null;
  active: number;
  supportsCharging: number;
  createdAt: number;
}

export type VehicleTrim = 'luxury' | 'comfort' | 'other';

/** The iSmart list's `series` is the practical trim marker (Luxury, Comfort…). */
export function vehicleTrim(vehicle: VehicleRow): VehicleTrim {
  const text = `${vehicle.series ?? ''} ${vehicle.name ?? ''} ${vehicle.model ?? ''}`.toLowerCase();
  // MG4 series codes: EH32S = Luxury, EH32L = Comfort.
  if (text.includes('luxury') || /\beh32\s*s\b/.test(text)) return 'luxury';
  if (text.includes('comfort') || /\beh32\s*l\b/.test(text)) return 'comfort';
  return 'other';
}

/**
 * AC setpoint range. MG4 (EH32 / AH4EM) is 17–33 °C; the default for the other
 * models seen so far is 16–28 °C. The command index is `temp - 14` for both.
 */
export function climateRangeFor(vehicle: VehicleRow): { min: number; max: number } {
  const text = `${vehicle.model ?? ''} ${vehicle.name ?? ''}`.toLowerCase();
  if (text.includes('mg4')) return { min: 17, max: 33 };
  return { min: 16, max: 28 };
}

export type DataFreshness = 'live' | 'cached' | 'failed' | 'unknown';

export interface PollState {
  vin: string;
  lastPollAt: number | null;
  nextPollAt: number | null;
  lastOkAt: number | null;
  failures: number;
  chargingFails: number;
  chargingProbeAt: number | null;
  lastError: string | null;
  lastSource: SampleSource | null;
  reachability: 'awake' | 'likely_asleep' | 'unreachable' | 'unknown';
  /** Whether the last read was a fresh live status, an unchanged copy, or failed. */
  freshness: DataFreshness;
}

export interface UsageTotals {
  requests: number;
  bytes: number;
  polls: number;
  live: number;
  cached: number;
  errors: number;
}

export interface StorageStats {
  samples: number;
  bytes: number;
  oldest: number | null;
  newest: number | null;
  perDay: { day: string; samples: number; bytes: number }[];
}

export interface PollOutcome {
  vin: string;
  ok: boolean;
  source: SampleSource;
  error?: string;
  authFailed?: boolean;
  skipped?: boolean;
  accountId?: string;
}

export interface PollSummary {
  at: number;
  outcomes: PollOutcome[];
  requests: number;
  bytes: number;
}

/** How the app should describe a vehicle in lists: "MG4 · 34 ABC 123". */
export function vehicleTitle(vehicle: VehicleRow): string {
  const model = [vehicle.brand, vehicle.model].filter(Boolean).join(' ');
  return vehicle.name?.trim() || model || vehicle.vin.slice(-7);
}

import type { PressureUnit } from './types';

export type AutomationActionType =
  | 'charge_start'
  | 'charge_stop'
  | 'climate_on'
  | 'climate_off'
  | 'defrost'
  | 'heated_seats'
  | 'heated_seats_rear'
  | 'steering_wheel_heat'
  | 'target_soc'
  | 'charge_current'
  | 'battery_heat_on'
  | 'battery_heat_off';

export interface AutomationAction {
  type: AutomationActionType;
  temperature?: number;
  seatLeft?: number;
  seatRight?: number;
  seatRearLeft?: number;
  seatRearRight?: number;
  steeringHeat?: number;
  targetSoc?: number;
  currentLimitA?: number;
}

export type AutomationConditionField = 'soc' | 'outsideTemp';
export type AutomationCompareOp = 'lt' | 'lte' | 'gt' | 'gte';

export interface AutomationCondition {
  field: AutomationConditionField;
  op: AutomationCompareOp;
  value: number;
}

export interface Automation {
  id: number;
  userId: string;
  vin: string;
  name: string | null;
  kind: string;
  time: string;
  days: number[];
  actions: AutomationAction[];
  conditions: AutomationCondition[];
  enabled: boolean;
  lastFiredKey: string | null;
  createdAt: number;
}

export interface QuickAction {
  name: string;
  actions: AutomationAction[];
}

export interface MobileMembershipVehicle {
  vin: string;
  status: 'trial' | 'active' | 'expired';
  unlimited: boolean;
  trialActive?: boolean;
  trialEndsAt: number;
  paidUntil?: number | null;
  effectiveUntil: number | null;
}

export interface MobileMembershipData {
  status: 'frozen' | 'trial' | 'active' | 'none';
  unlimited: boolean;
  trialActive: boolean;
  vehicles: MobileMembershipVehicle[];
}

export interface MobileSettingsData {
  email: string;
  isAdmin: boolean;
  createdAt: number;
  lastLoginAt: number | null;
  mode: 'local' | 'server';
  /** Device-local usage without an MG Takip server account. */
  localOnly?: boolean;
  demo: boolean;
  /** Shared/public demo profile (Kayıt olmadan demoyu gör). */
  publicDemo?: boolean;
  /** Admin read-only watch view; hides editable security forms. */
  readOnly?: boolean;
  /** Subscription/trial summary for real vehicles (local cache or server sync). */
  membership?: MobileMembershipData | null;
  /** Active real vehicles known locally; used only when membership cache is absent. */
  realVehicleCount?: number;
  account: {
    usernameMasked: string;
    usernameIsEmail: boolean;
    regionLabel: string;
    status: 'ok' | 'auth_failed' | 'unknown';
    lastError: string | null;
  } | null;
  allowWrite: boolean;
  allowSensitive: boolean;
  shareWithAdmin: boolean;
  idleMin: number;
  idleOff: boolean;
  chargingMin: number;
  chargingOff: boolean;
  poweredMin: number;
  poweredOff: boolean;
  holidayMin: number;
  holiday: boolean;
  quietEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  retentionDays: number;
  cacheWatchMin: number;
  pressureUnit: PressureUnit;
  dataPaused: boolean;
  saveLocations: boolean;
  abrpEnabled: boolean;
  abrpToken: string;
  abrpApiKey: string;
  abrpLastAt: number;
  abrpLastError: string | null;
  voiceToken: string;
  voiceScopes: string[];
  storage: {
    samples: number;
    bytes: number;
    oldest: number | null;
  };
  usage: {
    requests: number;
    bytes: number;
    errors: number;
  };
  vehicles: Array<{
    vin: string;
    title: string;
    minTemp: number;
    maxTemp: number;
    colour?: string | null;
    colorOverride?: string | null;
    colorHex?: string;
    customImage?: string | null;
  }>;
}

export interface MobileScheduleData {
  vin: string;
  vehicleTitle: string;
  vehicles: Array<{ vin: string; title: string }>;
  minTemp: number;
  maxTemp: number;
  allowWrite: boolean;
  rules: Automation[];
  quick: QuickAction | null;
  allowedActions: string[];
}

export interface MobileActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  token?: string;
  email?: string;
}

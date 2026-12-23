import { ACTION_LABELS } from '@/lib/automation-labels';
import type {
  MobileMembershipData,
  MobileScheduleData,
  MobileSettingsData,
} from '@/lib/mobile-types';
import { loadTeslaView, type LocalViewUser, type TeslaViewDataProps } from '../core/tesla-view';
import { regionByKey, type RegionKey } from '../core/saic/regions';
import { vehicleColorHex } from '@/lib/vehicle-color';
import { maskUsername } from '../core/format';
import { climateRangeFor, vehicleTitle } from '../core/types';
import type { TeslaScreenName } from '@/components/TeslaApp';
import {
  effectiveVehicleTrim,
  getCapability,
  getQuickAction,
  getSettings,
  getVehicleColorOverride,
  getVehicleImage,
  isDemoVin,
  metaGet,
  oldestSampleTs,
  pendingCommandJobCount,
  selectedVehicleVin,
  unsupportedAutomationActions,
  visibleVehicles,
} from './repo';
import { getLocalState, sampleCount } from './store';

export function localViewUser(): LocalViewUser {
  const profile = getLocalState().profile;
  const ismart = profile.ismart;
  return {
    id: profile.userId ?? 'local',
    email: profile.email ?? ismart?.username ?? 'Yerel hesap',
    isAdmin: Boolean(profile.isAdmin),
  };
}

export function buildLocalTeslaView(
  screen: TeslaScreenName,
  options: { vin?: string; range?: string; metrics?: string } = {},
): { kind: 'ready'; props: TeslaViewDataProps } | { kind: 'empty'; reason: string } {
  const user = localViewUser();
  return loadTeslaView({
    user,
    viewer: user,
    screen,
    vin: options.vin ?? selectedVehicleVin(),
    range: options.range,
    metrics: options.metrics,
  });
}

function bytesApprox(): number {
  return sampleCount() * 450 + 24_000;
}

export function buildLocalSettingsData(): MobileSettingsData {
  const state = getLocalState();
  const settings = getSettings();
  const profile = state.profile;
  const ismart = profile.ismart;
  const vehicles = visibleVehicles();
  const region = ismart ? regionByKey((ismart.region as RegionKey) ?? 'TR') : null;
  const membership = metaGet<MobileMembershipData | null>('membership.data', null);
  const realVehicleCount = state.vehicles.filter(
    (vehicle) => vehicle.active === 1 && !isDemoVin(vehicle.vin),
  ).length;
  return {
    email: profile.email ?? ismart?.username ?? 'Yerel hesap',
    isAdmin: Boolean(profile.isAdmin),
    createdAt: profile.createdAt ?? ismart?.lastLoginAt ?? 0,
    lastLoginAt: profile.lastLoginAt ?? ismart?.lastLoginAt ?? null,
    mode: profile.mode,
    localOnly: Boolean(profile.localOnly && !profile.email),
    demo: state.settings.demo,
    publicDemo: profile.userId === 'local-demo' || profile.userId === 'public-demo',
    readOnly: false,
    membership,
    realVehicleCount,
    account: ismart
      ? {
          usernameMasked: maskUsername(ismart.username, ismart.usernameIsEmail),
          usernameIsEmail: ismart.usernameIsEmail,
          regionLabel: region?.label ?? ismart.region,
          status: ismart.status,
          lastError: ismart.lastError,
        }
      : null,
    allowWrite: settings.allowWrite,
    allowSensitive: settings.allowSensitive,
    shareWithAdmin: settings.shareWithAdmin,
    idleMin: settings.idleMin,
    idleOff: settings.idleOff,
    chargingMin: settings.chargingMin,
    chargingOff: settings.chargingOff,
    poweredMin: settings.poweredMin,
    poweredOff: settings.poweredOff,
    holidayMin: settings.holidayMin,
    holiday: settings.holiday,
    quietEnabled: settings.quietEnabled,
    quietStart: settings.quietStart,
    quietEnd: settings.quietEnd,
    retentionDays: settings.retentionDays,
    cacheWatchMin: settings.cacheWatchMin,
    pressureUnit: settings.pressureUnit,
    dataPaused: settings.dataPaused,
    saveLocations: settings.saveLocations,
    abrpEnabled: settings.abrpEnabled,
    abrpToken: settings.abrpToken,
    abrpApiKey: settings.abrpApiKey,
    abrpLastAt: metaGet<number>(`abrp.lastAt.${userKey()}`, 0),
    abrpLastError: metaGet<string | null>(`abrp.lastError.${userKey()}`, null),
    voiceToken: settings.voiceToken,
    voiceScopes: settings.voiceScopes,
    storage: {
      samples: sampleCount(),
      bytes: bytesApprox(),
      oldest: oldestSampleTs(),
    },
    usage: {
      requests: sampleCount(),
      bytes: bytesApprox(),
      errors: 0,
    },
    vehicles: vehicles.map((vehicle) => {
      const range = climateRangeFor(vehicle);
      const colorOverride = getVehicleColorOverride(vehicle.vin);
      return {
        vin: vehicle.vin,
        title: vehicleTitle(vehicle),
        minTemp: range.min,
        maxTemp: range.max,
        colour: vehicle.colour,
        colorOverride,
        colorHex: vehicleColorHex(colorOverride ?? vehicle.colour),
        customImage: getVehicleImage(vehicle.vin),
      };
    }),
  };
}

function userKey(): string {
  const profile = getLocalState().profile;
  return profile.userId ?? profile.ismart?.username ?? 'local';
}

export function buildLocalScheduleData(vin?: string): MobileScheduleData | null {
  const state = getLocalState();
  const vehicles = visibleVehicles();
  const targetVin = vin ?? selectedVehicleVin();
  const vehicle = vehicles.find((item) => item.vin === targetVin) ?? vehicles[0] ?? null;
  if (!vehicle) return null;
  const range = climateRangeFor(vehicle);
  const blocked = unsupportedAutomationActions('local', vehicle);
  const allowedActions = Object.keys(ACTION_LABELS).filter((type) => !blocked.has(type));
  const quick = getQuickAction('local', vehicle.vin);
  return {
    vin: vehicle.vin,
    vehicleTitle: vehicleTitle(vehicle),
    vehicles: vehicles.map((item) => ({ vin: item.vin, title: vehicleTitle(item) })),
    minTemp: range.min,
    maxTemp: range.max,
    allowWrite: state.settings.allowWrite,
    rules: state.automations.filter((rule) => rule.vin === vehicle.vin),
    quick,
    allowedActions,
  };
}

export function localMembershipSummary() {
  const state = getLocalState();
  const vehicles = visibleVehicles();
  return {
    vehicleCount: vehicles.length,
    pendingJobs: vehicles.reduce(
      (total, vehicle) => total + pendingCommandJobCount('local', vehicle.vin),
      0,
    ),
    sampleCount: sampleCount(),
  };
}

export { effectiveVehicleTrim, getCapability };

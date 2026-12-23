import { vehicleTitle } from '../core/types';
import {
  getSettings,
  getVehicleImage,
  resolveVehicleColorHex,
  selectedVehicleVin,
  visibleVehicles,
} from './repo';
import { syncServerNow } from './server-sync';
import { getLocalState, latestSampleFor, metaGet, metaSet } from './store';

export interface WidgetSnapshot {
  empty: boolean;
  title?: string;
  message?: string;
  vin?: string;
  colourHex?: string;
  hasCustomImage?: boolean;
  soc?: number | null;
  rangeKm?: number | null;
  locked?: number | null;
  climateOn?: number | null;
  charging?: boolean;
  gunConnected?: boolean;
  driving?: boolean;
  chargingPowerKw?: number | null;
  chargeRemainingMin?: number | null;
  updatedAt?: number | null;
  demo?: boolean;
  profileMode?: string;
  lockCommand?: string;
  lockLabel?: string;
  lockEnabled?: boolean;
  climateCommand?: string;
  climateLabel?: string;
  climateEnabled?: boolean;
  chargeCommand?: string;
  chargeLabel?: string;
  chargeEnabled?: boolean;
}

export function buildWidgetSnapshot(preferredVin?: string | null): WidgetSnapshot {
  const state = getLocalState();
  const profile = state.profile;
  const isLocalDemo = profile.mode === 'local' && state.settings.demo;
  if (
    (!profile.email && !profile.ismart && !isLocalDemo) ||
    (profile.mode === 'server' && profile.frozen)
  ) {
    return { empty: true };
  }
  const vehicles = visibleVehicles();
  if (vehicles.length === 0) {
    return {
      empty: true,
      title: 'MG Takip',
      message: isLocalDemo ? 'Demo aracı yok' : 'Araç bağlı değil',
    };
  }

  const savedVin = preferredVin || selectedVehicleVin() || metaGet<string>('widget.vin', '');
  let vehicle = vehicles.find((item) => item.vin === savedVin) ?? vehicles[0];
  if (preferredVin && vehicles.some((item) => item.vin === preferredVin)) {
    metaSet('widget.vin', preferredVin);
    vehicle = vehicles.find((item) => item.vin === preferredVin) ?? vehicle;
  } else if (!vehicles.some((item) => item.vin === savedVin)) {
    metaSet('widget.vin', vehicle.vin);
  }
  const sample = latestSampleFor(vehicle.vin);

  const settings = getSettings();
  const canWrite = settings.allowWrite;
  const locked = sample?.locked ?? null;
  const climateOn = sample?.climateOn ?? null;
  const charging = sample?.charging === 1;
  const driving = (sample?.speedKmh ?? 0) > 0.5 || sample?.engineOn === 1;
  const lockCommand = locked === 1 ? 'unlock' : 'lock';
  const climateCommand = climateOn === 1 ? 'climate_off' : 'climate_on';
  const chargeCommand = charging ? 'charge_stop' : 'charge_start';
  const allowSensitive = settings.allowSensitive;

  return {
    empty: false,
    vin: vehicle.vin,
    title: vehicleTitle(vehicle),
    colourHex: resolveVehicleColorHex(vehicle.vin, vehicle.colour),
    hasCustomImage: Boolean(getVehicleImage(vehicle.vin)),
    soc: sample?.soc ?? null,
    rangeKm: sample?.rangeKm ?? null,
    locked,
    climateOn,
    charging,
    gunConnected: sample?.gunConnected === 1,
    driving,
    chargingPowerKw: sample?.chargingPowerKw ?? null,
    chargeRemainingMin: sample?.chargeRemainingMin ?? null,
    updatedAt:
      sample?.ts ?? profile.ismart?.lastLoginAt ?? profile.serverSyncedAt ?? null,
    demo: isLocalDemo,
    profileMode: profile.mode,
    lockCommand,
    lockLabel: locked === 1 ? 'Kilidi aç' : 'Kilitle',
    lockEnabled: canWrite && (locked === 1 ? allowSensitive : true),
    climateCommand,
    climateLabel: climateOn === 1 ? 'Klima kapat' : 'Klima aç',
    climateEnabled: canWrite,
    chargeCommand,
    chargeLabel: charging ? 'Şarjı durdur' : 'Şarjı başlat',
    chargeEnabled: canWrite,
  };
}

function latestMatchingJob(vin: string, command: string) {
  let latest = null;
  for (const job of getLocalState().commandJobs) {
    if (job.vin !== vin || job.command !== command) continue;
    if (!latest || job.id > latest.id) latest = job;
  }
  return latest;
}

function isActiveJob(status: string): boolean {
  return status === 'pending' || status === 'running';
}

export function widgetCommandBaseline(vin: string, command: string): number {
  return latestMatchingJob(vin, command)?.id ?? 0;
}

/** Keeps the native sending indicator up until the command job leaves the queue. */
export async function waitForWidgetCommand(
  vin: string,
  command: string,
  baselineId: number,
  timeoutMs = 8000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let targetId: number | null = null;
  let lastSync = Date.now();
  for (;;) {
    const state = getLocalState();
    let latest = null;
    for (const job of state.commandJobs) {
      if (job.vin !== vin || job.command !== command) continue;
      if (!latest || job.id > latest.id) latest = job;
    }
    if (targetId === null && latest) {
      if (latest.id > baselineId || (isActiveJob(latest.status) && latest.id === baselineId)) {
        targetId = latest.id;
      }
    }
    if (targetId !== null) {
      const tracked = state.commandJobs.find((job) => job.id === targetId);
      if (!tracked || !isActiveJob(tracked.status)) return;
    }
    if (Date.now() >= deadline) return;
    if (
      state.profile.mode === 'server' &&
      state.profile.serverSyncedAt !== null &&
      Date.now() - lastSync >= 650
    ) {
      lastSync = Date.now();
      await syncServerNow().catch(() => null);
      continue;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }
}

export function watchWidgetCommand(
  vin: string,
  command: string,
  baselineId: number,
  timeoutMs = 120_000,
): void {
  const startedAt = Date.now();
  let lastKey = '';
  let lastSync = 0;
  const hasActive = () => {
    const state = getLocalState();
    let latest = null;
    for (const job of state.commandJobs) {
      if (job.vin !== vin || job.command !== command) continue;
      if (!latest || job.id > latest.id) latest = job;
    }
    if (!latest) return false;
    if (latest.id < baselineId) return false;
    return isActiveJob(latest.status) || latest.status === 'verifying';
  };
  if (!hasActive()) return;
  const timer = window.setInterval(() => {
    const state = getLocalState();
    let latest = null;
    for (const job of state.commandJobs) {
      if (job.vin !== vin || job.command !== command) continue;
      if (!latest || job.id > latest.id) latest = job;
    }
    const sample = latestSampleFor(vin);
    const key = [
      sample?.ts ?? 0,
      sample?.charging ?? '',
      sample?.locked ?? '',
      sample?.climateOn ?? '',
      sample?.seatHeatLeft ?? '',
      sample?.seatHeatRight ?? '',
      latest?.status ?? '',
    ].join('|');
    if (key !== lastKey) {
      lastKey = key;
      syncWidgetSnapshot();
    }
    const active = latest ? isActiveJob(latest.status) || latest.status === 'verifying' : false;
    if (
      active &&
      state.profile.mode === 'server' &&
      state.profile.serverSyncedAt !== null &&
      Date.now() - lastSync >= 2500
    ) {
      lastSync = Date.now();
      void syncServerNow().catch(() => null);
    }
    if (!active || Date.now() - startedAt > timeoutMs) {
      window.clearInterval(timer);
      syncWidgetSnapshot();
    }
  }, 1200);
}

interface MgtWidgetNative {
  update?: (options: { snapshot: string }) => Promise<void>;
  setVehicleImage?: (options: { vin: string; dataUrl: string }) => Promise<void>;
}

function widgetNative(): MgtWidgetNative | undefined {
  return (window as unknown as { Capacitor?: { Plugins?: { MgtWidget?: MgtWidgetNative } } })
    .Capacitor?.Plugins?.MgtWidget;
}

export function syncWidgetSnapshot(preferredVin?: string | null): void {
  const plugin = widgetNative();
  if (!plugin?.update) return;
  try {
    void plugin
      .update({ snapshot: JSON.stringify(buildWidgetSnapshot(preferredVin)) })
      .catch(() => undefined);
  } catch {
    // Widget is optional; web/dev builds have no native plugin.
  }
}

/** Copies one vehicle photo to the native widget file (or clears it). */
export async function syncWidgetVehicleImage(vin: string): Promise<void> {
  const plugin = widgetNative();
  if (!plugin?.setVehicleImage) return;
  try {
    await plugin.setVehicleImage({ vin, dataUrl: getVehicleImage(vin) ?? '' });
  } catch {
    // The app still keeps the photo; the widget falls back to the stock car.
  }
}

/** Re-applies saved vehicle photos after app start, in case files were cleared. */
export async function syncWidgetVehicleImages(): Promise<void> {
  const plugin = widgetNative();
  if (!plugin?.setVehicleImage) return;
  const images = getLocalState().vehicleImages;
  await Promise.all(
    Object.entries(images).map(([vin, dataUrl]) =>
      plugin.setVehicleImage!({ vin, dataUrl }).catch(() => undefined),
    ),
  );
}

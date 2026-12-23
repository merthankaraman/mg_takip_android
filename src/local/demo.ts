import {
  DEMO_DAYS,
  DEMO_STEP_MINUTES,
  DEMO_VEHICLES,
  demoBackfill,
  demoSampleAt,
} from '../core/demo';
import type { Sample, VehicleRow } from '../core/types';
import { buildChargeSessions } from '../core/charging';
import { COMMAND_LABELS, type CommandKind } from '../core/saic/commands';
import {
  appendEvent,
  flushLocalStore,
  getLocalSecret,
  getLocalState,
  insertLocalSample,
  latestSampleFor,
  metaGet,
  metaSet,
  notifyLocalStore,
  resetLocalStoreState,
  saveJobs,
  saveProfile,
  saveSettings,
  saveVehicles,
  setLocalSecret,
  upsertSamplesBulk,
} from './store';
import {
  getChargeEnergy,
  getChargeUnitPrice,
  getPollState,
  getSettings,
  savePollState,
  setChargeEnergy,
  setChargeUnitPrice,
} from './repo';

export function isLocalDemo(): boolean {
  return getLocalState().profile.mode === 'local' && getSettings().demo;
}

function demoVehicles(now: number): VehicleRow[] {
  // Demo without an account shows the single Luxury MG4; the three-car fleet is admin-only.
  return DEMO_VEHICLES.slice(0, 1).map((vehicle) => ({
    vin: vehicle.vin,
    accountId: 'local-demo',
    name: vehicle.name ?? null,
    brand: vehicle.brand ?? null,
    model: vehicle.model ?? null,
    modelYear: vehicle.modelYear ?? null,
    colour: vehicle.colour ?? null,
    series: vehicle.series ?? null,
    active: 1,
    supportsCharging: 1,
    createdAt: now,
  }));
}

export async function startLocalDemo(preserveAccount = false): Promise<void> {
  const before = getLocalState().profile;
  const keepAccount =
    preserveAccount &&
    Boolean(before.email && before.userId && before.userId !== 'local-demo');
  const accountToken = keepAccount ? getLocalSecret('account_token') : '';
  await resetLocalStoreState();
  const now = Date.now();
  const vehicles = demoVehicles(now);
  if (keepAccount && accountToken) {
    await setLocalSecret('account_token', accountToken);
  }
  saveProfile({
    mode: 'local',
    localOnly: false,
    email: keepAccount ? (before.email ?? 'demo@mgtakip.local') : 'demo@mgtakip.local',
    userId: keepAccount ? (before.userId ?? 'local-demo') : 'local-demo',
    isAdmin: keepAccount ? before.isAdmin : false,
    createdAt: keepAccount ? (before.createdAt ?? now) : now,
    lastLoginAt: keepAccount ? (before.lastLoginAt ?? now) : now,
    ismart: null,
    frozen: false,
    frozenEmail: null,
    entitlementUntil: null,
    entitlementLease: null,
    entitlementLeaseUntil: null,
    serverSyncedAt: null,
    serverCursor: null,
  });
  saveSettings({
    demo: true,
    allowWrite: true,
    allowSensitive: true,
    shareWithAdmin: false,
    dataPaused: false,
    cacheWatchMin: 2,
    theme: 'tesla',
  });
  saveVehicles(vehicles);
  saveJobs([]);

  const allSamples: Sample[] = [];
  for (const vehicle of vehicles) {
    const history = demoBackfill(
      vehicle.vin,
      DEMO_DAYS,
      DEMO_STEP_MINUTES,
      now - 25 * 60_000,
    );
    allSamples.push(...history);
    const recent: Sample[] = [];
    for (let index = 12; index >= 1; index -= 1) {
      recent.push(demoSampleAt(vehicle.vin, now - index * 2 * 60_000, true));
    }
    recent.push(demoSampleAt(vehicle.vin, now, true));
    for (const sample of recent) {
      sample.locked = 1;
      sample.engineOn = 0;
      sample.powerMode = 0;
      sample.speedKmh = 0;
      sample.handbrake = 1;
    }
    allSamples.push(...recent);
    const sessions = buildChargeSessions(
      allSamples.filter((sample) => sample.vin === vehicle.vin),
    );
    for (const session of sessions) {
      const deltaSoc =
        session.startSoc !== null && session.endSoc !== null
          ? Math.max(0, session.endSoc - session.startSoc)
          : 0;
      const baseEnergy = deltaSoc > 0.1 ? (deltaSoc / 100) * 61.7 * 1.06 : 8.4;
      const energy = Math.round(Math.max(1, baseEnergy + (session.acDc === 'DC' ? 1.2 : 0.5)) * 10) / 10;
      const dayVariant = Math.floor(session.startTs / 86_400_000) % 3;
      const unitPrice =
        session.acDc === 'DC' ? 12.6 : Math.round((7.4 + dayVariant * 0.3) * 10) / 10;
      setChargeEnergy('local', vehicle.vin, session.startTs, energy);
      setChargeUnitPrice('local', vehicle.vin, session.startTs, unitPrice);
    }
    savePollState('local', {
      vin: vehicle.vin,
      lastPollAt: now,
      nextPollAt: now + 15 * 60_000,
      lastOkAt: now,
      failures: 0,
      chargingFails: 0,
      chargingProbeAt: null,
      lastError: null,
      lastSource: 'demo',
      reachability: 'awake',
      freshness: 'live',
    });
  }
  upsertSamplesBulk(allSamples, true);
  appendEvent('demo', `Demo verisi oluşturuldu: ${vehicles.length} araç.`);
  await flushLocalStore();
  notifyLocalStore();
}

function demoAcChargingValues(acPowerKw = 7.2) {
  const acVoltageV = 232;
  const acCurrentA = Math.round(((acPowerKw * 1000) / acVoltageV) * 10) / 10;
  const actualAcPowerKw = (acVoltageV * acCurrentA) / 1000;
  const batteryPowerKw = Math.max(0.5, actualAcPowerKw - 0.5);
  const batteryVoltageV = 380;
  const batteryCurrentA = (batteryPowerKw * 1000) / batteryVoltageV;
  return {
    charging: 1,
    gunConnected: 1,
    chargeCode: 1,
    chargingPowerKw: Math.round(batteryPowerKw * 1000) / 1000,
    chargingVoltageV: batteryVoltageV,
    chargingCurrentA: Math.round(batteryCurrentA * 10) / 10,
    chargeAcVoltageV: acVoltageV,
    chargeAcCurrentA: acCurrentA,
    chargeRequestedCurrentA: Math.round(batteryCurrentA * 10) / 10,
  };
}

function applyOverrides(vin: string, sample: Sample): Sample {
  const next = { ...sample };
  const climate = metaGet<boolean | null>(`demoClimate.${vin}`, null);
  if (climate !== null) next.climateOn = climate ? 1 : 0;
  const locked = metaGet<boolean | null>(`demoLocked.${vin}`, null);
  if (locked !== null) next.locked = locked ? 1 : 0;
  const seats = metaGet<{ left: number; right: number } | null>(`demoSeats.${vin}`, null);
  if (seats) {
    next.seatHeatLeft = seats.left;
    next.seatHeatRight = seats.right;
  }
  const steering = metaGet<boolean | null>(`demoSteering.${vin}`, null);
  if (steering !== null) next.steeringHeat = steering ? 1 : 0;
  const target = metaGet<number | null>(`demoTargetSoc.${vin}`, null);
  if (target !== null) next.targetSoc = target;
  const chargeLimit = metaGet<number | null>(`demoChargeCurrentA.${vin}`, null);
  if (chargeLimit !== null) next.chargeCurrentLimitA = chargeLimit;
  const charge = metaGet<boolean | null>(`demoCharging.${vin}`, null);
  if (charge !== null) {
    if (charge) {
      next.chargeCode = next.chargeCode ?? 1;
      Object.assign(next, demoAcChargingValues(7.2));
    } else {
      next.charging = 0;
      next.chargeCode = null;
      next.gunConnected = 0;
      next.chargingPowerKw = null;
      next.chargingVoltageV = null;
      next.chargingCurrentA = null;
      next.chargeAcVoltageV = null;
      next.chargeAcCurrentA = null;
      next.chargeRequestedCurrentA = null;
      next.chargeRemainingMin = null;
    }
  }
  return next;
}

function insertDemoSample(vin: string, patch: Partial<Sample>): void {
  const latest = latestSampleFor(vin);
  if (!latest) return;
  const ts = Math.max(Date.now(), latest.ts + 1);
  insertLocalSample({
    ...latest,
    ...patch,
    vin,
    ts,
    statusTs: Math.floor(ts / 1000),
    source: 'demo',
  });
}

export function applyLocalDemoCommand(
  vin: string,
  command: CommandKind,
  payload: Record<string, unknown>,
): string {
  const message = 'Demo modu: komut gerçek araca gönderilmedi.';
  if (command === 'lock' || command === 'unlock') {
    const locked = command === 'lock';
    metaSet(`demoLocked.${vin}`, locked);
    insertDemoSample(vin, { locked: locked ? 1 : 0 });
  } else if (command === 'climate_on') {
    metaSet(`demoClimate.${vin}`, true);
    metaSet(`climateTemp.local-demo.${vin}`, Number(payload.temperatureC ?? 22));
    insertDemoSample(vin, { climateOn: 1 });
  } else if (command === 'climate_off' || command === 'defrost') {
    metaSet(`demoClimate.${vin}`, command === 'defrost');
    insertDemoSample(vin, { climateOn: command === 'defrost' ? 1 : 0 });
  } else if (command === 'charge_start' || command === 'charge_stop') {
    const charging = command === 'charge_start';
    metaSet(`demoCharging.${vin}`, charging);
    insertDemoSample(
      vin,
      charging
        ? {
            ...demoAcChargingValues(7.2),
            chargeRemainingMin: 60,
          }
        : {
            charging: 0,
            gunConnected: 0,
            chargeCode: null,
            chargingPowerKw: null,
            chargingVoltageV: null,
            chargingCurrentA: null,
            chargeAcVoltageV: null,
            chargeAcCurrentA: null,
            chargeRequestedCurrentA: null,
            chargeRemainingMin: null,
          },
    );
  } else if (command === 'heated_seats') {
    const left = Math.min(3, Math.max(0, Math.round(Number(payload.seatLeft ?? 0))));
    const right = Math.min(3, Math.max(0, Math.round(Number(payload.seatRight ?? 0))));
    metaSet(`demoSeats.${vin}`, { left, right });
    insertDemoSample(vin, { seatHeatLeft: left, seatHeatRight: right });
  } else if (command === 'heated_seats_rear') {
    insertDemoSample(vin, {
      seatHeatLeft: Number(payload.seatRearLeft ?? 0),
      seatHeatRight: Number(payload.seatRearRight ?? 0),
    });
  } else if (command === 'steering_wheel_heat') {
    const on = Number(payload.steeringHeat ?? 0) > 0;
    metaSet(`demoSteering.${vin}`, on);
    insertDemoSample(vin, { steeringHeat: on ? 1 : 0 });
  } else if (command === 'target_soc') {
    const soc = Math.min(100, Math.max(40, Math.round(Number(payload.targetSoc ?? 80))));
    metaSet(`demoTargetSoc.${vin}`, soc);
    insertDemoSample(vin, { targetSoc: soc });
  } else if (command === 'charge_current') {
    const amps = Number(payload.currentLimitA ?? 0);
    const value = amps === 6 || amps === 8 || amps === 16 ? amps : 0;
    metaSet(`demoChargeCurrentA.${vin}`, value);
    insertDemoSample(vin, { chargeCurrentLimitA: value });
  }
  appendEvent('command', `${COMMAND_LABELS[command] ?? command}: ${message}`, vin);
  return message;
}

export async function pollLocalDemo(): Promise<{ ok: boolean; error?: string; polled: number }> {
  const state = getLocalState();
  if (!state.settings.demo) return { ok: false, error: 'Demo modu etkin değil.', polled: 0 };
  if (state.settings.dataPaused) return { ok: false, error: 'Veri toplama durduruldu.', polled: 0 };
  const now = Date.now();
  let polled = 0;
  for (const vehicle of state.vehicles.filter(
    (item) => item.active === 1 && item.vin.startsWith('DEMO'),
  )) {
    const previous = latestSampleFor(vehicle.vin);
    const sample = applyOverrides(vehicle.vin, demoSampleAt(vehicle.vin, now, true));
    insertLocalSample(sample);
    polled += 1;
    savePollState('local', {
      ...getPollState('local', vehicle.vin),
      vin: vehicle.vin,
      lastPollAt: now,
      nextPollAt: now + (sample.charging === 1 ? 60_000 : 5 * 60_000),
      lastOkAt: now,
      failures: 0,
      lastError: null,
      lastSource: 'demo',
      reachability: 'awake',
      freshness: 'live',
    });
    if (previous && previous.charging !== sample.charging) {
      appendEvent(
        sample.charging === 1 ? 'charge_start' : 'charge_stop',
        sample.charging === 1 ? 'Şarj başladı (demo).' : 'Şarj durdu (demo).',
        vehicle.vin,
      );
    }
  }
  return { ok: true, polled };
}

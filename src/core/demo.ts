import type { Sample, VehicleInput } from './types';


/**
 * Demo fleet: lets the panel be explored without an iSmart account. The daily
 * cycle is deterministic for a timestamp, so history stays consistent between
 * renders and the live poller can keep appending to it.
 *
 * The real mobile demo logic is reused verbatim (two commutes, an overnight AC
 * charge, a DC car) with a server-side seed instead of an on-device backfill.
 */

export const DEMO_DAYS = 45;
export const DEMO_STEP_MINUTES = 30;
const CAPACITY_KWH = 61.7;
const CHARGE_KW = 7.2;
const TARGET_SOC = 80;
const RANGE_AT_100 = 410;


export const DEMO_VEHICLES: VehicleInput[] = [
  {
    vin: 'DEMOMG4000000001',
    accountId: 'demo',
    name: 'Demo MG4',
    brand: 'MG',
    model: 'MG4',
    modelYear: '2023',
    colour: 'Turuncu',
    series: 'Luxury',
  },
  {
    vin: 'DEMOMGZS00000002',
    accountId: 'demo',
    name: 'Demo ZS EV',
    brand: 'MG',
    model: 'ZS EV',
    modelYear: '2022',
    colour: 'Mavi',
    series: 'Comfort',
  },
  {
    vin: 'DEMOMG5000000003',
    accountId: 'demo',
    name: 'Demo MG5',
    brand: 'MG',
    model: 'MG5',
    modelYear: '2021',
    colour: 'Kırmızı',
    series: 'Long Range',
  },
];

const noise = (ts: number, salt: number) => Math.sin(ts / 1_000_000 + salt) * 0.5;

function isDriving(minutes: number, weekday: number): boolean {
  if (weekday === 0 || weekday === 6) return minutes >= 720 && minutes < 760;
  return (minutes >= 490 && minutes < 540) || (minutes >= 1065 && minutes < 1110);
}

function socAt(minutes: number, weekday: number): number {
  const chargeRate = (CHARGE_KW / CAPACITY_KWH) * 100;
  if (minutes < 150) return Math.min(TARGET_SOC, 76.85 + (minutes / 60) * chargeRate);
  if (minutes < 490) return 80;
  if (minutes < 540) {
    const target = weekday === 0 || weekday === 6 ? 80 : 75;
    return 80 - ((minutes - 490) / 50) * (80 - target);
  }
  if (weekday === 0 || weekday === 6) return 75.4;
  if (minutes < 1065) return 75;
  if (minutes < 1110) return 75 - ((minutes - 1065) / 45) * 4;
  if (minutes < 1410) return 71;
  return Math.min(TARGET_SOC, 71 + ((minutes - 1410) / 60) * chargeRate);
}

function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

export function demoSampleAt(vin: string, ts: number, forceCharging = false): Sample {
  const date = new Date(ts);
  const minutes = minutesOfDay(date);
  const weekday = date.getDay();
  const dayIndex = Math.floor(ts / 86_400_000);

  const soc = Math.max(8, Math.min(100, socAt(minutes, weekday) + noise(ts, 1.7)));
  const driving = isDriving(minutes, weekday);
  const chargingWindow = minutes >= 1410 || minutes < 150;
  const charging = forceCharging || (chargingWindow && soc < TARGET_SOC - 0.5) ? 1 : 0;
  const dcCharging = vin.endsWith('0003');
  const rawPowerKw = charging
    ? dcCharging
      ? 45 + noise(ts, 8.3) * 0.6
      : forceCharging
        ? 7.2 + noise(ts, 2.1) * 0.12
        : Math.max(0, CHARGE_KW * (soc > 76 ? 0.55 : 1) + noise(ts, 2.1) * 0.15)
    : 0;
  const acCurrentRounded =
    charging && !dcCharging ? Math.round((rawPowerKw * 1000 / 232) * 10) / 10 : null;
  const acInputPower =
    acCurrentRounded !== null ? (232 * acCurrentRounded) / 1000 : rawPowerKw;
  const packPowerKw = charging
    ? dcCharging
      ? rawPowerKw
      : Math.max(0.5, acInputPower - 0.5)
    : 0;
  // Demo AC charging: 380 V pack, pack power is AC power minus 0.5 kW loss.
  const voltage = charging ? (dcCharging ? 398 : 380) : null;
  const current = charging && voltage ? (packPowerKw * 1000) / voltage : null;
  const acCurrent = acCurrentRounded;
  const remainingMin = charging
    ? Math.max(1, Math.round(((TARGET_SOC - soc) / ((CHARGE_KW / CAPACITY_KWH) * 100)) * 60))
    : null;
  const weekend = weekday === 0 || weekday === 6;
  const driveWindows: [number, number][] = weekend ? [[720, 760]] : [[490, 540], [1065, 1110]];
  const perDriveKm = weekend ? 9 : 13;
  let progressKm = 0;
  for (const [start, end] of driveWindows) {
    progressKm += Math.min(1, Math.max(0, (minutes - start) / (end - start))) * perDriveKm;
  }
  const dailyKm = perDriveKm * driveWindows.length;
  const kmSinceCharge = (dayIndex % 6) * 26 + progressKm;
  const odometer = 18_420 + (dayIndex % 420) * dailyKm + progressKm;
  const extTemp = 14 + 5.5 * Math.sin(((minutes - 480) / 1440) * Math.PI * 2) + noise(ts, 4.4);

  return {
    vin,
    ts,
    source: 'demo',
    statusTs: Math.floor(ts / 1000),
    soc: Math.round(soc * 10) / 10,
    rangeKm: Math.round(soc * (RANGE_AT_100 / 100) * 10) / 10,
    fuelPct: null,
    fuelRangeKm: null,
    odometerKm: Math.round(odometer * 10) / 10,
    auxV: driving ? 13.9 : 12.5 + noise(ts, 5.1) * 0.12,
    extTempC: Math.round(extTemp * 10) / 10,
    intTempC: Math.round((extTemp + (driving ? 6 : 2)) * 10) / 10,
    tyreFlBar: 2.44 + noise(ts, 6.1) * 0.02,
    tyreFrBar: 2.42 + noise(ts, 6.2) * 0.02,
    tyreRlBar: 2.38 + noise(ts, 6.3) * 0.02,
    tyreRrBar: 2.39 + noise(ts, 6.4) * 0.02,
    locked: driving ? 0 : 1,
    doorsOpen: 0,
    windowsOpen: 0,
    doorsOpenMask: 0,
    windowsOpenMask: 0,
    bonnetOpen: 0,
    bootOpen: 0,
    sunroofOpen: 0,
    handbrake: driving ? 0 : 1,
    engineOn: driving ? 1 : 0,
    powerMode: driving ? 2 : 0,
    speedKmh: driving ? Math.round((35 + 45 * Math.abs(noise(ts, 7.1))) * 10) / 10 : 0,
    journeyId: driving ? 1000 + (dayIndex % 300) : null,
    journeyDistanceKm: driving ? Math.round(progressKm * 10) / 10 : null,
    climateOn: minutes >= 485 && minutes < 515 ? 1 : 0,
    seatHeatLeft: 0,
    seatHeatRight: 0,
    steeringHeat: 0,
    charging,
    chargeCode: charging ? (dcCharging ? 10 : 1) : null,
    gunConnected: forceCharging || chargingWindow ? 1 : 0,
    chargingPowerKw: charging ? Math.round(packPowerKw * 1000) / 1000 : null,
    chargingVoltageV: voltage ? Math.round(voltage * 10) / 10 : null,
    chargingCurrentA: current ? Math.round(current * 10) / 10 : null,
    chargeAcVoltageV: charging && !dcCharging ? 232 : null,
    chargeAcCurrentA: acCurrent ? Math.round(acCurrent * 10) / 10 : null,
    chargeRequestedCurrentA: charging && voltage ? Math.round(((packPowerKw * 1000) / voltage) * 10) / 10 : null,
    chargeCurrentLimitA: dcCharging ? null : 16,
    batteryHeat: 0,
    chargeRemainingMin: remainingMin,
    targetSoc: TARGET_SOC,
    chargingDurationMin: charging
      ? Math.round(minutes >= 1410 ? minutes - 1410 : minutes + 30)
      : null,
    mileageSinceChargeKm: Math.round(kmSinceCharge * 10) / 10,
    energySinceChargeKwh: Math.round(kmSinceCharge * 0.16 * 100) / 100,
    batteryCapacityKwh: CAPACITY_KWH,
    lat: 41.043 + Math.sin(ts / 3_600_000) * 0.006,
    lon: 29.009 + Math.cos(ts / 3_600_000) * 0.008,
    bytes: 1180,
  };
}

export function demoBackfill(vin: string, days: number, stepMinutes = DEMO_STEP_MINUTES, now = Date.now()): Sample[] {
  const samples: Sample[] = [];
  const step = stepMinutes * 60_000;
  const start = Math.floor((now - days * 86_400_000) / step) * step;
  for (let ts = start; ts <= now; ts += step) {
    samples.push(demoSampleAt(vin, ts));
  }
  return samples;
}

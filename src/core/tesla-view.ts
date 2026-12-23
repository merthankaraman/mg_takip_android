import type {
  TeslaAppProps,
  TeslaScreenName,
  TeslaStat,
  TeslaTrip,
  TeslaIdle,
  TeslaTech,
  TeslaChargeSession,
  TeslaChartGroup,
  TeslaChartSeries,
  TeslaRangeOption,
} from '@/components/TeslaApp';
import type { ChartSeries } from '@/components/TimeChart';
import {
  effectiveVehicleTrim,
  getAccount,
  getCapability,
  getChargeCost,
  getChargeEnergy,
  getChargeUnitPrice,
  getQuickAction,
  getSettings,
  getVehicleColorOverride,
  getVehicleImage,
  getVirtualChargeLimit,
  latestCommandStatus,
  metaGet,
  pendingCommandJobCount,
  recentCommandJobs,
  samplesBetween,
} from '../local/repo';
import { clock, durationLabel, fixed, formatTime, hoursLabel, nextPollLabel, timeSuffix } from './format';
import {
  balanceView,
  chartViews,
  chargingView,
  drivingView,
  getContext,
  hasFuelData,
  normalizeRange,
} from './queries';
import { climateRangeFor, vehicleTitle } from './types';
import { chargeKindFromCode, sessionDurationHours, summarizeSessions } from './charging';
import { chargeSeries } from './charge-series';
import { tripDurationHours } from './trips';
import { METRIC_BY_KEY, acInputKw, chargeLossKw, type MetricKey } from './metrics';
import { pressureDecimals, pressureFromBar, pressureUnitLabel } from './units';
import { PICKER_GROUPS, TYRE_KEYS, parseMetricKeys } from './metric-groups';
import { quickActionActive } from './quick-action';

export interface LocalViewUser {
  id: string;
  email: string;
  isAdmin: boolean;
}

export type TeslaViewDataProps = Omit<
  TeslaAppProps,
  | 'demoPreview'
  | 'exitDemoAction'
  | 'quickAction'
  | 'stopWatchAction'
  | 'watchingEmail'
  | 'commandAction'
  | 'comfortAction'
  | 'seatAction'
  | 'virtualLimitAction'
  | 'chargeUnitPriceAction'
  | 'chargeEnergyAction'
>;

export type TeslaViewResult =
  | { kind: 'empty'; reason: 'no-account' | 'no-vehicle' | 'no-sample' }
  | { kind: 'ready'; props: TeslaViewDataProps };

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

function dayKey(ts: number): string {
  const date = new Date(ts);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function monthKey(ts: number): string {
  const date = new Date(ts);
  return `${date.getFullYear()}-${date.getMonth()}`;
}

function monthLabel(ts: number): string {
  const value = new Date(ts).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  return value.charAt(0).toLocaleUpperCase('tr-TR') + value.slice(1);
}

/** "Bugün" / "Dün" for the two most recent days, then "14 Aralık, Pazar". */
function dayLabel(ts: number): string {
  const date = new Date(ts);
  const today = new Date();
  if (sameDay(date, today)) return 'Bugün';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (sameDay(date, yesterday)) return 'Dün';
  return date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
}


export function loadTeslaView({
  user,
  viewer,
  screen,
  vin,
  range,
  metrics,
}: {
  user: LocalViewUser;
  viewer: LocalViewUser;
  screen: TeslaScreenName;
  vin?: string;
  range?: string;
  metrics?: string;
}): TeslaViewResult {
  const demoPreview = false;
  const account = getAccount(user.id);
  const settings = getSettings(user.id);
  const { vehicles, vehicle, sample, state } = getContext(user.id, vin);
  if (!account && !settings.demo) return { kind: 'empty', reason: 'no-account' };
  if (!vehicle) return { kind: 'empty', reason: 'no-vehicle' };
  if (!sample) return { kind: 'empty', reason: 'no-sample' };
  const charging = sample.charging === 1;
  const quick = getQuickAction(user.id, vehicle.vin);
  const quickActive = quick ? quickActionActive(quick.actions, sample) : false;
  const moving = (sample.speedKmh ?? 0) > 0;
  const powered = sample.engineOn === 1 || (sample.powerMode ?? 0) > 0;
  const climate = sample.climateOn === 1;
  const gunConnected = sample.gunConnected === 1;
  const chargeKind = chargeKindFromCode(sample.chargeCode ?? null);
  const lastClimateTemp = metaGet<number>(`climateTemp.${user.id}.${vehicle.vin}`, 22);
  const trim = effectiveVehicleTrim(user.id, vehicle);
  const isComfort = trim === 'comfort';
  const seatCapability = getCapability(user.id, vehicle, 'frontSeatHeat');
  const showSeats =
    trim !== 'comfort' &&
    (seatCapability === 'yes' || (seatCapability === 'unknown' && trim === 'luxury'));
  const virtualLimit = getVirtualChargeLimit(user.id, vehicle.vin);
  const lastTargetSoc =
    metaGet<number | null>(`chargeTarget.${user.id}.${vehicle.vin}`, null) ??
    sample.targetSoc ??
    80;
  const targetSoc = isComfort
    ? virtualLimit.enabled
      ? virtualLimit.soc
      : null
    : (sample.targetSoc ?? lastTargetSoc);
  const chargeLimit = isComfort ? virtualLimit.soc : (sample.targetSoc ?? lastTargetSoc);
  const chargeFinishTime = sample.chargeRemainingMin
    ? formatTime(Date.now() + sample.chargeRemainingMin * 60_000)
    : null;
  const chargeFinishText =
    charging && chargeFinishTime
      ? `${chargeFinishTime}${timeSuffix(chargeFinishTime)} biter`
      : null;
  const chargeText = charging ? `${fixed(sample.chargingPowerKw, 1)} kW` : '';
  const climateRange = climateRangeFor(vehicle);

  const jobs = recentCommandJobs(user.id, vehicle.vin, 25);
  const pendingJobs = pendingCommandJobCount(user.id, vehicle.vin);
  const commandFeedback: Record<string, { status: string; at: number | null }> = {};
  for (const job of jobs) {
    if (!(job.command in commandFeedback)) {
      commandFeedback[job.command] = { status: job.status, at: job.finishedAt };
    }
  }
  const recentlyCommanded = jobs.some(
    (job) => job.finishedAt !== null && Date.now() - job.finishedAt < 120_000,
  );
  const justFinished = jobs.some(
    (job) => job.finishedAt !== null && Date.now() - job.finishedAt < 8_000,
  );
  const rapidPoll = metaGet<number>(`rapidPoll.${user.id}.${vehicle.vin}`, 0) > Date.now();
  const quickStartedAt = metaGet<number>(`quickStartedAt.${user.id}.${vehicle.vin}`, 0);
  const quickBusy = pendingJobs > 0 && Date.now() - quickStartedAt < 120_000;
  const commandStatus = latestCommandStatus(user.id, vehicle.vin);
  const nextPollText = state?.nextPollAt
    ? `${clock(state.nextPollAt)} · ${nextPollLabel(state.nextPollAt)}`
    : '—';

  // A generated three-quarter hero render is used on the home screen as soon as
  // it is dropped into public/cars; otherwise the top-view cutout is shown.
  // Asset URLs include the file mtime so a regenerated image or mask is picked
  // up immediately instead of a stale cached copy.
  const knownCarAssets = new Set([
    'mg4-hero.webp',
    'mg4-hero-paint.png',
    'mg4-hero-glow.webp',
    'mg4-climate.webp',
    'mg4-climate-paint.png',
    'mg4-control.webp',
    'mg4-control-paint.png',
    'mg4-control-glow.webp',
  ]);
  const carAsset = (stem: string, extensions: string[]): string | null => {
    for (const extension of extensions) {
      const name = `${stem}${extension}`;
      if (knownCarAssets.has(name)) return `/cars/${name}`;
    }
    return null;
  };

  const heroImage = carAsset('mg4-hero', ['.webp', '.png', '.jpg', '.jpeg']);
  const homeImage = getVehicleImage(vehicle.vin);
  const heroMask = heroImage ? carAsset('mg4-hero-paint', ['.png']) : null;
  const heroGlow = heroImage ? carAsset('mg4-hero-glow', ['.webp']) : null;

  // Dedicated close-up interior render for the Climate screen.
  const climateImage = carAsset('mg4-climate', ['.webp', '.png', '.jpg', '.jpeg']);
  const climateMask = climateImage ? carAsset('mg4-climate-paint', ['.png']) : null;

  // Closed-roof top view for the Control screen.
  const controlImage = carAsset('mg4-control', ['.webp', '.png', '.jpg', '.jpeg']);
  const controlMask = controlImage ? carAsset('mg4-control-paint', ['.png']) : null;
  const controlGlow = controlImage ? carAsset('mg4-control-glow', ['.webp']) : null;

  const rangeKey = normalizeRange(range);
  const withVin = (base: Record<string, string>) => {
    const query = new URLSearchParams(base);
    query.set('vin', vehicle.vin);
    return query.toString();
  };
  let rangeOptions: TeslaRangeOption[] = [];
  const chargeStatsByKind: Record<'all' | 'AC' | 'DC', TeslaStat[]> = {
    all: [],
    AC: [],
    DC: [],
  };
  let chargeCounts = { all: 0, AC: 0, DC: 0 };
  let chargeHistory: TeslaChargeSession[] = [];
  let chargeTech: TeslaTech | null = null;
  if (screen === 'charge') {
    rangeOptions = [
      { key: '7d', label: '7 gün' },
      { key: '30d', label: '30 gün' },
      { key: '90d', label: '90 gün' },
      { key: '365d', label: '1 yıl' },
    ].map((item) => ({
      ...item,
      href: `/sarj?${withVin({ range: item.key })}`,
      active: item.key === rangeKey,
    }));
    const view = chargingView(user.id, rangeKey, vehicle.vin);
    const sessions = view?.sessions ?? [];
    const recent = sessions.slice(0, 20);
    chargeCounts = {
      all: recent.length,
      AC: recent.filter((session) => session.acDc === 'AC').length,
      DC: recent.filter((session) => session.acDc === 'DC').length,
    };
    const formatEnergyTotal = (kwh: number) =>
      `${(Math.round(kwh * 100) / 100).toLocaleString('tr-TR', {
        maximumFractionDigits: 2,
      })} kWh`;
    const formatMoneyTotal = (amount: number) =>
      new Intl.NumberFormat('tr-TR', {
        style: 'currency',
        currency: 'TRY',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(amount);
    const buildChargeStats = (subset: typeof sessions): TeslaStat[] => {
      const summary = summarizeSessions(subset);
      let energyTotal = 0;
      let energyCount = 0;
      let costTotal = 0;
      let costCount = 0;
      for (const session of subset) {
        const energy = getChargeEnergy(user.id, vehicle.vin, session.startTs);
        if (energy !== null) {
          energyTotal += energy;
          energyCount += 1;
        }
        const cost = getChargeCost(user.id, vehicle.vin, session.startTs);
        if (cost !== null) {
          costTotal += cost;
          costCount += 1;
        }
      }
      return [
        { label: 'Şarj sayısı', value: String(summary.sessions) },
        { label: 'Toplam süre', value: `${Math.round(summary.totalHours)} sa` },
        {
          label: 'En yüksek güç',
          value: summary.maxKw !== null ? `${fixed(summary.maxKw, 1)} kW` : '—',
        },
        {
          label: 'Toplam alınan enerji',
          value: energyCount > 0 ? formatEnergyTotal(energyTotal) : '—',
        },
        {
          label: 'Toplam maliyet',
          value: costCount > 0 ? formatMoneyTotal(costTotal) : '—',
        },
      ];
    };
    chargeStatsByKind.all = buildChargeStats(sessions);
    chargeStatsByKind.AC = buildChargeStats(sessions.filter((session) => session.acDc === 'AC'));
    chargeStatsByKind.DC = buildChargeStats(sessions.filter((session) => session.acDc === 'DC'));
    chargeHistory = recent.map((session) => {
      const series = chargeSeries(
        samplesBetween(user.id, vehicle.vin, session.startTs, session.endTs ?? Date.now()),
      );
      return {
        key: `${session.startTs}-${session.endTs ?? 'open'}`,
        sessionStart: session.startTs,
        cost: getChargeCost(user.id, vehicle.vin, session.startTs),
        energy: getChargeEnergy(user.id, vehicle.vin, session.startTs),
        unitPrice: getChargeUnitPrice(user.id, vehicle.vin, session.startTs),
        day: dayKey(session.startTs),
        dayLabel: dayLabel(session.startTs),
        monthKey: monthKey(session.startTs),
        monthLabel: monthLabel(session.startTs),
        date: new Date(session.startTs).toLocaleDateString('tr-TR', {
          day: 'numeric',
          month: 'long',
        }),
        time: formatTime(session.startTs),
        endTime: session.endTs !== null ? formatTime(session.endTs) : null,
        duration:
          session.endTs !== null
            ? hoursLabel(sessionDurationHours(session))
            : hoursLabel((session.lastTs - session.startTs) / 3_600_000),
        soc: `${session.startSoc !== null ? `%${fixed(session.startSoc, 1)}` : '—'} → ${
          session.endSoc !== null ? `%${fixed(session.endSoc, 1)}` : '—'
        }`,
        peak: session.peakKw !== null ? `${fixed(session.peakKw, 1)} kW` : '—',
        kind: session.acDc,
        powerSeries: series.power,
        socSeries: series.soc,
      };
    });

    const acCharging = chargeKind !== 'DC';
    const acVoltage = sample.chargeAcVoltageV ?? sample.chargingVoltageV;
    const acCurrent = sample.chargeAcCurrentA ?? sample.chargingCurrentA;
    const acPower = acInputKw(sample) ?? sample.chargingPowerKw;
    const requestedCurrent = sample.chargeRequestedCurrentA;
    const lossKw = chargeLossKw(sample);
    const techRows: Array<[string, string | null]> = [
      [
        'Isıtma / kayıp',
        acCharging && lossKw !== null ? `${fixed(lossKw, 2)} kW` : null,
      ],
      [
        'Şarj süresi',
        sample.chargingDurationMin !== null ? durationLabel(sample.chargingDurationMin) : null,
      ],
      [
        'Bu şarjda alınan yol',
        sample.mileageSinceChargeKm !== null ? `${fixed(sample.mileageSinceChargeKm, 0)} km` : null,
      ],
    ];
    chargeTech = {
      battery: {
        voltage: sample.chargingVoltageV !== null ? `${fixed(sample.chargingVoltageV, 0)} V` : '—',
        current: sample.chargingCurrentA !== null ? `${fixed(sample.chargingCurrentA, 1)} A` : '—',
        power: sample.chargingPowerKw !== null ? `${fixed(sample.chargingPowerKw, 2)} kW` : '—',
      },
      request:
        !acCharging && requestedCurrent !== null
          ? {
              current: `${fixed(requestedCurrent, 1)} A`,
              power:
                sample.chargingVoltageV !== null
                  ? `${fixed((requestedCurrent * sample.chargingVoltageV) / 1000, 2)} kW`
                  : '—',
            }
          : null,
      ac: acCharging
        ? {
            voltage: acVoltage !== null ? `${fixed(acVoltage, 0)} V` : '—',
            current: acCurrent !== null ? `${fixed(acCurrent, 1)} A` : '—',
            power: acPower !== null ? `${fixed(acPower, 2)} kW` : '—',
          }
        : null,
      rows: techRows
        .filter((row): row is [string, string] => row[1] !== null)
        .map(([label, value]) => ({ label, value })),
    };
  }

  // ------------------------------------------------------------- driving
  let driveSummary: TeslaStat[] = [];
  let driveTrips: TeslaTrip[] = [];
  let driveIdle: TeslaIdle[] = [];
  if (screen === 'drive') {
    const view = drivingView(user.id, rangeKey, vehicle.vin);
    rangeOptions = [
      { key: '7d', label: '7 gün' },
      { key: '30d', label: '30 gün' },
      { key: '90d', label: '90 gün' },
      { key: '365d', label: '1 yıl' },
    ].map((item) => ({
      ...item,
      href: `/surus?${withVin({ range: item.key })}`,
      active: item.key === rangeKey,
    }));
    const summary = view?.summary;
    if (summary) {
      driveSummary = [
        { label: 'Sürüş', value: String(summary.trips) },
        { label: 'Toplam mesafe', value: `${fixed(summary.distanceKm, 1)} km` },
        { label: 'Toplam süre', value: hoursLabel(summary.hours) },
        {
          label: 'Ortalama tüketim',
          value:
            summary.avgConsumptionKwhPer100 !== null
              ? `${fixed(summary.avgConsumptionKwhPer100, 1)} kWh/100km`
              : '—',
        },
      ];
    }
    driveTrips = (view?.trips ?? []).slice(0, 30).map((trip) => {
      const open = trip.endTs === null;
      const hours = open ? (Date.now() - trip.startTs) / 3_600_000 : tripDurationHours(trip);
      const tripSamples = samplesBetween(user.id, vehicle.vin, trip.startTs, trip.endTs ?? Date.now());
      const socPoints = tripSamples
        .filter((item) => item.soc !== null)
        .map((item) => ({ ts: item.ts, value: item.soc as number }));
      const distPoints = tripSamples
        .filter((item) => item.journeyDistanceKm !== null)
        .map((item) => ({ ts: item.ts, value: item.journeyDistanceKm as number }));
      // Energy since the trip started: reset it when a mid-trip charge resets the counter.
      const withEnergy = tripSamples.filter((item) => item.energySinceChargeKwh !== null);
      const baseEnergy = withEnergy[0]?.energySinceChargeKwh;
      const energyPoints =
        baseEnergy === undefined || baseEnergy === null
          ? []
          : withEnergy.map((item) => ({
              ts: item.ts,
              value: Math.max(0, (item.energySinceChargeKwh as number) - baseEnergy),
            }));
      const chart: ChartSeries[] = [
        {
          label: 'Pil yüzdesi',
          color: METRIC_BY_KEY.soc.color,
          unit: '%',
          decimals: 1,
          points: socPoints,
        },
        {
          label: 'Yolculuk mesafesi',
          color: '#9BA8B5',
          unit: 'km',
          decimals: 1,
          points: distPoints,
        },
        {
          label: 'Yolculuk enerjisi',
          color: METRIC_BY_KEY.energySinceChargeKwh.color,
          unit: 'kWh',
          decimals: 2,
          axis: 'right',
          points: energyPoints,
        },
      ];
      const avgSpeed =
        trip.distanceKm !== null && hours !== null && hours > 0
          ? `${fixed(trip.distanceKm / hours, 0)} km/sa`
          : '—';
      return {
        key: `${trip.startTs}-${trip.endTs ?? 'open'}`,
        day: dayKey(trip.startTs),
        dayLabel: dayLabel(trip.startTs),
        monthKey: monthKey(trip.startTs),
        monthLabel: monthLabel(trip.startTs),
        time: formatTime(trip.startTs),
        endTime: trip.endTs !== null ? formatTime(trip.endTs) : null,
        open,
        duration: hoursLabel(hours),
        distance: `${fixed(trip.distanceKm, 1)} km`,
        distanceKm: trip.distanceKm,
        hours,
        energyKwh: trip.energyUsedKwh,
        soc: `${trip.startSoc !== null ? `%${fixed(trip.startSoc, 1)}` : '—'} → ${
          trip.endSoc !== null ? `%${fixed(trip.endSoc, 1)}` : '—'
        }`,
        energy: trip.energyUsedKwh !== null ? `${fixed(trip.energyUsedKwh, 1)} kWh` : '—',
        consumption:
          trip.consumptionKwhPer100 !== null
            ? `${fixed(trip.consumptionKwhPer100, 1)} kWh/100km`
            : '—',
        speed: avgSpeed,
        chart,
      };
    });
    driveIdle = (view?.idle ?? []).slice(0, 20).map((item) => {
      const open = item.endTs === null;
      const hours = open
        ? (Date.now() - item.startTs) / 3_600_000
        : ((item.endTs as number) - item.startTs) / 3_600_000;
      return {
        key: `${item.startTs}-${item.endTs ?? 'open'}`,
        day: dayKey(item.startTs),
        dayLabel: dayLabel(item.startTs),
        monthKey: monthKey(item.startTs),
        monthLabel: monthLabel(item.startTs),
        time: formatTime(item.startTs),
        endTime: item.endTs !== null ? formatTime(item.endTs) : null,
        open,
        kind: item.climate ? 'Klima' : 'Bekleme',
        duration: hoursLabel(hours),
        cabin: `${item.startCabinC !== null ? `${fixed(item.startCabinC, 0)}°` : '—'} → ${
          item.endCabinC !== null ? `${fixed(item.endCabinC, 0)}°` : '—'
        }`,
        soc: item.socUsed !== null && item.socUsed > 0 ? `−${fixed(item.socUsed, 1)}%` : '—',
      };
    });
  }

  // -------------------------------------------------------------- charts
  let chartGroups: TeslaChartGroup[] = [];
  let chartSeries: TeslaChartSeries[] = [];
  let balanceStats: TeslaStat[] = [];
  let balanceDrivePoints: { ts: number; value: number }[] = [];
  let balanceIdlePoints: { ts: number; value: number }[] = [];
  if (screen === 'charts') {
    const hidden = new Set<MetricKey>(isComfort ? ['windowsOpen'] : []);
    if (!hasFuelData(user.id, vehicle.vin)) {
      hidden.add('fuelPct');
      hidden.add('fuelRangeKm');
    }
    const picked = parseMetricKeys(metrics).filter((key) => !hidden.has(key));
    const selectedKeys = picked;
    rangeOptions = [
      { key: '24h', label: '24 sa' },
      { key: '7d', label: '7 gün' },
      { key: '30d', label: '30 gün' },
      { key: '90d', label: '90 gün' },
      { key: '365d', label: '1 yıl' },
    ].map((item) => ({
      ...item,
      href: `/grafik?${withVin({ range: item.key, metrics: selectedKeys.join(',') })}`,
      active: item.key === rangeKey,
    }));
    const toggle = (key: MetricKey): MetricKey[] => {
      if (selectedKeys.includes(key)) return selectedKeys.filter((item) => item !== key);
      const next = [...selectedKeys, key];
      return next.length > 3 ? next.slice(next.length - 3) : next;
    };
    chartGroups = PICKER_GROUPS.map((group) => ({
      key: group.key,
      label: group.label,
      options: group.keys
        .filter((key) => !hidden.has(key))
        .map((key) => ({
          key,
          label: METRIC_BY_KEY[key].label,
          href: `/grafik?${withVin({ range: rangeKey, metrics: toggle(key).join(',') })}`,
          active: selectedKeys.includes(key),
        })),
    })).filter((group) => group.options.length > 0);
    const views = chartViews(user.id, selectedKeys, rangeKey, vehicle.vin);
    chartSeries = views.map((view) => {
      const { metric } = view;
      const isTyre = TYRE_KEYS.has(metric.key);
      const unit = isTyre ? pressureUnitLabel(settings.pressureUnit) : metric.unit;
      const decimals = isTyre ? pressureDecimals(settings.pressureUnit) : metric.decimals;
      const points = isTyre
        ? view.points.map((point) => ({
            ts: point.ts,
            value: pressureFromBar(point.value, settings.pressureUnit) ?? point.value,
          }))
        : view.points;
      const label = (value: number | null) =>
        value === null
          ? '—'
          : (metric.valueLabels?.[Math.round(value)] ?? fixed(value, decimals));
      const values = points.map((point) => point.value);
      const last = values.length > 0 ? values[values.length - 1] : null;
      const min =
        values.length > 0
          ? values.reduce((low, value) => (value < low ? value : low), values[0])
          : null;
      const max =
        values.length > 0
          ? values.reduce((high, value) => (value > high ? value : high), values[0])
          : null;
      const avg =
        values.length > 0
          ? values.reduce((total, value) => total + value, 0) / values.length
          : null;
      return {
        key: metric.key,
        label: metric.label,
        color: metric.color,
        unit,
        decimals,
        points,
        valueLabels: metric.valueLabels,
        last: label(last),
        min: label(min),
        avg: label(avg),
        max: label(max),
      };
    });
    const balance = balanceView(user.id, rangeKey, vehicle.vin);
    if (balance) {
      balanceStats = [
        { label: 'Sürüş', value: `${balance.totalDriveMin} dk` },
        { label: 'Klima / bekleme', value: `${balance.totalIdleMin} dk` },
      ];
      balanceDrivePoints = balance.drivePoints;
      balanceIdlePoints = balance.idlePoints;
    }
  }

  // -------------------------------------------------------------- tyres
  const pressureUnit = settings.pressureUnit;
  const pressureUnitShort = pressureUnitLabel(pressureUnit);
  const tyreValue = (bar: number | null) => {
    const converted = pressureFromBar(bar, pressureUnit);
    return converted !== null
      ? `${fixed(converted, pressureDecimals(pressureUnit))} ${pressureUnitShort}`
      : '—';
  };
  return {
    kind: 'ready',
    props: {
      screen: screen,
      vin: vehicle.vin,
      title: vehicleTitle(vehicle),
      colour: getVehicleColorOverride(vehicle.vin) ?? vehicle.colour,
      soc: sample.soc,
      rangeKm: sample.rangeKm,
      charging: charging,
      driving: moving,
      powered: powered,
      climate: climate,
      gunConnected: gunConnected,
      locked: sample.locked,
      doorsOpen: sample.doorsOpen,
      windowsOpen: sample.windowsOpen,
      doorsOpenMask: sample.doorsOpenMask,
      windowsOpenMask: sample.windowsOpenMask,
      extTempC: sample.extTempC,
      intTempC: sample.intTempC,
      tyreFl: tyreValue(sample.tyreFlBar),
      tyreFr: tyreValue(sample.tyreFrBar),
      tyreRl: tyreValue(sample.tyreRlBar),
      tyreRr: tyreValue(sample.tyreRrBar),
      chargeText: chargeText,
      chargeFinishText: chargeFinishText,
      chargeKind: chargeKind,
      chargingCurrentA: sample.chargingCurrentA,
      batteryHeat: sample.batteryHeat,
      chargeLimit: chargeLimit,
      chargeLimitMode: isComfort ? 'virtual' : 'native',
      odometerKm: sample.odometerKm,
      lastClimateTemp: lastClimateTemp,
      climateMin: climateRange.min,
      climateMax: climateRange.max,
      showSeats: showSeats,
      showWindows: !isComfort,
      seatHeatLeft: sample.seatHeatLeft ?? 0,
      seatHeatRight: sample.seatHeatRight ?? 0,
      allowWrite: settings.allowWrite || demoPreview,
      allowSensitive: settings.allowSensitive || demoPreview,
      recentJobs: commandFeedback,
      commandStatus: commandStatus,
      quickName: quick?.name ?? null,
      quickActive: quickActive,
      quickBusy: quickBusy,
      lastUpdateLabel: clock(sample.ts ?? state?.lastPollAt ?? Date.now()),
      nextPollLabel: nextPollText,
      vehicles: vehicles.map((item) => ({ vin: item.vin, title: vehicleTitle(item) })),
      isAdmin: viewer.isAdmin,
      heroImage: heroImage,
      homeImage: homeImage,
      heroMask: heroMask,
      heroGlow: heroGlow,
      controlImage: controlImage,
      controlMask: controlMask,
      controlGlow: controlGlow,
      climateImage: climateImage,
      climateMask: climateMask,
      chargeStatsByKind: chargeStatsByKind,
      chargeCounts: chargeCounts,
      chargeHistory: chargeHistory,
      chargeTech: chargeTech,
      chargeCurrentLimitA: sample.chargeCurrentLimitA,
      chargeLimitEnabled: isComfort ? virtualLimit.enabled : true,
      chargeRemainingMin: sample.chargeRemainingMin ?? null,
      rangeOptions: rangeOptions,
      driveSummary: driveSummary,
      driveTrips: driveTrips,
      driveIdle: driveIdle,
      chartGroups: chartGroups,
      chartSeries: chartSeries,
      balanceStats: balanceStats,
      balanceDrivePoints: balanceDrivePoints,
      balanceIdlePoints: balanceIdlePoints,
    },
  };
}

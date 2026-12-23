'use client';

import Link from 'next/link';
import { Fragment, useEffect, useRef, useState, useTransition, type CSSProperties, type ReactNode } from 'react';
import { CommandButton } from './CommandButton';
import { CommandStatus } from './CommandStatus';
import { ChargeChart } from './ChargeChart';
import { ChargeUnitPriceField, ChargeEnergyField } from './ChargeCostField';
import { TimeChart, type ChartSeries } from './TimeChart';
import { durationLabel, fixed, hoursLabel } from '@/lib/format';
import { vehicleColorHex } from '@/lib/vehicle-color';
import type { CommandStatusInfo } from '@/lib/commands/verify';

const tryCurrency = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

type Screen = 'home' | 'control' | 'climate' | 'charge' | 'drive' | 'charts';

export type TeslaScreenName = Screen;

function Svg({
  children,
  size = 22,
}: {
  children: ReactNode;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

const IconBack = () => (
  <Svg size={24}>
    <path d="m14.5 5-7 7 7 7" />
  </Svg>
);
const IconInfo = () => (
  <Svg size={19}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5" />
    <circle cx="12" cy="7.8" r=".7" fill="currentColor" />
  </Svg>
);
const IconSchedule = () => (
  <Svg>
    <rect x="4" y="5" width="16" height="15" rx="2.4" />
    <path d="M8 3v4M16 3v4M4 10h16" />
    <path d="M12 13.5v3l1.8 1" />
  </Svg>
);
const IconAdmin = () => (
  <Svg>
    <path d="M12 3 5 6v5c0 4.2 2.8 7.8 7 10 4.2-2.2 7-5.8 7-10V6l-7-3Z" />
    <path d="m9.2 12 2 2 3.6-3.8" />
  </Svg>
);
const IconLock = ({ open }: { open: boolean }) => (
  <Svg>
    <rect x="5" y="11" width="14" height="9" rx="2.2" />
    {open ? <path d="M8 11V8a4 4 0 0 1 7.5-2" /> : <path d="M8 11V8a4 4 0 0 1 8 0v3" />}
  </Svg>
);
const IconFan = () => <span className="tv-fan-icon" aria-hidden />;
const IconBolt = () => (
  <Svg>
    <path d="M13 2.5 5 13.5h6.2L10 21.5l8-11h-6.2l1.2-8Z" />
  </Svg>
);
const IconQuick = () => (
  <Svg>
    <path d="M4 12h3.5l2.2-6 4.6 12 2.2-6H20" />
  </Svg>
);
const IconCar = () => (
  <Svg>
    <path d="M4 15.5V13l2.2-4A2 2 0 0 1 8 8h8a2 2 0 0 1 1.8 1l2.2 4v2.5" />
    <path d="M4 15.5h16v2.2a.8.8 0 0 1-.8.8h-1.4a.8.8 0 0 1-.8-.8v-.7H7v.7a.8.8 0 0 1-.8.8H4.8a.8.8 0 0 1-.8-.8v-2.2Z" />
  </Svg>
);
const IconRoute = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="3" />
    <path d="M12 15v6M9.6 10.3 4.7 7.4M14.4 10.3l4.9-2.9" />
  </Svg>
);
const IconChart = () => (
  <Svg>
    <path d="M4 20V11M10 20V4M16 20v-6" />
    <path d="M2.5 20h19" />
  </Svg>
);
const IconGear = () => (
  <Svg>
    <path d="M4 7h6M14 7h6M4 17h8M16 17h4" />
    <circle cx="12" cy="7" r="2.2" />
    <circle cx="14" cy="17" r="2.2" />
  </Svg>
);
const IconChevron = () => (
  <Svg size={20}>
    <path d="m9 5 7 7-7 7" />
  </Svg>
);
function HeatToggle({
  vin,
  action,
  disabled,
  initialOn,
  onDemoBlocked,
}: {
  vin: string;
  action: (formData: FormData) => Promise<void>;
  disabled: boolean;
  initialOn: boolean;
  onDemoBlocked?: () => void;
}) {
  const [on, setOn] = useState(initialOn);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    setOn(initialOn);
  }, [initialOn]);
  const toggle = () => {
    if (onDemoBlocked) {
      onDemoBlocked();
      return;
    }
    const next = !on;
    const data = new FormData();
    data.set('vin', vin);
    data.set('back', '/sarj');
    data.set('inline', '1');
    data.set('command', next ? 'battery_heat_on' : 'battery_heat_off');
    setOn(next);
    startTransition(async () => {
      await action(data);
    });
  };
  return (
    <button
      type="button"
      className={`tv-switch${on ? ' is-on' : ''}`}
      onClick={toggle}
      disabled={disabled || pending}
      aria-pressed={on}
      aria-label={on ? 'Pil ısıtmayı kapat' : 'Pil ısıtmayı aç'}
    />
  );
}

const IconPower = () => (
  <Svg>
    <path d="M12 3.5v7" />
    <path d="M7.5 6.8a7 7 0 1 0 9 0" />
  </Svg>
);

function BatteryIcon({ percent, charging }: { percent: number | null; charging: boolean }) {
  const pct = Math.max(0, Math.min(100, percent ?? 0));
  const tone = pct <= 15 ? 'low' : pct <= 40 ? 'mid' : 'ok';
  return (
    <span className={`soc-battery ${tone}${charging ? ' charging' : ''}`} aria-hidden="true">
      <span className="soc-battery-shell">
        <span className="soc-battery-fill" style={{ width: `${pct}%` }} />
      </span>
      <span className="soc-battery-tip" />
    </span>
  );
}

function HeatSeat({
  side,
  level,
  disabled,
  onCycle,
}: {
  side: string;
  level: number;
  disabled: boolean;
  onCycle: () => void;
}) {
  return (
    <button
      type="button"
      className={`tv-heat-seat lvl-${level}`}
      onClick={onCycle}
      disabled={disabled}
      title={`${side} koltuk ısıtma: ${level === 0 ? 'Kapalı' : `${level}. kademe`}`}
      aria-label={`${side} koltuk ısıtma: ${level === 0 ? 'Kapalı' : `${level}. kademe`}`}
    >
      <svg
        viewBox="0 0 40 44"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        aria-hidden
      >
        {[13, 20, 27].map((x, index) => (
          <path
            key={x}
            className={`tv-heat-wave w${index + 1}`}
            d={`M${x} 8 q-4 3.5 0 7 q4 3.5 0 7 q-4 3.5 0 7 q4 3.5 0 7`}
          />
        ))}
      </svg>
    </button>
  );
}

export interface TeslaStat {
  label: string;
  value: string;
}

export interface TeslaChargeSession {
  key: string;
  sessionStart: number;
  cost: number | null;
  energy: number | null;
  unitPrice: number | null;
  day: string;
  dayLabel: string;
  monthKey: string;
  monthLabel: string;
  date: string;
  time: string;
  endTime: string | null;
  duration: string;
  soc: string;
  peak: string;
  kind: string | null;
  powerSeries: ChartSeries[];
  socSeries: ChartSeries[];
}

export interface TeslaTrip {
  key: string;
  day: string;
  dayLabel: string;
  monthKey: string;
  monthLabel: string;
  time: string;
  endTime: string | null;
  open: boolean;
  duration: string;
  distance: string;
  distanceKm: number | null;
  hours: number | null;
  energyKwh: number | null;
  soc: string;
  energy: string;
  consumption: string;
  speed: string;
  chart: ChartSeries[];
}

export interface TeslaTech {
  battery: { voltage: string; current: string; power: string };
  request: { current: string; power: string } | null;
  ac: { voltage: string; current: string; power: string } | null;
  rows: TeslaStat[];
}

export interface TeslaIdle {
  key: string;
  day: string;
  dayLabel: string;
  monthKey: string;
  monthLabel: string;
  time: string;
  endTime: string | null;
  open: boolean;
  kind: string;
  duration: string;
  cabin: string;
  soc: string;
}

export interface TeslaChartSeries {
  key: string;
  label: string;
  color: string;
  unit: string;
  decimals: number;
  points: { ts: number; value: number }[];
  valueLabels?: Record<number, string>;
  last: string;
  min: string;
  avg: string;
  max: string;
}

export interface TeslaChartOption {
  key: string;
  label: string;
  href: string;
  active: boolean;
}

export interface TeslaChartGroup {
  key: string;
  label: string;
  options: TeslaChartOption[];
}

export interface TeslaRangeOption {
  key: string;
  label: string;
  href: string;
  active: boolean;
}

export interface TeslaAppProps {
  screen: TeslaScreenName;
  vin: string;
  title: string;
  colour: string | null;
  soc: number | null;
  rangeKm: number | null;
  charging: boolean;
  driving: boolean;
  powered: boolean;
  climate: boolean;
  gunConnected: boolean;
  locked: number | null;
  doorsOpen: number | null;
  windowsOpen: number | null;
  doorsOpenMask: number | null;
  windowsOpenMask: number | null;
  extTempC: number | null;
  intTempC: number | null;
  tyreFl: string;
  tyreFr: string;
  tyreRl: string;
  tyreRr: string;
  chargeText: string;
  chargeFinishText: string | null;
  chargeKind: string | null;
  chargingCurrentA: number | null;
  batteryHeat: number | null;
  demoPreview?: boolean;
  demoBanner?: ReactNode;
  exitDemoAction: () => Promise<void>;
  chargeLimit: number;
  chargeLimitMode: 'native' | 'virtual';
  chargeLimitEnabled: boolean;
  chargeRemainingMin: number | null;
  odometerKm: number | null;
  lastClimateTemp: number;
  climateMin: number;
  climateMax: number;
  showSeats: boolean;
  showWindows: boolean;
  seatHeatLeft: number;
  seatHeatRight: number;
  allowWrite: boolean;
  allowSensitive: boolean;
  recentJobs?: Record<string, { status: string; at: number | null }>;
  commandStatus?: CommandStatusInfo | null;
  quickName: string | null;
  quickActive: boolean;
  quickBusy: boolean;
  quickAction: (formData: FormData) => Promise<void>;
  lastUpdateLabel: string;
  nextPollLabel: string;
  vehicles: { vin: string; title: string }[];
  isAdmin: boolean;
  watchingEmail: string | null;
  stopWatchAction: () => Promise<void>;
  heroImage?: string | null;
  homeImage?: string | null;
  heroMask?: string | null;
  heroGlow?: string | null;
  controlImage?: string | null;
  controlMask?: string | null;
  controlGlow?: string | null;
  climateImage?: string | null;
  climateMask?: string | null;
  chargeStatsByKind: Record<'all' | 'AC' | 'DC', TeslaStat[]>;
  chargeCounts: { all: number; AC: number; DC: number };
  chargeHistory: TeslaChargeSession[];
  chargeTech: TeslaTech | null;
  chargeCurrentLimitA: number | null;
  rangeOptions: TeslaRangeOption[];
  driveSummary: TeslaStat[];
  driveTrips: TeslaTrip[];
  driveIdle: TeslaIdle[];
  chartGroups: TeslaChartGroup[];
  chartSeries: TeslaChartSeries[];
  balanceStats: TeslaStat[];
  balanceDrivePoints: { ts: number; value: number }[];
  balanceIdlePoints: { ts: number; value: number }[];
  commandAction: (formData: FormData) => Promise<void>;
  comfortAction: (formData: FormData) => Promise<void>;
  seatAction: (formData: FormData) => Promise<void>;
  virtualLimitAction: (formData: FormData) => Promise<void>;
  chargeUnitPriceAction: (formData: FormData) => Promise<void>;
  chargeEnergyAction: (formData: FormData) => Promise<void>;
}

const OPEN_BODY_SLOTS = ['Sol ön', 'Sağ ön', 'Sol arka', 'Sağ arka'] as const;

/** Keeps numbers bright and leaves their units in the inherited muted colour. */
function HighlightNumbers({ value }: { value: string }) {
  return (
    <>
      {value
        .split(/(\s+)/)
        .filter(Boolean)
        .map((part, index) =>
          /^\d+(?:[.,]\d+)?$/.test(part) ? (
            <b key={index}>{part}</b>
          ) : (
            <Fragment key={index}>{part}</Fragment>
          ),
        )}
    </>
  );
}

/** "Sol ön kapı açık", "Sol ön, sağ arka kapılar açık" or count fallback. */
function openBodyLabel(
  count: number | null,
  mask: number | null,
  noun: 'kapı' | 'cam',
): string {
  if (count === null) return 'bilinmiyor';
  if (count <= 0) return 'kapalı';
  if (mask !== null) {
    const parts = OPEN_BODY_SLOTS.filter((_, index) => (mask & (1 << index)) !== 0);
    if (parts.length === 1) return `${parts[0]} ${noun} açık`;
    if (parts.length > 1) return `${parts.join(', ')} ${noun}lar açık`;
  }
  return `${count} ${noun} açık`;
}

export function TeslaApp({
  screen,
  vin,
  title,
  colour,
  soc,
  rangeKm,
  charging,
  driving,
  powered,
  climate,
  gunConnected,
  locked,
  doorsOpen,
  windowsOpen,
  doorsOpenMask,
  windowsOpenMask,
  extTempC,
  intTempC,
  tyreFl,
  tyreFr,
  tyreRl,
  tyreRr,
  chargeText,
  chargeFinishText,
  chargeKind,
  chargingCurrentA,
  batteryHeat,
  demoPreview = false,
  demoBanner,
  exitDemoAction,
  chargeLimit,
  chargeLimitMode,
  chargeLimitEnabled,
  chargeRemainingMin,
  odometerKm,
  lastClimateTemp,
  climateMin,
  climateMax,
  showSeats,
  showWindows,
  seatHeatLeft,
  seatHeatRight,
  allowWrite,
  allowSensitive,
  recentJobs,
  commandStatus,
  quickName,
  quickActive,
  quickBusy,
  quickAction,
  lastUpdateLabel,
  nextPollLabel,
  vehicles,
  isAdmin,
  watchingEmail,
  stopWatchAction,
  heroImage,
  homeImage,
  heroMask,
  heroGlow,
  controlImage,
  controlMask,
  controlGlow,
  climateImage,
  climateMask,
  chargeStatsByKind,
  chargeCounts,
  chargeHistory,
  chargeTech,
  chargeCurrentLimitA,
  rangeOptions,
  driveSummary,
  driveTrips,
  driveIdle,
  chartGroups,
  chartSeries,
  balanceStats,
  balanceDrivePoints,
  balanceIdlePoints,
  commandAction,
  comfortAction,
  seatAction,
  virtualLimitAction,
  chargeUnitPriceAction,
  chargeEnergyAction,
}: TeslaAppProps) {
  const paint = vehicleColorHex(colour);
  const style = { '--car-color': paint } as CSSProperties;
  // Climate uses the open-roof interior render; Control uses the closed-roof top view.
  const climateImg = climateImage;
  const climateImgMask = climateMask;
  const controlImg = controlImage;
  const controlImgMask = controlMask;
  const controlImgGlow = controlGlow;
  const maskStyle = (mask?: string | null): CSSProperties =>
    mask
      ? {
          WebkitMaskImage: `url(${mask})`,
          maskImage: `url(${mask})`,
          WebkitMaskSize: '100% 100%',
          maskSize: '100% 100%',
          WebkitMaskRepeat: 'no-repeat',
          maskRepeat: 'no-repeat',
        }
      : {};

  const [infoOpen, setInfoOpen] = useState(false);
  const [showRange, setShowRange] = useState(false);
  const [historyKind, setHistoryKind] = useState<'all' | 'AC' | 'DC'>('all');
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const demoNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showDemoNotice = (message = 'Demo modu: komut gönderilmedi.') => {
    setDemoNotice(message);
    if (demoNoticeTimer.current) clearTimeout(demoNoticeTimer.current);
    demoNoticeTimer.current = setTimeout(() => setDemoNotice(null), 2200);
  };
  const visibleChargeHistory = chargeHistory.filter(
    (session) => historyKind === 'all' || session.kind === historyKind,
  );
  const chargeDays: { key: string; label: string; items: TeslaChargeSession[] }[] = [];
  for (const session of visibleChargeHistory) {
    const last = chargeDays[chargeDays.length - 1];
    if (last && last.key === session.day) last.items.push(session);
    else chargeDays.push({ key: session.day, label: session.dayLabel, items: [session] });
  }
  const chargeMonths: { key: string; label: string; days: typeof chargeDays }[] = [];
  for (const day of chargeDays) {
    const first = day.items[0];
    const last = chargeMonths[chargeMonths.length - 1];
    if (last && last.key === first.monthKey) last.days.push(day);
    else chargeMonths.push({ key: first.monthKey, label: first.monthLabel, days: [day] });
  }
  const tripDays: { key: string; label: string; items: TeslaTrip[] }[] = [];
  for (const trip of driveTrips) {
    const last = tripDays[tripDays.length - 1];
    if (last && last.key === trip.day) last.items.push(trip);
    else tripDays.push({ key: trip.day, label: trip.dayLabel, items: [trip] });
  }
  const idleDays: { key: string; label: string; items: TeslaIdle[] }[] = [];
  for (const item of driveIdle) {
    const last = idleDays[idleDays.length - 1];
    if (last && last.key === item.day) last.items.push(item);
    else idleDays.push({ key: item.day, label: item.dayLabel, items: [item] });
  }
  const tripMonths: { key: string; label: string; days: typeof tripDays }[] = [];
  for (const day of tripDays) {
    const first = day.items[0];
    const last = tripMonths[tripMonths.length - 1];
    if (last && last.key === first.monthKey) last.days.push(day);
    else tripMonths.push({ key: first.monthKey, label: first.monthLabel, days: [day] });
  }
  const idleMonths: { key: string; label: string; days: typeof idleDays }[] = [];
  for (const day of idleDays) {
    const first = day.items[0];
    const last = idleMonths[idleMonths.length - 1];
    if (last && last.key === first.monthKey) last.days.push(day);
    else idleMonths.push({ key: first.monthKey, label: first.monthLabel, days: [day] });
  }
  const [chartGroup, setChartGroup] = useState(
    chartGroups.find((group) => group.options.some((option) => option.active))?.key ??
      chartGroups[0]?.key ??
      '',
  );
  const [temp, setTemp] = useState(
    Math.min(climateMax, Math.max(climateMin, Math.round(lastClimateTemp))),
  );
  const [limitTouching, setLimitTouching] = useState(false);
  const limitOn = chargeLimitMode === 'native' || chargeLimitEnabled || limitTouching;
  const [left, setLeft] = useState(Math.min(3, Math.max(0, seatHeatLeft)));
  const [right, setRight] = useState(Math.min(3, Math.max(0, seatHeatRight)));
  const seatTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tempTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clampLimit = (value: number) => Math.min(100, Math.max(40, Math.round(value / 10) * 10));
  const [limit, setLimit] = useState(clampLimit(chargeLimit));
  const limitTrackRef = useRef<HTMLDivElement>(null);
  const limitFormRef = useRef<HTMLFormElement>(null);
  const limitInputRef = useRef<HTMLInputElement>(null);
  const limitDragging = useRef(false);
  const limitLatest = useRef(clampLimit(chargeLimit));
  const limitSent = useRef(clampLimit(chargeLimit));

  const hrefFor = (next: Screen) => {
    const slugs: Record<Screen, string> = {
      home: '',
      control: '/kontrol',
      climate: '/klima',
      charge: '/sarj',
      drive: '/surus',
      charts: '/grafik',
    };
    return `${slugs[next] || '/'}?vin=${encodeURIComponent(vin)}`;
  };

  useEffect(
    () => () => {
      if (seatTimer.current) clearTimeout(seatTimer.current);
      if (tempTimer.current) clearTimeout(tempTimer.current);
      if (demoNoticeTimer.current) clearTimeout(demoNoticeTimer.current);
    },
    [],
  );

  // Server data arrives every minute; keep the visible controls in sync.
  useEffect(() => {
    if (seatTimer.current) return;
    setLeft(Math.min(3, Math.max(0, Math.round(seatHeatLeft))));
  }, [seatHeatLeft]);
  useEffect(() => {
    if (seatTimer.current) return;
    setRight(Math.min(3, Math.max(0, Math.round(seatHeatRight))));
  }, [seatHeatRight]);
  // If the latest seat command failed or was not confirmed, stop showing the
  // optimistic level and return the icons to the car's last reported state.
  const seatJobStatus = recentJobs?.['heated_seats']?.status ?? null;
  const seatJobAt = recentJobs?.['heated_seats']?.at ?? null;
  useEffect(() => {
    if (seatTimer.current) return;
    const active =
      seatJobStatus === 'pending' ||
      seatJobStatus === 'running' ||
      seatJobStatus === 'verifying';
    const doneRecently =
      (seatJobStatus === 'done' || seatJobStatus === 'demo') &&
      seatJobAt !== null &&
      Date.now() - seatJobAt < 20_000;
    if (active || doneRecently) return;
    setLeft(Math.min(3, Math.max(0, Math.round(seatHeatLeft))));
    setRight(Math.min(3, Math.max(0, Math.round(seatHeatRight))));
  }, [seatJobStatus, seatJobAt, seatHeatLeft, seatHeatRight]);
  useEffect(() => {
    if (tempTimer.current) return;
    setTemp(Math.min(climateMax, Math.max(climateMin, Math.round(lastClimateTemp))));
  }, [lastClimateTemp, climateMin, climateMax]);
  useEffect(() => {
    if (limitDragging.current) return;
    const next = clampLimit(chargeLimit);
    setLimit(next);
    limitLatest.current = next;
    limitSent.current = next;
  }, [chargeLimit]);

  const updateLimitFromPointer = (clientX: number) => {
    const rect = limitTrackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const next = clampLimit(ratio * 100);
    limitLatest.current = next;
    setLimit(next);
  };
  const saveLimit = () => {
    if (!allowWrite) return;
    const value = limitLatest.current;
    if (value === limitSent.current) return;
    const form = limitFormRef.current;
    const input = limitInputRef.current;
    if (!form || !input) return;
    input.value = String(value);
    limitSent.current = value;
    form.requestSubmit();
  };

  const cycle = (level: number) => (level === 0 ? 3 : level - 1);

  const sendSeats = async (nextLeft: number, nextRight: number) => {
    const data = new FormData();
    data.set('vin', vin);
    data.set('inline', '1');
    data.set('seatLeft', String(nextLeft));
    data.set('seatRight', String(nextRight));
    try {
      await seatAction(data);
    } finally {
      seatTimer.current = null;
    }
  };
  const scheduleSeats = (nextLeft: number, nextRight: number) => {
    if (seatTimer.current) clearTimeout(seatTimer.current);
    seatTimer.current = setTimeout(() => {
      void sendSeats(nextLeft, nextRight);
    }, 2000);
  };
  const changeSeat = (side: 'left' | 'right') => {
    if (demoPreview) {
      showDemoNotice();
      return;
    }
    const nextLeft = side === 'left' ? cycle(left) : left;
    const nextRight = side === 'right' ? cycle(right) : right;
    if (side === 'left') setLeft(nextLeft);
    if (side === 'right') setRight(nextRight);
    scheduleSeats(nextLeft, nextRight);
  };

  const sendTemp = async (value: number) => {
    const data = new FormData();
    data.set('vin', vin);
    data.set('back', '/');
    data.set('inline', '1');
    data.set('command', 'climate_on');
    data.set('temperature', String(value));
    try {
      await commandAction(data);
    } finally {
      tempTimer.current = null;
    }
  };
  const scheduleTemp = (value: number) => {
    if (!climate) return;
    if (tempTimer.current) clearTimeout(tempTimer.current);
    tempTimer.current = setTimeout(() => {
      void sendTemp(value);
    }, 2000);
  };
  const changeTemp = (delta: number) => {
    if (demoPreview) {
      showDemoNotice();
      return;
    }
    const next = Math.min(climateMax, Math.max(climateMin, temp + delta));
    setTemp(next);
    scheduleTemp(next);
  };

  const justDone = (command: string) => {
    const job = recentJobs?.[command];
    if (!job || job.at === null) return false;
    if (job.status !== 'done' && job.status !== 'demo') return false;
    return Date.now() - job.at < 20_000;
  };
  const busy = (...commands: string[]) =>
    commands.some((command) => {
      const job = recentJobs?.[command];
      return (
        job?.status === 'pending' ||
        job?.status === 'running' ||
        job?.status === 'verifying'
      );
    });

  const lockedState = locked === 1 ? 'locked' : locked === 0 ? 'open' : 'unknown';
  const lockCommand = locked === 1 ? 'unlock' : 'lock';
  const lockBusy = busy('lock', 'unlock');
  const hornBusy = busy('find_car');
  const trunkBusy = busy('tailgate');
  const chargeBusy = busy('charge_start', 'charge_stop');
  const climateBusy = busy('climate_on', 'climate_off', 'heated_seats');
  const defrostBusy = busy('defrost');

  const controlSubtitle =
    lockedState === 'locked'
      ? 'Kilitli'
      : lockedState === 'open'
        ? 'Kilit açık'
        : 'Kilit durumu bilinmiyor';
  const climateSubtitle = `${climate ? 'Etkin · ' : ''}İç ${
    intTempC !== null ? fixed(intTempC, 0) : '—'
  }°C`;
  const chargeSubtitle = charging
    ? [chargeText, chargeFinishText].filter(Boolean).join(' · ') || 'Şarj oluyor'
    : gunConnected
      ? 'Kablo takılı şarj olmuyor'
      : '';

  const headerBack = (label: string, right?: ReactNode) => (
    <header className="tv-head tv-head-center">
      <Link className="tv-icon-btn" href={hrefFor('home')} aria-label="Geri">
        <IconBack />
      </Link>
      <div className="tv-title tv-title-center">{label}</div>
      {right ?? <span className="tv-head-spacer" />}
    </header>
  );

  return (
    <div
      className="tv"
      style={style}
      onSubmitCapture={(event) => {
        if (!demoPreview) return;
        const form = event.target;
        if (form instanceof HTMLFormElement && form.dataset.demoExit === '1') return;
        event.preventDefault();
        event.stopPropagation();
        showDemoNotice();
      }}
    >
      <div
        className={`tv-shell${screen === 'climate' ? ' tv-shell-climate' : ''}${
          demoBanner ? ' has-demo-banner' : ''
        }`}
      >
        {demoBanner}
        <CommandStatus status={commandStatus} />
        {watchingEmail ? (
          <div className="tv-watch-banner">
            <span>İzleme modu · {watchingEmail} · salt okunur</span>
            <form action={stopWatchAction}>
              <button type="submit">İzlemeyi bitir</button>
            </form>
          </div>
        ) : null}
        {screen === 'home' ? (
          <div className="tv-screen" key="home">
            <header className="tv-head">
              <div>
                <div className="tv-title">{title}</div>
                <div className="tv-status">
                  <button
                    type="button"
                    className="tv-soc"
                    onClick={() => setShowRange((value) => !value)}
                    aria-label={showRange ? 'Batarya yüzdesini göster' : 'Menzili göster'}
                  >
                    <BatteryIcon percent={soc} charging={charging} />
                    <span className="tv-soc-value">
                      {showRange ? `${fixed(rangeKm, 0)} km` : `%${fixed(soc, 1)}`}
                    </span>
                  </button>
                </div>
                {charging ? (
                  <div className="tv-home-remaining">
                    {chargeRemainingMin
                      ? `Sınıra ${durationLabel(chargeRemainingMin)} kaldı`
                      : chargeFinishText || 'Şarj oluyor'}
                  </div>
                ) : null}
              </div>
              <div className="tv-head-actions">
                {demoPreview ? (
                  <form action={exitDemoAction} data-demo-exit="1">
                    <button className="tv-demo-exit" type="submit">
                      Demoyu bitir
                    </button>
                  </form>
                ) : null}
                {extTempC !== null ? (
                  <span className="tv-outside" title="Dış sıcaklık">
                    {fixed(extTempC, 0)}°
                  </span>
                ) : null}
                {isAdmin ? (
                  <Link
                    className="tv-icon-btn"
                    href="/admin"
                    aria-label="Yönetim"
                    title="Yönetim"
                  >
                    <IconAdmin />
                  </Link>
                ) : null}
                <button
                  type="button"
                  className="tv-icon-btn"
                  onClick={() => setInfoOpen(true)}
                  aria-label="Araç bilgisi"
                >
                  <IconInfo />
                </button>
              </div>
            </header>

            {vehicles.length > 1 ? (
              <div className="chips vehicle-chips tv-vehicle-chips">
                {vehicles.map((item) => (
                  <Link
                    key={item.vin}
                    href={`/?vin=${encodeURIComponent(item.vin)}`}
                    replace
                    className={`chip ${item.vin === vin ? 'active' : ''}`}
                  >
                    {item.title}
                  </Link>
                ))}
              </div>
            ) : null}

            <div className="tv-hero">
              {homeImage ? (
                <div className="tv-hero-photo tv-hero-custom">
                  <img src={homeImage} alt={`${title} ön görünüm`} />
                </div>
              ) : heroImage ? (
                <div className="tv-hero-photo">
                  <img src={heroImage} alt={`${title} ön görünüm`} />
                  <span
                    className="tv-photo-tint"
                    style={{
                      background: paint,
                      ...(heroMask
                        ? {
                            WebkitMaskImage: `url(${heroMask})`,
                            maskImage: `url(${heroMask})`,
                            WebkitMaskSize: '100% 100%',
                            maskSize: '100% 100%',
                            WebkitMaskRepeat: 'no-repeat',
                            maskRepeat: 'no-repeat',
                          }
                        : {}),
                    }}
                    aria-hidden
                  />
                  {heroGlow ? (
                    <span
                      className="tv-photo-glow"
                      style={{
                        backgroundImage: `url(${heroGlow})`,
                        ...(heroMask
                          ? {
                              WebkitMaskImage: `url(${heroMask})`,
                              maskImage: `url(${heroMask})`,
                              WebkitMaskSize: '100% 100%',
                              maskSize: '100% 100%',
                              WebkitMaskRepeat: 'no-repeat',
                              maskRepeat: 'no-repeat',
                            }
                          : {}),
                      }}
                      aria-hidden
                    />
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="tv-quick-row">
              <form action={commandAction}>
                <input type="hidden" name="vin" value={vin} />
                <input type="hidden" name="back" value="/" />
                <input type="hidden" name="inline" value="1" />
                <input type="hidden" name="command" value={lockCommand} />
                <CommandButton
                  className={`tv-quick${lockBusy ? ' is-busy' : lockedState === 'locked' ? ' is-on' : ''}${
                    !lockBusy && justDone(lockCommand) ? ' is-done' : ''
                  }`}
                  pendingLabel=""
                  disabled={!allowWrite || (locked === 1 && !allowSensitive)}
                  confirm={locked === 1 ? 'Kilitler açılacak. Emin misin?' : undefined}
                >
                  {lockBusy ? (
                    <span className="spinner" />
                  ) : (
                    <IconLock open={locked === 0} />
                  )}
                  <span>
                    {lockedState === 'locked'
                      ? 'Kilitli'
                      : lockedState === 'open'
                        ? 'Kilit açık'
                        : 'Kilit'}
                  </span>
                </CommandButton>
              </form>

              <form action={climate ? commandAction : comfortAction}>
                <input type="hidden" name="vin" value={vin} />
                <input type="hidden" name="back" value="/" />
                <input type="hidden" name="inline" value="1" />
                {climate ? (
                  <input type="hidden" name="command" value="climate_off" />
                ) : (
                  <>
                    <input type="hidden" name="temperature" value={temp} />
                    <input type="hidden" name="seatLeft" value={left} />
                    <input type="hidden" name="seatRight" value={right} />
                  </>
                )}
                <CommandButton
                  className={`tv-quick${climateBusy ? ' is-busy' : climate ? ' is-on' : ''}`}
                  pendingLabel=""
                  disabled={!allowWrite}
                >
                  {climateBusy ? <span className="spinner" /> : <IconFan />}
                  <span>{climate ? 'Klima açık' : 'Klima'}</span>
                </CommandButton>
              </form>

              <form action={commandAction}>
                <input type="hidden" name="vin" value={vin} />
                <input type="hidden" name="back" value="/" />
                <input type="hidden" name="inline" value="1" />
                <input type="hidden" name="command" value={charging ? 'charge_stop' : 'charge_start'} />
                <CommandButton
                  className={`tv-quick${chargeBusy ? ' is-busy' : charging ? ' is-on' : ''}${
                    !chargeBusy && justDone(charging ? 'charge_stop' : 'charge_start') ? ' is-done' : ''
                  }`}
                  pendingLabel=""
                  disabled={!allowWrite || (!charging && !gunConnected)}
                >
                  {chargeBusy ? <span className="spinner" /> : <IconBolt />}
                  <span>{charging ? 'Şarjı durdur' : 'Şarjı başlat'}</span>
                </CommandButton>
              </form>

              {quickName ? (
                <form action={quickAction}>
                  <input type="hidden" name="vin" value={vin} />
                  <input type="hidden" name="inline" value="1" />
                  <CommandButton
                    className={`tv-quick${quickBusy ? ' is-busy' : quickActive ? ' is-on' : ''}`}
                    pendingLabel=""
                    disabled={!allowWrite}
                  >
                    {quickBusy ? <span className="spinner" /> : <IconQuick />}
                    <span>{quickName}</span>
                  </CommandButton>
                </form>
              ) : (
                <Link
                  className="tv-quick"
                  href={`/schedule?vin=${encodeURIComponent(vin)}&quick=1`}
                >
                  <IconQuick />
                  <span>Hızlı başlat</span>
                </Link>
              )}
            </div>

            {charging ? (
              <div className="tv-home-charge">
                <div className="tv-home-charge-head">
                  {limitOn ? <b>Şarj sınırı: %{limit}</b> : null}
                  <span>{limitOn ? '· Şarj oluyor' : 'Şarj oluyor'}</span>
                </div>
                <div className="tv-home-charge-meta">
                  <span>
                    <IconBolt />
                    {chargeText || '—'}
                  </span>
                  {chargeFinishText ? <span>{chargeFinishText}</span> : null}
                </div>
                <div
                  ref={limitTrackRef}
                  className={`tv-home-charge-bar${limitOn && allowWrite ? ' is-editable' : ''}`}
                  role={limitOn ? 'slider' : 'progressbar'}
                  aria-label={limitOn ? 'Şarj sınırı' : 'Şarj doluluğu'}
                  aria-valuemin={limitOn ? 40 : 0}
                  aria-valuemax={100}
                  aria-valuenow={
                    limitOn ? limit : Math.round(Math.max(0, Math.min(100, soc ?? 0)))
                  }
                  onPointerDown={(event) => {
                    if (!allowWrite || !limitOn) return;
                    limitDragging.current = true;
                    setLimitTouching(true);
                    try {
                      event.currentTarget.setPointerCapture(event.pointerId);
                    } catch {
                      // Pointer capture is best-effort.
                    }
                    updateLimitFromPointer(event.clientX);
                  }}
                  onPointerMove={(event) => {
                    if (!allowWrite || !limitOn || !limitDragging.current) return;
                    updateLimitFromPointer(event.clientX);
                  }}
                  onPointerUp={() => {
                    if (!limitDragging.current) return;
                    limitDragging.current = false;
                    setLimitTouching(false);
                    saveLimit();
                  }}
                  onPointerCancel={() => {
                    if (!limitDragging.current) return;
                    limitDragging.current = false;
                    setLimitTouching(false);
                    saveLimit();
                  }}
                >
                  <span
                    className="tv-home-charge-fill"
                    style={{ width: `${Math.max(0, Math.min(100, soc ?? 0))}%` }}
                  />
                  {limitOn ? (
                    <span
                      className="tv-home-charge-knob"
                      style={{ left: `${Math.min(96, Math.max(4, limit))}%` }}
                    />
                  ) : null}
                </div>
                {limitOn ? (
                  <form
                    ref={limitFormRef}
                    action={chargeLimitMode === 'virtual' ? virtualLimitAction : commandAction}
                    className="tv-home-charge-form"
                  >
                    <input type="hidden" name="vin" value={vin} />
                    <input type="hidden" name="inline" value="1" />
                    {chargeLimitMode === 'virtual' ? (
                      <>
                        <input type="hidden" name="enabled" value="1" />
                        <input ref={limitInputRef} type="hidden" name="soc" defaultValue={limit} />
                      </>
                    ) : (
                      <>
                        <input type="hidden" name="command" value="target_soc" />
                        <input
                          ref={limitInputRef}
                          type="hidden"
                          name="targetSoc"
                          defaultValue={limit}
                        />
                      </>
                    )}
                  </form>
                ) : null}
                <div className="tv-home-charge-actions">
                  <form action={commandAction}>
                    <input type="hidden" name="vin" value={vin} />
                    <input type="hidden" name="back" value="/" />
                    <input type="hidden" name="inline" value="1" />
                    <input
                      type="hidden"
                      name="command"
                      value={charging ? 'charge_stop' : 'charge_start'}
                    />
                    <CommandButton
                      className={`tv-home-charge-btn${charging ? ' is-stop' : ''}`}
                      pendingLabel=""
                      confirm={charging ? 'Şarjı durdurmak istiyor musun?' : undefined}
                      disabled={!allowWrite || (!charging && !gunConnected)}
                    >
                      {chargeBusy ? (
                        <span className="spinner" />
                      ) : charging ? (
                        'Şarjı durdur'
                      ) : (
                        'Şarjı başlat'
                      )}
                    </CommandButton>
                  </form>
                  <Link className="tv-home-charge-btn" href={hrefFor('charge')}>
                    Şarj ekranı
                  </Link>
                </div>
              </div>
            ) : null}

            <nav className="tv-menu" aria-label="Araç menüsü">
              <Link className="tv-row" href={hrefFor('control')}>
                <span className="tv-row-icon">
                  <IconCar />
                </span>
                <span className="tv-row-main">
                  <b>Kontrol</b>
                  <small>{controlSubtitle}</small>
                </span>
                <IconChevron />
              </Link>

              <Link className="tv-row" href={hrefFor('climate')}>
                <span className="tv-row-icon">
                  <IconFan />
                </span>
                <span className="tv-row-main">
                  <b>Klima</b>
                  <small>{climateSubtitle}</small>
                </span>
                <IconChevron />
              </Link>

              {!charging ? (
                <Link className="tv-row" href={hrefFor('charge')}>
                  <span className="tv-row-icon">
                    <IconBolt />
                  </span>
                  <span className="tv-row-main">
                    <b>Şarj</b>
                    {chargeSubtitle ? <small>{chargeSubtitle}</small> : null}
                  </span>
                  <IconChevron />
                </Link>
              ) : null}

              <Link className="tv-row" href={hrefFor('drive')}>
                <span className="tv-row-icon">
                  <IconRoute />
                </span>
                <span className="tv-row-main">
                  <b>Sürüş</b>
                  <small>Sürüş geçmişi</small>
                </span>
                <IconChevron />
              </Link>

              <Link className="tv-row" href={hrefFor('charts')}>
                <span className="tv-row-icon">
                  <IconChart />
                </span>
                <span className="tv-row-main">
                  <b>Grafikler</b>
                  <small>Ölçüm geçmişi</small>
                </span>
                <IconChevron />
              </Link>

              <Link className="tv-row" href={`/schedule?vin=${encodeURIComponent(vin)}`}>
                <span className="tv-row-icon">
                  <IconSchedule />
                </span>
                <span className="tv-row-main">
                  <b>Planlama</b>
                  <small>Otomasyonlar ve kısayol</small>
                </span>
                <IconChevron />
              </Link>

              <Link className="tv-row" href="/settings">
                <span className="tv-row-icon">
                  <IconGear />
                </span>
                <span className="tv-row-main">
                  <b>Ayarlar</b>
                  <small>Hesap, izinler, veri</small>
                </span>
                <IconChevron />
              </Link>

              {isAdmin ? (
                <Link className="tv-row" href="/admin">
                  <span className="tv-row-icon">
                    <IconAdmin />
                  </span>
                  <span className="tv-row-main">
                    <b>Yönetim</b>
                    <small>Kullanıcılar ve izleme</small>
                  </span>
                  <IconChevron />
                </Link>
              ) : null}
            </nav>

            <details className="tv-group tv-issues">
              <summary>
                <span>Bilinen iSmart sıkıntıları</span>
                <IconChevron />
              </summary>
              <div className="tv-issues-body">
                <p>
                  iSmart, klimanın kaç dereceye ayarlandığını tutmaz ve bilmez. Bir hesaptan
                  22&nbsp;°C’ye ayarlayıp başka bir hesaptan 25&nbsp;°C’ye ayarlarsanız araç
                  25&nbsp;°C’ye ayarlanır; 22&nbsp;°C’ye ayarlayan hesap aracın 25&nbsp;°C’ye
                  ayarlandığını bilmez. Bu, iSmart kaynaklı bir sorundur.
                </p>
                <p>
                  MG, ön cam ısıtmanın açık olup olmadığı bilgisini vermez; ayrıca yalnızca ön
                  cam ısıtmayı kapatma komutu yoktur. Ön cam ısıtmayı durdurmak için klimayı
                  tamamen kapatmanız gerekir; bu yüzden “Ön camı kapat” komutu kullanılamaz.
                </p>
                <p>
                  “Araba çalıştığında bildirim gönder” seçeneğini açmazsanız sunucu, iSmart
                  hesabınızı yormamak için 2 dakikada bir arabanın çalışıp çalışmadığını kontrol
                  eder. Bu bildirimi açarsanız sürüş başlangıç saatlerinizi daha doğru
                  görebilirsiniz.
                </p>
              </div>
            </details>
          </div>
        ) : null}

        {screen === 'control' ? (
          <div className="tv-screen" key="control">
            {headerBack('Kontrol')}

            <div className="tv-control-stage is-tires">
              {controlImg ? (
                <div className="tv-control-photo">
                  <img src={controlImg} alt={`${title} görünümü`} />
                  <span
                    className="tv-photo-tint"
                    style={{ background: paint, ...maskStyle(controlImgMask) }}
                    aria-hidden
                  />
                  {controlImgGlow ? (
                    <span
                      className="tv-photo-glow"
                      style={{ backgroundImage: `url(${controlImgGlow})`, ...maskStyle(controlImgMask) }}
                      aria-hidden
                    />
                  ) : null}
                </div>
              ) : null}
              <form className="tv-car-lock-form" action={commandAction}>
                <input type="hidden" name="vin" value={vin} />
                <input type="hidden" name="back" value="/" />
                <input type="hidden" name="inline" value="1" />
                <input type="hidden" name="command" value={lockCommand} />
                <CommandButton
                  className={`tv-car-lock${
                    lockBusy
                      ? ' is-busy'
                      : lockedState === 'locked'
                        ? ' is-locked'
                        : lockedState === 'open'
                          ? ' is-open'
                          : ''
                  }${!lockBusy && justDone(lockCommand) ? ' is-done' : ''}`}
                  pendingLabel=""
                  ariaLabel={
                    lockBusy
                      ? 'İşleniyor'
                      : lockedState === 'locked'
                        ? 'Kilidi aç'
                        : 'Kilitle'
                  }
                  disabled={!allowWrite || (locked === 1 && !allowSensitive)}
                  confirm={locked === 1 ? 'Kilitler açılacak. Emin misin?' : undefined}
                >
                  {lockBusy ? (
                    <span className="spinner" />
                  ) : (
                    <IconLock open={locked === 0} />
                  )}
                </CommandButton>
              </form>
              <form className="tv-car-open-form" action={commandAction}>
                <input type="hidden" name="vin" value={vin} />
                <input type="hidden" name="back" value="/" />
                <input type="hidden" name="inline" value="1" />
                <input type="hidden" name="command" value="tailgate" />
                <CommandButton
                  className={`tv-car-open${trunkBusy ? ' is-busy' : ''}`}
                  pendingLabel=""
                  title="Bagajı tetikle"
                  ariaLabel="Bagajı tetikle"
                  disabled={!allowWrite || !allowSensitive}
                  confirm="Bagaj kilidi açılacak. Emin misin?"
                >
                  {trunkBusy ? <span className="spinner" /> : 'Tetikle'}
                </CommandButton>
              </form>
              <form className="tv-car-horn-form" action={commandAction}>
                <input type="hidden" name="vin" value={vin} />
                <input type="hidden" name="back" value="/" />
                <input type="hidden" name="inline" value="1" />
                <input type="hidden" name="command" value="find_car" />
                <CommandButton
                  className={`tv-car-horn${hornBusy ? ' is-busy' : justDone('find_car') ? ' is-done' : ''}`}
                  pendingLabel=""
                  title="Korna çalıp farlar yansın"
                  ariaLabel="Korna"
                  disabled={!allowWrite || !allowSensitive}
                  confirm="Korna çalıp farlar yanacak. Emin misin?"
                >
                  {hornBusy ? (
                    <span className="spinner" />
                  ) : (
                    <img className="tv-car-horn-img" src="/icons/vehicle-horn.webp" alt="" />
                  )}
                </CommandButton>
              </form>
              <div className="tv-tire-overlay" aria-label="Lastik basınçları">
                <div className="tv-tire left fl">
                  <b>{tyreFl}</b>
                </div>
                <div className="tv-tire right fr">
                  <b>{tyreFr}</b>
                </div>
                <div className="tv-tire left rl">
                  <b>{tyreRl}</b>
                </div>
                <div className="tv-tire right rr">
                  <b>{tyreRr}</b>
                </div>
              </div>
            </div>

            <div className="tv-chips tv-control-chips">
              <span className="tv-chip">
                Kapılar <b>{openBodyLabel(doorsOpen, doorsOpenMask, 'kapı')}</b>
              </span>
              {showWindows ? (
                <span className="tv-chip">
                  Camlar <b>{openBodyLabel(windowsOpen, windowsOpenMask, 'cam')}</b>
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        {screen === 'climate' ? (
          <div className="tv-screen tv-climate-screen" key="climate">
            {headerBack('Klima')}

            <div className="tv-climate-car">
              {climateImg ? (
                <div className={`tv-climate-photo${climateImage ? ' is-dedicated' : ''}`}>
                  <img src={climateImg} alt={`${title} iç görünüm`} />
                  <span
                    className="tv-photo-tint"
                    style={{
                      background: paint,
                      ...maskStyle(climateImgMask),
                    }}
                    aria-hidden
                  />
                  {showSeats ? (
                    <div className="tv-climate-seats">
                      <HeatSeat
                        side="Sol"
                        level={left}
                        disabled={!allowWrite}
                        onCycle={() => changeSeat('left')}
                      />
                      <HeatSeat
                        side="Sağ"
                        level={right}
                        disabled={!allowWrite}
                        onCycle={() => changeSeat('right')}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="tv-climate-sheet">
              <div className="tv-climate-meta">
                İç {intTempC !== null ? `${fixed(intTempC, 0)}°C` : '—'}
                <span>·</span>
                Dış {extTempC !== null ? `${fixed(extTempC, 0)}°C` : '—'}

              </div>

              <div className="tv-climate-row">
                <form action={climate ? commandAction : comfortAction}>
                  <input type="hidden" name="vin" value={vin} />
                  <input type="hidden" name="back" value="/" />
                  <input type="hidden" name="inline" value="1" />
                  {climate ? (
                    <input type="hidden" name="command" value="climate_off" />
                  ) : (
                    <>
                      <input type="hidden" name="temperature" value={temp} />
                      <input type="hidden" name="seatLeft" value={left} />
                      <input type="hidden" name="seatRight" value={right} />
                    </>
                  )}
                  <CommandButton
                    className={`tv-climate-btn${climate ? ' is-on' : ''}${climateBusy ? ' is-busy' : ''}`}
                    pendingLabel=""
                    disabled={!allowWrite}
                  >
                    {climateBusy ? <span className="spinner" /> : <IconPower />}
                    <span>{climate ? 'Açık' : 'Kapalı'}</span>
                  </CommandButton>
                </form>

                <div className="tv-temp">
                  <button
                    type="button"
                    className="tv-temp-step"
                    onClick={() => changeTemp(-1)}
                    disabled={!allowWrite || temp <= climateMin}
                    aria-label="Sıcaklığı azalt"
                  >
                    ‹
                  </button>
                  <span className="tv-temp-value">
                    {temp}
                    <small>°</small>
                  </span>
                  <button
                    type="button"
                    className="tv-temp-step"
                    onClick={() => changeTemp(1)}
                    disabled={!allowWrite || temp >= climateMax}
                    aria-label="Sıcaklığı arttır"
                  >
                    ›
                  </button>
                </div>

                <form action={commandAction}>
                  <input type="hidden" name="vin" value={vin} />
                  <input type="hidden" name="back" value="/" />
                  <input type="hidden" name="inline" value="1" />
                  <input type="hidden" name="command" value="defrost" />
                  <input type="hidden" name="temperature" value={temp} />
                  <CommandButton
                    className={`tv-climate-btn${
                      defrostBusy ? ' is-busy' : justDone('defrost') ? ' is-on' : ''
                    }`}
                    pendingLabel=""
                    disabled={!allowWrite}
                  >
                    {defrostBusy ? (
                      <span className="spinner" />
                    ) : (
                      <span className="tv-climate-img" aria-hidden />
                    )}
                    <span>Ön cam</span>
                  </CommandButton>
                </form>
              </div>
            </div>
          </div>
        ) : null}

        {screen === 'charge' ? (
          <div className="tv-screen tv-charge-screen" key="charge">
            {headerBack('Şarj')}

            <div className="tv-charge-hero">
              {heroImage ? (
                <div className="tv-charge-photo">
                  <img src={heroImage} alt={`${title} şarj görünümü`} />
                  <span
                    className="tv-photo-tint"
                    style={{ background: paint, ...maskStyle(heroMask) }}
                    aria-hidden
                  />
                  {heroGlow ? (
                    <span
                      className="tv-photo-glow"
                      style={{ backgroundImage: `url(${heroGlow})`, ...maskStyle(heroMask) }}
                      aria-hidden
                    />
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="tv-charge-soc">
              <div className="tv-charge-big">
                <b>{fixed(rangeKm, 0)} km</b>
                <span>%{fixed(soc, 1)}</span>
              </div>
              <div className="tv-charge-now">
                {charging ? (
                  <>
                    <b>
                      {chargeKind ? `${chargeKind} · ` : ''}
                      {chargeText}
                    </b>
                    {chargeRemainingMin ? (
                      <span>Kalan {durationLabel(chargeRemainingMin)}</span>
                    ) : null}
                    {chargeFinishText ? <span>{chargeFinishText}</span> : null}
                  </>
                ) : gunConnected ? (
                  <b>Kablo takılı</b>
                ) : null}
              </div>
            </div>

            <div className="tv-limit">
              <div
                ref={limitTrackRef}
                className={`tv-limit-track${limitOn && allowWrite ? ' is-editable' : ''}`}
                role={limitOn ? 'slider' : 'progressbar'}
                aria-label={limitOn ? 'Şarj sınırı' : 'Şarj doluluğu'}
                aria-valuemin={limitOn ? 40 : 0}
                aria-valuemax={100}
                aria-valuenow={
                  limitOn ? limit : Math.round(Math.max(0, Math.min(100, soc ?? 0)))
                }
                onPointerDown={(event) => {
                  if (!allowWrite || !limitOn) return;
                  limitDragging.current = true;
                  setLimitTouching(true);
                  try {
                    event.currentTarget.setPointerCapture(event.pointerId);
                  } catch {
                    // Pointer capture is best-effort.
                  }
                  updateLimitFromPointer(event.clientX);
                }}
                onPointerMove={(event) => {
                  if (!allowWrite || !limitOn || !limitDragging.current) return;
                  updateLimitFromPointer(event.clientX);
                }}
                onPointerUp={() => {
                  if (!limitDragging.current) return;
                  limitDragging.current = false;
                  setLimitTouching(false);
                  saveLimit();
                }}
                onPointerCancel={() => {
                  if (!limitDragging.current) return;
                  limitDragging.current = false;
                  setLimitTouching(false);
                  saveLimit();
                }}
              >
                <span
                  className="tv-limit-fill"
                  style={{ width: `${Math.max(0, Math.min(100, soc ?? 0))}%` }}
                />
                <span
                  className="tv-limit-now"
                  style={{ left: `${Math.max(0, Math.min(100, soc ?? 0))}%` }}
                />
                {limitOn ? <span className="tv-limit-knob" style={{ left: `${limit}%` }} /> : null}
              </div>
              {limitOn ? (
                <div className="tv-limit-legend">
                  <span>Şarj sınırı %{limit}</span>
                </div>
              ) : null}
            </div>
            {limitOn ? (
              <form
                ref={limitFormRef}
                action={chargeLimitMode === 'virtual' ? virtualLimitAction : commandAction}
                className="tv-home-charge-form"
              >
                <input type="hidden" name="vin" value={vin} />
                <input type="hidden" name="inline" value="1" />
                {chargeLimitMode === 'virtual' ? (
                  <>
                    <input type="hidden" name="enabled" value="1" />
                    <input ref={limitInputRef} type="hidden" name="soc" defaultValue={limit} />
                  </>
                ) : (
                  <>
                    <input type="hidden" name="command" value="target_soc" />
                    <input ref={limitInputRef} type="hidden" name="targetSoc" defaultValue={limit} />
                  </>
                )}
              </form>
            ) : null}

            <form action={commandAction} className="tv-charge-action">
              <input type="hidden" name="vin" value={vin} />
              <input type="hidden" name="back" value="/" />
              <input type="hidden" name="inline" value="1" />
              <input type="hidden" name="command" value={charging ? 'charge_stop' : 'charge_start'} />
              <CommandButton
                className={`tv-primary${charging ? ' is-stop' : ''}${chargeBusy ? ' is-busy' : ''}`}
                pendingLabel=""
                confirm={charging ? 'Şarjı durdurmak istiyor musun?' : undefined}
                disabled={!allowWrite || (!charging && !gunConnected)}
              >
                {chargeBusy ? (
                  <span className="spinner" />
                ) : charging ? (
                  'Şarjı durdur'
                ) : (
                  'Şarjı başlat'
                )}
              </CommandButton>
            </form>

            <div className="tv-settings">
              <div className="tv-setting">
                <span>Şarj akımı</span>
                <div className="tv-seg">
                  {[
                    { value: 6, label: '6 A' },
                    { value: 8, label: '8 A' },
                    { value: 16, label: '16 A' },
                    { value: 0, label: 'Maks' },
                  ].map((option) => (
                    <form key={option.value} action={commandAction}>
                      <input type="hidden" name="vin" value={vin} />
                      <input type="hidden" name="inline" value="1" />
                      <input type="hidden" name="command" value="charge_current" />
                      <input type="hidden" name="currentLimitA" value={option.value} />
                      <button
                        type="submit"
                        className={chargeCurrentLimitA === option.value ? 'is-on' : ''}
                        disabled={!allowWrite}
                      >
                        {option.label}
                      </button>
                    </form>
                  ))}
                </div>
              </div>

              <div className="tv-setting">
                <span>Pil ısıtma</span>
                <HeatToggle
                  vin={vin}
                  action={commandAction}
                  disabled={!allowWrite}
                  initialOn={batteryHeat === 1}
                  onDemoBlocked={demoPreview ? () => showDemoNotice() : undefined}
                />
              </div>

              {chargeLimitMode === 'virtual' ? (
                <div className="tv-setting">
                  <span>Sanal şarj sınırı</span>
                  <form action={virtualLimitAction}>
                    <input type="hidden" name="vin" value={vin} />
                    <input type="hidden" name="back" value="/sarj" />
                    <input type="hidden" name="inline" value="1" />
                    <input type="hidden" name="soc" value={limit} />
                    <input type="hidden" name="enabled" value={chargeLimitEnabled ? '0' : '1'} />
                    <button
                      type="submit"
                      className={`tv-switch${chargeLimitEnabled ? ' is-on' : ''}`}
                      disabled={!allowWrite}
                      aria-pressed={chargeLimitEnabled}
                      aria-label="Sanal şarj sınırını aç veya kapat"
                    />
                  </form>
                </div>
              ) : null}
            </div>

            <div className="tv-seg tv-seg-wide">
              {rangeOptions.map((option) => (
                <Link
                  key={option.key}
                  href={option.href}
                  className={option.active ? 'is-on' : ''}
                  replace scroll={false}
                >
                  {option.label}
                </Link>
              ))}
            </div>

            <div className="tv-seg tv-seg-wide">
              {(['all', 'AC', 'DC'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  className={historyKind === key ? 'is-on' : ''}
                  onClick={() => setHistoryKind(key)}
                >
                  {key === 'all' ? 'Tümü' : key}
                  {' '}
                  <small>{chargeCounts[key]}</small>
                </button>
              ))}
            </div>

            {chargeStatsByKind[historyKind].length > 0 ? (
              <details className="tv-group">
                <summary>
                  <span>Şarj istatistikleri</span>
                  <IconChevron />
                </summary>
                <dl className="tv-lines">
                  {chargeStatsByKind[historyKind].map((stat) => (
                    <div key={stat.label}>
                      <dt>{stat.label}</dt>
                      <dd>{stat.value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            ) : null}

            {charging && chargeTech ? (
              <details className="tv-group">
                <summary>
                  <span>Teknik bilgiler</span>
                  <IconChevron />
                </summary>
                <div className="tv-tech-groups">
                  <div className="tv-tech-table">
                    <div className="tv-tech-line">
                      <span className="tv-tech-name">Batarya</span>
                      <b>{chargeTech.battery.voltage}</b>
                      <b>{chargeTech.battery.current}</b>
                      <b>{chargeTech.battery.power}</b>
                    </div>
                    {chargeTech.request ? (
                      <div className="tv-tech-line">
                        <span className="tv-tech-name">Talep</span>
                        <span aria-hidden />
                        <b>{chargeTech.request.current}</b>
                        <b>{chargeTech.request.power}</b>
                      </div>
                    ) : null}
                    {chargeTech.ac ? (
                      <div className="tv-tech-line">
                        <span className="tv-tech-name">AC giriş</span>
                        <b>{chargeTech.ac.voltage}</b>
                        <b>{chargeTech.ac.current}</b>
                        <b>{chargeTech.ac.power}</b>
                      </div>
                    ) : null}
                  </div>

                  {chargeTech.rows.length > 0 ? (
                    <dl className="tv-tech-lines">
                      {chargeTech.rows.map((row) => (
                        <div key={row.label}>
                          <dt>{row.label}</dt>
                          <dd>{row.value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                </div>
              </details>
            ) : null}

            <div className="tv-section-head">
              <span>Şarj geçmişi</span>
              <Link href={`/charging?vin=${encodeURIComponent(vin)}`}>Tümü</Link>
            </div>

            {chargeDays.length > 0 ? (
              <div className="tv-months">
                {chargeMonths.map((month) => (
                  <details className="tv-month" key={month.key} open>
                    <summary className="tv-month-label">
                      <span>{month.label}</span>
                      <span className="tv-chev" aria-hidden />
                    </summary>
                    <div className="tv-days">
                      {month.days.map((day) => (
                        <div className="tv-day" key={day.key}>
                          <div className="tv-day-label">{day.label}</div>
                          {day.items.map((session) => (
                            <details className="tv-session" key={session.key}>
                              <summary>
                                <span className="tv-session-time">{session.time}</span>
                                <span className="tv-session-mid">{session.soc}</span>
                                <span className="tv-session-end">{session.kind ?? '—'}</span>
                                <span className="tv-chev" aria-hidden />
                              </summary>
                              <div className="tv-session-body">
                                <dl className="tv-lines">
                                  <div>
                                    <dt>Bitiş</dt>
                                    <dd>{session.endTime ?? 'Devam ediyor'}</dd>
                                  </div>
                                  <div>
                                    <dt>Süre</dt>
                                    <dd>{session.duration}</dd>
                                  </div>
                                  <div>
                                    <dt>En yüksek güç</dt>
                                    <dd>{session.peak}</dd>
                                  </div>
                                  <div>
                                    <dt>Alınan enerji</dt>
                                    <dd>
                                      <ChargeEnergyField
                                        vin={vin}
                                        sessionStart={session.sessionStart}
                                        energy={session.energy}
                                        action={chargeEnergyAction}
                                      />
                                    </dd>
                                  </div>
                                  <div>
                                    <dt>Birim fiyat</dt>
                                    <dd>
                                      <ChargeUnitPriceField
                                        vin={vin}
                                        sessionStart={session.sessionStart}
                                        unitPrice={session.unitPrice}
                                        action={chargeUnitPriceAction}
                                      />
                                    </dd>
                                  </div>
                                  <div>
                                    <dt>Maliyet</dt>
                                    <dd>
                                      {session.cost !== null ? tryCurrency.format(session.cost) : '—'}
                                    </dd>
                                  </div>
                                </dl>
                                <details className="tv-session-chart">
                                  <summary>
                                    <span>Grafiğini aç</span>
                                  </summary>
                                  <div className="tv-session-chart-body">
                                    <ChargeChart
                                      power={session.powerSeries}
                                      soc={session.socSeries}
                                    />
                                  </div>
                                </details>
                              </div>
                            </details>
                          ))}
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            ) : (
              <div className="tv-empty-line">
                {historyKind === 'all'
                  ? 'Henüz şarj kaydı yok.'
                  : `Son kayıtlarda ${historyKind} şarj yok.`}
              </div>
            )}
          </div>
        ) : null}

        {screen === 'drive' ? (
          <div className="tv-screen" key="drive">
            {headerBack('Sürüş')}

            <div className="tv-seg tv-seg-wide">
              {rangeOptions.map((option) => (
                <Link
                  key={option.key}
                  href={option.href}
                  className={option.active ? 'is-on' : ''}
                  replace scroll={false}
                >
                  {option.label}
                </Link>
              ))}
            </div>

            <details className="tv-group tv-drive-panel" open>
              <summary>
                <span>Sürüş</span>
                <IconChevron />
              </summary>
              <div className="tv-drive-panel-body">
                {driveSummary.length >= 4 ? (
                  <>
                    <div className="tv-figure">
                      <b>{driveSummary[1].value}</b>
                      <span>Toplam mesafe</span>
                    </div>
                    <div className="tv-drive-facts">
                      <span>
                        <HighlightNumbers value={driveSummary[0].value} />{' '}sürüş
                      </span>
                      <span>
                        <HighlightNumbers value={driveSummary[2].value} />
                      </span>
                      <span>
                        <HighlightNumbers value={driveSummary[3].value} />
                      </span>
                    </div>
                  </>
                ) : null}

                {tripDays.length > 0 ? (
                  <div className="tv-months">
                    {tripMonths.map((month) => (
                      <details className="tv-month" key={month.key} open>
                        <summary className="tv-month-label">
                          <span>{month.label}</span>
                          <span className="tv-chev" aria-hidden />
                        </summary>
                        <div className="tv-days">
                          {month.days.map((day) => {
                            const totalDistance = day.items.reduce(
                              (sum, trip) => sum + (trip.distanceKm ?? 0),
                              0,
                            );
                            const hasDistance = day.items.some((trip) => trip.distanceKm !== null);
                            const totalEnergy = day.items.reduce(
                              (sum, trip) => sum + (trip.energyKwh ?? 0),
                              0,
                            );
                            const hasEnergy = day.items.some((trip) => trip.energyKwh !== null);
                            const totalHours = day.items.reduce(
                              (sum, trip) => sum + (trip.hours ?? 0),
                              0,
                            );
                            const hasHours = day.items.some((trip) => trip.hours !== null);
                            const dayTotals = [
                              hasDistance ? `${fixed(totalDistance, 1)} km` : '— km',
                              hasEnergy ? `${fixed(totalEnergy, 1)} kWh` : '— kWh',
                              hasHours ? hoursLabel(totalHours) : '—',
                            ].join(' · ');
                            return (
                              <div className="tv-day" key={day.key}>
                                <div className="tv-day-label">
                                  <span>{day.label}</span>
                                  {dayTotals ? (
                                    <span className="tv-day-totals">{dayTotals}</span>
                                  ) : null}
                                </div>
                                {day.items.map((trip) => (
                                  <details className="tv-session" key={trip.key}>
                                    <summary>
                                      <span className="tv-session-time">
                                        {trip.time}
                                        {trip.endTime ? `–${trip.endTime}` : ''}
                                      </span>
                                      <span className="tv-session-mid">{trip.distance}</span>
                                      <span className="tv-session-end">{trip.duration}</span>
                                      <span className="tv-chev" aria-hidden />
                                    </summary>
                                    <div className="tv-session-body">
                                      <dl className="tv-lines">
                                        <div>
                                          <dt>Süre</dt>
                                          <dd>{trip.duration}</dd>
                                        </div>
                                        <div>
                                          <dt>Batarya</dt>
                                          <dd>{trip.soc}</dd>
                                        </div>
                                        <div>
                                          <dt>Enerji</dt>
                                          <dd>{trip.energy}</dd>
                                        </div>
                                        <div>
                                          <dt>Tüketim</dt>
                                          <dd>{trip.consumption}</dd>
                                        </div>
                                        <div>
                                          <dt>Ortalama hız</dt>
                                          <dd>{trip.speed}</dd>
                                        </div>
                                      </dl>
                                      <details className="tv-session-chart">
                                        <summary>
                                          <span>Grafiğini aç</span>
                                        </summary>
                                        <div className="tv-session-chart-body">
                                          <TimeChart
                                            series={trip.chart}
                                            decimals={0}
                                            height={260}
                                          />
                                        </div>
                                      </details>
                                    </div>
                                  </details>
                                ))}
                              </div>
                            );
                          })}
                        </div>
                      </details>
                    ))}
                  </div>
                ) : (
                  <div className="tv-empty-line">Bu aralıkta sürüş kaydı yok.</div>
                )}
              </div>
            </details>

            {driveIdle.length > 0 ? (
              <details className="tv-group tv-drive-panel" open>
                <summary>
                  <span>Klima / bekleme</span>
                  <IconChevron />
                </summary>
                <div className="tv-drive-panel-body">
                  <div className="tv-months">
                    {idleMonths.map((month) => (
                      <details className="tv-month" key={month.key} open>
                        <summary className="tv-month-label">
                          <span>{month.label}</span>
                          <span className="tv-chev" aria-hidden />
                        </summary>
                        <div className="tv-days">
                          {month.days.map((day) => (
                            <div className="tv-day" key={day.key}>
                              <div className="tv-day-label">{day.label}</div>
                              {day.items.map((item) => (
                                <div className="tv-session tv-idle" key={item.key}>
                                  <div className="tv-session-row">
                                    <span className="tv-session-time">
                                      {item.time}
                                      {item.endTime ? `–${item.endTime}` : ''}
                                    </span>
                                    <span className="tv-session-mid">{item.kind}</span>
                                    <span className="tv-session-end">{item.duration}</span>
                                  </div>
                                  <div className="tv-session-sub">
                                    Kabin {item.cabin}
                                    {item.soc !== '—' ? ` · ${item.soc}` : ''}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </details>
                    ))}
                  </div>
                </div>
              </details>
            ) : null}
          </div>
        ) : null}

        {screen === 'charts' ? (
          <div className="tv-screen" key="charts">
            {headerBack('Grafikler')}

            {vehicles.length > 1 ? (
              <div className="chips vehicle-chips tv-vehicle-chips">
                {vehicles.map((item) => {
                  const activeHref =
                    rangeOptions.find((option) => option.active)?.href ?? '';
                  const query = new URLSearchParams(activeHref.split('?')[1] ?? '');
                  query.set('vin', item.vin);
                  return (
                    <Link
                      key={item.vin}
                      href={`/grafik?${query.toString()}`}
                      replace
                      scroll={false}
                      className={`chip ${item.vin === vin ? 'active' : ''}`}
                    >
                      {item.title}
                    </Link>
                  );
                })}
              </div>
            ) : null}

            <div className="tv-seg tv-seg-wide">
              {rangeOptions.map((option) => (
                <Link
                  key={option.key}
                  href={option.href}
                  className={option.active ? 'is-on' : ''}
                  replace scroll={false}
                >
                  {option.label}
                </Link>
              ))}
            </div>

            <div className="tv-seg tv-seg-tabs">
              {chartGroups.map((group) => (
                <button
                  key={group.key}
                  type="button"
                  className={group.key === chartGroup ? 'is-on' : ''}
                  onClick={() => setChartGroup(group.key)}
                >
                  {group.label}
                </button>
              ))}
            </div>

            <div className="tv-chips tv-metric-chips">
              {chartGroups
                .find((group) => group.key === chartGroup)
                ?.options.map((option) => (
                  <Link
                    key={option.key}
                    href={option.href}
                    className={`tv-chip${option.active ? ' is-on' : ''}`}
                    replace scroll={false}
                  >
                    {option.label}
                  </Link>
                ))}
            </div>

            {chartSeries.length > 0 ? (
              <>
                <div className="tv-chart">
                  <TimeChart
                    series={chartSeries.map((series) => ({
                      label: series.label,
                      color: series.color,
                      points: series.points,
                      labels: series.valueLabels,
                      unit: series.unit,
                      decimals: series.decimals,
                    }))}
                    unit={chartSeries.length === 1 ? chartSeries[0].unit || undefined : undefined}
                    decimals={chartSeries.length === 1 ? chartSeries[0].decimals : 1}
                    height={240}
                  />
                </div>
                {chartSeries.length === 1 ? (
                  <div className="tv-facts">
                    <div>
                      <span>En düşük</span>
                      <b>{chartSeries[0].min}</b>
                    </div>
                    <div>
                      <span>Ortalama</span>
                      <b>{chartSeries[0].avg}</b>
                    </div>
                    <div>
                      <span>En yüksek</span>
                      <b>{chartSeries[0].max}</b>
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="tv-empty-line">Grafik için yukarıdan bir ölçüm seç.</div>
            )}

            {balanceDrivePoints.length > 0 ? (
              <>
                <div className="tv-section-head">
                  <span>Sürüş / klima dengesi</span>
                  <span>günlük</span>
                </div>
                <div className="tv-chart">
                  <TimeChart
                    series={[
                      {
                        label: 'Sürüş',
                        color: '#3DDC97',
                        points: balanceDrivePoints,
                        unit: 'dk',
                        decimals: 0,
                      },
                      {
                        label: 'Klima / bekleme',
                        color: '#F5B942',
                        points: balanceIdlePoints,
                        unit: 'dk',
                        decimals: 0,
                      },
                    ]}
                    unit="dk"
                    decimals={0}
                    height={200}
                    yMin={0}
                  />
                </div>
                {balanceStats.length > 0 ? (
                  <div className="tv-facts">
                    {balanceStats.map((stat) => (
                      <div key={stat.label}>
                        <span>{stat.label}</span>
                        <b>{stat.value}</b>
                      </div>
                    ))}
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      {infoOpen ? (
        <div
          className="tv-sheet-overlay"
          role="presentation"
          onClick={() => setInfoOpen(false)}
        >
          <div className="tv-sheet" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="tv-sheet-handle" />
            <div className="tv-sheet-title">{title}</div>
            <dl className="tv-info">
              <div>
                <dt>Son veri</dt>
                <dd>{lastUpdateLabel}</dd>
              </div>
              <div>
                <dt>Bir sonraki veri</dt>
                <dd>{nextPollLabel}</dd>
              </div>
              <div>
                <dt>Araç km</dt>
                <dd>{odometerKm !== null ? `${fixed(odometerKm, 0)} km` : '—'}</dd>
              </div>
              <div>
                <dt>VIN</dt>
                <dd>…{vin.slice(-6)}</dd>
              </div>
            </dl>
            <button className="tv-primary" type="button" onClick={() => setInfoOpen(false)}>
              Kapat
            </button>
          </div>
        </div>
      ) : null}
      {demoNotice ? (
        <div className="tv-demo-toast" role="status">
          {demoNotice}
        </div>
      ) : null}
    </div>
  );
}

import type { ChartSeries } from '@/components/TimeChart';
import type { Sample } from './types';

/** AC power from the on-board charger input. */
export function acPowerKw(sample: Sample): number | null {
  if (sample.chargeAcVoltageV === null || sample.chargeAcCurrentA === null) return null;
  return (sample.chargeAcVoltageV * sample.chargeAcCurrentA) / 1000;
}

/** Power the car asked the charger for (requested current × pack voltage). */
export function requestedPowerKw(sample: Sample): number | null {
  if (sample.chargeRequestedCurrentA === null) return null;
  const voltage = sample.chargeAcVoltageV ?? sample.chargingVoltageV;
  if (voltage === null) return null;
  return (sample.chargeRequestedCurrentA * voltage) / 1000;
}

export function chargePoints(
  samples: Sample[],
  valueOf: (sample: Sample) => number | null,
): { ts: number; value: number }[] {
  const points: { ts: number; value: number }[] = [];
  for (const sample of samples) {
    const value = valueOf(sample);
    if (value !== null && Number.isFinite(value)) points.push({ ts: sample.ts, value });
  }
  return points;
}

export function mkSeries(
  label: string,
  color: string,
  points: { ts: number; value: number }[],
): ChartSeries[] {
  return points.length > 0 ? [{ label, color, points }] : [];
}

/** Power and SOC series shared by the charging page panel and the detail page. */
export function chargeSeries(samples: Sample[]): {
  power: ChartSeries[];
  soc: ChartSeries[];
} {
  // Only readings where the car reported charging belong to the session chart;
  // the poll that closes the session (or a later trip) must not extend it.
  const charging = samples.filter((sample) => sample.charging === 1);
  return {
    power: [
      ...mkSeries('AC güç', '#F87171', chargePoints(charging, acPowerKw)),
      ...mkSeries('DC güç', '#5AC8FA', chargePoints(charging, (sample) => sample.chargingPowerKw)),
      ...mkSeries('Beklenen güç', '#F5B942', chargePoints(charging, requestedPowerKw)),
    ],
    soc: [
      {
        label: 'Batarya',
        color: '#35D399',
        points: chargePoints(charging, (sample) => sample.soc),
      },
    ],
  };
}

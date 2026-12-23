import type { PressureUnit } from './types';

/**
 * Tyre pressure is stored in bar (SAIC reports 0.04 bar steps). The UI lets
 * the user cycle bar → psi → kPa; conversions live here so the dashboard,
 * charts and session views all agree.
 */

export const PRESSURE_UNITS: PressureUnit[] = ['bar', 'psi', 'kPa'];

const PSI_PER_BAR = 14.5037738;
const KPA_PER_BAR = 100;

export function pressureFromBar(bar: number | null | undefined, unit: PressureUnit): number | null {
  if (bar === null || bar === undefined || Number.isNaN(bar)) return null;
  if (unit === 'psi') return bar * PSI_PER_BAR;
  if (unit === 'kPa') return bar * KPA_PER_BAR;
  return bar;
}

export function pressureDecimals(unit: PressureUnit): number {
  if (unit === 'bar') return 2;
  if (unit === 'psi') return 1;
  return 0;
}


export function formatPressure(bar: number | null | undefined, unit: PressureUnit): string {
  const value = pressureFromBar(bar, unit);
  if (value === null) return '—';
  return value.toFixed(pressureDecimals(unit));
}

export function nextPressureUnit(unit: PressureUnit): PressureUnit {
  const index = PRESSURE_UNITS.indexOf(unit);
  return PRESSURE_UNITS[(index + 1) % PRESSURE_UNITS.length];
}

export function pressureUnitLabel(unit: PressureUnit): string {
  return unit === 'kPa' ? 'kPa' : unit;
}

import { SaicError } from '../core/saic/client';
import { COMMAND_LABELS, type CommandKind } from '../core/saic/commands';
import type { Sample } from '../core/types';

export type LocalCommandPayload = Partial<
  Omit<import('../core/saic/commands').CommandRequest, 'command'>
>;

export const VERIFY_FIRST_DELAY_MS = 20_000;
export const VERIFY_RETRY_MS = 30_000;
export const VERIFY_TIMEOUT_MS = 90_000;
export const COMMAND_REFRESH_DELAY_MS = 30_000;
export const COMMAND_COOLDOWN_MS = 10 * 60_000;
export const CANCELLED_MESSAGE = 'Daha yeni bir komutla değiştirildi.';

export const COOLDOWN_KEY = 'commandCooldown.local';

const FAMILIES: string[][] = [
  ['lock', 'unlock'],
  ['climate_on', 'climate_off', 'defrost'],
  ['heated_seats'],
  ['heated_seats_rear'],
  ['steering_wheel_heat'],
  ['charge_start', 'charge_stop'],
  ['target_soc'],
  ['charge_current'],
  ['battery_heat_on', 'battery_heat_off'],
  ['schedule_charging'],
  ['schedule_battery_heat'],
  ['windows_close', 'windows_ventilate', 'windows_open'],
  ['find_car'],
  ['tailgate'],
];

export function familyCommands(command: string): string[] {
  for (const family of FAMILIES) {
    if (family.includes(command)) return family;
  }
  return [command];
}

export function parseCommandPayload(raw: string): LocalCommandPayload {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as LocalCommandPayload) : {};
  } catch {
    return {};
  }
}

const clampSeat = (value: unknown): number =>
  Math.min(3, Math.max(0, Math.round(Number(value ?? 0))));

/** State predicate for commands whose result the car reports back. */
export function commandMatcher(
  command: CommandKind,
  payload: LocalCommandPayload,
): ((sample: Sample) => boolean) | null {
  switch (command) {
    case 'lock':
      return (sample) => sample.locked === 1;
    case 'unlock':
      return (sample) => sample.locked === 0;
    case 'climate_on':
    case 'defrost':
      return (sample) => sample.climateOn === 1;
    case 'climate_off':
      return (sample) => sample.climateOn === 0;
    case 'heated_seats': {
      const left = clampSeat(payload.seatLeft);
      const right = clampSeat(payload.seatRight);
      return (sample) => sample.seatHeatLeft === left && sample.seatHeatRight === right;
    }
    case 'steering_wheel_heat': {
      const target = (payload.steeringHeat ?? 0) > 0 ? 1 : 0;
      return (sample) => sample.steeringHeat === target;
    }
    case 'charge_start':
      return (sample) => sample.charging === 1;
    case 'charge_stop':
      return (sample) => sample.charging === 0;
    case 'target_soc': {
      const percentage = Number(payload.targetSoc ?? 80);
      return (sample) => sample.targetSoc === percentage;
    }
    case 'charge_current': {
      const amps = Number(payload.currentLimitA ?? 0);
      return (sample) => sample.chargeCurrentLimitA === amps;
    }
    default:
      return null;
  }
}

export function verifiedMessage(command: CommandKind, payload: LocalCommandPayload): string {
  switch (command) {
    case 'lock':
      return 'Araç kilitlendi.';
    case 'unlock':
      return 'Araç kilidi açıldı.';
    case 'climate_on': {
      const min = payload.temperatureMin ?? 17;
      const max = payload.temperatureMax ?? 33;
      const celsius = Math.min(max, Math.max(min, Math.round(payload.temperatureC ?? 22)));
      return `Klima açıldı (${celsius} °C).`;
    }
    case 'climate_off':
      return 'Klima kapatıldı.';
    case 'defrost':
      return 'Ön cam çözme başlatıldı.';
    case 'heated_seats':
      return `Koltuk ısıtma uygulandı (sol ${clampSeat(payload.seatLeft)}, sağ ${clampSeat(payload.seatRight)}).`;
    case 'steering_wheel_heat':
      return (payload.steeringHeat ?? 0) > 0
        ? 'Direksiyon ısıtma açıldı.'
        : 'Direksiyon ısıtma kapatıldı.';
    case 'charge_start':
      return 'Şarj başladı.';
    case 'charge_stop':
      return 'Şarj durdu.';
    case 'target_soc':
      return `Hedef şarj %${Number(payload.targetSoc ?? 80)} olarak doğrulandı.`;
    case 'charge_current': {
      const amps = Number(payload.currentLimitA ?? 0);
      return `Şarj akımı ${amps === 0 ? 'maksimum' : `${amps} A`} olarak doğrulandı.`;
    }
    default:
      return `${COMMAND_LABELS[command] ?? command} tamamlandı.`;
  }
}

export function requiresPhysicalKeyReset(error: unknown): boolean {
  return (
    error instanceof SaicError &&
    /physical key|fiziksel anahtar|restart the vehicle|arac[ıi].*yeniden ba[sş]lat/i.test(
      error.message,
    )
  );
}

export function isRateLimitError(error: unknown): boolean {
  if (requiresPhysicalKeyReset(error)) return false;
  return (
    error instanceof SaicError &&
    (error.code === 429 || /too frequent|frequency/i.test(error.message))
  );
}

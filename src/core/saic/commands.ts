import { SaicError, type ControlParam, type ControlResult, type SaicClient } from './client';

/**
 * Vehicle commands as the iSmart app sends them: request types and parameter
 * ids from the SAIC app protocol (same names as `saic_ismart_client_ng`).
 * Values are raw bytes and are base64-encoded by the client.
 */
const RVC = {
  findCar: '0',
  lock: '1',
  unlock: '2',
  windows: '3',
  heatedSeats: '5',
  climate: '6',
  heatedSteeringWheel: '8',
} as const;

const PARAM = {
  findCarEnable: 1,
  findCarHorn: 2,
  findCarLights: 3,
  unknown4: 4,
  unknown5: 5,
  unknown6: 6,
  lockId: 7,
  windowSunroof: 8,
  windowDriver: 9,
  window2: 10,
  window3: 11,
  window4: 12,
  windowOpenClose: 13,
  heatedSeatFrontLeft: 17,
  heatedSeatFrontRight: 18,
  fanSpeed: 19,
  temperature: 20,
  acOnOff: 22,
  heatedSteeringWheel: 24,
  heatedSeatRearLeft: 25,
  heatedSeatRearRight: 26,
  max: 0xff,
} as const;

const LOCK_ID = {
  tailgate: 2,
  doors: 3,
} as const;

function param(id: number, bytes: number[]): ControlParam {
  return { id, bytes };
}

const endOfParams = () => param(PARAM.max, [0, 0, 0, 0]);

export type CommandKind =
  | 'lock'
  | 'unlock'
  | 'tailgate'
  | 'climate_on'
  | 'climate_off'
  | 'defrost'
  | 'heated_seats'
  | 'heated_seats_rear'
  | 'steering_wheel_heat'
  | 'charge_start'
  | 'charge_stop'
  | 'target_soc'
  | 'charge_current'
  | 'battery_heat_on'
  | 'battery_heat_off'
  | 'schedule_charging'
  | 'schedule_battery_heat'
  | 'windows_close'
  | 'windows_ventilate'
  | 'windows_open'
  | 'find_car';

export const COMMAND_LABELS: Record<CommandKind, string> = {
  lock: 'Kilitle',
  unlock: 'Kilit aç',
  tailgate: 'Bagaj kilidini aç',
  climate_on: 'Klima aç',
  climate_off: 'Klima kapat',
  defrost: 'Ön cam çöz',
  heated_seats: 'Koltuk ısıtma',
  heated_seats_rear: 'Arka koltuk ısıtma',
  steering_wheel_heat: 'Direksiyon ısıtma',
  charge_start: 'Şarjı başlat',
  charge_stop: 'Şarjı durdur',
  target_soc: 'Hedef SOC',
  charge_current: 'Şarj akımı',
  battery_heat_on: 'Pil ısıtmayı aç',
  battery_heat_off: 'Pil ısıtmayı kapat',
  schedule_charging: 'Araç şarj planı',
  schedule_battery_heat: 'Araç pil ısıtma planı',
  windows_close: 'Camları kapat',
  windows_ventilate: 'Camları havalandır',
  windows_open: 'Camları aç',
  find_car: 'Korna + far',
};

/** Unlocking, opening the boot and honking need the second permission. */
export const SENSITIVE_COMMANDS = new Set<CommandKind>(['unlock', 'tailgate', 'find_car']);

export interface CommandRequest {
  command: CommandKind;
  /** Only used by climate_on. */
  temperatureC?: number;
  /** AC range for the target vehicle; defaults to MG4 17–33. */
  temperatureMin?: number;
  temperatureMax?: number;
  /** Only used by target_soc, one of 40..100. */
  targetSoc?: number;
  /** Only used by charge_current: 6, 8, 16 or 0 (maximum). */
  currentLimitA?: number;
  /** Only used by heated_seats, 0..3. */
  seatLeft?: number;
  seatRight?: number;
  /** Only used by heated_seats_rear, 0/1. */
  seatRearLeft?: number;
  seatRearRight?: number;
  /** Only used by steering_wheel_heat, 0/1. */
  steeringHeat?: number;
  /** Only used by schedule_charging / schedule_battery_heat. */
  scheduleEnabled?: boolean;
  scheduleStart?: string;
  scheduleEnd?: string;
}

export interface CommandOutcome {
  label: string;
  message: string;
}

/** MG4 (EH32): 17 °C -> index 3, 22 °C -> 8, 33 °C -> 19. */
export function temperatureIndex(celsius: number, min = 17, max = 33): number {
  const clamped = Math.min(max, Math.max(min, Math.round(celsius)));
  return clamped - 14;
}

const TARGET_SOC_CODE: Record<number, number> = {
  40: 1,
  50: 2,
  60: 3,
  70: 4,
  80: 5,
  90: 6,
  100: 7,
};

function assertAccepted(result: ControlResult | null | undefined): void {
  const failure = result?.failureType;
  if (typeof failure === 'number' && failure !== 0) {
    throw new SaicError(
      `Araç komutu reddetti (failureType ${failure}). Araç yine de uygulamış olabilir; durumu birkaç dakika sonra kontrol et.`,
    );
  }
}

export async function executeCommand(
  client: SaicClient,
  vin: string,
  request: CommandRequest,
): Promise<CommandOutcome> {
  const { command } = request;

  if (command === 'lock') {
    assertAccepted(await client.sendControl(vin, RVC.lock, null));
    return { label: COMMAND_LABELS[command], message: 'Kilitleme komutu gönderildi.' };
  }

  if (command === 'unlock') {
    assertAccepted(
      await client.sendControl(vin, RVC.unlock, [
        param(PARAM.unknown4, [0]),
        param(PARAM.unknown5, [0]),
        param(PARAM.unknown6, [0]),
        param(PARAM.lockId, [LOCK_ID.doors]),
        endOfParams(),
      ]),
    );
    return { label: COMMAND_LABELS[command], message: 'Kilit açma komutu gönderildi.' };
  }

  if (command === 'tailgate') {
    assertAccepted(
      await client.sendControl(vin, RVC.unlock, [
        param(PARAM.unknown4, [0]),
        param(PARAM.unknown5, [0]),
        param(PARAM.unknown6, [0]),
        param(PARAM.lockId, [LOCK_ID.tailgate]),
        endOfParams(),
      ]),
    );
    return { label: COMMAND_LABELS[command], message: 'Bagaj kilidi açma komutu gönderildi.' };
  }

  if (command === 'climate_on') {
    const min = request.temperatureMin ?? 17;
    const max = request.temperatureMax ?? 33;
    const celsius = Math.min(max, Math.max(min, Math.round(request.temperatureC ?? 22)));
    const temperature = temperatureIndex(celsius, min, max);
    assertAccepted(
      await client.sendControl(vin, RVC.climate, [
        param(PARAM.fanSpeed, [2]),
        param(PARAM.temperature, [temperature]),
        param(PARAM.acOnOff, [1]),
        endOfParams(),
      ]),
    );
    return {
      label: COMMAND_LABELS[command],
      message: `Klima açma komutu gönderildi (${celsius} °C).`,
    };
  }

  if (command === 'climate_off') {
    assertAccepted(
      await client.sendControl(vin, RVC.climate, [
        param(PARAM.fanSpeed, [0]),
        param(PARAM.temperature, [0]),
        param(PARAM.acOnOff, [0]),
        endOfParams(),
      ]),
    );
    return { label: COMMAND_LABELS[command], message: 'Klima kapatma komutu gönderildi.' };
  }

  if (command === 'defrost') {
    assertAccepted(
      await client.sendControl(vin, RVC.climate, [
        param(PARAM.fanSpeed, [5]),
        param(PARAM.temperature, [8]),
        param(PARAM.acOnOff, [1]),
        endOfParams(),
      ]),
    );
    return { label: COMMAND_LABELS[command], message: 'Ön cam çözme komutu gönderildi.' };
  }

  if (command === 'heated_seats') {
    const left = Math.min(3, Math.max(0, Math.round(request.seatLeft ?? 0)));
    const right = Math.min(3, Math.max(0, Math.round(request.seatRight ?? 0)));
    assertAccepted(
      await client.sendControl(vin, RVC.heatedSeats, [
        param(PARAM.heatedSeatFrontLeft, [left]),
        param(PARAM.heatedSeatFrontRight, [right]),
        endOfParams(),
      ]),
    );
    return {
      label: COMMAND_LABELS[command],
      message: `Koltuk ısıtma gönderildi (sol ${left}, sağ ${right}).`,
    };
  }

  if (command === 'heated_seats_rear') {
    const left = request.seatRearLeft ? 3 : 0;
    const right = request.seatRearRight ? 3 : 0;
    assertAccepted(
      await client.sendControl(vin, RVC.heatedSeats, [
        param(PARAM.heatedSeatRearLeft, [left]),
      ]),
    );
    assertAccepted(
      await client.sendControl(vin, RVC.heatedSeats, [
        param(PARAM.heatedSeatRearRight, [right]),
      ]),
    );
    return {
      label: COMMAND_LABELS[command],
      message: `Arka koltuk ısıtma gönderildi (sol ${left ? 'açık' : 'kapalı'}, sağ ${
        right ? 'açık' : 'kapalı'
      }).`,
    };
  }

  if (command === 'steering_wheel_heat') {
    const on = (request.steeringHeat ?? 0) > 0;
    assertAccepted(
      await client.sendControl(vin, RVC.heatedSteeringWheel, [
        param(PARAM.heatedSteeringWheel, [on ? 1 : 0]),
      ]),
    );
    return {
      label: COMMAND_LABELS[command],
      message: `Direksiyon ısıtma ${on ? 'açma' : 'kapatma'} komutu gönderildi.`,
    };
  }

  if (
    command === 'windows_close' ||
    command === 'windows_ventilate' ||
    command === 'windows_open'
  ) {
    const action = command === 'windows_close' ? 0 : command === 'windows_ventilate' ? 1 : 2;
    assertAccepted(
      await client.sendControl(vin, RVC.windows, [
        param(PARAM.windowSunroof, [0]),
        param(PARAM.windowDriver, [1]),
        param(PARAM.window2, [1]),
        param(PARAM.window3, [1]),
        param(PARAM.window4, [1]),
        param(PARAM.windowOpenClose, [action]),
      ]),
    );
    return {
      label: COMMAND_LABELS[command],
      message: `${COMMAND_LABELS[command]} komutu gönderildi (doğrulanmadı).`,
    };
  }

  if (command === 'charge_start' || command === 'charge_stop') {
    assertAccepted(await client.controlCharging(vin, command === 'charge_stop'));
    return {
      label: COMMAND_LABELS[command],
      message: command === 'charge_start' ? 'Şarj başlatma komutu gönderildi.' : 'Şarj durdurma komutu gönderildi.',
    };
  }

  if (command === 'target_soc') {
    const percentage = Number(request.targetSoc ?? 80);
    const code = TARGET_SOC_CODE[percentage];
    if (!code) throw new SaicError('Hedef SOC 40, 50, 60, 70, 80, 90 veya 100 olmalı.');
    assertAccepted(await client.setTargetSoc(vin, code));
    return {
      label: COMMAND_LABELS[command],
      message: `Hedef şarj seviyesi %${percentage} olarak gönderildi.`,
    };
  }

  if (command === 'charge_current') {
    const amps = Number(request.currentLimitA ?? 0);
    const code = amps === 6 ? 1 : amps === 8 ? 2 : amps === 16 ? 3 : amps === 0 ? 4 : null;
    if (!code) throw new SaicError('Şarj akımı 6 A, 8 A, 16 A veya maksimum olmalı.');
    assertAccepted(await client.setChargeCurrent(vin, code));
    return {
      label: COMMAND_LABELS[command],
      message: `Şarj akımı ${amps === 0 ? 'maksimum' : `${amps} A`} olarak gönderildi.`,
    };
  }

  if (command === 'battery_heat_on' || command === 'battery_heat_off') {
    const enable = command === 'battery_heat_on';
    assertAccepted(await client.controlBatteryHeating(vin, enable));
    return {
      label: COMMAND_LABELS[command],
      message: enable ? 'Pil ısıtma açma komutu gönderildi.' : 'Pil ısıtma kapatma komutu gönderildi.',
    };
  }

  if (command === 'schedule_charging') {
    const start = request.scheduleStart ?? '00:00';
    const end = request.scheduleEnd ?? '06:00';
    assertAccepted(
      await client.setScheduledCharging(vin, {
        enabled: request.scheduleEnabled === true,
        start,
        end,
      }),
    );
    return {
      label: COMMAND_LABELS[command],
      message: request.scheduleEnabled
        ? `Araç şarj planı ${start}–${end} olarak gönderildi.`
        : 'Araç şarj planı kapatıldı.',
    };
  }

  if (command === 'schedule_battery_heat') {
    const start = request.scheduleStart ?? '07:00';
    assertAccepted(
      await client.setScheduledBatteryHeat(vin, {
        enabled: request.scheduleEnabled === true,
        start,
      }),
    );
    return {
      label: COMMAND_LABELS[command],
      message: request.scheduleEnabled
        ? `Araç pil ısıtma planı ${start} için gönderildi.`
        : 'Araç pil ısıtma planı kapatıldı.',
    };
  }

  if (command === 'find_car') {
    assertAccepted(
      await client.sendControl(vin, RVC.findCar, [
        param(PARAM.findCarEnable, [1]),
        param(PARAM.findCarHorn, [1]),
        param(PARAM.findCarLights, [1]),
        endOfParams(),
      ]),
    );
    return { label: COMMAND_LABELS[command], message: 'Korna ve far komutu gönderildi.' };
  }

  throw new SaicError('Bilinmeyen komut.');
}

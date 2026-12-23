import type { MobileActionResult } from '@/lib/mobile-types';
import { vehicleTitle, type VehicleRow } from '../core/types';
import { selectedVehicleVin, visibleVehicles } from './repo';
import { getLocalState, latestSampleFor } from './store';

type ActionHandler = (action: string, formData: FormData) => Promise<MobileActionResult>;

function ascii(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/_/g, ' ')
    .replace(/ı/g, 'i')
    .replace(/i\u0307/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function activeVehicle(): VehicleRow | null {
  const vehicles = visibleVehicles();
  if (vehicles.length === 0) return null;
  const selected = vehicles.find((vehicle) => vehicle.vin === selectedVehicleVin());
  if (selected) return selected;
  let best = vehicles[0];
  let bestTs = latestSampleFor(best.vin)?.ts ?? -1;
  for (const vehicle of vehicles.slice(1)) {
    const ts = latestSampleFor(vehicle.vin)?.ts ?? -1;
    if (ts > bestTs) {
      best = vehicle;
      bestTs = ts;
    }
  }
  return best;
}

function speak(text: string): string {
  window.mgtVoiceLastResult = text;
  const plugin = window.Capacitor?.Plugins?.MgtVoice;
  if (plugin?.speak) {
    try {
      void plugin.speak({ text }).catch(() => undefined);
    } catch {
      // Voice output is optional in browser/dev.
    }
  }
  return text;
}

function formatDuration(minutes: number): string {
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest > 0 ? `${hours} saat ${rest} dakika` : `${hours} saat`;
  }
  return `${Math.max(1, Math.round(minutes))} dakika`;
}

function answerChargeLevel(): string {
  const vehicle = activeVehicle();
  if (!vehicle) return speak('Bağlı araç bulunamadı.');
  const sample = latestSampleFor(vehicle.vin);
  if (!sample || sample.soc === null) return speak('Bu araç için henüz şarj verisi yok.');
  const soc = Math.round(sample.soc);
  const range =
    sample.rangeKm !== null && Number.isFinite(sample.rangeKm)
      ? ` Menzil yaklaşık ${Math.round(sample.rangeKm)} kilometre.`
      : '';
  return speak(`Şarjınız yüzde ${soc}.${range}`);
}

function answerCharging(): string {
  const vehicle = activeVehicle();
  if (!vehicle) return speak('Bağlı araç bulunamadı.');
  const sample = latestSampleFor(vehicle.vin);
  if (!sample) return speak('Bu araç için henüz veri yok.');
  if (sample.charging === 1) {
    const remaining =
      sample.chargeRemainingMin !== null && sample.chargeRemainingMin > 0
        ? ` Yaklaşık ${formatDuration(sample.chargeRemainingMin)} kaldı.`
        : '';
    return speak(`Araç şu anda şarj oluyor.${remaining}`);
  }
  if (sample.gunConnected === 1) {
    return speak('Kablo takılı ancak araç şarj olmuyor.');
  }
  return speak('Araç şu anda şarj olmuyor.');
}

async function sendCommand(
  handleAction: ActionHandler,
  command: string,
  extra: Record<string, string>,
  response: string,
): Promise<string> {
  const vehicle = activeVehicle();
  if (!vehicle) return speak('Bağlı araç bulunamadı.');
  const form = new FormData();
  form.set('vin', vehicle.vin);
  form.set('command', command);
  form.set('inline', '1');
  form.set('back', '/');
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  try {
    await handleAction('command', form);
    return speak(response);
  } catch (error) {
    return speak(error instanceof Error ? error.message : 'Komut gönderilemedi.');
  }
}

async function runQuickAction(handleAction: ActionHandler): Promise<string> {
  const vehicle = activeVehicle();
  if (!vehicle) return speak('Bağlı araç bulunamadı.');
  const form = new FormData();
  form.set('vin', vehicle.vin);
  form.set('inline', '1');
  try {
    await handleAction('quick', form);
    return speak('Hızlı eylem çalıştırıldı.');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Hızlı eylem çalıştırılamadı.';
    return speak(
      /kısayol|quick/i.test(message) ? 'Hızlı eylem ayarlanmamış.' : message,
    );
  }
}

export async function runVoiceCommand(text: string, handleAction: ActionHandler): Promise<string> {
  const raw = ascii(text);
  const words = raw.split(' ').filter(Boolean);
  const has = (...candidates: string[]) => candidates.some((word) => words.includes(word));
  const hasPhrase = (...phrases: string[]) => phrases.some((phrase) => raw.includes(phrase));
  const wantsOff = has('kapat', 'durdur', 'off', 'kapali', 'stop');
  const wantsOn = has('ac', 'acar', 'on', 'baslat', 'calistir', 'open', 'start');

  if (!raw) return speak('Bir sesli komut duyamadım.');

  // Status questions first so "şarj oluyor mu" never starts/stops charging.
  if (
    hasPhrase(
      'ne kadar sarj',
      'sarjim ne kadar',
      'sarj seviyesi',
      'kac sarj',
      'batarya',
      'menzil',
      'charge level',
      'battery level',
      'how much charge',
      'charge status',
      'soc',
    )
  ) {
    return answerChargeLevel();
  }
  if (
    hasPhrase(
      'sarj oluyor mu',
      'sarjda mi',
      'sarj ediyor mu',
      'charging status',
      'is charging',
      'is it charging',
      'charging',
    )
  ) {
    return answerCharging();
  }

  if (hasPhrase('on cam', 'buz coz', 'defrost')) {
    return sendCommand(handleAction, 'defrost', {}, 'Ön cam çözme başlatılıyor.');
  }

  if (has('koltuk', 'koltuklar', 'koltugu', 'seat', 'seats')) {
    if (wantsOff) {
      return sendCommand(
        handleAction,
        'heated_seats',
        { seatLeft: '0', seatRight: '0' },
        'Koltuk ısıtma kapatılıyor.',
      );
    }
    if (wantsOn || has('isit', 'isitma', 'heat', 'heating')) {
      return sendCommand(
        handleAction,
        'heated_seats',
        { seatLeft: '3', seatRight: '3' },
        'Koltuk ısıtma açılıyor.',
      );
    }
  }

  if (hasPhrase('hizli eylem', 'hizli komut', 'hizli baslat', 'kisayol', 'quick action')) {
    return runQuickAction(handleAction);
  }

  if (hasPhrase('kilidi ac', 'kilit ac', 'kilitleri ac', 'unlock')) {
    return sendCommand(handleAction, 'unlock', {}, 'Araç kilidi açılıyor.');
  }
  if (has('kilitle', 'kilit', 'lock')) {
    return sendCommand(handleAction, 'lock', {}, 'Araç kilitleniyor.');
  }

  if (has('sarj', 'charge', 'charging')) {
    if (wantsOff) {
      return sendCommand(handleAction, 'charge_stop', {}, 'Şarj durduruluyor.');
    }
    if (wantsOn) {
      return sendCommand(handleAction, 'charge_start', {}, 'Şarj başlatılıyor.');
    }
  }

  if (has('klima', 'climate', 'klimayi', 'isitma', 'sogutma')) {
    if (wantsOff) {
      return sendCommand(handleAction, 'climate_off', {}, 'Klima kapatılıyor.');
    }
    if (wantsOn) {
      return sendCommand(
        handleAction,
        'climate_on',
        { temperature: '22' },
        'Klima açılıyor.',
      );
    }
  }

  if (hasPhrase('araci bul', 'korna', 'far', 'find car')) {
    return sendCommand(handleAction, 'find_car', {}, 'Korna ve far çalıştırılıyor.');
  }

  return speak('Bu komutu anlayamadım. Örneğin “şarjım ne kadar” diyebilirsin.');
}

export function voiceVehicleTitle(): string | null {
  const vehicle = activeVehicle();
  return vehicle ? vehicleTitle(vehicle) : null;
}

export function isVoiceAvailable(): boolean {
  return Boolean(getLocalState().profile.email || getLocalState().profile.ismart);
}

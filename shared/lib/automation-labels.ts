import type {
  AutomationActionType,
  AutomationCompareOp,
  AutomationConditionField,
} from './mobile-types';

export const ACTION_LABELS: Record<AutomationActionType, string> = {
  charge_start: 'Şarjı başlat',
  charge_stop: 'Şarjı durdur',
  climate_on: 'Klima aç',
  climate_off: 'Klima kapat',
  defrost: 'Ön cam çöz',
  heated_seats: 'Koltuk ısıtma',
  heated_seats_rear: 'Arka koltuk ısıtma',
  steering_wheel_heat: 'Direksiyon ısıtma',
  target_soc: 'Hedef SOC',
  charge_current: 'Şarj akımı',
  battery_heat_on: 'Pil ısıtma aç',
  battery_heat_off: 'Pil ısıtma kapat',
};

export const CONDITION_FIELD_LABELS: Record<AutomationConditionField, string> = {
  soc: 'Batarya (SOC)',
  outsideTemp: 'Dış sıcaklık',
};

export const COMPARE_LABELS: Record<AutomationCompareOp, string> = {
  lt: '<',
  lte: '≤',
  gt: '>',
  gte: '≥',
};

export const DAY_LABELS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

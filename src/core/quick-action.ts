import type { AutomationAction } from '@/lib/mobile-types';
import type { Sample } from './types';

/**
 * True when the quick action's visible effect is already on. Only actions whose
 * state can be read from a sample are checked; if none of them is present the
 * shortcut is never shown as active.
 */
export function quickActionActive(
  actions: AutomationAction[],
  sample: Sample | null,
): boolean {
  if (!sample) return false;
  let checked = 0;

  for (const action of actions) {
    switch (action.type) {
      case 'climate_on':
        checked += 1;
        if (sample.climateOn !== 1) return false;
        break;
      case 'charge_start':
        checked += 1;
        if (sample.charging !== 1) return false;
        break;
      case 'heated_seats': {
        const left = action.seatLeft ?? 0;
        const right = action.seatRight ?? 0;
        if (left > 0 || right > 0) {
          checked += 1;
          if (sample.seatHeatLeft !== left || sample.seatHeatRight !== right) return false;
        }
        break;
      }
      case 'steering_wheel_heat':
        checked += 1;
        if (sample.steeringHeat !== (action.steeringHeat ? 1 : 0)) return false;
        break;
      default:
        break;
    }
  }

  return checked > 0;
}

/**
 * The opposite of a quick action, limited to actions that have a safe inverse.
 * Settings-like actions (target SOC, charge current) are skipped.
 */
export function invertQuickActions(actions: AutomationAction[]): AutomationAction[] {
  const out: AutomationAction[] = [];

  for (const action of actions) {
    switch (action.type) {
      case 'climate_on':
        out.push({ ...action, type: 'climate_off' });
        break;
      case 'charge_start':
        out.push({ ...action, type: 'charge_stop' });
        break;
      case 'heated_seats':
        out.push({ ...action, type: 'heated_seats', seatLeft: 0, seatRight: 0 });
        break;
      case 'heated_seats_rear':
        out.push({ ...action, type: 'heated_seats_rear', seatRearLeft: 0, seatRearRight: 0 });
        break;
      case 'steering_wheel_heat':
        out.push({ ...action, type: 'steering_wheel_heat', steeringHeat: 0 });
        break;
      case 'battery_heat_on':
        out.push({ ...action, type: 'battery_heat_off' });
        break;
      default:
        // climate_off / charge_stop / defrost / target_soc / charge_current /
        // battery_heat_off have no opposite that makes sense here.
        break;
    }
  }

  return out;
}

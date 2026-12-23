import type {
  MobileMembershipData,
  MobileMembershipVehicle,
} from './mobile-types';

export type AccountStatusTone = 'neutral' | 'ok' | 'warn' | 'danger';

export interface AccountStatusSummary {
  tone: AccountStatusTone;
  badge: string;
  text: string;
}

interface EffectiveMembershipVehicle extends MobileMembershipVehicle {
  effectiveStatus: 'trial' | 'active' | 'expired';
  effectiveUntil: number | null;
}

const DAY_MS = 86_400_000;

function formatRemainingDuration(ms: number): string {
  const days = Math.max(0, Math.ceil(ms / DAY_MS));
  if (days >= 365) {
    const years = Math.floor(days / 365);
    const months = Math.floor((days % 365) / 30);
    return `${years} yıl${months > 0 ? ` ${months} ay` : ''} kaldı`;
  }
  if (days >= 30) {
    const months = Math.floor(days / 30);
    const rest = days % 30;
    return `${months} ay${rest > 0 ? ` ${rest} gün` : ''} kaldı`;
  }
  return `${days} gün kaldı`;
}

/**
 * Recomputes subscription state from the stored dates so cached offline data
 * expires at the right moment, mirroring the server's subscriptionState().
 */
function effectiveVehicle(
  vehicle: MobileMembershipVehicle,
  now: number,
): EffectiveMembershipVehicle {
  const unlimited = Boolean(vehicle.unlimited);
  const trialEndsAt = Number.isFinite(vehicle.trialEndsAt) ? vehicle.trialEndsAt : 0;
  const paidUntil =
    typeof vehicle.paidUntil === 'number' && Number.isFinite(vehicle.paidUntil)
      ? vehicle.paidUntil
      : null;
  const trialActive = trialEndsAt > now;
  const paidActive = paidUntil !== null && paidUntil > now;
  const effectiveStatus: EffectiveMembershipVehicle['effectiveStatus'] =
    unlimited || paidActive ? 'active' : trialActive ? 'trial' : 'expired';
  return {
    ...vehicle,
    unlimited,
    effectiveStatus,
    effectiveUntil: unlimited ? null : Math.max(trialEndsAt, paidUntil ?? 0),
  };
}

/**
 * Mobile counterpart of the server's accountStatusSummary(). Uses the cached
 * subscription/trial view from SQLite (server sync or entitlement endpoint)
 * and falls back to UNKNOWN when no membership data is available offline.
 */
export function accountStatusSummary(input: {
  isAdmin: boolean;
  publicDemo?: boolean;
  membership?: MobileMembershipData | null;
  knownRealVehicleCount?: number;
  now?: number;
}): AccountStatusSummary {
  const now = input.now ?? Date.now();
  if (input.publicDemo) {
    return { tone: 'neutral', badge: 'DEMO', text: 'Paylaşımlı demo' };
  }
  if (input.isAdmin) {
    return { tone: 'ok', badge: 'YÖNETİCİ', text: 'Abonelik gerekmez' };
  }
  const membership = input.membership ?? null;
  if (!membership) {
    if (input.knownRealVehicleCount === 0) {
      return { tone: 'neutral', badge: 'ARAÇ YOK', text: 'Deneme henüz başlamadı' };
    }
    return { tone: 'neutral', badge: 'BİLİNMİYOR', text: 'Durum bilinmiyor' };
  }
  const rawVehicles = membership.vehicles ?? [];
  if (rawVehicles.length === 0) {
    return { tone: 'neutral', badge: 'ARAÇ YOK', text: 'Deneme henüz başlamadı' };
  }
  const vehicles = rawVehicles.map((vehicle) => effectiveVehicle(vehicle, now));

  // Priority for multiple vehicles: unlimited first, then account freeze,
  // then latest paid expiry, then latest trial expiry.
  if (vehicles.some((vehicle) => vehicle.unlimited)) {
    return { tone: 'ok', badge: 'SINIRSIZ', text: 'Sınırsız erişim' };
  }
  if (vehicles.every((vehicle) => vehicle.effectiveStatus === 'expired')) {
    return { tone: 'danger', badge: 'SÜRESİ DOLDU', text: 'Üyelik sona erdi' };
  }
  const paid = vehicles.filter(
    (vehicle) =>
      vehicle.effectiveStatus === 'active' &&
      !vehicle.unlimited &&
      vehicle.effectiveUntil !== null &&
      Number.isFinite(vehicle.effectiveUntil),
  );
  if (paid.length > 0) {
    const until = Math.max(...paid.map((vehicle) => vehicle.effectiveUntil as number));
    return {
      tone: 'ok',
      badge: 'NORMAL ÜYELİK',
      text: formatRemainingDuration(until - now),
    };
  }
  const trial = vehicles.filter(
    (vehicle) => vehicle.effectiveStatus === 'trial' && Number.isFinite(vehicle.trialEndsAt),
  );
  if (trial.length > 0) {
    const until = Math.max(...trial.map((vehicle) => vehicle.trialEndsAt));
    const days = Math.max(1, Math.ceil((until - now) / DAY_MS));
    return { tone: 'warn', badge: 'DEMO', text: `${days} gün demo süresi kaldı` };
  }
  return { tone: 'neutral', badge: 'BİLİNMİYOR', text: 'Durum bilinmiyor' };
}

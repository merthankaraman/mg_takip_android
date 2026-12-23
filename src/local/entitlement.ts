import { vehicleTitle, type VehicleRow } from '../core/types';
import { requestAuthorized } from '../api';
import {
  getLocalSecret,
  getLocalState,
  metaSet,
  notifyLocalStore,
  saveProfile,
  type LocalProfile,
} from './store';
import { verifyLocalLease } from './lease';
import type { BillingMember } from './admin-types';

let lastEntitlementAt = 0;
let inFlight = false;

export async function syncLocalEntitlement(
  vehicles?: VehicleRow[],
  force = false,
): Promise<{
  ok: boolean;
  frozen?: boolean;
  membership?: BillingMember;
  accessUntil?: number | null;
  leaseExpiresAt?: number | null;
}> {
  const state = getLocalState();
  const profile = state.profile;
  if (profile.mode !== 'local' && !force) return { ok: false };
  const token = getLocalSecret('account_token');
  if (!token) return { ok: false };
  const now = Date.now();
  if (!force && now - lastEntitlementAt < 15_000) return { ok: false };
  if (inFlight) return { ok: false };
  inFlight = true;
  try {
    const list = (vehicles ?? state.vehicles).filter((vehicle) => vehicle.active === 1);
    const response = await requestAuthorized<{
      ok?: boolean;
      isAdmin?: boolean;
      frozen?: boolean;
      accessUntil?: number | null;
      lease?: string | null;
      leaseExpiresAt?: number | null;
      email?: string;
      membership?: BillingMember;
    }>(
      '/api/mobile/entitlement',
      {
        method: 'POST',
        body: {
          vehicles: list.map((vehicle) => ({
            vin: vehicle.vin,
            title: vehicleTitle(vehicle),
            model: vehicle.model,
            series: vehicle.series,
          })),
        },
      },
      token,
    );
    if (response.status === 404 || response.status === 405) return { ok: false };
    if (response.status === 401) return { ok: false };
    if (!response.ok || !response.data.ok) return { ok: false };
    const data = response.data;
    const accessUntil =
      typeof data.accessUntil === 'number' && Number.isFinite(data.accessUntil)
        ? data.accessUntil
        : null;
    const leaseCheck =
      !data.frozen && typeof data.lease === 'string'
        ? await verifyLocalLease(data.lease, profile.userId ?? '')
        : { valid: false, expiresAt: null, until: null };
    const frozen =
      Boolean(data.frozen) ||
      (accessUntil !== null && accessUntil <= Date.now()) ||
      !leaseCheck.valid;
    const patch: Partial<LocalProfile> = {
      frozen,
      frozenEmail: frozen ? data.email ?? profile.email : null,
      entitlementUntil: accessUntil,
      entitlementLease: leaseCheck.valid ? data.lease ?? null : null,
      entitlementLeaseUntil: leaseCheck.valid ? leaseCheck.expiresAt : null,
    };
    if (typeof data.isAdmin === 'boolean' && data.isAdmin !== profile.isAdmin) {
      patch.isAdmin = data.isAdmin;
    }
    saveProfile(patch);
    if (data.membership !== undefined) {
      metaSet('membership.data', data.membership ?? undefined);
      notifyLocalStore();
    }
    lastEntitlementAt = Date.now();
    return {
      ok: true,
      frozen,
      membership: data.membership,
      accessUntil,
      leaseExpiresAt: leaseCheck.expiresAt,
    };
  } catch {
    return { ok: false };
  } finally {
    inFlight = false;
  }
}

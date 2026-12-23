import type { Automation, QuickAction } from '@/lib/mobile-types';
import { DEFAULT_SETTINGS, type PollSettings, type Sample, type VehicleRow } from '../core/types';
import type { AdminSyncData, BillingMember } from './admin-types';
import { requestAuthorized } from '../api';
import {
  ensureNextJobIdAtLeast,
  getLocalSecret,
  getLocalState,
  notifyLocalStore,
  saveAutomations,
  saveJobs,
  saveProfile,
  saveSettings,
  saveVehicles,
  setLocalSecret,
  upsertSamplesBulk,
  metaSet,
  type LocalCommandJob,
  type LocalJobStatus,
} from './store';

interface ServerCommandJob {
  id: number;
  vin: string;
  command: string;
  payload: string;
  status: LocalJobStatus;
  message: string | null;
  createdAt: number;
  runAt?: number;
  startedAt: number | null;
  finishedAt: number | null;
  verifyDeadline?: number | null;
  retryCount?: number;
}

export interface ServerSyncResponse {
  ok?: boolean;
  format?: number;
  email?: string;
  userId?: string;
  isAdmin?: boolean;
  frozen?: boolean;
  savedAt?: number;
  cursor?: string;
  vehicles?: VehicleRow[];
  settings?: PollSettings;
  automations?: Automation[];
  quickActions?: Record<string, QuickAction | null>;
  vehicleColors?: Record<string, string | null>;
  samples?: Sample[];
  commandJobs?: ServerCommandJob[];
  commandStates?: Record<string, { ts: number; basic: Record<string, unknown> }>;
  membership?: BillingMember | null;
  admin?: AdminSyncData | null;
  error?: string;
  message?: string;
}

let activeSync: Promise<{ ok: boolean; error?: string }> | null = null;

async function executeServerSync(): Promise<{ ok: boolean; error?: string }> {
  const token = getLocalSecret('account_token');
  if (!token) return { ok: false, error: 'Sunucu oturumu yok.' };
  try {
    const state = getLocalState();
    const query = new URLSearchParams();
    if (state.profile.serverCursor) query.set('since', state.profile.serverCursor);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    const response = await requestAuthorized<ServerSyncResponse>(
      `/api/mobile/sync${suffix}`,
      {},
      token,
    );
    const data = response.data;
    if (response.status === 403 && data.frozen) {
      saveProfile({ frozen: true, frozenEmail: data.email ?? state.profile.email });
      return { ok: false, error: 'Abonelik süresi doldu.' };
    }
    if (response.status === 401) {
      await setLocalSecret('account_token', '');
      saveProfile({ frozen: false, frozenEmail: null });
      return { ok: false, error: 'Sunucu oturumu geçersiz.' };
    }
    if (response.status === 404 || response.status === 405) {
      return { ok: false, error: 'Sunucu senkron ucu henüz güncel değil.' };
    }
    if (!response.ok || !data.ok) {
      return {
        ok: false,
        error: data.message ?? data.error ?? 'Sunucu senkronizasyonu başarısız.',
      };
    }
    if (data.email && data.email !== state.profile.email) {
      saveProfile({ email: data.email });
    }
    if (data.userId && data.userId !== state.profile.userId) {
      saveProfile({ userId: data.userId });
    }
    if (typeof data.isAdmin === 'boolean' && data.isAdmin !== state.profile.isAdmin) {
      saveProfile({ isAdmin: data.isAdmin });
    }
    if (data.vehicles) saveVehicles(data.vehicles);
    if (data.settings) {
      state.settings = { ...DEFAULT_SETTINGS, ...data.settings };
      saveSettings(data.settings);
    }
    if (data.automations) saveAutomations(data.automations);
    if (data.quickActions) {
      for (const [vin, quick] of Object.entries(data.quickActions)) {
        metaSet(`quickAction.${vin}`, quick ?? undefined);
      }
    }
    if (data.vehicleColors) {
      for (const [vin, color] of Object.entries(data.vehicleColors)) {
        metaSet(`vehicleColor.${vin}`, color ?? undefined);
      }
    }
    if (data.samples && data.samples.length > 0) {
      upsertSamplesBulk(data.samples, false);
    }
    if (data.commandJobs) {
      const jobs: LocalCommandJob[] = data.commandJobs.map((job) => ({
        id: job.id,
        vin: job.vin,
        command: job.command,
        payload: job.payload,
        status: job.status,
        message: job.message ?? null,
        createdAt: job.createdAt,
        startedAt: job.startedAt ?? null,
        finishedAt: job.finishedAt ?? null,
        dueAt: job.runAt ?? job.createdAt,
        verifyDeadline: job.verifyDeadline ?? null,
        retryCount: job.retryCount ?? 0,
      }));
      saveJobs(jobs);
      ensureNextJobIdAtLeast(Math.max(1, ...jobs.map((job) => job.id + 1)));
    }
    if (data.commandStates) {
      for (const [vin, state] of Object.entries(data.commandStates)) {
        if (state && typeof state.ts === 'number' && state.basic) {
          metaSet(`commandControlState.${vin}`, state);
        }
      }
    }
    if (data.admin) {
      metaSet('admin.data', data.admin);
    } else if (getLocalState().profile.isAdmin && data.isAdmin === false) {
      metaSet('admin.data', undefined);
    }
    if (data.membership !== undefined) {
      metaSet('membership.data', data.membership ?? undefined);
    }
    saveProfile({
      localOnly: false,
      serverSyncedAt: data.savedAt ?? Date.now(),
      serverCursor: data.cursor ?? String(data.savedAt ?? Date.now()),
      frozen: false,
      frozenEmail: null,
      entitlementUntil: null,
      entitlementLease: null,
      entitlementLeaseUntil: null,
    });
    notifyLocalStore();
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Sunucuya bağlanılamadı.',
    };
  }
}

/** Runs a fresh sync; if one is in flight, waits and runs once more so writes are reflected. */
export function syncServerNow(): Promise<{ ok: boolean; error?: string }> {
  if (activeSync) {
    return activeSync.then(() => executeServerSync());
  }
  const current = executeServerSync();
  activeSync = current;
  return current.finally(() => {
    if (activeSync === current) activeSync = null;
  });
}

export async function saveServerSession(
  token: string,
  email: string,
  userId: string,
  options: { isAdmin?: boolean; frozen?: boolean } = {},
): Promise<void> {
  await setLocalSecret('account_token', token);
  saveProfile({
    mode: 'server',
    localOnly: false,
    email,
    userId,
    isAdmin: Boolean(options.isAdmin),
    frozen: Boolean(options.frozen),
    frozenEmail: options.frozen ? email : null,
    entitlementUntil: null,
    entitlementLease: null,
    entitlementLeaseUntil: null,
    lastLoginAt: Date.now(),
    serverCursor: null,
    serverSyncedAt: null,
  });
}

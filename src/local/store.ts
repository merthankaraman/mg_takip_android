import type { Automation, QuickAction } from '@/lib/mobile-types';
import { DEFAULT_SETTINGS, type PollSettings, type Sample, type VehicleRow } from '../core/types';
import {
  clearAllLocalDb,
  dbClearSamples,
  dbGetKv,
  dbInit,
  dbLoadSamples,
  dbRemoveKv,
  dbSetMany,
  dbSetKv,
  dbUpsertSamples,
  secureGet,
  secureSet,
} from './db';

export type AppMode = 'local' | 'server';

export interface LocalIsmartAccount {
  username: string;
  usernameIsEmail: boolean;
  phoneCountryCode: string | null;
  region: string;
  status: 'ok' | 'auth_failed' | 'unknown';
  lastError: string | null;
  lastLoginAt: number | null;
  tokenExpiresAt: number | null;
  hasPassword: boolean;
  statusMessage?: string | null;
  connecting?: boolean;
}

export interface LocalProfile {
  mode: AppMode;
  localOnly: boolean;
  email: string | null;
  userId: string | null;
  isAdmin: boolean;
  createdAt: number | null;
  lastLoginAt: number | null;
  ismart: LocalIsmartAccount | null;
  frozen: boolean;
  frozenEmail: string | null;
  serverSyncedAt: number | null;
  serverCursor: string | null;
  // Server-provided end of the current local-mode trial/package, or null for
  // admins/unlimited accounts. Used to stop local polling while offline.
  entitlementUntil: number | null;
  // Short-lived server-signed lease; the offline gate for local mode.
  entitlementLease: string | null;
  entitlementLeaseUntil: number | null;
  // Server-side account/display values kept locally for offline views.
  serverSettings?: PollSettings | null;
}

export type LocalJobStatus =
  | 'pending'
  | 'running'
  | 'verifying'
  | 'done'
  | 'failed'
  | 'unconfirmed'
  | 'cancelled'
  | 'demo';

export interface LocalCommandJob {
  id: number;
  vin: string;
  command: string;
  payload: string;
  status: LocalJobStatus;
  message: string | null;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  dueAt: number;
  verifyDeadline?: number | null;
  retryCount?: number;
}

export interface LocalEvent {
  id: number;
  ts: number;
  kind: string;
  message: string;
  vin: string | null;
}

export interface LocalStoreState {
  profile: LocalProfile;
  vehicles: VehicleRow[];
  settings: PollSettings;
  meta: Record<string, unknown>;
  automations: Automation[];
  nextAutomationId: number;
  quick: QuickAction | null;
  commandJobs: LocalCommandJob[];
  nextJobId: number;
  events: LocalEvent[];
  nextEventId: number;
  vehicleImages: Record<string, string>;
}

const ISMART_PASSWORD_KEY = 'ismart_password';
const ISMART_TOKEN_KEY = 'ismart_token';
const ACCOUNT_TOKEN_KEY = 'account_token';

const KV_KEYS = {
  profile: 'local.profile',
  vehicles: 'local.vehicles',
  settings: 'local.settings',
  meta: 'local.meta',
  automations: 'local.automations',
  nextAutomationId: 'local.nextAutomationId',
  quick: 'local.quick',
  jobs: 'local.jobs',
  nextJobId: 'local.nextJobId',
  events: 'local.events',
  nextEventId: 'local.nextEventId',
  vehicleImages: 'local.vehicleImages',
} as const;

function defaultProfile(): LocalProfile {
  return {
    mode: 'local',
    localOnly: false,
    email: null,
    userId: null,
    isAdmin: false,
    createdAt: null,
    lastLoginAt: null,
    ismart: null,
    frozen: false,
    frozenEmail: null,
    serverSyncedAt: null,
    serverCursor: null,
    entitlementUntil: null,
    entitlementLease: null,
    entitlementLeaseUntil: null,
    serverSettings: null,
  };
}

function defaultState(): LocalStoreState {
  return {
    profile: defaultProfile(),
    vehicles: [],
    settings: { ...DEFAULT_SETTINGS },
    meta: {},
    automations: [],
    nextAutomationId: 1,
    quick: null,
    commandJobs: [],
    nextJobId: 1,
    events: [],
    nextEventId: 1,
    vehicleImages: {},
  };
}

let state: LocalStoreState = defaultState();
let samplesByVin = new Map<string, Sample[]>();
let ready = false;
let revision = 0;
let initPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();
const secrets: Record<string, string> = {};

function parseJson<T>(raw: string | null, fallback: T): T {
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sortSamples(samples: Sample[]): Sample[] {
  samples.sort((a, b) => a.ts - b.ts);
  return samples;
}

export function isLocalStoreReady(): boolean {
  return ready;
}

export function getLocalRevision(): number {
  return revision;
}

export function subscribeLocalStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyLocalStore(): void {
  revision += 1;
  for (const listener of listeners) listener();
}

export function getLocalState(): LocalStoreState {
  return state;
}

export async function initLocalStore(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    await dbInit();
    const [
      profileRaw,
      vehiclesRaw,
      settingsRaw,
      metaRaw,
      automationsRaw,
      nextAutomationRaw,
      quickRaw,
      jobsRaw,
      nextJobRaw,
      eventsRaw,
      nextEventRaw,
      vehicleImagesRaw,
      password,
      ismartToken,
      accountToken,
      sampleRows,
    ] = await Promise.all([
      dbGetKv(KV_KEYS.profile),
      dbGetKv(KV_KEYS.vehicles),
      dbGetKv(KV_KEYS.settings),
      dbGetKv(KV_KEYS.meta),
      dbGetKv(KV_KEYS.automations),
      dbGetKv(KV_KEYS.nextAutomationId),
      dbGetKv(KV_KEYS.quick),
      dbGetKv(KV_KEYS.jobs),
      dbGetKv(KV_KEYS.nextJobId),
      dbGetKv(KV_KEYS.events),
      dbGetKv(KV_KEYS.nextEventId),
      dbGetKv(KV_KEYS.vehicleImages),
      secureGet(ISMART_PASSWORD_KEY),
      secureGet(ISMART_TOKEN_KEY),
      secureGet(ACCOUNT_TOKEN_KEY),
      dbLoadSamples(),
    ]);

    const defaults = defaultState();
    const parsedVehicleImages = parseJson<Record<string, string>>(vehicleImagesRaw, {});
    state = {
      profile: { ...defaults.profile, ...parseJson<Partial<LocalProfile>>(profileRaw, {}) },
      vehicles: parseJson<VehicleRow[]>(vehiclesRaw, []),
      settings: { ...defaults.settings, ...parseJson<Partial<PollSettings>>(settingsRaw, {}) },
      meta: parseJson<Record<string, unknown>>(metaRaw, {}),
      automations: parseJson<Automation[]>(automationsRaw, []),
      nextAutomationId: Number(parseJson<number>(nextAutomationRaw, 1)) || 1,
      quick: parseJson<QuickAction | null>(quickRaw, null),
      commandJobs: parseJson<LocalCommandJob[]>(jobsRaw, []),
      nextJobId: Number(parseJson<number>(nextJobRaw, 1)) || 1,
      events: parseJson<LocalEvent[]>(eventsRaw, []),
      nextEventId: Number(parseJson<number>(nextEventRaw, 1)) || 1,
      vehicleImages:
        parsedVehicleImages && typeof parsedVehicleImages === 'object' ? parsedVehicleImages : {},
    };
    if (state.profile.serverSettings) {
      // Server mode keeps its own account settings; the local iSmart settings are separate.
    }
    if (password) secrets[ISMART_PASSWORD_KEY] = password;
    if (ismartToken) secrets[ISMART_TOKEN_KEY] = ismartToken;
    if (accountToken) secrets[ACCOUNT_TOKEN_KEY] = accountToken;
    if (state.profile.ismart) {
      state.profile.ismart.hasPassword = Boolean(password);
    }
    if (state.profile.mode === 'local') {
      // Local mode is self-contained: old server-issued lease/frozen flags must
      // not block it or trigger any server call.
      if (
        state.profile.frozen ||
        state.profile.frozenEmail !== null ||
        state.profile.entitlementUntil !== null ||
        state.profile.entitlementLease !== null ||
        state.profile.entitlementLeaseUntil !== null
      ) {
        state.profile = {
          ...state.profile,
          frozen: false,
          frozenEmail: null,
          entitlementUntil: null,
          entitlementLease: null,
          entitlementLeaseUntil: null,
        };
        await dbSetKv(KV_KEYS.profile, JSON.stringify(state.profile));
      }
    }

    samplesByVin = new Map();
    for (const raw of sampleRows) {
      try {
        const sample = JSON.parse(raw) as Sample;
        if (!sample || typeof sample.vin !== 'string' || typeof sample.ts !== 'number') continue;
        const list = samplesByVin.get(sample.vin) ?? [];
        list.push(sample);
        samplesByVin.set(sample.vin, list);
      } catch {
        // Skip a corrupt row without losing the rest of the local history.
      }
    }
    for (const list of samplesByVin.values()) sortSamples(list);
    ready = true;
    notifyLocalStore();
  })();
  return initPromise;
}

export function getLocalSecret(key: 'ismart_password' | 'ismart_token' | 'account_token'): string {
  return secrets[key] ?? '';
}

export async function setLocalSecret(
  key: 'ismart_password' | 'ismart_token' | 'account_token',
  value: string,
): Promise<void> {
  if (value) {
    secrets[key] = value;
    await secureSet(key, value);
  } else {
    delete secrets[key];
    await secureSet(key, '');
  }
}

export function hasServerAccountToken(): boolean {
  return Boolean(getLocalSecret('account_token'));
}

export function saveProfile(patch: Partial<LocalProfile>, immediate = true): void {
  state.profile = { ...state.profile, ...patch };
  if (immediate) void dbSetKv(KV_KEYS.profile, JSON.stringify(state.profile));
  notifyLocalStore();
}

export function saveSettings(patch: Partial<PollSettings>, immediate = true): PollSettings {
  state.settings = { ...state.settings, ...patch };
  if (immediate) void dbSetKv(KV_KEYS.settings, JSON.stringify(state.settings));
  notifyLocalStore();
  return state.settings;
}

export function saveVehicles(vehicles: VehicleRow[]): void {
  state.vehicles = vehicles;
  void dbSetKv(KV_KEYS.vehicles, JSON.stringify(state.vehicles));
  notifyLocalStore();
}

export function upsertVehicle(vehicle: VehicleRow): void {
  const index = state.vehicles.findIndex((item) => item.vin === vehicle.vin);
  if (index >= 0) state.vehicles[index] = { ...state.vehicles[index], ...vehicle };
  else state.vehicles.push(vehicle);
  void dbSetKv(KV_KEYS.vehicles, JSON.stringify(state.vehicles));
  notifyLocalStore();
}

export function metaGet<T>(key: string, fallback: T): T {
  const value = state.meta[key];
  return value === undefined ? fallback : (value as T);
}

export function metaSet(key: string, value: unknown): void {
  if (value === undefined) delete state.meta[key];
  else state.meta[key] = value;
  void dbSetKv(KV_KEYS.meta, JSON.stringify(state.meta));
}

export function metaSetMany(entries: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(entries)) {
    if (value === undefined) delete state.meta[key];
    else state.meta[key] = value;
  }
  void dbSetKv(KV_KEYS.meta, JSON.stringify(state.meta));
}

export function metaRemovePrefix(prefix: string): void {
  let changed = false;
  for (const key of Object.keys(state.meta)) {
    if (key.startsWith(prefix)) {
      delete state.meta[key];
      changed = true;
    }
  }
  if (changed) void dbSetKv(KV_KEYS.meta, JSON.stringify(state.meta));
}

export function saveAutomations(automations: Automation[]): void {
  state.automations = automations;
  void dbSetKv(KV_KEYS.automations, JSON.stringify(state.automations));
  void dbSetKv(KV_KEYS.nextAutomationId, JSON.stringify(state.nextAutomationId));
  notifyLocalStore();
}

export function setNextAutomationId(next: number): void {
  state.nextAutomationId = next;
  void dbSetKv(KV_KEYS.nextAutomationId, JSON.stringify(next));
}

export function saveQuickAction(quick: QuickAction | null): void {
  state.quick = quick;
  if (quick) void dbSetKv(KV_KEYS.quick, JSON.stringify(quick));
  else void dbRemoveKv(KV_KEYS.quick);
  notifyLocalStore();
}

export function saveJobs(jobs: LocalCommandJob[]): void {
  state.commandJobs = jobs;
  void dbSetKv(KV_KEYS.jobs, JSON.stringify(state.commandJobs));
  void dbSetKv(KV_KEYS.nextJobId, JSON.stringify(state.nextJobId));
  notifyLocalStore();
}

export function getVehicleImage(vin: string): string | null {
  const value = state.vehicleImages[vin];
  return typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(value)
    ? value
    : null;
}

export function setVehicleImage(vin: string, dataUrl: string): void {
  if (!vin || !/^data:image\/(png|jpeg|webp);base64,/i.test(dataUrl)) return;
  state.vehicleImages = { ...state.vehicleImages, [vin]: dataUrl };
  void dbSetKv(KV_KEYS.vehicleImages, JSON.stringify(state.vehicleImages));
  notifyLocalStore();
}

export function removeVehicleImage(vin: string): void {
  if (!(vin in state.vehicleImages)) return;
  const next = { ...state.vehicleImages };
  delete next[vin];
  state.vehicleImages = next;
  void dbSetKv(KV_KEYS.vehicleImages, JSON.stringify(state.vehicleImages));
  notifyLocalStore();
}

export function ensureNextJobIdAtLeast(next: number): void {
  if (!Number.isFinite(next) || next <= state.nextJobId) return;
  state.nextJobId = Math.ceil(next);
  void dbSetKv(KV_KEYS.nextJobId, JSON.stringify(state.nextJobId));
}

export function appendEvent(kind: string, message: string, vin: string | null = null): void {
  const event: LocalEvent = {
    id: state.nextEventId,
    ts: Date.now(),
    kind,
    message,
    vin,
  };
  state.nextEventId += 1;
  state.events = [...state.events.slice(-299), event];
  void dbSetMany([
    [KV_KEYS.events, JSON.stringify(state.events)],
    [KV_KEYS.nextEventId, JSON.stringify(state.nextEventId)],
  ]);
}

export function getSamples(vin: string): Sample[] {
  return samplesByVin.get(vin) ?? [];
}

export function getAllSamples(): Sample[] {
  const all: Sample[] = [];
  for (const list of samplesByVin.values()) all.push(...list);
  all.sort((a, b) => a.ts - b.ts);
  return all;
}

export function latestSampleFor(vin: string): Sample | null {
  const list = samplesByVin.get(vin);
  return list && list.length > 0 ? list[list.length - 1] : null;
}

export function sampleCount(): number {
  let count = 0;
  for (const list of samplesByVin.values()) count += list.length;
  return count;
}

export function insertLocalSample(sample: Sample): void {
  const list = samplesByVin.get(sample.vin) ?? [];
  const index = list.findIndex((item) => item.ts === sample.ts);
  if (index >= 0) list[index] = sample;
  else {
    list.push(sample);
    list.sort((a, b) => a.ts - b.ts);
  }
  samplesByVin.set(sample.vin, list);
  void dbUpsertSamples([{ vin: sample.vin, ts: sample.ts, json: JSON.stringify(sample) }]);
  notifyLocalStore();
}

export function replaceVinSamples(vin: string, samples: Sample[]): void {
  const sorted = sortSamples([...samples]);
  samplesByVin.set(vin, sorted);
  void dbClearSamples([vin]).then(() =>
    dbUpsertSamples(
      sorted.map((sample) => ({ vin: sample.vin, ts: sample.ts, json: JSON.stringify(sample) })),
    ),
  );
  notifyLocalStore();
}

export function upsertSamplesBulk(samples: Sample[], replace = false): void {
  if (samples.length === 0) return;
  const rows: Array<{ vin: string; ts: number; json: string }> = [];
  const byVin = new Map<string, Map<number, Sample>>();
  if (replace) {
    for (const vin of new Set(samples.map((sample) => sample.vin))) {
      samplesByVin.set(vin, []);
    }
  }
  for (const sample of samples) {
    let map = byVin.get(sample.vin);
    if (!map) {
      map = new Map();
      byVin.set(sample.vin, map);
    }
    map.set(sample.ts, sample);
  }
  for (const [vin, map] of byVin) {
    const existing = new Map<number, Sample>();
    if (!replace) {
      for (const sample of samplesByVin.get(vin) ?? []) existing.set(sample.ts, sample);
    }
    for (const [ts, sample] of map) existing.set(ts, sample);
    const list = [...existing.values()].sort((a, b) => a.ts - b.ts);
    samplesByVin.set(vin, list);
    for (const sample of map.values()) {
      rows.push({ vin, ts: sample.ts, json: JSON.stringify(sample) });
    }
  }
  void dbUpsertSamples(rows);
  notifyLocalStore();
}

export function clearLocalSamples(): void {
  samplesByVin = new Map();
  state.meta = {};
  void Promise.all([dbClearSamples(), dbSetKv(KV_KEYS.meta, '{}')]);
  notifyLocalStore();
}

/** Persists the complete in-memory snapshot so an immediate app close never loses it. */
export async function flushLocalStore(): Promise<void> {
  await dbSetMany([
    [KV_KEYS.profile, JSON.stringify(state.profile)],
    [KV_KEYS.vehicles, JSON.stringify(state.vehicles)],
    [KV_KEYS.settings, JSON.stringify(state.settings)],
    [KV_KEYS.meta, JSON.stringify(state.meta)],
    [KV_KEYS.automations, JSON.stringify(state.automations)],
    [KV_KEYS.nextAutomationId, JSON.stringify(state.nextAutomationId)],
    [KV_KEYS.jobs, JSON.stringify(state.commandJobs)],
    [KV_KEYS.nextJobId, JSON.stringify(state.nextJobId)],
    [KV_KEYS.events, JSON.stringify(state.events)],
    [KV_KEYS.nextEventId, JSON.stringify(state.nextEventId)],
    [KV_KEYS.vehicleImages, JSON.stringify(state.vehicleImages)],
  ]);
  if (state.quick) await dbSetKv(KV_KEYS.quick, JSON.stringify(state.quick));
  else await dbRemoveKv(KV_KEYS.quick);
}

export async function resetLocalStoreState(): Promise<void> {
  state = defaultState();
  samplesByVin = new Map();
  secrets[ISMART_PASSWORD_KEY] = '';
  secrets[ISMART_TOKEN_KEY] = '';
  secrets[ACCOUNT_TOKEN_KEY] = '';
  notifyLocalStore();
  await Promise.all([
    clearAllLocalDb(),
    secureSet(ISMART_PASSWORD_KEY, ''),
    secureSet(ISMART_TOKEN_KEY, ''),
    secureSet(ACCOUNT_TOKEN_KEY, ''),
  ]);
}

export { ISMART_PASSWORD_KEY, ISMART_TOKEN_KEY, ACCOUNT_TOKEN_KEY };

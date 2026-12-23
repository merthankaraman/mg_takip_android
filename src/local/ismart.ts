import { describeError, SaicAuthError, SaicClient, type VinInfo } from '../core/saic/client';
import { COMMAND_LABELS, executeCommand, type CommandKind } from '../core/saic/commands';
import { REGIONS, regionByKey, type RegionKey } from '../core/saic/regions';
import { buildSample, sanitizeSample } from '../core/metrics';
import { WATCHDOG_MINUTES, intervalMinutes, nextPollAt } from '../core/plan';
import { climateRangeFor, vehicleTitle, type Sample, type VehicleRow } from '../core/types';
import {
  appendEvent,
  getLocalSecret,
  getLocalState,
  insertLocalSample,
  latestSampleFor,
  notifyLocalStore,
  saveProfile,
  saveSettings,
  saveVehicles,
  setLocalSecret,
  type LocalIsmartAccount,
} from './store';
import { effectiveVehicleTrim, getPollState, getSettings, isDemoVin, savePollState } from './repo';
import { assertSecondaryIsmartAccount, MainIsmartAccountError } from './ismart-account';

export interface IsmartConnectInput {
  username: string;
  password: string;
  region: string;
  usernameIsEmail?: boolean;
  phoneCountryCode?: string | null;
}

function normalizeUsername(input: IsmartConnectInput) {
  const trimmed = input.username.trim();
  const isEmail = input.usernameIsEmail ?? trimmed.includes('@');
  if (isEmail) {
    return { username: trimmed.toLowerCase(), usernameIsEmail: true, phoneCountryCode: null };
  }
  const digits = trimmed.replace(/\D/g, '').replace(/^0+/, '');
  const region = regionByKey((input.region as RegionKey) ?? 'TR');
  const code = (input.phoneCountryCode ?? (region.key === 'TR' ? '+90' : '')).replace(/[^\d+]/g, '');
  return {
    username: digits,
    usernameIsEmail: false,
    phoneCountryCode: code ? (code.startsWith('+') ? code : `+${code}`) : null,
  };
}

function clientConfigFrom(account: LocalIsmartAccount) {
  const region = regionByKey((account.region as RegionKey) ?? 'TR');
  return {
    username: account.username,
    password: getLocalSecret('ismart_password'),
    usernameIsEmail: account.usernameIsEmail,
    phoneCountryCode: account.phoneCountryCode,
    baseUri: region.baseUri,
    regionCode: region.regionCode,
    tenantId: region.tenantId,
  };
}

function currentToken(account: LocalIsmartAccount): string {
  const token = getLocalSecret('ismart_token');
  if (!token) return '';
  if (account.tokenExpiresAt && account.tokenExpiresAt - 60_000 <= Date.now()) return '';
  return token;
}

function bindClientToken(client: SaicClient): void {
  client.onToken = (token, expiresInSeconds) => {
    void setLocalSecret('ismart_token', token);
    const current = getLocalState().profile.ismart;
    if (current) {
      saveProfile(
        {
          ismart: {
            ...current,
            tokenExpiresAt: Date.now() + Math.max(60, expiresInSeconds || 86_400) * 1000,
          },
        },
        false,
      );
    }
  };
}

function makeIsmartClient(account: LocalIsmartAccount): SaicClient {
  const client = new SaicClient(clientConfigFrom(account), currentToken(account));
  bindClientToken(client);
  client.onRateLimit = (detail) => {
    const current = getLocalState().profile.ismart;
    if (current) {
      saveProfile({ ismart: { ...current, statusMessage: detail } }, false);
    }
    appendEvent('rate_limit', `iSmart istek sınırı: ${detail}`);
  };
  return client;
}

function vehicleRowsFrom(
  previous: VehicleRow[],
  list: VinInfo[],
): VehicleRow[] {
  const previousByVin = new Map(previous.map((vehicle) => [vehicle.vin, vehicle]));
  const now = Date.now();
  return list.map((info) => {
    const old = previousByVin.get(info.vin);
    return {
      vin: info.vin,
      accountId: 'local',
      name: info.name ?? old?.name ?? null,
      brand: info.brandName ?? old?.brand ?? null,
      model: info.modelName ?? old?.model ?? null,
      modelYear: info.modelYear ?? old?.modelYear ?? null,
      colour: info.colorName ?? old?.colour ?? null,
      series: info.series ?? old?.series ?? null,
      active: 1,
      supportsCharging: old?.supportsCharging ?? 1,
      createdAt: old?.createdAt ?? now,
    };
  });
}

export async function probeIsmart(
  input: IsmartConnectInput,
): Promise<{ vehicles: VinInfo[]; latencyMs: number }> {
  if (!input.username.trim()) throw new Error('iSmart kullanıcı adı gerekli.');
  if (!input.password) throw new Error('iSmart şifresi gerekli.');
  const username = normalizeUsername(input);
  const region = regionByKey((input.region as RegionKey) ?? 'TR');
  const client = new SaicClient({
    username: username.username,
    password: input.password,
    usernameIsEmail: username.usernameIsEmail,
    phoneCountryCode: username.phoneCountryCode,
    baseUri: region.baseUri,
    regionCode: region.regionCode,
    tenantId: region.tenantId,
  });
  const started = Date.now();
  try {
    await client.login();
    const vehicles = await client.listVehicles();
    assertSecondaryIsmartAccount(vehicles);
    return { vehicles, latencyMs: Date.now() - started };
  } catch (error) {
    if (error instanceof MainIsmartAccountError) throw error;
    throw new Error(describeError(error));
  }
}

export async function connectIsmart(input: IsmartConnectInput): Promise<{
  vehicles: VehicleRow[];
  latencyMs: number;
}> {
  if (!input.username.trim()) throw new Error('iSmart kullanıcı adı gerekli.');
  if (!input.password) throw new Error('iSmart şifresi gerekli.');
  const username = normalizeUsername(input);
  if (!username.usernameIsEmail && !username.phoneCountryCode) {
    throw new Error('Telefon numarası için ülke kodu gerekli.');
  }
  const region = regionByKey((input.region as RegionKey) ?? 'TR');
  let capturedToken = '';
  let capturedExpires = 86_400;
  const client = new SaicClient({
    username: username.username,
    password: input.password,
    usernameIsEmail: username.usernameIsEmail,
    phoneCountryCode: username.phoneCountryCode,
    baseUri: region.baseUri,
    regionCode: region.regionCode,
    tenantId: region.tenantId,
  });
  client.onToken = (token, expiresInSeconds) => {
    capturedToken = token;
    capturedExpires = expiresInSeconds || 86_400;
  };
  const started = Date.now();
  let vehicles: VinInfo[];
  try {
    await client.login();
    vehicles = await client.listVehicles();
  } catch (error) {
    throw new Error(describeError(error));
  }
  assertSecondaryIsmartAccount(vehicles);
  const existing = getLocalState().vehicles;
  const rows = vehicleRowsFrom(existing, vehicles);
  await setLocalSecret('ismart_password', input.password);
  await setLocalSecret('ismart_token', capturedToken);
  const account: LocalIsmartAccount = {
    username: username.username,
    usernameIsEmail: username.usernameIsEmail,
    phoneCountryCode: username.phoneCountryCode,
    region: region.key,
    status: 'ok',
    lastError: null,
    lastLoginAt: Date.now(),
    tokenExpiresAt: Date.now() + capturedExpires * 1000,
    hasPassword: true,
    statusMessage: null,
    connecting: true,
  };
  saveVehicles(rows);
  saveSettings({ demo: false });
  const current = getLocalState().profile;
  const hasServerAccount = Boolean(
    current.email &&
      current.email !== 'demo@mgtakip.local' &&
      getLocalSecret('account_token'),
  );
  saveProfile({
    mode: 'local',
    localOnly: !hasServerAccount,
    ismart: account,
    email: hasServerAccount ? current.email : null,
    userId: hasServerAccount ? current.userId : null,
    isAdmin: hasServerAccount ? current.isAdmin : false,
    frozen: false,
    frozenEmail: null,
    entitlementUntil: null,
    entitlementLease: null,
    entitlementLeaseUntil: null,
    serverCursor: null,
  });
  appendEvent('account', `iSmart hesabı bağlandı (${vehicleTitle(rows[0] ?? ({ vin: '', name: null, brand: null, model: null } as VehicleRow))}).`);
  return { vehicles: rows, latencyMs: Date.now() - started };
}

export async function refreshIsmartVehicles(): Promise<VehicleRow[]> {
  const account = getLocalState().profile.ismart;
  if (!account) throw new Error('iSmart hesabı bağlı değil.');
  const client = makeIsmartClient(account);
  if (!client.hasToken) await client.login();
  const list = await client.listVehicles();
  assertSecondaryIsmartAccount(list);
  const rows = vehicleRowsFrom(getLocalState().vehicles, list);
  saveVehicles(rows);
  return rows;
}

let polling = false;

export async function pollLocalNow(): Promise<{ ok: boolean; error?: string; polled: number }> {
  if (polling) return { ok: false, error: 'Zaten güncelleniyor.', polled: 0 };
  const localState = getLocalState();
  if (localState.settings.demo) {
    const { pollLocalDemo } = await import('./demo');
    return pollLocalDemo();
  }
  const account = getLocalState().profile.ismart;
  if (!account) return { ok: false, error: 'iSmart hesabı bağlı değil.', polled: 0 };
  if (getSettings().dataPaused) {
    return { ok: false, error: 'Veri toplama durduruldu.', polled: 0 };
  }
  const password = getLocalSecret('ismart_password');
  if (!password) {
    saveProfile({
      ismart: { ...account, status: 'auth_failed', lastError: 'iSmart şifresi bulunamadı.' },
    });
    return { ok: false, error: 'iSmart şifresi bulunamadı.', polled: 0 };
  }
  polling = true;
  const settings = getSettings();
  let polled = 0;
  let lastError: string | null = null;
  try {
    const client = makeIsmartClient(account);
    if (!client.hasToken) {
      try {
        await client.login();
      } catch (error) {
        const message = describeError(error);
        const current = getLocalState().profile.ismart ?? account;
        saveProfile({
          ismart: {
            ...current,
            status: error instanceof SaicAuthError ? 'auth_failed' : current.status,
            lastError: message,
          },
        });
        return { ok: false, error: message, polled: 0 };
      }
      if (!getLocalState().vehicles.length) {
        try {
          const list = await client.listVehicles();
          assertSecondaryIsmartAccount(list);
          saveVehicles(vehicleRowsFrom([], list));
        } catch {
          // First status poll below reports the useful error.
        }
      }
    }

    const vehicles = getLocalState().vehicles.filter(
      (vehicle) => vehicle.active === 1 && !isDemoVin(vehicle.vin),
    );
    if (vehicles.length === 0) {
      try {
        const list = await client.listVehicles();
        assertSecondaryIsmartAccount(list);
        const rows = vehicleRowsFrom(getLocalState().vehicles, list);
        saveVehicles(rows);
      } catch (error) {
        lastError = describeError(error);
      }
    }
    for (const vehicle of getLocalState().vehicles.filter(
      (item) => item.active === 1 && !isDemoVin(item.vin),
    )) {
      const startedAt = Date.now();
      const previous = latestSampleFor(vehicle.vin);
      try {
        let source: 'live' | 'cached' = 'live';
        let status;
        try {
          status = await client.getStatus(vehicle.vin, { cached: false, attempts: 2 });
        } catch (error) {
          if (error instanceof SaicAuthError) throw error;
          source = 'cached';
          status = await client.getStatus(vehicle.vin, { cached: true });
        }
        let charging = null;
        try {
          charging = await client.getCharging(vehicle.vin, 2);
        } catch (error) {
          if (error instanceof SaicAuthError) throw error;
        }
        let built = buildSample({
          vin: vehicle.vin,
          ts: startedAt,
          source,
          status,
          charging,
        });
        if (effectiveVehicleTrim('local', vehicle) === 'comfort') {
          built.windowsOpen = null;
          built.windowsOpenMask = null;
        }
        let checked = sanitizeSample(built);
        if (source === 'live' && checked.issues.length > 0) {
          try {
            const retryStatus = await client.getStatus(vehicle.vin, { cached: false, attempts: 2 });
            built = buildSample({
              vin: vehicle.vin,
              ts: startedAt,
              source: 'live',
              status: retryStatus,
              charging,
            });
            if (effectiveVehicleTrim('local', vehicle) === 'comfort') {
              built.windowsOpen = null;
              built.windowsOpenMask = null;
            }
            checked = sanitizeSample(built);
          } catch {
            // Keep the rejected sample out of the history below.
          }
        }
        const critical = checked.issues.some((issue) => issue.critical);
        if (critical || checked.sample.soc === null) {
          throw new Error(
            checked.issues.length
              ? `Veri doğrulanamadı: ${checked.issues.map((issue) => issue.label).join(', ')}`
              : 'Batarya verisi okunamadı.',
          );
        }
        const sample: Sample = checked.sample;
        sample.bytes = JSON.stringify(sample).length;
        insertLocalSample(
          settings.saveLocations ? sample : { ...sample, lat: null, lon: null },
        );
        polled += 1;
        const state = getPollState('local', vehicle.vin);
        const now = Date.now();
        const interval = intervalMinutes(settings, sample);
        savePollState('local', {
          ...state,
          vin: vehicle.vin,
          lastPollAt: startedAt,
          lastOkAt: now,
          failures: 0,
          lastError: null,
          lastSource: sample.source,
          reachability: 'awake',
          freshness: sample.source === 'live' ? 'live' : 'cached',
          nextPollAt: nextPollAt(now, interval ?? WATCHDOG_MINUTES, 0),
        });
        if (previous && previous.charging !== sample.charging) {
          appendEvent(
            sample.charging === 1 ? 'charge_start' : 'charge_stop',
            sample.charging === 1 ? 'Şarj başladı.' : 'Şarj durdu.',
            vehicle.vin,
          );
        }
      } catch (error) {
        const message =
          error instanceof SaicAuthError
            ? 'iSmart oturumu sona erdi; şifreyle yeniden giriş yapılmalı.'
            : describeError(error);
        lastError = message;
        const state = getPollState('local', vehicle.vin);
        savePollState('local', {
          ...state,
          vin: vehicle.vin,
          lastPollAt: startedAt,
          failures: (state.failures ?? 0) + 1,
          lastError: message,
          reachability: 'unreachable',
          nextPollAt: Date.now() + 60_000,
        });
        if (error instanceof SaicAuthError) {
          await setLocalSecret('ismart_token', '');
          break;
        }
      }
    }
    const current = getLocalState().profile.ismart;
    if (current) {
      saveProfile({
        ismart: {
          ...current,
          status: lastError && polled === 0 && lastError.includes('oturum') ? 'auth_failed' : 'ok',
          lastError,
          lastLoginAt: current.lastLoginAt ?? Date.now(),
        },
      });
    }
    notifyLocalStore();
    return { ok: polled > 0 || !lastError, error: lastError ?? undefined, polled };
  } finally {
    polling = false;
  }
}

export async function executeIsmartCommand(
  vin: string,
  command: CommandKind,
  payload: Record<string, unknown>,
  hooks?: { onWait?: () => void; abort?: () => boolean },
): Promise<{
  label: string;
  message: string;
  basicStatus: Record<string, unknown> | null;
  eventIdConfirmed: boolean;
}> {
  const profile = getLocalState().profile;
  const account = profile.ismart;
  if (!account) throw new Error('iSmart hesabı bağlı değil.');
  const client = makeIsmartClient(account);
  if (!client.hasToken) await client.login();
  client.onEventIdWait = hooks?.onWait ?? null;
  client.controlVerificationAbort = hooks?.abort ?? null;
  const outcome = await executeCommand(client, vin, {
    ...payload,
    command,
  } as Parameters<typeof executeCommand>[2]);
  const eventIdConfirmed = client.consumeEventIdResultConfirmed();
  const basic = client.consumeEventIdBasicStatus() as unknown as Record<string, unknown> | null;
  return {
    label: outcome?.label ?? COMMAND_LABELS[command] ?? command,
    message: outcome?.message ?? COMMAND_LABELS[command] ?? command,
    basicStatus: basic,
    eventIdConfirmed,
  };
}

export function regionOptions() {
  return REGIONS.map((region) => ({ key: region.key, label: region.label }));
}

export function localAccountForView() {
  const profile = getLocalState().profile;
  return {
    id: profile.userId ?? 'local',
    email: profile.email ?? profile.ismart?.username ?? 'Yerel hesap',
    isAdmin: profile.isAdmin,
  };
}

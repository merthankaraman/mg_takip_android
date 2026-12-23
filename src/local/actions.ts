import type {
  Automation,
  AutomationAction,
  AutomationActionType,
  AutomationCompareOp,
  AutomationCondition,
  AutomationConditionField,
  MobileActionResult,
  QuickAction,
} from '@/lib/mobile-types';
import {
  COMMAND_LABELS,
  SENSITIVE_COMMANDS,
  type CommandKind,
} from '../core/saic/commands';
import {
  SaicAuthError,
  SaicUnconfirmedError,
  SaicUnreachableError,
  describeError,
} from '../core/saic/client';
import { executeIsmartCommand, pollLocalNow, refreshIsmartVehicles, probeIsmart } from './ismart';
import {
  CANCELLED_MESSAGE,
  COMMAND_COOLDOWN_MS,
  COMMAND_REFRESH_DELAY_MS,
  COOLDOWN_KEY,
  VERIFY_FIRST_DELAY_MS,
  VERIFY_RETRY_MS,
  VERIFY_TIMEOUT_MS,
  commandMatcher,
  familyCommands,
  isRateLimitError,
  parseCommandPayload,
  verifiedMessage,
} from './commands';
import { ACTION_LABELS } from '@/lib/automation-labels';
import { normalizeVehicleColorHex } from '@/lib/vehicle-color';
import { MIN_CACHE_WATCH_MIN, MIN_HOLIDAY_INTERVAL_MIN, MIN_INTERVAL_MIN } from '../core/plan';
import { climateRangeFor, DEFAULT_SETTINGS, vehicleTitle, type VehicleRow } from '../core/types';
import { quickActionActive, invertQuickActions } from '../core/quick-action';
import {
  appendEvent,
  getLocalState,
  latestSampleFor,
  metaGet,
  metaSet,
  saveAutomations,
  saveJobs,
  saveProfile,
  saveSettings,
  setLocalSecret,
  setVehicleImage,
  removeVehicleImage,
  notifyLocalStore,
  setNextAutomationId,
  type LocalCommandJob,
} from './store';
import {
  applyCommandControlState,
  clearQuickAction,
  getCapability,
  getPollState,
  getQuickAction,
  getSettings,
  savePollState,
  setChargeEnergy,
  setChargeUnitPrice,
  setQuickAction,
  setVirtualChargeLimit,
  unsupportedAutomationActions,
} from './repo';

const ACTION_TYPES = new Set<AutomationActionType>([
  'charge_start',
  'charge_stop',
  'climate_on',
  'climate_off',
  'defrost',
  'heated_seats',
  'heated_seats_rear',
  'steering_wheel_heat',
  'target_soc',
  'charge_current',
  'battery_heat_on',
  'battery_heat_off',
]);

const CONDITION_FIELDS = new Set<AutomationConditionField>(['soc', 'outsideTemp']);
const CONDITION_OPS = new Set<AutomationCompareOp>(['lt', 'lte', 'gt', 'gte']);
const VOICE_SCOPES = [
  'climate_on',
  'climate_off',
  'defrost',
  'heated_seats',
  'charge_start',
  'charge_stop',
  'target_soc',
  'charge_current',
  'battery_heat_on',
  'battery_heat_off',
  'quick',
  'lock',
  'unlock',
  'tailgate',
  'find_car',
];

type Payload = Record<string, string>;

function boolValue(payload: Payload, key: string): boolean {
  const raw = payload[key];
  return raw === '1' || raw === 'true' || raw === 'on';
}

function intValue(payload: Payload, key: string, min: number, max: number, fallback: number): number {
  const raw = payload[key];
  const value = Number(raw);
  if (raw === undefined || raw === '' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function modeField(
  payload: Payload,
  key: string,
  currentMin: number,
  currentOff: boolean,
  max = 1440,
  min = MIN_INTERVAL_MIN,
): { min: number; off: boolean } {
  const raw = payload[key];
  if (typeof raw !== 'string' || raw.length === 0) return { min: currentMin, off: currentOff };
  if (raw === 'off') return { min: currentMin, off: true };
  if (raw === 'custom') {
    const custom = Number(payload[`${key}Custom`]);
    if (!Number.isFinite(custom)) return { min: currentMin, off: false };
    return { min: Math.min(max, Math.max(min, Math.round(custom))), off: false };
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) return { min: currentMin, off: currentOff };
  return { min: Math.min(max, Math.max(min, Math.round(value))), off: false };
}

function sanitizeActions(
  rawActions: unknown[],
  range: { min: number; max: number },
): AutomationAction[] {
  const actions: AutomationAction[] = [];
  for (const raw of rawActions) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const type = String(item.type ?? '') as AutomationActionType;
    if (!ACTION_TYPES.has(type)) continue;
    if (type === 'climate_on') {
      actions.push({
        type,
        temperature: Math.min(
          range.max,
          Math.max(range.min, Math.round(Number(item.temperature ?? 22))),
        ),
      });
    } else if (type === 'heated_seats') {
      actions.push({
        type,
        seatLeft: Math.min(3, Math.max(0, Math.round(Number(item.seatLeft ?? 0)))),
        seatRight: Math.min(3, Math.max(0, Math.round(Number(item.seatRight ?? 0)))),
      });
    } else if (type === 'heated_seats_rear') {
      actions.push({
        type,
        seatRearLeft: item.seatRearLeft ? 1 : 0,
        seatRearRight: item.seatRearRight ? 1 : 0,
      });
    } else if (type === 'steering_wheel_heat') {
      actions.push({ type, steeringHeat: item.steeringHeat ? 1 : 0 });
    } else if (type === 'target_soc') {
      const value = Math.min(100, Math.max(40, Math.round(Number(item.targetSoc ?? 80))));
      actions.push({ type, targetSoc: Math.round(value / 10) * 10 });
    } else if (type === 'charge_current') {
      const amps = Number(item.currentLimitA ?? 0);
      actions.push({
        type,
        currentLimitA: amps === 6 || amps === 8 || amps === 16 ? amps : 0,
      });
    } else {
      actions.push({ type });
    }
  }
  return actions;
}

function parseConditions(rawConditions: unknown[]): AutomationCondition[] {
  const conditions: AutomationCondition[] = [];
  for (const raw of rawConditions.slice(0, 6)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const field = String(item.field ?? '') as AutomationConditionField;
    const op = String(item.op ?? '') as AutomationCompareOp;
    if (!CONDITION_FIELDS.has(field) || !CONDITION_OPS.has(op)) continue;
    const value = Number(item.value);
    if (!Number.isFinite(value)) continue;
    conditions.push({
      field,
      op,
      value: Math.min(100, Math.max(-40, Math.round(value))),
    });
  }
  return conditions;
}

function parseDays(payload: Payload): number[] {
  const raw = payload.days ?? '';
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((value) => Number(value.trim()))
        .filter((value) => Number.isInteger(value) && value >= 0 && value <= 6),
    ),
  ).sort();
}

function visibleVehicleFor(vin: string): VehicleRow | null {
  return (
    getLocalState().vehicles.find((vehicle) => vehicle.vin === vin && vehicle.active === 1) ?? null
  );
}

function parseNumber(raw: string, decimals = 2): number | null {
  const cleaned = raw.trim().replace(/[^\d.,-]/g, '');
  if (!cleaned) return null;
  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return Number.NaN;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function payloadFor(
  action: AutomationAction,
  range: { min: number; max: number },
): Record<string, unknown> {
  switch (action.type) {
    case 'climate_on':
      return {
        temperatureC: action.temperature ?? 22,
        temperatureMin: range.min,
        temperatureMax: range.max,
      };
    case 'heated_seats':
      return { seatLeft: action.seatLeft ?? 0, seatRight: action.seatRight ?? 0 };
    case 'heated_seats_rear':
      return {
        seatRearLeft: action.seatRearLeft ?? 0,
        seatRearRight: action.seatRearRight ?? 0,
      };
    case 'steering_wheel_heat':
      return { steeringHeat: action.steeringHeat ?? 0 };
    case 'target_soc':
      return { targetSoc: action.targetSoc ?? 80 };
    case 'charge_current':
      return { currentLimitA: action.currentLimitA ?? 0 };
    default:
      return {};
  }
}

const ACTIVE_JOB_STATUSES = new Set(['pending', 'running', 'verifying']);
let queueRunning = false;
let verifyRunning = false;

function scheduleLocalRefresh(vin: string): void {
  metaSet(`refreshAfter.${vin}`, Date.now() + COMMAND_REFRESH_DELAY_MS);
}

function jobWasCancelled(jobId: number): boolean {
  const job = getLocalState().commandJobs.find((item) => item.id === jobId);
  return !job || job.status === 'cancelled';
}

export function enqueueLocalCommand(
  vin: string,
  command: string,
  payload: Record<string, unknown>,
  delayMs = 0,
): LocalCommandJob {
  const state = getLocalState();
  const now = Date.now();
  const payloadJson = JSON.stringify(payload);
  const activeSame = state.commandJobs
    .filter(
      (job) =>
        job.vin === vin &&
        job.command === command &&
        job.payload === payloadJson &&
        ACTIVE_JOB_STATUSES.has(job.status),
    )
    .sort((a, b) => b.id - a.id)[0];
  const latestForVin = [...state.commandJobs]
    .filter((job) => job.vin === vin)
    .sort((a, b) => b.id - a.id)[0];
  if (activeSame && latestForVin?.id === activeSame.id) return activeSame;

  const family = familyCommands(command);
  const jobs = state.commandJobs.map((job) =>
    job.vin === vin &&
    family.includes(job.command) &&
    ACTIVE_JOB_STATUSES.has(job.status)
      ? {
          ...job,
          status: 'cancelled' as const,
          message: CANCELLED_MESSAGE,
          finishedAt: now,
          verifyDeadline: null,
        }
      : job,
  );
  const job: LocalCommandJob = {
    id: state.nextJobId,
    vin,
    command,
    payload: payloadJson,
    status: 'pending',
    message: null,
    createdAt: now,
    startedAt: null,
    finishedAt: null,
    dueAt: now + delayMs,
    verifyDeadline: null,
    retryCount: 0,
  };
  state.nextJobId += 1;
  state.commandJobs = [...jobs.slice(-99), job];
  saveJobs(state.commandJobs);
  void runLocalQueue();
  return job;
}

function updateJob(id: number, patch: Partial<LocalCommandJob>): void {
  const jobs = getLocalState().commandJobs.map((job) =>
    job.id === id ? { ...job, ...patch } : job,
  );
  saveJobs(jobs);
}

export async function runLocalQueue(now = Date.now()): Promise<void> {
  if (queueRunning) return;
  queueRunning = true;
  try {
    for (;;) {
      const state = getLocalState();
      const next = state.commandJobs
        .filter((job) => job.status === 'pending' && job.dueAt <= Math.max(now, Date.now()))
        .sort((a, b) => a.dueAt - b.dueAt || a.id - b.id)[0];
      if (!next) break;
      if (jobWasCancelled(next.id)) continue;
      const settings = getSettings();
      if (settings.dataPaused) break;
      if (!settings.allowWrite) {
        updateJob(next.id, {
          status: 'failed',
          message: 'Yazma izni kapalı.',
          finishedAt: Date.now(),
        });
        continue;
      }
      const command = next.command as CommandKind;
      if (!(command in COMMAND_LABELS)) {
        updateJob(next.id, { status: 'failed', message: 'Bilinmeyen komut.', finishedAt: Date.now() });
        continue;
      }
      if (SENSITIVE_COMMANDS.has(command) && !settings.allowSensitive) {
        updateJob(next.id, {
          status: 'failed',
          message: 'Kilit açma / korna izni kapalı.',
          finishedAt: Date.now(),
        });
        continue;
      }
      if (settings.demo) {
        updateJob(next.id, { status: 'running', startedAt: Date.now(), message: 'Gönderiliyor…' });
        const { applyLocalDemoCommand } = await import('./demo');
        const payload = parseCommandPayload(next.payload) as Record<string, unknown>;
        const message = applyLocalDemoCommand(next.vin, command, payload);
        // Keep the demo command visibly "sending" long enough to read the feedback.
        await new Promise((resolve) => window.setTimeout(resolve, 800));
        updateJob(next.id, {
          status: 'demo',
          message,
          finishedAt: Date.now(),
        });
        continue;
      }

      const cooldownUntil = metaGet<number>(COOLDOWN_KEY, 0);
      if (cooldownUntil > Date.now()) {
        const minutes = Math.max(1, Math.ceil((cooldownUntil - Date.now()) / 60_000));
        updateJob(next.id, {
          status: 'failed',
          message: `iSmart istek sınırı nedeniyle komut gönderilemedi. ${minutes} dk sonra tekrar deneyin.`,
          finishedAt: Date.now(),
        });
        continue;
      }

      const payload = parseCommandPayload(next.payload);
      updateJob(next.id, {
        status: 'running',
        startedAt: Date.now(),
        message: 'Komut gönderiliyor…',
      });
      try {
        const outcome = await executeIsmartCommand(next.vin, command, payload, {
          onWait: () => {
            if (!jobWasCancelled(next.id)) {
              updateJob(next.id, { message: 'Komut gönderildi; araçtan onay bekleniyor…' });
            }
          },
          abort: () => jobWasCancelled(next.id),
        });
        if (jobWasCancelled(next.id)) continue;
        if (outcome.basicStatus) {
          metaSet(`commandControlState.${next.vin}`, {
            ts: Date.now(),
            basic: outcome.basicStatus,
          });
        }
        const matcher = commandMatcher(command, payload);
        if (outcome.eventIdConfirmed) {
          const message = matcher ? verifiedMessage(command, payload) : outcome.message;
          updateJob(next.id, {
            status: 'done',
            message,
            finishedAt: Date.now(),
            verifyDeadline: null,
          });
          appendEvent('command', `${outcome.label}: ${message}`, next.vin);
          scheduleLocalRefresh(next.vin);
        } else if (matcher) {
          const nowMs = Date.now();
          updateJob(next.id, {
            status: 'verifying',
            message: `${outcome.label} gönderildi; araç durumu doğrulanıyor…`,
            dueAt: nowMs + VERIFY_FIRST_DELAY_MS,
            verifyDeadline: nowMs + VERIFY_TIMEOUT_MS,
          });
        } else {
          updateJob(next.id, {
            status: 'done',
            message: outcome.message,
            finishedAt: Date.now(),
            verifyDeadline: null,
          });
          appendEvent('command', `${outcome.label}: ${outcome.message}`, next.vin);
          scheduleLocalRefresh(next.vin);
        }
      } catch (error) {
        if (jobWasCancelled(next.id)) continue;
        if (error instanceof SaicUnreachableError && error.code === 4 && (next.retryCount ?? 0) < 1) {
          const retryMessage = 'Komut kabul edilmedi; 30 sn sonra tekrar denenecek.';
          updateJob(next.id, {
            status: 'pending',
            startedAt: null,
            dueAt: Date.now() + 30_000,
            retryCount: (next.retryCount ?? 0) + 1,
            message: retryMessage,
          });
          appendEvent(
            'command_retry',
            `${COMMAND_LABELS[command] ?? command}: ${retryMessage}`,
            next.vin,
          );
          continue;
        }
        if (error instanceof SaicUnconfirmedError) {
          const matcher = commandMatcher(command, payload);
          if (matcher) {
            const nowMs = Date.now();
            updateJob(next.id, {
              status: 'verifying',
              message: `${COMMAND_LABELS[command] ?? command} gönderildi; araç durumu doğrulanıyor…`,
              dueAt: nowMs + VERIFY_FIRST_DELAY_MS,
              verifyDeadline: nowMs + VERIFY_TIMEOUT_MS,
            });
            continue;
          }
          const message = describeError(error);
          updateJob(next.id, {
            status: 'done',
            message,
            finishedAt: Date.now(),
            verifyDeadline: null,
          });
          appendEvent('command', `${COMMAND_LABELS[command] ?? command}: ${message}`, next.vin);
          scheduleLocalRefresh(next.vin);
          continue;
        }
        if (isRateLimitError(error)) {
          const until = Date.now() + COMMAND_COOLDOWN_MS;
          metaSet(COOLDOWN_KEY, until);
          const minutes = Math.round(COMMAND_COOLDOWN_MS / 60_000);
          const message = `iSmart istek sınırına takıldı; komut gönderilemedi. ${minutes} dk sonra tekrar deneyin.`;
          const nowMs = Date.now();
          const jobs = getLocalState().commandJobs.map((job) => {
            if (job.id === next.id) {
              return {
                ...job,
                status: 'failed' as const,
                message,
                finishedAt: nowMs,
              };
            }
            if (job.vin === next.vin && job.status === 'pending') {
              return {
                ...job,
                status: 'cancelled' as const,
                message: 'iSmart istek sınırı nedeniyle iptal edildi.',
                finishedAt: nowMs,
              };
            }
            return job;
          });
          saveJobs(jobs);
          appendEvent(
            'command_error',
            `${COMMAND_LABELS[command] ?? command}: ${message}`,
            next.vin,
          );
          continue;
        }
        const message = describeError(error);
        if (error instanceof SaicAuthError) {
          await setLocalSecret('ismart_token', '');
          const account = getLocalState().profile.ismart;
          if (account) {
            saveProfile({
              ismart: { ...account, status: 'auth_failed', lastError: message },
            });
          }
        }
        updateJob(next.id, { status: 'failed', message, finishedAt: Date.now() });
        appendEvent('command_error', `${COMMAND_LABELS[command] ?? command}: ${message}`, next.vin);
        if (!(error instanceof SaicAuthError)) scheduleLocalRefresh(next.vin);
      }
      // Keep a short spacing between queued commands, like the server worker.
      await new Promise((resolve) => window.setTimeout(resolve, 350));
    }
  } finally {
    queueRunning = false;
  }
}

/**
 * Checks the car state after SAIC accepted a command, finishing the job only
 * once the fresh sample reports the requested state (or the timeout expires).
 */
export async function runLocalCommandVerifications(now = Date.now()): Promise<void> {
  if (verifyRunning) return;
  const due = getLocalState().commandJobs.filter(
    (job) => job.status === 'verifying' && job.dueAt <= now,
  );
  if (due.length === 0) return;
  verifyRunning = true;
  try {
    if (getSettings().demo) return;
    const cooldownUntil = metaGet<number>(COOLDOWN_KEY, 0);
    if (cooldownUntil > Date.now()) {
      for (const job of due) updateJob(job.id, { dueAt: cooldownUntil });
      return;
    }
    await pollLocalNow().catch(() => null);
    const checkedAt = Date.now();
    const handled = new Set<number>();
    for (const item of due) {
      if (handled.has(item.id)) continue;
      handled.add(item.id);
      const current = getLocalState().commandJobs.find((job) => job.id === item.id);
      if (!current || current.status !== 'verifying') continue;
      const command = current.command as CommandKind;
      const payload = parseCommandPayload(current.payload);
      const matcher = commandMatcher(command, payload);
      if (!matcher) {
        updateJob(current.id, {
          status: 'done',
          message: 'Komut gönderildi.',
          finishedAt: checkedAt,
          verifyDeadline: null,
        });
        continue;
      }
      const latest = latestSampleFor(current.vin);
      const sample = latest ? applyCommandControlState('local', current.vin, latest) : null;
      if (sample && matcher(sample)) {
        const message = verifiedMessage(command, payload);
        updateJob(current.id, {
          status: 'done',
          message,
          finishedAt: checkedAt,
          verifyDeadline: null,
        });
        appendEvent('command', `${COMMAND_LABELS[command] ?? command}: ${message}`, current.vin);
        continue;
      }
      const deadline = current.verifyDeadline ?? checkedAt + VERIFY_TIMEOUT_MS;
      if (checkedAt >= deadline) {
        const seconds = Math.round(VERIFY_TIMEOUT_MS / 1000);
        const message = `Komut gönderildi ancak araç durumu ${seconds} saniye içinde doğrulanamadı.`;
        updateJob(current.id, {
          status: 'unconfirmed',
          message,
          finishedAt: checkedAt,
          verifyDeadline: null,
        });
        appendEvent('command', `${COMMAND_LABELS[command] ?? command}: ${message}`, current.vin);
        continue;
      }
      updateJob(current.id, {
        dueAt: Math.min(checkedAt + VERIFY_RETRY_MS, deadline),
      });
    }
  } finally {
    verifyRunning = false;
  }
}

export function runLocalAutomations(now = new Date()): void {
  const state = getLocalState();
  if (state.profile.mode !== 'local') return;
  const settings = getSettings();
  if (settings.dataPaused || !settings.allowWrite) return;
  const day = now.getDay();
  const minuteOfDay = now.getHours() * 60 + now.getMinutes();
  const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  let changed = false;
  const rules = state.automations.map((rule) => {
    if (!rule.enabled || rule.actions.length === 0) return rule;
    if (!rule.days.includes(day)) return rule;
    const [hour, minute] = rule.time.split(':').map(Number);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return rule;
    const scheduled = hour * 60 + minute;
    const late = minuteOfDay - scheduled;
    if (late < 0 || late > 15) return rule;
    const fireKey = `${dateKey} ${rule.time}`;
    if (rule.lastFiredKey === fireKey) return rule;
    const vehicle = visibleVehicleFor(rule.vin);
    if (!vehicle) return rule;
    const sample = latestSampleFor(rule.vin);
    if (!sample) return rule;
    for (const condition of rule.conditions) {
      const value = condition.field === 'soc' ? sample.soc : sample.extTempC;
      if (value === null) return rule;
      const pass =
        condition.op === 'lt'
          ? value < condition.value
          : condition.op === 'lte'
            ? value <= condition.value
            : condition.op === 'gt'
              ? value > condition.value
              : value >= condition.value;
      if (!pass) return rule;
    }
    const blocked = unsupportedAutomationActions('local', vehicle);
    const actions = rule.actions.filter((action) => !blocked.has(action.type));
    if (actions.length === 0) return rule;
    const range = climateRangeFor(vehicle);
    for (const action of actions) {
      enqueueLocalCommand(rule.vin, action.type, payloadFor(action, range), 900);
    }
    changed = true;
    appendEvent(
      'automation',
      `${rule.name ?? 'Otomasyon'}: ${actions.map((action) => ACTION_LABELS[action.type]).join(', ')} çalıştırıldı.`,
      rule.vin,
    );
    return { ...rule, lastFiredKey: fireKey };
  });
  if (changed) saveAutomations(rules);
}

function visibleQuickActions(actions: AutomationAction[], vehicle: VehicleRow): AutomationAction[] {
  const blocked = unsupportedAutomationActions('local', vehicle);
  return actions.filter((action) => !blocked.has(action.type));
}

function localUserId(): string {
  return getLocalState().profile.userId ?? 'local';
}

export async function runLocalAction(action: string, payload: Payload): Promise<MobileActionResult> {
  const settings = getSettings();
  const uid = localUserId();
  const anonymousDemo = getLocalState().profile.userId === 'local-demo';
  if (
    anonymousDemo &&
    (action === 'settings_abrp' ||
      action === 'settings_voice_generate' ||
      action === 'settings_voice_revoke' ||
      action === 'settings_voice_scopes')
  ) {
    return {
      ok: false,
      error: 'Hesapsız demoda bu bağlantı kullanılamaz. Giriş yapın veya hesap oluşturun.',
    };
  }

  if (action === 'poll_now') {
    const result = await pollLocalNow();
    return {
      ok: result.ok,
      error: result.error,
      message: result.ok ? 'Güncel veriler alındı.' : undefined,
    };
  }

  if (action === 'command') {
    if (!settings.allowWrite) return { ok: false, error: 'Yazma izni kapalı.' };
    const vin = String(payload.vin ?? '');
    const command = String(payload.command ?? '') as CommandKind;
    if (!(command in COMMAND_LABELS)) return { ok: false, error: 'Bilinmeyen komut.' };
    if (SENSITIVE_COMMANDS.has(command) && !settings.allowSensitive) {
      return { ok: false, error: 'Kilit açma / korna izni kapalı.' };
    }
    const vehicle = visibleVehicleFor(vin);
    if (!vehicle) return { ok: false, error: 'Araç bulunamadı.' };
    const range = climateRangeFor(vehicle);
    if (command === 'climate_on' || command === 'climate_off' || command === 'defrost') {
      const temperature = Number(payload.temperature ?? 22);
      if (Number.isFinite(temperature)) {
        metaSet(
          `climateTemp.${uid}.${vin}`,
          Math.min(range.max, Math.max(range.min, Math.round(temperature))),
        );
      }
    }
    if (command === 'target_soc') {
      const soc = Number(payload.targetSoc ?? 80);
      if (Number.isFinite(soc)) {
        metaSet(
          `chargeTarget.${uid}.${vin}`,
          Math.min(100, Math.max(40, Math.round(soc / 10) * 10)),
        );
        metaSet(`chargeTargetAt.${uid}.${vin}`, Date.now());
      }
    }
    const commandPayload = {
      temperatureC: Number(payload.temperature ?? 22),
      temperatureMin: range.min,
      temperatureMax: range.max,
      targetSoc: Number(payload.targetSoc ?? 80),
      currentLimitA: Number(payload.currentLimitA ?? 0),
      seatLeft: Number(payload.seatLeft ?? 0),
      seatRight: Number(payload.seatRight ?? 0),
      seatRearLeft: Number(payload.seatRearLeft ?? 0),
      seatRearRight: Number(payload.seatRearRight ?? 0),
      steeringHeat: Number(payload.steeringHeat ?? 0),
      scheduleEnabled: payload.scheduleEnabled === '1',
      scheduleStart: String(payload.scheduleStart ?? ''),
      scheduleEnd: String(payload.scheduleEnd ?? ''),
    };
    enqueueLocalCommand(vin, command, commandPayload);
    return { ok: true, message: `${COMMAND_LABELS[command]} sıraya alındı.` };
  }

  if (action === 'comfort') {
    if (!settings.allowWrite) return { ok: false, error: 'Yazma izni kapalı.' };
    const vin = String(payload.vin ?? '');
    const vehicle = visibleVehicleFor(vin);
    if (!vehicle) return { ok: false, error: 'Araç bulunamadı.' };
    const range = climateRangeFor(vehicle);
    const temperature = Math.min(
      range.max,
      Math.max(range.min, Math.round(Number(payload.temperature ?? 22))),
    );
    const seat = (value: string | undefined) =>
      Math.min(3, Math.max(0, Math.round(Number(value ?? 0))));
    const commandPayload = {
      temperatureC: temperature,
      temperatureMin: range.min,
      temperatureMax: range.max,
      seatLeft: seat(payload.seatLeft),
      seatRight: seat(payload.seatRight),
    };
    metaSet(`climateTemp.${uid}.${vin}`, temperature);
    enqueueLocalCommand(vin, 'climate_on', commandPayload, 900);
    if (
      (commandPayload.seatLeft > 0 || commandPayload.seatRight > 0) &&
      getCapability('local', vehicle, 'frontSeatHeat') !== 'no'
    ) {
      enqueueLocalCommand(vin, 'heated_seats', commandPayload, 900);
    }
    return { ok: true, message: 'Konfor ayarları sıraya alındı.' };
  }

  if (action === 'seats') {
    if (!settings.allowWrite) return { ok: false, error: 'Yazma izni kapalı.' };
    const vin = String(payload.vin ?? '');
    const vehicle = visibleVehicleFor(vin);
    if (!vehicle) return { ok: false, error: 'Araç bulunamadı.' };
    if (getCapability('local', vehicle, 'frontSeatHeat') === 'no') return { ok: true };
    const range = climateRangeFor(vehicle);
    const seat = (value: string | undefined) =>
      Math.min(3, Math.max(0, Math.round(Number(value ?? 0))));
    enqueueLocalCommand(vin, 'heated_seats', {
      temperatureC: 22,
      temperatureMin: range.min,
      temperatureMax: range.max,
      seatLeft: seat(payload.seatLeft),
      seatRight: seat(payload.seatRight),
    });
    return { ok: true, message: 'Koltuk ısıtma sıraya alındı.' };
  }

  if (action === 'virtual_limit') {
    const vin = String(payload.vin ?? '');
    if (!visibleVehicleFor(vin)) return { ok: false, error: 'Araç bulunamadı.' };
    const saved = setVirtualChargeLimit('local', vin, {
      enabled: payload.enabled === '1',
      soc: Number(payload.soc ?? 80),
    });
    metaSet(`virtualLimitHit.${vin}`, 0);
    appendEvent(
      'settings',
      saved.enabled
        ? `Sanal şarj limiti %${saved.soc} etkinleştirildi.`
        : 'Sanal şarj limiti kapatıldı.',
      vin,
    );
    return { ok: true, message: 'Sanal limit kaydedildi.' };
  }

  if (action === 'charge_unit_price' || action === 'charge_energy') {
    const vin = String(payload.vin ?? '');
    const sessionStart = Number(payload.sessionStart);
    if (!visibleVehicleFor(vin)) return { ok: false, error: 'Araç bulunamadı.' };
    if (!Number.isFinite(sessionStart)) return { ok: false, error: 'Oturum bulunamadı.' };
    if (action === 'charge_unit_price') {
      const parsed = parseNumber(String(payload.unitPrice ?? ''), 4);
      if (parsed !== null && Number.isNaN(parsed)) return { ok: false, error: 'Geçersiz değer.' };
      setChargeUnitPrice('local', vin, sessionStart, parsed);
    } else {
      const parsed = parseNumber(String(payload.energy ?? ''));
      if (parsed !== null && Number.isNaN(parsed)) return { ok: false, error: 'Geçersiz değer.' };
      setChargeEnergy('local', vin, sessionStart, parsed);
    }
    return { ok: true, message: 'Kaydedildi.' };
  }

  if (action === 'quick') {
    if (!settings.allowWrite) return { ok: false, error: 'Yazma izni kapalı.' };
    const vin = String(payload.vin ?? '');
    const vehicle = visibleVehicleFor(vin);
    if (!vehicle) return { ok: false, error: 'Araç bulunamadı.' };
    const quick = getQuickAction('local', vin);
    if (!quick) return { ok: false, error: 'Kısayol ayarlanmamış.' };
    const range = climateRangeFor(vehicle);
    const active = quickActionActive(quick.actions, latestSampleFor(vin));
    const base = active ? invertQuickActions(quick.actions) : quick.actions;
    const actions = visibleQuickActions(base, vehicle);
    if (actions.length === 0) {
      return { ok: false, error: 'Bu araçta çalıştırılabilir aksiyon yok.' };
    }
    for (const item of actions) {
      enqueueLocalCommand(vin, item.type, payloadFor(item, range));
    }
    metaSet(`quickStartedAt.${uid}.${vin}`, Date.now());
    appendEvent(
      'quick_action',
      `${quick.name} ${active ? 'geri alındı' : 'çalıştırıldı'}: ${actions
        .map((item) => ACTION_LABELS[item.type])
        .join(', ')}.`,
      vin,
    );
    return { ok: true, message: `${quick.name} sıraya alındı.` };
  }

  if (action === 'stop_watch' || action === 'exit_demo') return { ok: true };

  if (action === 'settings_set_pressure') {
    const value = String(payload.unit ?? '');
    if (value !== 'bar' && value !== 'psi' && value !== 'kPa') {
      return { ok: false, error: 'Geçersiz birim.' };
    }
    saveSettings({ pressureUnit: value });
    appendEvent('settings', `Lastik basıncı birimi ${value} yapıldı.`);
    return { ok: true, message: 'Birim kaydedildi.' };
  }

  if (action === 'settings_set_vehicle_image' || action === 'settings_remove_vehicle_image') {
    const vin = String(payload.vin ?? '');
    const vehicle = visibleVehicleFor(vin);
    if (!vehicle) return { ok: false, error: 'Araç bulunamadı.' };
    const { syncWidgetVehicleImage, syncWidgetSnapshot } = await import('./widget');
    if (action === 'settings_set_vehicle_image') {
      const image = String(payload.image ?? '');
      if (
        !/^data:image\/(png|jpeg|webp);base64,/i.test(image) ||
        image.length > 900_000
      ) {
        return { ok: false, error: 'Geçersiz görsel.' };
      }
      setVehicleImage(vin, image);
      appendEvent('settings', `Araç görseli güncellendi: ${vehicleTitle(vehicle)}.`, vin);
      await syncWidgetVehicleImage(vin);
      syncWidgetSnapshot();
      return { ok: true, message: 'Araç görseli kaydedildi.' };
    }
    removeVehicleImage(vin);
    appendEvent('settings', `Araç görseli kaldırıldı: ${vehicleTitle(vehicle)}.`, vin);
    await syncWidgetVehicleImage(vin);
    syncWidgetSnapshot();
    return { ok: true, message: 'Araç görseli kaldırıldı.' };
  }

  if (action === 'settings_set_vehicle_color') {
    const vin = String(payload.vin ?? '');
    const color = String(payload.color ?? '').trim().toLowerCase();
    const vehicle = getLocalState().vehicles.find((item) => item.vin === vin && item.active === 1);
    if (!vehicle) return { ok: false, error: 'Araç bulunamadı.' };
    if (color === '' || color === 'auto') {
      metaSet(`vehicleColor.${vin}`, undefined);
      notifyLocalStore();
      appendEvent('settings', `Araç rengi otomatiğe döndürüldü: ${vehicleTitle(vehicle)}.`, vin);
      return { ok: true, message: 'Araç rengi otomatiğe döndürüldü.' };
    }
    const normalized = normalizeVehicleColorHex(color);
    if (!normalized) return { ok: false, error: 'Geçersiz renk seçimi.' };
    metaSet(`vehicleColor.${vin}`, normalized);
    notifyLocalStore();
    appendEvent('settings', `Araç rengi güncellendi: ${vehicleTitle(vehicle)}.`, vin);
    return { ok: true, message: 'Araç rengi kaydedildi.' };
  }

  if (action === 'settings_set_write') {
    const enabled = boolValue(payload, 'enabled');
    saveSettings({ allowWrite: enabled });
    appendEvent('settings', enabled ? 'Yazma izni açıldı.' : 'Yazma izni kapatıldı.');
    return { ok: true, message: enabled ? 'Yazma izni açıldı.' : 'Yazma izni kapatıldı.' };
  }

  if (action === 'settings_set_sensitive') {
    const enabled = boolValue(payload, 'enabled');
    saveSettings({ allowSensitive: enabled });
    appendEvent(
      'settings',
      enabled ? 'Kilit açma / korna izni açıldı.' : 'Kilit açma / korna izni kapatıldı.',
    );
    return {
      ok: true,
      message: enabled ? 'Kilit açma / korna izni açıldı.' : 'Kilit açma / korna izni kapatıldı.',
    };
  }

  if (action === 'settings_set_share') {
    const enabled = boolValue(payload, 'shareWithAdmin');
    saveSettings({ shareWithAdmin: enabled });
    appendEvent('settings', enabled ? 'Yönetici izlemesi açıldı.' : 'Yönetici izlemesi kapatıldı.');
    return { ok: true, message: 'Yönetici izlemesi kaydedildi.' };
  }

  if (action === 'settings_set_paused') {    const paused = boolValue(payload, 'paused');
    saveSettings({ dataPaused: paused });
    if (!paused) {
      for (const vehicle of getLocalState().vehicles) {
        const state = getPollState('local', vehicle.vin);
        savePollState('local', { ...state, nextPollAt: Date.now() + 500 });
      }
    }
    appendEvent(
      'settings',
      paused ? 'Veri toplama durduruldu.' : 'Veri toplama yeniden başlatıldı.',
    );
    return {
      ok: true,
      message: paused ? 'Veri toplama durduruldu.' : 'Veri toplama yeniden başlatıldı.',
    };
  }

  if (action === 'settings_set_save_locations') {
    const enabled = boolValue(payload, 'enabled');
    saveSettings({ saveLocations: enabled });
    appendEvent('settings', enabled ? 'Konum kaydı açıldı.' : 'Konum kaydı kapatıldı.');
    return { ok: true, message: 'Konum kaydı kaydedildi.' };
  }

  if (action === 'settings_polling') {
    const current = getSettings();
    const quietStart = String(payload.quietStart ?? current.quietStart);
    const quietEnd = String(payload.quietEnd ?? current.quietEnd);
    const idle = modeField(payload, 'idleMode', current.idleMin, current.idleOff);
    const charging = modeField(payload, 'chargingMode', current.chargingMin, current.chargingOff);
    const powered = modeField(payload, 'poweredMode', current.poweredMin, current.poweredOff);
    const holidayRaw = String(payload.holidayMode ?? '');
    const holidayMin =
      holidayRaw === 'custom'
        ? intValue(payload, 'holidayModeCustom', MIN_HOLIDAY_INTERVAL_MIN, 2880, current.holidayMin)
        : intValue(payload, 'holidayMode', MIN_HOLIDAY_INTERVAL_MIN, 2880, current.holidayMin);
    const holiday = boolValue(payload, 'holiday');
    const cacheWatch = modeField(
      payload,
      'cacheWatchMode',
      current.cacheWatchMin || 2,
      current.cacheWatchMin === 0,
      60,
      MIN_CACHE_WATCH_MIN,
    );
    saveSettings({
      idleMin: idle.min,
      idleOff: idle.off,
      chargingMin: charging.min,
      chargingOff: charging.off,
      poweredMin: powered.min,
      poweredOff: powered.off,
      holidayMin,
      holiday,
      quietEnabled: boolValue(payload, 'quietEnabled'),
      quietStart: /^\d{1,2}:\d{2}$/.test(quietStart) ? quietStart : current.quietStart,
      quietEnd: /^\d{1,2}:\d{2}$/.test(quietEnd) ? quietEnd : current.quietEnd,
      retentionDays: intValue(payload, 'retentionDays', 30, 3650, current.retentionDays),
      cacheWatchMin: cacheWatch.off ? 0 : cacheWatch.min,
    });
    for (const vehicle of getLocalState().vehicles) {
      const state = getPollState('local', vehicle.vin);
      savePollState('local', { ...state, nextPollAt: Date.now() + 500 });
    }
    appendEvent('settings', 'Veri çekme ayarları güncellendi.');
    return { ok: true, message: 'Veri çekme ayarları kaydedildi.' };
  }

  if (action === 'settings_abrp') {
    const enabled = boolValue(payload, 'enabled');
    const token = String(payload.token ?? '').trim().slice(0, 200);
    const apiKey = String(payload.apiKey ?? '').trim().slice(0, 200);
    saveSettings({
      abrpEnabled: enabled && Boolean(token && apiKey),
      abrpToken: token,
      abrpApiKey: apiKey,
    });
    appendEvent(
      'settings',
      enabled && token && apiKey ? 'ABRP bağlantısı kaydedildi.' : 'ABRP bağlantısı kapatıldı.',
    );
    return { ok: true, message: 'ABRP bağlantısı kaydedildi.' };
  }

  if (action === 'settings_voice_generate') {
    const settingsNow = getSettings();
    if (settingsNow.voiceToken) metaSet(`voiceToken.${settingsNow.voiceToken}`, '');
    const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    saveSettings({ voiceToken: token });
    appendEvent('settings', 'Sesli komut (Siri/IFTTT) anahtarı oluşturuldu.');
    return { ok: true, message: 'Yeni sesli komut anahtarı oluşturuldu.' };
  }

  if (action === 'settings_voice_revoke') {
    const settingsNow = getSettings();
    if (settingsNow.voiceToken) metaSet(`voiceToken.${settingsNow.voiceToken}`, '');
    saveSettings({ voiceToken: '' });
    appendEvent('settings', 'Sesli komut anahtarı iptal edildi.');
    return { ok: true, message: 'Sesli komut anahtarı iptal edildi.' };
  }

  if (action === 'settings_voice_scopes') {
    const raw = String(payload.scope ?? '');
    const allowed = new Set(
      Array.isArray((payload as unknown as { scope?: string[] }).scope)
        ? ((payload as unknown as { scope: string[] }).scope ?? [])
        : raw.split(',').map((item) => item.trim()).filter(Boolean),
    );
    const scopes = VOICE_SCOPES.filter((key) => allowed.has(key));
    saveSettings({ voiceScopes: scopes });
    appendEvent('settings', `Sesli komut izinleri: ${scopes.join(', ') || 'yok'}.`);
    return { ok: true, message: 'Sesli komut izinleri kaydedildi.' };
  }

  if (action === 'settings_test_connection') {
    const profile = getLocalState().profile;
    if (!profile.ismart) return { ok: false, error: 'Önce iSmart hesabını bağlayın.' };
    const password = (await import('./store')).getLocalSecret('ismart_password');
    try {
      const probe = await probeIsmart({
        username: profile.ismart.username,
        password,
        region: profile.ismart.region,
        usernameIsEmail: profile.ismart.usernameIsEmail,
        phoneCountryCode: profile.ismart.phoneCountryCode,
      });
      return {
        ok: true,
        message: `Bağlantı başarılı — ${probe.vehicles.length} araç — ${probe.latencyMs} ms`,
      };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : describeError(error) };
    }
  }

  if (action === 'settings_sync_vehicles') {
    try {
      const vehicles = await refreshIsmartVehicles();
      await pollLocalNow();
      return { ok: true, message: `${vehicles.length} araç senkronize edildi.` };
    } catch (error) {
      return { ok: false, error: describeError(error) };
    }
  }

  if (action === 'settings_prune') {
    const cutoff = Date.now() - Math.max(1, getSettings().retentionDays) * 86_400_000;
    const { getAllSamples, replaceVinSamples } = await import('./store');
    const state = getLocalState();
    let removed = 0;
    for (const vehicle of state.vehicles) {
      const samples = getAllSamples().filter(
        (sample) => sample.vin === vehicle.vin && sample.ts >= cutoff,
      );
      const before = getAllSamples().filter((sample) => sample.vin === vehicle.vin).length;
      removed += before - samples.length;
      replaceVinSamples(vehicle.vin, samples);
    }
    appendEvent('prune', `${removed} eski ölçüm silindi.`);
    return { ok: true, message: `${removed} eski ölçüm silindi.` };
  }

  if (action === 'settings_change_email' || action === 'settings_change_password') {
    return {
      ok: false,
      error: 'MG Takip hesabı işlemleri için sunucu bağlantısı gerekli.',
    };
  }

  if (
    action === 'automation_create' ||
    action === 'automation_update' ||
    action === 'automation_toggle' ||
    action === 'automation_delete' ||
    action === 'quick_save' ||
    action === 'quick_clear'
  ) {
    return handleLocalScheduleAction(action, payload);
  }

  return { ok: false, error: 'Bilinmeyen işlem.' };
}

function handleLocalScheduleAction(action: string, payload: Payload): MobileActionResult {
  const state = getLocalState();
  const vin = String(payload.vin ?? '');

  if (action === 'automation_toggle') {
    const id = Number(payload.id);
    const enabled = boolValue(payload, 'enabled');
    const rules = state.automations.map((rule) =>
      rule.id === id ? { ...rule, enabled } : rule,
    );
    saveAutomations(rules);
    return { ok: true, message: 'Otomasyon güncellendi.' };
  }

  if (action === 'automation_delete') {
    const id = Number(payload.id);
    saveAutomations(state.automations.filter((rule) => rule.id !== id));
    appendEvent('automation', 'Otomasyon silindi.', vin);
    return { ok: true, message: 'Otomasyon silindi.' };
  }

  if (action === 'quick_clear') {
    clearQuickAction('local', vin);
    appendEvent('quick_action', 'Panel kısayolu kaldırıldı.', vin);
    return { ok: true, message: 'Panel kısayolu kaldırıldı.' };
  }

  const vehicle = visibleVehicleFor(vin);
  if (!vehicle) return { ok: false, error: 'Araç bulunamadı.' };
  let parsed: { actions?: unknown; conditions?: unknown };
  try {
    parsed = JSON.parse(String(payload.payload ?? '{}')) as typeof parsed;
  } catch {
    return { ok: false, error: 'Otomasyon verisi okunamadı.' };
  }
  const rawActions = Array.isArray(parsed.actions) ? parsed.actions : [];
  if (rawActions.length === 0 || rawActions.length > 12) {
    return { ok: false, error: 'En az bir aksiyon ekleyin.' };
  }
  const actions = sanitizeActions(rawActions, climateRangeFor(vehicle));
  if (actions.length === 0) return { ok: false, error: 'Geçerli bir aksiyon yok.' };

  if (action === 'quick_save') {
    const name = String(payload.name ?? '').trim().slice(0, 40) || 'Kısayol';
    setQuickAction('local', vin, { name, actions });
    appendEvent(
      'quick_action',
      `Panel kısayolu güncellendi: ${name} → ${actions
        .map((item) => ACTION_LABELS[item.type])
        .join(', ')}.`,
      vin,
    );
    return { ok: true, message: 'Panel kısayolu kaydedildi.' };
  }

  const time = String(payload.time ?? '');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return { ok: false, error: 'Saati SS:DD olarak girin.' };
  }
  const days = parseDays(payload);
  if (days.length === 0) return { ok: false, error: 'En az bir gün seçin.' };
  const conditions = parseConditions(
    Array.isArray(parsed.conditions) ? parsed.conditions : [],
  );
  const name = String(payload.name ?? '').trim().slice(0, 80) || null;
  const enabled = boolValue(payload, 'enabled');

  if (action === 'automation_create') {
    const id = state.nextAutomationId;
    setNextAutomationId(id + 1);
    const rule: Automation = {
      id,
      userId: state.profile.userId ?? 'local',
      vin,
      name,
      kind: actions[0]?.type ?? 'custom',
      time,
      days,
      actions,
      conditions,
      enabled,
      lastFiredKey: null,
      createdAt: Date.now(),
    };
    saveAutomations([...state.automations, rule]);
    appendEvent(
      'automation',
      `Yeni otomasyon: ${name ?? 'isimsiz'} → ${actions
        .map((item) => ACTION_LABELS[item.type])
        .join(', ')}.`,
      vin,
    );
    return { ok: true, message: 'Otomasyon eklendi.' };
  }

  if (action === 'automation_update') {
    const id = Number(payload.id);
    if (!Number.isFinite(id)) return { ok: false, error: 'Otomasyon bulunamadı.' };
    const rules = state.automations.map((rule) =>
      rule.id === id
        ? {
            ...rule,
            name,
            kind: actions[0]?.type ?? 'custom',
            time,
            days,
            actions,
            conditions,
            enabled,
            lastFiredKey: null,
          }
        : rule,
    );
    saveAutomations(rules);
    appendEvent(
      'automation',
      `Otomasyon güncellendi: ${name ?? 'isimsiz'} → ${actions
        .map((item) => ACTION_LABELS[item.type])
        .join(', ')}.`,
      vin,
    );
    return { ok: true, message: 'Otomasyon güncellendi.' };
  }

  return { ok: false, error: 'Bilinmeyen işlem.' };
}

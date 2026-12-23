import { decryptResponseBody, sha1Hex, sha256Hex, signRequest, type HeaderMap } from './crypto';
type ApiLogEntry = Record<string, unknown>;

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Browser/Node ortak base64; mobil WebView'de Buffer bulunmaz. */
function bytesToBase64(bytes: number[]): string {
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] & 0xff;
    const second = index + 1 < bytes.length ? bytes[index + 1] & 0xff : null;
    const third = index + 2 < bytes.length ? bytes[index + 2] & 0xff : null;
    output += BASE64_ALPHABET[first >> 2];
    output += BASE64_ALPHABET[((first & 0x03) << 4) | ((second ?? 0) >> 4)];
    output += second === null ? '=' : BASE64_ALPHABET[((second & 0x0f) << 2) | ((third ?? 0) >> 6)];
    output += third === null ? '=' : BASE64_ALPHABET[third & 0x3f];
  }
  return output;
}

/** Cadence and limit for following SAIC's event-id command result. */
export const EVENT_ID_RESULT_POLL_MS = 1_000;
export const EVENT_ID_RESULT_TIMEOUT_MS = 30_000;

export interface SaicConfig {
  username: string;
  password: string;
  usernameIsEmail: boolean;
  phoneCountryCode?: string | null;
  baseUri: string;
  regionCode: string;
  tenantId: string;
}

export interface VinInfo {
  vin: string;
  brandName?: string | null;
  modelName?: string | null;
  modelYear?: string | null;
  colorName?: string | null;
  series?: string | null;
  name?: string | null;
  /** false = owned by the signed-in main account, true = shared secondary account. */
  isSubaccount?: boolean | null;
  subAccountList?: unknown[] | null;
  vehicleModelConfiguration?: { itemCode?: string; itemName?: string; itemValue?: string }[] | null;
  modelConfigurationJsonStr?: string | null;
}

export interface BasicStatus {
  batteryVoltage?: number | null;
  bonnetStatus?: number | null;
  bootStatus?: number | null;
  driverDoor?: number | null;
  passengerDoor?: number | null;
  rearLeftDoor?: number | null;
  rearRightDoor?: number | null;
  driverWindow?: number | null;
  passengerWindow?: number | null;
  rearLeftWindow?: number | null;
  rearRightWindow?: number | null;
  sunroofStatus?: number | null;
  engineStatus?: number | null;
  powerMode?: number | null;
  lockStatus?: number | null;
  mileage?: number | null;
  extendedData1?: number | null;
  extendedData2?: number | null;
  fuelLevelPrc?: number | null;
  fuelRange?: number | null;
  fuelRangeElec?: number | null;
  vehElecRngDsp?: number | null;
  exteriorTemperature?: number | null;
  interiorTemperature?: number | null;
  frontLeftTyrePressure?: number | null;
  frontRightTyrePressure?: number | null;
  rearLeftTyrePressure?: number | null;
  rearRightTyrePressure?: number | null;
  remoteClimateStatus?: number | null;
  frontLeftSeatHeatLevel?: number | null;
  frontRightSeatHeatLevel?: number | null;
  steeringHeatLevel?: number | null;
  handBrake?: number | null;
  /** Trip the car is currently on; changes when it powers up again. */
  currentJourneyId?: number | null;
  /** Distance of the current journey, 0.1 km steps. */
  currentJourneyDistance?: number | null;
  canBusActive?: number | null;
}

export interface StatusResp {
  basicVehicleStatus?: BasicStatus | null;
  statusTime?: number | null;
  gpsPosition?: {
    wayPoint?: {
      position?: { latitude?: number | null; longitude?: number | null } | null;
      /** GPS speed in 0.1 km/h steps. */
      speed?: number | null;
    } | null;
  } | null;
}

export interface ChargeMgmt {
  bmsPackSOCDsp?: number | null;
  bmsPackVol?: number | null;
  bmsPackCrnt?: number | null;
  onBdChrgrAltrCrntInptVol?: number | null;
  onBdChrgrAltrCrntInptCrnt?: number | null;
  bmsChrgOtptCrntReq?: number | null;
  bmsAltngChrgCrntDspCmd?: number | null;
  bmsPTCHeatReqDspCmd?: number | null;
  bmsPTCHeatResp?: number | null;
  bmsChrgSts?: number | null;
  bmsEstdElecRng?: number | null;
  bmsOnBdChrgTrgtSOCDspCmd?: number | null;
  chrgngRmnngTime?: number | null;
  imcuVehElecRng?: number | null;
}

export interface RvsCharge {
  chargingDuration?: number | null;
  mileage?: number | null;
  chargingGunState?: number | null;
  mileageSinceLastCharge?: number | null;
  powerUsageSinceLastCharge?: number | null;
  fuelRangeElec?: number | null;
  totalBatteryCapacity?: number | null;
}

export interface ChargingResp {
  chrgMgmtData?: ChargeMgmt | null;
  rvsChargeStatus?: RvsCharge | null;
}

export interface AlarmSwitch {
  alarmType?: number | null;
  functionSwitch?: number | null;
  alarmSwitch?: number | null;
}

export interface AlarmSwitchResp {
  alarmSwitchList?: AlarmSwitch[] | null;
}

/** One parameter of an rvc control command; values are raw bytes. */
export interface ControlParam {
  id: number;
  bytes: number[];
}

export interface ControlResult {
  rvcReqSts?: string | number | null;
  rvcReqType?: string | number | null;
  failureType?: number | null;
  [key: string]: unknown;
}

export interface AlarmMessage {
  messageId?: string | number | null;
  messageType?: string | null;
  title?: string | null;
  content?: string | null;
  createTime?: number | null;
  vin?: string | null;
  readStatus?: number | null;
}

export interface AlarmPage {
  messages?: AlarmMessage[] | null;
  alarmNumber?: number | null;
}

export class SaicError extends Error {
  constructor(
    message: string,
    readonly code: number | null = null,
    readonly unreachable = false,
  ) {
    super(message);
  }
}

export class SaicAuthError extends SaicError {}
export class SaicUnreachableError extends SaicError {}
export class SaicRejectedError extends SaicError {}
/** The command reached SAIC but the car never reported a result in time. */
export class SaicUnconfirmedError extends SaicError {}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function encode(params: Record<string, string | number | undefined | null>): string {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&');
}

function pick(headers: Headers, name: string): string | null {
  return headers.get(name) ?? headers.get(name.toLowerCase());
}

export class SaicClient {
  /**
   * Read side: list, status, cached status, charging, messages, all GETs.
   * Write side: `sendControl`, `controlCharging` and `setTargetSoc` post to the
   * same SAIC endpoints the iSmart app uses. The app still only sends them
   * when the user enabled "Yazma izni" and pressed a button.
   */
  private token: string;
  onToken: ((token: string, expiresInSeconds: number) => void) | null = null;
  /** Admin-only request log; set by `clientForAccount` for admin accounts. */
  onApiLog: ((entry: ApiLogEntry) => void) | null = null;
  /** Server-side Telegram warning hook; Android leaves this unset. */
  onRateLimit: ((detail: string) => void) | null = null;
  /** Called once the first command request was accepted and result polling starts. */
  onEventIdWait: (() => void) | null = null;
  /** Lets the command worker abort the event-id wait when superseded. */
  controlVerificationAbort: (() => boolean) | null = null;
  private eventIdResultConfirmed = false;
  private eventIdBasicStatus: BasicStatus | null = null;

  /** True when the last command result came from the event-id response. */
  consumeEventIdResultConfirmed(): boolean {
    const confirmed = this.eventIdResultConfirmed;
    this.eventIdResultConfirmed = false;
    return confirmed;
  }

  /** Control state returned alongside the event-id command result, if any. */
  consumeEventIdBasicStatus(): BasicStatus | null {
    const status = this.eventIdBasicStatus;
    this.eventIdBasicStatus = null;
    return status;
  }

  constructor(
    private readonly config: SaicConfig,
    token = '',
  ) {
    this.token = token;
  }

  get hasToken(): boolean {
    return this.token.length > 0;
  }

  async login(): Promise<void> {
    const deviceId = `simulator${'*'.repeat(45)}${Math.floor(Date.now() / 1000)}`;
    const form: Record<string, string> = {
      grant_type: 'password',
      username: this.config.username,
      password: sha1Hex(this.config.password),
      scope: 'all',
      deviceId: `${deviceId}###com.saicmotor.europecar`,
      deviceType: '0',
      language: 'EN',
    };
    if (this.config.usernameIsEmail) {
      form.loginType = '2';
      form.username = this.config.username.trim();
    } else if (this.config.phoneCountryCode) {
      form.loginType = '1';
      // iSmart expects bare digits for the number (no spaces, dashes or trunk 0)
      // and the dialling code separately, e.g. username=5321234567, countryCode=+90.
      form.username = this.config.username.replace(/\D/g, '').replace(/^0+/, '');
      const code = this.config.phoneCountryCode.replace(/[^\d+]/g, '');
      form.countryCode = code.startsWith('+') ? code : `+${code}`;
      if (form.username.length < 7) {
        throw new SaicError('Telefon numarası çok kısa. Ülke kodunu ayrı, numarayı baştaki 0 olmadan gir.');
      }
    } else {
      throw new SaicError('Telefon numarası için ülke kodu gerekli.');
    }

    const result = await this.request('POST', '/oauth/token', {
      body: encode(form),
      contentType: 'application/x-www-form-urlencoded',
      auth: false,
      extraHeaders: { Authorization: 'Basic c3dvcmQ6c3dvcmRfc2VjcmV0' },
      tag: 'auth:login',
    });
    const token = result.json?.data?.access_token as string | undefined;
    const expiresIn = Number(result.json?.data?.expires_in ?? 0);
    if (!token) {
      const serverMessage = String(result.json?.message ?? 'erişim anahtarı alınamadı');
      throw new SaicAuthError(`Giriş reddedildi: ${serverMessage}`, result.json?.code ?? null);
    }
    this.token = token;
    this.onToken?.(token, expiresIn);
  }

  async listVehicles(): Promise<VinInfo[]> {
    const data = await this.get<{ vinList?: VinInfo[] }>('/vehicle/list', undefined, 'vehicles');
    return data.vinList ?? [];
  }

  async getStatus(vin: string, options: { cached?: boolean; attempts?: number } = {}): Promise<StatusResp> {
    const params = { vin: sha256Hex(vin), vehStatusReqType: 2 };
    const tag = options.cached ? 'status:cache' : 'status:live';
    const data = options.cached
      ? await this.get<StatusResp>('/vehicle/status/cache', params, tag)
      : await this.getWithEventId<StatusResp>('/vehicle/status', params, options.attempts, tag);
    return data ?? {};
  }

  async getCharging(vin: string, attempts = 5): Promise<ChargingResp> {
    const data = await this.getWithEventId<ChargingResp>(
      '/vehicle/charging/mgmtData',
      { vin: sha256Hex(vin) },
      attempts,
      'charging:read',
    );
    return data ?? {};
  }

  /**
   * Message queue groups SAIC exposes (same three the reference client uses).
   * `ALARM` carries vehicle events, `COMMAND` our command history, `NEWS` the
   * announcements.
   */
  async getMessages(
    group: 'ALARM' | 'COMMAND' | 'NEWS',
    pageSize = 10,
  ): Promise<AlarmMessage[]> {
    const data = await this.get<AlarmPage>(
      '/message/list',
      {
        pageNum: 1,
        pageSize,
        messageGroup: group,
      },
      group === 'ALARM' ? 'alarms' : `messages:${group.toLowerCase()}`,
    );
    return data.messages ?? [];
  }

  async getAlarms(pageSize = 10): Promise<AlarmMessage[]> {
    return this.getMessages('ALARM', pageSize);
  }

  /** Marks one alarm/message as read so it stops showing as unread. */
  async markMessageRead(messageId: string | number): Promise<void> {
    await this.request('PUT', '/message/status', {
      body: JSON.stringify({ actionType: 'READ', messageId }),
      tag: 'message:read',
    });
  }

  /**
   * Sends one `/vehicle/control` command (lock, climate, windows, find car…).
   * `rvcReqType` and the parameter ids come from the SAIC app protocol; see
   * `lib/saic/commands.ts` for the ready-made commands.
   */
  async sendControl(
    vin: string,
    rvcReqType: string,
    params: ControlParam[] | null,
    attempts = 3,
  ): Promise<ControlResult> {
    const body = JSON.stringify({
      rvcParams: params
        ? params.map((param) => ({
            paramId: param.id,
            paramValue: bytesToBase64(param.bytes),
          }))
        : null,
      rvcReqType,
      vin: sha256Hex(vin),
    });
    return this.postJsonWithEventId<ControlResult>(
      '/vehicle/control',
      body,
      3000,
      attempts,
      `control:${rvcReqType}`,
    );
  }

  async controlCharging(vin: string, stop: boolean, attempts = 3): Promise<ControlResult> {
    const body = JSON.stringify({
      chrgCtrlReq: stop ? 2 : 1,
      tboxV2XReq: 0,
      tboxEleccLckCtrlReq: 0,
      vin: sha256Hex(vin),
    });
    return this.postJsonWithEventId<ControlResult>(
      '/vehicle/charging/control',
      body,
      3000,
      attempts,
      stop ? 'charging:stop' : 'charging:start',
    );
  }

  /** `code` is the SAIC target SOC code: 1=40%, 2=50% … 7=100%. */
  async setTargetSoc(vin: string, code: number, attempts = 3): Promise<ControlResult> {
    const body = JSON.stringify({
      onBdChrgTrgtSOCReq: code,
      altngChrgCrntReq: 0,
      tboxV2XSpSOCReq: 0,
      vin: sha256Hex(vin),
    });
    return this.postJsonWithEventId<ControlResult>(
      '/vehicle/charging/setting',
      body,
      3000,
      attempts,
      'charging:target_soc',
    );
  }

  /** `code` is the SAIC current limit code: 1=6 A, 2=8 A, 3=16 A, 4=max. */
  async setChargeCurrent(vin: string, code: number, attempts = 3): Promise<ControlResult> {
    const body = JSON.stringify({
      onBdChrgTrgtSOCReq: 0,
      altngChrgCrntReq: code,
      tboxV2XSpSOCReq: 0,
      vin: sha256Hex(vin),
    });
    return this.postJsonWithEventId<ControlResult>(
      '/vehicle/charging/setting',
      body,
      3000,
      attempts,
      'charging:current',
    );
  }

  /** Battery pre-heating (PTC) via the charging endpoint. */
  async controlBatteryHeating(vin: string, enable: boolean, attempts = 3): Promise<ControlResult> {
    const body = JSON.stringify({
      ptcHeatReq: enable ? 1 : 2,
      vin: sha256Hex(vin),
    });
    return this.postJsonWithEventId<ControlResult>(
      '/vehicle/charging/ptcHeat',
      body,
      3000,
      attempts,
      enable ? 'battery_heat:on' : 'battery_heat:off',
    );
  }

  /** Car-side daily charging reservation (start/end HH:MM, or disabled). */
  async setScheduledCharging(
    vin: string,
    options: { enabled: boolean; start: string; end: string },
    attempts = 3,
  ): Promise<ControlResult> {
    const [startHour, startMinute] = options.start.split(':').map(Number);
    const [endHour, endMinute] = options.end.split(':').map(Number);
    const body = JSON.stringify({
      rsvanStHour: Number.isFinite(startHour) ? startHour : 0,
      rsvanStMintue: Number.isFinite(startMinute) ? startMinute : 0,
      rsvanSpHour: Number.isFinite(endHour) ? endHour : 0,
      rsvanSpMintue: Number.isFinite(endMinute) ? endMinute : 0,
      tboxAdpPubChrgSttnReq: 1,
      tboxReserCtrlReq: options.enabled ? 1 : 2,
      vin: sha256Hex(vin),
    });
    return this.postJsonWithEventId<ControlResult>(
      '/vehicle/charging/reservation',
      body,
      3000,
      attempts,
      options.enabled ? 'schedule:charge' : 'schedule:charge_off',
    );
  }

  /** Car-side one-shot battery heating schedule. */
  async setScheduledBatteryHeat(
    vin: string,
    options: { enabled: boolean; start: string },
    attempts = 3,
  ): Promise<ControlResult> {
    let startTime = 0;
    if (options.enabled) {
      const [hour, minute] = options.start.split(':').map(Number);
      const date = new Date();
      date.setHours(Number.isFinite(hour) ? hour : 7, Number.isFinite(minute) ? minute : 0, 0, 0);
      if (date.getTime() < Date.now()) date.setDate(date.getDate() + 1);
      startTime = date.getTime();
    }
    const body = JSON.stringify({
      startTime,
      status: options.enabled ? 1 : 0,
      vin: sha256Hex(vin),
    });
    return this.postJsonWithEventId<ControlResult>(
      '/charging/batteryHeating',
      body,
      3000,
      attempts,
      options.enabled ? 'schedule:battery_heat' : 'schedule:battery_heat_off',
      true,
    );
  }

  /** Notification switches stored by SAIC (vehicle fault, geofence, start…). */
  async getAlarmSwitches(vin: string): Promise<AlarmSwitch[]> {
    const data = await this.get<AlarmSwitchResp>(
      '/vehicle/alarmSwitch',
      { vin: sha256Hex(vin) },
      'alarm:read',
    );
    return data.alarmSwitchList ?? [];
  }

  /** Turns one SAIC notification switch on or off (PUT, code 0, no data). */
  async setAlarmSwitch(
    vin: string,
    alarmType: number,
    enabled: boolean,
    attempts = 6,
  ): Promise<void> {
    const body = JSON.stringify({
      alarmSwitchList: [
        {
          alarmType,
          alarmSwitch: enabled ? 1 : 0,
          functionSwitch: enabled ? 1 : 0,
        },
      ],
      vin: sha256Hex(vin),
    });
    await this.putJsonWithEventId(
      '/vehicle/alarmSwitch',
      body,
      1500,
      attempts,
      enabled ? 'alarm:on' : 'alarm:off',
    );
  }

  private async postJsonWithEventId<T>(
    path: string,
    body: string,
    _delayMs: number,
    _attempts = 6,
    tag: string | null = null,
    allowNoData = false,
  ): Promise<T> {
    this.eventIdResultConfirmed = false;
    this.eventIdBasicStatus = null;
    const result = await this.request('POST', path, { body, eventId: '0', tag });
    const json = result.json ?? {};
    if (json.code === 401 || json.code === 403) {
      throw new SaicAuthError(String(json.message ?? 'Oturum sona erdi.'), json.code);
    }

    // Follow the event-id result like the reference iSmart client, then fall
    // back to status verification on timeout.
    if (json.code === 0 && (json.data !== undefined || allowNoData)) {
      this.eventIdResultConfirmed = true;
      this.rememberEventIdStatus(json.data);
      return (json.data ?? {}) as T;
    }
    const firstEventId = result.headers['event-id'];
    if (!firstEventId) {
      if (json.code === 0) {
        return (json.data ?? {}) as T;
      }
      throw this.errorFor(json);
    }

    let eventId = firstEventId;
    let lastCode: number | null = typeof json.code === 'number' ? json.code : null;
    let lastMessage = String(json.message ?? '');
    const deadline = Date.now() + EVENT_ID_RESULT_TIMEOUT_MS;
    this.onEventIdWait?.();

    while (Date.now() < deadline) {
      if (this.controlVerificationAbort?.()) {
        throw new SaicUnconfirmedError('Daha yeni bir komutla değiştirildi.', lastCode ?? 4);
      }
      await sleep(EVENT_ID_RESULT_POLL_MS);
      if (Date.now() >= deadline) break;
      if (this.controlVerificationAbort?.()) {
        throw new SaicUnconfirmedError('Daha yeni bir komutla değiştirildi.', lastCode ?? 4);
      }

      let polled: { json: any; headers: HeaderMap };
      try {
        polled = await this.request('POST', path, { body, eventId, tag });
      } catch (error) {
        if (error instanceof SaicAuthError) throw error;
        if (
          error instanceof SaicError &&
          (error.code === 429 || /too frequent|frequency/i.test(error.message))
        ) {
          throw error;
        }
        continue;
      }

      const pollJson = polled.json ?? {};
      lastCode = typeof pollJson.code === 'number' ? pollJson.code : null;
      lastMessage = String(pollJson.message ?? '');
      if (pollJson.code === 401 || pollJson.code === 403) {
        throw new SaicAuthError(lastMessage || 'Oturum sona erdi.', pollJson.code);
      }
      if (pollJson.code === 429 || /too frequent|frequency/i.test(lastMessage)) {
        throw this.errorFor(pollJson);
      }
      if (pollJson.code === 2 || pollJson.code === 3 || pollJson.code === 7) {
        throw this.errorFor(pollJson);
      }
      if (pollJson.code === 0 && pollJson.data !== undefined) {
        this.eventIdResultConfirmed = true;
        this.rememberEventIdStatus(pollJson.data);
        return pollJson.data as T;
      }
      if (pollJson.code === 0 && allowNoData) {
        this.eventIdResultConfirmed = true;
        return {} as T;
      }
      const nextEventId = polled.headers['event-id'];
      if (nextEventId) eventId = nextEventId;
    }

    throw new SaicUnconfirmedError(
      lastCode && lastMessage
        ? lastMessage
        : 'Komut SAIC tarafından kabul edildi; araç sonucu 30 saniye içinde bildirmedi.',
      lastCode,
    );
  }

  private rememberEventIdStatus(data: unknown): void {
    const basic = (data as { basicVehicleStatus?: BasicStatus } | null)?.basicVehicleStatus;
    if (basic && typeof basic === 'object') {
      this.eventIdBasicStatus = basic;
    }
  }

  private async putJsonWithEventId(
    path: string,
    body: string,
    delayMs: number,
    attempts = 6,
    tag: string | null = null,
  ): Promise<void> {
    const deadline = Date.now() + 15_000;
    const maxAttempts = Math.min(
      6,
      Math.max(attempts, Math.ceil(15_000 / Math.max(1_000, delayMs))),
    );
    let eventId: string | null = '0';
    let lastJson: any = null;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const result = await this.request('PUT', path, { body, eventId, tag });
      const json = result.json ?? {};
      lastJson = json;

      if (json.code === 0) return;
      if (json.code === 401 || json.code === 403) {
        throw new SaicAuthError(String(json.message ?? 'Oturum sona erdi.'), json.code);
      }

      const nextEventId = result.headers['event-id'];
      if (eventId === '0') {
        if (nextEventId && json.data === undefined) {
          eventId = nextEventId;
          await sleep(delayMs);
          continue;
        }
        throw this.errorFor(json);
      }

      if (nextEventId) eventId = nextEventId;
      if (Date.now() + delayMs >= deadline) break;
      await sleep(delayMs);
    }

    throw new SaicUnreachableError(
      String(lastJson?.message ?? 'SAIC bildirim ayarına yanıt vermedi.'),
      typeof lastJson?.code === 'number' ? lastJson.code : 4,
      true,
    );
  }

  private async get<T>(
    path: string,
    params?: Record<string, string | number>,
    tag: string | null = null,
  ): Promise<T> {
    const query = params ? `?${encode(params)}` : '';
    const result = await this.request('GET', `${path}${query}`, { tag });
    return this.unwrap<T>(result);
  }

  private async getWithEventId<T>(
    path: string,
    params: Record<string, string | number>,
    attempts = 6,
    tag: string | null = null,
  ): Promise<T> {
    let eventId: string | null = null;
    for (let attempt = 0; attempt < Math.max(1, attempts); attempt += 1) {
      const result = await this.request('GET', `${path}?${encode(params)}`, { eventId, tag });
      const json = result.json ?? {};
      if (json.code === 0 && json.data !== undefined) return json.data as T;
      if (json.code === 401 || json.code === 403) {
        throw new SaicAuthError(String(json.message ?? 'Oturum sona erdi.'), json.code);
      }
      const nextEventId = result.headers['event-id'];
      if (nextEventId && json.data === undefined) {
        eventId = nextEventId;
        await sleep(3000);
        continue;
      }
      throw this.errorFor(json);
    }
    throw new SaicUnreachableError('Araç zamanında yanıt vermedi.', 4, true);
  }

  private unwrap<T>(result: { json: any; headers: HeaderMap }): T {
    const json = result.json ?? {};
    if (json.code === 401 || json.code === 403) {
      throw new SaicAuthError(String(json.message ?? 'Oturum sona erdi.'), json.code);
    }
    if (json.code !== 0) throw this.errorFor(json);
    return (json.data ?? {}) as T;
  }

  private errorFor(json: any): SaicError {
    const code = typeof json?.code === 'number' ? json.code : null;
    const message = String(json?.message ?? 'Bilinmeyen SAIC hatası');
    if (code === 4) return new SaicUnreachableError(message, code, true);
    if (code === 8) return new SaicRejectedError(message, code);
    return new SaicError(message, code);
  }

  private async request(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    options: {
      body?: string;
      contentType?: string;
      auth?: boolean;
      eventId?: string | null;
      extraHeaders?: Record<string, string>;
      tag?: string | null;
    } = {},
  ): Promise<{ json: any; headers: HeaderMap }> {
    const startedAt = Date.now();
    const tag = options.tag ?? null;
    const isAuth = path === '/oauth/token';
    let status: number | null = null;
    let responseCode: number | null = null;
    let rawBytes = 0;
    let requestLog: unknown = null;
    let responseLog: unknown = null;

    if (options.body && !isAuth) {
      try {
        requestLog = JSON.parse(options.body);
      } catch {
        requestLog = options.body;
      }
    }

    const writeLog = (error: string | null) => {
      if (!this.onApiLog) return;
      try {
        this.onApiLog({
          method,
          path,
          status,
          code: responseCode,
          ms: Date.now() - startedAt,
          bytes: rawBytes,
          tag,
          error,
          requestBody: requestLog,
          responseBody: responseLog,
        });
      } catch {
        // An admin log must never break the request.
      }
    };

    try {
      const fullUrl = `${this.config.baseUri}${path.replace(/^\//, '')}`;
      const signed = signRequest({
        url: fullUrl,
        baseUri: this.config.baseUri,
        region: this.config.regionCode,
        tenantId: this.config.tenantId,
        token: options.auth === false ? '' : this.token,
        body: options.body,
        contentType: options.contentType,
      });

      const headers: HeaderMap = { ...signed.headers, ...(options.extraHeaders ?? {}) };
      if (options.eventId) headers['event-id'] = options.eventId;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);
      let response: Response;
      try {
        response = await fetch(fullUrl, {
          method,
          headers,
          body: method === 'GET' ? undefined : signed.body,
          signal: controller.signal,
        });
      } catch (error) {
        clearTimeout(timeout);
        const reason = error instanceof Error && error.name === 'AbortError' ? 'zaman aşımı' : 'ağ hatası';
        throw new SaicError(`SAIC sunucusuna ulaşılamadı (${reason}).`, null);
      }
      clearTimeout(timeout);

      status = response.status;
      const rawBody = await response.text();
      rawBytes = rawBody.length;
      const headerMap: HeaderMap = {
        'app-send-date': pick(response.headers, 'app-send-date') ?? '',
        'original-content-type': pick(response.headers, 'original-content-type') ?? '',
        'event-id': pick(response.headers, 'event-id') ?? '',
      };
      const plain = decryptResponseBody(rawBody, headerMap);
      if (!isAuth) responseLog = plain;
      let json: any = null;
      try {
        json = plain.trim().length > 0 ? JSON.parse(plain) : {};
      } catch {
        throw new SaicError(
          `SAIC beklenmeyen bir yanıt döndürdü (HTTP ${response.status}).`,
          response.status,
        );
      }
      if (!isAuth) responseLog = json;
      responseCode = typeof json?.code === 'number' ? json.code : null;

      // iSmart throttles noisy callers; tell the admin before accounts lock.
      // A code-8 physical-key lockout is a vehicle command restriction, not
      // this kind of request-rate warning.
      const responseMessage = String(json?.message ?? '');
      if (
        response.status === 429 ||
        json?.code === 429 ||
        (/too frequent|frequency/i.test(responseMessage) &&
          !/physical key|fiziksel anahtar|restart the vehicle/i.test(responseMessage))
      ) {
        this.onRateLimit?.(
          `HTTP ${response.status} · kod ${json?.code ?? '-'} · ${String(json?.message ?? '').slice(0, 160)}`,
        );
      }

      if (
        response.status === 401 ||
        response.status === 403 ||
        json?.code === 401 ||
        json?.code === 403
      ) {
        throw new SaicAuthError(String(json?.message ?? 'Oturum sona erdi.'), 401);
      }
      writeLog(null);
      return { json, headers: headerMap };
    } catch (error) {
      if (error instanceof SaicError && typeof error.code === 'number') {
        responseCode = error.code;
      }
      writeLog(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }
}

function friendlySaicMessage(message: string): string {
  if (/physical key|fiziksel anahtar|restart the vehicle/i.test(message)) {
    return 'Çok sık işlem yapıldı. Lütfen aracı fiziksel anahtarla yeniden başlatın, aracı kilitleyin, motoru kapatın ve ardından tekrar deneyin.';
  }
  if (/hazard|flasher|dörtlü|dortlu/i.test(message)) {
    return 'Dörtlü flaşörler açıkken komut gönderilemiyor; dörtlüleri kapatıp tekrar deneyin.';
  }
  if (/powered on/i.test(message)) return 'Araç çalışıyor; kapatıp tekrar deneyin.';
  if (/authorization.*revoked/i.test(message)) {
    return 'Bu araç için iSmart kullanım yetkiniz iptal edilmiş.';
  }
  if (/too frequent|frequency/i.test(message)) {
    return 'Çok sık istek gönderildi; biraz bekleyip tekrar deneyin.';
  }
  if (/not locked/i.test(message)) return 'Araç kilitli değil; kilitleyip tekrar deneyin.';
  if (/remote control instruction failed/i.test(message)) {
    return 'Araç komuta yanıt vermedi; tekrar deneyin.';
  }
  if (/not ready|timeout|timed out/i.test(message)) {
    return 'Araç komuta zamanında yanıt vermedi.';
  }
  return message;
}

function withCode(message: string, code: number | null): string {
  return code === null ? message : `${message} (kod ${code})`;
}

export function describeError(error: unknown): string {
  if (error instanceof SaicAuthError) {
    return withCode(error.message || 'iSmart oturumu sona erdi.', error.code);
  }
  if (error instanceof SaicUnconfirmedError) {
    return withCode(error.message, error.code);
  }
  if (error instanceof SaicUnreachableError) {
    return withCode(
      friendlySaicMessage(error.message || 'Araç komuta yanıt vermedi.'),
      error.code ?? 4,
    );
  }
  if (error instanceof SaicError) {
    if (error.code === 6) return 'SAIC servisi şu anda bakımda. (kod 6)';
    return withCode(friendlySaicMessage(error.message), error.code);
  }
  if (error instanceof Error) return error.message;
  return 'Bilinmeyen hata.';
}

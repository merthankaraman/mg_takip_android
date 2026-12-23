import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CommandButton } from '@/components/CommandButton';
import { IntervalSelect } from '@/components/IntervalSelect';
import { BackgroundStatus } from './BackgroundStatus';
import { fileToVehicleImageDataUrl } from './local/vehicle-image';
import { accountStatusSummary } from '@/lib/account-status';
import type { MobileActionResult, MobileSettingsData } from '@/lib/mobile-types';
import type { BillingMember } from './local/admin-types';
import { ColorWheelPicker } from './ColorWheelPicker';
import { MembershipPanel } from './MembershipPanel';

const IDLE_PRESETS = [30, 60, 120, 180, 360, 720, 1440];
const ACTIVE_PRESETS = [5, 10, 15, 30, 45, 60, 120, 240];
const HOLIDAY_PRESETS = [60, 120, 360, 720, 1440, 2880];
const CACHE_PRESETS = [2, 5, 10, 15, 30];

const VOICE_SCOPES = [
  { key: 'climate_on', label: 'Klimayı aç' },
  { key: 'climate_off', label: 'Klimayı kapat' },
  { key: 'defrost', label: 'Ön cam buz çöz' },
  { key: 'heated_seats', label: 'Koltuk ısıtma' },
  { key: 'charge_start', label: 'Şarjı başlat' },
  { key: 'charge_stop', label: 'Şarjı durdur' },
  { key: 'target_soc', label: 'Hedef şarj' },
  { key: 'charge_current', label: 'Şarj akımı' },
  { key: 'battery_heat_on', label: 'Pil ısıtmayı aç' },
  { key: 'battery_heat_off', label: 'Pil ısıtmayı kapat' },
  { key: 'quick', label: 'Kısayolu çalıştır' },
  { key: 'lock', label: 'Kilitle', sensitive: true },
  { key: 'unlock', label: 'Kilit aç', sensitive: true },
  { key: 'tailgate', label: 'Bagajı aç', sensitive: true },
  { key: 'find_car', label: 'Korna + far', sensitive: true },
] as const;

type SettingsPage =
  | 'home'
  | 'account'
  | 'permissions'
  | 'data'
  | 'vehicle'
  | 'integrations'
  | 'feedback';

const SETTINGS_PAGES: SettingsPage[] = [
  'home',
  'account',
  'permissions',
  'data',
  'vehicle',
  'integrations',
  'feedback',
];

const PAGE_TITLES: Record<SettingsPage, string> = {
  home: 'Ayarlar',
  account: 'Hesap',
  permissions: 'Komut izinleri',
  data: 'Veri toplama',
  vehicle: 'Araç ve görünüm',
  integrations: 'Entegrasyonlar',
  feedback: 'İstek / geri bildirim',
};

function pageFromUrl(): SettingsPage {
  const tab = new URLSearchParams(window.location.search).get('tab');
  if (!tab) return 'home';
  if (SETTINGS_PAGES.includes(tab as SettingsPage)) return tab as SettingsPage;
  window.history.replaceState({}, '', '/settings');
  return 'home';
}

function clock(ts?: number | null): string {
  if (!ts) return '-';
  return new Date(ts).toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function bytesLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function intervalLabel(value: number, off?: boolean): string {
  return off ? 'Kapalı' : `${value} dk`;
}

function BackIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m14.5 5-7 7 7 7" />
    </svg>
  );
}

function SettingsNavRow({
  title,
  summary,
  onClick,
}: {
  title: string;
  summary: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="settings-nav-row" onClick={onClick}>
      <span className="settings-nav-text">
        <span className="settings-nav-title">{title}</span>
        <span className="settings-nav-sub">{summary}</span>
      </span>
    </button>
  );
}

export function MobileSettings({
  data,
  savedAt,
  offline,
  token,
  userId,
  membershipDetails,
  anonymousDemo = false,
  onAction,
  onLogout,
  onClearCache,
}: {
  data: MobileSettingsData;
  savedAt: number | null;
  offline: boolean;
  token: string;
  userId: string;
  membershipDetails: BillingMember | null;
  anonymousDemo?: boolean;
  onAction: (action: string, formData: FormData) => Promise<MobileActionResult>;
  onLogout: () => void;
  onClearCache: () => void;
}) {
  const [page, setPage] = useState<SettingsPage>(() => {
    const initial = pageFromUrl();
    if (anonymousDemo && initial === 'account') {
      window.history.replaceState({}, '', '/settings');
      return 'home';
    }
    return initial;
  });
  const [message, setMessage] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [feedbackApiLog, setFeedbackApiLog] = useState(false);
  const [feedbackSamples, setFeedbackSamples] = useState(false);
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [imageBusy, setImageBusy] = useState<string | null>(null);
  const localOnly = Boolean(data.localOnly) && !anonymousDemo;

  useEffect(() => {
    const onPop = () => {
      const next = pageFromUrl();
      setPage(anonymousDemo && next === 'account' ? 'home' : next);
      window.scrollTo(0, 0);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [anonymousDemo]);

  const navigate = (next: SettingsPage) => {
    if (anonymousDemo && next === 'account') return;
    if (next === page) return;
    const url = next === 'home' ? '/settings' : `/settings?tab=${next}`;
    window.history.pushState({ mgtSettingsHub: true }, '', url);
    setPage(next);
    window.scrollTo(0, 0);
  };

  const goBack = () => {
    if (window.history.state?.mgtSettingsHub) {
      window.history.back();
      return;
    }
    window.history.replaceState({}, '', '/settings');
    setPage('home');
    window.scrollTo(0, 0);
  };

  const run = async (action: string, formData: FormData) => {
    setMessage(null);
    try {
      const result = await onAction(action, formData);
      if (result.message) setMessage({ tone: 'success', text: result.message });
    } catch (error) {
      setMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : 'İşlem yapılamadı.',
      });
    }
  };

  const formAction = (action: string) => async (formData: FormData) => {
    await run(action, formData);
  };

  const submitVehicleImage = async (vin: string, file: File) => {
    setImageBusy(vin);
    setMessage(null);
    try {
      const image = await fileToVehicleImageDataUrl(file);
      const formData = new FormData();
      formData.set('vin', vin);
      formData.set('image', image);
      await run('settings_set_vehicle_image', formData);
    } catch (error) {
      setMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Görsel yüklenemedi.',
      });
    } finally {
      setImageBusy(null);
    }
  };

  const removeVehicleImage = async (vin: string) => {
    setImageBusy(vin);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.set('vin', vin);
      await run('settings_remove_vehicle_image', formData);
    } finally {
      setImageBusy(null);
    }
  };

  const submitFeedback = async () => {
    const text = feedbackMessage.trim();
    if (text.length < 5) {
      setMessage({ tone: 'error', text: 'Mesaj en az 5 karakter olmalı.' });
      return;
    }
    setFeedbackBusy(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.set('message', feedbackMessage);
      if (feedbackApiLog) formData.set('includeApiLog', '1');
      if (feedbackSamples) formData.set('includeSamples', '1');
      await onAction('feedback', formData);
      setFeedbackMessage('');
      setFeedbackApiLog(false);
      setFeedbackSamples(false);
      setMessage({ tone: 'success', text: 'İsteğiniz gönderildi. Teşekkürler.' });
    } catch (error) {
      setMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : 'İstek gönderilemedi.',
      });
    } finally {
      setFeedbackBusy(false);
    }
  };

  const accountStatus = accountStatusSummary({
    isAdmin: data.isAdmin,
    publicDemo: data.publicDemo,
    membership: data.membership,
    knownRealVehicleCount: data.realVehicleCount,
  });
  const membershipDisplay = data.demo
    ? { tone: 'neutral' as const, badge: 'DEMO', text: 'Demo modunda paket gerekmez' }
    : accountStatus;

  const modeSummary = data.demo
    ? 'Demo modu'
    : data.mode === 'server'
      ? 'Sunucu bağlantılı'
      : data.account
        ? `Telefon-yerel · iSmart ${
            data.account.status === 'ok'
              ? 'bağlı'
              : data.account.status === 'auth_failed'
                ? 'giriş gerekli'
                : 'durum bilinmiyor'
          }`
        : 'Telefon-yerel';
  const pollSummary = `Park ${intervalLabel(data.idleMin, data.idleOff)} · Şarj ${intervalLabel(data.chargingMin, data.chargingOff)}`;
  const permissionSummary = `Yazma ${data.allowWrite ? 'açık' : 'kapalı'} · Kilit açma ${data.allowSensitive ? 'açık' : 'kapalı'}`;
  const vehicleSummary =
    data.vehicles.length > 0
      ? `${data.vehicles.length} araç · Basınç: ${data.pressureUnit}`
      : `Basınç birimi: ${data.pressureUnit}`;
  const integrationSummary = `ABRP ${data.abrpEnabled ? 'açık' : 'kapalı'} · Sesli komut ${data.voiceToken ? 'açık' : 'kapalı'}`;
  const canPinWidget = Boolean(window.Capacitor?.Plugins?.MgtWidget?.requestPin);

  return (
    <div className="tv">
      <div className="tv-shell tv-settings">
        <header className="tv-head tv-head-center">
          {page === 'home' ? (
            <Link className="tv-icon-btn" href="/" aria-label="Panele dön">
              <BackIcon />
            </Link>
          ) : (
            <button
              type="button"
              className="tv-icon-btn"
              onClick={goBack}
              aria-label="Ayarlara dön"
              title="Ayarlara dön"
            >
              <BackIcon />
            </button>
          )}
          <div className="tv-title tv-title-center">{PAGE_TITLES[page]}</div>
          <span className="tv-head-spacer" />
        </header>

        {message ? (
          <div
            className={`alert ${message.tone === 'error' ? 'error' : message.tone === 'success' ? 'success' : ''}`}
            style={{ marginBottom: 10 }}
          >
            {message.text}
          </div>
        ) : null}

        {page === 'home' ? (
          <>
            {!anonymousDemo ? (
              <section className="card" style={{ marginTop: 8 }}>
                <SettingsNavRow
                  title="Hesap"
                  summary={
                    data.demo || localOnly
                      ? modeSummary
                      : `${modeSummary} · ${membershipDisplay.badge}`
                  }
                  onClick={() => navigate('account')}
                />
              </section>
            ) : null}

            <div className="section-title">İzinler</div>
            <section className="card">
              <SettingsNavRow
                title="Komut izinleri"
                summary={permissionSummary}
                onClick={() => navigate('permissions')}
              />
            </section>

            <div className="section-title">Veri ve araç</div>
            <section className="card">
              <SettingsNavRow
                title="Veri toplama ve depolama"
                summary={pollSummary}
                onClick={() => navigate('data')}
              />
              <SettingsNavRow
                title="Araç ve görünüm"
                summary={`Araç rengi · ${vehicleSummary}`}
                onClick={() => navigate('vehicle')}
              />
            </section>

            <div className="section-title">Entegrasyonlar</div>
            <section className="card">
              <SettingsNavRow
                title="Bağlantılar ve sesli komut"
                summary={integrationSummary}
                onClick={() => navigate('integrations')}
              />
            </section>

            {!localOnly ? (
              <>
                <div className="section-title">Destek</div>
                <section className="card">
                  <SettingsNavRow
                    title="İstek / geri bildirim"
                    summary="Öneri, sorun veya talep gönder"
                    onClick={() => navigate('feedback')}
                  />
                </section>
              </>
            ) : null}

            <div className="settings-action-list">
              <Link className="settings-action-row" href="/privacy">
                Gizlilik Politikası
              </Link>
              {!anonymousDemo && !localOnly ? (
                <Link className="settings-action-row danger" href="/account/delete">
                  Hesabımı sil
                </Link>
              ) : null}
              <button type="button" className="settings-action-row danger" onClick={onLogout}>
                Çıkış yap
              </button>
            </div>
          </>
        ) : null}

        {page === 'account' ? (
          <>
            {!localOnly ? (
              <div className="settings-action-list" style={{ marginTop: 8, borderTop: 0 }}>
                <Link className="settings-nav-row" href="/setup">
                  <span className="settings-nav-text">
                    <span className="settings-nav-title">Kullanım modu</span>
                    <span className="settings-nav-sub">{modeSummary}</span>
                  </span>
                </Link>
              </div>
            ) : null}

            {localOnly ? (
              <>
                <div className="section-title">Hesap</div>
                <section className="card">
                  <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                    Yerel moddasınız. MG Takip hesabı kullanılmıyor; iSmart verileri ve
                    ayarlarınız yalnızca bu telefonda saklanır. Sunucuya bağlanmak isterseniz
                    çıkış yapıp giriş ekranından MG Takip hesabınızla giriş yapabilirsiniz.
                    Çıkış yapmak bu telefondaki yerel verileri siler.
                  </div>
                </section>
              </>
            ) : (
              <>
            <div className="section-title">Hesap bilgileri</div>
            <section className="card">
              <div className="kv">
                <span>E-posta</span>
                <span>{data.email}</span>
              </div>
              <div className="kv">
                <span>Rol</span>
                <span className={`badge ${data.isAdmin ? 'ok' : ''}`}>
                  {data.isAdmin ? 'YÖNETİCİ' : 'KULLANICI'}
                </span>
              </div>
              <div className="kv">
                <span>Kayıt</span>
                <span>{clock(data.createdAt)}</span>
              </div>
              <div className="kv">
                <span>Son giriş</span>
                <span>{clock(data.lastLoginAt)}</span>
              </div>
              <div className="kv kv-membership">
                <span>Üyelik durumu</span>
                <div className="membership-status">
                  <b
                    className={`badge ${membershipDisplay.tone === 'neutral' ? '' : membershipDisplay.tone}`}
                  >
                    {membershipDisplay.badge}
                  </b>
                  <span>{membershipDisplay.text}</span>
                </div>
              </div>
            </section>

            <div className="section-title">Üyelik ve ödeme</div>
            <MembershipPanel token={token} userId={userId} membership={membershipDetails} />

            <div className="section-title">Güvenlik</div>
            <section className="card">
              <div className="write-access-title" style={{ marginBottom: 10 }}>
                Şifre
              </div>
              <form className="form-stack" action={formAction('settings_change_password')}>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="m-current">Mevcut şifre</label>
                    <input
                      id="m-current"
                      name="current"
                      type="password"
                      autoComplete="current-password"
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="m-next">Yeni şifre</label>
                    <input
                      id="m-next"
                      name="next"
                      type="password"
                      autoComplete="new-password"
                      minLength={10}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="m-confirm">Yeni şifre (tekrar)</label>
                    <input
                      id="m-confirm"
                      name="confirm"
                      type="password"
                      autoComplete="new-password"
                      required
                    />
                  </div>
                </div>
                <div className="row">
                  <CommandButton className="btn secondary small" pendingLabel="Kaydediliyor…">
                    Şifreyi değiştir
                  </CommandButton>
                </div>
              </form>
            </section>
            {!data.readOnly ? (
              <section className="card" style={{ marginTop: 16 }}>
                <div className="write-access-title" style={{ marginBottom: 10 }}>
                  E-posta adresi
                </div>
                <div className="muted" style={{ marginBottom: 10 }}>
                  Giriş adresinizi değiştirebilirsiniz; değişiklik hemen uygulanır.
                </div>
                <form
                  key={data.email}
                  className="email-form"
                  action={formAction('settings_change_email')}
                >
                  <input
                    type="email"
                    name="email"
                    defaultValue={data.email}
                    aria-label="E-posta adresi"
                    autoComplete="email"
                    required
                  />
                  <CommandButton
                    className="btn secondary small"
                    pendingLabel="Kaydediliyor…"
                    confirm="E-posta adresiniz değişecek ve bundan sonra bu adresle giriş yapacaksınız. Emin misiniz?"
                  >
                    E-postayı değiştir
                  </CommandButton>
                </form>
              </section>
            ) : null}

            {data.isAdmin ? (
              <div className="settings-action-list">
                <Link className="settings-action-row" href="/admin">
                  Yönetim paneli
                </Link>
              </div>
            ) : null}
              </>
            )}
          </>
        ) : null}

        {page === 'permissions' ? (
          <>
            <div className="section-title">Yazma izni</div>
            <section className="card">
              <div className="write-access">
                <div className="write-access-copy">
                  <div className="write-access-title">
                    Yazma izni {data.allowWrite ? 'açık' : 'kapalı'}
                  </div>
                  <p className="muted">
                    Kapalıyken uygulama yalnızca okur; klima, şarj, koltuk ve kilit komutları
                    gönderilmez.
                  </p>
                </div>
                <form action={formAction('settings_set_write')}>
                  <input type="hidden" name="enabled" value={data.allowWrite ? '0' : '1'} />
                  <CommandButton
                    className={`btn ${data.allowWrite ? 'secondary' : ''} small`}
                    pendingLabel="Kaydediliyor…"
                  >
                    {data.allowWrite ? 'İzni kaldır' : 'Yazma iznini aç'}
                  </CommandButton>
                </form>
              </div>
            </section>
            <div className="section-title">Kilit açma / korna izni</div>
            <section className="card">
              <div className="write-access">
                <div className="write-access-copy">
                  <div className="write-access-title">
                    Kilit açma / korna izni {data.allowSensitive ? 'açık' : 'kapalı'}
                  </div>
                  <p className="muted">
                    Yalnızca kilit açma, bagaj kilidini açma ve korna + far komutları içindir.
                    Yazma izni kapalıyken etkisizdir.
                  </p>
                  <div className="write-access-warn">
                    Dikkat: Bu izin aracın kilidini ve bagajını açma komutlarına izin verir.
                  </div>
                </div>
                <form action={formAction('settings_set_sensitive')}>
                  <input type="hidden" name="enabled" value={data.allowSensitive ? '0' : '1'} />
                  <CommandButton
                    className={`btn ${data.allowSensitive ? 'secondary' : ''} small`}
                    pendingLabel="Kaydediliyor…"
                  >
                    {data.allowSensitive ? 'İzni kaldır' : 'Kilidi açma iznini aç'}
                  </CommandButton>
                </form>
              </div>
            </section>
          </>
        ) : null}

        {page === 'data' ? (
          <>
            <div className="section-title">Veri toplama durumu</div>
            <section className="card">
              <div className="settings-split">
                <div>
                  <div className="write-access-title">
                    Veri toplama {data.dataPaused ? 'durdu' : 'açık'}
                  </div>
                  <p
                    className="muted"
                    style={{ margin: '3px 0 0', fontSize: 12.5, lineHeight: 1.5 }}
                  >
                    Durdurulduğunda iSmart’a hiçbir istek gitmez. Kayıtlı veriler korunur.
                  </p>
                </div>
                <form action={formAction('settings_set_paused')}>
                  <input type="hidden" name="paused" value={data.dataPaused ? '0' : '1'} />
                  <CommandButton
                    className={`btn ${data.dataPaused ? '' : 'secondary'} small`}
                    pendingLabel="Kaydediliyor…"
                  >
                    {data.dataPaused ? 'Veriyi başlat' : 'Veriyi durdur'}
                  </CommandButton>
                </form>
              </div>
            </section>

            <BackgroundStatus />

            <div className="section-title">Veri çekme sıklığı</div>
            <section className="card">
              <form
                key={`${data.idleMin}-${data.chargingMin}-${data.poweredMin}-${data.holidayMin}-${data.retentionDays}-${data.cacheWatchMin}-${data.quietEnabled}`}
                className="form-stack"
                action={formAction('settings_polling')}
              >
                <div className="muted" style={{ fontSize: 12.5 }}>
                  Canlı okumalar en sık 5 dakikada bir, önbellek takibi en sık 2 dakikada bir
                  yapılabilir.
                </div>
                <div className="form-grid">
                  <IntervalSelect
                    name="idleMode"
                    label="Park halinde"
                    hint="Araç park halindeyken kaç dakikada bir okunur."
                    tone="idle"
                    current={data.idleMin}
                    off={data.idleOff}
                    presets={IDLE_PRESETS}
                  />
                  <IntervalSelect
                    name="chargingMode"
                    label="Şarj olurken"
                    hint="Şarj sürerken daha sık okunur."
                    tone="charging"
                    current={data.chargingMin}
                    off={data.chargingOff}
                    presets={ACTIVE_PRESETS}
                  />
                  <IntervalSelect
                    name="poweredMode"
                    label="Çalışırken"
                    hint="Kontak açıkken ölçüm sıklığı."
                    tone="powered"
                    current={data.poweredMin}
                    off={data.poweredOff}
                    presets={ACTIVE_PRESETS}
                  />
                  <IntervalSelect
                    name="holidayMode"
                    label="Tatil aralığı"
                    hint="Tatil modu açıkken park aralığı yerine bu süre kullanılır."
                    tone="holiday"
                    current={data.holidayMin}
                    presets={HOLIDAY_PRESETS}
                    allowOff={false}
                    max={2880}
                    min={15}
                  />
                  <IntervalSelect
                    name="cacheWatchMode"
                    label="Önbellek takibi"
                    hint="Araç uyurken önbellek kaç dakikada bir kontrol edilir."
                    tone="cache"
                    current={Math.max(2, data.cacheWatchMin || 2)}
                    off={data.cacheWatchMin === 0}
                    presets={CACHE_PRESETS}
                    max={60}
                    min={2}
                  />
                  <div className="poll-mode retention">
                    <label className="poll-mode-title" htmlFor="m-retention">
                      Saklama süresi
                    </label>
                    <div className="poll-mode-hint">Ölçümlerin kaç gün saklanacağı.</div>
                    <input
                      id="m-retention"
                      name="retentionDays"
                      type="number"
                      min={30}
                      max={3650}
                      defaultValue={data.retentionDays}
                    />
                  </div>
                </div>

                <div className="poll-toggle-row">
                  <label className="row" style={{ fontSize: 13, color: 'var(--text-dim)' }}>
                    <input type="checkbox" name="holiday" defaultChecked={data.holiday} />
                    Tatil modunu etkinleştir
                  </label>
                </div>

                <div className="poll-mode quiet">
                  <div className="poll-mode-title">Sessiz saatler</div>
                  <div className="poll-mode-hint">
                    Sessiz saatlerde araç kapalıysa otomatik canlı ölçüm yapılmaz.
                  </div>
                  <label className="row" style={{ fontSize: 13, color: 'var(--text-dim)' }}>
                    <input
                      type="checkbox"
                      name="quietEnabled"
                      defaultChecked={data.quietEnabled}
                    />
                    Sessiz saatleri etkinleştir
                  </label>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="m-quietStart">Başlangıç</label>
                      <input
                        id="m-quietStart"
                        name="quietStart"
                        defaultValue={data.quietStart}
                        placeholder="22:00"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="m-quietEnd">Bitiş</label>
                      <input
                        id="m-quietEnd"
                        name="quietEnd"
                        defaultValue={data.quietEnd}
                        placeholder="07:00"
                      />
                    </div>
                  </div>
                </div>

                <div className="form-save">
                  <CommandButton className="btn save-btn" pendingLabel="Kaydediliyor…">
                    Veri çekme sıklığını kaydet
                  </CommandButton>
                </div>
              </form>
            </section>

            {!data.isAdmin ? (
              <>
                <div className="section-title">Yönetici izlemesi</div>
                <section className="card">
                  <form className="form-stack" action={formAction('settings_set_share')}>
                    <label className="row" style={{ fontSize: 13, color: 'var(--text-dim)' }}>
                      <input
                        type="checkbox"
                        name="shareWithAdmin"
                        defaultChecked={data.shareWithAdmin}
                      />
                      Yöneticiler verilerimi görebilsin
                    </label>
                    <div className="muted">
                      Açıkken yöneticiler aracınızın verilerini salt okunur olarak izleyebilir ve
                      API günlüğünüzü görebilir. İstediğiniz an kapatabilirsiniz.
                    </div>
                    <div className="row">
                      <CommandButton className="btn small" pendingLabel="Kaydediliyor…">
                        Kaydet
                      </CommandButton>
                    </div>
                  </form>
                </section>
              </>
            ) : null}

            <div className="section-title">Depolama ve yerel veriler</div>
            <section className="card">
              <div className="kv">
                <span>Ölçüm sayısı</span>
                <span>{data.storage.samples}</span>
              </div>
              <div className="kv">
                <span>Tahmini alan</span>
                <span>{bytesLabel(data.storage.bytes)}</span>
              </div>
              <div className="kv">
                <span>En eski ölçüm</span>
                <span>{data.storage.oldest ? clock(data.storage.oldest) : '—'}</span>
              </div>
              <div className="kv">
                <span>Son 30 gün API</span>
                <span>
                  {data.usage.requests} istek · {bytesLabel(data.usage.bytes)} · {data.usage.errors}{' '}
                  hata
                </span>
              </div>
              <div className="row" style={{ marginTop: 12, gap: 8, flexWrap: 'wrap' }}>
                <form action={formAction('settings_prune')}>
                  <CommandButton className="btn ghost small" pendingLabel="Siliniyor…">
                    Saklama süresinden eskileri sil
                  </CommandButton>
                </form>
                <form action={formAction('settings_set_save_locations')}>
                  <input
                    type="hidden"
                    name="enabled"
                    value={data.saveLocations ? '0' : '1'}
                  />
                  <CommandButton className="btn ghost small" pendingLabel="Kaydediliyor…">
                    {data.saveLocations ? 'Konum kaydını kapat' : 'Konum kaydını aç'}
                  </CommandButton>
                </form>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => {
                    onClearCache();
                    setMessage({ tone: 'info', text: 'Yerel veri önbelleği temizlendi.' });
                  }}
                >
                  Yerel önbelleği temizle
                </button>
              </div>
            </section>
          </>
        ) : null}

        {page === 'vehicle' ? (
          <>
            <div className="section-title">Birimler</div>
            <section className="card">
              <div className="chips">
                {(['bar', 'psi', 'kPa'] as const).map((unit) => (
                  <form key={unit} action={formAction('settings_set_pressure')}>
                    <input type="hidden" name="unit" value={unit} />
                    <button
                      className={`chip ${data.pressureUnit === unit ? 'active' : ''}`}
                      type="submit"
                    >
                      {unit}
                    </button>
                  </form>
                ))}
              </div>
            </section>

            {data.vehicles.length > 0 ? (
              <>
                <div className="section-title">Araç rengi</div>
                <section className="card">
                  <div className="form-stack">
                    {data.vehicles.map((vehicle) => {
                      const selectedColor = vehicle.colorOverride?.toLowerCase() ?? null;
                      const currentLabel = selectedColor
                        ? 'Manuel seçim'
                        : vehicle.colour
                          ? `${vehicle.colour} (otomatik)`
                          : 'Otomatik';
                      return (
                        <div key={vehicle.vin} className="vehicle-color-block">
                          <div className="vehicle-color-head">
                            <div>
                              <div className="write-access-title">{vehicle.title}</div>
                              <div className="vehicle-color-current">
                                <span
                                  className="vehicle-color-dot"
                                  style={{ background: vehicle.colorHex ?? '#9aa7b4' }}
                                  aria-hidden
                                />
                                <span>{currentLabel}</span>
                              </div>
                            </div>
                            {selectedColor ? (
                              <span className="badge ok">MANUEL</span>
                            ) : (
                              <span className="badge">OTOMATİK</span>
                            )}
                          </div>
                          <ColorWheelPicker
                            vin={vehicle.vin}
                            autoColour={vehicle.colour ?? null}
                            colourHex={vehicle.colorHex ?? '#9aa7b4'}
                            manualHex={selectedColor}
                            action={formAction('settings_set_vehicle_color')}
                          />
                        </div>
                      );
                    })}
                  </div>
                </section>

                <div className="section-title">Araç görseli</div>
                <section className="card">
                  <div className="form-stack">
                    <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                      Ana ekranda ve ana ekran widget'ında gösterilir. Yatay araç fotoğrafı en iyi
                      sonucu verir; görsel bu telefonda saklanır. Şeffaf arka planlı PNG/WebP
                      görseller desteklenir.
                    </div>
                    {data.vehicles.map((vehicle) => (
                      <div key={vehicle.vin} className="vehicle-image-row">
                        <div className="vehicle-color-head">
                          <div className="write-access-title">{vehicle.title}</div>
                          {vehicle.customImage ? (
                            <span className="badge ok">ÖZEL GÖRSEL</span>
                          ) : (
                            <span className="badge">VARSAYILAN</span>
                          )}
                        </div>
                        {vehicle.customImage ? (
                          <img
                            className="vehicle-image-preview"
                            src={vehicle.customImage}
                            alt={`${vehicle.title} özel görseli`}
                          />
                        ) : (
                          <div className="vehicle-image-placeholder">
                            Varsayılan MG4 görseli kullanılıyor.
                          </div>
                        )}
                        <div className="vehicle-image-actions">
                          <label
                            className="btn secondary small"
                            style={{
                              cursor: imageBusy === null ? 'pointer' : 'wait',
                              opacity: imageBusy === null ? 1 : 0.6,
                            }}
                          >
                            {imageBusy === vehicle.vin
                              ? 'Yükleniyor…'
                              : vehicle.customImage
                                ? 'Görseli değiştir'
                                : 'Fotoğraf seç'}
                            <input
                              type="file"
                              accept="image/*"
                              disabled={imageBusy !== null}
                              style={{ display: 'none' }}
                              onChange={(event) => {
                                const input = event.currentTarget;
                                const file = input.files?.[0] ?? null;
                                input.value = '';
                                if (file) void submitVehicleImage(vehicle.vin, file);
                              }}
                            />
                          </label>
                          {vehicle.customImage ? (
                            <button
                              className="btn ghost small"
                              type="button"
                              disabled={imageBusy !== null}
                              onClick={() => void removeVehicleImage(vehicle.vin)}
                            >
                              Varsayılanı kullan
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            ) : null}
          </>
        ) : null}

        {page === 'integrations' ? (
          <>
            {anonymousDemo ? (
              <div className="alert" style={{ marginTop: 10 }}>
                Hesapsız demoda ABRP ve sesli komut bağlantıları yalnızca görüntülenir. Kaydetmek
                veya kullanmak için giriş yapın ya da hesap oluşturun.
              </div>
            ) : null}
            <fieldset
              disabled={anonymousDemo}
              className="readonly-fieldset"
              style={{ opacity: anonymousDemo ? 0.55 : 1 }}
            >
            <div className="section-title">ABRP bağlantısı</div>
            <section className="card">
              <form
                key={`${data.abrpEnabled}-${data.abrpToken}`}
                className="form-stack"
                action={formAction('settings_abrp')}
              >
                <div className="row between" style={{ alignItems: 'center', gap: 10 }}>
                  <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                    A Better Route Planner’a canlı telemetri gönderir. Token: ABRP uygulaması →
                    Live Data. API key: Iternio’dan telemetry anahtarı.
                  </div>
                  <span className={`badge ${data.abrpEnabled ? 'ok' : ''}`}>
                    {data.abrpEnabled ? 'AÇIK' : 'KAPALI'}
                  </span>
                </div>
                <label className="row" style={{ fontSize: 13, color: 'var(--text-dim)' }}>
                  <input
                    type="checkbox"
                    name="enabled"
                    value="1"
                    defaultChecked={data.abrpEnabled}
                  />
                  ABRP’ye gönder
                </label>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="m-abrpToken">ABRP token</label>
                    <input
                      id="m-abrpToken"
                      name="token"
                      type="password"
                      defaultValue={data.abrpToken}
                      placeholder="ABRP Live Data token"
                      autoComplete="off"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="m-abrpApiKey">API key</label>
                    <input
                      id="m-abrpApiKey"
                      name="apiKey"
                      type="password"
                      defaultValue={data.abrpApiKey}
                      placeholder="Iternio telemetry API key"
                      autoComplete="off"
                    />
                  </div>
                </div>
                <div className="row between" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {data.abrpLastError
                      ? `Son hata: ${data.abrpLastError}`
                      : data.abrpLastAt
                        ? `Son gönderim: ${clock(data.abrpLastAt)}`
                        : 'Henüz gönderim yok.'}
                  </span>
                  <CommandButton className="btn small" pendingLabel="Kaydediliyor…">
                    Kaydet
                  </CommandButton>
                </div>
              </form>
            </section>

            <div className="section-title">Siri / sesli komut</div>
            <section className="card">
              <div className="row between" style={{ alignItems: 'center', gap: 10 }}>
                <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                  Kestirmeler veya IFTTT bu adrese istek atarak klimayı/şarjı çalıştırabilir.
                  Anahtar yalnızca bu hesap için geçerlidir.
                </div>
                <span className={`badge ${data.voiceToken ? 'ok' : ''}`}>
                  {data.voiceToken ? 'AÇIK' : 'KAPALI'}
                </span>
              </div>
              {data.voiceToken ? (
                <div className="voice-token" style={{ marginTop: 10 }}>
                  <code>{data.voiceToken}</code>
                </div>
              ) : null}
              <div className="row" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
                <form action={formAction('settings_voice_generate')}>
                  <CommandButton className="btn small" pendingLabel="Oluşturuluyor…">
                    {data.voiceToken ? 'Yeni anahtar' : 'Anahtar oluştur'}
                  </CommandButton>
                </form>
                {data.voiceToken ? (
                  <form action={formAction('settings_voice_revoke')}>
                    <CommandButton className="btn ghost small" pendingLabel="İptal ediliyor…">
                      İptal
                    </CommandButton>
                  </form>
                ) : null}
              </div>
              {data.voiceToken ? (
                <form
                  className="voice-scopes"
                  style={{ marginTop: 12 }}
                  action={formAction('settings_voice_scopes')}
                >
                  <div className="write-access-title">Sesli komut izinleri</div>
                  <div className="voice-scope-grid">
                    {VOICE_SCOPES.filter(
                      (scope) => !('sensitive' in scope) || data.allowSensitive,
                    ).map((scope) => (
                      <label key={scope.key} className="row">
                        <input
                          type="checkbox"
                          name="scope"
                          value={scope.key}
                          defaultChecked={data.voiceScopes.includes(scope.key)}
                        />
                        {scope.label}
                      </label>
                    ))}
                  </div>
                  <div
                    className="row"
                    style={{ gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}
                  >
                    <CommandButton className="btn small" pendingLabel="Kaydediliyor…">
                      İzinleri kaydet
                    </CommandButton>
                  </div>
                </form>
              ) : null}
            </section>
            </fieldset>

            {canPinWidget ? (
              <>
                <div className="section-title">Ana ekran widget’ı</div>
                <section className="card">
                  <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                    Araç durumu ve kilit, klima, şarj gibi hızlı kontroller için Tesla tarzı
                    widget. Birden fazla aracınız varsa widget, uygulamada seçtiğiniz aracı
                    gösterir; diğer araca geçmek için uygulamada aracı seçmeniz yeterlidir.
                  </div>
                  <div className="row" style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="btn small"
                      onClick={async () => {
                        setMessage(null);
                        try {
                          await window.Capacitor?.Plugins?.MgtWidget?.requestPin?.();
                          setMessage({
                            tone: 'info',
                            text: 'Ana ekran widget’ı ekleme isteği gönderildi.',
                          });
                        } catch (error) {
                          setMessage({
                            tone: 'error',
                            text:
                              error instanceof Error
                                ? error.message
                                : 'Widget eklenemedi. Ana ekranınıza uzun basıp widget menüsünden ekleyebilirsiniz.',
                          });
                        }
                      }}
                    >
                      Ana ekrana widget ekle
                    </button>
                  </div>
                </section>
              </>
            ) : null}
          </>
        ) : null}
        {page === 'feedback' ? (
          <>
            <div className="section-title">İstek / geri bildirim</div>
            <section className="card">
              <div className="form-stack">
                <div className="field">
                  <label htmlFor="m-feedback">Mesajınız</label>
                  <textarea
                    id="m-feedback"
                    rows={5}
                    maxLength={2000}
                    placeholder="Öneri, sorun veya istek…"
                    value={feedbackMessage}
                    onChange={(event) => setFeedbackMessage(event.target.value)}
                    disabled={feedbackBusy}
                  />
                  <div className="feedback-message-meta">
                    <span>En az 5 karakter</span>
                    <span>{feedbackMessage.length}/2000</span>
                  </div>
                </div>
                <div className="feedback-includes">
                  <button
                    type="button"
                    className={`chip ${feedbackApiLog ? 'active' : ''}`}
                    aria-pressed={feedbackApiLog}
                    onClick={() => setFeedbackApiLog((value) => !value)}
                    disabled={feedbackBusy}
                  >
                    Son 24 saatlik sunucu istek kayıtlarımı dahil et
                  </button>
                  <button
                    type="button"
                    className={`chip ${feedbackSamples ? 'active' : ''}`}
                    aria-pressed={feedbackSamples}
                    onClick={() => setFeedbackSamples((value) => !value)}
                    disabled={feedbackBusy}
                  >
                    Son 24 saatlik veri kayıtlarımı dahil et
                  </button>
                </div>
                {feedbackApiLog || feedbackSamples ? (
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    Seçilen kayıtlar yöneticiye bu istekle birlikte eklenir.
                  </div>
                ) : null}
                <div className="feedback-actions">
                  <span className="muted" style={{ fontSize: 12 }}>
                    İstekler yöneticiye iletilir.
                  </span>
                  <button
                    className="btn"
                    type="button"
                    disabled={feedbackBusy || feedbackMessage.trim().length < 5}
                    onClick={() => void submitFeedback()}
                  >
                    {feedbackBusy ? 'Gönderiliyor…' : 'Gönder'}
                  </button>
                </div>
              </div>
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}

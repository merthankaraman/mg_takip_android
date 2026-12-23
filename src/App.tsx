import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import Link from 'next/link';
import {
  TeslaApp,
  type TeslaScreenName,
} from '@/components/TeslaApp';
import type { PlayProduct } from '@/lib/play-products';
import type { MobileActionResult } from '@/lib/mobile-types';
import { MobileSchedule } from './MobileSchedule';
import { MobileSettings } from './MobileSettings';
import { SetupScreen } from './SetupScreen';
import { AdminScreen } from './AdminScreen';
import { BillingScreen } from './BillingScreen';
import { MembershipScreen } from './MembershipScreen';
import { PrivacyScreen } from './PrivacyScreen';
import { AccountDeleteScreen } from './AccountDeleteScreen';
import { DemoBanner } from './DemoBanner';
import { RegisterBriefing } from './RegisterBriefing';
import type { AdminSyncData, BillingMember } from './local/admin-types';
import {
  ApiError,
  SERVER_URL,
  callAction,
  loginApi,
  registerApi,
  verifyPlayPurchase,
} from './api';
import {
  clearLocalSamples,
  getLocalRevision,
  getLocalSecret,
  getLocalState,
  initLocalStore,
  isLocalStoreReady,
  latestSampleFor,
  resetLocalStoreState,
  saveProfile,
  setLocalSecret,
  subscribeLocalStore,
} from './local/store';
import { runLocalAction } from './local/actions';
import { setBackgroundPolling, startLocalEngine, syncNow } from './local/engine';
import { pollLocalNow } from './local/ismart';
import { cachedPlayProducts, loadPlayProducts } from './local/play-products';
import { startLocalDemo } from './local/demo';
import { rememberSelectedVehicle } from './local/repo';
import { saveServerSession, syncServerNow } from './local/server-sync';
import { runVoiceCommand } from './local/voice';
import {
  syncWidgetSnapshot,
  syncWidgetVehicleImages,
  waitForWidgetCommand,
  watchWidgetCommand,
  widgetCommandBaseline,
} from './local/widget';
import {
  buildLocalScheduleData,
  buildLocalSettingsData,
  buildLocalTeslaView,
} from './local/views';

type DataProps = Parameters<typeof TeslaApp>[0];

type Route =
  | {
      kind: 'tesla';
      screen: TeslaScreenName;
      vin?: string;
      range?: string;
      metrics?: string;
      key: string;
    }
  | { kind: 'settings'; key: string }
  | { kind: 'schedule'; vin?: string; key: string }
  | { kind: 'setup'; key: string }
  | { kind: 'admin'; key: string }
  | { kind: 'billing'; key: string }
  | { kind: 'membership'; key: string }
  | { kind: 'privacy'; key: string }
  | { kind: 'account-delete'; key: string }
  | { kind: 'other'; path: string; key: string };

function parseRoute(): Route {
  const url = new URL(window.location.href);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const vin = url.searchParams.get('vin') ?? undefined;
  const range = url.searchParams.get('range') ?? undefined;
  const metrics = url.searchParams.get('metrics') ?? undefined;
  const key = `${path}|${vin ?? ''}|${range ?? ''}|${metrics ?? ''}`;
  const make = (screen: TeslaScreenName): Route => ({
    kind: 'tesla',
    screen,
    vin,
    range,
    metrics,
    key,
  });
  if (path === '/') return make('home');
  if (path === '/kontrol') return make('control');
  if (path === '/klima') return make('climate');
  if (path === '/sarj' || path === '/charging') return make('charge');
  if (path === '/surus' || path === '/driving') return make('drive');
  if (path === '/grafik' || path === '/charts') return make('charts');
  if (path === '/settings') return { kind: 'settings', key };
  if (path === '/schedule' || path === '/automation') {
    return { kind: 'schedule', vin, key: `${path}|${vin ?? ''}` };
  }
  if (path === '/setup') return { kind: 'setup', key };
  if (path === '/admin') return { kind: 'admin', key };
  if (path === '/billing') return { kind: 'billing', key };
  if (path === '/uyelik' || path === '/frozen') return { kind: 'membership', key };
  if (path === '/privacy') return { kind: 'privacy', key };
  if (path === '/account/delete') return { kind: 'account-delete', key };
  return { kind: 'other', path, key };
}

function openExternalUrl(url: string): void {
  const plugin = window.Capacitor?.Plugins?.MgtExternal;
  if (plugin?.openUrl) {
    void plugin.openUrl({ url });
    return;
  }
  window.open(url, '_blank');
}

function useOnline() {
  const [online, setOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

function lastLocalDataStamp(): number | null {
  const state = getLocalState();
  let latest = state.profile.serverSyncedAt ?? state.profile.ismart?.lastLoginAt ?? null;
  for (const vehicle of state.vehicles) {
    const sample = latestSampleFor(vehicle.vin);
    if (sample && (latest === null || sample.ts > latest)) latest = sample.ts;
  }
  return latest;
}

function LoginScreen({
  onLoggedIn,
  onDemo,
  onLocal,
}: {
  onLoggedIn: (
    token: string,
    email: string,
    userId: string,
    isAdmin: boolean,
    frozen: boolean,
  ) => Promise<void> | void;
  onDemo: () => Promise<void> | void;
  onLocal: () => Promise<void> | void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [pendingDemo, setPendingDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);

  if (registering) {
    return (
      <RegisterScreen
        onLoggedIn={onLoggedIn}
        onBack={() => {
          setError(null);
          setRegistering(false);
        }}
      />
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await loginApi(email, password);
      await onLoggedIn(
        result.token,
        result.email,
        result.userId,
        result.isAdmin,
        result.frozen,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Giriş yapılamadı.');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-brand">MG TAKİP</div>
        <h1>Giriş</h1>
        <div className="auth-help">
          <div className="auth-help-title">👋 MG Takip hesabı</div>
          <p>
            Burada kullanacağınız kullanıcı adı ve şifre <b>MG Takip hesabınıza</b> aittir.
            iSmart hesabınızdan bağımsızdır; aynı olmak zorunda değildir. Sunucuya bağlanmak
            için giriş yapın veya kayıt olun; yalnızca bu telefonda kullanacaksanız alttaki
            yerel seçeneği kullanın.
          </p>
        </div>
        <div className="card">
          <form className="form-stack" onSubmit={submit}>
            <div className="field">
              <label htmlFor="email">E-posta</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="password">Şifre</label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>
            {error ? <div className="alert error">{error}</div> : null}
            <button className="btn" type="submit" disabled={pending}>
              {pending ? 'Giriş yapılıyor…' : 'Giriş yap'}
            </button>
            <button
              type="button"
              className="auth-switch"
              onClick={() => setRegistering(true)}
            >
              Hesabın yok mu? Kayıt ol
            </button>
          </form>
          <div className="auth-demo-form">
            <button
              className="btn secondary"
              type="button"
              disabled={pending || pendingDemo}
              onClick={async () => {
                setPendingDemo(true);
                setError(null);
                try {
                  await onDemo();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Demo açılamadı.');
                } finally {
                  setPendingDemo(false);
                }
              }}
            >
              {pendingDemo ? 'Demo hazırlanıyor…' : 'Kayıt olmadan demoyu gör'}
            </button>
          </div>
          <div
            className="auth-local-form"
            style={{
              marginTop: 16,
              borderTop: '1px solid rgba(255,255,255,0.08)',
              paddingTop: 14,
            }}
          >
            <div className="auth-help-title" style={{ marginBottom: 4 }}>
              Yerel devam edeceğim
            </div>
            <p
              className="muted"
              style={{ fontSize: 12.5, lineHeight: 1.5, marginBottom: 10 }}
            >
              MG Takip hesabı açmadan, yalnızca iSmart hesabınızla bu telefonda kullanın.
              Veriler telefonunuzda kalır; sunucuya bağlanmaz.
            </p>
            <button
              className="btn secondary"
              type="button"
              disabled={pending}
              onClick={() => void onLocal()}
            >
              Yerel devam et
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function RegisterScreen({
  onLoggedIn,
  onBack,
}: {
  onLoggedIn: (
    token: string,
    email: string,
    userId: string,
    isAdmin: boolean,
    frozen: boolean,
  ) => Promise<void> | void;
  onBack: () => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waitingEmail, setWaitingEmail] = useState<string | null>(null);
  const [briefingOpen, setBriefingOpen] = useState(true);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== confirm) {
      setError('Şifreler eşleşmiyor.');
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await registerApi(email, password, confirm);
      if (result.pending) {
        setWaitingEmail(result.email);
        return;
      }
      if (!result.token) {
        setError('Kayıt tamamlanamadı.');
        return;
      }
      await onLoggedIn(
        result.token,
        result.email,
        result.userId ?? '',
        Boolean(result.isAdmin),
        Boolean(result.frozen),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kayıt yapılamadı.');
    } finally {
      setPending(false);
    }
  };

  if (waitingEmail) {
    return (
      <div className="auth-wrap">
        <div className="auth-card">
          <div className="auth-brand">MG TAKİP</div>
          <h1>Onay bekleniyor</h1>
          <div className="card">
            <div className="form-stack">
              <div className="alert success">
                <b>{waitingEmail}</b> hesabınız oluşturuldu. Yönetici onayından sonra giriş
                yapabilirsiniz.
              </div>
              <button className="btn" type="button" onClick={onBack}>
                Giriş ekranına dön
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-brand">MG TAKİP</div>
        <h1>Kayıt</h1>
        <div className="auth-help">
          <div className="auth-help-title">👋 MG Takip hesabı</div>
          <p>
            Burada oluşturacağınız hesap <b>MG Takip sunucusuna</b> kaydedilir. iSmart
            hesabınızdan bağımsızdır; sonraki adımda verileri bu telefonda mı yoksa sunucuda mı
            tutacağınızı seçersiniz.
          </p>
        </div>
        <div className="card">
          <form className="form-stack" onSubmit={submit}>
            <div className="field">
              <label htmlFor="register-email">E-posta</label>
              <input
                id="register-email"
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="register-password">Şifre</label>
                <input
                  id="register-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={10}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <span className="hint">En az 10 karakter.</span>
              </div>
              <div className="field">
                <label htmlFor="register-confirm">Şifre (tekrar)</label>
                <input
                  id="register-confirm"
                  type="password"
                  autoComplete="new-password"
                  minLength={10}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  required
                />
              </div>
            </div>
            {error ? <div className="alert error">{error}</div> : null}
            <button className="btn" type="submit" disabled={pending}>
              {pending ? 'Kayıt yapılıyor…' : 'Kayıt ol'}
            </button>
            <button type="button" className="auth-switch" onClick={onBack} disabled={pending}>
              Zaten hesabın var mı? Giriş yap
            </button>
          </form>
        </div>
      </div>
      <RegisterBriefing open={briefingOpen} onClose={() => setBriefingOpen(false)} />
    </div>
  );
}

function FrozenScreen({
  token,
  email,
  userId,
  onLogout,
}: {
  token: string;
  email: string;
  userId: string;
  onLogout: () => void;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(
    null,
  );
  const [products, setProducts] = useState<PlayProduct[]>(() => cachedPlayProducts());
  const [productsLoaded, setProductsLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    void loadPlayProducts().then((result) => {
      if (!active) return;
      setProducts(result.products);
      setProductsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);
  const buy = async (productId: string) => {
    const plugin = window.Capacitor?.Plugins?.MgtBilling;
    if (!plugin?.purchase) {
      setMessage({ tone: 'error', text: 'Google Play ödeme bağlantısı bulunamadı.' });
      return;
    }
    setPending(productId);
    setMessage(null);
    try {
      const result = await plugin.purchase({ productId, obfuscatedAccountId: userId });
      if (!result || result.cancelled) {
        setMessage({ tone: 'info', text: 'Satın alma iptal edildi.' });
        return;
      }
      const resultResponse = await verifyPlayPurchase(token, {
        productId: result.productId || productId,
        purchaseToken: result.purchaseToken,
        orderId: result.orderId ?? null,
      });
      if (!resultResponse.ok) {
        setMessage({ tone: 'error', text: resultResponse.message || 'Ödeme doğrulanamadı.' });
        return;
      }
      setMessage({
        tone: 'success',
        text: 'Ödemeniz Google Play tarafından doğrulandı. Yönetici onayından sonra hesabınız açılacak.',
      });
    } catch (err) {
      setMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Satın alma başarısız.',
      });
    } finally {
      setPending(null);
    }
  };
  return (
    <div className="auth-wrap">
      <div className="auth-card" style={{ width: 'min(520px, 100%)' }}>
        <div className="auth-brand">MG TAKİP</div>
        <h1>Üyeliğinizin süresi doldu</h1>
        <div className="card">
          <div className="form-stack">
            <div className="alert">
              <b>{email}</b> hesabının ücretsiz deneme/üyelik süresi doldu. Hesap, yönetici
              ödemeyi onaylayıp yeniden açana kadar donuk durumda.
            </div>
            <div className="dim" style={{ fontWeight: 700 }}>
              Google Play ile paket satın al
            </div>
            <div className="muted" style={{ fontSize: 12.5 }}>
              Ödeme tek seferliktir ve doğrudan Google Play üzerinden alınır; yönetici onayından sonra hesabınız açılır.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {products.length === 0 ? (
                <div className="muted" style={{ fontSize: 12.5 }}>
                  {productsLoaded
                    ? 'Şu an etkin ödeme paketi bulunmuyor.'
                    : 'Paketler yükleniyor…'}
                </div>
              ) : (
                products.map((product) => (
                  <button
                    key={product.id}
                    className="btn secondary"
                    type="button"
                    disabled={pending !== null}
                    onClick={() => void buy(product.id)}
                  >
                    {pending === product.id
                      ? 'Google Play açılıyor…'
                      : `${product.label} · ${product.priceLabel} · ${product.periodLabel}`}
                  </button>
                ))
              )}
            </div>
            {message ? (
              <div
                className={`alert ${
                  message.tone === 'error'
                    ? 'error'
                    : message.tone === 'success'
                      ? 'success'
                      : ''
                }`}
              >
                {message.text}
              </div>
            ) : null}
            <button className="btn ghost" type="button" onClick={onLogout}>
              Çıkış yap
            </button>
            <button
              className="btn ghost danger"
              type="button"
              onClick={() => {
                window.history.pushState({}, '', '/account/delete');
                window.dispatchEvent(new PopStateEvent('popstate'));
              }}
            >
              Hesabımı sil
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function EmptyScreen({
  reason,
  onLogout,
}: {
  reason: string;
  onLogout: () => void;
}) {
  const text =
    reason === 'no-account'
      ? 'Henüz bağlı bir iSmart hesabı yok.'
      : reason === 'no-vehicle'
        ? 'Henüz bağlı bir araç yok.'
        : 'Henüz veri yok. İlk ölçüm için iSmart hesabınızı bağlayın veya biraz bekleyin.';
  return (
    <div className="auth-wrap">
      <div className="auth-card" style={{ width: 'min(460px, 100%)' }}>
        <div className="auth-brand">MG TAKİP</div>
        <h1>{text}</h1>
        <div className="card">
          <div className="form-stack">
            <div className="muted">
              Veriler cihazda saklanır; uygulama açıldığında ve ayarladığınız sıklıkta iSmart’tan
              güncellenir.
            </div>
            <button
              className="btn"
              type="button"
              onClick={() => void pollLocalNow().catch(() => null)}
            >
              Şimdi güncelle
            </button>
            <button className="btn ghost" type="button" onClick={onLogout}>
              Çıkış yap
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function OtherScreen({ path, onLogout }: { path: string; onLogout: () => void }) {
  return (
    <div className="auth-wrap">
      <div className="auth-card" style={{ width: 'min(480px, 100%)' }}>
        <Link className="auth-back" href="/">
          ← Panele dön
        </Link>
        <div className="auth-brand">MG TAKİP</div>
        <h1>Bu bölüm hazırlanıyor</h1>
        <div className="card">
          <div className="form-stack">
            <div className="muted">
              {path} ekranı bu sürümde henüz taşınmadı. Sunucu bağlantılı modda web panelini
              tarayıcıda açabilirsiniz.
            </div>
            <button
              className="btn"
              type="button"
              onClick={() => openExternalUrl(`${SERVER_URL}${path}`)}
            >
              Tarayıcıda aç
            </button>
            <Link className="btn secondary" href="/">
              Panele dön
            </Link>
            <button className="btn ghost" type="button" onClick={onLogout}>
              Çıkış yap
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function BootScreen() {
  return (
    <div className="boot-screen" role="status" aria-label="MG Takip açılıyor">
      <img className="boot-logo" src="/icon-512.png" alt="" />
    </div>
  );
}

export function App() {
  const revision = useSyncExternalStore(subscribeLocalStore, getLocalRevision, getLocalRevision);
  const [ready, setReady] = useState(() => isLocalStoreReady());
  const [route, setRoute] = useState<Route>(() => parseRoute());
  const online = useOnline();
  const state = getLocalState();
  const profile = state.profile;
  const isLocalDemo = profile.mode === 'local' && state.settings.demo;

  useEffect(() => {
    if (ready) return;
    let active = true;
    void initLocalStore().then(() => {
      if (!active) return;
      setReady(true);
      startLocalEngine();
      const profileNow = getLocalState().profile;
      const settingsNow = getLocalState().settings;
      if (
        profileNow.mode === 'local' &&
        ((profileNow.ismart &&
          !profileNow.ismart.connecting &&
          getLocalSecret('ismart_password')) ||
          settingsNow.demo)
      ) {
        void syncNow(true);
      } else if (
        profileNow.mode === 'server' &&
        profileNow.serverSyncedAt !== null &&
        getLocalSecret('account_token')
      ) {
        void syncNow(true);
      }
    });
    return () => {
      active = false;
    };
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    const hasVehicleData =
      Boolean(profile.ismart && !profile.ismart.connecting) ||
      (profile.mode === 'server' && profile.serverSyncedAt !== null);
    void setBackgroundPolling(!isLocalDemo && hasVehicleData && !profile.frozen);
  }, [
    ready,
    isLocalDemo,
    profile.ismart?.connecting,
    profile.mode,
    profile.serverSyncedAt,
    profile.frozen,
  ]);

  useEffect(() => {
    if (!ready) return;
    void syncWidgetVehicleImages();
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    if (route.kind === 'tesla' && route.vin) {
      rememberSelectedVehicle(route.vin);
    }
    syncWidgetSnapshot(route.kind === 'tesla' ? route.vin : undefined);
  }, [ready, revision, route]);

  useEffect(() => {
    const onNavigate = (event: Event) => {
      const detail = (event as CustomEvent<{ href: string; replace?: boolean; scroll?: boolean }>)
        .detail;
      if (!detail?.href) return;
      const url = new URL(detail.href, window.location.origin);
      if (url.origin !== window.location.origin) {
        openExternalUrl(url.toString());
        return;
      }
      const target = `${url.pathname}${url.search}`;
      if (detail.replace) window.history.replaceState({}, '', target);
      else window.history.pushState({}, '', target);
      if (detail.scroll !== false) {
        window.scrollTo(0, 0);
        window.requestAnimationFrame(() => window.scrollTo(0, 0));
      }
      setRoute(parseRoute());
    };
    const onPop = () => setRoute(parseRoute());
    const onRefresh = () => {
      void syncNow(true);
    };
    window.addEventListener('mgt:navigate', onNavigate);
    window.addEventListener('mgt:refresh', onRefresh);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('mgt:navigate', onNavigate);
      window.removeEventListener('mgt:refresh', onRefresh);
      window.removeEventListener('popstate', onPop);
    };
  }, []);

  const logout = () => {
    void resetLocalStoreState();
    window.history.replaceState({}, '', '/');
    setRoute(parseRoute());
  };

  const payloadFromForm = (formData: FormData): Record<string, string> => {
    const payload: Record<string, string> = {};
    formData.forEach((value, key) => {
      if (typeof value !== 'string') return;
      const existing = payload[key];
      payload[key] = existing === undefined ? value : `${existing},${value}`;
    });
    return payload;
  };

  const handleAction = async (
    actionName: string,
    formData: FormData,
  ): Promise<MobileActionResult> => {
    const current = getLocalState().profile;
    if (
      actionName === 'settings_set_vehicle_image' ||
      actionName === 'settings_remove_vehicle_image'
    ) {
      const result = await runLocalAction(actionName, payloadFromForm(formData));
      if (!result.ok) throw new ApiError(result.error ?? 'İşlem yapılamadı.', 0);
      return result;
    }
    if (
      actionName === 'settings_set_vehicle_color' &&
      (current.mode !== 'server' || current.serverSyncedAt === null)
    ) {
      const result = await runLocalAction(actionName, payloadFromForm(formData));
      if (!result.ok) throw new ApiError(result.error ?? 'İşlem yapılamadı.', 0);
      return result;
    }
    if (current.mode === 'server' && current.serverSyncedAt !== null) {
      const token = getLocalSecret('account_token');
      const result = await callAction(token, actionName, formData);
      await syncServerNow();
      return result;
    }
    if (
      actionName === 'settings_change_email' ||
      actionName === 'settings_change_password' ||
      actionName === 'account_delete' ||
      actionName === 'feedback'
    ) {
      const token = getLocalSecret('account_token');
      if (!token) {
        throw new ApiError('MG Takip hesabı işlemi için sunucu oturumu gerekli.', 401);
      }
      const result = await callAction(token, actionName, formData);
      if (result.token) {
        await setLocalSecret('account_token', result.token);
      }
      if (result.email) {
        saveProfile({ email: result.email });
      }
      return result;
    }
    const result = await runLocalAction(actionName, payloadFromForm(formData));
    if (!result.ok) throw new ApiError(result.error ?? 'İşlem yapılamadı.', 0);
    return result;
  };

  useEffect(() => {
    const navigate = (href: string) =>
      window.dispatchEvent(
        new CustomEvent('mgt:navigate', { detail: { href, scroll: true } }),
      );
    window.mgtHandleBack = () => {
      const url = new URL(window.location.href);
      const path = url.pathname.replace(/\/+$/, '') || '/';
      const vin = url.searchParams.get('vin');
      const home = vin ? `/?vin=${encodeURIComponent(vin)}` : '/';
      if (path === '/') return false;
      if (path === '/settings') {
        const tab = url.searchParams.get('tab');
        if (tab && tab !== 'home') {
          window.history.replaceState({}, '', '/settings');
          window.dispatchEvent(new PopStateEvent('popstate'));
          return true;
        }
        navigate('/');
        return true;
      }
      if (path === '/setup') {
        const stateNow = getLocalState();
        const prof = stateNow.profile;
        const isDemo = prof.mode === 'local' && stateNow.settings.demo;
        const readyNow =
          isDemo ||
          Boolean(prof.ismart && !prof.ismart.connecting) ||
          (prof.mode === 'server' && prof.serverSyncedAt !== null);
        if (!readyNow) return false;
        navigate('/settings?tab=account');
        return true;
      }
      if (path === '/privacy' || path === '/account/delete') {
        navigate('/settings');
        return true;
      }
      navigate(home);
      return true;
    };
    return () => {
      delete window.mgtHandleBack;
    };
  }, []);

  useEffect(() => {
    window.mgtWidgetCommand = async (vin, command) => {
      let baselineId = 0;
      let attempted = false;
      try {
        baselineId = widgetCommandBaseline(vin, command);
        attempted = true;
        const formData = new FormData();
        formData.set('vin', vin);
        formData.set('command', command);
        formData.set('back', '/');
        formData.set('inline', '1');
        await handleAction('command', formData);
        await waitForWidgetCommand(vin, command, baselineId);
      } catch (error) {
        console.warn('[widget]', error);
      } finally {
        try {
          await window.Capacitor?.Plugins?.MgtWidget?.clearSending?.();
        } catch {
          // Sending indicator is optional.
        }
        syncWidgetSnapshot();
        if (attempted) watchWidgetCommand(vin, command, baselineId);
      }
    };
    return () => {
      delete window.mgtWidgetCommand;
    };
    // handleAction reads the current local state at call time; one registration is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    window.mgtVoiceCommand = async (text) => {
      try {
        return await runVoiceCommand(text, handleAction);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Sesli komut çalıştırılamadı.';
        window.mgtVoiceLastResult = message;
        return message;
      }
    };
    if (window.__mgtPendingVoice) {
      const pending = window.__mgtPendingVoice;
      delete window.__mgtPendingVoice;
      void window.mgtVoiceCommand(pending);
    }
    return () => {
      delete window.mgtVoiceCommand;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchToServer = async () => {
    const token = getLocalSecret('account_token');
    if (!token) {
      throw new Error(
        'Sunucu modu için MG Takip hesabınızla giriş yapmanız gerekir. Telefon-yerel modda bu gerekmez.',
      );
    }
    const result = await syncServerNow();
    if (!result.ok) throw new Error(result.error ?? 'Sunucu bağlantısı kurulamadı.');
    saveProfile({ mode: 'server' });
  };

  const connectServerMode = async () => {
    await switchToServer();
    if (getLocalState().vehicles.filter((vehicle) => vehicle.active === 1).length === 0) {
      window.history.replaceState({}, '', '/setup');
      setRoute(parseRoute());
      return;
    }
    window.history.replaceState({}, '', '/');
    setRoute(parseRoute());
  };

  const connectServerWithLogin = async (loginEmail: string, loginPassword: string) => {
    const result = await loginApi(loginEmail, loginPassword);
    await setLocalSecret('account_token', result.token);
    saveProfile({
      email: result.email,
      userId: result.userId,
      isAdmin: result.isAdmin,
      frozen: result.frozen,
      frozenEmail: result.frozen ? result.email : null,
      localOnly: false,
      entitlementUntil: null,
      entitlementLease: null,
      entitlementLeaseUntil: null,
      lastLoginAt: Date.now(),
      serverCursor: null,
      serverSyncedAt: null,
    });
    if (result.frozen) return;
    const synced = await syncServerNow();
    if (!synced.ok) {
      throw new Error(synced.error ?? 'Sunucu bağlantısı kurulamadı.');
    }
    saveProfile({ mode: 'server' });
    if (getLocalState().vehicles.filter((vehicle) => vehicle.active === 1).length === 0) {
      window.history.replaceState({}, '', '/setup');
      setRoute(parseRoute());
      return;
    }
    window.history.replaceState({}, '', '/');
    setRoute(parseRoute());
  };

  const connectServerIsmart = async (input: {
    region: string;
    username: string;
    password: string;
    usernameIsEmail: boolean;
    phoneCountryCode: string | null;
  }) => {
    const token = getLocalSecret('account_token');
    if (!token) {
      throw new Error('Sunucu oturumu bulunamadı; MG Takip hesabıyla giriş yapın.');
    }
    const formData = new FormData();
    formData.set('region', input.region);
    formData.set('username', input.username);
    formData.set('password', input.password);
    formData.set('usernameIsEmail', input.usernameIsEmail ? '1' : '0');
    if (input.phoneCountryCode) formData.set('phoneCountryCode', input.phoneCountryCode);
    await callAction(token, 'ismart_connect', formData);
    const synced = await syncServerNow();
    if (!synced.ok) throw new Error(synced.error ?? 'Sunucu senkronizasyonu başarısız.');
    saveProfile({ mode: 'server' });
    window.history.replaceState({}, '', '/');
    setRoute(parseRoute());
  };

  const startServerDemo = async () => {
    const token = getLocalSecret('account_token');
    if (!token) throw new Error('Demo için MG Takip hesabıyla giriş gerekli.');
    await callAction(token, 'demo_start', new FormData());
    const synced = await syncServerNow();
    if (!synced.ok) throw new Error(synced.error ?? 'Demo başlatılamadı.');
    saveProfile({ mode: 'server' });
  };

  const exitServerDemo = async () => {
    const token = getLocalSecret('account_token');
    if (!token) throw new Error('Sunucu oturumu bulunamadı.');
    await callAction(token, 'demo_exit', new FormData());
    const synced = await syncServerNow();
    if (!synced.ok) throw new Error(synced.error ?? 'Demo modundan çıkılamadı.');
    saveProfile({ mode: 'server' });
  };

  const startDemoFromSetup = async (mode: 'local' | 'server') => {
    if (mode === 'server' && getLocalSecret('account_token')) {
      await startServerDemo();
    } else {
      await startLocalDemo(true);
    }
    window.history.replaceState({}, '', '/');
    setRoute(parseRoute());
  };

  const openUsageMode = () => {
    window.history.pushState({}, '', '/setup');
    setRoute(parseRoute());
    window.scrollTo(0, 0);
  };

  const anonymousDemo =
    isLocalDemo &&
    (profile.userId === 'local-demo' ||
      profile.email === 'demo@mgtakip.local' ||
      !profile.email);
  const demoBanner = isLocalDemo ? (
    <DemoBanner
      anonymous={anonymousDemo}
      onLogin={logout}
      onUsageMode={openUsageMode}
    />
  ) : undefined;

  const currentAdminData = () => {
    if (profile.mode !== 'server') return null;
    return getLocalState().meta['admin.data'] ?? null;
  };

  const runAction = (actionName: string) => async (formData: FormData) => {
    try {
      await handleAction(actionName, formData);
    } catch (error) {
      // Command failures are mirrored into the local job list; surface nothing extra here.
      console.warn('[action]', error);
    }
  };

  if (!ready) return <BootScreen />;

  if (!profile.email && !profile.ismart && !isLocalDemo && !profile.localOnly) {
    return (
      <LoginScreen
        onDemo={async () => {
          await startLocalDemo();
          window.history.replaceState({}, '', '/');
          setRoute(parseRoute());
        }}
        onLocal={() => {
          saveProfile({
            mode: 'local',
            localOnly: true,
            email: null,
            userId: null,
            isAdmin: false,
            frozen: false,
            frozenEmail: null,
            entitlementUntil: null,
            entitlementLease: null,
            entitlementLeaseUntil: null,
            serverSyncedAt: null,
            serverCursor: null,
          });
          window.history.replaceState({}, '', '/setup');
          setRoute(parseRoute());
        }}
        onLoggedIn={async (token, email, userId, isAdmin, frozen) => {
          await saveServerSession(token, email, userId, { isAdmin, frozen });
          window.history.replaceState({}, '', '/');
          setRoute(parseRoute());
        }}
      />
    );
  }

  if (route.kind === 'account-delete') {
    return (
      <AccountDeleteScreen
        email={profile.email ?? ''}
        isAdmin={Boolean(profile.isAdmin)}
        onAction={handleAction}
        onDeleted={logout}
      />
    );
  }

  if (profile.frozen) {
    return (
      <FrozenScreen
        token={getLocalSecret('account_token')}
        email={profile.frozenEmail ?? profile.email ?? ''}
        userId={profile.userId ?? 'local'}
        onLogout={logout}
      />
    );
  }

  const mainReady =
    isLocalDemo ||
    Boolean(profile.ismart && !profile.ismart.connecting) ||
    (profile.mode === 'server' && profile.serverSyncedAt !== null);

  if (!mainReady) {
    return (
      <SetupScreen
        email={profile.email ?? ''}
        hasServerSession={Boolean(getLocalSecret('account_token'))}
        localOnly={Boolean(profile.localOnly && !profile.email)}
        defaultMode={profile.mode === 'server' ? 'server' : 'local'}
        onLocalConnected={() => {
          window.history.replaceState({}, '', '/');
          setRoute(parseRoute());
          void syncNow(true);
        }}
        onServerMode={connectServerMode}
        onServerLogin={connectServerWithLogin}
        onServerConnectIsmart={connectServerIsmart}
        onServerDemoExit={exitServerDemo}
        onDemo={startDemoFromSetup}
        onLogout={logout}
      />
    );
  }

  if (route.kind === 'settings') {
    const data = buildLocalSettingsData();
    return (
      <MobileSettings
        data={data}
        savedAt={lastLocalDataStamp()}
        offline={!online}
        token={getLocalSecret('account_token')}
        userId={profile.userId ?? 'local'}
        membershipDetails={
          (getLocalState().meta['membership.data'] as BillingMember | undefined) ?? null
        }
        anonymousDemo={anonymousDemo}
        onAction={handleAction}
        onLogout={logout}
        onClearCache={() => {
          clearLocalSamples();
        }}
      />
    );
  }

  if (route.kind === 'schedule') {
    const data = buildLocalScheduleData(route.vin);
    if (!data) return <EmptyScreen reason="no-vehicle" onLogout={logout} />;
    return <MobileSchedule data={data} onAction={handleAction} />;
  }

  if (route.kind === 'setup') {
    return (
      <SetupScreen
        email={profile.email ?? ''}
        hasServerSession={Boolean(getLocalSecret('account_token'))}
        localOnly={Boolean(profile.localOnly && !profile.email)}
        defaultMode={profile.mode === 'server' ? 'server' : 'local'}
        onLocalConnected={() => {
          window.history.replaceState({}, '', '/');
          setRoute(parseRoute());
          void syncNow(true);
        }}
        onServerMode={connectServerMode}
        onServerLogin={connectServerWithLogin}
        onServerConnectIsmart={connectServerIsmart}
        onServerDemoExit={exitServerDemo}
        onDemo={startDemoFromSetup}
        onLogout={logout}
        onBack={() => {
          window.history.replaceState({}, '', '/');
          setRoute(parseRoute());
        }}
      />
    );
  }

  if (route.kind === 'admin') {
    return (
      <AdminScreen
        data={(currentAdminData() as AdminSyncData | null) ?? null}
        localOnly={profile.mode !== 'server' || profile.serverSyncedAt === null}
        onAction={handleAction}
        onSwitchToServer={switchToServer}
        onLogout={logout}
      />
    );
  }

  if (route.kind === 'billing') {
    return (
      <BillingScreen
        data={(currentAdminData() as AdminSyncData | null) ?? null}
        localOnly={profile.mode !== 'server' || profile.serverSyncedAt === null}
        onAction={handleAction}
        onSwitchToServer={switchToServer}
        onLogout={logout}
      />
    );
  }

  if (route.kind === 'membership') {
    return (
      <MembershipScreen
        email={profile.email ?? ''}
        token={getLocalSecret('account_token')}
        userId={profile.userId ?? 'local'}
        membership={
          (getLocalState().meta['membership.data'] as BillingMember | undefined) ?? null
        }
        frozen={profile.frozen}
        onLogout={logout}
      />
    );
  }

  if (route.kind === 'privacy') {
    return <PrivacyScreen />;
  }

  if (route.kind === 'other') {
    return <OtherScreen path={route.path} onLogout={logout} />;
  }

  const view = buildLocalTeslaView(route.screen, {
    vin: route.vin,
    range: route.range,
    metrics: route.metrics,
  });
  if (view.kind === 'empty') {
    return <EmptyScreen reason={view.reason} onLogout={logout} />;
  }
  const data = view.props as unknown as DataProps;
  return (
    <TeslaApp
      {...data}
      demoPreview={false}
      demoBanner={route.screen === 'home' ? demoBanner : undefined}
      exitDemoAction={async () => undefined}
      quickAction={runAction('quick')}
      stopWatchAction={async () => undefined}
      watchingEmail={null}
      isAdmin={Boolean(profile.isAdmin)}
      commandAction={runAction('command')}
      comfortAction={runAction('comfort')}
      seatAction={runAction('seats')}
      virtualLimitAction={runAction('virtual_limit')}
      chargeUnitPriceAction={runAction('charge_unit_price')}
      chargeEnergyAction={runAction('charge_energy')}
    />
  );
}



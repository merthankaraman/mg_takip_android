import { useState } from 'react';
import { runLocalAction } from './local/actions';
import { connectIsmart, pollLocalNow, regionOptions } from './local/ismart';
import { getLocalState, saveProfile } from './local/store';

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

export function SetupScreen({
  email,
  hasServerSession,
  localOnly = false,
  defaultMode = 'local',
  onLocalConnected,
  onServerMode,
  onServerLogin,
  onServerConnectIsmart,
  onServerDemoExit,
  onDemo,
  onLogout,
  onBack,
}: {
  email: string;
  hasServerSession: boolean;
  localOnly?: boolean;
  defaultMode?: 'local' | 'server';
  onLocalConnected: () => void;
  onServerMode: () => Promise<void> | void;
  onServerLogin: (email: string, password: string) => Promise<void>;
  onServerConnectIsmart: (input: {
    region: string;
    username: string;
    password: string;
    usernameIsEmail: boolean;
    phoneCountryCode: string | null;
  }) => Promise<void>;
  onServerDemoExit: () => Promise<void> | void;
  onDemo: (mode: 'local' | 'server') => Promise<void> | void;
  onLogout: () => void;
  onBack?: () => void;
}) {
  const [mode, setMode] = useState<'local' | 'server'>(defaultMode);
  const [region, setRegion] = useState('TR');
  const [username, setUsername] = useState('');
  const [phoneCountryCode, setPhoneCountryCode] = useState('+90');
  const [password, setPassword] = useState('');
  const [serverEmail, setServerEmail] = useState('');
  const [serverPassword, setServerPassword] = useState('');
  const [pending, setPending] = useState<
    'local' | 'server' | 'server-ismart' | 'server-demo-exit' | 'demo' | 'test' | null
  >(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const looksLikeEmail = username.includes('@');
  const localState = getLocalState();
  const currentIsmart = localState.profile.ismart;
  const demoActive = localState.settings.demo;
  const localDemoActive = localState.profile.mode === 'local' && demoActive;
  const serverConnected =
    localState.profile.mode === 'server' && localState.profile.serverSyncedAt !== null;
  const serverDemoActive = localState.profile.mode === 'server' && demoActive;
  const demoHidden = mode === 'local' ? localDemoActive : serverDemoActive;
  const hasAccount = Boolean(
    localState.profile.email &&
      localState.profile.userId &&
      localState.profile.userId !== 'local-demo',
  );

  const selectMode = (next: 'local' | 'server') => {
    setMode(next);
    setError(null);
    setStatus(null);
  };

  const connectLocal = async () => {
    setPending('local');
    setError(null);
    setStatus('iSmart hesabı doğrulanıyor…');
    try {
      await connectIsmart({
        username,
        password,
        region,
        usernameIsEmail: looksLikeEmail,
        phoneCountryCode: looksLikeEmail ? null : phoneCountryCode,
      });
      setStatus('Araç verileri telefondan alınıyor…');
      const result = await pollLocalNow();
      const current = getLocalState().profile.ismart;
      if (current?.connecting) {
        saveProfile({ ismart: { ...current, connecting: false } });
      }
      if (!result.ok && result.error) {
        setStatus(null);
        setError(result.error);
        return;
      }
      setStatus(null);
      onLocalConnected();
    } catch (err) {
      setStatus(null);
      setError(err instanceof Error ? err.message : 'iSmart bağlantısı kurulamadı.');
    } finally {
      setPending(null);
    }
  };

  const connectServer = async () => {
    setPending('server');
    setError(null);
    try {
      if (hasServerSession) {
        await onServerMode();
      } else {
        await onServerLogin(serverEmail.trim(), serverPassword);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sunucu bağlantısı kurulamadı.');
    } finally {
      setPending(null);
    }
  };

  const connectServerIsmart = async () => {
    setPending('server-ismart');
    setError(null);
    setStatus('iSmart hesabı sunucuya bağlanıyor…');
    try {
      await onServerConnectIsmart({
        region,
        username,
        password,
        usernameIsEmail: looksLikeEmail,
        phoneCountryCode: looksLikeEmail ? null : phoneCountryCode,
      });
      setStatus(null);
    } catch (err) {
      setStatus(null);
      setError(err instanceof Error ? err.message : 'iSmart hesabı bağlanamadı.');
    } finally {
      setPending(null);
    }
  };

  const exitServerDemo = async () => {
    setPending('server-demo-exit');
    setError(null);
    setStatus('Demo modundan çıkılıyor…');
    try {
      await onServerDemoExit();
      setStatus(null);
    } catch (err) {
      setStatus(null);
      setError(err instanceof Error ? err.message : 'Demo modundan çıkılamadı.');
    } finally {
      setPending(null);
    }
  };

  const startDemo = async () => {
    setPending('demo');
    setError(null);
    try {
      await onDemo(mode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo başlatılamadı.');
    } finally {
      setPending(null);
    }
  };

  const testLocalConnection = async () => {
    setPending('test');
    setError(null);
    setStatus('Bağlantı test ediliyor…');
    try {
      const result = await runLocalAction('settings_test_connection', {});
      if (!result.ok) {
        setStatus(null);
        setError(result.error ?? 'Bağlantı test edilemedi.');
        return;
      }
      setStatus(result.message ?? 'Bağlantı başarılı.');
    } catch (err) {
      setStatus(null);
      setError(err instanceof Error ? err.message : 'Bağlantı test edilemedi.');
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="tv">
      <div className="tv-shell tv-settings">
        <header className="tv-head tv-head-center">
          {onBack ? (
            <button
              type="button"
              className="tv-icon-btn"
              onClick={onBack}
              aria-label="Panele dön"
              title="Panele dön"
            >
              <BackIcon />
            </button>
          ) : (
            <span className="tv-head-spacer" />
          )}
          <div className="tv-title tv-title-center">
            {localOnly ? 'Yerel bağlantı' : 'Kullanım modu'}
          </div>
          <span className="tv-head-spacer" />
        </header>

        {email ? (
          <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>
            {email}
          </div>
        ) : null}

        {error ? (
          <div className="alert error" style={{ marginBottom: 10 }}>
            {error}
          </div>
        ) : null}

        {!localOnly ? (
          <section className="card">
            <div className="setup-mode-grid">
              <button
                type="button"
                className={`setup-mode-card${mode === 'local' ? ' active' : ''}`}
                onClick={() => selectMode('local')}
                disabled={pending !== null}
                aria-pressed={mode === 'local'}
              >
                <span className="setup-mode-title">Telefon-yerel</span>
                <span className="setup-mode-desc">
                  Sadece iSmart hesabınızla bu telefonda kullanın. Sunucu bağlantısı gerekmez.
                </span>
              </button>
              <button
                type="button"
                className={`setup-mode-card${mode === 'server' ? ' active' : ''}`}
                onClick={() => selectMode('server')}
                disabled={pending !== null}
                aria-pressed={mode === 'server'}
              >
                <span className="setup-mode-title">Sunucu bağlantılı</span>
                <span className="setup-mode-desc">
                  MG Takip hesabınızla sunucu üzerinden devam edin; otomasyon ve komutlar sunucuda
                  çalışır.
                </span>
              </button>
            </div>
          </section>
        ) : null}

        {mode === 'local' || localOnly ? (
          <section className="card" style={{ marginTop: 16 }}>
            <div className="form-stack">
              {currentIsmart ? (
                <>
                  <div className="write-access-title">Bağlı iSmart hesabı</div>
                  <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                    {currentIsmart.username} ·{' '}
                    {currentIsmart.status === 'ok'
                      ? 'Bağlı'
                      : currentIsmart.status === 'auth_failed'
                        ? 'Giriş gerekli'
                        : 'Durum bilinmiyor'}
                  </div>
                  {currentIsmart.lastError ? (
                    <div className="alert error">{currentIsmart.lastError}</div>
                  ) : null}
                  <div className="row">
                    <button
                      className="btn secondary small"
                      type="button"
                      disabled={pending !== null}
                      onClick={() => void testLocalConnection()}
                    >
                      {pending === 'test' ? 'Test ediliyor…' : 'Bağlantıyı test et'}
                    </button>
                  </div>
                </>
              ) : null}
              <div className="write-access-title">
                {currentIsmart ? 'iSmart hesabını değiştir' : 'iSmart hesabıyla bağlan'}
              </div>
              <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                Veriler, grafikler ve planlar yalnızca bu telefonda saklanır.
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="setup-region">Bölge</label>
                  <select
                    id="setup-region"
                    value={region}
                    onChange={(event) => setRegion(event.target.value)}
                    disabled={pending !== null}
                  >
                    {regionOptions().map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="setup-username">E-posta veya telefon</label>
                  <input
                    id="setup-username"
                    type="text"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    autoComplete="username"
                    disabled={pending !== null}
                    required
                  />
                </div>
                {!looksLikeEmail && username.trim().length > 0 ? (
                  <div className="field">
                    <label htmlFor="setup-code">Ülke kodu</label>
                    <input
                      id="setup-code"
                      type="text"
                      inputMode="tel"
                      value={phoneCountryCode}
                      onChange={(event) => setPhoneCountryCode(event.target.value)}
                      placeholder="+90"
                      disabled={pending !== null}
                    />
                  </div>
                ) : null}
                <div className="field">
                  <label htmlFor="setup-password">iSmart şifresi</label>
                  <input
                    id="setup-password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="current-password"
                    disabled={pending !== null}
                    required
                  />
                </div>
              </div>
              {status ? <div className="alert">{status}</div> : null}
              <button
                className="btn"
                type="button"
                disabled={pending !== null || !username.trim() || !password}
                onClick={() => void connectLocal()}
              >
                {pending === 'local' ? 'Bağlanıyor…' : 'Bağlan'}
              </button>
            </div>
          </section>
        ) : null}

        {!localOnly && mode === 'server' ? (
          <section className="card" style={{ marginTop: 16 }}>
            <div className="form-stack">
              {!hasServerSession ? (
                <form
                  className="form-stack"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void connectServer();
                  }}
                >
                  <div className="write-access-title">MG Takip hesabıyla giriş yap</div>
                  <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                    Sunucu bağlantılı mod için MG Takip hesabınızla giriş gerekir. Telefon-yerel
                    modda bu gerekmez.
                  </div>
                  <div className="field">
                    <label htmlFor="setup-server-email">E-posta</label>
                    <input
                      id="setup-server-email"
                      type="email"
                      value={serverEmail}
                      onChange={(event) => setServerEmail(event.target.value)}
                      autoComplete="email"
                      disabled={pending !== null}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="setup-server-password">Şifre</label>
                    <input
                      id="setup-server-password"
                      type="password"
                      value={serverPassword}
                      onChange={(event) => setServerPassword(event.target.value)}
                      autoComplete="current-password"
                      disabled={pending !== null}
                      required
                    />
                  </div>
                  <button
                    className="btn"
                    type="submit"
                    disabled={
                      pending !== null || !serverEmail.trim() || !serverPassword
                    }
                  >
                    {pending === 'server' ? 'Bağlanıyor…' : 'Giriş yap ve bağlan'}
                  </button>
                </form>
              ) : serverDemoActive ? (
                <>
                  <div className="write-access-title">Demo modu etkin</div>
                  <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                    Sunucu hesabınızda kişisel demo verileri gösteriliyor. Gerçek araç verilerine
                    dönmek için demo modundan çıkın.
                  </div>
                  {status ? <div className="alert">{status}</div> : null}
                  <button
                    className="btn secondary"
                    type="button"
                    disabled={pending !== null}
                    onClick={() => void exitServerDemo()}
                  >
                    {pending === 'server-demo-exit' ? 'Çıkılıyor…' : 'Demo modundan çık'}
                  </button>
                </>
              ) : (
                <>
                  {!serverConnected ? (
                    <button
                      className="btn"
                      type="button"
                      disabled={pending !== null}
                      onClick={() => void connectServer()}
                    >
                      {pending === 'server' ? 'Bağlanıyor…' : 'Sunucu moduna geç'}
                    </button>
                  ) : null}
                  <form
                    className="form-stack"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void connectServerIsmart();
                    }}
                  >
                    <div className="write-access-title">Sunucudaki iSmart hesabı</div>
                    <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                      Sunucu bağlantılı modda araç verileri sunucuda toplanır. iSmart hesabınızı
                      buradan bağlayabilir veya değiştirebilirsiniz.
                    </div>
                    <div className="form-grid">
                      <div className="field">
                        <label htmlFor="setup-server-region">Bölge</label>
                        <select
                          id="setup-server-region"
                          value={region}
                          onChange={(event) => setRegion(event.target.value)}
                          disabled={pending !== null}
                        >
                          {regionOptions().map((item) => (
                            <option key={item.key} value={item.key}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="setup-server-username">iSmart e-posta veya telefon</label>
                        <input
                          id="setup-server-username"
                          type="text"
                          value={username}
                          onChange={(event) => setUsername(event.target.value)}
                          autoComplete="username"
                          disabled={pending !== null}
                          required
                        />
                      </div>
                      {!looksLikeEmail && username.trim().length > 0 ? (
                        <div className="field">
                          <label htmlFor="setup-server-code">Ülke kodu</label>
                          <input
                            id="setup-server-code"
                            type="text"
                            inputMode="tel"
                            value={phoneCountryCode}
                            onChange={(event) => setPhoneCountryCode(event.target.value)}
                            placeholder="+90"
                            disabled={pending !== null}
                          />
                        </div>
                      ) : null}
                      <div className="field">
                        <label htmlFor="setup-server-ismart-password">iSmart şifresi</label>
                        <input
                          id="setup-server-ismart-password"
                          type="password"
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          autoComplete="current-password"
                          disabled={pending !== null}
                          required
                        />
                      </div>
                    </div>
                    {status ? <div className="alert">{status}</div> : null}
                    <button
                      className="btn secondary"
                      type="submit"
                      disabled={
                        pending !== null || !username.trim() || !password
                      }
                    >
                      {pending === 'server-ismart' ? 'Bağlanıyor…' : 'iSmart hesabını bağla'}
                    </button>
                  </form>
                </>
              )}
            </div>
          </section>
        ) : null}

        {!demoHidden ? (
          <section className="card" style={{ marginTop: 16 }}>
            <div className="form-stack">
              <div className="write-access-title">
                {mode === 'server' && hasServerSession
                  ? 'iSmart bağlamadan demo hesabı'
                  : 'Demoyu dene'}
              </div>
              <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                {mode === 'server' && hasServerSession
                  ? 'Sunucudaki MG Takip hesabınızda, iSmart bağlamadan kişisel demo verilerini açın. Hesabınız korunur.'
                  : hasAccount
                    ? 'Giriş yaptığınız MG Takip hesabıyla, iSmart bağlamadan örnek MG4 verileriyle deneyin. Ayrı bir hesap oluşturmaz; hesabınız korunur.'
                    : 'Kayıt olmadan örnek MG4 verileriyle deneyin. Veriler geçicidir; komutlar gerçek bir araca gönderilmez.'}
              </div>
              <button
                className="btn secondary"
                type="button"
                disabled={pending !== null}
                onClick={() => void startDemo()}
              >
                {pending === 'demo'
                  ? 'Demo hazırlanıyor…'
                  : mode === 'server' && hasServerSession
                    ? 'Demo hesabını kullan'
                    : 'Demoyu başlat'}
              </button>
            </div>
          </section>
        ) : null}

        <div className="settings-action-list">
          <button
            className="settings-action-row danger"
            type="button"
            onClick={onLogout}
            disabled={pending !== null}
          >
            Çıkış yap
          </button>
        </div>
      </div>
    </div>
  );
}

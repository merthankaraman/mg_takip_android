import { useEffect, useState } from 'react';

interface BackgroundStatusValue {
  notificationsGranted?: boolean;
  notificationsPermission?: string;
  ignoringBatteryOptimizations?: boolean;
  serviceRunning?: boolean;
  sdkInt?: number;
}

export function BackgroundStatus() {
  const plugin = window.Capacitor?.Plugins?.MgtBackground;
  const [status, setStatus] = useState<BackgroundStatusValue | null>(null);
  const [busy, setBusy] = useState<'notifications' | 'battery' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    if (!plugin?.status) return;
    try {
      const next = await plugin.status();
      if (next) setStatus(next);
    } catch {
      // Status is informational; keep the last known values.
    }
  };

  useEffect(() => {
    if (!plugin?.status) return;
    void refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 1500);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!plugin?.status) return null;

  const askNotifications = async () => {
    setBusy('notifications');
    setError(null);
    try {
      const next = await plugin.requestNotifications?.();
      if (next) setStatus(next);
      else await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bildirim izni istenemedi.');
    } finally {
      setBusy(null);
    }
  };

  const askBatteryExemption = async () => {
    setBusy('battery');
    setError(null);
    try {
      const next = await plugin.requestBatteryExemption?.();
      if (next) setStatus(next);
      window.setTimeout(() => void refresh(), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pil optimizasyonu ayarı açılamadı.');
    } finally {
      setBusy(null);
    }
  };

  const openNotificationSettings = async () => {
    setError(null);
    try {
      await plugin.openNotificationSettings?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bildirim ayarları açılamadı.');
    }
  };

  return (
    <>
      <div className="section-title">Arka plan çalışması</div>
      <section className="card">
        <div className="kv">
          <span>Bildirim izni</span>
          <span className={`badge ${status?.notificationsGranted ? 'ok' : 'warn'}`}>
            {!status ? 'OKUNUYOR' : status.notificationsGranted ? 'AÇIK' : 'KAPALI'}
          </span>
        </div>
        <div className="kv">
          <span>Pil optimizasyonu</span>
          <span
            className={`badge ${status?.ignoringBatteryOptimizations ? 'ok' : 'warn'}`}
          >
            {!status
              ? 'OKUNUYOR'
              : status.ignoringBatteryOptimizations
                ? 'SINIRSIZ'
                : 'KISITLI'}
          </span>
        </div>
        <div className="kv">
          <span>Arka plan servisi</span>
          <span className={`badge ${status?.serviceRunning ? 'ok' : ''}`}>
            {!status ? 'OKUNUYOR' : status.serviceRunning ? 'ÇALIŞIYOR' : 'KAPALI'}
          </span>
        </div>
        <p
          className="muted"
          style={{ margin: '10px 0 0', fontSize: 12.5, lineHeight: 1.5 }}
        >
          Arka plan güncellemeleri için bildirim izni ve pil optimizasyonu istisnası gerekir.
          Pil optimizasyonu kısıtlıysa sistem uygulamayı uyutup güncellemeleri durdurabilir.
        </p>
        {error ? (
          <div className="alert error" style={{ marginTop: 10 }}>
            {error}
          </div>
        ) : null}
        <div className="row" style={{ marginTop: 12, gap: 8, flexWrap: 'wrap' }}>
          {!status?.notificationsGranted ? (
            <>
              <button
                type="button"
                className="btn secondary small"
                disabled={busy !== null}
                onClick={() => void askNotifications()}
              >
                {busy === 'notifications' ? 'İsteniyor…' : 'Bildirim iznini iste'}
              </button>
              <button
                type="button"
                className="btn ghost small"
                disabled={busy !== null}
                onClick={() => void openNotificationSettings()}
              >
                Bildirim ayarları
              </button>
            </>
          ) : null}
          {status && !status.ignoringBatteryOptimizations ? (
            <button
              type="button"
              className="btn secondary small"
              disabled={busy !== null}
              onClick={() => void askBatteryExemption()}
            >
              {busy === 'battery' ? 'Açılıyor…' : 'Pil optimizasyonundan çıkar'}
            </button>
          ) : null}
        </div>
      </section>
    </>
  );
}

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { MobileActionResult } from '@/lib/mobile-types';
import type { AdminSyncData, AdminUser } from './local/admin-types';

function dateLabel(ts?: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function timeAgo(ts?: number | null): string {
  if (!ts) return '—';
  const diff = Math.max(0, Date.now() - ts);
  if (diff < 60_000) return 'az önce';
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)} dk önce`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)} sa önce`;
  return `${Math.round(diff / 86_400_000)} gün önce`;
}

function bytesLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AdminScreen({
  data,
  localOnly,
  onAction,
  onSwitchToServer,
  onLogout,
}: {
  data: AdminSyncData | null;
  localOnly: boolean;
  onAction: (action: string, formData: FormData) => Promise<MobileActionResult>;
  onSwitchToServer: () => Promise<void>;
  onLogout: () => void;
}) {
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (action: string, formData: FormData) => {
    setMessage(null);
    setBusy(action);
    try {
      const result = await onAction(action, formData);
      if (result.message) setMessage({ tone: 'success', text: result.message });
    } catch (error) {
      setMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : 'İşlem yapılamadı.',
      });
    } finally {
      setBusy(null);
    }
  };

  if (localOnly || !data) {
    return (
      <div className="app">
        <main className="app-main">
          <div className="page-head">
            <h1>Yönetim</h1>
            <div className="page-actions">
              <Link className="btn ghost small" href="/">
                Panele dön
              </Link>
            </div>
          </div>
          <div className="card">
            <div className="form-stack">
              <div className="muted">
                {localOnly
                  ? 'Yönetim ve kullanıcı işlemleri sunucu bağlantılı modda çalışır. Telefon-yerel modda yalnızca bu cihazın verileri bulunur.'
                  : 'Yönetici verisi alınamadı. Sunucu bağlantısını yenileyin.'}
              </div>
              {localOnly ? (
                <button
                  className="btn"
                  type="button"
                  disabled={busy !== null}
                  onClick={async () => {
                    setBusy('switch');
                    setMessage(null);
                    try {
                      await onSwitchToServer();
                    } catch (error) {
                      setMessage({
                        tone: 'error',
                        text: error instanceof Error ? error.message : 'Bağlanamadı.',
                      });
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  {busy === 'switch' ? 'Bağlanıyor…' : 'Sunucu moduna geç ve yönetimi aç'}
                </button>
              ) : null}
              {message ? <div className={`alert ${message.tone}`}>{message.text}</div> : null}
              <button className="btn ghost" type="button" onClick={onLogout}>
                Çıkış yap
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const pending = data.users.filter((user) => !user.approved && !user.disabled);
  const active = data.users.filter((user) => user.approved && !user.disabled);
  const disabled = data.users.filter((user) => user.disabled);
  const totalSamples = data.users.reduce((sum, user) => sum + user.samples, 0);
  const totalRequests = data.users.reduce((sum, user) => sum + user.requests30, 0);

  const userActionForms = (user: AdminUser, disabledMode = false) => (
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <form
        className="email-form"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          void run('admin_set_email', new FormData(event.currentTarget));
        }}
      >
        <input type="hidden" name="id" value={user.id} />
        <input
          type="text"
          name="email"
          defaultValue={user.email}
          aria-label="Yeni e-posta"
          autoComplete="off"
          spellCheck={false}
          inputMode="email"
          required
        />
        <button className="btn ghost small" type="submit" disabled={busy !== null}>
          E-postayı değiştir
        </button>
      </form>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          if (!window.confirm(disabledMode ? `${user.email} yeniden açılsın mı?` : `${user.email} kapatılsın mı?`)) return;
          void run('admin_set_disabled', formData);
        }}
      >
        <input type="hidden" name="id" value={user.id} />
        <input type="hidden" name="disabled" value={disabledMode ? '0' : '1'} />
        <button
          className={disabledMode ? 'btn secondary small' : 'btn danger small'}
          type="submit"
          disabled={busy !== null}
        >
          {disabledMode ? 'Aç' : 'Kapat'}
        </button>
      </form>
      {user.isAdmin ? null : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            if (!window.confirm(`${user.email} kalıcı olarak silinsin mi?`)) return;
            void run('admin_delete_user', formData);
          }}
        >
          <input type="hidden" name="id" value={user.id} />
          <button className="btn ghost small" type="submit" disabled={busy !== null}>
            Sil
          </button>
        </form>
      )}
    </div>
  );

  return (
    <div className="app">
      <main className="app-main">
        <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Link className="btn ghost small" href="/">
            ← Panele dön
          </Link>
          <div className="row" style={{ gap: 8 }}>
            <Link className="btn secondary small" href="/billing">
              Üyelikler
            </Link>
            <button className="btn ghost small" type="button" onClick={onLogout}>
              Çıkış yap
            </button>
          </div>
        </div>
        <div className="page-head">
          <h1>Yönetim</h1>
        </div>

        {message ? (
          <div className={`alert ${message.tone}`} style={{ marginBottom: 12 }}>
            {message.text}
          </div>
        ) : null}

        <div className="grid grid-4">
          <div className="card">
            <span className="label">Kullanıcı</span>
            <div className="value">{data.users.length}</div>
            <span className="muted">{active.length} etkin</span>
          </div>
          <div className="card">
            <span className="label">Onay bekleyen</span>
            <div className="value">{pending.length}</div>
          </div>
          <div className="card">
            <span className="label">Toplam ölçüm</span>
            <div className="value">{totalSamples}</div>
          </div>
          <div className="card">
            <span className="label">30 gün istek</span>
            <div className="value">{totalRequests}</div>
          </div>
        </div>

        <div className="section-title">Onay bekleyenler</div>
        {pending.length === 0 ? (
          <div className="empty">Onay bekleyen kayıt yok.</div>
        ) : (
          <div className="card">
            {pending.map((user) => (
              <div className="list-item" key={user.id} style={{ alignItems: 'center' }}>
                <div>
                  <div className="dim" style={{ fontWeight: 600 }}>
                    {user.email}
                  </div>
                  <div className="muted">Kayıt: {dateLabel(user.createdAt)}</div>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void run('admin_approve', new FormData(event.currentTarget));
                    }}
                  >
                    <input type="hidden" name="id" value={user.id} />
                    <button className="btn small" type="submit" disabled={busy !== null}>
                      Onayla
                    </button>
                  </form>
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void run('admin_reject', new FormData(event.currentTarget));
                    }}
                  >
                    <input type="hidden" name="id" value={user.id} />
                    <button className="btn danger small" type="submit" disabled={busy !== null}>
                      Reddet
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="section-title">Etkin kullanıcılar ({active.length})</div>
        {active.length === 0 ? (
          <div className="empty">Henüz etkin kullanıcı yok.</div>
        ) : (
          <div className="card">
            {active.map((user) => (
              <div className="list-item" key={user.id} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                <div>
                  <div className="row" style={{ gap: 6 }}>
                    <span className="dim" style={{ fontWeight: 600 }}>
                      {user.email}
                    </span>
                    {user.isAdmin ? <span className="badge ok">ADMIN</span> : null}
                  </div>
                  <div className="muted">
                    {user.vehicles} araç · {user.samples} ölçüm · son giriş {dateLabel(user.lastLoginAt)}
                  </div>
                  <div className="muted">
                    7 gün: {user.samples7} ölçüm · {bytesLabel(user.samples * 450 + 24_000)} · son
                    ölçüm {timeAgo(user.lastPollAt)}
                  </div>
                </div>
                {userActionForms(user)}
              </div>
            ))}
          </div>
        )}

        {disabled.length > 0 ? (
          <>
            <div className="section-title">Kapatılanlar</div>
            <div className="card">
              {disabled.map((user) => (
                <div className="list-item" key={user.id} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                  <div>
                    <div className="dim" style={{ fontWeight: 600 }}>
                      {user.email}
                    </div>
                    <div className="muted">{user.samples} ölçüm · kapatıldı</div>
                  </div>
                  {userActionForms(user, true)}
                </div>
              ))}
            </div>
          </>
        ) : null}

        <div className="section-title">İstekler</div>
        {data.feedback.length === 0 ? (
          <div className="empty">Henüz istek yok.</div>
        ) : (
          <div className="card">
            {data.feedback.slice(0, 20).map((item) => (
              <div className="list-item" key={item.id} style={{ alignItems: 'flex-start' }}>
                <div>
                  <div className="row" style={{ gap: 6 }}>
                    <span className="dim" style={{ fontWeight: 600 }}>
                      {item.email}
                    </span>
                    <span className={`badge ${item.status === 'new' ? 'warn' : ''}`}>
                      {item.status === 'new' ? 'YENİ' : 'OKUNDU'}
                    </span>
                  </div>
                  <div className="muted">{dateLabel(item.createdAt)}</div>
                  <div style={{ whiteSpace: 'pre-wrap', fontSize: 13.5, lineHeight: 1.5 }}>
                    {item.message}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="section-title">Son olaylar</div>
        {data.events.length === 0 ? (
          <div className="empty">Henüz olay kaydı yok.</div>
        ) : (
          <div className="card">
            {data.events.slice(0, 30).map((event, index) => (
              <div className="list-item" key={`${event.ts}-${index}`} style={{ alignItems: 'flex-start' }}>
                <div>
                  <div className="row" style={{ gap: 6 }}>
                    <span className="dim" style={{ fontWeight: 600 }}>
                      {event.email}
                    </span>
                    <span className="badge">{event.kind.toUpperCase()}</span>
                  </div>
                  <div style={{ fontSize: 12.5, lineHeight: 1.5 }}>{event.message}</div>
                  <div className="muted">{dateLabel(event.ts)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

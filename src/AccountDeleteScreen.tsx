import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { MobileActionResult } from '@/lib/mobile-types';

export function AccountDeleteScreen({
  email,
  isAdmin,
  onAction,
  onDeleted,
}: {
  email: string;
  isAdmin: boolean;
  onAction: (action: string, formData: FormData) => Promise<MobileActionResult>;
  onDeleted: () => void;
}) {
  const [confirmEmail, setConfirmEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!window.confirm('Hesabınız ve bağlı tüm verileriniz kalıcı olarak silinecek. Emin misiniz?')) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.set('email', confirmEmail);
      await onAction('account_delete', formData);
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hesap silinemedi.');
    } finally {
      setPending(false);
    }
  };

  if (isAdmin) {
    return (
      <div className="auth-wrap">
        <div className="auth-card" style={{ width: 'min(520px, 100%)' }}>
          <Link className="auth-back" href="/settings">
            ← Ayarlara dön
          </Link>
          <div className="auth-brand">MG TAKİP</div>
          <h1>Hesabı sil</h1>
          <div className="card">
            <div className="form-stack">
              <div className="alert error">
                Yönetici hesapları bu ekrandan silinemez. Gerekirse başka bir yönetici hesabı
                kullanın.
              </div>
              <Link className="btn ghost" href="/settings">
                Ayarlara dön
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card" style={{ width: 'min(560px, 100%)' }}>
        <Link className="auth-back" href="/settings">
          ← Ayarlara dön
        </Link>
        <div className="auth-brand">MG TAKİP</div>
        <h1>Hesabımı sil</h1>
        <div className="card">
          <div className="form-stack">
            <div className="alert error">
              <b>{email}</b> hesabı ve bağlı tüm veriler kalıcı olarak silinecek. Bu işlem geri
              alınamaz.
            </div>
            <div className="muted" style={{ fontSize: 13, lineHeight: 1.55 }}>
              Silinecekler: hesap bilgileri, iSmart bağlantısı, araçlar, ölçümler, şarj ve sürüş
              geçmişi, konum kayıtları, otomasyonlar, bekleyen komutlar, cihaz token'ları,
              oturumlar ve Google Play satın alma kayıtları. Bu telefondaki yerel veriler de
              temizlenir.
            </div>
            <div className="alert alert-strong">
              <div className="alert-strong-title">Google Play satın alımınız varsa</div>
              Hesabı silmek Google Play satın alımını otomatik iade etmez. İade talepleri için
              Google Play → Ödemeler ve abonelikler → Bütçe ve geçmiş bölümünü kullanın.{' '}
              <a
                href="https://play.google.com/store/account/orderhistory"
                target="_blank"
                rel="noreferrer"
              >
                Siparişlerimi aç
              </a>
            </div>
            {error ? <div className="alert error">{error}</div> : null}
            <form className="form-stack" onSubmit={submit}>
              <div className="field">
                <label htmlFor="confirmEmail">
                  Onaylamak için e-postanızı yazın: <b>{email}</b>
                </label>
                <input
                  id="confirmEmail"
                  name="confirmEmail"
                  type="email"
                  value={confirmEmail}
                  onChange={(event) => setConfirmEmail(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  required
                />
              </div>
              <button className="btn danger" type="submit" disabled={pending || !confirmEmail}>
                {pending ? 'Siliniyor…' : 'Hesabımı kalıcı olarak sil'}
              </button>
            </form>
            <Link className="muted" href="/privacy" style={{ fontSize: 12.5 }}>
              Gizlilik Politikası
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

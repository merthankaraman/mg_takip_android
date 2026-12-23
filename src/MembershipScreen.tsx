import Link from 'next/link';
import { MembershipPanel } from './MembershipPanel';
import type { BillingMember } from './local/admin-types';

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

export function MembershipScreen({
  email,
  token,
  userId,
  membership,
  frozen,
  onLogout,
}: {
  email: string;
  token: string;
  userId: string;
  membership: BillingMember | null;
  frozen: boolean;
  onLogout: () => void;
}) {
  return (
    <div className="tv">
      <div className="tv-shell tv-settings">
        <header className="tv-head tv-head-center">
          <Link
            className="tv-icon-btn"
            href={frozen ? '/frozen' : '/'}
            aria-label={frozen ? 'Geri' : 'Panele dön'}
            title={frozen ? 'Geri' : 'Panele dön'}
          >
            <BackIcon />
          </Link>
          <div className="tv-title tv-title-center">Üyelik ve ödeme</div>
          <span className="tv-head-spacer" />
        </header>

        <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>
          {email} · Google Play aboneliği
        </div>

        <MembershipPanel token={token} userId={userId} membership={membership} frozen={frozen} />

        <div className="settings-action-list">
          <Link className="settings-action-row" href="/privacy">
            Gizlilik Politikası
          </Link>
          <Link className="settings-action-row" href="/account/delete">
            Hesabımı sil
          </Link>
          <button className="settings-action-row danger" type="button" onClick={onLogout}>
            Çıkış yap
          </button>
        </div>
      </div>
    </div>
  );
}

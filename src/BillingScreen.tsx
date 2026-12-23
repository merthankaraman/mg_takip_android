import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { PlayProduct } from '@/lib/play-products';
import type { MobileActionResult } from '@/lib/mobile-types';
import type { AdminSyncData, BillingMember, BillingVehicle } from './local/admin-types';
import { cachedPlayProducts, loadPlayProducts } from './local/play-products';

const PRESETS = [1, 3, 6, 12, 24] as const;

function dateInputValue(ts: number | null | undefined): string {
  if (!ts) return '';
  const date = new Date(ts);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function dateLabel(ts: number): string {
  return new Date(ts).toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function parseDateInput(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    23,
    59,
    59,
    999,
  );
  return Number.isNaN(date.getTime()) ? null : date;
}

function addMonthsDate(base: Date, months: number): Date {
  const date = new Date(base.getTime());
  const day = date.getDate();
  date.setMonth(date.getMonth() + months);
  if (date.getDate() < day) date.setDate(0);
  return date;
}

function monthsLabel(months: number): string {
  if (months === 12) return '1 Yıl';
  if (months === 24) return '2 Yıl';
  return `${months} Ay`;
}

function VehicleBadge({ vehicle }: { vehicle: BillingVehicle }) {
  if (vehicle.unlimited) return <span className="badge ok">SINIRSIZ</span>;
  if (vehicle.status === 'expired') return <span className="badge danger">SÜRESİ DOLDU</span>;
  if (vehicle.status === 'active') return <span className="badge ok">ÖDENMİŞ</span>;
  return <span className="badge warn">DENEME</span>;
}

function MemberBadge({ member }: { member: BillingMember }) {
  if (member.vehicles.length === 0) return <span className="badge">ARAÇ YOK</span>;
  if (member.vehicles.every((vehicle) => vehicle.unlimited)) {
    return <span className="badge ok">SINIRSIZ</span>;
  }
  const expired = member.vehicles.filter((vehicle) => vehicle.status === 'expired').length;
  if (expired === member.vehicles.length) return <span className="badge danger">DONUK</span>;
  if (expired > 0) {
    return (
      <span className="badge warn">
        {member.vehicles.length - expired} AKTİF / {expired} DOLMUŞ
      </span>
    );
  }
  if (member.vehicles.some((vehicle) => vehicle.status === 'active')) {
    return <span className="badge ok">ÖDENMİŞ</span>;
  }
  return <span className="badge warn">DENEME</span>;
}

function MemberCard({
  member,
  busy,
  packages,
  onSave,
}: {
  member: BillingMember;
  busy: boolean;
  packages: PlayProduct[];
  onSave: (input: {
    userId: string;
    trialEnabled: boolean;
    trialEnd: string;
    paidUntil: string;
    unlimited: boolean;
    plan: string;
  }) => Promise<void>;
}) {
  const latestTrialEnd = member.vehicles.reduce(
    (max, vehicle) => Math.max(max, vehicle.trialEndsAt || 0),
    0,
  );
  const latestPaidUntil = member.vehicles.reduce(
    (max, vehicle) => Math.max(max, vehicle.paidUntil ?? 0),
    0,
  );
  const [trialEnabled, setTrialEnabled] = useState(member.trialActive);
  const [trialEnd, setTrialEnd] = useState(() =>
    member.trialActive && latestTrialEnd > 0 ? dateInputValue(latestTrialEnd) : '',
  );
  const [paidUntil, setPaidUntil] = useState(() =>
    latestPaidUntil > 0 ? dateInputValue(latestPaidUntil) : '',
  );
  const [unlimited, setUnlimited] = useState(member.unlimited);
  const [plan, setPlan] = useState(member.plan ?? '');
  const [saved, setSaved] = useState<string | null>(null);

  const applyPreset = (months: number) => {
    const current = parseDateInput(paidUntil);
    const now = new Date();
    const base = current && current.getTime() > now.getTime() ? current : now;
    setPaidUntil(dateInputValue(addMonthsDate(base, months).getTime()));
    setSaved(null);
  };

  const applyPackage = (next: PlayProduct) => {
    setPlan(next.plan);
    if (next.plan === 'lifetime' || next.months === null) {
      setUnlimited(true);
      setPaidUntil('');
    } else {
      setUnlimited(false);
      setPaidUntil(dateInputValue(addMonthsDate(new Date(), next.months).getTime()));
    }
    setSaved(null);
  };

  return (
    <div className="card">
      <div className="row between" style={{ alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <div>
          <div className="dim" style={{ fontWeight: 600 }}>
            {member.email}
          </div>
          <div className="muted" style={{ fontSize: 12.5 }}>
            {member.vehicles.length} araç
          </div>
        </div>
        <MemberBadge member={member} />
      </div>
      <div className="list" style={{ marginBottom: 10 }}>
        {member.vehicles.map((vehicle) => (
          <div className="list-item" key={vehicle.vin} style={{ alignItems: 'center' }}>
            <div>
              <div className="dim">{vehicle.title}</div>
              <div className="muted" style={{ fontSize: 12 }}>
                {vehicle.unlimited
                  ? 'Sınırsız erişim'
                  : vehicle.status === 'expired'
                    ? 'Süre doldu'
                    : vehicle.effectiveUntil
                      ? `Bitiş: ${dateLabel(vehicle.effectiveUntil)}`
                      : 'Etkin'}
              </div>
            </div>
            <VehicleBadge vehicle={vehicle} />
          </div>
        ))}
      </div>
      <div className="form-stack">
        <label className="row" style={{ gap: 8 }}>
          <input
            type="checkbox"
            checked={trialEnabled}
            onChange={(event) => {
              setTrialEnabled(event.target.checked);
              if (event.target.checked && !trialEnd) {
                setTrialEnd(dateInputValue(addMonthsDate(new Date(), 1).getTime()));
              }
            }}
          />
          Deneme süresi etkin
        </label>
        <div className="form-grid">
          <div className="field">
            <label>Deneme bitiş tarihi</label>
            <input
              type="date"
              value={trialEnd}
              disabled={!trialEnabled}
              onChange={(event) => setTrialEnd(event.target.value)}
            />
          </div>
          <div className="field">
            <label>Üyelik bitiş tarihi (ödenmiş)</label>
            <input
              type="date"
              value={paidUntil}
              onChange={(event) => setPaidUntil(event.target.value)}
            />
          </div>
        </div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {PRESETS.map((months) => (
            <button
              key={months}
              type="button"
              className="btn ghost small"
              onClick={() => applyPreset(months)}
              disabled={busy}
            >
              + {monthsLabel(months)}
            </button>
          ))}
          <button
            type="button"
            className="btn ghost small"
            onClick={() => {
              setPaidUntil('');
              setSaved(null);
            }}
            disabled={busy}
          >
            Temizle
          </button>
        </div>
        <label className="row" style={{ gap: 8 }}>
          <input
            type="checkbox"
            checked={unlimited}
            onChange={(event) => setUnlimited(event.target.checked)}
          />
          Sınırsız erişim
        </label>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {packages.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`btn ${plan === preset.plan ? 'secondary' : 'ghost'} small`}
              onClick={() => applyPackage(preset)}
              disabled={busy}
              title={`${preset.label} · ${preset.priceLabel} · ${preset.periodLabel}`}
            >
              {preset.label} ({preset.periodLabel})
            </button>
          ))}
          {plan ? (
            <button
              type="button"
              className="btn ghost small"
              onClick={() => {
                setPlan('');
                setSaved(null);
              }}
              disabled={busy}
            >
              Paketi temizle
            </button>
          ) : null}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button
            className="btn small"
            type="button"
            disabled={busy || (trialEnabled && !trialEnd)}
            onClick={async () => {
              await onSave({
                userId: member.userId,
                trialEnabled,
                trialEnd,
                paidUntil,
                unlimited,
                plan,
              });
              setSaved('Uygulandı');
            }}
          >
            {busy ? 'Kaydediliyor…' : 'Uygula'}
          </button>
          {saved ? <span className="badge ok">{saved}</span> : null}
        </div>
      </div>
    </div>
  );
}

export function BillingScreen({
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
  const [busy, setBusy] = useState(false);
  const [defaultMonths, setDefaultMonths] = useState(
    String(data?.defaultTrialMonths ?? 1),
  );
  const [packages, setPackages] = useState<PlayProduct[]>(() => cachedPlayProducts());

  useEffect(() => {
    let active = true;
    void loadPlayProducts().then((result) => {
      if (active) setPackages(result.products);
    });
    return () => {
      active = false;
    };
  }, []);

  const run = async (action: string, payload: Record<string, string>) => {
    setMessage(null);
    setBusy(true);
    try {
      const formData = new FormData();
      for (const [key, value] of Object.entries(payload)) formData.set(key, value);
      const result = await onAction(action, formData);
      if (result.message) setMessage({ tone: 'success', text: result.message });
    } catch (error) {
      setMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : 'İşlem yapılamadı.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (localOnly || !data) {
    return (
      <div className="app">
        <main className="app-main">
          <div className="page-head">
            <h1>Üyelikler</h1>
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
                  ? 'Üyelik yönetimi sunucu bağlantılı modda çalışır.'
                  : 'Yönetici verisi alınamadı.'}
              </div>
              {localOnly ? (
                <button
                  className="btn"
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onSwitchToServer();
                    } catch (error) {
                      setMessage({
                        tone: 'error',
                        text: error instanceof Error ? error.message : 'Bağlanamadı.',
                      });
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Sunucu moduna geç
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

  return (
    <div className="app">
      <main className="app-main">
        <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Link className="btn ghost small" href="/admin">
            ← Yönetim
          </Link>
          <Link className="btn ghost small" href="/">
            Panele dön
          </Link>
        </div>
        <div className="page-head">
          <h1>Üyelikler</h1>
        </div>

        {message ? (
          <div className={`alert ${message.tone}`} style={{ marginBottom: 12 }}>
            {message.text}
          </div>
        ) : null}

        <div className="card" style={{ marginBottom: 14 }}>
          <div className="form-stack">
            <div className="dim" style={{ fontWeight: 600 }}>
              Yeni araçlar için varsayılan deneme süresi
            </div>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <input
                type="number"
                min={1}
                max={60}
                value={defaultMonths}
                onChange={(event) => setDefaultMonths(event.target.value)}
                style={{ width: 100 }}
              />
              <span className="muted">ay</span>
              <button
                className="btn secondary small"
                type="button"
                disabled={busy}
                onClick={() =>
                  void run('admin_set_default_trial', { months: defaultMonths })
                }
              >
                Kaydet
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-2">
          {data.members.map((member) => {
            const stamp = member.vehicles
              .map(
                (vehicle) =>
                  `${vehicle.status}-${vehicle.unlimited ? 1 : 0}-${vehicle.paidUntil ?? 0}-${vehicle.trialEndsAt}`,
              )
              .join('|');
            return (
              <MemberCard
                key={`${member.userId}-${stamp}`}
                member={member}
                busy={busy}
                packages={packages}
                onSave={(input) =>
                  run('admin_billing_update', {
                    userId: input.userId,
                    trialEnabled: input.trialEnabled ? '1' : '0',
                    trialEnd: input.trialEnd,
                    paidUntil: input.paidUntil,
                    unlimited: input.unlimited ? '1' : '0',
                    plan: input.plan,
                  })
                }
              />
            );
          })}
        </div>
      </main>
    </div>
  );
}

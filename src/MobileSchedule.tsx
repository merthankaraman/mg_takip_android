import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AutomationBuilder } from '@/components/AutomationBuilder';
import {
  ACTION_LABELS,
  COMPARE_LABELS,
  CONDITION_FIELD_LABELS,
  DAY_LABELS,
} from '@/lib/automation-labels';
import type { MobileActionResult, MobileScheduleData } from '@/lib/mobile-types';

type Rule = MobileScheduleData['rules'][number];
type RuleAction = Rule['actions'][number];
type RuleCondition = Rule['conditions'][number];

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_NAMES = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

function daysText(days: number[]): string {
  if (days.length === 7) return 'Her gün';
  const ordered = DAY_ORDER.filter((day) => days.includes(day));
  const key = ordered.join(',');
  if (key === '1,2,3,4,5') return 'Pzt — Cum';
  if (key === '6,0') return 'Hafta sonu';
  if (key === '1,2,3,4,5,6') return 'Pzt — Cmt';
  return ordered.map((day) => DAY_LABELS[day]).join(', ');
}

function actionText(action: RuleAction): string {
  const label = ACTION_LABELS[action.type];
  if (action.type === 'climate_on') return `${label} ${action.temperature ?? 22}°C`;
  if (action.type === 'heated_seats') {
    return `${label} ${action.seatLeft ?? 0}/${action.seatRight ?? 0}`;
  }
  if (action.type === 'heated_seats_rear') {
    return `${label} ${action.seatRearLeft ? 'sol açık' : 'sol kapalı'}, ${
      action.seatRearRight ? 'sağ açık' : 'sağ kapalı'
    }`;
  }
  if (action.type === 'steering_wheel_heat') {
    return `${label} ${action.steeringHeat ? 'aç' : 'kapat'}`;
  }
  if (action.type === 'target_soc') return `${label} %${action.targetSoc ?? 80}`;
  if (action.type === 'charge_current') {
    return `${label} ${action.currentLimitA === 0 ? 'maksimum' : `${action.currentLimitA ?? 0} A`}`;
  }
  return label;
}

function conditionText(condition: RuleCondition): string {
  return `${CONDITION_FIELD_LABELS[condition.field]} ${COMPARE_LABELS[condition.op]} ${
    condition.value
  }${condition.field === 'soc' ? '%' : '°C'}`;
}

function ruleSummary(rule: Rule): string {
  const actions = rule.actions.map(actionText).join(', ');
  const conditions = rule.conditions.map(conditionText).join(', ');
  return `${rule.name ? `${rule.name} — ` : ''}${actions}${
    conditions ? ` — ${conditions}` : ''
  }`;
}

function nextSchedule(list: Rule[]): string | null {
  const now = new Date();
  let best: { ts: number; time: string } | null = null;
  for (const rule of list) {
    if (!rule.enabled) continue;
    const [hours, minutes] = rule.time.split(':').map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) continue;
    for (let offset = 0; offset < 8; offset += 1) {
      const date = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + offset,
        hours,
        minutes,
        0,
        0,
      );
      if (!rule.days.includes(date.getDay())) continue;
      if (date.getTime() <= now.getTime()) continue;
      if (!best || date.getTime() < best.ts) best = { ts: date.getTime(), time: rule.time };
      break;
    }
  }
  if (!best) return null;
  const next = new Date(best.ts);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(today.getTime() + 86_400_000);
  const day =
    next.getFullYear() === today.getFullYear() &&
    next.getMonth() === today.getMonth() &&
    next.getDate() === today.getDate()
      ? 'Bugün'
      : next.getFullYear() === tomorrow.getFullYear() &&
          next.getMonth() === tomorrow.getMonth() &&
          next.getDate() === tomorrow.getDate()
        ? 'Yarın'
        : DAY_NAMES[next.getDay()];
  return `${day} ${best.time}`;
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

export function MobileSchedule({
  data,
  onAction,
}: {
  data: MobileScheduleData;
  onAction: (action: string, formData: FormData) => Promise<MobileActionResult>;
}) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [message, setMessage] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  useEffect(() => {
    setEditingId(null);
    setCreating(false);
    setQuickOpen(false);
  }, [data.vin]);

  const run = async (action: string, formData: FormData): Promise<boolean> => {
    setMessage(null);
    try {
      const result = await onAction(action, formData);
      if (result.message) setMessage({ tone: 'success', text: result.message });
      return true;
    } catch (error) {
      setMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : 'İşlem yapılamadı.',
      });
      return false;
    }
  };

  const formAction = (action: string) => async (formData: FormData) => {
    await run(action, formData);
  };

  const editing = editingId !== null ? data.rules.find((rule) => rule.id === editingId) ?? null : null;
  const next = nextSchedule(data.rules);
  const visibleActions = (actions: RuleAction[]) =>
    actions.filter((action) => data.allowedActions.includes(action.type));
  const planBuilder = Boolean(editing || creating);
  const quickSummary = data.quick
    ? visibleActions(data.quick.actions).map(actionText).join(', ')
    : null;

  return (
    <div className="tv">
      <div className="tv-shell tv-settings tv-schedule">
        <header className="tv-head tv-head-center">
          <Link
            className="tv-icon-btn"
            href={`/?vin=${encodeURIComponent(data.vin)}`}
            aria-label="Geri"
          >
            <BackIcon />
          </Link>
          <div className="tv-title tv-title-center">Planlama</div>
          <span className="tv-head-spacer" />
        </header>

        <div className="tv-sched-vehicle">{data.vehicleTitle}</div>
        {data.vehicles.length > 1 ? (
          <div className="chips vehicle-chips" style={{ marginBottom: 10 }}>
            {data.vehicles.map((vehicle) => (
              <Link
                key={vehicle.vin}
                href={`/schedule?vin=${encodeURIComponent(vehicle.vin)}`}
                replace
                className={`chip ${vehicle.vin === data.vin ? 'active' : ''}`}
              >
                {vehicle.title}
              </Link>
            ))}
          </div>
        ) : null}

        {message ? (
          <div
            className={`alert ${message.tone === 'error' ? 'error' : message.tone === 'success' ? 'success' : ''}`}
            style={{ marginBottom: 10 }}
          >
            {message.text}
          </div>
        ) : null}

        {!data.allowWrite ? (
          <div className="tv-sched-note">
            Yazma izni kapalıyken planlar çalışmaz. Ayarlar → Komut izni bölümünden açabilirsiniz.
          </div>
        ) : null}

        <div className="tv-sched-toolbar">
          {planBuilder ? (
            <button
              type="button"
              className="tv-sched-new"
              onClick={() => {
                setCreating(false);
                setEditingId(null);
              }}
            >
              Formu kapat
            </button>
          ) : (
            <button
              type="button"
              className="tv-sched-new"
              onClick={() => {
                setEditingId(null);
                setCreating(true);
              }}
            >
              Yeni plan oluştur
            </button>
          )}
        </div>

        {planBuilder ? (
          <section className="tv-sched-builder-card">
            <div className="tv-sched-builder-head">
              <h2>{editing ? 'Planı düzenle' : 'Yeni plan'}</h2>
            </div>
            <div className="tv-sched-builder">
              <AutomationBuilder
                key={editing ? `edit-${editing.id}` : `new-${data.rules.length}`}
                vin={data.vin}
                minTemp={data.minTemp}
                maxTemp={data.maxTemp}
                action={async (formData) => {
                  const ok = await run(editing ? 'automation_update' : 'automation_create', formData);
                  if (ok) {
                    setCreating(false);
                    setEditingId(null);
                  }
                }}
                automationId={editing?.id}
                initialName={editing?.name ?? ''}
                initialActions={editing ? visibleActions(editing.actions) : undefined}
                initialConditions={editing?.conditions}
                initialTime={editing?.time}
                initialDays={editing?.days}
                initialEnabled={editing?.enabled}
                allowedActions={data.allowedActions}
                submitLabel={editing ? 'Değişiklikleri kaydet' : 'Planı kaydet'}
                inline
              />
              {editing ? (
                <form
                  className="tv-sched-delete"
                  onSubmit={(event) => {
                    if (!window.confirm('Bu plan silinsin mi?')) {
                      event.preventDefault();
                      return;
                    }
                    event.preventDefault();
                    const formData = new FormData(event.currentTarget);
                    void run('automation_delete', formData).then(() => {
                      setEditingId(null);
                    });
                  }}
                >
                  <input type="hidden" name="vin" value={data.vin} />
                  <input type="hidden" name="id" value={editing.id} />
                  <input type="hidden" name="inline" value="1" />
                  <button type="submit" className="btn danger small">
                    Planı sil
                  </button>
                </form>
              ) : null}
            </div>
          </section>
        ) : null}

        <section className="tv-sched-section">
          <div className="tv-sched-head">
            <div>
              <h2>Otomasyonlar</h2>
              <p>{next ? `Sıradaki: ${next}` : 'Etkin plan yok'}</p>
            </div>
          </div>
          {data.rules.length === 0 ? (
            <div className="tv-sched-empty">
              Henüz plan yok. Yeni plan oluştur ile ekleyebilirsiniz.
            </div>
          ) : (
            <div className="tv-sched-list">
              {data.rules.map((rule) => (
                <div className="tv-sched-card" key={rule.id}>
                  <button
                    type="button"
                    className="tv-sched-main"
                    style={{
                      background: 'none',
                      border: 0,
                      textAlign: 'left',
                      font: 'inherit',
                      color: 'inherit',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      setCreating(false);
                      setEditingId(rule.id);
                    }}
                  >
                    <b>{daysText(rule.days)}</b>
                    <span className="tv-sched-time">{rule.time}</span>
                    <small>{ruleSummary(rule)}</small>
                  </button>
                  <form action={formAction('automation_toggle')}>
                    <input type="hidden" name="vin" value={data.vin} />
                    <input type="hidden" name="id" value={rule.id} />
                    <input type="hidden" name="enabled" value={rule.enabled ? '0' : '1'} />
                    <input type="hidden" name="inline" value="1" />
                    <button
                      type="submit"
                      className={`tv-switch${rule.enabled ? ' is-on' : ''}`}
                      aria-pressed={rule.enabled}
                      aria-label={rule.enabled ? 'Planı duraklat' : 'Planı etkinleştir'}
                    />
                  </form>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="tv-sched-section">
          <div className="tv-sched-head">
            <div>
              <h2>Hızlı başlat</h2>
              <p>{data.quick ? data.quick.name : 'Panel kısayolu ayarlı değil'}</p>
            </div>
            {quickOpen ? (
              <button
                type="button"
                className="tv-sched-new"
                onClick={() => setQuickOpen(false)}
              >
                Kapat
              </button>
            ) : null}
          </div>
          {quickOpen ? (
            <div className="tv-sched-builder-card">
              <div className="tv-sched-builder">
                <AutomationBuilder
                  key={`quick-${data.vin}-${data.quick ? 'on' : 'off'}`}
                  mode="quick"
                  vin={data.vin}
                  minTemp={data.minTemp}
                  maxTemp={data.maxTemp}
                  action={async (formData) => {
                    const ok = await run('quick_save', formData);
                    if (ok) setQuickOpen(false);
                  }}
                  initialName={data.quick?.name ?? 'Hızlı başlat'}
                  initialActions={data.quick ? visibleActions(data.quick.actions) : []}
                  allowedActions={data.allowedActions}
                  submitLabel="Kısayolu kaydet"
                  inline
                />
                {data.quick ? (
                  <form
                    onSubmit={(event) => {
                      if (!window.confirm('Panel kısayolu kaldırılsın mı?')) {
                        event.preventDefault();
                        return;
                      }
                      event.preventDefault();
                      const formData = new FormData(event.currentTarget);
                      void run('quick_clear', formData).then(() => setQuickOpen(false));
                    }}
                    style={{ marginTop: 10 }}
                  >
                    <input type="hidden" name="vin" value={data.vin} />
                    <input type="hidden" name="inline" value="1" />
                    <button type="submit" className="btn ghost small">
                      Kısayolu kaldır
                    </button>
                  </form>
                ) : null}
              </div>
            </div>
          ) : data.quick ? (
            <div className="tv-sched-list">
              <div className="tv-sched-card">
                <button
                  type="button"
                  className="tv-sched-main"
                  style={{
                    background: 'none',
                    border: 0,
                    textAlign: 'left',
                    font: 'inherit',
                    color: 'inherit',
                    cursor: 'pointer',
                  }}
                  onClick={() => setQuickOpen(true)}
                >
                  <b>{data.quick.name}</b>
                  <span className="tv-sched-time">Kısayol</span>
                  <small>{quickSummary || 'Aksiyon yok'}</small>
                </button>
              </div>
            </div>
          ) : (
            <div className="tv-sched-empty">
              Panelin üstündeki hızlı düğme için bir kısayol oluşturun.
              <div>
                <button
                  type="button"
                  className="tv-sched-linkbtn"
                  onClick={() => setQuickOpen(true)}
                >
                  Kısayol oluştur
                </button>
              </div>
            </div>
          )}
        </section>

        <details className="tv-sched-section tv-sched-fold">
          <summary className="tv-sched-head">
            <div>
              <h2>Araç zamanlayıcıları</h2>
              <p>Araç kendi planı — deneysel</p>
            </div>
            <span className="tv-chev" aria-hidden />
          </summary>
          <div className="tv-sched-list">
            <div className="tv-sched-timer">
              <div className="tv-sched-timer-head">
                <b>Planlı şarj</b>
                <span>Aracın kendi şarj zamanlayıcısı</span>
              </div>
              <div className="tv-sched-timer-row">
                <form action={formAction('command')}>
                  <input type="hidden" name="vin" value={data.vin} />
                  <input type="hidden" name="inline" value="1" />
                  <input type="hidden" name="command" value="schedule_charging" />
                  <input type="hidden" name="scheduleEnabled" value="1" />
                  <input
                    type="time"
                    name="scheduleStart"
                    defaultValue="22:00"
                    aria-label="Şarj başlangıç saati"
                  />
                  <input
                    type="time"
                    name="scheduleEnd"
                    defaultValue="06:00"
                    aria-label="Şarj bitiş saati"
                  />
                  <button
                    className="btn secondary small"
                    type="submit"
                    disabled={!data.allowWrite}
                  >
                    Etkinleştir
                  </button>
                </form>
                <form action={formAction('command')}>
                  <input type="hidden" name="vin" value={data.vin} />
                  <input type="hidden" name="inline" value="1" />
                  <input type="hidden" name="command" value="schedule_charging" />
                  <input type="hidden" name="scheduleEnabled" value="0" />
                  <button className="btn ghost small" type="submit" disabled={!data.allowWrite}>
                    Kapat
                  </button>
                </form>
              </div>
            </div>

            <div className="tv-sched-timer">
              <div className="tv-sched-timer-head">
                <b>Planlı pil ısıtma</b>
                <span>Aracın kendi pil ısıtma zamanlayıcısı</span>
              </div>
              <div className="tv-sched-timer-row">
                <form action={formAction('command')}>
                  <input type="hidden" name="vin" value={data.vin} />
                  <input type="hidden" name="inline" value="1" />
                  <input type="hidden" name="command" value="schedule_battery_heat" />
                  <input type="hidden" name="scheduleEnabled" value="1" />
                  <input
                    type="time"
                    name="scheduleStart"
                    defaultValue="07:00"
                    aria-label="Pil ısıtma saati"
                  />
                  <button
                    className="btn secondary small"
                    type="submit"
                    disabled={!data.allowWrite}
                  >
                    Etkinleştir
                  </button>
                </form>
                <form action={formAction('command')}>
                  <input type="hidden" name="vin" value={data.vin} />
                  <input type="hidden" name="inline" value="1" />
                  <input type="hidden" name="command" value="schedule_battery_heat" />
                  <input type="hidden" name="scheduleEnabled" value="0" />
                  <button className="btn ghost small" type="submit" disabled={!data.allowWrite}>
                    Kapat
                  </button>
                </form>
              </div>
            </div>
          </div>
        </details>

        <p className="footer-note">
          Planlar sunucu saatine göre çalışır; yazma izni kapalıyken komut gönderilmez.
        </p>
      </div>
    </div>
  );
}

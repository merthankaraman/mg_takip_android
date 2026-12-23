'use client';

import { useState, type ReactNode } from 'react';
import { CommandButton } from './CommandButton';
import { ACTION_LABELS, COMPARE_LABELS, CONDITION_FIELD_LABELS } from '@/lib/automation-labels';

const ACTION_TYPES = Object.keys(ACTION_LABELS) as (keyof typeof ACTION_LABELS)[];
const CONDITION_FIELDS = Object.keys(CONDITION_FIELD_LABELS) as (keyof typeof CONDITION_FIELD_LABELS)[];
const OPS = Object.keys(COMPARE_LABELS) as (keyof typeof COMPARE_LABELS)[];

interface ActionRow {
  type: keyof typeof ACTION_LABELS;
  temperature: number;
  seatLeft: number;
  seatRight: number;
  seatRearLeft: number;
  seatRearRight: number;
  steeringHeat: number;
  targetSoc: number;
  currentLimitA: number;
}

interface ConditionRow {
  field: keyof typeof CONDITION_FIELD_LABELS;
  op: keyof typeof COMPARE_LABELS;
  value: number;
}

const blankAction = (type: keyof typeof ACTION_LABELS = 'charge_start'): ActionRow => ({
  type,
  temperature: 22,
  seatLeft: 0,
  seatRight: 0,
  seatRearLeft: 0,
  seatRearRight: 0,
  steeringHeat: 0,
  targetSoc: 80,
  currentLimitA: 16,
});

const blankCondition = (): ConditionRow => ({ field: 'soc', op: 'lt', value: 50 });

const DAY_LABELS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
// Display order: Monday first, Sunday last.
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [0, 6];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export function AutomationBuilder({
  vin,
  minTemp,
  maxTemp,
  action,
  mode = 'automation',
  initialName = '',
  initialActions = [],
  initialConditions = [],
  initialTime = '08:00',
  initialDays = [1, 2, 3, 4, 5],
  initialEnabled = true,
  automationId,
  submitLabel,
  allowedActions,
  secondary,
  inline = false,
}: {
  vin: string;
  minTemp: number;
  maxTemp: number;
  action: (formData: FormData) => Promise<void>;
  mode?: 'automation' | 'quick';
  initialName?: string;
  initialActions?: Partial<ActionRow>[];
  initialConditions?: ConditionRow[];
  initialTime?: string;
  initialDays?: number[];
  initialEnabled?: boolean;
  automationId?: number;
  submitLabel?: string;
  /** Extra button rendered next to the save button (same form). */
  secondary?: ReactNode;
  /** Action types the current car can actually run. */
  allowedActions?: string[];
  /** Submit without leaving the page (no redirect after saving). */
  inline?: boolean;
}) {
  const quick = mode === 'quick';
  const actionTypes = allowedActions
    ? ACTION_TYPES.filter((type) => allowedActions.includes(type))
    : ACTION_TYPES;
  const [actions, setActions] = useState<ActionRow[]>(
    initialActions.length > 0
      ? initialActions.map((row) => ({ ...blankAction(row.type), ...row }))
      : [blankAction(quick ? 'climate_on' : 'charge_start')],
  );
  const [conditions, setConditions] = useState<ConditionRow[]>(initialConditions);
  const [days, setDays] = useState<number[]>(initialDays);

  const updateAction = (index: number, patch: Partial<ActionRow>) =>
    setActions((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const updateCondition = (index: number, patch: Partial<ConditionRow>) =>
    setConditions((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const payload = JSON.stringify({
    actions,
    conditions,
  });

  return (
    <form action={action} className="form-stack">
      <input type="hidden" name="vin" value={vin} />
      {quick || inline ? <input type="hidden" name="inline" value="1" /> : null}
      {automationId !== undefined ? (
        <input type="hidden" name="id" value={automationId} />
      ) : null}
      <input type="hidden" name="payload" value={payload} />

      <div className={quick ? '' : 'form-grid'}>
        <div className="field">
          <label htmlFor="autoName">{quick ? 'Kısayol adı' : 'Otomasyon adı'}</label>
          <input
            id="autoName"
            name="name"
            defaultValue={initialName}
            placeholder={quick ? 'Örn. Isıt ve aç' : 'Örn. Akşam hazırlığı'}
            required={quick}
          />
        </div>
        {!quick ? (
          <div className="field">
            <label htmlFor="autoTime">Saat</label>
            <input id="autoTime" name="time" type="time" defaultValue={initialTime} required />
          </div>
        ) : null}
      </div>

      {!quick ? (
        <div className="day-field">
          <div className="day-head">
            <span className="label">Günler</span>
            <div className="day-quick">
              <button type="button" onClick={() => setDays(WEEKDAYS)}>
                Hafta içi
              </button>
              <button type="button" onClick={() => setDays(WEEKEND)}>
                Hafta sonu
              </button>
              <button type="button" onClick={() => setDays(ALL_DAYS)}>
                Her gün
              </button>
              <button type="button" onClick={() => setDays([])}>
                Temizle
              </button>
            </div>
          </div>
          <div className="day-picker">
            {DAY_ORDER.map((day) => {
              const on = days.includes(day);
              return (
                <label className={`day-btn${on ? ' on' : ''}`} key={day}>
                  <input
                    type="checkbox"
                    name="days"
                    value={day}
                    checked={on}
                    onChange={() =>
                      setDays((prev) =>
                        prev.includes(day)
                          ? prev.filter((value) => value !== day)
                          : [...prev, day].sort(),
                      )
                    }
                  />
                  <span>{DAY_LABELS[day]}</span>
                </label>
              );
            })}
          </div>
        </div>
      ) : null}

      {!quick ? (
        <div>
          <div className="row between" style={{ marginBottom: 6 }}>
            <div>
              <div className="label">Koşullar</div>
              <div className="muted">Boşsa sadece saat/gün çalışır. Hepsi sağlanmalı.</div>
            </div>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setConditions((rows) => [...rows, blankCondition()])}
            >
              + Koşul
            </button>
          </div>
          {conditions.length === 0 ? (
            <div className="muted">Koşul yok.</div>
          ) : (
            <div className="form-stack">
              {conditions.map((row, index) => (
                <div className="row" key={`condition-${index}`} style={{ gap: 6 }}>
                  <select
                    value={row.field}
                    onChange={(event) =>
                      updateCondition(index, {
                        field: event.target.value as ConditionRow['field'],
                      })
                    }
                  >
                    {CONDITION_FIELDS.map((field) => (
                      <option key={field} value={field}>
                        {CONDITION_FIELD_LABELS[field]}
                      </option>
                    ))}
                  </select>
                  <select
                    className="condition-op-select"
                    value={row.op}
                    onChange={(event) =>
                      updateCondition(index, { op: event.target.value as ConditionRow['op'] })
                    }
                  >
                    {OPS.map((op) => (
                      <option key={op} value={op}>
                        {COMPARE_LABELS[op]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    value={row.value}
                    onChange={(event) =>
                      updateCondition(index, { value: Number(event.target.value) })
                    }
                    style={{ width: 90 }}
                  />
                  <span className="muted">{row.field === 'soc' ? '%' : '°C'}</span>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() =>
                      setConditions((rows) => rows.filter((_, i) => i !== index))
                    }
                  >
                    Kaldır
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      <div>
        <div className="row between" style={{ marginBottom: 6 }}>
          <div>
            <div className="label">Aksiyonlar</div>
            <div className="muted">Sırayla komut kuyruğuna eklenir.</div>
          </div>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setActions((rows) => [...rows, blankAction()])}
          >
            + Aksiyon
          </button>
        </div>
        <div className="form-stack">
          {actions.map((row, index) => (
            <div key={`action-${index}`} style={{ borderTop: index ? '1px solid var(--border-soft)' : undefined, paddingTop: index ? 10 : 0 }}>
              <div className="row" style={{ gap: 6, alignItems: 'flex-end' }}>
                <div className="field" style={{ flex: 1, minWidth: 160 }}>
                  <label>Aksiyon</label>
                  <select
                    value={row.type}
                    onChange={(event) =>
                      updateAction(index, { type: event.target.value as ActionRow['type'] })
                    }
                  >
                    {actionTypes.map((type) => (
                      <option key={type} value={type}>
                        {ACTION_LABELS[type]}
                      </option>
                    ))}
                  </select>
                </div>

                {row.type === 'climate_on' ? (
                  <div className="field" style={{ width: 110 }}>
                    <label>Sıcaklık</label>
                    <select
                      value={row.temperature}
                      onChange={(event) =>
                        updateAction(index, { temperature: Number(event.target.value) })
                      }
                    >
                      {Array.from({ length: maxTemp - minTemp + 1 }, (_, i) => minTemp + i).map(
                        (value) => (
                          <option key={value} value={value}>
                            {value} °C
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                ) : null}

                {row.type === 'heated_seats' ? (
                  <>
                    <div className="field" style={{ width: 100 }}>
                      <label>Sol ön</label>
                      <select
                        value={row.seatLeft}
                        onChange={(event) =>
                          updateAction(index, { seatLeft: Number(event.target.value) })
                        }
                      >
                        {[0, 1, 2, 3].map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field" style={{ width: 100 }}>
                      <label>Sağ ön</label>
                      <select
                        value={row.seatRight}
                        onChange={(event) =>
                          updateAction(index, { seatRight: Number(event.target.value) })
                        }
                      >
                        {[0, 1, 2, 3].map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                ) : null}

                {row.type === 'heated_seats_rear' ? (
                  <>
                    <div className="field" style={{ width: 100 }}>
                      <label>Sol arka</label>
                      <select
                        value={row.seatRearLeft}
                        onChange={(event) =>
                          updateAction(index, { seatRearLeft: Number(event.target.value) })
                        }
                      >
                        <option value={0}>Kapalı</option>
                        <option value={1}>Açık</option>
                      </select>
                    </div>
                    <div className="field" style={{ width: 100 }}>
                      <label>Sağ arka</label>
                      <select
                        value={row.seatRearRight}
                        onChange={(event) =>
                          updateAction(index, { seatRearRight: Number(event.target.value) })
                        }
                      >
                        <option value={0}>Kapalı</option>
                        <option value={1}>Açık</option>
                      </select>
                    </div>
                  </>
                ) : null}

                {row.type === 'steering_wheel_heat' ? (
                  <div className="field" style={{ width: 110 }}>
                    <label>Durum</label>
                    <select
                      value={row.steeringHeat}
                      onChange={(event) =>
                        updateAction(index, { steeringHeat: Number(event.target.value) })
                      }
                    >
                      <option value={1}>Aç</option>
                      <option value={0}>Kapat</option>
                    </select>
                  </div>
                ) : null}

                {row.type === 'target_soc' ? (
                  <div className="field" style={{ width: 100 }}>
                    <label>Hedef</label>
                    <select
                      value={row.targetSoc}
                      onChange={(event) =>
                        updateAction(index, { targetSoc: Number(event.target.value) })
                      }
                    >
                      {[40, 50, 60, 70, 80, 90, 100].map((value) => (
                        <option key={value} value={value}>
                          %{value}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                {row.type === 'charge_current' ? (
                  <div className="field" style={{ width: 110 }}>
                    <label>Akım</label>
                    <select
                      value={row.currentLimitA}
                      onChange={(event) =>
                        updateAction(index, { currentLimitA: Number(event.target.value) })
                      }
                    >
                      <option value={6}>6 A</option>
                      <option value={8}>8 A</option>
                      <option value={16}>16 A</option>
                      <option value={0}>Maks</option>
                    </select>
                  </div>
                ) : null}

                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => setActions((rows) => rows.filter((_, i) => i !== index))}
                  disabled={actions.length === 1}
                >
                  Kaldır
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {!quick ? (
        <label className="row" style={{ fontSize: 13, color: 'var(--text-dim)' }}>
          <input type="checkbox" name="enabled" defaultChecked={initialEnabled} />
          Etkin
        </label>
      ) : null}

      <div className="row">
        <CommandButton className="btn small" pendingLabel="Kaydediliyor…">
          {submitLabel ?? (quick ? 'Kısayolu kaydet' : 'Otomasyon ekle')}
        </CommandButton>
        {secondary}
      </div>
    </form>
  );
}

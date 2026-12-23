'use client';

import { useState } from 'react';

function minuteLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} dk`;
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours} saat` : `${Math.floor(hours)} sa ${minutes % 60} dk`;
}

/**
 * One selector per polling mode. Adds an explicit "Özel…" option that reveals a
 * number field, instead of forcing a number input plus a separate off switch.
 */
export function IntervalSelect({
  name,
  label,
  current,
  off = false,
  presets,
  allowOff = true,
  max = 1440,
  min = 5,
  icon,
  hint,
  tone,
}: {
  name: string;
  label: string;
  current: number;
  off?: boolean;
  presets: number[];
  allowOff?: boolean;
  max?: number;
  min?: number;
  icon?: string;
  hint?: string;
  tone?: 'idle' | 'charging' | 'powered' | 'holiday' | 'cache' | 'retention';
}) {
  const inPresets = presets.includes(current);
  const [mode, setMode] = useState(off ? 'off' : inPresets ? String(current) : 'custom');

  return (
    <div className={`poll-mode ${tone ?? ''}`}>
      <label className="poll-mode-title" htmlFor={name}>
        {icon ? <span aria-hidden>{icon}</span> : null}
        {label}
      </label>
      {hint ? <div className="poll-mode-hint">{hint}</div> : null}
      <select id={name} name={name} value={mode} onChange={(event) => setMode(event.target.value)}>
        {allowOff ? <option value="off">Kapalı</option> : null}
        {presets.map((minutes) => (
          <option key={minutes} value={minutes}>
            {minuteLabel(minutes)}
          </option>
        ))}
        <option value="custom">Özel…</option>
      </select>
      {mode === 'custom' ? (
        <input
          type="number"
          name={`${name}Custom`}
          min={min}
          max={max}
          defaultValue={current}
          placeholder="dakika"
          onBlur={(event) => {
            const input = event.currentTarget;
            const value = Number(input.value);
            if (input.value.trim() === '' || !Number.isFinite(value)) {
              input.value = String(Math.max(min, Math.min(max, current)));
              return;
            }
            input.value = String(Math.min(max, Math.max(min, Math.round(value))));
          }}
        />
      ) : null}
    </div>
  );
}

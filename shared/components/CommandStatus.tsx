'use client';

import { useEffect, useState } from 'react';
import type { CommandStatusInfo } from '@/lib/commands/verify';

/** One-line feedback for the last vehicle command: busy, confirmed or failed. */
export function CommandStatus({ status }: { status?: CommandStatusInfo | null }) {
  const [visible, setVisible] = useState(true);
  const statusKey = status
    ? `${status.status}:${status.finishedAt ?? ''}:${status.message ?? ''}`
    : '';

  useEffect(() => {
    if (!status) {
      setVisible(true);
      return;
    }
    if (status.active) {
      setVisible(true);
      return;
    }
    setVisible(true);
    const duration = status.status === 'demo' ? 2_000 : 4_000;
    const elapsed = status.finishedAt ? Date.now() - status.finishedAt : 0;
    const delay = Math.max(0, duration - elapsed);
    const timer = window.setTimeout(() => setVisible(false), delay);
    return () => window.clearTimeout(timer);
    // statusKey captures the status, finish time and message that matter for the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusKey]);

  if (!status || !visible) return null;
  const done = status.status === 'done' || status.status === 'demo';
  const tone = status.active ? 'is-busy' : done ? 'is-done' : 'is-error';
  const activeText =
    status.status === 'verifying'
      ? 'Komut gönderildi, arabadan durum okunuyor'
      : status.status === 'running'
        ? (status.message ?? 'Komut gönderiliyor')
        : (status.message ?? 'Komut sıraya alındı');
  const text = status.active
    ? activeText
    : (status.message ?? (done ? `${status.label} tamamlandı.` : `${status.label} tamamlanamadı.`));

  return (
    <div className={`tv-cmd-status ${tone}`} role="status" aria-live="polite">
      {status.active ? (
        <span className="spinner" aria-hidden />
      ) : (
        <span className="tv-cmd-glyph" aria-hidden>
          {done ? '✓' : '!'}
        </span>
      )}
      <span>{text}</span>
    </div>
  );
}

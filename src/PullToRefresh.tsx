import { useEffect, useRef, useState } from 'react';

const TRIGGER_PX = 56;
const MAX_PULL = 88;
const MIN_BUSY_MS = 700;

/**
 * Mobile pull-to-refresh for the app. Native overscroll is contained with
 * `overscroll-behavior-y`, and releasing the pull dispatches `mgt:refresh`
 * which triggers the same sync as the manual refresh action.
 */
export function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const pullRef = useRef(0);
  const startY = useRef<number | null>(null);
  const pulling = useRef(false);

  useEffect(() => {
    const setDistance = (value: number) => {
      pullRef.current = value;
      setPull(value);
    };

    const scrollTop = () =>
      window.scrollY ||
      document.documentElement.scrollTop ||
      document.body.scrollTop ||
      0;

    const onStart = (event: TouchEvent) => {
      if (busy || scrollTop() > 1 || event.touches.length !== 1) return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          'input, textarea, select, button, a, [role="slider"], [role="button"], .chart-box, .zoom-bar-wrap, .zoom-bar, .charge-track, .tv-home-charge-bar, .tv-limit-track',
        )
      ) {
        return;
      }
      startY.current = event.touches[0].clientY;
      pulling.current = true;
    };
    const onMove = (event: TouchEvent) => {
      if (!pulling.current || startY.current === null) return;
      const dy = event.touches[0].clientY - startY.current;
      if (dy <= 0) {
        setDistance(0);
        return;
      }
      if (scrollTop() > 1) {
        pulling.current = false;
        setDistance(0);
        return;
      }
      event.preventDefault();
      setDistance(Math.min(MAX_PULL, dy * 0.55));
    };
    const onEnd = async () => {
      if (!pulling.current) return;
      pulling.current = false;
      const distance = pullRef.current;
      setDistance(0);
      if (distance < TRIGGER_PX || busy) return;
      setBusy(true);
      const startedAt = Date.now();
      try {
        window.dispatchEvent(new Event('mgt:refresh'));
      } finally {
        const remaining = MIN_BUSY_MS - (Date.now() - startedAt);
        if (remaining > 0) {
          await new Promise((resolve) => setTimeout(resolve, remaining));
        }
        setBusy(false);
      }
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [busy]);

  if (!busy && pull === 0) return null;

  return (
    <div
      className="pull-refresh"
      style={{ transform: `translate(-50%, ${busy ? 18 : Math.min(pull, 72)}px)` }}
      aria-live="polite"
    >
      {busy ? (
        <>
          <span className="pull-spinner" /> Güncelleniyor…
        </>
      ) : pull >= TRIGGER_PX ? (
        'Bırak, güncelle'
      ) : (
        'Aşağı çek'
      )}
    </div>
  );
}

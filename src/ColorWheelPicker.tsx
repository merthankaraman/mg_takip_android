import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { hexToHsv, hsvToHex, vehicleColorHex } from '@/lib/vehicle-color';

export function ColorWheelPicker({
  vin,
  autoColour,
  colourHex,
  manualHex,
  action,
}: {
  vin: string;
  autoColour: string | null;
  colourHex: string;
  manualHex: string | null;
  action: (formData: FormData) => Promise<void> | void;
}) {
  const [hsv, setHsv] = useState(() => hexToHsv(manualHex ?? colourHex));
  const [hexDraft, setHexDraft] = useState(() => (manualHex ?? colourHex).toUpperCase());
  const hexEditing = useRef(false);
  const dragging = useRef(false);
  const wheelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHsv(hexToHsv(manualHex ?? colourHex));
    setHexDraft((manualHex ?? colourHex).toUpperCase());
    hexEditing.current = false;
  }, [manualHex, colourHex]);

  const selectedHex = hsvToHex(hsv.h, hsv.s, hsv.v);

  useEffect(() => {
    if (!hexEditing.current) setHexDraft(selectedHex.toUpperCase());
  }, [selectedHex]);
  const autoHex = vehicleColorHex(autoColour);
  const fullBrightHex = hsvToHex(hsv.h, hsv.s, 1);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const element = wheelRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const radius = Math.min(rect.width, rect.height) / 2;
    if (radius <= 0) return;
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const distance = Math.min(radius, Math.hypot(dx, dy));
    const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    const sat = Math.min(1, distance / radius);
    setHsv((current) => ({ ...current, h: hue, s: sat }));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragging.current = true;
    try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch {}
    updateFromPointer(event.clientX, event.clientY);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    event.preventDefault();
    updateFromPointer(event.clientX, event.clientY);
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Pointer capture may already be released when the gesture ends outside the wheel.
    }
  };

  const onWheelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let next = { ...hsv };
    if (event.key === 'ArrowLeft') next.h = (next.h - 5 + 360) % 360;
    else if (event.key === 'ArrowRight') next.h = (next.h + 5) % 360;
    else if (event.key === 'ArrowUp') next.s = Math.min(1, next.s + 0.05);
    else if (event.key === 'ArrowDown') next.s = Math.max(0, next.s - 0.05);
    else return;
    event.preventDefault();
    setHsv(next);
  };

  const markerLeft = 50 + Math.cos((hsv.h * Math.PI) / 180) * hsv.s * 50;
  const markerTop = 50 + Math.sin((hsv.h * Math.PI) / 180) * hsv.s * 50;

  return (
    <div className="color-wheel-picker">
      <div className="color-wheel-row">
        <div
          ref={wheelRef}
          className="color-wheel-disc"
          role="slider"
          tabIndex={0}
          aria-label="Renk tekeri"
          aria-valuetext={`Ton ${Math.round(hsv.h)}°, doygunluk %${Math.round(hsv.s * 100)}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onKeyDown={onWheelKeyDown}
        >
          <span
            className="color-wheel-marker"
            style={{
              left: `${markerLeft}%`,
              top: `${markerTop}%`,
              background: selectedHex,
            }}
            aria-hidden
          />
        </div>
        <div className="color-wheel-preview">
          <span
            className="color-wheel-swatch"
            style={{ background: selectedHex }}
            aria-hidden
          />
          <div>
            <div className="color-wheel-preview-label">Seçilen renk</div>
            <input
              className="color-wheel-hex color-wheel-hex-input"
              value={hexDraft}
              onChange={(event) => {
                const typed = event.target.value.toUpperCase().replace(/[^#0-9A-F]/g, '');
                const candidate = (typed.startsWith('#') ? typed : `#${typed}`).slice(0, 7);
                setHexDraft(candidate);
                if (/^#[0-9A-F]{6}$/.test(candidate)) {
                  setHsv(hexToHsv(candidate.toLowerCase()));
                }
              }}
              onFocus={(event) => {
                hexEditing.current = true;
                event.currentTarget.select();
              }}
              onBlur={() => {
                hexEditing.current = false;
                setHexDraft(selectedHex.toUpperCase());
              }}
              aria-label="Renk kodu"
              title="Renk kodunu düzenlemek için dokunun"
              placeholder="#RRGGBB"
              inputMode="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={7}
            />
            <div className="color-wheel-auto">
              Otomatik: {autoColour ? `${autoColour} (${autoHex.toUpperCase()})` : autoHex.toUpperCase()}
            </div>
          </div>
        </div>
      </div>

      <label className="color-wheel-brightness">
        <span className="color-wheel-brightness-head">
          <span>Parlaklık</span>
          <b>%{Math.round(hsv.v * 100)}</b>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(hsv.v * 100)}
          onChange={(event) =>
            setHsv((current) => ({ ...current, v: Number(event.target.value) / 100 }))
          }
          style={{ '--wheel-bright': fullBrightHex } as CSSProperties}
          aria-label="Parlaklık"
        />
      </label>

      <div className="color-wheel-actions">
        <form action={action}>
          <input type="hidden" name="vin" value={vin} />
          <input type="hidden" name="color" value={selectedHex} />
          <button className="btn small" type="submit">
            Rengi kaydet
          </button>
        </form>
        {manualHex ? (
          <form action={action}>
            <input type="hidden" name="vin" value={vin} />
            <input type="hidden" name="color" value="auto" />
            <button className="btn ghost small" type="submit">
              Otomatik renge dön
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}


import type { CSSProperties, ReactNode } from 'react';

export function Card({
  title,
  action,
  children,
  className = '',
  style,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <section className={`card ${className}`} style={style}>
      {title || action ? (
        <div className="card-head">
          {title ? <h2>{title}</h2> : null}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  unit,
  hint,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: string;
}) {
  return (
    <div className="stat">
      <span className="label">{label}</span>
      <span className="value">
        {value}
        {unit ? <small>{unit}</small> : null}
      </span>
      {hint ? <span className="muted">{hint}</span> : null}
    </div>
  );
}

export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'ok' | 'warn' | 'danger';
  children: ReactNode;
}) {
  return <span className={`badge ${tone === 'neutral' ? '' : tone}`}>{children}</span>;
}

export function Alert({ tone = 'info', children }: { tone?: 'info' | 'error' | 'success'; children: ReactNode }) {
  return <div className={`alert ${tone === 'info' ? '' : tone}`}>{children}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Kv({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="kv">
      <span>{label}</span>
      <span>{children}</span>
    </div>
  );
}

export function SectionTitle({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <div className="section-title" id={id}>
      {children}
    </div>
  );
}

export function Legend({
  items,
  time,
}: {
  items: { label: string; color: string; value?: string }[];
  /** Hovered moment, shown on its own line above the items. */
  time?: string | null;
}) {
  return (
    <div className="legend">
      {time ? <div className="legend-time">{time}</div> : null}
      <div className="legend-items">
        {items.map((item) => (
          <span key={item.label}>
            <i className="dot" style={{ background: item.color }} />
            {item.label}
            {item.value ? <b> {item.value}</b> : null}
          </span>
        ))}
      </div>
    </div>
  );
}

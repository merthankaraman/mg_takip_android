const LOCALE = 'tr-TR';

export function fixed(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toFixed(decimals);
}

export function timeAgo(ts?: number | null): string {
  if (!ts) return '—';
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'az önce';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes} dk önce`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} sa ${minutes % 60} dk önce`;
  const days = Math.floor(hours / 24);
  return `${days} gün önce`;
}

export function clock(ts?: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString(LOCALE, {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}


export function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
}

/** Turkish locative suffix for a clock time ("00:01'de", "00:03'te", "00:06'da"). */
export function timeSuffix(time: string): string {
  const last = time.trim().slice(-1);
  if (['1', '2', '7', '8'].includes(last)) return "'de";
  if (['3', '4', '5'].includes(last)) return "'te";
  return "'da";
}

export function bytesLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function durationLabel(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '—';
  if (minutes < 60) return `${Math.round(minutes)} dk`;
  return `${Math.floor(minutes / 60)} sa ${Math.round(minutes % 60)} dk`;
}

export function hoursLabel(hours: number | null | undefined): string {
  if (hours === null || hours === undefined) return '—';
  const whole = Math.floor(hours);
  const minutes = Math.round((hours - whole) * 60);
  if (whole === 0) return `${minutes} dk`;
  return `${whole} sa ${minutes} dk`;
}

export function maskUsername(username: string, isEmail: boolean): string {
  if (isEmail) {
    const [local, domain] = username.split('@');
    if (!domain) return username;
    return `${local.slice(0, 2)}${'*'.repeat(Math.max(1, local.length - 2))}@${domain}`;
  }
  const digits = username.replace(/\D/g, '');
  return digits.length > 4 ? `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}` : username;
}

export function nextPollLabel(nextAt: number | null, now = Date.now()): string {
  if (!nextAt) return '—';
  const diff = nextAt - now;
  if (diff < 60_000) return 'şimdi';
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `${minutes} dk`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 > 0 ? `${hours} sa ${minutes % 60} dk` : `${hours} sa`;
}


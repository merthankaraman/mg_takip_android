import { Capacitor } from '@capacitor/core';

type SqlParam = string | number | null;
interface Statement {
  sql: string;
  params?: SqlParam[];
}

const FALLBACK_PREFIX = 'mgt_local_';

function nativeDb() {
  return window.Capacitor?.Plugins?.MgtLocalDb;
}

function nativeSecure() {
  return window.Capacitor?.Plugins?.MgtSecureStore;
}

function fallbackKv(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(`${FALLBACK_PREFIX}kv`) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function saveFallbackKv(value: Record<string, string>): void {
  try {
    localStorage.setItem(`${FALLBACK_PREFIX}kv`, JSON.stringify(value));
  } catch {
    // best-effort
  }
}

function fallbackSamples(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(`${FALLBACK_PREFIX}samples`) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export async function dbInit(): Promise<void> {
  const db = nativeDb();
  if (db?.execute) {
    await db.execute({
      sql: 'CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
    });
    await db.execute({
      sql: `CREATE TABLE IF NOT EXISTS samples (
        vin TEXT NOT NULL,
        ts INTEGER NOT NULL,
        json TEXT NOT NULL,
        PRIMARY KEY (vin, ts)
      )`,
    });
    await db.execute({
      sql: 'CREATE INDEX IF NOT EXISTS idx_samples_vin_ts ON samples (vin, ts)',
    });
  }
}

export async function dbGetKv(key: string): Promise<string | null> {
  const db = nativeDb();
  if (db?.query) {
    const result = await db.query<{ value: string }>({
      sql: 'SELECT value FROM kv WHERE key = ?',
      params: [key],
    });
    return result.rows[0]?.value ?? null;
  }
  return fallbackKv()[key] ?? null;
}

export async function dbSetKv(key: string, value: string): Promise<void> {
  const db = nativeDb();
  if (db?.execute) {
    await db.execute({
      sql: 'INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)',
      params: [key, value],
    });
    return;
  }
  const all = fallbackKv();
  all[key] = value;
  saveFallbackKv(all);
}

export async function dbSetMany(entries: Array<[string, string]>): Promise<void> {
  const db = nativeDb();
  if (db?.batch) {
    await db.batch({
      statements: entries.map(([key, value]) => ({
        sql: 'INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)',
        params: [key, value],
      })),
    });
    return;
  }
  const all = fallbackKv();
  for (const [key, value] of entries) all[key] = value;
  saveFallbackKv(all);
}

export async function dbRemoveKv(key: string): Promise<void> {
  const db = nativeDb();
  if (db?.execute) {
    await db.execute({ sql: 'DELETE FROM kv WHERE key = ?', params: [key] });
    return;
  }
  const all = fallbackKv();
  delete all[key];
  saveFallbackKv(all);
}

export async function dbLoadSamples(): Promise<string[]> {
  const db = nativeDb();
  if (db?.query) {
    const result = await db.query<{ json: string }>({
      sql: 'SELECT json FROM samples ORDER BY vin ASC, ts ASC',
    });
    return result.rows.map((row) => row.json);
  }
  return Object.values(fallbackSamples());
}

export async function dbUpsertSamples(rows: Array<{ vin: string; ts: number; json: string }>): Promise<void> {
  if (rows.length === 0) return;
  const db = nativeDb();
  if (db?.batch) {
    try {
      for (let offset = 0; offset < rows.length; offset += 300) {
        const chunk = rows.slice(offset, offset + 300);
        await db.batch({
          statements: chunk.map((row) => ({
            sql: 'INSERT OR REPLACE INTO samples (vin, ts, json) VALUES (?, ?, ?)',
            params: [row.vin, row.ts, row.json],
          })),
        });
      }
      return;
    } catch {
      // fall through to one-by-one execute if batch is unavailable
    }
  }
  if (db?.execute) {
    for (const row of rows) {
      await db.execute({
        sql: 'INSERT OR REPLACE INTO samples (vin, ts, json) VALUES (?, ?, ?)',
        params: [row.vin, row.ts, row.json],
      });
    }
    return;
  }
  const all = fallbackSamples();
  for (const row of rows) all[`${row.vin}:${row.ts}`] = row.json;
  try {
    localStorage.setItem(`${FALLBACK_PREFIX}samples`, JSON.stringify(all));
  } catch {
    // best-effort
  }
}

export async function dbClearSamples(vins?: string[]): Promise<void> {
  const db = nativeDb();
  if (db?.execute) {
    if (!vins || vins.length === 0) {
      await db.execute({ sql: 'DELETE FROM samples' });
    } else {
      for (const vin of vins) {
        await db.execute({ sql: 'DELETE FROM samples WHERE vin = ?', params: [vin] });
      }
    }
    return;
  }
  if (!vins || vins.length === 0) {
    try {
      localStorage.removeItem(`${FALLBACK_PREFIX}samples`);
    } catch {
      // ignore
    }
    return;
  }
  const all = fallbackSamples();
  for (const key of Object.keys(all)) {
    if (vins.some((vin) => key.startsWith(`${vin}:`))) delete all[key];
  }
  try {
    localStorage.setItem(`${FALLBACK_PREFIX}samples`, JSON.stringify(all));
  } catch {
    // ignore
  }
}

export async function secureGet(key: string): Promise<string> {
  const secure = nativeSecure();
  if (secure?.get) {
    try {
      const result = await secure.get({ key });
      return result?.value ?? '';
    } catch {
      return '';
    }
  }
  try {
    return localStorage.getItem(`${FALLBACK_PREFIX}secure_${key}`) ?? '';
  } catch {
    return '';
  }
}

export async function secureSet(key: string, value: string): Promise<void> {
  const secure = nativeSecure();
  if (secure?.set) {
    try {
      await secure.set({ key, value });
      return;
    } catch {
      // fall through to localStorage only on web/dev
    }
  }
  if (Capacitor.isNativePlatform()) return;
  try {
    localStorage.setItem(`${FALLBACK_PREFIX}secure_${key}`, value);
  } catch {
    // ignore
  }
}

export async function secureRemove(key: string): Promise<void> {
  const secure = nativeSecure();
  if (secure?.remove) {
    try {
      await secure.remove({ key });
      return;
    } catch {
      // ignore
    }
  }
  try {
    localStorage.removeItem(`${FALLBACK_PREFIX}secure_${key}`);
  } catch {
    // ignore
  }
}

export async function clearAllLocalDb(): Promise<void> {
  const db = nativeDb();
  if (db?.execute) {
    await db.execute({ sql: 'DELETE FROM kv' });
    await db.execute({ sql: 'DELETE FROM samples' });
    return;
  }
  try {
    localStorage.removeItem(`${FALLBACK_PREFIX}kv`);
    localStorage.removeItem(`${FALLBACK_PREFIX}samples`);
  } catch {
    // ignore
  }
}

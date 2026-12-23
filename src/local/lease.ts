import { LOCAL_LEASE_PUBLIC_KEY_SPKI_BASE64 } from './lease-key';

export interface LocalLeaseCheck {
  valid: boolean;
  expiresAt: number | null;
  until: number | null;
}

const INVALID: LocalLeaseCheck = { valid: false, expiresAt: null, until: null };

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return base64ToBytes(padded);
}

let publicKeyPromise: Promise<CryptoKey> | null = null;

function loadPublicKey(): Promise<CryptoKey> {
  if (!publicKeyPromise) {
    publicKeyPromise = (async () => {
      if (!globalThis.crypto?.subtle) throw new Error('WebCrypto yok.');
      const der = base64ToBytes(LOCAL_LEASE_PUBLIC_KEY_SPKI_BASE64);
      return crypto.subtle.importKey(
        'spki',
        der,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify'],
      );
    })();
  }
  return publicKeyPromise;
}

/**
 * Verifies a compact local-mode lease (`v1.<payload>.<signature>`) with the
 * embedded P-256 public key. The payload is bound to the account id and has a
 * short expiry, so editing local storage is not enough to extend access.
 */
export async function verifyLocalLease(
  token: string | null | undefined,
  expectedUserId: string,
  now = Date.now(),
): Promise<LocalLeaseCheck> {
  if (!token || !expectedUserId || token.length > 4096) return INVALID;
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== 'v1') return INVALID;
    const signed = `${parts[0]}.${parts[1]}`;
    const signature = base64UrlToBytes(parts[2]);
    const key = await loadPublicKey();
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      signature,
      new TextEncoder().encode(signed),
    );
    if (!ok) return INVALID;
    const payloadText = new TextDecoder().decode(base64UrlToBytes(parts[1]));
    const payload = JSON.parse(payloadText) as {
      sub?: unknown;
      exp?: unknown;
      until?: unknown;
    };
    if (typeof payload.sub !== 'string' || payload.sub !== expectedUserId) return INVALID;
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return INVALID;
    const expiresAt = payload.exp * 1000;
    if (expiresAt <= now) return INVALID;
    let until: number | null = null;
    if (payload.until !== null && payload.until !== undefined) {
      if (typeof payload.until !== 'number' || !Number.isFinite(payload.until)) return INVALID;
      until = payload.until * 1000;
      if (until <= now) return INVALID;
    }
    return { valid: true, expiresAt, until };
  } catch {
    return INVALID;
  }
}

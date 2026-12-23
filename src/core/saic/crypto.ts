/**
 * SAIC iSmart request signing / encryption.
 *
 * This is a JavaScript port of `saic_ismart_client_ng.net.crypto` (MIT), the
 * library used by the mg-saic-ha Home Assistant integration. The protocol is
 * symmetric with a key derived from the request path, tenant, token and the
 * millisecond timestamp, so the exact byte order matters:
 *
 *   key = md5( md5(path + tenant + token + "app") + ts + "1" + content_type )
 *   iv  = md5(ts)
 *   body = hex( aes-128-cbc-pkcs7(plain_body, key, iv) )
 *   sign = hmac_sha256( md5(key + ts), path + tenant + token + "app" + ts
 *                       + "1" + content_type + body_hex )
 *
 * Responses are encrypted with a timestamp-only key unless the server sends
 * the plain answer (errors, some endpoints).
 */
import CryptoJS from 'crypto-js';

export type HeaderMap = Record<string, string>;

export const md5Hex = (value: string): string =>
  CryptoJS.MD5(value).toString(CryptoJS.enc.Hex);

export const sha1Hex = (value: string): string =>
  CryptoJS.SHA1(value).toString(CryptoJS.enc.Hex);

export const sha256Hex = (value: string): string =>
  CryptoJS.SHA256(value).toString(CryptoJS.enc.Hex);

export const hmacSha256Hex = (key: string, message: string): string =>
  CryptoJS.HmacSHA256(message, key).toString(CryptoJS.enc.Hex);

export function aesEncryptHex(plain: string, keyHex: string, ivHex: string): string {
  const encrypted = CryptoJS.AES.encrypt(CryptoJS.enc.Utf8.parse(plain), CryptoJS.enc.Hex.parse(keyHex), {
    iv: CryptoJS.enc.Hex.parse(ivHex),
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  return encrypted.ciphertext.toString(CryptoJS.enc.Hex);
}

export function aesDecryptHex(cipherHex: string, keyHex: string, ivHex: string): string {
  const params = CryptoJS.lib.CipherParams.create({
    ciphertext: CryptoJS.enc.Hex.parse(cipherHex),
  });
  const decrypted = CryptoJS.AES.decrypt(params, CryptoJS.enc.Hex.parse(keyHex), {
    iv: CryptoJS.enc.Hex.parse(ivHex),
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  return decrypted.toString(CryptoJS.enc.Utf8);
}

export function normalizeContentType(contentType: string | undefined): string {
  if (!contentType) return 'application/json';
  if (contentType.includes('multipart')) return 'multipart/form-data';
  if (contentType.includes('x-www-form-urlencoded')) return 'application/x-www-form-urlencoded';
  return 'application/json';
}

export interface SignInput {
  /** Full request URL, query string included. */
  url: string;
  baseUri: string;
  region: string;
  tenantId: string;
  token: string;
  /** Original content type before normalisation, e.g. form-urlencoded for login. */
  contentType?: string;
  /** Plain (unencrypted) request body. */
  body?: string;
  /** Milliseconds since epoch; injectable so the signing can be tested. */
  timestampMs?: number;
}

export interface SignedRequest {
  body: string;
  headers: HeaderMap;
  /** Path + query, as used in the signature. */
  path: string;
  timestamp: string;
}

export function signRequest(input: SignInput): SignedRequest {
  const timestamp = String(input.timestampMs ?? Date.now());
  const path = input.url.replace(input.baseUri, '/');
  const original = input.contentType;
  let contentType = original === undefined ? 'application/json' : original;
  let body = input.body ?? '';
  let plainForSignature = '';

  if (input.body && !(original ?? '').includes('multipart')) {
    contentType = normalizeContentType(original);
    plainForSignature = input.body.trim();
    if (plainForSignature) {
      const key = md5Hex(
        md5Hex(path + input.tenantId + input.token + 'app') + timestamp + '1' + contentType,
      );
      const iv = md5Hex(timestamp);
      body = aesEncryptHex(plainForSignature, key, iv);
    }
  }

  const headers: HeaderMap = {
    'User-Agent': 'Europe/2.1.0 (iPad; iOS 18.5; Scale/2.00)',
    'Content-Type': `${contentType};charset=utf-8`,
    Accept: 'application/json',
    REGION: input.region,
    'APP-SEND-DATE': timestamp,
    'APP-CONTENT-ENCRYPTED': '1',
    'tenant-id': input.tenantId,
    'User-Type': 'app',
    'APP-LANGUAGE-TYPE': 'en',
    'APP-VERIFICATION-STRING': verificationString({
      path,
      timestamp,
      tenantId: input.tenantId,
      contentType,
      plainBody: plainForSignature,
      token: input.token,
    }),
    'ORIGINAL-CONTENT-TYPE': contentType,
  };
  if (input.token) headers['blade-auth'] = input.token;

  return { body, headers, path, timestamp };
}

export function verificationString(args: {
  path: string;
  timestamp: string;
  tenantId: string;
  contentType: string;
  plainBody: string;
  token: string;
}): string {
  const key =
    md5Hex(args.path + args.tenantId + args.token + 'app') +
    args.timestamp +
    '1' +
    args.contentType;
  const encryptKey = md5Hex(key);
  const encryptIv = md5Hex(args.timestamp);
  const encryptedBody = args.plainBody
    ? aesEncryptHex(args.plainBody, encryptKey, encryptIv)
    : '';
  const message =
    args.path +
    args.tenantId +
    args.token +
    'app' +
    args.timestamp +
    '1' +
    args.contentType +
    encryptedBody;
  return hmacSha256Hex(md5Hex(encryptKey + args.timestamp), message);
}

/** Decrypt a SAIC response body when the server marked it as encrypted. */
export function decryptResponseBody(rawBody: string, headers: HeaderMap): string {
  const trimmed = rawBody.trim();
  if (!trimmed) return rawBody;
  const sendDate = headers['app-send-date'];
  const originalType = headers['original-content-type'];
  if (!sendDate || !originalType) return rawBody;
  try {
    const key = md5Hex(sendDate + '1' + originalType);
    const iv = md5Hex(sendDate);
    const plain = aesDecryptHex(trimmed, key, iv);
    return plain || rawBody;
  } catch {
    return rawBody;
  }
}

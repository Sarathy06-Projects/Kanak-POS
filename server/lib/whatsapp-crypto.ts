import crypto from 'node:crypto';

const KEY_VERSION = 1;

function resolveEncryptionKey(): Buffer {
  const raw = process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY?.trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return Buffer.from(raw, 'hex');
    }
    const base64Buf = Buffer.from(raw, 'base64');
    if (base64Buf.length === 32) {
      return base64Buf;
    }
    return crypto.createHash('sha256').update(raw, 'utf8').digest();
  }

  const isLocalDevOrTest =
    (process.env.NODE_ENV === 'development' ||
      process.env.NODE_ENV === 'test' ||
      Boolean(process.env.VITEST)) &&
    process.env.VERCEL !== '1';

  if (!isLocalDevOrTest) {
    throw new Error('WHATSAPP_TOKEN_ENCRYPTION_KEY is required in deployed environments');
  }

  // Deterministic non-production key derived from non-DB env fallback so local dev
  // restarts keep encrypted sandbox tokens readable without putting keys in Postgres.
  const seed = process.env.NEON_AUTH_BASE_URL || 'kanak-local-dev-whatsapp-key';
  return crypto.createHash('sha256').update(`dev-wa-key:${seed}`, 'utf8').digest();
}

export function getEncryptionKeyVersion(): number {
  return KEY_VERSION;
}

export function encryptWhatsappToken(plaintext: string): string {
  const key = resolveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v${KEY_VERSION}:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptWhatsappToken(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || !parts[0].startsWith('v')) {
    throw new Error('Invalid encrypted credential envelope');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = resolveEncryptionKey();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivB64, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ]);
  return plain.toString('utf8');
}

export interface ConnectSessionPayload {
  restaurantId: string;
  userId: string;
  nonce: string;
  exp: number;
}

export function signConnectState(payload: ConnectSessionPayload): string {
  const key = resolveEncryptionKey();
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyConnectState(stateToken: string): ConnectSessionPayload | null {
  const dotIdx = stateToken.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = stateToken.slice(0, dotIdx);
  const providedSig = stateToken.slice(dotIdx + 1);
  if (!encoded || !providedSig) return null;

  const key = resolveEncryptionKey();
  const expectedSig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as ConnectSessionPayload;
    if (
      !parsed ||
      typeof parsed.restaurantId !== 'string' ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function verifyMetaWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  appSecret = process.env.META_APP_SECRET
): boolean {
  if (!appSecret || !signatureHeader) {
    return false;
  }
  const match = /^sha256=([0-9a-fA-F]{64})$/.exec(signatureHeader.trim());
  if (!match) {
    return false;
  }
  const expectedHex = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody, 'utf8')
    .digest('hex');
  const providedBuf = Buffer.from(match[1].toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export function normalizePhoneToE164(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  // Support standard Indian 10-digit mobile numbers without prefix
  if (!hasPlus && digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }

  // Support 0-prefixed Indian 11-digit numbers (09876543210)
  if (!hasPlus && digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits.slice(1))) {
    return `+91${digits.slice(1)}`;
  }

  if (digits.length < 8 || digits.length > 15) {
    return null;
  }

  return `+${digits}`;
}

export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) {
    return '****';
  }
  const last4 = digits.slice(-4);
  if (digits.length >= 11 && digits.startsWith('91')) {
    return `+91 ******${last4}`;
  }
  const countryLen = Math.max(1, digits.length - 10);
  const cc = digits.length > 10 ? `+${digits.slice(0, countryLen)} ` : '';
  return `${cc}${'*'.repeat(Math.max(4, digits.length - countryLen - 4))}${last4}`;
}

export function generateReceiptToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function hashReceiptToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

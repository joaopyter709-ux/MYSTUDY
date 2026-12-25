import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const KEY_BYTES = 32;

// Per-process ephemeral salt used strictly to pseudonymize IP addresses in security logs.
const LOG_HASH_SALT = crypto.randomBytes(32);

export function getEncryptionKeyStatus(): { configured: boolean; algorithm: string } {
  const raw = (process.env.TOKEN_ENCRYPTION_KEY ?? '').trim();
  if (!raw) return { configured: false, algorithm: ALGORITHM };
  const key = decodeKey(raw);
  return { configured: key !== null, algorithm: ALGORITHM };
}

function decodeKey(raw: string): Buffer | null {
  // Accept either 64-char hex or base64 encoding representing exactly 32 bytes
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  try {
    const buf = Buffer.from(raw, 'base64');
    return buf.length === KEY_BYTES ? buf : null;
  } catch {
    return null;
  }
}

/**
 * Encrypts sensitive backend tokens (e.g., Open Finance refresh tokens / access tokens)
 * with AES-256-GCM authenticated encryption before storing in a database.
 * Fails closed if TOKEN_ENCRYPTION_KEY is missing or invalid.
 */
export function encryptSensitiveValue(plaintext: string): string {
  const rawKey = (process.env.TOKEN_ENCRYPTION_KEY ?? '').trim();
  const key = decodeKey(rawKey);
  if (!key) {
    throw new Error('TOKEN_ENCRYPTION_KEY is not configured with a valid 32-byte key.');
  }

  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('base64')}.${authTag.toString('base64')}.${encrypted.toString('base64')}`;
}

/**
 * Decrypts values produced by encryptSensitiveValue().
 */
export function decryptSensitiveValue(envelope: string): string {
  const rawKey = (process.env.TOKEN_ENCRYPTION_KEY ?? '').trim();
  const key = decodeKey(rawKey);
  if (!key) {
    throw new Error('TOKEN_ENCRYPTION_KEY is not configured with a valid 32-byte key.');
  }

  const parts = envelope.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted envelope format.');
  }

  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(dataB64, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Pseudonymizes network identifiers (such as client IPs) so security logs stay
 * privacy-preserving while still detecting repeated abusive requests.
 */
export function hashClientIdentifier(rawValue: string): string {
  return crypto
    .createHmac('sha256', LOG_HASH_SALT)
    .update(rawValue || 'unknown')
    .digest('hex')
    .slice(0, 12);
}

/**
 * Constant-time string equality check to prevent timing side-channels.
 */
export function timingSafeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

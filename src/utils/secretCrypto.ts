import crypto from 'crypto';

const ENCRYPTED_PREFIX = 'enc:v1:';
const KEY_SALT = 'elx-secret-at-rest-v1';

const derivedKeyCache = new Map<string, Buffer>();

function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL === '1' ||
    process.env.VERCEL === 'true'
  );
}

function deriveKeyFromMaterial(keyMaterial: string): Buffer {
  const existing = derivedKeyCache.get(keyMaterial);
  if (existing) return existing;
  const derived = crypto.scryptSync(keyMaterial, KEY_SALT, 32);
  derivedKeyCache.set(keyMaterial, derived);
  return derived;
}

function getPrimaryKeyMaterial(): string {
  const configured =
    process.env.SECRET_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (configured && configured.trim().length > 0) {
    return configured.trim();
  }
  if (isProductionRuntime()) {
    throw new Error('[SecretCrypto] Missing SECRET_ENCRYPTION_KEY (or fallback secret) in production.');
  }
  return 'elx-local-dev-fallback-key';
}

function getDecryptionCandidateKeys(): Buffer[] {
  const rawCandidates = [
    process.env.SECRET_ENCRYPTION_KEY,
    process.env.SECRET_ENCRYPTION_KEY_PREVIOUS,
    process.env.JWT_SECRET,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    isProductionRuntime() ? undefined : 'elx-local-dev-fallback-key'
  ];

  const seen = new Set<string>();
  const keys: Buffer[] = [];
  for (const raw of rawCandidates) {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    keys.push(deriveKeyFromMaterial(clean));
  }
  return keys;
}

export function hasDedicatedEncryptionKey(): boolean {
  return Boolean(process.env.SECRET_ENCRYPTION_KEY && process.env.SECRET_ENCRYPTION_KEY.trim().length > 0);
}

export function isEncryptedSecret(value?: string | null): boolean {
  return typeof value === 'string' && value.startsWith(ENCRYPTED_PREFIX);
}

/**
 * Encrypts sensitive strings (tokens, default onboarding presets) with AES-256-GCM.
 * Idempotent: returns existing `enc:v1:...` ciphertexts unchanged.
 */
export function encryptSecret(plaintext?: string | null): string {
  if (!plaintext || typeof plaintext !== 'string') return '';
  if (isEncryptedSecret(plaintext)) return plaintext;

  const key = deriveKeyFromMaterial(getPrimaryKeyMaterial());
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${ENCRYPTED_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export interface DecryptSecretOutcome {
  ok: boolean;
  value: string;
  rawEncrypted?: string;
}

/**
 * Decrypts `enc:v1:...` ciphertexts across primary + previous/fallback keys for zero-downtime key rotation.
 * Reports `{ ok: false, value: '', rawEncrypted }` on failure so callers can preserve existing ciphertext
 * in persistent storage instead of overwriting it with an empty string.
 */
export function tryDecryptSecret(stored?: string | null): DecryptSecretOutcome {
  if (!stored || typeof stored !== 'string') return { ok: true, value: '' };
  if (!isEncryptedSecret(stored)) return { ok: true, value: stored };

  const rest = stored.slice(ENCRYPTED_PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 3) {
    return { ok: false, value: '', rawEncrypted: stored };
  }

  const [ivHex, tagHex, cipherHex] = parts;
  if (ivHex.length !== 24 || tagHex.length !== 32 || !cipherHex) {
    return { ok: false, value: '', rawEncrypted: stored };
  }

  let iv: Buffer;
  let tag: Buffer;
  let ciphertext: Buffer;
  try {
    iv = Buffer.from(ivHex, 'hex');
    tag = Buffer.from(tagHex, 'hex');
    ciphertext = Buffer.from(cipherHex, 'hex');
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
      return { ok: false, value: '', rawEncrypted: stored };
    }
  } catch {
    return { ok: false, value: '', rawEncrypted: stored };
  }

  const candidateKeys = getDecryptionCandidateKeys();
  for (const key of candidateKeys) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return { ok: true, value: decrypted.toString('utf8') };
    } catch {
      // Try next candidate key
    }
  }

  console.warn('[SecretCrypto] Failed to decrypt enc:v1 payload with configured keys; check SECRET_ENCRYPTION_KEY / SECRET_ENCRYPTION_KEY_PREVIOUS.');
  return { ok: false, value: '', rawEncrypted: stored };
}

/**
 * Decrypts `enc:v1:...` ciphertexts across primary + previous/fallback keys for zero-downtime key rotation.
 * Backward-compatible: returns legacy plaintext values untouched so existing DB rows never break.
 */
export function decryptSecret(stored?: string | null): string {
  return tryDecryptSecret(stored).value;
}

export function encryptInstituteFeatureFlagsForStorage(featureFlags: any): any {
  if (!featureFlags || typeof featureFlags !== 'object') return featureFlags || {};
  const token = featureFlags?.parentNotifications?.whatsappByok?.accessToken;
  if (!token || typeof token !== 'string') return featureFlags;

  return {
    ...featureFlags,
    parentNotifications: {
      ...featureFlags.parentNotifications,
      whatsappByok: {
        ...featureFlags.parentNotifications.whatsappByok,
        accessToken: encryptSecret(token)
      }
    }
  };
}

export function decryptInstituteFeatureFlagsFromStorage(featureFlags: any): any {
  if (!featureFlags || typeof featureFlags !== 'object') return featureFlags || {};
  const token = featureFlags?.parentNotifications?.whatsappByok?.accessToken;
  if (!token || typeof token !== 'string') return featureFlags;

  return {
    ...featureFlags,
    parentNotifications: {
      ...featureFlags.parentNotifications,
      whatsappByok: {
        ...featureFlags.parentNotifications.whatsappByok,
        accessToken: decryptSecret(token)
      }
    }
  };
}

import crypto from "crypto";

/**
 * Hashes a plaintext password using crypto.scrypt with a cryptographically secure random 16-byte salt.
 * Formatted as: scrypt$<salt>$<derivedKeyHex>
 */
export function hashPassword(password: string): string {
  if (!password || typeof password !== "string") {
    throw new Error("Password must be a non-empty string");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derivedKey}`;
}

export interface PasswordVerificationResult {
  valid: boolean;
  needsUpgrade: boolean;
}

/**
 * Verifies a plaintext password against a stored hash.
 * Supports:
 * - Modern scrypt format (scrypt$<salt>$<hash>)
 * - Legacy plain SHA-256 (64 hex characters) with automatic upgrade flag
 * Explicitly rejects empty/missing hashes and passwords to prevent authentication bypass.
 */
export function verifyPassword(password: string, storedHash?: string | null): PasswordVerificationResult {
  if (!password || !storedHash || typeof password !== "string" || typeof storedHash !== "string") {
    return { valid: false, needsUpgrade: false };
  }

  // 1. Modern scrypt format
  if (storedHash.startsWith("scrypt$")) {
    const parts = storedHash.split("$");
    if (parts.length === 3) {
      const salt = parts[1];
      const expectedKeyHex = parts[2];
      try {
        const actualKey = crypto.scryptSync(password, salt, 64);
        const expectedKey = Buffer.from(expectedKeyHex, "hex");
        if (actualKey.length === expectedKey.length && crypto.timingSafeEqual(actualKey, expectedKey)) {
          return { valid: true, needsUpgrade: false };
        }
      } catch (e) {
        return { valid: false, needsUpgrade: false };
      }
    }
    return { valid: false, needsUpgrade: false };
  }

  // 2. Legacy SHA-256 format (64-character hex string)
  if (storedHash.length === 64 && /^[0-9a-f]{64}$/i.test(storedHash)) {
    const actualHash = crypto.createHash("sha256").update(password).digest("hex");
    const actualBuf = Buffer.from(actualHash, "utf8");
    const expectedBuf = Buffer.from(storedHash, "utf8");
    if (actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      return { valid: true, needsUpgrade: true };
    }
  }

  return { valid: false, needsUpgrade: false };
}

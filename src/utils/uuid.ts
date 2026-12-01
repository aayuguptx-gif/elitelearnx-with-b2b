import crypto from "crypto";

/**
 * Converts any identifier into a strictly valid, deterministic RFC-4122 v4 UUID.
 *
 * 1. If the input is already a valid UUID string (8-4-4-4-12 hex format), it is preserved.
 * 2. If the input is null, undefined, or empty, a nil UUID v4 format is returned.
 * 3. Any other arbitrary string is deterministically hashed using MD5 into an RFC-4122 v4 UUID:
 *    - Bits 12-15 of time_hi_and_version set to 0100 (version 4)
 *    - Bits 6-7 of clock_seq_hi_and_reserved set to 10 (variant RFC-4122, hex 'a')
 *    - Guarantees 100% deterministic stability across calls, retries, and restarts.
 */
export function toUuid(str: string | null | undefined): string {
  if (!str || str.trim() === "") {
    return "00000000-0000-4000-a000-000000000000";
  }
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
  if (isUuid) return str;
  const hash = crypto.createHash("md5").update(str).digest("hex");
  return `${hash.substring(0, 8)}-${hash.substring(8, 12)}-4${hash.substring(13, 16)}-a${hash.substring(17, 20)}-${hash.substring(20, 32)}`;
}

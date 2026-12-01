#!/usr/bin/env node
/**
 * scripts/backup_database.mjs
 *
 * Production-Safe Logical Database Backup & AES-256-GCM Authenticated Encryption Utility.
 * - Credentials are read exclusively from environment variables (never CLI args or logs).
 * - Uses PBKDF2-HMAC-SHA256 (210,000 iterations) + AES-256-GCM authenticated encryption.
 * - Includes `--self-test` to verify encryption, decryption, and GCM tamper rejection locally.
 * - Includes `--verify <file>` to validate backup integrity and AuthTag without writing plaintext.
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { spawn } from "child_process";

const MAGIC_HEADER = Buffer.from("ELX_GCM1", "ascii"); // 8 bytes
const SALT_BYTES = 16;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const PBKDF2_ITERATIONS = 210_000;

function deriveKey(passphrase, salt) {
  return crypto.pbkdf2Sync(passphrase, salt, PBKDF2_ITERATIONS, 32, "sha256");
}

export function encryptBufferAes256Gcm(plainSqlBuffer, passphrase) {
  const compressed = zlib.gzipSync(plainSqlBuffer, { level: 9 });
  const salt = crypto.randomBytes(SALT_BYTES);
  const iv = crypto.randomBytes(IV_BYTES);
  const key = deriveKey(passphrase, salt);

  try {
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
    const authTag = cipher.getAuthTag();

    // Format: [8B MAGIC][16B SALT][12B IV][16B AUTHTAG][CIPHERTEXT]
    return Buffer.concat([MAGIC_HEADER, salt, iv, authTag, ciphertext]);
  } finally {
    key.fill(0);
  }
}

export function decryptBufferAes256Gcm(encryptedPayload, passphrase) {
  const minBytes = MAGIC_HEADER.length + SALT_BYTES + IV_BYTES + AUTH_TAG_BYTES;
  if (!Buffer.isBuffer(encryptedPayload) || encryptedPayload.length < minBytes) {
    throw new Error("Encrypted payload is truncated or invalid.");
  }
  const magic = encryptedPayload.subarray(0, MAGIC_HEADER.length);
  if (!magic.equals(MAGIC_HEADER)) {
    throw new Error("Invalid backup header magic (expected ELX_GCM1).");
  }

  let offset = MAGIC_HEADER.length;
  const salt = encryptedPayload.subarray(offset, offset + SALT_BYTES);
  offset += SALT_BYTES;
  const iv = encryptedPayload.subarray(offset, offset + IV_BYTES);
  offset += IV_BYTES;
  const authTag = encryptedPayload.subarray(offset, offset + AUTH_TAG_BYTES);
  offset += AUTH_TAG_BYTES;
  const ciphertext = encryptedPayload.subarray(offset);

  const key = deriveKey(passphrase, salt);
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);

    const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return zlib.gunzipSync(compressed);
  } finally {
    key.fill(0);
  }
}

export function enforceBackupRetention(outDir, retentionDays = 30) {
  if (!fs.existsSync(outDir)) return 0;
  const maxAgeMs = Math.max(1, Number(retentionDays) || 30) * 24 * 60 * 60 * 1000;
  const cutoff = Date.now() - maxAgeMs;
  let removedCount = 0;

  for (const entry of fs.readdirSync(outDir)) {
    if (
      !entry.startsWith("elitelearnx_prod_") ||
      (!entry.endsWith(".sql.gz.gcm") && !entry.endsWith(".sql.gz.gcm.sha256") && !entry.endsWith(".tmp"))
    ) {
      continue;
    }
    const fullPath = path.join(outDir, entry);
    try {
      const stat = fs.statSync(fullPath);
      if (entry.endsWith(".tmp") || stat.mtimeMs < cutoff) {
        fs.unlinkSync(fullPath);
        removedCount++;
      }
    } catch {
      // Ignore concurrent deletion errors
    }
  }
  return removedCount;
}

async function notifyFailure(reason) {
  const webhookUrl = process.env.BACKUP_ALERT_WEBHOOK_URL;
  if (!webhookUrl) return;
  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "EliteLearnX-Database-Backup",
        status: "FAILED",
        timestamp: new Date().toISOString(),
        reason
      })
    });
  } catch {
    // Ignore webhook errors
  }
}

function runSelfTest() {
  console.log("[BACKUP_SELF_TEST] Starting AES-256-GCM authenticated encryption & integrity drill...");
  const testPassphrase = crypto.randomBytes(32).toString("hex");
  const sampleSql = Buffer.from(
    "-- EliteLearnX Logical Backup Test\nCREATE TABLE IF NOT EXISTS test_drill (id UUID PRIMARY KEY);\nINSERT INTO test_drill VALUES ('00000000-0000-0000-0000-000000000001');\n",
    "utf-8"
  );

  const encrypted = encryptBufferAes256Gcm(sampleSql, testPassphrase);
  const decrypted = decryptBufferAes256Gcm(encrypted, testPassphrase);

  if (!decrypted.equals(sampleSql)) {
    console.error("[BACKUP_SELF_TEST] FAIL: Decrypted SQL does not match original input.");
    process.exit(1);
  }
  console.log("✅ [PASS] AES-256-GCM round-trip compression + encryption + decryption verified.");

  // Verify tamper rejection (flip 1 bit in ciphertext)
  const tampered = Buffer.from(encrypted);
  tampered[tampered.length - 1] ^= 0x01;
  let tamperRejected = false;
  try {
    decryptBufferAes256Gcm(tampered, testPassphrase);
  } catch {
    tamperRejected = true;
  }

  if (!tamperRejected) {
    console.error("[BACKUP_SELF_TEST] FAIL: Tampered ciphertext was not rejected by GCM AuthTag!");
    process.exit(1);
  }
  console.log("✅ [PASS] AES-256-GCM authentication tag strictly rejected tampered ciphertext.");
  console.log("[BACKUP_SELF_TEST] ALL CHECKS PASSED.");
}

async function runMain() {
  const args = process.argv.slice(2);
  if (args.includes("--self-test")) {
    runSelfTest();
    return;
  }

  const pass = process.env.BACKUP_ENCRYPTION_KEY || "";
  if (pass.length < 32) {
    throw new Error("BACKUP_ENCRYPTION_KEY environment variable must be set (minimum 32 characters).");
  }

  if (args[0] === "--verify" && args[1]) {
    const filePath = path.resolve(args[1]);
    const encBuf = fs.readFileSync(filePath);
    const plain = decryptBufferAes256Gcm(encBuf, pass);
    const sha256 = crypto.createHash("sha256").update(encBuf).digest("hex");
    console.log(`[BACKUP_VERIFIED] File: ${path.basename(filePath)} | Encrypted Bytes: ${encBuf.length} | Uncompressed SQL Bytes: ${plain.length} | SHA-256: ${sha256}`);
    return;
  }

  const dbUrl = process.env.SUPABASE_DB_URL || "";
  if (!dbUrl) {
    throw new Error("SUPABASE_DB_URL environment variable is required for live pg_dump.");
  }

  const outDir = path.resolve(process.env.BACKUP_OUTPUT_DIR || "./backups");
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outFile = path.join(outDir, `elitelearnx_prod_${stamp}.sql.gz.gcm`);
  const tmpFile = `${outFile}.tmp`;

  try {
    const chunks = [];
    await new Promise((resolve, reject) => {
      const child = spawn(
        "pg_dump",
        ["--format=plain", "--no-owner", "--no-privileges"],
        {
          env: { ...process.env, PGDATABASE: dbUrl },
          stdio: ["ignore", "pipe", "pipe"]
        }
      );
      let stderrText = "";
      child.stdout.on("data", (c) => chunks.push(c));
      child.stderr.on("data", (c) => {
        stderrText += c.toString("utf-8");
      });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve();
        else {
          // Redact any connection string if pg_dump echoed it on stderr
          const safeStderr = stderrText.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[REDACTED_DB_URI]").slice(0, 200);
          reject(new Error(`pg_dump exited with code ${code}: ${safeStderr}`));
        }
      });
    });

    const sqlBuffer = Buffer.concat(chunks);
    if (sqlBuffer.length === 0) {
      throw new Error("pg_dump produced an empty SQL output buffer (0 bytes); aborting backup.");
    }

    const encrypted = encryptBufferAes256Gcm(sqlBuffer, pass);
    sqlBuffer.fill(0);

    // Write to temporary file first with strict 0600 permissions, then atomically rename
    fs.writeFileSync(tmpFile, encrypted, { mode: 0o600 });
    fs.renameSync(tmpFile, outFile);

    const sha256 = crypto.createHash("sha256").update(encrypted).digest("hex");
    fs.writeFileSync(`${outFile}.sha256`, `${sha256}  ${path.basename(outFile)}\n`, { mode: 0o600 });

    const retentionDays = Number(process.env.BACKUP_RETENTION_DAYS || 30);
    const pruned = enforceBackupRetention(outDir, retentionDays);

    console.log(
      `[BACKUP_SUCCESS] Created ${path.basename(outFile)} (${encrypted.length} bytes, SHA-256: ${sha256}, retentionPruned: ${pruned})`
    );
  } catch (err) {
    if (fs.existsSync(tmpFile)) {
      try {
        fs.unlinkSync(tmpFile);
      } catch {
        // Ignore cleanup error
      }
    }
    throw err;
  }
}

runMain().catch(async (err) => {
  console.error("[BACKUP_ERROR]", err.message);
  await notifyFailure(err.message);
  process.exit(1);
});

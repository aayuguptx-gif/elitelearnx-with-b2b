# ELITELEARNX — DATABASE DISASTER RECOVERY & BACKUP RUNBOOK

**Authoritative Documentation for Database State, AES-256-GCM Authenticated Offsite Backups, and Point-In-Time Restoration**  
**Version:** 2.0 (Stage 3 Production Hardened)  
**Target Database:** PostgreSQL 15+ hosted on Supabase

---

## 1. Recovery Objectives & Safety Policy

| Metric | Target | Description |
|---|---|---|
| **RPO (Recovery Point Objective)** | **<= 5 minutes** (with Supabase PITR) / **<= 24 hours** (with daily offsite `pg_dump`) | Maximum tolerable window of data loss during a catastrophic incident. |
| **RTO (Recovery Time Objective)** | **<= 30 minutes** (in-place PITR) / **<= 60 minutes** (offsite snapshot restore) | Maximum target duration to restore full service availability. |

### Non-Negotiable Safety Mandates
1. **Strict Non-Destructive Rule:** Never execute a restore operation against the live production database without explicit owner authorization and an immediate pre-restore snapshot.
2. **Authoritative State:** Supabase is the single authoritative database when `DISABLE_LOCAL_DISK_DB=true` is configured.
3. **Staging-First Verification:** All restore drills must target an isolated staging Supabase project (`STAGING_DATABASE_URL`), never the live production project.
4. **Zero-Log Credential Hygiene:** Database connection strings (`SUPABASE_DB_URL`) and encryption keys (`BACKUP_ENCRYPTION_KEY`) must be injected exclusively via environment variables—never passed as CLI arguments that appear in process tables (`ps`) or shell history.

---

## 2. Supabase Cloud Backup & PITR Verification (Owner Dashboard Steps)

Do not assume the active Supabase plan automatically provides Point-in-Time Recovery (PITR). Verify in the Supabase Dashboard:

1. **Open Supabase Dashboard:**
   - Log in to `https://supabase.com/dashboard` and select the active EliteLearnX project.
2. **Verify Plan Tier & Scheduled Backups:**
   - Navigate to **Database -> Backups -> Scheduled backups** (`/dashboard/project/<project-ref>/database/backups/scheduled`).
   - Confirm whether daily automated backups are active (Pro plan provides 7-day daily snapshots).
3. **Verify or Enable Point-in-Time Recovery (PITR):**
   - Navigate to **Database -> Backups -> Point in Time** (`/dashboard/project/<project-ref>/database/backups/pitr`) or **Project Settings -> Addons**.
   - Check whether **Point in Time Recovery** is enabled (7-day, 14-day, or 28-day WAL retention).
   - *Note:* PITR requires at least the **Small** compute add-on on Supabase Pro.

---

## 3. Offsite AES-256-GCM Encrypted Backup Automation

To protect against provider-level outages or account compromise, run daily logical backups using `scripts/backup_database.mjs`.

### 3.1 Cryptographic Specification (`scripts/backup_database.mjs`)
- **Compression:** `gzip` level 9 (in-memory stream).
- **Key Derivation:** `PBKDF2-HMAC-SHA256` with **210,000 iterations** and a cryptographically random 16-byte salt per backup.
- **Authenticated Encryption:** `AES-256-GCM` with a random 12-byte IV and 16-byte authentication tag (`[8B Magic: ELX_GCM1][16B Salt][12B IV][16B AuthTag][Ciphertext]`).
- **Tamper Protection:** Any single-bit modification to the encrypted file causes `decipher.final()` to throw an authentication error prior to decompression.
- **Manifest:** Generates a companion `.sha256` checksum file.

### 3.2 Local Encryption & Tamper Self-Test (No DB Required)
```bash
node scripts/backup_database.mjs --self-test
```
**Expected Output:**
```text
[BACKUP_SELF_TEST] Starting AES-256-GCM authenticated encryption & integrity drill...
✅ [PASS] AES-256-GCM round-trip compression + encryption + decryption verified.
✅ [PASS] AES-256-GCM authentication tag strictly rejected tampered ciphertext.
[BACKUP_SELF_TEST] ALL CHECKS PASSED.
```

### 3.3 Daily Scheduled Execution (02:00 UTC Cron / GitHub Action)
```bash
# Required Environment Variables (Injected via Secret Manager / CI Secrets):
# SUPABASE_DB_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"
# BACKUP_ENCRYPTION_KEY="<minimum-32-character-random-secret>"
# BACKUP_OUTPUT_DIR="/var/backups/elitelearnx"
# BACKUP_ALERT_WEBHOOK_URL="https://hooks.slack.com/services/..."

node scripts/backup_database.mjs

# Verify archive integrity & AES-256-GCM AuthTag immediately after creation
LATEST_BACKUP=$(ls -t "${BACKUP_OUTPUT_DIR}"/*.sql.gz.gcm | head -n 1)
node scripts/backup_database.mjs --verify "${LATEST_BACKUP}"

# Upload to private offsite bucket with server-side encryption & restricted IAM
aws s3 cp "${LATEST_BACKUP}" "s3://elitelearnx-backups-private/daily/" --sse AES256
aws s3 cp "${LATEST_BACKUP}.sha256" "s3://elitelearnx-backups-private/daily/" --sse AES256
```

### 3.4 Retention & Rotation Policy
- **Daily Backups:** Retain for **30 days** in offsite storage (`s3://elitelearnx-backups-private/daily/`).
- **Weekly Backups (Sundays):** Retain for **90 days** (`s3://elitelearnx-backups-private/weekly/`).
- **Monthly Backups (1st of Month):** Retain for **365 days** (`s3://elitelearnx-backups-private/monthly/`).
- **Access Control:** Enable S3 Object Lock (Governance/Compliance mode) and block all public access (`BlockPublicAcls=true, IgnorePublicAcls=true, BlockPublicPolicy=true, RestrictPublicBuckets=true`).

---

## 4. Staging Restore Drill Procedure (Mandatory Pre-Launch Verification)

**WARNING:** Never run this drill against the production `SUPABASE_DB_URL`. Always use an isolated staging Supabase project (`STAGING_DATABASE_URL`).

1. **Create or Select an Isolated Staging Supabase Project:**
   - Copy the Staging Session Pooler URI into `STAGING_DATABASE_URL`.
2. **Download and Verify the Latest Encrypted Backup:**
   ```bash
   aws s3 cp "s3://elitelearnx-backups-private/daily/<backup-file>.sql.gz.gcm" ./staging_restore.sql.gz.gcm
   aws s3 cp "s3://elitelearnx-backups-private/daily/<backup-file>.sql.gz.gcm.sha256" ./staging_restore.sql.gz.gcm.sha256
   shasum -a 256 -c ./staging_restore.sql.gz.gcm.sha256
   node scripts/backup_database.mjs --verify ./staging_restore.sql.gz.gcm
   ```
3. **Decrypt In-Memory and Restore to Staging Database:**
   ```bash
   node -e '
     import("./scripts/backup_database.mjs").then(({ decryptBufferAes256Gcm }) => {
       const fs = require("fs");
       const enc = fs.readFileSync("./staging_restore.sql.gz.gcm");
       const sql = decryptBufferAes256Gcm(enc, process.env.BACKUP_ENCRYPTION_KEY);
       process.stdout.write(sql);
     });
   ' | psql "${STAGING_DATABASE_URL}" --single-transaction --set ON_ERROR_STOP=on
   ```
4. **Verify Staging Data & RLS Integrity:**
   - Run the read-only SQL verification queries in `PRODUCTION_VERIFICATION_CHECKLIST.md` Section 3 against the staging project.
   - Verify row counts for `users`, `notes`, `quizzes`, `institutes`, and `master_quiz_rooms`.
   - Shred temporary local files: `rm -f ./staging_restore.sql.gz.gcm*`.

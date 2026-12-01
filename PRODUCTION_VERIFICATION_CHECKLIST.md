# ELITELEARNX — PRODUCTION VERIFICATION CHECKLIST & OWNER RUNBOOK

**Target Environment:** Active Stage 3 Production Launch Gate  
**Scope:** Historical API Key Rotation, Actual Encrypted Database Backup & Staging Restore, PhonePe Sandbox/UAT End-to-End Verification, and Edge CORS/CSP/HSTS Verification  
**Remote Git History Note:** Confirmed by owner that Stage 3 has **not** been pushed to GitHub; remote Git history scanning is **NOT APPLICABLE**.

---

## 1. Historical API Key Rotation Checklist (Task 1 — Owner Action Required)

### 1.1 Audited External Provider Environment Variables & Non-Destructive Health Status

All credentials are read strictly from server-side `process.env` variables. None are bundled into `dist/assets/*` (`FRONTEND_BUNDLE_SECRET_LEAKS: 0`), and all partial key prefix logging in `src/server/routes/authRoutes.ts` and `src/server/services/youtubeService.ts` has been redacted (`[REDACTED]` / `YES`).

| Provider | Environment Variable(s) | Server-Side Only | Configured in `.env` | Non-Destructive Health Check | Rotation Status |
|---|---|---|---|---|---|
| **Supabase** | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Yes (`SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY` never sent to browser) | Yes | `HTTP 200 OK` (REST & Service Role verified) | **Owner Action Required** (Rotate `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY` in Supabase Dashboard) |
| **Google AI Studio (Gemini)** | `GEMINI_API_KEY_PRIMARY`, `GEMINI_API_KEY`, `GEMINI_API_KEY_BACKUP_1`, `GEMINI_API_KEY_BACKUP_2` | Yes (`src/server/services/aiProviders.ts`) | `GEMINI_API_KEY_PRIMARY` & `GEMINI_API_KEY` set; backups unset | `GEMINI_API_KEY_PRIMARY`: `HTTP 200 OK`<br>`GEMINI_API_KEY`: `HTTP 400 INVALID_ARGUMENT` (stale key) | **Owner Action Required** (Replace stale `GEMINI_API_KEY` with fresh key and rotate `GEMINI_API_KEY_PRIMARY`) |
| **Groq Cloud** | `GROQ_API_KEY` | Yes (`src/serverDb.ts`, `src/server/services/aiProviders.ts`) | Yes | `HTTP 200 OK` (`/openai/v1/models`) | **Owner Action Required** (Rotate in Groq Console) |
| **NVIDIA NIM** | `NVIDIA_API_KEY` | Yes (`src/serverDb.ts`, `src/server/services/aiProviders.ts`) | Yes | `HTTP 200 OK` (`/v1/models`) | **Owner Action Required** (Rotate in NVIDIA Build Console) |
| **TranscriptAPI** | `TRANSCRIPT_API_KEY`, `TRANSCRIPT_API_KEY_BACKUP` | Yes (`src/server/services/youtubeService.ts`) | Yes | Configured (Server-side header auth only) | **Owner Action Required** (Rotate in TranscriptAPI Dashboard) |
| **LiveKit Cloud** | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Yes (`src/server/routes/extractionAndChatRoutes.ts`) | Yes | Configured (JWT minting verified) | **Owner Action Required** (Rotate key pair in LiveKit Cloud) |
| **PhonePe PG** | `PHONEPE_ENV`, `PHONEPE_MERCHANT_ID`, `PHONEPE_SALT_KEY`, `PHONEPE_SANDBOX_SALT_KEY`, `PHONEPE_SALT_INDEX` | Yes (`src/server/routes/paymentRoutes.ts`, `src/institute/instituteRouter.ts`) | Not set in `.env` | Local HMAC/status/replay suite passes (`26/26`) | **Owner Action Required** (Configure UAT/Prod credentials from PhonePe Dashboard) |

### 1.2 Zero-Downtime Rotation Procedure (Never Revoke Before Replacement Is Verified)

1. **Supabase (`SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY`):**
   - Open `https://supabase.com/dashboard` -> Project Settings -> API.
   - Generate a new secret key, update `SUPABASE_SECRET_KEY` and `SUPABASE_SERVICE_ROLE_KEY` in `.env` / production secret manager, restart server, verify `HTTP 200`, and only then revoke the old secret key.
2. **Google AI Studio (`GEMINI_API_KEY_PRIMARY`, `GEMINI_API_KEY`, `GEMINI_API_KEY_BACKUP_1`, `GEMINI_API_KEY_BACKUP_2`):**
   - Open `https://aistudio.google.com/app/apikey`.
   - Create new API keys restricted to the **Generative Language API**.
   - Update `GEMINI_API_KEY_PRIMARY` and `GEMINI_API_KEY` in `.env` (removing the stale `GEMINI_API_KEY` that currently returns `400 INVALID_ARGUMENT`), verify `/api/generate` returns `200`, then delete old keys in Google AI Studio.
3. **Groq (`GROQ_API_KEY`):**
   - Open `https://console.groq.com/keys`, create a replacement key, update `GROQ_API_KEY` in `.env`, verify `GET https://api.groq.com/openai/v1/models` returns `200`, then delete the old key.
4. **NVIDIA (`NVIDIA_API_KEY`):**
   - Open `https://build.nvidia.com`, generate a replacement key, update `NVIDIA_API_KEY` in `.env`, verify `GET https://integrate.api.nvidia.com/v1/models` returns `200`, then revoke the old key.
5. **TranscriptAPI (`TRANSCRIPT_API_KEY`, `TRANSCRIPT_API_KEY_BACKUP`):**
   - Generate new primary and backup keys in TranscriptAPI Dashboard, update `.env`, verify `/api/youtube/transcript`, then revoke old keys.
6. **LiveKit (`LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`):**
   - Open `https://cloud.livekit.io` -> Settings -> Keys, create a new key pair, update `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` in `.env`, verify `/api/livekit/token`, then delete the old key pair.
7. **PhonePe (`PHONEPE_MERCHANT_ID`, `PHONEPE_SALT_KEY`, `PHONEPE_SANDBOX_SALT_KEY`, `PHONEPE_SALT_INDEX`):**
   - Retrieve active UAT or Production credentials from PhonePe Business Dashboard -> Developer Settings -> API Keys and configure them in `.env`.

---

## 2. Actual Encrypted Database Backup & Isolated Staging Restore (Task 2 — Owner Action Required)

### 2.1 Code & Cryptographic Audit of `scripts/backup_database.mjs`
- **`pg_dump` Execution & Exit-Code Handling:** Spawns `pg_dump --format=plain --no-owner --no-privileges` with `PGDATABASE` passed via environment variable (never CLI flags), checks exit code `=== 0`, rejects empty (0-byte) dumps, and redacts any `postgresql://` URI from `stderr` on failure.
- **Compression & Authenticated Encryption:** Compresses SQL with `zlib.gzipSync(..., { level: 9 })`, derives a 256-bit key via `PBKDF2-HMAC-SHA256` (`210,000` iterations, 16-byte CSPRNG salt), encrypts with `aes-256-gcm` (12-byte IV, 16-byte authentication tag, `ELX_GCM1` header), and zeroizes key/plaintext buffers (`key.fill(0)`, `sqlBuffer.fill(0)`).
- **Atomic Write, Temp Cleanup & Retention:** Writes to `<outFile>.tmp` (`0o600`), atomically renames to `<outFile>`, writes `<outFile>.sha256` manifest (`0o600`), unlinks `.tmp` on any error, and prunes expired backups (`BACKUP_RETENTION_DAYS`, default `30` days).

### 2.2 Exact Commands for Actual Encrypted Backup & Isolated Staging Restore
Because `SUPABASE_DB_URL`, `STAGING_DATABASE_URL`, and `BACKUP_ENCRYPTION_KEY` are not configured in `.env`, run the following commands after setting those three environment variables (and ensuring `pg_dump` / `psql` are installed via `brew install libpq`):

```bash
# 1. Configure required environment variables (NEVER commit these values)
export SUPABASE_DB_URL="postgresql://postgres.<project-ref>:<db-password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require"
export STAGING_DATABASE_URL="postgresql://postgres.<staging-ref>:<staging-password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require"
export BACKUP_ENCRYPTION_KEY="$(openssl rand -hex 32)"

# 2. Run actual encrypted database backup
npm run db:backup

# 3. Verify SHA-256 checksum manifest and AES-256-GCM authentication tag without writing plaintext to disk
LATEST_BACKUP="$(ls -t ./backups/elitelearnx_prod_*.sql.gz.gcm | head -n 1)"
shasum -a 256 -c "${LATEST_BACKUP}.sha256"
node scripts/backup_database.mjs --verify "${LATEST_BACKUP}"

# 4. Stream-decrypt directly into the ISOLATED STAGING database (NEVER run against SUPABASE_DB_URL)
node -e '
import("./scripts/backup_database.mjs").then(({ decryptBufferAes256Gcm }) => {
  const fs = require("fs");
  const enc = fs.readFileSync(process.argv[1]);
  const sql = decryptBufferAes256Gcm(enc, process.env.BACKUP_ENCRYPTION_KEY);
  process.stdout.write(sql);
});
' "${LATEST_BACKUP}" | psql "${STAGING_DATABASE_URL}" --single-transaction --set ON_ERROR_STOP=on

# 5. Verify restored tables, RLS policies, functions, and row counts on STAGING
psql "${STAGING_DATABASE_URL}" -c "
SELECT tablename, rowsecurity AS rls_enabled FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
SELECT proname, prosecdef FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid WHERE n.nspname = 'public' AND proname IN ('jwt_institute_id', 'is_institute_member', 'is_institute_owner');
SELECT
  (SELECT count(*) FROM public.users) AS users_count,
  (SELECT count(*) FROM public.notes) AS notes_count,
  (SELECT count(*) FROM public.folders) AS folders_count,
  (SELECT count(*) FROM public.quizzes) AS quizzes_count,
  (SELECT count(*) FROM public.flashcard_sets) AS flashcards_count,
  (SELECT count(*) FROM public.mind_maps) AS mindmaps_count,
  (SELECT count(*) FROM public.institutes) AS institutes_count,
  (SELECT count(*) FROM public.institute_wallet_transactions) AS wallet_txns_count;
"
```

---

## 3. PhonePe Real Sandbox/UAT Checkout & Webhook Checklist (Task 3 — Owner Action Required)

### 3.1 Environment Variables to Set in `.env` for Real UAT Testing
```env
PHONEPE_ENV="sandbox"
PHONEPE_LIVE_UAT="true"
PHONEPE_MERCHANT_ID="<YOUR_PHONEPE_UAT_MERCHANT_ID>"
PHONEPE_SANDBOX_SALT_KEY="<YOUR_PHONEPE_UAT_SALT_KEY>"
PHONEPE_SALT_INDEX="1"
```

### 3.2 End-to-End UAT Execution & Verification Steps
1. **Initiate Checkout:** Log in as a test user and call `POST /api/payment/phonepe/initiate` with `{ "planId": "monthly" }` (or `/api/institute/:id/wallet/pay-initiate` for B2B top-up). Confirm `TXN_...` is registered in `pendingPaymentTxns` and `simulationUrl` redirects to PhonePe UAT (`https://mercury-t2.phonepe.com/...`).
2. **Pending State Protection (`PAYMENT_PENDING`):** Confirm that if an intermediate `PAYMENT_PENDING` webhook or callback arrives before completion, the server returns `status: "PENDING"` (or redirects to `?payment=pending`), grants `0` credits, and keeps the pending transaction open.
3. **Complete Successful Sandbox Payment:** Complete the payment on PhonePe UAT.
4. **Server-to-Server Status Verification:** With `PHONEPE_LIVE_UAT="true"`, confirm `/api/payment/phonepe/callback` queries `GET https://api-preprod.phonepe.com/apis/pg-sandbox/pg/v1/status/{merchantId}/{txnId}` with `X-VERIFY` (`SHA256(statusPath + saltKey) + ### + saltIndex`) and `X-MERCHANT-ID`, verifying `code === "PAYMENT_SUCCESS"`, `state === "COMPLETED"`, `merchantId`, `merchantTransactionId`, and `amount === pendingTxn.amountInPaise`.
5. **Confirm Single Fulfillment:** Verify user tier/credits (or institute wallet balance) increment once.
6. **Replay & Duplicate Protection:** Replay both the browser callback (`403` redirect to `payment=failed`) and the signed webhook (`200 { "success": true, "message": "Transaction already processed." }`) and confirm zero duplicate credits.
7. **Failed / Cancelled / Tampered Amount Protection:** Verify that failed/cancelled payments close with `status: "FAILED"` and `0` credits, and tampered amounts/merchant IDs return `HTTP 400` without burning the pending transaction.

# ELITELEARNX — COMPLETE P0 PRODUCTION READINESS AUDIT

**Audit Date:** 2026-11-12  
**Audit Scope:** Complete static, unit, database (non-destructive), and isolated sandbox E2E verification of P0 Issues #1–#7 + Core Regressions  
**Policy Followed:** Strict Audit-First — **0 application code changes**, **0 production/Supabase writes or mutations**, **0 secrets/tokens/hashes exposed**

---

## A. Executive Summary

- **Total P0 issues audited:** 7
- **Fully verified (`PASS`):** 0
- **Partially verified (`PARTIAL`):** 5 (#1 Persistence, #3 Auth, #5 Sanitizer, #6 State Isolation, #7 AI Queue)
- **Failed (`FAIL`):** 2 (#2 RLS / App Authorization Boundaries, #4 Password & Response Security)
- **Blocked (sub-checks only):** Authenticated cross-tenant Supabase JWT tests & destructive multi-restart Supabase state tests (blocked by Safety Rules #3–#4 prohibiting mutating/seeding live production Supabase Auth/DB records).
- **Overall Production Readiness:** **NOT READY — CRITICAL ISSUES REMAIN**

While the core defensive building blocks (RLS migration [`20261111_mvp_production_rls_lockdown.sql`](supabase/migrations/20261111_mvp_production_rls_lockdown.sql), salted `scrypt` hashing in [`src/utils/password.ts`](src/utils/password.ts), [`src/utils/textSanitizer.ts`](src/utils/textSanitizer.ts), [`src/utils/b2bUtils.ts`](src/utils/b2bUtils.ts), and [`src/utils/aiQueue.ts`](src/utils/aiQueue.ts)) are in place, independent runtime verification exposed **unauthenticated/cross-user IDORs**, **salted `passwordHash` leakage in auth JSON responses**, **unconfigured `DISABLE_LOCAL_DISK_DB` + direct `db.json` writes**, and **unguarded AI `fetch` paths bypassing `aiQueue`**.

---

## B. P0 Issue Matrix

| Issue | Static Audit | Unit Test | Integration Test | Live E2E | Result |
|---|---|---|---|---|---|
| #1 Persistence | PARTIAL | NOT TESTED | PARTIAL | PARTIAL | **PARTIAL** |
| #2 RLS | PARTIAL | NOT TESTED | PARTIAL | FAIL | **FAIL** |
| #3 Auth | PARTIAL | NOT TESTED | PASS | PARTIAL | **PARTIAL** |
| #4 Password Security | FAIL | NOT TESTED | FAIL | FAIL | **FAIL** |
| #5 Sanitizer | PARTIAL | PARTIAL | PASS | PASS | **PARTIAL** |
| #6 State Isolation | PARTIAL | PASS | PASS | NOT TESTED | **PARTIAL** |
| #7 AI Queue | PARTIAL | PARTIAL | PASS | PARTIAL | **PARTIAL** |

*(Per audit rubric: HTTP 200 and successful compilation were never counted alone as E2E proof.)*

---

## C. Findings

### P0 #1 — Local Disk + Supabase Dual-State

#### Finding 1.1 (High): `DISABLE_LOCAL_DISK_DB=true` is NOT set in `.env`, and direct unguarded disk writes still execute
- **Exact file and function:** `.env`; [`src/serverDb.ts`](src/serverDb.ts) (`writeLocalCacheSafely`, `writeSessionsCacheSafely`); [`server.ts`](server.ts) (`app.post("/api/notes/generate-handwritten")` line ~8202, `app.get("/api/notes/download/:id/:type")` line ~8334, `saveCanonicalExplanationsToDisk` line 206, `error.log` append line 16954).
- **Actual behavior:** Running server process has `DISABLE_LOCAL_DISK_DB` unset (`data/db.json`, `data/sessions.json`, and `data/institute_db.json` were modified on disk at `2026-11-12T00:36`). Additionally, lines 8202 and 8334 of `server.ts` call `fs.writeFileSync(dbPath, ...)` directly without checking `DISABLE_LOCAL_DISK_DB === 'true'`, and `saveCanonicalExplanationsToDisk()` writes `data/canonical_weakpoint_explanations.json` unconditionally.
- **Expected behavior:** Single authoritative Supabase store in production with `DISABLE_LOCAL_DISK_DB=true` enabled and zero unguarded `db.json` writes.
- **Reproduction steps:** Inspect running server env and file timestamps (`data/db.json` updated `00:36`); search `fs.writeFileSync` in `server.ts`. Conversely, booting isolated sandbox on port `3102` with `DISABLE_LOCAL_DISK_DB=true` (`PERSIST-01`) kept `data/` empty (`[]`) after user registration and folder creation.
- **Severity:** High
- **Evidence:** Sandbox `PERSIST-01: PASS` (`files in sandbox data/ = []`), contrasted with live `.env` absence (`DISABLE_LOCAL_DISK_DB` absent) and `server.ts:8202,8334`.
- **Recommended fix:** Set `DISABLE_LOCAL_DISK_DB=true` in production `.env`, remove/guard direct `fs.writeFileSync(dbPath)` blocks at `server.ts:8202,8334` behind `serverDb.save()`, and gate `canonical_weakpoint_explanations.json` / `error.log` writes when disk persistence is disabled.

#### Finding 1.2 (Medium): Debounced 350ms Supabase sync window can drop in-flight mutations on crash when disk DB is disabled
- **Exact file and function:** [`src/serverDb.ts`](src/serverDb.ts) (`scheduleSupabaseSync`, `flushSupabaseSync`).
- **Actual behavior:** Critical state setters (`setUsers`, `setNotes`, `setFolders`, `issueSessionPair`) trigger an async 350ms debounced sync. With `DISABLE_LOCAL_DISK_DB=true`, an ungraceful process termination within 350ms loses the mutation unless synced synchronously via Supabase relational calls.
- **Expected behavior:** Authoritative synchronous persistence on critical mutations before returning HTTP success.
- **Severity:** Medium
- **Recommended fix:** Await direct relational Supabase writes for critical mutations rather than relying solely on debounced `system_configs` snapshots.

---

### P0 #2 — Supabase RLS Tenant Isolation & API Authorization Boundaries

#### Finding 2.1 (Critical): Unauthenticated IDOR on Note Download and Handwritten Synthesis
- **Exact file and function:** [`server.ts`](server.ts) — `app.get("/api/notes/download/:id/:type")` (line 8229) and `app.post("/api/notes/generate-handwritten")` (line 8044); [`src/components/workspace/NotesWorkspace.tsx`](src/components/workspace/NotesWorkspace.tsx) (lines 117, 122).
- **Actual behavior:** Neither backend endpoint calls `getAuthUserId(req)` or verifies note ownership / `isPublic`. Any unauthenticated caller knowing or enumerating a `noteId` can download the full formatted note (`GET /api/notes/download/demo-note-1/notes` -> HTTP `200`) or trigger handwritten HTML synthesis/AI calls (`POST /api/notes/generate-handwritten` -> HTTP `200`). *(Note: Frontend uses `window.open(...)` at `NotesWorkspace.tsx:117,122`, which omits `Authorization` headers.)*
- **Expected behavior:** Both endpoints must authenticate the caller and confirm `note.userId === userId` (or `isPublic === true` for explicit public shared downloads).
- **Reproduction steps:** Run `curl http://localhost:3101/api/notes/download/demo-note-1/notes` and `curl -X POST -H "Content-Type: application/json" -d '{"noteId":"demo-note-1"}' http://localhost:3101/api/notes/generate-handwritten` with no `Authorization` header.
- **Severity:** Critical
- **Evidence:** Sandbox E2E `IDOR-04: FAIL (status 200, foreign note content returned=true)`, `IDOR-05: FAIL (status 200)`.
- **Recommended fix:** Require authentication + ownership check on both routes (or validate `isPublic` strictly for shared slugs). Update `NotesWorkspace.tsx` to fetch downloads with `Authorization` header into a Blob URL (or issue short-lived signed download tokens).

#### Finding 2.2 (Critical): Cross-User Folder Deletion and Blind Rename IDOR in Local/Fallback Mode
- **Exact file and function:** [`server.ts`](server.ts) — `app.delete("/api/folders/delete")` (line 21208) and `app.put("/api/folders/rename")` (line 21139).
- **Actual behavior:** When `USE_SUPABASE === false` (or falling through), `DELETE /api/folders/delete` filters `serverDb.getFolders()` only by `f.id !== folderId` without checking `f.userId === userId`, letting User B permanently delete User A's folder (`200`). `PUT /api/folders/rename` returns `200 { success: true }` when `idx === -1` in local mode instead of `404`.
- **Expected behavior:** Strict ownership check (`f.userId === userId`) in both Supabase and local store branches, returning `404`/`403` when not owned.
- **Reproduction steps:** User A creates folder (`folderId`). User B sends `DELETE /api/folders/delete` with `{ folderId }`. User A's `GET /api/folders` no longer contains the folder.
- **Severity:** Critical
- **Evidence:** Sandbox test `FOLDER DELETE IDOR (B deletes A folder): { delByB_status: 200, stillExistsForA: false }`; `REG-FOLDER-01: FAIL (B_rename:200)`.
- **Recommended fix:** Enforce `f.userId === userId` ownership validation before mutating or returning `200` on both `/api/folders/delete` and `/api/folders/rename`.

#### Finding 2.3 (High): `GET /api/quiz/get/:id` Lacks Ownership Verification in Supabase Branch
- **Exact file and function:** [`server.ts`](server.ts) — `app.get(["/api/quiz/get/:id", "/api/quiz/get-by-note/:id"])` (line 15379).
- **Actual behavior:** Unlike `/api/mindmap/get/:id` (`.eq("user_id", dbUserUuid)`) and `/api/flashcards/get/:id` (`.eq("user_id", userUuid)`), `/api/quiz/get/:id` queries `quizzes` via `supabaseAdmin` by `id`/`note_id` **without** filtering by `user_id`.
- **Expected behavior:** Query must scope to the authenticated user's `user_id` (and verify note ownership or B2B assignment access).
- **Severity:** High
- **Recommended fix:** Add `.eq("user_id", userUuid)` / ownership validation matching sibling endpoints.

#### Finding 2.4 (Medium): `public.is_institute_member(TEXT)` Remains Executable by `anon` via `PUBLIC` Role
- **Exact file and function:** [`supabase/migrations/20261111_mvp_production_rls_lockdown.sql`](supabase/migrations/20261111_mvp_production_rls_lockdown.sql) (line 173).
- **Actual behavior:** The migration ran `REVOKE ALL ON FUNCTION public.is_institute_member(TEXT) FROM anon`, which does not revoke PostgreSQL's default `EXECUTE` privilege inherited from `PUBLIC`. In live probe, `anon.rpc('is_institute_member', { target_institute_id: 'x' })` succeeded returning a boolean instead of `42501`.
- **Expected behavior:** Revoke `PUBLIC` execution (`REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC, anon`) so unauthenticated clients cannot invoke `SECURITY DEFINER` helpers as an existence oracle (for `is_institute_member` UUID/ID checks).
- **Evidence:** Live Supabase probe output: `ANON RPC is_institute_member(target_institute_id) -> NO ERROR (data type: boolean)`, whereas all 41 tables returned `anon_visible: 0` and `ANON INSERT` returned `42501`. *(Authenticated cross-user/cross-tenant live JWT probes were BLOCKED by Safety Rules #3–#4.)*
- **Severity:** Medium
- **Recommended fix:** Add `REVOKE ALL ON FUNCTION public.jwt_institute_id(), public.is_institute_member(TEXT), public.is_institute_owner(TEXT) FROM PUBLIC;` in a follow-up migration.

#### Finding 2.5 (Medium): Unauthenticated Master Quiz Leaderboard Endpoint
- **Exact file and function:** [`server.ts`](server.ts) — `app.get("/api/master-quiz/rooms/:roomCode/leaderboard")` (line 23292).
- **Actual behavior:** Endpoint does not validate a Bearer token or check room participation, exposing participant `userId`, `displayName`, and scores to any caller with a room code.
- **Severity:** Medium
- **Recommended fix:** Require authentication (`getAuthUserId`) and verify host/participant membership or explicit public room flag before returning leaderboard data.

---

### P0 #3 — Session & Authentication Security

#### Finding 3.1 (Medium): Missing Cross-Tab Logout / Account-Switch Synchronization
- **Exact file and function:** [`src/App.tsx`](src/App.tsx), [`src/main.tsx`](src/main.tsx).
- **Actual behavior:** No `window.addEventListener('storage', ...)` handler exists anywhere under `src/`. If a user logs out or logs into a different account in Tab B, Tab A continues rendering User A's cached React `user`/`activeNote` state until reload or token revocation triggers a `401`.
- **Expected behavior:** Listen for `storage` changes on `token` / `elite_portal_mode` across tabs and immediately reconcile or clear stale React workspace state.
- **Severity:** Medium
- **Recommended fix:** Add a `storage` event listener in `src/App.tsx` that triggers `handleLogout()` when `localStorage.token` is cleared or reloads state cleanly if `token` changes to another user.

#### Finding 3.2 (Medium): Endpoints Using `sessions[token]` Instead of `resolveUserIdFromToken(token)` Reject Uncached Supabase JWTs
- **Exact file and function:** [`server.ts`](server.ts) (~40 endpoints including `/api/context-chat` line 17184, `/api/ai-teacher/chat` line 17352, `/api/ai-teacher/upload-pdf` line 16611, `/api/folders/*`, `/api/master-quiz/*`, `/api/admin/config/*`).
- **Actual behavior:** `sessions` Proxy (`server.ts:1812`) validates local expiry and invalidation timestamps accurately, but cannot verify a fresh 3-part Supabase JWT that hasn't yet been cached via `/api/auth/current` or `/api/auth/profile`.
- **Severity:** Medium
- **Recommended fix:** Standardize all protected endpoints on `await getAuthUserId(req)` / `await resolveUserIdFromToken(token)`.

#### Finding 3.3 (Info / Regression): Guest Mode Server Persistence Unconditionally Blocked
- **Exact file and function:** [`server.ts`](server.ts) (`resolveUserIdFromToken` line 1861, `getAuthUserId` line 1911); [`src/App.tsx`](src/App.tsx) (line 453).
- **Actual behavior:** Security hardening rejects all `guest-session-*` tokens (`401`) and `App.tsx` forces unauthenticated users directly to `/login`, leaving legacy `guest-session-` conditional branches in `server.ts` unreachable and Guest Mode non-functional.
- **Evidence:** Sandbox `AUTH-01, 02, 04, 05, 06, 07, 08, 09` all passed cleanly (`PASS`: refresh rotation revokes old access tokens, refresh tokens are one-time-use, logout invalidates both, password change revokes all sessions, malformed/legacy tokens return `401`). Multi-tab & browser session restore UI were not tested via Playwright.

---

### P0 #4 — Default Password Removal & Scrypt Security

#### Finding 4.1 (Critical): Salted `passwordHash` Exposed in Auth and Local Admin API Responses
- **Exact file and function:** [`server.ts`](server.ts) — `enrichUser` (lines 1099–1110), `app.post("/api/auth/register")`, `app.post("/api/auth/login")`, `app.get("/api/auth/profile")`, `app.get("/api/auth/current")`, and `app.get("/api/admin/users")` local branch (line 9618).
- **Actual behavior:** `enrichUser(user)` constructs `{ ...user, ... }` without stripping `passwordHash`. As a result, `/api/auth/register`, `/api/auth/login`, `/api/auth/current`, `/api/auth/profile`, and local `/api/admin/users` return the user's `scrypt$<salt>$<hash>` string in JSON responses! *(Note: `/api/institute/login` at `instituteRouter.ts:1363` properly strips `passwordHash`.)*
- **Expected behavior:** `passwordHash` must never leave the server in any API response.
- **Reproduction steps:** Register or sign in via `POST /api/auth/register` or `POST /api/auth/login`, or call `GET /api/auth/current`; inspect `.user.passwordHash` in JSON response.
- **Severity:** Critical
- **Evidence:** Sandbox E2E `PWD-01: FAIL (passwordHash present in /register response = true)`, `PWD-02: FAIL (scrypt hash present = true)`, `PWD-03: FAIL (hash present = true)`.
- **Recommended fix:** Strip `passwordHash` centrally inside `enrichUser()` (`const { passwordHash, ...safeUser } = user as any;`) and sanitize all user projections in `/api/admin/users` + `/api/admin/users-list`.

#### Finding 4.2 (Medium): User Enumeration Error Message on Login & Test Email Credit Backdoor
- **Exact file and function:** [`server.ts`](server.ts) — `loginLocalUser` (line 2791) and `register` (lines 2195, 2357).
- **Actual behavior:**
  1. `loginLocalUser` returns `"User not found with this email"` for unregistered emails vs `"Invalid email or password"` for wrong passwords (`AUTH-03: FAIL`), enabling account enumeration.
  2. Any registration with `"streak_audit_test_"` in the email grants **500 credits** instead of **3 credits** (`PWD-06: FAIL`).
- **Expected behavior:** Uniform `401` `"Invalid email or password"` message and no magic-email credit backdoors in production code.
- **Evidence:** Sandbox E2E `AUTH-03: FAIL (msg="User not found with this email")`, `PWD-06: FAIL (credits granted=500)`. *(Note: `PWD-04` passed — seeded `admin-id` without `passwordHash` rejected `admin@123`, empty, and preset passwords.)*
- **Severity:** Medium (High for financial credit abuse on the 500-credit backdoor)
- **Recommended fix:** Remove the `"streak_audit_test_"` conditional at lines 2195 & 2357 immediately and return generic `"Invalid email or password"` at line 2791.

---

### P0 #5 — PDF/DOCX/PPTX Unicode Sanitization

#### Finding 5.1 (High): Local `sanitizeUnicodeText` Shadow Function Misses Unpaired Surrogates, BOM & C1 Controls Before Supabase RPC
- **Exact file and function:** [`server.ts`](server.ts) — local `function sanitizeUnicodeText` at line 6569 (shadowing imported `sanitizeUnicodeText` from [`src/utils/textSanitizer.ts`](src/utils/textSanitizer.ts)) called inside `saveNoteAndDeductCreditAtomic` (lines 6597–6602).
- **Actual behavior:** While line 43 imports the full `sanitizeUnicodeText` from `src/utils/textSanitizer.ts`, line 6569 redefines a local `sanitizeUnicodeText` inside `server.ts` that ONLY strips `[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]`. AI-generated outputs (`savedNote.notesText`, `savedNote.handwrittenText`, which do not originate from `req.body` middleware) pass through this weaker local function before calling PostgreSQL RPC `save_note_and_deduct_credit`, leaving literal `\u0000`, C1 controls (`\u0080-\u009F`), non-chars (`U+FDD0-U+FDEF, U+FFFE, U+FFFF`), and lone UTF-16 surrogates unstripped before JSONB persistence.
- **Expected behavior:** Single unified sanitizer from `src/utils/textSanitizer.ts` applied consistently before every AI output persistence call.
- **Severity:** High
- **Evidence:** Static audit of `server.ts:43` vs `server.ts:6569-6602`.
- **Recommended fix:** Delete the shadowing helper at `server.ts:6569` and delegate directly to the imported `sanitizeUnicodeText` (accepting `null | undefined` cleanly).

#### Finding 5.2 (Low): `textSanitizer.ts` Edge Cases (`maxDepth=32`, Astral Non-Chars, Literal `\u0000` in Code)
- **Exact file and function:** [`src/utils/textSanitizer.ts`](src/utils/textSanitizer.ts) (`sanitizeUnicodeText`, `sanitizeDeep`).
- **Actual behavior:**
  1. `SAN-U19` (`FAIL`): Objects nested deeper than `maxDepth = 32` return raw subtrees untouched, keeping own `__proto__` keys and unsanitized strings beyond depth 32.
  2. `SAN-U15` (`FAIL`): Supplementary plane Unicode non-characters (`U+1FFFE`, `U+10FFFF`) are preserved instead of stripped (only BMP non-characters are matched).
  3. `SAN-U22`: Replacing literal `/\\u0000/gi` everywhere strips valid programming study notes containing C/JS escape literals like `"\u0000"`.
- **Evidence:** Unit suite `20/23` passed (`SAN-U01..U14, U16..U18, U20, U21, U23` passed, confirming null bytes, C0/C1, BOM, lone surrogates, emojis `🚀🎓👍🏽`, math `∑∫√π≤≥ 𝔸𝑥`, Hindi `नमस्ते`, tabs/newlines, `skipKeys` base64, and `Buffer` preservation). Live sandbox E2E (`SAN-01`, `SAN-EXT-01`, `SAN-EXT-02`, `SAN-EXT-03`) confirmed `/api/auth/update-profile`, `/api/notes/extract-file`, and `/api/ai-teacher/upload-pdf` sanitize text without corrupting binary base64 payloads. Binary DOCX/PPTX/RTF/Web extraction paths were verified statically only.
- **Severity:** Low
- **Recommended fix:** Always strip `__proto__`/`constructor`/`prototype` even at depth limit, and add astral non-character regex if needed.

---

### P0 #6 — B2B vs B2C State Isolation

#### Finding 6.1 (Low / Scope Alignment): Institute Mode Entry Points Remain Exposed in Auth UI
- **Exact file and function:** [`src/App.tsx`](src/App.tsx) (lines 1489–1499, 1598–1609, 1636–1645).
- **Actual behavior:** Audit instructions note Institute Mode was removed from B2C UI, yet `App.tsx` auth UI still displays the `"Institute / B2B"` tab switcher and `"Access Institute Portal ->"` button, mounting `InstitutePortalView`. Meanwhile, all workspace-level state isolation (`isB2bInstituteNote`, `key="b2b:id" / "b2c:id"`, scoped branding matching `instituteId`, `note.id` state resets across `EliteWorkspace`, `NotesWorkspace`, `QuizWorkspace`, `FlashcardsWorkspace`, `MindMapWorkspace`, `LearningPathWorkspace`, and `AITeacherDrawer`, plus `/api/notes/list` B2B filtering) is correctly wired.
- **Severity:** Low (or Medium if B2B `sourceNoteId` fallback at `instituteRouter.ts:536` queries `serverDb.getNotes()` without checking `sNote.userId === userId`)
- **Evidence:** Unit suite `B2B-U01..U06` `6/6 PASS`; sandbox integration `REG-B2B-01 PASS`. Live browser DOM switching across accounts/tabs was `NOT TESTED` (no Playwright UI automation).
- **Recommended fix:** Add `sNote.userId === userId` filter at `instituteRouter.ts:536` and align frontend `/institute` entry points with product intent.

---

### P0 #7 — AI Queue, Circuit Breaker & Async Job Processing

#### Finding 7.1 (High): Three Chat/Audit AI Endpoints Bypass `aiQueue` and `aiCircuitBreaker`
- **Exact file and function:** [`server.ts`](server.ts) — `app.post("/api/context-chat")` (line 17267), `app.post("/api/ai-teacher/chat")` (line 17524), and `generateSummaryAuditorAI()` external provider fallback (line 18581).
- **Actual behavior:** While note generation (`generateContentWithFallbackAndRotation`, `generateWithProviderFallback`, `generateGeminiQueued`) and extraction endpoints route through `aiQueue.enqueue()` + `aiCircuitBreaker`, these three external NVIDIA/Groq loops execute raw unqueued `fetch(provider.url, ...)` calls directly. Concurrent traffic on AI Teacher Chat, Context Chat, or Summary Auditor can still trigger outbound `429` stampedes without queue bounding or circuit protection.
- **Expected behavior:** Every outbound LLM request across all features must pass through `invokeExternalProviderCompletion()` / `aiQueue` / `aiCircuitBreaker`.
- **Severity:** High
- **Recommended fix:** Replace the raw `fetch` loops at lines 17267, 17524, and 18581 with `aiQueue.enqueue()` + `aiCircuitBreaker`.

#### Finding 7.2 (Medium): `ProviderCircuitBreaker` Can Lock Permanently in `HALF_OPEN` if Probe Never Records Outcome
- **Exact file and function:** [`src/utils/aiQueue.ts`](src/utils/aiQueue.ts) (`ProviderCircuitBreaker.canAttempt` lines 195–206) and [`server.ts`](server.ts) (`generateContentWithFallbackAndRotation` lines 4689–4704).
- **Actual behavior:** When `OPEN` transitions to `HALF_OPEN`, `canAttempt('gemini')` sets `halfOpenProbeInFlight = true` and rejects all subsequent callers. In `generateContentWithFallbackAndRotation`, if a probe throws `"No active Gemini API keys"` before the loop or fails solely with non-transient errors (HTTP 400 `isAuthOrUnsupported` -> `transientFailures === 0`), neither `recordSuccess` nor `recordFailure` is called. As proven in unit test `CB-U03`, `halfOpenProbeInFlight` remains `true` indefinitely and **all future Gemini calls are rejected forever** until server restart!
- **Expected behavior:** Any probe invocation must settle the breaker (`finally` guard or probe lease expiry).
- **Evidence:** Unit test `CB-U03: FAIL (probeGranted=true, subsequent canAttempt=false,false state=HALF_OPEN => STUCK)`.
- **Recommended fix:** Add a probe lease TTL inside `ProviderCircuitBreaker` (or `try/finally` in callers) so an unsettled probe auto-releases after timeout.

#### Finding 7.3 (Low): `AiTaskQueue` Decrements `activeCount` in `.finally()` After `next.resolve()`, Plus Hung Tasks Rely on Caller Timeouts
- **Exact file and function:** [`src/utils/aiQueue.ts`](src/utils/aiQueue.ts) (`drain` lines 124–143).
- **Actual behavior:** Resolving/rejecting the caller's promise in `.then()` happens one microtask *before* `.finally()` decrements `activeCount` (`Q-U04`, `Q-U05`), and tasks without caller-supplied timeouts hold slots forever (`Q-U07`). In real server calls (`Q-HTTP-1/4/10`, `Q-HTTP-ABORT`), `generateWithTimeout` + `AbortController` prevented any slot leaks (`activeAfter=0`).
- **Severity:** Low
- **Recommended fix:** Decrement `activeCount` and call `drain()` *before* invoking `next.resolve()` / `next.reject()`, and optionally add a hard `taskExecutionTimeoutMs` safeguard inside `AiTaskQueue`.

---

## D. Security Findings (Prioritized)

| Severity | Finding | Location |
|---|---|---|
| **Critical** | `passwordHash` (`scrypt$...`) returned in `/register`, `/login`, `/current`, `/profile`, local `/admin/users` | [`server.ts`](server.ts#L1099-L1110) (`enrichUser`, `L9618`) |
| **Critical** | Unauthenticated IDOR on `GET /api/notes/download/:id/:type` & `POST /api/notes/generate-handwritten` | [`server.ts`](server.ts#L8044), [`L8229`](server.ts#L8229) |
| **Critical** | Cross-user `DELETE /api/folders/delete` (deletes foreign folders in local mode) + blind `200` on rename | [`server.ts`](server.ts#L21139-L21250) |
| **High** | `500`-credit registration backdoor (`streak_audit_test_` email check) | [`server.ts`](server.ts#L2195), [`L2357`](server.ts#L2357) |
| **High** | `GET /api/quiz/get/:id` Supabase lookup lacks `user_id` ownership check | [`server.ts`](server.ts#L15379) |
| **High** | Local `sanitizeUnicodeText` shadow omits surrogates/BOM/C1 before `save_note_and_deduct_credit` RPC | [`server.ts`](server.ts#L6569) |
| **High** | `DISABLE_LOCAL_DISK_DB=true` missing from `.env` + direct `fs.writeFileSync` at `L8202,8334` | `.env`, [`server.ts`](server.ts#L8202) |
| **Medium** | `public.is_institute_member(TEXT)` callable by `anon` (`PUBLIC` execute grant not revoked) | [`20261111_mvp_production_rls_lockdown.sql`](supabase/migrations/20261111_mvp_production_rls_lockdown.sql#L173) |
| **Medium** | Unauthenticated `GET /api/master-quiz/rooms/:roomCode/leaderboard` exposes scores & `userId`s | [`server.ts`](server.ts#L23292) |
| **Medium** | User-enumeration message `"User not found with this email"` on login | [`server.ts`](server.ts#L2791) |
| **Medium** | ~40 endpoints use `sessions[token]` proxy instead of `resolveUserIdFromToken(token)` (uncached JWTs rejected) | [`server.ts`](server.ts#L1812) |
| **Medium** | Missing cross-tab `storage` event listener for logout / account switching | [`src/App.tsx`](src/App.tsx) |
| **Low** | `B2B` `sourceNoteId` fallback fetches personal `serverDb.getNotes()` without `userId` check | [`src/institute/instituteRouter.ts`](src/institute/instituteRouter.ts#L536) |

---

## E. Regression Findings

- **`npm run lint` (`tsc --noEmit`) — FAIL (`18` TypeScript errors):** Errors are confined to 5 pre-existing legacy test scripts under `test/` (`test_dedicated_exam_page_suite.ts`, `test_login_autohealing_suite.ts`, `test_single_workspace_consolidation.ts`, `test_superadmin_b2b_suite.ts`, `test_weakpoint_strict_source_and_retry_suite.ts`) referencing outdated interfaces/types. Production code (`src/` and `server.ts`) builds cleanly.
- **Guest Mode Inaccessible:** Security lockdown at `server.ts:1861,1911` and `App.tsx:453` blocks all `guest-session-*` tokens (`401`) and redirects visitors to login; Guest Mode cannot generate/save notes.
- **Master Quiz Max Participant Limit Missing:** `POST /api/master-quiz/rooms/join` (`server.ts:22511-22588`) has no participant limit check; `leaderboard` lacks auth.
- **Master Quiz E2E Creation / Live AI Generation:** Note creation (`POST /api/notes/create`) failed cleanly (`500` without credit loss) in the isolated sandbox because external AI keys were deliberately replaced with an invalid test key (`Safety Rule #5/#7/#9`); therefore full live AI note -> Master Quiz E2E generation and >45s `HTTP 202` frontend polling UI flow were not run against live LLM providers.
- **Working Regressions Verified:**
  - `npm run build`: **PASS** (`✓ built in 4.83s`, `dist/server.cjs 1.2mb`; note existing chunk size warning on `vendor-pdf` `984.61 kB`).
  - `npx tsx test/summaryAuditRegression.test.ts`: **PASS** (`exit code 0`).
  - Public endpoints (`/api/plans`, `/api/public-rules`, `/api/cms/content`): **PASS** (`200`).
  - `/api/institute/my-context`: **PASS** (`401` anon, `200` empty memberships for B2C user).
  - `/api/notes/extract-file` (UTF-8 text + Unicode) and `/api/ai-teacher/upload-pdf` (invalid PDF rejection without base64 corruption): **PASS**.

---

## F. Production Readiness Decision

**Decision:** **3. NOT READY — CRITICAL ISSUES REMAIN.**

**Justification:** Live sandbox API tests confirmed three severe vulnerabilities that must be resolved before production launch or moving cleanly into P1 modularization:
1. Unauthenticated access to foreign notes (`GET /api/notes/download/:id/:type`, `POST /api/notes/generate-handwritten`) and cross-user folder deletion (`DELETE /api/folders/delete` in local/fallback mode).
2. `scrypt` password hashes leaked in JSON payloads of `/api/auth/register`, `/api/auth/login`, `/api/auth/current`, `/api/auth/profile`, and local `/api/admin/users`.
3. `500`-credit registration backdoor (`streak_audit_test_`), `DISABLE_LOCAL_DISK_DB=true` missing from `.env` + direct `db.json` writes, and unqueued AI routes (`context-chat`, `ai-teacher/chat`, `summary-audit` fallback) plus permanent `HALF_OPEN` breaker lock risk.

---

## G. Recommended Fix Order

1. **Security / Data Loss (Do First):**
   - Strip `passwordHash` inside `enrichUser()` and `/api/admin/users` local response.
   - Gate `GET /api/notes/download/:id/:type`, `POST /api/notes/generate-handwritten`, `GET /api/quiz/get/:id`, and `GET /api/master-quiz/rooms/:roomCode/leaderboard` behind auth + ownership/public checks (`NotesWorkspace` Blob fetch or signed download token).
   - Fix `DELETE /api/folders/delete` and `PUT /api/folders/rename` local ownership checks; fix `instituteRouter.ts:536` `sourceNoteId` user check.
   - Revoke `PUBLIC` execute grant on `public.is_institute_member(TEXT)` / `jwt_institute_id()` / `is_institute_owner(TEXT)`.
   - Replace generic `"User not found with this email"` with `"Invalid email or password"`.
   - Set `DISABLE_LOCAL_DISK_DB=true` in `.env` and remove/guard direct `fs.writeFileSync(dbPath)` calls (`server.ts:8202,8334`).
2. **Financial / Credit Integrity:**
   - Remove the `"streak_audit_test_"` `500`-credit registration backdoor (`server.ts:2195,2357`).
   - Delete shadowing `sanitizeUnicodeText` (`server.ts:6569`) so `save_note_and_deduct_credit` always receives full `textSanitizer.ts` sanitization and never trips `22P05` crashes.
3. **AI Generation Reliability:**
   - Route `/api/context-chat`, `/api/ai-teacher/chat`, and `generateSummaryAuditorAI` fallback through `aiQueue` + `aiCircuitBreaker`.
   - Add a `HALF_OPEN` probe lease timeout / `finally` guarantee in `ProviderCircuitBreaker` so providers never lock permanently in `HALF_OPEN`.
   - Decrement `AiTaskQueue.activeCount` before calling `next.resolve/reject`.
4. **Application Functionality & Auth Consistency:**
   - Standardize remaining `sessions[token]` routes to `resolveUserIdFromToken(token)`.
   - Add cross-tab `storage` listener in `src/App.tsx`.
   - Enforce `maxParticipants` in Master Quiz room joins and reconcile intended Guest Mode UX vs `/api/auth` redirect.
   - Fix `sanitization` depth-limit `__proto__` filtering & decide on intended Institute portal visibility in `App.tsx`.
5. **Performance & Maintainability (P1 Next):**
   - Proceed with Issue #8 (breaking `server.ts`, `instituteRouter.ts`, `InstitutePortalView.tsx` into micro-modules) and Issue #9 (`vendor-pdf` / `EliteWorkspace` bundle chunk splitting) + repair the 5 stale TypeScript test files in `test/`.

---

## Executed Checks & Untested Scope Appendix

### Executed Checks
1. **`npm run build`**: `PASS` (`vite build` built in `4.83s`; `esbuild server.ts` `dist/server.cjs 1.2mb` in `57ms`).
2. **`npm run lint` (`tsc --noEmit`)**: `FAIL` (`18` TS errors in 5 stale `test/*.ts` files; `0` errors in runtime build).
3. **`npx tsx test/summaryAuditRegression.test.ts`**: `PASS` (exit code `0`).
4. **Live Non-Destructive Supabase RLS Probe (`rls_probe.ts`, read-only counts + `GET` RPCs + constraint-order `null` insert check)**: `41` tables probed (`anon_visible = 0` or missing table), `6` table `anon` inserts rejected with `42501`, `exec_sql` `PGRST202`, `save_note_and_deduct_credit` & cleanup RPC `42501`, storage buckets `0` visible, `is_institute_member` returned boolean to `anon`.
5. **Isolated Unit Tests (`unit_core.ts`, `45` assertions)**: `38/45 PASS`, `7 FAIL` (details in Findings C.#5 & C.#7).
6. **Isolated Sandbox E2E (`sandbox_e2e.ts` on port `3101`, `USE_SUPABASE=false`, `31` assertions)**: `24/31 PASS`, `7 FAIL` (findings `PWD-01/02/03/06`, `AUTH-03`, `IDOR-04/05`).
7. **Isolated No-Disk & Concurrency/Regression Suite (`sandbox_full_audit.ts` & `probe_extra.ts` on port `3102`, `DISABLE_LOCAL_DISK_DB=true`, `USE_SUPABASE=false`)**: `11/14 PASS`, `3 FAIL` (`PERSIST-01 PASS`, `SAN-EXT-01/02/03 PASS`, `Q-HTTP-1/4/10 PASS`, `Q-HTTP-ABORT PASS`, `REG-PUBLIC PASS`, `REG-B2B-01 PASS`; failures: `REG-FOLDER-01` & `FOLDER DELETE IDOR`, `REG-MQ-01` blocked by missing valid AI key for prerequisites, `REG-MQ-SEC` unauth leaderboard reachable once room exists via static code). *(Temporary audit scripts & sandbox dirs removed cleanly afterward.)*

### Untested Areas (Disclosed)
- **Live Authenticated Cross-Tenant Supabase JWT RLS Queries (User A vs User B, Institute A vs Institute B):** Not executed directly against production Supabase to obey Safety Rules #3–#4 (no test user/row creation or deletion in live DB).
- **Live Paid LLM End-to-End Note Creation, >45s `HTTP 202` -> Frontend 2s Poll Completion, and Process Restart Recovery:** Not executed against live Gemini/NVIDIA/Groq APIs in sandbox (sandbox used an invalid key so external quota was never burned).
- **Browser / Headless Playwright Multi-Tab, LocalStorage Tampering, and Workspace Switch E2E:** Verified statically and via API/unit suites; not executed in a live headless Chromium browser.
- **Binary DOCX / PPTX / DOC / PPT / ODT / ODP / RTF & Live Web URL Extraction:** Verified statically and via `.txt`/invalid-PDF endpoints; binary Office fixtures not uploaded dynamically.
- **PhonePe Payment Webhook & LiveKit Audio Room E2E:** Not tested in sandbox.

---

## H. Post-Audit P0 Remediation Status (Verified 2026-11-12)

All Critical/High P0 code blockers identified above have been remediated and re-verified via unit tests and isolated sandbox E2E tests (`dist/server.cjs` on ports `3103`/`3104`), with zero temporary test files left in the workspace:

1. **Password Hash & Backdoor Removal (`server.ts`):**
   - `enrichUser()` and local `/api/admin/users` strip `passwordHash` from API payloads (`PWD-01/02` PASS).
   - Removed the `"streak_audit_test_"` `500`-credit registration bypass in both Supabase and local registration paths (`PWD-01` PASS).
   - Unified unknown-user and wrong-password login errors to `"Invalid email or password"` (`PWD-03` PASS).
2. **IDOR & Authorization Hardening (`server.ts`, `src/institute/instituteRouter.ts`, `src/utils/noteDownload.ts`, UI note/admin components):**
   - `POST /api/notes/generate-handwritten` and `GET /api/notes/download/:id/:type` require `getAuthUserId(req)` + note ownership or super-admin access (while preserving unauthenticated access strictly for non-deleted `isPublic` shared notes via `SharedNotePage`) (`IDOR-04/05` PASS). Updated authenticated UI downloads (`NotesWorkspace.tsx`, `WorkspaceView.tsx`, `DashboardView.tsx`, `MyNotesView.tsx`, `AdminPanelView.tsx`) to use [`openAuthenticatedNoteDownload`](src/utils/noteDownload.ts).
   - Fixed `/api/folders/*` (`getAuthUserId`), `/api/folders/rename` & `/api/folders/delete` local-branch ownership/404 enforcement (`REG-FOLDER-01` & `FOLDER-DELETE-IDOR` PASS), `GET /api/quiz/get/:id` `user_id` ownership check, `GET /api/master-quiz/rooms/:roomCode/leaderboard` host/participant check (`REG-MQ-SEC` PASS), and `resolveInstituteNotes()` `serverDb` `userId` filtering (`src/institute/instituteRouter.ts`).
3. **Single Persistence Layer (`DISABLE_LOCAL_DISK_DB=true`):**
   - Added `DISABLE_LOCAL_DISK_DB=true` to `.env` and guarded direct `data/db.json`, `canonical_weakpoint_explanations.json`, and `./error.log` writes in `server.ts` (`PERSIST-NO-DISK` PASS).
4. **Unicode Sanitizer & AI Queue/Circuit Breaker (`src/utils/textSanitizer.ts`, `src/utils/aiQueue.ts`, `server.ts`):**
   - Removed shadowing local `sanitizeUnicodeText` in `server.ts` so `saveNoteAndDeductCreditAtomic` uses `src/utils/textSanitizer.ts`; added `\p{Noncharacter_Code_Point}` stripping and `maxDepth` plain-object dangerous-key stripping (`SAN-U15/U19` PASS).
   - Decremented `AiTaskQueue.activeCount` before promise settlement (`Q-U04` PASS), added `halfOpenProbeStartedAt` stale-probe expiry in `ProviderCircuitBreaker` (`CB-U03` PASS) + `finally` guard in `generateContentWithFallbackAndRotation`, and routed `/api/context-chat`, `/api/ai-teacher/chat`, `/api/ai-teacher/upload-pdf` (auth via `getAuthUserId`), and `generateSummaryAuditorAI` fallback through `aiQueue` + `aiCircuitBreaker`.
5. **Cross-Tab Auth Sync (`src/App.tsx`):** Added `window` `storage` listener clearing/re-syncing state on multi-tab logout or account change.
6. **Manual DB Action Required (Supabase SQL Editor):** Apply [`supabase/migrations/20261112_p0_security_hardening.sql`](supabase/migrations/20261112_p0_security_hardening.sql) in production Supabase to revoke `PUBLIC` / `anon` execute permissions on `public.jwt_institute_id()`, `public.is_institute_member(TEXT)`, and `public.is_institute_owner(TEXT)`.

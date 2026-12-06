import "./src/lib/env-init";
import dotenv from "dotenv";
dotenv.config({ override: process.env.SKIP_DOTENV_OVERRIDE !== "true" });
if (process.env.VERCEL && !process.env.DISABLE_LOCAL_DISK_DB) {
  process.env.DISABLE_LOCAL_DISK_DB = "true";
}

import { initServerSentry, captureServerException, flushServerSentry, isSentryEnabled } from "./src/utils/sentryServer";
import { createAdminAuditMiddleware } from "./src/utils/adminAudit";

initServerSentry();

// Process-level crash prevention and EPIPE exception handling
if (!(global as any).__elxProcessHandlersRegistered) {
  (global as any).__elxProcessHandlersRegistered = true;
  process.on("uncaughtException", (error) => {
    if ((error as NodeJS.ErrnoException)?.code === "EPIPE") {
      console.error("[EPIPE_IGNORED]", error.message);
      return;
    }

    console.error("[UNCAUGHT_EXCEPTION]", error);
    captureServerException(error, { extra: { source: "uncaughtException" } });
  });

  process.on("unhandledRejection", (reason) => {
    console.error("[UNHANDLED_REJECTION]", reason);
    captureServerException(reason, { extra: { source: "unhandledRejection" } });
  });
}

process.stdout?.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code !== "EPIPE") {
    console.error("[STDOUT_ERROR]", error);
  }
});

process.stderr?.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code !== "EPIPE") {
    console.error("[STDERR_ERROR]", error);
  }
});

import express, { Request, Response } from "express";
import path from "path";
import fs from "fs";
import { GoogleGenAI } from "@google/genai";
import { YoutubeTranscript } from "youtube-transcript";
import { serverDb } from "./src/serverDb";
import { Note, User, Coupon, Plan, GeminiKeyConfig, ActiveJob, Quiz, MindMap, FlashcardSet, SummaryAudit, Bookmark, UnderstandingMap, UnderstandingTestAttempt, PersistentMasterQuizRoomRecord, PersistentMasterQuizParticipantRecord, PersistentMasterQuizQuestionSetRecord } from "./src/types";
import { normalizeQuizQuestion, evaluateQuizAnswer } from "./src/utils/quizEvaluator";
import { classifyError } from "./src/utils/errorMapper";
import { validateNoteInput, validateGeneratedNotesOutput, validateStudyMaterial, cleanTitleFromFilename, countWords, countQuizWords, countFlashcardWords, countMindMapWords, validateQuizOutputWords, validateFlashcardOutputWords, validateMindMapOutputWords, validateStrongPassword } from "./src/utils/validation";
import { extractTitleFromContent } from "./src/utils/titleFormatter";
import { sanitizeDeep, sanitizeExtractedText, sanitizeUnicodeText } from "./src/utils/textSanitizer";
import {
  aiQueue,
  aiCircuitBreaker,
  recordKeyQuotaCooldown,
  clearKeyCooldown,
  isKeyInCooldown,
  computeBackoffMs,
  getAiRuntimeStats,
  setAiEmergencyPause,
  isAiEmergencyPaused,
  type AiPriority,
  type ProviderName
} from "./src/utils/aiQueue";
import { distributedStore } from "./src/utils/redisStore";
import { supabase, supabaseAdmin, DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_ANON_KEY, isServiceRoleKeyValid } from "./src/lib/supabase";
import { hashPassword, verifyPassword } from "./src/utils/password";
import { sanitizeUserForClient, sanitizeUsersForClient } from "./src/utils/userSerializer";
import { validateLoginBody, validateInstituteLoginBody, validateRegisterBody } from "./src/utils/requestValidation";
import { hasDedicatedEncryptionKey } from "./src/utils/secretCrypto";
const USE_SUPABASE = process.env.USE_SUPABASE !== "false";
import crypto from "crypto";
import { toUuid } from "./src/utils/uuid";
export { toUuid };
import { registerInstituteRoutes } from "./src/institute/instituteRouter";
import { registerFolderRoutes, ensureFoldersTables } from "./src/server/routes/folderRoutes";
import { registerMasterQuizRoutes } from "./src/server/routes/masterQuizRoutes";
import { registerWeakTopicsRoutes } from "./src/server/routes/weakTopicsRoutes";
import { registerPaymentRoutes } from "./src/server/routes/paymentRoutes";
import { registerAdminRoutes, createIsUserSuperAdmin } from "./src/server/routes/adminRoutes";
import { createSupabaseSchemaChecks } from "./src/server/services/supabaseSchemaChecks";
import {
  UNIVERSAL_QUIZ_QUALITY_PROMPT,
  STANDARD_STYLE_PROMPT,
  CHALLENGING_STYLE_PROMPT,
  EXAM_FOCUSED_STYLE_PROMPT,
  UNIVERSAL_FLASHCARD_QUALITY_PROMPT,
  REVISION_FLASHCARD_PROMPT,
  EXAM_FLASHCARD_PROMPT,
  FORMULA_FLASHCARD_PROMPT,
  CONCEPT_FLASHCARD_PROMPT,
  extractTopicFromQuestion,
  createLearningHelpers
} from "./src/server/services/learningHelpers";
import { registerExtractionAndChatRoutes } from "./src/server/routes/extractionAndChatRoutes";
import { registerGamificationRoutes } from "./src/server/routes/gamificationRoutes";
import { registerNoteShareRoutes } from "./src/server/routes/noteShareRoutes";
import { registerAssessmentRoutes } from "./src/server/routes/assessmentRoutes";
import { registerLearningPathRoutes } from "./src/server/routes/learningPathRoutes";
import {
  getGeminiClient,
  generateWithTimeout,
  generateGeminiQueued,
  generateContentWithFallback,
  classifyGeminiCallError,
  generateContentWithFallbackAndRotation,
  invokeExternalProviderCompletion,
  generateContentWithAllFallbacks,
  tryRepairAndParseJSON,
  extractQuestionsArray,
  generateWithProviderFallback,
  activePromises,
  activeFlashcardGenerations
} from "./src/server/services/aiProviders";
export { generateContentWithAllFallbacks, tryRepairAndParseJSON, extractQuestionsArray };
import {
  extractVideoId,
  parseISO8601Duration,
  fetchYoutubeVideoDurationSec,
  cleanHtmlToText,
  fetchTranscriptDirectlyFromYoutube,
  fetchTranscriptFallbackAll,
  fetchTranscriptFromAPI
} from "./src/server/services/youtubeService";
import { registerYoutubeRoutes } from "./src/server/routes/youtubeRoutes";
import {
  generatePremiumHandwrittenBackupHTML,
  isLikelyMath,
  renderMathInHtml,
  formatLineText
} from "./src/server/services/handwrittenRenderer";
export { renderMathInHtml };
import { createSupabasePersist } from "./src/server/services/supabasePersist";
import { generateId, computeDeviceKey, getMaxGuestCredits, getGuestCredits, setGuestCredits, isAdmin } from "./src/server/services/coreHelpers";
import { createGamificationCore } from "./src/server/services/gamificationCore";
import { createCreditsService } from "./src/server/services/creditsService";
import { createAuthService } from "./src/server/services/authService";
import { registerAuthRoutes } from "./src/server/routes/authRoutes";
import { registerNotesRoutes } from "./src/server/routes/notesRoutes";
import { createSupabaseUserSync } from "./src/server/services/supabaseUserSync";
import { registerLifecycleTimer, stopAllLifecycleTimers } from "./src/server/services/roomLifecycleManager";
import type { ExternalProviderConfig } from "./src/server/types";
import { instituteStore } from "./src/institute/instituteStore";
import { AccessToken } from "livekit-server-sdk";
import officeParser, { parseOffice } from "officeparser";
import katex from "katex";

// Setup server
const app = express();
app.disable("x-powered-by");
// Enable trusted proxy so Express computes req.ip correctly from the 1st fronting hop (Cloud Run / Nginx / Reverse Proxy)
// and rejects spoofed outer client-supplied X-Forwarded-For headers
app.set("trust proxy", 1);

// End-to-end request correlation ID for support debugging & distributed log tracing
app.use((req, res, next) => {
  const incoming = String(req.headers["x-request-id"] || "").trim();
  const requestId = /^[A-Za-z0-9_-]{4,64}$/.test(incoming)
    ? incoming
    : crypto.randomUUID().slice(0, 12);
  (req as any).requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  const startMs = Date.now();
  res.on("finish", () => {
    const durationMs = Date.now() - startMs;
    if (req.path.startsWith("/api/") && (res.statusCode >= 400 || durationMs >= 2000)) {
      console.warn(
        `[API_TRACE] reqId=${requestId} ${req.method} ${req.originalUrl || req.url} status=${res.statusCode} durationMs=${durationMs}`
      );
    }
  });
  next();
});

const PORT = Number(process.env.PORT) || 3000;

// Explicit Production & Development CORS Configuration
function isAllowedCorsOrigin(rawOrigin: string): boolean {
  if (!rawOrigin || typeof rawOrigin !== "string") return false;
  let parsed: URL;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return false;
  }
  // Reject origins with embedded credentials, paths, queries, or non-standard origin serialization
  if (parsed.origin !== rawOrigin || parsed.username || parsed.password) {
    return false;
  }

  const isProd = process.env.NODE_ENV === "production";
  const configuredOrigins = new Set(
    [
      process.env.APP_URL,
      process.env.FRONTEND_URL,
      ...(process.env.CORS_ALLOWED_ORIGINS ? process.env.CORS_ALLOWED_ORIGINS.split(",").map(s => s.trim()) : [])
    ].filter(Boolean) as string[]
  );

  if (configuredOrigins.has(parsed.origin)) {
    return true;
  }

  const host = parsed.hostname.toLowerCase();

  // Production domain & valid institute subdomains (HTTPS strictly required; lookalikes rejected)
  if (parsed.protocol === "https:") {
    if (host === "elitelearnx.com" || (host.endsWith(".elitelearnx.com") && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.elitelearnx\.com$/.test(host))) {
      return true;
    }
  }

  // Localhost / loopback allowed strictly in non-production environments
  if (!isProd && (parsed.protocol === "http:" || parsed.protocol === "https:")) {
    if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") {
      return true;
    }
  }

  return false;
}

app.use((req, res, next) => {
  const origin = req.headers.origin;
  res.setHeader("Vary", "Origin");
  if (origin && isAllowedCorsOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Requested-With, X-VERIFY, X-MERCHANT-ID"
    );
  }

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

// Security headers (Production Hardening)
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader(
    "Permissions-Policy",
    "camera=(self), microphone=(self), geolocation=(self), payment=(self), usb=(), interest-cohort=()"
  );

  // HSTS only on HTTPS traffic
  if (req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  // Content Security Policy - scoped to accommodate Vite SPA, Google Fonts, KaTeX, Supabase, LiveKit & YouTube embeds
  const isDev = process.env.NODE_ENV !== "production";
  const connectSrc = [
    "'self'",
    "https://*.supabase.co",
    "wss://*.supabase.co",
    "https://*.livekit.cloud",
    "wss://*.livekit.cloud",
    "https://generativelanguage.googleapis.com",
    "https://api.groq.com",
    "https://integrate.api.nvidia.com",
    "https://api.phonepe.com",
    "https://api-preprod.phonepe.com",
    "https://*.phonepe.com",
    "https://mercury.phonepe.com",
    "https://mercury-t2.phonepe.com",
    "https://*.sentry.io",
    isDev ? "ws: wss:" : ""
  ].filter(Boolean).join(" ");

  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      isDev
        ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
        : "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
      "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net",
      "img-src 'self' data: blob: https: http:",
      "media-src 'self' data: blob: https:",
      `connect-src ${connectSrc}`,
      "frame-src 'self' blob: https://*.supabase.co https://accounts.google.com https://www.youtube.com https://www.youtube-nocookie.com https://*.phonepe.com https://mercury.phonepe.com https://mercury-t2.phonepe.com",
      "object-src 'none'",
      "base-uri 'self'"
    ].join("; ")
  );

  next();
});

const jsonStandard = express.json({ limit: "2mb" });
const jsonLarge = express.json({ limit: "25mb" });
const urlencodedStandard = express.urlencoded({ limit: "2mb", extended: true });
const urlencodedLarge = express.urlencoded({ limit: "25mb", extended: true });

function isLargePayloadRoute(path: string): boolean {
  if (
    path.startsWith("/api/notes/extract-file") ||
    path.startsWith("/api/ai-teacher/upload-pdf") ||
    path.startsWith("/api/notes/create") ||
    path.startsWith("/api/notes/generate") ||
    path.startsWith("/api/notes/generate-handwritten") ||
    path.startsWith("/api/handwritten/") ||
    path.startsWith("/api/summary-auditor") ||
    path.startsWith("/api/summary-audits/") ||
    path.startsWith("/api/generate") ||
    path.startsWith("/api/admin/")
  ) {
    return true;
  }
  return /^\/api\/institute\/[^/]+\/(content|classroom|attendance|face|branding|settings|students|teachers|onboarding|exams)/i.test(
    path
  );
}

app.use((req, res, next) => {
  const parser = isLargePayloadRoute(req.path) ? jsonLarge : jsonStandard;
  parser(req, res, next);
});

app.use((req, res, next) => {
  const parser = isLargePayloadRoute(req.path) ? urlencodedLarge : urlencodedStandard;
  parser(req, res, next);
});

// Global Recursive Unicode & Null-Byte Input Sanitizer (Issue #5)
// Prevents PostgreSQL 22P05 crashes from \0, \u0000 escapes, illegal C0/C1 control chars,
// BOM/non-characters, and unpaired UTF-16 surrogates across req.body, req.query, and req.params.
const RAW_BINARY_BODY_KEYS = new Set(["base64", "fileData", "audioBase64", "imageBase64", "response"]);

function sanitizeRecordInPlace(record: unknown): void {
  if (!record || typeof record !== "object") return;
  for (const k of Object.keys(record as Record<string, unknown>)) {
    try {
      (record as Record<string, unknown>)[k] = sanitizeDeep((record as Record<string, unknown>)[k]);
    } catch {
      // Ignore read-only descriptors
    }
  }
}

app.use((req, _res, next) => {
  if (req.body && typeof req.body === "object") {
    req.body = sanitizeDeep(req.body, { skipKeys: RAW_BINARY_BODY_KEYS });
  }
  sanitizeRecordInPlace(req.query);
  sanitizeRecordInPlace(req.params);
  next();
});

// Sliding-Window In-Memory Rate Limiter (Security Hole #3: Prevents brute force & AI quota drain)
const rateLimitBuckets = new Map<string, number[]>();
registerLifecycleTimer("rate-limit-gc", 60_000, () => {
  const cutoff = Date.now() - 120_000;
  for (const [k, stamps] of rateLimitBuckets.entries()) {
    const kept = stamps.filter(t => t > cutoff);
    if (kept.length === 0) rateLimitBuckets.delete(k);
    else rateLimitBuckets.set(k, kept);
  }
});

let resolveRateLimitUserId: ((req: Request) => Promise<string | null>) | null = null;

function createRateLimiter(
  bucketPrefix: string,
  maxRequests: number,
  windowMs: number,
  options?: { preferVerifiedUser?: boolean }
) {
  return async (req: Request, res: Response, next: express.NextFunction) => {
    // Rely on verified Express req.ip (configured with trust proxy 1) rather than unverified raw headers
    const clientIp = req.ip || req.socket?.remoteAddress || "unknown";
    let identityKey = `ip:${clientIp}`;
    if (options?.preferVerifiedUser && resolveRateLimitUserId && req.headers.authorization) {
      try {
        const verifiedUid = await resolveRateLimitUserId(req);
        if (verifiedUid) {
          identityKey = `u:${verifiedUid}`;
        }
      } catch {
        // Ignore invalid/unverified tokens and fall back to verified IP
      }
    }
    const key = `${bucketPrefix}:${identityKey}`;

    if (distributedStore.isRedisActive()) {
      try {
        const { count, ttlRemainingMs } = await distributedStore.incrWithTtl(`elx:rl:${key}`, windowMs);
        if (count > maxRequests) {
          const retryAfterSec = Math.max(1, Math.ceil((ttlRemainingMs || windowMs) / 1000));
          res.setHeader("Retry-After", String(retryAfterSec));
          return res.status(429).json({
            success: false,
            errorCode: "AI_QUOTA",
            retryAfterSeconds: retryAfterSec,
            error: "Too many requests. Please wait a moment before trying again."
          });
        }
        return next();
      } catch {
        // Graceful fallback to in-memory limiter if Redis errors
      }
    }

    const now = Date.now();
    const stamps = (rateLimitBuckets.get(key) || []).filter(t => t > now - windowMs);
    if (stamps.length >= maxRequests) {
      const oldestInWindow = stamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        success: false,
        errorCode: "AI_QUOTA",
        retryAfterSeconds: retryAfterSec,
        error: "Too many requests. Please wait a moment before trying again."
      });
    }
    stamps.push(now);
    rateLimitBuckets.set(key, stamps);
    next();
  };
}

// Account-specific brute force defense for login attempts (10 failed attempts / 5 mins per email/ID)
const failedLoginBuckets = new Map<string, number[]>();
registerLifecycleTimer("failed-login-gc", 60_000, () => {
  const cutoff = Date.now() - 300_000;
  for (const [k, stamps] of failedLoginBuckets.entries()) {
    const kept = stamps.filter(t => t > cutoff);
    if (kept.length === 0) failedLoginBuckets.delete(k);
    else failedLoginBuckets.set(k, kept);
  }
});

async function accountBruteForceLimiter(req: Request, res: Response, next: express.NextFunction) {
  const emailOrId = String(req.body?.email || req.body?.loginIdOrEmail || req.body?.loginId || "")
    .toLowerCase()
    .trim();
  if (!emailOrId) return next();

  const key = `acct:${emailOrId}`;
  const usingRedis = distributedStore.isRedisActive();

  if (usingRedis) {
    try {
      const rawCount = await distributedStore.get(`elx:bf:${key}`);
      if (Number(rawCount || 0) >= 10) {
        const pttlMs = await distributedStore.pttl(`elx:bf:${key}`).catch(() => -1);
        const retryAfterSec = Math.max(1, Math.ceil((pttlMs > 0 ? pttlMs : 300_000) / 1000));
        res.setHeader("Retry-After", String(retryAfterSec));
        return res.status(429).json({
          success: false,
          errorCode: "ACCOUNT_LOCKED",
          retryAfterSeconds: retryAfterSec,
          error: "Too many failed login attempts for this account. Please wait 5 minutes before trying again."
        });
      }
    } catch {
      // Fallback to memory counter below
    }
  }

  const now = Date.now();
  const stamps = (failedLoginBuckets.get(key) || []).filter(t => t > now - 300_000);
  if (stamps.length >= 10) {
    const oldestStamp = stamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldestStamp + 300_000 - now) / 1000));
    res.setHeader("Retry-After", String(retryAfterSec));
    return res.status(429).json({
      success: false,
      errorCode: "ACCOUNT_LOCKED",
      retryAfterSeconds: retryAfterSec,
      error: "Too many failed login attempts for this account. Please wait 5 minutes before trying again."
    });
  }

  const originalJson = res.json.bind(res);
  let sent = false;
  res.json = (async (body: any) => {
    if (sent || res.headersSent) return res;
    sent = true;
    if (res.statusCode === 401 || res.statusCode === 400) {
      const current = (failedLoginBuckets.get(key) || []).filter(t => t > Date.now() - 300_000);
      current.push(Date.now());
      failedLoginBuckets.set(key, current);
      if (distributedStore.isRedisActive()) {
        await distributedStore.incrWithTtl(`elx:bf:${key}`, 300_000).catch(() => {});
      }
    } else if (res.statusCode >= 200 && res.statusCode < 300) {
      failedLoginBuckets.delete(key);
      if (distributedStore.isRedisActive()) {
        await distributedStore.del(`elx:bf:${key}`).catch(() => {});
      }
    }
    return originalJson(body);
  }) as any;

  next();
}

const authLoginRateLimiter = createRateLimiter("auth-login", 60, 60_000, { preferVerifiedUser: false });
const authResetRateLimiter = createRateLimiter("auth-reset", 15, 60_000, { preferVerifiedUser: false });
const aiRateLimiter = createRateLimiter("ai", 6, 60_000, { preferVerifiedUser: true });
const aiChatRateLimiter = createRateLimiter("ai-chat", 12, 60_000, { preferVerifiedUser: true });
const notificationRateLimiter = createRateLimiter("b2b-notify", 15, 60_000, { preferVerifiedUser: true });
const uploadUrlRateLimiter = createRateLimiter("upload-url", 20, 60_000, { preferVerifiedUser: true });

app.use("/api/notes/upload-url", uploadUrlRateLimiter);
app.use(["/api/auth/login", "/api/institute/login"], accountBruteForceLimiter);
app.use([
  "/api/institute/:instituteId/notifications/test-preview",
  "/api/institute/:instituteId/notifications/send-daily-now",
  "/api/institute/:instituteId/notifications/send-monthly-pdf",
  "/api/institute/:instituteId/notifications/send-test-report"
], notificationRateLimiter);
app.use([
  "/api/auth/login",
  "/api/auth/register",
  "/api/institute/login"
], authLoginRateLimiter);
app.use([
  "/api/auth/forgot-password",
  "/api/auth/reset-password"
], authResetRateLimiter);
app.post("/api/auth/login", validateLoginBody);
app.post("/api/institute/login", validateInstituteLoginBody);
app.post("/api/auth/register", validateRegisterBody);
app.use([
  "/api/generate",
  "/api/notes/create",
  "/api/notes/generate",
  "/api/notes/generate-handwritten",
  "/api/notes/extract-web",
  "/api/notes/extract-file",
  "/api/mindmap/generate",
  "/api/mindmap/generate-standalone",
  "/api/quiz/generate",
  "/api/quiz/generate-standalone",
  "/api/flashcards/generate",
  "/api/flashcards/generate-from-note",
  "/api/flashcards/generate-standalone",
  "/api/handwritten/generate",
  "/api/learning-path/generate",
  "/api/master-quiz/generate",
  "/api/summary-auditor",
  "/api/summary-audits/analyze",
  "/api/weak-topics/explain",
  "/api/weak-topics/practice",
  "/api/weak-topics/practice-group"
], aiRateLimiter);
app.use([
  "/api/context-chat",
  "/api/ai-teacher"
], aiChatRateLimiter);

// Helper to generate IDs

const { ensureUserInSupabase, syncSingleUserRoleToSupabase } = createSupabaseUserSync({
  useSupabase: USE_SUPABASE,
  isAdmin
});

const isUserSuperAdmin = createIsUserSuperAdmin({
  useSupabase: USE_SUPABASE,
  isAdmin
});

const {
  getXpForLevel,
  getWeekNumber,
  calculateDateDiffDays,
  getValidatedEffectiveDate,
  getUserGamification,
  syncUserGamificationFromSupabase,
  evaluateUserBadges,
  saveUserGamification,
  awardXpToUser,
  grantBonusCredits,
  awardUserXpAndStreak,
  enrichUser
} = createGamificationCore({
  useSupabase: USE_SUPABASE,
  ensureUserInSupabase
});

export { getUserGamification, syncUserGamificationFromSupabase, awardUserXpAndStreak };

const {
  getSupabaseCredits,
  getUserCreditSummary,
  getUserCredits,
  calculateRequiredCredits,
  checkCreditsBeforeGeneration,
  handleCreditDeductionOnSuccess,
  refundCreditOnFailure,
  deductQuizCredit
} = createCreditsService({
  useSupabase: USE_SUPABASE,
  enrichUser
});

const {
  sessions,
  parseJwtClaimsUnsafe,
  resolveUserIdFromToken,
  getAuthUserId
} = createAuthService({
  useSupabase: USE_SUPABASE
});
resolveRateLimitUserId = getAuthUserId;

const {
  addJobToDb,
  updateJobInDb,
  mapSupabaseNoteToLocal,
  saveNoteToSupabase,
  mapSupabaseSummaryAuditToLocal,
  saveSummaryAuditToSupabase,
  mapSupabaseQuizToLocal,
  saveQuizToSupabase,
  saveQuizAttemptToSupabase,
  mapSupabaseMindMapToLocal,
  mapSupabaseFlashcardSetToLocal,
  saveMindmapToSupabase,
  saveFlashcardSetToSupabase,
  saveFlashcardProgressToSupabase,
  ensureSystemConfigsTable,
  syncRulesFromSupabase,
  saveRulesToSupabase,
  normalizePlan,
  normalizeCoupon,
  syncPlansFromSupabase,
  savePlansToSupabase,
  syncCouponsFromSupabase,
  saveCouponsToSupabase
} = createSupabasePersist({
  useSupabase: USE_SUPABASE,
  generateId,
  ensureUserInSupabase
});

const {
  ensureCreditLedgerColumns,
  ensureUserRoleColumns,
  syncAllUserRolesToSupabase,
  ensureSummaryAuditsTable,
  ensureWeakTopicsTable,
  ensureWeakPointExplanationsTable,
  ensureCanonicalWeakpointExplanationsTable,
  ensureQuizTables,
  ensureGamificationTables,
  ensureLearningPathTables,
  ensureOnboardingTable
} = createSupabaseSchemaChecks({ useSupabase: USE_SUPABASE });

const {
  getAuthoritativeSavedNote,
  saveWeakTopic,
  scheduleSpacedRevision
} = createLearningHelpers({
  useSupabase: USE_SUPABASE,
  generateId,
  ensureUserInSupabase,
  mapSupabaseNoteToLocal
});


// Global cache for recently completed note generation jobs (TTL 15 mins) to guarantee idempotency
registerAuthRoutes(app, {
  useSupabase: USE_SUPABASE,
  sessions,
  resolveUserIdFromToken,
  getAuthUserId,
  ensureUserInSupabase,
  enrichUser,
  getSupabaseCredits,
  getUserCreditSummary
});
registerYoutubeRoutes(app);
const { handleCreateOrGenerateNote, recoverUnfinishedJobs } = registerNotesRoutes(app, {
  useSupabase: USE_SUPABASE,
  resolveUserIdFromToken,
  getAuthUserId,
  ensureUserInSupabase,
  enrichUser,
  awardUserXpAndStreak,
  isUserSuperAdmin,
  getUserCredits,
  calculateRequiredCredits,
  checkCreditsBeforeGeneration,
  handleCreditDeductionOnSuccess,
  refundCreditOnFailure,
  addJobToDb,
  updateJobInDb,
  mapSupabaseNoteToLocal
});
registerPaymentRoutes(app, {
  useSupabase: USE_SUPABASE,
  getAuthUserId,
  enrichUser,
  isAdmin,
  getSupabaseCredits
});

app.use(
  createAdminAuditMiddleware({
    getAuthUserId,
    resolveActorInfo: async (userId: string) => {
      const localUser = serverDb.getUsers().find((u) => u.id === userId);
      if (localUser) {
        return {
          email: localUser.email || null,
          role: localUser.roleType || localUser.role || null,
        };
      }
      return null;
    },
  })
);

registerAdminRoutes(app, {
  useSupabase: USE_SUPABASE,
  sessions,
  generateId,
  getMaxGuestCredits,
  getAuthUserId,
  isAdmin,
  isUserSuperAdmin,
  syncRulesFromSupabase,
  saveRulesToSupabase,
  syncPlansFromSupabase,
  savePlansToSupabase,
  syncCouponsFromSupabase,
  saveCouponsToSupabase
});
registerNoteShareRoutes(app, {
  useSupabase: USE_SUPABASE,
  getAuthUserId,
  mapSupabaseNoteToLocal
});

registerAssessmentRoutes(app, {
  useSupabase: USE_SUPABASE,
  generateId,
  computeDeviceKey,
  getGuestCredits,
  getUserGamification,
  saveUserGamification,
  awardUserXpAndStreak,
  getUserCredits,
  calculateRequiredCredits,
  handleCreditDeductionOnSuccess,
  getAuthUserId,
  ensureUserInSupabase,
  getAuthoritativeSavedNote,
  saveWeakTopic,
  extractVideoId,
  fetchTranscriptFallbackAll,
  generateWithProviderFallback,
  activePromises,
  activeFlashcardGenerations,
  mapSupabaseNoteToLocal,
  mapSupabaseQuizToLocal,
  saveQuizToSupabase,
  saveQuizAttemptToSupabase,
  mapSupabaseMindMapToLocal,
  mapSupabaseFlashcardSetToLocal,
  saveMindmapToSupabase,
  saveFlashcardSetToSupabase,
  saveFlashcardProgressToSupabase
});
// ==========================================
// FEATURE 2: AI Quiz Generator Routes & Prompts
// ==========================================

// quiz/flashcard quality prompts & getAuthoritativeSavedNote moved to src/server/services/learningHelpers.ts




// supabaseSchemaChecks moved to src/server/services/supabaseSchemaChecks.ts




registerLearningPathRoutes(app, {
  useSupabase: USE_SUPABASE,
  getAuthUserId,
  ensureUserInSupabase,
  getAuthoritativeSavedNote,
  awardUserXpAndStreak,
  generateWithProviderFallback,
  getUserCredits,
  handleCreditDeductionOnSuccess
});
registerExtractionAndChatRoutes(app, {
  resolveUserIdFromToken,
  getAuthUserId,
  generateGeminiQueued,
  invokeExternalProviderCompletion,
  generateWithProviderFallback,
  getUserCredits,
  handleCreditDeductionOnSuccess
});
registerGamificationRoutes(app, {
  useSupabase: USE_SUPABASE,
  generateId,
  resolveUserIdFromToken,
  getAuthUserId,
  calculateDateDiffDays,
  getValidatedEffectiveDate,
  getUserGamification,
  syncUserGamificationFromSupabase,
  saveUserGamification,
  enrichUser,
  isAdmin,
  getSupabaseCredits
});





registerWeakTopicsRoutes(app, {
  useSupabase: USE_SUPABASE,
  generateId,
  getAuthUserId,
  ensureUserInSupabase,
  computeDeviceKey,
  getGuestCredits,
  getUserCredits,
  handleCreditDeductionOnSuccess,
  awardXpToUser,
  getUserGamification,
  awardUserXpAndStreak,
  generateContentWithFallbackAndRotation,
  invokeExternalProviderCompletion,
  generateWithProviderFallback,
  tryRepairAndParseJSON,
  mapSupabaseNoteToLocal,
  mapSupabaseSummaryAuditToLocal,
  saveSummaryAuditToSupabase,
  saveQuizToSupabase,
  saveFlashcardSetToSupabase
});

registerFolderRoutes(app, {
  useSupabase: USE_SUPABASE,
  resolveUserIdFromToken,
  getAuthUserId,
  ensureUserInSupabase,
  getUserGamification,
  evaluateUserBadges,
  saveUserGamification,
  mapSupabaseNoteToLocal
});

registerMasterQuizRoutes(app, {
  useSupabase: USE_SUPABASE,
  getAuthUserId,
  getAuthoritativeSavedNote,
  generateWithProviderFallback,
  universalQuizQualityPrompt: UNIVERSAL_QUIZ_QUALITY_PROMPT,
  getUserCredits,
  handleCreditDeductionOnSuccess
});
// scheduleSpacedRevision moved to src/server/services/learningHelpers.ts

// syncSingleUserRoleToSupabase moved to src/server/services/supabaseUserSync.ts

// ==========================================
// Institute Mode Routes (Phase 1 Shared AI Content Engine & Portal)
// ==========================================
registerInstituteRoutes(app, {
  getAuthUserId,
  serverDb,
  sessions,
  isAdmin,
  awardUserXpAndStreak,
  saveWeakTopic,
  scheduleSpacedRevision,
  generateWithProviderFallback,
  handleCreateOrGenerateNote,
  syncUserRoleToSupabase: syncSingleUserRoleToSupabase
});

// ==========================================
// Phase 5: Health, Readiness, Queue Status & Emergency Controls
// ==========================================
function buildHealthPayload() {
  const mem = process.memoryUsage();
  const redisState = distributedStore.getConnectionState();
  const supabaseReady =
    !USE_SUPABASE || (serverDb.hydratedFromSupabase && instituteStore.hydratedFromSupabase);
  const redisReady = redisState !== "disconnected";
  const ready = supabaseReady && redisReady;

  return {
    status: ready ? "ok" : "degraded",
    ready,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    memoryMb: {
      rss: Math.round(mem.rss / (1024 * 1024)),
      heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
      heapTotal: Math.round(mem.heapTotal / (1024 * 1024))
    },
    pid: process.pid,
    services: {
      redis: redisState,
      supabaseEnabled: USE_SUPABASE,
      serverDbHydrated: serverDb.hydratedFromSupabase,
      instituteStoreHydrated: instituteStore.hydratedFromSupabase,
      dedicatedEncryptionKeyConfigured: hasDedicatedEncryptionKey(),
      sentryConfigured: isSentryEnabled()
    }
  };
}

app.get("/api/health", (_req, res) => {
  res.status(200).json(buildHealthPayload());
});

app.get("/api/ready", (_req, res) => {
  const payload = buildHealthPayload();
  res.status(payload.ready ? 200 : 503).json(payload);
});

// Dynamic Browser Favicon Endpoint (Serves custom branding or vector SVG directly to browser)
app.get("/favicon.ico", (_req, res) => {
  try {
    const cms = serverDb.getCms();
    const fav = cms?.faviconUrl?.trim();
    if (fav) {
      if (fav.startsWith("data:image/")) {
        const match = fav.match(/^data:(image\/[a-zA-Z0-9+-]+);base64,(.+)$/);
        if (match) {
          const mime = match[1];
          const buffer = Buffer.from(match[2], "base64");
          res.setHeader("Content-Type", mime);
          res.setHeader("Cache-Control", "public, max-age=60");
          return res.send(buffer);
        }
      } else if (fav.startsWith("http")) {
        return res.redirect(302, fav);
      }
    }
  } catch (_) {}

  // High-DPI Vector SVG Brand Sparkle Favicon fallback
  res.setHeader("Content-Type", "image/svg+xml");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#7C4DEF"/><stop offset="100%" stop-color="#6337D6"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="url(#g)"/><path d="M16 6l2.4 6.6L25 15l-6.6 2.4L16 24l-2.4-6.6L7 15l6.6-2.4L16 6z" fill="#ffffff"/><circle cx="23" cy="9" r="1.5" fill="#F4EBFF"/></svg>`);
});

app.get("/api/ready", (_req, res) => {
  const stats = getAiRuntimeStats();
  const q = stats.queue;
  const isOverloaded = q.queued >= q.maxQueueSize;
  const status = isOverloaded ? 503 : 200;
  if (isOverloaded) {
    res.setHeader("Retry-After", String(Math.max(5, q.estimatedWaitSeconds || 15)));
  }
  res.status(status).json({
    status: isOverloaded ? "overloaded" : "ready",
    timestamp: new Date().toISOString(),
    supabaseConfigured: USE_SUPABASE,
    hydratedFromSupabase: Boolean(serverDb.hydratedFromSupabase || !USE_SUPABASE),
    redis: stats.redis,
    aiEmergencyPaused: isAiEmergencyPaused().paused,
    queueDepth: q.queued,
    activeWorkers: q.activeCount,
    maxConcurrency: q.maxConcurrency,
    maxQueueSize: q.maxQueueSize
  });
});

app.get("/api/ai/queue-status", async (req, res) => {
  const stats = getAiRuntimeStats();
  const q = stats.queue;
  const jobId = typeof req.query.jobId === "string" ? req.query.jobId.trim() : "";
  let jobRecord: any = null;
  if (jobId) {
    jobRecord = await aiQueue.getJobStatus(jobId);
    if (!jobRecord) {
      const activeJob = serverDb.getActiveJobs().find(j => j.id === jobId);
      if (activeJob) {
        jobRecord = {
          id: activeJob.id,
          state: activeJob.status === "Completed" ? "completed" : activeJob.status === "Failed" ? "failed" : "active",
          progress: activeJob.progress,
          statusText: activeJob.statusText,
          noteId: activeJob.noteId || null,
          error: activeJob.error || null
        };
      }
    }
  }
  res.status(200).json({
    success: true,
    queueDepth: q.queued,
    highPriorityQueued: q.highPriorityQueued,
    normalPriorityQueued: q.normalPriorityQueued,
    activeWorkers: q.activeCount,
    maxConcurrency: q.maxConcurrency,
    maxQueueSize: q.maxQueueSize,
    estimatedWaitSeconds: q.estimatedWaitSeconds,
    emergencyPaused: q.emergencyPaused,
    pauseReason: q.pauseReason,
    providers: q.providers,
    circuitBreakers: stats.circuitBreakers,
    redis: stats.redis,
    ...(jobId ? { job: jobRecord } : {})
  });
});

app.get("/api/admin/emergency/status", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId || !(await isUserSuperAdmin(userId))) {
    return res.status(403).json({ success: false, error: "Forbidden: Admin access required" });
  }
  const stats = getAiRuntimeStats();
  const dlq = await aiQueue.getDeadLetterQueue(25);
  return res.json({
    success: true,
    aiEmergencyPaused: isAiEmergencyPaused().paused,
    runtime: stats,
    deadLetterQueue: dlq
  });
});

app.post("/api/admin/emergency/ai-pause", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId || !(await isUserSuperAdmin(userId))) {
    return res.status(403).json({ success: false, error: "Forbidden: Admin access required" });
  }
  const paused = Boolean(req.body?.paused);
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : undefined;
  setAiEmergencyPause(paused, reason);
  return res.json({
    success: true,
    aiEmergencyPaused: isAiEmergencyPaused().paused,
    reason: aiQueue.getPauseReason()
  });
});

// ==========================================
// 404 & Error Handler
// ==========================================
app.all("/api/*", (req, res) => {
  console.warn(`[API_404] Route not found: ${req.method} ${req.path}`);
  res.status(404).json({
    success: false,
    error: {
      code: "API_ROUTE_NOT_FOUND",
      message: "API route not found"
    }
  });
});

// ==========================================
// Backend JSON Error Middleware for /api routes
// ==========================================
app.use(async (error: any, req: Request, res: Response, next: any) => {
  const reqId = (req as any)?.requestId || "-";
  if (error?.type === "entity.too.large" || error?.status === 413) {
    console.warn(`[API_413] reqId=${reqId} ${req.method} ${req.originalUrl || req.url}`);
    return res.status(413).json({
      success: false,
      requestId: reqId,
      error: "Request payload too large for this endpoint."
    });
  }
  console.error(`[API_ERROR] reqId=${reqId} Handled by global middleware:`, error);

  const computedStatus = Number(error?.status || 500);
  if (computedStatus >= 500) {
    captureServerException(error, {
      requestId: reqId,
      method: req.method,
      path: req.originalUrl || req.url,
      statusCode: computedStatus,
    });
    if (process.env.VERCEL) {
      try {
        await flushServerSentry(1000);
      } catch (_) {}
    }
  }

  if (req.path.startsWith("/api/")) {
    const isEmergencyPaused = error.code === "AI_EMERGENCY_PAUSED";
    const isQueueFull = error.code === "AI_QUEUE_FULL";
    const isGeminiBusy = error.code === "GEMINI_TEMPORARILY_UNAVAILABLE" || error.status === 503;
    const status = error.status || 500;
    const retryAfterSec = error.retryAfterSeconds || (status === 429 || status === 503 ? 15 : 0);
    if (retryAfterSec > 0) {
      res.setHeader("Retry-After", String(retryAfterSec));
    }
    
    res.status(status).json({
      success: false,
      ...(retryAfterSec > 0 ? { retryAfterSeconds: retryAfterSec } : {}),
      error: {
        code: isEmergencyPaused
          ? "AI_EMERGENCY_PAUSED"
          : isQueueFull
          ? "AI_QUEUE_FULL"
          : isGeminiBusy
          ? "GEMINI_TEMPORARILY_UNAVAILABLE"
          : (error.code || "INTERNAL_SERVER_ERROR"),
        message: isEmergencyPaused || isQueueFull
          ? error.message
          : isGeminiBusy
          ? "AI service is temporarily busy. Please retry shortly."
          : (error.message || "The server encountered an error."),
        ...(isGeminiBusy || isEmergencyPaused || isQueueFull ? { retryable: true } : {})
      }
    });
    return;
  }

  next(error);
});

// ==========================================
// Vite Middleware & Static Serves
// ==========================================

const globalAny = global as any;
let viteMiddleware: any = null;

async function runAsyncStartupTasks() {
  // Task 2: Supabase credit_ledger columns
  console.log("STARTUP_TASK_BEGIN:supabase_credit_ledger_columns");
  try {
    await ensureCreditLedgerColumns();
    console.log("STARTUP_TASK_SUCCESS:supabase_credit_ledger_columns");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:supabase_credit_ledger_columns", err?.message || err);
  }

  // Task 2.5: Supabase public.users role & affiliation columns
  console.log("STARTUP_TASK_BEGIN:supabase_user_role_columns");
  try {
    await ensureUserRoleColumns();
    console.log("STARTUP_TASK_SUCCESS:supabase_user_role_columns");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:supabase_user_role_columns", err?.message || err);
  }

  // Task 3: Supabase summary_audits table
  console.log("STARTUP_TASK_BEGIN:supabase_summary_audits_table");
  try {
    await ensureSummaryAuditsTable();
    console.log("STARTUP_TASK_SUCCESS:supabase_summary_audits_table");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:supabase_summary_audits_table", err?.message || err);
  }

  // Task 5: Supabase weak_topics table
  console.log("STARTUP_TASK_BEGIN:supabase_weak_topics_table");
  try {
    await ensureWeakTopicsTable();
    console.log("STARTUP_TASK_SUCCESS:supabase_weak_topics_table");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:supabase_weak_topics_table", err?.message || err);
  }

  // Task 5.5: Supabase weak_point_explanations table
  console.log("STARTUP_TASK_BEGIN:supabase_weak_point_explanations_table");
  try {
    await ensureWeakPointExplanationsTable();
    console.log("STARTUP_TASK_SUCCESS:supabase_weak_point_explanations_table");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:supabase_weak_point_explanations_table", err?.message || err);
  }

  // Task 5.6: Supabase canonical_weakpoint_explanations table (Shared Quizzes & Flashcards Explanations)
  console.log("STARTUP_TASK_BEGIN:supabase_canonical_weakpoint_explanations_table");
  try {
    await ensureCanonicalWeakpointExplanationsTable();
    console.log("STARTUP_TASK_SUCCESS:supabase_canonical_weakpoint_explanations_table");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:supabase_canonical_weakpoint_explanations_table", err?.message || err);
  }


  // Task 6: Supabase quizzes & quiz_attempts tables
  console.log("STARTUP_TASK_BEGIN:supabase_quizzes_table");
  try {
    await ensureQuizTables();
    console.log("STARTUP_TASK_SUCCESS:supabase_quizzes_table");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:supabase_quizzes_table", err?.message || err);
  }

  // Task 6.5: Supabase gamification tables (daily_checkins & streak_restores)
  console.log("STARTUP_TASK_BEGIN:supabase_gamification_tables");
  try {
    await ensureGamificationTables();
    console.log("STARTUP_TASK_SUCCESS:supabase_gamification_tables");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:supabase_gamification_tables", err?.message || err);
  }

  // Task 6.6: Supabase learning path tables
  console.log("STARTUP_TASK_BEGIN:supabase_learning_path_tables");
  try {
    await ensureLearningPathTables();
    console.log("STARTUP_TASK_SUCCESS:supabase_learning_path_tables");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:supabase_learning_path_tables", err?.message || err);
  }

  // Task 6.7: Supabase dedicated onboarding table
  console.log("STARTUP_TASK_BEGIN:supabase_onboarding_table");
  try {
    await ensureOnboardingTable();
    console.log("STARTUP_TASK_SUCCESS:supabase_onboarding_table");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:supabase_onboarding_table", err?.message || err);
  }

  // Task 6.8: Supabase folders & folder_items tables
  console.log("STARTUP_TASK_BEGIN:supabase_folders_tables");
  try {
    await ensureFoldersTables(USE_SUPABASE);
    console.log("STARTUP_TASK_SUCCESS:supabase_folders_tables");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:supabase_folders_tables", err?.message || err);
  }

  // Task 7: Recover unfinished jobs
  console.log("STARTUP_TASK_BEGIN:recover_unfinished_jobs");
  try {
    recoverUnfinishedJobs();
    console.log("STARTUP_TASK_SUCCESS:recover_unfinished_jobs");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:recover_unfinished_jobs", err?.message || err);
  }

  // Task 8: Sync dynamic rules, plans, and coupons from Supabase
  console.log("STARTUP_TASK_BEGIN:sync_supabase_configs");
  try {
    await ensureSystemConfigsTable();
    await syncRulesFromSupabase();
    await syncPlansFromSupabase();
    await syncCouponsFromSupabase();
    console.log("STARTUP_TASK_SUCCESS:sync_supabase_configs");
  } catch (err: any) {
    console.error("STARTUP_TASK_FAILED:sync_supabase_configs", err?.message || err);
  }

  // Task 9: Ephemeral disk safety - Ensure both stores are hydrated from Supabase Primary
  if (!serverDb.hydratedFromSupabase || !instituteStore.hydratedFromSupabase) {
    console.log("STARTUP_TASK_BEGIN:hydrate_primary_stores");
    try {
      await Promise.allSettled([
        serverDb.hydratedFromSupabase ? Promise.resolve() : serverDb.hydrateFromSupabaseOnStartup(),
        instituteStore.hydratedFromSupabase ? Promise.resolve() : instituteStore.hydrateFromSupabaseOnStartup()
      ]);
      console.log("STARTUP_TASK_SUCCESS:hydrate_primary_stores");
    } catch (err: any) {
      console.error("STARTUP_TASK_FAILED:hydrate_primary_stores", err?.message || err);
    }
  }
}

async function hydratePrimaryStoresBeforeListen() {
  if (!USE_SUPABASE) return;
  console.log("STARTUP_TASK_BEGIN:supabase_primary_pre_listen_hydration");
  try {
    let timer: NodeJS.Timeout;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        console.warn("[Startup] Supabase pre-listen hydration timed out after 8000ms; continuing boot and finishing in background.");
        resolve();
      }, 8000);
    });
    await Promise.race([
      Promise.allSettled([
        serverDb.hydrateFromSupabaseOnStartup(),
        instituteStore.hydrateFromSupabaseOnStartup()
      ]),
      timeout
    ]);
    clearTimeout(timer!);
    console.log("STARTUP_TASK_SUCCESS:supabase_primary_pre_listen_hydration");
  } catch (err: any) {
    console.warn("[Startup] Pre-listen hydration error:", err?.message || err);
  }
}

async function gracefulFlushAndExit(signal: string) {
  console.log(`[Shutdown] Received ${signal}. Stopping lifecycle timers & flushing primary state to Supabase...`);
  const stoppedTimers = stopAllLifecycleTimers();
  if (stoppedTimers > 0) {
    console.log(`[Shutdown] Cleared ${stoppedTimers} lifecycle timer(s).`);
  }
  try {
    await Promise.race([
      Promise.allSettled([
        serverDb.flushCriticalSync(1),
        instituteStore.flushCriticalSync(1),
        distributedStore.close()
      ]),
      new Promise((resolve) => setTimeout(resolve, 4000))
    ]);
  } catch (_) {}
  process.exit(0);
}

if (!globalAny.__graceful_shutdown_registered) {
  globalAny.__graceful_shutdown_registered = true;
  process.on("SIGTERM", () => { gracefulFlushAndExit("SIGTERM"); });
  process.on("SIGINT", () => { gracefulFlushAndExit("SIGINT"); });
}

async function start() {
  console.log("START_SERVER_BEGIN");

  // Global guard: If server initialization has already started/completed, do not run it again.
  if (globalAny.__server_listening_started) {
    console.log("[SERVER_GUARD] Server startup already invoked. Skipping duplicate start.");
    return;
  }
  globalAny.__server_listening_started = true;

  // Hydrate primary stores from Supabase BEFORE accepting traffic so ephemeral restarts never serve empty state
  await hydratePrimaryStoresBeforeListen();

  // Initialize Vite dev server BEFORE listening so requests never hit null middleware causing white screen
  if (process.env.NODE_ENV !== "production") {
    console.log("STARTUP_TASK_BEGIN:vite_setup");
    try {
      if (!globalAny.__vite_instance) {
        console.log("[Vite] Initializing unique Vite dev server instance...");
        const { createServer: createViteServer } = await import("vite");
        globalAny.__vite_instance = await createViteServer({
          server: { 
            middlewareMode: true,
            hmr: false
          },
          appType: "spa",
        });
      } else {
        console.log("[Vite] Reusing existing unique Vite dev server instance.");
      }
      viteMiddleware = globalAny.__vite_instance.middlewares;
      console.log("STARTUP_TASK_SUCCESS:vite_setup");
    } catch (err: any) {
      console.error("STARTUP_TASK_FAILED:vite_setup", err?.message || err);
    }
  }

  if (process.env.NODE_ENV !== "production") {
    app.use((req: any, res: any, next: any) => {
      if (viteMiddleware) {
        viteMiddleware(req, res, next);
      } else {
        next();
      }
    });
  } else {
    let distPath = path.join(process.cwd(), "dist");
    if (typeof __dirname !== "undefined") {
      if (fs.existsSync(path.join(__dirname, "index.html"))) {
        distPath = __dirname;
      } else if (fs.existsSync(path.join(__dirname, "dist", "index.html"))) {
        distPath = path.join(__dirname, "dist");
      }
    }
    app.use(express.static(distPath, {
      maxAge: '1y',
      immutable: true,
      index: false // Do not serve index.html from static middleware to ensure get("*") cache control runs
    }));
    app.get("*", (req, res) => {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Prevent EADDRINUSE by ensuring we listen exactly once
  if (!globalAny.__server_instance) {
    globalAny.__server_instance = app.listen(PORT, "0.0.0.0", () => {
      console.log("START_SERVER_LISTENING");
      console.log(`[EliteLearnX AI Notes System] Operational at http://0.0.0.0:${PORT}`);
      runAsyncStartupTasks();
    });
  } else {
    console.log("[SERVER_GUARD] Server is already listening. Skipping duplicate app.listen.");
  }
}

export { app, start, recoverUnfinishedJobs, hydratePrimaryStoresBeforeListen };

if (process.env.SKIP_SERVER_AUTO_START !== "true" && !process.env.VERCEL) {
  start();
}


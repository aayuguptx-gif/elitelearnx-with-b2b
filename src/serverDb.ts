import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { supabase, supabaseAdmin, getSupabaseAdmin, USE_SUPABASE } from './lib/supabase';
import { sanitizeDeep } from './utils/textSanitizer';
import { distributedStore } from './utils/redisStore';
import { DatabaseState, User, Note, Plan, Coupon, SmtpConfig, ApiConfig, CmsContent, GeminiKeyConfig, ActiveJob, Quiz, QuizAttempt, MindMap, FlashcardSet, FlashcardProgress, SummaryAudit, UserXp, XpLedger, WeakTopic, Bookmark, UnderstandingMap, UnderstandingTestAttempt, LearnCourse, UserCourseProgressRecord, UserConceptMastery, UserLearnDailyGoal, LearningPathCourse, UserLearningProgress, PersistentMasterQuizRoomRecord, PersistentMasterQuizParticipantRecord, PersistentMasterQuizQuestionSetRecord } from './types';

function sanitizeForPostgres<T>(val: T): T {
  return sanitizeDeep(val);
}


const DB_PATH = path.join(process.cwd(), 'data', 'db.json');
const SESSIONS_PATH = path.join(process.cwd(), 'data', 'sessions.json');

export const ACCESS_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;        // 12 hours
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;  // 30 days
export const IMPERSONATION_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;  // 2 hours
export const ACTIVE_SESSION_INACTIVITY_MS = 15 * 60 * 1000;    // 15 minutes of inactivity marks a device session eligible for replacement
const LEGACY_SESSION_GRACE_TTL_MS = 7 * 24 * 60 * 60 * 1000;   // 7 days for pre-upgrade tokens
const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000;               // Throttle lastSeenAt disk/cloud writes

// Helper to ensure directory exists
function ensureDirectoryExistence(filePath: string) {
  const dirname = path.dirname(filePath);
  if (fs.existsSync(dirname)) {
    return true;
  }
  ensureDirectoryExistence(dirname);
  fs.mkdirSync(dirname);
}

// Default state seed
const defaultDbState: DatabaseState = {
  users: [
    {
      id: "admin-id",
      name: "Ayush Admin",
      email: "ayusheditz63@gmail.com",
      role: 'admin',
      plan: 'Lifetime',
      createdAt: new Date().toISOString(),
    }
  ],
  notes: [
    {
      id: "demo-note-1",
      userId: "admin-id",
      title: "Introduction to Advanced Machine Learning",
      youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      videoId: "dQw4w9WgXcQ",
      thumbnail: "https://img.youtube.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
      date: new Date().toISOString(),
      language: "English",
      notesType: "Study Notes",
      notesText: `# Chapter 1: Introduction to Advanced Machine Learning

## Heading: What is Machine Learning?
Machine Learning (ML) is a subset of artificial intelligence (AI) that provides systems the ability to automatically learn and improve from experience without being explicitly programmed.

### Key Concepts & Definitions:
* **Supervised Learning**: Model trained on labeled data.
* **Unsupervised Learning**: Model trained on unlabeled data.
* **Overfitting**: When a model learns noise in training data.

### MCQs with Answers:
1. **What is supervised learning?**
   * A) Learning with labels (Correct)
   * B) Learning without labels
   * C) Learning with rewards

### Exam Prep & Topper's Quick Tip:
> Use Cross-Validation to prevent overfitting! Highly recommended for university exams.`,
      handwrittenText: `<div class="handwritten-page">
  <div class="notebook-header">
    <div class="topic">Topic: Advanced ML Intro</div>
    <div class="date">Date: 16 June 2026</div>
  </div>
  <div class="notebook-content">
    <div class="heading-red">Ch 1: Machine Learning Essentials</div>
    <p class="body-blue">Machine Learning is basically getting computers to learn patterns from data <span class="highlight">without coding the exact rules</span>.</p>
    <div class="bullet-list">
      <span class="bullet">⭐</span> <strong class="body-red">Supervised Learning:</strong> Under supervision (labelled training dataset). Example: Cat vs Dog classifier!
    </div>
    <div class="doodle-container">
       <span class="doodle-text">[Data] ──→ [Model] ──→ [Output ✅]</span>
    </div>
    <div class="badge-box tip-box">
      <strong>Exam Tip:</strong> Always draw standard validation split plots to score full marks in final exams!
    </div>
  </div>
</div>`
    }
  ],
  plans: [
    {
      id: "free",
      name: "Free Study Plan",
      price: 0,
      noteLimit: 3,
      pdfLimit: 3,
      handwrittenLimit: 1,
      features: ["3 Notes / Month", "Standard Study Notes PDF", "1 Realistic Handwritten Page", "Community Access"]
    },
    {
      id: "monthly",
      name: "Elite Professional (Monthly)",
      price: 29,
      noteLimit: 50,
      pdfLimit: 50,
      handwrittenLimit: 30,
      features: ["50 Notes / Month", "Premium Note Generation", "Realistic Handwritten PDF", "Detailed Topper Diagrams", "Ad-Free Platform", "Email Support"]
    },
    {
      id: "yearly",
      name: "Elite Professional (Yearly)",
      price: 199,
      noteLimit: 1000,
      pdfLimit: 1000,
      handwrittenLimit: 800,
      features: ["1000 Notes / Year", "AI Transcript Extractor", "Realistic Topper Notebooks", "Full Coupon Privileges", "24/7 Priority Support", "Save 45% compared to Monthly"]
    },
    {
      id: "lifetime",
      name: "Topper Ultimate (Lifetime)",
      price: 499,
      noteLimit: 99999,
      pdfLimit: 99999,
      handwrittenLimit: 99999,
      features: ["Unlimited Notes Lifetime", "Unlimited PDFs", "Unlimited Notebook Exports", "Priority GPU Note Rendering", "Lifetime Features Update", "Dedicated Slack Admin Gateway"]
    }
  ],
  coupons: [
    { code: "WELCOME50", discountType: "percentage", discountValue: 50, expiryDate: "2027-12-31", usageLimit: 500, usageCount: 42 },
    { code: "TOPPER20", discountType: "fixed", discountValue: 20, expiryDate: "2026-12-31", usageLimit: 100, usageCount: 15 }
  ],
  rules: {
    noteGenerationCost: 1,
    pdfExportCost: 0,
    handwrittenNoteCost: 1,
    quizGenerationCost: 1,
    mindMapCost: 2,
    flashcardCost: 1,
    aiTeacherCost: 1,
    summaryAuditCost: 1,
    ytCredits30: 1,
    ytCredits60: 2,
    ytCredits90: 3,
    ytCredits120: 4,
    audioCredits30: 1,
    audioCredits60: 2,
    audioCredits90: 3,
    audioCredits120: 4,
    recCredits30: 1,
    recCredits60: 2,
    recCredits90: 3,
    recCredits120: 4,
    guestTrialCredits: 2
  },
  smtp: {
    host: "smtp.elitelearnx.com",
    port: 587,
    username: "smtp@elitelearnx.com",
    senderName: "EliteLearnX AI Notes Manager",
    senderEmail: "support@elitelearnx.com"
  },
  api: {
    geminiKey: "",
    useCustomKey: false,
    phonepeMerchantId: process.env.PHONEPE_MERCHANT_ID || "",
    phonepeSaltKey: process.env.PHONEPE_SALT_KEY || "",
    phonepeSaltIndex: process.env.PHONEPE_SALT_INDEX || "1",
    phonepeEnv: (process.env.PHONEPE_ENV === "production" ? "production" : "sandbox") as "sandbox" | "production",
    phonepeActive: Boolean(process.env.PHONEPE_MERCHANT_ID && process.env.PHONEPE_SALT_KEY)
  },
  cms: {
    siteName: "EliteLearnX",
    siteNamePrimary: "Elite",
    siteNameAccent: "LearnX",
    siteTagline: "Minimal AI-First Learning Ecosystem",
    siteSlogan: "Turn YouTube Videos & Documents Into Study Material",
    logoUrl: "",
    faviconUrl: "",
    brandPrimaryColor: "#7C4DEF",
    brandSecondaryColor: "#6337D6",
    siteTitle: "EliteLearnX AI Notes | Turn YouTube Videos Into Study Material",
    metaDescription: "Turn any YouTube video, PDF, or audio lecture into premium study notes, quizzes, flashcards, mind maps, and ultra-realistic handwritten notes automatically.",
    metaKeywords: "AI notes, study notes generator, YouTube to notes, flashcards, mind map, handwritten notes, EliteLearnX",
    ogTitle: "EliteLearnX | AI-First Academic Learning Ecosystem",
    ogDescription: "Turn any lecture, video or document into comprehensive study notes, interactive mind maps, and exam-grade assessments in seconds.",
    ogImageUrl: "/assets/aistudio/WhatsApp_Image_2026-10-24_at_18.04.31_c6b188ca.png",
    heroTitle: "What do you want to learn?",
    heroSubtitle: "Paste a topic, text, YouTube link, or upload your study documents...",
    inputPlaceholder: "Paste your topic, text, YouTube link...",
    generateButtonText: "Generate",
    footerCopyrightText: "Minimal AI-First Learning Ecosystem",
    authWelcomeTitle: "Welcome Back",
    authWelcomeSubtitle: "Sign in to access your saved notes",
    authCreateTitle: "Create Account",
    authCreateSubtitle: "Get free study credits and sync across devices",
    featuresText: "AI Subtitle extractor, smart gel-pen highlighter styles, fully configurable subscription pathways, code checks, and PDF exports.",
    aboutText: "EliteLearnX AI Notes is a state-of-the-art technological hub helping students and visual learners around the world absorb study material 5x faster.",
    contactEmail: "support@elitelearnx.com",
    contactAddress: "Bangalore, Silicon Valley Annex, India",
    termsText: "Welcome to EliteLearnX AI Notes. By accessing our services, you accept our standard service clauses...",
    privacyText: "We take privacy and information isolation seriously. Your extracted transcribing materials are isolated to your own profile...",
    refundText: "We offer a flexible refund policy. Contact support within 7 days if the output doesn't match your studying expectations.",
    heroMascotImageUrl: "/assets/aistudio/WhatsApp_Image_2026-10-24_at_18.04.31_c6b188ca.png",
    generatingMascotImageUrl: "/assets/aistudio/Whimsical_Purple_Learning_Assistant-2_0c2647fd.png",
    notesMascotImageUrl: "/assets/aistudio/WhatsApp_Image_2026-10-24_at_18.04.32_45a24ceb.png",
    handwrittenMascotImageUrl: "/assets/aistudio/Screenshot_2026-10-25_at_2.56.36_PM-removebg-preview_7ec5375a.png",
    quizMascotImageUrl: "/assets/aistudio/WhatsApp_Image_2026-10-24_at_18.04.32__1__7f4ab5ff.png",
    flashcardsMascotImageUrl: "/assets/aistudio/Screenshot_2026-10-24_at_10.00.15_PM_30b48528.png",
    mindmapMascotImageUrl: "/assets/aistudio/Screenshot_2026-10-24_at_9.59.52_PM_16bbf87a.png",
    learningPathMascotImageUrl: "/assets/aistudio/Screenshot_2026-10-24_at_10.16.23_PM_ae6261f0.png"
  },
  sessions: {},
  sessionMeta: {},
  refreshTokens: {},
  userSessionInvalidatedAt: {}
};

class ServerStore {
  private data: DatabaseState;
  private lastMtime: number = 0;
  private syncDebounceTimer: any = null;
  private isHydrating: boolean = false;
  private lastSyncedHashes: Record<string, string> = {};
  public hydratedFromSupabase: boolean = false;

  constructor() {
    this.data = { ...defaultDbState };
    this.load();
  }

  private getSupabaseClient() {
    if (!USE_SUPABASE) return null;
    const admin = getSupabaseAdmin();
    if (admin) return admin;
    return supabaseAdmin || supabase;
  }

  private hashPayload(str: string): string {
    return crypto.createHash('sha1').update(str).digest('hex');
  }

  private writeLocalCacheSafely() {
    if (process.env.DISABLE_LOCAL_DISK_DB === 'true') return;
    try {
      ensureDirectoryExistence(DB_PATH);
      fs.writeFileSync(DB_PATH, JSON.stringify(this.data, null, 2), 'utf-8');
      try {
        const stat = fs.statSync(DB_PATH);
        this.lastMtime = stat.mtimeMs;
      } catch (e) {}
    } catch (e) {
      // Non-fatal on ephemeral or read-only cloud containers when Supabase is primary
    }
  }

  private writeSessionsCacheSafely() {
    if (process.env.DISABLE_LOCAL_DISK_DB === 'true') return;
    try {
      ensureDirectoryExistence(SESSIONS_PATH);
      const bundle = this.buildCleanedSessions();
      fs.writeFileSync(SESSIONS_PATH, JSON.stringify(bundle, null, 2), 'utf-8');
    } catch (e) {}
  }

  private scheduleSupabaseSync() {
    if (!USE_SUPABASE || this.isHydrating) return;
    if (this.syncDebounceTimer) {
      clearTimeout(this.syncDebounceTimer);
    }
    this.syncDebounceTimer = setTimeout(() => {
      this.flushSupabaseSync(false).catch((err) => {
        console.warn('[ServerStore Sync] Background Supabase sync warning:', err?.message || err);
      });
    }, 350);
  }

  private pruneExpiredSessionsInPlace(): void {
    const now = Date.now();
    const tokens = this.data.sessions || (this.data.sessions = {});
    const meta = this.data.sessionMeta || (this.data.sessionMeta = {});
    const refresh = this.data.refreshTokens || (this.data.refreshTokens = {});
    const revoked = this.data.userSessionInvalidatedAt || (this.data.userSessionInvalidatedAt = {});

    for (const [tok, uid] of Object.entries(tokens)) {
      if (!tok || !uid || tok === 'admin-id' || tok.startsWith('guest-session-') || tok.includes('@')) {
        delete tokens[tok];
        delete meta[tok];
        continue;
      }
      const m = meta[tok];
      if (m) {
        const cutoff = revoked[m.userId] || 0;
        if (m.expiresAt <= now || (cutoff && m.issuedAt < cutoff)) {
          delete tokens[tok];
          delete meta[tok];
        }
      } else {
        delete tokens[tok];
      }
    }

    for (const [rt, rec] of Object.entries(refresh)) {
      const cutoff = rec ? (revoked[rec.userId] || 0) : 0;
      if (!rec || !rec.userId || rec.expiresAt <= now || (cutoff && rec.issuedAt < cutoff)) {
        delete refresh[rt];
      }
    }
  }

  private buildCleanedSessions(): any {
    this.pruneExpiredSessionsInPlace();
    return {
      __v: 2,
      tokens: this.data.sessions || {},
      meta: this.data.sessionMeta || {},
      refreshTokens: this.data.refreshTokens || {},
      revokedBefore: this.data.userSessionInvalidatedAt || {}
    };
  }

  private async upsertConfigSlice(client: any, key: string, value: any, force = false): Promise<boolean> {
    const cleanVal = sanitizeForPostgres(value);
    const serialized = JSON.stringify(cleanVal);
    const hash = this.hashPayload(serialized);
    if (!force && this.lastSyncedHashes[key] === hash) {
      return false;
    }
    const { error } = await client
      .from('system_configs')
      .upsert({ key, value: cleanVal, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) {
      throw new Error(`${key}: ${error.message}`);
    }
    this.lastSyncedHashes[key] = hash;
    return true;
  }

  private sessionsSyncTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionsSyncPromise: Promise<void> | null = null;
  private sessionsSyncPending = false;
  private sessionsRefreshInFlight: Promise<void> | null = null;
  private lastSessionsRefreshedAt = 0;
  private dirtySessionUserIds = new Set<string>();
  private deletedSessionTokens = new Set<string>();
  private deletedRefreshTokens = new Set<string>();

  private extractSessionMaps(raw: any): {
    tokens: Record<string, string>;
    meta: Record<string, any>;
    refreshTokens: Record<string, any>;
    revokedBefore: Record<string, number>;
  } {
    if (!raw || typeof raw !== 'object') {
      return { tokens: {}, meta: {}, refreshTokens: {}, revokedBefore: {} };
    }
    const isV2 = raw.__v === 2;
    return {
      tokens: isV2
        ? (raw.tokens && typeof raw.tokens === 'object' ? { ...raw.tokens } : {})
        : { ...raw },
      meta: isV2 && raw.meta && typeof raw.meta === 'object' ? { ...raw.meta } : {},
      refreshTokens: isV2 && raw.refreshTokens && typeof raw.refreshTokens === 'object' ? { ...raw.refreshTokens } : {},
      revokedBefore: isV2 && raw.revokedBefore && typeof raw.revokedBefore === 'object' ? { ...raw.revokedBefore } : {}
    };
  }

  private mergeRemoteSessionsIntoLocal(sessionsMap: any): void {
    this.ensureSessionStores();
    const remote = this.extractSessionMaps(sessionsMap);
    const localTokens = this.data.sessions || {};
    const localMeta = this.data.sessionMeta || {};
    const localRefresh = this.data.refreshTokens || {};
    const localRevoked = this.data.userSessionInvalidatedAt || {};

    const mergedRevoked: Record<string, number> = { ...remote.revokedBefore };
    for (const [uid, ts] of Object.entries(localRevoked)) {
      if (typeof ts === 'number' && ts > (mergedRevoked[uid] || 0)) {
        mergedRevoked[uid] = ts;
      }
    }

    const remoteMaxIssuedByUser = new Map<string, number>();
    for (const [tok, uid] of Object.entries(remote.tokens)) {
      const m = remote.meta[tok];
      const issued = typeof m?.issuedAt === 'number' ? m.issuedAt : 0;
      if (issued > (remoteMaxIssuedByUser.get(uid) || 0)) {
        remoteMaxIssuedByUser.set(uid, issued);
      }
    }

    const localMaxIssuedByUser = new Map<string, number>();
    for (const [tok, uid] of Object.entries(localTokens)) {
      const m = localMeta[tok];
      const issued = typeof m?.issuedAt === 'number' ? m.issuedAt : 0;
      if (issued > (localMaxIssuedByUser.get(uid) || 0)) {
        localMaxIssuedByUser.set(uid, issued);
      }
    }

    const useLocalForUser = new Set<string>();
    for (const uid of this.dirtySessionUserIds) {
      const remRev = remote.revokedBefore[uid] || 0;
      const locRev = localRevoked[uid] || 0;
      const remMax = remoteMaxIssuedByUser.get(uid) || 0;
      const locMax = localMaxIssuedByUser.get(uid) || 0;
      const remoteHasNewerRevoke = remRev > locRev && remRev > locMax;
      const remoteHasNewerToken = remMax > locMax;
      if (!remoteHasNewerRevoke && !remoteHasNewerToken) {
        useLocalForUser.add(uid);
      }
    }

    const mergedTokens: Record<string, string> = {};
    const mergedMeta: Record<string, any> = {};
    const mergedRefresh: Record<string, any> = {};

    for (const [tok, uid] of Object.entries(remote.tokens)) {
      if (useLocalForUser.has(uid) || this.deletedSessionTokens.has(tok)) continue;
      mergedTokens[tok] = uid;
      if (remote.meta[tok]) mergedMeta[tok] = { ...remote.meta[tok] };
    }
    for (const [rt, rec] of Object.entries(remote.refreshTokens)) {
      if (!rec?.userId || useLocalForUser.has(rec.userId) || this.deletedRefreshTokens.has(rt)) continue;
      mergedRefresh[rt] = { ...rec };
    }

    for (const uid of useLocalForUser) {
      for (const [tok, u] of Object.entries(localTokens)) {
        if (u === uid) {
          mergedTokens[tok] = u;
          if (localMeta[tok]) mergedMeta[tok] = { ...localMeta[tok] };
        }
      }
      for (const [rt, rec] of Object.entries(localRefresh)) {
        if (rec?.userId === uid) {
          mergedRefresh[rt] = { ...rec };
        }
      }
    }

    this.data.sessions = mergedTokens;
    this.data.sessionMeta = mergedMeta;
    this.data.refreshTokens = mergedRefresh;
    this.data.userSessionInvalidatedAt = mergedRevoked;
    this.pruneExpiredSessionsInPlace();
    this.lastSessionsRefreshedAt = Date.now();
  }

  public async refreshSessionsIfStale(maxAgeMs = 5000): Promise<void> {
    if (!USE_SUPABASE) return;
    if (Date.now() - this.lastSessionsRefreshedAt < maxAgeMs) return;
    await this.refreshSessionsFromSupabase();
  }

  public async refreshSessionsFromSupabase(): Promise<void> {
    if (!USE_SUPABASE) return;
    if (this.sessionsRefreshInFlight) {
      await this.sessionsRefreshInFlight;
      return;
    }
    const client = this.getSupabaseClient();
    if (!client) return;

    this.sessionsRefreshInFlight = (async () => {
      try {
        const { data: row, error } = await client
          .from('system_configs')
          .select('value')
          .eq('key', 'server_sessions')
          .maybeSingle();

        if (error || !row?.value) return;
        const sessionsMap = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
        if (!sessionsMap || typeof sessionsMap !== 'object') return;

        this.mergeRemoteSessionsIntoLocal(sessionsMap);
      } catch (err: any) {
        console.warn('[ServerStore Refresh] Sessions refresh warning:', err?.message || err);
      } finally {
        this.sessionsRefreshInFlight = null;
      }
    })();

    await this.sessionsRefreshInFlight;
  }

  public async syncSessionsToSupabase(immediate = false): Promise<void> {
    if (!immediate) {
      if (this.sessionsSyncTimer) return;
      this.sessionsSyncTimer = setTimeout(() => {
        this.sessionsSyncTimer = null;
        void this.syncSessionsToSupabase(true);
      }, 450);
      if (typeof (this.sessionsSyncTimer as any)?.unref === 'function') {
        (this.sessionsSyncTimer as any).unref();
      }
      return;
    }
    if (this.sessionsSyncTimer) {
      clearTimeout(this.sessionsSyncTimer);
      this.sessionsSyncTimer = null;
    }
    if (USE_SUPABASE && !this.hydratedFromSupabase) {
      console.warn('[ServerStore Sync] Blocked syncSessionsToSupabase before Supabase hydration completed.');
      return;
    }
    const client = this.getSupabaseClient();
    if (!client) return;
    if (this.sessionsSyncPromise) {
      this.sessionsSyncPending = true;
      await this.sessionsSyncPromise;
      if (!this.sessionsSyncPromise && !this.sessionsSyncPending) {
        return;
      }
    }
    if (this.sessionsSyncPromise) {
      await this.sessionsSyncPromise;
      return;
    }
    this.sessionsSyncPromise = (async () => {
      do {
        this.sessionsSyncPending = false;
        const dirtyUsers = new Set(this.dirtySessionUserIds);
        const delToks = new Set(this.deletedSessionTokens);
        const delRts = new Set(this.deletedRefreshTokens);
        if (dirtyUsers.size === 0 && delToks.size === 0 && delRts.size === 0) {
          continue;
        }
        this.dirtySessionUserIds.clear();
        this.deletedSessionTokens.clear();
        this.deletedRefreshTokens.clear();

        try {
          const { data: row } = await client
            .from('system_configs')
            .select('value')
            .eq('key', 'server_sessions')
            .maybeSingle();

          const parsedRemote = row?.value
            ? (typeof row.value === 'string' ? JSON.parse(row.value) : row.value)
            : {};
          const remote = this.extractSessionMaps(parsedRemote);

          this.ensureSessionStores();
          const localTokens = this.data.sessions || {};
          const localMeta = this.data.sessionMeta || {};
          const localRefresh = this.data.refreshTokens || {};
          const localRevoked = this.data.userSessionInvalidatedAt || {};

          for (const tok of delToks) {
            delete remote.tokens[tok];
            delete remote.meta[tok];
          }
          for (const rt of delRts) {
            delete remote.refreshTokens[rt];
          }

          const mergedRevoked: Record<string, number> = { ...remote.revokedBefore };
          for (const [uid, ts] of Object.entries(localRevoked)) {
            if (typeof ts === 'number' && ts > (mergedRevoked[uid] || 0)) {
              mergedRevoked[uid] = ts;
            }
          }

          for (const uid of dirtyUsers) {
            const locRev = localRevoked[uid] || 0;
            const remRev = remote.revokedBefore[uid] || 0;
            let locMaxIssued = 0;
            for (const [tok, u] of Object.entries(localTokens)) {
              if (u === uid) {
                const issued = typeof localMeta[tok]?.issuedAt === 'number' ? localMeta[tok].issuedAt : 0;
                if (issued > locMaxIssued) locMaxIssued = issued;
              }
            }
            let remMaxIssued = 0;
            for (const [tok, u] of Object.entries(remote.tokens)) {
              if (u === uid) {
                const issued = typeof remote.meta[tok]?.issuedAt === 'number' ? remote.meta[tok].issuedAt : 0;
                if (issued > remMaxIssued) remMaxIssued = issued;
              }
            }

            if (locRev >= remRev && (locMaxIssued >= remMaxIssued || locRev > remMaxIssued)) {
              for (const [tok, u] of Object.entries(remote.tokens)) {
                if (u === uid) {
                  delete remote.tokens[tok];
                  delete remote.meta[tok];
                }
              }
              for (const [rt, rec] of Object.entries(remote.refreshTokens)) {
                if (rec?.userId === uid) {
                  delete remote.refreshTokens[rt];
                }
              }
              for (const [tok, u] of Object.entries(localTokens)) {
                if (u === uid) {
                  remote.tokens[tok] = u;
                  if (localMeta[tok]) remote.meta[tok] = { ...localMeta[tok] };
                }
              }
              for (const [rt, rec] of Object.entries(localRefresh)) {
                if (rec?.userId === uid) {
                  remote.refreshTokens[rt] = { ...rec };
                }
              }
            }
          }

          // Re-preserve any newer in-flight dirty mutations that arrived while awaiting Supabase
          for (const uid of this.dirtySessionUserIds) {
            if ((this.data.userSessionInvalidatedAt?.[uid] || 0) > (mergedRevoked[uid] || 0)) {
              mergedRevoked[uid] = this.data.userSessionInvalidatedAt![uid];
            }
            for (const [tok, u] of Object.entries(remote.tokens)) {
              if (u === uid) {
                delete remote.tokens[tok];
                delete remote.meta[tok];
              }
            }
            for (const [rt, rec] of Object.entries(remote.refreshTokens)) {
              if (rec?.userId === uid) {
                delete remote.refreshTokens[rt];
              }
            }
            for (const [tok, u] of Object.entries(this.data.sessions || {})) {
              if (u === uid) {
                remote.tokens[tok] = u;
                if (this.data.sessionMeta?.[tok]) remote.meta[tok] = { ...this.data.sessionMeta[tok] };
              }
            }
            for (const [rt, rec] of Object.entries(this.data.refreshTokens || {})) {
              if (rec?.userId === uid) {
                remote.refreshTokens[rt] = { ...rec };
              }
            }
          }

          this.data.sessions = remote.tokens;
          this.data.sessionMeta = remote.meta;
          this.data.refreshTokens = remote.refreshTokens;
          this.data.userSessionInvalidatedAt = mergedRevoked;

          const cleanedBundle = this.buildCleanedSessions();
          await this.upsertConfigSlice(client, 'server_sessions', cleanedBundle, true);
          this.lastSessionsRefreshedAt = Date.now();
        } catch (err: any) {
          for (const uid of dirtyUsers) this.dirtySessionUserIds.add(uid);
          for (const tok of delToks) this.deletedSessionTokens.add(tok);
          for (const rt of delRts) this.deletedRefreshTokens.add(rt);
          console.warn('[ServerStore Sync] Sessions sync warning:', err?.message || err);
        }
      } while (this.sessionsSyncPending);
      this.sessionsSyncPromise = null;
    })();
    await this.sessionsSyncPromise;
  }

  public async flushSupabaseSync(force = false): Promise<void> {
    if (this.syncDebounceTimer) {
      clearTimeout(this.syncDebounceTimer);
      this.syncDebounceTimer = null;
    }
    if (USE_SUPABASE && !this.hydratedFromSupabase && !force) {
      console.warn('[ServerStore Sync] Blocked flushSupabaseSync before Supabase hydration completed.');
      return;
    }
    if (USE_SUPABASE && !this.hydratedFromSupabase && (process.env.VERCEL === '1' || process.env.DISABLE_LOCAL_DISK_DB === 'true')) {
      console.warn('[ServerStore Sync] Blocked forced flushSupabaseSync on unhydrated serverless instance.');
      return;
    }
    const client = this.getSupabaseClient();
    if (!client) return;

    const coreSlice = {
      users: this.data.users || [],
      plans: this.data.plans || [],
      coupons: this.data.coupons || [],
      rules: this.data.rules || {},
      smtp: this.data.smtp || {},
      api: this.data.api || {},
      cms: this.data.cms || {},
      geminiKeys: this.data.geminiKeys || [],
      creditLedger: this.data.creditLedger || {},
      folders: this.data.folders || [],
      folderItems: this.data.folderItems || [],
      dailyCheckins: this.data.dailyCheckins || [],
      streakRestores: this.data.streakRestores || []
    };

    const studySlice = {
      quizzes: this.data.quizzes || [],
      quizAttempts: this.data.quizAttempts || [],
      mindMaps: this.data.mindMaps || [],
      flashcardSets: this.data.flashcardSets || [],
      flashcardProgress: this.data.flashcardProgress || [],
      gamification: this.data.gamification || {},
      summaryAudits: this.data.summaryAudits || [],
      userXp: this.data.userXp || [],
      xpLedger: this.data.xpLedger || [],
      weakTopics: this.data.weakTopics || [],
      bookmarks: this.data.bookmarks || [],
      understandingMaps: this.data.understandingMaps || [],
      understandingAttempts: this.data.understandingAttempts || [],
      learnCourses: this.data.learnCourses || [],
      userCourseProgress: this.data.userCourseProgress || [],
      userConceptMastery: this.data.userConceptMastery || [],
      learnDailyGoals: this.data.learnDailyGoals || [],
      learningPathProgress: this.data.learningPathProgress || [],
      masterQuizRooms: this.data.masterQuizRooms || [],
      masterQuizParticipants: this.data.masterQuizParticipants || [],
      masterQuizQuestionSets: this.data.masterQuizQuestionSets || []
    };

    const coursesJobsSlice = {
      activeJobs: this.data.activeJobs || [],
      learningPathCourses: this.data.learningPathCourses || []
    };

    try {
      const isDefaultSingleSeedOnVercel =
        process.env.VERCEL === '1' &&
        Array.isArray(coreSlice.users) &&
        coreSlice.users.length <= 1 &&
        (coreSlice.users.length === 0 || coreSlice.users[0]?.id === 'admin-id') &&
        (!Array.isArray(coreSlice.geminiKeys) || coreSlice.geminiKeys.length === 0);
      if (!isDefaultSingleSeedOnVercel) {
        await this.upsertConfigSlice(client, 'server_core_state', coreSlice, force);
      } else {
        console.warn('[ServerStore Sync] Skipping server_core_state upsert on Vercel because local state looks like default seed.');
      }
      if (this.dirtySessionUserIds.size > 0 || this.deletedSessionTokens.size > 0 || this.deletedRefreshTokens.size > 0) {
        await this.syncSessionsToSupabase(true);
      }
      await this.upsertConfigSlice(client, 'server_study_meta', studySlice, force);
      await this.upsertConfigSlice(client, 'server_courses_jobs', coursesJobsSlice, force);

      // Chunk notes in ~350 KB slices so large note libraries never hit PostgREST payload caps
      const allNotes = this.data.notes || [];
      const chunks: Note[][] = [];
      let currentChunk: Note[] = [];
      let currentBytes = 2;
      for (const note of allNotes) {
        const noteBytes = JSON.stringify(note).length + 1;
        if (currentChunk.length > 0 && currentBytes + noteBytes > 350 * 1024) {
          chunks.push(currentChunk);
          currentChunk = [note];
          currentBytes = noteBytes + 2;
        } else {
          currentChunk.push(note);
          currentBytes += noteBytes;
        }
      }
      if (currentChunk.length > 0 || chunks.length === 0) {
        chunks.push(currentChunk);
      }

      for (let i = 0; i < chunks.length; i++) {
        await this.upsertConfigSlice(client, `server_notes_chunk_${i}`, chunks[i], force);
      }
      await this.upsertConfigSlice(
        client,
        'server_notes_manifest',
        { chunkCount: chunks.length, totalNotes: allNotes.length, updatedAt: new Date().toISOString() },
        force
      );
    } catch (err: any) {
      console.warn('[ServerStore Sync] Failed flushing state to Supabase:', err?.message || err);
    }
  }

  public async hydrateFromSupabaseOnStartup(): Promise<void> {
    if (!USE_SUPABASE) return;
    const client = this.getSupabaseClient();
    if (!client) return;

    try {
      const { data: rows, error } = await client
        .from('system_configs')
        .select('key, value, updated_at')
        .like('key', 'server_%');

      if (error) {
        console.warn('[ServerStore Hydrate] Supabase query error during hydration; skipping overwrite:', error.message || error);
        return;
      }

      if (!Array.isArray(rows) || rows.length === 0) {
        if (process.env.VERCEL !== '1' && process.env.DISABLE_LOCAL_DISK_DB !== 'true' && (this.data.users || []).length > 0) {
          console.log('[ServerStore Hydrate] Supabase snapshot empty; seeding current state to Supabase as Primary Source of Truth...');
          await this.flushSupabaseSync(true);
          this.hydratedFromSupabase = true;
        } else {
          console.warn('[ServerStore Hydrate] Supabase snapshot empty and local seeding skipped in serverless/empty mode.');
        }
        return;
      }

      const map = new Map<string, any>();
      for (const r of rows) {
        const val = typeof r.value === 'string' ? JSON.parse(r.value) : r.value;
        map.set(r.key, val);
        this.lastSyncedHashes[r.key] = this.hashPayload(JSON.stringify(val));
      }

      if (!map.has('server_core_state')) {
        if (process.env.VERCEL !== '1' && process.env.DISABLE_LOCAL_DISK_DB !== 'true' && (this.data.users || []).length > 0) {
          console.log('[ServerStore Hydrate] Seeding server_core_state to Supabase...');
          await this.flushSupabaseSync(true);
          this.hydratedFromSupabase = true;
        } else {
          console.warn('[ServerStore Hydrate] Missing server_core_state in Supabase and local seeding skipped in serverless/empty mode.');
        }
        return;
      }

      this.isHydrating = true;
      try {
        const core = map.get('server_core_state') || {};
        const study = map.get('server_study_meta') || {};
        const coursesJobs = map.get('server_courses_jobs') || {};
        const sessionsMap = map.get('server_sessions') || {};
        const manifest = map.get('server_notes_manifest');

        const hydratedNotes: Note[] = [];
        if (manifest && typeof manifest.chunkCount === 'number') {
          for (let i = 0; i < manifest.chunkCount; i++) {
            const chunk = map.get(`server_notes_chunk_${i}`);
            if (Array.isArray(chunk)) hydratedNotes.push(...chunk);
          }
        }

        // Fallback if relational notes/users/learning_paths exist in Supabase directly
        const [relUsersRes, relNotesRes, relPathsRes, relProgRes] = await Promise.all([
          client.from('users').select('*').order('created_at', { ascending: false }).limit(1000),
          client.from('notes').select('*').order('created_at', { ascending: false }).limit(1000),
          client.from('learning_paths').select('*').limit(200),
          client.from('learning_path_progress').select('*').limit(500)
        ]);

        const mergedUsers: User[] = Array.isArray(core.users) ? [...core.users] : [];
        if (Array.isArray(relUsersRes.data) && relUsersRes.data.length > 0) {
          const userMap = new Map(mergedUsers.map(u => [u.id, u]));
          const emailMap = new Map(mergedUsers.filter(u => u.email).map(u => [u.email.toLowerCase(), u]));
          for (const u of relUsersRes.data) {
            const existing = userMap.get(u.id) || (u.email ? emailMap.get(u.email.toLowerCase()) : undefined);
            if (!existing) {
              mergedUsers.push({
                id: u.id,
                name: u.name || '',
                email: u.email,
                role: u.role || 'user',
                plan: u.tier || 'Free',
                creditsRemaining: u.credits_remaining ?? 0,
                createdAt: u.created_at || new Date().toISOString()
              } as User);
            } else {
              // Ensure user map has both IDs mapped without wiping passwordHash
              if (existing.id && u.id && existing.id !== u.id) {
                userMap.set(u.id, existing);
              }
            }
          }
        }

        const mergedNotes: Note[] = [...hydratedNotes];
        if (Array.isArray(relNotesRes.data) && relNotesRes.data.length > 0) {
          const noteMap = new Map(mergedNotes.map(n => [n.id, n]));
          for (const rn of relNotesRes.data) {
            if (!noteMap.has(rn.id)) {
              mergedNotes.push({
                id: rn.id,
                userId: rn.user_id,
                title: rn.title || 'Untitled Note',
                notesText: rn.notes_text || rn.content || '',
                language: rn.language || 'English',
                notesType: rn.notes_type || 'Study Notes',
                date: rn.created_at || new Date().toISOString()
              } as Note);
            }
          }
        }

        // Merge Relational Learning Paths & Progress
        const mergedCourses: LearningPathCourse[] = Array.isArray(coursesJobs.learningPathCourses) ? [...coursesJobs.learningPathCourses] : [];
        if (Array.isArray(this.data.learningPathCourses)) {
          for (const lc of this.data.learningPathCourses) {
            if (!mergedCourses.some(c => c.id === lc.id)) mergedCourses.push(lc);
          }
        }
        if (Array.isArray(relPathsRes.data)) {
          for (const rp of relPathsRes.data) {
            const courseIdStr = String(rp.id);
            if (!mergedCourses.some(c => c.id === courseIdStr || (c.noteId === String(rp.note_id) && c.userId === String(rp.user_id)))) {
              mergedCourses.push({
                id: courseIdStr,
                userId: String(rp.user_id),
                noteId: String(rp.note_id),
                title: rp.title || 'Interactive Learning Course',
                description: rp.description || '',
                learningObjectives: rp.learning_objectives || [],
                lessons: rp.lessons_json || [],
                masterTest: rp.master_test_json || { id: `mt-${rp.id}`, title: 'Master Test', questions: [] },
                createdAt: rp.created_at || new Date().toISOString()
              });
            }
          }
        }

        const mergedProgress: UserLearningProgress[] = Array.isArray(study.learningPathProgress) ? [...study.learningPathProgress] : [];
        if (Array.isArray(this.data.learningPathProgress)) {
          for (const lp of this.data.learningPathProgress) {
            if (!mergedProgress.some(p => p.courseId === lp.courseId && p.userId === lp.userId)) mergedProgress.push(lp);
          }
        }
        if (Array.isArray(relProgRes.data)) {
          for (const rpg of relProgRes.data) {
            const rpgCourseId = String(rpg.course_id);
            const rpgNoteId = String(rpg.note_id);
            const rpgUserId = String(rpg.user_id);
            const existing = mergedProgress.find(p => (p.courseId === rpgCourseId || p.noteId === rpgNoteId) && p.userId === rpgUserId);
            if (!existing) {
              mergedProgress.push({
                userId: rpgUserId,
                courseId: rpgCourseId,
                noteId: rpgNoteId,
                unlockedLessonIds: rpg.unlocked_lesson_ids || ['les-1'],
                completedLessonIds: rpg.completed_lesson_ids || [],
                lessonScores: rpg.lesson_scores || {},
                lessonAttempts: rpg.lesson_attempts || {},
                submittedAnswers: rpg.submitted_answers || {},
                masterTestCompleted: !!rpg.master_test_completed,
                masterTestScore: rpg.master_test_score || 0,
                totalXpEarned: rpg.total_xp_earned || 0,
                currentActiveLessonId: rpg.current_active_lesson_id || null
              });
            } else {
              const allUnlocked = Array.from(new Set([...(existing.unlockedLessonIds || []), ...(rpg.unlocked_lesson_ids || [])]));
              const allCompleted = Array.from(new Set([...(existing.completedLessonIds || []), ...(rpg.completed_lesson_ids || [])]));
              existing.unlockedLessonIds = allUnlocked.length > 0 ? allUnlocked : ['les-1'];
              existing.completedLessonIds = allCompleted;
              existing.masterTestCompleted = existing.masterTestCompleted || !!rpg.master_test_completed;
              existing.masterTestScore = Math.max(existing.masterTestScore || 0, rpg.master_test_score || 0);
            }
          }
        }

        this.data = {
          ...defaultDbState,
          ...core,
          ...study,
          ...coursesJobs,
          learningPathCourses: mergedCourses,
          learningPathProgress: mergedProgress,
          users: mergedUsers,
          notes: mergedNotes.length > 0 ? mergedNotes : (this.data.notes || []),
          sessions: this.data.sessions || {},
          sessionMeta: this.data.sessionMeta || {},
          refreshTokens: this.data.refreshTokens || {},
          userSessionInvalidatedAt: this.data.userSessionInvalidatedAt || {}
        };
        this.mergeRemoteSessionsIntoLocal(sessionsMap);

        this.writeLocalCacheSafely();
        this.writeSessionsCacheSafely();
        this.hydratedFromSupabase = true;
        console.log(`[ServerStore Hydrate] Hydrated Primary state from Supabase (${mergedUsers.length} users, ${this.data.notes.length} notes, ${Object.keys(this.data.sessions || {}).length} sessions).`);
      } finally {
        this.isHydrating = false;
      }
    } catch (e: any) {
      console.warn('[ServerStore Hydrate] Non-fatal Supabase hydration fallback:', e?.message || e);
    }
  }

  public reloadIfChanged(): void {
    if (process.env.DISABLE_LOCAL_DISK_DB === 'true' || (USE_SUPABASE && this.hydratedFromSupabase)) return;
    try {
      if (fs.existsSync(DB_PATH)) {
        const stat = fs.statSync(DB_PATH);
        if (stat.mtimeMs > this.lastMtime) {
          this.load();
        }
      }
    } catch (e) {}
  }

  private load() {
    try {
      if (fs.existsSync(DB_PATH)) {
        try {
          const stat = fs.statSync(DB_PATH);
          this.lastMtime = stat.mtimeMs;
        } catch (e) {}
        const fileContent = fs.readFileSync(DB_PATH, 'utf-8');
        const parsed = JSON.parse(fileContent);
        this.data = {
          ...defaultDbState,
          ...parsed,
          sessions: {
            ...(parsed.sessions || {})
          },
          api: {
            ...defaultDbState.api,
            ...(parsed.api || {})
          },
          smtp: {
            ...defaultDbState.smtp,
            ...(parsed.smtp || {})
          },
          cms: {
            ...defaultDbState.cms,
            ...(parsed.cms || {})
          }
        };
      } else {
        this.writeLocalCacheSafely();
      }

      if (fs.existsSync(SESSIONS_PATH)) {
        try {
          const rawSessions = JSON.parse(fs.readFileSync(SESSIONS_PATH, 'utf-8'));
          if (rawSessions && typeof rawSessions === 'object') {
            if (rawSessions.__v === 2) {
              this.data.sessions = { ...(this.data.sessions || {}), ...(rawSessions.tokens || {}) };
              this.data.sessionMeta = { ...(this.data.sessionMeta || {}), ...(rawSessions.meta || {}) };
              this.data.refreshTokens = { ...(this.data.refreshTokens || {}), ...(rawSessions.refreshTokens || {}) };
              this.data.userSessionInvalidatedAt = { ...(this.data.userSessionInvalidatedAt || {}), ...(rawSessions.revokedBefore || {}) };
            } else {
              this.data.sessions = { ...(this.data.sessions || {}), ...rawSessions };
            }
          }
        } catch (err) {}
      }
    } catch (e) {
      console.error("Failed to load server db, using default state", e);
    }
  }

  public save() {
    this.writeLocalCacheSafely();
    this.scheduleSupabaseSync();
  }

  public getRawData(): DatabaseState {
    this.reloadIfChanged();
    return this.data;
  }

  public getUsers(): User[] {
    this.reloadIfChanged();
    return this.data.users;
  }

  public getNotes(): Note[] {
    if (USE_SUPABASE && this.hydratedFromSupabase && Array.isArray(this.data.notes) && this.data.notes.length > 0) {
      return this.data.notes;
    }
    try {
      if (process.env.DISABLE_LOCAL_DISK_DB !== 'true' && fs.existsSync(DB_PATH)) {
        const fileContent = fs.readFileSync(DB_PATH, 'utf-8');
        const parsed = JSON.parse(fileContent);
        if (parsed && Array.isArray(parsed.notes)) {
          const map = new Map<string, Note>();
          for (const n of this.data.notes || []) {
            if (n && n.id) map.set(n.id, n);
          }
          for (const n of parsed.notes) {
            if (n && n.id) map.set(n.id, n);
          }
          this.data.notes = Array.from(map.values());
        }
      }
    } catch (e) {}
    return this.data.notes;
  }

  public getPlans(): Plan[] {
    return this.data.plans;
  }

  public getCoupons(): Coupon[] {
    return this.data.coupons;
  }

  public getSmtp(): SmtpConfig {
    return this.data.smtp;
  }

  public getApi(): ApiConfig {
    return this.data.api;
  }

  public getCms(): CmsContent {
    return this.data.cms;
  }

  public setUsers(users: User[]) {
    this.data.users = users;
    this.save();
  }

  public setNotes(notes: Note[]) {
    this.data.notes = notes;
    this.save();
  }

  public setPlans(plans: Plan[]) {
    this.data.plans = plans;
    this.save();
  }

  public setCoupons(coupons: Coupon[]) {
    this.data.coupons = coupons;
    this.save();
  }



  public setSmtp(smtp: SmtpConfig) {
    this.data.smtp = smtp;
    this.save();
  }

  public setApi(api: ApiConfig) {
    this.data.api = api;
    this.save();
  }

  public setCms(cms: CmsContent) {
    this.data.cms = cms;
    this.save();
  }

  public getRules() {
    if (!this.data.rules) {
      this.data.rules = {
              noteGenerationCost: 1,
        pdfExportCost: 0,
        handwrittenNoteCost: 1,
        quizGenerationCost: 1,
        mindMapCost: 2,
        flashcardCost: 1,
        aiTeacherCost: 1,
        summaryAuditCost: 1,
        ytCredits30: 1,
        ytCredits60: 2,
        ytCredits90: 3,
        ytCredits120: 4,
        audioCredits30: 1,
        audioCredits60: 2,
        audioCredits90: 3,
        audioCredits120: 4,
        recCredits30: 1,
        recCredits60: 2,
        recCredits90: 3,
        recCredits120: 4,
        guestTrialCredits: 2
      };
    }
    return {
      ytCredits30: 1,
      ytCredits60: 2,
      ytCredits90: 3,
      ytCredits120: 4,
      audioCredits30: 1,
      audioCredits60: 2,
      audioCredits90: 3,
      audioCredits120: 4,
      recCredits30: 1,
      recCredits60: 2,
      recCredits90: 3,
      recCredits120: 4,
      guestTrialCredits: 2,
      ...this.data.rules
    };
  }

  public setRules(rules: Partial<DatabaseState['rules']>) {
    this.data.rules = {
      ...this.getRules(),
      ...rules
    };
    this.save();
  }



  public getGeminiKeys(): GeminiKeyConfig[] {
    if (!this.data.geminiKeys || this.data.geminiKeys.length === 0) {
      const primaryKey = process.env.GEMINI_API_KEY_PRIMARY || process.env.GEMINI_API_KEY || "";
      const seededKeys: GeminiKeyConfig[] = [
        {
          id: 'primary',
          name: 'Primary Gemini Key',
          key: primaryKey,
          enabled: Boolean(primaryKey),
          role: 'primary',
          backupOrder: 0,
          health: 'healthy',
          requestCount: 0,
          errorCount: 0
        }
      ];
      for (let i = 1; i <= 12; i++) {
        const envKey = process.env[`GEMINI_API_KEY_BACKUP_${i}`] || "";
        seededKeys.push({
          id: `backup-${i}`,
          name: `Backup Key ${i}`,
          key: envKey,
          enabled: Boolean(envKey),
          role: 'backup',
          backupOrder: i,
          health: 'healthy',
          requestCount: 0,
          errorCount: 0
        });
      }
      this.data.geminiKeys = seededKeys;
      this.save();
    }
    return this.data.geminiKeys;
  }

  public setGeminiKeys(keys: GeminiKeyConfig[]) {
    this.data.geminiKeys = keys;
    this.save();
  }

  // Active Jobs store
  public getActiveJobs(): ActiveJob[] {
    if (!this.data.activeJobs) {
      this.data.activeJobs = [];
      this.save();
    }
    return this.data.activeJobs;
  }

  public setActiveJobs(jobs: ActiveJob[]) {
    this.data.activeJobs = jobs;
    this.save();
  }

  // Credit Ledger store
  public getCreditLedger(): Record<string, boolean> {
    if (!this.data.creditLedger) {
      this.data.creditLedger = {};
      this.save();
      console.log("CREDIT_LEDGER_CREATED");
    }
    return this.data.creditLedger;
  }

  public setCreditLedger(ledger: Record<string, boolean>) {
    this.data.creditLedger = ledger;
    this.save();
  }

  // Quiz store
  public getQuizzes(): Quiz[] {
    if (!this.data.quizzes) {
      this.data.quizzes = [];
      this.save();
    }
    return this.data.quizzes;
  }

  public setQuizzes(quizzes: Quiz[]) {
    this.data.quizzes = quizzes;
    this.save();
  }

  // Quiz attempts store
  public getQuizAttempts(): QuizAttempt[] {
    if (!this.data.quizAttempts) {
      this.data.quizAttempts = [];
      this.save();
    }
    return this.data.quizAttempts;
  }

  public setQuizAttempts(quizAttempts: QuizAttempt[]) {
    this.data.quizAttempts = quizAttempts;
    this.save();
  }

  // Mind map store
  public getMindMaps(): MindMap[] {
    if (!this.data.mindMaps) {
      this.data.mindMaps = [];
      this.save();
    }
    return this.data.mindMaps;
  }

  public setMindMaps(mindMaps: MindMap[]) {
    this.data.mindMaps = mindMaps;
    this.save();
  }

  // Flashcard Sets store
  public getFlashcardSets(): FlashcardSet[] {
    this.reloadIfChanged();
    if (!this.data.flashcardSets) {
      this.data.flashcardSets = [];
      this.save();
    }
    return this.data.flashcardSets;
  }

  public setFlashcardSets(sets: FlashcardSet[]) {
    this.data.flashcardSets = sets;
    this.save();
  }

  // Flashcard Progress store
  public getFlashcardProgress(): FlashcardProgress[] {
    this.reloadIfChanged();
    if (!this.data.flashcardProgress) {
      this.data.flashcardProgress = [];
      this.save();
    }
    return this.data.flashcardProgress;
  }

  public setFlashcardProgress(progress: FlashcardProgress[]) {
    this.data.flashcardProgress = progress;
    this.save();
  }

  // Gamification store
  public getGamification(): Record<string, any> {
    this.reloadIfChanged();
    if (!this.data.gamification) {
      this.data.gamification = {};
      this.save();
    }
    return this.data.gamification;
  }

  public setGamification(gamification: Record<string, any>) {
    this.data.gamification = gamification;
    this.save();
  }

  // Summary Audits store
  public getSummaryAudits(): SummaryAudit[] {
    if (!this.data.summaryAudits) {
      this.data.summaryAudits = [];
      this.save();
    }
    return this.data.summaryAudits;
  }

  public setSummaryAudits(audits: SummaryAudit[]) {
    this.data.summaryAudits = audits;
    this.save();
  }

  // User XP
  public getUserXp(): UserXp[] {
    if (!this.data.userXp) {
      this.data.userXp = [];
      this.save();
    }
    return this.data.userXp;
  }

  public setUserXp(userXp: UserXp[]) {
    this.data.userXp = userXp;
    this.save();
  }

  // XP Ledger
  public getXpLedger(): XpLedger[] {
    this.reloadIfChanged();
    if (!this.data.xpLedger) {
      this.data.xpLedger = [];
      this.save();
    }
    return this.data.xpLedger;
  }

  public setXpLedger(ledger: XpLedger[]) {
    this.data.xpLedger = ledger;
    this.save();
  }

  // Weak Topics
  public getWeakTopics(): WeakTopic[] {
    this.reloadIfChanged();
    if (!this.data.weakTopics) {
      this.data.weakTopics = [];
      this.save();
    }
    return this.data.weakTopics;
  }

  public setWeakTopics(topics: WeakTopic[]) {
    this.data.weakTopics = topics;
    this.save();
  }

  // Bookmarks
  public getBookmarks(): Bookmark[] {
    if (!this.data.bookmarks) {
      this.data.bookmarks = [];
      this.save();
    }
    return this.data.bookmarks;
  }

  public setBookmarks(bookmarks: Bookmark[]) {
    this.data.bookmarks = bookmarks;
    this.save();
  }

  // Understanding Maps
  public getUnderstandingMaps(): UnderstandingMap[] {
    if (!this.data.understandingMaps) {
      this.data.understandingMaps = [];
      this.save();
    }
    return this.data.understandingMaps;
  }

  public setUnderstandingMaps(maps: UnderstandingMap[]) {
    this.data.understandingMaps = maps;
    this.save();
  }

  // Understanding Attempts
  public getUnderstandingAttempts(): UnderstandingTestAttempt[] {
    if (!this.data.understandingAttempts) {
      this.data.understandingAttempts = [];
      this.save();
    }
    return this.data.understandingAttempts;
  }

  public setUnderstandingAttempts(attempts: UnderstandingTestAttempt[]) {
    this.data.understandingAttempts = attempts;
    this.save();
  }

  // ==========================================
  // LEARN MODE 2.0 DATA STORE
  // ==========================================

  public getLearnCourses(): LearnCourse[] {
    if (!this.data.learnCourses) {
      this.data.learnCourses = [];
    }
    return this.data.learnCourses;
  }

  public setLearnCourses(courses: LearnCourse[]) {
    this.data.learnCourses = courses;
    this.save();
  }

  public getUserCourseProgress(): UserCourseProgressRecord[] {
    if (!this.data.userCourseProgress) {
      this.data.userCourseProgress = [];
      this.save();
    }
    return this.data.userCourseProgress;
  }

  public setUserCourseProgress(progressList: UserCourseProgressRecord[]) {
    this.data.userCourseProgress = progressList;
    this.save();
  }

  public getUserConceptMastery(): UserConceptMastery[] {
    if (!this.data.userConceptMastery) {
      this.data.userConceptMastery = [];
      this.save();
    }
    return this.data.userConceptMastery;
  }

  public setUserConceptMastery(masteryList: UserConceptMastery[]) {
    this.data.userConceptMastery = masteryList;
    this.save();
  }

  public getLearningPathCourses(): LearningPathCourse[] {
    if (!this.data.learningPathCourses) {
      this.data.learningPathCourses = [];
      this.save();
    }
    return this.data.learningPathCourses;
  }

  public setLearningPathCourses(courses: LearningPathCourse[]) {
    this.data.learningPathCourses = courses;
    this.save();
  }

  public getLearningPathProgress(): UserLearningProgress[] {
    if (!this.data.learningPathProgress) {
      this.data.learningPathProgress = [];
      this.save();
    }
    return this.data.learningPathProgress;
  }

  public setLearningPathProgress(progressList: UserLearningProgress[]) {
    this.data.learningPathProgress = progressList;
    this.save();
  }

  public getSessions(): Record<string, string> {
    if (!this.data.sessions) {
      this.data.sessions = {};
    }
    return this.data.sessions;
  }

  private ensureSessionStores() {
    if (!this.data.sessions) this.data.sessions = {};
    if (!this.data.sessionMeta) this.data.sessionMeta = {};
    if (!this.data.refreshTokens) this.data.refreshTokens = {};
    if (!this.data.userSessionInvalidatedAt) this.data.userSessionInvalidatedAt = {};
  }

  public isUserTokenRevoked(userId: string, issuedAtMs?: number): boolean {
    if (!userId) return false;
    this.ensureSessionStores();
    const cutoff = this.data.userSessionInvalidatedAt![userId] || 0;
    if (!cutoff) return false;
    if (typeof issuedAtMs !== 'number' || !Number.isFinite(issuedAtMs)) return false;
    return issuedAtMs < cutoff;
  }

  public validateAccessToken(token: string): string | undefined {
    if (!token) return undefined;
    const clean = token.replace(/^Bearer\s+/i, '').trim();
    if (!clean) return undefined;
    this.ensureSessionStores();

    let userId = this.data.sessions![clean];
    if (!userId) {
      try {
        if (fs.existsSync(SESSIONS_PATH)) {
          const rawSessions = JSON.parse(fs.readFileSync(SESSIONS_PATH, 'utf-8'));
          if (rawSessions && typeof rawSessions === 'object') {
            if (rawSessions.__v === 2) {
              this.data.sessions = { ...this.data.sessions, ...(rawSessions.tokens || {}) };
              this.data.sessionMeta = { ...this.data.sessionMeta, ...(rawSessions.meta || {}) };
              this.data.refreshTokens = { ...this.data.refreshTokens, ...(rawSessions.refreshTokens || {}) };
              this.data.userSessionInvalidatedAt = { ...this.data.userSessionInvalidatedAt, ...(rawSessions.revokedBefore || {}) };
            } else {
              this.data.sessions = { ...this.data.sessions, ...rawSessions };
            }
            userId = this.data.sessions![clean];
          }
        }
      } catch (e) {}
    }

    if (!userId) return undefined;

    const now = Date.now();
    let meta = this.data.sessionMeta![clean];
    if (!meta) {
      // Pre-upgrade legacy token: assign finite grace TTL so it eventually expires cleanly
      meta = {
        userId,
        issuedAt: now,
        expiresAt: now + LEGACY_SESSION_GRACE_TTL_MS,
        lastSeenAt: now
      };
      this.data.sessionMeta![clean] = meta;
    }

    const revokedBefore = this.data.userSessionInvalidatedAt![userId] || 0;
    if (meta.expiresAt <= now || (revokedBefore > 0 && meta.issuedAt < revokedBefore)) {
      this.deleteSession(clean);
      return undefined;
    }

    if (now - (meta.lastSeenAt || 0) >= SESSION_TOUCH_INTERVAL_MS) {
      meta.lastSeenAt = now;
      this.writeSessionsCacheSafely();
    }

    return userId;
  }

  public getSession(token: string): string | undefined {
    return this.validateAccessToken(token);
  }

  public getActiveSession(
    userId: string,
    excludeToken?: string
  ): { token: string; meta?: any } | null {
    if (!userId) return null;
    this.ensureSessionStores();
    this.pruneExpiredSessionsInPlace();

    const now = Date.now();
    const cleanExclude = excludeToken ? excludeToken.replace(/^Bearer\s+/i, '').trim() : undefined;
    const revokedBefore = this.data.userSessionInvalidatedAt?.[userId] || 0;

    for (const [token, uid] of Object.entries(this.data.sessions || {})) {
      if (uid === userId) {
        if (cleanExclude && token === cleanExclude) {
          continue;
        }
        if (!token || token === 'admin-id' || token.startsWith('guest-session-') || token.includes('@')) {
          continue;
        }
        const meta = this.data.sessionMeta?.[token];
        if (meta && !meta.isImpersonation) {
          const lastActivity = meta.lastSeenAt || meta.issuedAt || 0;
          const isRecentActivity = (now - lastActivity) < ACTIVE_SESSION_INACTIVITY_MS;
          if (meta.expiresAt > now && (revokedBefore === 0 || meta.issuedAt >= revokedBefore)) {
            if (isRecentActivity) {
              return { token, meta };
            }
          }
        }
      }
    }
    return null;
  }

  public hasActiveSession(userId: string, excludeToken?: string): boolean {
    return this.getActiveSession(userId, excludeToken) !== null;
  }

  public issueSessionPair(
    userId: string,
    options?: { ttlMs?: number; isImpersonation?: boolean; tokenPrefix?: string }
  ): { token: string; refreshToken: string; expiresAt: number; refreshExpiresAt: number } {
    this.ensureSessionStores();
    const prevCutoff = this.data.userSessionInvalidatedAt![userId] || 0;
    const now = Math.max(Date.now(), prevCutoff + 1);
    const ttlMs = options?.ttlMs || (options?.isImpersonation ? IMPERSONATION_TOKEN_TTL_MS : ACCESS_TOKEN_TTL_MS);
    const prefix = options?.tokenPrefix || 't-';
    const token = `${prefix}${crypto.randomBytes(24).toString('hex')}`;
    const refreshToken = `rf-${crypto.randomBytes(24).toString('hex')}`;
    const expiresAt = now + ttlMs;
    const refreshExpiresAt = now + (options?.isImpersonation ? IMPERSONATION_TOKEN_TTL_MS : REFRESH_TOKEN_TTL_MS);

    // Enforce single active session per user: clean up prior active sessions unless impersonating
    if (!options?.isImpersonation) {
      for (const [tok, uid] of Object.entries(this.data.sessions!)) {
        if (uid === userId) {
          this.deletedSessionTokens.add(tok);
          delete this.data.sessions![tok];
          delete this.data.sessionMeta![tok];
        }
      }
      for (const [rt, rec] of Object.entries(this.data.refreshTokens!)) {
        if (rec?.userId === userId) {
          this.deletedRefreshTokens.add(rt);
          delete this.data.refreshTokens![rt];
        }
      }
    }

    this.data.sessions![token] = userId;
    this.data.sessionMeta![token] = {
      userId,
      issuedAt: now,
      expiresAt,
      lastSeenAt: now,
      ...(options?.isImpersonation ? { isImpersonation: true } : {})
    };
    this.data.refreshTokens![refreshToken] = {
      userId,
      accessToken: token,
      issuedAt: now,
      expiresAt: refreshExpiresAt
    };

    this.dirtySessionUserIds.add(userId);
    this.pruneExpiredSessionsInPlace();
    this.writeLocalCacheSafely();
    this.writeSessionsCacheSafely();
    this.syncSessionsToSupabase().catch(() => {});

    return { token, refreshToken, expiresAt, refreshExpiresAt };
  }

  public refreshSessionToken(
    refreshToken: string
  ): { token: string; refreshToken: string; expiresAt: number; refreshExpiresAt: number; userId: string } | null {
    if (!refreshToken) return null;
    const cleanRt = refreshToken.replace(/^Bearer\s+/i, '').trim();
    if (!cleanRt) return null;
    this.ensureSessionStores();

    const record = this.data.refreshTokens![cleanRt];
    if (!record || !record.userId) return null;

    const now = Date.now();
    const revokedBefore = this.data.userSessionInvalidatedAt![record.userId] || 0;
    if (record.expiresAt <= now || (revokedBefore > 0 && record.issuedAt < revokedBefore)) {
      this.dirtySessionUserIds.add(record.userId);
      this.deletedRefreshTokens.add(cleanRt);
      delete this.data.refreshTokens![cleanRt];
      if (record.accessToken) {
        this.deletedSessionTokens.add(record.accessToken);
        delete this.data.sessions![record.accessToken];
        delete this.data.sessionMeta![record.accessToken];
      }
      this.writeSessionsCacheSafely();
      this.syncSessionsToSupabase().catch(() => {});
      return null;
    }

    // Rotate refresh token (one-time-use) and revoke old access token
    this.dirtySessionUserIds.add(record.userId);
    this.deletedRefreshTokens.add(cleanRt);
    delete this.data.refreshTokens![cleanRt];
    if (record.accessToken) {
      this.deletedSessionTokens.add(record.accessToken);
      delete this.data.sessions![record.accessToken];
      delete this.data.sessionMeta![record.accessToken];
    }

    const issued = this.issueSessionPair(record.userId);
    return { ...issued, userId: record.userId };
  }

  public setSession(
    token: string,
    userId: string,
    options?: { ttlMs?: number; isImpersonation?: boolean }
  ): void {
    if (!token || !userId) return;
    const clean = token.replace(/^Bearer\s+/i, '').trim();
    this.ensureSessionStores();
    const prevCutoff = this.data.userSessionInvalidatedAt![userId] || 0;
    const now = Math.max(Date.now(), prevCutoff + 1);
    const ttlMs = options?.ttlMs || (options?.isImpersonation ? IMPERSONATION_TOKEN_TTL_MS : ACCESS_TOKEN_TTL_MS);

    this.data.sessions![clean] = userId;
    this.data.sessionMeta![clean] = {
      userId,
      issuedAt: now,
      expiresAt: now + ttlMs,
      lastSeenAt: now,
      ...(options?.isImpersonation ? { isImpersonation: true } : {})
    };
    this.dirtySessionUserIds.add(userId);
    this.pruneExpiredSessionsInPlace();
    this.writeLocalCacheSafely();
    this.writeSessionsCacheSafely();
    this.syncSessionsToSupabase().catch(() => {});
  }

  public deleteSession(token: string, refreshToken?: string): void {
    this.ensureSessionStores();
    let changed = false;
    if (token) {
      const clean = token.replace(/^Bearer\s+/i, '').trim();
      const uid = this.data.sessions![clean] || this.data.sessionMeta![clean]?.userId;
      if (uid) this.dirtySessionUserIds.add(uid);
      if (this.data.sessions![clean]) {
        this.deletedSessionTokens.add(clean);
        delete this.data.sessions![clean];
        changed = true;
      }
      if (this.data.sessionMeta![clean]) {
        this.deletedSessionTokens.add(clean);
        delete this.data.sessionMeta![clean];
        changed = true;
      }
      for (const [rt, rec] of Object.entries(this.data.refreshTokens!)) {
        if (rec?.accessToken === clean) {
          if (rec.userId) this.dirtySessionUserIds.add(rec.userId);
          this.deletedRefreshTokens.add(rt);
          delete this.data.refreshTokens![rt];
          changed = true;
        }
      }
    }
    if (refreshToken) {
      const cleanRt = refreshToken.replace(/^Bearer\s+/i, '').trim();
      if (this.data.refreshTokens![cleanRt]) {
        if (this.data.refreshTokens![cleanRt].userId) {
          this.dirtySessionUserIds.add(this.data.refreshTokens![cleanRt].userId);
        }
        this.deletedRefreshTokens.add(cleanRt);
        delete this.data.refreshTokens![cleanRt];
        changed = true;
      }
    }
    if (changed) {
      this.writeLocalCacheSafely();
      this.writeSessionsCacheSafely();
      this.syncSessionsToSupabase().catch(() => {});
    }
  }

  public revokeUserSessions(userId: string): number {
    if (!userId) return 0;
    this.ensureSessionStores();
    const prevCutoff = this.data.userSessionInvalidatedAt![userId] || 0;
    const now = Math.max(Date.now(), prevCutoff + 1);
    this.data.userSessionInvalidatedAt![userId] = now;
    this.dirtySessionUserIds.add(userId);
    let count = 0;

    for (const [tok, uid] of Object.entries(this.data.sessions!)) {
      if (uid === userId) {
        this.deletedSessionTokens.add(tok);
        delete this.data.sessions![tok];
        delete this.data.sessionMeta![tok];
        count++;
      }
    }
    for (const [rt, rec] of Object.entries(this.data.refreshTokens!)) {
      if (rec?.userId === userId) {
        this.deletedRefreshTokens.add(rt);
        delete this.data.refreshTokens![rt];
        count++;
      }
    }

    this.writeLocalCacheSafely();
    this.writeSessionsCacheSafely();
    this.syncSessionsToSupabase().catch(() => {});
    return count;
  }

  public getDailyCheckins(): any[] {
    this.reloadIfChanged();
    if (!this.data.dailyCheckins) {
      this.data.dailyCheckins = [];
    }
    return this.data.dailyCheckins;
  }

  public setDailyCheckins(checkins: any[]): void {
    this.data.dailyCheckins = checkins;
    this.save();
  }

  public getStreakRestores(): any[] {
    this.reloadIfChanged();
    if (!this.data.streakRestores) {
      this.data.streakRestores = [];
    }
    return this.data.streakRestores;
  }

  public setStreakRestores(restores: any[]): void {
    this.data.streakRestores = restores;
    this.save();
  }

  public getFolders(): any[] {
    this.reloadIfChanged();
    if (!this.data.folders) {
      this.data.folders = [];
    }
    return this.data.folders;
  }

  public setFolders(folders: any[]): void {
    this.data.folders = folders;
    this.save();
  }

  public getFolderItems(): any[] {
    this.reloadIfChanged();
    if (!this.data.folderItems) {
      this.data.folderItems = [];
    }
    return this.data.folderItems;
  }

  public setFolderItems(items: any[]): void {
    this.data.folderItems = items;
    this.save();
  }

  public getMasterQuizRooms(): PersistentMasterQuizRoomRecord[] {
    this.reloadIfChanged();
    if (!this.data.masterQuizRooms) {
      this.data.masterQuizRooms = [];
    }
    return this.data.masterQuizRooms;
  }

  public setMasterQuizRooms(rooms: PersistentMasterQuizRoomRecord[]): void {
    this.data.masterQuizRooms = rooms;
    this.save();
  }

  public saveMasterQuizRoom(room: PersistentMasterQuizRoomRecord): void {
    this.reloadIfChanged();
    if (!this.data.masterQuizRooms) {
      this.data.masterQuizRooms = [];
    }
    const idx = this.data.masterQuizRooms.findIndex(r => r.roomCode === room.roomCode || r.id === room.id);
    if (idx >= 0) {
      this.data.masterQuizRooms[idx] = { ...this.data.masterQuizRooms[idx], ...room };
    } else {
      this.data.masterQuizRooms.push(room);
    }
    distributedStore.hset('elx:mq:rooms', room.roomCode || room.id, JSON.stringify(room)).catch(() => {});
    this.save();
  }

  public getMasterQuizParticipants(): PersistentMasterQuizParticipantRecord[] {
    this.reloadIfChanged();
    if (!this.data.masterQuizParticipants) {
      this.data.masterQuizParticipants = [];
    }
    return this.data.masterQuizParticipants;
  }

  public setMasterQuizParticipants(parts: PersistentMasterQuizParticipantRecord[]): void {
    this.data.masterQuizParticipants = parts;
    this.save();
  }

  public saveMasterQuizParticipant(participant: PersistentMasterQuizParticipantRecord): void {
    this.reloadIfChanged();
    if (!this.data.masterQuizParticipants) {
      this.data.masterQuizParticipants = [];
    }
    const idx = this.data.masterQuizParticipants.findIndex(
      p => (p.roomCode === participant.roomCode || p.id === participant.id) && p.userId === participant.userId
    );
    if (idx >= 0) {
      this.data.masterQuizParticipants[idx] = { ...this.data.masterQuizParticipants[idx], ...participant };
    } else {
      this.data.masterQuizParticipants.push(participant);
    }
    distributedStore.hset('elx:mq:participants', `${participant.roomCode}:${participant.userId}`, JSON.stringify(participant)).catch(() => {});
    this.save();
  }

  public getMasterQuizQuestionSets(): PersistentMasterQuizQuestionSetRecord[] {
    this.reloadIfChanged();
    if (!this.data.masterQuizQuestionSets) {
      this.data.masterQuizQuestionSets = [];
    }
    return this.data.masterQuizQuestionSets;
  }

  public saveMasterQuizQuestionSet(setRecord: PersistentMasterQuizQuestionSetRecord): void {
    this.reloadIfChanged();
    if (!this.data.masterQuizQuestionSets) {
      this.data.masterQuizQuestionSets = [];
    }
    const idx = this.data.masterQuizQuestionSets.findIndex(
      s => s.id === setRecord.id || (Boolean(setRecord.roomCode) && s.roomCode === setRecord.roomCode)
    );
    if (idx >= 0) {
      this.data.masterQuizQuestionSets[idx] = { ...this.data.masterQuizQuestionSets[idx], ...setRecord };
    } else {
      this.data.masterQuizQuestionSets.push(setRecord);
    }
    distributedStore.hset('elx:mq:qsets', setRecord.roomCode || setRecord.id, JSON.stringify(setRecord)).catch(() => {});
    this.save();
  }

  public cleanExpiredQuestionSets(nowIso: string): number {
    this.reloadIfChanged();
    if (!this.data.masterQuizQuestionSets) {
      this.data.masterQuizQuestionSets = [];
      return 0;
    }
    const initialLen = this.data.masterQuizQuestionSets.length;
    this.data.masterQuizQuestionSets = this.data.masterQuizQuestionSets.filter(s => s.expiresAt > nowIso);
    const deletedCount = initialLen - this.data.masterQuizQuestionSets.length;
    if (deletedCount > 0) {
      this.save();
    }
    return deletedCount;
  }

  // Database Transaction Management with Snapshot rollback
  private snapshot: string | null = null;
  private pendingPaymentTxns = new Map<string, {
    txnId: string;
    userId: string;
    planId?: string;
    couponCode?: string;
    instituteId?: string;
    amountInr?: number;
    amountInPaise: number;
    purpose: 'plan_upgrade' | 'institute_topup';
    env: 'sandbox' | 'production';
    merchantId: string;
    saltKey: string;
    saltIndex: string;
    createdAt: number;
  }>();
  private processedPaymentTxnIds = new Set<string>();

  public registerPendingPaymentTxn(txn: {
    txnId: string;
    userId: string;
    planId?: string;
    couponCode?: string;
    instituteId?: string;
    amountInr?: number;
    amountInPaise: number;
    purpose: 'plan_upgrade' | 'institute_topup';
    env: 'sandbox' | 'production';
    merchantId: string;
    saltKey: string;
    saltIndex: string;
  }) {
    const cutoff = Date.now() - 2 * 60 * 60 * 1000;
    for (const [k, v] of this.pendingPaymentTxns.entries()) {
      if (v.createdAt < cutoff) this.pendingPaymentTxns.delete(k);
    }
    const record = { ...txn, createdAt: Date.now() };
    this.pendingPaymentTxns.set(txn.txnId, record);
    distributedStore.set(`elx:pay:pending:${txn.txnId}`, JSON.stringify(record), 2 * 60 * 60 * 1000).catch(() => {});
  }

  public isPaymentTxnProcessed(txnId: string): boolean {
    return Boolean(txnId && this.processedPaymentTxnIds.has(txnId));
  }

  public peekPendingPaymentTxn(txnId: string) {
    if (!txnId || this.processedPaymentTxnIds.has(txnId)) return null;
    const entry = this.pendingPaymentTxns.get(txnId);
    if (!entry) return null;
    if (Date.now() - entry.createdAt > 2 * 60 * 60 * 1000) {
      this.pendingPaymentTxns.delete(txnId);
      return null;
    }
    return entry;
  }

  public consumePendingPaymentTxn(txnId: string) {
    const entry = this.peekPendingPaymentTxn(txnId);
    if (!entry) return null;
    this.pendingPaymentTxns.delete(txnId);
    this.processedPaymentTxnIds.add(txnId);
    distributedStore.del(`elx:pay:pending:${txnId}`).catch(() => {});
    distributedStore.set(`elx:pay:processed:${txnId}`, '1', 7 * 24 * 60 * 60 * 1000).catch(() => {});
    if (this.processedPaymentTxnIds.size > 5000) {
      const oldest = this.processedPaymentTxnIds.values().next().value;
      if (oldest) this.processedPaymentTxnIds.delete(oldest);
    }
    return entry;
  }

  public beginTransaction() {
    console.log("DB_TRANSACTION_STARTED");
    this.snapshot = JSON.stringify(this.data);
  }

  public commitTransaction() {
    console.log("DB_TRANSACTION_COMMITTED");
    this.save();
    this.snapshot = null;
  }

  public rollbackTransaction() {
    console.log("DB_TRANSACTION_ROLLBACK");
    if (this.snapshot !== null) {
      this.data = JSON.parse(this.snapshot);
      this.save();
      this.snapshot = null;
    }
  }

  /**
   * Immediately flushes pending database state to Supabase with bounded retry backoff.
   * Used on critical security/persistence boundaries (registration, credits, logout/revocation, shutdown).
   */
  public async flushCriticalSync(maxRetries = 2): Promise<boolean> {
    if (!USE_SUPABASE) return true;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        await this.flushSupabaseSync(false);
        await this.syncSessionsToSupabase(true);
        return true;
      } catch (err: any) {
        if (attempt >= maxRetries) {
          console.error("[ServerStore] Critical Supabase flush failed after retries:", err?.message || err);
          return false;
        }
        await new Promise((r) => setTimeout(r, 150 * Math.pow(2, attempt)));
      }
    }
    return false;
  }
}

export const serverDb = new ServerStore();

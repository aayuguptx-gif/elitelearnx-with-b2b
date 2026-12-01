import type { Express } from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { serverDb } from "../../serverDb";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { toUuid } from "../../utils/uuid";
import type { User } from "../../types";

export interface GamificationRouteDependencies {
  useSupabase: boolean;
  generateId: () => string;
  resolveUserIdFromToken: (token: string | undefined) => Promise<string | null>;
  getAuthUserId: (req: any) => Promise<string | null>;
  calculateDateDiffDays: (date1Str: string, date2Str: string) => number;
  getValidatedEffectiveDate: (req?: any) => string;
  getUserGamification: (userId: string) => any;
  syncUserGamificationFromSupabase: (userId: string) => Promise<void>;
  saveUserGamification: (userId: string, stats: any) => Promise<void>;
  enrichUser: (user: User) => Promise<User>;
  isAdmin: (email: string | undefined, userObj?: any) => boolean;
  getSupabaseCredits: (userId: string, creditsRemaining: number, tier?: string) => Promise<{ creditsUsed: number; totalGranted: number }>;
}

export function registerGamificationRoutes(app: Express, deps: GamificationRouteDependencies) {
  const {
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
  } = deps;

app.post("/api/gamification/preferences", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const { preferences } = req.body;
  const gam = getUserGamification(userId);
  gam.notificationPreferences = { ...gam.notificationPreferences, ...preferences };
  saveUserGamification(userId, gam);
  res.json({ success: true, preferences: gam.notificationPreferences });
});

app.post("/api/gamification/notifications/read", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const { notificationId } = req.body;
  const gam = getUserGamification(userId);
  if (gam.notifications) {
    gam.notifications.forEach((n: any) => {
      if (n.id === notificationId || !notificationId) {
        n.isRead = true;
      }
    });
  }
  saveUserGamification(userId, gam);
  res.json({ success: true });
});

let bestStreakCache: {
  todayStr: string;
  expiresAt: number;
  value: {
    hasBestStreak: boolean;
    displayName?: string;
    streak?: number;
    totalXp?: number;
    tieCount?: number;
    lastActive?: string;
    message?: string;
  };
} | null = null;
let bestStreakInFlight: Promise<any> | null = null;

async function getAuthoritativeBestStreak(todayStr: string): Promise<{
  hasBestStreak: boolean;
  displayName?: string;
  streak?: number;
  totalXp?: number;
  tieCount?: number;
  lastActive?: string;
  message?: string;
}> {
  if (bestStreakCache && bestStreakCache.todayStr === todayStr && bestStreakCache.expiresAt > Date.now()) {
    return bestStreakCache.value;
  }
  if (bestStreakInFlight) {
    return bestStreakInFlight;
  }
  bestStreakInFlight = (async () => {
    try {
      return await computeAuthoritativeBestStreak(todayStr);
    } finally {
      bestStreakInFlight = null;
    }
  })();
  return bestStreakInFlight;
}

async function computeAuthoritativeBestStreak(todayStr: string): Promise<{
  hasBestStreak: boolean;
  displayName?: string;
  streak?: number;
  totalXp?: number;
  tieCount?: number;
  lastActive?: string;
  message?: string;
}> {

  interface Candidate {
    userId: string;
    displayName: string;
    streak: number;
    totalXp: number;
    lastActive: string;
    isStreakBroken: boolean;
    createdAt?: string;
  }

  const candidateMap = new Map<string, Candidate>();

  const localUsers = serverDb.getUsers();
  const gamMap = serverDb.getGamification();

  for (const u of localUsers) {
    if (!u.id || u.role === 'admin') continue;
    const gam = gamMap[u.id] || {};
    const streak = gam.currentStreak !== undefined ? gam.currentStreak : (u.currentStreak || u.streak || 0);
    const lastActive = (gam.lastActive || u.lastActive || "").split("T")[0];
    const isBroken = gam.isStreakBroken === true;
    const totalXp = gam.totalXp || gam.xp || u.totalXp || u.xp || 0;

    let cleanName = (u.name || "").trim();
    if (!cleanName || cleanName.includes("@")) {
      cleanName = "Student " + (u.id.substring(0, 5));
    }

    candidateMap.set(u.id, {
      userId: u.id,
      displayName: cleanName,
      streak,
      totalXp,
      lastActive,
      isStreakBroken: isBroken,
      createdAt: u.createdAt || ""
    });
  }

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: xpRows } = await client
        .from("user_xp")
        .select("user_id, streak, total_xp, last_active_date")
        .gt("streak", 0)
        .order("streak", { ascending: false })
        .order("total_xp", { ascending: false })
        .limit(25);
      
      const topUserIds = (xpRows || []).map((r: any) => r.user_id).filter(Boolean);
      const { data: userRows } = topUserIds.length > 0
        ? await client
            .from("users")
            .select("id, name, created_at, role_type")
            .in("id", topUserIds)
        : { data: [] as any[] };

      const userLookup = new Map<string, any>();
      if (userRows) {
        for (const ur of userRows) {
          if (ur.role_type !== 'admin' && ur.role_type !== 'super_admin') {
            userLookup.set(ur.id, ur);
          }
        }
      }

      if (xpRows) {
        for (const row of xpRows) {
          const userMeta = userLookup.get(row.user_id);
          if (!userMeta) continue;

          let cleanName = (userMeta.name || "").trim();
          if (!cleanName || cleanName.includes("@")) {
            cleanName = "Student " + String(row.user_id).substring(0, 5);
          }

          const existing = candidateMap.get(row.user_id);
          const streak = Math.max(existing?.streak || 0, row.streak || 0);
          const totalXp = Math.max(existing?.totalXp || 0, row.total_xp || 0);
          const lastActive = row.last_active_date ? String(row.last_active_date).split("T")[0] : (existing?.lastActive || "");
          const isBroken = row.is_streak_broken !== undefined ? row.is_streak_broken : (existing?.isStreakBroken || false);

          candidateMap.set(row.user_id, {
            userId: row.user_id,
            displayName: cleanName,
            streak,
            totalXp,
            lastActive,
            isStreakBroken: isBroken,
            createdAt: userMeta.created_at || existing?.createdAt || ""
          });
        }
      }
    } catch (err) {}
  }

  const eligible: Candidate[] = [];
  for (const c of candidateMap.values()) {
    if (c.streak > 0 && !c.isStreakBroken && c.lastActive) {
      const diff = calculateDateDiffDays(c.lastActive, todayStr);
      if (diff >= 0 && diff <= 1) {
        eligible.push(c);
      }
    }
  }

  if (eligible.length === 0) {
    const emptyRes = {
      hasBestStreak: false,
      message: "No active streaks yet"
    };
    bestStreakCache = { todayStr, expiresAt: Date.now() + 30_000, value: emptyRes };
    return emptyRes;
  }

  eligible.sort((a, b) => {
    if (b.streak !== a.streak) {
      return b.streak - a.streak;
    }
    if (b.totalXp !== a.totalXp) {
      return b.totalXp - a.totalXp;
    }
    if (a.createdAt && b.createdAt && a.createdAt !== b.createdAt) {
      return a.createdAt.localeCompare(b.createdAt);
    }
    return a.userId.localeCompare(b.userId);
  });

  const best = eligible[0];
  const tieCount = eligible.filter(c => c.streak === best.streak).length;

  const result = {
    hasBestStreak: true,
    displayName: best.displayName,
    streak: best.streak,
    totalXp: best.totalXp,
    tieCount,
    lastActive: best.lastActive
  };
  bestStreakCache = { todayStr, expiresAt: Date.now() + 30_000, value: result };
  return result;
}

async function acquireInterProcessLock(resourceId: string, timeoutMs = 8000): Promise<() => void> {
  if (process.env.DISABLE_LOCAL_DISK_DB === 'true') {
    return () => {};
  }
  const safeId = crypto.createHash('sha256').update(resourceId).digest('hex').substring(0, 24);
  const lockDir = path.join(process.cwd(), 'data', 'locks', `lock_${safeId}`);
  try {
    fs.mkdirSync(path.dirname(lockDir), { recursive: true });
  } catch (e) {}

  const start = Date.now();
  while (true) {
    try {
      fs.mkdirSync(lockDir);
      return () => {
        try { fs.rmdirSync(lockDir); } catch (e) {}
      };
    } catch (err: any) {
      if (err.code === 'EEXIST') {
        try {
          const stats = fs.statSync(lockDir);
          if (Date.now() - stats.mtimeMs > timeoutMs) {
            try { fs.rmdirSync(lockDir); } catch (e) {}
            continue;
          }
        } catch (e) {}
        if (Date.now() - start > timeoutMs) {
          console.warn(`[IPC_LOCK_TIMEOUT] Exceeded ${timeoutMs}ms waiting for lock ${safeId}, breaking lock`);
          try { fs.rmdirSync(lockDir); } catch (e) {}
          continue;
        }
        await new Promise(r => setTimeout(r, 25));
      } else {
        return () => {};
      }
    }
  }
}

const userStreakLocks = new Map<string, Promise<any>>();
async function withUserStreakLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const currentLock = userStreakLocks.get(userId) || Promise.resolve();
  let release: () => void;
  const nextLock = new Promise<void>((resolve) => { release = resolve; });
  userStreakLocks.set(userId, currentLock.then(() => nextLock));
  try {
    await currentLock;
    const releaseIpc = await acquireInterProcessLock(userId);
    try {
      if (process.env.DISABLE_LOCAL_DISK_DB !== 'true') {
        serverDb.reloadIfChanged();
      }
      return await fn();
    } finally {
      releaseIpc();
    }
  } finally {
    release!();
    if (userStreakLocks.get(userId) === nextLock) {
      userStreakLocks.delete(userId);
    }
  }
}

async function checkAndUpdateLoginStreak(userId: string, req?: any): Promise<any> {
  const gam = getUserGamification(userId);
  const todayStr = getValidatedEffectiveDate(req);
  const currentMonthKey = todayStr.substring(0, 7);

  const prevStreak = gam.currentStreak;
  const prevLongest = gam.longestStreak;
  const prevBroken = gam.isStreakBroken;
  const prevBrokenCount = gam.brokenStreakCount;
  const prevMonthKey = gam.restoreMonthKey;
  const prevRestores = gam.restoresUsedThisMonth;

  if (gam.restoreMonthKey !== currentMonthKey) {
    gam.restoreMonthKey = currentMonthKey;
    gam.restoresUsedThisMonth = 0;
  }

  const lastActiveStr = (gam.lastActive || "").split("T")[0];
  if (!lastActiveStr) {
    // Unstarted account: streak remains 0 until first qualifying learning activity
    gam.currentStreak = 0;
    gam.longestStreak = gam.longestStreak || 0;
    gam.isStreakBroken = false;
  } else {
    const diffDays = calculateDateDiffDays(lastActiveStr, todayStr);
    if (diffDays === 0) {
      // Same day activity: maintain current streak
      gam.currentStreak = Math.max(gam.currentStreak || 1, 1);
      gam.isStreakBroken = false;
    } else if (diffDays === 1) {
      // Consecutive next day
      gam.currentStreak = Math.max(gam.currentStreak || 1, 1);
      gam.isStreakBroken = false;
    } else if (diffDays > 1) {
      // Inactive for 2 or more days: mark streak broken
      if (!gam.isStreakBroken) {
        gam.brokenStreakCount = gam.currentStreak || 1;
        gam.isStreakBroken = true;
      }
      gam.currentStreak = 0;
    }
  }

  const changed =
    prevStreak !== gam.currentStreak ||
    prevLongest !== gam.longestStreak ||
    prevBroken !== gam.isStreakBroken ||
    prevBrokenCount !== gam.brokenStreakCount ||
    prevMonthKey !== gam.restoreMonthKey ||
    prevRestores !== gam.restoresUsedThisMonth;

  if (changed) {
    await saveUserGamification(userId, gam);
  }
  return gam;
}

app.get("/api/gamification/status", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1] || "";
  const userId = await resolveUserIdFromToken(token);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  return await withUserStreakLock(userId, async () => {
    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      await syncUserGamificationFromSupabase(userId);
    }
    const gam = await checkAndUpdateLoginStreak(userId, req);
    const calculatedStreak = gam.lastActive ? (gam.currentStreak || 0) : 0;

    const todayStr = getValidatedEffectiveDate(req);

    const localCheckins = serverDb.getDailyCheckins();
    let hasCheckedInToday = localCheckins.some(c => c.userId === userId && c.checkinDate === todayStr) || (gam.lastCheckinDate === todayStr);

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const client = supabaseAdmin || supabase;
        const userUuid = toUuid(userId);
        const { data: dbCheckin } = await client
          .from("daily_checkins")
          .select("id")
          .eq("user_id", userUuid)
          .eq("checkin_date", todayStr)
          .maybeSingle();
        if (dbCheckin) {
          hasCheckedInToday = true;
          gam.lastCheckinDate = todayStr;
        }
      } catch (e) {}
    }

    const bestStreak = await getAuthoritativeBestStreak(todayStr);

    return res.json({
      success: true,
      gamification: {
        xp: gam.xp || gam.totalXp || 0,
        totalXp: gam.totalXp || gam.xp || 0,
        todayXp: gam.todayXp || 0,
        weeklyXp: gam.weeklyXp || 0,
        level: gam.level || 1,
        currentStreak: calculatedStreak,
        streak: calculatedStreak,
        longestStreak: Math.max(gam.longestStreak || 0, calculatedStreak),
        lastActive: gam.lastActive || "",
        isStreakBroken: gam.isStreakBroken || false,
        brokenStreakCount: gam.brokenStreakCount || 0,
        restoresUsedThisMonth: gam.restoresUsedThisMonth || 0,
        restoresRemaining: Math.max(0, 2 - (gam.restoresUsedThisMonth || 0)),
        hasCheckedInToday,
        lastCheckinDate: gam.lastCheckinDate || null,
        globalBestStreak: bestStreak,
        weeklyDaysActive: Array.isArray(gam.weeklyDaysActive) ? gam.weeklyDaysActive : [],
        badges: gam.badges || [],
        creditRewards: gam.creditRewards || [],
        achievementHistory: gam.achievementHistory || []
      }
    });
  });
});

app.get("/api/gamification/best-streak", async (req, res) => {
  const todayStr = getValidatedEffectiveDate(req);
  const bestStreak = await getAuthoritativeBestStreak(todayStr);
  res.json({
    success: true,
    bestStreak
  });
});

app.post("/api/gamification/restore-streak", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1] || "";
  const userId = await resolveUserIdFromToken(token);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  return await withUserStreakLock(userId, async () => {
    const now = new Date();
    const todayStr = getValidatedEffectiveDate(req);
    const currentMonthKey = todayStr.substring(0, 7);
    const userUuid = toUuid(userId);
    const gam = await checkAndUpdateLoginStreak(userId, req);

    // 1. Verify broken streak status BEFORE performing any restore RPC or updates
    if (!gam.isStreakBroken) {
      return res.status(400).json({ error: "No broken streak to restore." });
    }

    // 2. Month rollover check
    if (gam.restoreMonthKey !== currentMonthKey) {
      gam.restoreMonthKey = currentMonthKey;
      gam.restoresUsedThisMonth = 0;
    }

    // 3. Check monthly limit BEFORE RPC calls
    if ((gam.restoresUsedThisMonth || 0) >= 2) {
      return res.status(400).json({ error: "Monthly limit reached (maximum 2 restores per calendar month)." });
    }

    const idempotencyKey = String(
      req.headers['idempotency-key'] || 
      req.body?.idempotencyKey || 
      (req.body?.incidentId ? `restore_${userId}_${currentMonthKey}_${req.body.incidentId}` : `restore_${userId}_${todayStr}_default`)
    ).trim();

    // 4. Idempotency check
    const localRestores = serverDb.getStreakRestores();
    const existingRestore = localRestores.find(r => r.userId === userId && r.idempotencyKey === idempotencyKey);
    if (existingRestore) {
      return res.json({
        success: true,
        message: "Streak already restored with this request.",
        currentStreak: gam.currentStreak,
        restoresUsedThisMonth: gam.restoresUsedThisMonth,
        restoresRemaining: Math.max(0, 2 - (gam.restoresUsedThisMonth || 0))
      });
    }

    // 5. Atomic RPC execution for Supabase
    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const client = supabaseAdmin || supabase;
        const { data, error: rpcErr } = await client.rpc('fn_atomic_restore_streak', {
          p_user_id: userUuid,
          p_month_key: currentMonthKey,
          p_idempotency_key: idempotencyKey
        });
        if (rpcErr || (data && !data[0]?.success)) {
          return res.status(400).json({ error: "Restore failed: " + (data?.[0]?.message || rpcErr?.message || "Limit reached") });
        }
      } catch (e: any) {
        console.error("[restore-streak] RPC error:", e);
        return res.status(500).json({ error: "Restore failed" });
      }
    }

    const restoredStreakValue = gam.brokenStreakCount || (gam.currentStreak + 1);
    localRestores.push({
      id: "rst-" + generateId(),
      userId,
      monthKey: currentMonthKey,
      restoredStreak: restoredStreakValue,
      idempotencyKey,
      createdAt: now.toISOString()
    });
    serverDb.setStreakRestores(localRestores);

    gam.currentStreak = restoredStreakValue;
    if (gam.currentStreak > (gam.longestStreak || 0)) {
      gam.longestStreak = gam.currentStreak;
    }
    gam.isStreakBroken = false;
    gam.restoresUsedThisMonth = (gam.restoresUsedThisMonth || 0) + 1;
    await saveUserGamification(userId, gam);

    return res.json({
      success: true,
      message: "Streak successfully restored!",
      currentStreak: gam.currentStreak,
      restoresUsedThisMonth: gam.restoresUsedThisMonth,
      restoresRemaining: Math.max(0, 2 - gam.restoresUsedThisMonth)
    });
  });
});

app.post("/api/gamification/daily-checkin", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1] || "";
  const userId = await resolveUserIdFromToken(token);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  return await withUserStreakLock(userId, async () => {
    const rawClientDate = String(
      req.headers['x-client-date'] || 
      req.query?.clientDate || 
      req.body?.clientDate || ''
    ).trim();
    if (rawClientDate) {
      const serverTodayStr = new Date().toISOString().split("T")[0];
      const clientDate = rawClientDate.split("T")[0];
      const diffDays = calculateDateDiffDays(serverTodayStr, clientDate);
      if (Math.abs(diffDays) > 1) {
        return res.status(400).json({ error: "Invalid client date: date is outside allowed range (±1 day)." });
      }
    }

    const now = new Date();
    const todayStr = getValidatedEffectiveDate(req);
    const idempotencyKey = String(req.headers['idempotency-key'] || req.body?.idempotencyKey || `checkin_${userId}_${todayStr}`).trim();

    // 1. Check local DB for existing check-in today
    const localCheckins = serverDb.getDailyCheckins();
    const alreadyCheckedInLocal = localCheckins.some(c => c.userId === userId && c.checkinDate === todayStr);

    const gam = getUserGamification(userId);
    if (alreadyCheckedInLocal || gam.lastCheckinDate === todayStr) {
      return res.status(400).json({
        error: "Already checked in today",
        alreadyCheckedIn: true,
        hasCheckedInToday: true
      });
    }

    // 2. If Supabase is active, check daily_checkins table
    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const client = supabaseAdmin || supabase;
        const userUuid = toUuid(userId);
        const { data: existingDbCheckin } = await client
          .from("daily_checkins")
          .select("id")
          .eq("user_id", userUuid)
          .eq("checkin_date", todayStr)
          .maybeSingle();

        if (existingDbCheckin) {
          return res.status(400).json({
            error: "Already checked in today",
            alreadyCheckedIn: true,
            hasCheckedInToday: true
          });
        }
      } catch (e: any) {
        console.warn("[daily-checkin] Supabase check query warning:", e);
      }
    }

  // Record in serverDb
  localCheckins.push({
    id: "chk-" + generateId(),
    userId,
    checkinDate: todayStr,
    xpAwarded: 10,
    idempotencyKey,
    createdAt: now.toISOString()
  });
  serverDb.setDailyCheckins(localCheckins);

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const userUuid = toUuid(userId);
      const { error: insertErr } = await client.from("daily_checkins").insert({
        user_id: userUuid,
        checkin_date: todayStr,
        xp_awarded: 10,
        idempotency_key: idempotencyKey
      });
      if (insertErr && (insertErr.code === "23505" || insertErr.message?.includes("unique") || insertErr.message?.includes("uq_daily_checkin_user_date"))) {
        return res.status(400).json({ error: "Already checked in today", alreadyCheckedIn: true, hasCheckedInToday: true });
      }
    } catch (e: any) {
      if (String(e?.message || e).includes("23505") || String(e?.message || e).includes("unique")) {
        return res.status(400).json({ error: "Already checked in today", alreadyCheckedIn: true, hasCheckedInToday: true });
      }
    }
  }

  // Award study checkin XP (+10 XP) - Streak is NOT incremented twice
  gam.lastCheckinDate = todayStr;
  gam.todayXp = (gam.todayXp || 0) + 10;
  gam.weeklyXp = (gam.weeklyXp || 0) + 10;
  gam.xp = (gam.xp || 0) + 10;
  gam.totalXp = (gam.totalXp || 0) + 10;
  await saveUserGamification(userId, gam);

  // Record into XP Ledger atomically
  const ledger = serverDb.getXpLedger();
  const existingLedger = ledger.find(l => l.userId === userId && (l.idempotencyKey === idempotencyKey || (l.sourceType === "daily_checkin" && l.createdAt?.startsWith(todayStr))));
  if (!existingLedger) {
    ledger.push({
      id: "xp-" + generateId(),
      userId,
      amount: 10,
      reason: "Daily Study Check-in: " + todayStr,
      sourceType: "daily_checkin",
      sourceId: idempotencyKey,
      idempotencyKey,
      createdAt: now.toISOString()
    });
    serverDb.setXpLedger(ledger);

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const client = supabaseAdmin || supabase;
        const ledgerPayload: any = {
          user_id: toUuid(userId),
          amount: 10,
          reason: "Daily Study Check-in: " + todayStr,
          source_type: "daily_checkin",
          created_at: now.toISOString()
        };
        const { error: ledgerErr } = await client.from("xp_ledger").insert({
          ...ledgerPayload,
          idempotency_key: idempotencyKey
        });
        if (ledgerErr && (ledgerErr.message?.includes("column") || ledgerErr.code === "PGRST204" || ledgerErr.code === "42703")) {
          await client.from("xp_ledger").insert(ledgerPayload);
        }
      } catch (e) {}
    }
  }

  let updatedUser: any = null;
  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbUser } = await client.from("users").select("*").eq("id", userId).maybeSingle();
      if (dbUser) {
        const creditsRemaining = dbUser.credits_remaining ?? 0;
        const { creditsUsed, totalGranted } = await getSupabaseCredits(userId, creditsRemaining, dbUser.tier);
        const userObj: User = {
          id: dbUser.id,
          name: dbUser.name || "",
          email: dbUser.email,
          role: isAdmin(dbUser.email) ? "admin" : "user",
          plan: (dbUser.tier || "Free") as any,
          createdAt: dbUser.created_at || new Date().toISOString(),
          creditsRemaining,
          signupBonusGranted: true,
          creditsUsed,
          totalGranted
        };
        updatedUser = await enrichUser(userObj);
      }
    } catch (err) {}
  }
  if (!updatedUser) {
    const localU = serverDb.getUsers().find(u => u.id === userId);
    if (localU) {
      updatedUser = await enrichUser(localU);
    }
  }

    return res.json({
      success: true,
      message: "✓ Daily check-in complete! +10 XP awarded.",
      xpAwarded: 10,
      hasCheckedInToday: true,
      currentStreak: gam.currentStreak || 1,
      longestStreak: gam.longestStreak || 1,
      totalXp: gam.totalXp || gam.xp || 0,
      user: updatedUser,
      updatedUser: updatedUser
    });
  });
});
}

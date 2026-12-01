import crypto from "crypto";
import { serverDb } from "../../serverDb";
import { instituteStore } from "../../institute/instituteStore";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { toUuid } from "../../utils/uuid";
import { sanitizeUserForClient } from "../../utils/userSerializer";
import { generateId, getGuestCredits, setGuestCredits } from "./coreHelpers";
import type { User } from "../../types";

export interface GamificationCoreDeps {
  useSupabase: boolean;
  ensureUserInSupabase: (client: any, rawUserId: string, email?: string, name?: string) => Promise<string>;
}

export function createGamificationCore(deps: GamificationCoreDeps) {
  const { useSupabase: USE_SUPABASE, ensureUserInSupabase } = deps;

function getXpForLevel(lvl: number): number {
  if (lvl <= 1) return 0;
  if (lvl === 2) return 500;
  if (lvl === 3) return 1200;
  if (lvl === 4) return 2200;
  return 2200 + (lvl - 4) * 1300;
}

function getWeekNumber(d: Date): number {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return weekNo;
}

function calculateDateDiffDays(dStr1: string, dStr2: string): number {
  if (!dStr1 || !dStr2) return -1;
  const s1 = dStr1.split("T")[0];
  const s2 = dStr2.split("T")[0];
  const t1 = Date.parse(s1 + "T00:00:00Z");
  const t2 = Date.parse(s2 + "T00:00:00Z");
  if (isNaN(t1) || isNaN(t2)) return -1;
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

function getValidatedEffectiveDate(req?: any): string {
  const now = new Date();
  const serverTodayStr = now.toISOString().split("T")[0];

  if (!req) return serverTodayStr;

  // 1. Check for valid IANA timezone header or query/body
  const tzHeader = String(
    req.headers?.['x-client-timezone'] || 
    req.headers?.['x-timezone'] || 
    req.query?.timezone || 
    req.body?.timezone || ''
  ).trim();

  if (tzHeader) {
    try {
      // Validate IANA timezone string using Intl.DateTimeFormat
      const localDateStr = new Date().toLocaleDateString("en-CA", { timeZone: tzHeader });
      if (/^\d{4}-\d{2}-\d{2}$/.test(localDateStr)) {
        const diffDays = calculateDateDiffDays(serverTodayStr, localDateStr);
        if (Math.abs(diffDays) <= 1) {
          return localDateStr;
        }
      }
    } catch (e) {
      // Invalid IANA timezone string, fall back to x-client-date validation
    }
  }

  // 2. Validate client-supplied date string
  const rawClientDate = String(
    req.headers?.['x-client-date'] || 
    req.query?.clientDate || 
    req.body?.clientDate || ''
  ).trim();

  if (rawClientDate) {
    const clientDate = rawClientDate.split("T")[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(clientDate) && !isNaN(Date.parse(clientDate + "T00:00:00Z"))) {
      const diffDays = calculateDateDiffDays(serverTodayStr, clientDate);
      // Strictly restrict client date to within [-1, 1] days of server UTC time
      if (Math.abs(diffDays) <= 1) {
        return clientDate;
      }
    }
  }

  return serverTodayStr;
}

function getUserGamification(userId: string): any {
  const gamificationMap = serverDb.getGamification();
  if (!gamificationMap[userId]) {
    gamificationMap[userId] = {
      userId,
      xp: 0,
      level: 1,
      totalXp: 0,
      todayXp: 0,
      weeklyXp: 0,
      currentStreak: 0,
      longestStreak: 0,
      lastActive: "",
      badges: [],
      creditRewards: [],
      achievementHistory: [],
      notificationPreferences: {
        morning: true,
        afternoon: true,
        evening: true
      },
      notifications: [],
      weakTopics: [],
      weeklyDaysActive: []
    };
    serverDb.setGamification(gamificationMap);
  }
  return gamificationMap[userId];
}

async function syncUserGamificationFromSupabase(userId: string) {
  if (!USE_SUPABASE || !userId || userId.startsWith("guest-session-")) return;
  try {
    const client = supabaseAdmin || supabase;
    const userUuid = toUuid(userId);
    const { data: xpRow, error } = await client
      .from("user_xp")
      .select("*")
      .eq("user_id", userUuid)
      .maybeSingle();

    const gam = getUserGamification(userId);

    if (xpRow && !error) {
      const totalXp = xpRow.total_xp ?? 0;
      const todayXp = xpRow.today_xp ?? 0;
      const streak = xpRow.streak ?? 0;
      const level = xpRow.level ?? (Math.floor(totalXp / 1000) + 1);

      gam.totalXp = Math.max(gam.totalXp || 0, totalXp);
      gam.xp = Math.max(gam.xp || 0, totalXp);
      gam.todayXp = Math.max(gam.todayXp || 0, todayXp);
      gam.level = Math.max(gam.level || 1, level);
      gam.currentStreak = Math.max(gam.currentStreak || 0, streak);
      if (streak > (gam.longestStreak || 0)) {
        gam.longestStreak = streak;
      }
      if (xpRow.last_active_date) {
        const sbLast = String(xpRow.last_active_date).split("T")[0];
        if (!gam.lastActive || sbLast > gam.lastActive) {
          gam.lastActive = sbLast;
        }
      }
      if (xpRow.badges && Array.isArray(xpRow.badges)) {
        const mergedBadges = Array.from(new Set([...(gam.badges || []), ...xpRow.badges]));
        gam.badges = mergedBadges;
      }
      if (xpRow.achievement_history && Array.isArray(xpRow.achievement_history)) {
        gam.achievementHistory = xpRow.achievement_history;
      }
      if (xpRow.weekly_days_active && Array.isArray(xpRow.weekly_days_active)) {
        gam.weeklyDaysActive = xpRow.weekly_days_active;
      }
    } else if (!xpRow && !error) {
      // If user_xp row doesn't exist yet in Supabase for this user, create it now!
      saveUserGamification(userId, gam);
    }

    // Badges, achievementHistory, and weeklyDaysActive are persisted in system_configs (server_study_meta)
    // via serverDb; public.users in Supabase only stores core user columns.

    // Sync remote xp_ledger from Supabase for multi-instance idempotency
    try {
      const { data: remoteLedger } = await client
        .from("xp_ledger")
        .select("*")
        .eq("user_id", userUuid)
        .order("created_at", { ascending: false })
        .limit(100);

      if (remoteLedger && Array.isArray(remoteLedger)) {
        const localLedger = serverDb.getXpLedger();
        let changed = false;
        for (const rem of remoteLedger) {
          const exists = localLedger.some(l =>
            l.userId === userId && (
              (rem.id && l.id === rem.id) ||
              (rem.idempotency_key && l.idempotencyKey === rem.idempotency_key) ||
              (rem.source_id && rem.source_type && l.sourceType === rem.source_type && String(l.sourceId) === String(rem.source_id))
            )
          );
          if (!exists) {
            localLedger.push({
              id: rem.id || ("xp-" + generateId()),
              userId: userId,
              amount: rem.amount || 0,
              reason: rem.reason || "",
              sourceType: rem.source_type || undefined,
              sourceId: rem.source_id || undefined,
              idempotencyKey: rem.idempotency_key || undefined,
              createdAt: rem.created_at || new Date().toISOString()
            });
            changed = true;
          }
        }
        if (changed) {
          serverDb.setXpLedger(localLedger);
        }
      }
    } catch (ledgerSyncErr) {
      // Non-fatal if xp_ledger query fails
    }

    evaluateUserBadges(userId, gam);

    gam._supabaseSynced = true;
    const gamMap = serverDb.getGamification();
    gamMap[userId] = gam;
    serverDb.setGamification(gamMap);
  } catch (err) {
    console.warn("[Supabase] syncUserGamificationFromSupabase warning:", err);
  }
}

function evaluateUserBadges(userId: string, gam: any, actionType?: string, meta?: any) {
  if (!gam) return gam;
  const badgesEarned: string[] = Array.isArray(gam.badges) ? [...gam.badges] : [];
  
  const addBadge = (badgeName: string, desc: string) => {
    if (!badgesEarned.includes(badgeName)) {
      badgesEarned.push(badgeName);
      if (!Array.isArray(gam.achievementHistory)) gam.achievementHistory = [];
      gam.achievementHistory.push({
        id: "ach-" + Math.random().toString(36).substring(2, 14),
        type: "Badge",
        title: `🏆 Badge Unlocked: ${badgeName}!`,
        description: desc,
        awardedAt: new Date().toISOString()
      });
      if (!Array.isArray(gam.notifications)) gam.notifications = [];
      gam.notifications.push({
        id: "not-" + Math.random().toString(36).substring(2, 14),
        type: "badge",
        title: `🏆 Badge Unlocked: ${badgeName}!`,
        message: desc,
        isRead: false,
        createdAt: new Date().toISOString()
      });
    }
  };

  const totalXp = gam.totalXp !== undefined ? gam.totalXp : (gam.xp || 0);

  // 1. Century Learner (100 XP)
  if (totalXp >= 100) {
    addBadge("Century Learner", "You reached 100 XP total across study actions!");
  }

  // 2. Millennium Learner (1000 XP)
  if (totalXp >= 1000) {
    addBadge("Millennium Learner", "You reached 1000 XP total to prove expert devotion!");
  }

  // 3. Early Bird (< 8 AM) & 4. Night Owl (>= 10 PM / 22:00)
  if (actionType === "generate_notes" || actionType === "generate_quiz" || actionType === "generate_mindmap" || actionType === "generate_flashcards" || actionType === "study_flashcards" || actionType === "complete_quiz") {
    const now = new Date();
    const hours = now.getHours();
    if (hours < 8) {
      addBadge("Early Bird", "You generated study material or notes before 8:00 AM!");
    }
    if (hours >= 22) {
      addBadge("Night Owl", "You generated study material or notes after 10:00 PM!");
    }
  }

  // 5. Master Mind (5 mind maps generated)
  const maps = serverDb.getMindMaps().filter(m => m.userId === userId);
  if (maps.length >= 5) {
    addBadge("Master Mind", "You successfully generated 5 conceptual AI mind maps!");
  }

  // 6. Topper Choice (10 distinct flashcard sets studied or created)
  const progress = serverDb.getFlashcardProgress().filter(p => p.userId === userId);
  const distinctSetsFromProgress = new Set(progress.map(p => p.flashcardSetId));
  const userFlashcardSets = serverDb.getFlashcardSets().filter(f => f.userId === userId);
  const totalSets = new Set([...Array.from(distinctSetsFromProgress), ...userFlashcardSets.map(f => f.id)]);
  if (totalSets.size >= 10) {
    addBadge("Topper Choice", "You devoted yourself to reviewing 10 distinct flashcard sets!");
  }

  // 7. Weekday Warrior & 8. Weekend Warrior
  const dayOfWeek = new Date().getDay();
  if (!Array.isArray(gam.weeklyDaysActive)) {
    gam.weeklyDaysActive = [];
  }
  if (actionType && !gam.weeklyDaysActive.includes(dayOfWeek)) {
    gam.weeklyDaysActive.push(dayOfWeek);
  }
  const weekdays = [1, 2, 3, 4, 5];
  if (weekdays.every(d => gam.weeklyDaysActive.includes(d))) {
    addBadge("Weekday Warrior", "You studied on all 5 weekdays (Monday-Friday) in a single week!");
  }
  const weekends = [6, 0];
  if (weekends.every(d => gam.weeklyDaysActive.includes(d))) {
    addBadge("Weekend Warrior", "You kept the study fires burning on Saturday & Sunday!");
  }

  // 9. Perfect Score & 10. Speed Demon
  if (actionType === "complete_quiz" && meta) {
    if (meta.score === meta.totalQuestions && meta.totalQuestions > 0) {
      addBadge("Perfect Score", "You scored 100% on a quiz!");
    }
    if (meta.durationSeconds && meta.durationSeconds < 120) {
      addBadge("Speed Demon", "You completed a quiz in under 2 minutes!");
    }
  }

  gam.badges = badgesEarned;
  return gam;
}

async function saveUserGamification(userId: string, stats: any) {
  const gamificationMap = serverDb.getGamification();
  gamificationMap[userId] = stats;
  serverDb.setGamification(gamificationMap);

  const totalXp = stats.totalXp !== undefined ? stats.totalXp : (stats.xp || 0);
  const todayXp = stats.todayXp || 0;
  const level = stats.level || Math.floor(totalXp / 1000) + 1;
  const streak = stats.currentStreak || stats.streak || 0;
  const longestStreak = stats.longestStreak || streak;
  const lastActiveDate = stats.lastActive ? stats.lastActive : "";
  const weeklyDaysActive = Array.isArray(stats.weeklyDaysActive) ? stats.weeklyDaysActive : [];
  const badges = Array.isArray(stats.badges) ? stats.badges : [];
  const achievementHistory = Array.isArray(stats.achievementHistory) ? stats.achievementHistory : [];

  // Update local in-memory users collection
  const localUsers = serverDb.getUsers();
  const uIdx = localUsers.findIndex(u => u.id === userId);
  if (uIdx !== -1) {
    localUsers[uIdx].xp = totalXp;
    localUsers[uIdx].totalXp = totalXp;
    localUsers[uIdx].todayXp = todayXp;
    localUsers[uIdx].level = level;
    localUsers[uIdx].currentStreak = streak;
    localUsers[uIdx].streak = streak;
    localUsers[uIdx].longestStreak = longestStreak;
    localUsers[uIdx].lastActive = lastActiveDate;
    (localUsers[uIdx] as any).weeklyDaysActive = weeklyDaysActive;
    (localUsers[uIdx] as any).badges = badges;
    serverDb.setUsers(localUsers);
  }

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const userUuid = toUuid(userId);

      await ensureUserInSupabase(client, userId);

      // 1. Clean payload matching user_xp schema
      const cleanXpPayload: any = {
        user_id: userUuid,
        total_xp: totalXp,
        today_xp: todayXp,
        level: level,
        streak: streak,
        last_active_date: lastActiveDate || null
      };

      const { error: xpErr } = await client.from("user_xp").upsert(cleanXpPayload, { onConflict: "user_id" });
      if (xpErr) {
        console.warn("[saveUserGamification] user_xp upsert clean payload error:", xpErr.message || xpErr);
      }
    } catch (e) {
      console.warn("[Supabase] saveUserGamification exception:", e);
    }
  }
}

async function awardXpToUser(userId: string, amount: number, reason: string, sourceType: string = "general", sourceId?: string): Promise<{ totalXp: number; level: number }> {
  const gam = getUserGamification(userId);
  gam.xp = (gam.xp || 0) + amount;
  gam.totalXp = (gam.totalXp || 0) + amount;
  gam.todayXp = (gam.todayXp || 0) + amount;
  gam.weeklyXp = (gam.weeklyXp || 0) + amount;
  gam.level = Math.floor((gam.totalXp || 0) / 1000) + 1;

  if (!gam.achievementHistory) {
    gam.achievementHistory = [];
  }
  gam.achievementHistory.unshift({
    id: "xp-" + Math.random().toString(36).substring(2, 12),
    amount,
    reason,
    sourceType,
    sourceId,
    createdAt: new Date().toISOString()
  });

  await saveUserGamification(userId, gam);
  return { totalXp: gam.totalXp, level: gam.level };
}

async function grantBonusCredits(userId: string, amount: number, description: string) {
  if (userId.startsWith("guest-session-")) {
    const deviceKey = "guest-device";
    const currentCredits = getGuestCredits(deviceKey);
    setGuestCredits(deviceKey, currentCredits + amount);
    
    const users = serverDb.getUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx !== -1) {
      users[idx].creditsRemaining = (users[idx].creditsRemaining || 0) + amount;
      serverDb.setUsers(users);
    }
    return;
  }

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from("users")
        .select("credits_remaining")
        .eq("id", userId)
        .maybeSingle();

      if (!error && data) {
        const currentCredits = data.credits_remaining ?? 0;
        const newCredits = currentCredits + amount;
        await client
          .from("users")
          .update({ credits_remaining: newCredits })
          .eq("id", userId);
          
        await client.from("credit_ledger").insert([{
          user_id: userId,
          amount: amount,
          description: description,
          type: "reward"
        }]);
      }
    } catch (e) {
      console.error("Failed to grant bonus credits on Supabase:", e);
    }
  } else {
    const users = serverDb.getUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx !== -1) {
      users[idx].creditsRemaining = (users[idx].creditsRemaining || 0) + amount;
      serverDb.setUsers(users);
    }
  }
}

async function awardUserXpAndStreak(userId: string, xpAmount: number, actionType: string, req: any, meta?: any): Promise<{ earnedXp: number; isNewReward: boolean; totalXp: number }> {
  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    await syncUserGamificationFromSupabase(userId);
  }
  const gam = getUserGamification(userId);
  const now = new Date();
  const todayStr = getValidatedEffectiveDate(req);

  // Idempotency deduplication check
  const idempotencyKey = String(
    meta?.idempotencyKey || 
    (req && (req.headers?.['idempotency-key'] || req.body?.idempotencyKey)) || 
    (meta?.sourceId ? `${actionType}_${meta.sourceId}` : "")
  ).trim();

  if (idempotencyKey || meta?.sourceId) {
    const ledger = serverDb.getXpLedger();
    let existingEntry = ledger.find(l => 
      l.userId === userId && (
        (idempotencyKey && l.idempotencyKey === idempotencyKey) ||
        (meta?.sourceId && l.sourceType === actionType && String(l.sourceId) === String(meta.sourceId)) ||
        (meta?.sourceId && l.idempotencyKey === `quiz_completion:${userId}:${meta.sourceId}`)
      )
    );

    // Cross-instance database check if not found in local cache
    if (!existingEntry && USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const client = supabaseAdmin || supabase;
        const userUuid = toUuid(userId);
        let query = client.from("xp_ledger").select("*").eq("user_id", userUuid);
        if (idempotencyKey) {
          query = query.or(`idempotency_key.eq.${idempotencyKey},source_id.eq.${meta?.sourceId || idempotencyKey}`);
        } else if (meta?.sourceId) {
          query = query.eq("source_id", String(meta.sourceId));
        }
        const { data: dbEntries } = await query.limit(1);
        if (dbEntries && dbEntries.length > 0) {
          existingEntry = {
            id: dbEntries[0].id || ("xp-" + generateId()),
            userId,
            amount: dbEntries[0].amount || 0,
            reason: dbEntries[0].reason || "",
            sourceType: dbEntries[0].source_type || actionType,
            sourceId: dbEntries[0].source_id || meta?.sourceId,
            idempotencyKey: dbEntries[0].idempotency_key || idempotencyKey || undefined,
            createdAt: dbEntries[0].created_at || now.toISOString()
          };
          ledger.push(existingEntry);
          serverDb.setXpLedger(ledger);
        }
      } catch (dbCheckErr) {
        // Fall back gracefully to local ledger
      }
    }

    if (existingEntry) {
      // Duplicate event request, skip re-awarding
      return { earnedXp: 0, isNewReward: false, totalXp: gam.totalXp || gam.xp || 0 };
    }
  }

  const lastActiveStr = (gam.lastActive || "").split("T")[0];
  const dayOfWeek = now.getDay(); // 0: Sunday, 1: Monday, ... 6: Saturday

  // 1. Reset daily/weekly XP if appropriate
  const currentWeek = getWeekNumber(now);
  const lastActiveWeek = gam.lastActive ? getWeekNumber(new Date(gam.lastActive)) : -1;
  if (lastActiveWeek !== currentWeek) {
    gam.weeklyXp = 0;
    gam.weeklyDaysActive = [];
  }
  if (lastActiveStr !== todayStr) {
    gam.todayXp = 0;
  }

  // 2. Track weekly active days
  if (!Array.isArray(gam.weeklyDaysActive)) {
    gam.weeklyDaysActive = [];
  }
  if (!gam.weeklyDaysActive.includes(dayOfWeek)) {
    gam.weeklyDaysActive.push(dayOfWeek);
  }

  // 3. Award XP (prevent duplicate check-in XP on same day)
  let effectiveXp = xpAmount;
  if (actionType === "daily_checkin") {
    if (gam.lastCheckinDate === todayStr) {
      effectiveXp = 0;
    } else {
      gam.lastCheckinDate = todayStr;
    }
  }

  gam.xp = (gam.xp || 0) + effectiveXp;
  gam.totalXp = (gam.totalXp || 0) + effectiveXp;
  gam.todayXp = (gam.todayXp || 0) + effectiveXp;
  gam.weeklyXp = (gam.weeklyXp || 0) + effectiveXp;

  // Record ledger entry
  if (effectiveXp > 0) {
    const ledger = serverDb.getXpLedger();
    ledger.push({
      id: "xp-" + generateId(),
      userId,
      amount: effectiveXp,
      reason: meta?.reason || `${actionType} reward`,
      sourceType: actionType,
      sourceId: meta?.sourceId,
      idempotencyKey: idempotencyKey || undefined,
      createdAt: now.toISOString()
    });
    serverDb.setXpLedger(ledger);

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const client = supabaseAdmin || supabase;
        const userUuid = toUuid(userId);
        const sbLedgerPayload: any = {
          user_id: userUuid,
          amount: effectiveXp,
          reason: meta?.reason || `${actionType} reward`,
          source_type: actionType,
          source_id: meta?.sourceId ? String(meta.sourceId) : null,
          created_at: now.toISOString()
        };
        const { error: insErr } = await client.from("xp_ledger").insert({
          ...sbLedgerPayload,
          idempotency_key: idempotencyKey || null
        });
        if (insErr) {
          if (insErr.code === "23505" || insErr.message?.includes("duplicate") || insErr.message?.includes("unique")) {
            console.log("[awardUserXpAndStreak] Concurrent XP insert detected via unique constraint (23505). Suppressing duplicate reward.");
            await syncUserGamificationFromSupabase(userId);
            const reloadedGam = getUserGamification(userId);
            return {
              earnedXp: 0,
              isNewReward: false,
              totalXp: reloadedGam.totalXp || reloadedGam.xp || 0
            };
          }
          if (insErr.message?.includes("column") || insErr.code === "PGRST204" || insErr.code === "42703") {
            await client.from("xp_ledger").insert(sbLedgerPayload);
          }
        }
      } catch (sbErr) {
        console.warn("[awardUserXpAndStreak] Supabase xp_ledger insert warning:", sbErr);
      }
    }
  }

  // 4. Streak tracking
  if (!lastActiveStr) {
    gam.currentStreak = Math.max(gam.currentStreak || 1, 1);
    gam.longestStreak = Math.max(gam.longestStreak || 0, gam.currentStreak);
    gam.isStreakBroken = false;
  } else {
    const diffDays = calculateDateDiffDays(lastActiveStr, todayStr);

    if (diffDays <= 0) {
      // Same day activity: Ensure streak is active (at least 1)
      gam.currentStreak = Math.max(gam.currentStreak || 1, 1);
      gam.longestStreak = Math.max(gam.longestStreak || 0, gam.currentStreak);
      gam.isStreakBroken = false;
    } else if (diffDays === 1) {
      // Consecutive next day! Increment streak
      gam.currentStreak = (gam.currentStreak || 0) + 1;
      if (gam.currentStreak > (gam.longestStreak || 0)) {
        gam.longestStreak = gam.currentStreak;
      }
      gam.isStreakBroken = false;

      const has7Bonus = Array.isArray(gam.achievementHistory) && gam.achievementHistory.some((a: any) => a.title === "🔥 7-Day Streak Bonus!");
      const has30Bonus = Array.isArray(gam.achievementHistory) && gam.achievementHistory.some((a: any) => a.title === "🔥 30-Day Streak Bonus!");

      if (gam.currentStreak === 7 && !has7Bonus) {
        gam.xp += 100;
        gam.totalXp += 100;
        gam.todayXp += 100;
        gam.weeklyXp += 100;
        gam.achievementHistory.push({
          id: "ach-" + Math.random().toString(36).substring(2, 14),
          type: "Streak",
          title: "🔥 7-Day Streak Bonus!",
          description: "You maintained a streak for 7 consecutive days! Received +100 bonus XP.",
          awardedAt: new Date().toISOString()
        });
        gam.notifications.push({
          id: "not-" + Math.random().toString(36).substring(2, 14),
          type: "streak",
          title: "🔥 7-Day Streak Bonus!",
          message: "You maintained a streak for 7 consecutive days! Received +100 bonus XP.",
          isRead: false,
          createdAt: new Date().toISOString()
        });
      } else if (gam.currentStreak === 30 && !has30Bonus) {
        gam.xp += 500;
        gam.totalXp += 500;
        gam.todayXp += 500;
        gam.weeklyXp += 500;
        gam.achievementHistory.push({
          id: "ach-" + Math.random().toString(36).substring(2, 14),
          type: "Streak",
          title: "🔥 30-Day Streak Bonus!",
          description: "Amazing! You maintained a streak for 30 consecutive days! Received +500 bonus XP.",
          awardedAt: new Date().toISOString()
        });
        gam.notifications.push({
          id: "not-" + Math.random().toString(36).substring(2, 14),
          type: "streak",
          title: "🔥 30-Day Streak Bonus!",
          message: "Amazing! You maintained a streak for 30 consecutive days! Received +500 bonus XP.",
          isRead: false,
          createdAt: new Date().toISOString()
        });
      }
    } else if (diffDays > 1) {
      // Inactive for 2 or more days: Reset streak to 1
      if (!gam.isStreakBroken) {
        gam.brokenStreakCount = gam.currentStreak || 1;
        gam.isStreakBroken = true;
      }
      gam.currentStreak = 1;
      gam.longestStreak = Math.max(gam.longestStreak || 0, 1);
    }
  }
  gam.lastActive = todayStr;

  // 4. Level progression
  let currentLvl = gam.level || 1;
  let xpForNext = getXpForLevel(currentLvl + 1);
  let leveledUp = false;

  while (gam.xp >= xpForNext) {
    currentLvl += 1;
    xpForNext = getXpForLevel(currentLvl + 1);
    leveledUp = true;
  }

  if (leveledUp) {
    gam.level = currentLvl;
    const rewardAmount = 10; // 10 credits per level up
    gam.creditRewards.push({
      rewardType: `Level ${currentLvl} Up`,
      amount: rewardAmount,
      awardedAt: new Date().toISOString()
    });
    grantBonusCredits(userId, rewardAmount, `Level ${currentLvl} Up Bonus`);

    gam.achievementHistory.push({
      id: "ach-" + Math.random().toString(36).substring(2, 14),
      type: "LevelUp",
      title: "⭐ Level Up!",
      description: `Congratulations! You reached Level ${currentLvl} and received +${rewardAmount} Bonus Credits!`,
      awardedAt: new Date().toISOString()
    });

    gam.notifications.push({
      id: "not-" + Math.random().toString(36).substring(2, 14),
      type: "level_up",
      title: "⭐ Level Up!",
      message: `Congratulations! You reached Level ${currentLvl} and received +${rewardAmount} Bonus Credits!`,
      isRead: false,
      createdAt: new Date().toISOString()
    });
  }

  // 5. Badges award logic
  evaluateUserBadges(userId, gam, actionType, meta);

  saveUserGamification(userId, gam);

  return {
    earnedXp: effectiveXp,
    isNewReward: effectiveXp > 0,
    totalXp: gam.totalXp || gam.xp || 0
  };
}



async function enrichUser(user: User): Promise<User> {
  if (USE_SUPABASE && !user.id.startsWith("guest-session-")) {
    await syncUserGamificationFromSupabase(user.id);
  }
  const gam = getUserGamification(user.id);

  const localWeakTopics = serverDb.getWeakTopics().filter(t => t.userId === user.id);
  const mergedWeakTopics: any[] = [];
  localWeakTopics.forEach(t => {
    mergedWeakTopics.push({
      id: t.id,
      topicTitle: t.topic,
      topic: t.topic,
      quizTitle: t.noteTitle || "Quiz Topic",
      noteTitle: t.noteTitle || "Quiz Topic",
      noteId: t.noteId,
      incorrectCount: t.attemptCount,
      attemptCount: t.attemptCount,
      mastered: t.mastered,
      completedAt: t.completedAt
    });
  });

  if (gam.weakTopics) {
    gam.weakTopics.forEach((gt: any) => {
      const topicName = gt.topicTitle || gt.topic || "";
      if (!mergedWeakTopics.some(t => t.topicTitle.toLowerCase() === topicName.toLowerCase())) {
        mergedWeakTopics.push({
          id: gt.id,
          topicTitle: topicName,
          topic: topicName,
          quizTitle: gt.quizTitle || gt.noteTitle || "Quiz Topic",
          noteTitle: gt.quizTitle || gt.noteTitle || "Quiz Topic",
          noteId: gt.noteId,
          incorrectCount: gt.incorrectCount || gt.attemptCount || 1,
          attemptCount: gt.incorrectCount || gt.attemptCount || 1,
          mastered: gt.mastered || false,
          completedAt: gt.completedAt
        });
      }
    });
  }

  const todayStr = new Date().toISOString().split("T")[0];
  const lastActiveStr = (gam.lastActive || "").split("T")[0];
  let calculatedStreak = 0;
  if (lastActiveStr) {
    const diffDays = calculateDateDiffDays(lastActiveStr, todayStr);
    if (diffDays > 1) {
      // 2 or more days have elapsed without study: active streak is lapsed to 0 until next study activity
      calculatedStreak = 0;
    } else {
      calculatedStreak = gam.currentStreak !== undefined ? gam.currentStreak : (gam.streak || 0);
    }
  } else {
    calculatedStreak = 0;
  }

  const { passwordHash: _omittedPasswordHash, ...safeUser } = user as any;
  const enrichedUser = {
    ...safeUser,
    xp: gam.xp || gam.totalXp || 0,
    level: gam.level || 1,
    totalXp: gam.totalXp || gam.xp || 0,
    todayXp: gam.todayXp || 0,
    weeklyXp: gam.weeklyXp || 0,
    currentStreak: calculatedStreak,
    streak: calculatedStreak,
    longestStreak: Math.max(gam.longestStreak || 0, calculatedStreak),
    lastActive: gam.lastActive || "",
    weeklyDaysActive: Array.isArray(gam.weeklyDaysActive) ? gam.weeklyDaysActive : [],
    badges: gam.badges || [],
    creditRewards: gam.creditRewards || [],
    achievementHistory: gam.achievementHistory || [],
    notificationPreferences: gam.notificationPreferences,
    notifications: gam.notifications || [],
    weakTopics: mergedWeakTopics
  };

  // Auto-enrich user with institute membership and role if applicable
  try {
    const members = instituteStore.getMembers();
    const institutes = instituteStore.getInstitutes();
    const cleanEmail = (user.email || "").toLowerCase().trim();
    const matchedMember = members.find(m =>
      m.status !== "deleted" && (
        (m.userId && (m.userId === user.id || m.userId === (user as any).userId)) ||
        (m.email && cleanEmail && m.email.toLowerCase().trim() === cleanEmail)
      )
    );
    const matchedInst = institutes.find(i =>
      (i.contactEmail && cleanEmail && i.contactEmail.toLowerCase().trim() === cleanEmail) ||
      (i.ownerUserId && (i.ownerUserId === user.id || i.ownerUserId === (user as any).userId))
    );

    if (matchedMember || matchedInst) {
      const roleType = matchedMember ? matchedMember.role : 'institute_admin';
      const instName = matchedInst ? matchedInst.name : (matchedMember ? (institutes.find(i => i.id === matchedMember.instituteId)?.name || 'Institute') : 'B2C');
      (enrichedUser as any).roleType = roleType;
      (enrichedUser as any).affiliation = instName;
      (enrichedUser as any).instituteRole = roleType;
      (enrichedUser as any).isInstituteMember = true;
      (enrichedUser as any).instituteId = matchedInst ? matchedInst.id : matchedMember?.instituteId;
    }
  } catch (enrichErr) {
    console.warn("[enrichUser:institute_membership] Error:", enrichErr);
  }

  if (!user.id.startsWith("guest-session-")) {
    if (USE_SUPABASE) {
      return sanitizeUserForClient(enrichedUser) as User;
    }
    const plans = serverDb.getPlans();
    const plan = plans.find(p => p.name.toLowerCase().includes(user.plan.toLowerCase()))
                 || plans.find(p => p.id === "free")
                 || { id: "free", name: "Free Study Plan", noteLimit: 3 };
    const planMonthlyLimit = plan.noteLimit;

    const creditsRemaining = user.creditsRemaining !== undefined ? user.creditsRemaining : planMonthlyLimit;
    const creditsUsed = user.creditsUsed !== undefined ? user.creditsUsed : 0;
    const totalGranted = planMonthlyLimit;
    
    if (user.creditsRemaining !== creditsRemaining || user.creditsUsed !== creditsUsed || user.totalGranted !== totalGranted) {
      user.creditsRemaining = creditsRemaining;
      user.creditsUsed = creditsUsed;
      user.totalGranted = totalGranted;
      const dbUsers = serverDb.getUsers();
      const idx = dbUsers.findIndex(u => u.id === user.id);
      if (idx !== -1) {
        dbUsers[idx].creditsRemaining = creditsRemaining;
        dbUsers[idx].creditsUsed = creditsUsed;
        dbUsers[idx].totalGranted = totalGranted;
        serverDb.setUsers(dbUsers);
      }
    }
    return sanitizeUserForClient({
      ...enrichedUser,
      creditsRemaining,
      creditsUsed,
      totalGranted
    }) as User;
  }
  return sanitizeUserForClient(enrichedUser) as User;
}

  return {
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
  };
}

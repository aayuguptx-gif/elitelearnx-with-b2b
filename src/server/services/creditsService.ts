import { serverDb } from "../../serverDb";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { distributedStore } from "../../utils/redisStore";
import { computeDeviceKey, getMaxGuestCredits, getGuestCredits, setGuestCredits } from "./coreHelpers";
import type { Note, User } from "../../types";

const userCreditLocks = new Map<string, Promise<any>>();

export async function withUserCreditLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const lockKey = userId || "anon";
  const current = userCreditLocks.get(lockKey) || Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  userCreditLocks.set(lockKey, current.then(() => next));

  try {
    await current;
    const distKey = `elx:lock:credit:${lockKey}`;
    for (let i = 0; i < 40; i++) {
      const acquired = await distributedStore.setNx(distKey, "1", 10_000);
      if (acquired) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    try {
      return await fn();
    } finally {
      await distributedStore.del(distKey).catch(() => {});
    }
  } finally {
    release();
    if (userCreditLocks.get(lockKey) === next) {
      userCreditLocks.delete(lockKey);
    }
  }
}

export interface CreditsServiceDeps {
  useSupabase: boolean;
  enrichUser: (user: User) => Promise<User>;
}

export function createCreditsService(deps: CreditsServiceDeps) {
  const { useSupabase: USE_SUPABASE, enrichUser } = deps;

async function getSupabaseCredits(userId: string, creditsRemaining: number, tier?: string): Promise<{ creditsUsed: number; totalGranted: number }> {
  let planLimit = 3; // Default Free limit
  if (tier) {
    const plans = serverDb.getPlans();
    const plan = plans.find(p => p.name.toLowerCase().includes(tier.toLowerCase())) || 
                 plans.find(p => p.id.toLowerCase().includes(tier.toLowerCase())) ||
                 plans.find(p => p.id === "free");
    if (plan) {
      planLimit = plan.noteLimit;
    }
  }

  let historicalUsedCredits = 0;
  if (!userId.startsWith("guest-session-")) {
    if (USE_SUPABASE) {
      try {
        const client = supabaseAdmin || supabase;
        const { data: ledgerRows, error: ledgerError } = await client
          .from("credit_ledger")
          .select("amount")
          .eq("user_id", userId);

        if (!ledgerError && ledgerRows) {
          historicalUsedCredits = ledgerRows
            .filter((row: any) => row.amount < 0)
            .reduce((sum: number, row: any) => sum + Math.abs(row.amount), 0);
        }
      } catch (err) {
        console.error("Error fetching credit_ledger for credits summary:", err);
      }
    } else {
      const user = serverDb.getUsers().find(u => u.id === userId);
      if (user) {
        historicalUsedCredits = user.creditsUsed ?? 0;
      }
    }
  } else {
    historicalUsedCredits = Math.max(0, 2 - creditsRemaining);
  }

  return {
    creditsUsed: historicalUsedCredits,
    totalGranted: planLimit
  };
}

async function getUserCreditSummary(userId: string, req: any): Promise<{ creditsRemaining: number; creditsUsed: number; totalGranted: number }> {
  if (userId.startsWith("guest-session-")) {
    const deviceKey = computeDeviceKey(req);
    const creditsRemaining = getGuestCredits(deviceKey);
    const maxCredits = getMaxGuestCredits();
    return {
      creditsRemaining,
      creditsUsed: Math.max(0, maxCredits - creditsRemaining),
      totalGranted: maxCredits
    };
  }

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbUser, error: fetchError } = await client
        .from("users")
        .select("credits_remaining, tier")
        .eq("id", userId)
        .maybeSingle();
      if (!fetchError && dbUser) {
        const creditsRemaining = dbUser.credits_remaining ?? 0;
        const { creditsUsed, totalGranted } = await getSupabaseCredits(userId, creditsRemaining, dbUser.tier);
        return {
          creditsRemaining,
          creditsUsed,
          totalGranted
        };
      }
    } catch (e) {
      console.error("Error in getUserCreditSummary from Supabase:", e);
    }
  }

  const user = serverDb.getUsers().find(u => u.id === userId);
  if (!user) {
    return { creditsRemaining: 0, creditsUsed: 0, totalGranted: 3 };
  }
  const enriched = await enrichUser(user);
  return {
    creditsRemaining: enriched.creditsRemaining ?? 0,
    creditsUsed: enriched.creditsUsed ?? 0,
    totalGranted: enriched.totalGranted ?? 3
  };
}

async function getUserCredits(userId: string, req: any): Promise<number> {
  if (userId.startsWith("guest-session-")) {
    const deviceKey = computeDeviceKey(req);
    return getGuestCredits(deviceKey);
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
        return data.credits_remaining ?? 0;
      }
    } catch (e) {
      console.error("Error in getUserCredits from Supabase:", e);
    }
  }
  const user = serverDb.getUsers().find(u => u.id === userId);
  if (!user) return 0;
  if (user.role === 'admin' || user.plan === 'Lifetime') return 99999;
  const enriched = await enrichUser(user);
  return enriched.creditsRemaining ?? user.creditsRemaining ?? 3;
}

function calculateRequiredCredits(
  featureType: "notes" | "audio" | "recording" | "quiz" | "mindmap" | "flashcards" | string,
  options: {
    videoDurationMinutes?: number;
    durationMinutes?: number;
    sourceType?: "youtube" | "audio" | "recording" | "pdf" | "web" | string;
    questionCount?: number;
    flashcardCount?: number;
  } = {}
): number {
  console.log("CREDIT_CALCULATION_STARTED");
  console.log("CREDIT_FEATURE_TYPE", featureType);

  const rules: any = serverDb.getRules() || {};
  let requiredCredits = 1;

  const duration = options.durationMinutes ?? options.videoDurationMinutes ?? 20;
  const effectiveType = options.sourceType || featureType;

  if (effectiveType === "audio") {
    // Audio File Upload Duration-based tiers
    const t30 = rules.audioCredits30 !== undefined ? Number(rules.audioCredits30) : 1;
    const t60 = rules.audioCredits60 !== undefined ? Number(rules.audioCredits60) : t30 * 2;
    const t90 = rules.audioCredits90 !== undefined ? Number(rules.audioCredits90) : t30 * 3;
    const t120 = rules.audioCredits120 !== undefined ? Number(rules.audioCredits120) : t30 * 4;

    if (duration <= 30) {
      requiredCredits = t30;
    } else if (duration <= 60) {
      requiredCredits = t60;
    } else if (duration <= 90) {
      requiredCredits = t90;
    } else {
      requiredCredits = t120;
    }
  } else if (effectiveType === "recording") {
    // Voice Recording Duration-based tiers
    const t30 = rules.recCredits30 !== undefined ? Number(rules.recCredits30) : 1;
    const t60 = rules.recCredits60 !== undefined ? Number(rules.recCredits60) : t30 * 2;
    const t90 = rules.recCredits90 !== undefined ? Number(rules.recCredits90) : t30 * 3;
    const t120 = rules.recCredits120 !== undefined ? Number(rules.recCredits120) : t30 * 4;

    if (duration <= 30) {
      requiredCredits = t30;
    } else if (duration <= 60) {
      requiredCredits = t60;
    } else if (duration <= 90) {
      requiredCredits = t90;
    } else {
      requiredCredits = t120;
    }
  } else if (featureType === "notes" || effectiveType === "youtube") {
    // YouTube Video Duration-based tiers
    const baseCost = rules.noteGenerationCost !== undefined ? Number(rules.noteGenerationCost) : 1;
    const t30 = rules.ytCredits30 !== undefined ? Number(rules.ytCredits30) : baseCost;
    const t60 = rules.ytCredits60 !== undefined ? Number(rules.ytCredits60) : baseCost * 2;
    const t90 = rules.ytCredits90 !== undefined ? Number(rules.ytCredits90) : baseCost * 3;
    const t120 = rules.ytCredits120 !== undefined ? Number(rules.ytCredits120) : baseCost * 4;

    if (duration <= 30) {
      requiredCredits = t30;
    } else if (duration <= 60) {
      requiredCredits = t60;
    } else if (duration <= 90) {
      requiredCredits = t90;
    } else {
      requiredCredits = t120;
    }
  } else if (featureType === "quiz") {
    const baseCost = rules.quizGenerationCost !== undefined ? Number(rules.quizGenerationCost) : 1;
    const qCount = options.questionCount ?? 10;
    if (qCount <= 10) {
      requiredCredits = baseCost;
    } else if (qCount <= 20) {
      requiredCredits = baseCost * 2;
    } else if (qCount <= 30) {
      requiredCredits = baseCost * 3;
    } else {
      requiredCredits = baseCost * 4;
    }
  } else if (featureType === "mindmap") {
    requiredCredits = rules.mindMapCost !== undefined ? Number(rules.mindMapCost) : 2;
  } else if (featureType === "flashcards") {
    const baseCost = rules.flashcardCost !== undefined ? Number(rules.flashcardCost) : 1;
    const fCount = options.flashcardCount ?? 25;
    if (fCount <= 25) {
      requiredCredits = baseCost;
    } else if (fCount <= 50) {
      requiredCredits = baseCost * 2;
    } else if (fCount <= 100) {
      requiredCredits = baseCost * 4;
    } else {
      requiredCredits = baseCost * 5;
    }
  } else if (featureType === "ai_teacher") {
    requiredCredits = rules.aiTeacherCost !== undefined ? Number(rules.aiTeacherCost) : 1;
  } else if (featureType === "summary_audit") {
    requiredCredits = rules.summaryAuditCost !== undefined ? Number(rules.summaryAuditCost) : 1;
  } else if (featureType === "handwritten") {
    requiredCredits = rules.handwrittenNoteCost !== undefined ? Number(rules.handwrittenNoteCost) : 1;
  }

  console.log("CREDIT_REQUIRED_CALCULATED", requiredCredits);
  return Math.max(0, requiredCredits);
}

async function checkCreditsBeforeGeneration(userId: string, req: any, requiredCredits: number = 1): Promise<{ passed: boolean, credits: number }> {
  if (userId.startsWith("guest-session-")) {
    const credits = getGuestCredits(computeDeviceKey(req));
    const passed = credits >= requiredCredits;
    if (passed) {
      console.log("CREDIT_CHECK_PASSED");
    } else {
      console.log("CREDIT_CHECK_FAILED");
    }
    return { passed, credits };
  }

  if (USE_SUPABASE) {
    console.log("SUPABASE_CREDIT_CHECK_STARTED");
    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from("users")
        .select("credits_remaining")
        .eq("id", userId)
        .maybeSingle();

      if (error || !data) {
        console.error("Supabase credit fetch failed:", error);
        console.log("SUPABASE_CREDIT_CHECK_FAILED");
        console.log("CREDIT_CHECK_FAILED");
        return { passed: false, credits: 0 };
      }

      const credits = data.credits_remaining ?? 0;
      if (credits < requiredCredits) {
        console.log("SUPABASE_CREDIT_CHECK_FAILED");
        console.log("CREDIT_CHECK_FAILED");
        return { passed: false, credits };
      }

      console.log("SUPABASE_CREDIT_CHECK_PASSED");
      console.log("CREDIT_CHECK_PASSED");
      return { passed: true, credits };
    } catch (err) {
      console.error("Exception checking credits on Supabase:", err);
      console.log("SUPABASE_CREDIT_CHECK_FAILED");
      console.log("CREDIT_CHECK_FAILED");
      return { passed: false, credits: 0 };
    }
  } else {
    const credits = await getUserCredits(userId, req);
    const passed = credits >= requiredCredits;
    if (passed) {
      console.log("CREDIT_CHECK_PASSED");
    } else {
      console.log("CREDIT_CHECK_FAILED");
    }
    return { passed, credits };
  }
}

async function handleCreditDeductionOnSuccess(userId: string, generationId: string, type: string, description: string, req: any, requiredCredits: number = 1): Promise<number> {
  const lockScope = userId.startsWith("guest-session-") ? computeDeviceKey(req) : userId;
  return withUserCreditLock(lockScope, async () => {
    console.log("CREDIT_DEDUCTION_STARTED");
    const safeRequired = Math.max(0, Number(requiredCredits) || 1);

    // Idempotency guard: never deduct twice for the same generationId
    if (generationId) {
      const existingLedger = serverDb.getCreditLedger();
      const idempKey = `deduct:${userId}:${generationId}`;
      if (existingLedger[generationId] === true || existingLedger[idempKey] === true) {
        console.log("CREDIT_ALREADY_DEDUCTED_IDEMPOTENT", generationId);
        return await getUserCredits(userId, req);
      }
      const distIdemp = await distributedStore.get(`elx:credit:idemp:${generationId}`);
      if (distIdemp === "1") {
        console.log("CREDIT_ALREADY_DEDUCTED_DIST_IDEMPOTENT", generationId);
        return await getUserCredits(userId, req);
      }
    }

    if (userId.startsWith("guest-session-")) {
      const deviceKey = computeDeviceKey(req);
      const currentCredits = getGuestCredits(deviceKey);
      if (currentCredits < safeRequired) {
        const outErr: any = new Error("Insufficient credits remaining.");
        outErr.status = 402;
        outErr.code = "INSUFFICIENT_CREDITS";
        throw outErr;
      }
      const newCredits = Math.max(0, currentCredits - safeRequired);
      setGuestCredits(deviceKey, newCredits);

      const users = serverDb.getUsers();
      const idx = users.findIndex(u => u.id === userId);
      if (idx !== -1) {
        users[idx].creditsRemaining = newCredits;
        serverDb.setUsers(users);
      }
      const ledger = serverDb.getCreditLedger();
      if (generationId) {
        ledger[generationId] = true;
        ledger[`deduct:${userId}:${generationId}`] = true;
        await distributedStore.set(`elx:credit:idemp:${generationId}`, "1", 24 * 60 * 60 * 1000).catch(() => {});
      }
      serverDb.setCreditLedger(ledger);
      console.log("CREDIT_DEDUCTION_SUCCESS");
      console.log("CREDIT_LEDGER_CREATED");
      return newCredits;
    }

    if (USE_SUPABASE) {
      try {
        const client = supabaseAdmin || supabase;

        // Automatically resolve metadata based on generationId and type
        let feature_type: string | null = null;
        let source_type: string | null = null;
        let resource_id: string | null = null;
        let resource_title: string | null = null;
        let generation_mode: string | null = null;
        let video_duration_minutes: number | null = null;

        try {
          if (type === "note" || type === "notes") {
            const job = serverDb.getActiveJobs().find(j => j.id === generationId);
            if (job) {
              const note = serverDb.getNotes().find(n => n.generationId === job.id || n.id === job.noteId);
              resource_id = note ? note.id : (job.noteId || generationId);
              resource_title = note ? note.title : (job.videoTitle || "Untitled Note");
              feature_type = job.notesMode === "FAST_HTML" ? "Fast Notes" : "Premium Notes";
              source_type = "YouTube";
              generation_mode = job.notesMode || "PREMIUM_AI";
              video_duration_minutes = job.videoDurationMinutes || null;
            } else {
              const note = serverDb.getNotes().find(n => n.id === generationId);
              if (note) {
                resource_id = note.id;
                resource_title = note.title;
                feature_type = "Study Notes";
                source_type = "YouTube";
                video_duration_minutes = note.videoDurationMinutes || null;
              }
            }
          } else if (type === "quiz") {
            const quiz = serverDb.getQuizzes().find(q => q.id === generationId);
            if (quiz) {
              resource_id = quiz.id;
              resource_title = quiz.title || quiz.videoTitle || "Untitled Quiz";
              feature_type = "Quiz";
              source_type = quiz.sourceType === "YOUTUBE" ? "YouTube" : "Note";
              if (quiz.noteId) {
                const note = serverDb.getNotes().find(n => n.id === quiz.noteId);
                if (note) {
                  video_duration_minutes = note.videoDurationMinutes || null;
                }
              }
            }
          } else if (type === "mindmap") {
            const mindMap = serverDb.getMindMaps().find(m => m.id === generationId);
            if (mindMap) {
              resource_id = mindMap.id;
              resource_title = mindMap.title || mindMap.videoTitle || "Untitled Mind Map";
              feature_type = "Mind Map";
              source_type = mindMap.sourceType === "YOUTUBE" ? "YouTube" : "Note";
              if (mindMap.noteId) {
                const note = serverDb.getNotes().find(n => n.id === mindMap.noteId);
                if (note) {
                  video_duration_minutes = note.videoDurationMinutes || null;
                }
              }
            }
          } else if (type === "flashcards") {
            const flashcardSet = serverDb.getFlashcardSets().find(f => f.id === generationId);
            if (flashcardSet) {
              resource_id = flashcardSet.id;
              resource_title = flashcardSet.title || flashcardSet.videoTitle || "Untitled Flashcards";
              feature_type = "Flashcards";
              source_type = flashcardSet.sourceType === "YOUTUBE" ? "YouTube" : "Note";
              generation_mode = flashcardSet.mode || null;
              if (flashcardSet.noteId) {
                const note = serverDb.getNotes().find(n => n.id === flashcardSet.noteId);
                if (note) {
                  video_duration_minutes = note.videoDurationMinutes || null;
                }
              }
            }
          }
        } catch (err) {
          console.error("Error resolving ledger metadata on generation:", err);
        }

        // First try atomic PostgreSQL RPC if installed
        try {
          const { data: rpcData, error: rpcErr } = await client.rpc("deduct_user_credits_atomic", {
            p_user_id: userId,
            p_required_credits: safeRequired,
            p_request_id: generationId || null,
            p_description: description || `Credit deducted for ${type}`,
            p_feature_type: feature_type,
            p_source_type: source_type,
            p_resource_id: resource_id,
            p_resource_title: resource_title,
            p_generation_mode: generation_mode,
            p_video_duration_minutes: video_duration_minutes
          });

          if (!rpcErr && rpcData && typeof rpcData === "object") {
            if (rpcData.success) {
              const newCredits = Number(rpcData.new_credits_remaining ?? 0);
              const localLedger = serverDb.getCreditLedger();
              if (generationId) {
                localLedger[generationId] = true;
                localLedger[`deduct:${userId}:${generationId}`] = true;
                await distributedStore.set(`elx:credit:idemp:${generationId}`, "1", 24 * 60 * 60 * 1000).catch(() => {});
              }
              serverDb.setCreditLedger(localLedger);
              const users = serverDb.getUsers();
              const uIdx = users.findIndex(u => u.id === userId);
              if (uIdx !== -1) {
                users[uIdx].creditsRemaining = newCredits;
                serverDb.setUsers(users);
              }
              console.log("SUPABASE_CREDIT_DEDUCTED");
              console.log("CREDIT_DEDUCTION_SUCCESS");
              console.log("CREDIT_LEDGER_CREATED");
              return newCredits;
            } else if (rpcData.error === "INSUFFICIENT_CREDITS") {
              const outErr: any = new Error("Insufficient credits remaining.");
              outErr.status = 402;
              outErr.code = "INSUFFICIENT_CREDITS";
              throw outErr;
            }
          }
        } catch (rpcThrown: any) {
          if (rpcThrown?.code === "INSUFFICIENT_CREDITS") {
            throw rpcThrown;
          }
          // Fall through to locked conditional update if RPC is not yet deployed
        }

        const { data, error: fetchError } = await client
          .from("users")
          .select("credits_remaining")
          .eq("id", userId)
          .maybeSingle();

        if (fetchError || !data) {
          console.error("Supabase credit fetch for deduction failed:", fetchError);
          console.log("SUPABASE_CREDIT_DEDUCT_FAILED");
          // Check local fallback user in case test user only exists in serverDb
          const localUser = serverDb.getUsers().find(u => u.id === userId);
          if (!localUser) {
            return 0;
          }
          const currentLocal = localUser.creditsRemaining ?? 0;
          if (currentLocal < safeRequired) {
            const outErr: any = new Error("Insufficient credits remaining.");
            outErr.status = 402;
            outErr.code = "INSUFFICIENT_CREDITS";
            throw outErr;
          }
          const nextLocal = currentLocal - safeRequired;
          localUser.creditsRemaining = nextLocal;
          serverDb.setUsers(serverDb.getUsers());
          const localLedger = serverDb.getCreditLedger();
          if (generationId) {
            localLedger[generationId] = true;
            localLedger[`deduct:${userId}:${generationId}`] = true;
            await distributedStore.set(`elx:credit:idemp:${generationId}`, "1", 24 * 60 * 60 * 1000).catch(() => {});
          }
          serverDb.setCreditLedger(localLedger);
          return nextLocal;
        }

        const currentCredits = data.credits_remaining ?? 0;
        if (currentCredits < safeRequired) {
          const outErr: any = new Error("Insufficient credits remaining.");
          outErr.status = 402;
          outErr.code = "INSUFFICIENT_CREDITS";
          throw outErr;
        }
        const newCredits = Math.max(0, currentCredits - safeRequired);

        const { error: updateError } = await client
          .from("users")
          .update({ credits_remaining: newCredits })
          .eq("id", userId)
          .gte("credits_remaining", safeRequired);

        if (updateError) {
          console.error("Supabase credit update failed:", updateError);
          console.log("SUPABASE_CREDIT_DEDUCT_FAILED");
          return currentCredits;
        }

        console.log("SUPABASE_CREDIT_DEDUCTED");
        console.log("CREDIT_DEDUCTION_SUCCESS");
        const localLedger = serverDb.getCreditLedger();
        if (generationId) {
          localLedger[generationId] = true;
          localLedger[`deduct:${userId}:${generationId}`] = true;
          await distributedStore.set(`elx:credit:idemp:${generationId}`, "1", 24 * 60 * 60 * 1000).catch(() => {});
        }
        serverDb.setCreditLedger(localLedger);

        const users = serverDb.getUsers();
        const uIdx = users.findIndex(u => u.id === userId);
        if (uIdx !== -1) {
          users[uIdx].creditsRemaining = newCredits;
          serverDb.setUsers(users);
        }

        console.log("SUPABASE_LEDGER_INSERT_STARTED");
        const ledgerPayload = {
          user_id: userId,
          amount: -safeRequired,
          type: "deduction",
          description: description || `Credit deducted for ${type}`,
          created_at: new Date().toISOString(),
          feature_type,
          source_type,
          resource_id,
          resource_title,
          generation_mode,
          video_duration_minutes,
          request_id: generationId || null
        };

        const adminClient = supabaseAdmin || supabase;
        const { error: ledgerError } = await adminClient
          .from("credit_ledger")
          .insert(ledgerPayload);

        if (ledgerError) {
          console.error("SUPABASE_LEDGER_ERROR_FULL", ledgerError);
          console.log("SUPABASE_LEDGER_INSERT_FAILED");
        } else {
          console.log("SUPABASE_LEDGER_INSERT_SUCCESS");
          console.log("CREDIT_LEDGER_CREATED");
        }

        return newCredits;
      } catch (err: any) {
        if (err?.code === "INSUFFICIENT_CREDITS") {
          throw err;
        }
        console.error("Exception in Supabase credit deduction:", err);
        console.log("SUPABASE_CREDIT_DEDUCT_FAILED");
        return 0;
      }
    } else {
      const users = serverDb.getUsers();
      const idx = users.findIndex(u => u.id === userId);
      if (idx !== -1) {
        const u = users[idx];
        const enriched = await enrichUser(u);
        const currentCredits = enriched.creditsRemaining ?? 0;
        if (currentCredits < safeRequired) {
          const outErr: any = new Error("Insufficient credits remaining.");
          outErr.status = 402;
          outErr.code = "INSUFFICIENT_CREDITS";
          throw outErr;
        }
        const newCredits = Math.max(0, currentCredits - safeRequired);
        users[idx].creditsRemaining = newCredits;
        serverDb.setUsers(users);

        const ledger = serverDb.getCreditLedger();
        if (generationId) {
          ledger[generationId] = true;
          ledger[`deduct:${userId}:${generationId}`] = true;
          await distributedStore.set(`elx:credit:idemp:${generationId}`, "1", 24 * 60 * 60 * 1000).catch(() => {});
        }
        serverDb.setCreditLedger(ledger);
        console.log("CREDIT_DEDUCTION_SUCCESS");
        console.log("CREDIT_LEDGER_CREATED");
        return newCredits;
      }
      return 0;
    }
  });
}

function deductQuizCredit(userId: string, quizId: string, req: any) {
  const ledger = serverDb.getCreditLedger();
  ledger[quizId] = true;
  serverDb.setCreditLedger(ledger);

  if (userId.startsWith("guest-session-")) {
    const deviceKey = computeDeviceKey(req);
    const currentCredits = getGuestCredits(deviceKey);
    const newCredits = Math.max(0, currentCredits - 1);
    setGuestCredits(deviceKey, newCredits);

    const users = serverDb.getUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx !== -1) {
      users[idx].creditsRemaining = newCredits;
      serverDb.setUsers(users);
    }
  } else {
    const users = serverDb.getUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx !== -1) {
      users[idx].quizCreditsDeducted = (users[idx].quizCreditsDeducted || 0) + 1;
      serverDb.setUsers(users);
    }
  }
  console.log("QUIZ_CREDIT_DEDUCTED", quizId);
}

async function refundCreditOnFailure(
  userId: string,
  generationId: string,
  req: any,
  amount: number = 1,
  reason: string = "Automatic refund: AI generation failed"
): Promise<{ refunded: boolean; creditsRemaining?: number }> {
  const lockScope = userId.startsWith("guest-session-") ? computeDeviceKey(req) : userId;
  return withUserCreditLock(lockScope, async () => {
    const safeAmount = Math.max(1, Number(amount) || 1);
    const ledger = serverDb.getCreditLedger();
    const refundKey = `refund:${generationId}`;
    if (!ledger[generationId] || ledger[refundKey]) {
      return { refunded: false };
    }

    ledger[generationId] = false;
    ledger[`deduct:${userId}:${generationId}`] = false;
    ledger[refundKey] = true;
    await distributedStore.del(`elx:credit:idemp:${generationId}`).catch(() => {});
    serverDb.setCreditLedger(ledger);

    if (userId.startsWith("guest-session-")) {
      const deviceKey = computeDeviceKey(req);
      const currentCredits = getGuestCredits(deviceKey);
      const newCredits = currentCredits + safeAmount;
      setGuestCredits(deviceKey, newCredits);

      const users = serverDb.getUsers();
      const idx = users.findIndex(u => u.id === userId);
      if (idx !== -1) {
        users[idx].creditsRemaining = newCredits;
        serverDb.setUsers(users);
      }
      console.log("CREDIT_REFUNDED_GUEST", generationId, newCredits);
      return { refunded: true, creditsRemaining: newCredits };
    }

    if (USE_SUPABASE) {
      try {
        const client = supabaseAdmin || supabase;
        const { data, error: fetchErr } = await client
          .from("users")
          .select("credits_remaining")
          .eq("id", userId)
          .maybeSingle();

        if (!fetchErr && data) {
          const newCredits = (data.credits_remaining ?? 0) + safeAmount;
          await client.from("users").update({ credits_remaining: newCredits }).eq("id", userId);
          await client.from("credit_ledger").insert({
            user_id: userId,
            amount: safeAmount,
            type: "refund",
            description: reason,
            request_id: generationId,
            created_at: new Date().toISOString()
          });
          const users = serverDb.getUsers();
          const idx = users.findIndex(u => u.id === userId);
          if (idx !== -1) {
            users[idx].creditsRemaining = newCredits;
            serverDb.setUsers(users);
          }
          console.log("SUPABASE_CREDIT_REFUNDED", generationId, newCredits);
          return { refunded: true, creditsRemaining: newCredits };
        }
      } catch (err) {
        console.error("[CREDIT_REFUND_SUPABASE_ERROR]", err);
      }
    }

    const users = serverDb.getUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx !== -1) {
      const enriched = await enrichUser(users[idx]);
      const currentCredits = enriched.creditsRemaining ?? 0;
      const newCredits = currentCredits + safeAmount;
      users[idx].creditsRemaining = newCredits;
      serverDb.setUsers(users);
      console.log("LOCAL_CREDIT_REFUNDED", generationId, newCredits);
      return { refunded: true, creditsRemaining: newCredits };
    }

    return { refunded: true };
  });
}

  return {
    getSupabaseCredits,
    getUserCreditSummary,
    getUserCredits,
    calculateRequiredCredits,
    checkCreditsBeforeGeneration,
    handleCreditDeductionOnSuccess,
    refundCreditOnFailure,
    deductQuizCredit
  };
}

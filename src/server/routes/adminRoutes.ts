import type { Express } from "express";
import { serverDb } from "../../serverDb";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { instituteStore } from "../../institute/instituteStore";
import { sanitizeUsersForClient } from "../../utils/userSerializer";
import { queryAdminAuditLogs } from "../../utils/adminAudit";
import type { Coupon, GeminiKeyConfig, Plan } from "../../types";

export interface IsUserSuperAdminDeps {
  useSupabase: boolean;
  isAdmin: (email: string | undefined, userObj?: any) => boolean;
}

export function createIsUserSuperAdmin(deps: IsUserSuperAdminDeps) {
  const { useSupabase: USE_SUPABASE, isAdmin } = deps;

async function isUserSuperAdmin(userId: string): Promise<boolean> {
  if (!userId || userId.startsWith("guest-session-")) return false;
  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbUser } = await client
        .from("users")
        .select("email, is_suspended, is_disabled, role_type")
        .eq("id", userId)
        .maybeSingle();
      if (dbUser) {
        if (dbUser.is_suspended || dbUser.is_disabled) return false;
        if (dbUser.role_type === 'super_admin' || (dbUser.email && isAdmin(dbUser.email))) {
          return true;
        }
      }
    } catch (_) {}
  }
  const localUser = serverDb.getUsers().find(u => u.id === userId);
  if (!localUser || localUser.isSuspended) return false;
  return localUser.role === 'admin' || localUser.roleType === 'super_admin' || isAdmin(localUser.email);
}

  return isUserSuperAdmin;
}

export interface AdminRouteDependencies {
  useSupabase: boolean;
  sessions: Record<string, string>;
  generateId: () => string;
  getMaxGuestCredits: () => number;
  getAuthUserId: (req: any) => Promise<string | null>;
  isAdmin: (email: string | undefined, userObj?: any) => boolean;
  isUserSuperAdmin: (userId: string) => Promise<boolean>;
  syncRulesFromSupabase: () => Promise<any>;
  saveRulesToSupabase: (rules: any) => Promise<void>;
  syncPlansFromSupabase: () => Promise<any>;
  savePlansToSupabase: (plans: any[]) => Promise<void>;
  syncCouponsFromSupabase: () => Promise<any>;
  saveCouponsToSupabase: (coupons: any[]) => Promise<void>;
}

export function registerAdminRoutes(app: Express, deps: AdminRouteDependencies) {
  const {
    useSupabase: USE_SUPABASE,
    sessions,
    generateId,
    getMaxGuestCredits,
    getAuthUserId,
    isAdmin,
    syncRulesFromSupabase,
    saveRulesToSupabase,
    syncPlansFromSupabase,
    savePlansToSupabase,
    syncCouponsFromSupabase,
    saveCouponsToSupabase
  } = deps;


async function verifyAdmin(req: any, res: any, next: any) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    console.log("ADMIN_ACCESS_DENIED");
    return res.status(401).json({ error: "Unauthorized access" });
  }

  let email: string | undefined = undefined;
  let isSuperAdminUser = false;
  let adminAccessLevel: 'full_access' | 'read_only' = 'full_access';

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbUser } = await client
        .from("users")
        .select("email, is_suspended, is_disabled, role_type, access_level")
        .eq("id", userId)
        .maybeSingle();
      if (dbUser) {
        if (dbUser.is_suspended || dbUser.is_disabled) {
          console.log("ADMIN_ACCESS_DENIED");
          return res.status(403).json({ error: "This account has been suspended by administration." });
        }
        email = dbUser.email;
        if (dbUser.role_type === 'super_admin' || isAdmin(dbUser.email)) {
          isSuperAdminUser = true;
        }
        if (dbUser.access_level === 'read_only') {
          adminAccessLevel = 'read_only';
        }
      }
    } catch (e) {
      console.error("verifyAdmin check failed:", e);
    }
  }

  if (!email) {
    const user = serverDb.getUsers().find(u => u.id === userId);
    if (user) {
      if (user.isSuspended) {
        console.log("ADMIN_ACCESS_DENIED");
        return res.status(403).json({ error: "This account has been suspended by administration." });
      }
      email = user.email;
      if (user.role === 'admin' || user.roleType === 'super_admin' || isAdmin(user.email)) {
        isSuperAdminUser = true;
      }
      if (user.accessLevel === 'read_only') {
        adminAccessLevel = 'read_only';
      }
    }
  }

  const localU = serverDb.getUsers().find(u => u.id === userId || (email && u.email?.toLowerCase() === email.toLowerCase()));
  if (localU?.accessLevel === 'read_only') {
    adminAccessLevel = 'read_only';
  }

  if (!email || (!isAdmin(email) && !isSuperAdminUser)) {
    console.log("ADMIN_ACCESS_DENIED");
    return res.status(403).json({ error: "Access Denied" });
  }

  console.log("ADMIN_ACCESS_GRANTED");
  req.adminUserId = userId;
  req.adminEmail = email;
  req.adminAccessLevel = adminAccessLevel;
  next();
}

function requireFullAdmin(req: any, res: any, next: any) {
  if (req.adminAccessLevel === "read_only") {
    return res.status(403).json({ 
      success: false,
      error: "Permission Denied: Your Super Admin account has Read-Only (Audit) access. System modifications, creations, and deletions are disabled." 
    });
  }
  next();
}

app.get("/api/admin/metrics", verifyAdmin, async (req, res) => {
  console.log("ADMIN_DASHBOARD_LOADED");
  
  // Calculate gamification stats first to use in both branches
  const gamMap = serverDb.getGamification();
  let gamTotalXp = 0;
  let gamLongestStreak = 0;
  let gamTotalCreditsRewarded = 0;
  let gamTotalBadgesIssued = 0;
  
  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      
      // 1. Total Users
      const { data: users, error: errU } = await client.from("users").select("id, name, email, created_at, credits_remaining, tier, is_suspended, is_disabled");
      const totalUsers = users ? users.length : 0;
      
      // 2. New Users Today
      const todayStart = new Date();
      todayStart.setHours(0,0,0,0);
      const newUsersToday = users ? users.filter((u: any) => new Date(u.created_at || u.id) >= todayStart).length : 0;
      
      // 3. Total Notes
      const { data: notes, error: errN } = await client.from("notes").select("id, is_deleted, is_public, created_at");
      const nonDeletedNotes = notes ? notes.filter((n: any) => !n.is_deleted) : [];
      const totalNotes = nonDeletedNotes.length;
      
      // 4. Total Quizzes
      const { data: quizzes, error: errQ } = await client.from("quizzes").select("id");
      const totalQuizzes = quizzes ? quizzes.length : 0;
      
      // 5. Total Mind Maps
      const { data: mindmaps, error: errM } = await client.from("mindmaps").select("id");
      const totalMindMaps = mindmaps ? mindmaps.length : 0;
      
      // 6. Total Flashcard Sets
      const { data: flashcardSets, error: errF } = await client.from("flashcard_sets").select("id");
      const totalFlashcardSets = flashcardSets ? flashcardSets.length : 0;
      
      // 7. Public Shared Notes
      const publicSharedNotes = nonDeletedNotes.filter((n: any) => n.is_public).length;
      
      // 8. Total Credits Used & 10. Total Ledger Entries
      const { data: ledger, error: errL } = await client.from("credit_ledger").select("amount, type");
      const totalLedgerEntries = ledger ? ledger.length : 0;
      const totalCreditsUsed = ledger ? ledger.filter((r: any) => r.amount < 0).reduce((sum, r) => sum + Math.abs(r.amount), 0) : 0;
      
      // 9. Total Credits Remaining
      const totalCreditsRemaining = users ? users.reduce((sum, u) => sum + (u.credits_remaining || 0), 0) : 0;

      // Compile gamification metrics
      const leaderboard: any[] = [];
      const allUsersList = users || [];
      allUsersList.forEach((u: any) => {
        const g = gamMap[u.id] || {
          xp: 0,
          level: 1,
          totalXp: 0,
          currentStreak: 0,
          longestStreak: 0,
          badges: [],
          creditRewards: []
        };
        gamTotalXp += g.totalXp || g.xp || 0;
        gamLongestStreak = Math.max(gamLongestStreak, g.longestStreak || g.currentStreak || 0);
        const rewardedAmount = (g.creditRewards || []).reduce((sum: number, r: any) => sum + (r.amount || 0), 0);
        gamTotalCreditsRewarded += rewardedAmount;
        gamTotalBadgesIssued += (g.badges || []).length;

        leaderboard.push({
          userId: u.id,
          name: u.name || u.email?.split("@")[0] || "Learner",
          email: u.email || "",
          xp: g.totalXp || g.xp || 0,
          level: g.level || 1,
          currentStreak: g.currentStreak || 0,
          longestStreak: g.longestStreak || 0,
          badgesCount: (g.badges || []).length
        });
      });

      leaderboard.sort((a, b) => b.xp - a.xp);
      const topLearners = leaderboard.slice(0, 10);
      
      return res.json({
        totalUsers,
        activeUsers: users ? users.filter((u: any) => !u.is_suspended && !u.is_disabled).length : 0, // for backwards compat
        revenue: (users ? users.filter((u: any) => u.tier && u.tier !== "Free").length : 0) * 29, // back compat
        notesGenerated: totalNotes, // back compat
        apiUsage: totalNotes * 4, // back compat
        metrics: {
          totalUsers,
          newUsersToday,
          totalNotes,
          totalQuizzes,
          totalMindMaps,
          totalFlashcardSets,
          publicSharedNotes,
          totalCreditsUsed,
          totalCreditsRemaining,
          totalLedgerEntries,
          gamTotalXp,
          gamLongestStreak,
          gamTotalCreditsRewarded,
          gamTotalBadgesIssued,
          leaderboard: topLearners
        }
      });
      
    } catch (e: any) {
      console.error("Supabase admin metrics error:", e);
      return res.status(500).json({ error: "Failed to fetch metrics from Supabase", details: e.message || e });
    }
  } else {
    // Local memory fallback
    const users = serverDb.getUsers();
    const notes = serverDb.getNotes().filter(n => !n.isDeleted && !n.isTestRender);
    const quizzes = serverDb.getQuizzes();
    const mindmaps = serverDb.getMindMaps();
    const flashcardSets = serverDb.getFlashcardSets();
    const ledger = serverDb.getCreditLedger();
    
    const totalLedgerEntries = Object.keys(ledger).length;
    const totalCreditsUsed = totalLedgerEntries * 2;
    const totalCreditsRemaining = users.reduce((sum, u) => sum + (u.creditsRemaining || 0), 0);
    const publicSharedNotes = notes.filter(n => n.isPublic).length;
    
    const todayStart = new Date();
    todayStart.setHours(0,0,0,0);
    const newUsersToday = users.filter(u => new Date(u.createdAt) >= todayStart).length;

    // Compile gamification metrics
    const leaderboard: any[] = [];
    users.forEach((u: any) => {
      const g = gamMap[u.id] || {
        xp: 0,
        level: 1,
        totalXp: 0,
        currentStreak: 0,
        longestStreak: 0,
        badges: [],
        creditRewards: []
      };
      gamTotalXp += g.totalXp || g.xp || 0;
      gamLongestStreak = Math.max(gamLongestStreak, g.longestStreak || g.currentStreak || 0);
      const rewardedAmount = (g.creditRewards || []).reduce((sum: number, r: any) => sum + (r.amount || 0), 0);
      gamTotalCreditsRewarded += rewardedAmount;
      gamTotalBadgesIssued += (g.badges || []).length;

      leaderboard.push({
        userId: u.id,
        name: u.name || u.email?.split("@")[0] || "Learner",
        email: u.email || "",
        xp: g.totalXp || g.xp || 0,
        level: g.level || 1,
        currentStreak: g.currentStreak || 0,
        longestStreak: g.longestStreak || 0,
        badgesCount: (g.badges || []).length
      });
    });

    leaderboard.sort((a, b) => b.xp - a.xp);
    const topLearners = leaderboard.slice(0, 10);
    
    return res.json({
      totalUsers: users.length,
      activeUsers: users.filter(u => !u.isSuspended).length,
      revenue: users.filter(u => u.plan && u.plan !== "Free").length * 29,
      notesGenerated: notes.length,
      apiUsage: notes.length * 4,
      metrics: {
        totalUsers: users.length,
        newUsersToday,
        totalNotes: notes.length,
        totalQuizzes: quizzes.length,
        totalMindMaps: mindmaps.length,
        totalFlashcardSets: flashcardSets.length,
        publicSharedNotes,
        totalCreditsUsed,
        totalCreditsRemaining,
        totalLedgerEntries,
        gamTotalXp,
        gamLongestStreak,
        gamTotalCreditsRewarded,
        gamTotalBadgesIssued,
        leaderboard: topLearners
      }
    });
  }
});

app.get("/api/admin/users", verifyAdmin, async (req, res) => {
  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client.from("users").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      
      const realUsers = (data || []).filter(u => u.email && !u.email.endsWith("@guest.local") && !u.email.includes("@guest.local") && u.name !== "Guest User");

      const mappedUsers = realUsers.map(u => ({
        id: u.id,
        name: u.name || "",
        email: u.email,
        role: isAdmin(u.email) ? "admin" : "user",
        plan: u.tier || "Free",
        createdAt: u.created_at,
        isSuspended: u.is_suspended || u.is_disabled || false,
        creditsRemaining: u.credits_remaining ?? 0
      }));
      return res.json({ users: sanitizeUsersForClient(mappedUsers) });
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  } else {
    const realUsers = sanitizeUsersForClient(
      serverDb
        .getUsers()
        .filter(u => u.email && !u.email.endsWith("@guest.local") && !u.email.includes("@guest.local"))
    );
    res.json({ users: realUsers });
  }
});

app.get("/api/admin/users-list", verifyAdmin, async (req, res) => {
  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;

      const { data: dbUsers, error: uErr } = await client.from("users").select("*").order("created_at", { ascending: false });
      if (uErr) throw uErr;
      
      const realUsers = (dbUsers || []).filter(u => u.email && !u.email.endsWith("@guest.local") && !u.email.includes("@guest.local") && u.name !== "Guest User");

      const { data: dbNotes } = await client.from("notes").select("user_id, is_deleted");
      const { data: dbQuizzes } = await client.from("quizzes").select("user_id");
      const { data: dbMindmaps } = await client.from("mindmaps").select("user_id");
      const { data: dbFlashcardSets } = await client.from("flashcard_sets").select("user_id");
      


      const notesByUserId = (dbNotes || []).reduce((acc: any, note: any) => {
        if (!note.is_deleted) {
          acc[note.user_id] = (acc[note.user_id] || 0) + 1;
        }
        return acc;
      }, {});
      
      const quizzesByUserId = (dbQuizzes || []).reduce((acc: any, quiz: any) => {
        acc[quiz.user_id] = (acc[quiz.user_id] || 0) + 1;
        return acc;
      }, {});
      
      const mindmapsByUserId = (dbMindmaps || []).reduce((acc: any, mm: any) => {
        acc[mm.user_id] = (acc[mm.user_id] || 0) + 1;
        return acc;
      }, {});
      
      const flashcardSetsByUserId = (dbFlashcardSets || []).reduce((acc: any, fc: any) => {
        acc[fc.user_id] = (acc[fc.user_id] || 0) + 1;
        return acc;
      }, {});
      
      const institutes = instituteStore.getInstitutes();
      const members = instituteStore.getMembers();

      const usersList = realUsers.map(u => {
        let roleType = u.role_type || (isAdmin(u.email) ? 'super_admin' : 'normal_user');
        let affiliation = u.affiliation || 'B2C';
        let accessLevel = u.access_level || 'full_access';

        // Cross-reference with institute members
        const member = members.find(m => m.userId === u.id || (m.email && u.email && m.email.toLowerCase() === u.email.toLowerCase()));
        if (member) {
          roleType = member.role;
          const inst = institutes.find(i => i.id === member.instituteId);
          if (inst) {
            affiliation = inst.name;
          }
        } else if (isAdmin(u.email) || roleType === 'super_admin') {
          roleType = 'super_admin';
          affiliation = 'B2C';
          accessLevel = u.access_level || 'full_access';
        }

        return {
          id: u.id,
          name: u.name || "",
          email: u.email,
          role: roleType === 'super_admin' ? 'admin' : 'user',
          roleType,
          affiliation,
          accessLevel,
          plan: u.tier || "Free",
          creditsRemaining: u.credits_remaining ?? 0,
          createdAt: u.created_at,
          isSuspended: u.is_suspended || u.is_disabled || false,
          totalNotes: notesByUserId[u.id] || 0,
          totalQuiz: quizzesByUserId[u.id] || 0,
          totalMindMaps: mindmapsByUserId[u.id] || 0,
          totalFlashcards: flashcardSetsByUserId[u.id] || 0
        };
      });
      
      return res.json({ success: true, users: sanitizeUsersForClient(usersList) });
      
    } catch (e: any) {
      console.error("Supabase user-list fetch error:", e);
      return res.status(500).json({ error: "Failed to fetch users list", details: e.message || e });
    }
  } else {
    const localUsers = serverDb.getUsers();
    const institutes = instituteStore.getInstitutes();
    const members = instituteStore.getMembers();
    const notes = serverDb.getNotes().filter(n => !n.isDeleted && !n.isTestRender);
    const quizzes = serverDb.getQuizzes();
    const mindmaps = serverDb.getMindMaps();
    const flashcardSets = serverDb.getFlashcardSets();
    
    const usersList = localUsers.map(u => {
      let roleType = u.roleType || (isAdmin(u.email) ? 'super_admin' : (u.role === 'admin' ? 'super_admin' : 'normal_user'));
      let affiliation = u.affiliation || 'B2C';
      let accessLevel = u.accessLevel || 'full_access';

      const member = members.find(m => m.userId === u.id || (m.email && u.email && m.email.toLowerCase() === u.email.toLowerCase()));
      if (member) {
        roleType = member.role;
        const inst = institutes.find(i => i.id === member.instituteId);
        if (inst) affiliation = inst.name;
      } else if (isAdmin(u.email) || roleType === 'super_admin') {
        roleType = 'super_admin';
        affiliation = 'B2C';
      }

      return {
        id: u.id,
        name: u.name || "",
        email: u.email,
        role: roleType === 'super_admin' ? 'admin' : 'user',
        roleType,
        affiliation,
        accessLevel,
        plan: u.plan || "Free",
        creditsRemaining: u.creditsRemaining ?? 0,
        createdAt: u.createdAt,
        isSuspended: u.isSuspended || false,
        totalNotes: notes.filter(n => n.userId === u.id).length,
        totalQuiz: quizzes.filter(q => q.userId === u.id).length,
        totalMindMaps: mindmaps.filter(m => m.userId === u.id).length,
        totalFlashcards: flashcardSets.filter(fc => fc.userId === u.id).length
      };
    });
    
    return res.json({ success: true, users: sanitizeUsersForClient(usersList) });
  }
});

app.post("/api/admin/users/action", verifyAdmin, requireFullAdmin, async (req, res) => {
  const { action, targetUserId, creditsChange, assignPlan } = req.body;
  if (!targetUserId) {
    return res.status(400).json({ error: "Missing targetUserId" });
  }

  // Guard read-only super admin permissions
  if ((req as any).adminAccessLevel === "read_only" && ["delete", "assign-role", "update-credits", "change-tier", "suspend", "activate", "assign-plan"].includes(action)) {
    return res.status(403).json({ error: "Permission Denied: Your account has Read-Only audit access. Modifications are disabled." });
  }

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;

      if (action === "delete") {
        // 1. Immediately revoke active session & refresh tokens
        serverDb.revokeUserSessions(targetUserId);

        // 2. Delete user from Supabase Auth
        if (supabaseAdmin?.auth?.admin) {
          try {
            await supabaseAdmin.auth.admin.deleteUser(targetUserId);
            console.log("Deleted user from Supabase Auth:", targetUserId);
          } catch (delAuthErr) {
            console.error("Error deleting user from Supabase Auth:", delAuthErr);
          }
        }

        // 3. Clear user data across tables
        try {
          await client.from("credit_ledger").delete().eq("user_id", targetUserId);
          await client.from("notes").delete().eq("user_id", targetUserId);
          await client.from("quizzes").delete().eq("user_id", targetUserId);
          await client.from("mindmaps").delete().eq("user_id", targetUserId);
          await client.from("flashcard_sets").delete().eq("user_id", targetUserId);
        } catch (rErr) {
          console.warn("Non-fatal error clearing related tables for user:", rErr);
        }

        // 4. Delete user from public.users table
        const { error: deleteErr } = await client
          .from("users")
          .delete()
          .eq("id", targetUserId);
          
        if (deleteErr) console.error("Error deleting from public.users:", deleteErr);

        // 5. Delete from local serverDb memory store
        const newLocalUsers = serverDb.getUsers().filter(u => u.id !== targetUserId);
        serverDb.setUsers(newLocalUsers);

        return res.json({ success: true, message: "User deleted successfully" });
      }
      
      const { data: dbUser, error: fetchErr } = await client
        .from("users")
        .select("*")
        .eq("id", targetUserId)
        .maybeSingle();
        
      if (fetchErr || !dbUser) {
        if (action === "suspend" || action === "activate") {
          // Fallback for Auth or local memory
          if (supabaseAdmin?.auth?.admin) {
            try {
              await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
                ban_duration: action === "suspend" ? "876000h" : "none"
              });
            } catch (e) {}
          }
          const localUsers = serverDb.getUsers();
          const localU = localUsers.find(u => u.id === targetUserId);
          if (localU) {
            localU.isSuspended = action === "suspend";
            serverDb.setUsers(localUsers);
          }
          return res.json({ success: true, message: `User ${action}ed successfully` });
        }
        return res.status(404).json({ error: "Target profile not found" });
      }
      
      if (action === "update-credits" && typeof creditsChange === "number") {
        const oldCredits = dbUser.credits_remaining ?? 0;
        const newCredits = oldCredits + creditsChange;
        
        const { error: updateErr } = await client
          .from("users")
          .update({ credits_remaining: newCredits })
          .eq("id", targetUserId);
          
        if (updateErr) throw updateErr;
        console.log("ADMIN_USER_CREDITS_UPDATED");
        
        const ledgerPayload = {
          user_id: targetUserId,
          amount: creditsChange,
          type: "admin_adjustment",
          description: creditsChange >= 0 ? `Admin added ${creditsChange} credits` : `Admin removed ${Math.abs(creditsChange)} credits`,
          created_at: new Date().toISOString(),
          feature_type: "Admin Adjustment",
          source_type: "Admin Panel"
        };
        
        const { error: ledgerErr } = await client
          .from("credit_ledger")
          .insert(ledgerPayload);
          
        if (ledgerErr) {
          console.error("Ledger creation error:", ledgerErr);
        } else {
          console.log("ADMIN_LEDGER_ROW_CREATED");
        }
        
        return res.json({ success: true, message: "Credits updated successfully", creditsRemaining: newCredits });
      }
      
      if (action === "change-tier" && assignPlan) {
        const { error: updateErr } = await client
          .from("users")
          .update({ tier: assignPlan })
          .eq("id", targetUserId);
          
        if (updateErr) throw updateErr;

        if (assignPlan !== "Free" && assignPlan.toLowerCase() !== "free") {
          const plans = serverDb.getPlans();
          const p = plans.find(pl => pl.id.toLowerCase() === assignPlan.toLowerCase() || pl.name.toLowerCase().includes(assignPlan.toLowerCase()));
          const price = p ? p.price : (assignPlan === "Monthly" ? 29 : assignPlan === "Yearly" ? 99 : assignPlan === "Lifetime" ? 199 : 29);
          if (price > 0) {
                      }
        }

        return res.json({ success: true, message: `Tier changed to ${assignPlan}` });
      }
      
      if (action === "suspend") {
        const { error: updateErr } = await client
          .from("users")
          .update({ is_suspended: true, is_disabled: true })
          .eq("id", targetUserId);
          
        if (updateErr) throw updateErr;

        // Immediately revoke active sessions & refresh tokens
        serverDb.revokeUserSessions(targetUserId);

        if (supabaseAdmin?.auth?.admin) {
          try {
            await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
              ban_duration: "876000h"
            });
          } catch (banErr) {
            console.error("Error banning user in Supabase Auth:", banErr);
          }
        }

        const localUsers = serverDb.getUsers();
        const localU = localUsers.find(u => u.id === targetUserId);
        if (localU) {
          localU.isSuspended = true;
          serverDb.setUsers(localUsers);
        }

        return res.json({ success: true, message: "User suspended successfully" });
      }
      
      if (action === "activate") {
        const { error: updateErr } = await client
          .from("users")
          .update({ is_suspended: false, is_disabled: false })
          .eq("id", targetUserId);
          
        if (updateErr) throw updateErr;

        if (supabaseAdmin?.auth?.admin) {
          try {
            await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
              ban_duration: "none"
            });
          } catch (unbanErr) {
            console.error("Error unbanning user in Supabase Auth:", unbanErr);
          }
        }

        const localUsers = serverDb.getUsers();
        const localU = localUsers.find(u => u.id === targetUserId);
        if (localU) {
          localU.isSuspended = false;
          serverDb.setUsers(localUsers);
        }

        return res.json({ success: true, message: "User activated successfully" });
      }
      
      if (action === "assign-plan" && assignPlan) {
        const { error: updateErr } = await client
          .from("users")
          .update({ tier: assignPlan })
          .eq("id", targetUserId);
          
        if (updateErr) throw updateErr;
        return res.json({ success: true, message: "Tier changed successfully" });
      }

      if (action === "assign-role") {
        const { newRoleType, instituteId, accessLevel } = req.body;
        if (!newRoleType || !['super_admin', 'institute_admin', 'normal_user'].includes(newRoleType)) {
          return res.status(400).json({ error: "Invalid roleType specified. Allowed: super_admin, institute_admin, normal_user" });
        }

        let finalAffiliation = 'B2C';
        let finalAccessLevel: 'full_access' | 'read_only' = accessLevel === 'read_only' ? 'read_only' : 'full_access';
        let finalRole: 'admin' | 'user' = 'user';

        if (newRoleType === 'super_admin') {
          finalRole = 'admin';
          finalAffiliation = 'B2C';
          const currentMembers = instituteStore.getMembers().filter(m => m.userId !== targetUserId && m.email?.toLowerCase() !== dbUser.email?.toLowerCase());
          instituteStore.setMembers(currentMembers);
        } else if (newRoleType === 'institute_admin') {
          finalRole = 'user';
          if (!instituteId) {
            return res.status(400).json({ error: "Please select an institute to assign this user as Institute Admin." });
          }
          const inst = instituteStore.getInstitutes().find(i => i.id === instituteId);
          if (!inst) {
            return res.status(404).json({ error: "Selected institute was not found." });
          }
          finalAffiliation = inst.name;

          const currentMembers = instituteStore.getMembers();
          const existingMemIdx = currentMembers.findIndex(m => m.userId === targetUserId || (m.email && dbUser.email && m.email.toLowerCase() === dbUser.email.toLowerCase()));
          if (existingMemIdx >= 0) {
            currentMembers[existingMemIdx].role = 'institute_admin';
            currentMembers[existingMemIdx].instituteId = inst.id;
          } else {
            currentMembers.push({
              id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              instituteId: inst.id,
              userId: targetUserId,
              role: 'institute_admin',
              name: dbUser.name || 'Institute Admin',
              loginId: `ELX-${inst.code || 'ADM'}-${Math.floor(1000 + Math.random() * 9000)}`,
              email: dbUser.email,
              batchIds: [],
              status: 'active',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            });
          }
          instituteStore.setMembers(currentMembers);
        } else if (newRoleType === 'normal_user') {
          finalRole = 'user';
          finalAffiliation = 'B2C';
          finalAccessLevel = 'full_access';
          const currentMembers = instituteStore.getMembers().filter(m => m.userId !== targetUserId && m.email?.toLowerCase() !== dbUser.email?.toLowerCase());
          instituteStore.setMembers(currentMembers);
        }

        try {
          const { error: roleUpdateErr } = await client
            .from("users")
            .update({
              role_type: newRoleType,
              affiliation: finalAffiliation,
              access_level: finalAccessLevel
            })
            .eq("id", targetUserId);

          if (roleUpdateErr) {
            console.warn("[assign-role] Supabase update warning:", roleUpdateErr);
          }
        } catch (sbErr) {
          console.warn("[assign-role] Supabase exception:", sbErr);
        }

        const localUsers = serverDb.getUsers();
        const localUser = localUsers.find(u => u.id === targetUserId || u.email?.toLowerCase() === dbUser.email?.toLowerCase());
        if (localUser) {
          localUser.role = finalRole;
          localUser.roleType = newRoleType;
          localUser.affiliation = finalAffiliation;
          localUser.accessLevel = finalAccessLevel;
          serverDb.setUsers(localUsers);
        }

        return res.json({
          success: true,
          message: `User role successfully updated to ${newRoleType === 'super_admin' ? 'Super Admin' : (newRoleType === 'institute_admin' ? `Institute Admin (${finalAffiliation})` : 'Normal B2C User')}`,
          user: {
            id: targetUserId,
            roleType: newRoleType,
            affiliation: finalAffiliation,
            accessLevel: finalAccessLevel
          }
        });
      }

      return res.status(400).json({ error: "Unsupported action" });
      
    } catch (e: any) {
      console.error("Supabase user action error:", e);
      return res.status(500).json({ error: e.message });
    }
  } else {
    const users = serverDb.getUsers();
    const idx = users.findIndex(u => u.id === targetUserId);
    if (idx === -1) return res.status(404).json({ error: "Target study profile not found" });
    
    if (action === "update-credits" && typeof creditsChange === "number") {
      const oldCredits = users[idx].creditsRemaining ?? 0;
      users[idx].creditsRemaining = oldCredits + creditsChange;
      serverDb.setUsers(users);
      console.log("ADMIN_USER_CREDITS_UPDATED");
      console.log("ADMIN_LEDGER_ROW_CREATED");
      return res.json({ success: true, message: "Credits updated locally", creditsRemaining: users[idx].creditsRemaining });
    }
    
    if (action === "change-tier" && assignPlan) {
      users[idx].plan = assignPlan;
      serverDb.setUsers(users);
      return res.json({ success: true, message: `Tier changed to ${assignPlan}` });
    }
    
    if (action === "suspend") {
      users[idx].isSuspended = true;
      serverDb.revokeUserSessions(targetUserId);
      serverDb.setUsers(users);
      return res.json({ success: true, message: "User suspended locally" });
    }
    
    if (action === "activate") {
      users[idx].isSuspended = false;
      serverDb.setUsers(users);
      return res.json({ success: true, message: "User activated locally" });
    }
    
    if (action === "assign-plan" && assignPlan) {
      users[idx].plan = assignPlan;
      serverDb.setUsers(users);
      return res.json({ success: true, message: "Tier changed locally" });
    }

    if (action === "delete") {
      serverDb.revokeUserSessions(targetUserId);
      users.splice(idx, 1);
      serverDb.setUsers(users);
      return res.json({ success: true, message: "User deleted locally" });
    }

    if (action === "assign-role") {
      const { newRoleType, instituteId, accessLevel } = req.body;
      if (!newRoleType || !['super_admin', 'institute_admin', 'normal_user'].includes(newRoleType)) {
        return res.status(400).json({ error: "Invalid roleType specified. Allowed: super_admin, institute_admin, normal_user" });
      }

      let finalAffiliation = 'B2C';
      let finalAccessLevel: 'full_access' | 'read_only' = accessLevel === 'read_only' ? 'read_only' : 'full_access';
      let finalRole: 'admin' | 'user' = 'user';

      if (newRoleType === 'super_admin') {
        finalRole = 'admin';
        finalAffiliation = 'B2C';
        const currentMembers = instituteStore.getMembers().filter(m => m.userId !== targetUserId && m.email?.toLowerCase() !== users[idx].email?.toLowerCase());
        instituteStore.setMembers(currentMembers);
      } else if (newRoleType === 'institute_admin') {
        finalRole = 'user';
        if (!instituteId) {
          return res.status(400).json({ error: "Please select an institute to assign this user as Institute Admin." });
        }
        const inst = instituteStore.getInstitutes().find(i => i.id === instituteId);
        if (!inst) {
          return res.status(404).json({ error: "Selected institute was not found." });
        }
        finalAffiliation = inst.name;

        const currentMembers = instituteStore.getMembers();
        const existingMemIdx = currentMembers.findIndex(m => m.userId === targetUserId || (m.email && users[idx].email && m.email.toLowerCase() === users[idx].email.toLowerCase()));
        if (existingMemIdx >= 0) {
          currentMembers[existingMemIdx].role = 'institute_admin';
          currentMembers[existingMemIdx].instituteId = inst.id;
        } else {
          currentMembers.push({
            id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            instituteId: inst.id,
            userId: targetUserId,
            role: 'institute_admin',
            name: users[idx].name || 'Institute Admin',
            loginId: `ELX-${inst.code || 'ADM'}-${Math.floor(1000 + Math.random() * 9000)}`,
            email: users[idx].email,
            batchIds: [],
            status: 'active',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          });
        }
        instituteStore.setMembers(currentMembers);
      } else if (newRoleType === 'normal_user') {
        finalRole = 'user';
        finalAffiliation = 'B2C';
        finalAccessLevel = 'full_access';
        const currentMembers = instituteStore.getMembers().filter(m => m.userId !== targetUserId && m.email?.toLowerCase() !== users[idx].email?.toLowerCase());
        instituteStore.setMembers(currentMembers);
      }

      users[idx].role = finalRole;
      users[idx].roleType = newRoleType;
      users[idx].affiliation = finalAffiliation;
      users[idx].accessLevel = finalAccessLevel;
      serverDb.setUsers(users);

      return res.json({
        success: true,
        message: `User role successfully updated to ${newRoleType === 'super_admin' ? 'Super Admin' : (newRoleType === 'institute_admin' ? `Institute Admin (${finalAffiliation})` : 'Normal B2C User')}`,
        user: {
          id: targetUserId,
          roleType: newRoleType,
          affiliation: finalAffiliation,
          accessLevel: finalAccessLevel
        }
      });
    }
    
    return res.status(400).json({ error: "Unsupported local action" });
  }
});

app.post("/api/admin/users/assign-role", verifyAdmin, requireFullAdmin, async (req, res, next) => {
  req.body.action = "assign-role";
  // Call the same logic by redirecting body action
  const actionHandler = (app as any)._router.stack.find((layer: any) => layer.route && layer.route.path === '/api/admin/users/action' && layer.route.methods.post);
  if (actionHandler) {
    return actionHandler.handle(req, res, next);
  }
  return res.status(404).json({ error: "Endpoint not mapped" });
});

app.get("/api/admin/content-list", verifyAdmin, async (req, res) => {
  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      
      const { data: dbUsers } = await client.from("users").select("id, email");
      const userMap = (dbUsers || []).reduce((acc: any, u: any) => {
        acc[u.id] = u.email;
        return acc;
      }, {});
      
      const { data: dbNotes } = await client.from("notes").select("id, user_id, title, created_at, is_deleted, is_public, share_id");
      const { data: dbQuizzes } = await client.from("quizzes").select("id, user_id, title, created_at");
      const { data: dbMindmaps } = await client.from("mindmaps").select("id, user_id, title, created_at");
      const { data: dbFlashcards } = await client.from("flashcard_sets").select("id, user_id, title, created_at");
      
      const notesList = (dbNotes || []).map(n => ({
        id: n.id,
        title: n.title || "YouTube Video Notes",
        userId: n.user_id,
        userEmail: userMap[n.user_id] || "unknown@user.com",
        createdAt: n.created_at,
        isDeleted: n.is_deleted || false,
        featureType: "Note",
        isPublic: n.is_public || false,
        shareSlug: n.share_id || ""
      }));
      
      const quizzesList = (dbQuizzes || []).map(q => ({
        id: q.id,
        title: q.title || "Topic Practice Test",
        userId: q.user_id,
        userEmail: userMap[q.user_id] || "unknown@user.com",
        createdAt: q.created_at,
        isDeleted: false,
        featureType: "Quiz"
      }));
      
      const mindmapsList = (dbMindmaps || []).map(m => ({
        id: m.id,
        title: m.title || "AI Mind Map",
        userId: m.user_id,
        userEmail: userMap[m.user_id] || "unknown@user.com",
        createdAt: m.created_at,
        isDeleted: false,
        featureType: "Mind Map"
      }));
      
      const flashcardsList = (dbFlashcards || []).map(f => ({
        id: f.id,
        title: f.title || "AI Flashcards Set",
        userId: f.user_id,
        userEmail: userMap[f.user_id] || "unknown@user.com",
        createdAt: f.created_at,
        isDeleted: false,
        featureType: "Flashcards"
      }));
      
      const publicSharesList = notesList.filter(n => n.isPublic && !n.isDeleted).map(n => ({
        ...n,
        title: `${n.title} (Slug: ${n.shareSlug})`,
        featureType: "Public Share"
      }));
      
      return res.json({
        success: true,
        notes: notesList,
        quizzes: quizzesList,
        mindmaps: mindmapsList,
        flashcards: flashcardsList,
        publicShares: publicSharesList
      });
      
    } catch (e: any) {
      console.error("Supabase admin content fetch error:", e);
      return res.status(500).json({ error: "Failed to fetch content list", details: e.message || e });
    }
  } else {
    const users = serverDb.getUsers();
    const userMap = users.reduce((acc: any, u: any) => {
      acc[u.id] = u.email;
      return acc;
    }, {});
    
    const notes = serverDb.getNotes().filter(n => !n.isTestRender);
    const quizzes = serverDb.getQuizzes();
    const mindmaps = serverDb.getMindMaps();
    const flashcards = serverDb.getFlashcardSets();
    
    const notesList = notes.map(n => ({
      id: n.id,
      title: n.title,
      userId: n.userId,
      userEmail: userMap[n.userId] || "unknown@user.com",
      createdAt: n.date,
      isDeleted: n.isDeleted || false,
      featureType: "Note",
      isPublic: n.isPublic || false,
      shareSlug: n.shareSlug || ""
    }));
    
    const quizzesList = quizzes.map(q => ({
      id: q.id,
      title: q.title,
      userId: q.userId,
      userEmail: userMap[q.userId] || "unknown@user.com",
      createdAt: q.createdAt,
      isDeleted: false,
      featureType: "Quiz"
    }));
    
    const mindmapsList = mindmaps.map(m => ({
      id: m.id,
      title: m.title,
      userId: m.userId,
      userEmail: userMap[m.userId] || "unknown@user.com",
      createdAt: m.createdAt,
      isDeleted: false,
      featureType: "Mind Map"
    }));
    
    const flashcardsList = flashcards.map(f => ({
      id: f.id,
      title: f.title || f.videoTitle || "Untitled Flashcards",
      userId: f.userId,
      userEmail: userMap[f.userId] || "unknown@user.com",
      createdAt: f.createdAt,
      isDeleted: false,
      featureType: "Flashcards"
    }));
    
    const publicSharesList = notesList.filter(n => n.isPublic && !n.isDeleted).map(n => ({
      ...n,
      featureType: "Public Share"
    }));
    
    return res.json({
      success: true,
      notes: notesList,
      quizzes: quizzesList,
      mindmaps: mindmapsList,
      flashcards: flashcardsList,
      publicShares: publicSharesList
    });
  }
});

app.post("/api/admin/content/delete", verifyAdmin, requireFullAdmin, async (req, res) => {
  const { id, featureType } = req.body;
  if (!id || !featureType) {
    return res.status(400).json({ error: "Missing id or featureType" });
  }
  
  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      
      if (featureType === "Note" || featureType === "Public Share") {
        const { error } = await client
          .from("notes")
          .update({ is_deleted: true, is_public: false })
          .eq("id", id);
          
        if (error) throw error;
        return res.json({ success: true, message: "Note deleted successfully (soft-delete)" });
      }
      
      if (featureType === "Quiz") {
        const { error } = await client
          .from("quizzes")
          .delete()
          .eq("id", id);
          
        if (error) throw error;
        return res.json({ success: true, message: "Quiz deleted successfully" });
      }
      
      if (featureType === "Mind Map") {
        const { error } = await client
          .from("mindmaps")
          .delete()
          .eq("id", id);
          
        if (error) throw error;
        return res.json({ success: true, message: "Mind Map deleted successfully" });
      }
      
      if (featureType === "Flashcards") {
        const { error } = await client
          .from("flashcard_sets")
          .delete()
          .eq("id", id);
          
        if (error) throw error;
        return res.json({ success: true, message: "Flashcards deleted successfully" });
      }
      
      return res.status(400).json({ error: "Unsupported feature type" });
      
    } catch (e: any) {
      console.error("Supabase delete content error:", e);
      return res.status(500).json({ error: e.message });
    }
  } else {
    if (featureType === "Note" || featureType === "Public Share") {
      const notes = serverDb.getNotes();
      const idx = notes.findIndex(n => n.id === id);
      if (idx !== -1) {
        notes[idx].isDeleted = true;
        notes[idx].isPublic = false;
        serverDb.setNotes(notes);
      }
      return res.json({ success: true, message: "Note deleted locally" });
    }
    
    if (featureType === "Quiz") {
      const quizzes = serverDb.getQuizzes();
      const filtered = quizzes.filter(q => q.id !== id);
      serverDb.setQuizzes(filtered);
      return res.json({ success: true, message: "Quiz deleted locally" });
    }
    
    if (featureType === "Mind Map") {
      const mindmaps = serverDb.getMindMaps();
      const filtered = mindmaps.filter(m => m.id !== id);
      serverDb.setMindMaps(filtered);
      return res.json({ success: true, message: "Mind Map deleted locally" });
    }
    
    if (featureType === "Flashcards") {
      const flashcards = serverDb.getFlashcardSets();
      const filtered = flashcards.filter(f => f.id !== id);
      serverDb.setFlashcardSets(filtered);
      return res.json({ success: true, message: "Flashcards deleted locally" });
    }
    
    return res.status(400).json({ error: "Unsupported feature type" });
  }
});

app.get("/api/admin/ledger-list", verifyAdmin, async (req, res) => {
  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      
      const { data: dbUsers } = await client.from("users").select("id, email");
      const userMap = (dbUsers || []).reduce((acc: any, u: any) => {
        acc[u.id] = u.email;
        return acc;
      }, {});
      
      const { data: dbLedger, error: lErr } = await client
        .from("credit_ledger")
        .select("*")
        .order("created_at", { ascending: false });
        
      if (lErr) throw lErr;
      
      const mappedLedger = (dbLedger || []).map(row => ({
        id: row.id,
        userEmail: userMap[row.user_id] || "unknown@user.com",
        featureType: row.feature_type || "General",
        amount: row.amount,
        type: row.type || (row.amount < 0 ? "deduction" : "grant"),
        description: row.description || "",
        createdAt: row.created_at,
        resourceTitle: row.resource_title || null,
        resourceId: row.resource_id || null
      }));
      
      return res.json({ success: true, ledger: mappedLedger });
      
    } catch (e: any) {
      console.error("Supabase ledger list error:", e);
      return res.status(500).json({ error: "Failed to fetch credit ledger", details: e.message || e });
    }
  } else {
    const users = serverDb.getUsers();
    const ledger = [
      {
        id: "l-1",
        userEmail: users[0]?.email || "ayusheditz63@gmail.com",
        featureType: "Note",
        amount: -2,
        type: "deduction",
        description: "Credit deducted for Detailed Notes",
        createdAt: new Date().toISOString(),
        resourceTitle: "React Dynamic Routing Tutorial"
      }
    ];
    return res.json({ success: true, ledger });
  }
});



app.get("/api/plans", async (req, res) => {
  await syncPlansFromSupabase();
  res.json({ success: true, plans: serverDb.getPlans() });
});

app.get("/api/public-rules", async (req, res) => {
  await syncRulesFromSupabase();
  const rules = serverDb.getRules();
  const guestTrialCredits = getMaxGuestCredits();
  res.json({ success: true, rules, guestTrialCredits, plans: serverDb.getPlans() });
});

app.get("/api/coupons", async (req, res) => {
  await syncCouponsFromSupabase();
  res.json({ success: true, coupons: serverDb.getCoupons() });
});

app.post("/api/admin/plans/update", verifyAdmin, requireFullAdmin, async (req, res) => {
  const { plans } = req.body;
  if (Array.isArray(plans)) {
    serverDb.setPlans(plans);
    await savePlansToSupabase(plans);
  }
  res.json({ success: true, plans: serverDb.getPlans() });
});

app.post("/api/admin/coupons/save", verifyAdmin, requireFullAdmin, async (req, res) => {
  const { code, discountType, discountValue, expiryDate, usageLimit } = req.body;

  if (!code || !discountType) {
    return res.status(400).json({ error: "Code and discount properties are required" });
  }

  const coupons = serverDb.getCoupons();
  const upperCode = code.toUpperCase();
  const existingIdx = coupons.findIndex(c => c.code.toUpperCase() === upperCode);

  const tempCoupon: Coupon = {
    id: existingIdx !== -1 && coupons[existingIdx].id ? coupons[existingIdx].id : upperCode,
    code: upperCode,
    discountType,
    discountValue: Number(discountValue),
    expiryDate: expiryDate || "2027-12-31",
    usageLimit: Number(usageLimit) || 100,
    usageCount: existingIdx !== -1 ? coupons[existingIdx].usageCount : 0,
  };

  if (existingIdx !== -1) {
    coupons[existingIdx] = tempCoupon;
  } else {
    coupons.push(tempCoupon);
  }

  serverDb.setCoupons(coupons);
  await saveCouponsToSupabase(coupons);
  res.json({ success: true, coupons });
});

app.post("/api/admin/coupons/delete", verifyAdmin, requireFullAdmin, async (req, res) => {
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: "Code is required" });

  const upperCode = String(code).toUpperCase();
  const coupons = serverDb.getCoupons().filter(c => c.code.toUpperCase() !== upperCode);
  serverDb.setCoupons(coupons);

  if (USE_SUPABASE) {
    const client = supabaseAdmin || supabase;
    try {
      await client.from("coupons").delete().ilike("code", upperCode);
    } catch (e: any) {
      console.warn("[SUPABASE_SYNC] Error deleting coupon from Supabase coupons table:", e?.message || e);
    }
  }

  await saveCouponsToSupabase(coupons);
  res.json({ success: true, coupons });
});

app.post("/api/admin/rules/update", verifyAdmin, requireFullAdmin, async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const admin = serverDb.getUsers().find(u => u.id === userId && u.role === "admin");
  if (!admin && !isAdmin(serverDb.getUsers().find(u => u.id === userId)?.email || "")) {
    return res.status(403).json({ error: "Forbidden: Admin access required" });
  }

  const {
    noteGenerationCost,
    pdfExportCost,
    handwrittenNoteCost,
    quizGenerationCost,
    mindMapCost,
    flashcardCost,
    aiTeacherCost,
    summaryAuditCost,
    ytCredits30,
    ytCredits60,
    ytCredits90,
    ytCredits120,
    audioCredits30,
    audioCredits60,
    audioCredits90,
    audioCredits120,
    recCredits30,
    recCredits60,
    recCredits90,
    recCredits120
  } = req.body;

  const currentRules = serverDb.getRules() || {};
  const updatedRules = {
    ...currentRules,
    ...(noteGenerationCost !== undefined ? { noteGenerationCost: Number(noteGenerationCost) } : {}),
    ...(pdfExportCost !== undefined ? { pdfExportCost: Number(pdfExportCost) } : {}),
    ...(handwrittenNoteCost !== undefined ? { handwrittenNoteCost: Number(handwrittenNoteCost) } : {}),
    ...(quizGenerationCost !== undefined ? { quizGenerationCost: Number(quizGenerationCost) } : {}),
    ...(mindMapCost !== undefined ? { mindMapCost: Number(mindMapCost) } : {}),
    ...(flashcardCost !== undefined ? { flashcardCost: Number(flashcardCost) } : {}),
    ...(aiTeacherCost !== undefined ? { aiTeacherCost: Number(aiTeacherCost) } : {}),
    ...(summaryAuditCost !== undefined ? { summaryAuditCost: Number(summaryAuditCost) } : {}),
    ...(ytCredits30 !== undefined ? { ytCredits30: Number(ytCredits30) } : {}),
    ...(ytCredits60 !== undefined ? { ytCredits60: Number(ytCredits60) } : {}),
    ...(ytCredits90 !== undefined ? { ytCredits90: Number(ytCredits90) } : {}),
    ...(ytCredits120 !== undefined ? { ytCredits120: Number(ytCredits120) } : {}),
    ...(audioCredits30 !== undefined ? { audioCredits30: Number(audioCredits30) } : {}),
    ...(audioCredits60 !== undefined ? { audioCredits60: Number(audioCredits60) } : {}),
    ...(audioCredits90 !== undefined ? { audioCredits90: Number(audioCredits90) } : {}),
    ...(audioCredits120 !== undefined ? { audioCredits120: Number(audioCredits120) } : {}),
    ...(recCredits30 !== undefined ? { recCredits30: Number(recCredits30) } : {}),
    ...(recCredits60 !== undefined ? { recCredits60: Number(recCredits60) } : {}),
    ...(recCredits90 !== undefined ? { recCredits90: Number(recCredits90) } : {}),
    ...(recCredits120 !== undefined ? { recCredits120: Number(recCredits120) } : {})
  };

  serverDb.setRules(updatedRules);
  await saveRulesToSupabase(updatedRules);

  res.json({ success: true, rules: serverDb.getRules() });
});



app.post("/api/admin/config/smtp", verifyAdmin, requireFullAdmin, async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const admin = serverDb.getUsers().find(u => u.id === userId && u.role === "admin");
  if (!admin) return res.status(403).json({ error: "Forbidden" });

  const { host, port, username, senderName, senderEmail } = req.body;
  serverDb.setSmtp({
    host: host || "smtp.elitelearnx.com",
    port: Number(port) || 587,
    username: username || "",
    senderName: senderName || "EliteLearnX AI Notes",
    senderEmail: senderEmail || "support@elitelearnx.com"
  });

  res.json({ success: true, smtpConfig: serverDb.getSmtp() });
});

app.post("/api/admin/config/api", verifyAdmin, requireFullAdmin, async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const admin = serverDb.getUsers().find(u => u.id === userId && u.role === "admin");
  if (!admin) return res.status(403).json({ error: "Forbidden" });

  const { geminiKey, useCustomKey, phonepeMerchantId, phonepeSaltKey, phonepeSaltIndex, phonepeEnv, phonepeActive } = req.body;
  const currentApi = serverDb.getApi();
  serverDb.setApi({
    geminiKey: geminiKey !== undefined ? geminiKey : currentApi.geminiKey,
    useCustomKey: useCustomKey !== undefined ? !!useCustomKey : currentApi.useCustomKey,
    phonepeMerchantId: phonepeMerchantId !== undefined ? phonepeMerchantId : (currentApi.phonepeMerchantId || ""),
    phonepeSaltKey: phonepeSaltKey !== undefined ? phonepeSaltKey : (currentApi.phonepeSaltKey || ""),
    phonepeSaltIndex: phonepeSaltIndex !== undefined ? phonepeSaltIndex : (currentApi.phonepeSaltIndex || "1"),
    phonepeEnv: phonepeEnv !== undefined ? phonepeEnv : (currentApi.phonepeEnv || "sandbox"),
    phonepeActive: phonepeActive !== undefined ? !!phonepeActive : !!currentApi.phonepeActive
  });

  res.json({ success: true, apiConfig: serverDb.getApi() });
});

app.post("/api/admin/cms/update", verifyAdmin, requireFullAdmin, async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const admin = serverDb.getUsers().find(u => u.id === userId && u.role === "admin");
  if (!admin) return res.status(403).json({ error: "Forbidden" });

  const { heroTitle, heroSubtitle, featuresText, aboutText, contactEmail, contactAddress, termsText, privacyText, refundText } = req.body;
  const currentCms = serverDb.getCms();

  const newCms = {
    heroTitle: heroTitle || currentCms.heroTitle,
    heroSubtitle: heroSubtitle || currentCms.heroSubtitle,
    featuresText: featuresText || currentCms.featuresText,
    aboutText: aboutText || currentCms.aboutText,
    contactEmail: contactEmail || currentCms.contactEmail,
    contactAddress: contactAddress || currentCms.contactAddress,
    termsText: termsText || currentCms.termsText,
    privacyText: privacyText || currentCms.privacyText,
    refundText: refundText || currentCms.refundText,
  };

  serverDb.setCms(newCms);
  res.json({ success: true, cms: serverDb.getCms() });
});

app.get("/api/cms/content", (req, res) => {
  res.json({ cms: serverDb.getCms() });
});

app.post("/api/support/ticket", (req, res) => {
  const { name, email, subject, message } = req.body;
  console.log(`Support ticket submitted by ${name} (${email}): [${subject}] ${message}`);
  res.json({ success: true, message: "Ticket raised successfully" });
});

// Helper to mask key
function maskApiKey(key: string): string {
  if (!key) return "";
  if (key.length <= 8) return "****";
  return `${key.substring(0, 4)}...${key.substring(key.length - 4)}`;
}

// Public site config & branding retrieve (no auth required)
app.get("/api/site-config", (_req, res) => {
  res.json({
    cms: serverDb.getCms(),
    plans: serverDb.getPlans()
  });
});

// Admin global settings retrieve
app.get("/api/admin/settings", (req, res) => {
  const rules = serverDb.getRules();
  res.json({
    smtp: serverDb.getSmtp(),
    api: serverDb.getApi(),
    cms: serverDb.getCms(),
    coupons: serverDb.getCoupons(),
    plans: serverDb.getPlans(),
    rules: rules,
    geminiKeys: serverDb.getGeminiKeys().map(k => ({
      ...k,
      key: maskApiKey(k.key)
    }))
  });
});

// Super Admin Audit Log Query (available to full_access and read_only audit admins)
app.get("/api/admin/audit-logs", verifyAdmin, async (req, res) => {
  const limit = req.query.limit ? Number(req.query.limit) : 50;
  const offset = req.query.offset ? Number(req.query.offset) : 0;
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const targetType = typeof req.query.targetType === "string" ? req.query.targetType : undefined;
  const method = typeof req.query.method === "string" ? req.query.method : undefined;
  const instituteId = typeof req.query.instituteId === "string" ? req.query.instituteId : undefined;

  const result = await queryAdminAuditLogs({
    limit,
    offset,
    search,
    targetType,
    method,
    instituteId,
  });

  return res.json({
    success: true,
    ...result,
  });
});

app.post("/api/admin/settings/save", verifyAdmin, requireFullAdmin, async (req, res) => {
  const { section, payload } = req.body;
  if (section === 'smtp' && payload?.smtp) {
    serverDb.setSmtp({ ...serverDb.getSmtp(), ...payload.smtp });
  } else if (section === 'api' && payload?.api) {
    serverDb.setApi({ ...serverDb.getApi(), ...payload.api });
  } else if (section === 'cms' && payload?.cms) {
    serverDb.setCms({ ...serverDb.getCms(), ...payload.cms });
  }
  return res.json({ success: true, message: `Saved ${section} settings` });
});

app.post("/api/admin/gemini-keys/action", verifyAdmin, (req, res, next) => {
  const { action } = req.body;
  if (action !== "list" && action !== "get") {
    return requireFullAdmin(req, res, () => handleGeminiAction(req, res));
  }
  return handleGeminiAction(req, res);
});

function handleGeminiAction(req: any, res: any) {

  const { action, id, name, key, enabled, backupOrder } = req.body;
  let keys = serverDb.getGeminiKeys();

  const returnKeys = () => {
    const freshKeys = serverDb.getGeminiKeys();
    return freshKeys.map(k => ({
      ...k,
      key: maskApiKey(k.key)
    }));
  };

  if (action === "list" || action === "get") {
    return res.json({ success: true, geminiKeys: returnKeys() });
  }

  if (action === "add") {
    if (!key || key.trim() === "") {
      return res.status(400).json({ error: "API Key content is required" });
    }
    const newId = "gk-" + generateId();
    const newKeyConfig: GeminiKeyConfig = {
      id: newId,
      name: name || `Gemini Backup Key ${keys.length}`,
      key: key.trim(),
      enabled: enabled !== false,
      role: 'backup',
      backupOrder: Number(backupOrder) || (keys.filter(k => k.role === 'backup').length + 1),
      health: 'healthy',
      requestCount: 0,
      errorCount: 0
    };
    keys.push(newKeyConfig);
    serverDb.setGeminiKeys(keys);
    return res.json({ success: true, geminiKeys: returnKeys() });
  }

  if (action === "toggle") {
    const keyIdx = keys.findIndex(k => k.id === id);
    if (keyIdx !== -1) {
      keys[keyIdx].enabled = !!enabled;
      serverDb.setGeminiKeys(keys);
    }
    return res.json({ success: true, geminiKeys: returnKeys() });
  }

  if (action === "set-primary") {
    // Demote current primary to backup, promote selected
    keys = keys.map(k => {
      if (k.id === id) {
        return { ...k, role: 'primary', backupOrder: 0 };
      } else {
        const prevRole = k.role;
        return { 
          ...k, 
          role: prevRole === 'primary' ? 'backup' : k.role,
          backupOrder: prevRole === 'primary' ? 1 : k.backupOrder 
        };
      }
    });

    // Re-index backups
    let bCount = 1;
    keys = keys.map(k => {
      if (k.role === 'backup') {
        return { ...k, backupOrder: bCount++ };
      }
      return k;
    });

    serverDb.setGeminiKeys(keys);
    return res.json({ success: true, geminiKeys: returnKeys() });
  }

  if (action === "set-backup-order") {
    const keyIdx = keys.findIndex(k => k.id === id);
    if (keyIdx !== -1) {
      keys[keyIdx].backupOrder = Number(backupOrder) || 1;
      serverDb.setGeminiKeys(keys);
    }
    
    // Sort and re-index backup keys to keep it tidy
    const backups = keys.filter(k => k.role === 'backup').sort((a, b) => a.backupOrder - b.backupOrder);
    let bCount = 1;
    keys = keys.map(k => {
      if (k.role === 'backup') {
        const idx = backups.findIndex(b => b.id === k.id);
        return { ...k, backupOrder: idx !== -1 ? idx + 1 : bCount++ };
      }
      return k;
    });

    serverDb.setGeminiKeys(keys);
    return res.json({ success: true, geminiKeys: returnKeys() });
  }

  if (action === "delete") {
    if (id === 'primary' || id === 'backup-1' || id === 'backup-2') {
      return res.status(400).json({ error: "System base keys cannot be deleted. You can disable them instead." });
    }
    keys = keys.filter(k => k.id !== id);
    serverDb.setGeminiKeys(keys);
    return res.json({ success: true, geminiKeys: returnKeys() });
  }

  return res.status(400).json({ error: "Unknown action" });
}




}

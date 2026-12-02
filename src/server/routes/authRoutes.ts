import type { Express, Request, Response } from "express";
import crypto from "crypto";
import { AccessToken } from "livekit-server-sdk";
import { serverDb } from "../../serverDb";
import { instituteStore } from "../../institute/instituteStore";
import { supabase, supabaseAdmin, DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_ANON_KEY, isServiceRoleKeyValid } from "../../lib/supabase";
import { hashPassword, verifyPassword } from "../../utils/password";
import { validateStrongPassword } from "../../utils/validation";
import { toUuid } from "../../utils/uuid";
import { generateId, isAdmin } from "../services/coreHelpers";
import { generateGeminiQueued, invokeExternalProviderCompletion, generateWithProviderFallback } from "../services/aiProviders";
import { fetchTranscriptFromAPI } from "../services/youtubeService";
import type { User } from "../../types";

export interface AuthRouteDependencies {
  useSupabase: boolean;
  sessions: Record<string, string>;
  resolveUserIdFromToken: (token: string | undefined) => Promise<string | null>;
  getAuthUserId: (req: any) => Promise<string | null>;
  ensureUserInSupabase: (client: any, rawUserId: string, email?: string, name?: string) => Promise<string>;
  enrichUser: (user: User) => Promise<User>;
  getSupabaseCredits: (userId: string, creditsRemaining: number, tier?: string) => Promise<{ creditsUsed: number; totalGranted: number }>;
  getUserCreditSummary: (userId: string, req: any) => Promise<{ creditsRemaining: number; creditsUsed: number; totalGranted: number }>;
}

export function registerAuthRoutes(app: Express, deps: AuthRouteDependencies) {
  const {
    useSupabase: USE_SUPABASE,
    sessions,
    resolveUserIdFromToken,
    getAuthUserId,
    ensureUserInSupabase,
    enrichUser,
    getSupabaseCredits,
    getUserCreditSummary
  } = deps;

app.get("/api/livekit/token", async (req, res) => {
  try {
    const authUserId = await getAuthUserId(req);
    if (!authUserId) {
      return res.status(401).json({ error: "Unauthorized. Please log in to access voice sessions." });
    }

    const roomName = (req.query.roomName as string) || `room-${Math.random().toString(36).substring(2, 9)}`;
    const identity = (req.query.identity as string) || `user-${authUserId.slice(0, 8)}`;

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;

    if (!apiKey || !apiSecret) {
      return res.status(500).json({ error: "LiveKit credentials are not configured." });
    }

    const at = new AccessToken(apiKey, apiSecret, {
      identity,
    });
    at.addGrant({
      roomJoin: true,
      room: roomName,
    });
    const token = await at.toJwt();
    return res.json({ token, room: roomName, identity });
  } catch (error: any) {
    console.error("[LIVEKIT_TOKEN_ERROR]", error);
    return res.status(500).json({ error: "Unable to create live session token." });
  }
});

app.get("/api/debug/supabase", async (req, res) => {
  const authUserId = await getAuthUserId(req);
  const authUser = authUserId ? serverDb.getUsers().find(u => u.id === authUserId) : null;
  if (!authUser || !isAdmin(authUser.email, authUser)) {
    return res.status(403).json({ error: "Forbidden: Super Admin access required." });
  }

  const rawUrl = process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const isPlaceholder = !serviceRole || serviceRole === "sb_service_role_secret_placeholder";

  const useSupabase = USE_SUPABASE;
  const clientMode = useSupabase ? ((!isPlaceholder && supabaseAdmin) ? "admin" : "anon") : "local";

  let canReachSupabase = false;
  let usersTableReadable = false;
  let reachError: any = null;

  try {
    const client = (!isPlaceholder && supabaseAdmin) ? supabaseAdmin : supabase;
    const { data, error } = await client.from("users").select("id").limit(1);
    if (error) {
      reachError = error;
      // If error is code, we still successfully reached Supabase but had a table/auth issue
      canReachSupabase = true;
    } else {
      canReachSupabase = true;
      usersTableReadable = true;
    }
  } catch (err: any) {
    reachError = { message: err?.message || String(err), stack: err?.stack };
  }

  res.json({
    useSupabase,
    primaryStorageMode: useSupabase ? "supabase_primary" : "local_disk",
    serverDbHydrated: serverDb.hydratedFromSupabase,
    instituteStoreHydrated: instituteStore.hydratedFromSupabase,
    rawUseSupabaseEnv: process.env.USE_SUPABASE,
    computedUseSupabase: USE_SUPABASE,
    supabaseUrlLoaded: !!process.env.SUPABASE_URL,
    anonKeyLoaded: !!process.env.SUPABASE_ANON_KEY,
    serviceRoleLoaded: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    serviceRoleIsPlaceholder: isPlaceholder,
    clientMode,
    canReachSupabase,
    usersTableReadable,
    error: reachError
  });
});

app.get("/api/debug/transcriptapi-health", async (req, res) => {
  const authUserId = await getAuthUserId(req);
  const authUser = authUserId ? serverDb.getUsers().find(u => u.id === authUserId) : null;
  if (!authUser || !isAdmin(authUser.email, authUser)) {
    return res.status(403).json({ error: "Forbidden: Super Admin access required." });
  }
  const targetUrl = (req.query.video_url as string) || "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  const primaryKey = process.env.TRANSCRIPT_API_KEY;
  const backupKey = process.env.TRANSCRIPT_API_KEY_BACKUP;
  const activeKey = primaryKey || backupKey;
  
  const keyPresent = !!(activeKey && activeKey.trim().length > 0);
  const keyPrefix = keyPresent ? "[REDACTED]" : "";
  const apiUrlStr = "https://transcriptapi.com/api/v2/youtube/transcript";

  if (!keyPresent) {
    return res.status(400).json({
      success: false,
      error: "Transcript API key is not configured in environment."
    });
  }

  try {
    const result = await fetchTranscriptFromAPI(targetUrl);
    return res.json({
      keyPresent,
      keyPrefix,
      status: result.status,
      responseBody: result.bodyText,
      authMode: result.authMode,
      endpointUsed: apiUrlStr,
      headers: result.headers,
      success: result.success
    });
  } catch (err: any) {
    return res.status(500).json({
      error: err.message || String(err),
      keyPresent,
      keyPrefix,
      endpointUsed: apiUrlStr
    });
  }
});

app.post("/api/auth/register", async (req, res) => {
  const { name, email, password } = req.body;
  
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  const passCheck = validateStrongPassword(String(password));
  if (!passCheck.isValid) {
    return res.status(400).json({ error: passCheck.reason });
  }

  const effectiveName = (name && typeof name === "string" && name.trim()) ? name.trim() : "";

  console.log("REGISTER_STARTED", { email: email.toLowerCase() });

  const rawUrl = process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;
  const runSupabase = USE_SUPABASE;

  console.log("Supabase Connection Variables Verified:", {
    USE_SUPABASE_ENV: USE_SUPABASE,
    RUNNING_SUPABASE_MODE: runSupabase,
    SUPABASE_URL_LOADED: rawUrl ? "YES" : "NO",
    SUPABASE_ANON_KEY_LOADED: anonKey ? "YES" : "NO",
  });

  if (runSupabase) {
    console.log("REGISTER_SUPABASE_MODE");
    try {
      const normalizedEmail = email.toLowerCase().trim();

      // First check if user already exists in public.users table
      const dbClient = supabaseAdmin || supabase;
      const { data: existingUser, error: checkError } = await dbClient
        .from("users")
        .select("*")
        .eq("email", normalizedEmail)
        .maybeSingle();

      if (checkError) {
        console.error("Supabase check error:", JSON.stringify(checkError, null, 2));
      }
      if (existingUser) {
        return res.status(400).json({ error: "Email already registered" });
      }

      let authUserId: string | null = null;
      let authUserCreated = false;

      const hasValidAdminKey = isServiceRoleKeyValid();

      if (hasValidAdminKey && supabaseAdmin) {
        if (!authUserId) {
          const resAdmin = await supabaseAdmin.auth.admin.createUser({
            email: normalizedEmail,
            password,
            email_confirm: true,
            user_metadata: { name }
          });

          if (!resAdmin.error && resAdmin.data?.user) {
            authUserId = resAdmin.data.user.id;
            authUserCreated = true;
            console.log("AUTH_USER_CREATED_VIA_ADMIN", authUserId);
          } else if (resAdmin.error) {
            const errMsg = resAdmin.error.message?.toLowerCase() || "";
            if (errMsg.includes("already registered") || errMsg.includes("already exists") || errMsg.includes("user_already_exists")) {
              try {
                const { data: listData } = await supabaseAdmin.auth.admin.listUsers();
                const usersArray = Array.isArray(listData) ? listData : (listData?.users || []);
                const foundU = usersArray.find((u: any) => u.email?.toLowerCase() === normalizedEmail);
                if (foundU) {
                  authUserId = foundU.id;
                  console.log("RECOVERING_ORPHANED_AUTH_USER", authUserId);
                }
              } catch (ex) {}
            }
            if (!authUserId) {
              return res.status(400).json({ error: resAdmin.error.message });
            }
          }
        }
      } else {
        // Service role key not valid or missing -> use standard client signUp with password recovery fallback
        const resSignUp = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { data: { name } }
        });

        if (!resSignUp.error && resSignUp.data?.user) {
          authUserId = resSignUp.data.user.id;
          authUserCreated = true;
          console.log("AUTH_USER_CREATED_VIA_CLIENT_SDK", authUserId);
        } else if (resSignUp.error) {
          const errMsg = resSignUp.error.message?.toLowerCase() || "";
          if (errMsg.includes("already registered") || errMsg.includes("already exists") || errMsg.includes("user_already_exists")) {
            const resSignIn = await supabase.auth.signInWithPassword({
              email: normalizedEmail,
              password
            });
            if (!resSignIn.error && resSignIn.data?.user) {
              authUserId = resSignIn.data.user.id;
              console.log("RECOVERED_ORPHANED_AUTH_USER_VIA_AUTHENTICATION", authUserId);
            } else {
              return res.status(400).json({ error: "Email already registered in authentication system. Please sign in with your password." });
            }
          } else {
            let userMsg = resSignUp.error.message;
            if (userMsg.toLowerCase().includes("not allowed")) {
              userMsg = "User signup not allowed. Please check your Supabase Auth configuration.";
            } else if (errMsg.includes("rate limit") || errMsg.includes("rate_limit") || errMsg.includes("over_email_send_rate_limit") || resSignUp.error.status === 429) {
              userMsg = "Supabase Auth email rate limit reached. Please try again later or sign in.";
            }
            return res.status(400).json({ error: userMsg });
          }
        }
      }

      if (!authUserId) {
        return res.status(400).json({ error: "Failed to create or verify authentication identity." });
      }

      // 3. Insert into public.users
      console.log("PROFILE_CREATE_STARTED", { id: authUserId, email: normalizedEmail });
      const isSuperAdminEmail = isAdmin(normalizedEmail);
      let insertPayload: any = {
        id: authUserId,
        email: normalizedEmail,
        name,
        tier: "Free",
        credits_remaining: 3,
        role_type: isSuperAdminEmail ? 'super_admin' : 'normal_user',
        affiliation: 'B2C',
        access_level: 'full_access'
      };

      let createdUser: any = null;
      let insertError: any = null;

      const attempt1 = await dbClient
        .from("users")
        .upsert(insertPayload, { onConflict: "id" })
        .select()
        .maybeSingle();

      createdUser = attempt1.data;
      insertError = attempt1.error;

      // Fallback 1: If metadata column missing, retry without metadata
      if (insertError && (
        insertError.message?.toLowerCase().includes("metadata") ||
        insertError.details?.toLowerCase().includes("metadata") ||
        insertError.code === "PGRST204" ||
        insertError.code === "42703"
      )) {
        console.warn("[REGISTER_SUPABASE] Retrying users insert without 'metadata' column...");
        delete insertPayload.metadata;
        const attempt2 = await dbClient
          .from("users")
          .insert(insertPayload)
          .select()
          .maybeSingle();
        createdUser = attempt2.data;
        insertError = attempt2.error;
      }

      // Fallback 2: If referred_by column missing, retry without referred_by
      if (insertError && (
        insertError.message?.toLowerCase().includes("referred_by") ||
        insertError.details?.toLowerCase().includes("referred_by") ||
        insertError.code === "PGRST204" ||
        insertError.code === "42703"
      )) {
        console.warn("[REGISTER_SUPABASE] Retrying users insert without 'referred_by' column...");
        delete insertPayload.referred_by;
        const attempt3 = await dbClient
          .from("users")
          .insert(insertPayload)
          .select()
          .maybeSingle();
        createdUser = attempt3.data;
        insertError = attempt3.error;
      }

      // Fallback 3: Minimal insert with id, email, name
      if (insertError) {
        console.warn("[REGISTER_SUPABASE] Retrying minimal users insert (id, email, name)...");
        const minimalPayload = {
          id: authUserId,
          email: normalizedEmail,
          name
        };
        const attempt4 = await dbClient
          .from("users")
          .insert(minimalPayload)
          .select()
          .maybeSingle();
        if (!attempt4.error) {
          createdUser = attempt4.data || minimalPayload;
          insertError = null;
        }
      }

      // 4. If public.users insert fails, return error
      if (insertError) {
        console.error("PROFILE_CREATE_FAILED", insertError.message);
        console.error("PROFILE_CREATE_ERROR_FULL", JSON.stringify(insertError, null, 2));

        if (authUserCreated && authUserId && hasValidAdminKey && supabaseAdmin) {
          console.log("AUTH_USER_ROLLBACK_STARTED", authUserId);
          const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(authUserId);
          if (deleteError) {
            console.error("Failed to delete auth user during rollback:", deleteError.message);
          } else {
            console.log("AUTH_USER_ROLLBACK_SUCCESS", authUserId);
          }
        }

        return res.status(500).json({ error: `Profile creation failed: ${insertError.message}` });
      }

      if (!createdUser) {
        createdUser = { id: authUserId, email: normalizedEmail, name };
      }

      if (authUserCreated) {
        console.log("PROFILE_CREATE_SUCCESS", authUserId);
      } else {
        console.log("PROFILE_AUTO_REPAIR_SUCCESS", authUserId);
      }

      console.log("SUPABASE_USER_CREATED", createdUser.email);

      const passwordHash = hashPassword(password);
      const newUser: User = {
        id: createdUser.id,
        name: createdUser.name || effectiveName,
        email: createdUser.email,
        role: isAdmin(createdUser.email) ? "admin" : "user",
        plan: "Free",
        createdAt: createdUser.created_at || new Date().toISOString(),
        creditsRemaining: createdUser.credits_remaining ?? 3,
        signupBonusGranted: true,
        passwordHash,
        onboardingCompleted: false,
      };

      // Also persist to local users.json for complete system backward compatibility
      const localUsers = serverDb.getUsers();
      if (!localUsers.some(u => u.id === newUser.id)) {
        localUsers.push(newUser);
        serverDb.setUsers(localUsers);
      }

      const sessionPair = serverDb.issueSessionPair(newUser.id);
      await serverDb.flushCriticalSync();

      const enriched = await enrichUser(newUser);
      return res.json({
        token: sessionPair.token,
        refreshToken: sessionPair.refreshToken,
        expiresAt: sessionPair.expiresAt,
        user: enriched
      });
    } catch (e: any) {
      console.error("Supabase registration exception:", e);
      return res.status(500).json({ error: e.message || "Registration failed due to a server error." });
    }
  } else {
    return await registerLocalUser();
  }

  async function registerLocalUser() {
    console.log("REGISTER_LOCAL_MODE");
    const normalizedLocalEmail = String(email).toLowerCase().trim();
    const users = serverDb.getUsers();
    if (users.some(u => (u.email || "").toLowerCase().trim() === normalizedLocalEmail)) {
      return res.status(400).json({ error: "Email already registered" });
    }

    const userId = "u-" + generateId();
    const passwordHash = hashPassword(password);

    const isSuperAdmin = isAdmin(normalizedLocalEmail);
    const newUser: User = {
      id: userId,
      name: effectiveName,
      email: normalizedLocalEmail,
      role: isSuperAdmin ? "admin" : "user",
      roleType: isSuperAdmin ? "super_admin" : "normal_user",
      affiliation: "B2C",
      accessLevel: "full_access",
      plan: "Free",
      createdAt: new Date().toISOString(),
      creditsRemaining: 3,
      signupBonusGranted: true,
      passwordHash,
      onboardingCompleted: false,
    };

    users.push(newUser);
    serverDb.setUsers(users);

    const sessionPair = serverDb.issueSessionPair(userId);
    await serverDb.flushCriticalSync();

    const enriched = await enrichUser(newUser);
    return res.json({
      token: sessionPair.token,
      refreshToken: sessionPair.refreshToken,
      expiresAt: sessionPair.expiresAt,
      user: enriched
    });
  }
});

async function attachUserPreferences(userObj: User, dbUser?: any): Promise<User> {
  const localUsers = serverDb.getUsers();
  const existingLocal = localUsers.find(u => u.id === userObj.id || (userObj.email && u.email.toLowerCase() === userObj.email.toLowerCase()));
  const metadata = (dbUser?.metadata && typeof dbUser.metadata === 'object') ? dbUser.metadata : {};

  if (existingLocal) {
    if ((!userObj.name || userObj.name === 'Guest Scholar') && existingLocal.name) userObj.name = existingLocal.name;
    if (existingLocal.userType !== undefined) userObj.userType = existingLocal.userType;
    if (existingLocal.studyField !== undefined) userObj.studyField = existingLocal.studyField;
    if (existingLocal.preferredLanguage !== undefined) userObj.preferredLanguage = existingLocal.preferredLanguage;
    if (existingLocal.customLanguage !== undefined) userObj.customLanguage = existingLocal.customLanguage;
    if (existingLocal.preparationGoals !== undefined) userObj.preparationGoals = existingLocal.preparationGoals;
    if (existingLocal.discoverySource !== undefined) userObj.discoverySource = existingLocal.discoverySource;
    if (existingLocal.onboardingCompleted !== undefined) userObj.onboardingCompleted = existingLocal.onboardingCompleted;
  }

  if (dbUser && dbUser.name) {
    userObj.name = dbUser.name;
  }

  // Read dedicated public.onboarding record from Supabase
  if (USE_SUPABASE && userObj.id && !userObj.id.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: obRow } = await client
        .from("onboarding")
        .select("*")
        .eq("user_id", userObj.id)
        .maybeSingle();

      if (obRow) {
        if (obRow.user_type !== undefined && obRow.user_type !== null) userObj.userType = obRow.user_type;
        if (obRow.study_field !== undefined && obRow.study_field !== null) userObj.studyField = obRow.study_field;
        if (obRow.preferred_language !== undefined && obRow.preferred_language !== null) userObj.preferredLanguage = obRow.preferred_language;
        if (obRow.custom_language !== undefined && obRow.custom_language !== null) userObj.customLanguage = obRow.custom_language;
        if (obRow.preparation_goals !== undefined && obRow.preparation_goals !== null) {
          userObj.preparationGoals = Array.isArray(obRow.preparation_goals) ? obRow.preparation_goals : obRow.preparation_goals;
        }
        if (obRow.discovery_source !== undefined && obRow.discovery_source !== null) userObj.discoverySource = obRow.discovery_source;
        if (obRow.onboarding_completed !== undefined && obRow.onboarding_completed !== null) {
          userObj.onboardingCompleted = Boolean(obRow.onboarding_completed);
          if (existingLocal) {
            existingLocal.onboardingCompleted = Boolean(obRow.onboarding_completed);
          }
        }
      } else if (dbUser) {
        // Fallback: Read metadata if onboarding row not created yet
        if (userObj.userType === undefined && (dbUser.user_type || metadata.userType)) userObj.userType = dbUser.user_type || metadata.userType;
        if (userObj.studyField === undefined && (dbUser.study_field || metadata.studyField)) userObj.studyField = dbUser.study_field || metadata.studyField;
        if (userObj.preferredLanguage === undefined && (dbUser.preferred_language || metadata.preferredLanguage)) userObj.preferredLanguage = dbUser.preferred_language || metadata.preferredLanguage;
        if (userObj.customLanguage === undefined && (dbUser.custom_language || metadata.customLanguage)) userObj.customLanguage = dbUser.custom_language || metadata.customLanguage;
        if (userObj.preparationGoals === undefined && (dbUser.preparation_goals || metadata.preparationGoals)) userObj.preparationGoals = dbUser.preparation_goals || metadata.preparationGoals;
        if (userObj.discoverySource === undefined && (dbUser.discovery_source || metadata.discoverySource)) userObj.discoverySource = dbUser.discovery_source || metadata.discoverySource;
        if (userObj.onboardingCompleted === undefined && (dbUser.onboarding_completed !== undefined || metadata.onboardingCompleted !== undefined)) {
          userObj.onboardingCompleted = dbUser.onboarding_completed !== undefined ? dbUser.onboarding_completed : metadata.onboardingCompleted;
        }
      }
    } catch (err) {
      console.warn("Failed to fetch onboarding from Supabase:", err);
    }
  }

  return userObj;
}

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: "Email or Student Login ID and password are required" });
  }

  // First check if this is an Institute Student / Teacher Login ID or Institute Member email
  const identifier = String(email).trim();
  const identifierLower = identifier.toLowerCase();
  const identifierUpper = identifier.toUpperCase();
  const rawPass = String(password).trim();

  const attemptInstituteMemberAuth = async (): Promise<{
    handled: boolean;
    errorStatus?: number;
    errorBody?: any;
    matchedInstMember?: any;
    instUser?: any;
  }> => {
    const allMembers = instituteStore.getMembers();
    const allInstitutes = instituteStore.getInstitutes();

    // Step 1: Match by unique Institute Login ID
    let matchedInstMember = allMembers.find(
      m => m.status !== "deleted" && m.loginId && m.loginId.toLowerCase() === identifierLower
    );

    // Check director login ID pattern directly if not matched: e.g. ELX-PC-ADMIN or ADMIN-PC
    if (!matchedInstMember) {
      const instByCode = allInstitutes.find(i => {
        const codeUpper = (i.code || '').toUpperCase();
        return Boolean(codeUpper) && (
          identifierUpper === `ELX-${codeUpper}-ADMIN` ||
          identifierUpper === `ADMIN-${codeUpper}` ||
          identifierUpper === `ELX-${codeUpper}`
        );
      });
      if (instByCode) {
        matchedInstMember = allMembers.find(m => m.instituteId === instByCode.id && m.role === 'institute_admin') || {
          id: `mem-admin-${instByCode.id}`,
          instituteId: instByCode.id,
          userId: instByCode.ownerUserId || `usr-admin-${instByCode.id}`,
          role: 'institute_admin',
          name: instByCode.ownerName || instByCode.name || 'Institute Director',
          email: instByCode.contactEmail,
          loginId: `ELX-${(instByCode.code || '').toUpperCase()}-ADMIN`,
          status: 'active',
          mustResetPassword: false
        } as any;
      }
    }

    // Step 2: Match by unique Email address
    if (!matchedInstMember) {
      const emailMatches = allMembers.filter(
        m => m.status !== "deleted" && m.email && m.email.toLowerCase() === identifierLower
      );
      if (emailMatches.length > 1) {
        const uniqueInstituteIds = Array.from(new Set(emailMatches.map(m => m.instituteId)));
        if (uniqueInstituteIds.length > 1) {
          return {
            handled: true,
            errorStatus: 400,
            errorBody: {
              error: "This email is associated with multiple institute profiles. Please sign in using your specific Institute Login ID (e.g. ELX-XXXX-TCH-0001)."
            }
          };
        }
        matchedInstMember = emailMatches.find(m => m.role === 'institute_admin') || emailMatches[0];
      } else if (emailMatches.length === 1) {
        matchedInstMember = emailMatches[0];
      }
    }

    if (!matchedInstMember) {
      return { handled: false };
    }

    if (matchedInstMember.status === "suspended") {
      return {
        handled: true,
        errorStatus: 403,
        errorBody: {
          error: "Your institute account is currently suspended. Please contact your institute administrator."
        }
      };
    }

    const localUsers = serverDb.getUsers();
    const mEmailLower = (matchedInstMember.email || "").trim().toLowerCase();
    const candidateUsers: any[] = [
      ...localUsers.filter(u => u.id === matchedInstMember!.userId),
      ...(mEmailLower
        ? localUsers.filter(u => u.email && u.email.trim().toLowerCase() === mEmailLower && u.id !== matchedInstMember!.userId)
        : [])
    ];
    candidateUsers.sort((a, b) => (b.passwordHash ? 1 : 0) - (a.passwordHash ? 1 : 0));

    let instUser = candidateUsers[0];
    if (!instUser) {
      instUser = {
        id: matchedInstMember.userId || ("usr-" + generateId()),
        name: matchedInstMember.name || "Institute Member",
        email: matchedInstMember.email || `${matchedInstMember.loginId.toLowerCase()}@institute.local`,
        role: matchedInstMember.role === "institute_admin" ? "admin" : "user",
        plan: "Free" as any,
        createdAt: matchedInstMember.createdAt || new Date().toISOString(),
        creditsRemaining: 10,
        signupBonusGranted: true,
        onboardingCompleted: true
      };
      localUsers.push(instUser);
      serverDb.setUsers(localUsers);
    }

    const inst = allInstitutes.find(i => i.id === matchedInstMember!.instituteId);
    let isValidMemberPassword = false;
    let memberMutated = false;

    const usersToCheck = candidateUsers.length > 0 ? candidateUsers : [instUser];
    for (const cand of usersToCheck) {
      if (cand.passwordHash) {
        const verification = verifyPassword(rawPass, cand.passwordHash);
        if (verification.valid) {
          isValidMemberPassword = true;
          instUser = cand;
          if (verification.needsUpgrade) {
            cand.passwordHash = hashPassword(rawPass);
            serverDb.setUsers(localUsers);
          }
          if (matchedInstMember.userId !== cand.id) {
            matchedInstMember.userId = cand.id;
            instituteStore.setMembers(allMembers);
            memberMutated = true;
          }
          break;
        }
      }
    }

    // Allow first-time login or login fallback via institute's configured default password
    if (!isValidMemberPassword && inst) {
      const customStudentPass = (inst.defaultStudentPassword || "Student@123").trim();
      const customTeacherPass = (inst.defaultTeacherPassword || "Teacher@123").trim();

      if (matchedInstMember.role === "institute_student") {
        if (rawPass === customStudentPass || rawPass === "Student@123") isValidMemberPassword = true;
      } else if (matchedInstMember.role === "teacher" || matchedInstMember.role === "institute_admin") {
        if (rawPass === customTeacherPass || rawPass === "Teacher@123") isValidMemberPassword = true;
      }
      if (isValidMemberPassword) {
        instUser.passwordHash = hashPassword(rawPass);
        serverDb.setUsers(localUsers);
        matchedInstMember.mustResetPassword = true;
        instituteStore.setMembers(allMembers);
        memberMutated = true;
      }
    }

    // Supabase Auth fallback for institute members registered via Supabase Auth
    if (!isValidMemberPassword && USE_SUPABASE) {
      const candidateEmail = instUser.email || matchedInstMember.email || (identifier.includes('@') ? identifier : undefined);
      if (candidateEmail) {
        try {
          const { data: sbAuth, error: sbErr } = await supabase.auth.signInWithPassword({
            email: candidateEmail,
            password: rawPass
          });
          if (!sbErr && sbAuth?.user) {
            isValidMemberPassword = true;
            instUser.passwordHash = hashPassword(rawPass);
            if (matchedInstMember.userId !== instUser.id) {
              matchedInstMember.userId = instUser.id;
              instituteStore.setMembers(allMembers);
              memberMutated = true;
            }
            serverDb.setUsers(localUsers);
          }
        } catch (e) {}
      }
    }

    if (!isValidMemberPassword) {
      return {
        handled: true,
        errorStatus: 401,
        errorBody: { error: "Invalid Login ID or password." }
      };
    }

    if (matchedInstMember.userId !== instUser.id) {
      matchedInstMember.userId = instUser.id;
      instituteStore.setMembers(allMembers);
      memberMutated = true;
    }
    if (memberMutated) {
      await instituteStore.flushCriticalSync();
    }

    return { handled: true, matchedInstMember, instUser };
  };

  let instAuthResult = await attemptInstituteMemberAuth();
  if (
    (!instAuthResult.handled || instAuthResult.errorStatus === 401) &&
    USE_SUPABASE &&
    (/^ELX-/i.test(identifier) || /^ADMIN-/i.test(identifier) || instAuthResult.errorStatus === 401)
  ) {
    await Promise.allSettled([
      serverDb.hydrateFromSupabaseOnStartup(),
      instituteStore.refreshFromSupabase()
    ]);
    instAuthResult = await attemptInstituteMemberAuth();
  }

  if (instAuthResult.handled) {
    if (instAuthResult.errorStatus) {
      return res.status(instAuthResult.errorStatus).json(instAuthResult.errorBody);
    }
    const { matchedInstMember, instUser } = instAuthResult;

    await serverDb.refreshSessionsFromSupabase();
    const incomingToken = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim() || undefined;
    const activeSession = serverDb.getActiveSession(instUser.id, incomingToken);
    if (activeSession) {
      if (req.body?.forceLogin) {
        serverDb.revokeUserSessions(instUser.id);
      } else {
        return res.status(403).json({
          error: "Access Denied: This account is already logged in on another device. Please logout from that device first or click 'Logout Other Device & Login Here'.",
          errorCode: "ACCOUNT_ALREADY_LOGGED_IN",
          alreadyLoggedIn: true
        });
      }
    }

    const sessionPair = serverDb.issueSessionPair(instUser.id, { tokenPrefix: 'inst-sess-' });
    instituteStore.recordMemberLogin(matchedInstMember.id, matchedInstMember.instituteId);
    await Promise.all([
      serverDb.flushCriticalSync(),
      instituteStore.flushMemberCrmMetaOnly()
    ]);
    const enriched = await enrichUser(instUser);
    return res.json({
      token: sessionPair.token,
      refreshToken: sessionPair.refreshToken,
      expiresAt: sessionPair.expiresAt,
      user: {
        ...enriched,
        onboardingCompleted: true,
        roleType: matchedInstMember.role,
        isInstituteMember: true,
        instituteRole: matchedInstMember.role,
        instituteId: matchedInstMember.instituteId
      },
      instituteMember: matchedInstMember,
      mustResetPassword: Boolean(matchedInstMember.mustResetPassword)
    });
  }

  // Check if identifier is an Institute Director/Admin email
  const instByDirector = instituteStore.getInstitutes().find(
    i => i.contactEmail && i.contactEmail.toLowerCase() === identifierLower
  );
  if (instByDirector) {
    let localUsers = serverDb.getUsers();
    let directorUser = localUsers.find(
      u => (instByDirector.ownerUserId && u.id === instByDirector.ownerUserId) || (u.email && u.email.toLowerCase() === identifierLower)
    );
    if (!directorUser) {
      directorUser = {
        id: instByDirector.ownerUserId || ("usr-" + generateId()),
        name: instByDirector.ownerName || instByDirector.name || "Institute Director",
        email: instByDirector.contactEmail,
        role: "user" as any,
        plan: "Free" as any,
        createdAt: instByDirector.createdAt || new Date().toISOString(),
        creditsRemaining: 50,
        signupBonusGranted: true,
        onboardingCompleted: true
      };
      localUsers.push(directorUser);
      serverDb.setUsers(localUsers);
    }

    let isDirValid = false;
    const rawPass = String(password).trim();
    if (directorUser.passwordHash) {
      const verification = verifyPassword(rawPass, directorUser.passwordHash);
      if (verification.valid) {
        isDirValid = true;
        if (verification.needsUpgrade) {
          directorUser.passwordHash = hashPassword(rawPass);
          serverDb.setUsers(localUsers);
        }
      }
    }

    if (!isDirValid && USE_SUPABASE) {
      const candidateEmail = directorUser.email || instByDirector.contactEmail || identifier;
      if (candidateEmail) {
        try {
          const { data: sbAuth, error: sbErr } = await supabase.auth.signInWithPassword({
            email: candidateEmail,
            password: rawPass
          });
          if (!sbErr && sbAuth?.user) {
            isDirValid = true;
            directorUser.passwordHash = hashPassword(rawPass);
            serverDb.setUsers(localUsers);
          }
        } catch (e) {}
      }
    }

    if (!isDirValid) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    if (isDirValid) {
      await serverDb.refreshSessionsFromSupabase();
      const incomingToken = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim() || undefined;
      const activeSession = serverDb.getActiveSession(directorUser.id, incomingToken);
      if (activeSession) {
        if (req.body?.forceLogin) {
          serverDb.revokeUserSessions(directorUser.id);
        } else {
          return res.status(403).json({
            error: "Access Denied: This account is already logged in on another device. Please logout from that device first or click 'Logout Other Device & Login Here'.",
            errorCode: "ACCOUNT_ALREADY_LOGGED_IN",
            alreadyLoggedIn: true
          });
        }
      }

      const sessionPair = serverDb.issueSessionPair(directorUser.id, { tokenPrefix: 'inst-sess-' });
      await serverDb.syncSessionsToSupabase(true);

      const adminMember = instituteStore.getMembers().find(
        m => m.instituteId === instByDirector.id && (m.role === 'institute_admin' || (m.email && m.email.toLowerCase() === identifierLower))
      ) || {
        id: `mem-admin-${instByDirector.id}`,
        instituteId: instByDirector.id,
        userId: directorUser.id,
        role: 'institute_admin',
        name: directorUser.name || instByDirector.ownerName,
        email: directorUser.email || instByDirector.contactEmail,
        loginId: `ELX-${instByDirector.code}-ADMIN`,
        status: 'active',
        createdAt: instByDirector.createdAt,
        updatedAt: instByDirector.updatedAt
      };

      const enriched = await enrichUser({
        ...directorUser,
        roleType: 'institute_admin',
        affiliation: instByDirector.name,
        instituteRole: 'institute_admin',
        isInstituteMember: true,
        instituteId: instByDirector.id
      } as any);

      return res.json({
        token: sessionPair.token,
        refreshToken: sessionPair.refreshToken,
        expiresAt: sessionPair.expiresAt,
        user: {
          ...enriched,
          onboardingCompleted: true,
          roleType: 'institute_admin',
          isInstituteMember: true,
          instituteRole: 'institute_admin',
          instituteId: instByDirector.id
        },
        instituteMember: adminMember
      });
    }
  }

  if (USE_SUPABASE) {
    try {
      // 1. First call: signInWithPassword without searching public.users beforehand
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authError) {
        console.error("Supabase authentication failed during login:", authError.message);
        const localCandidate = serverDb.getUsers().find(u => u.email.toLowerCase() === email.toLowerCase());
        if (localCandidate && localCandidate.passwordHash) {
          const verification = verifyPassword(password, localCandidate.passwordHash);
          if (verification.valid) {
            console.log("Supabase Auth failed, but user verified via local passwordHash for:", email);
            if (verification.needsUpgrade) {
              localCandidate.passwordHash = hashPassword(password);
              serverDb.setUsers(serverDb.getUsers());
            }
            return await loginLocalUser();
          }
        }
        return res.status(401).json({ error: authError.message });
      }

      if (!authData || !authData.user) {
        return res.status(401).json({ error: "No authentication details returned from Supabase" });
      }

      const authUserId = authData.user.id;
      console.log("Supabase Authenticated Successfully, checking database profile for UUID:", authUserId);

      // 2. Fetch public.users by id
      const dbClient = supabaseAdmin || supabase;
      const { data: dbUser, error: fetchError } = await dbClient
        .from("users")
        .select("*")
        .eq("id", authUserId)
        .maybeSingle();

      let finalUserRow = dbUser;

      if (fetchError) {
        console.error("Error fetching user profile from public.users:", fetchError);
      }

      if (dbUser) {
        if (dbUser.is_suspended || dbUser.is_disabled) {
          return res.status(403).json({ error: "This account has been suspended by administration. Please contact support." });
        }
        finalUserRow = dbUser;
      } else {
        // Auto-repair missing public.users profile record on login instead of deleting the user!
        console.warn("PROFILE_NOT_FOUND_ON_LOGIN_AUTO_REPAIRING", { authUserId, email });
        const repairPayload = {
          id: authUserId,
          email: email.toLowerCase(),
          name: authData.user.user_metadata?.name || email.split("@")[0],
          tier: "Free",
          credits_remaining: 3,
          created_at: new Date().toISOString()
        };
        const { data: repairedUser, error: repairError } = await dbClient
          .from("users")
          .upsert(repairPayload, { onConflict: "id" })
          .select()
          .maybeSingle();

        if (repairError || !repairedUser) {
          console.error("Failed to repair missing user profile on login:", repairError);
          finalUserRow = repairPayload;
        } else {
          finalUserRow = repairedUser;
        }
      }

      // Proceed with login success
      console.log("SUPABASE_USER_LOGIN", finalUserRow.email);

      const roleType = finalUserRow.role_type || (isAdmin(finalUserRow.email) ? 'super_admin' : 'normal_user');
      const accessLevel = finalUserRow.access_level || 'full_access';
      const affiliation = finalUserRow.affiliation || 'B2C';
      const userRole: 'admin' | 'user' = (roleType === 'super_admin' || isAdmin(finalUserRow.email, finalUserRow)) ? 'admin' : 'user';

      const userObj: User = {
        id: finalUserRow.id,
        name: finalUserRow.name || "",
        email: finalUserRow.email,
        role: userRole,
        roleType,
        accessLevel,
        affiliation,
        plan: (finalUserRow.tier || "Free") as any,
        createdAt: finalUserRow.created_at || new Date().toISOString(),
        
        creditsRemaining: finalUserRow.credits_remaining ?? 3,
        signupBonusGranted: true,
      };

      await attachUserPreferences(userObj, finalUserRow);

      const localUsers = serverDb.getUsers();
      const existingLocalIdx = localUsers.findIndex(u => u.id === userObj.id || u.email.toLowerCase() === userObj.email.toLowerCase());
      if (existingLocalIdx === -1) {
        localUsers.push(userObj);
        serverDb.setUsers(localUsers);
      } else {
        localUsers[existingLocalIdx] = { ...localUsers[existingLocalIdx], ...userObj };
        serverDb.setUsers(localUsers);
      }

      await serverDb.refreshSessionsFromSupabase();
      const incomingToken = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim() || undefined;
      const activeSession = serverDb.getActiveSession(userObj.id, incomingToken);
      if (activeSession) {
        if (req.body?.forceLogin) {
          serverDb.revokeUserSessions(userObj.id);
        } else {
          return res.status(403).json({
            error: "Access Denied: This account is already logged in on another device. Please logout from that device first or click 'Logout Other Device & Login Here'.",
            errorCode: "ACCOUNT_ALREADY_LOGGED_IN",
            alreadyLoggedIn: true
          });
        }
      }

      const sessionPair = serverDb.issueSessionPair(userObj.id);
      await serverDb.syncSessionsToSupabase(true);

      const enriched = await enrichUser(userObj);
      const cleanEmail = (userObj.email || "").toLowerCase().trim();
      const matchedInstMember = instituteStore.getMembers().find(
        m => m.status !== "deleted" && (
          m.userId === userObj.id ||
          (m.email && cleanEmail && m.email.toLowerCase().trim() === cleanEmail)
        )
      );
      const matchedInst = instituteStore.getInstitutes().find(
        i => (i.contactEmail && cleanEmail && i.contactEmail.toLowerCase().trim() === cleanEmail) || i.ownerUserId === userObj.id
      );
      const finalMember = matchedInstMember || (matchedInst ? {
        id: `mem-admin-${matchedInst.id}`,
        instituteId: matchedInst.id,
        userId: userObj.id,
        role: 'institute_admin',
        name: userObj.name || matchedInst.ownerName,
        email: userObj.email || matchedInst.contactEmail,
        loginId: `ELX-${matchedInst.code}-ADMIN`,
        status: 'active'
      } : undefined);

      return res.json({
        token: sessionPair.token,
        refreshToken: sessionPair.refreshToken,
        expiresAt: sessionPair.expiresAt,
        user: enriched,
        instituteMember: finalMember
      });
    } catch (e: any) {
      console.error("Exception in Supabase login:", e);
      const localCandidate = serverDb.getUsers().find(u => u.email.toLowerCase() === email.toLowerCase());
      if (localCandidate) {
        console.log("Exception fallback to local user login for:", email);
        return await loginLocalUser();
      }
      return res.status(500).json({ error: e.message || "Internal server error during login" });
    }
  } else {
    return await loginLocalUser();
  }

  async function loginLocalUser() {
    const users = serverDb.getUsers();
    const user = users.find(u => u.email.toLowerCase() === email.toLowerCase());
    
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    if (user.isSuspended) {
      return res.status(403).json({ error: "This account has been suspended by administration." });
    }

    if (!user.passwordHash) {
      return res.status(401).json({ error: "Password authentication not configured for this account. Please reset your password." });
    }

    const verification = verifyPassword(password, user.passwordHash);
    if (!verification.valid) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    if (verification.needsUpgrade) {
      user.passwordHash = hashPassword(password);
      serverDb.setUsers(users);
    }

    await serverDb.refreshSessionsFromSupabase();
    const incomingToken = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim() || undefined;
    const activeSession = serverDb.getActiveSession(user.id, incomingToken);
    if (activeSession) {
      if (req.body?.forceLogin) {
        serverDb.revokeUserSessions(user.id);
      } else {
        return res.status(403).json({
          error: "Access Denied: This account is already logged in on another device. Please logout from that device first or click 'Logout Other Device & Login Here'.",
          errorCode: "ACCOUNT_ALREADY_LOGGED_IN",
          alreadyLoggedIn: true
        });
      }
    }

    const sessionPair = serverDb.issueSessionPair(user.id);
    await serverDb.syncSessionsToSupabase(true);

    const enriched = await enrichUser(user);
    const cleanEmail = (user.email || "").toLowerCase().trim();
    const matchedInstMember = instituteStore.getMembers().find(
      m => m.status !== "deleted" && (
        m.userId === user.id ||
        (m.email && cleanEmail && m.email.toLowerCase().trim() === cleanEmail)
      )
    );
    const matchedInst = instituteStore.getInstitutes().find(
      i => (i.contactEmail && cleanEmail && i.contactEmail.toLowerCase().trim() === cleanEmail) || i.ownerUserId === user.id
    );
    const finalMember = matchedInstMember || (matchedInst ? {
      id: `mem-admin-${matchedInst.id}`,
      instituteId: matchedInst.id,
      userId: user.id,
      role: 'institute_admin',
      name: user.name || matchedInst.ownerName,
      email: user.email || matchedInst.contactEmail,
      loginId: `ELX-${matchedInst.code}-ADMIN`,
      status: 'active',
      mustResetPassword: false
    } : undefined);

    return res.json({
      token: sessionPair.token,
      refreshToken: sessionPair.refreshToken,
      expiresAt: sessionPair.expiresAt,
      user: enriched,
      instituteMember: finalMember
    });
  }
});

app.get("/api/auth/profile", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1] || "";
  const userId = await resolveUserIdFromToken(token);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized session" });
  }

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbUser, error: fetchError } = await client
        .from("users")
        .select("*")
        .eq("id", userId)
        .maybeSingle();

      if (dbUser && !fetchError) {
        if (dbUser.is_suspended || dbUser.is_disabled) {
          return res.status(403).json({ error: "This account has been suspended by administration. Please contact support." });
        }
        console.log("SUPABASE_USER_FETCHED", dbUser.id);

        const creditsRemaining = dbUser.credits_remaining ?? 0;
        const { creditsUsed, totalGranted } = await getSupabaseCredits(userId, creditsRemaining, dbUser.tier);

        const roleType = dbUser.role_type || (isAdmin(dbUser.email) ? 'super_admin' : 'normal_user');
        const accessLevel = dbUser.access_level || 'full_access';
        const affiliation = dbUser.affiliation || 'B2C';
        const userRole: 'admin' | 'user' = (roleType === 'super_admin' || isAdmin(dbUser.email, dbUser)) ? 'admin' : 'user';

        const userObj: User = {
          id: dbUser.id,
          name: dbUser.name || "",
          email: dbUser.email,
          role: userRole,
          roleType,
          accessLevel,
          affiliation,
          plan: (dbUser.tier || "Free") as any,
          createdAt: dbUser.created_at || new Date().toISOString(),
          
          creditsRemaining,
          signupBonusGranted: true,
          creditsUsed,
          totalGranted
        };

        await attachUserPreferences(userObj, dbUser);

        const enriched = await enrichUser(userObj);
        const cleanEmail = (userObj.email || "").toLowerCase().trim();
        const matchedInstMember = instituteStore.getMembers().find(
          m => m.status !== "deleted" && (
            m.userId === userObj.id ||
            (m.email && cleanEmail && m.email.toLowerCase().trim() === cleanEmail)
          )
        );
        const matchedInst = instituteStore.getInstitutes().find(
          i => (i.contactEmail && cleanEmail && i.contactEmail.toLowerCase().trim() === cleanEmail) || i.ownerUserId === userObj.id
        );
        const finalMember = matchedInstMember || (matchedInst ? {
          id: `mem-admin-${matchedInst.id}`,
          instituteId: matchedInst.id,
          userId: userObj.id,
          role: 'institute_admin',
          name: userObj.name || matchedInst.ownerName,
          email: userObj.email || matchedInst.contactEmail,
          loginId: `ELX-${matchedInst.code}-ADMIN`,
          status: 'active',
          mustResetPassword: false
        } : undefined);

        const activeInstituteObj = matchedInst || (finalMember?.instituteId ? instituteStore.getInstitutes().find(i => i.id === finalMember.instituteId) : undefined);
        const instituteBranding = activeInstituteObj?.branding ? {
          primaryColor: activeInstituteObj.branding.primaryColor || '#7C4DEF',
          secondaryColor: activeInstituteObj.branding.secondaryColor || '#6337D6',
          instituteName: activeInstituteObj.branding.instituteName || activeInstituteObj.name,
          logoUrl: activeInstituteObj.branding.logoUrl || '',
          tagline: activeInstituteObj.branding.tagline || ''
        } : undefined;

        if (finalMember) {
          (enriched as any).isInstituteMember = true;
          (enriched as any).instituteId = finalMember.instituteId;
          (enriched as any).instituteRole = finalMember.role;
          (enriched as any).roleType = finalMember.role;
        }

        return res.json({
          user: enriched,
          instituteMember: finalMember,
          instituteBranding,
          mustResetPassword: Boolean(finalMember?.mustResetPassword)
        });
      } else {
        const localU = serverDb.getUsers().find(u => u.id === userId);
        if (localU) {
          return await fetchLocalProfile();
        }
        console.warn("Profile not found on Supabase or fetch error:", fetchError);
        return res.status(401).json({ error: "Account not found or deleted by administration." });
      }
    } catch (e) {
      console.error("Exception in Supabase profile:", e);
      return res.status(401).json({ error: "Account not found or deleted." });
    }
  } else {
    return await fetchLocalProfile();
  }

  async function fetchLocalProfile() {
    const user = serverDb.getUsers().find(u => u.id === userId);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }
    if (user.isSuspended) {
      return res.status(403).json({ error: "This account has been suspended by administration. Please contact support." });
    }

    const enriched = await enrichUser(user);
    const cleanEmail = (user.email || "").toLowerCase().trim();
    const matchedInstMember = instituteStore.getMembers().find(
      m => m.status !== "deleted" && (
        m.userId === user.id ||
        (m.email && cleanEmail && m.email.toLowerCase().trim() === cleanEmail)
      )
    );
    const matchedInst = instituteStore.getInstitutes().find(
      i => (i.contactEmail && cleanEmail && i.contactEmail.toLowerCase().trim() === cleanEmail) || i.ownerUserId === user.id
    );
    const finalMember = matchedInstMember || (matchedInst ? {
      id: `mem-admin-${matchedInst.id}`,
      instituteId: matchedInst.id,
      userId: user.id,
      role: 'institute_admin',
      name: user.name || matchedInst.ownerName,
      email: user.email || matchedInst.contactEmail,
      loginId: `ELX-${matchedInst.code}-ADMIN`,
      status: 'active',
      mustResetPassword: false
    } : undefined);

    return res.json({
      user: enriched,
      instituteMember: finalMember,
      mustResetPassword: Boolean(finalMember?.mustResetPassword)
    });
  }
});

app.get("/api/auth/current", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1] || "";
  const userId = await resolveUserIdFromToken(token);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized session" });
  }

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbUser, error: fetchError } = await client
        .from("users")
        .select("*")
        .eq("id", userId)
        .maybeSingle();

      if (dbUser && !fetchError) {
        if (dbUser.is_suspended || dbUser.is_disabled) {
          return res.status(403).json({ error: "This account has been suspended by administration. Please contact support." });
        }
        console.log("SUPABASE_USER_FETCHED", dbUser.id);

        const creditsRemaining = dbUser.credits_remaining ?? 0;
        const { creditsUsed, totalGranted } = await getSupabaseCredits(userId, creditsRemaining, dbUser.tier);

        const roleType = dbUser.role_type || (isAdmin(dbUser.email) ? 'super_admin' : 'normal_user');
        const accessLevel = dbUser.access_level || 'full_access';
        const affiliation = dbUser.affiliation || 'B2C';
        const userRole: 'admin' | 'user' = (roleType === 'super_admin' || isAdmin(dbUser.email, dbUser)) ? 'admin' : 'user';

        const userObj: User = {
          id: dbUser.id,
          name: dbUser.name || "",
          email: dbUser.email,
          role: userRole,
          roleType,
          accessLevel,
          affiliation,
          plan: (dbUser.tier || "Free") as any,
          createdAt: dbUser.created_at || new Date().toISOString(),
          
          creditsRemaining,
          signupBonusGranted: true,
          creditsUsed,
          totalGranted
        };

        await attachUserPreferences(userObj, dbUser);

        const uList = serverDb.getUsers();
        const existingIdx = uList.findIndex(u => u.id === userObj.id);
        if (existingIdx === -1) {
          uList.push(userObj);
          serverDb.setUsers(uList);
        } else {
          uList[existingIdx] = { ...uList[existingIdx], ...userObj };
          serverDb.setUsers(uList);
        }

        const enriched = await enrichUser(userObj);
        const cleanEmail = (userObj.email || "").toLowerCase().trim();
        const matchedInstMember = instituteStore.getMembers().find(
          m => m.status !== "deleted" && (
            m.userId === userObj.id ||
            (m.email && cleanEmail && m.email.toLowerCase().trim() === cleanEmail)
          )
        );
        const matchedInst = instituteStore.getInstitutes().find(
          i => (i.contactEmail && cleanEmail && i.contactEmail.toLowerCase().trim() === cleanEmail) || i.ownerUserId === userObj.id
        );
        const finalMember = matchedInstMember || (matchedInst ? {
          id: `mem-admin-${matchedInst.id}`,
          instituteId: matchedInst.id,
          userId: userObj.id,
          role: 'institute_admin',
          name: userObj.name || matchedInst.ownerName,
          email: userObj.email || matchedInst.contactEmail,
          loginId: `ELX-${matchedInst.code}-ADMIN`,
          status: 'active',
          mustResetPassword: false
        } : undefined);

        const activeInstituteObj = matchedInst || (finalMember?.instituteId ? instituteStore.getInstitutes().find(i => i.id === finalMember.instituteId) : undefined);
        const instituteBranding = activeInstituteObj?.branding ? {
          primaryColor: activeInstituteObj.branding.primaryColor || '#7C4DEF',
          secondaryColor: activeInstituteObj.branding.secondaryColor || '#6337D6',
          instituteName: activeInstituteObj.branding.instituteName || activeInstituteObj.name,
          logoUrl: activeInstituteObj.branding.logoUrl || '',
          tagline: activeInstituteObj.branding.tagline || ''
        } : undefined;

        if (finalMember) {
          (enriched as any).isInstituteMember = true;
          (enriched as any).instituteId = finalMember.instituteId;
          (enriched as any).instituteRole = finalMember.role;
          (enriched as any).roleType = finalMember.role;
        }

        return res.json({
          user: enriched,
          instituteMember: finalMember,
          instituteBranding,
          mustResetPassword: Boolean(finalMember?.mustResetPassword)
        });
      } else {
        const localU = serverDb.getUsers().find(u => u.id === userId);
        if (localU) {
          return await fetchLocalCurrent();
        }
        console.warn("Current user not found on Supabase:", fetchError);
        return res.status(401).json({ error: "Account not found or deleted by administration." });
      }
    } catch (e) {
      console.error("Exception in Supabase current:", e);
      return await fetchLocalCurrent();
    }
  } else {
    return await fetchLocalCurrent();
  }

  async function fetchLocalCurrent() {
    let user = serverDb.getUsers().find(u => u.id === userId);
    if (user && user.isSuspended) {
      return res.status(403).json({ error: "This account has been suspended by administration. Please contact support." });
    }
    if (!user) {
      return res.status(401).json({ error: "User session not found. Please log in." });
    }

    const enriched = await enrichUser(user);
    const cleanEmail = (user.email || "").toLowerCase().trim();
    const matchedInstMember = instituteStore.getMembers().find(
      m => m.status !== "deleted" && (
        m.userId === user.id ||
        (m.email && cleanEmail && m.email.toLowerCase().trim() === cleanEmail)
      )
    );
    const matchedInst = instituteStore.getInstitutes().find(
      i => (i.contactEmail && cleanEmail && i.contactEmail.toLowerCase().trim() === cleanEmail) || i.ownerUserId === user.id
    );
    const finalMember = matchedInstMember || (matchedInst ? {
      id: `mem-admin-${matchedInst.id}`,
      instituteId: matchedInst.id,
      userId: user.id,
      role: 'institute_admin',
      name: user.name || matchedInst.ownerName,
      email: user.email || matchedInst.contactEmail,
      loginId: `ELX-${matchedInst.code}-ADMIN`,
      status: 'active',
      mustResetPassword: false
    } : undefined);

    const activeInstituteObj = matchedInst || (finalMember?.instituteId ? instituteStore.getInstitutes().find(i => i.id === finalMember.instituteId) : undefined);
    const instituteBranding = activeInstituteObj?.branding ? {
      primaryColor: activeInstituteObj.branding.primaryColor || '#7C4DEF',
      secondaryColor: activeInstituteObj.branding.secondaryColor || '#6337D6',
      instituteName: activeInstituteObj.branding.instituteName || activeInstituteObj.name,
      logoUrl: activeInstituteObj.branding.logoUrl || '',
      tagline: activeInstituteObj.branding.tagline || ''
    } : undefined;

    res.json({
      user: enriched,
      instituteMember: finalMember,
      instituteBranding,
      mustResetPassword: Boolean(finalMember?.mustResetPassword)
    });
  }
});

app.get("/api/credits/summary", async (req, res) => {
  let userId = await getAuthUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized session" });
  }

  try {
    const summary = await getUserCreditSummary(userId, req);
    return res.json({
      creditsRemaining: summary.creditsRemaining,
      creditsUsed: summary.creditsUsed,
      totalGranted: summary.totalGranted,
      remainingCredits: summary.creditsRemaining,
      usedCredits: summary.creditsUsed,
      totalCredits: summary.totalGranted
    });
  } catch (err) {
    console.error("Error in GET /api/credits/summary:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.post("/api/auth/update-profile", async (req, res) => {
  let userId = await getAuthUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const {
    name,
    email,
    userType,
    studyField,
    preferredLanguage,
    customLanguage,
    preparationGoals,
    discoverySource,
    onboardingCompleted,
    customUserType,
    customStudyField,
    customDiscovery,
    customPrepGoal
  } = req.body;

  let resolvedUserType = userType;
  if (userType === "Other" && typeof customUserType === "string" && customUserType.trim()) {
    resolvedUserType = customUserType.trim();
  } else if (typeof userType === "string" && userType.trim()) {
    resolvedUserType = userType.trim();
  }

  let resolvedStudyField = studyField;
  if (studyField === "Other" && typeof customStudyField === "string" && customStudyField.trim()) {
    resolvedStudyField = customStudyField.trim();
  } else if (typeof studyField === "string" && studyField.trim()) {
    resolvedStudyField = studyField.trim();
  }

  let resolvedDiscovery = discoverySource;
  if (discoverySource === "Other" && typeof customDiscovery === "string" && customDiscovery.trim()) {
    resolvedDiscovery = customDiscovery.trim();
  } else if (typeof discoverySource === "string" && discoverySource.trim()) {
    resolvedDiscovery = discoverySource.trim();
  }

  let resolvedGoals = Array.isArray(preparationGoals) ? [...preparationGoals] : (preparationGoals ? [preparationGoals] : []);
  if (resolvedGoals.includes("Other")) {
    resolvedGoals = resolvedGoals.filter(g => g !== "Other");
    if (typeof customPrepGoal === "string" && customPrepGoal.trim()) {
      resolvedGoals.push(customPrepGoal.trim());
    }
  }

  let resolvedPrefLang = preferredLanguage;
  let resolvedCustomLang = customLanguage;
  if (preferredLanguage === "Other" || preferredLanguage === "Custom") {
    resolvedPrefLang = "Other";
    if (typeof customLanguage === "string") {
      resolvedCustomLang = customLanguage.trim();
    }
  } else if (typeof preferredLanguage === "string" && preferredLanguage.trim()) {
    resolvedPrefLang = preferredLanguage.trim();
    resolvedCustomLang = "";
  }

  // Always sync to local serverDb first
  const users = serverDb.getUsers();
  let userIndex = users.findIndex(u => u.id === userId);

  if (userIndex === -1) {
    return res.status(404).json({ error: "User not found" });
  }

  if (userIndex !== -1) {
    if (name && typeof name === "string" && name.trim()) users[userIndex].name = name.trim();
    if (userType !== undefined) users[userIndex].userType = resolvedUserType;
    if (studyField !== undefined) users[userIndex].studyField = resolvedStudyField;
    if (preferredLanguage !== undefined) users[userIndex].preferredLanguage = resolvedPrefLang;
    if (customLanguage !== undefined) users[userIndex].customLanguage = resolvedCustomLang;
    if (preparationGoals !== undefined) users[userIndex].preparationGoals = resolvedGoals;
    if (discoverySource !== undefined) users[userIndex].discoverySource = resolvedDiscovery;
    if (onboardingCompleted !== undefined) users[userIndex].onboardingCompleted = onboardingCompleted;
    if (email && email.toLowerCase() !== users[userIndex].email) {
      if (users.some(u => u.email.toLowerCase() === email.toLowerCase() && u.id !== userId)) {
        return res.status(400).json({ error: "Email already taken" });
      }
      users[userIndex].email = email.toLowerCase();
    }
    serverDb.setUsers(users);
  }

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const userUpdates: any = {};
      if (name && typeof name === "string" && name.trim()) userUpdates.name = name.trim();
      if (email) userUpdates.email = email.toLowerCase();

      if (Object.keys(userUpdates).length > 0) {
        await client.from("users").update(userUpdates).eq("id", userId);
      }

      // Preserve existing onboarding_completed status if not explicitly passed
      const existingCompleted = (userIndex !== -1 && users[userIndex].onboardingCompleted !== undefined)
        ? Boolean(users[userIndex].onboardingCompleted)
        : true;
      const resolvedCompleted = onboardingCompleted !== undefined ? Boolean(onboardingCompleted) : existingCompleted;

      // Store onboarding preferences in dedicated public.onboarding table
      const onboardingRecord: any = {
        user_id: userId,
        onboarding_completed: resolvedCompleted,
        updated_at: new Date().toISOString()
      };
      if (userType !== undefined) onboardingRecord.user_type = resolvedUserType;
      if (studyField !== undefined) onboardingRecord.study_field = resolvedStudyField;
      if (preferredLanguage !== undefined) onboardingRecord.preferred_language = resolvedPrefLang;
      if (customLanguage !== undefined) onboardingRecord.custom_language = resolvedCustomLang;
      if (preparationGoals !== undefined) {
        onboardingRecord.preparation_goals = resolvedGoals;
      }
      if (discoverySource !== undefined) onboardingRecord.discovery_source = resolvedDiscovery;

      await client.from("onboarding").upsert(onboardingRecord, { onConflict: "user_id" });
    } catch (e) {
      console.warn("Supabase update error:", e);
    }
  }

  const updatedUser = users.find(u => u.id === userId);
  if (!updatedUser) {
    return res.status(404).json({ error: "User not found" });
  }

  const enriched = await enrichUser(updatedUser);
  return res.json({ user: enriched });
});

app.post("/api/user/onboarding", async (req, res) => {
  let userId = await getAuthUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized session" });
  }

  const {
    name,
    userType,
    studyField,
    preferredLanguage,
    customLanguage,
    preparationGoals,
    discoverySource,
    onboardingCompleted = true,
    customUserType,
    customStudyField,
    customDiscovery,
    customPrepGoal
  } = req.body;

  let resolvedUserType = userType;
  if (userType === "Other" && typeof customUserType === "string" && customUserType.trim()) {
    resolvedUserType = customUserType.trim();
  } else if (typeof userType === "string" && userType.trim()) {
    resolvedUserType = userType.trim();
  }

  let resolvedStudyField = studyField;
  if (studyField === "Other" && typeof customStudyField === "string" && customStudyField.trim()) {
    resolvedStudyField = customStudyField.trim();
  } else if (typeof studyField === "string" && studyField.trim()) {
    resolvedStudyField = studyField.trim();
  }

  let resolvedDiscovery = discoverySource;
  if (discoverySource === "Other" && typeof customDiscovery === "string" && customDiscovery.trim()) {
    resolvedDiscovery = customDiscovery.trim();
  } else if (typeof discoverySource === "string" && discoverySource.trim()) {
    resolvedDiscovery = discoverySource.trim();
  }

  let resolvedGoals = Array.isArray(preparationGoals) ? [...preparationGoals] : (preparationGoals ? [preparationGoals] : []);
  if (resolvedGoals.includes("Other")) {
    resolvedGoals = resolvedGoals.filter(g => g !== "Other");
    if (typeof customPrepGoal === "string" && customPrepGoal.trim()) {
      resolvedGoals.push(customPrepGoal.trim());
    }
  }

  let resolvedPrefLang = preferredLanguage;
  let resolvedCustomLang = customLanguage;
  if (preferredLanguage === "Other" || preferredLanguage === "Custom") {
    resolvedPrefLang = "Other";
    if (typeof customLanguage === "string") {
      resolvedCustomLang = customLanguage.trim();
    }
  } else if (typeof preferredLanguage === "string" && preferredLanguage.trim()) {
    resolvedPrefLang = preferredLanguage.trim();
    resolvedCustomLang = "";
  }

  const resolvedCompleted = Boolean(onboardingCompleted);

  const users = serverDb.getUsers();
  let userIndex = users.findIndex(u => u.id === userId);

  if (userIndex !== -1) {
    if (name && typeof name === "string" && name.trim()) {
      users[userIndex].name = name.trim();
    }
    if (userType !== undefined) users[userIndex].userType = resolvedUserType;
    if (studyField !== undefined) users[userIndex].studyField = resolvedStudyField;
    if (preferredLanguage !== undefined) users[userIndex].preferredLanguage = resolvedPrefLang;
    if (customLanguage !== undefined) users[userIndex].customLanguage = resolvedCustomLang;
    if (preparationGoals !== undefined) users[userIndex].preparationGoals = resolvedGoals;
    if (discoverySource !== undefined) users[userIndex].discoverySource = resolvedDiscovery;
    users[userIndex].onboardingCompleted = resolvedCompleted;
    serverDb.setUsers(users);
  } else {
    const newUserRecord: any = {
      id: userId,
      email: "",
      name: (name && typeof name === "string" && name.trim()) ? name.trim() : "Student",
      role: "user",
      plan: "Free",
      userType: resolvedUserType,
      studyField: resolvedStudyField,
      preferredLanguage: resolvedPrefLang,
      customLanguage: resolvedCustomLang,
      preparationGoals: resolvedGoals,
      discoverySource: resolvedDiscovery,
      onboardingCompleted: resolvedCompleted
    };
    users.push(newUserRecord);
    serverDb.setUsers(users);
  }

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const trimmedName = (name && typeof name === "string" && name.trim()) ? name.trim() : "";

      // 1. Save ONLY name in public.users.name
      if (trimmedName) {
        await client.from("users").update({ name: trimmedName }).eq("id", userId);
      }

      // 2. Store ALL other onboarding data in dedicated public.onboarding table
      const onboardingRecord = {
        user_id: userId,
        user_type: resolvedUserType !== undefined ? resolvedUserType : null,
        study_field: resolvedStudyField !== undefined ? resolvedStudyField : null,
        preferred_language: resolvedPrefLang !== undefined ? resolvedPrefLang : null,
        custom_language: resolvedCustomLang !== undefined ? resolvedCustomLang : null,
        preparation_goals: resolvedGoals,
        discovery_source: resolvedDiscovery !== undefined ? resolvedDiscovery : null,
        onboarding_completed: resolvedCompleted,
        updated_at: new Date().toISOString()
      };

      await client.from("onboarding").upsert(onboardingRecord, { onConflict: "user_id" });
    } catch (e) {
      console.warn("Supabase onboarding update warning:", e);
    }
  }

  const targetUser = users.find(u => u.id === userId) || { id: userId, name: name || "Student", onboardingCompleted: resolvedCompleted } as any;
  const enriched = await enrichUser(targetUser);
  return res.json({ success: true, user: enriched });
});

app.post("/api/auth/change-password", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1] || "";
  const userId = await resolveUserIdFromToken(token);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized session" });
  }

  const { current, next, confirm } = req.body;

  if (!current || !next) {
    return res.status(400).json({ error: "Current and new passwords are required." });
  }

  if (next !== confirm) {
    return res.status(400).json({ error: "New password and confirmation do not match." });
  }

  const passCheck = validateStrongPassword(String(next));
  if (!passCheck.isValid) {
    return res.status(400).json({ error: passCheck.reason });
  }

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbUser } = await client.from("users").select("email").eq("id", userId).maybeSingle();
      const userEmail = dbUser?.email;

      if (userEmail) {
        // 1. Securely verify current password
        const { error: verifyErr } = await supabase.auth.signInWithPassword({
          email: userEmail,
          password: current
        });

        if (verifyErr) {
          return res.status(400).json({ error: "Current password is incorrect." });
        }

        // 2. Update password via admin client or standard client
        const hasValidAdmin = isServiceRoleKeyValid(process.env.SUPABASE_SERVICE_ROLE_KEY, process.env.SUPABASE_ANON_KEY);
        if (hasValidAdmin && supabaseAdmin) {
          const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
            password: next
          });
          if (updateErr) {
            return res.status(400).json({ error: updateErr.message });
          }
        } else {
          const { error: updateErr } = await supabase.auth.updateUser({ password: next });
          if (updateErr) {
            return res.status(400).json({ error: updateErr.message });
          }
        }

        // Invalidate all server sessions & Supabase session globally so old tokens cannot be reused
        serverDb.revokeUserSessions(userId);
        if (hasValidAdmin && supabaseAdmin && token) {
          try {
            await supabaseAdmin.auth.admin.signOut(token, 'global');
          } catch (soErr) {
            console.warn("Change password session signout:", soErr);
          }
        }

        return res.json({ success: true, message: "Password updated successfully." });
      }
    } catch (e: any) {
      console.error("Change password error:", e);
      return res.status(500).json({ error: e.message || "Failed to update password." });
    }
  }

  const localUsers = serverDb.getUsers();
  const localUser = localUsers.find(u => u.id === userId);
  if (localUser) {
    if (localUser.passwordHash) {
      const verification = verifyPassword(current, localUser.passwordHash);
      if (!verification.valid) {
        return res.status(400).json({ error: "Current password is incorrect." });
      }
    }
    localUser.passwordHash = hashPassword(next);
    serverDb.setUsers(localUsers);
    serverDb.revokeUserSessions(userId);
    return res.json({ success: true, message: "Password updated successfully." });
  }

  return res.status(404).json({ error: "User account not found." });
});

app.post("/api/auth/forgot-password", async (req, res) => {
  const { email } = req.body;
  if (!email || !email.includes("@")) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }

  const normalizedEmail = email.toLowerCase().trim();
  const origin = req.headers.origin || `https://${req.headers.host}` || 'http://localhost:3000';
  const recoveryUrl = `${origin}/reset-password`;

  if (USE_SUPABASE) {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: recoveryUrl
      });
      if (error) {
        console.warn("[Forgot Password] Supabase reset warning:", error.message);
      }
    } catch (err) {
      console.warn("[Forgot Password] Exception sending recovery email:", err);
    }
  }

  // Always return identical success response to prevent user email enumeration
  return res.json({
    success: true,
    message: "If an account exists with this email, a password reset link has been sent. Please check your inbox."
  });
});

app.post("/api/auth/reset-password", async (req, res) => {
  const { password, confirmPassword } = req.body;
  const passCheck = validateStrongPassword(String(password || ""));
  if (!passCheck.isValid) {
    return res.status(400).json({ error: passCheck.error });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: "Passwords do not match." });
  }

  const bearerToken = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!bearerToken) {
    return res.status(401).json({ error: "Unauthorized: Missing password recovery session token." });
  }

  if (USE_SUPABASE && bearerToken.split(".").length === 3 && supabaseAdmin) {
    try {
      const { data: authData, error: userErr } = await supabaseAdmin.auth.getUser(bearerToken);
      if (userErr || !authData?.user) {
        return res.status(401).json({ error: "Invalid or expired password recovery link." });
      }
      const { error } = await supabaseAdmin.auth.admin.updateUserById(authData.user.id, { password });
      if (error) {
        return res.status(400).json({ error: error.message });
      }
      serverDb.revokeUserSessions(authData.user.id);
      return res.json({ success: true, message: "Password successfully reset!" });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Failed to reset password." });
    }
  }

  const authedUserId = await resolveUserIdFromToken(bearerToken);
  if (!authedUserId) {
    return res.status(401).json({ error: "Unauthorized: Invalid or expired reset session." });
  }
  const users = serverDb.getUsers();
  const idx = users.findIndex(u => u.id === authedUserId);
  if (idx === -1) {
    return res.status(404).json({ error: "Account not found." });
  }
  users[idx].passwordHash = hashPassword(password);
  serverDb.setUsers(users);
  serverDb.revokeUserSessions(authedUserId);
  return res.json({ success: true, message: "Password successfully reset!" });
});

app.post("/api/auth/refresh", async (req, res) => {
  try {
    const refreshToken = String(req.body?.refreshToken || req.headers["x-refresh-token"] || "").trim();
    if (!refreshToken) {
      return res.status(401).json({ error: "Missing refresh token. Please log in again." });
    }

    let rotated = serverDb.refreshSessionToken(refreshToken);
    if (!rotated && USE_SUPABASE) {
      await serverDb.refreshSessionsFromSupabase();
      rotated = serverDb.refreshSessionToken(refreshToken);
    }
    if (!rotated) {
      return res.status(401).json({ error: "Session expired or invalidated. Please log in again." });
    }

    const localUsers = serverDb.getUsers();
    let user = localUsers.find(u => u.id === rotated.userId);
    if (USE_SUPABASE) {
      try {
        const client = supabaseAdmin || supabase;
        const { data: dbUser } = await client.from("users").select("*").eq("id", rotated.userId).maybeSingle();
        if (dbUser) {
          if (dbUser.is_suspended || dbUser.is_disabled) {
            serverDb.revokeUserSessions(rotated.userId);
            await serverDb.syncSessionsToSupabase(true);
            return res.status(403).json({ error: "This account has been suspended." });
          }
          if (!user) {
            user = {
              id: dbUser.id,
              name: dbUser.name || "",
              email: dbUser.email,
              role: isAdmin(dbUser.email, dbUser) ? "admin" : "user",
              plan: dbUser.tier || "Free",
              createdAt: dbUser.created_at || new Date().toISOString(),
              creditsRemaining: dbUser.credits_remaining ?? 0
            };
          }
        }
      } catch (_) {}
    }

    if (!user || user.isSuspended) {
      serverDb.revokeUserSessions(rotated.userId);
      await serverDb.syncSessionsToSupabase(true);
      return res.status(401).json({ error: "Account unavailable or suspended. Please log in again." });
    }

    await serverDb.syncSessionsToSupabase(true);
    const enriched = await enrichUser(user);
    return res.json({
      success: true,
      token: rotated.token,
      refreshToken: rotated.refreshToken,
      expiresAt: rotated.expiresAt,
      refreshExpiresAt: rotated.refreshExpiresAt,
      user: enriched
    });
  } catch (err: any) {
    console.error("[AUTH_REFRESH] Error refreshing session:", err);
    return res.status(500).json({ error: "Failed to refresh session." });
  }
});

app.post("/api/auth/logout", async (req, res) => {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  const refreshToken = typeof req.body?.refreshToken === "string" ? req.body.refreshToken.trim() : undefined;
  let resolvedUserId = token ? serverDb.validateAccessToken(token) : undefined;
  if (!resolvedUserId && token) {
    try {
      resolvedUserId = await resolveUserIdFromToken(token);
    } catch (e) {}
  }
  if (token || refreshToken) {
    serverDb.deleteSession(token, refreshToken);
  }
  if (resolvedUserId) {
    serverDb.revokeUserSessions(resolvedUserId);
  }
  await serverDb.flushCriticalSync(1);
  res.json({ success: true });
});

const handleAccountDeletion = async (req: Request, res: Response) => {
  const token = req.headers.authorization?.split(" ")[1] || "";
  const userId = await resolveUserIdFromToken(token);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized session. Please log in again." });
  }

  const { password } = req.body || {};

  let userEmail = "";
  let isSupabaseUser = false;
  let isOAuthUser = false;
  let authUserId: string | null = null;
  let authUserExistsInAuth = false;

  // 1. Resolve user profile and email from public.users or local serverDb
  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbUser } = await client.from("users").select("id, email").eq("id", userId).maybeSingle();
      if (dbUser?.email) {
        userEmail = dbUser.email;
        isSupabaseUser = true;
      }
    } catch (e) {}
  }

  if (!userEmail) {
    const localUser = serverDb.getUsers().find(u => u.id === userId);
    if (localUser) {
      userEmail = localUser.email;
    }
  }

  // Check if token is a Supabase JWT to extract user claims
  if (token && token.split(".").length === 3) {
    try {
      const { data: jwtUser } = await supabase.auth.getUser(token);
      if (jwtUser?.user) {
        authUserId = jwtUser.user.id;
        authUserExistsInAuth = true;
        isSupabaseUser = true;
        if (!userEmail && jwtUser.user.email) {
          userEmail = jwtUser.user.email;
        }
        const provider = jwtUser.user.app_metadata?.provider || "";
        if (provider && provider !== "email") {
          isOAuthUser = true;
        }
      }
    } catch (e) {}
  }

  // Check OAuth provider via admin client if available and not yet determined
  if (isSupabaseUser && !isOAuthUser && supabaseAdmin?.auth?.admin) {
    try {
      const { data: authData } = await supabaseAdmin.auth.admin.getUserById(userId);
      if (authData?.user) {
        authUserId = authData.user.id;
        authUserExistsInAuth = true;
        const provider = authData.user.app_metadata?.provider || "";
        if (provider && provider !== "email") {
          isOAuthUser = true;
        }
      }
    } catch (authLookupErr) {
      console.warn("[ACCOUNT_PURGE] Auth provider lookup note:", authLookupErr);
    }
  }

  // 2. Re-authenticate user
  if (isOAuthUser) {
    // For OAuth accounts, verify active JWT session
    try {
      const { data: sessionUser, error: sessionErr } = await supabase.auth.getUser(token);
      if (sessionErr || !sessionUser?.user || (sessionUser.user.id !== userId && sessionUser.user.id !== authUserId)) {
        return res.status(401).json({ error: "OAuth session verification failed. Please re-authenticate." });
      }
      authUserId = sessionUser.user.id;
      authUserExistsInAuth = true;
    } catch (err: any) {
      return res.status(401).json({ error: "OAuth verification failed." });
    }
  } else {
    // Password verification required for all non-OAuth accounts
    if (!password) {
      return res.status(400).json({ error: "Please enter your password to confirm account deletion." });
    }

    let verified = false;

    // First attempt verification against Supabase Auth if email is known
    if (userEmail) {
      const { data: authSignInRes, error: verifyErr } = await supabase.auth.signInWithPassword({
        email: userEmail,
        password
      });

      if (!verifyErr && authSignInRes?.user) {
        verified = true;
        authUserId = authSignInRes.user.id;
        authUserExistsInAuth = true;
        isSupabaseUser = true;
      }
    }

    // Fallback: verify against local credential storage
    if (!verified) {
      const localCandidate = serverDb.getUsers().find(u => u.id === userId || (userEmail && u.email?.toLowerCase() === userEmail.toLowerCase()));
      if (localCandidate && localCandidate.passwordHash) {
        const verification = verifyPassword(password, localCandidate.passwordHash);
        if (verification.valid) {
          verified = true;
          if (verification.needsUpgrade) {
            localCandidate.passwordHash = hashPassword(password);
            serverDb.setUsers(serverDb.getUsers());
          }
        }
      }
    }

    if (!verified) {
      return res.status(400).json({ error: "Incorrect password. Recent authentication is required to delete your account." });
    }
  }

  // 3. Identify whether corresponding auth.users identity exists
  // If we don't have authUserId yet but user is UUID in public.users, check if auth record exists
  if (!authUserId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    if (supabaseAdmin && isServiceRoleKeyValid()) {
      try {
        const { data: authCheck } = await supabaseAdmin.auth.admin.getUserById(userId);
        if (authCheck?.user) {
          authUserId = authCheck.user.id;
          authUserExistsInAuth = true;
        }
      } catch (e) {}
    } else {
      // If Supabase is active and userId is a UUID, assume auth.users identity exists or is managed by Supabase
      authUserExistsInAuth = isSupabaseUser;
      authUserId = userId;
    }
  }

  console.log(`[ACCOUNT_PURGE] Verification passed for userId=${userId}, email=${userEmail}, authUserId=${authUserId}, authUserExists=${authUserExistsInAuth}, isOAuth=${isOAuthUser}`);

  // 4. Supabase Auth identity deletion
  // If the user identity exists in Supabase Auth (or is a Supabase user):
  // Check if genuine administrative service-role secret is configured
  const hasValidAdmin = isServiceRoleKeyValid(process.env.SUPABASE_SERVICE_ROLE_KEY, process.env.SUPABASE_ANON_KEY);

  if (authUserExistsInAuth || isSupabaseUser) {
    if (!hasValidAdmin || !supabaseAdmin) {
      console.error("[ACCOUNT_PURGE] BLOCKED: SUPABASE_SERVICE_ROLE_KEY is missing or invalid. Cannot delete auth.users identity.");
      return res.status(503).json({
        error: "Account deletion cannot proceed: Supabase administrative service-role secret is missing or invalid. Deleting the authentication identity from auth.users requires a genuine service_role secret key.",
        code: "SERVICE_ROLE_KEY_REQUIRED",
        authDeletionBlocked: true,
        configRequired: "Configure SUPABASE_SERVICE_ROLE_KEY in .env or the server environment with your Supabase project's service_role secret key (Project Settings > API > Project API keys > service_role secret)."
      });
    }

    // Delete Supabase Auth identity through Admin API using actual Supabase Auth UUID
    const targetAuthId = authUserId || userId;
    const { error: deleteAuthErr } = await supabaseAdmin.auth.admin.deleteUser(targetAuthId);
    if (deleteAuthErr) {
      console.error("[ACCOUNT_PURGE] Supabase Auth admin deleteUser failed:", deleteAuthErr);
      return res.status(500).json({
        error: `Failed to delete Supabase Auth identity: ${deleteAuthErr.message}`,
        code: "AUTH_DELETION_FAILED",
        authDeletionBlocked: true
      });
    }
    console.log("[ACCOUNT_PURGE] Successfully deleted Supabase Auth identity:", targetAuthId);
  }

  // 5. Clean up user's database records and Storage objects (executed ONLY after Auth deletion succeeded or was not required)
  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;

      // Storage cleanup (files owned by this user across all buckets)
      try {
        const { data: buckets } = await client.storage.listBuckets();
        if (Array.isArray(buckets)) {
          for (const b of buckets) {
            try {
              const { data: files } = await client.storage.from(b.name).list(userId);
              if (Array.isArray(files) && files.length > 0) {
                const paths = files.map((f: any) => `${userId}/${f.name}`);
                await client.storage.from(b.name).remove(paths);
              }
            } catch (storageErr) {
              // Ignore bucket not found / no permission
            }
          }
        }
      } catch (storageEx) {
        console.warn("[ACCOUNT_PURGE] Storage cleanup note:", storageEx);
      }

      // Comprehensive relational database cleanup across all user-owned tables
      await Promise.allSettled([
        client.from("users").delete().eq("id", userId),
        client.from("notes").delete().eq("user_id", userId),
        client.from("quizzes").delete().eq("user_id", userId),
        client.from("quiz_attempts").delete().eq("user_id", userId),
        client.from("mindmaps").delete().eq("user_id", userId),
        client.from("mind_maps").delete().eq("user_id", userId),
        client.from("flashcard_sets").delete().eq("user_id", userId),
        client.from("flashcard_progress").delete().eq("user_id", userId),
        client.from("flashcard_decks").delete().eq("user_id", userId),
        client.from("credit_ledger").delete().eq("user_id", userId),
        client.from("subscriptions").delete().eq("user_id", userId),
        client.from("api_usage").delete().eq("user_id", userId),
        client.from("referrals").delete().eq("referrer_user_id", userId),
        client.from("referrals").delete().eq("referred_user_id", userId),
        client.from("summary_audits").delete().eq("user_id", userId),
        client.from("oral_test_sessions").delete().eq("user_id", userId),
        client.from("user_xp").delete().eq("user_id", userId),
        client.from("xp_ledger").delete().eq("user_id", userId),
        client.from("revision_reminders").delete().eq("user_id", userId),
        client.from("weak_topics").delete().eq("user_id", userId),
        client.from("ai_teacher_chats").delete().eq("user_id", userId),
        client.from("bookmarks").delete().eq("user_id", userId),
        client.from("daily_checkins").delete().eq("user_id", userId),
        client.from("streak_restores").delete().eq("user_id", userId),
        client.from("learning_paths").delete().eq("user_id", userId),
        client.from("learning_path_courses").delete().eq("user_id", userId),
        client.from("learning_path_progress").delete().eq("user_id", userId),
        client.from("revision_schedules").delete().eq("user_id", userId)
      ]);
    } catch (e: any) {
      console.error("[ACCOUNT_PURGE] Supabase database purge exception:", e);
    }
  }

  // 6. Purge local serverDb collections and in-memory caches
  try {
    serverDb.setUsers(serverDb.getUsers().filter(u => u.id !== userId));
    serverDb.setNotes(serverDb.getNotes().filter(n => n.userId !== userId));
    serverDb.setQuizzes(serverDb.getQuizzes().filter(q => q.userId !== userId));
    serverDb.setQuizAttempts(serverDb.getQuizAttempts().filter(qa => (qa as any).userId !== userId));
    serverDb.setMindMaps(serverDb.getMindMaps().filter(m => m.userId !== userId));
    serverDb.setFlashcardSets(serverDb.getFlashcardSets().filter(f => f.userId !== userId));
    serverDb.setFlashcardProgress(serverDb.getFlashcardProgress().filter(fp => fp.userId !== userId));
    serverDb.setLearningPathCourses(serverDb.getLearningPathCourses().filter(lp => lp.userId !== userId));
    serverDb.setLearningPathProgress(serverDb.getLearningPathProgress().filter(lpp => lpp.userId !== userId));

    const gamMap = serverDb.getGamification();
    if (gamMap[userId]) {
      delete gamMap[userId];
      serverDb.setGamification(gamMap);
    }

    // Invalidate all active session & refresh tokens for deleted user
    serverDb.revokeUserSessions(userId);
  } catch (e: any) {
    console.error("[ACCOUNT_PURGE] serverDb purge error:", e);
  }

  return res.json({
    success: true,
    authDeleted: authUserExistsInAuth || isSupabaseUser,
    message: "Your account and all associated personal learning data have been permanently deleted."
  });
};

app.delete("/api/user/account", handleAccountDeletion);
app.post("/api/auth/delete-account", handleAccountDeletion);

// ==========================================
// YouTube API simulation & Title Parsing
// ==========================================

// youtubeService moved to src/server/services/youtubeService.ts
// youtubeRoutes registered from server.ts
// aiProviders fallback engine moved to src/server/services/aiProviders.ts
// handwrittenRenderer moved to src/server/services/handwrittenRenderer.ts
// supabasePersist moved to src/server/services/supabasePersist.ts

app.get("/api/credit-ledger", async (req, res) => {
  let userId = await getAuthUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized session" });
  }

  try {
    let ledgerRows: any[] = [];

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from("credit_ledger")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Supabase credit_ledger fetch error:", error);
      } else if (data) {
        ledgerRows = data;
      }
    }

    if (!ledgerRows || ledgerRows.length === 0) {
      const notes = serverDb.getNotes().filter(n => n.userId === userId && !n.isTestRender);
      const quizzes = serverDb.getQuizzes().filter(q => q.userId === userId);
      const mindmaps = serverDb.getMindMaps().filter(m => m.userId === userId);
      const flashcards = serverDb.getFlashcardSets().filter(f => f.userId === userId);

      const dynamicRows: any[] = [];

      notes.forEach(note => {
        const cost = -1;
        dynamicRows.push({
          id: note.id,
          user_id: userId,
          amount: cost,
          type: "deduction",
          description: `Credit deducted for generating study notes`,
          created_at: note.date,
          feature_type: "Study Notes",
          source_type: "YouTube",
          resource_id: note.id,
          resource_title: note.title,
          generation_mode: note.notesMode || "PREMIUM_AI",
          video_duration_minutes: note.videoDurationMinutes || null
        });
      });

      quizzes.forEach(quiz => {
        dynamicRows.push({
          id: quiz.id,
          user_id: userId,
          amount: -1,
          type: "deduction",
          description: "Credit deducted for generating quiz",
          created_at: quiz.createdAt,
          feature_type: "Quiz",
          source_type: quiz.sourceType === "YOUTUBE" ? "YouTube" : "Note",
          resource_id: quiz.id,
          resource_title: quiz.title || quiz.videoTitle || "Untitled Quiz",
          generation_mode: null,
          video_duration_minutes: null
        });
      });

      mindmaps.forEach(mm => {
        dynamicRows.push({
          id: mm.id,
          user_id: userId,
          amount: -1,
          type: "deduction",
          description: "Credit deducted for generating mind map",
          created_at: mm.createdAt,
          feature_type: "Mind Map",
          source_type: mm.sourceType === "YOUTUBE" ? "YouTube" : "Note",
          resource_id: mm.id,
          resource_title: mm.title || mm.videoTitle || "Untitled Mind Map",
          generation_mode: null,
          video_duration_minutes: null
        });
      });

      flashcards.forEach(fc => {
        dynamicRows.push({
          id: fc.id,
          user_id: userId,
          amount: -1,
          type: "deduction",
          description: "Credit deducted for generating flashcards",
          created_at: fc.createdAt,
          feature_type: "Flashcards",
          source_type: fc.sourceType === "YOUTUBE" ? "YouTube" : "Note",
          resource_id: fc.id,
          resource_title: fc.title || fc.videoTitle || "Untitled Flashcards",
          generation_mode: fc.mode || null,
          video_duration_minutes: null
        });
      });

      dynamicRows.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      ledgerRows = dynamicRows;
    } else {
      ledgerRows = ledgerRows.map(row => {
        if (row.feature_type && row.resource_title) {
          return row;
        }
        
        let feature_type = row.feature_type || null;
        let source_type = row.source_type || "YouTube";
        let resource_id = row.resource_id || null;
        let resource_title = row.resource_title || null;
        let generation_mode = row.generation_mode || null;
        let video_duration_minutes = row.video_duration_minutes || null;

        const desc = (row.description || "").toLowerCase();
        
        if (desc.includes("note") || desc.includes("transcript")) {
          feature_type = feature_type || "Study Notes";
          if (desc.includes("fast")) feature_type = "Fast Notes";
          if (desc.includes("premium")) feature_type = "Premium Notes";
          
          const note = serverDb.getNotes().find(n => n.userId === row.user_id && (n.title && desc.includes(n.title.toLowerCase())));
          if (note) {
            resource_id = resource_id || note.id;
            resource_title = resource_title || note.title;
            video_duration_minutes = video_duration_minutes || note.videoDurationMinutes || null;
          }
        } else if (desc.includes("quiz")) {
          feature_type = feature_type || "Quiz";
          const quiz = serverDb.getQuizzes().find(q => q.userId === row.user_id && (q.title && desc.includes(q.title.toLowerCase())));
          if (quiz) {
            resource_id = resource_id || quiz.id;
            resource_title = resource_title || quiz.title || quiz.videoTitle;
            source_type = source_type || (quiz.sourceType === "YOUTUBE" ? "YouTube" : "Note");
          }
        } else if (desc.includes("mind map") || desc.includes("mindmap")) {
          feature_type = feature_type || "Mind Map";
          const mm = serverDb.getMindMaps().find(m => m.userId === row.user_id && (m.title && desc.includes(m.title.toLowerCase())));
          if (mm) {
            resource_id = resource_id || mm.id;
            resource_title = resource_title || mm.title || mm.videoTitle;
            source_type = source_type || (mm.sourceType === "YOUTUBE" ? "YouTube" : "Note");
          }
        } else if (desc.includes("flashcard")) {
          feature_type = feature_type || "Flashcards";
          const fc = serverDb.getFlashcardSets().find(f => f.userId === row.user_id && (f.title && desc.includes(f.title.toLowerCase())));
          if (fc) {
            resource_id = resource_id || fc.id;
            resource_title = resource_title || fc.title || fc.videoTitle;
            source_type = source_type || (fc.sourceType === "YOUTUBE" ? "YouTube" : "Note");
            generation_mode = generation_mode || fc.mode;
          }
        }

        if (!resource_title) {
          resource_title = row.description || "Study Material Generation";
        }

        return {
          ...row,
          feature_type,
          source_type,
          resource_id,
          resource_title,
          generation_mode,
          video_duration_minutes
        };
      });
    }

    return res.json({ history: ledgerRows });
  } catch (err) {
    console.error("Error in GET /api/credit-ledger:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});
}

import crypto from "crypto";
import { serverDb } from "../../serverDb";
import { toUuid } from "../../utils/uuid";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { instituteStore } from "../../institute/instituteStore";

export interface SupabaseUserSyncDeps {
  useSupabase: boolean;
  isAdmin: (email: string | undefined, userObj?: any) => boolean;
}

export function createSupabaseUserSync(deps: SupabaseUserSyncDeps) {
  const { useSupabase: USE_SUPABASE, isAdmin } = deps;
  const ensuredUserCache = new Map<string, { roleType: string; affiliation: string; expiresAt: number }>();

async function ensureUserInSupabase(client: any, rawUserId: string, email?: string, name?: string) {
  if (!USE_SUPABASE) return toUuid(rawUserId);
  const uuid = toUuid(rawUserId);
  
  // Guest sessions are temporary browser sessions.
  // Do NOT create guest rows in public.users in Supabase to avoid database clutter.
  if (rawUserId.startsWith("guest") || (email && email.endsWith("@guest.local"))) {
    return uuid;
  }

  // Resolve role, affiliation, and access level from instituteStore and admin rules
  const resolveRoleAndAffiliation = (uEmail: string) => {
    let roleType = isAdmin(uEmail) ? 'super_admin' : 'normal_user';
    let affiliation = 'B2C';
    let accessLevel = 'full_access';

    try {
      const members = instituteStore.getMembers();
      const mem = members.find(m => 
        (m.userId && (m.userId === rawUserId || toUuid(m.userId) === uuid)) || 
        (m.email && uEmail && m.email.toLowerCase() === uEmail.toLowerCase())
      );
      if (mem) {
        roleType = mem.role as any;
        const inst = instituteStore.getInstitutes().find(i => i.id === mem.instituteId);
        if (inst) {
          affiliation = inst.name || inst.slug || 'B2C';
        }
      }
    } catch (e) {}

    return { roleType, affiliation, accessLevel };
  };

  const cached = ensuredUserCache.get(uuid);
  if (cached && cached.expiresAt > Date.now()) {
    const localU = serverDb.getUsers().find(u => u.id === rawUserId || toUuid(u.id) === uuid);
    const checkEmail = email || localU?.email || "";
    const { roleType, affiliation } = resolveRoleAndAffiliation(checkEmail);
    if (cached.roleType === roleType && cached.affiliation === affiliation) {
      return uuid;
    }
  }

  try {
    const { data: existing } = await client.from("users").select("id, role_type, affiliation, access_level, email").eq("id", uuid).maybeSingle();

    if (!existing) {
      let userEmail = email || "";
      let userName = name || "";

      if (!userEmail) {
        const localUsers = serverDb.getUsers();
        const localU = localUsers.find(u => u.id === rawUserId || toUuid(u.id) === uuid);
        if (localU) {
          userEmail = localU.email || "";
          userName = localU.name || "";
        }
      }

      if (!userEmail && !rawUserId.startsWith("guest")) {
        userEmail = `${uuid.substring(0, 8)}@user.local`;
      }

      if (userEmail && !userEmail.endsWith("@guest.local")) {
        const { roleType, affiliation, accessLevel } = resolveRoleAndAffiliation(userEmail);

        await client.from("users").insert({
          id: uuid,
          email: userEmail.toLowerCase(),
          name: userName || "User",
          tier: 'Free',
          credits_remaining: 5,
          role_type: roleType,
          affiliation: affiliation,
          access_level: accessLevel,
          created_at: new Date().toISOString()
        });
        console.log(`[ensureUserInSupabase] Inserted missing user row in Supabase: ${uuid} (${userEmail}) as ${roleType} (${affiliation})`);
        ensuredUserCache.set(uuid, { roleType, affiliation, expiresAt: Date.now() + 60_000 });
      }
    } else {
      // Auto-heal existing user if role or affiliation changed
      const effectiveEmail = email || existing.email || "";
      const { roleType, affiliation, accessLevel } = resolveRoleAndAffiliation(effectiveEmail);

      if (existing.role_type !== roleType || existing.affiliation !== affiliation) {
        await client.from("users").update({
          role_type: roleType,
          affiliation: affiliation,
          access_level: accessLevel
        }).eq("id", existing.id);
        console.log(`[ensureUserInSupabase] Auto-healed user ${uuid} to ${roleType} (${affiliation}) in Supabase`);
      }
      ensuredUserCache.set(uuid, { roleType, affiliation, expiresAt: Date.now() + 60_000 });
    }
  } catch (err) {
    console.warn("[ensureUserInSupabase] Error ensuring user row:", err);
  }
  return uuid;
}

async function syncSingleUserRoleToSupabase(params: {
  userId?: string;
  email?: string;
  name?: string;
  roleType: 'super_admin' | 'institute_admin' | 'teacher' | 'institute_student' | 'normal_user';
  affiliation: string;
  accessLevel?: 'full_access' | 'read_only';
}) {
  if (!USE_SUPABASE) return;
  const client = supabaseAdmin || supabase;
  if (!client) return;

  try {
    const { userId, email, name, roleType, affiliation, accessLevel } = params;
    const finalAccess = accessLevel || 'full_access';
    const cleanEmail = email ? email.toLowerCase().trim() : undefined;
    const targetUuid = userId ? toUuid(userId) : undefined;

    let existing: any = null;
    if (targetUuid) {
      const { data } = await client.from("users").select("id").eq("id", targetUuid).maybeSingle();
      existing = data;
    }
    if (!existing && cleanEmail) {
      const { data } = await client.from("users").select("id").ilike("email", cleanEmail).maybeSingle();
      existing = data;
    }

    if (existing) {
      await client.from("users").update({
        role_type: roleType,
        affiliation: affiliation,
        access_level: finalAccess
      }).eq("id", existing.id);
    } else if (cleanEmail) {
      await client.from("users").insert({
        id: targetUuid || crypto.randomUUID(),
        email: cleanEmail,
        name: name || "User",
        tier: 'Free',
        credits_remaining: 5,
        role_type: roleType,
        affiliation: affiliation,
        access_level: finalAccess,
        created_at: new Date().toISOString()
      });
    }
  } catch (err: any) {
    console.warn("[syncSingleUserRoleToSupabase] Error:", err?.message || err);
  }
}

  return {
    ensureUserInSupabase,
    syncSingleUserRoleToSupabase
  };
}

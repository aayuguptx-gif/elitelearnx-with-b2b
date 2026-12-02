import { serverDb } from "../../serverDb";
import { supabase, supabaseAdmin } from "../../lib/supabase";

export interface AuthServiceDeps {
  useSupabase: boolean;
}

export function createAuthService(deps: AuthServiceDeps) {
  const { useSupabase: USE_SUPABASE } = deps;

// Persistent Token Session Store backed by serverDb (with expiry & invalidation checks)
const sessions: Record<string, string> = new Proxy(serverDb.getSessions(), {
  get(_target, prop: string) {
    if (typeof prop !== 'string') return undefined;
    const clean = prop.replace(/^Bearer\s+/i, '').trim();
    return serverDb.validateAccessToken(clean);
  },
  set(target, prop: string, value: string) {
    if (typeof prop === 'string') {
      const clean = prop.replace(/^Bearer\s+/i, '').trim();
      target[clean] = value;
      serverDb.setSession(clean, value);
    }
    return true;
  },
  deleteProperty(target, prop: string) {
    if (typeof prop === 'string') {
      const clean = prop.replace(/^Bearer\s+/i, '').trim();
      delete target[clean];
      serverDb.deleteSession(clean);
    }
    return true;
  },
  has(_target, prop: string) {
    if (typeof prop !== 'string') return false;
    const clean = prop.replace(/^Bearer\s+/i, '').trim();
    return !!serverDb.validateAccessToken(clean);
  }
});

// aiProviders gemini queue helpers moved to src/server/services/aiProviders.ts
function parseJwtClaimsUnsafe(jwtToken: string): { expMs?: number; iatMs?: number } | null {
  try {
    const parts = jwtToken.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8'));
    return {
      expMs: typeof payload.exp === 'number' ? payload.exp * 1000 : undefined,
      iatMs: typeof payload.iat === 'number' ? payload.iat * 1000 : undefined
    };
  } catch (e) {
    return null;
  }
}

async function resolveUserIdFromToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const cleanToken = token.replace(/^Bearer\s+/i, "").trim();
  if (!cleanToken) return null;

  // Guest and legacy backdoor tokens are strictly rejected
  if (cleanToken.startsWith("guest-session-") || cleanToken === "admin-id" || cleanToken.includes("@")) {
    serverDb.deleteSession(cleanToken);
    return null;
  }

  if (USE_SUPABASE && !cleanToken.includes(".")) {
    await serverDb.refreshSessionsIfStale(5000);
  }

  let userId: string | null = serverDb.validateAccessToken(cleanToken) || null;

  if (!userId && USE_SUPABASE && !cleanToken.includes(".")) {
    await serverDb.refreshSessionsFromSupabase();
    userId = serverDb.validateAccessToken(cleanToken) || null;
  }

  // Verify legitimate Supabase Auth JWTs when no cached valid session matches
  if (!userId && USE_SUPABASE && cleanToken.split(".").length === 3) {
    const claims = parseJwtClaimsUnsafe(cleanToken);
    if (claims?.expMs && claims.expMs <= Date.now()) {
      serverDb.deleteSession(cleanToken);
      return null;
    }
    try {
      const client = supabaseAdmin || supabase;
      const { data: authData } = await client.auth.getUser(cleanToken);
      if (authData && authData.user) {
        if (claims?.iatMs && serverDb.isUserTokenRevoked(authData.user.id, claims.iatMs)) {
          return null;
        }
        const { data: dbUser } = await client.from("users").select("id, is_suspended, is_disabled").eq("id", authData.user.id).maybeSingle();
        if (dbUser && !dbUser.is_suspended && !dbUser.is_disabled) {
          const ttlMs = claims?.expMs
            ? Math.max(1000, Math.min(claims.expMs - Date.now(), 5 * 60 * 1000))
            : 5 * 60 * 1000;
          serverDb.setSession(cleanToken, authData.user.id, { ttlMs });
          userId = authData.user.id;
        }
      }
    } catch (e) {}
  }

  if (!userId || userId.startsWith("guest-session-")) return null;

  // Verify that the user is not suspended in localDb
  const localUsers = serverDb.getUsers();
  const localUser = localUsers.find(u => u.id === userId);
  if (localUser && localUser.isSuspended) {
    serverDb.revokeUserSessions(userId);
    return null;
  }

  return userId;
}

// Authoritative user identification helper for all API requests
async function getAuthUserId(req: any): Promise<string | null> {
  const authHeader = req.headers?.authorization || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token || token.startsWith("guest-session-") || token === "admin-id" || token.includes("@")) return null;
  return await resolveUserIdFromToken(token);
}

  return {
    sessions,
    parseJwtClaimsUnsafe,
    resolveUserIdFromToken,
    getAuthUserId
  };
}

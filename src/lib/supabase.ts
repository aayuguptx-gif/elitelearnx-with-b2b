import { createClient } from '@supabase/supabase-js';

export const SUPABASE_PROJECT_ID = 'prxkzmrquvfmjjbbbdhm';
export const DEFAULT_SUPABASE_URL = 'https://prxkzmrquvfmjjbbbdhm.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_skbi1f1cmXZSFhCyf9Oa-g_NS6Mqzj0';

// Safely retrieve environment variables across Node.js server and Vite client
const getEnvVar = (key: string): string | undefined => {
  if (typeof process !== 'undefined' && process.env && process.env[key]) {
    return process.env[key];
  }
  try {
    const viteKey = `VITE_${key}`;
    if (typeof import.meta !== 'undefined' && (import.meta as any).env) {
      return (import.meta as any).env[viteKey];
    }
  } catch (e) {
    // Ignore error in environments where import.meta is not fully accessible
  }
  return undefined;
};

// Feature flag to control whether Supabase is actively used (defaults to true unless explicitly 'false')
const envUseSb = getEnvVar('USE_SUPABASE');
export const USE_SUPABASE = envUseSb === undefined || envUseSb === null || envUseSb === '' || envUseSb !== 'false';

const rawUrl = getEnvVar('SUPABASE_URL') || DEFAULT_SUPABASE_URL;

// Ensure any trailing '/rest/v1/' or '/rest/v1' path is stripped for @supabase/supabase-js SDK
const cleanUrl = rawUrl.endsWith('/rest/v1')
  ? rawUrl.slice(0, -8)
  : (rawUrl.endsWith('/rest/v1/') ? rawUrl.slice(0, -9) : rawUrl);

const anonKey = getEnvVar('SUPABASE_ANON_KEY') || DEFAULT_SUPABASE_ANON_KEY;
// Centralized standard client using the anon key (for client-side or general usage)
let supabaseInstance: any;
try {
  supabaseInstance = createClient(cleanUrl, anonKey);
} catch (error) {
  console.error("Failed to initialize standard Supabase client, employing fallback mock:", error);
  supabaseInstance = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      signInWithPassword: async () => ({ data: { user: null, session: null }, error: new Error("Supabase not initialized properly") }),
      signUp: async () => ({ data: { user: null, session: null }, error: new Error("Supabase not initialized properly") }),
      signOut: async () => ({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    from: () => ({
      select: () => ({
        insert: () => Promise.resolve({ data: null, error: null }),
        update: () => Promise.resolve({ data: null, error: null }),
        eq: () => Promise.resolve({ data: null, error: null }),
      }),
    }),
  };
}
export const supabase = supabaseInstance;

export const secretKey = getEnvVar('SUPABASE_SECRET_KEY') || '';
export const serviceRoleKey = getEnvVar('SUPABASE_SERVICE_ROLE_KEY') || '';

export function isServiceRoleKeyValid(key?: string, anonKeyVal?: string): boolean {
  const k = (key !== undefined ? key : (getEnvVar('SUPABASE_SECRET_KEY') || secretKey || getEnvVar('SUPABASE_SERVICE_ROLE_KEY') || serviceRoleKey || '')).trim();
  const a = (anonKeyVal || anonKey || '').trim();
  if (!k || k === a || k === 'sb_service_role_secret_placeholder') return false;
  if (k.startsWith('sb_publishable_') || k.startsWith('pk_')) return false;

  if (k.startsWith('sb_secret_') || k.startsWith('sbp_')) {
    return true;
  }

  try {
    const parts = k.split('.');
    if (parts.length === 3) {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf-8'));
      return payload.role === 'service_role';
    }
  } catch (e) {
    return false;
  }
  return false;
}

// Centralized service role client (dynamically created when valid secret or service_role key is present)
let supabaseAdminInstance: any = null;

export function getSupabaseAdmin(): any {
  if (supabaseAdminInstance) return supabaseAdminInstance;

  // Precedence: SUPABASE_SECRET_KEY takes precedence over SUPABASE_SERVICE_ROLE_KEY
  const secretVal = (getEnvVar('SUPABASE_SECRET_KEY') || secretKey || '').trim();
  const serviceVal = (getEnvVar('SUPABASE_SERVICE_ROLE_KEY') || serviceRoleKey || '').trim();

  let adminKey = '';
  if (secretVal && isServiceRoleKeyValid(secretVal, anonKey)) {
    adminKey = secretVal;
  } else if (serviceVal && isServiceRoleKeyValid(serviceVal, anonKey)) {
    adminKey = serviceVal;
  }

  if (adminKey) {
    try {
      supabaseAdminInstance = createClient(cleanUrl, adminKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        }
      });
      return supabaseAdminInstance;
    } catch (error) {
      console.error("Failed to initialize Supabase admin client:", error);
    }
  } else if ((secretVal && secretVal.trim() !== '') || (serviceVal && serviceVal.trim() !== '')) {
    console.warn("[SUPABASE] Provided SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY is invalid or publishable/anon. Bypassing administrative client creation.");
  }
  return null;
}

getSupabaseAdmin();

export const supabaseAdmin: any = new Proxy({}, {
  get(_target, prop) {
    const client = getSupabaseAdmin() || supabase;
    if (!client) return undefined;
    const value = client[prop];
    return typeof value === 'function' ? value.bind(client) : value;
  }
});


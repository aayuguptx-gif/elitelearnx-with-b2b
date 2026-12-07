import type { Request, Response } from 'express';
import { app } from '../server';
import { serverDb } from '../src/serverDb';
import { instituteStore } from '../src/institute/instituteStore';

if (process.env.VERCEL && !process.env.DISABLE_LOCAL_DISK_DB) {
  process.env.DISABLE_LOCAL_DISK_DB = 'true';
}
process.env.SKIP_SERVER_AUTO_START = 'true';

const HYDRATION_TTL_MS = 600_000;

let activeServerDbHydration: Promise<void> | null = null;
let lastServerDbHydratedAt = 0;

let activeInstituteHydration: Promise<void> | null = null;
let lastInstituteHydratedAt = 0;

const NON_INSTITUTE_ROUTE_PREFIXES = new Set([
  'auth',
  'register',
  'login',
  'my-context',
  'student-onboarding-password',
  'public',
  'lookup',
  'resolve',
  'health',
  'my-institutes',
  'create',
  'join',
  'join-by-code',
  'admin',
  'platform'
]);

export function extractScopedInstituteId(url?: string): string | null {
  if (!url) return null;
  const match = url.match(/^\/api\/institute\/([^/?#]+)/);
  if (!match) return null;
  const candidate = decodeURIComponent(match[1]).trim();
  if (!candidate || NON_INSTITUTE_ROUTE_PREFIXES.has(candidate.toLowerCase())) {
    return null;
  }
  return candidate;
}

export function needsInstituteStoreHydration(url?: string): boolean {
  if (!url) return true;
  const path = url.split('?')[0].toLowerCase();
  return (
    path.startsWith('/api/institute') ||
    path.startsWith('/api/platform') ||
    path.startsWith('/api/admin') ||
    path.startsWith('/api/auth') ||
    path.startsWith('/api/cron') ||
    path.startsWith('/api/payments')
  );
}

async function ensureServerDbHydrated() {
  const now = Date.now();
  const needsInitial = !serverDb.hydratedFromSupabase;
  const isStale = now - lastServerDbHydratedAt > HYDRATION_TTL_MS;

  if (needsInitial || isStale) {
    if (!activeServerDbHydration) {
      activeServerDbHydration = (async () => {
        try {
          await serverDb.hydrateFromSupabaseOnStartup();
          if (!serverDb.hydratedFromSupabase) {
            await new Promise(resolve => setTimeout(resolve, 250));
            await serverDb.hydrateFromSupabaseOnStartup();
          }
          if (serverDb.hydratedFromSupabase) {
            lastServerDbHydratedAt = Date.now();
          }
        } catch (err: any) {
          console.error('[Vercel API] ServerDb hydration warning:', err?.message || err);
        } finally {
          activeServerDbHydration = null;
        }
      })();
    }
    await activeServerDbHydration;
  }
}

async function ensureInstituteStoreHydrated() {
  const now = Date.now();
  const needsInitial = !instituteStore.hydratedFromSupabase;
  const isStale = now - lastInstituteHydratedAt > HYDRATION_TTL_MS;

  if (needsInitial || isStale) {
    if (!activeInstituteHydration) {
      activeInstituteHydration = (async () => {
        try {
          await instituteStore.hydrateFromSupabaseOnStartup();
          if (!instituteStore.hydratedFromSupabase) {
            await new Promise(resolve => setTimeout(resolve, 250));
            await instituteStore.hydrateFromSupabaseOnStartup();
          }
          if (instituteStore.hydratedFromSupabase) {
            lastInstituteHydratedAt = Date.now();
          }
        } catch (err: any) {
          console.error('[Vercel API] InstituteStore hydration warning:', err?.message || err);
        } finally {
          activeInstituteHydration = null;
        }
      })();
    }
    await activeInstituteHydration;
  }
}

async function ensureHydrated(url?: string) {
  if (needsInstituteStoreHydration(url)) {
    await Promise.all([ensureServerDbHydrated(), ensureInstituteStoreHydrated()]);
  } else {
    await ensureServerDbHydrated();
  }
}

/**
 * Vercel Serverless Function entrypoint delegating `/api/*` requests to Express.
 */
export default async function handler(req: Request, res: Response) {
  const pathOnly = (req.url || '').split('?')[0].toLowerCase();
  if (pathOnly !== '/api/health') {
    await ensureHydrated(req.url);
    const scopedInstId = extractScopedInstituteId(req.url);
    if (scopedInstId) {
      await instituteStore.refreshInstituteScopeFromSupabase(scopedInstId).catch(() => false);
    }
  }
  return app(req, res);
}

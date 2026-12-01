import type { Request, Response } from 'express';
import { app } from '../server';
import { serverDb } from '../src/serverDb';
import { instituteStore } from '../src/institute/instituteStore';

if (process.env.VERCEL && !process.env.DISABLE_LOCAL_DISK_DB) {
  process.env.DISABLE_LOCAL_DISK_DB = 'true';
}
process.env.SKIP_SERVER_AUTO_START = 'true';

let activeHydration: Promise<any> | null = null;
let lastHydratedAt = 0;

async function ensureHydrated() {
  const runHydrationAttempt = async () => {
    await Promise.allSettled([
      serverDb.hydrateFromSupabaseOnStartup(),
      instituteStore.hydrateFromSupabaseOnStartup()
    ]);
  };

  const now = Date.now();
  const needsInitial = !serverDb.hydratedFromSupabase || !instituteStore.hydratedFromSupabase;
  const isStale = now - lastHydratedAt > 30_000;

  if (needsInitial || isStale) {
    if (!activeHydration) {
      activeHydration = (async () => {
        try {
          await runHydrationAttempt();
          if (!serverDb.hydratedFromSupabase || !instituteStore.hydratedFromSupabase) {
            await new Promise(resolve => setTimeout(resolve, 300));
            await runHydrationAttempt();
          }
          if (serverDb.hydratedFromSupabase && instituteStore.hydratedFromSupabase) {
            lastHydratedAt = Date.now();
          }
        } catch (err: any) {
          console.error('[Vercel API] Hydration warning:', err?.message || err);
        } finally {
          activeHydration = null;
        }
      })();
    }
    await activeHydration;
  }
}

/**
 * Vercel Serverless Function entrypoint delegating `/api/*` requests to Express.
 */
export default async function handler(req: Request, res: Response) {
  await ensureHydrated();
  return app(req, res);
}

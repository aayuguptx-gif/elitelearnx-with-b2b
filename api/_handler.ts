import type { Request, Response } from 'express';
import { app, hydratePrimaryStoresBeforeListen } from '../server';

if (process.env.VERCEL && !process.env.DISABLE_LOCAL_DISK_DB) {
  process.env.DISABLE_LOCAL_DISK_DB = 'true';
}
process.env.SKIP_SERVER_AUTO_START = 'true';

let readyPromise: Promise<any> | null = null;

async function ensureHydrated() {
  if (!readyPromise) {
    readyPromise = hydratePrimaryStoresBeforeListen().catch((err: any) => {
      console.error('[Vercel API] Hydration warning:', err?.message || err);
    });
  }
  await readyPromise;
}

/**
 * Vercel Serverless Function entrypoint delegating `/api/*` requests to Express.
 */
export default async function handler(req: Request, res: Response) {
  await ensureHydrated();
  return app(req, res);
}

import type { Request, Response } from 'express';
import { app, hydratePrimaryStoresBeforeListen } from '../server';

if (process.env.VERCEL && !process.env.DISABLE_LOCAL_DISK_DB) {
  process.env.DISABLE_LOCAL_DISK_DB = 'true';
}
process.env.SKIP_SERVER_AUTO_START = 'true';

let readyPromise: Promise<any> | null = null;
let lastHydratedAt = 0;

async function ensureHydrated(reqUrl?: string) {
  const now = Date.now();
  const isAuthPath = typeof reqUrl === 'string' && reqUrl.startsWith('/api/auth/');
  const staleMs = isAuthPath ? 3_000 : 15_000;

  if (!readyPromise || now - lastHydratedAt > staleMs) {
    const p = hydratePrimaryStoresBeforeListen()
      .then(() => {
        lastHydratedAt = Date.now();
      })
      .catch((err: any) => {
        console.error('[Vercel API] Hydration warning:', err?.message || err);
      });
    readyPromise = p;
  }
  await readyPromise;
}

/**
 * Vercel Serverless Function entrypoint delegating `/api/*` requests to Express.
 */
export default async function handler(req: Request, res: Response) {
  await ensureHydrated(req.url);
  return app(req, res);
}

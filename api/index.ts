import type { Request, Response } from 'express';

if (process.env.VERCEL && !process.env.DISABLE_LOCAL_DISK_DB) {
  process.env.DISABLE_LOCAL_DISK_DB = 'true';
}
process.env.SKIP_SERVER_AUTO_START = 'true';

let readyPromise: Promise<any> | null = null;

async function getApp() {
  const mod = await import('../server');
  if (!readyPromise) {
    readyPromise = mod.hydratePrimaryStoresBeforeListen().catch((err: any) => {
      console.error('[Vercel API] Hydration warning:', err?.message || err);
    });
  }
  await readyPromise;
  return mod.app;
}

/**
 * Vercel Serverless Function entrypoint delegating `/api/*` requests to Express.
 */
export default async function handler(req: Request, res: Response) {
  const expressApp = await getApp();
  return expressApp(req, res);
}

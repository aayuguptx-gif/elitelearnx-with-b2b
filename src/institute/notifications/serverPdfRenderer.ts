import fs from 'fs';
import path from 'path';
import { getSupabaseAdmin, USE_SUPABASE } from '../../lib/supabase';
import { buildMonthlyReportStandaloneHtmlPage } from '../reports/monthlyReportHtml';
import type { StudentMonthlyReportData } from '../../components/institute/reports/monthlyReportTypes';

export const MONTHLY_REPORTS_BUCKET = 'institute-monthly-reports';

const LOCAL_CHROME_CANDIDATES = [
  process.env.CHROME_EXECUTABLE_PATH || '',
  process.env.PUPPETEER_EXECUTABLE_PATH || '',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);

function findLocalChromeExecutable(): string | undefined {
  for (const p of LOCAL_CHROME_CANDIDATES) {
    try {
      if (p && fs.existsSync(p)) return p;
    } catch (_) {}
  }
  return undefined;
}

export function detectPdfEngineReadiness(): {
  ready: boolean;
  mode: 'vercel-chromium' | 'local-chrome' | 'unavailable';
  executablePath?: string;
} {
  if (process.env.VERCEL) {
    return { ready: true, mode: 'vercel-chromium' };
  }
  const localPath = findLocalChromeExecutable();
  if (localPath) {
    return { ready: true, mode: 'local-chrome', executablePath: localPath };
  }
  return { ready: false, mode: 'unavailable' };
}

function getDefaultChromiumPackUrl(): string {
  if (process.env.CHROMIUM_PACK_URL) return process.env.CHROMIUM_PACK_URL;
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  return `https://github.com/Sparticuz/chromium/releases/download/v143.0.4/chromium-v143.0.4-pack.${arch}.tar`;
}

export type RenderHtmlToPdfFn = (html: string) => Promise<Buffer>;

/**
 * Opens headless Chromium once (Sparticuz Chromium-min on Vercel, local Chrome on dev machines),
 * runs `fn(renderHtmlToPdf)`, and guarantees browser shutdown afterwards.
 */
export async function withPdfBrowser<T>(fn: (renderHtmlToPdf: RenderHtmlToPdfFn) => Promise<T>): Promise<T> {
  const puppeteer = await import('puppeteer-core');
  let browser: any = null;

  if (process.env.VERCEL) {
    const chromiumMod = await import('@sparticuz/chromium-min');
    const chromium = chromiumMod.default;
    chromium.setGraphicsMode = false;
    const executablePath = await chromium.executablePath(getDefaultChromiumPackUrl());
    const args = await puppeteer.default.defaultArgs({
      args: chromium.args,
      headless: 'shell' as any,
    });
    browser = await puppeteer.default.launch({
      args,
      defaultViewport: { width: 1200, height: 1600, deviceScaleFactor: 1 },
      executablePath,
      headless: 'shell' as any,
    });
  } else {
    const executablePath = findLocalChromeExecutable();
    if (!executablePath) {
      throw new Error(
        'Local Chrome/Chromium executable not found. Set CHROME_EXECUTABLE_PATH or deploy on Vercel with @sparticuz/chromium-min.'
      );
    }
    browser = await puppeteer.default.launch({
      executablePath,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
      defaultViewport: { width: 1200, height: 1600, deviceScaleFactor: 1 },
    });
  }

  try {
    const renderHtmlToPdf: RenderHtmlToPdfFn = async (html: string) => {
      const page = await browser.newPage();
      try {
        await page.setContent(html, { waitUntil: 'networkidle0', timeout: 25_000 }).catch(async () => {
          await page.setContent(html, { waitUntil: 'load', timeout: 15_000 });
        });
        const pdfUint8 = await page.pdf({
          format: 'A4',
          printBackground: true,
          preferCSSPageSize: true,
          margin: { top: '8mm', right: '8mm', bottom: '8mm', left: '8mm' },
        });
        return Buffer.from(pdfUint8);
      } finally {
        await page.close().catch(() => {});
      }
    };

    return await fn(renderHtmlToPdf);
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}

async function ensureMonthlyReportsBucketExists(adminClient: any): Promise<void> {
  if (!adminClient?.storage) return;
  try {
    const { data, error } = await adminClient.storage.getBucket(MONTHLY_REPORTS_BUCKET);
    if (!error && data) return;
    await adminClient.storage.createBucket(MONTHLY_REPORTS_BUCKET, {
      public: false,
      fileSizeLimit: 15 * 1024 * 1024,
      allowedMimeTypes: ['application/pdf'],
    });
  } catch (_) {}
}

export interface RenderedMonthlyPdfResult {
  pdfBuffer: Buffer;
  fileName: string;
  storagePath: string;
  signedUrl: string | null;
}

/**
 * Generates the exact Student CRM Monthly Report A4 PDF and caches it in Supabase Storage
 * (or local disk when running in non-Supabase local dev mode).
 */
export async function renderAndCacheMonthlyReportPdf(
  report: StudentMonthlyReportData,
  opts: {
    teacherRemark?: string;
    renderHtmlToPdf?: RenderHtmlToPdfFn;
  } = {}
): Promise<RenderedMonthlyPdfResult> {
  const html = buildMonthlyReportStandaloneHtmlPage(report, {
    teacherRemark: opts.teacherRemark ?? report.student.teacherRemark,
  });

  const pdfBuffer = opts.renderHtmlToPdf
    ? await opts.renderHtmlToPdf(html)
    : await withPdfBrowser(render => render(html));

  const safeStudent = (report.student.name || 'Student').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `Monthly_Report_${safeStudent}_${report.period.month}.pdf`;
  const storagePath = `${report.institute.id}/${report.period.month}/${report.student.id}.pdf`;

  let signedUrl: string | null = null;
  if (USE_SUPABASE) {
    const adminClient = getSupabaseAdmin();
    if (adminClient?.storage) {
      await ensureMonthlyReportsBucketExists(adminClient);
      const { error: upErr } = await adminClient.storage
        .from(MONTHLY_REPORTS_BUCKET)
        .upload(storagePath, pdfBuffer, {
          contentType: 'application/pdf',
          upsert: true,
        });
      if (!upErr) {
        const { data: signedData } = await adminClient.storage
          .from(MONTHLY_REPORTS_BUCKET)
          .createSignedUrl(storagePath, 60 * 60 * 24 * 7);
        signedUrl = signedData?.signedUrl || null;
      } else {
        console.warn('[ServerPdfRenderer] Supabase storage upload warning:', upErr.message);
      }
    }
  } else if (process.env.DISABLE_LOCAL_DISK_DB !== 'true') {
    try {
      const localDir = path.join(process.cwd(), 'data', 'monthly_reports', report.institute.id, report.period.month);
      fs.mkdirSync(localDir, { recursive: true });
      const localFile = path.join(localDir, `${report.student.id}.pdf`);
      fs.writeFileSync(localFile, pdfBuffer);
    } catch (_) {}
  }

  return {
    pdfBuffer,
    fileName,
    storagePath,
    signedUrl,
  };
}

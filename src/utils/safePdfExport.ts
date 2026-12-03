/**
 * Memory-Safe Client PDF Export Utility
 *
 * Prevents out-of-memory (OOM) browser crashes on low-end mobile devices when
 * rendering long multi-page handwritten notes or reports with html2pdf.js / html2canvas:
 *  - Serializes concurrent exports (prevents duplicate canvas allocations)
 *  - Computes adaptive html2canvas scale based on viewport, deviceMemory, and DOM height
 *  - Routes oversized multi-page documents (>12k px on mobile/low-RAM or >22k px on desktop)
 *    to server-side PDF/print fallback instead of allocating giant 400MB+ bitmaps
 *  - Awaits completion and explicitly releases temporary DOM/canvas buffers in finally
 */

export interface SafePdfExportOptions {
  filename: string;
  margin?: number;
  useCORS?: boolean;
  letterRendering?: boolean;
  scale?: number;
  pagebreak?: {
    mode?: string[];
    avoid?: string | string[];
    before?: string | string[];
    after?: string | string[];
  };
}

export interface SafePdfExportResult {
  ok: boolean;
  reason?: 'already_exporting' | 'too_large_for_client_canvas' | 'render_failed';
  error?: unknown;
}

let isPdfExportInFlight = false;

function getEstimatedDeviceMemoryGb(): number {
  if (typeof navigator !== 'undefined' && typeof (navigator as any).deviceMemory === 'number') {
    return (navigator as any).deviceMemory;
  }
  return 4;
}

function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 768;
}

/**
 * Compute safe html2canvas scale & whether client rendering should be skipped
 * to avoid mobile OOM crashes on 20–30+ page handwritten notes.
 */
export function evaluateClientPdfBudget(element: HTMLElement): {
  allowClientRender: boolean;
  scale: number;
  estimatedPages: number;
} {
  const heightPx = Math.max(element.scrollHeight || 0, element.offsetHeight || 0);
  const estimatedPages = Math.max(1, Math.ceil(heightPx / 1050));
  const mobile = isMobileViewport();
  const deviceMemGb = getEstimatedDeviceMemoryGb();
  const lowMemory = mobile || deviceMemGb <= 2;

  // Hard OOM guard: giant single html2canvas bitmaps crash mobile WebViews/Chrome
  if ((lowMemory && heightPx > 12000) || heightPx > 22000) {
    return { allowClientRender: false, scale: 1, estimatedPages };
  }

  let scale = 1.5;
  if (lowMemory) {
    scale = estimatedPages > 5 ? 1.0 : 1.15;
  } else if (estimatedPages > 8) {
    scale = 1.2;
  }

  return { allowClientRender: true, scale, estimatedPages };
}

function releaseHtml2PdfArtifacts(): void {
  if (typeof document === 'undefined') return;
  try {
    const containers = document.querySelectorAll('.html2pdf__container');
    containers.forEach((node) => {
      node.querySelectorAll('canvas').forEach((canvas) => {
        try {
          canvas.width = 0;
          canvas.height = 0;
        } catch {}
      });
      node.remove();
    });
  } catch {}
}

export async function exportElementToPdfSafe(
  element: HTMLElement,
  opts: SafePdfExportOptions
): Promise<SafePdfExportResult> {
  if (isPdfExportInFlight) {
    return { ok: false, reason: 'already_exporting' };
  }

  const budget = evaluateClientPdfBudget(element);
  if (!budget.allowClientRender) {
    return { ok: false, reason: 'too_large_for_client_canvas' };
  }

  isPdfExportInFlight = true;
  try {
    const html2pdfModule = (await import('html2pdf.js')).default;
    const effectiveScale =
      typeof opts.scale === 'number' && opts.scale > 0
        ? Math.min(budget.scale, opts.scale)
        : budget.scale;

    const options: any = {
      margin: opts.margin ?? 10,
      filename: opts.filename,
      image: { type: 'jpeg' as const, quality: 0.9 },
      html2canvas: {
        scale: effectiveScale,
        useCORS: opts.useCORS ?? true,
        letterRendering: opts.letterRendering ?? true,
        logging: false,
        imageTimeout: 8000,
        removeContainer: true,
        scrollX: 0,
        scrollY: 0,
        backgroundColor: '#ffffff',
      },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' as const },
      pagebreak: opts.pagebreak ?? { mode: ['css', 'legacy'] },
    };

    await html2pdfModule().from(element).set(options).save();
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: 'render_failed', error };
  } finally {
    isPdfExportInFlight = false;
    releaseHtml2PdfArtifacts();
  }
}

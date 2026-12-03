import { exportElementToPdfSafe } from '../../../utils/safePdfExport';
import {
  escapeHtml,
  normalizeHexColor,
  preloadImageToDataUrl,
  rasterizeSvgToPngDataUrl,
} from './monthlyReportCharts';
import {
  buildMonthlyReportChartSvgs,
  buildMonthlyReportDocumentHtml,
} from '../../../institute/reports/monthlyReportHtml';
import type { StudentMonthlyReportData } from './monthlyReportTypes';

export { buildMonthlyReportChartSvgs, buildMonthlyReportDocumentHtml };

export interface MonthlyReportPdfOptions {
  teacherRemark?: string;
  onStatusChange?: (status: { exporting: boolean; fallbackPrint?: boolean }) => void;
}

export function printStudentMonthlyReport(
  report: StudentMonthlyReportData,
  opts: MonthlyReportPdfOptions = {}
) {
  if (!report) return;
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    window.print();
    return;
  }

  const primary = normalizeHexColor(report.institute?.branding?.primaryColor, '#7C4DEF');
  const bodyHtml = buildMonthlyReportDocumentHtml(report, {
    teacherRemark: opts.teacherRemark,
    isPrintWindow: true,
  });

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Monthly Report - ${escapeHtml(report.student.name)} (${escapeHtml(report.period.label)})</title>
        <style>
          * { box-sizing: border-box; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
            background: #F3F4F6;
            color: #111827;
            margin: 0;
            padding: 20px;
          }
          .sheet {
            max-width: 820px;
            margin: 0 auto;
            background: #FFFFFF;
            padding: 20px;
            border-radius: 16px;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.08);
          }
          @media print {
            .no-print { display: none !important; }
            body { background: #FFFFFF; padding: 0; }
            .sheet { box-shadow: none; padding: 0; max-width: 100%; border-radius: 0; }
          }
        </style>
      </head>
      <body>
        <div class="no-print" style="max-width:820px; margin:0 auto 14px auto; display:flex; justify-content:flex-end; gap:10px;">
          <button onclick="window.print()" style="background:${primary}; color:#FFFFFF; border:none; padding:10px 18px; border-radius:10px; font-weight:700; font-size:13px; cursor:pointer;">Print / Save as PDF</button>
          <button onclick="window.close()" style="background:#FFFFFF; color:#374151; border:1px solid #D1D5DB; padding:10px 16px; border-radius:10px; font-weight:600; font-size:13px; cursor:pointer;">Close</button>
        </div>
        <div class="sheet">
          ${bodyHtml}
        </div>
      </body>
    </html>
  `);
  printWindow.document.close();
}

export async function downloadStudentMonthlyReportPdf(
  report: StudentMonthlyReportData,
  opts: MonthlyReportPdfOptions = {}
): Promise<{ ok: boolean; fallbackUsed?: boolean }> {
  if (!report) return { ok: false };
  opts.onStatusChange?.({ exporting: true });

  const svgs = buildMonthlyReportChartSvgs(report);
  const entries = Object.entries(svgs) as Array<[keyof typeof svgs, string]>;

  const [rasterizedPairs, logoDataUrl] = await Promise.all([
    Promise.all(
      entries.map(async ([key, svg]) => [key, await rasterizeSvgToPngDataUrl(svg, 2)] as const)
    ),
    preloadImageToDataUrl(report.institute?.branding?.logoUrl),
  ]);

  const chartImages: Record<string, string> = {};
  for (const [k, dataUrl] of rasterizedPairs) {
    chartImages[k] = dataUrl;
  }

  const container = document.createElement('div');
  container.innerHTML = buildMonthlyReportDocumentHtml(report, {
    teacherRemark: opts.teacherRemark,
    chartImages,
    logoDataUrl,
  });

  try {
    const safeStudent = (report.student.name || 'Student').replace(/[^a-zA-Z0-9_-]+/g, '_');
    const filename = `Monthly_Report_${safeStudent}_${report.period.month}.pdf`;

    const result = await exportElementToPdfSafe(container, {
      filename,
      margin: 8,
      scale: 1.5,
      pagebreak: { mode: ['css', 'legacy'] },
    });

    if (!result.ok && result.reason !== 'already_exporting') {
      opts.onStatusChange?.({ exporting: false, fallbackPrint: true });
      printStudentMonthlyReport(report, opts);
      return { ok: true, fallbackUsed: true };
    }
    return { ok: result.ok };
  } finally {
    container.innerHTML = '';
    container.remove();
    opts.onStatusChange?.({ exporting: false });
  }
}

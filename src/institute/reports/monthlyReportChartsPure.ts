import type { MonthlyTestItem } from '../../components/institute/reports/monthlyReportTypes';

export function escapeHtml(input: unknown): string {
  const str = String(input ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeHexColor(color: string | undefined | null, fallback = '#7C4DEF'): string {
  if (!color || typeof color !== 'string') return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return fallback;
}

function polarToCartesian(cx: number, cy: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: cx + radius * Math.cos(angleInRadians),
    y: cy + radius * Math.sin(angleInRadians),
  };
}

function describeDonutArc(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  startAngle: number,
  endAngle: number
): string {
  const outerStart = polarToCartesian(cx, cy, outerRadius, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerRadius, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerRadius, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerRadius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';

  return [
    'M', outerStart.x.toFixed(2), outerStart.y.toFixed(2),
    'A', outerRadius.toFixed(2), outerRadius.toFixed(2), '0', largeArcFlag, '1', outerEnd.x.toFixed(2), outerEnd.y.toFixed(2),
    'L', innerEnd.x.toFixed(2), innerEnd.y.toFixed(2),
    'A', innerRadius.toFixed(2), innerRadius.toFixed(2), '0', largeArcFlag, '0', innerStart.x.toFixed(2), innerStart.y.toFixed(2),
    'Z',
  ].join(' ');
}

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export function buildDonutChartSvg(
  segments: DonutSegment[],
  centerTitle: string,
  centerSubtitle: string,
  size = 148
): string {
  const cx = size / 2;
  const cy = size / 2;
  const outerRadius = size * 0.43;
  const innerRadius = size * 0.285;
  const validSegments = segments.filter(s => Number(s.value) > 0);
  const total = validSegments.reduce((sum, s) => sum + Number(s.value), 0);

  let pathsHtml = '';
  if (total <= 0) {
    const fullOuter = describeDonutArc(cx, cy, outerRadius, innerRadius, 0, 179.9);
    const fullOuter2 = describeDonutArc(cx, cy, outerRadius, innerRadius, 180, 359.9);
    pathsHtml = `
      <path d="${fullOuter}" fill="#E5E7EB" />
      <path d="${fullOuter2}" fill="#E5E7EB" />
    `;
  } else if (validSegments.length === 1) {
    const seg = validSegments[0];
    const half1 = describeDonutArc(cx, cy, outerRadius, innerRadius, 0, 179.95);
    const half2 = describeDonutArc(cx, cy, outerRadius, innerRadius, 180, 359.95);
    pathsHtml = `
      <path d="${half1}" fill="${normalizeHexColor(seg.color)}" />
      <path d="${half2}" fill="${normalizeHexColor(seg.color)}" />
    `;
  } else {
    let currentAngle = 0;
    const gapDeg = 2.4;
    pathsHtml = validSegments
      .map(seg => {
        const sweep = (Number(seg.value) / total) * 360;
        const start = currentAngle + gapDeg / 2;
        const end = currentAngle + sweep - gapDeg / 2;
        currentAngle += sweep;
        if (end <= start + 0.3) return '';
        const d = describeDonutArc(cx, cy, outerRadius, innerRadius, start, end);
        return `<path d="${d}" fill="${normalizeHexColor(seg.color)}" />`;
      })
      .join('');
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${escapeHtml(centerSubtitle)} ${escapeHtml(centerTitle)}">
  <circle cx="${cx}" cy="${cy}" r="${innerRadius - 1}" fill="#FFFFFF" />
  ${pathsHtml}
  <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="800" fill="#111827">${escapeHtml(centerTitle)}</text>
  <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="9.5" font-weight="700" fill="#6B7280">${escapeHtml(centerSubtitle)}</text>
</svg>`;
}

export function buildTestTrendChartSvg(
  tests: MonthlyTestItem[],
  avgPct: number,
  brandColor: string
): string {
  const color = normalizeHexColor(brandColor, '#7C4DEF');
  const width = 560;
  const height = 210;
  const released = tests.filter(t => t.resultsReleased && t.percentage !== null);

  if (released.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect x="0" y="0" width="${width}" height="${height}" rx="12" fill="#F9FAFB" stroke="#E5E7EB" stroke-width="1" />
  <text x="${width / 2}" y="${height / 2 - 4}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#6B7280">No released test scores recorded in this month</text>
  <text x="${width / 2}" y="${height / 2 + 16}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="11" fill="#9CA3AF">Score progression will appear automatically once tests are completed.</text>
</svg>`;
  }

  const padL = 42;
  const padR = 24;
  const padT = 22;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const yTicks = [0, 25, 50, 75, 100];
  const gridHtml = yTicks
    .map(tick => {
      const y = padT + plotH - (tick / 100) * plotH;
      return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="#E5E7EB" stroke-width="1" stroke-dasharray="${tick === 0 ? 'none' : '3 3'}" />
      <text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="9.5" fill="#6B7280">${tick}%</text>
    `;
    })
    .join('');

  const points = released.map((t, idx) => {
    const pct = Math.max(0, Math.min(100, Number(t.percentage || 0)));
    const x =
      released.length === 1
        ? padL + plotW / 2
        : padL + (idx / (released.length - 1)) * plotW;
    const y = padT + plotH - (pct / 100) * plotH;
    const shortTitle =
      (t.examTitle || 'Test').length > 11
        ? `${(t.examTitle || 'Test').slice(0, 10)}…`
        : t.examTitle || 'Test';
    const shortDate = t.date ? t.date.slice(5) : `#${idx + 1}`;
    return { x, y, pct, shortTitle, shortDate };
  });

  const avgClamped = Math.max(0, Math.min(100, Number(avgPct || 0)));
  const avgY = padT + plotH - (avgClamped / 100) * plotH;
  const avgLineHtml = `
    <line x1="${padL}" y1="${avgY.toFixed(1)}" x2="${width - padR}" y2="${avgY.toFixed(1)}" stroke="#F59E0B" stroke-width="1.5" stroke-dasharray="5 4" />
    <rect x="${width - padR - 58}" y="${Math.max(2, avgY - 16).toFixed(1)}" width="58" height="14" rx="4" fill="#FEF3C7" />
    <text x="${width - padR - 29}" y="${Math.max(12, avgY - 6).toFixed(1)}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="8.5" font-weight="700" fill="#B45309">Avg ${avgClamped}%</text>
  `;

  let lineAndAreaHtml = '';
  if (points.length >= 2) {
    const linePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const baseLineY = (padT + plotH).toFixed(1);
    const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baseLineY} L ${points[0].x.toFixed(1)} ${baseLineY} Z`;
    lineAndAreaHtml = `
      <path d="${areaPath}" fill="${color}" fill-opacity="0.12" />
      <path d="${linePath}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
    `;
  } else {
    const p = points[0];
    lineAndAreaHtml = `
      <rect x="${(p.x - 18).toFixed(1)}" y="${p.y.toFixed(1)}" width="36" height="${(padT + plotH - p.y).toFixed(1)}" rx="6" fill="${color}" fill-opacity="0.2" stroke="${color}" stroke-width="1.5" />
    `;
  }

  const labelStep = points.length > 8 ? Math.ceil(points.length / 8) : 1;
  const dotsHtml = points
    .map((p, idx) => {
      const showXLabel = idx % labelStep === 0 || idx === points.length - 1;
      return `
      <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="#FFFFFF" stroke="${color}" stroke-width="2.5" />
      <text x="${p.x.toFixed(1)}" y="${Math.max(12, p.y - 9).toFixed(1)}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="9.5" font-weight="800" fill="#111827">${p.pct}%</text>
      ${
        showXLabel
          ? `<text x="${p.x.toFixed(1)}" y="${height - 20}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="8.5" font-weight="600" fill="#374151">${escapeHtml(p.shortTitle)}</text>
             <text x="${p.x.toFixed(1)}" y="${height - 9}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="8" fill="#6B7280">${escapeHtml(p.shortDate)}</text>`
          : ''
      }
    `;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Monthly Test Score Trend">
  <rect x="0" y="0" width="${width}" height="${height}" rx="10" fill="#FFFFFF" />
  ${gridHtml}
  ${avgLineHtml}
  ${lineAndAreaHtml}
  ${dotsHtml}
</svg>`;
}

export function buildHorizontalBarChartSvg(
  items: Array<{ label: string; value: number; subtext?: string; color?: string }>,
  brandColor: string,
  emptyText: string
): string {
  const defaultColor = normalizeHexColor(brandColor, '#7C4DEF');
  const width = 420;
  const displayItems = items.slice(0, 8);

  if (displayItems.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="110" viewBox="0 0 ${width} 110">
  <rect x="0" y="0" width="${width}" height="110" rx="10" fill="#F9FAFB" stroke="#E5E7EB" stroke-width="1" />
  <text x="${width / 2}" y="58" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="11.5" font-weight="600" fill="#6B7280">${escapeHtml(emptyText)}</text>
</svg>`;
  }

  const rowHeight = 32;
  const padY = 12;
  const height = padY * 2 + displayItems.length * rowHeight;
  const labelW = 112;
  const barX = labelW + 8;
  const barMaxW = 195;

  const rowsHtml = displayItems
    .map((item, idx) => {
      const y = padY + idx * rowHeight;
      const pct = Math.max(0, Math.min(100, Math.round(Number(item.value || 0))));
      const fillW = Math.max(pct > 0 ? 4 : 0, (pct / 100) * barMaxW);
      const barColor = normalizeHexColor(item.color, defaultColor);
      const cleanLabel =
        item.label.length > 15 ? `${item.label.slice(0, 14)}…` : item.label;

      return `
      <text x="${labelW}" y="${y + 15}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="10.5" font-weight="700" fill="#1F2937">${escapeHtml(cleanLabel)}</text>
      <rect x="${barX}" y="${y + 5}" width="${barMaxW}" height="12" rx="6" fill="#F3F4F6" />
      <rect x="${barX}" y="${y + 5}" width="${fillW.toFixed(1)}" height="12" rx="6" fill="${barColor}" />
      <text x="${barX + barMaxW + 8}" y="${y + 14.5}" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="800" fill="#111827">${pct}%${item.subtext ? ` (${escapeHtml(item.subtext)})` : ''}</text>
    `;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect x="0" y="0" width="${width}" height="${height}" rx="10" fill="#FFFFFF" />
  ${rowsHtml}
</svg>`;
}

export function buildWeeklyActivityBarChartSvg(
  weeks: Array<{ label: string; count: number; maxDays: number }>,
  brandColor: string
): string {
  const color = normalizeHexColor(brandColor, '#7C4DEF');
  const width = 420;
  const height = 195;
  const padL = 34;
  const padR = 16;
  const padT = 22;
  const padB = 38;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxY = 7;

  const gridHtml = [0, 2, 4, 6, 7]
    .map(tick => {
      const y = padT + plotH - (tick / maxY) * plotH;
      return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="#E5E7EB" stroke-width="1" stroke-dasharray="${tick === 0 ? 'none' : '3 3'}" />
      <text x="${padL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="9" fill="#6B7280">${tick}d</text>
    `;
    })
    .join('');

  const safeWeeks = weeks.length > 0 ? weeks : [{ label: 'Wk 1', count: 0, maxDays: 7 }];
  const colW = plotW / safeWeeks.length;
  const barW = Math.min(38, colW * 0.56);

  const colsHtml = safeWeeks
    .map((wk, idx) => {
      const count = Math.max(0, Math.min(maxY, Number(wk.count || 0)));
      const xCenter = padL + idx * colW + colW / 2;
      const barX = xCenter - barW / 2;
      const barH = (count / maxY) * plotH;
      const barY = padT + plotH - barH;
      const bgH = (Math.max(1, wk.maxDays) / maxY) * plotH;
      const bgY = padT + plotH - bgH;

      return `
      <rect x="${barX.toFixed(1)}" y="${bgY.toFixed(1)}" width="${barW.toFixed(1)}" height="${bgH.toFixed(1)}" rx="6" fill="#F3F4F6" />
      ${
        barH > 0
          ? `<rect x="${barX.toFixed(1)}" y="${barY.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="6" fill="${color}" />`
          : ''
      }
      <text x="${xCenter.toFixed(1)}" y="${Math.max(12, barY - 6).toFixed(1)}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="800" fill="#111827">${count}d</text>
      <text x="${xCenter.toFixed(1)}" y="${height - 14}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="8.5" font-weight="600" fill="#4B5563">${escapeHtml(wk.label)}</text>
    `;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Weekly Portal Activity">
  <rect x="0" y="0" width="${width}" height="${height}" rx="10" fill="#FFFFFF" />
  ${gridHtml}
  ${colsHtml}
</svg>`;
}

export function buildMonthlyCalendarGridHtml(
  year: number,
  monthIndex: number,
  dailyStatus: Record<string, string>,
  activeDaysSet: Set<string>,
  brandColor: string
): string {
  const color = normalizeHexColor(brandColor, '#7C4DEF');
  const firstDayWeekday = new Date(year, monthIndex, 1).getDay();
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const monthStr = String(monthIndex + 1).padStart(2, '0');

  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDayWeekday; i++) cells.push(null);
  for (let d = 1; d <= totalDays; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const rows: string[] = [];
  for (let r = 0; r < cells.length; r += 7) {
    const rowCells = cells
      .slice(r, r + 7)
      .map(dayNum => {
        if (dayNum === null) {
          return '<td style="padding:3px;"><div style="height:28px;"></div></td>';
        }
        const dateKey = `${year}-${monthStr}-${String(dayNum).padStart(2, '0')}`;
        const status = dailyStatus[dateKey];
        const isActive = activeDaysSet.has(dateKey);

        let bg = '#F9FAFB';
        let fg = '#4B5563';
        let border = '#E5E7EB';
        let statusTag = '';

        if (status === 'present') {
          bg = '#DCFCE7';
          fg = '#166534';
          border = '#86EFAC';
          statusTag = 'P';
        } else if (status === 'absent') {
          bg = '#FEE2E2';
          fg = '#991B1B';
          border = '#FCA5A5';
          statusTag = 'A';
        } else if (status === 'flagged') {
          bg = '#FEF3C7';
          fg = '#92400E';
          border = '#FCD34D';
          statusTag = 'F';
        } else if (status === 'mixed') {
          bg = '#EDE9FE';
          fg = '#5B21B6';
          border = '#C4B5FD';
          statusTag = 'M';
        }

        const activeDot = isActive
          ? `<span style="position:absolute; top:3px; right:3px; width:5px; height:5px; border-radius:9999px; background:${color}; display:inline-block;"></span>`
          : '';
        const statusText = statusTag
          ? `<span style="font-size:8px; font-weight:800; opacity:0.85; margin-left:2px;">${statusTag}</span>`
          : '';

        return `<td style="padding:3px;">
          <div style="position:relative; height:28px; border-radius:6px; background:${bg}; border:1px solid ${border}; color:${fg}; display:flex; align-items:center; justify-content:center; font-size:10.5px; font-weight:700;">
            ${dayNum}${statusText}${activeDot}
          </div>
        </td>`;
      })
      .join('');
    rows.push(`<tr>${rowCells}</tr>`);
  }

  return `
    <table style="width:100%; border-collapse:collapse; table-layout:fixed;">
      <thead>
        <tr>
          ${weekdays
            .map(
              w =>
                `<th style="padding:4px 2px; font-size:9.5px; font-weight:700; color:#6B7280; text-transform:uppercase; text-align:center;">${w}</th>`
            )
            .join('')}
        </tr>
      </thead>
      <tbody>
        ${rows.join('')}
      </tbody>
    </table>
    <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top:8px; font-size:9.5px; color:#4B5563; align-items:center;">
      <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:9px; height:9px; border-radius:3px; background:#DCFCE7; border:1px solid #86EFAC; display:inline-block;"></span>Present (P)</span>
      <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:9px; height:9px; border-radius:3px; background:#FEE2E2; border:1px solid #FCA5A5; display:inline-block;"></span>Absent (A)</span>
      <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:9px; height:9px; border-radius:3px; background:#FEF3C7; border:1px solid #FCD34D; display:inline-block;"></span>Flagged (F)</span>
      <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:9px; height:9px; border-radius:3px; background:#EDE9FE; border:1px solid #C4B5FD; display:inline-block;"></span>Mixed (M)</span>
      <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:6px; height:6px; border-radius:9999px; background:${color}; display:inline-block;"></span>Portal Active Day</span>
    </div>
  `;
}

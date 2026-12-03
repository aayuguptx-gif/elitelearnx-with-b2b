export {
  escapeHtml,
  normalizeHexColor,
  buildDonutChartSvg,
  buildTestTrendChartSvg,
  buildHorizontalBarChartSvg,
  buildWeeklyActivityBarChartSvg,
  buildMonthlyCalendarGridHtml,
  type DonutSegment,
} from '../../../institute/reports/monthlyReportChartsPure';

export async function rasterizeSvgToPngDataUrl(svgString: string, scale = 2): Promise<string> {
  const fallbackUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallbackUri;
  }

  const widthMatch = svgString.match(/width="(\d+(?:\.\d+)?)"/);
  const heightMatch = svgString.match(/height="(\d+(?:\.\d+)?)"/);
  const width = widthMatch ? Number(widthMatch[1]) : 400;
  const height = heightMatch ? Number(heightMatch[1]) : 200;

  return new Promise<string>(resolve => {
    let settled = false;
    const finish = (val: string) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    const timer = window.setTimeout(() => finish(fallbackUri), 2000);

    try {
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(url);
            finish(fallbackUri);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/png');
          canvas.width = 0;
          canvas.height = 0;
          URL.revokeObjectURL(url);
          finish(dataUrl);
        } catch {
          URL.revokeObjectURL(url);
          finish(fallbackUri);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
        finish(fallbackUri);
      };
      img.src = url;
    } catch {
      window.clearTimeout(timer);
      finish(fallbackUri);
    }
  });
}

export async function preloadImageToDataUrl(url?: string | null): Promise<string | null> {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) return trimmed;
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  return new Promise<string | null>(resolve => {
    let settled = false;
    const finish = (val: string | null) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    const timer = window.setTimeout(() => finish(null), 3000);

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const maxDim = 256;
          const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const w = Math.max(1, Math.round((img.naturalWidth || 64) * ratio));
          const h = Math.max(1, Math.round((img.naturalHeight || 64) * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finish(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/png');
          canvas.width = 0;
          canvas.height = 0;
          finish(dataUrl);
        } catch {
          finish(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        finish(null);
      };
      img.src = trimmed;
    } catch {
      window.clearTimeout(timer);
      finish(null);
    }
  });
}

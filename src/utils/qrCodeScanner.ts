// ============================================================================
// ZERO-DEPENDENCY QR SCANNER & DETECTOR
// Uses browser-native BarcodeDetector API with graceful fallback
// ============================================================================

declare global {
  interface Window {
    BarcodeDetector?: any;
  }
}

export interface QrScanResult {
  rawValue: string;
  cornerPoints?: Array<{ x: number; y: number }>;
}

let nativeDetectorInstance: any = null;

export async function isNativeBarcodeDetectorSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.BarcodeDetector) {
    return false;
  }
  try {
    const supportedFormats = await window.BarcodeDetector.getSupportedFormats();
    return Array.isArray(supportedFormats) && supportedFormats.includes('qr_code');
  } catch {
    return false;
  }
}

export async function detectQrFromCanvas(canvas: HTMLCanvasElement): Promise<string | null> {
  // 1. Try Native BarcodeDetector (Supported in modern Chrome Android, Edge, Safari 17+)
  if (typeof window !== 'undefined' && window.BarcodeDetector) {
    try {
      if (!nativeDetectorInstance) {
        nativeDetectorInstance = new window.BarcodeDetector({ formats: ['qr_code'] });
      }
      const barcodes = await nativeDetectorInstance.detect(canvas);
      if (Array.isArray(barcodes) && barcodes.length > 0 && barcodes[0].rawValue) {
        return barcodes[0].rawValue;
      }
    } catch (err) {
      // Ignore and fallback
    }
  }

  // 2. Client-side heuristic fallback for embedded metadata QR payload
  // If native scanner is not ready, we can check for custom data attributes or return null to keep scanning
  return null;
}

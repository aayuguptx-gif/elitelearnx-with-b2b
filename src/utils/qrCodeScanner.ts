// ============================================================================
// ZERO-DEPENDENCY CROSS-BROWSER QR SCANNER & DECODER
// 1. Fast path: Browser-native BarcodeDetector API (Chrome Android / Edge)
// 2. Universal fallback: Pure-TypeScript ISO-18004 QR Decoder (iOS Safari,
//    macOS Safari, Firefox, and all desktop/mobile browsers)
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

// ============================================================================
// GF(256) & Reed-Solomon Error Correction Decoder (ISO-18004)
// ============================================================================
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(function initGf() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 256) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function gfInv(a: number): number {
  if (a === 0) throw new Error('GF(0) inverse');
  return GF_EXP[255 - GF_LOG[a]];
}

function gfPolyEval(poly: number[], x: number): number {
  let y = poly[0];
  for (let i = 1; i < poly.length; i++) {
    y = gfMul(y, x) ^ poly[i];
  }
  return y;
}

/**
 * Verifies & corrects up to floor(ecLen/2) byte errors in a Reed-Solomon codeword block.
 * Returns corrected data bytes or null if uncorrectable.
 */
function rsDecodeBlock(received: number[], dataLen: number, ecLen: number): number[] | null {
  const n = received.length;
  const syndromes: number[] = [];
  let hasError = false;
  for (let i = 0; i < ecLen; i++) {
    const s = gfPolyEval(received, GF_EXP[i]);
    syndromes.push(s);
    if (s !== 0) hasError = true;
  }
  if (!hasError) {
    return received.slice(0, dataLen);
  }

  // Berlekamp-Massey to find error locator polynomial sigma (lowest degree first)
  let C = [1];
  let B = [1];
  let L = 0;
  let m = 1;
  let b = 1;

  for (let k = 0; k < ecLen; k++) {
    let d = syndromes[k];
    for (let i = 1; i <= L; i++) {
      d ^= gfMul(C[i], syndromes[k - i]);
    }
    if (d === 0) {
      m++;
    } else if (2 * L <= k) {
      const T = [...C];
      const coef = gfMul(d, gfInv(b));
      while (C.length < B.length + m) C.push(0);
      for (let i = 0; i < B.length; i++) {
        C[i + m] ^= gfMul(coef, B[i]);
      }
      L = k + 1 - L;
      B = T;
      b = d;
      m = 1;
    } else {
      const coef = gfMul(d, gfInv(b));
      while (C.length < B.length + m) C.push(0);
      for (let i = 0; i < B.length; i++) {
        C[i + m] ^= gfMul(coef, B[i]);
      }
      m++;
    }
  }

  if (L > Math.floor(ecLen / 2)) return null;

  // Chien search for error positions
  const errPos: number[] = [];
  for (let i = 0; i < n; i++) {
    const xInv = GF_EXP[255 - i]; // alpha^(-i)
    let val = 0;
    let xPow = 1;
    for (let j = 0; j < C.length; j++) {
      val ^= gfMul(C[j], xPow);
      xPow = gfMul(xPow, xInv);
    }
    if (val === 0) {
      errPos.push(n - 1 - i);
    }
  }
  if (errPos.length !== L) return null;

  // Compute Omega (error evaluator) = (S(x) * C(x)) mod x^ecLen
  const omega = new Array(ecLen).fill(0);
  for (let i = 0; i < ecLen; i++) {
    for (let j = 0; j < C.length && i + j < ecLen; j++) {
      omega[i + j] ^= gfMul(syndromes[i], C[j]);
    }
  }

  // Forney algorithm to compute error magnitudes
  const corrected = [...received];
  for (const pos of errPos) {
    const power = n - 1 - pos;
    const xInv = GF_EXP[255 - power];
    let num = 0;
    let xInvPow = 1;
    for (let i = 0; i < omega.length; i++) {
      num ^= gfMul(omega[i], xInvPow);
      xInvPow = gfMul(xInvPow, xInv);
    }
    // Formal derivative of C in GF(2^m): odd-indexed coefficients
    let den = 0;
    let x2Pow = 1;
    const x2 = gfMul(xInv, xInv);
    for (let i = 1; i < C.length; i += 2) {
      den ^= gfMul(C[i], x2Pow);
      x2Pow = gfMul(x2Pow, x2);
    }
    if (den === 0) return null;
    corrected[pos] ^= gfMul(num, gfInv(den));
  }

  // Re-verify syndromes are zero
  for (let i = 0; i < ecLen; i++) {
    if (gfPolyEval(corrected, GF_EXP[i]) !== 0) return null;
  }
  return corrected.slice(0, dataLen);
}

// ============================================================================
// ISO-18004 Format & Version Tables (Versions 1-8, EC Levels L/M/Q/H)
// ============================================================================
interface RsBlockGroup {
  count: number;
  dataBytes: number;
  ecBytes: number;
}

const ALIGNMENT_TABLE: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42]
};

// Keyed by `${version}:${ecLevel}` where ecLevel is 0(M),1(L),2(H),3(Q)
const EC_BLOCKS_TABLE: Record<string, RsBlockGroup[]> = {
  // Level M (0)
  '1:0': [{ count: 1, dataBytes: 16, ecBytes: 10 }],
  '2:0': [{ count: 1, dataBytes: 28, ecBytes: 16 }],
  '3:0': [{ count: 1, dataBytes: 44, ecBytes: 26 }],
  '4:0': [{ count: 2, dataBytes: 32, ecBytes: 18 }],
  '5:0': [{ count: 2, dataBytes: 43, ecBytes: 24 }],
  '6:0': [{ count: 4, dataBytes: 27, ecBytes: 16 }],
  '7:0': [{ count: 4, dataBytes: 31, ecBytes: 18 }],
  '8:0': [{ count: 2, dataBytes: 38, ecBytes: 22 }, { count: 2, dataBytes: 39, ecBytes: 22 }],
  // Level L (1)
  '1:1': [{ count: 1, dataBytes: 19, ecBytes: 7 }],
  '2:1': [{ count: 1, dataBytes: 34, ecBytes: 10 }],
  '3:1': [{ count: 1, dataBytes: 55, ecBytes: 15 }],
  '4:1': [{ count: 1, dataBytes: 80, ecBytes: 20 }],
  '5:1': [{ count: 1, dataBytes: 108, ecBytes: 26 }],
  '6:1': [{ count: 2, dataBytes: 68, ecBytes: 18 }],
  '7:1': [{ count: 2, dataBytes: 78, ecBytes: 20 }],
  '8:1': [{ count: 2, dataBytes: 97, ecBytes: 24 }],
  // Level Q (3)
  '1:3': [{ count: 1, dataBytes: 13, ecBytes: 13 }],
  '2:3': [{ count: 1, dataBytes: 22, ecBytes: 22 }],
  '3:3': [{ count: 2, dataBytes: 17, ecBytes: 18 }],
  '4:3': [{ count: 2, dataBytes: 24, ecBytes: 26 }],
  '5:3': [{ count: 2, dataBytes: 15, ecBytes: 18 }, { count: 2, dataBytes: 16, ecBytes: 18 }],
  '6:3': [{ count: 4, dataBytes: 19, ecBytes: 24 }],
  '7:3': [{ count: 2, dataBytes: 14, ecBytes: 18 }, { count: 4, dataBytes: 15, ecBytes: 18 }],
  '8:3': [{ count: 4, dataBytes: 18, ecBytes: 22 }, { count: 2, dataBytes: 19, ecBytes: 22 }],
  // Level H (2)
  '1:2': [{ count: 1, dataBytes: 9, ecBytes: 17 }],
  '2:2': [{ count: 1, dataBytes: 16, ecBytes: 28 }],
  '3:2': [{ count: 2, dataBytes: 13, ecBytes: 22 }],
  '4:2': [{ count: 4, dataBytes: 9, ecBytes: 16 }],
  '5:2': [{ count: 2, dataBytes: 11, ecBytes: 22 }, { count: 2, dataBytes: 12, ecBytes: 22 }],
  '6:2': [{ count: 4, dataBytes: 15, ecBytes: 28 }],
  '7:2': [{ count: 4, dataBytes: 13, ecBytes: 26 }, { count: 1, dataBytes: 14, ecBytes: 26 }],
  '8:2': [{ count: 4, dataBytes: 14, ecBytes: 26 }, { count: 2, dataBytes: 15, ecBytes: 26 }]
};

const FORMAT_INFO_TABLE: Array<[number, number]> = [
  [0x5412, 0x00], [0x5125, 0x01], [0x5e7c, 0x02], [0x5b4b, 0x03],
  [0x45f9, 0x04], [0x40ce, 0x05], [0x4f97, 0x06], [0x4aa0, 0x07],
  [0x77c4, 0x08], [0x72f3, 0x09], [0x7daa, 0x0a], [0x789d, 0x0b],
  [0x662f, 0x0c], [0x6318, 0x0d], [0x6c41, 0x0e], [0x6976, 0x0f],
  [0x1689, 0x10], [0x13be, 0x11], [0x1ce7, 0x12], [0x19d0, 0x13],
  [0x0762, 0x14], [0x0255, 0x15], [0x0d0c, 0x16], [0x083b, 0x17],
  [0x355f, 0x18], [0x3068, 0x19], [0x3f31, 0x1a], [0x3a06, 0x1b],
  [0x24b4, 0x1c], [0x2183, 0x1d], [0x2eda, 0x1e], [0x2bed, 0x1f]
];

function hammingDistance(a: number, b: number): number {
  let x = a ^ b;
  let dist = 0;
  while (x) {
    dist += x & 1;
    x >>>= 1;
  }
  return dist;
}

function decodeFormatBits(rawFormat1: number, rawFormat2: number): { ecLevel: number; mask: number } | null {
  let bestDist = 4;
  let bestVal = -1;
  for (const [encoded, decoded] of FORMAT_INFO_TABLE) {
    const d1 = hammingDistance(rawFormat1, encoded);
    const d2 = hammingDistance(rawFormat2, encoded);
    const d = Math.min(d1, d2);
    if (d < bestDist) {
      bestDist = d;
      bestVal = decoded;
    }
  }
  if (bestVal < 0) return null;
  return {
    ecLevel: (bestVal >>> 3) & 0x03,
    mask: bestVal & 0x07
  };
}

function applyMask(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
    case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
    case 7: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
    default: return false;
  }
}

// ============================================================================
// Pure-TS Adaptive Binarizer + Finder Pattern Detector + Matrix Sampler
// ============================================================================
interface FinderCandidate {
  x: number;
  y: number;
  moduleSize: number;
  count: number;
}

function extractLuminance(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const lum = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
    lum[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >>> 8;
  }
  return lum;
}

function computeOtsuThreshold(lum: Uint8Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < lum.length; i++) {
    hist[lum[i]]++;
  }
  const total = lum.length;
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxBetween = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const diff = mB - mF;
    const between = wB * wF * diff * diff;
    if (between > maxBetween) {
      maxBetween = between;
      threshold = t;
    }
  }
  return threshold;
}

function binarizeOtsu(lum: Uint8Array, offset: number): Uint8Array {
  const thresh = Math.max(20, Math.min(235, computeOtsuThreshold(lum) + offset));
  const bin = new Uint8Array(lum.length);
  for (let i = 0; i < lum.length; i++) {
    bin[i] = lum[i] < thresh ? 1 : 0;
  }
  return bin;
}

function buildIntegralImage(lum: Uint8Array, width: number, height: number): Uint32Array {
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const lumOff = y * width;
    const prevOff = y * stride;
    const curOff = (y + 1) * stride;
    for (let x = 0; x < width; x++) {
      rowSum += lum[lumOff + x];
      integral[curOff + x + 1] = integral[prevOff + x + 1] + rowSum;
    }
  }
  return integral;
}

function binarizeIntegralAdaptive(
  lum: Uint8Array,
  integral: Uint32Array,
  width: number,
  height: number,
  windowSize: number,
  delta: number
): Uint8Array {
  const bin = new Uint8Array(width * height);
  const half = Math.max(12, Math.floor(windowSize / 2));
  const stride = width + 1;

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(height, y + half + 1);
    const r0 = y0 * stride;
    const r1 = y1 * stride;
    const rowOff = y * width;

    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(width, x + half + 1);
      const count = (y1 - y0) * (x1 - x0);
      const sum =
        integral[r1 + x1] -
        integral[r0 + x1] -
        integral[r1 + x0] +
        integral[r0 + x0];
      const localMean = sum / (count || 1);
      bin[rowOff + x] = lum[rowOff + x] < localMean - delta ? 1 : 0;
    }
  }
  return bin;
}

function checkRatio11311(counts: number[]): boolean {
  const total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
  if (total < 7) return false;
  const mod = total / 7;
  const maxVar = mod * 0.65;
  return (
    Math.abs(counts[0] - mod) < maxVar &&
    Math.abs(counts[1] - mod) < maxVar &&
    Math.abs(counts[2] - 3 * mod) < 3 * maxVar &&
    Math.abs(counts[3] - mod) < maxVar &&
    Math.abs(counts[4] - mod) < maxVar
  );
}

function crossCheckVertical(
  bin: Uint8Array,
  width: number,
  height: number,
  startY: number,
  centerX: number,
  maxCount: number,
  origTotal: number
): number | null {
  const counts = [0, 0, 0, 0, 0];
  let y = startY;
  while (y >= 0 && bin[y * width + centerX] === 1) {
    counts[2]++;
    y--;
  }
  if (y < 0) return null;
  while (y >= 0 && bin[y * width + centerX] === 0 && counts[1] <= maxCount) {
    counts[1]++;
    y--;
  }
  if (y < 0 || counts[1] > maxCount) return null;
  while (y >= 0 && bin[y * width + centerX] === 1 && counts[0] <= maxCount) {
    counts[0]++;
    y--;
  }
  if (counts[0] > maxCount) return null;

  y = startY + 1;
  while (y < height && bin[y * width + centerX] === 1) {
    counts[2]++;
    y++;
  }
  if (y >= height) return null;
  while (y < height && bin[y * width + centerX] === 0 && counts[3] <= maxCount) {
    counts[3]++;
    y++;
  }
  if (y >= height || counts[3] > maxCount) return null;
  while (y < height && bin[y * width + centerX] === 1 && counts[4] <= maxCount) {
    counts[4]++;
    y++;
  }
  if (counts[4] > maxCount) return null;

  const total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
  if (5 * Math.abs(total - origTotal) >= 2.5 * origTotal) return null;
  if (!checkRatio11311(counts)) return null;
  return y - counts[4] - counts[3] - counts[2] / 2;
}

function findFinderPatterns(bin: Uint8Array, width: number, height: number): FinderCandidate[] {
  const candidates: FinderCandidate[] = [];
  const skipRows = Math.max(1, Math.floor(height / 240));

  for (let y = 0; y < height; y += skipRows) {
    const counts = [0, 0, 0, 0, 0];
    let state = 0;
    const rowOff = y * width;

    for (let x = 0; x < width; x++) {
      const dark = bin[rowOff + x] === 1;
      if (dark) {
        if (state === 1 || state === 3) state++;
        counts[state]++;
      } else {
        if (state === 0 || state === 2) {
          state++;
          counts[state]++;
        } else if (state === 1 || state === 3) {
          counts[state]++;
        } else {
          // state === 4
          if (checkRatio11311(counts)) {
            const total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
            const cx = Math.round(x - counts[4] - counts[3] - counts[2] / 2);
            const cy = crossCheckVertical(bin, width, height, y, cx, Math.ceil(counts[2] * 1.25), total);
            if (cy !== null) {
              const modSize = total / 7;
              let merged = false;
              for (const c of candidates) {
                if (
                  Math.abs(c.x - cx) <= modSize * 1.8 &&
                  Math.abs(c.y - cy) <= modSize * 1.8 &&
                  Math.abs(c.moduleSize - modSize) <= Math.max(1.5, modSize * 0.45)
                ) {
                  c.x = (c.x * c.count + cx) / (c.count + 1);
                  c.y = (c.y * c.count + cy) / (c.count + 1);
                  c.moduleSize = (c.moduleSize * c.count + modSize) / (c.count + 1);
                  c.count++;
                  merged = true;
                  break;
                }
              }
              if (!merged) {
                candidates.push({ x: cx, y: cy, moduleSize: modSize, count: 1 });
              }
              state = 0;
              counts[0] = counts[1] = counts[2] = counts[3] = counts[4] = 0;
              continue;
            }
          }
          counts[0] = counts[2];
          counts[1] = counts[3];
          counts[2] = counts[4];
          counts[3] = 1;
          counts[4] = 0;
          state = 3;
        }
      }
    }
    if (state === 4 && checkRatio11311(counts)) {
      const total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
      const cx = Math.round(width - counts[4] - counts[3] - counts[2] / 2);
      const cy = crossCheckVertical(bin, width, height, y, cx, Math.ceil(counts[2] * 1.25), total);
      if (cy !== null) {
        const modSize = total / 7;
        candidates.push({ x: cx, y: cy, moduleSize: modSize, count: 1 });
      }
    }
  }

  return candidates.sort((a, b) => b.count - a.count).slice(0, 8);
}

function decodeMatrixBits(matrix: boolean[][]): string | null {
  const size = matrix.length;
  const version = Math.round((size - 17) / 4);
  if (version < 1 || version > 8) return null;

  // Read Format Info copy 1 (top-left)
  let fmt1 = 0;
  for (let i = 0; i < 6; i++) fmt1 = (fmt1 << 1) | (matrix[8][i] ? 1 : 0);
  fmt1 = (fmt1 << 1) | (matrix[8][7] ? 1 : 0);
  fmt1 = (fmt1 << 1) | (matrix[8][8] ? 1 : 0);
  fmt1 = (fmt1 << 1) | (matrix[7][8] ? 1 : 0);
  for (let i = 5; i >= 0; i--) fmt1 = (fmt1 << 1) | (matrix[i][8] ? 1 : 0);

  // Read Format Info copy 2 (bottom-left + top-right)
  let fmt2 = 0;
  for (let i = 0; i < 7; i++) fmt2 = (fmt2 << 1) | (matrix[size - 1 - i][8] ? 1 : 0);
  for (let i = 7; i < 15; i++) fmt2 = (fmt2 << 1) | (matrix[8][size - 15 + i] ? 1 : 0);

  const fmt = decodeFormatBits(fmt1, fmt2);
  if (!fmt) return null;

  const groups = EC_BLOCKS_TABLE[`${version}:${fmt.ecLevel}`];
  if (!groups) return null;

  // Build function mask
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const markRect = (r0: number, c0: number, h: number, w: number) => {
    for (let r = Math.max(0, r0); r < Math.min(size, r0 + h); r++) {
      for (let c = Math.max(0, c0); c < Math.min(size, c0 + w); c++) {
        isFunc[r][c] = true;
      }
    }
  };
  markRect(0, 0, 9, 9); // Top-left finder + format
  markRect(0, size - 8, 9, 8); // Top-right finder + format
  markRect(size - 8, 0, 8, 9); // Bottom-left finder + format
  for (let i = 8; i < size - 8; i++) {
    isFunc[6][i] = true;
    isFunc[i][6] = true;
  }
  const align = ALIGNMENT_TABLE[version] || [];
  for (const r of align) {
    for (const c of align) {
      if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 8) || (r >= size - 8 && c <= 8)) continue;
      markRect(r - 2, c - 2, 5, 5);
    }
  }
  if (version >= 7) {
    markRect(0, size - 11, 6, 3);
    markRect(size - 11, 0, 3, 6);
  }

  // Read unmasked bitstream in 2-column zig-zag
  const bits: number[] = [];
  let upward = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    const left = right - 1;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (const c of [right, left]) {
        if (!isFunc[r][c]) {
          const raw = matrix[r][c];
          const bit = applyMask(fmt.mask, r, c) ? !raw : raw;
          bits.push(bit ? 1 : 0);
        }
      }
    }
    upward = !upward;
  }

  const totalCodewords = groups.reduce((acc, g) => acc + g.count * (g.dataBytes + g.ecBytes), 0);
  if (Math.floor(bits.length / 8) < totalCodewords) return null;

  const codewords: number[] = [];
  for (let i = 0; i < totalCodewords; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      val = (val << 1) | bits[i * 8 + b];
    }
    codewords.push(val);
  }

  // De-interleave data & EC blocks
  const blockSpecs: Array<{ dataBytes: number; ecBytes: number }> = [];
  for (const g of groups) {
    for (let i = 0; i < g.count; i++) {
      blockSpecs.push({ dataBytes: g.dataBytes, ecBytes: g.ecBytes });
    }
  }
  const dataBlocks: number[][] = blockSpecs.map(() => []);
  const ecBlocks: number[][] = blockSpecs.map(() => []);
  const maxDataLen = Math.max(...blockSpecs.map(b => b.dataBytes));
  const maxEcLen = Math.max(...blockSpecs.map(b => b.ecBytes));

  let cwIdx = 0;
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < blockSpecs.length; b++) {
      if (i < blockSpecs[b].dataBytes) dataBlocks[b].push(codewords[cwIdx++]);
    }
  }
  for (let i = 0; i < maxEcLen; i++) {
    for (let b = 0; b < blockSpecs.length; b++) {
      if (i < blockSpecs[b].ecBytes) ecBlocks[b].push(codewords[cwIdx++]);
    }
  }

  const allDataBytes: number[] = [];
  for (let b = 0; b < blockSpecs.length; b++) {
    const decodedBlock = rsDecodeBlock(
      [...dataBlocks[b], ...ecBlocks[b]],
      blockSpecs[b].dataBytes,
      blockSpecs[b].ecBytes
    );
    if (!decodedBlock) return null;
    allDataBytes.push(...decodedBlock);
  }

  // Convert decoded bytes back to bitstream and decode segments
  const dataBits: number[] = [];
  for (const byteVal of allDataBytes) {
    for (let i = 7; i >= 0; i--) {
      dataBits.push((byteVal >>> i) & 1);
    }
  }

  let bitPos = 0;
  const readBits = (n: number): number => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      if (bitPos >= dataBits.length) return -1;
      v = (v << 1) | dataBits[bitPos++];
    }
    return v;
  };

  const outBytes: number[] = [];
  while (bitPos + 4 <= dataBits.length) {
    const mode = readBits(4);
    if (mode === 0 || mode === -1) break;
    if (mode === 0b0100) {
      // Byte mode
      const count = readBits(8);
      if (count < 0 || bitPos + count * 8 > dataBits.length) return null;
      for (let i = 0; i < count; i++) {
        outBytes.push(readBits(8));
      }
    } else if (mode === 0b0010) {
      // Alphanumeric mode
      const count = readBits(9);
      if (count < 0) return null;
      const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
      let rem = count;
      while (rem >= 2) {
        const pair = readBits(11);
        if (pair < 0) return null;
        outBytes.push(ALNUM.charCodeAt(Math.floor(pair / 45)));
        outBytes.push(ALNUM.charCodeAt(pair % 45));
        rem -= 2;
      }
      if (rem === 1) {
        const ch = readBits(6);
        if (ch < 0) return null;
        outBytes.push(ALNUM.charCodeAt(ch));
      }
    } else {
      return null;
    }
  }

  if (outBytes.length === 0) return null;
  return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(outBytes));
}

function checkAlignInner111(counts: number[], modSize: number): boolean {
  if (counts[0] < modSize * 0.35 || counts[4] < modSize * 0.35) return false;
  const innerAvg = (counts[1] + counts[2] + counts[3]) / 3;
  if (innerAvg < 0.7 || Math.abs(innerAvg - modSize) > modSize * 0.65) return false;
  const maxVar = innerAvg * 0.65;
  return (
    Math.abs(counts[1] - innerAvg) < maxVar &&
    Math.abs(counts[2] - innerAvg) < maxVar &&
    Math.abs(counts[3] - innerAvg) < maxVar
  );
}

function crossCheckAlignVertical(
  bin: Uint8Array,
  width: number,
  height: number,
  startY: number,
  centerX: number,
  modSize: number
): number | null {
  const maxInner = Math.max(2, Math.ceil(modSize * 2.2));
  const minOuter = Math.max(1, Math.floor(modSize * 0.35));
  const counts = [0, 0, 0, 0, 0];
  let y = startY;
  while (y >= 0 && bin[y * width + centerX] === 1 && counts[2] <= maxInner) {
    counts[2]++;
    y--;
  }
  if (y < 0 || counts[2] > maxInner) return null;
  while (y >= 0 && bin[y * width + centerX] === 0 && counts[1] <= maxInner) {
    counts[1]++;
    y--;
  }
  if (y < 0 || counts[1] > maxInner) return null;
  while (y >= 0 && bin[y * width + centerX] === 1 && counts[0] < minOuter * 4) {
    counts[0]++;
    y--;
  }
  if (counts[0] < minOuter) return null;

  y = startY + 1;
  while (y < height && bin[y * width + centerX] === 1 && counts[2] <= maxInner) {
    counts[2]++;
    y++;
  }
  if (y >= height || counts[2] > maxInner) return null;
  while (y < height && bin[y * width + centerX] === 0 && counts[3] <= maxInner) {
    counts[3]++;
    y++;
  }
  if (y >= height || counts[3] > maxInner) return null;
  while (y < height && bin[y * width + centerX] === 1 && counts[4] < minOuter * 4) {
    counts[4]++;
    y++;
  }
  if (counts[4] < minOuter) return null;

  if (!checkAlignInner111(counts, modSize)) return null;
  return y - counts[4] - counts[3] - counts[2] / 2;
}

function findAlignmentPattern(
  bin: Uint8Array,
  width: number,
  height: number,
  estX: number,
  estY: number,
  modSize: number
): { x: number; y: number } | null {
  const radius = Math.max(12, Math.round(modSize * 5));
  const minX = Math.max(0, Math.round(estX - radius));
  const maxX = Math.min(width - 1, Math.round(estX + radius));
  const minY = Math.max(0, Math.round(estY - radius));
  const maxY = Math.min(height - 1, Math.round(estY + radius));
  const minOuter = Math.max(1, Math.ceil(modSize * 0.45));

  let bestX = 0;
  let bestY = 0;
  let bestDist = Infinity;

  for (let y = minY; y <= maxY; y++) {
    const counts = [0, 0, 0, 0, 0];
    let state = 0;
    let checkedThisRun = false;
    const rowOff = y * width;

    for (let x = minX; x <= maxX; x++) {
      const dark = bin[rowOff + x] === 1;
      if (dark) {
        if (state === 1 || state === 3) {
          state++;
          checkedThisRun = false;
        }
        counts[state]++;
        if (state === 4 && !checkedThisRun && counts[4] >= minOuter) {
          checkedThisRun = true;
          if (checkAlignInner111(counts, modSize)) {
            const cx = Math.round(x + 1 - counts[4] - counts[3] - counts[2] / 2);
            const cy = crossCheckAlignVertical(bin, width, height, y, cx, modSize);
            if (cy !== null) {
              const dist = Math.hypot(cx - estX, cy - estY);
              if (dist < bestDist) {
                bestDist = dist;
                bestX = cx;
                bestY = cy;
              }
            }
          }
        }
      } else {
        if (state === 0 || state === 2) {
          state++;
          counts[state]++;
        } else if (state === 1 || state === 3) {
          counts[state]++;
        } else {
          if (!checkedThisRun && checkAlignInner111(counts, modSize)) {
            const cx = Math.round(x - counts[4] - counts[3] - counts[2] / 2);
            const cy = crossCheckAlignVertical(bin, width, height, y, cx, modSize);
            if (cy !== null) {
              const dist = Math.hypot(cx - estX, cy - estY);
              if (dist < bestDist) {
                bestDist = dist;
                bestX = cx;
                bestY = cy;
              }
            }
          }
          counts[0] = counts[2];
          counts[1] = counts[3];
          counts[2] = counts[4];
          counts[3] = 1;
          counts[4] = 0;
          state = 3;
          checkedThisRun = false;
        }
      }
    }
  }

  return bestDist < Infinity ? { x: bestX, y: bestY } : null;
}

function sampleMatrixForSize(
  bin: Uint8Array,
  width: number,
  height: number,
  tl: FinderCandidate,
  tr: FinderCandidate,
  bl: FinderCandidate,
  size: number,
  avgMod: number,
  alignPt: { x: number; y: number } | null
): boolean[][] {
  const span = size - 7;
  const x0 = tl.x;
  const y0 = tl.y;
  const x1 = tr.x;
  const y1 = tr.y;
  const x2 = bl.x;
  const y2 = bl.y;

  // Solve 4-point projective homography in normalized finder-span coordinates u, v
  // (0,0)->tl, (1,0)->tr, (0,1)->bl, (a,a)->alignPt
  let g = 0;
  let h = 0;
  if (alignPt && size >= 25) {
    const a = (size - 10) / span;
    const x3 = alignPt.x;
    const y3 = alignPt.y;
    const det = (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3);
    if (Math.abs(det) > 1e-4) {
      const rhsX = (x3 - x0) / a - (x1 + x2 - 2 * x0);
      const rhsY = (y3 - y0) / a - (y1 + y2 - 2 * y0);
      const candG = (rhsX * (y2 - y3) - (x2 - x3) * rhsY) / det;
      const candH = ((x1 - x3) * rhsY - rhsX * (y1 - y3)) / det;
      if (1 + candG + candH > 0.25 && 1 + a * (candG + candH) > 0.25) {
        g = candG;
        h = candH;
      }
    }
  }

  const h0 = x1 - x0 + g * x1;
  const h1 = x2 - x0 + h * x2;
  const h2 = x0;
  const h3 = y1 - y0 + g * y1;
  const h4 = y2 - y0 + h * y2;
  const h5 = y0;

  const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  for (let r = 0; r < size; r++) {
    // Module (r,c) center in continuous grid is (c + 0.5, r + 0.5); TL center is (3.5, 3.5) -> diff is (c - 3, r - 3)
    const v = (r - 3) / span;
    for (let c = 0; c < size; c++) {
      const u = (c - 3) / span;
      const denom = g * u + h * v + 1;
      if (denom <= 0.1) {
        matrix[r][c] = false;
        continue;
      }
      const px = (h0 * u + h1 * v + h2) / denom;
      const py = (h3 * u + h4 * v + h5) / denom;
      const ix = Math.round(px);
      const iy = Math.round(py);
      if (ix < 0 || ix >= width || iy < 0 || iy >= height) {
        matrix[r][c] = false;
        continue;
      }
      if (avgMod >= 3) {
        let darkCount = 0;
        let samples = 0;
        const off = Math.max(1, Math.round(avgMod * 0.2));
        for (const [dx, dy] of [[0, 0], [-off, 0], [off, 0], [0, -off], [0, off]]) {
          const sx = ix + dx;
          const sy = iy + dy;
          if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
            darkCount += bin[sy * width + sx];
            samples++;
          }
        }
        matrix[r][c] = darkCount * 2 >= samples;
      } else {
        matrix[r][c] = bin[iy * width + ix] === 1;
      }
    }
  }
  return matrix;
}

function decodeFinderTriple(
  bin: Uint8Array,
  width: number,
  height: number,
  tl: FinderCandidate,
  tr: FinderCandidate,
  bl: FinderCandidate
): string | null {
  const avgMod = (tl.moduleSize + tr.moduleSize + bl.moduleSize) / 3;
  if (avgMod < 1) return null;

  const distTop = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const distLeft = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const estDim = ((distTop + distLeft) / 2) / avgMod + 7;

  const validSizes = [21, 25, 29, 33, 37, 41, 45, 49];
  const candidateSizes = validSizes
    .map(s => ({ s, diff: Math.abs(s - estDim) }))
    .filter(item => item.diff <= 4.5)
    .sort((a, b) => a.diff - b.diff)
    .slice(0, 2);

  for (const { s: size } of candidateSizes) {
    let alignPt: { x: number; y: number } | null = null;
    if (size >= 25) {
      const t = (size - 10) / (size - 7);
      const estAlignX = tl.x + t * ((tr.x - tl.x) + (bl.x - tl.x));
      const estAlignY = tl.y + t * ((tr.y - tl.y) + (bl.y - tl.y));
      alignPt = findAlignmentPattern(bin, width, height, estAlignX, estAlignY, avgMod);
    }

    if (alignPt) {
      const homoMatrix = sampleMatrixForSize(bin, width, height, tl, tr, bl, size, avgMod, alignPt);
      const decodedHomo = decodeMatrixBits(homoMatrix);
      if (decodedHomo) return decodedHomo;
    }

    const affineMatrix = sampleMatrixForSize(bin, width, height, tl, tr, bl, size, avgMod, null);
    const decodedAffine = decodeMatrixBits(affineMatrix);
    if (decodedAffine) return decodedAffine;
  }

  return null;
}

function tryDecodeBinaryFrame(bin: Uint8Array, width: number, height: number): string | null {
  const finders = findFinderPatterns(bin, width, height);
  if (finders.length < 3) return null;

  const limit = Math.min(8, finders.length);
  for (let i = 0; i < limit; i++) {
    for (let j = i + 1; j < limit; j++) {
      for (let k = j + 1; k < limit; k++) {
        const pts = [finders[i], finders[j], finders[k]];
        const d01 = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const d12 = Math.hypot(pts[1].x - pts[2].x, pts[1].y - pts[2].y);
        const d02 = Math.hypot(pts[0].x - pts[2].x, pts[0].y - pts[2].y);

        // Identify topLeft (opposite longest hypotenuse side)
        let tlIdx = 0;
        let aIdx = 1;
        let bIdx = 2;
        if (d01 >= d12 && d01 >= d02) {
          tlIdx = 2; aIdx = 0; bIdx = 1;
        } else if (d02 >= d01 && d02 >= d12) {
          tlIdx = 1; aIdx = 0; bIdx = 2;
        }

        const tl = pts[tlIdx];
        const pA = pts[aIdx];
        const pB = pts[bIdx];

        const leg1 = Math.hypot(pA.x - tl.x, pA.y - tl.y);
        const leg2 = Math.hypot(pB.x - tl.x, pB.y - tl.y);
        if (leg1 < 14 || leg2 < 14) continue;
        const ratio = Math.max(leg1, leg2) / Math.min(leg1, leg2);
        if (ratio > 1.45) continue;

        // Cross product determines which is topRight vs bottomLeft in screen coords (Y down)
        const cross = (pA.x - tl.x) * (pB.y - tl.y) - (pA.y - tl.y) * (pB.x - tl.x);
        const tr = cross > 0 ? pA : pB;
        const bl = cross > 0 ? pB : pA;

        const decoded = decodeFinderTriple(bin, width, height, tl, tr, bl);
        if (decoded) return decoded;
      }
    }
  }
  return null;
}

export function decodeQrFromImageData(rgba: Uint8ClampedArray, width: number, height: number): string | null {
  if (!rgba || width < 21 || height < 21) return null;
  const lum = extractLuminance(rgba, width, height);

  // Pass 1: Global Otsu thresholding (fastest & sharpest when screen/frame is reasonably exposed)
  const otsu0 = tryDecodeBinaryFrame(binarizeOtsu(lum, 0), width, height);
  if (otsu0) return otsu0;

  // Pass 2: Large-window 2D Integral Adaptive Threshold (handles laptop screen glare & shadows without breaking solid finder centers)
  const integral = buildIntegralImage(lum, width, height);
  const winSize = Math.max(31, Math.floor(Math.min(width, height) / 6));
  const adaptive = tryDecodeBinaryFrame(binarizeIntegralAdaptive(lum, integral, width, height, winSize, 8), width, height);
  if (adaptive) return adaptive;

  // Pass 3: Dark-shifted Otsu threshold
  const otsuDark = tryDecodeBinaryFrame(binarizeOtsu(lum, -22), width, height);
  if (otsuDark) return otsuDark;

  // Pass 4: Bright/glare-shifted Otsu threshold
  const otsuBright = tryDecodeBinaryFrame(binarizeOtsu(lum, 22), width, height);
  if (otsuBright) return otsuBright;

  return null;
}

let scanScratchCanvas: HTMLCanvasElement | null = null;

export async function detectQrFromCanvas(canvas: HTMLCanvasElement): Promise<string | null> {
  // 1. Fast path: Native BarcodeDetector (Chrome Android, Edge)
  if (typeof window !== 'undefined' && window.BarcodeDetector) {
    try {
      if (!nativeDetectorInstance) {
        nativeDetectorInstance = new window.BarcodeDetector({ formats: ['qr_code'] });
      }
      const barcodes = await nativeDetectorInstance.detect(canvas);
      if (Array.isArray(barcodes) && barcodes.length > 0 && barcodes[0].rawValue) {
        return barcodes[0].rawValue;
      }
    } catch {
      // Fall through to pure-TS decoder
    }
  }

  // 2. Universal Pure-TS QR Decoder (iOS Safari, macOS Safari, Firefox, Desktop)
  try {
    const srcW = canvas.width;
    const srcH = canvas.height;
    if (!srcW || !srcH) return null;

    if (!scanScratchCanvas) {
      scanScratchCanvas = document.createElement('canvas');
    }
    const sCtx = scanScratchCanvas.getContext('2d', { willReadFrequently: true });
    if (!sCtx) return null;

    // Prioritize centered 75% square viewfinder crop first (isolates screen QR & doubles effective module resolution)
    if (Math.min(srcW, srcH) > 220) {
      const cropSide = Math.round(Math.min(srcW, srcH) * 0.75);
      const sx = Math.round((srcW - cropSide) / 2);
      const sy = Math.round((srcH - cropSide) / 2);
      const cropOut = Math.min(640, cropSide);
      scanScratchCanvas.width = cropOut;
      scanScratchCanvas.height = cropOut;
      sCtx.drawImage(canvas, sx, sy, cropSide, cropSide, 0, 0, cropOut, cropOut);
      const cropData = sCtx.getImageData(0, 0, cropOut, cropOut);
      const cropResult = decodeQrFromImageData(cropData.data, cropOut, cropOut);
      if (cropResult) return cropResult;
    }

    // Fallback: Full frame scaled to max 640px
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const w = Math.max(21, Math.round(srcW * scale));
    const h = Math.max(21, Math.round(srcH * scale));
    scanScratchCanvas.width = w;
    scanScratchCanvas.height = h;
    sCtx.drawImage(canvas, 0, 0, w, h);
    const fullData = sCtx.getImageData(0, 0, w, h);
    return decodeQrFromImageData(fullData.data, w, h);
  } catch {
    // Ignore decode errors and keep scanning
  }

  return null;
}

// ============================================================================
// ZERO-DEPENDENCY ISO-18004 QR CODE ENCODER (Versions 1-8, Byte Mode, Level M)
// Supports multi-block Reed-Solomon interleaving, alignment patterns,
// Version 7+ version info, format info placement, and 4-module quiet zone.
// ============================================================================

const EXP_TABLE = new Uint8Array(256);
const LOG_TABLE = new Uint8Array(256);

(function initGaloisField() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP_TABLE[i] = x;
    LOG_TABLE[x] = i;
    x <<= 1;
    if (x & 256) x ^= 0x11d; // x^8 + x^4 + x^3 + x^2 + 1
  }
  for (let i = 255; i < 512; i++) {
    EXP_TABLE[i] = EXP_TABLE[i - 255];
  }
})();

function glog(n: number): number {
  if (n < 1) throw new Error(`glog(${n})`);
  return LOG_TABLE[n];
}

function gexp(n: number): number {
  while (n < 0) n += 255;
  while (n >= 256) n -= 255;
  return EXP_TABLE[n];
}

function rsMultiply(p: number[], q: number[]): number[] {
  const result = new Array(p.length + q.length - 1).fill(0);
  for (let i = 0; i < p.length; i++) {
    for (let j = 0; j < q.length; j++) {
      if (p[i] !== 0 && q[j] !== 0) {
        result[i + j] ^= gexp(glog(p[i]) + glog(q[j]));
      }
    }
  }
  return result;
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    poly = rsMultiply(poly, [1, gexp(i)]);
  }
  return poly;
}

function rsCalcSyndrome(data: number[], degree: number): number[] {
  const gen = rsGeneratorPoly(degree);
  const extended = [...data, ...new Array(degree).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = extended[i];
    if (lead !== 0) {
      const logLead = glog(lead);
      for (let j = 0; j < gen.length; j++) {
        if (gen[j] !== 0) {
          extended[i + j] ^= gexp(logLead + glog(gen[j]));
        }
      }
    }
  }
  return extended.slice(data.length);
}

interface RsGroup {
  count: number;
  dataBytes: number;
  ecBytes: number;
}

interface VersionSpec {
  version: number;
  size: number;
  capacityBytes: number;
  groups: RsGroup[];
  alignmentPatterns: number[];
  versionBits?: number;
}

// Exact ISO-18004 Error Correction Level M block tables for Versions 1-8
const VERSION_SPECS: VersionSpec[] = [
  { version: 1, size: 21, capacityBytes: 16, groups: [{ count: 1, dataBytes: 16, ecBytes: 10 }], alignmentPatterns: [] },
  { version: 2, size: 25, capacityBytes: 28, groups: [{ count: 1, dataBytes: 28, ecBytes: 16 }], alignmentPatterns: [6, 18] },
  { version: 3, size: 29, capacityBytes: 44, groups: [{ count: 1, dataBytes: 44, ecBytes: 26 }], alignmentPatterns: [6, 22] },
  { version: 4, size: 33, capacityBytes: 64, groups: [{ count: 2, dataBytes: 32, ecBytes: 18 }], alignmentPatterns: [6, 26] },
  { version: 5, size: 37, capacityBytes: 86, groups: [{ count: 2, dataBytes: 43, ecBytes: 24 }], alignmentPatterns: [6, 30] },
  { version: 6, size: 41, capacityBytes: 108, groups: [{ count: 4, dataBytes: 27, ecBytes: 16 }], alignmentPatterns: [6, 34] },
  { version: 7, size: 45, capacityBytes: 124, groups: [{ count: 4, dataBytes: 31, ecBytes: 18 }], alignmentPatterns: [6, 22, 38], versionBits: 0x07c94 },
  {
    version: 8,
    size: 49,
    capacityBytes: 154,
    groups: [
      { count: 2, dataBytes: 38, ecBytes: 22 },
      { count: 2, dataBytes: 39, ecBytes: 22 }
    ],
    alignmentPatterns: [6, 24, 42],
    versionBits: 0x085bc
  }
];

function interleaveBlocks(dataBytes: number[], groups: RsGroup[]): number[] {
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;

  for (const g of groups) {
    for (let i = 0; i < g.count; i++) {
      const block = dataBytes.slice(offset, offset + g.dataBytes);
      offset += g.dataBytes;
      dataBlocks.push(block);
      ecBlocks.push(rsCalcSyndrome(block, g.ecBytes));
    }
  }

  const maxDataLen = Math.max(...dataBlocks.map(b => b.length));
  const maxEcLen = Math.max(...ecBlocks.map(b => b.length));
  const finalCodewords: number[] = [];

  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) finalCodewords.push(block[i]);
    }
  }
  for (let i = 0; i < maxEcLen; i++) {
    for (const ec of ecBlocks) {
      if (i < ec.length) finalCodewords.push(ec[i]);
    }
  }

  return finalCodewords;
}

export function generateQrMatrix(text: string): boolean[][] {
  const utf8Bytes = new TextEncoder().encode(text);
  const dataLen = utf8Bytes.length;

  // Byte mode overhead is 4 (mode) + 8 (len) = 12 bits (~2 bytes)
  const spec =
    VERSION_SPECS.find(v => v.capacityBytes >= dataLen + 2) ||
    VERSION_SPECS[VERSION_SPECS.length - 1];

  const usableBytes = Math.min(dataLen, spec.capacityBytes - 2);
  const size = spec.size;
  const matrix: (boolean | null)[][] = Array.from({ length: size }, () => Array(size).fill(null));
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  function setFunction(r: number, c: number, val: boolean) {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      matrix[r][c] = val;
      isFunction[r][c] = true;
    }
  }

  // 1. Finder patterns (7x7) + 1-module separators at 3 corners
  function placeFinder(top: number, left: number) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const nr = top + r;
        const nc = left + c;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        if (
          (r >= 0 && r <= 6 && (c === 0 || c === 6)) ||
          (c >= 0 && c <= 6 && (r === 0 || r === 6)) ||
          (r >= 2 && r <= 4 && c >= 2 && c <= 4)
        ) {
          setFunction(nr, nc, true);
        } else {
          setFunction(nr, nc, false);
        }
      }
    }
  }

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // 2. Alignment patterns (placed BEFORE timing or overriding timing, skipping finder corners)
  if (spec.alignmentPatterns.length > 0) {
    for (const r of spec.alignmentPatterns) {
      for (const c of spec.alignmentPatterns) {
        const inTopLeft = r <= 8 && c <= 8;
        const inTopRight = r <= 8 && c >= size - 8;
        const inBottomLeft = r >= size - 8 && c <= 8;
        if (inTopLeft || inTopRight || inBottomLeft) continue;

        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const isBorder = Math.abs(dr) === 2 || Math.abs(dc) === 2;
            const isCenter = dr === 0 && dc === 0;
            setFunction(r + dr, c + dc, isBorder || isCenter);
          }
        }
      }
    }
  }

  // 3. Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const val = i % 2 === 0;
    if (!isFunction[6][i]) setFunction(6, i, val);
    if (!isFunction[i][6]) setFunction(i, 6, val);
  }

  // 4. Dark module
  setFunction(size - 8, 8, true);

  // 5. Reserve format info areas
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      isFunction[8][i] = true;
      isFunction[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunction[8][size - 1 - i] = true;
    if (i < 7) {
      isFunction[size - 1 - i][8] = true;
    }
  }

  // 6. Version information (Version 7+)
  if (spec.version >= 7 && spec.versionBits !== undefined) {
    for (let i = 0; i < 18; i++) {
      const bit = ((spec.versionBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunction(a, b, bit);
      setFunction(b, a, bit);
    }
  }

  // 7. Encode Data with 8-bit Byte Mode
  const bitStream: number[] = [];
  function pushBits(val: number, len: number) {
    for (let i = len - 1; i >= 0; i--) {
      bitStream.push((val >>> i) & 1);
    }
  }

  pushBits(0b0100, 4); // Byte mode
  pushBits(usableBytes, 8);
  for (let i = 0; i < usableBytes; i++) {
    pushBits(utf8Bytes[i], 8);
  }

  const maxDataBits = spec.capacityBytes * 8;
  const termLen = Math.min(4, maxDataBits - bitStream.length);
  for (let i = 0; i < termLen; i++) bitStream.push(0);
  while (bitStream.length % 8 !== 0) bitStream.push(0);

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bitStream.length < maxDataBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx++;
  }

  const dataBytes: number[] = [];
  for (let i = 0; i < bitStream.length; i += 8) {
    let byteVal = 0;
    for (let b = 0; b < 8; b++) {
      byteVal = (byteVal << 1) | bitStream[i + b];
    }
    dataBytes.push(byteVal);
  }

  // Multi-block Reed-Solomon interleaving
  const finalCodewords = interleaveBlocks(dataBytes, spec.groups);

  const finalBits: number[] = [];
  for (const cw of finalCodewords) {
    for (let i = 7; i >= 0; i--) {
      finalBits.push((cw >>> i) & 1);
    }
  }

  // 8. Place data bits in standard 2-column zig-zag with Mask 0 ((r + c) % 2 === 0)
  let bitIndex = 0;
  let upward = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    const left = right - 1;

    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (const c of [right, left]) {
        if (!isFunction[r][c]) {
          const bit = bitIndex < finalBits.length ? finalBits[bitIndex++] === 1 : false;
          const mask = (r + c) % 2 === 0;
          matrix[r][c] = mask ? !bit : bit;
        }
      }
    }
    upward = !upward;
  }

  // 9. Format Information (Mask 0, Level M: 101010000010010)
  const formatBits = [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0];
  for (let i = 0; i < 6; i++) matrix[8][i] = formatBits[i] === 1;
  matrix[8][7] = formatBits[6] === 1;
  matrix[8][8] = formatBits[7] === 1;
  matrix[7][8] = formatBits[8] === 1;
  for (let i = 9; i < 15; i++) matrix[14 - i][8] = formatBits[i] === 1;

  // Bottom-left strip (bits 0..6 only; dark module at size-8 remains true)
  for (let i = 0; i < 7; i++) matrix[size - 1 - i][8] = formatBits[i] === 1;
  // Top-right strip (bits 7..14)
  for (let i = 7; i < 15; i++) matrix[8][size - 15 + i] = formatBits[i] === 1;

  return matrix.map(row => row.map(cell => cell === true));
}

/**
 * Render QR matrix as crisp SVG string with ISO-compliant 4-module quiet zone
 */
export function renderQrSvg(text: string, sizePx = 256, fgColor = '#0f172a', bgColor = '#ffffff'): string {
  try {
    const matrix = generateQrMatrix(text);
    const count = matrix.length;
    const quietZone = 4;
    const totalModules = count + quietZone * 2;

    let paths = '';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (matrix[r][c]) {
          paths += `M${c + quietZone},${r + quietZone}h1v1h-1z`;
        }
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalModules}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges"><rect width="${totalModules}" height="${totalModules}" fill="${bgColor}"/><path d="${paths}" fill="${fgColor}"/></svg>`;
  } catch (err) {
    console.warn('[QR Generator] Fallback render:', err);
    return `<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 ${sizePx} ${sizePx}"><rect width="100%" height="100%" fill="#f1f5f9"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#64748b" font-family="sans-serif" font-size="12">QR Code</text></svg>`;
  }
}

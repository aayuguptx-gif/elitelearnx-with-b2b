/**
 * Shared File Upload Allowlist & Binary Signature Validator (Client + Server)
 *
 * Strictly restricts all uploads to:
 *   - PDF (.pdf)
 *   - Excel (.xlsx, .xls, .ods)
 *   - PowerPoint (.pptx, .ppt, .odp)
 *   - MS Office / Word / Rich Text (.docx, .doc, .odt, .rtf)
 *   - Apple Pages (.pages)
 *   - Plain Text (.txt) & CSV (.csv)
 *   - Safe Raster Images (.jpg, .jpeg, .png, .webp, .gif, .bmp, .heic) — NO SVG
 *   - Safe Audio (.mp3, .wav, .m4a, .aac, .ogg, .flac, .webm)
 *
 * Rejects HTML, SVG, JS, PHP, shell scripts, executables, video,
 * macro-enabled formats (.docm/.xlsm/.pptm), unknown binaries, and spoofed headers.
 */

export const MAX_UPLOAD_FILE_BYTES = 15 * 1024 * 1024; // 15 MB raw limit (fits inside 25 MB JSON base64 limit)

export const ALLOWED_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'heic'] as const;
export const ALLOWED_AUDIO_EXTENSIONS = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'webm'] as const;

export const ALLOWED_UPLOAD_EXTENSIONS = [
  'pdf',
  'xlsx',
  'xls',
  'ods',
  'pptx',
  'ppt',
  'odp',
  'docx',
  'doc',
  'odt',
  'rtf',
  'pages',
  'txt',
  'csv',
  ...ALLOWED_IMAGE_EXTENSIONS,
  ...ALLOWED_AUDIO_EXTENSIONS,
] as const;

export type AllowedUploadExtension = (typeof ALLOWED_UPLOAD_EXTENSIONS)[number];

export const ALLOWED_UPLOAD_SUMMARY =
  'PDF, MS Office (Word, Excel, PowerPoint, ODT/ODS/ODP, RTF), Apple Pages (.pages), TXT, CSV, Images (JPG/PNG/WEBP/GIF/BMP/HEIC), and Audio (MP3/WAV/M4A/AAC/OGG/FLAC/WEBM)';

export const AUDIO_UPLOAD_ACCEPT_ATTRIBUTE = [
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.flac',
  '.webm',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/ogg',
  'application/ogg',
  'audio/flac',
  'audio/webm',
].join(',');

export const UPLOAD_ACCEPT_ATTRIBUTE = [
  '.pdf',
  '.xlsx',
  '.xls',
  '.ods',
  '.pptx',
  '.ppt',
  '.odp',
  '.docx',
  '.doc',
  '.odt',
  '.rtf',
  '.pages',
  '.txt',
  '.csv',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.heic',
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.flac',
  '.webm',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-powerpoint',
  'application/vnd.oasis.opendocument.presentation',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/vnd.oasis.opendocument.text',
  'application/rtf',
  'text/rtf',
  'application/vnd.apple.pages',
  'application/x-iwork-pages-sffpages',
  'text/plain',
  'text/csv',
  'application/csv',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/heic',
  'image/heif',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/ogg',
  'application/ogg',
  'audio/flac',
  'audio/webm',
].join(',');

const ALLOWED_EXTENSION_SET = new Set<string>(ALLOWED_UPLOAD_EXTENSIONS);

const ALLOWED_MIMES_BY_EXT: Record<AllowedUploadExtension, Set<string>> = {
  pdf: new Set(['application/pdf', 'application/x-pdf']),
  xlsx: new Set([
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip',
    'application/x-zip-compressed',
  ]),
  xls: new Set([
    'application/vnd.ms-excel',
    'application/msexcel',
    'application/x-msexcel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ]),
  ods: new Set([
    'application/vnd.oasis.opendocument.spreadsheet',
    'application/zip',
  ]),
  pptx: new Set([
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip',
    'application/x-zip-compressed',
  ]),
  ppt: new Set([
    'application/vnd.ms-powerpoint',
    'application/mspowerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ]),
  odp: new Set([
    'application/vnd.oasis.opendocument.presentation',
    'application/zip',
  ]),
  docx: new Set([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
    'application/x-zip-compressed',
  ]),
  doc: new Set([
    'application/msword',
    'application/rtf',
    'text/rtf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ]),
  odt: new Set([
    'application/vnd.oasis.opendocument.text',
    'application/zip',
  ]),
  rtf: new Set(['application/rtf', 'text/rtf']),
  pages: new Set([
    'application/vnd.apple.pages',
    'application/x-iwork-pages-sffpages',
    'application/zip',
    'application/x-zip-compressed',
  ]),
  txt: new Set(['text/plain']),
  csv: new Set(['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel']),
  jpg: new Set(['image/jpeg', 'image/pjpeg']),
  jpeg: new Set(['image/jpeg', 'image/pjpeg']),
  png: new Set(['image/png']),
  webp: new Set(['image/webp']),
  gif: new Set(['image/gif']),
  bmp: new Set(['image/bmp', 'image/x-ms-bmp']),
  heic: new Set(['image/heic', 'image/heif']),
  mp3: new Set(['audio/mpeg', 'audio/mp3']),
  wav: new Set(['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave']),
  m4a: new Set(['audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac']),
  aac: new Set(['audio/aac', 'audio/aacp', 'audio/mp4']),
  ogg: new Set(['audio/ogg', 'application/ogg']),
  flac: new Set(['audio/flac', 'audio/x-flac']),
  webm: new Set(['audio/webm', 'video/webm']),
};

const GENERIC_MIMES = new Set(['', 'application/octet-stream', 'binary/octet-stream']);

export function getSafeBaseFilename(rawName: string): string {
  const normalized = String(rawName || '').replace(/\\/g, '/');
  const parts = normalized.split('/');
  return (parts[parts.length - 1] || '').trim();
}

export function getFileExtension(filename: string): string {
  const base = getSafeBaseFilename(filename).toLowerCase();
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === base.length - 1) return '';
  return base.slice(dotIdx + 1);
}

export interface UploadMetaValidationResult {
  ok: boolean;
  ext?: AllowedUploadExtension;
  safeName?: string;
  error?: string;
}

export interface ZipCentralDirectoryResult {
  ok: boolean;
  entries?: ZipEntryMeta[];
  error?: string;
}

export interface UploadSignatureValidationResult {
  ok: boolean;
  error?: string;
}

export interface ClientUploadValidationResult {
  ok: boolean;
  ext?: AllowedUploadExtension;
  error?: string;
}

export function validateUploadMetadata(
  filename: string,
  mimeType?: string,
  byteSize?: number
): UploadMetaValidationResult {
  if (!filename || typeof filename !== 'string' || filename.includes('\0')) {
    return { ok: false, error: 'Invalid filename.' };
  }

  const safeName = getSafeBaseFilename(filename);
  if (!safeName || safeName.length > 255) {
    return { ok: false, error: 'Invalid or overly long filename.' };
  }

  const ext = getFileExtension(safeName);
  if (!ext || !ALLOWED_EXTENSION_SET.has(ext)) {
    return {
      ok: false,
      error: `Unsupported file type "${ext ? '.' + ext : 'unknown'}". Only ${ALLOWED_UPLOAD_SUMMARY} files are allowed.`,
    };
  }

  const typedExt = ext as AllowedUploadExtension;
  const normalizedMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (!GENERIC_MIMES.has(normalizedMime)) {
    const allowedMimes = ALLOWED_MIMES_BY_EXT[typedExt];
    if (!allowedMimes.has(normalizedMime)) {
      return {
        ok: false,
        error: `MIME type "${normalizedMime}" does not match allowed .${typedExt} document format.`,
      };
    }
  }

  if (typeof byteSize === 'number') {
    if (!Number.isFinite(byteSize) || byteSize <= 0) {
      return { ok: false, error: 'Uploaded file is empty.' };
    }
    if (byteSize > MAX_UPLOAD_FILE_BYTES) {
      return {
        ok: false,
        error: `File exceeds the maximum allowed size of ${Math.round(MAX_UPLOAD_FILE_BYTES / (1024 * 1024))}MB.`,
      };
    }
  }

  return { ok: true, ext: typedExt, safeName };
}

function startsWithBytes(buf: Uint8Array, signature: number[], offset = 0): boolean {
  if (buf.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (buf[offset + i] !== signature[i]) return false;
  }
  return true;
}

function hasExecutableOrDangerousHeader(buf: Uint8Array): boolean {
  if (buf.length < 2) return false;
  // Windows PE/MZ (.exe, .dll, .bat stub), Linux ELF, Mach-O, Java/Fat binary, Shebang script
  if (startsWithBytes(buf, [0x4d, 0x5a])) return true; // MZ
  if (startsWithBytes(buf, [0x7f, 0x45, 0x4c, 0x46])) return true; // \x7fELF
  if (
    startsWithBytes(buf, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithBytes(buf, [0xfe, 0xed, 0xfa, 0xcf]) ||
    startsWithBytes(buf, [0xce, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(buf, [0xcf, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(buf, [0xca, 0xfe, 0xba, 0xbe])
  ) {
    return true;
  }
  if (startsWithBytes(buf, [0x23, 0x21])) return true; // #! script shebang
  return false;
}

function isZipSignature(buf: Uint8Array): boolean {
  return (
    startsWithBytes(buf, [0x50, 0x4b, 0x03, 0x04]) || // PK\x03\x04
    startsWithBytes(buf, [0x50, 0x4b, 0x05, 0x06])    // Empty ZIP EOCD
  );
}

function isOle2Signature(buf: Uint8Array): boolean {
  return startsWithBytes(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
}

function readUint16LE(buf: Uint8Array, offset: number): number {
  return buf[offset] | (buf[offset + 1] << 8);
}

function readUint32LE(buf: Uint8Array, offset: number): number {
  return (buf[offset] | (buf[offset + 1] << 8) | (buf[offset + 2] << 16) | (buf[offset + 3] << 24)) >>> 0;
}

const textDecoderUtf8 = new TextDecoder('utf-8', { fatal: false });

export interface ZipEntryMeta {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

/**
 * Inspect ZIP Central Directory safely without decompressing anything.
 * Also guards against ZIP bombs / oversized archives / arbitrary disguised ZIPs.
 */
export function inspectZipCentralDirectory(
  buf: Uint8Array
): ZipCentralDirectoryResult {
  if (!isZipSignature(buf)) {
    return { ok: false, error: 'File does not have a valid ZIP container header.' };
  }

  const minSearch = Math.max(0, buf.length - 65557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minSearch; i--) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    return { ok: false, error: 'Corrupted or incomplete document archive.' };
  }

  const totalEntries = readUint16LE(buf, eocdOffset + 10);
  const cdSize = readUint32LE(buf, eocdOffset + 12);
  const cdOffset = readUint32LE(buf, eocdOffset + 16);

  if (totalEntries > 5000) {
    return { ok: false, error: 'Archive contains too many entries.' };
  }
  if (cdOffset + cdSize > buf.length) {
    return { ok: false, error: 'Corrupted archive central directory.' };
  }

  const entries: ZipEntryMeta[] = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries && cursor + 46 <= cdOffset + cdSize; i++) {
    if (
      buf[cursor] !== 0x50 ||
      buf[cursor + 1] !== 0x4b ||
      buf[cursor + 2] !== 0x01 ||
      buf[cursor + 3] !== 0x02
    ) {
      break;
    }

    const compressionMethod = readUint16LE(buf, cursor + 10);
    const compressedSize = readUint32LE(buf, cursor + 20);
    const uncompressedSize = readUint32LE(buf, cursor + 24);
    const fileNameLen = readUint16LE(buf, cursor + 28);
    const extraLen = readUint16LE(buf, cursor + 30);
    const commentLen = readUint16LE(buf, cursor + 32);
    const localHeaderOffset = readUint32LE(buf, cursor + 42);

    if (cursor + 46 + fileNameLen > buf.length) break;

    if (uncompressedSize > 25 * 1024 * 1024) {
      return { ok: false, error: 'Document entry exceeds safe size limit.' };
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > 60 * 1024 * 1024) {
      return { ok: false, error: 'Uncompressed document content exceeds safe size limit.' };
    }

    const name = textDecoderUtf8.decode(buf.subarray(cursor + 46, cursor + 46 + fileNameLen));
    entries.push({
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    cursor += 46 + fileNameLen + extraLen + commentLen;
  }

  if (entries.length === 0) {
    return { ok: false, error: 'Document archive contains no entries.' };
  }

  return { ok: true, entries };
}

function validateOfficeZipEntries(
  entries: ZipEntryMeta[],
  ext: 'docx' | 'xlsx' | 'pptx' | 'odt' | 'ods' | 'odp' | 'pages'
): boolean {
  const lowerNames = entries.map((e) => e.name.toLowerCase());
  const hasPrefix = (prefix: string) => lowerNames.some((n) => n === prefix || n.startsWith(prefix));

  // Reject macro-enabled VBA project bins disguised with non-macro extension
  if (lowerNames.some((n) => n.endsWith('vbaproject.bin'))) {
    return false;
  }

  switch (ext) {
    case 'docx':
      return hasPrefix('word/') || hasPrefix('[content_types].xml');
    case 'xlsx':
      return hasPrefix('xl/') || hasPrefix('[content_types].xml');
    case 'pptx':
      return hasPrefix('ppt/') || hasPrefix('[content_types].xml');
    case 'odt':
    case 'ods':
    case 'odp':
      return hasPrefix('mimetype') || hasPrefix('content.xml');
    case 'pages':
      return (
        hasPrefix('index/') ||
        hasPrefix('quicklook/') ||
        hasPrefix('index.xml') ||
        hasPrefix('metadata/')
      );
  }
}

function decodeTextCandidate(buf: Uint8Array): { text: string; isUtf16: boolean } {
  if (startsWithBytes(buf, [0xff, 0xfe])) {
    const decoder = new TextDecoder('utf-16le', { fatal: false });
    return { text: decoder.decode(buf.subarray(2)), isUtf16: true };
  }
  if (startsWithBytes(buf, [0xfe, 0xff])) {
    const decoder = new TextDecoder('utf-16be', { fatal: false });
    return { text: decoder.decode(buf.subarray(2)), isUtf16: true };
  }
  const start = startsWithBytes(buf, [0xef, 0xbb, 0xbf]) ? 3 : 0;
  return { text: textDecoderUtf8.decode(buf.subarray(start)), isUtf16: false };
}

/**
 * Authoritative content/magic-byte check for uploaded file buffers.
 */
export function validateUploadBufferSignature(
  buf: Uint8Array,
  ext: AllowedUploadExtension
): UploadSignatureValidationResult {
  if (!buf || buf.length === 0) {
    return { ok: false, error: 'Uploaded file is empty.' };
  }
  if (buf.length > MAX_UPLOAD_FILE_BYTES) {
    return {
      ok: false,
      error: `File exceeds the maximum allowed size of ${Math.round(MAX_UPLOAD_FILE_BYTES / (1024 * 1024))}MB.`,
    };
  }
  if (hasExecutableOrDangerousHeader(buf)) {
    return {
      ok: false,
      error: 'Executable, binary, or script files are strictly blocked for security.',
    };
  }

  if (ext === 'pdf') {
    const head = textDecoderUtf8.decode(buf.subarray(0, Math.min(buf.length, 1024)));
    if (!head.includes('%PDF-')) {
      return { ok: false, error: 'File content does not match a valid PDF document (%PDF- header missing).' };
    }
    return { ok: true };
  }

  if (ext === 'rtf') {
    const head = textDecoderUtf8
      .decode(buf.subarray(0, Math.min(buf.length, 256)))
      .replace(/^\uFEFF/, '')
      .trimStart();
    if (!head.startsWith('{\\rtf')) {
      return { ok: false, error: 'File content does not match a valid RTF document.' };
    }
    return { ok: true };
  }

  if (ext === 'docx' || ext === 'xlsx' || ext === 'pptx' || ext === 'odt' || ext === 'ods' || ext === 'odp' || ext === 'pages') {
    const cd = inspectZipCentralDirectory(buf);
    if (!cd.ok || !cd.entries) {
      return { ok: false, error: `Invalid .${ext} document: ${cd.error || 'Malformed archive'}` };
    }
    if (!validateOfficeZipEntries(cd.entries, ext)) {
      return {
        ok: false,
        error: `Uploaded .${ext} file structure is invalid or contains unsupported macros/archive entries.`,
      };
    }
    return { ok: true };
  }

  if (ext === 'doc' || ext === 'xls' || ext === 'ppt') {
    if (isOle2Signature(buf)) {
      return { ok: true };
    }
    // Allow RTF saved as .doc or OOXML saved with legacy .doc/.xls/.ppt extension only if its container checks out
    if (ext === 'doc') {
      const head = textDecoderUtf8.decode(buf.subarray(0, Math.min(buf.length, 64))).trimStart();
      if (head.startsWith('{\\rtf')) return { ok: true };
    }
    if (isZipSignature(buf)) {
      const zipExt = ext === 'doc' ? 'docx' : ext === 'xls' ? 'xlsx' : 'pptx';
      const cd = inspectZipCentralDirectory(buf);
      if (cd.ok && cd.entries && validateOfficeZipEntries(cd.entries, zipExt)) {
        return { ok: true };
      }
    }
    return {
      ok: false,
      error: `File content does not match a valid MS Office .${ext} binary document.`,
    };
  }

  // Safe Raster Images (NO SVG)
  if (ext === 'jpg' || ext === 'jpeg') {
    if (startsWithBytes(buf, [0xff, 0xd8, 0xff])) return { ok: true };
    return { ok: false, error: 'File content does not match a valid JPEG image.' };
  }
  if (ext === 'png') {
    if (startsWithBytes(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { ok: true };
    return { ok: false, error: 'File content does not match a valid PNG image.' };
  }
  if (ext === 'webp') {
    if (startsWithBytes(buf, [0x52, 0x49, 0x46, 0x46]) && startsWithBytes(buf, [0x57, 0x45, 0x42, 0x50], 8)) {
      return { ok: true };
    }
    return { ok: false, error: 'File content does not match a valid WEBP image.' };
  }
  if (ext === 'gif') {
    if (
      startsWithBytes(buf, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || // GIF87a
      startsWithBytes(buf, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])    // GIF89a
    ) {
      return { ok: true };
    }
    return { ok: false, error: 'File content does not match a valid GIF image.' };
  }
  if (ext === 'bmp') {
    if (startsWithBytes(buf, [0x42, 0x4d])) return { ok: true };
    return { ok: false, error: 'File content does not match a valid BMP image.' };
  }
  if (ext === 'heic') {
    if (startsWithBytes(buf, [0x66, 0x74, 0x79, 0x70], 4)) {
      const brand = textDecoderUtf8.decode(buf.subarray(8, Math.min(buf.length, 16))).toLowerCase();
      if (brand.startsWith('heic') || brand.startsWith('heix') || brand.startsWith('mif1') || brand.startsWith('msf1')) {
        return { ok: true };
      }
    }
    return { ok: false, error: 'File content does not match a valid HEIC image.' };
  }

  // Safe Audio Formats
  if (ext === 'mp3') {
    if (startsWithBytes(buf, [0x49, 0x44, 0x33]) || (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
      return { ok: true };
    }
    return { ok: false, error: 'File content does not match a valid MP3 audio file.' };
  }
  if (ext === 'wav') {
    if (startsWithBytes(buf, [0x52, 0x49, 0x46, 0x46]) && startsWithBytes(buf, [0x57, 0x41, 0x56, 0x45], 8)) {
      return { ok: true };
    }
    return { ok: false, error: 'File content does not match a valid WAV audio file.' };
  }
  if (ext === 'm4a') {
    if (startsWithBytes(buf, [0x66, 0x74, 0x79, 0x70], 4)) return { ok: true };
    return { ok: false, error: 'File content does not match a valid M4A audio file.' };
  }
  if (ext === 'aac') {
    if (
      (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xf6) === 0xf0) ||
      startsWithBytes(buf, [0x41, 0x44, 0x49, 0x46]) ||
      startsWithBytes(buf, [0x66, 0x74, 0x79, 0x70], 4)
    ) {
      return { ok: true };
    }
    return { ok: false, error: 'File content does not match a valid AAC audio file.' };
  }
  if (ext === 'ogg') {
    if (startsWithBytes(buf, [0x4f, 0x67, 0x67, 0x53])) return { ok: true };
    return { ok: false, error: 'File content does not match a valid OGG audio file.' };
  }
  if (ext === 'flac') {
    if (startsWithBytes(buf, [0x66, 0x4c, 0x61, 0x43])) return { ok: true };
    return { ok: false, error: 'File content does not match a valid FLAC audio file.' };
  }
  if (ext === 'webm') {
    if (startsWithBytes(buf, [0x1a, 0x45, 0xdf, 0xa3])) return { ok: true };
    return { ok: false, error: 'File content does not match a valid WEBM audio file.' };
  }

  // .txt and .csv
  if (ext === 'txt' || ext === 'csv') {
    // Reject known binary signatures disguised as .txt / .csv
    if (isZipSignature(buf) || isOle2Signature(buf)) {
      return { ok: false, error: `Binary archive content cannot be uploaded as .${ext}.` };
    }
    const headRaw = textDecoderUtf8.decode(buf.subarray(0, Math.min(buf.length, 32)));
    if (headRaw.includes('%PDF-')) {
      return { ok: false, error: `PDF binary content cannot be disguised as .${ext}.` };
    }

    const { text, isUtf16 } = decodeTextCandidate(buf);
    if (!isUtf16) {
      // Null bytes in non-UTF-16 files indicate binary data
      for (let i = 0; i < Math.min(buf.length, 8192); i++) {
        if (buf[i] === 0x00) {
          return { ok: false, error: `Binary null bytes detected inside .${ext} file.` };
        }
      }
    }

    const trimmedLower = text.trimStart().slice(0, 512).toLowerCase();
    if (
      trimmedLower.startsWith('<!doctype html') ||
      trimmedLower.startsWith('<html') ||
      trimmedLower.startsWith('<svg') ||
      trimmedLower.startsWith('<script') ||
      trimmedLower.startsWith('<?php')
    ) {
      return {
        ok: false,
        error: `Active web/script markup (HTML/SVG/PHP) is blocked inside .${ext} uploads.`,
      };
    }

    // Verify readable text ratio
    const sample = text.slice(0, 8000);
    if (sample.length === 0) {
      return { ok: false, error: `Uploaded .${ext} file has no readable text.` };
    }
    let badControlChars = 0;
    for (let i = 0; i < sample.length; i++) {
      const code = sample.charCodeAt(i);
      if (code === 0xfffd || (code < 32 && code !== 9 && code !== 10 && code !== 13)) {
        badControlChars++;
      }
    }
    if (badControlChars / sample.length > 0.05) {
      return { ok: false, error: `Uploaded .${ext} file appears to contain unreadable binary data.` };
    }

    return { ok: true };
  }

  return { ok: false, error: `Unsupported upload type.` };
}

/**
 * Client-side pre-upload check (metadata + full binary header inspection).
 */
export async function validateSelectedFileClient(
  file: File
): Promise<ClientUploadValidationResult> {
  const metaCheck = validateUploadMetadata(file.name, file.type, file.size);
  if (!metaCheck.ok || !metaCheck.ext) {
    return { ok: false, error: metaCheck.error || 'Unsupported upload type.' };
  }

  try {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const sigCheck = validateUploadBufferSignature(buffer, metaCheck.ext);
    if (!sigCheck.ok) {
      return { ok: false, error: sigCheck.error || 'Invalid file signature.' };
    }
    return { ok: true, ext: metaCheck.ext };
  } catch {
    return { ok: false, error: 'Failed to inspect selected file.' };
  }
}

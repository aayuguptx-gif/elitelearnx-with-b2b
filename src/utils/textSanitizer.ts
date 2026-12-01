/**
 * Global Unicode & Binary Control-Character Sanitizer (Issue #5)
 *
 * Prevents PostgreSQL `22P05` ("unsupported Unicode escape sequence") and JSONB
 * crashes caused by binary artifacts emitted by PDF/DOCX/PPTX parsers or raw
 * request payloads (null bytes, illegal C0/C1 control chars, BOM/non-characters,
 * and unpaired UTF-16 surrogates), while distinguishing actual null bytes
 * (`\x00`) from literal text such as `\u0000`.
 */

// C0 controls except \t (0x09), \n (0x0A), \r (0x0D); DEL (0x7F); C1 controls (0x80-0x9F)
// Unicode BOM (U+FEFF), BMP non-characters (U+FDD0-U+FDEF, U+FFFE, U+FFFF)
const ILLEGAL_CONTROL_AND_NONCHAR_REGEX =
  /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFDD0-\uFDEF\uFEFF\uFFFE\uFFFF]/g;

// Supplementary-plane & general Unicode non-characters (U+nFFFE, U+nFFFF, U+FDD0..U+FDEF)
const UNICODE_NONCHARACTER_REGEX = /\p{Noncharacter_Code_Point}/gu;

// Preserves valid surrogate pairs (emojis, mathematical symbols) while stripping lone surrogates
const SURROGATE_SANITIZER_REGEX = /([\uD800-\uDBFF][\uDC00-\uDFFF])|[\uD800-\uDFFF]/g;

const DANGEROUS_PROTO_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export interface SanitizeDeepOptions {
  /** Object property names to skip (e.g. huge raw base64 upload blobs). */
  skipKeys?: ReadonlySet<string>;
  /** Optional depth cap override (iterative traversal handles arbitrary depth safely). */
  maxDepth?: number;
}

/**
 * Strips actual null bytes (`\x00`), illegal C0/C1 control chars,
 * BOM/Unicode non-characters, and unpaired UTF-16 surrogates from any string.
 * Literal backslash-escaped text (e.g. `\\u0000`), valid surrogate pairs (emojis,
 * supplementary math symbols), multilingual scripts, and whitespace (`\t`, `\n`, `\r`)
 * are preserved intact.
 */
export function sanitizeUnicodeText(input: string): string {
  if (!input) return input;
  return input
    .replace(ILLEGAL_CONTROL_AND_NONCHAR_REGEX, "")
    .replace(SURROGATE_SANITIZER_REGEX, (_match, validPair?: string) => validPair || "")
    .replace(UNICODE_NONCHARACTER_REGEX, "");
}

/**
 * Normalizes document text extracted from PDF, DOCX, PPTX, XLSX, HTML, or OCR.
 * Applies `sanitizeUnicodeText`, drops U+FFFD replacement diamonds emitted by
 * corrupt font tables, normalizes CRLF/CR newlines to LF, and collapses huge blank gaps.
 */
export function sanitizeExtractedText(input: string): string {
  if (!input) return "";
  return sanitizeUnicodeText(input)
    .replace(/\uFFFD/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (!val || typeof val !== "object") return false;
  if (val instanceof Date || val instanceof RegExp || Buffer.isBuffer(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

/**
 * Iteratively sanitizes all string fields within arrays and plain objects without
 * dropping deep sanitization or overflowing the call stack, while guarding against
 * circular references and prototype pollution keys (`__proto__`, `constructor`, `prototype`).
 */
export function sanitizeDeep<T>(
  val: T,
  options: SanitizeDeepOptions = {},
  _depth = 0
): T {
  if (typeof val === "string") {
    return sanitizeUnicodeText(val) as unknown as T;
  }
  if (!val || typeof val !== "object") {
    return val;
  }
  if (!Array.isArray(val) && !isPlainObject(val)) {
    return val;
  }

  const rootTarget: any = Array.isArray(val) ? [] : {};
  const seen = new WeakMap<object, any>();
  seen.set(val as unknown as object, rootTarget);

  const stack: Array<{ src: any; dst: any }> = [{ src: val, dst: rootTarget }];

  while (stack.length > 0) {
    const { src, dst } = stack.pop()!;

    if (Array.isArray(src)) {
      for (let i = 0; i < src.length; i++) {
        const item = src[i];
        if (typeof item === "string") {
          dst[i] = sanitizeUnicodeText(item);
        } else if (item && typeof item === "object" && (Array.isArray(item) || isPlainObject(item))) {
          if (seen.has(item)) {
            dst[i] = seen.get(item);
          } else {
            const child = Array.isArray(item) ? [] : {};
            seen.set(item, child);
            dst[i] = child;
            stack.push({ src: item, dst: child });
          }
        } else {
          dst[i] = item;
        }
      }
      continue;
    }

    for (const key of Object.keys(src)) {
      if (DANGEROUS_PROTO_KEYS.has(key)) {
        continue;
      }
      const raw = src[key];
      if (options.skipKeys?.has(key) && typeof raw === "string") {
        dst[key] = raw;
        continue;
      }
      if (typeof raw === "string") {
        dst[key] = sanitizeUnicodeText(raw);
      } else if (raw && typeof raw === "object" && (Array.isArray(raw) || isPlainObject(raw))) {
        if (seen.has(raw)) {
          dst[key] = seen.get(raw);
        } else {
          const child = Array.isArray(raw) ? [] : {};
          seen.set(raw, child);
          dst[key] = child;
          stack.push({ src: raw, dst: child });
        }
      } else {
        dst[key] = raw;
      }
    }
  }

  return rootTarget as T;
}

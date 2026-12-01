import { renderMathInText, hasMathSyntax } from './mathRenderer';

/**
 * Normalizes AI-generated note text by fixing malformed LaTeX macros like \hl-yellow,
 * nested \text{...}, spaced math delimiters, and preparing equations for KaTeX rendering.
 */
export function normalizeNotesContent(content: string): string {
  if (!content || typeof content !== 'string') return content || '';

  let processed = content;

  // 1. Fix malformed highlight macros: \text{\hl-yellow}{VALUE} or \hl-yellow{VALUE} -> highlighted mark
  processed = processed.replace(/\\text\{\s*\\hl-yellow\s*\}\{([^}]+)\}/g, '<mark style="background-color: #fef08a; color: #1e1b4b; padding: 2px 6px; border-radius: 4px; font-weight: bold;">$1</mark>');
  processed = processed.replace(/\\hl-yellow\{([^}]+)\}/g, '<mark style="background-color: #fef08a; color: #1e1b4b; padding: 2px 6px; border-radius: 4px; font-weight: bold;">$1</mark>');
  processed = processed.replace(/\\hl-yellow\s+([^\s,;.]+)/g, '<mark style="background-color: #fef08a; color: #1e1b4b; padding: 2px 6px; border-radius: 4px; font-weight: bold;">$1</mark>');

  // 2. Fix nested \text{...} like \text{600\text{ units}} -> 600 units
  processed = processed.replace(/\\text\{([^}]*)\\text\{([^}]*)\}([^}]*)\}/g, '$1$2$3');

  // 3. Fix trailing space before closing dollar sign ($Q_s = ... = $ 400 -> $Q_s = ... =$ 400)
  processed = processed.replace(/\$([^\$\n]+?)\s+\$/g, '$$$1$$');

  // 4. Ensure non-delimited subscripts with braces like Q_{sM} or Q_{sA} inside markdown are wrapped in $...$
  // so markdown parsers do not mistake them for emphasis
  processed = processed.replace(/(?:^|[^\$])\b([A-Za-z]+)_\{([a-zA-Z0-9\+\-]+)\}(?:[^\$]|$)/g, (match) => {
    // If already inside $, leave it
    if (match.startsWith('$') || match.endsWith('$')) return match;
    return match.replace(/\b([A-Za-z]+)_\{([a-zA-Z0-9\+\-]+)\}/, '$$$1_{$2}$$');
  });

  return processed;
}

export { renderMathInText, hasMathSyntax };

import React from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

/**
 * Checks if a candidate string looks like math syntax or an equation.
 */
export function isLikelyMath(code: string): boolean {
  if (!code || typeof code !== 'string') return false;
  const trimmed = code.trim();
  if (!trimmed) return false;

  // Pure digits or currency like $100, $50.00
  if (/^\d+(?:,\d+)*(?:\.\d+)?$/.test(trimmed)) return false;

  // Has LaTeX control sequences like \frac, \times, \sum, \mathbf, \sqrt, \alpha, \pm, \uparrow, \downarrow
  if (/\\[a-zA-Z]+/.test(trimmed)) return true;

  // Has math subscript, superscript, equals, or braces
  if (/[=_^\{\}]/.test(trimmed)) return true;

  // Has math operators with variable identifiers
  if (/[\+\-\*\/><≥≤≠≈]/.test(trimmed) && !/[a-zA-Z]{5,}\s+[a-zA-Z]{5,}/.test(trimmed)) return true;

  // Short variable / symbol expressions like x, y, TU_n, MU, Q^*, P_1, Q_{sM}
  if (/^[a-zA-Z0-9\*\+\-\/.,_~^]{1,30}$/.test(trimmed)) return true;

  return false;
}

/**
 * Checks if a string contains any mathematical syntax, variables, or expressions.
 */
export function hasMathSyntax(str: string): boolean {
  if (!str || typeof str !== 'string') return false;
  // 1. Delimiters
  if (str.includes('$') || str.includes('\\(') || str.includes('\\[') || str.includes('$$')) return true;
  // 2. LaTeX control commands (\frac, \sum, etc.)
  if (/\\[a-zA-Z]+/.test(str)) return true;
  // 3. Subscripts or superscripts
  if (/_[a-zA-Z0-9\{]|\^[0-9\*\{]/.test(str)) return true;
  // 4. Standalone equations like Q = 10 + 2P or Q_s = 200 + 20P
  if (/^[A-Za-z](?:_[a-zA-Z0-9\{\}]+)?\s*=\s*[-+0-9A-Za-z\s\(\)\/\*\.,_^{}\\]+$/.test(str.trim())) return true;
  return false;
}

function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Transforms any string containing LaTeX math (delimiters or raw equations)
 * into high-performance KaTeX pre-rendered HTML spans.
 * Escapes all non-math HTML to prevent XSS when rendered via dangerouslySetInnerHTML.
 */
export function renderMathInText(text: string): string {
  if (!text || typeof text !== 'string') return text || '';

  const trimmed = text.trim();

  // 1. Check if the entire string is a standalone formula without $ signs
  // (e.g. Quiz Option "Q_{sM} = 10 + 2P" or "TU_n = MU_1 + MU_2")
  if (!text.includes('$') && !text.includes('\\(') && !text.includes('\\[')) {
    const isEntirelyMath = (
      /^[A-Za-z](?:_[a-zA-Z0-9\{\}]+)?\s*=\s*[-+0-9A-Za-z\s\(\)\/\*\.,_^{}\\]+$/.test(trimmed) ||
      /^(?:\\frac|\\sum|\\sqrt|[A-Za-z]_\{|[A-Za-z]\^[0-9\*\{])/.test(trimmed) ||
      /^[A-Za-z]_[a-zA-Z0-9\{\}]+$/.test(trimmed)
    );

    if (isEntirelyMath) {
      try {
        return katex.renderToString(trimmed, { displayMode: false, throwOnError: false, strict: false });
      } catch {
        // Fallback to escaped text
      }
    }
  }

  const mathTokens: string[] = [];
  const stashMath = (html: string): string => {
    const idx = mathTokens.length;
    mathTokens.push(html);
    return `\u0000MATH_${idx}\u0000`;
  };

  let res = text;

  // 2. Display block math $$...$$
  res = res.replace(/\$\$([\s\S]+?)\$\$/g, (match, formula) => {
    try {
      return stashMath(katex.renderToString(formula.trim(), { displayMode: true, throwOnError: false, strict: false }));
    } catch {
      return match;
    }
  });

  // 3. Display block math \[...\]
  res = res.replace(/\\\[([\s\S]+?)\\\]/g, (match, formula) => {
    try {
      return stashMath(katex.renderToString(formula.trim(), { displayMode: true, throwOnError: false, strict: false }));
    } catch {
      return match;
    }
  });

  // 4. Inline math $...$ (robustly handles spaces before closing $, like "$Q_s = ... = $")
  res = res.replace(/(^|[^\\])\$([^\$]+?)\$/g, (match, prefix, formula) => {
    const cleanFormula = formula.trim();
    if (!isLikelyMath(cleanFormula)) return match;
    try {
      return prefix + stashMath(katex.renderToString(cleanFormula, { displayMode: false, throwOnError: false, strict: false }));
    } catch {
      return match;
    }
  });

  // 5. Inline math \(...\)
  res = res.replace(/\\\(([\s\S]+?)\\\)/g, (match, formula) => {
    try {
      return stashMath(katex.renderToString(formula.trim(), { displayMode: false, throwOnError: false, strict: false }));
    } catch {
      return match;
    }
  });

  // 6. Bare LaTeX subscripts like Q_{sM}, Q_{sA}, TU_{n-1} outside of $...$
  res = res.replace(/(?:^|[^\\])\b([A-Za-z]+)_\{([a-zA-Z0-9\+\-]+)\}/g, (match, base, sub) => {
    try {
      return stashMath(katex.renderToString(`${base}_{${sub}}`, { displayMode: false, throwOnError: false, strict: false }));
    } catch {
      return match;
    }
  });

  // 7. Bare common economics / science subscripts outside $...$
  // Q_s, Q_d, TU_n, MU_n, TC_n, TR_n, MC_n, MR_n, P_0, P_1, P_2
  res = res.replace(/\b(Q|P|TU|MU|TC|TR|MR|MC)_(s|d|n|m|x|y|A|B|1|2|0)\b/g, (match, base, sub) => {
    try {
      return stashMath(katex.renderToString(`${base}_{${sub}}`, { displayMode: false, throwOnError: false, strict: false }));
    } catch {
      return match;
    }
  });

  // 8. Bare superscript star like P^* or Q^*
  res = res.replace(/\b(P|Q|p|q)\^\*/g, (match, base) => {
    try {
      return stashMath(katex.renderToString(`${base}^*`, { displayMode: false, throwOnError: false, strict: false }));
    } catch {
      return match;
    }
  });

  res = escapeHtmlText(res);
  return res.replace(/\u0000MATH_(\d+)\u0000/g, (_m, idx) => mathTokens[Number(idx)] ?? '');
}

export interface MathTextProps {
  text?: string;
  className?: string;
  as?: React.ElementType;
}

/**
 * Universal React component for rendering text with embedded or raw mathematical formulas.
 * Falls back to plain text if no math syntax is present.
 */
export const MathText: React.FC<MathTextProps> = ({
  text,
  className = '',
  as: Component = 'span'
}) => {
  if (text === undefined || text === null) return null;

  const str = String(text);
  if (!hasMathSyntax(str)) {
    return <Component className={className}>{str}</Component>;
  }

  const renderedHtml = renderMathInText(str);

  return (
    <Component
      className={`inline-block math-rendered ${className}`}
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
    />
  );
};

/**
 * Helper to transform ReactMarkdown children so mathematical expressions
 * are rendered via KaTeX instead of raw text.
 */
export function renderChildrenWithMath(children: React.ReactNode): React.ReactNode {
  return React.Children.map(children, (child, idx) => {
    if (typeof child !== 'string') return child;
    if (!hasMathSyntax(child)) return child;

    const rendered = renderMathInText(child);
    return (
      <span
        key={idx}
        className="math-rendered-node"
        dangerouslySetInnerHTML={{ __html: rendered }}
      />
    );
  });
}

export default MathText;

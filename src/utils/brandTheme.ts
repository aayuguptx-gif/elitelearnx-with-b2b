import React from 'react';

/**
 * Modern White-Label Dynamic Branding Engine
 * 
 * Rules:
 * - Base design system uses clean White (#ffffff, zinc-50..200) and Black (#000000, #09090b, zinc-800..950).
 * - NO hardcoded purple colors.
 * - Dynamic theme is driven purely by TWO user-defined colors:
 *   1. Primary Color (buttons, links, active states, key accents)
 *   2. Secondary Color (sub-actions, dual gradients, complementary badges)
 */

export interface BrandColorPreset {
  name: string;
  primary: string;
  secondary: string;
  description: string;
}

export const BRAND_COLOR_PRESETS: BrandColorPreset[] = [
  {
    name: 'Ocean Tech (Blue + Cyan)',
    primary: '#2563EB',
    secondary: '#06B6D4',
    description: 'Crisp, authoritative tech & edtech blue'
  },
  {
    name: 'Emerald Academy (Green + Teal)',
    primary: '#059669',
    secondary: '#0D9488',
    description: 'Fresh, growth-focused institutional theme'
  },
  {
    name: 'Electric Crimson (Ruby + Amber)',
    primary: '#E11D48',
    secondary: '#F59E0B',
    description: 'High energy, bold competitive exam vibe'
  },
  {
    name: 'Cobalt Pro (Royal Blue + Indigo)',
    primary: '#1D4ED8',
    secondary: '#4F46E5',
    description: 'Corporate academy & university standard'
  },
  {
    name: 'Sunset Horizon (Orange + Rose)',
    primary: '#EA580C',
    secondary: '#F43F5E',
    description: 'Modern, creative & engaging coaching look'
  },
  {
    name: 'Nordic Teal (Teal + Sky)',
    primary: '#0F766E',
    secondary: '#0284C7',
    description: 'Calm, scientific & medical batch focus'
  },
  {
    name: 'Modern Slate (Charcoal + Blue)',
    primary: '#27272A',
    secondary: '#3B82F6',
    description: 'Minimalist monochrome with electric blue spark'
  },
  {
    name: 'Amber Gold (Obsidian + Gold)',
    primary: '#D97706',
    secondary: '#B45309',
    description: 'Premium executive & elite academy certification'
  }
];

export const DEFAULT_BRAND_PRIMARY = '#2563EB';
export const DEFAULT_BRAND_SECONDARY = '#06B6D4';

/**
 * Validate and format a hex color string
 */
export function sanitizeHexColor(color?: string, fallback: string = DEFAULT_BRAND_PRIMARY): string {
  if (!color || typeof color !== 'string') return fallback;
  const trimmed = color.trim();
  if (/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

/**
 * Convert Hex to RGB values
 */
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map(c => c + c).join('')
    : clean;
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

/**
 * Convert Hex to RGBA string with custom opacity
 */
export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(sanitizeHexColor(hex));
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/**
 * WCAG 2.1 sRGB Relative Luminance (0 = black, 1 = white)
 */
export function getRelativeLuminance(hexColor: string): number {
  const { r, g, b } = hexToRgb(sanitizeHexColor(hexColor));
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * WCAG 2.1 Contrast Ratio between two hex colors (1 to 21)
 */
export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

/**
 * Adjusts a custom institute accent/primary hex color so that text/icons using it
 * meet WCAG AA (>= 4.5:1) contrast on either light (#FFFFFF) or dark (#1E1E1E) surfaces.
 */
export function ensureAccessibleAccentColor(
  hexColor: string,
  surfaceMode: 'light' | 'dark',
  minRatio = 4.6
): string {
  const baseHex = sanitizeHexColor(hexColor);
  const surfaceHex = surfaceMode === 'dark' ? '#1E1E1E' : '#FFFFFF';
  if (getContrastRatio(baseHex, surfaceHex) >= minRatio) {
    return baseHex;
  }

  const { r, g, b } = hexToRgb(baseHex);
  const target = surfaceMode === 'dark' ? { r: 247, g: 242, b: 233 } : { r: 17, g: 24, b: 39 };

  // Binary search blend factor t in [0, 1] toward light/dark target
  let low = 0;
  let high = 1;
  let best = baseHex;
  for (let i = 0; i < 16; i++) {
    const mid = (low + high) / 2;
    const candidate = rgbToHex(
      r + (target.r - r) * mid,
      g + (target.g - g) * mid,
      b + (target.b - b) * mid
    );
    if (getContrastRatio(candidate, surfaceHex) >= minRatio) {
      best = candidate;
      high = mid;
    } else {
      low = mid;
    }
  }
  return best;
}

/**
 * Determine if text on this color should be light or dark for high contrast
 */
export function getContrastTextColor(hexColor: string): '#FFFFFF' | '#09090B' {
  const clean = sanitizeHexColor(hexColor);
  return getContrastRatio(clean, '#FFFFFF') >= getContrastRatio(clean, '#09090B')
    ? '#FFFFFF'
    : '#09090B';
}

/**
 * Complete Theme Object Generator
 */
export interface DynamicBrandTheme {
  primary: string;
  secondary: string;
  primaryContrastText: '#FFFFFF' | '#09090B';
  secondaryContrastText: '#FFFFFF' | '#09090B';
  primaryRgb: string;
  secondaryRgb: string;
  cssVariables: Record<string, string>;
  cssVars: Record<string, string>;
  // Pre-calculated styling helpers
  primaryBtn: React.CSSProperties;
  secondaryBtn: React.CSSProperties;
  outlineBtn: React.CSSProperties;
  activeNav: React.CSSProperties;
  badge: React.CSSProperties;
  secondaryBadge: React.CSSProperties;
  accentBorder: React.CSSProperties;
  highlightText: React.CSSProperties;
  gradientBg: React.CSSProperties;
  cardHighlight: React.CSSProperties;
  softCard: React.CSSProperties;
}

export function getDynamicBrandTheme(
  inputPrimary?: string,
  inputSecondary?: string
): DynamicBrandTheme {
  const primary = sanitizeHexColor(inputPrimary, DEFAULT_BRAND_PRIMARY);
  const secondary = sanitizeHexColor(inputSecondary, DEFAULT_BRAND_SECONDARY);

  const pRgb = hexToRgb(primary);
  const sRgb = hexToRgb(secondary);
  const pContrast = getContrastTextColor(primary);
  const sContrast = getContrastTextColor(secondary);
  const primaryTextLight = ensureAccessibleAccentColor(primary, 'light');
  const primaryTextDark = ensureAccessibleAccentColor(primary, 'dark');

  const primaryRgbStr = `${pRgb.r}, ${pRgb.g}, ${pRgb.b}`;
  const secondaryRgbStr = `${sRgb.r}, ${sRgb.g}, ${sRgb.b}`;

  const cssVariables: Record<string, string> = {
    '--brand-primary': primary,
    '--brand-secondary': secondary,
    '--brand-primary-text-light': primaryTextLight,
    '--brand-primary-text-dark': primaryTextDark,
    '--brand-primary-rgb': primaryRgbStr,
    '--brand-secondary-rgb': secondaryRgbStr,
    '--brand-primary-contrast': pContrast,
    '--brand-secondary-contrast': sContrast,
    '--brand-primary-05': hexToRgba(primary, 0.05),
    '--brand-primary-10': hexToRgba(primary, 0.10),
    '--brand-primary-15': hexToRgba(primary, 0.15),
    '--brand-primary-20': hexToRgba(primary, 0.20),
    '--brand-primary-30': hexToRgba(primary, 0.30),
    '--brand-primary-50': hexToRgba(primary, 0.50),
    '--brand-secondary-10': hexToRgba(secondary, 0.10),
    '--brand-secondary-20': hexToRgba(secondary, 0.20),
    '--brand-secondary-30': hexToRgba(secondary, 0.30),
  };

  return {
    primary,
    secondary,
    primaryContrastText: pContrast,
    secondaryContrastText: sContrast,
    primaryRgb: primaryRgbStr,
    secondaryRgb: secondaryRgbStr,
    cssVariables,
    cssVars: cssVariables,
    primaryBtn: {
      backgroundColor: primary,
      color: pContrast,
      boxShadow: `0 4px 14px ${hexToRgba(primary, 0.35)}`
    },
    secondaryBtn: {
      backgroundColor: secondary,
      color: sContrast,
      boxShadow: `0 4px 14px ${hexToRgba(secondary, 0.3)}`
    },
    outlineBtn: {
      backgroundColor: 'transparent',
      color: primary,
      borderColor: hexToRgba(primary, 0.45)
    },
    activeNav: {
      backgroundColor: hexToRgba(primary, 0.15),
      color: primary,
      borderColor: hexToRgba(primary, 0.35)
    },
    badge: {
      backgroundColor: hexToRgba(primary, 0.12),
      color: primary,
      borderColor: hexToRgba(primary, 0.25)
    },
    secondaryBadge: {
      backgroundColor: hexToRgba(secondary, 0.12),
      color: secondary,
      borderColor: hexToRgba(secondary, 0.25)
    },
    accentBorder: {
      borderColor: primary
    },
    highlightText: {
      color: primary
    },
    gradientBg: {
      background: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`
    },
    cardHighlight: {
      borderColor: hexToRgba(primary, 0.4),
      boxShadow: `0 0 20px ${hexToRgba(primary, 0.1)}`
    },
    softCard: {
      backgroundColor: hexToRgba(primary, 0.04),
      borderColor: hexToRgba(primary, 0.15)
    }
  };
}

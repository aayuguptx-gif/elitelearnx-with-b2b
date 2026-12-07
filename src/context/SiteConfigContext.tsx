import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { CmsContent } from '../types';
import { hexToRgba, sanitizeHexColor } from '../utils/brandTheme';

export const DEFAULT_CMS_CONTENT: CmsContent = {
  siteName: 'EliteLearnX',
  siteNamePrimary: 'Elite',
  siteNameAccent: 'LearnX',
  siteTagline: 'Minimal AI-First Learning Ecosystem',
  siteSlogan: 'Turn YouTube Videos & Documents Into Study Material',
  logoType: 'icon_text',
  logoUrl: '',
  fullLogoUrl: '',
  faviconUrl: '',
  brandPrimaryColor: '#7C4DEF',
  brandSecondaryColor: '#6337D6',
  siteTitle: 'EliteLearnX — AI Notes, Quizzes, Flashcards & Coaching Institute OS',
  metaDescription: 'Turn any YouTube video, PDF, or audio lecture into exam-ready study notes, handwritten replicas, interactive quizzes, flashcards, and mind maps — plus a full B2B Coaching Institute OS.',
  metaKeywords: 'AI notes, study notes generator, YouTube to notes, flashcards, mind map, handwritten notes, coaching institute software, EliteLearnX',
  ogTitle: 'EliteLearnX — AI Notes, Quizzes & Coaching Institute OS',
  ogDescription: 'Turn any YouTube lecture, PDF or audio into exam-ready notes, handwritten replicas, quizzes, flashcards & mind maps in seconds.',
  ogImageUrl: 'https://www.elitelearnx.com/og-preview.png',
  heroTitle: 'What do you want to learn?',
  heroSubtitle: 'Paste a topic, text, YouTube link, or upload your study documents...',
  inputPlaceholder: 'Paste your topic, text, YouTube link...',
  generateButtonText: 'Generate',
  footerCopyrightText: 'Minimal AI-First Learning Ecosystem',
  authWelcomeTitle: 'Welcome Back',
  authWelcomeSubtitle: 'Sign in to access your saved notes',
  authCreateTitle: 'Create Account',
  authCreateSubtitle: 'Get free study credits and sync across devices',
  featuresText: 'AI Subtitle extractor, smart gel-pen highlighter styles, fully configurable subscription pathways, code checks, and PDF exports.',
  aboutText: 'EliteLearnX AI Notes is a state-of-the-art technological hub helping students and visual learners around the world absorb study material 5x faster.',
  contactEmail: 'support@elitelearnx.com',
  contactAddress: 'Bangalore, Silicon Valley Annex, India',
  termsText: 'Welcome to EliteLearnX AI Notes. By accessing our services, you accept our standard service clauses...',
  privacyText: 'We take privacy and information isolation seriously. Your extracted transcribing materials are isolated to your own profile...',
  refundText: 'We offer a flexible refund policy. Contact support within 7 days if the output doesn\'t match your studying expectations.',
  heroMascotImageUrl: '/assets/aistudio/WhatsApp_Image_2026-10-24_at_18.04.31_c6b188ca.png',
  generatingMascotImageUrl: '/assets/aistudio/Whimsical_Purple_Learning_Assistant-2_0c2647fd.png',
  notesMascotImageUrl: '/assets/aistudio/WhatsApp_Image_2026-10-24_at_18.04.32_45a24ceb.png',
  handwrittenMascotImageUrl: '/assets/aistudio/Screenshot_2026-10-25_at_2.56.36_PM-removebg-preview_7ec5375a.png',
  quizMascotImageUrl: '/assets/aistudio/WhatsApp_Image_2026-10-24_at_18.04.32__1__7f4ab5ff.png',
  flashcardsMascotImageUrl: '/assets/aistudio/Screenshot_2026-10-24_at_10.00.15_PM_30b48528.png',
  mindmapMascotImageUrl: '/assets/aistudio/Screenshot_2026-10-24_at_9.59.52_PM_16bbf87a.png',
  learningPathMascotImageUrl: '/assets/aistudio/Screenshot_2026-10-24_at_10.16.23_PM_ae6261f0.png'
};

const STORAGE_KEY = 'elite_site_cms_cache';

interface SiteConfigContextType {
  cms: CmsContent;
  updateCms: (next: Partial<CmsContent>) => void;
  refreshSiteConfig: () => Promise<void>;
}

const SiteConfigContext = createContext<SiteConfigContextType>({
  cms: DEFAULT_CMS_CONTENT,
  updateCms: () => {},
  refreshSiteConfig: async () => {}
});

function buildDefaultSvgFavicon(primary: string, secondary: string): string {
  const p = encodeURIComponent(primary);
  const s = encodeURIComponent(secondary);
  return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0%25' y1='0%25' x2='100%25' y2='100%25'%3E%3Cstop offset='0%25' stop-color='${p}'/%3E%3Cstop offset='100%25' stop-color='${s}'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='32' height='32' rx='8' fill='url(%23g)'/%3E%3Cpath d='M16 6l2.4 6.6L25 15l-6.6 2.4L16 24l-2.4-6.6L7 15l6.6-2.4L16 6z' fill='%23ffffff'/%3E%3Ccircle cx='23' cy='9' r='1.5' fill='%23F4EBFF'/%3E%3C/svg%3E`;
}

function setOrUpdateMetaTag(selector: string, attrName: 'name' | 'property', attrValue: string, content: string) {
  if (!content) return;
  let el = document.querySelector(selector) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function updateFaviconInDom(faviconUrl?: string, primaryColor = '#7C4DEF', secondaryColor = '#6337D6') {
  if (typeof document === 'undefined') return;

  const primary = sanitizeHexColor(primaryColor, '#7C4DEF');
  const secondary = sanitizeHexColor(secondaryColor, '#6337D6');
  const rawHref = faviconUrl?.trim();
  const faviconHref = rawHref || buildDefaultSvgFavicon(primary, secondary);

  // Remove all existing icon links so Safari/WebKit redraws the tab icon immediately
  const existing = document.querySelectorAll(
    "link[rel*='icon'], link[rel='shortcut icon'], link[rel='apple-touch-icon']"
  );
  existing.forEach((el) => el.remove());

  let iconType = '';
  if (faviconHref.startsWith('data:image/svg') || faviconHref.includes('.svg')) {
    iconType = 'image/svg+xml';
  } else if (faviconHref.startsWith('data:image/png') || faviconHref.includes('.png')) {
    iconType = 'image/png';
  } else if (faviconHref.startsWith('data:image/x-icon') || faviconHref.includes('.ico')) {
    iconType = 'image/x-icon';
  } else if (faviconHref.startsWith('data:image/jpeg') || faviconHref.includes('.jpg') || faviconHref.includes('.jpeg')) {
    iconType = 'image/jpeg';
  } else if (faviconHref.startsWith('data:image/webp') || faviconHref.includes('.webp')) {
    iconType = 'image/webp';
  }

  // Cache bust if HTTP/HTTPS URL
  const finalHref = (faviconHref.startsWith('http') && !faviconHref.includes('?'))
    ? `${faviconHref}?v=${Date.now()}`
    : faviconHref;

  // 1. Rel icon
  const link = document.createElement('link');
  link.rel = 'icon';
  if (iconType) link.type = iconType;
  link.href = finalHref;
  document.head.appendChild(link);

  // 2. Rel shortcut icon (Safari / WebKit desktop compatibility)
  const shortcutLink = document.createElement('link');
  shortcutLink.rel = 'shortcut icon';
  if (iconType) shortcutLink.type = iconType;
  shortcutLink.href = finalHref;
  document.head.appendChild(shortcutLink);

  // 3. Apple touch icon (Safari iOS & macOS tabs)
  const appleLink = document.createElement('link');
  appleLink.rel = 'apple-touch-icon';
  appleLink.href = finalHref;
  document.head.appendChild(appleLink);
}

export const SiteConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cms, setCms] = useState<CmsContent>(() => {
    try {
      const cached = localStorage.getItem(STORAGE_KEY);
      if (cached) {
        return { ...DEFAULT_CMS_CONTENT, ...JSON.parse(cached) };
      }
    } catch {}
    return DEFAULT_CMS_CONTENT;
  });

  const applyCmsToDom = useCallback((config: CmsContent) => {
    if (typeof document === 'undefined') return;

    const primary = sanitizeHexColor(config.brandPrimaryColor, '#7C4DEF');
    const secondary = sanitizeHexColor(config.brandSecondaryColor, '#6337D6');

    // 1. Update CSS Variables on :root & Dynamic Style Tag for brand color utilities
    let styleEl = document.getElementById('elite-dynamic-site-branding') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'elite-dynamic-site-branding';
      document.head.appendChild(styleEl);
    }

    styleEl.textContent = `
      :root, html:not(.dark) {
        --brand-violet: ${primary} !important;
        --deep-violet: ${secondary} !important;
        --soft-lavender: ${hexToRgba(primary, 0.14)} !important;
        --soft-lavender-text: ${primary} !important;
      }
      html.dark, [data-theme="dark"] {
        --brand-violet: ${primary} !important;
        --deep-violet: ${secondary} !important;
        --soft-lavender: ${hexToRgba(primary, 0.28)} !important;
        --soft-lavender-text: #F7F2E9 !important;
      }
      .border-\\[\\#7C4DEF\\] {
        border-color: ${primary} !important;
      }
      .border-\\[\\#7C4DEF\\]\\/30,
      .border-\\[\\#7C4DEF\\]\\/20,
      .border-\\[\\#7C4DEF\\]\\/40 {
        border-color: ${hexToRgba(primary, 0.3)} !important;
      }
      .focus-within\\:border-\\[\\#7C4DEF\\]:focus-within,
      .focus\\:border-\\[\\#7C4DEF\\]:focus,
      .hover\\:border-\\[\\#7C4DEF\\]:hover {
        border-color: ${primary} !important;
      }
      .bg-\\[\\#7C4DEF\\]\\/35,
      .bg-\\[\\#7C4DEF\\]\\/20 {
        background-color: ${hexToRgba(primary, 0.28)} !important;
      }
      .hover\\:text-\\[\\#7C4DEF\\]:hover {
        color: ${primary} !important;
      }
      .fill-\\[\\#7C4DEF\\]\\/20 {
        fill: ${hexToRgba(primary, 0.2)} !important;
      }
    `;

    // 2. Favicon update - Fully cross-browser (Safari, Chrome, Firefox)
    updateFaviconInDom(config.faviconUrl, primary, secondary);

    // 3. Meta Tags & Theme Color
    setOrUpdateMetaTag('meta[name="theme-color"]', 'name', 'theme-color', primary);
    if (config.metaDescription) {
      setOrUpdateMetaTag('meta[name="description"]', 'name', 'description', config.metaDescription);
    }
    if (config.metaKeywords) {
      setOrUpdateMetaTag('meta[name="keywords"]', 'name', 'keywords', config.metaKeywords);
    }
    if (config.ogTitle || config.siteTitle) {
      setOrUpdateMetaTag('meta[property="og:title"]', 'property', 'og:title', config.ogTitle || config.siteTitle || '');
      setOrUpdateMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', config.ogTitle || config.siteTitle || '');
    }
    if (config.ogDescription || config.metaDescription) {
      setOrUpdateMetaTag('meta[property="og:description"]', 'property', 'og:description', config.ogDescription || config.metaDescription || '');
      setOrUpdateMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', config.ogDescription || config.metaDescription || '');
    }
    if (config.ogImageUrl) {
      const normalizedOgImage =
        config.ogImageUrl.startsWith('/') && typeof window !== 'undefined' && window.location?.origin
          ? `${window.location.origin}${config.ogImageUrl}`
          : config.ogImageUrl;
      setOrUpdateMetaTag('meta[property="og:image"]', 'property', 'og:image', normalizedOgImage);
      setOrUpdateMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', normalizedOgImage);
    }
  }, []);

  useEffect(() => {
    applyCmsToDom(cms);
  }, [cms, applyCmsToDom]);

  const updateCms = useCallback((next: Partial<CmsContent>) => {
    setCms(prev => {
      const merged = { ...DEFAULT_CMS_CONTENT, ...prev, ...next };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      } catch {}
      return merged;
    });
  }, []);

  const refreshSiteConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/site-config');
      if (res.ok) {
        const data = await res.json();
        if (data?.cms) {
          updateCms(data.cms);
        }
      }
    } catch (err) {
      console.warn('[SiteConfig] Could not fetch /api/site-config:', err);
    }
  }, [updateCms]);

  useEffect(() => {
    refreshSiteConfig();

    const handleCustomUpdate = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail) {
        updateCms(detail);
      } else {
        refreshSiteConfig();
      }
    };
    window.addEventListener('elite:cms-updated', handleCustomUpdate);
    return () => window.removeEventListener('elite:cms-updated', handleCustomUpdate);
  }, [refreshSiteConfig, updateCms]);

  return (
    <SiteConfigContext.Provider value={{ cms, updateCms, refreshSiteConfig }}>
      {children}
    </SiteConfigContext.Provider>
  );
};

export const useSiteConfig = () => useContext(SiteConfigContext);

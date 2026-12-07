import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import type { WorkspaceTab } from './components/workspace/EliteWorkspace';

const EliteHomeView = lazy(() => import('./components/EliteHomeView'));
const GenerationScreen = lazy(() => import('./components/GenerationScreen'));
const WeakTopicsModal = lazy(() => import('./components/workspace/WeakTopicsModal'));
const AccountModal = lazy(() => import('./components/AccountModal'));
const CreditsPlanModal = lazy(() => import('./components/CreditsPlanModal'));
const GamificationModal = lazy(() => import('./components/GamificationModal'));
const OnboardingFlow = lazy(() => import('./components/OnboardingFlow'));
const NotFoundView = lazy(() => import('./components/NotFoundView'));
const EliteWorkspace = lazy(() => import('./components/workspace/EliteWorkspace'));
const HistoryView = lazy(() => import('./components/HistoryView'));
const SharedNotePage = lazy(() => import('./components/SharedNotePage'));
const AdminPanelView = lazy(() => import('./components/AdminPanelView'));
const FolderOrganizerView = lazy(() => import('./components/FolderOrganizerView'));
const MasterQuizView = lazy(() => import('./components/masterquiz/MasterQuizView'));
const InstitutePortalView = lazy(() => import('./components/institute/InstitutePortalView'));
const StaticPages = lazy(() => import('./components/StaticPages'));

type StaticPageKey = 'about' | 'contact' | 'terms' | 'privacy' | 'refund';

function resolveStaticPageFromPath(pathname: string): StaticPageKey | null {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  switch (normalized) {
    case '/privacy':
    case '/privacy-policy':
      return 'privacy';
    case '/terms':
    case '/terms-of-service':
    case '/terms-and-conditions':
      return 'terms';
    case '/refund':
    case '/refund-policy':
      return 'refund';
    case '/about':
    case '/about-us':
      return 'about';
    case '/contact':
    case '/contact-us':
      return 'contact';
    default:
      return null;
  }
}

const RouteSuspenseFallback = () => (
  <div className="min-h-screen bg-[#FCF8F5] flex items-center justify-center p-6">
    <div className="flex items-center gap-2.5 text-xs font-medium text-[#625F58]">
      <div className="w-4 h-4 rounded-full border-2 border-[#E5DACE] border-t-[#7C4DEF] animate-spin" />
      <span>Loading view...</span>
    </div>
  </div>
);
import { User, Note, Plan, CmsContent } from './types';
import { useSiteConfig } from './context/SiteConfigContext';
import { Sparkles, Mail, Lock, User as UserIcon, Eye, EyeOff, Check, X, ArrowLeft, Loader2, CheckCircle2, AlertCircle, GraduationCap, Building2, LogOut } from 'lucide-react';
import { supabase } from './lib/supabase';
import { clearAllUserStorage, clearAuthStorage } from './utils/clientStorage';
import { triggerSupabaseDataSync } from './utils/supabaseSync';
import { getDisplayTitle, isUrlOrLink } from './utils/titleFormatter';
import { classifyError } from './utils/errorMapper';
import { exitBrowserFullscreen, isBrowserFullscreen } from './utils/fullscreenManager';
import { isB2bInstituteNote } from './utils/b2bUtils';
import { validateStrongPassword, STRONG_PASSWORD_HINT } from './utils/validation';
import { setClientSentryUser } from './utils/sentryClient';

function extractMasterQuizRoomCode(): string | null {
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const fromSearch = searchParams.get('room') || searchParams.get('join') || searchParams.get('roomCode') || searchParams.get('code');
    if (fromSearch) return fromSearch.trim().toUpperCase();

    if (window.location.hash) {
      const hashStr = window.location.hash.replace(/^#\/?/, '');
      const hashParams = new URLSearchParams(hashStr.includes('?') ? hashStr.split('?')[1] : hashStr);
      const fromHash = hashParams.get('room') || hashParams.get('join') || hashParams.get('roomCode');
      if (fromHash) return fromHash.trim().toUpperCase();
    }

    const path = window.location.pathname;
    const pathMatch = path.match(/^\/(?:master-quiz|quiz)(?:\/room)?\/([A-Za-z0-9_-]+)/i);
    if (pathMatch && pathMatch[1] && pathMatch[1].toLowerCase() !== 'join') {
      return pathMatch[1].trim().toUpperCase();
    }

    const stored = sessionStorage.getItem('pending_master_quiz_room') || sessionStorage.getItem('active_master_quiz_room');
    if (stored) return stored.trim().toUpperCase();
  } catch (e) {
    console.warn("Failed to extract room code:", e);
  }
  return null;
}

export default function App() {
  const { cms } = useSiteConfig();
  const brandName = cms.siteName || 'EliteLearnX';
  const [activePage, setActivePage] = useState<'home' | 'generating' | 'workspace' | 'auth' | 'history' | 'shared-note' | 'admin' | 'onboarding' | 'folders' | 'master-quiz' | 'institute' | 'static' | '404'>('home');
  const [staticPageKey, setStaticPageKey] = useState<StaticPageKey>('privacy');
  const [initialRoomCode, setInitialRoomCode] = useState<string | undefined>(undefined);
  const [instituteMember, setInstituteMember] = useState<any | null>(null);
  const [instituteBranding, setInstituteBranding] = useState<any>(() => {
    try {
      const stored = localStorage.getItem('elite_institute_branding');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });
  const [workspaceInitialTab, setWorkspaceInitialTab] = useState<WorkspaceTab>('notes');
  const [user, setUser] = useState<User | null>(null);
  const userRef = useRef<User | null>(user);
  useEffect(() => {
    userRef.current = user;
    setClientSentryUser(
      user ? { id: user.id, role: user.roleType || user.role } : null
    );
  }, [user]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const defaultTitle = cms.siteTitle || `${brandName} — AI Notes, Quizzes, Flashcards & Coaching Institute OS`;
    if (activePage !== 'static') {
      document.title = defaultTitle;
      return;
    }
    const titleMap: Record<StaticPageKey, string> = {
      privacy: `Privacy Policy — ${brandName}`,
      terms: `Terms & Conditions — ${brandName}`,
      refund: `Refund & Cancellation Policy — ${brandName}`,
      about: `About Us — ${brandName}`,
      contact: `Contact & Support — ${brandName}`,
    };
    document.title = titleMap[staticPageKey] || defaultTitle;
  }, [activePage, staticPageKey, brandName, cms.siteTitle]);
  const [loading, setLoading] = useState(false);
  const [activeNote, setActiveNote] = useState<Note | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalTab, setAccountModalTab] = useState<'profile' | 'security'>('profile');
  const [creditsModalOpen, setCreditsModalOpen] = useState(false);
  const [gamificationModalOpen, setGamificationModalOpen] = useState(false);

  const handleOpenAccount = (tab: 'profile' | 'security' | 'credits' = 'profile') => {
    if (tab === 'credits') {
      setCreditsModalOpen(true);
      return;
    }
    setAccountModalTab(tab);
    setAccountModalOpen(true);
  };

  const handleOpenCredits = () => {
    setCreditsModalOpen(true);
  };

  // Generation screen states
  const [generationProgress, setGenerationProgress] = useState(0);
  const [generationTopic, setGenerationTopic] = useState('');
  const [generationStepText, setGenerationStepText] = useState('Uploading content');
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [lastGenerationContent, setLastGenerationContent] = useState<any | null>(null);

  // Secondary Modals
  const [weakTopicsModalOpen, setWeakTopicsModalOpen] = useState(false);

  // Route slugs
  const [shareSlug, setShareSlug] = useState<string>('');

  // Authentication states
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [isAlreadyLoggedIn, setIsAlreadyLoggedIn] = useState(false);
  const [authMsg, setAuthMsg] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [forgotEmailSent, setForgotEmailSent] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resetSuccess, setResetSuccess] = useState(false);

  // Dynamic SEO Page Title Manager
  useEffect(() => {
    const defaultTitle = cms.siteTitle || `${brandName} | ${cms.siteSlogan || 'AI Notes & Study Workspace'}`;
    switch (activePage) {
      case 'home':
        document.title = defaultTitle;
        break;
      case 'workspace':
        document.title = activeNote?.title 
          ? `${activeNote.title} - Study Notes | ${brandName}` 
          : `Study Workspace | ${brandName}`;
        break;
      case 'history':
        document.title = `Notes History | ${brandName}`;
        break;
      case 'folders':
        document.title = `Subject Folders & Library | ${brandName}`;
        break;
      case 'master-quiz':
        document.title = `Master Quiz Arena | ${brandName}`;
        break;
      case 'institute':
        document.title = `Institute Portal | ${brandName}`;
        break;
      case 'admin':
        document.title = `Super Admin Command Tower | ${brandName}`;
        break;
      case 'onboarding':
        document.title = `Welcome Onboarding | ${brandName}`;
        break;
      case 'auth':
        document.title = `Sign In & Authentication | ${brandName}`;
        break;
      case 'generating':
        document.title = `Generating Study Material... | ${brandName}`;
        break;
      case 'shared-note':
        document.title = `Shared Note | ${brandName}`;
        break;
      case '404':
        document.title = `404 - Page Not Found | ${brandName}`;
        break;
      default:
        document.title = defaultTitle;
    }
  }, [activePage, activeNote?.title, brandName, cms.siteTitle, cms.siteSlogan]);

  // Recovery link listener & route detector
  useEffect(() => {
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setAuthMode('reset');
        setAuthError('');
        setAuthMsg('Password recovery session verified. Please enter your new password.');
      } else if (event === 'TOKEN_REFRESHED' && session?.access_token) {
        const currentTok = localStorage.getItem('token') || '';
        if (!currentTok || currentTok.split('.').length === 3) {
          localStorage.setItem('token', session.access_token);
          if (session.expires_at) {
            localStorage.setItem('token_expires_at', String(session.expires_at * 1000));
          }
        }
      } else if (event === 'SIGNED_OUT') {
        const currentTok = localStorage.getItem('token') || '';
        if (currentTok && currentTok.split('.').length === 3) {
          handleLogout('Your session has ended. Please sign in again.');
        }
      }
    });

    const onSessionExpired = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      handleLogout(detail?.message || 'Your session has expired. Please log in again.');
    };

    const maybeProactiveRefresh = () => {
      const tok = localStorage.getItem('token');
      const rt = localStorage.getItem('refresh_token');
      const expRaw = Number(localStorage.getItem('token_expires_at') || 0);
      if (!tok || !rt) return;
      if (expRaw > 0 && expRaw - Date.now() <= 15 * 60 * 1000) {
        (window as any).__eliteRefreshSession?.();
      }
    };

    const touchSessionHeartbeat = () => {
      const tok = localStorage.getItem('token');
      if (tok && !document.hidden) {
        fetch('/api/auth/current', {
          headers: { Authorization: `Bearer ${tok}` }
        }).catch(() => {});
      }
    };

    const refreshInterval = setInterval(maybeProactiveRefresh, 5 * 60 * 1000);
    const heartbeatInterval = setInterval(touchSessionHeartbeat, 3 * 60 * 1000);
    const onVisibilityChange = () => {
      if (!document.hidden) {
        maybeProactiveRefresh();
        touchSessionHeartbeat();
      }
    };
    window.addEventListener('elite:session-expired', onSessionExpired);
    document.addEventListener('visibilitychange', onVisibilityChange);

    const hash = window.location.hash;
    const search = window.location.search;
    const path = window.location.pathname;

    if (hash.includes('type=recovery') || search.includes('type=recovery') || path === '/reset-password') {
      setAuthMode('reset');
      setAuthError('');
    }

    return () => {
      authListener?.subscription?.unsubscribe();
      window.removeEventListener('elite:session-expired', onSessionExpired);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearInterval(refreshInterval);
      clearInterval(heartbeatInterval);
    };
  }, []);

  // Strict B2B Isolation Guard: prevent any institute user (especially institute_admin) from ever being on B2C home
  useEffect(() => {
    if (activePage === 'home') {
      const isInstituteUser = Boolean(
        (user?.roleType && ['institute_admin', 'teacher', 'institute_student'].includes(user.roleType)) ||
        (user?.instituteRole && ['institute_admin', 'teacher', 'institute_student'].includes(user.instituteRole)) ||
        user?.isInstituteMember ||
        ['institute_admin', 'teacher', 'institute_student'].includes((user as any)?.role) ||
        (user && user.affiliation && user.affiliation !== 'B2C') ||
        instituteMember ||
        localStorage.getItem('elite_portal_mode') === 'b2b'
      );
      if (isInstituteUser) {
        localStorage.setItem('elite_portal_mode', 'b2b');
        window.history.replaceState({}, '', '/institute');
        setActivePage('institute');
      }
    }
  }, [activePage, user, instituteMember]);

  // Initialize session & handle routes
  useEffect(() => {
    const path = window.location.pathname;

    // Listen to browser Back/Forward history navigation
    const handlePopState = () => {
      const p = window.location.pathname;
      const staticTarget = resolveStaticPageFromPath(p);
      if (staticTarget) {
        setStaticPageKey(staticTarget);
        setActivePage('static');
        return;
      }
      if (p === '/institute' || p.startsWith('/institute/')) {
        setActivePage('institute');
      } else if (p === '/admin') {
        setActivePage(userRef.current?.role === 'admin' ? 'admin' : (userRef.current ? 'home' : 'auth'));
      } else if (p.startsWith('/shared-note/')) {
        const match = p.match(/^\/shared-note\/([^\/]+)/);
        if (match) {
          setShareSlug(match[1]);
          setActivePage('shared-note');
        }
      } else if (p === '/master-quiz' || p.startsWith('/master-quiz/')) {
        setActivePage('master-quiz');
      } else if (p === '/history') {
        setActivePage(userRef.current ? 'history' : 'auth');
      } else if (p === '/folders') {
        setActivePage(userRef.current ? 'folders' : 'auth');
      } else if (p === '/workspace') {
        setActivePage(userRef.current ? 'home' : 'auth');
      } else {
        const isB2b = Boolean(
          instituteMember ||
          (userRef.current?.roleType && ['institute_admin', 'teacher', 'institute_student'].includes(userRef.current.roleType)) ||
          (userRef.current?.instituteRole && ['institute_admin', 'teacher', 'institute_student'].includes(userRef.current.instituteRole)) ||
          userRef.current?.isInstituteMember ||
          (userRef.current?.affiliation && userRef.current.affiliation !== 'B2C') ||
          (localStorage.getItem('elite_portal_mode') === 'b2b' && userRef.current?.affiliation !== 'B2C')
        );
        if (isB2b) {
          setActivePage('institute');
        } else {
          setActivePage(userRef.current ? 'home' : 'auth');
        }
      }
    };

    // Check super admin tower route: /admin or /admin-panel
    if (path === '/admin' || path === '/admin-panel' || path === '/admin/dashboard') {
      console.log(`[ADMIN PANEL NAVIGATION]\ntarget=admin`);
      initSession('admin');
      return;
    }

    // Check Institute Mode route: /institute or stored B2B session
    if (path === '/institute' || path.startsWith('/institute/') || (path === '/' && localStorage.getItem('elite_portal_mode') === 'b2b')) {
      initSession('institute');
      return;
    }

    // Check if viewing a shared note route
    const shareMatch = path.match(/^\/shared-note\/([^\/]+)/);
    if (shareMatch) {
      setShareSlug(shareMatch[1]);
      setActivePage('shared-note');
      setLoading(false);
      return;
    }

    if (path === '/reset-password') {
      setAuthMode('reset');
      setActivePage('auth');
      setLoading(false);
      return;
    }

    if (path === '/login') {
      setAuthMode('login');
      setActivePage('auth');
      setLoading(false);
      return;
    }

    if (path === '/register') {
      setAuthMode('register');
      setActivePage('auth');
      setLoading(false);
      return;
    }

    const initialStaticPage = resolveStaticPageFromPath(path);
    if (initialStaticPage) {
      setStaticPageKey(initialStaticPage);
      setActivePage('static');
      setLoading(false);
      window.addEventListener('popstate', handlePopState);
      return () => {
        window.removeEventListener('popstate', handlePopState);
      };
    }

    if (path === '/404') {
      setActivePage('404');
      setLoading(false);
      return;
    }

    // Check for unknown route -> Render 404 Page
    const knownExactPaths = ['/', '', '/admin', '/admin-panel', '/admin/dashboard', '/institute', '/reset-password', '/login', '/register', '/master-quiz', '/history', '/folders', '/privacy', '/terms', '/refund', '/about', '/contact', '/404'];
    const isKnownPath = knownExactPaths.includes(path) || 
      path.startsWith('/institute') || 
      path.startsWith('/shared-note/') || 
      path.startsWith('/master-quiz') ||
      path.startsWith('/quiz');
    if (!isKnownPath) {
      setActivePage('404');
      setLoading(false);
      return;
    }

    // Check if opening via Master Quiz room invitation link or path
    const pendingRoom = extractMasterQuizRoomCode();
    if (pendingRoom) {
      try {
        sessionStorage.setItem('pending_master_quiz_room', pendingRoom);
      } catch (_) {}
      setInitialRoomCode(pendingRoom);
    }

    initSession();

    window.addEventListener('popstate', handlePopState);

    const handleStorageSync = (e: StorageEvent) => {
      if (e.key !== 'token' && e.key !== null) return;
      if (!e.newValue) {
        try {
          localStorage.removeItem('refresh_token');
          localStorage.removeItem('token_expires_at');
          localStorage.removeItem('elite_portal_mode');
          localStorage.removeItem('elite_institute_branding');
          sessionStorage.removeItem('pending_master_quiz_room');
        } catch (_) {}
        setUser(null);
        setActiveNote(null);
        setInstituteMember(null);
        setInstituteBranding(null);
        setActivePage('auth');
      } else if (e.oldValue !== e.newValue) {
        setActiveNote(null);
        setInstituteMember(null);
        setInstituteBranding(null);
        initSession();
      }
    };
    window.addEventListener('storage', handleStorageSync);

    // Trigger background data sync with Supabase only when authenticated
    const token = localStorage.getItem('token');
    if (token) {
      triggerSupabaseDataSync().catch(err => console.warn("[EliteLearnX] Sync warning:", err));
    }

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, []);

  // Initialize Session: check existing token and require authentication
  const initSession = async (targetPage?: 'home' | 'admin' | 'master-quiz' | 'institute') => {
    if (!userRef.current) {
      setLoading(true);
    }

    try {
      const token = localStorage.getItem('token');
      const pendingRoom = extractMasterQuizRoomCode();
      if (pendingRoom) {
        try { sessionStorage.setItem('pending_master_quiz_room', pendingRoom); } catch (_) {}
        setInitialRoomCode(pendingRoom);
      }

      if (token) {
        const response = await fetch('/api/auth/current', {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (response.ok) {
          const data = await response.json();
          setUser(data.user);
          if (data.instituteMember) {
            setInstituteMember(data.instituteMember);
          }
          if (data.instituteBranding) {
            setInstituteBranding(data.instituteBranding);
            try {
              localStorage.setItem('elite_institute_branding', JSON.stringify(data.instituteBranding));
            } catch (_) {}
          }

          const isB2bUser = Boolean(
            data.instituteMember ||
            (data.user?.roleType && ['institute_admin', 'teacher', 'institute_student'].includes(data.user.roleType)) ||
            (data.user?.instituteRole && ['institute_admin', 'teacher', 'institute_student'].includes(data.user.instituteRole)) ||
            data.user?.isInstituteMember ||
            (data.user?.affiliation && data.user.affiliation !== 'B2C') ||
            (localStorage.getItem('elite_portal_mode') === 'b2b' && data.user?.affiliation !== 'B2C') ||
            targetPage === 'institute' ||
            window.location.pathname.startsWith('/institute')
          );

          if (isB2bUser) {
            localStorage.setItem('elite_portal_mode', 'b2b');
            window.history.replaceState({}, '', '/institute');
            setActivePage(prev => (prev === 'workspace' && activeNote ? 'workspace' : 'institute'));
          } else if (targetPage === 'admin') {
            setActivePage(data.user?.role === 'admin' ? 'admin' : 'home');
          } else if (pendingRoom || window.location.pathname.startsWith('/master-quiz') || targetPage === 'master-quiz') {
            // Master Quiz route or room invitation link detected!
            setInitialRoomCode(pendingRoom || undefined);
            setActivePage('master-quiz');
          } else if (data.user?.onboardingCompleted === false) {
            setActivePage('onboarding');
          } else {
            setActivePage(prev => (prev === 'workspace' ? 'workspace' : 'home'));
          }
          setLoading(false);
          return;
        }
      }

      if (targetPage === 'institute' || localStorage.getItem('elite_portal_mode') === 'b2b') {
        localStorage.setItem('elite_portal_mode', 'b2b');
        setActivePage('institute');
        setLoading(false);
        return;
      }

      // If no valid session exists, clear token and show proper login flow
      clearAuthStorage();
      setUser(null);
      setActivePage('auth');
      setAuthMode('login');
    } catch (e) {
      console.error("Session init failed:", e);
      clearAuthStorage();
      setUser(null);
      setActivePage('auth');
      setAuthMode('login');
    } finally {
      setLoading(false);
    }
  };

  // Handle Note Generation Pipeline:
  // INPUT -> PROCESSING -> REVISION NOTES -> OPEN LEARNING WORKSPACE
  const handleStartGeneration = async (content: {
    topicOrText: string;
    youtubeUrl?: string;
    extractedText?: string;
    sourceType?: string;
    title?: string;
    language?: string;
    notesMode?: 'FAST_HTML' | 'PREMIUM_AI';
    customLanguageText?: string;
  }) => {
    const title = content.title || content.topicOrText.slice(0, 60);
    const selectedLang = content.language || 'English';
    const selectedMode = content.notesMode || 'PREMIUM_AI';

    setLastGenerationContent(content);
    setGenerationError(null);
    setGenerationTopic(title);
    setGenerationProgress(15);
    setGenerationStepText('Uploading content');
    setActivePage('generating');

    // Smooth incremental progress stages
    const stepTimer1 = setTimeout(() => {
      setGenerationProgress(35);
      setGenerationStepText('Reading and parsing content');
    }, 600);

    const stepTimer2 = setTimeout(() => {
      setGenerationProgress(55);
      setGenerationStepText('Analyzing core concepts and definitions');
    }, 1300);

    const stepTimer3 = setTimeout(() => {
      setGenerationProgress(75);
      setGenerationStepText('Structuring formulas and key takeaways');
    }, 2000);

    const stepTimer4 = setTimeout(() => {
      setGenerationProgress(90);
      setGenerationStepText('Synthesizing study notes');
    }, 2700);

    try {
      const token = localStorage.getItem('token') || '';
      const candidateUrl = content.youtubeUrl || (content as any).url || content.topicOrText || '';
      const isYoutube = Boolean(
        content.youtubeUrl ||
        content.sourceType === 'youtube' ||
        /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|live\/|shorts\/))/i.test(candidateUrl)
      );
      const resolvedYoutubeUrl = isYoutube ? (content.youtubeUrl || (content as any).url || content.topicOrText || '') : '';
      const isFile = content.sourceType === 'file';

      let resolvedDisplayTitle = content.title && !isUrlOrLink(content.title) 
        ? content.title 
        : (isFile ? title : '');

      let rawExtractedText = isYoutube ? undefined : (content.extractedText || content.topicOrText || content.title);

      // If rawExtractedText is just a URL string, clear it!
      if (rawExtractedText && isUrlOrLink(rawExtractedText)) {
        rawExtractedText = undefined;
      }

      // Check if this source is a web link or URL input that requires extracted text
      const isWebOrLink = !isYoutube && (content.sourceType === 'web_link' || content.sourceType === 'web' || isUrlOrLink((content as any).webUrl) || isUrlOrLink((content as any).url) || isUrlOrLink(content.title) || isUrlOrLink(content.topicOrText));
      if (!isYoutube && isWebOrLink && content.sourceType !== 'topic') {
        if (!rawExtractedText || rawExtractedText.length < 50 || isUrlOrLink(rawExtractedText)) {
          setGenerationStepText('Reading and parsing article content');
          const webUrlToFetch = (content as any).webUrl || (content as any).url || content.topicOrText || content.title || '';
          try {
            const { extractTextFromWeb } = await import('./utils/sourceExtractor');
            const webRes = await extractTextFromWeb(webUrlToFetch, token);
            rawExtractedText = webRes.text;
            if (webRes.title && !isUrlOrLink(webRes.title)) {
              resolvedDisplayTitle = webRes.title;
              setGenerationTopic(webRes.title);
            }
          } catch (webErr: any) {
            throw new Error(webErr.message || "We couldn't extract enough readable article text from this URL. Please extract the webpage content or paste the article text directly.");
          }
        }
      }

      const idempotencyKey = (typeof crypto !== 'undefined' && crypto.randomUUID) 
        ? crypto.randomUUID() 
        : `idemp_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      const requestBody: any = {
        idempotencyKey,
        clientRequestId: idempotencyKey,
        youtubeUrl: resolvedYoutubeUrl,
        videoTitle: resolvedDisplayTitle || '',
        language: selectedLang,
        notesMode: selectedMode,
        customLanguageText: content.customLanguageText,
        extractedText: rawExtractedText,
        studySource: content.sourceType || (isYoutube ? 'youtube' : (isWebOrLink ? 'web' : 'topic')),
        source_type: content.sourceType || (isYoutube ? 'youtube' : (isWebOrLink ? 'web' : 'topic')),
        source_name: resolvedDisplayTitle || ''
      };

      const response = await fetch('/api/notes/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'X-Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify(requestBody)
      });

      const responseText = await response.text();
      let data: any = {};
      try {
        data = JSON.parse(responseText);
      } catch (parseErr) {
        if (!response.ok) {
          throw new Error(`Server error (HTTP ${response.status}): ${response.statusText || 'Unable to synthesize notes.'}`);
        }
        throw new Error('Invalid server response format. Please try again.');
      }

      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      clearTimeout(stepTimer3);
      clearTimeout(stepTimer4);

      let finalNote = data?.note;

      // Handle async queue response (HTTP 202 / jobId) cleanly without timing out
      if (response.ok && !finalNote && data?.jobId) {
        if (typeof data.progress === 'number') setGenerationProgress(Math.max(15, data.progress));
        if (data.statusText) setGenerationStepText(data.statusText);

        for (let pollAttempt = 0; pollAttempt < 90; pollAttempt++) {
          await new Promise((r) => setTimeout(r, 2000));
          const latestToken = localStorage.getItem('token') || token;
          const jobRes = await fetch(`/api/notes/jobs/${encodeURIComponent(data.jobId)}`, {
            headers: { 'Authorization': `Bearer ${latestToken}` }
          });
          const jobData = await jobRes.json().catch(() => ({}));
          if (!jobRes.ok) {
            throw new Error(jobData?.error || 'Queued generation failed. Please try again.');
          }
          if (typeof jobData.progress === 'number') {
            setGenerationProgress(Math.max(20, Math.min(99, jobData.progress)));
          }
          if (jobData.statusText) {
            setGenerationStepText(jobData.statusText);
          }
          if (jobData.status === 'Failed') {
            throw new Error(jobData.error || 'Generation failed.');
          }
          if (jobData.note) {
            finalNote = jobData.note;
            break;
          }
        }
        if (!finalNote) {
          throw new Error('Generation is taking longer than expected. Please check your History tab shortly.');
        }
      }

      if (response.ok && finalNote) {
        setGenerationProgress(100);
        setGenerationStepText('Preparing your learning workspace');

        const resolvedNote: Note = {
          ...finalNote,
          title: getDisplayTitle(finalNote)
        };

        setActiveNote(resolvedNote);
        setWorkspaceInitialTab('notes');
        setActivePage('workspace');
      } else {
        const errorMsg = data?.error || data?.message || response.statusText || 'Unable to synthesize notes. Please try again.';
        throw new Error(errorMsg);
      }
    } catch (err: any) {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      clearTimeout(stepTimer3);
      clearTimeout(stepTimer4);
      console.error("Note generation error:", err);
      const displayMsg = err.message && err.message !== 'Something went wrong. Please try again.' 
        ? err.message 
        : classifyError(err).error;
      setGenerationError(displayMsg);
    }
  };

  // Open workspace from a clicked Recent item
  const handleSelectRecentNote = (note: Note) => {
    setActiveNote({
      ...note,
      title: getDisplayTitle(note)
    });
    setWorkspaceInitialTab('notes');
    setActivePage('workspace');
  };

  // Open workspace directly from a note ID (for Weak Topics)
  const handleOpenNoteById = async (noteId: string) => {
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/notes/list', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const found = (data.notes || []).find((n: Note) => n.id === noteId);
        if (found) {
          setActiveNote({
            ...found,
            title: getDisplayTitle(found)
          });
          setWorkspaceInitialTab('notes');
          setActivePage('workspace');
        }
      }
    } catch (e) {
      console.error("Could not fetch note by id:", e);
    }
  };

  const handleOpenInstituteNoteInWorkspace = (note: Note, initialTab?: any, brandTheme?: any) => {
    setActiveNote(note);
    setWorkspaceInitialTab(initialTab || 'notes');
    if (brandTheme) {
      const scopedBranding = note.instituteId ? { ...brandTheme, instituteId: note.instituteId } : brandTheme;
      setInstituteBranding(scopedBranding);
      try {
        localStorage.setItem('elite_institute_branding', JSON.stringify(scopedBranding));
      } catch (_) {}
    }
    setActivePage('workspace');
  };

  const handleInstituteUserUpdated = (authedUser: User, token?: string, member?: any) => {
    if (token) {
      localStorage.setItem('token', token);
    }
    if (authedUser?.id && authedUser.id !== (user as any)?.id) {
      setActiveNote(null);
      try { localStorage.removeItem('elite_active_note'); } catch (_) {}
    }
    setUser(authedUser);
    if (member) {
      setInstituteMember(member);
    }
  };

  // Explicitly switch to B2C Individual Student mode
  const handleSwitchToB2c = () => {
    const isInstituteAdmin = Boolean(
      (user?.roleType && user.roleType === 'institute_admin') ||
      (user?.instituteRole && user.instituteRole === 'institute_admin') ||
      (user as any)?.role === 'institute_admin' ||
      (instituteMember && instituteMember.role === 'institute_admin')
    );
    if (isInstituteAdmin) {
      // Institute Admins are strictly bound to the Institute B2B Portal
      localStorage.setItem('elite_portal_mode', 'b2b');
      window.history.replaceState({}, '', '/institute');
      setActivePage('institute');
      return;
    }

    try {
      sessionStorage.removeItem('pending_master_quiz_room');
      sessionStorage.removeItem('active_master_quiz_room');
    } catch (_) {}
    if (isBrowserFullscreen()) {
      exitBrowserFullscreen().catch(() => {});
    }
    setInitialRoomCode(undefined);
    try {
      localStorage.removeItem('elite_portal_mode');
      localStorage.removeItem('elite_institute_branding');
      localStorage.removeItem('elite_institute_member');
      localStorage.removeItem('elite_active_note');
    } catch (_) {}
    if (isB2bInstituteNote(activeNote)) {
      setActiveNote(null);
    }
    setInstituteBranding(null);
    setInstituteMember(null);
    window.history.pushState({}, '', '/');
    setActivePage(user ? 'home' : 'auth');
  };

  // Return to clean home screen
  const handleNavigateHome = () => {
    try {
      sessionStorage.removeItem('pending_master_quiz_room');
      sessionStorage.removeItem('active_master_quiz_room');
    } catch (_) {}
    if (isBrowserFullscreen()) {
      exitBrowserFullscreen().catch(() => {});
    }
    setInitialRoomCode(undefined);

    const isB2bUser = Boolean(
      instituteMember ||
      (user?.roleType && ['institute_admin', 'teacher', 'institute_student'].includes(user.roleType)) ||
      (user?.instituteRole && ['institute_admin', 'teacher', 'institute_student'].includes(user.instituteRole)) ||
      user?.isInstituteMember ||
      ['institute_admin', 'teacher', 'institute_student'].includes((user as any)?.role) ||
      (user && user.affiliation && user.affiliation !== 'B2C')
    );

    if (isB2bUser) {
      localStorage.setItem('elite_portal_mode', 'b2b');
      window.history.pushState({}, '', '/institute');
      setActivePage('institute');
    } else {
      try {
        localStorage.removeItem('elite_portal_mode');
        localStorage.removeItem('elite_institute_branding');
        localStorage.removeItem('elite_institute_member');
      } catch (_) {}
      setInstituteBranding(null);
      setInstituteMember(null);
      window.history.pushState({}, '', '/');
      setActivePage(user ? 'home' : 'auth');
    }
  };

  const handleNavigateStatic = (target: string) => {
    const normalized = target.replace(/^\/+/, '').toLowerCase();
    const resolved = resolveStaticPageFromPath(`/${normalized}`);
    if (resolved) {
      window.history.pushState({}, '', `/${resolved}`);
      setStaticPageKey(resolved);
      setActivePage('static');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    handleNavigateHome();
  };

  const handleLogout = async (notice?: string) => {
    if (isBrowserFullscreen()) {
      exitBrowserFullscreen().catch(() => {});
    }
    const currentToken = localStorage.getItem('token');
    const currentRefreshToken = localStorage.getItem('refresh_token');
    if (currentToken || currentRefreshToken) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(currentToken ? { 'Authorization': `Bearer ${currentToken}` } : {})
        },
        body: JSON.stringify({ refreshToken: currentRefreshToken || undefined })
      }).catch(() => {});
    }
    clearAllUserStorage();
    await supabase.auth.signOut().catch(() => {});
    setActiveNote(null);
    setInstituteBranding(null);
    setUser(null);
    setInstituteMember(null);
    setInitialRoomCode(undefined);
    window.history.replaceState({}, '', '/login');
    setActivePage('auth');
    setAuthMode('login');
    setPassword('');
    setEmail('');
    setAuthError('');
    if (notice) {
      setAuthMsg(notice);
    } else {
      setAuthMsg('');
    }
  };

  // Authentication submission
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authLoading) return;
    setAuthError('');
    setAuthMsg('');
    setIsAlreadyLoggedIn(false);
    setAuthLoading(true);

    try {
      const pendingRoom = extractMasterQuizRoomCode();

      if (authMode === 'register') {
        const passCheck = validateStrongPassword(password);
        if (!passCheck.isValid) {
          setAuthError(passCheck.error || 'Password must meet security requirements.');
          setAuthLoading(false);
          return;
        }

        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password })
        });
        const data = await res.json();
        if (res.ok) {
          localStorage.setItem('token', data.token);
          if (data.refreshToken) localStorage.setItem('refresh_token', data.refreshToken);
          if (data.expiresAt) localStorage.setItem('token_expires_at', String(data.expiresAt));
          setUser(data.user);
          if (pendingRoom) {
            setInitialRoomCode(pendingRoom);
            setActivePage('master-quiz');
          } else {
            setActivePage('onboarding');
          }
        } else {
          setAuthError(data.error || 'Registration failed');
        }
      } else if (authMode === 'login') {
        const existingToken = localStorage.getItem('token');
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(existingToken ? { Authorization: `Bearer ${existingToken}` } : {})
          },
          body: JSON.stringify({ email, password })
        });
        const data = await res.json();
        if (res.ok) {
          localStorage.setItem('token', data.token);
          if (data.refreshToken) localStorage.setItem('refresh_token', data.refreshToken);
          if (data.expiresAt) localStorage.setItem('token_expires_at', String(data.expiresAt));
          setUser(data.user);
          const isB2b = Boolean(
            data.instituteMember ||
            (data.user?.roleType && ['institute_admin', 'teacher', 'institute_student'].includes(data.user.roleType)) ||
            (data.user?.instituteRole && ['institute_admin', 'teacher', 'institute_student'].includes(data.user.instituteRole)) ||
            data.user?.isInstituteMember ||
            (data.user?.affiliation && data.user.affiliation !== 'B2C') ||
            ['institute_admin', 'teacher', 'institute_student', 'student'].includes(data.user?.role) ||
            localStorage.getItem('elite_portal_mode') === 'b2b'
          );
          if (isB2b) {
            localStorage.setItem('elite_portal_mode', 'b2b');
            if (data.instituteMember) {
              setInstituteMember(data.instituteMember);
            }
            window.history.replaceState({}, '', '/institute');
            setActivePage('institute');
          } else if (pendingRoom) {
            setInitialRoomCode(pendingRoom);
            setActivePage('master-quiz');
          } else if (data.user?.onboardingCompleted === false) {
            setActivePage('onboarding');
          } else {
            setActivePage('home');
          }
        } else {
          setAuthError(data.error || 'Login failed');
          if (data.alreadyLoggedIn || data.errorCode === 'ACCOUNT_ALREADY_LOGGED_IN') {
            setIsAlreadyLoggedIn(true);
          }
        }
      } else if (authMode === 'forgot') {
        if (!email || !email.includes('@')) {
          setAuthError('Please enter a valid email address.');
          setAuthLoading(false);
          return;
        }

        const recoveryUrl = `${window.location.origin}/reset-password`;
        try {
          await supabase.auth.resetPasswordForEmail(email.toLowerCase().trim(), { redirectTo: recoveryUrl });
        } catch (sbErr) {
          console.warn("[Forgot Password] Supabase SDK warning:", sbErr);
        }

        await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email })
        }).catch(() => null);

        setForgotEmailSent(true);
        setAuthMsg('If an account exists with this email, a password reset link has been sent. Please check your inbox.');

        setResendCooldown(60);
        const timer = setInterval(() => {
          setResendCooldown((prev) => {
            if (prev <= 1) {
              clearInterval(timer);
              return 0;
            }
            return prev - 1;
          });
        }, 1000);
      } else if (authMode === 'reset') {
        if (password !== confirmPassword) {
          setAuthError('Passwords do not match.');
          setAuthLoading(false);
          return;
        }
        const passCheck = validateStrongPassword(password);
        if (!passCheck.isValid) {
          setAuthError(passCheck.error || 'Password must meet security requirements.');
          setAuthLoading(false);
          return;
        }

        const { error: sbUpdateErr } = await supabase.auth.updateUser({ password });
        if (sbUpdateErr) {
          const res = await fetch('/api/auth/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password, confirmPassword })
          });
          const data = await res.json();
          if (!res.ok) {
            setAuthError(data.error || sbUpdateErr.message || 'Failed to reset password.');
            setAuthLoading(false);
            return;
          }
        }

        setResetSuccess(true);
        setAuthMsg('Password successfully updated! You can now log in with your new password.');
      }
    } catch (err: any) {
      setAuthError(err.message || 'Authentication failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForceLogin = async () => {
    if (authLoading) return;
    setAuthLoading(true);
    setAuthError('');
    try {
      try {
        localStorage.removeItem('token');
        localStorage.removeItem('refresh_token');
        localStorage.removeItem('token_expires_at');
      } catch (_) {}
      const pendingRoom = extractMasterQuizRoomCode();
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, forceLogin: true })
      });
      const data = await res.json();
      if (res.ok) {
        setIsAlreadyLoggedIn(false);
        localStorage.setItem('token', data.token);
        if (data.refreshToken) localStorage.setItem('refresh_token', data.refreshToken);
        if (data.expiresAt) localStorage.setItem('token_expires_at', String(data.expiresAt));
        setUser(data.user);
        const isB2b = Boolean(
          data.instituteMember ||
          (data.user?.roleType && ['institute_admin', 'teacher', 'institute_student'].includes(data.user.roleType)) ||
          (data.user?.instituteRole && ['institute_admin', 'teacher', 'institute_student'].includes(data.user.instituteRole)) ||
          data.user?.isInstituteMember ||
          (data.user?.affiliation && data.user.affiliation !== 'B2C') ||
          ['institute_admin', 'teacher', 'institute_student', 'student'].includes(data.user?.role) ||
          localStorage.getItem('elite_portal_mode') === 'b2b'
        );
        if (isB2b) {
          localStorage.setItem('elite_portal_mode', 'b2b');
          if (data.instituteMember) {
            try { localStorage.setItem('elite_institute_member', JSON.stringify(data.instituteMember)); } catch (_) {}
            setInstituteMember(data.instituteMember);
          }
          window.history.replaceState({}, '', '/institute');
          setActivePage('institute');
        } else if (pendingRoom) {
          setInitialRoomCode(pendingRoom);
          setActivePage('master-quiz');
        } else if (data.user?.onboardingCompleted === false) {
          setActivePage('onboarding');
        } else {
          setActivePage('home');
        }
      } else {
        setAuthError(data.error || 'Login failed');
        if (data.alreadyLoggedIn || data.errorCode === 'ACCOUNT_ALREADY_LOGGED_IN') {
          setIsAlreadyLoggedIn(true);
        }
      }
    } catch (e: any) {
      setAuthError(e?.message || 'Login failed');
    } finally {
      setAuthLoading(false);
    }
  };

  // Single unified mount point for Institute Portal (prevents unmount/remount flash on login)
  if (activePage === 'institute') {
    return (
      <div className="min-h-screen bg-[#FCF8F5] text-[#171613] font-sans antialiased selection:bg-[#E9DFFF]">
        <Suspense fallback={<RouteSuspenseFallback />}>
          <InstitutePortalView
            user={user || null}
            onNavigateHome={handleSwitchToB2c}
            onOpenNoteInWorkspace={handleOpenInstituteNoteInWorkspace}
            onOpenGamification={() => setGamificationModalOpen(true)}
            onOpenWeakTopics={() => setWeakTopicsModalOpen(true)}
            onOpenHistory={() => {
              window.history.pushState({}, '', '/history');
              setActivePage('history');
            }}
            onUserUpdated={handleInstituteUserUpdated}
          />
        </Suspense>
        {user && (
          <>
            {gamificationModalOpen && (
              <Suspense fallback={null}>
                <GamificationModal
                  isOpen={gamificationModalOpen}
                  onClose={() => setGamificationModalOpen(false)}
                  user={user}
                  onUpdateUser={(updated) => setUser(updated)}
                />
              </Suspense>
            )}
            {weakTopicsModalOpen && (
              <Suspense fallback={null}>
                <WeakTopicsModal
                  isOpen={weakTopicsModalOpen}
                  onClose={() => setWeakTopicsModalOpen(false)}
                  user={user}
                  onNavigateToNote={handleOpenNoteById}
                  onUpdateUser={(updated) => setUser(updated)}
                />
              </Suspense>
            )}
          </>
        )}
      </div>
    );
  }

  // Public legal & static info pages (accessible logged-out & logged-in for PhonePe, Meta & Google reviewers)
  if (activePage === 'static') {
    const navItems: Array<{ key: StaticPageKey; label: string }> = [
      { key: 'privacy', label: 'Privacy Policy' },
      { key: 'terms', label: 'Terms' },
      { key: 'refund', label: 'Refund Policy' },
      { key: 'about', label: 'About' },
      { key: 'contact', label: 'Contact' },
    ];
    return (
      <div className="min-h-screen bg-[#FCF8F5] dark:bg-[#121110] text-[#171613] dark:text-[#F3F1EC] font-sans antialiased selection:bg-[#E9DFFF] flex flex-col">
        <header className="sticky top-0 z-20 border-b border-[#E5DACE] dark:border-[#2A2926] bg-[#FCF8F5]/90 dark:bg-[#121110]/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (!user && localStorage.getItem('token')) {
                    window.history.pushState({}, '', '/');
                    initSession();
                    return;
                  }
                  handleNavigateHome();
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1E1D1A] px-3 py-1.5 text-xs font-bold text-[#171613] dark:text-white hover:border-[#7C4DEF] hover:text-[#7C4DEF] transition-colors cursor-pointer shadow-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-[#7C4DEF]" />
                <span>Back to {brandName}</span>
              </button>
            </div>

            <nav className="flex flex-wrap items-center gap-1.5 text-xs">
              {navItems.map((item) => {
                const isActive = staticPageKey === item.key;
                return (
                  <a
                    key={item.key}
                    href={`/${item.key}`}
                    onClick={(e) => {
                      e.preventDefault();
                      handleNavigateStatic(item.key);
                    }}
                    className={
                      isActive
                        ? 'rounded-lg bg-[#7C4DEF] px-3 py-1.5 font-bold text-white shadow-xs'
                        : 'rounded-lg px-3 py-1.5 font-semibold text-[#625F58] dark:text-[#A19D95] hover:bg-[#FFFFFF] dark:hover:bg-[#1E1D1A] hover:text-[#171613] dark:hover:text-white transition-colors'
                    }
                  >
                    {item.label}
                  </a>
                );
              })}
            </nav>
          </div>
        </header>

        <main className="flex-1">
          <Suspense fallback={<RouteSuspenseFallback />}>
            <StaticPages page={staticPageKey} cms={cms} onNavigate={handleNavigateStatic} />
          </Suspense>
        </main>

        <footer className="border-t border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF]/60 dark:bg-[#181714] py-6 px-4 sm:px-6">
          <div className="mx-auto flex max-w-4xl flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#625F58] dark:text-[#A19D95]">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#171613] dark:text-white">{brandName}</span>
              <span>&middot;</span>
              <span>&copy; {new Date().getFullYear()} All rights reserved.</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {navItems.map((item) => (
                <a
                  key={`footer-${item.key}`}
                  href={`/${item.key}`}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavigateStatic(item.key);
                  }}
                  className={
                    staticPageKey === item.key
                      ? 'font-bold text-[#7C4DEF]'
                      : 'hover:text-[#171613] dark:hover:text-white hover:underline transition-colors'
                  }
                >
                  {item.label}
                </a>
              ))}
            </div>
          </div>
        </footer>
      </div>
    );
  }

  // If unauthenticated, allow public shared-note route, otherwise render Auth
  if (!user) {
    if (activePage === 'shared-note' && shareSlug) {
      return (
        <div className="min-h-screen bg-[#FCF8F5] text-[#171613] font-sans antialiased selection:bg-[#E9DFFF]">
          <Suspense fallback={<RouteSuspenseFallback />}>
            <SharedNotePage shareSlug={shareSlug} onNavigate={handleNavigateHome} />
          </Suspense>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-[#FCF8F5] text-[#171613] font-sans antialiased selection:bg-[#E9DFFF]">
        <div className="min-h-screen flex flex-col justify-center items-center px-4 py-12 animate-fade-in text-left">
          <div className="w-full max-w-sm bg-[#FFFFFF] border border-[#E5DACE] rounded-2xl p-6 sm:p-8 shadow-xs relative">

            {/* Dedicated Entry Switcher: Student vs Institute */}
            <div className="grid grid-cols-2 p-1 bg-[#F0EFEC] rounded-xl border border-[#E5DACE] mb-4">
              <button
                type="button"
                className="py-2 text-xs font-bold rounded-lg bg-[#FFFFFF] text-[#171613] shadow-xs flex items-center justify-center gap-1.5 cursor-default select-none"
              >
                <GraduationCap className="h-3.5 w-3.5 text-[#7C4DEF]" />
                <span>Student</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem('elite_portal_mode', 'b2b');
                  window.history.pushState({}, '', '/institute');
                  setActivePage('institute');
                }}
                className="py-2 text-xs font-bold rounded-lg text-[#625F58] hover:text-[#171613] hover:bg-[#FFFFFF]/60 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                title="Switch to Institute Portal"
              >
                <Building2 className="h-3.5 w-3.5 text-[#7C4DEF]" />
                <span>Institute</span>
              </button>
            </div>

            <div className="text-center mb-5">
              {cms.logoType === 'image' && (cms.fullLogoUrl || cms.logoUrl) ? (
                <img src={cms.fullLogoUrl || cms.logoUrl} alt={brandName} className="max-h-12 w-auto max-w-[200px] object-contain rounded-xl mx-auto mb-3" />
              ) : cms.logoUrl ? (
                <img src={cms.logoUrl} alt={brandName} className="h-12 w-12 object-contain rounded-2xl mx-auto mb-3" />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E9DFFF] text-[#7C4DEF] border border-[#7C4DEF]/30 mx-auto mb-3">
                  <Sparkles className="h-6 w-6 stroke-[1.8]" />
                </div>
              )}
              <h3 className="text-xl font-bold text-[#171613] tracking-tight">
                {authMode === 'login' && (cms.authWelcomeTitle || 'Welcome Back')}
                {authMode === 'register' && (cms.authCreateTitle || 'Create Account')}
                {authMode === 'forgot' && 'Reset Password'}
                {authMode === 'reset' && 'Set New Password'}
              </h3>
              <p className="text-xs text-[#625F58] mt-1">
                {authMode === 'login' && (cms.authWelcomeSubtitle || 'Sign in to access your saved notes')}
                {authMode === 'register' && (cms.authCreateSubtitle || 'Get free study credits and sync across devices')}
                {authMode === 'forgot' && 'Enter your registered email for a password recovery link'}
                {authMode === 'reset' && 'Create a new secure password for your account'}
              </p>
            </div>

            {/* FORGOT PASSWORD CONFIRMATION STATE */}
            {authMode === 'forgot' && forgotEmailSent ? (
              <div className="space-y-4 text-xs">
                <div className="p-3 bg-[#DCEDE2] border border-emerald-300 rounded-xl text-emerald-900 font-medium leading-relaxed flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block text-emerald-950 font-semibold mb-0.5">Recovery Email Dispatched</strong>
                    <span>{authMsg || 'If an account exists with this email, a password reset link has been sent.'}</span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={resendCooldown > 0 || authLoading}
                  onClick={handleAuthSubmit}
                  className="w-full rounded-xl bg-[#F0EFEC] border border-[#E5DACE] hover:bg-[#E5DACE] py-2.5 text-center font-semibold text-[#171613] transition-all cursor-pointer disabled:opacity-50"
                >
                  {resendCooldown > 0 ? `Resend email in ${resendCooldown}s` : 'Resend Reset Link'}
                </button>

                <div className="pt-2 text-center border-t border-[#E5DACE]">
                  <button
                    type="button"
                    onClick={() => { setAuthMode('login'); setForgotEmailSent(false); setAuthError(''); setAuthMsg(''); }}
                    className="text-[11px] text-[#7C4DEF] font-semibold hover:underline cursor-pointer flex items-center justify-center gap-1 mx-auto"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
                  </button>
                </div>
              </div>
            ) : authMode === 'reset' && resetSuccess ? (
              /* RESET PASSWORD SUCCESS STATE */
              <div className="space-y-4 text-xs text-center">
                <div className="p-4 bg-[#DCEDE2] border border-emerald-300 rounded-xl text-emerald-900 font-medium leading-relaxed flex flex-col items-center gap-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600" />
                  <strong className="text-emerald-950 text-sm font-bold">Password Reset Complete!</strong>
                  <span>Your password has been successfully updated. You can now log in with your new password.</span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setPassword('');
                    setConfirmPassword('');
                    setResetSuccess(false);
                    setAuthError('');
                    setAuthMsg('');
                  }}
                  className="w-full rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] py-3 text-center font-bold text-white transition-all cursor-pointer shadow-xs mt-2"
                >
                  Return to Sign In
                </button>
              </div>
            ) : (
              /* REGULAR AUTH FORMS */
              <form onSubmit={handleAuthSubmit} className="space-y-4 text-xs">
                {(authMode === 'login' || authMode === 'register' || authMode === 'forgot') && (
                  <div>
                    <label className="text-[10px] text-[#171613] uppercase font-semibold block mb-1">Email Address</label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#766C78]" />
                      <input
                        type="email"
                        placeholder="student@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full rounded-xl border border-[#E5DACE] bg-[#FFFCF7] pl-10 pr-3.5 py-2.5 text-[#171613] placeholder:text-[#766C78] focus:border-[#7C4DEF] focus:bg-[#FFFFFF] outline-none"
                        required
                      />
                    </div>
                  </div>
                )}

                {(authMode === 'login' || authMode === 'register') && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] text-[#171613] uppercase font-semibold block">Passcode</label>
                      {authMode === 'login' && (
                        <button
                          type="button"
                          onClick={() => { setAuthMode('forgot'); setAuthError(''); setAuthMsg(''); setForgotEmailSent(false); }}
                          className="text-[10px] text-[#7C4DEF] hover:underline cursor-pointer font-medium"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#766C78]" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-xl border border-[#E5DACE] bg-[#FFFCF7] pl-10 pr-10 py-2.5 text-[#171613] placeholder:text-[#766C78] focus:border-[#7C4DEF] focus:bg-[#FFFFFF] outline-none"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#766C78] hover:text-[#171613] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {authMode === 'register' && (
                      <p className="text-[10px] text-[#766C78] mt-1">
                        {STRONG_PASSWORD_HINT}
                      </p>
                    )}
                  </div>
                )}

                {authMode === 'reset' && (
                  <>
                    <div>
                      <label className="text-[10px] text-[#171613] uppercase font-semibold block mb-1">New Password</label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#766C78]" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          placeholder="Min 8 chars, 1 uppercase, 1 digit, 1 special char"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full rounded-xl border border-[#E5DACE] bg-[#FFFCF7] pl-10 pr-10 py-2.5 text-[#171613] placeholder:text-[#766C78] focus:border-[#7C4DEF] focus:bg-[#FFFFFF] outline-none"
                          minLength={8}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#766C78] hover:text-[#171613] cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      <p className="text-[10px] text-[#766C78] mt-1">
                        {STRONG_PASSWORD_HINT}
                      </p>
                    </div>

                    <div>
                      <label className="text-[10px] text-[#171613] uppercase font-semibold block mb-1">Confirm New Password</label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#766C78]" />
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          placeholder="Confirm new password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="w-full rounded-xl border border-[#E5DACE] bg-[#FFFCF7] pl-10 pr-10 py-2.5 text-[#171613] placeholder:text-[#766C78] focus:border-[#7C4DEF] focus:bg-[#FFFFFF] outline-none"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#766C78] hover:text-[#171613] cursor-pointer"
                        >
                          {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {confirmPassword.length > 0 && confirmPassword !== password && (
                        <p className="text-[10px] text-rose-600 mt-1">Passwords do not match.</p>
                      )}
                    </div>
                  </>
                )}

                {authMsg && (
                  <div className="p-2.5 bg-[#DCEDE2] border border-emerald-300 rounded-lg text-emerald-900 font-medium text-[11px] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{authMsg}</span>
                  </div>
                )}

                {authError && (
                  <div className="p-2.5 bg-[#FBE8E6] border border-rose-200 rounded-lg text-[#B42318] font-medium text-[11px] flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-[#B42318] shrink-0" />
                    <span>{authError}</span>
                  </div>
                )}

                {isAlreadyLoggedIn && (
                  <button
                    type="button"
                    onClick={handleForceLogin}
                    disabled={authLoading}
                    className="w-full mt-2 py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition disabled:opacity-60"
                  >
                    {authLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                    <span>{authLoading ? 'Logging out other device...' : 'Logout Other Device & Login Here'}</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] py-3 text-center font-bold text-white transition-all cursor-pointer shadow-xs mt-2 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {authMode === 'login' && 'Sign In'}
                    {authMode === 'register' && 'Create Free Account'}
                    {authMode === 'forgot' && 'Send Password Reset Email'}
                    {authMode === 'reset' && 'Reset Password'}
                  </span>
                </button>
              </form>
            )}

            <div className="mt-6 border-t border-[#E5DACE] pt-4 text-center">
              {authMode === 'login' && (
                <span className="text-[11px] text-[#625F58]">
                  New to {brandName}?{' '}
                  <button
                    onClick={() => { setAuthMode('register'); setAuthError(''); setAuthMsg(''); }}
                    className="text-[#7C4DEF] font-semibold hover:underline cursor-pointer"
                  >
                    Register free
                  </button>
                </span>
              )}
              {authMode === 'register' && (
                <span className="text-[11px] text-[#625F58]">
                  Already registered?{' '}
                  <button
                    onClick={() => { setAuthMode('login'); setAuthError(''); setAuthMsg(''); }}
                    className="text-[#7C4DEF] font-semibold hover:underline cursor-pointer"
                  >
                    Sign in here
                  </button>
                </span>
              )}
              {(authMode === 'forgot' || authMode === 'reset') && (
                <button
                  onClick={() => { setAuthMode('login'); setAuthError(''); setAuthMsg(''); setForgotEmailSent(false); setResetSuccess(false); }}
                  className="text-[11px] text-[#7C4DEF] font-semibold hover:underline cursor-pointer flex items-center justify-center gap-1 mx-auto"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
                </button>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-[#E5DACE] text-center">
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem('elite_portal_mode', 'b2b');
                  window.history.pushState({}, '', '/institute');
                  setActivePage('institute');
                }}
                className="text-[11px] text-[#7C4DEF] font-bold hover:underline flex items-center justify-center gap-1.5 mx-auto cursor-pointer"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>Access Institute Portal →</span>
              </button>
            </div>

          </div>

          <footer className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-[#625F58]">
            {(
              [
                { key: 'privacy', label: 'Privacy Policy' },
                { key: 'terms', label: 'Terms' },
                { key: 'refund', label: 'Refund Policy' },
                { key: 'about', label: 'About' },
                { key: 'contact', label: 'Contact' },
              ] as const
            ).map((item) => (
              <a
                key={item.key}
                href={`/${item.key}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleNavigateStatic(item.key);
                }}
                className="hover:text-[#171613] hover:underline transition-colors"
              >
                {item.label}
              </a>
            ))}
          </footer>
        </div>
      </div>
    );
  }

  const currentUser = user;

  return (
    <div className="min-h-screen bg-[#FCF8F5] text-[#171613] font-sans antialiased selection:bg-[#E9DFFF]">
      
      {/* 0. TURBO AI-INSPIRED ONBOARDING FLOW */}
      {activePage === 'onboarding' && currentUser && (
        <Suspense fallback={<RouteSuspenseFallback />}>
          <OnboardingFlow
            user={currentUser}
            onComplete={(updatedUser) => {
              setUser(updatedUser);
              setActivePage('home');
            }}
          />
        </Suspense>
      )}

      {/* 1. INITIAL HOME SCREEN (Matches Screen 1: Simple, Universal Input, Recent, NO Sidebar) */}
      {activePage === 'home' && (
        <Suspense fallback={<RouteSuspenseFallback />}>
          <EliteHomeView
            user={currentUser}
            onGenerate={handleStartGeneration}
            onSelectRecent={handleSelectRecentNote}
            onLogout={handleLogout}
            onOpenAccount={handleOpenAccount}
            onOpenCredits={handleOpenCredits}
            onOpenHistory={() => {
              window.history.pushState({}, '', '/history');
              setActivePage('history');
            }}
            onOpenFolders={() => {
              window.history.pushState({}, '', '/folders');
              setActivePage('folders');
            }}
            onOpenMasterQuiz={() => {
              window.history.pushState({}, '', '/master-quiz');
              setActivePage('master-quiz');
            }}
            onOpenGamification={() => setGamificationModalOpen(true)}
            onOpenWeakTopics={() => setWeakTopicsModalOpen(true)}
            onOpenAdmin={() => {
              console.log(`[ADMIN PANEL CLICK]\ncurrentView=${activePage}`);
              console.log(`[ADMIN PANEL NAVIGATION]\ntarget=admin`);
              console.log(`[ADMIN AUTH]\nisAdmin=${currentUser.role === 'admin'}`);
              window.history.pushState({}, '', '/admin');
              setActivePage('admin');
            }}
            onOpenInstitute={() => {
              localStorage.setItem('elite_portal_mode', 'b2b');
              window.history.pushState({}, '', '/institute');
              setActivePage('institute');
            }}

            onOpenAuth={() => {
              setAuthMode('login');
              setActivePage('auth');
            }}
          />
        </Suspense>
      )}

      {/* 2. HISTORY VIEW */}
      {activePage === 'history' && (
        <Suspense fallback={<RouteSuspenseFallback />}>
          <HistoryView
            onBack={handleNavigateHome}
            onSelectNote={handleSelectRecentNote}
            onOpenFolders={() => {
              window.history.pushState({}, '', '/folders');
              setActivePage('folders');
            }}
          />
        </Suspense>
      )}

      {/* 2.5 FOLDER ORGANIZER VIEW */}
      {activePage === 'folders' && (
        <Suspense fallback={<RouteSuspenseFallback />}>
          <FolderOrganizerView
            user={currentUser}
            onBack={handleNavigateHome}
            onSelectNote={handleSelectRecentNote}
          />
        </Suspense>
      )}

      {/* 2.8 MASTER QUIZ VIEW */}
      {activePage === 'master-quiz' && (
        <Suspense fallback={<RouteSuspenseFallback />}>
          <MasterQuizView
            user={currentUser}
            onBackToHome={handleNavigateHome}
            initialRoomCode={initialRoomCode}
          />
        </Suspense>
      )}

      {/* 3. PROCESSING / LOADING SCREEN */}
      {activePage === 'generating' && (
        <Suspense fallback={<RouteSuspenseFallback />}>
          <GenerationScreen
            topicTitle={generationTopic}
            progress={generationProgress}
            currentStepText={generationStepText}
            error={generationError}
            onNavigateHome={handleNavigateHome}
            onRetry={() => {
              if (lastGenerationContent) {
                handleStartGeneration(lastGenerationContent);
              }
            }}
            onCancel={() => {
              setGenerationError(null);
              setActivePage('home');
            }}
          />
        </Suspense>
      )}

      {/* 4. MAIN LEARNING WORKSPACE (Matches Screens 3, 4, 5, 6, 7, 8: Minimal Rail & Tools) */}
      {activePage === 'workspace' && activeNote && (() => {
        const isNoteB2b = isB2bInstituteNote(activeNote);
        const effectiveBrandTheme = isNoteB2b ? instituteBranding : undefined;

        return (
          <Suspense fallback={<RouteSuspenseFallback />}>
            <EliteWorkspace
              key={`${isNoteB2b ? 'b2b' : 'b2c'}:${activeNote.id}`}
              note={activeNote}
              user={currentUser}
              initialTab={workspaceInitialTab}
              brandTheme={effectiveBrandTheme}
              onNavigateHome={handleNavigateHome}
              onLogout={handleLogout}
              onOpenAccount={handleOpenAccount}
              onOpenCredits={handleOpenCredits}
              onOpenHistory={() => {
                window.history.pushState({}, '', '/history');
                setActivePage('history');
              }}
              onOpenGamification={() => setGamificationModalOpen(true)}
              onOpenWeakTopics={() => setWeakTopicsModalOpen(true)}
              onOpenAdmin={() => {
                console.log(`[ADMIN PANEL CLICK]\ncurrentView=${activePage}`);
                console.log(`[ADMIN PANEL NAVIGATION]\ntarget=admin`);
                console.log(`[ADMIN AUTH]\nisAdmin=${currentUser.role === 'admin'}`);
                window.history.pushState({}, '', '/admin');
                setActivePage('admin');
              }}
            />
          </Suspense>
        );
      })()}

      {/* 4. AUTHENTICATION MODAL / SCREEN */}
      {activePage === 'auth' && (
        <div className="min-h-screen bg-[#FCF8F5] flex flex-col justify-center items-center px-4 py-12 animate-fade-in text-left">
          <div className="w-full max-w-sm bg-[#FFFFFF] border border-[#E5DACE] rounded-2xl p-6 sm:p-8 shadow-xs relative">
            
            <button
              type="button"
              onClick={handleNavigateHome}
              className="absolute left-4 top-4 p-2 rounded-xl text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] border border-transparent hover:border-[#E5DACE] transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            {/* Dedicated Entry Switcher: Student vs Institute */}
            <div className="grid grid-cols-2 p-1 bg-[#F0EFEC] rounded-xl border border-[#E5DACE] mb-4 mt-8">
              <button
                type="button"
                className="py-2 text-xs font-bold rounded-lg bg-[#FFFFFF] text-[#171613] shadow-xs flex items-center justify-center gap-1.5 cursor-default select-none"
              >
                <GraduationCap className="h-3.5 w-3.5 text-[#7C4DEF]" />
                <span>Student</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem('elite_portal_mode', 'b2b');
                  window.history.pushState({}, '', '/institute');
                  setActivePage('institute');
                }}
                className="py-2 text-xs font-bold rounded-lg text-[#625F58] hover:text-[#171613] hover:bg-[#FFFFFF]/60 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                title="Switch to Institute Portal"
              >
                <Building2 className="h-3.5 w-3.5 text-[#7C4DEF]" />
                <span>Institute</span>
              </button>
            </div>

            <div className="text-center mb-5">
              {cms.logoType === 'image' && (cms.fullLogoUrl || cms.logoUrl) ? (
                <img src={cms.fullLogoUrl || cms.logoUrl} alt={brandName} className="max-h-12 w-auto max-w-[200px] object-contain rounded-xl mx-auto mb-3" />
              ) : cms.logoUrl ? (
                <img src={cms.logoUrl} alt={brandName} className="h-12 w-12 object-contain rounded-2xl mx-auto mb-3" />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E9DFFF] text-[#7C4DEF] border border-[#7C4DEF]/30 mx-auto mb-3">
                  <Sparkles className="h-6 w-6 stroke-[1.8]" />
                </div>
              )}
              <h3 className="text-xl font-bold text-[#171613] tracking-tight">
                {authMode === 'login' ? (cms.authWelcomeTitle || 'Welcome Back') : (cms.authCreateTitle || 'Create Account')}
              </h3>
              <p className="text-xs text-[#625F58] mt-1">
                {authMode === 'login' ? (cms.authWelcomeSubtitle || 'Sign in to access your saved notes') : (cms.authCreateSubtitle || 'Get free study credits and sync across devices')}
              </p>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-4 text-xs">
              <div>
                <label className="text-[10px] text-[#171613] uppercase font-semibold block mb-1">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#766C78]" />
                  <input
                    type="email"
                    placeholder="student@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-[#E5DACE] bg-[#FFFCF7] pl-10 pr-3.5 py-2.5 text-[#171613] placeholder:text-[#766C78] focus:border-[#7C4DEF] outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] text-[#171613] uppercase font-semibold block mb-1">Passcode</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#766C78]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#E5DACE] bg-[#FFFCF7] pl-10 pr-10 py-2.5 text-[#171613] placeholder:text-[#766C78] focus:border-[#7C4DEF] outline-none"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#766C78] hover:text-[#171613] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {authMsg && (
                <div className="p-2.5 bg-[#DCEDE2] border border-emerald-300 rounded-lg text-emerald-900 font-medium text-[11px] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{authMsg}</span>
                </div>
              )}

              {authError && (
                <div className="p-2.5 bg-[#FBE8E6] border border-rose-200 rounded-lg text-[#B42318] font-medium text-[11px] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-[#B42318] shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              {isAlreadyLoggedIn && (
                <button
                  type="button"
                  onClick={handleForceLogin}
                  disabled={authLoading}
                  className="w-full mt-2 py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition disabled:opacity-60"
                >
                  {authLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                  <span>{authLoading ? 'Logging out other device...' : 'Logout Other Device & Login Here'}</span>
                </button>
              )}

              <button
                type="submit"
                className="w-full rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] py-3 text-center font-bold text-white transition-all cursor-pointer shadow-xs mt-2"
              >
                {authMode === 'login' ? 'Sign In' : 'Create Free Account'}
              </button>
            </form>

            <div className="mt-6 border-t border-[#E5DACE] pt-4 text-center">
              {authMode === 'login' ? (
                <span className="text-[11px] text-[#625F58]">
                  New to {brandName}?{' '}
                  <button
                    onClick={() => setAuthMode('register')}
                    className="text-[#7C4DEF] font-semibold hover:underline cursor-pointer"
                  >
                    Register free
                  </button>
                </span>
              ) : (
                <span className="text-[11px] text-[#625F58]">
                  Already registered?{' '}
                  <button
                    onClick={() => setAuthMode('login')}
                    className="text-[#7C4DEF] font-semibold hover:underline cursor-pointer"
                  >
                    Sign in here
                  </button>
                </span>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-[#E5DACE] text-center">
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem('elite_portal_mode', 'b2b');
                  window.history.pushState({}, '', '/institute');
                  setActivePage('institute');
                }}
                className="text-[11px] text-[#7C4DEF] font-bold hover:underline flex items-center justify-center gap-1.5 mx-auto cursor-pointer"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>Access Institute Portal →</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* 5. PRESERVED SHARED NOTE ROUTE */}
      {activePage === 'shared-note' && shareSlug && (
        <Suspense fallback={<RouteSuspenseFallback />}>
          <SharedNotePage shareSlug={shareSlug} onNavigate={handleNavigateHome} />
        </Suspense>
      )}

      {/* 2b. PLATFORM SUPER ADMIN TOWER */}
      {activePage === 'admin' && (
        <Suspense fallback={<RouteSuspenseFallback />}>
          <AdminPanelView
            user={currentUser}
            onNavigate={(target) => {
              handleNavigateHome();
            }}
          />
        </Suspense>
      )}

      {/* 2d. 404 NOT FOUND PAGE */}
      {activePage === '404' && (
        <Suspense fallback={<RouteSuspenseFallback />}>
          <NotFoundView
            onNavigateHome={handleNavigateHome}
          />
        </Suspense>
      )}



      {/* Standalone Account & Profile Settings Modal */}
      {accountModalOpen && (
        <Suspense fallback={null}>
          <AccountModal
            isOpen={accountModalOpen}
            onClose={() => setAccountModalOpen(false)}
            user={currentUser}
            onUpdateUser={(updated) => setUser(updated)}
            initialTab={accountModalTab}
            onLogout={handleLogout}
          />
        </Suspense>
      )}

      {/* Standalone Credits & Plan Modal */}
      {creditsModalOpen && (
        <Suspense fallback={null}>
          <CreditsPlanModal
            isOpen={creditsModalOpen}
            onClose={() => setCreditsModalOpen(false)}
            user={currentUser}
            onUpdateUser={(updated) => setUser(updated)}
          />
        </Suspense>
      )}

      {/* Mastery & XP Progress Modal */}
      {gamificationModalOpen && (
        <Suspense fallback={null}>
          <GamificationModal
            isOpen={gamificationModalOpen}
            onClose={() => setGamificationModalOpen(false)}
            user={currentUser}
            onUpdateUser={(updated) => setUser(updated)}
          />
        </Suspense>
      )}

      {/* Weak Topics Diagnostic Modal */}
      {weakTopicsModalOpen && (
        <Suspense fallback={null}>
          <WeakTopicsModal
            isOpen={weakTopicsModalOpen}
            onClose={() => setWeakTopicsModalOpen(false)}
            user={currentUser}
            onNavigateToNote={handleOpenNoteById}
            onUpdateUser={(updated) => setUser(updated)}
          />
        </Suspense>
      )}

    </div>
  );
}

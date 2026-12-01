import React, { useState, useEffect, lazy, Suspense } from 'react';
import ThemeToggle from '../ThemeToggle';
import { Note, User } from '../../types';
import { hexToRgba, getContrastTextColor } from '../../utils/brandTheme';
import { isB2bInstituteNote } from '../../utils/b2bUtils';
import { 
  BookOpen, 
  FileText, 
  CheckSquare, 
  Layers, 
  Network, 
  Brain, 
  ArrowLeft, 
  Sparkles, 
  ChevronRight, 
  LogOut, 
  Search,
  User as UserIcon,
  History as HistoryIcon,
  Target,
  RotateCcw,
  Trophy,
  Lock,
  GraduationCap,
  Crown,
  CreditCard,
  Folder as FolderIcon
} from 'lucide-react';
import { getDisplayTitle } from '../../utils/titleFormatter';

const NotesWorkspace = lazy(() => import('./NotesWorkspace'));
const QuizWorkspace = lazy(() => import('./QuizWorkspace'));
const FlashcardsWorkspace = lazy(() => import('./FlashcardsWorkspace'));
const MindMapWorkspace = lazy(() => import('./MindMapWorkspace'));
const LearningPathWorkspace = lazy(() => import('./LearningPathWorkspace'));
const SummaryAuditorView = lazy(() => import('../SummaryAuditorView'));
const FolderOrganizerView = lazy(() => import('../FolderOrganizerView'));
const AITeacherDrawer = lazy(() => import('./AITeacherDrawer'));

const WorkspaceTabFallback = () => (
  <div className="flex items-center justify-center py-20 px-6">
    <div className="flex items-center gap-2.5 text-xs font-medium text-[#625F58] dark:text-[#A19D95]">
      <div className="w-4 h-4 rounded-full border-2 border-[#E5DACE] dark:border-[#2E2E2E] border-t-[#7C4DEF] animate-spin" />
      <span>Loading workspace tool...</span>
    </div>
  </div>
);

export type WorkspaceTab = 'notes' | 'quiz' | 'flashcards' | 'mindmap' | 'learningPath' | 'summaryAuditor' | 'folders';

interface EliteWorkspaceProps {
  note: Note;
  user: User;
  onNavigateHome: () => void;
  onLogout: () => void;
  onOpenAccount?: (tab?: 'profile' | 'security') => void;
  onOpenCredits?: () => void;
  onOpenHistory?: () => void;
  onOpenGamification?: () => void;
  onOpenWeakTopics?: () => void;
  onOpenAdmin?: () => void;
  initialTab?: WorkspaceTab;
  brandTheme?: {
    primaryColor?: string;
    secondaryColor?: string;
    instituteName?: string;
    logoUrl?: string;
    tagline?: string;
  };
}

export default function EliteWorkspace({
  note,
  user,
  onNavigateHome,
  onLogout,
  onOpenAccount,
  onOpenCredits,
  onOpenHistory,
  onOpenGamification,
  onOpenWeakTopics,
  onOpenAdmin,
  initialTab = 'notes',
  brandTheme
}: EliteWorkspaceProps) {
  const [currentNote, setCurrentNote] = useState<Note>(note);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [askAIOpen, setAskAIOpen] = useState(false);
  const [hasOpenedAskAI, setHasOpenedAskAI] = useState(false);
  const [askAIPrompt, setAskAIPrompt] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (askAIOpen) setHasOpenedAskAI(true);
  }, [askAIOpen]);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [headerXp, setHeaderXp] = useState<number>(user.xp || user.totalXp || 0);

  const isB2bNote = isB2bInstituteNote(currentNote);

  // Strict B2B/B2C workspace isolation: workspace mode follows the active note's
  // domain so personal B2C notes never inherit B2B branding or UI restrictions
  // from stale localStorage portal flags, and institute notes always stay isolated.
  const isB2bContext = isB2bNote;
  const isB2bUser = isB2bContext;

  const resolveScopedBranding = (candidate: any, noteInstituteId?: string) => {
    if (!candidate || !candidate.primaryColor) return null;
    if (noteInstituteId && candidate.instituteId && candidate.instituteId !== noteInstituteId) {
      return null;
    }
    return candidate;
  };

  const [storedBranding, setStoredBranding] = useState<any>(() => {
    if (!isB2bContext) return null;
    const fromProp = resolveScopedBranding(brandTheme, currentNote?.instituteId);
    if (fromProp) return fromProp;
    try {
      const stored = localStorage.getItem('elite_institute_branding');
      return resolveScopedBranding(stored ? JSON.parse(stored) : null, currentNote?.instituteId);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!isB2bContext) {
      setStoredBranding(null);
      return;
    }
    const fromProp = resolveScopedBranding(brandTheme, currentNote?.instituteId);
    if (fromProp) {
      setStoredBranding(fromProp);
      return;
    }
    try {
      const stored = localStorage.getItem('elite_institute_branding');
      const fromStorage = resolveScopedBranding(stored ? JSON.parse(stored) : null, currentNote?.instituteId);
      setStoredBranding(fromStorage);
    } catch {
      setStoredBranding(null);
    }
  }, [brandTheme, isB2bContext, currentNote?.instituteId]);

  useEffect(() => {
    if (!isB2bContext || (storedBranding && storedBranding.primaryColor)) return;
    let cancelled = false;
    fetch('/api/institute/my-context', {
      headers: {
        'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
      }
    })
      .then(res => res.json())
      .then(data => {
        if (cancelled) return;
        const memberships = Array.isArray(data.memberships) ? data.memberships : [];
        const allInst = Array.isArray(data.allInstitutes) ? data.allInstitutes : [];
        const targetId = currentNote?.instituteId;
        const matchedMembership = targetId
          ? memberships.find((m: any) => m.institute?.id === targetId || m.instituteId === targetId)
          : memberships[0];
        const inst = matchedMembership?.institute || (targetId ? allInst.find((i: any) => i.id === targetId) : allInst[0]);
        if (inst?.branding?.primaryColor) {
          const b = {
            instituteId: inst.id,
            primaryColor: inst.branding.primaryColor,
            secondaryColor: inst.branding.secondaryColor || '#6337D6',
            instituteName: inst.branding.instituteName || inst.name || '',
            logoUrl: inst.branding.logoUrl || '',
            tagline: inst.branding.tagline || ''
          };
          setStoredBranding(b);
          try {
            localStorage.setItem('elite_institute_branding', JSON.stringify(b));
          } catch (_) {}
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isB2bContext, currentNote?.instituteId, storedBranding]);

  const activePrimary = isB2bContext && storedBranding?.primaryColor
    ? storedBranding.primaryColor
    : '#7C4DEF';
  const activeSecondary = isB2bContext && storedBranding?.secondaryColor
    ? storedBranding.secondaryColor
    : '#6337D6';
  const activeInstName = isB2bContext ? (storedBranding?.instituteName || '') : '';
  const activeLogoUrl = isB2bContext ? (storedBranding?.logoUrl || '') : '';
  const contrastText = getContrastTextColor(activePrimary);

  useEffect(() => {
    setHeaderXp(user.xp || user.totalXp || 0);
  }, [user.xp, user.totalXp]);

  useEffect(() => {
    const handleXpUpdate = (e: any) => {
      if (e?.detail && typeof e.detail.xp === 'number') {
        setHeaderXp(e.detail.xp);
      }
    };
    window.addEventListener('user_xp_updated', handleXpUpdate);
    return () => {
      window.removeEventListener('user_xp_updated', handleXpUpdate);
    };
  }, []);

  useEffect(() => {
    setCurrentNote(note);
    setActiveTab(initialTab);
    setAskAIOpen(false);
    setAskAIPrompt(undefined);
    setUserMenuOpen(false);
  }, [note.id, initialTab]);

  const handleTriggerAskAI = (prompt?: string) => {
    setAskAIPrompt(prompt);
    setAskAIOpen(true);
  };

  const handleViewPlans = () => {
    if (onOpenCredits) {
      onOpenCredits();
    } else if (onOpenAccount) {
      onOpenAccount('credits' as any);
    }
  };

  const navItems = [
    { id: 'notes' as WorkspaceTab, label: 'Notes', shortLabel: 'Notes', icon: FileText },
    { id: 'quiz' as WorkspaceTab, label: 'Quiz', shortLabel: 'Quiz', icon: CheckSquare },
    { id: 'flashcards' as WorkspaceTab, label: 'Flashcards', shortLabel: 'Cards', icon: Layers },
    { id: 'mindmap' as WorkspaceTab, label: 'Mind Map', shortLabel: 'Mind Map', icon: Network },
    { id: 'learningPath' as WorkspaceTab, label: 'Learning Mode', shortLabel: 'Learn', icon: GraduationCap },
    { id: 'summaryAuditor' as WorkspaceTab, label: 'Summary Audit', shortLabel: 'Audit', icon: Sparkles }
  ];

  const getActiveTabBadge = () => {
    switch (activeTab) {
      case 'notes': return 'Study Notes';
      case 'quiz': return 'Quiz Assessment';
      case 'flashcards': return 'Flashcard Deck';
      case 'mindmap': return 'Concept Mind Map';
      case 'folders': return 'Folder Organizer';
      case 'learningPath': return 'Interactive Learning Mode';
      case 'summaryAuditor': return 'Summary Audit';
      default: return 'Study Workspace';
    }
  };

  return (
    <div
      className={`min-h-screen bg-[#F7F2E9] dark:bg-[#121110] text-[#171613] dark:text-[#F3F1EC] flex flex-col md:flex-row antialiased selection:bg-[#E9DFFF] relative transition-colors duration-200 ${
        isB2bUser ? 'institute-workspace-theme' : ''
      }`}
      style={{
        '--brand-primary': activePrimary,
        '--brand-secondary': activeSecondary,
        '--brand-violet': activePrimary,
        '--deep-violet': activeSecondary,
        '--soft-lavender': hexToRgba(activePrimary, 0.15),
        '--soft-lavender-text': activePrimary,
      } as React.CSSProperties}
    >
      {/* Dynamic Institute Scoped Branding CSS */}
      {isB2bUser && (
        <style>{`
          .institute-workspace-theme,
          .institute-workspace-theme *,
          html.dark .institute-workspace-theme,
          html.dark .institute-workspace-theme * {
            --brand-violet: ${activePrimary} !important;
            --deep-violet: ${activeSecondary} !important;
            --soft-lavender: ${hexToRgba(activePrimary, 0.15)} !important;
            --soft-lavender-text: ${activePrimary} !important;
            --brand-primary: ${activePrimary} !important;
            --brand-secondary: ${activeSecondary} !important;
            --brand-primary-15: ${hexToRgba(activePrimary, 0.15)} !important;
          }

          /* Buttons & Primary Backgrounds */
          .institute-workspace-theme [class*="bg-[#7C4DEF]"],
          .institute-workspace-theme .bg-\\[\\#7C4DEF\\] {
            background-color: ${activePrimary} !important;
            color: ${contrastText} !important;
          }

          /* Text & Accents */
          .institute-workspace-theme [class*="text-[#7C4DEF]"],
          .institute-workspace-theme [class*="dark:text-[#C3B1FF]"],
          .institute-workspace-theme [class*="dark:text-[#C4B5FD]"],
          .institute-workspace-theme [class*="dark:text-[#A78BFA]"],
          .dark .institute-workspace-theme [class*="dark:text-[#C3B1FF]"],
          .dark .institute-workspace-theme [class*="dark:text-[#C4B5FD]"],
          .dark .institute-workspace-theme [class*="dark:text-[#A78BFA]"],
          .institute-workspace-theme .text-\\[\\#7C4DEF\\],
          .institute-workspace-theme .dark\\:text-\\[\\#C3B1FF\\] {
            color: ${activePrimary} !important;
          }

          /* Borders */
          .institute-workspace-theme [class*="border-[#7C4DEF]"],
          .institute-workspace-theme .border-\\[\\#7C4DEF\\] {
            border-color: ${activePrimary} !important;
          }
          .institute-workspace-theme [class*="border-[#7C4DEF]/30"],
          .institute-workspace-theme [class*="border-[#7C4DEF]/20"],
          .institute-workspace-theme [class*="border-[#7C4DEF]/40"],
          .institute-workspace-theme [class*="border-[#7C4DEF]/50"] {
            border-color: ${hexToRgba(activePrimary, 0.3)} !important;
          }
          .institute-workspace-theme [class*="focus:border-[#7C4DEF]"]:focus {
            border-color: ${activePrimary} !important;
          }
          .institute-workspace-theme [class*="ring-[#7C4DEF]"] {
            --tw-ring-color: ${activePrimary} !important;
          }

          /* Hover Actions */
          .institute-workspace-theme [class*="hover:bg-[#6839DC]"]:hover,
          .institute-workspace-theme [class*="hover:bg-[#6337D6]"]:hover,
          .institute-workspace-theme [class*="hover:bg-[#6838df]"]:hover,
          .institute-workspace-theme [class*="hover:bg-[#6A3DE8]"]:hover,
          .institute-workspace-theme [class*="hover:bg-[#6a3ed6]"]:hover,
          .institute-workspace-theme [class*="hover:bg-[#6b3fe0]"]:hover {
            background-color: ${activeSecondary} !important;
          }
          .institute-workspace-theme [class*="hover:border-[#7C4DEF]"]:hover,
          .institute-workspace-theme [class*="hover:border-[#7C4DEF]/50"]:hover,
          .institute-workspace-theme [class*="hover:border-[#7C4DEF]/40"]:hover {
            border-color: ${activePrimary} !important;
          }
          .institute-workspace-theme [class*="hover:text-[#7C4DEF]"]:hover {
            color: ${activePrimary} !important;
          }

          /* Badges & Soft Backgrounds */
          .institute-workspace-theme [class*="bg-[#E9DFFF]"],
          .institute-workspace-theme .bg-\\[\\#E9DFFF\\] {
            background-color: ${hexToRgba(activePrimary, 0.15)} !important;
            color: ${activePrimary} !important;
          }
          .institute-workspace-theme [class*="hover:bg-[#DDD6FE]"]:hover,
          .institute-workspace-theme [class*="hover:bg-[#E9DFFF]/80"]:hover {
            background-color: ${hexToRgba(activePrimary, 0.25)} !important;
          }

          /* Glow & Ambient Backgrounds */
          .institute-workspace-theme [class*="bg-[#7C4DEF]/35"],
          .institute-workspace-theme [class*="bg-[#7C4DEF]/30"],
          .institute-workspace-theme [class*="bg-[#7C4DEF]/20"],
          .institute-workspace-theme [class*="bg-[#7C4DEF]/15"] {
            background-color: ${hexToRgba(activePrimary, 0.22)} !important;
          }

          /* Shadow Glows */
          .institute-workspace-theme [class*="shadow-[0_2px_8px_rgba(124,77,239"],
          .institute-workspace-theme [class*="shadow-[0_15px_35px_rgba(124,77,239"],
          .institute-workspace-theme [class*="shadow-[0_2px_6px_rgba(124,77,239"] {
            box-shadow: 0 4px 14px ${hexToRgba(activePrimary, 0.35)} !important;
          }

          /* Selection Highlight */
          .institute-workspace-theme ::selection {
            background-color: ${hexToRgba(activePrimary, 0.25)} !important;
          }
        `}</style>
      )}

      {/* 1. DESKTOP MINIMAL TOOL RAIL */}
      <aside className="hidden md:flex flex-col w-20 lg:w-56 shrink-0 bg-[#F7F2E9] dark:bg-[#181715] border-r border-[#E5DACE] dark:border-[#2A2926] p-3 py-5 justify-between select-none transition-colors duration-200">
        <div className="space-y-6">
          
          {/* Back to Home Button at Top */}
          <div className="px-2">
            <button
              type="button"
              onClick={onNavigateHome}
              className="flex items-center gap-2 p-2 rounded-xl text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#252420] transition-colors cursor-pointer w-full group"
              title={isB2bUser ? "Return to Content Library / Institute Portal" : "Return to Home"}
            >
              <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5 text-[#625F58] dark:text-[#A19D95] group-hover:text-[#171613] dark:group-hover:text-white" />
              <span className="hidden lg:inline text-xs font-medium">{isB2bUser ? 'Institute' : 'Home'}</span>
            </button>
          </div>

          {/* Minimal Tool Rail Links */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 border border-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF] shadow-xs font-semibold'
                      : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#252420]'
                  }`}
                  title={item.label}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      isActive ? 'text-[#7C4DEF] dark:text-[#C3B1FF]' : 'text-[#625F58] dark:text-[#A19D95]'
                    }`}
                  />
                  <span className="hidden lg:inline tracking-tight font-medium truncate">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Upgrade to Pro Card & Brand Signature at Bottom (Hidden in B2B) */}
        <div className="pt-4 space-y-3">
          {!isB2bUser && (
            <>
              {/* Expanded Card on lg screens matching screenshot */}
              <div className="hidden lg:block bg-[var(--bg-upgrade-card)] border border-[var(--border-upgrade-card)] rounded-2xl p-3.5 shadow-xs space-y-2 text-left transition-all">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-xs lg:text-sm text-[#171613] dark:text-[#FFFFFF] tracking-tight">
                    Upgrade to Pro
                  </span>
                </div>
                <p className="text-[11px] leading-snug text-[#766C78] dark:text-[#FFFFFF]">
                  Get more credits, unlock premium features
                </p>
                <button
                  type="button"
                  onClick={handleViewPlans}
                  className="w-full py-2 px-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] active:scale-[0.98] text-white font-semibold text-xs transition-all cursor-pointer shadow-xs text-center flex items-center justify-center mt-1"
                >
                  View Plans
                </button>
              </div>

              {/* Collapsed Icon-only trigger on md tablet screens */}
              <button
                type="button"
                onClick={handleViewPlans}
                className="lg:hidden w-full p-2.5 rounded-xl bg-[var(--bg-upgrade-card)] border border-[var(--border-upgrade-card)] hover:border-[#7C4DEF] transition-all cursor-pointer shadow-xs flex flex-col items-center justify-center gap-1 group"
                title="Upgrade to Pro — View Plans"
              >
                <span className="text-[9px] font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">Pro</span>
              </button>
            </>
          )}

          {/* Brand Signature at Bottom */}
          <div className="px-2 pt-2 border-t border-[#E5DACE] dark:border-[#2A2926] hidden lg:block">
            {isB2bUser && (activeLogoUrl || activeInstName) ? (
              <div className="flex items-center gap-2 min-w-0">
                {activeLogoUrl ? (
                  <img src={activeLogoUrl}
                    alt={activeInstName || 'Institute'}
                    className="h-6 w-6 object-contain rounded-md shrink-0"
                  loading="lazy" decoding="async" />
                ) : (
                  <div
                    className="h-6 w-6 rounded-md flex items-center justify-center text-[10px] font-black shrink-0"
                    style={{ backgroundColor: activePrimary, color: contrastText }}
                  >
                    {(activeInstName || 'I')[0]}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-extrabold text-xs text-[#171613] dark:text-white truncate">
                    {activeInstName}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-[#8A867D] text-[11px]">
                <span className="font-medium text-[#171613] dark:text-white">
                  Elite<span style={{ color: activePrimary }}>LearnX</span>
                </span>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* 2. MAIN WORKSPACE CONTENT CONTAINER */}
      <div className="flex-1 flex flex-col min-w-0 max-w-full pb-20 md:pb-6 bg-[#FCF8F5] dark:bg-[#121110] transition-colors duration-200 overflow-x-hidden">
        
        {/* Workspace Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-[#FCF8F5]/95 dark:bg-[#181715]/95 backdrop-blur-md border-b border-[#E5DACE] dark:border-[#2A2926] px-3 sm:px-6 flex items-center justify-between gap-2.5 sm:gap-4 shadow-xs transition-colors duration-200">
          
          {/* Left: Content Title & Badge */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={onNavigateHome}
              className="md:hidden h-8.5 w-8.5 shrink-0 flex items-center justify-center rounded-full bg-white dark:bg-[#252420] border border-[#E5DACE] dark:border-[#333] text-[#171613] dark:text-white hover:bg-[#F0EFEC] transition-all cursor-pointer shadow-2xs active:scale-95"
              title={isB2bUser ? "Return to Content Library / Institute Portal" : "Return to Home"}
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2 min-w-0 flex-1">
              {isB2bUser && activeInstName && (
                <span
                  className="hidden md:inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase tracking-wider shrink-0"
                  style={{
                    backgroundColor: hexToRgba(activePrimary, 0.15),
                    color: activePrimary,
                    borderColor: hexToRgba(activePrimary, 0.3),
                    borderWidth: '1px'
                  }}
                >
                  {activeInstName}
                </span>
              )}
              <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#7C4DEF]/30 shrink-0">
                {getActiveTabBadge()}
              </span>
              <h2 className="text-xs sm:text-base font-bold text-[#171613] dark:text-white truncate tracking-tight flex-1">
                {getDisplayTitle(currentNote)}
              </h2>
            </div>
          </div>

          {/* Right Action Icons: Ask AI, Theme Toggle, Avatar */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Ask AI Pill Button */}
            <button
              type="button"
              onClick={() => handleTriggerAskAI()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-gradient-to-r from-[#E9DFFF] to-[#DDD6FE] dark:from-[#7C4DEF]/20 dark:to-[#6337D6]/20 border border-[#7C4DEF]/30 text-xs font-bold text-[#7C4DEF] dark:text-[#C3B1FF] transition-all cursor-pointer shadow-2xs active:scale-95"
              title="Ask contextual AI questions"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#7C4DEF]" />
              <span className="hidden xs:inline text-[11px]">Ask AI</span>
            </button>

            <ThemeToggle variant="icon-only" />
 
            {/* Header Live XP Badge (Hidden on mobile < sm to keep workspace header clean) */}
            <div
              id="header-xp-counter"
              data-xp-counter="true"
              onClick={onOpenGamification}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 hover:bg-[#DDD6FE] dark:hover:bg-[#7C4DEF]/30 border border-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF] text-xs font-bold transition-all duration-300 shadow-xs cursor-pointer select-none"
              title="Your Lifetime XP — Click to open achievements & streaks"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#7C4DEF] dark:text-[#C3B1FF] shrink-0" />
              <span id="header-xp-counter-val">{headerXp.toLocaleString()} XP</span>
            </div>

            {/* User Avatar Circle & Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F0EFEC] dark:bg-[#252420] hover:bg-[#E5DACE] dark:hover:bg-[#333] border border-[#E5DACE] dark:border-[#333] text-[#171613] dark:text-white font-semibold text-xs uppercase cursor-pointer transition-all shadow-xs focus:outline-none"
                title={user.name || user.email}
              >
                {user.name ? user.name[0] : (user.email ? user.email[0] : 'A')}
              </button>

              {userMenuOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40" 
                    onClick={() => setUserMenuOpen(false)} 
                  />
                  <div className="absolute right-0 top-10 z-50 w-56 rounded-2xl bg-[#FCF8F5] border border-[#E5DACE] p-2 shadow-sm animate-fade-in text-left divide-y divide-[#E5DACE]">
                    <div className="px-3 py-2.5 mb-1 space-y-0.5">
                      <p className="text-xs font-semibold text-[#171613] truncate">
                        {user.name || 'Student'}
                      </p>
                      <p className="text-[11px] text-[#625F58] truncate">
                        {user.email}
                      </p>
                      <div className="pt-1.5 flex items-center justify-between text-[11px]">
                        {!isB2bUser ? (
                          <span className="text-[#171613] font-medium">{user.creditsRemaining ?? 2} credits remaining</span>
                        ) : (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#E9DFFF] text-[#7C4DEF] truncate max-w-[120px]">
                            {(user as any)?.instituteRole === 'teacher' 
                              ? 'Teacher' 
                              : (user as any)?.instituteRole === 'admin' || (user as any)?.roleType === 'institute_admin' 
                                ? 'Institute Admin' 
                                : 'Institute Student'}
                          </span>
                        )}
                        <span className="text-[#7C4DEF] font-mono font-medium">{user.xp || user.totalXp || 0} XP</span>
                      </div>
                      {!isB2bUser && (
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            handleViewPlans();
                          }}
                          className="mt-2.5 w-full py-1.5 px-2.5 rounded-lg bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                        >
                          <span>Upgrade to Pro</span>
                        </button>
                      )}
                    </div>

                    <div className="py-1">
                      {!isB2bUser && (onOpenCredits || onOpenAccount) && (
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            handleViewPlans();
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#7C4DEF] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer font-semibold group"
                          id="workspace-menu-credits-and-plan"
                        >
                          <span className="flex items-center gap-2">
                            <CreditCard className="h-3.5 w-3.5 text-[#7C4DEF]" />
                            <span>Credits & Plan</span>
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-[#8A867D] group-hover:text-[#171613] transition-colors" />
                        </button>
                      )}

                      {onOpenAccount && (
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            onOpenAccount('profile');
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer group"
                          id="workspace-menu-account"
                        >
                          <span className="flex items-center gap-2">
                            <UserIcon className="h-3.5 w-3.5 text-[#625F58] group-hover:text-[#171613] transition-colors" />
                            <span>Account</span>
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-[#8A867D] group-hover:text-[#171613] transition-colors" />
                        </button>
                      )}

                      {!isB2bUser && onOpenHistory && (
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            onOpenHistory();
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer group"
                        >
                          <span className="flex items-center gap-2">
                            <HistoryIcon className="h-3.5 w-3.5 text-[#625F58] group-hover:text-[#171613] transition-colors" />
                            <span>Study History</span>
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-[#8A867D] group-hover:text-[#171613] transition-colors" />
                        </button>
                      )}

                      {onOpenGamification && (
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            onOpenGamification();
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer group"
                        >
                          <span className="flex items-center gap-2">
                            <Trophy className="h-3.5 w-3.5 text-[#625F58] group-hover:text-[#171613] transition-colors" />
                            <span>Mastery & XP</span>
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-[#8A867D] group-hover:text-[#171613] transition-colors" />
                        </button>
                      )}

                      {onOpenWeakTopics && (
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            onOpenWeakTopics();
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer group"
                        >
                          <span className="flex items-center gap-2">
                            <Target className="h-3.5 w-3.5 text-[#625F58] group-hover:text-[#171613] transition-colors" />
                            <span>Weak Points</span>
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-[#8A867D] group-hover:text-[#171613] transition-colors" />
                        </button>
                      )}

                      {onOpenAdmin && user.role === 'admin' && (
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            onOpenAdmin();
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer group"
                        >
                          <span className="flex items-center gap-2">
                            <Lock className="h-3.5 w-3.5 text-[#625F58] group-hover:text-[#171613] transition-colors" />
                            <span>Admin Panel</span>
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-[#8A867D] group-hover:text-[#171613] transition-colors" />
                        </button>
                      )}
                    </div>

                    <div className="py-1 border-t border-[#E5DACE]">
                      <ThemeToggle variant="menu-item" />
                    </div>

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          onLogout();
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#B42318] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] transition-colors flex items-center gap-2 cursor-pointer group"
                      >
                        <LogOut className="h-3.5 w-3.5 text-[#B42318]" />
                        <span>Log out</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

          </div>
        </header>

        {/* Dynamic Tool Content Body */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden w-full max-w-full pb-20 md:pb-6">
          <Suspense fallback={<WorkspaceTabFallback />}>
          {activeTab === 'notes' && (
            <NotesWorkspace
              note={currentNote}
              user={user}
              brandPrimary={activePrimary}
              onAskAI={handleTriggerAskAI}
              onUpdateNote={(updated) => setCurrentNote(updated)}
            />
          )}

          {activeTab === 'quiz' && (
            <QuizWorkspace
              note={currentNote}
              user={user}
              onAskAI={handleTriggerAskAI}
              onPracticeWeakTopics={onOpenWeakTopics}
            />
          )}

          {activeTab === 'flashcards' && (
            <FlashcardsWorkspace
              note={currentNote}
              user={user}
              onAskAI={handleTriggerAskAI}
            />
          )}



          {activeTab === 'mindmap' && (
            <MindMapWorkspace
              note={currentNote}
              user={user}
              onAskAI={handleTriggerAskAI}
            />
          )}

          {activeTab === 'learningPath' && (
            <LearningPathWorkspace
              note={currentNote}
              user={user}
              onAskAI={handleTriggerAskAI}
            />
          )}

          {activeTab === 'folders' && (
            <FolderOrganizerView
              user={user}
              onBack={() => setActiveTab('notes')}
              onSelectNote={(selectedNote) => {
                setCurrentNote(selectedNote);
                setActiveTab('notes');
              }}
            />
          )}

          {activeTab === 'summaryAuditor' && (
            <SummaryAuditorView
              note={currentNote}
              onBack={() => setActiveTab('notes')}
              onSelectPractice={(practice) => {
                if (practice === 'aiteacher') {
                  setAskAIOpen(true);
                } else if (['notes', 'quiz', 'flashcards', 'learn', 'mindmap', 'summaryAuditor', 'folders'].includes(practice)) {
                  setActiveTab(practice as WorkspaceTab);
                }
              }}
            />
          )}
          </Suspense>
        </main>

      </div>

      {/* 3. MOBILE COMPACT BOTTOM NAVIGATION BAR (Native App Feel) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 backdrop-blur-xl bg-white/95 dark:bg-[#181715]/95 border-t border-[#E5DACE]/90 dark:border-[#2E2E2E] px-1.5 pt-1 pb-safe flex items-center justify-around shadow-[0_-4px_20px_rgba(0,0,0,0.06)]">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center py-1 px-2 rounded-2xl text-[10px] transition-all cursor-pointer shrink-0 min-w-[52px] min-h-[46px] active:scale-95 ${
                isActive
                  ? 'text-[#7C4DEF] font-bold bg-[#E9DFFF]/80 dark:bg-[#7C4DEF]/25 shadow-xs'
                  : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
              }`}
            >
              <Icon className={`h-4 w-4 mb-0.5 ${isActive ? 'stroke-[2.5px]' : 'stroke-2'}`} />
              <span className="truncate max-w-[56px] tracking-tight">{item.shortLabel || item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Contextual Ask AI Slide-Over Drawer */}
      {hasOpenedAskAI && (
        <Suspense fallback={null}>
          <AITeacherDrawer
            isOpen={askAIOpen}
            onClose={() => setAskAIOpen(false)}
            note={currentNote}
            user={user}
            initialPrompt={askAIPrompt}
            activeTool={activeTab}
          />
        </Suspense>
      )}

    </div>
  );
}

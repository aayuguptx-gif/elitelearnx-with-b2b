import React, { useState, useRef, useEffect } from 'react';
import ThemeToggle from './ThemeToggle';
import { 
  Sparkles, 
  Crown,
  Upload, 
  Link as LinkIcon, 
  Youtube, 
  Mic, 
  MicOff, 
  Clock, 
  FileText, 
  Search, 
  ArrowRight, 
  Loader2, 
  Menu,
  X, 
  ChevronRight,
  LogOut,
  SlidersHorizontal,
  ChevronDown,
  User as UserIcon,
  CreditCard,
  History as HistoryIcon,
  Target,
  RotateCcw,
  Trophy,
  Zap,
  Calendar,
  UploadCloud,
  Building2,
  Folder as FolderIcon
} from 'lucide-react';
import { Note, User } from '../types';
import { extractTextFromFile } from '../utils/sourceExtractor';
import { UPLOAD_ACCEPT_ATTRIBUTE, ALLOWED_UPLOAD_SUMMARY } from '../utils/uploadAllowlist';
import { getDisplayTitle, isUrlOrLink } from '../utils/titleFormatter';
import LiveRecordingWaveform from './LiveRecordingWaveform';
import LanguageSelector from './LanguageSelector';
import { EliteBookPlantHero } from './illustrations/EliteIllustrations';
import { useSiteConfig } from '../context/SiteConfigContext';


export interface RecentStudyItem {
  id: string;
  title: string;
  timeAgo: string;
  noteRef?: Note;
}

interface EliteHomeViewProps {
  user: User;
  onGenerate: (content: {
    topicOrText: string;
    youtubeUrl?: string;
    extractedText?: string;
    sourceType?: string;
    title?: string;
    language?: string;
    notesMode?: 'FAST_HTML' | 'PREMIUM_AI';
    customLanguageText?: string;
  }) => void;
  onSelectRecent: (note: Note) => void;
  onLogout: () => void;
  onOpenAccount?: (tab?: 'profile' | 'security') => void;
  onOpenCredits?: () => void;
  onOpenHistory?: () => void;
  onOpenFolders?: () => void;
  onOpenMasterQuiz?: () => void;
  onOpenGamification?: () => void;
  onOpenWeakTopics?: () => void;
  onOpenAdmin?: () => void;
  onOpenInstitute?: () => void;
  onOpenAuth?: () => void;
}

export default function EliteHomeView({
  user,
  onGenerate,
  onSelectRecent,
  onLogout,
  onOpenAccount,
  onOpenCredits,
  onOpenHistory,
  onOpenFolders,
  onOpenMasterQuiz,
  onOpenGamification,
  onOpenWeakTopics,
  onOpenAdmin,
  onOpenInstitute,
  onOpenAuth
}: EliteHomeViewProps) {
  const { cms } = useSiteConfig();
  const brandName = cms.siteName || 'EliteLearnX';
  const brandPrimaryText = cms.siteNamePrimary !== undefined ? cms.siteNamePrimary : 'Elite';
  const brandAccentText = cms.siteNameAccent !== undefined ? cms.siteNameAccent : 'LearnX';
  const [inputText, setInputText] = useState('');
  const [attachedFile, setAttachedFile] = useState<{ name: string; text: string } | null>(null);
  const [isExtractingFile, setIsExtractingFile] = useState(false);
  const [extractError, setExtractError] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const isB2bUser = Boolean(
    (user as any)?.isInstituteMember ||
    (user as any)?.instituteRole ||
    (user as any)?.instituteId ||
    (user as any)?.roleType === 'institute_student' ||
    (user as any)?.roleType === 'teacher' ||
    (user as any)?.roleType === 'institute_admin' ||
    ['institute_admin', 'teacher', 'institute_student'].includes((user as any)?.role) ||
    ((user as any)?.affiliation && (user as any).affiliation !== 'B2C') ||
    (typeof window !== 'undefined' && localStorage.getItem('elite_portal_mode') === 'b2b')
  );

  // Generation options
  const [language, setLanguage] = useState<string>(
    user?.preferredLanguage === 'Other' ? 'Custom' : (user?.preferredLanguage || 'English')
  );
  const [customLanguageText, setCustomLanguageText] = useState<string>(user?.customLanguage || '');
  const [notesMode, setNotesMode] = useState<'FAST_HTML' | 'PREMIUM_AI'>('PREMIUM_AI');

  // Synchronize language when user profile preferences change
  useEffect(() => {
    if (user?.preferredLanguage) {
      if (user.preferredLanguage === 'Other') {
        setLanguage('Custom');
      } else {
        setLanguage(user.preferredLanguage);
      }
    }
    if (user?.customLanguage !== undefined) {
      setCustomLanguageText(user.customLanguage);
    }
  }, [user?.preferredLanguage, user?.customLanguage]);

  // Strict B2B Isolation: Institute Admins must never remain on B2C student home
  useEffect(() => {
    const isInstAdmin = Boolean(
      user && (
        user.roleType === 'institute_admin' ||
        (user as any).instituteRole === 'institute_admin' ||
        (user as any).role === 'institute_admin'
      )
    );
    if (isInstAdmin && onOpenInstitute) {
      onOpenInstitute();
    }
  }, [user, onOpenInstitute]);

  // Link & YouTube modal state
  const [urlModalType, setUrlModalType] = useState<'youtube' | 'web' | null>(null);
  const [urlInput, setUrlInput] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const speechBaseTextRef = useRef<string>('');
  const committedTranscriptRef = useRef<string>('');
  const interimTranscriptRef = useRef<string>('');
  const lastCommittedIndexRef = useRef<number>(-1);
  const isRecordingRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);

  // Unsaved Voice Draft Recovery State
  const [savedVoiceDraft, setSavedVoiceDraft] = useState<{ text: string; updatedAt: number; wordCount: number } | null>(null);

  const saveVoiceDraft = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    try {
      localStorage.setItem('elx_voice_draft_home', JSON.stringify({
        text: trimmed,
        updatedAt: Date.now(),
        wordCount: trimmed.split(/\s+/).filter(Boolean).length
      }));
    } catch (e) {
      console.warn("Could not save voice draft to localStorage", e);
    }
  };

  const clearVoiceDraft = () => {
    try {
      localStorage.removeItem('elx_voice_draft_home');
    } catch (e) {}
    setSavedVoiceDraft(null);
  };

  // Check for recovered voice draft on mount (valid up to 24 hours)
  useEffect(() => {
    try {
      const raw = localStorage.getItem('elx_voice_draft_home');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.text === 'string' && parsed.text.trim().length > 0) {
          if (Date.now() - parsed.updatedAt < 86400000) {
            setSavedVoiceDraft(parsed);
          } else {
            localStorage.removeItem('elx_voice_draft_home');
          }
        }
      }
    } catch (e) {
      console.warn("Error reading voice draft", e);
    }
  }, []);

  // Protect against accidental tab close or page reload during active recording
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isRecordingRef.current) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Recording Timer Effect
  useEffect(() => {
    let interval: any = null;
    if (isRecording && !isPaused) {
      interval = setInterval(() => {
        setRecordingDuration(prev => prev + 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRecording, isPaused]);

  // Dynamic Recent List
  const [recentItems, setRecentItems] = useState<RecentStudyItem[]>([]);

  // Fetch real notes from backend to display in Recent
  useEffect(() => {
    const fetchUserRecent = async () => {
      try {
        const token = localStorage.getItem('token') || '';
        const res = await fetch('/api/notes/list', {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (data.notes && Array.isArray(data.notes) && data.notes.length > 0) {
            const sorted = [...data.notes].sort((a: Note, b: Note) => {
              const timeA = new Date(a.date || a.created_at || 0).getTime();
              const timeB = new Date(b.date || b.created_at || 0).getTime();
              return timeB - timeA;
            });
            const formatted = sorted.slice(0, 5).map((n: Note) => ({
              id: n.id,
              title: getDisplayTitle(n),
              timeAgo: formatTimeAgo(n.date || n.created_at || new Date().toISOString()),
              noteRef: {
                ...n,
                title: getDisplayTitle(n)
              }
            }));
            setRecentItems(formatted);
          }
        }
      } catch (err) {
        console.error("Could not fetch user recent notes:", err);
      }
    };

    fetchUserRecent();
  }, []);

  function formatTimeAgo(dateStr: string): string {
    const now = Date.now();
    const then = new Date(dateStr).getTime();
    const diffHours = Math.round((now - then) / (1000 * 60 * 60));
    if (isNaN(diffHours) || diffHours <= 1) return 'Just now';
    if (diffHours < 24) return `${diffHours} hours ago`;
    const diffDays = Math.round(diffHours / 24);
    if (diffDays === 1) return '1 day ago';
    return `${diffDays} days ago`;
  }

  // Handle Form Submission
  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed && !attachedFile) return;

    // Robust detection of YouTube URLs (watch, live, shorts, youtu.be, mobile)
    const ytMatch = trimmed.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|live\/|shorts\/))([a-zA-Z0-9_-]{11})/i) 
      || (trimmed.includes('youtube.com') || trimmed.includes('youtu.be') ? [trimmed, ''] : null);

    const isWebUrl = !ytMatch && /^(?:https?:\/\/|www\.)/i.test(trimmed);
    const normalizedWebUrl = isWebUrl ? (/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`) : trimmed;

    let payload: {
      topicOrText: string;
      youtubeUrl?: string;
      extractedText?: string;
      sourceType?: string;
      title?: string;
      language?: string;
      notesMode?: 'FAST_HTML' | 'PREMIUM_AI';
      customLanguageText?: string;
    };

    if (attachedFile) {
      const cleanFileName = attachedFile.name.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, ' ').trim();
      payload = {
        topicOrText: attachedFile.name,
        extractedText: attachedFile.text,
        sourceType: 'file',
        title: cleanFileName || attachedFile.name,
        language,
        notesMode,
        customLanguageText
      };
    } else if (ytMatch) {
      payload = {
        topicOrText: trimmed,
        youtubeUrl: trimmed,
        extractedText: undefined,
        sourceType: 'youtube',
        title: undefined, // Let backend resolve real YouTube lecture title via oembed
        language,
        notesMode,
        customLanguageText
      };
    } else if (isWebUrl) {
      payload = {
        topicOrText: normalizedWebUrl,
        youtubeUrl: undefined,
        extractedText: undefined,
        sourceType: 'web',
        title: undefined, // Let backend fetch article title
        language,
        notesMode,
        customLanguageText
      };
    } else {
      const isShortCleanTopic = trimmed.split(/\s+/).filter(Boolean).length <= 4 && trimmed.length <= 40 && !trimmed.includes('\n');
      payload = {
        topicOrText: trimmed,
        extractedText: trimmed,
        sourceType: 'topic',
        title: isShortCleanTopic ? trimmed : undefined,
        language,
        notesMode,
        customLanguageText
      };
    }

    // Clean up current inputs immediately to prevent state pollution for next request
    setInputText('');
    setAttachedFile(null);
    setExtractError('');
    clearVoiceDraft();

    onGenerate(payload);
  };

  // Strict Document Upload Handler (PDF, MS Office, Excel, PowerPoint, Pages, TXT, CSV only)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsExtractingFile(true);
    setExtractError('');

    try {
      const token = localStorage.getItem('token') || '';
      const result = await extractTextFromFile(file, token);
      const text = result.text;

      if (text && text.trim()) {
        setAttachedFile({ name: file.name, text: text.trim() });
        if (!inputText.trim()) {
          setInputText(file.name.replace(/\.[^/.]+$/, ""));
        }
      } else {
        setExtractError(`Could not extract readable text from "${file.name}". Please ensure the file has content or paste text directly.`);
      }
    } catch (err: any) {
      console.error("File extraction error:", err);
      setExtractError(err.message || 'Could not extract content from the selected file.');
    } finally {
      setIsExtractingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Stop recording & finalize transcript
  const stopSpeechRecognition = () => {
    isRecordingRef.current = false;
    isPausedRef.current = false;
    setIsRecording(false);
    setIsPaused(false);
    setRecordingDuration(0);

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
      recognitionRef.current = null;
    }

    interimTranscriptRef.current = '';
    const committed = [speechBaseTextRef.current, committedTranscriptRef.current].filter(Boolean).join(' ').trim();
    speechBaseTextRef.current = committed;
    committedTranscriptRef.current = '';
    setInputText(committed);
    if (committed) {
      saveVoiceDraft(committed);
    }
  };

  // Start or resume speech recognition session
  const startSpeechRecognition = (isResume = false) => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Speech recognition is not supported in this browser. Please type or paste your topic.");
      return;
    }

    try {
      if (!isResume) {
        speechBaseTextRef.current = inputText.trim();
        committedTranscriptRef.current = '';
        interimTranscriptRef.current = '';
        setRecordingDuration(0);
      }

      setIsRecording(true);
      isRecordingRef.current = true;
      setIsPaused(false);
      isPausedRef.current = false;
      lastCommittedIndexRef.current = -1;

      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = language === 'Hindi' ? 'hi-IN' : 'en-US';

      recognition.onresult = (event: any) => {
        let interimTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const item = event.results[i];
          if (item.isFinal) {
            if (i > lastCommittedIndexRef.current) {
              const chunk = item[0].transcript.trim();
              if (chunk) {
                committedTranscriptRef.current = committedTranscriptRef.current
                  ? `${committedTranscriptRef.current} ${chunk}`
                  : chunk;
              }
              lastCommittedIndexRef.current = i;
            }
          } else {
            // Temporary hypothesis: overwrite, NEVER accumulate across events or segments!
            interimTranscript = item[0].transcript;
          }
        }

        interimTranscriptRef.current = interimTranscript.trim();

        // displayTranscript = base + committedTranscript + interimTranscript
        const parts: string[] = [];
        if (speechBaseTextRef.current) parts.push(speechBaseTextRef.current);
        if (committedTranscriptRef.current) parts.push(committedTranscriptRef.current);
        if (interimTranscriptRef.current) parts.push(interimTranscriptRef.current);

        const combined = parts.join(' ').replace(/\s+/g, ' ').trim();
        setInputText(combined);
        if (combined) {
          saveVoiceDraft(combined);
        }
      };

      recognition.onerror = (e: any) => {
        console.warn("Speech recognition error:", e);
        if (e.error === 'not-allowed') {
          alert("Microphone access blocked. Please allow microphone permissions in your browser.");
          stopSpeechRecognition();
        }
      };

      recognition.onend = () => {
        // If user paused or stopped, do not auto-restart
        if (!isRecordingRef.current || isPausedRef.current) {
          return;
        }
        // Browser closed continuous session after silence: restart seamlessly
        try {
          startSpeechRecognition(true);
        } catch (e) {
          stopSpeechRecognition();
        }
      };

      recognition.start();
      recognitionRef.current = recognition;
    } catch (e) {
      console.error("Speech recognition start failed:", e);
      stopSpeechRecognition();
    }
  };

  // Toggle Pause / Resume
  const handleTogglePauseRecording = () => {
    if (!isRecording) return;

    if (isPaused) {
      // Resume
      startSpeechRecognition(true);
    } else {
      // Pause
      isPausedRef.current = true;
      setIsPaused(true);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (e) {}
        recognitionRef.current = null;
      }
      interimTranscriptRef.current = '';
      const committed = [speechBaseTextRef.current, committedTranscriptRef.current].filter(Boolean).join(' ').trim();
      setInputText(committed);
      if (committed) {
        saveVoiceDraft(committed);
      }
    }
  };

  // Toggle Speech Recognition via mic button
  const toggleSpeechRecognition = () => {
    if (isRecording) {
      stopSpeechRecognition();
    } else {
      startSpeechRecognition(false);
    }
  };

  const handleRecentClick = async (item: RecentStudyItem) => {
    if (item.noteRef) {
      onSelectRecent(item.noteRef);
      return;
    }

    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/notes/list', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const found = (data.notes || []).find((n: Note) => n.id === item.id || n.title === item.title);
        if (found) {
          onSelectRecent(found);
          return;
        }
      }
    } catch (e) {
      console.error("Could not fetch recent note:", e);
    }
  };

  const isGuest = false;

  return (
    <div className="min-h-screen bg-[#FCF8F5] dark:bg-[#121110] text-[#171613] dark:text-[#F3F1EC] flex flex-col justify-between antialiased selection:bg-[#7C4DEF]/20 overflow-x-hidden w-full max-w-full">
      
      {/* 1. TOP HEADER */}
      <header className="sticky top-0 z-30 h-16 bg-[#F7F2E9] dark:bg-[#181715] border-b border-[#E5DACE] dark:border-[#2A2926] px-4 sm:px-10 flex items-center justify-between shadow-xs transition-colors">
        
        {/* Brand Logo & Mobile Menu Toggle */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="sm:hidden p-2 rounded-xl bg-[#FFFFFF] dark:bg-[#252420] border border-[#E5DACE] dark:border-[#333] text-[#171613] dark:text-white cursor-pointer active:scale-95 transition-transform"
            aria-label="Toggle Navigation Menu"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <div 
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2 cursor-pointer select-none hover:opacity-85 transition-opacity"
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') window.scrollTo({ top: 0, behavior: 'smooth' }); }}
            title={`${brandName} - Back to top`}
          >
            {cms.logoType === 'image' && (cms.fullLogoUrl || cms.logoUrl) ? (
              <img 
                src={cms.fullLogoUrl || cms.logoUrl} 
                alt={brandName} 
                className="h-8 max-h-8 w-auto max-w-[180px] sm:max-w-[220px] object-contain" 
              />
            ) : cms.logoType === 'text' ? (
              <span className="font-sans text-lg font-bold tracking-tight text-[#171613] dark:text-white">
                {brandPrimaryText || brandAccentText ? (
                  <>
                    {brandPrimaryText}<span className="text-[#7C4DEF]">{brandAccentText}</span>
                  </>
                ) : (
                  brandName
                )}
              </span>
            ) : (
              <>
                {cms.logoUrl ? (
                  <img src={cms.logoUrl} alt={brandName} className="h-6 w-6 object-contain rounded-md" />
                ) : (
                  <Sparkles className="h-4 w-4 text-[#7C4DEF]" />
                )}
                <span className="font-sans text-lg font-bold tracking-tight text-[#171613] dark:text-white">
                  {brandPrimaryText || brandAccentText ? (
                    <>
                      {brandPrimaryText}<span className="text-[#7C4DEF]">{brandAccentText}</span>
                    </>
                  ) : (
                    brandName
                  )}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right Actions: XP pill, Search trigger & User Avatar */}
        <div className="flex items-center gap-2 sm:gap-3">
          {onOpenGamification && (
            <button
              type="button"
              onClick={onOpenGamification}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#F0EFEC] border border-[#E5DACE] hover:border-[#7C4DEF]/40 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] text-xs transition-colors cursor-pointer shadow-xs"
              title="View XP & Study Mastery"
            >
              <Zap className="h-3.5 w-3.5 text-[#7C4DEF] fill-[#7C4DEF]/20" />
              <span className="font-bold text-[#171613] text-xs font-mono">Lvl {user.level || 1}</span>
              <span className="text-[#8A867D] hidden sm:inline">·</span>
              <span className="text-[#625F58] font-mono text-[11px] hidden sm:inline">{user.xp || user.totalXp || 0} XP</span>
            </button>
          )}

          {/* Switch to Institute Portal Button for Institute Members */}
          {isB2bUser && onOpenInstitute && (
            <button
              type="button"
              onClick={onOpenInstitute}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E9DFFF] hover:bg-[#DBCBFF] text-[#7C4DEF] font-bold text-xs border border-[#7C4DEF]/30 transition-all cursor-pointer shadow-xs"
              title="Open Institute Portal"
            >
              <Building2 className="h-3.5 w-3.5 text-[#7C4DEF]" />
              <span>Institute Portal</span>
            </button>
          )}

          {/* User Avatar Circle */}
          <div className="relative bg-[#fcfbf9]">
            <button
              type="button"
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#7C4DEF] text-white font-bold text-xs uppercase cursor-pointer hover:ring-2 hover:ring-[#7C4DEF]/40 transition-all border border-[#7C4DEF]/30 shadow-xs"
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
                <div className="absolute right-0 top-10 z-50 w-60 rounded-2xl bg-[#FCF8F5] border border-[#E5DACE] p-2 shadow-sm animate-fade-in text-left">
                  <div className="px-3 py-2 border-b border-[#E5DACE] mb-1">
                    <p className="text-xs font-bold text-[#171613] truncate">
                      {user.name || 'Student'}
                    </p>
                    <p className="text-[10px] text-[#625F58] truncate">
                      {user.email}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      {!isB2bUser ? (
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            if (onOpenCredits) onOpenCredits();
                            else if (onOpenAccount) onOpenAccount('credits' as any);
                          }}
                          className="text-[#7C4DEF] font-semibold hover:underline cursor-pointer flex items-center gap-1"
                        >
                          <span>{user.creditsRemaining ?? 2} credits remaining</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#E9DFFF] text-[#7C4DEF]">
                          {(user as any)?.instituteRole === 'teacher' 
                            ? 'Teacher' 
                            : (user as any)?.instituteRole === 'admin' || (user as any)?.roleType === 'institute_admin' 
                              ? 'Institute Admin' 
                              : 'Institute Student'}
                        </span>
                      )}
                      <span className="text-[#8A867D] font-mono font-bold">{user.xp || user.totalXp || 0} XP</span>
                    </div>
                  </div>

                  {isB2bUser && onOpenInstitute && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onOpenInstitute();
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-white bg-[#7C4DEF] hover:bg-[#6337D6] transition-colors flex items-center justify-between cursor-pointer mb-1.5 shadow-xs"
                      id="home-menu-open-institute"
                    >
                      <span className="flex items-center gap-2">
                        <Building2 className="h-3.5 w-3.5 text-white" />
                        <span>Open Institute Portal →</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-white/80" />
                    </button>
                  )}

                  {!isB2bUser && (onOpenCredits || onOpenAccount) && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        if (onOpenCredits) {
                          onOpenCredits();
                        } else if (onOpenAccount) {
                          onOpenAccount('credits' as any);
                        }
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#7C4DEF] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer font-semibold group"
                      id="home-menu-credits-and-plan"
                    >
                      <span className="flex items-center gap-2">
                        <CreditCard className="h-3.5 w-3.5 text-[#7C4DEF]" />
                        <span>Credits & Plan</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                    </button>
                  )}

                  {onOpenAccount && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onOpenAccount('profile');
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#171613] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer group"
                      id="home-menu-account"
                    >
                      <span className="flex items-center gap-2">
                        <UserIcon className="h-3.5 w-3.5 text-[#8A867D]" />
                        <span>Account</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                    </button>
                  )}

                  {!isB2bUser && onOpenHistory && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onOpenHistory();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#171613] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer group"
                    >
                      <span className="flex items-center gap-2">
                        <HistoryIcon className="h-3.5 w-3.5 text-[#8A867D]" />
                        <span>Study History</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                    </button>
                  )}

                  {onOpenFolders && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onOpenFolders();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#171613] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer group"
                    >
                      <span className="flex items-center gap-2">
                        <FolderIcon className="h-3.5 w-3.5 text-[#7C4DEF]" />
                        <span>Folder Organizer</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                    </button>
                  )}

                  {onOpenMasterQuiz && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onOpenMasterQuiz();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#171613] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer group font-semibold text-[#7C4DEF]"
                    >
                      <span className="flex items-center gap-2">
                        <Trophy className="h-3.5 w-3.5 text-[#7C4DEF]" />
                        <span>Master Quiz Platform</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                    </button>
                  )}

                  {onOpenGamification && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onOpenGamification();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#171613] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer group"
                    >
                      <span className="flex items-center gap-2">
                        <Trophy className="h-3.5 w-3.5 text-[#8A867D]" />
                        <span>Mastery & XP</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                    </button>
                  )}

                  {onOpenWeakTopics && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onOpenWeakTopics();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#171613] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer group"
                    >
                      <span className="flex items-center gap-2">
                        <Target className="h-3.5 w-3.5 text-[#8A867D]" />
                        <span>Weak Points</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                    </button>
                  )}

                  {onOpenAdmin && user.role === 'admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onOpenAdmin();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#171613] hover:bg-[#F0EFEC] transition-colors flex items-center justify-between cursor-pointer"
                    >
                      <span>Admin Panel</span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                    </button>
                  )}

                  {isGuest && onOpenAuth && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onOpenAuth();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#7C4DEF] font-bold hover:bg-[#F0EFEC] transition-colors flex items-center gap-2 mt-1 border-t border-[#E5DACE] pt-2 cursor-pointer"
                    >
                      <span>Create Account / Login</span>
                    </button>
                  )}

                  <div className="pt-1 mt-1 border-t border-[#E5DACE]">
                    <ThemeToggle variant="menu-item" />
                  </div>

                  {!isGuest && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onLogout();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#B42318] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] transition-colors flex items-center gap-2 mt-1 border-t border-[#E5DACE] pt-2 cursor-pointer group"
                    >
                      <LogOut className="h-3.5 w-3.5 text-[#B42318]" />
                      <span>Log out</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <>
          <div 
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs sm:hidden animate-fade-in"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed top-0 left-0 bottom-0 z-50 w-72 bg-[#FCF8F5] dark:bg-[#1A1917] border-r border-[#E5DACE] dark:border-[#2A2926] p-5 shadow-2xl flex flex-col justify-between overflow-y-auto animate-in slide-in-from-left duration-200 sm:hidden text-left">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#E5DACE] dark:border-[#2A2926]">
                <div className="flex items-center gap-2">
                  {cms.logoType === 'image' && (cms.fullLogoUrl || cms.logoUrl) ? (
                    <img 
                      src={cms.fullLogoUrl || cms.logoUrl} 
                      alt={brandName} 
                      className="h-7 max-h-7 w-auto max-w-[160px] object-contain" 
                    />
                  ) : cms.logoType === 'text' ? (
                    <span className="font-sans text-base font-bold text-[#171613] dark:text-white">
                      {brandPrimaryText || brandAccentText ? (
                        <>
                          {brandPrimaryText}<span className="text-[#7C4DEF]">{brandAccentText}</span>
                        </>
                      ) : (
                        brandName
                      )}
                    </span>
                  ) : (
                    <>
                      {cms.logoUrl ? (
                        <img src={cms.logoUrl} alt={brandName} className="h-5 w-5 object-contain rounded" />
                      ) : (
                        <Sparkles className="h-4 w-4 text-[#7C4DEF]" />
                      )}
                      <span className="font-sans text-base font-bold text-[#171613] dark:text-white">
                        {brandPrimaryText || brandAccentText ? (
                          <>
                            {brandPrimaryText}<span className="text-[#7C4DEF]">{brandAccentText}</span>
                          </>
                        ) : (
                          brandName
                        )}
                      </span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-[#8A867D] hover:text-[#171613] dark:hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* User summary card */}
              <div className="p-3 rounded-xl bg-[#FFFFFF] dark:bg-[#252420] border border-[#E5DACE] dark:border-[#333]">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-full bg-[#7C4DEF] text-white flex items-center justify-center font-bold text-sm shrink-0">
                    {user.name ? user.name[0] : (user.email ? user.email[0] : 'A')}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#171613] dark:text-white truncate">
                      {user.name || 'Student'}
                    </p>
                    <p className="text-[10px] text-[#625F58] dark:text-[#A19D95] truncate">
                      {user.email}
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 pt-2 border-t border-[#E5DACE] dark:border-[#2A2926] flex items-center justify-between text-[11px]">
                  <span className="font-mono font-bold text-[#7C4DEF]">{user.xp || user.totalXp || 0} XP</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#E9DFFF] text-[#7C4DEF] font-bold text-[10px]">
                    Level {user.level || 1}
                  </span>
                </div>
              </div>

              {/* Navigation Items */}
              <nav className="space-y-1">
                {onOpenHistory && (
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); onOpenHistory(); }}
                    className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-medium text-[#171613] dark:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#252420] transition-colors flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <HistoryIcon className="h-4 w-4 text-[#7C4DEF]" />
                      <span>Study History</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                  </button>
                )}

                {onOpenFolders && (
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); onOpenFolders(); }}
                    className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-medium text-[#171613] dark:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#252420] transition-colors flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <FolderIcon className="h-4 w-4 text-[#7C4DEF]" />
                      <span>Folder Organizer</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                  </button>
                )}

                {onOpenMasterQuiz && (
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); onOpenMasterQuiz(); }}
                    className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-bold text-[#7C4DEF] hover:bg-[#E9DFFF]/40 transition-colors flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Trophy className="h-4 w-4 text-[#7C4DEF]" />
                      <span>Master Quiz</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#7C4DEF]" />
                  </button>
                )}

                {onOpenWeakTopics && (
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); onOpenWeakTopics(); }}
                    className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-medium text-[#171613] dark:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#252420] transition-colors flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Target className="h-4 w-4 text-[#7C4DEF]" />
                      <span>Weak Points</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                  </button>
                )}

                {onOpenGamification && (
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); onOpenGamification(); }}
                    className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-medium text-[#171613] dark:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#252420] transition-colors flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Zap className="h-4 w-4 text-[#7C4DEF]" />
                      <span>Mastery & XP</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                  </button>
                )}

                {onOpenAdmin && user.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); onOpenAdmin(); }}
                    className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-bold text-purple-700 dark:text-purple-300 hover:bg-[#F0EFEC] dark:hover:bg-[#252420] transition-colors flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <SlidersHorizontal className="h-4 w-4 text-purple-600" />
                      <span>Admin Panel</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#8A867D]" />
                  </button>
                )}
              </nav>
            </div>

            <div className="pt-4 border-t border-[#E5DACE] dark:border-[#2A2926] space-y-2">
              <ThemeToggle variant="menu-item" />
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); onLogout(); }}
                className="w-full py-2.5 px-3 rounded-xl bg-[#FBE8E6] dark:bg-rose-950/40 text-[#B42318] dark:text-rose-300 font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Log out</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* 2. CENTERED UNIVERSAL INPUT AREA */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-6 sm:py-10 max-w-3xl mx-auto w-full text-center">
        
        {/* Mascot Character with round #7C4DEF glow effect */}
        <div className="relative mx-auto mb-3 sm:mb-4 flex items-center justify-center animate-fade-in">
          {/* Round Glow Effect in #7C4DEF */}
          <div className="absolute inset-0 m-auto w-24 h-24 sm:w-40 sm:h-40 rounded-full bg-[#7C4DEF]/35 blur-2xl pointer-events-none" />
          
          <img src={cms.heroMascotImageUrl || "/assets/aistudio/WhatsApp_Image_2026-10-24_at_18.04.31_c6b188ca.png"}
            alt={`${brandName} Learning Mascot`}
            draggable={false}
            data-protected-image="true"
            onContextMenu={(e) => e.preventDefault()}
            className="relative w-28 h-28 sm:w-44 sm:h-44 object-contain drop-shadow-[0_0_24px_rgba(124,77,239,0.7)] select-none pointer-events-none"
            loading="lazy" decoding="async" />
        </div>

        {/* Hero Title */}
        <h1 className="text-xl sm:text-4xl font-extrabold text-[#171613] tracking-tight leading-tight mb-1.5 sm:mb-2">
          {cms.heroTitle || 'What do you want to learn?'}
        </h1>

        {/* Subtitle */}
        <p className="text-xs sm:text-sm text-[#625F58] mb-5 sm:mb-8 max-w-md leading-relaxed px-2">
          {cms.heroSubtitle || 'Paste a topic, text, YouTube link, or upload your study documents...'}
        </p>

        {/* Universal Input Card (Composer) */}
        <div 
          className="w-full bg-[#FFFCF7] dark:bg-[#272422] border border-[#E5DACE] focus-within:border-[#7C4DEF] rounded-2xl p-4 sm:p-5 shadow-xs transition-all duration-200 text-left relative"
        >
          
          {/* Text Area */}
          <textarea
            className="w-full bg-[#FFFCF7] dark:bg-[#222222] resize-none outline-none text-[#171613] dark:text-[#FFFFFF] placeholder:text-[#A8A29E] text-sm leading-relaxed p-1 rounded-lg"
            value={inputText}
            onChange={(e) => {
              setInputText(e.target.value);
              speechBaseTextRef.current = e.target.value;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={cms.inputPlaceholder || "Paste your topic, text, YouTube link..."}
            rows={3}
          />

          {/* Recovered Unsaved Voice Draft Banner */}
          {savedVoiceDraft && !inputText.trim() && (
            <div className="mb-3 p-3 rounded-xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/25 flex items-center justify-between gap-3 text-xs animate-in fade-in duration-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400 shrink-0">
                  <RotateCcw className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-amber-900 dark:text-amber-200 truncate">
                    Unsaved Voice Recording Recovered
                  </p>
                  <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 truncate">
                    {savedVoiceDraft.wordCount} words preserved safely from your previous session
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setInputText(savedVoiceDraft.text);
                    speechBaseTextRef.current = savedVoiceDraft.text;
                    setSavedVoiceDraft(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#7C4DEF] hover:bg-[#683cd4] text-white font-medium text-xs transition-colors shadow-xs cursor-pointer"
                >
                  Restore Draft
                </button>
                <button
                  type="button"
                  onClick={clearVoiceDraft}
                  className="px-2.5 py-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#625F58] dark:text-[#A8A29E] font-medium text-xs transition-colors cursor-pointer"
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          {/* Attached file chip if any */}
          {attachedFile && (
            <div className="mb-3 flex items-center gap-2 text-xs bg-[#F0EFEC] border border-[#E5DACE] px-3 py-1.5 rounded-lg text-[#171613] w-fit shadow-xs">
              <FileText className="h-3.5 w-3.5 text-[#7C4DEF]" />
              <span className="font-medium truncate max-w-xs">{attachedFile.name}</span>
              <button
                type="button"
                onClick={() => {
                  setAttachedFile(null);
                  setInputText('');
                }}
                className="text-[#8A867D] hover:text-[#171613] ml-1 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {extractError && (
            <div className="mb-3 text-xs text-[#B42318]">
              {extractError}
            </div>
          )}

          {/* Live Recording Waveform Card */}
          <LiveRecordingWaveform
            isRecording={isRecording}
            isPaused={isPaused}
            duration={recordingDuration}
            onTogglePause={handleTogglePauseRecording}
            onDone={stopSpeechRecognition}
          />

          {/* Bottom Action Strip */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-[#E5DACE] dark:border-[#3B372F]">
            
            {/* Quick Source Buttons: Upload, Link, YouTube, Mic, Language */}
            <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap py-0.5 max-w-full">
              <input
                ref={fileInputRef}
                type="file"
                accept={UPLOAD_ACCEPT_ATTRIBUTE}
                onChange={handleFileUpload}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isExtractingFile}
                className="h-10 w-10 sm:min-h-[44px] sm:min-w-[44px] shrink-0 flex items-center justify-center p-2 rounded-xl text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] border border-transparent hover:border-[#E5DACE] active:scale-95 transition-all cursor-pointer relative"
                title={`Upload study document (${ALLOWED_UPLOAD_SUMMARY})`}
              >
                {isExtractingFile ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#7C4DEF]" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setUrlModalType('web');
                  setUrlInput('');
                }}
                className="h-10 w-10 sm:min-h-[44px] sm:min-w-[44px] shrink-0 flex items-center justify-center p-2 rounded-xl text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] border border-transparent hover:border-[#E5DACE] active:scale-95 transition-all cursor-pointer"
                title="Paste Web URL"
              >
                <LinkIcon className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setUrlModalType('youtube');
                  setUrlInput('');
                }}
                className="h-10 w-10 sm:min-h-[44px] sm:min-w-[44px] shrink-0 flex items-center justify-center p-2 rounded-xl text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] border border-transparent hover:border-[#E5DACE] active:scale-95 transition-all cursor-pointer"
                title="Paste YouTube Video URL"
              >
                <Youtube className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={toggleSpeechRecognition}
                className={`h-10 w-10 sm:min-h-[44px] sm:min-w-[44px] shrink-0 flex items-center justify-center p-2 rounded-xl active:scale-95 transition-all cursor-pointer ${
                  isRecording
                    ? 'text-orange-600 bg-orange-500/15 border border-orange-500/30'
                    : 'text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] border border-transparent hover:border-[#E5DACE]'
                }`}
                title={isRecording ? "Stop Dictation" : "Voice Dictation"}
              >
                {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>

              {/* Aesthetic Language Selector */}
              <LanguageSelector
                value={language}
                customText={customLanguageText}
                onChange={(l, custom) => {
                  setLanguage(l);
                  if (custom !== undefined) setCustomLanguageText(custom);
                }}
                dropdownPlacement="top"
              />
            </div>

            {/* "Generate →" Button */}
            <button
              type="button"
              onClick={() => handleSubmit()}
              disabled={!inputText.trim() && !attachedFile}
              className="h-11 px-5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-semibold text-xs transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 w-full sm:w-auto shrink-0"
            >
              <span>{cms.generateButtonText || 'Generate'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

          </div>
        </div>

        {/* 3. RECENT ACTIVITY SECTION - MAXIMUM 5 ITEMS */}
        {recentItems.length > 0 ? (
          <div className="w-full mt-8 sm:mt-12 text-left">
            
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-4">
              <div className="flex items-center gap-2 text-xs font-bold text-[#625F58] uppercase tracking-wider">
                <Clock className="h-3.5 w-3.5" />
                <span>Recent Activity</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {onOpenMasterQuiz && (
                  <button
                    type="button"
                    onClick={onOpenMasterQuiz}
                    className="px-3 py-1.5 rounded-xl bg-[#E9DFFF] border border-[#7C4DEF]/30 hover:bg-[#E9DFFF]/80 text-xs font-bold text-[#7C4DEF] transition-all cursor-pointer shadow-2xs flex items-center gap-1.5 active:scale-95"
                    title="Open Master Quiz Platform"
                  >
                    <Trophy className="h-3.5 w-3.5 text-[#7C4DEF]" />
                    <span>Master Quiz</span>
                  </button>
                )}
                {onOpenFolders && (
                  <button
                    type="button"
                    onClick={onOpenFolders}
                    className="px-3 py-1.5 rounded-xl bg-[#FFFFFF] border border-[#E5DACE] hover:border-[#7C4DEF] hover:bg-[#F0EFEC] text-xs font-semibold text-[#171613] hover:text-[#7C4DEF] transition-all cursor-pointer shadow-2xs flex items-center gap-1.5 active:scale-95"
                    title="Open Folder Organizer"
                  >
                    <FolderIcon className="h-3.5 w-3.5 text-[#7C4DEF]" />
                    <span>Folders</span>
                  </button>
                )}
                {onOpenHistory && (
                  <button
                    type="button"
                    onClick={onOpenHistory}
                    className="text-xs font-semibold text-[#7C4DEF] hover:text-[#6337D6] transition-colors cursor-pointer flex items-center gap-1 py-1"
                  >
                    <span>View All</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              {recentItems.slice(0, 5).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleRecentClick(item)}
                  className="w-full p-3.5 sm:p-4 rounded-xl bg-[#FFFFFF] border border-[#E5DACE] hover:border-[#7C4DEF] hover:bg-[#F0EFEC] shadow-xs transition-all flex items-center justify-between cursor-pointer group text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F0EFEC] border border-[#E5DACE] text-[#625F58] group-hover:text-[#7C4DEF] group-hover:bg-[#E9DFFF] transition-colors">
                      <FileText className="h-4 w-4" />
                    </div>
                    <span className="text-xs sm:text-sm font-medium text-[#171613] truncate">
                      {item.title}
                    </span>
                  </div>

                  <span className="text-xs text-[#8A867D] font-mono shrink-0 ml-4">
                    {item.timeAgo}
                  </span>
                </button>
              ))}
            </div>

            {/* Then: View All → History */}
            {onOpenHistory && (
              <div className="pt-3">
                <button
                  type="button"
                  onClick={onOpenHistory}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#FFFFFF] border border-[#E5DACE] hover:border-[#7C4DEF] hover:bg-[#F0EFEC] text-xs font-semibold text-[#7C4DEF] transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <span>View All </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

          </div>
        ) : (
          onOpenHistory && (
            <div className="w-full mt-10 text-center">
              <button
                type="button"
                onClick={onOpenHistory}
                className="text-xs text-[#A69D8D] hover:text-[#F4F0E8] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>View All </span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )
        )}

      </main>

      {/* Footer minimal info */}
      <footer className="py-6 text-center text-xs text-[#8A867D] select-none">
        © {new Date().getFullYear()} {brandName} · {cms.footerCopyrightText || cms.siteTagline || 'Minimal AI-First Learning Ecosystem'}
      </footer>

      {/* URL Input Modal (Web / YouTube) */}
      {urlModalType && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-md rounded-2xl bg-[#FFFFFF] border border-[#E5DACE] p-6 shadow-lg text-left space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#171613] flex items-center gap-2">
                {urlModalType === 'youtube' ? <Youtube className="h-4 w-4 text-rose-500" /> : <LinkIcon className="h-4 w-4 text-[#7C4DEF]" />}
                <span>{urlModalType === 'youtube' ? 'Enter YouTube Lecture Link' : 'Enter Web Article Link'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setUrlModalType(null)}
                className="text-[#8A867D] hover:text-[#171613] cursor-pointer"
              >
                ✕
              </button>
            </div>
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={urlModalType === 'youtube' ? 'https://www.youtube.com/watch?v=...' : 'https://example.com/article...'}
              autoFocus
              className="w-full bg-[#FFFCF7] border border-[#E5DACE] rounded-xl px-4 py-2.5 text-xs text-[#171613] outline-none focus:border-[#7C4DEF] placeholder:text-[#766C78] transition-colors"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUrlModalType(null)}
                className="px-4 py-2 rounded-xl text-xs text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] bg-[#F0EFEC] border border-[#E5DACE] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (urlInput.trim()) {
                    setAttachedFile(null);
                    setInputText(urlInput.trim());
                  }
                  setUrlModalType(null);
                }}
                disabled={!urlInput.trim()}
                className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-semibold disabled:opacity-40 shadow-xs transition-all cursor-pointer"
              >
                Attach Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Simple Search Modal */}
      {searchModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-md rounded-2xl bg-[#FFFFFF] border border-[#E5DACE] p-6 shadow-lg text-left">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-[#171613]">Search Study Material</h3>
              <button
                type="button"
                onClick={() => setSearchModalOpen(false)}
                className="text-[#8A867D] hover:text-[#171613] cursor-pointer"
              >
                ✕
              </button>
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by topic title or keyword..."
              autoFocus
              className="w-full bg-[#FFFCF7] border border-[#E5DACE] rounded-xl px-4 py-2.5 text-xs text-[#171613] outline-none focus:border-[#7C4DEF] placeholder:text-[#766C78] mb-4 transition-colors"
            />
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {recentItems
                .filter(i => !searchQuery || i.title.toLowerCase().includes(searchQuery.toLowerCase()))
                .map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSearchModalOpen(false);
                      handleRecentClick(item);
                    }}
                    className="w-full text-left p-2.5 rounded-lg bg-[#F0EFEC] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] border border-[#E5DACE] text-xs text-[#171613] truncate block cursor-pointer transition-all"
                  >
                    {item.title}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

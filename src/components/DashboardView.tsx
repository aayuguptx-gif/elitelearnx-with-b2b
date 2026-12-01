import React, { useState, useEffect, useRef, useMemo } from 'react';
import { openAuthenticatedNoteDownload } from '../utils/noteDownload';
import { exportElementToPdfSafe } from '../utils/safePdfExport';
import { 
  User as UserIcon, 
  Sparkles, 
  BookOpen, 
  PlusCircle, 
  Share2, 
  Key, 
  LogOut, 
  Settings, 
  Menu, 
  X,
  CreditCard,
  Trophy,
  Activity,
  Clock,
  Loader2,
  XCircle,
  CheckCircle as CheckIcon,
  Layers,
  ArrowLeft,
  Printer,
  Download,
  HelpCircle,
  Network,
  History,
  Check,
  Award,
  Star,
  Flame,
  Youtube,
  ArrowUpRight,
  GraduationCap,
  FileText,
  Upload,
  FileUp,
  Clipboard,
  AlertCircle,
  Brain,
  Database,
  RefreshCw
} from 'lucide-react';
import { triggerSupabaseDataSync } from '../utils/supabaseSync';
import { validateStrongPassword, STRONG_PASSWORD_HINT } from '../utils/validation';
import { User, Note, Plan, QueuedTask } from '../types';
import CreateNotesView from './CreateNotesView';
import MyNotesView from './MyNotesView';
import MyTestsSubView from './MyTestsSubView';
import MyMindMapsSubView from './MyMindMapsSubView';
import MyFlashcardsSubView from './MyFlashcardsSubView';
import MySummaryAuditorsSubView from './MySummaryAuditorsSubView';
import AdminPanelView from './AdminPanelView';
import CreditHistoryView from './CreditHistoryView';
import { GamificationView } from './GamificationView';
import WeakTopicsView from './WeakTopicsView';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import { normalizeNotesContent } from '../utils/mathNormalizer';
import { USE_SUPABASE } from '../lib/supabase';
import { extractTextFromPdf, readTxtFile, validateYoutubeUrl, StudySourceType, ExtractedSourceData } from '../utils/sourceExtractor';
import { cleanTitleFromFilename } from '../utils/validation';
import SourceSelector from './SourceSelector';
import LanguageSelector from './LanguageSelector';
import { getDynamicBrandTheme, hexToRgba } from '../utils/brandTheme';

interface DashboardViewProps {
  user: User;
  onLogout: (notice?: string) => void;
  plans: Plan[];
  onUpdateUser: (updatedUser: User) => void;
  onNavigate?: (page: string) => void;
  initialTab?: string;
}

export default function DashboardView({ user, onLogout, plans, onUpdateUser, onNavigate, initialTab }: DashboardViewProps) {
  const brandName = 'EliteLearnX';
  const primaryColor = '#2563EB';
  const secondaryColor = '#06B6D4';
  const brandTheme = useMemo(
    () => getDynamicBrandTheme(primaryColor, secondaryColor),
    [primaryColor, secondaryColor]
  );

  const [activeTab, setActiveTab] = useState<'overview' | 'create' | 'my-notes' | 'my-tests' | 'my-maps' | 'my-flashcards' | 'profile' | 'admin' | 'billing' | 'credit-history' | 'gamification' | 'summary-auditor' | 'weak-topics'>((initialTab as any) || 'overview');

  const getNavActiveStyle = (tab: string) => {
    if (activeTab !== tab) return undefined;
    return {
      borderLeft: `3px solid ${brandTheme.primary}`,
      backgroundColor: `${brandTheme.primary}18`,
      color: '#ffffff',
      borderColor: `${brandTheme.primary}40`
    };
  };

  const getNavIconStyle = (tab: string) => {
    if (activeTab !== tab) return undefined;
    return { color: brandTheme.primary };
  };
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [profileMsg, setProfileMsg] = useState('');
  const [passwordForm, setPasswordForm] = useState({ current: '', next: '', confirm: '' });
  const [passwordMsg, setPasswordMsg] = useState('');
  const [notesCount, setNotesCount] = useState(0);
  const [unmasteredWeakTopicsCount, setUnmasteredWeakTopicsCount] = useState(0);

  // Stats and Recent activities states
  const [quizzesCount, setQuizzesCount] = useState(0);
  const [flashcardsCount, setFlashcardsCount] = useState(0);
  const [mindmapsCount, setMindmapsCount] = useState(0);
  const [summaryAuditsCount, setSummaryAuditsCount] = useState(0);
  const [summaryAuditsAverage, setSummaryAuditsAverage] = useState(0);
  const [summaryAuditsBest, setSummaryAuditsBest] = useState(0);
  const [summaryAuditsTrend, setSummaryAuditsTrend] = useState<any[]>([]);
  const [recentActivities, setRecentActivities] = useState<any[]>([]);
  const [notesList, setNotesList] = useState<Note[]>([]);
  const [overviewYoutubeUrl, setOverviewYoutubeUrl] = useState('');
  const [prefilledYoutubeUrl, setPrefilledYoutubeUrl] = useState('');

  // Supabase Manual Sync States
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [guestTrialCredits, setGuestTrialCredits] = useState<number>(2);

  useEffect(() => {
    fetch('/api/public-rules')
      .then(res => res.json())
      .then(data => {
        if (data && data.guestTrialCredits !== undefined) {
          setGuestTrialCredits(Number(data.guestTrialCredits));
        }
      })
      .catch(() => {});
  }, []);

  const handleManualSync = async () => {
    setIsManualSyncing(true);
    setSyncMsg('Syncing local data to database...');
    try {
      const res = await triggerSupabaseDataSync(true);
      if (res.error) {
        setSyncMsg('Sync warning: ' + res.error);
      } else {
        setSyncMsg(`✓ Transferred ${res.syncedCount} items to Database!`);
      }
    } catch (err: any) {
      setSyncMsg('Sync failed');
    } finally {
      setIsManualSyncing(false);
      setTimeout(() => setSyncMsg(''), 5000);
    }
  };

  // Calculate XP progress for Achievement widget
  const level = user.level || 1;
  const currentXp = user.xp || user.totalXp || 0;
  
  const getXpForLevel = (lvl: number): number => {
    if (lvl <= 1) return 0;
    if (lvl === 2) return 500;
    if (lvl === 3) return 1200;
    if (lvl === 4) return 2200;
    return 2200 + (lvl - 4) * 1300;
  };

  const prevLevelXp = getXpForLevel(level);
  const nextLevelXp = getXpForLevel(level + 1);
  const levelRange = nextLevelXp - prevLevelXp;
  const xpInCurrentLevel = currentXp - prevLevelXp;
  const progressPercent = Math.min(100, Math.max(0, (xpInCurrentLevel / levelRange) * 100));

  // Sync URL pathname and activeTab
  useEffect(() => {
    const handleCustomTabChange = (e: Event) => {
      const tabName = (e as CustomEvent).detail;
      if (tabName) {
        setActiveTab(tabName as any);
      }
    };
    window.addEventListener('change-dashboard-tab', handleCustomTabChange);
    return () => {
      window.removeEventListener('change-dashboard-tab', handleCustomTabChange);
    };
  }, []);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('dashboard-tab-changed', { detail: activeTab }));
  }, [activeTab]);

  useEffect(() => {
    const fetchWeakCount = async () => {
      try {
        const token = localStorage.getItem("token") || user.id;
        const res = await fetch("/api/weak-topics", {
          headers: {
            "Authorization": `Bearer ${token}`
          }
        });
        const data = await res.json();
        if (res.ok && data.success) {
          const unmastered = (data.weakTopics || []).filter((t: any) => !t.mastered).length;
          setUnmasteredWeakTopicsCount(unmastered);
        }
      } catch (err) {
        console.error("Failed to fetch weak topics count in dashboard:", err);
      }
    };

    if (activeTab === 'overview') {
      fetchWeakCount();
    }
  }, [activeTab, user.id]);

  // SaaS Pricing, Billing, Coupon and PhonePe checkout states
  const [selectedCheckoutPlan, setSelectedCheckoutPlan] = useState<string>('monthly');
  const [checkoutCoupon, setCheckoutCoupon] = useState<string>('');
  const [appliedCouponData, setAppliedCouponData] = useState<{ discount: number; finalPrice: number; couponCode: string } | null>(null);
  const [couponError, setCouponError] = useState<string>('');
  const [paymentGateway, setPaymentGateway] = useState<'phonepe' | 'instant'>('phonepe');
  const [phonepeActive, setPhonepeActive] = useState<boolean>(true);
  const [checkoutLoading, setCheckoutLoading] = useState<boolean>(false);
  const [checkoutError, setCheckoutError] = useState<string>('');
  const [checkoutRedirectUrl, setCheckoutRedirectUrl] = useState<string>('');
  const [fallbackSimulationUrl, setFallbackSimulationUrl] = useState<string>('');
  const [paymentAlert, setPaymentAlert] = useState<{ type: 'success' | 'failed' | 'error'; message: string } | null>(null);
  const isGuest = false;
  const [guestNotes, setGuestNotes] = useState<Note[]>([]);
  const [selectedGuestNote, setSelectedGuestNote] = useState<Note | null>(null);
  const [guestNotesLoading, setGuestNotesLoading] = useState(false);
  const [guestStudyMode, setGuestStudyMode] = useState<'markdown' | 'handwritten'>('markdown');

  // Premium Guest Redesign States
  const [guestSourceType, setGuestSourceType] = useState<StudySourceType>('youtube');
  const [guestSourceData, setGuestSourceData] = useState<ExtractedSourceData | null>(null);
  const [guestYoutubeUrl, setGuestYoutubeUrl] = useState('');
  const [guestYoutubeTitle, setGuestYoutubeTitle] = useState('');
  const [guestTextPaste, setGuestTextPaste] = useState('');
  const [guestTextTitle, setGuestTextTitle] = useState('');
  const [guestPdfFile, setGuestPdfFile] = useState<File | null>(null);
  const [guestTxtFile, setGuestTxtFile] = useState<File | null>(null);
  const [guestFileTitle, setGuestFileTitle] = useState('');
  const [guestExtractionStatus, setGuestExtractionStatus] = useState<'idle' | 'extracting' | 'success' | 'error'>('idle');
  const [guestExtractionMsg, setGuestExtractionMsg] = useState('');
  const [guestExtractedText, setGuestExtractedText] = useState('');
  const [guestLanguage, setGuestLanguage] = useState<'English' | 'Hindi' | 'Hinglish' | 'Custom'>('English');
  const [guestCustomLanguageText, setGuestCustomLanguageText] = useState('');
  const [guestNotesMode, setGuestNotesMode] = useState<'FAST_HTML' | 'PREMIUM_AI'>('PREMIUM_AI');
  const [guestSubmitting, setGuestSubmitting] = useState(false);
  const [guestErrorMsg, setGuestErrorMsg] = useState('');
  const [guestSuccessBanner, setGuestSuccessBanner] = useState('');
  const [guestCheckingDuration, setGuestCheckingDuration] = useState(false);
  const [guestDurationError, setGuestDurationError] = useState<string | null>(null);
  const [guestVideoDurationMin, setGuestVideoDurationMin] = useState<number | null>(null);
  const [showConversionModal, setShowConversionModal] = useState(false);

  const handleGuestPdfChange = async (file: File) => {
    if (!file.name.endsWith('.pdf')) {
      setGuestExtractionStatus('error');
      setGuestExtractionMsg('Invalid file format. Please select a valid PDF file.');
      return;
    }
    setGuestPdfFile(file);
    setGuestFileTitle(cleanTitleFromFilename(file.name));
    setGuestExtractionStatus('extracting');
    setGuestExtractionMsg('Extracting text and structure from your PDF file...');
    setGuestErrorMsg('');

    try {
      const token = localStorage.getItem('token') || '';
      const result = await extractTextFromPdf(file, token);
      setGuestExtractionStatus('success');
      setGuestExtractionMsg(`Successfully extracted ${result.text.length} characters from ${result.pageCount} pages.`);
      setGuestExtractedText(result.text);
    } catch (err: any) {
      console.error(err);
      setGuestExtractionStatus('error');
      setGuestExtractionMsg(err.message || 'We could not extract text from this PDF. Please make sure the file is not password-protected or corrupted.');
    }
  };

  const handleGuestTxtChange = async (file: File) => {
    if (!file.name.endsWith('.txt')) {
      setGuestExtractionStatus('error');
      setGuestExtractionMsg('Invalid file format. Please select a valid .txt plain text file.');
      return;
    }
    setGuestTxtFile(file);
    setGuestFileTitle(cleanTitleFromFilename(file.name));
    setGuestExtractionStatus('extracting');
    setGuestExtractionMsg('Reading plain text file...');
    setGuestErrorMsg('');

    try {
      const text = await readTxtFile(file);
      const trimmed = text.trim();
      if (trimmed.length < 100) {
        throw new Error('Text file content is too short. Please provide a file with at least 100 characters of study material.');
      }
      setGuestExtractionStatus('success');
      setGuestExtractionMsg(`Successfully read ${trimmed.length} characters from TXT file.`);
      setGuestExtractedText(trimmed);
    } catch (err: any) {
      console.error(err);
      setGuestExtractionStatus('error');
      setGuestExtractionMsg(err.message || 'Failed to read TXT file content.');
    }
  };

  const checkGuestVideoDuration = async (url: string) => {
    if (!url.trim()) return true;
    setGuestCheckingDuration(true);
    setGuestDurationError(null);
    try {
      const response = await fetch('/api/youtube/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ youtubeUrl: url })
      });
      if (response.ok) {
        const data = await response.json();
        setGuestVideoDurationMin(data.durationMin);
        setGuestYoutubeTitle(data.title || 'YouTube Video Lecture');
        if (data.durationMin > 30) {
          setGuestDurationError("Free Trial Supports Videos Up To 30 Minutes");
          return false;
        }
      } else {
        setGuestYoutubeTitle('YouTube Video Lecture');
      }
    } catch (e) {
      console.error("Duration fetch failed", e);
      setGuestYoutubeTitle('YouTube Video Lecture');
    } finally {
      setGuestCheckingDuration(false);
    }
    return true;
  };

  const handleGuestCreateNotes = async () => {
    if (guestSubmitting) return;

    // Credit limit checks
    const remaining = user.creditsRemaining !== undefined ? user.creditsRemaining : 2;
    if (remaining <= 0) {
      setShowConversionModal(true);
      return;
    }

    // Input Validation
    let sourceText = '';
    let title = '';
    let ytUrl = 'text-source';
    let activeSourceType = guestSourceType;

    if (guestSourceData) {
      activeSourceType = guestSourceData.sourceType;
      if (activeSourceType === 'youtube') {
        if (guestDurationError) {
          setGuestErrorMsg("Please select an educational video of up to 30 minutes.");
          return;
        }
        title = guestSourceData.title || 'YouTube Lecture';
        ytUrl = guestSourceData.youtubeUrl || 'text-source';
      } else {
        title = guestSourceData.title || 'Study Material';
        sourceText = guestSourceData.extractedText || '';
      }
    } else {
      if (guestSourceType === 'youtube') {
        if (!guestYoutubeUrl.trim()) {
          setGuestErrorMsg("Please provide a valid YouTube link.");
          return;
        }
        if (!validateYoutubeUrl(guestYoutubeUrl)) {
          setGuestErrorMsg("Invalid YouTube link format. Please check the URL.");
          return;
        }
        if (guestDurationError) {
          setGuestErrorMsg("Please select an educational video of up to 30 minutes.");
          return;
        }
        title = guestYoutubeTitle.trim() || 'YouTube Lecture';
        ytUrl = guestYoutubeUrl;
      } else if (guestSourceType === 'pdf') {
        if (guestExtractionStatus !== 'success' || !guestExtractedText) {
          setGuestErrorMsg("Please upload a PDF and wait for text extraction to complete successfully.");
          return;
        }
        title = guestFileTitle.trim() || cleanTitleFromFilename(guestPdfFile?.name) || 'Uploaded PDF Notes';
        sourceText = guestExtractedText;
      } else if (guestSourceType === 'txt') {
        if (guestExtractionStatus !== 'success' || !guestExtractedText) {
          setGuestErrorMsg("Please upload a TXT file and wait for text extraction to complete successfully.");
          return;
        }
        title = guestFileTitle.trim() || cleanTitleFromFilename(guestTxtFile?.name) || 'Uploaded TXT Notes';
        sourceText = guestExtractedText;
      } else if (guestSourceType === 'text') {
        const trimmed = guestTextPaste.trim();
        if (!trimmed) {
          setGuestErrorMsg("Please paste some educational text in the input box.");
          return;
        }
        if (trimmed.length < 100) {
          setGuestErrorMsg("Text must be at least 100 characters long to provide enough study context.");
          return;
        }
        title = guestTextTitle.trim() || 'Pasted Study Text';
        sourceText = trimmed;
      }
    }

    setGuestSubmitting(true);
    setGuestErrorMsg('');

    try {
      // Add background Web Worker task
      addTaskToQueue({
        youtubeUrl: ytUrl,
        videoTitle: title,
        language: guestLanguage,
        customLanguageText: guestLanguage === 'Custom' ? guestCustomLanguageText : undefined,
        notesMode: guestNotesMode,
        extractedText: sourceText || undefined,
        studySource: activeSourceType
      });

      // Show immediate success banner
      setGuestSuccessBanner(`✓ Added "${title}" to the background queuing pipeline.`);
      setTimeout(() => setGuestSuccessBanner(''), 5500);

      // Reset inputs
      setGuestSourceData(null);
      setGuestYoutubeUrl('');
      setGuestYoutubeTitle('');
      setGuestTextPaste('');
      setGuestTextTitle('');
      setGuestPdfFile(null);
      setGuestTxtFile(null);
      setGuestFileTitle('');
      setGuestExtractedText('');
      setGuestExtractionStatus('idle');
      setGuestExtractionMsg('');
      setGuestVideoDurationMin(null);
      setGuestDurationError(null);
    } catch (err: any) {
      console.error(err);
      setGuestErrorMsg(err.message || 'An error occurred while creating study notes.');
    } finally {
      setGuestSubmitting(false);
    }
  };



  const fetchGuestNotes = async () => {
    if (!isGuest) return;
    setGuestNotesLoading(true);
    try {
      const response = await fetch('/api/notes/list', {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });
      if (response.ok) {
        const data = await response.json();
        setGuestNotes(data.notes || []);
        setNotesCount(data.totalGenerations !== undefined ? data.totalGenerations : (data.notes?.length || 0));
        if (data.notes && data.notes.length > 0) {
          setSelectedGuestNote(data.notes[data.notes.length - 1]);
        }
        
        // Dynamic profile lookup
        const uRes = await fetch('/api/auth/current', {
          headers: { 
            'Authorization': `Bearer ${localStorage.getItem('token')}`,
            'X-Guest-Fingerprint': localStorage.getItem('guestSessionId') || ''
          }
        });
        if (uRes.ok) {
          const uData = await uRes.json();
          onUpdateUser(uData.user);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setGuestNotesLoading(false);
    }
  };

  useEffect(() => {
    if (isGuest) {
      fetchGuestNotes();
    }
  }, [isGuest]);

  // Handle URL redirect query parameters for PhonePe Payment Processing callbacks
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payment = params.get('payment');
    const plan = params.get('plan');
    const msg = params.get('msg');

    if (payment === 'success') {
      setPaymentAlert({
        type: 'success',
        message: `Congratulations! Your payment was successful and your study plan has been upgraded to ${plan ? plan.toUpperCase() : 'Premium'}!`
      });
      // Update the user profile right away
      fetchNotesQuantity();
      fetch('/api/auth/current', {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      })
      .then(res => res.json())
      .then(uData => {
        if (uData && uData.user) {
          onUpdateUser(uData.user);
        }
      })
      .catch(err => console.error("Error updating user after payment success:", err));

      // Remove query parameters from address bar cleanly
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (payment === 'failed') {
      setPaymentAlert({
        type: 'failed',
        message: msg || 'The payment transaction could not be completed.'
      });
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (payment === 'error') {
      setPaymentAlert({
        type: 'error',
        message: msg || 'An error occurred during transaction processing.'
      });
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  // Check PhonePe Payment Gateway configurations when Billing page is active
  useEffect(() => {
    if (activeTab === 'billing') {
      fetch('/api/payment/phonepe/config')
        .then(res => res.json())
        .then(data => {
          setPhonepeActive(!!data.active);
          if (data.active) {
            setPaymentGateway('phonepe'); // Auto default to secure UPI gateway if active
          } else {
            setPaymentGateway('instant');
          }
        })
        .catch(err => console.error(err));
    }
  }, [activeTab]);

  // Auto-apply pending checkout plan and coupon code if registered or logged in
  useEffect(() => {
    const pendingPlan = localStorage.getItem('pending_checkout_plan');
    if (pendingPlan) {
      setActiveTab('billing');
      setSelectedCheckoutPlan(pendingPlan);
      localStorage.removeItem('pending_checkout_plan');

      const pendingCoupon = localStorage.getItem('pending_coupon');
      if (pendingCoupon) {
        setCheckoutCoupon(pendingCoupon);
        localStorage.removeItem('pending_coupon');

        // Apply coupon immediately
        const planObj = plans.find(p => p.id === pendingPlan);
        const originalPrice = planObj ? planObj.price : 29;
        
        fetch('/api/coupons/apply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: pendingCoupon, planPrice: originalPrice })
        })
          .then(res => res.json())
          .then(data => {
            if (data.success) {
              setAppliedCouponData({
                discount: data.discount,
                finalPrice: data.finalPrice,
                couponCode: data.couponCode
              });
            }
          })
          .catch(err => console.error(err));
      }
    }
  }, [plans]);

  const triggerDownload = (id: string, type: 'academic' | 'handwritten') => {
    void openAuthenticatedNoteDownload(id, type);
  };

  const handleDownloadHandwrittenPDF = async (note: Note) => {
    const targetElement = document.getElementById('handwritten-paper-doc-guest');
    if (!targetElement) {
      triggerDownload(note.id, 'handwritten');
      return;
    }

    const result = await exportElementToPdfSafe(targetElement, {
      filename: `EliteLearnX_${note.title.replace(/[^a-zA-Z0-9]/g, '_')}_Handwritten.pdf`,
      margin: 10,
      useCORS: true,
      letterRendering: true,
    });
    if (!result.ok && result.reason !== 'already_exporting') {
      triggerDownload(note.id, 'handwritten');
    }
  };

  // Background Task Queue State
  const [taskQueue, setTaskQueue] = useState<QueuedTask[]>([]);
  const workerRef = useRef<Worker | null>(null);
  const activeTaskIdRef = useRef<string | null>(null);
  const processedTaskIdsRef = useRef<Set<string>>(new Set());

  // Terminate worker on component unmount
  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
      }
    };
  }, []);

  // FIFO Queue processing trigger
  useEffect(() => {
    const processingTask = taskQueue.find(t => t.status === 'processing');
    if (processingTask) return;

    const nextTask = taskQueue.find(t => t.status === 'idle');
    if (!nextTask) return;

    if (processedTaskIdsRef.current.has(nextTask.id)) return;
    processedTaskIdsRef.current.add(nextTask.id);

    processTask(nextTask);
  }, [taskQueue]);

  const addTaskToQueue = (taskData: {
    youtubeUrl: string;
    videoTitle: string;
    language: 'English' | 'Hindi' | 'Hinglish' | 'Custom';
    customLanguageText?: string;
    notesMode?: 'FAST_HTML' | 'PREMIUM_AI';
    extractedText?: string;
    studySource?: string;
  }) => {
    const newTask: QueuedTask = {
      id: 'task-' + Date.now(),
      youtubeUrl: taskData.youtubeUrl,
      videoTitle: taskData.videoTitle || 'Awaiting Video Info...',
      language: taskData.language,
      customLanguageText: taskData.customLanguageText,
      notesMode: taskData.notesMode,
      status: 'idle',
      statusText: 'Waiting in queue...',
      progress: 0,
      addedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      extractedText: taskData.extractedText,
      studySource: taskData.studySource
    };
    setTaskQueue(prev => [...prev, newTask]);
  };

  const processTask = (task: QueuedTask) => {
    setTaskQueue(prev => prev.map(t => t.id === task.id ? { ...t, status: 'processing', progress: 5, statusText: 'Initializing background thread...' } : t));
    activeTaskIdRef.current = task.id;

    try {
      const workerCode = `
        self.onmessage = async (e) => {
          const { taskId, youtubeUrl, videoTitle, language, notesType, customLanguageText, notesMode, token, origin, fingerprint, extractedText, studySource } = e.data;
          
          try {
            self.postMessage({ taskId, type: 'progress', progress: 15, statusText: 'Extracting timed captions...' });
            
            let progress = 15;
            const interval = setInterval(() => {
              if (progress < 92) {
                progress += Math.floor(Math.random() * 4) + 3;
                if (progress > 92) progress = 92;
                let text = 'Transcribing dialogue logs...';
                if (progress > 35) text = 'Formatting curriculum syllabus sections...';
                if (progress > 60) text = 'Consulting Gemini Core models...';
                if (progress > 80) text = 'Beautifying handwritten topper replicates...';
                self.postMessage({ taskId, type: 'progress', progress, statusText: text });
              }
            }, 900);

            const targetUrl = origin ? (origin + '/api/notes/create') : '/api/notes/create';
            const response = await fetch(targetUrl, {
              method: 'POST',
              headers: { 
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + token,
                'X-Guest-Fingerprint': fingerprint || '',
                'X-Idempotency-Key': taskId
              },
              body: JSON.stringify({
                idempotencyKey: taskId,
                clientRequestId: taskId,
                youtubeUrl,
                videoTitle,
                language,
                notesType,
                customLanguageText,
                notesMode,
                extractedText,
                studySource
              }),
            });
            
            clearInterval(interval);
            const data = await response.json();
            
            if (response.ok) {
              self.postMessage({ taskId, type: 'success', data });
            } else {
              self.postMessage({ taskId, type: 'error', error: data.error || 'Server pipeline error.' });
            }
          } catch (err) {
            self.postMessage({ taskId, type: 'error', error: err.message || 'Worker thread network fail.' });
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const worker = new Worker(URL.createObjectURL(blob));
      workerRef.current = worker;

      worker.onmessage = (e) => {
        const { taskId, type, progress, statusText, error } = e.data;
        if (taskId !== activeTaskIdRef.current) return;

        if (type === 'progress') {
          setTaskQueue(prev => prev.map(t => t.id === taskId ? { ...t, progress, statusText } : t));
        } else if (type === 'success') {
          setTaskQueue(prev => prev.map(t => t.id === taskId ? { ...t, status: 'completed', progress: 100, statusText: '✓ Complete! Saved to cabinet.' } : t));
          fetchNotesQuantity();
          if (isGuest) {
            fetchGuestNotes();
          }
          activeTaskIdRef.current = null;
          if (workerRef.current) {
            workerRef.current.terminate();
            workerRef.current = null;
          }
        } else if (type === 'error') {
          setTaskQueue(prev => prev.map(t => t.id === taskId ? { ...t, status: 'failed', statusText: '✗ Failed: ' + error, error } : t));
          activeTaskIdRef.current = null;
          if (workerRef.current) {
            workerRef.current.terminate();
            workerRef.current = null;
          }
        }
      };

      worker.postMessage({
        taskId: task.id,
        youtubeUrl: task.youtubeUrl,
        videoTitle: task.videoTitle,
        language: task.language,
        notesType: task.notesType,
        customLanguageText: task.customLanguageText,
        notesMode: task.notesMode,
        token: localStorage.getItem('token') || '',
        origin: window.location.origin,
        fingerprint: localStorage.getItem('guestSessionId') || '',
        extractedText: task.extractedText,
        studySource: task.studySource
      });

    } catch (err: any) {
      setTaskQueue(prev => prev.map(t => t.id === task.id ? { ...t, status: 'failed', statusText: 'Worker launch failed: ' + err.message, error: err.message } : t));
      activeTaskIdRef.current = null;
    }
  };

  // Fetch count of notes generated by this user to display quota and sync streak/gamification
  useEffect(() => {
    fetchNotesQuantity();

    const autoStreakSync = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) return;
        const localDate = new Date().toLocaleDateString('en-CA');
        const res = await fetch('/api/gamification/status', {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${token}`,
            'X-Client-Date': localDate
          }
        });
        if (res.ok) {
          const data = await res.json();
          if (data.gamification) {
            onUpdateUser({
              ...user,
              xp: data.gamification.totalXp ?? user.xp,
              totalXp: data.gamification.totalXp ?? user.totalXp,
              todayXp: data.gamification.todayXp ?? user.todayXp,
              currentStreak: data.gamification.currentStreak ?? 0,
              longestStreak: data.gamification.longestStreak ?? 0,
              hasCheckedInToday: data.gamification.hasCheckedInToday,
              globalBestStreak: data.gamification.globalBestStreak
            });
          }
        }
      } catch (err) {
        console.warn("Auto streak sync error:", err);
      }
    };
    autoStreakSync();

    const handleSync = () => {
      fetchNotesQuantity();
      autoStreakSync();
    };
    window.addEventListener('sync-gamification', handleSync);
    window.addEventListener('sync-credits', handleSync);
    return () => {
      window.removeEventListener('sync-gamification', handleSync);
      window.removeEventListener('sync-credits', handleSync);
    };
  }, [activeTab]);

  const fetchNotesQuantity = async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return;

      const headers = { 'Authorization': `Bearer ${token}` };

      // 1. Fetch notes
      let currentNotes: Note[] = [];
      const notesRes = await fetch('/api/notes/list', { headers });
      if (notesRes.ok) {
        const data = await notesRes.json();
        currentNotes = data.notes || [];
        setNotesList(currentNotes);
        setNotesCount(data.totalGenerations !== undefined ? data.totalGenerations : currentNotes.length);
      }

      // 2. Fetch quizzes
      let quizzesList: any[] = [];
      const quizzesRes = await fetch('/api/quiz/my-tests', { headers });
      if (quizzesRes.ok) {
        const data = await quizzesRes.json();
        quizzesList = data.attempts || [];
        setQuizzesCount(quizzesList.length);
      }

      // 3. Fetch flashcards
      let flashcardsList: any[] = [];
      const flashcardsRes = await fetch('/api/flashcards/my-sets', { headers });
      if (flashcardsRes.ok) {
        const data = await flashcardsRes.json();
        flashcardsList = data.flashcardSets || [];
        setFlashcardsCount(flashcardsList.length);
      }

      // 4. Fetch mindmaps
      let mindmapsList: any[] = [];
      const mindmapsRes = await fetch('/api/mindmap/my-maps', { headers });
      if (mindmapsRes.ok) {
        const data = await mindmapsRes.json();
        mindmapsList = data.mindMaps || [];
        setMindmapsCount(mindmapsList.length);
      }

      // 4b. Fetch summary audits
      let auditsList: any[] = [];
      try {
        const auditsRes = await fetch('/api/summary-audits/list', { headers });
        if (auditsRes.ok) {
          const data = await auditsRes.json();
          auditsList = data.audits || [];
          setSummaryAuditsCount(auditsList.length);
        }
      } catch (err) {
        console.error("Failed to fetch audits list in dashboard", err);
      }

      try {
        const analyticsRes = await fetch('/api/summary-audits/analytics', { headers });
        if (analyticsRes.ok) {
          const data = await analyticsRes.json();
          setSummaryAuditsAverage(data.averageScore || 0);
          setSummaryAuditsBest(data.bestScore || 0);
          setSummaryAuditsTrend(data.trend || []);
        }
      } catch (err) {
        console.error("Failed to fetch analytics in dashboard", err);
      }

      // 5. Build recent activities
      const combined: any[] = [];

      currentNotes.forEach(note => {
        combined.push({
          id: note.id,
          type: 'notes',
          title: note.title,
          subtext: `Notes • ${note.notesType || 'Lecture Notes'}`,
          date: new Date(note.date || note.sharedAt || Date.now()),
          iconBg: 'bg-white/10 text-white border-white/20'
        });
      });

      quizzesList.forEach(quiz => {
        combined.push({
          id: quiz.quizId || quiz.id,
          type: 'quiz',
          title: quiz.videoTitle || quiz.quizTitle || 'Practice Quiz',
          subtext: `Quiz • Score: ${quiz.score}/${quiz.totalQuestions}`,
          date: new Date(quiz.completedAt || Date.now()),
          iconBg: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20'
        });
      });

      flashcardsList.forEach(set => {
        combined.push({
          id: set.id,
          type: 'flashcard',
          title: set.title || 'Flashcards Set',
          subtext: `Flashcards • ${set.cardCount || 0} cards`,
          date: new Date(set.createdAt || Date.now()),
          iconBg: 'bg-amber-500/10 text-amber-400 border-amber-500/20'
        });
      });

      mindmapsList.forEach(map => {
        combined.push({
          id: map.id,
          type: 'mindmap',
          title: map.title || map.videoTitle || 'Concept Mind Map',
          subtext: `Mind Map • Interactive nodes`,
          date: new Date(map.createdAt || Date.now()),
          iconBg: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20'
        });
      });

      auditsList.forEach(audit => {
        combined.push({
          id: audit.id,
          type: 'summary-audit',
          title: `Summary Auditor Check`,
          subtext: `Understanding Audit • Score: ${audit.overallScore}%`,
          date: new Date(audit.createdAt || Date.now()),
          iconBg: 'bg-pink-500/10 text-pink-400 border-pink-500/20'
        });
      });

      // Sort by date descending
      combined.sort((a, b) => b.date.getTime() - a.date.getTime());
      setRecentActivities(combined);

      // Fetch latest profile/credits information from the server
      const uRes = await fetch('/api/auth/current', { headers });
      if (uRes.ok) {
        const uData = await uRes.json();
        onUpdateUser(uData.user);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg('');
    try {
      const response = await fetch('/api/auth/update-profile', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ name, email }),
      });
      const data = await response.json();
      if (response.ok) {
        onUpdateUser(data.user);
        setProfileMsg('✓ Study profile updated successfully.');
      } else {
        setProfileMsg(data.error || 'Failed to update user profile.');
      }
    } catch (err) {
      setProfileMsg('Error updating study profile.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg('');
    if (passwordForm.next !== passwordForm.confirm) {
      setPasswordMsg('✗ Confirm password does not match.');
      return;
    }
    const passCheck = validateStrongPassword(passwordForm.next);
    if (!passCheck.isValid) {
      setPasswordMsg(`✗ ${passCheck.error || 'Password must meet security requirements.'}`);
      return;
    }
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(passwordForm),
      });
      const data = await response.json();
      if (response.ok) {
        setPasswordMsg('✓ Study passcode updated successfully! Logging out for security...');
        setPasswordForm({ current: '', next: '', confirm: '' });
        setTimeout(() => {
          onLogout('Password changed successfully. Please sign in with your new password.');
        }, 1200);
      } else {
        setPasswordMsg(data.error || 'Failed to update passcode.');
      }
    } catch (err) {
      setPasswordMsg('Error updating password.');
    }
  };

  // Reset password form fields whenever activeTab switches away from profile
  useEffect(() => {
    if (activeTab !== 'profile') {
      setPasswordForm({ current: '', next: '', confirm: '' });
      setPasswordMsg('');
    }
  }, [activeTab]);

  useEffect(() => {
    if (USE_SUPABASE) {
      console.log("SIDEBAR_CREDIT_SOURCE_SUPABASE");
    }
    if (user && user.creditsRemaining !== undefined) {
      console.log("CREDIT_UI_REFRESHED", user.creditsRemaining);
    }
  }, [user?.creditsRemaining]);

  // Find user's active plan limits
  const userPlan = plans.find(p => p.name.toLowerCase().includes(user.plan.toLowerCase())) || plans[0] || { noteLimit: 3, pdfLimit: 3, handwrittenLimit: 3 };

  if (isGuest) {
    const guestMax = user.totalGranted && user.totalGranted > 0 ? user.totalGranted : (guestTrialCredits || 2);
    const remainingVal = user.creditsRemaining !== undefined ? user.creditsRemaining : guestMax;
    const generatedVal = Math.max(0, guestMax - remainingVal);
    
    return (
      <div className="min-h-screen bg-[#030206] flex flex-col items-center justify-start text-white text-left font-sans w-full relative overflow-x-hidden pb-16" id="guest-dashboard">
        
        {/* Subtle top glow background */}
        <div 
          style={{ background: `radial-gradient(circle at 50% 0%, ${brandTheme.primary}18 0%, ${brandTheme.secondary}08 40%, transparent 70%)` }}
          className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-[500px] rounded-full blur-[120px] pointer-events-none" 
        />

        {/* GUEST MAIN CONTAINER */}
        <main className="max-w-7xl w-full px-4 sm:px-6 py-10 space-y-8 z-10 relative">
          
          {/* 2. HERO */}
          <div className="text-center space-y-3.5">
            <div 
              style={{ backgroundColor: `${brandTheme.primary}18`, borderColor: `${brandTheme.primary}35`, color: brandTheme.primary }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border text-[10px] font-mono uppercase tracking-widest font-bold mx-auto font-sans"
            >
              <Sparkles className="h-3 w-3 animate-pulse" /> Free Trial Workspace
            </div>
            <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white font-display text-center leading-tight">
              Try <span style={{ color: brandTheme.primary }}>{brandName} Notes</span> Free
            </h1>
            <p className="text-zinc-400 text-xs sm:text-sm leading-relaxed max-w-xl mx-auto font-sans text-center">
              Convert YouTube lectures, PDFs, TXT files, and pasted text into AI study notes instantly. No credit card required.
            </p>
          </div>

          {/* 6. STATS CARDS */}
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-3 w-full">
            <div className="rounded-2xl border border-white/5 bg-[#0b0a10]/50 backdrop-blur-xl p-5 flex flex-col justify-between hover:border-white/20 transition-all duration-300" id="guest-stat-credits">
              <span style={{ color: brandTheme.primary }} className="text-[10px] uppercase font-mono tracking-widest font-bold block leading-none">Credits Left</span>
              <p className="text-3xl font-black text-white mt-3 font-mono">
                {remainingVal} / {guestMax}
              </p>
              <span className="text-[10px] text-zinc-500 font-mono mt-2">1 click = 1 trial balance</span>
            </div>
            
            <div className="rounded-2xl border border-white/5 bg-[#0b0a10]/50 backdrop-blur-xl p-5 flex flex-col justify-between hover:border-white/20 transition-all duration-300" id="guest-stat-length">
              <span style={{ color: brandTheme.secondary }} className="text-[10px] uppercase font-mono tracking-widest font-bold block leading-none">Max Video Length</span>
              <p className="text-3xl font-black text-white mt-3 font-mono">
                30 Min
              </p>
              <span className="text-[10px] text-zinc-500 font-mono mt-2">Restricted for trial sessions</span>
            </div>

            <div className="rounded-2xl border border-white/5 bg-[#0b0a10]/50 backdrop-blur-xl p-5 flex flex-col justify-between hover:border-white/20 transition-all duration-300" id="guest-stat-generated">
              <span className="text-[10px] uppercase font-mono tracking-widest text-zinc-300 font-bold block leading-none">Notes Generated</span>
              <p className="text-3xl font-black text-white mt-3 font-mono">
                {generatedVal} / {guestMax}
              </p>
              <span className="text-[10px] text-zinc-500 font-mono mt-2 font-sans">Saves active temporarily</span>
            </div>
          </div>

          {/* 7. TRUST POINTS */}
          <div className="flex flex-wrap justify-center items-center gap-2 max-w-xl mx-auto">
            <span className="text-[10px] font-mono font-bold bg-[#110e1a] border border-white/10 text-zinc-300 px-3 py-1 rounded-full">
              No card required
            </span>
            <span className="text-[10px] font-mono font-bold bg-[#110e1a] border border-white/10 text-zinc-300 px-3 py-1 rounded-full">
              Free trial
            </span>
            <span className="text-[10px] font-mono font-bold bg-[#110e1a] border border-white/10 text-zinc-300 px-3 py-1 rounded-full">
              AI handwritten notes
            </span>
            <span className="text-[10px] font-mono font-bold bg-[#110e1a] border border-white/10 text-zinc-300 px-3 py-1 rounded-full">
              PDF/TXT supported
            </span>
          </div>

          {/* 3. SOURCE SELECTOR & INPUT AREA GLASS CARD */}
          <div className="bg-[#0b0a10]/70 backdrop-blur-2xl border border-white/5 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl relative" id="guest-source-card-section">
            <div 
              style={{ backgroundColor: `${brandTheme.primary}08` }}
              className="absolute top-0 right-0 w-32 h-32 rounded-full blur-3xl pointer-events-none" 
            />
            
            <div className="border-b border-white/5 pb-4">
              <h3 className="text-lg font-bold text-white font-display">Choose Study Source</h3>
              <p className="text-xs text-zinc-400 mt-1">Select your input method to compile premium synthesized materials.</p>
            </div>

            <SourceSelector
              token={localStorage.getItem('token') || localStorage.getItem('guest_token') || ''}
              onChange={(data) => {
                setGuestSourceData(data);
                if (data) {
                  setGuestFileTitle(data.title);
                  if (data.sourceType === 'youtube' && data.youtubeUrl) {
                    setGuestYoutubeUrl(data.youtubeUrl);
                    setGuestYoutubeTitle(data.title);
                    checkGuestVideoDuration(data.youtubeUrl);
                  } else {
                    setGuestYoutubeUrl('');
                  }
                } else {
                  setGuestYoutubeUrl('');
                  setGuestYoutubeTitle('');
                }
              }}
              initialData={guestSourceData}
              onError={(err) => setGuestErrorMsg(err || '')}
            />

            {/* AI CONFIGURATION SELECTION PANEL */}
            <div className="p-5 rounded-2xl bg-zinc-950/30 border border-white/5 grid grid-cols-1 md:grid-cols-3 gap-4" id="guest-ai-configuration">
              {/* Language */}
              <div>
                <label className="text-[10px] uppercase tracking-wider font-mono text-zinc-500 block mb-1.5 font-bold">Language Layout</label>
                <LanguageSelector
                  value={guestLanguage}
                  customText={guestCustomLanguageText}
                  onChange={(l, custom) => {
                    setGuestLanguage(l as any);
                    if (custom !== undefined) setGuestCustomLanguageText(custom);
                  }}
                  variant="compact"
                />
              </div>



              {/* AI Models Mode */}
              <div>
                <label className="text-[10px] uppercase tracking-wider font-mono text-zinc-500 block mb-1.5 font-bold">AI Compute Model</label>
                <div className="grid grid-cols-2 gap-2 h-[38px]">
                  <button
                    type="button"
                    onClick={() => setGuestNotesMode('PREMIUM_AI')}
                    style={guestNotesMode === 'PREMIUM_AI' ? { borderColor: brandTheme.primary, backgroundColor: `${brandTheme.primary}18`, color: '#ffffff' } : {}}
                    className={`rounded-xl border font-bold text-[11px] transition-all cursor-pointer flex items-center justify-center ${
                      guestNotesMode === 'PREMIUM_AI'
                        ? ''
                        : 'border-white/5 bg-[#0d0a15]/30 text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    Premium AI
                  </button>
                  <button
                    type="button"
                    onClick={() => setGuestNotesMode('FAST_HTML')}
                    style={guestNotesMode === 'FAST_HTML' ? { borderColor: brandTheme.primary, backgroundColor: `${brandTheme.primary}18`, color: '#ffffff' } : {}}
                    className={`rounded-xl border font-bold text-[11px] transition-all cursor-pointer flex items-center justify-center ${
                      guestNotesMode === 'FAST_HTML'
                        ? ''
                        : 'border-white/5 bg-[#0d0a15]/30 text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    Ultra Fast
                  </button>
                </div>
              </div>
            </div>

            {/* NOTIFICATIONS AND CTA BUTTON */}
            <div className="space-y-4" id="guest-cta-and-banners">
              {guestErrorMsg && (
                <div className="p-3.5 rounded-xl bg-red-950/20 border border-red-500/20 text-red-400 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{guestErrorMsg}</span>
                </div>
              )}

              {guestSuccessBanner && (
                <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/20 text-emerald-400 text-xs font-bold flex items-center gap-2">
                  <CheckIcon className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{guestSuccessBanner}</span>
                </div>
              )}

              {/* 5. CTA BUTTON */}
              <button
                type="button"
                onClick={guestSubmitting || guestCheckingDuration ? undefined : handleGuestCreateNotes}
                disabled={guestSubmitting || guestCheckingDuration}
                style={brandTheme.primaryBtn}
                className="w-full py-4 text-xs font-black tracking-widest uppercase rounded-2xl cursor-pointer transition-all shadow-xl hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:pointer-events-none text-center font-display flex items-center justify-center gap-2"
                id="btn-guest-generate-notes"
              >
                {guestSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                    <span>Processing Lecture Guides...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Generate Free Study Notes</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* ACTIVE GENERATED STUDY NOTES VIEW */}
          {guestNotes && guestNotes.length > 0 && selectedGuestNote && (
            <div className="bg-[#0b0a10]/70 backdrop-blur-2xl border border-white/5 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl relative animate-fade-in animate-duration-300" id="guest-active-note-section">
              
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between border-b border-white/5 pb-5 gap-4">
                <div>
                  <span style={{ color: brandTheme.primary }} className="text-[10px] font-mono font-black uppercase tracking-widest block leading-none">ACTIVE STUDY GUIDE DRAFT</span>
                  <h3 className="text-xl font-bold text-white mt-2 font-display">{selectedGuestNote.title}</h3>
                </div>
                
                {/* Download Actions */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    onClick={() => triggerDownload(selectedGuestNote.id, 'academic')}
                    className="flex items-center gap-1.5 bg-zinc-900/60 hover:bg-zinc-800 text-zinc-300 font-bold text-xs py-2.5 px-4 rounded-xl cursor-pointer transition-all border border-white/5"
                  >
                    <Download className="h-3.5 w-3.5" /> Study PDF
                  </button>
                  <button
                    onClick={() => handleDownloadHandwrittenPDF(selectedGuestNote)}
                    style={brandTheme.primaryBtn}
                    className="flex items-center gap-1.5 font-bold text-xs py-2.5 px-4 rounded-xl cursor-pointer transition-all shadow-lg hover:brightness-110 font-sans"
                  >
                    <Printer className="h-3.5 w-3.5" /> Handwritten Doc
                  </button>
                </div>
              </div>

              {/* Persistent Sign up Call-To-Action Banner */}
              <div 
                style={{ backgroundColor: `${brandTheme.primary}12`, borderColor: `${brandTheme.primary}30` }}
                className="p-5 rounded-2xl border text-center md:text-left flex flex-col md:flex-row items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-white flex items-center justify-center md:justify-start gap-1.5 font-display">
                    <Sparkles style={{ color: brandTheme.primary }} className="h-4 w-4 animate-pulse" /> Save Study Materials Permanently
                  </h4>
                  <p className="text-xs text-zinc-400 leading-relaxed font-sans">
                    Create a free personal profile to preserve active lecture histories, study aids, and claim 3 free credits instantly!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    localStorage.setItem('registeredFromPopup', 'true');
                    localStorage.removeItem('token');
                    if (onNavigate) onNavigate('register');
                  }}
                  style={brandTheme.primaryBtn}
                  className="px-5 py-2.5 font-black text-xs rounded-xl cursor-pointer shadow-md transition-all whitespace-nowrap font-display hover:brightness-110"
                >
                  Register Account Now
                </button>
              </div>

              {/* View Study Mode Tabs */}
              <div className="flex border-b border-white/5">
                <button
                  onClick={() => setGuestStudyMode('markdown')}
                  style={guestStudyMode === 'markdown' ? { borderColor: brandTheme.primary, color: '#ffffff' } : {}}
                  className={`px-4 py-2.5 text-xs font-bold transition-all border-b-2 cursor-pointer font-sans ${guestStudyMode === 'markdown' ? '' : 'border-transparent text-zinc-500 hover:text-zinc-300'}`}
                >
                  Markdown Companion
                </button>
                <button
                  onClick={() => setGuestStudyMode('handwritten')}
                  style={guestStudyMode === 'handwritten' ? { borderColor: brandTheme.primary, color: '#ffffff' } : {}}
                  className={`px-4 py-2.5 text-xs font-bold transition-all border-b-2 cursor-pointer font-sans ${guestStudyMode === 'handwritten' ? '' : 'border-transparent text-zinc-500 hover:text-zinc-300'}`}
                >
                  AI Handwritten Paper View
                </button>
              </div>

              {/* Reader Viewport */}
              <div className="mt-4 w-full">
                {guestStudyMode === 'markdown' ? (
                  <div className="rounded-2xl border border-white/5 bg-zinc-950/45 p-6 sm:p-8 space-y-4 max-h-[600px] overflow-y-auto w-full" id="guest-viewer-md">
                    <div className="text-zinc-300 text-sm leading-relaxed font-sans text-left w-full overflow-hidden">
                      <Markdown
                        remarkPlugins={[remarkGfm, remarkMath]}
                        rehypePlugins={[rehypeRaw, [rehypeKatex, { strict: false }]]}
                        components={{
                          h1: ({node, ...props}) => <h1 className="text-2xl font-extrabold text-white mt-6 mb-3 border-b border-white/5 pb-2 font-display" {...props} />,
                          h2: ({node, ...props}) => <h2 className="text-xl font-bold text-white mt-5 mb-2.5 font-display" {...props} />,
                          h3: ({node, ...props}) => <h3 style={{ color: brandTheme.primary }} className="text-lg font-bold mt-4 mb-2 font-display" {...props} />,
                          p: ({node, ...props}) => <p className="text-zinc-300 text-sm leading-relaxed mb-4 font-sans" {...props} />,
                          ul: ({node, ...props}) => <ul className="list-disc pl-5 space-y-2 mb-4 text-zinc-300 text-sm" {...props} />,
                          ol: ({node, ...props}) => <ol className="list-decimal pl-5 space-y-2 mb-4 text-zinc-300 text-sm" {...props} />,
                          li: ({node, ...props}) => <li className="text-zinc-300 text-sm pl-1 font-sans" {...props} />,
                          blockquote: ({node, ...props}) => <blockquote style={{ borderLeftColor: brandTheme.primary }} className="border-l-4 bg-white/5 px-4 py-3 my-4 rounded-r-xl text-zinc-300 italic text-sm font-sans" {...props} />,
                          code: ({node, inline, className, children, ...props} : any) => <code className="bg-black/50 text-white px-1.5 py-0.5 rounded font-mono text-xs border border-white/5" {...props}>{children}</code>,
                          table: ({node, ...props}) => (
                            <div className="overflow-x-auto my-6 rounded-2xl border border-white/5 w-full">
                              <table className="min-w-full divide-y divide-white/5 text-left text-xs text-zinc-300" {...props} />
                            </div>
                          ),
                          thead: ({node, ...props}) => <thead className="bg-[#18181b]/50 text-white uppercase font-mono tracking-wider text-[10px]" {...props} />,
                          tbody: ({node, ...props}) => <tbody className="divide-y divide-white/5 bg-black/10" {...props} />,
                          tr: ({node, ...props}) => <tr className="hover:bg-white/5 transition-colors" {...props} />,
                          th: ({node, ...props}) => <th className="px-4 py-3 font-semibold" {...props} />,
                          td: ({node, ...props}) => <td className="px-4 py-3 font-mono" {...props} />,
                        }}
                      >
                        {normalizeNotesContent(selectedGuestNote.notesText)}
                      </Markdown>
                    </div>
                  </div>
                ) : (
                  <div className="w-full rounded-2xl overflow-hidden border border-white/5 bg-[#0e0c15] shadow-2xl">
                    <iframe 
                      srcDoc={selectedGuestNote.handwrittenText || undefined}
                      className="w-full h-[600px] border-0 block"
                      title="Handwritten Study Notes Preview"
                      loading="lazy"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SWITCH BETWEEN MULTIPLE NOTES SESSIONS */}
          {guestNotes && guestNotes.length > 1 && (
            <div className="bg-[#0b0a10]/50 border border-white/5 rounded-2xl p-4.5 space-y-3 shadow-xl">
              <span className="text-[10px] font-mono tracking-wider text-zinc-500 block font-bold leading-none uppercase">SWITCH BETWEEN TRIAL LECTURES</span>
              <div className="flex flex-wrap gap-2 text-xs font-semibold">
                {guestNotes.map((n, i) => (
                  <button
                    key={n.id}
                    onClick={() => setSelectedGuestNote(n)}
                    style={selectedGuestNote?.id === n.id ? { borderColor: brandTheme.primary, backgroundColor: `${brandTheme.primary}18`, color: '#ffffff' } : {}}
                    className={`px-3 py-2 rounded-xl border cursor-pointer font-sans transition-all text-xs ${selectedGuestNote?.id === n.id ? '' : 'bg-transparent text-zinc-400 border-white/5 hover:text-white hover:border-white/10'}`}
                  >
                    Lecture Study Guide #{i + 1}: {n.title.substring(0, 30)}...
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ACTIVE QUEUING BACKGROUND TASK INDICATORS */}
          {taskQueue.length > 0 && (
            <div className="bg-[#0b0a10]/50 border border-white/5 rounded-2xl p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
                <span style={{ color: brandTheme.secondary }} className="text-xs font-mono font-bold uppercase tracking-wider">Background Compilation Pipeline</span>
                <span className="text-[10px] font-mono text-zinc-500">{taskQueue.length} Active Tasks</span>
              </div>
              <div className="space-y-3">
                {taskQueue.map((task) => (
                  <div key={task.id} className="p-3 bg-zinc-950/45 border border-white/5 rounded-xl flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Loader2 style={{ color: brandTheme.primary }} className="h-3.5 w-3.5 animate-spin" />
                        <span className="text-xs font-bold text-white truncate">{task.videoTitle}</span>
                      </div>
                      <p className="text-[10px] text-zinc-500 mt-1 pl-5">Status: {task.statusText} ({task.progress}%)</p>
                    </div>
                    <div className="shrink-0 font-mono text-[10px] text-zinc-500">
                      {task.addedAt}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>

        {/* 8. CONVERSION OVERLAY MODAL */}
        {showConversionModal && (
          <div className="fixed inset-0 bg-black/65 backdrop-blur-md flex items-center justify-center p-4 z-50">
            <div className="bg-[#0d0a15]/85 backdrop-blur-2xl border border-white/10 p-6 sm:p-8 rounded-3xl max-w-md w-full text-center space-y-6 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] relative">
              <button
                type="button"
                onClick={() => setShowConversionModal(false)}
                className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-white/5 text-zinc-400 hover:text-white transition-all cursor-pointer"
              >
                <X className="h-4.5 w-4.5" />
              </button>

              <div 
                style={brandTheme.primaryBtn}
                className="h-14 w-14 rounded-2xl flex items-center justify-center mx-auto shadow-lg shadow-indigo-500/20 animate-bounce"
              >
                <Sparkles className="h-7 w-7" />
              </div>

              <div className="space-y-2">
                <h3 className="text-xl font-black text-white font-display">Trial Balance Limit Reached</h3>
                <p className="text-xs text-zinc-400 leading-relaxed font-sans">
                  You have consumed all of your guest trial credits ({guestMax}). Sign up for a free perpetual profile to continue synthesis!
                </p>
              </div>

              <div className="bg-[#141724]/70 backdrop-blur-md rounded-2xl p-4 text-left border border-white/10 space-y-2.5">
                <h4 style={{ color: brandTheme.primary }} className="text-[10px] uppercase font-mono tracking-wider font-bold leading-none">Registering unlocks:</h4>
                <ul className="space-y-2 text-xs">
                  <li className="flex items-center gap-2 text-zinc-300">
                    <Check style={{ color: brandTheme.primary }} className="h-3.5 w-3.5 shrink-0" />
                    <span>3 complimentary credits instantly</span>
                  </li>
                  <li className="flex items-center gap-2 text-zinc-300">
                    <Check style={{ color: brandTheme.primary }} className="h-3.5 w-3.5 shrink-0" />
                    <span>Perpetual history cloud storage</span>
                  </li>
                  <li className="flex items-center gap-2 text-zinc-300">
                    <Check style={{ color: brandTheme.primary }} className="h-3.5 w-3.5 shrink-0" />
                    <span>Full uploads for PDF slides and text files</span>
                  </li>
                  <li className="flex items-center gap-2 text-zinc-300">
                    <Check style={{ color: brandTheme.primary }} className="h-3.5 w-3.5 shrink-0" />
                    <span>Access to our interactive AI Study Chat</span>
                  </li>
                </ul>
              </div>

              <button
                type="button"
                onClick={() => {
                  localStorage.setItem('registeredFromPopup', 'true');
                  localStorage.removeItem('token');
                  if (onNavigate) onNavigate('register');
                }}
                style={brandTheme.primaryBtn}
                className="w-full py-3.5 font-black text-xs uppercase tracking-widest rounded-xl shadow-lg transition-all cursor-pointer hover:brightness-110"
              >
                Create Account & Save Notes
              </button>
            </div>
          </div>
        )}

      </div>
    );
  }



  return (
    <div 
      className="min-h-[calc(100vh-4rem)] bg-[#09090b] text-zinc-100 flex flex-col md:flex-row relative" 
      id="dashboard-container"
      style={{
        ['--brand-primary' as any]: primaryColor,
        ['--brand-secondary' as any]: secondaryColor
      }}
    >
      
      {/* Mobile Drawer Trigger Bar */}
      <div className="md:hidden flex items-center justify-between bg-[#09090b] px-4 py-3 border-b border-zinc-800/80">
        <div className="flex items-center gap-2 min-w-0">
          <div 
            style={{ backgroundColor: primaryColor }}
            className="h-6 w-6 rounded flex items-center justify-center font-black text-white text-[11px] shrink-0"
          >
            {brandName.charAt(0).toUpperCase()}
          </div>
          <span className="text-sm font-bold text-white tracking-tight truncate max-w-[170px]">
            {brandName}
          </span>
        </div>
        <button 
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="text-zinc-400 hover:text-white cursor-pointer p-1"
        >
          {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Sidebar Navigation */}
      <aside className={`
        absolute md:relative inset-y-0 left-0 z-40 w-64 border-r border-zinc-800/80 bg-[#09090b] p-4 flex flex-col justify-between transition-transform duration-200 ease-in-out
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `} id="dashboard-sidebar">
        
        <div className="space-y-6">
          {/* Logo & Branding */}
          <div className="flex items-center gap-2.5 px-2 py-1">
            <div 
              style={{ backgroundColor: `${brandTheme.primary}18`, borderColor: `${brandTheme.primary}35`, color: brandTheme.primary }}
              className="p-1.5 rounded-lg border"
            >
              <BookOpen className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold text-white tracking-tight font-sans">{brandName} <span style={{ backgroundColor: `${brandTheme.primary}18`, borderColor: `${brandTheme.primary}35`, color: brandTheme.primary }} className="text-[10px] font-mono font-normal px-1.5 py-0.5 rounded border ml-1">AI</span></span>
          </div>

          <nav className="space-y-1">
            <div className="px-2 pb-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-zinc-500">Core Navigation</div>

            <button
              onClick={() => { setActiveTab('overview'); setSidebarOpen(false); }}
              style={getNavActiveStyle('overview')}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'overview' ? 'bg-zinc-800 text-white font-semibold border border-zinc-700/60 shadow-sm' : 'text-[#625F58] dark:text-zinc-400 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-zinc-800/40 hover:text-[#171613] dark:hover:text-zinc-200'}`}
            >
              <Activity style={getNavIconStyle('overview')} className={`h-4 w-4 shrink-0 ${activeTab === 'overview' ? 'text-white' : 'text-zinc-500'}`} />
              Dashboard
            </button>



            <button
              onClick={() => { setActiveTab('create'); setSidebarOpen(false); }}
              style={getNavActiveStyle('create')}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'create' ? 'bg-zinc-800 text-white font-semibold border border-zinc-700/60 shadow-sm' : 'text-[#625F58] dark:text-zinc-400 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-zinc-800/40 hover:text-[#171613] dark:hover:text-zinc-200'}`}
              id="btn-tab-create"
            >
              <PlusCircle style={getNavIconStyle('create')} className={`h-4 w-4 shrink-0 ${activeTab === 'create' ? 'text-white' : 'text-zinc-500'}`} />
              Create AI Notes
            </button>



            <button
              onClick={() => { setActiveTab('my-notes'); setSidebarOpen(false); }}
              style={getNavActiveStyle('my-notes')}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'my-notes' ? 'bg-zinc-800 text-white font-semibold border border-zinc-700/60 shadow-sm' : 'text-[#625F58] dark:text-zinc-400 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-zinc-800/40 hover:text-[#171613] dark:hover:text-zinc-200'}`}
              id="btn-tab-notes"
            >
              <BookOpen style={getNavIconStyle('my-notes')} className={`h-4 w-4 shrink-0 ${activeTab === 'my-notes' ? 'text-white' : 'text-zinc-500'}`} />
              My Notes
            </button>

            <button
              onClick={() => { setActiveTab('summary-auditor'); setSidebarOpen(false); }}
              style={getNavActiveStyle('summary-auditor')}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'summary-auditor' ? 'bg-zinc-800 text-white font-semibold border border-zinc-700/60 shadow-sm' : 'text-[#625F58] dark:text-zinc-400 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-zinc-800/40 hover:text-[#171613] dark:hover:text-zinc-200'}`}
              id="btn-tab-summary-auditor"
            >
              <Sparkles style={getNavIconStyle('summary-auditor')} className={`h-4 w-4 shrink-0 ${activeTab === 'summary-auditor' ? 'text-white' : 'text-zinc-500'}`} />
              Summary Audit
            </button>

            <button
              onClick={() => { setActiveTab('my-tests'); setSidebarOpen(false); }}
              style={getNavActiveStyle('my-tests')}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'my-tests' ? 'bg-zinc-800 text-white font-semibold border border-zinc-700/60 shadow-sm' : 'text-[#625F58] dark:text-zinc-400 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-zinc-800/40 hover:text-[#171613] dark:hover:text-zinc-200'}`}
              id="btn-tab-tests"
            >
              <HelpCircle style={getNavIconStyle('my-tests')} className={`h-4 w-4 shrink-0 ${activeTab === 'my-tests' ? 'text-white' : 'text-zinc-500'}`} />
              My Quizzes
            </button>

            <button
              onClick={() => { setActiveTab('my-flashcards'); setSidebarOpen(false); }}
              style={getNavActiveStyle('my-flashcards')}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'my-flashcards' ? 'bg-zinc-800 text-white font-semibold border border-zinc-700/60 shadow-sm' : 'text-[#625F58] dark:text-zinc-400 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-zinc-800/40 hover:text-[#171613] dark:hover:text-zinc-200'}`}
              id="btn-tab-flashcards"
            >
              <Layers style={getNavIconStyle('my-flashcards')} className={`h-4 w-4 shrink-0 ${activeTab === 'my-flashcards' ? 'text-white' : 'text-zinc-500'}`} />
              Flashcards
            </button>

            <button
              onClick={() => { setActiveTab('weak-topics'); setSidebarOpen(false); }}
              style={getNavActiveStyle('weak-topics')}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'weak-topics' ? 'bg-zinc-800 text-white font-semibold border border-zinc-700/60 shadow-sm' : 'text-[#625F58] dark:text-zinc-400 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-zinc-800/40 hover:text-[#171613] dark:hover:text-zinc-200'}`}
              id="btn-tab-weak-topics"
            >
              <Brain style={getNavIconStyle('weak-topics')} className={`h-4 w-4 shrink-0 ${activeTab === 'weak-topics' ? 'text-white' : 'text-zinc-500'}`} />
              My Weak Topics
              <span className="text-[8px] bg-zinc-800 text-zinc-400 border border-zinc-700 px-1.5 py-0.2 rounded ml-auto font-mono">Diag</span>
            </button>

            <button
              onClick={() => { setActiveTab('my-maps'); setSidebarOpen(false); }}
              style={getNavActiveStyle('my-maps')}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'my-maps' ? 'bg-zinc-800 text-white font-semibold border border-zinc-700/60 shadow-sm' : 'text-[#625F58] dark:text-zinc-400 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-zinc-800/40 hover:text-[#171613] dark:hover:text-zinc-200'}`}
              id="btn-tab-maps"
            >
              <Network style={getNavIconStyle('my-maps')} className={`h-4 w-4 shrink-0 ${activeTab === 'my-maps' ? 'text-white' : 'text-zinc-500'}`} />
              Mind Maps
            </button>

            <div className="px-2 pt-4 pb-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-zinc-500">Account</div>

            <button
              onClick={() => { setActiveTab('credit-history'); setSidebarOpen(false); }}
              style={getNavActiveStyle('credit-history')}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'credit-history' ? 'bg-zinc-800 text-white font-semibold border border-zinc-700/60 shadow-sm' : 'text-[#625F58] dark:text-zinc-400 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-zinc-800/40 hover:text-[#171613] dark:hover:text-zinc-200'}`}
              id="btn-tab-credit-history"
            >
              <History style={getNavIconStyle('credit-history')} className={`h-4 w-4 shrink-0 ${activeTab === 'credit-history' ? 'text-white' : 'text-zinc-500'}`} />
              History
            </button>



            <button
              onClick={() => { setActiveTab('gamification'); setSidebarOpen(false); }}
              style={getNavActiveStyle('gamification')}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'gamification' ? 'bg-zinc-800 text-white font-semibold border border-zinc-700/60 shadow-sm' : 'text-[#625F58] dark:text-zinc-400 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-zinc-800/40 hover:text-[#171613] dark:hover:text-zinc-200'}`}
              id="btn-tab-gamification"
            >
              <Trophy style={getNavIconStyle('gamification')} className={`h-4 w-4 shrink-0 ${activeTab === 'gamification' ? 'text-white' : 'text-zinc-500'}`} />
              Achievements
            </button>

            <button
              onClick={() => { setActiveTab('profile'); setSidebarOpen(false); }}
              style={getNavActiveStyle('profile')}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'profile' ? 'bg-zinc-800 text-white font-semibold border border-zinc-700/60 shadow-sm' : 'text-[#625F58] dark:text-zinc-400 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-zinc-800/40 hover:text-[#171613] dark:hover:text-zinc-200'}`}
              id="btn-tab-profile"
            >
              <Settings style={getNavIconStyle('profile')} className={`h-4 w-4 shrink-0 ${activeTab === 'profile' ? 'text-white' : 'text-zinc-500'}`} />
              Settings
            </button>

            <button
              onClick={() => { setActiveTab('billing'); setSidebarOpen(false); }}
              style={getNavActiveStyle('billing')}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'billing' ? 'bg-zinc-800 text-white font-semibold border border-zinc-700/60 shadow-sm' : 'text-[#625F58] dark:text-zinc-400 hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-zinc-800/40 hover:text-[#171613] dark:hover:text-zinc-200'}`}
              id="btn-tab-billing"
            >
              <CreditCard style={getNavIconStyle('billing')} className={`h-4 w-4 shrink-0 ${activeTab === 'billing' ? 'text-white' : 'text-zinc-500'}`} />
              Plans & Billings
            </button>



            {/* Admin Exclusive Segment */}
            {user.role === 'admin' && (
              <div className="mt-4 pt-3 border-t border-zinc-800">
                <button
                  onClick={() => { setActiveTab('admin'); setSidebarOpen(false); }}
                  className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer text-left ${activeTab === 'admin' ? 'bg-red-950/40 text-red-300 border border-red-800/50' : 'text-zinc-400 hover:bg-zinc-800/40'}`}
                  id="btn-tab-admin"
                >
                  <Settings className="h-4 w-4 text-red-400 shrink-0" />
                  SaaS Admin Terminal
                </button>
              </div>
            )}
          </nav>

          {/* Background worker queue list in sidebar */}
          {taskQueue.length > 0 && (
            <div className="mt-4 pt-4 border-t border-zinc-800 text-left">
              <span className="text-[10px] uppercase tracking-wider font-semibold font-mono text-zinc-500 block mb-2 px-1">
                Recent Tasks
              </span>
              <div className="space-y-1.5 max-h-[140px] overflow-y-auto pr-1">
                {taskQueue.map(t => {
                  const isProcessing = t.status === 'processing';
                  const isFailed = t.status === 'failed';
                  const isCompleted = t.status === 'completed';
                  return (
                    <div key={t.id} className="p-2 bg-zinc-900/60 border border-zinc-800 rounded-lg text-left">
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-[10px] font-medium text-zinc-300 truncate max-w-[130px] block" title={t.videoTitle}>
                          {t.videoTitle}
                        </span>
                        {isProcessing && <Loader2 style={{ color: brandTheme.primary }} className="h-3 w-3 animate-spin shrink-0" />}
                        {isFailed && <XCircle className="h-3 w-3 text-rose-500 shrink-0" />}
                        {isCompleted && <CheckIcon className="h-3 w-3 text-emerald-500 shrink-0" />}
                        {t.status === 'idle' && <Clock className="h-3 w-3 text-zinc-500 shrink-0" />}
                      </div>
                      <p className="text-[9px] text-zinc-500 font-mono truncate">{t.statusText}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Bottom stats context */}
        <div className="pt-4 border-t border-zinc-800/80">
          <div className="bg-zinc-900/60 p-3 rounded-xl border border-zinc-800/80">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-medium text-zinc-300">{user.plan} Plan</span>
              <span 
                style={{ backgroundColor: `${brandTheme.primary}18`, borderColor: `${brandTheme.primary}35`, color: brandTheme.primary }}
                className="text-[9px] border px-1.5 py-0.2 rounded font-mono"
              >
                Active
              </span>
            </div>
            {(() => {
              const creditsLeft = user.creditsRemaining ?? 0;
              const maxCredits = user.totalGranted !== undefined && user.totalGranted > 0
                ? user.totalGranted 
                : (userPlan.noteLimit ?? 3);
              const creditsUsed = user.creditsUsed !== undefined ? user.creditsUsed : 0;
              const progressPercent = maxCredits > 0 ? Math.min(100, (creditsUsed / maxCredits) * 100) : 0;

              return (
                <>
                  <div className="flex justify-between text-[10px] text-zinc-400 mb-1.5">
                    <span>Credits Left</span>
                    <span className="text-white font-mono font-bold">{creditsLeft}</span>
                  </div>
                  <div className="w-full bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                    <div 
                      className="h-full transition-all" 
                      style={{ width: `${progressPercent}%`, backgroundColor: brandTheme.primary }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-zinc-500 mt-1.5 font-mono">
                    <span>Used</span>
                    <span>{creditsUsed} / {maxCredits === 99999 ? '∞' : maxCredits}</span>
                  </div>
                </>
              );
            })()}
          </div>
        </div>

      </aside>

      {/* Main Content Area */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto max-w-7xl mx-auto w-full text-left" id="dashboard-main">
        
        {paymentAlert && (
          <div className={`mb-6 p-4 rounded-2xl border flex items-start gap-3 relative animate-fade-in ${
            paymentAlert.type === 'success' 
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' 
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}>
            <span className="text-lg leading-none mt-0.5">
              {paymentAlert.type === 'success' ? '✓' : '✗'}
            </span>
            <div className="flex-1 pr-6">
              <h4 className="font-bold text-xs uppercase tracking-wider mb-1">
                {paymentAlert.type === 'success' ? 'Upgrade Completed' : 'Payment Notification'}
              </h4>
              <p className="text-xs text-zinc-300 leading-relaxed font-medium">
                {paymentAlert.message}
              </p>
            </div>
            <button 
              onClick={() => setPaymentAlert(null)}
              className="absolute top-3 right-3 text-zinc-500 hover:text-zinc-300 font-bold text-xs p-1 cursor-pointer"
              aria-label="Close Alert"
            >
              ✕
            </button>
          </div>
        )}

        {/* Dynamic switcher tabs */}
        {activeTab === 'overview' && (
          <div className="space-y-6 animate-fade-in" id="workspace-overview-dashboard">
            
            {/* Header Greeting */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white font-sans">
                  Welcome back, <span style={{ color: primaryColor }}>{user.name}</span>
                </h2>
                <p className="text-zinc-400 text-xs mt-1 font-sans">
                  Simple, fast AI learning assistant. Enter a lecture, document, or ask AI.
                </p>
              </div>
              
              {/* Account Status & Database Sync Badges */}
              <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
                <div className="flex items-center gap-2 bg-zinc-900/80 border border-zinc-800 px-3 py-1.5 rounded-lg">
                  <span className="relative flex h-2 w-2">
                    <span style={{ backgroundColor: brandTheme.primary }} className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"></span>
                    <span style={{ backgroundColor: brandTheme.primary }} className="relative inline-flex rounded-full h-2 w-2"></span>
                  </span>
                  <span className="text-[10px] font-mono tracking-wider text-zinc-300 uppercase font-semibold">
                    {user.plan}
                  </span>
                </div>

                <button
                  onClick={handleManualSync}
                  disabled={isManualSyncing}
                  className="flex items-center gap-1.5 bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700 px-3 py-1.5 rounded-lg text-[10px] font-mono font-medium text-emerald-400 transition-all cursor-pointer disabled:opacity-50"
                  title="Click to manually transfer & sync all local data to database"
                  id="btn-sync-supabase"
                >
                  <Database className="h-3 w-3 text-emerald-400" />
                  <RefreshCw className={`h-3 w-3 text-emerald-400 ${isManualSyncing ? 'animate-spin' : ''}`} />
                  <span>{syncMsg || 'Sync Database'}</span>
                </button>
              </div>
            </div>

            {/* Weak Topics Diagnostic Notification Ribbon */}
            {unmasteredWeakTopicsCount > 0 && (
              <div style={{ borderColor: `${brandTheme.primary}40`, backgroundColor: `${brandTheme.primary}12` }} className="border p-3.5 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3" id="weak-topics-alert">
                <div className="flex items-center gap-3">
                  <div style={{ backgroundColor: `${brandTheme.primary}18`, borderColor: `${brandTheme.primary}35`, color: brandTheme.primary }} className="p-1.5 rounded-lg border shrink-0">
                    <Brain className="h-4 w-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-white">Weak Topics Detected</h4>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Diagnosed <span style={{ color: brandTheme.primary }} className="font-bold">{unmasteredWeakTopicsCount}</span> weak topics to practice and master.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('weak-topics')}
                  style={brandTheme.primaryBtn}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center gap-1 shrink-0"
                >
                  Practice Topics <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Turbo AI Prompt Bar Card */}
            <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 sm:p-6 text-left relative overflow-hidden" id="quick-convert-card">
              <div className="max-w-3xl space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles style={{ color: brandTheme.primary }} className="h-4 w-4" />
                  <h3 className="text-sm font-semibold text-white font-sans">What do you want to learn or generate today?</h3>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <input 
                      type="text"
                      placeholder="Paste YouTube lecture URL or topic title (e.g., https://youtube.com/watch?v=...)"
                      value={overviewYoutubeUrl}
                      onChange={(e) => setOverviewYoutubeUrl(e.target.value)}
                      className="w-full bg-zinc-950 text-white placeholder-zinc-500 border border-zinc-800 focus:border-white/40 rounded-xl px-4 py-3 text-xs focus:outline-none transition-all font-sans"
                    />
                  </div>
                  <button
                    onClick={() => {
                      const trimmed = overviewYoutubeUrl.trim();
                      if (trimmed) {
                        setPrefilledYoutubeUrl(trimmed);
                        setOverviewYoutubeUrl('');
                        setActiveTab('create');
                      } else {
                        setActiveTab('create');
                      }
                    }}
                    style={brandTheme.primaryBtn}
                    className="px-5 py-3 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 shrink-0 font-sans"
                  >
                    <PlusCircle className="h-4 w-4" /> Generate AI Notes
                  </button>
                </div>

                {/* Quick Action Chips */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[10px] text-zinc-500 font-mono font-medium uppercase tracking-wider">Quick Actions:</span>

                  <button 
                    onClick={() => { setActiveTab('create'); }}
                    className="text-[11px] font-medium text-zinc-300 hover:text-white bg-zinc-800/80 hover:bg-zinc-800 border border-zinc-700/60 px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Youtube className="h-3 w-3 text-red-400" /> YouTube Video
                  </button>
                  <button 
                    onClick={() => { setActiveTab('create'); }}
                    className="text-[11px] font-medium text-zinc-300 hover:text-white bg-zinc-800/80 hover:bg-zinc-800 border border-zinc-700/60 px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="h-3 w-3 text-blue-400" /> Upload Document
                  </button>

                </div>

              </div>
            </div>



            {/* Metrics Bento Grid */}
            <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
              
              <div 
                onClick={() => setActiveTab('my-notes')}
                className="bg-zinc-900/40 hover:bg-zinc-900/80 border border-zinc-800/80 hover:border-zinc-700 p-4 sm:p-5 rounded-2xl transition-all cursor-pointer group text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 font-medium">Notes Vault</span>
                  <div style={{ color: brandTheme.primary }} className="p-1.5 rounded-lg bg-zinc-800 border border-zinc-700/50">
                    <BookOpen className="h-4 w-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-white mt-3 font-mono">{notesCount}</p>
                <p className="text-[11px] text-zinc-400 mt-0.5 font-sans">Synthesized Handbooks</p>
              </div>

              <div 
                onClick={() => setActiveTab('my-tests')}
                className="bg-zinc-900/40 hover:bg-zinc-900/80 border border-zinc-800/80 hover:border-zinc-700 p-4 sm:p-5 rounded-2xl transition-all cursor-pointer group text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 font-medium">Quizzes Done</span>
                  <div className="p-1.5 rounded-lg bg-zinc-800 text-cyan-400 border border-zinc-700/50">
                    <HelpCircle className="h-4 w-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-white mt-3 font-mono">{quizzesCount}</p>
                <p className="text-[11px] text-zinc-400 mt-0.5 font-sans">Evaluations Attempted</p>
              </div>

              <div 
                onClick={() => setActiveTab('my-flashcards')}
                className="bg-zinc-900/40 hover:bg-zinc-900/80 border border-zinc-800/80 hover:border-zinc-700 p-4 sm:p-5 rounded-2xl transition-all cursor-pointer group text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 font-medium">Flashcards</span>
                  <div className="p-1.5 rounded-lg bg-zinc-800 text-amber-400 border border-zinc-700/50">
                    <Layers className="h-4 w-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-white mt-3 font-mono">{flashcardsCount}</p>
                <p className="text-[11px] text-zinc-400 mt-0.5 font-sans">Recall Decks</p>
              </div>

              <div 
                onClick={() => setActiveTab('my-maps')}
                className="bg-zinc-900/40 hover:bg-zinc-900/80 border border-zinc-800/80 hover:border-zinc-700 p-4 sm:p-5 rounded-2xl transition-all cursor-pointer group text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 font-medium">Mind Maps</span>
                  <div className="p-1.5 rounded-lg bg-zinc-800 text-indigo-400 border border-zinc-700/50">
                    <Network className="h-4 w-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-white mt-3 font-mono">{mindmapsCount}</p>
                <p className="text-[11px] text-zinc-400 mt-0.5 font-sans">Visual Connection Maps</p>
              </div>

            </div>

            {/* AI Summary Auditor Dashboard Diagnostics */}
            <div className="bg-[#0c0a13] border border-white/5 rounded-3xl p-6 text-left space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-pink-500/10 text-pink-400 border border-pink-500/15">
                    <Sparkles className="h-4 w-4 animate-pulse" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-white leading-none">AI Summary Auditor Diagnostics</h3>
                    <p className="text-[10px] text-zinc-500 mt-1.5 font-sans">Active recall learning tracking and concept mastery diagnostics</p>
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('my-notes')}
                  style={brandTheme.primaryBtn}
                  className="px-3.5 py-1.5 font-bold text-[10px] rounded-lg transition-all cursor-pointer shadow-lg"
                >
                  Summary Audit
                </button>
              </div>

              {summaryAuditsCount > 0 ? (
                <div className="grid gap-4 grid-cols-1 md:grid-cols-12 items-center">
                  
                  {/* Stats columns */}
                  <div className="md:col-span-4 grid grid-cols-3 gap-2">
                    <div className="bg-black/35 p-3 rounded-2xl border border-white/5 text-center">
                      <span className="text-[9px] font-mono font-bold text-zinc-500 uppercase">Total Audits</span>
                      <p className="text-lg font-black text-white mt-1 font-mono">{summaryAuditsCount}</p>
                    </div>
                    <div className="bg-black/35 p-3 rounded-2xl border border-white/5 text-center">
                      <span className="text-[9px] font-mono font-bold text-zinc-500 uppercase">Avg Score</span>
                      <p className="text-lg font-black text-pink-400 mt-1 font-mono">{summaryAuditsAverage}%</p>
                    </div>
                    <div className="bg-black/35 p-3 rounded-2xl border border-white/5 text-center">
                      <span className="text-[9px] font-mono font-bold text-zinc-500 uppercase">Best Score</span>
                      <p style={{ color: brandTheme.primary }} className="text-lg font-black mt-1 font-mono">{summaryAuditsBest}%</p>
                    </div>
                  </div>

                  {/* Trend chart column */}
                  <div className="md:col-span-8 bg-black/20 rounded-2xl p-3 border border-white/5">
                    <span className="text-[9px] font-mono font-bold text-zinc-500 uppercase block mb-3 text-left">Understanding Improvement Trend</span>
                    <div className="flex items-end justify-between gap-1.5 h-20 px-2 pt-2 border-b border-white/5">
                      {summaryAuditsTrend.slice(-10).map((t, idx) => (
                        <div key={idx} className="flex-1 flex flex-col items-center group relative">
                          {/* Tooltip */}
                          <div className="absolute bottom-full mb-1 bg-zinc-900 text-[9px] font-mono text-white px-1.5 py-0.5 rounded border border-white/15 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-10">
                            Score: {t.score}% | Coverage: {t.coverage}%
                          </div>
                          {/* Score Bar */}
                          <div 
                            className="w-full rounded-t-sm transition-all" 
                            style={{ 
                              height: `${Math.max(10, Math.min(100, t.score))}px`,
                              background: `linear-gradient(to top, ${brandTheme.primary}, ${brandTheme.secondary})`
                            }}
                          />
                          <span className="text-[8px] font-mono text-zinc-500 mt-1 truncate max-w-[40px]">{t.date}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                </div>
              ) : (
                <div className="py-4 text-center">
                  <p className="text-xs text-zinc-500 font-mono">No understanding audits completed yet. Test yourself on any note to unlock active-learning diagnostics!</p>
                </div>
              )}
            </div>

            {/* Bottom Grid Segment: Ledger & Starred Notes */}
            <div className="grid gap-6 md:grid-cols-12">
              
              {/* Left Column: Recent Activities Timeline */}
              <div className="bg-[#0c0a13] border border-white/5 rounded-3xl p-6 md:col-span-7 flex flex-col justify-between min-h-[380px]" id="recent-activities-box">
                <div>
                  <div className="flex items-center justify-between border-b border-white/5 pb-3 mb-4">
                    <div className="flex items-center gap-2">
                      <div style={{ backgroundColor: `${brandTheme.primary}18`, color: brandTheme.primary }} className="p-1 rounded-lg">
                        <Activity className="h-4 w-4" />
                      </div>
                      <h4 className="text-xs font-mono uppercase tracking-wider text-zinc-300 font-bold">Recent Study Activity</h4>
                    </div>
                    <span className="text-[9px] font-mono text-zinc-500 uppercase font-bold">Live Stream logs</span>
                  </div>

                  {recentActivities.length === 0 ? (
                    <div className="py-12 text-center text-zinc-500 text-xs font-sans">
                      No study activities found. Create your first notes guide above to fill your activity stream!
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                      {recentActivities.slice(0, 5).map((act, idx) => (
                        <div 
                          key={act.id || idx}
                          onClick={() => {
                            if (act.type === 'notes') setActiveTab('my-notes');
                            if (act.type === 'quiz') setActiveTab('my-tests');
                            if (act.type === 'flashcard') setActiveTab('my-flashcards');
                            if (act.type === 'mindmap') setActiveTab('my-maps');
                          }}
                          className="flex items-center justify-between p-3 bg-[#0e0d16] border border-white/5 hover:border-white/10 rounded-xl transition-all cursor-pointer group text-left"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="p-2 rounded-lg shrink-0 bg-white/5 text-zinc-300">
                              {act.type === 'notes' && <BookOpen style={{ color: brandTheme.primary }} className="h-3.5 w-3.5" />}
                              {act.type === 'quiz' && <HelpCircle className="h-3.5 w-3.5 text-cyan-400" />}
                              {act.type === 'flashcard' && <Layers className="h-3.5 w-3.5 text-amber-400" />}
                              {act.type === 'mindmap' && <Network className="h-3.5 w-3.5 text-indigo-400" />}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-zinc-200 group-hover:text-white transition-colors truncate max-w-[280px]" title={act.title}>
                                {act.title}
                              </p>
                              <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider block mt-0.5">{act.subtext}</span>
                            </div>
                          </div>
                          
                          <div className="text-right shrink-0">
                            <span className="text-[9px] text-zinc-500 font-mono">
                              {new Date(act.date).toLocaleDateString()}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button 
                  onClick={() => setActiveTab('my-notes')}
                  className="w-full mt-4 text-center py-2 bg-zinc-900/30 hover:bg-zinc-900/70 border border-zinc-800/40 rounded-xl text-[10px] text-zinc-400 font-mono uppercase tracking-wider hover:text-white transition-all cursor-pointer"
                >
                  View All Generated Resources →
                </button>
              </div>

              {/* Right Column: Study Achievements */}
              <div className="bg-[#0c0a13] border border-white/5 rounded-3xl p-6 md:col-span-5 flex flex-col justify-between min-h-[380px] relative overflow-hidden text-left" id="starred-guides-box">
                <div 
                  style={{ background: `radial-gradient(circle, ${brandTheme.primary}15 0%, transparent 70%)` }}
                  className="absolute top-0 right-0 w-40 h-40 rounded-full blur-2xl -mr-10 -mt-10 pointer-events-none" 
                />
                <div>
                  {/* Tag / Header */}
                  <div className="flex items-center justify-between border-b border-white/5 pb-3 mb-4">
                    <div 
                      style={{ backgroundColor: `${brandTheme.primary}18`, borderColor: `${brandTheme.primary}35`, color: brandTheme.primary }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-black"
                    >
                      <Trophy className="h-3 w-3" /> Learning Achievements
                    </div>
                    <span style={{ color: brandTheme.primary }} className="text-[9px] font-mono font-bold">LVL {level}</span>
                  </div>

                  {/* Level title & description */}
                  <div className="space-y-2">
                    <h4 className="text-xl md:text-2xl font-black text-white tracking-tight leading-none">
                      Level <span style={{ color: brandTheme.primary }} className="font-extrabold">{level}</span> Learner
                    </h4>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Earn experience points (XP) for generating study materials, completing quizzes, and staying on top of active recall daily.
                    </p>
                  </div>

                  {/* XP PROGRESS BAR */}
                  <div className="space-y-1.5 pt-4">
                    <div className="flex justify-between items-end text-[10px]">
                      <span className="font-bold text-zinc-400">XP Progress</span>
                      <span style={{ color: brandTheme.primary }} className="font-mono font-bold">{xpInCurrentLevel} / {levelRange} XP ({Math.floor(progressPercent)}%)</span>
                    </div>
                    <div className="w-full h-3 bg-black/40 rounded-full border border-white/5 overflow-hidden p-0.5 relative">
                      <div 
                        className="h-full rounded-full transition-all duration-1000 ease-out"
                        style={{ 
                          width: `${progressPercent}%`,
                          background: `linear-gradient(to right, ${brandTheme.primary}, ${brandTheme.secondary})`
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[8px] font-bold text-zinc-500">
                      <span>LVL {level}</span>
                      <span>LVL {level + 1} ({nextLevelXp} Total XP)</span>
                    </div>
                  </div>

                  {/* Quick Metrics Grid */}
                  <div className="grid grid-cols-2 gap-3 mt-4">
                    <div 
                      onClick={() => setActiveTab('gamification')}
                      className="rounded-xl border border-white/5 bg-white/5 p-3 flex flex-col justify-between hover:border-white/15 transition-all text-left cursor-pointer group"
                    >
                      <div className="flex items-center justify-between">
                        <span style={{ color: brandTheme.primary }} className="text-[8px] font-extrabold uppercase tracking-widest">Active Streak</span>
                        <Flame className="h-4 w-4 text-orange-500 fill-orange-500/20 group-hover:scale-110 transition-transform animate-pulse" />
                      </div>
                      <div className="mt-1">
                        <p className="text-lg font-black text-white">{user.currentStreak || 0} <span className="text-[10px] font-bold text-zinc-500">days</span></p>
                        <div className="flex items-center justify-between mt-0.5">
                          <p className="text-[8px] text-zinc-400">Personal Best: {user.longestStreak || 0}d</p>
                          {(user as any).globalBestStreak?.hasBestStreak ? (
                            <span className="text-[8px] font-bold text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20" title={`Best Streak: ${(user as any).globalBestStreak.displayName} (${(user as any).globalBestStreak.streak}d)`}>
                              Global Best: {(user as any).globalBestStreak.streak}d 🏆
                            </span>
                          ) : (
                            <span className="text-[8px] font-bold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                              Active 🔥
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/5 bg-white/5 p-3 flex flex-col justify-between hover:border-white/15 transition-all text-left">
                      <div className="flex items-center justify-between">
                        <span style={{ color: brandTheme.secondary }} className="text-[8px] font-extrabold uppercase tracking-widest">Total XP</span>
                        <Sparkles className="h-4 w-4 text-yellow-500 animate-pulse" />
                      </div>
                      <div className="mt-1">
                        <p className="text-lg font-black text-white">{user.xp || 0} <span className="text-[10px] font-bold text-zinc-500">XP</span></p>
                        <p className="text-[8px] text-zinc-400 mt-0.5">Today: +{user.todayXp || 0}</p>
                      </div>
                    </div>
                  </div>
                </div>

                <button 
                  onClick={() => setActiveTab('gamification')}
                  style={brandTheme.badge}
                  className="w-full mt-4 text-center py-2.5 rounded-xl text-[10px] font-mono uppercase tracking-wider hover:brightness-110 transition-all cursor-pointer shadow border"
                >
                  View All Achievements →
                </button>
              </div>

            </div>

          </div>
        )}

        {activeTab === 'create' && (
          <CreateNotesView 
            user={user}
            onNoteGenerated={() => { 
              setActiveTab('my-notes'); 
              setPrefilledYoutubeUrl('');
              fetchNotesQuantity(); 
            }} 
            taskQueue={taskQueue}
            addTaskToQueue={addTaskToQueue}
            onNavigate={onNavigate}
            initialYoutubeUrl={prefilledYoutubeUrl}
          />
        )}

        {activeTab === 'my-notes' && (
          <MyNotesView />
        )}

        {activeTab === 'gamification' && (
          <GamificationView user={user} onUpdateUser={onUpdateUser} setActiveTab={setActiveTab} />
        )}

        {activeTab === 'summary-auditor' && (
          <MySummaryAuditorsSubView />
        )}



        {activeTab === 'my-tests' && (
          <MyTestsSubView />
        )}

        {activeTab === 'my-maps' && (
          <MyMindMapsSubView />
        )}

        {activeTab === 'my-flashcards' && (
          <MyFlashcardsSubView />
        )}

        {activeTab === 'weak-topics' && (
          <WeakTopicsView user={user} onUpdateUser={onUpdateUser} setActiveTab={setActiveTab} />
        )}


        {activeTab === 'billing' && (
          <div className="space-y-8 animate-fade-in text-left">
            <div>
              <h3 className="text-2xl font-black text-white">SaaS Subscriptions & Billing</h3>
              <p className="text-xs text-zinc-400 mt-1">Upgrade your lecture processing credits, high-resolution visualizers, and handwritten exports.</p>
            </div>

            {/* Current status */}
            <div className="rounded-2xl border border-zinc-900 bg-zinc-900/10 p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">Active study tier</span>
                <p className="text-2xl font-extrabold text-white mt-1">{user.plan}</p>
              </div>
              <div className="bg-zinc-900/40 px-4 py-2 rounded-xl border border-zinc-800 text-xs">
                <span className="text-zinc-500 block uppercase font-mono text-[8px]">Remaining Notes Credit Token</span>
                <strong className="text-white text-base font-bold">
                  {user.creditsRemaining === 99999 ? 'Unlimited' : `${user.creditsRemaining} credits`}
                </strong>
              </div>
            </div>

            {/* Main Billing Grid */}
            <div className="grid gap-6 lg:grid-cols-3">
              
              {/* Plan Cards Selectors */}
              <div className="lg:col-span-2 space-y-4">
                <h4 style={{ color: brandTheme.primary }} className="text-xs font-bold uppercase tracking-wider">Available Plans Configuration</h4>
                
                <div className="grid gap-4 sm:grid-cols-3">
                  {plans.filter(p => p.id !== 'free').map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        setSelectedCheckoutPlan(p.id);
                        setAppliedCouponData(null);
                        setCheckoutCoupon('');
                        setCouponError('');
                      }}
                      style={selectedCheckoutPlan === p.id ? { borderColor: brandTheme.primary, backgroundColor: `${brandTheme.primary}15` } : {}}
                      className={`rounded-2xl border p-5 text-left transition relative cursor-pointer flex flex-col justify-between h-48 ${
                        selectedCheckoutPlan === p.id 
                          ? 'shadow-lg' 
                          : 'bg-zinc-950 border-zinc-900 hover:border-zinc-800'
                      }`}
                    >
                      {selectedCheckoutPlan === p.id && (
                        <div style={brandTheme.primaryBtn} className="absolute top-3 right-3 rounded-full p-1 shadow-sm">
                          <Check className="h-3 w-3" />
                        </div>
                      )}
                      <div>
                        <span className="text-[9px] font-mono uppercase tracking-wider text-zinc-500">Tier Select</span>
                        <h5 className="font-extrabold text-white text-sm mt-0.5">{p.name}</h5>
                        <p className="text-[10px] text-zinc-400 mt-1 line-clamp-2">
                          {p.features ? p.features[0] : ''}
                        </p>
                      </div>

                      <div className="mt-4">
                        <span className="text-2xl font-black text-white">${p.price}</span>
                        <span className="text-zinc-500 text-[10px] font-mono lowercase">
                          /{p.id === 'monthly' ? 'mo' : p.id === 'yearly' ? 'yr' : 'one-time'}
                        </span>
                        <div className="text-[9px] text-zinc-500 mt-0.5 font-mono">
                          {p.noteLimit === -1 ? 'Unlimited Credits' : `Up to ${p.noteLimit} Credits`}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>

                {/* Selected Plan Details & Features list */}
                {(() => {
                  const currentPlanDetails = plans.find(p => p.id === selectedCheckoutPlan);
                  if (!currentPlanDetails) return null;
                  return (
                    <div className="rounded-2xl border border-zinc-900 bg-zinc-950 p-6 space-y-4">
                      <h5 className="font-extrabold text-white text-sm flex items-center gap-1.5">
                        <Award style={{ color: brandTheme.primary }} className="h-4.5 w-4.5" />
                        Features Included in {currentPlanDetails.name}:
                      </h5>
                      <ul className="grid gap-2 sm:grid-cols-2 text-xs text-zinc-300">
                        {currentPlanDetails.features?.map((f, idx) => (
                          <li key={idx} className="flex items-center gap-2">
                            <span style={{ color: brandTheme.primary }} className="text-xs shrink-0 font-bold">✓</span>
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })()}
              </div>

              {/* Checkout Summary panel */}
              <div className="rounded-2xl border border-zinc-900 bg-zinc-950 p-6 space-y-6">
                <h4 style={{ color: brandTheme.primary }} className="text-xs font-bold uppercase tracking-wider border-b border-zinc-900 pb-3">
                  Checkout Invoice Summary
                </h4>

                {/* Display invoice */}
                {(() => {
                  const pObj = plans.find(p => p.id === selectedCheckoutPlan);
                  if (!pObj) return null;

                  const originalPrice = pObj.price;
                  const discount = appliedCouponData ? appliedCouponData.discount : 0;
                  const finalPrice = appliedCouponData ? appliedCouponData.finalPrice : originalPrice;
                  const inrPrice = Math.round(finalPrice * 83.5);

                  return (
                    <div className="space-y-4 text-xs text-zinc-400">
                      <div className="flex justify-between">
                        <span>Base Subscription Price</span>
                        <span className="text-white font-mono">${originalPrice}</span>
                      </div>

                      {appliedCouponData && (
                        <div className="flex justify-between text-emerald-400 font-semibold">
                          <span>Applied Coupon Discount</span>
                          <span className="font-mono">-${discount}</span>
                        </div>
                      )}

                      <div className="border-t border-zinc-900 pt-3 flex justify-between items-baseline">
                        <span className="text-white font-bold">Total Amount Due</span>
                        <div className="text-right">
                          <span className="text-2xl font-black text-white font-sans">${finalPrice}</span>
                          <span className="text-[10px] text-zinc-500 block font-mono">
                            ~ ₹{inrPrice.toLocaleString('en-IN')} INR
                          </span>
                        </div>
                      </div>

                      {/* Coupon Applying Box */}
                      <div className="border-t border-zinc-900 pt-4 space-y-2">
                        <label className="text-[10px] text-zinc-500 font-mono block">Apply discount coupon</label>
                        <div className="flex gap-2">
                          <input 
                            type="text"
                            placeholder="WELCOME50"
                            value={checkoutCoupon}
                            onChange={(e) => setCheckoutCoupon(e.target.value)}
                            className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white uppercase focus:border-white/40 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              if (!checkoutCoupon) return;
                              setCouponError('');
                              try {
                                const res = await fetch('/api/coupons/apply', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ code: checkoutCoupon, planPrice: originalPrice })
                                });
                                const data = await res.json();
                                if (res.ok && data.success) {
                                  setAppliedCouponData({
                                    discount: data.discount,
                                    finalPrice: data.finalPrice,
                                    couponCode: data.couponCode
                                  });
                                } else {
                                  setCouponError(data.error || 'Invalid coupon code');
                                }
                              } catch (e) {
                                setCouponError('Error verifying coupon');
                              }
                            }}
                            className="bg-zinc-800 hover:bg-zinc-700 text-white font-semibold rounded-lg px-3 py-1.5 transition cursor-pointer"
                          >
                            Apply
                          </button>
                        </div>
                        {couponError && <p className="text-rose-400 text-[10px]">{couponError}</p>}
                        {appliedCouponData && (
                          <div className="flex items-center justify-between text-[11px] text-emerald-400">
                            <span>Coupon {appliedCouponData.couponCode} active!</span>
                            <button 
                              type="button" 
                              onClick={() => { setAppliedCouponData(null); setCheckoutCoupon(''); }}
                              className="text-rose-400 hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Payment Gateway Options Selector */}
                      <div className="border-t border-zinc-900 pt-4 space-y-2.5">
                        <label className="text-[10px] text-zinc-500 font-mono block">Select Payment Gateway</label>
                        
                        <div className="space-y-2">
                          {phonepeActive && (
                            <label 
                              style={paymentGateway === 'phonepe' ? { borderColor: brandTheme.primary, backgroundColor: `${brandTheme.primary}12` } : {}}
                              className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition ${
                                paymentGateway === 'phonepe' ? '' : 'border-zinc-900 bg-zinc-900/10 hover:border-zinc-800'
                              }`}
                            >
                              <input 
                                type="radio" 
                                name="gateway" 
                                checked={paymentGateway === 'phonepe'} 
                                onChange={() => setPaymentGateway('phonepe')}
                                style={{ accentColor: brandTheme.primary }}
                              />
                              <div className="text-left">
                                <span className="font-extrabold text-white text-xs block">PhonePe Secure UPI Gateway</span>
                                <span className="text-[10px] text-zinc-500 block">UPI, GPay, Paytm, Cards (INR equivalent)</span>
                              </div>
                            </label>
                          )}

                          <label 
                            style={paymentGateway === 'instant' ? { borderColor: brandTheme.primary, backgroundColor: `${brandTheme.primary}12` } : {}}
                            className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition ${
                              paymentGateway === 'instant' ? '' : 'border-zinc-900 bg-zinc-900/10 hover:border-zinc-800'
                            }`}
                          >
                            <input 
                              type="radio" 
                              name="gateway" 
                              checked={paymentGateway === 'instant'} 
                              onChange={() => setPaymentGateway('instant')}
                              style={{ accentColor: brandTheme.primary }}
                            />
                            <div className="text-left">
                              <span className="font-extrabold text-white text-xs block">Simulated Fast Upgrade</span>
                              <span className="text-[10px] text-zinc-500 block">Test upgrade workflow instantly without transactions</span>
                            </div>
                          </label>
                        </div>
                      </div>

                      {/* Confirm purchase button */}
                      <div className="pt-4 space-y-3">
                        {checkoutError && (
                          <div className="space-y-2.5">
                            <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-semibold text-center">
                              {checkoutError}
                            </div>
                            {fallbackSimulationUrl && (
                              <div 
                                style={{ backgroundColor: `${brandTheme.primary}12`, borderColor: `${brandTheme.primary}30` }}
                                className="p-4 rounded-xl border text-left space-y-2"
                              >
                                <p className="text-[10px] text-zinc-300 font-semibold leading-relaxed">
                                  💡 <strong>Merchant Activation Status Tip:</strong>
                                </p>
                                <p className="text-[10px] text-zinc-400 leading-normal">
                                  The live PhonePe gateway returned a blocked merchant error. This means PhonePe's server-side system hasn't fully activated your live account or domain yet.
                                </p>
                                <p style={{ color: brandTheme.primary }} className="text-[10px] font-medium leading-normal">
                                  You can still test coupon codes, complete a simulated transaction, and immediately load active premium credits to test your limits by using our sandbox simulator:
                                </p>
                                <a
                                  href={fallbackSimulationUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={brandTheme.primaryBtn}
                                  className="block w-full text-white font-bold py-2.5 rounded-lg text-center text-xs transition cursor-pointer shadow-md"
                                >
                                  Launch Payment Simulator & Load Credits ⚡
                                </a>
                              </div>
                            )}
                          </div>
                        )}

                        {checkoutRedirectUrl ? (
                          <div className="space-y-2">
                            <p className="text-[11px] text-zinc-400 text-center font-medium">
                              Your secure PhonePe payment link is ready! Click below to pay:
                            </p>
                            <a
                              href={checkoutRedirectUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3.5 rounded-xl text-center transition cursor-pointer shadow-lg shadow-emerald-600/20"
                            >
                              Open PhonePe Secure Gateway ↗
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setCheckoutRedirectUrl('');
                                setCheckoutError('');
                              }}
                              className="w-full text-zinc-500 hover:text-zinc-300 text-[10px] text-center underline cursor-pointer"
                            >
                              Reset and select another plan
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={checkoutLoading}
                            onClick={async () => {
                              setCheckoutLoading(true);
                              setCheckoutError('');
                              setCheckoutRedirectUrl('');
                              setFallbackSimulationUrl('');
                              try {
                                if (paymentGateway === 'phonepe') {
                                  // Initiate PhonePe checkout redirect
                                  const res = await fetch('/api/payment/phonepe/initiate', {
                                    method: 'POST',
                                    headers: {
                                      'Content-Type': 'application/json',
                                      'Authorization': `Bearer ${localStorage.getItem('token')}`
                                    },
                                    body: JSON.stringify({
                                      planId: selectedCheckoutPlan,
                                      couponCode: appliedCouponData ? appliedCouponData.couponCode : ''
                                    })
                                  });
                                  const data = await res.json();
                                  if (res.ok && data.simulationUrl) {
                                    setCheckoutRedirectUrl(data.simulationUrl);
                                    // Try same-tab redirect first, with fallback
                                    try {
                                      window.location.href = data.simulationUrl;
                                    } catch (err) {
                                      window.open(data.simulationUrl, '_blank');
                                    }
                                  } else {
                                    setCheckoutError(data.error || 'Failed to initiate PhonePe transaction.');
                                    if (data.simulationUrl) {
                                      setFallbackSimulationUrl(data.simulationUrl);
                                    }
                                  }
                                } else {
                                  // Instant checkout
                                  const res = await fetch('/api/payment/checkout', {
                                    method: 'POST',
                                    headers: {
                                      'Content-Type': 'application/json',
                                      'Authorization': `Bearer ${localStorage.getItem('token')}`
                                    },
                                    body: JSON.stringify({
                                      planId: selectedCheckoutPlan,
                                      couponCode: appliedCouponData ? appliedCouponData.couponCode : ''
                                    })
                                  });
                                  const data = await res.json();
                                  if (res.ok && data.success) {
                                    onUpdateUser(data.updatedUser);
                                    setPaymentAlert({
                                      type: 'success',
                                      message: `Congratulations! You have successfully upgraded to the ${pObj.name} plan! Your premium study credits have been loaded instantly.`
                                    });
                                    // Scroll to top of dashboard so they see the alert immediately
                                    const mainElem = document.getElementById('dashboard-main');
                                    if (mainElem) {
                                      mainElem.scrollTop = 0;
                                    } else {
                                      window.scrollTo({ top: 0, behavior: 'smooth' });
                                    }
                                    // Redirect to overview cleanly
                                    setActiveTab('overview');
                                  } else {
                                    setCheckoutError(data.error || 'Upgrade failed.');
                                  }
                                }
                              } catch (e: any) {
                                console.error(e);
                                setCheckoutError(e.message || 'Checkout process failed.');
                              } finally {
                                setCheckoutLoading(false);
                              }
                            }}
                            style={brandTheme.primaryBtn}
                            className="w-full text-white font-bold py-3.5 rounded-xl text-center active:scale-95 transition cursor-pointer shadow-lg"
                          >
                            {checkoutLoading ? 'Initiating Checkout...' : 'Confirm Upgrade & Activate'}
                          </button>
                        )}
                        <p className="text-[9px] text-zinc-600 text-center mt-2 leading-normal">
                          By upgrading, you agree to the Terms of Service. Secure SSL connection is used.
                        </p>
                      </div>
                    </div>
                  );
                })()}
              </div>

            </div>
          </div>
        )}

        {activeTab === 'credit-history' && (
          <CreditHistoryView 
            onViewResource={(featureType, resourceId) => {
              const type = featureType.toLowerCase();
              if (type.includes("note")) {
                localStorage.setItem('pending_view_note_id', resourceId);
                setActiveTab('my-notes');
              } else if (type.includes("quiz")) {
                localStorage.setItem('pending_view_quiz_id', resourceId);
                setActiveTab('my-tests');
              } else if (type.includes("mind map") || type.includes("mindmap")) {
                localStorage.setItem('pending_view_map_id', resourceId);
                setActiveTab('my-maps');
              } else if (type.includes("flashcard")) {
                localStorage.setItem('pending_view_fc_id', resourceId);
                setActiveTab('my-flashcards');
              }
            }}
          />
        )}

        {activeTab === 'profile' && (
          <div className="space-y-10 animate-fade-in">
            {/* Profile modification */}
            <div className="rounded-2xl border border-zinc-900 bg-zinc-900/10 p-6 sm:p-8">
              <h3 className="text-xl font-bold text-white flex items-center gap-2">
                <UserIcon style={{ color: brandTheme.primary }} className="h-5 w-5" />
                Study Profile Settings
              </h3>
              
              <form onSubmit={handleProfileUpdate} className="mt-6 space-y-4 max-w-md">
                <div>
                  <label className="text-xs font-mono text-zinc-500 uppercase block mb-1.5">Full Name</label>
                  <input 
                    type="text" 
                    value={name} 
                    onChange={(e) => setName(e.target.value)} 
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3.5 py-2.5 text-sm text-white focus:border-white/40 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-mono text-zinc-500 uppercase block mb-1.5">Email Address</label>
                  <input 
                    type="email" 
                    value={email} 
                    onChange={(e) => setEmail(e.target.value)} 
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3.5 py-2.5 text-sm text-white focus:border-white/40 focus:outline-none"
                    required
                  />
                </div>

                {profileMsg && (
                  <p className={`text-xs font-semibold ${profileMsg.startsWith('✓') ? 'text-green-400' : 'text-rose-400'}`}>
                    {profileMsg}
                  </p>
                )}

                <button 
                  type="submit" 
                  style={brandTheme.primaryBtn}
                  className="rounded-lg text-xs font-bold px-4 py-2 text-white transition-opacity cursor-pointer hover:opacity-90"
                  id="btn-profile-save"
                >
                  Save Profile Settings
                </button>
              </form>
            </div>

            {/* Password security */}
            <div className="rounded-2xl border border-zinc-900 bg-zinc-900/10 p-6 sm:p-8">
              <h3 className="text-xl font-bold text-white flex items-center gap-2">
                <Key style={{ color: brandTheme.primary }} className="h-5 w-5" />
                Change Study Passcode
              </h3>
              
              <form onSubmit={handleChangePassword} autoComplete="off" className="mt-6 space-y-4 max-w-md">
                {/* Prevent aggressive browser password managers from autofilling existing credentials */}
                <input
                  type="text"
                  name="fake_dash_user"
                  tabIndex={-1}
                  aria-hidden="true"
                  className="hidden"
                  style={{ display: 'none' }}
                  autoComplete="off"
                />
                <input
                  type="password"
                  name="fake_dash_pass"
                  tabIndex={-1}
                  aria-hidden="true"
                  className="hidden"
                  style={{ display: 'none' }}
                  autoComplete="off"
                />

                <div>
                  <label className="text-xs font-mono text-zinc-500 uppercase block mb-1.5">Current Password</label>
                  <input 
                    type="password" 
                    name="dashboard_current_pwd"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    value={passwordForm.current} 
                    onChange={(e) => setPasswordForm({ ...passwordForm, current: e.target.value })} 
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3.5 py-2.5 text-sm focus:border-white/40 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-mono text-zinc-500 uppercase block mb-1.5">New Password</label>
                  <input 
                    type="password" 
                    name="dashboard_next_pwd"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    value={passwordForm.next} 
                    onChange={(e) => setPasswordForm({ ...passwordForm, next: e.target.value })} 
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3.5 py-2.5 text-sm focus:border-white/40 focus:outline-none"
                    required
                  />
                  <p className="text-[11px] text-zinc-400 mt-1">{STRONG_PASSWORD_HINT}</p>
                </div>

                <div>
                  <label className="text-xs font-mono text-zinc-500 uppercase block mb-1.5">Confirm New Password</label>
                  <input 
                    type="password" 
                    name="dashboard_confirm_pwd"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    value={passwordForm.confirm} 
                    onChange={(e) => setPasswordForm({ ...passwordForm, confirm: e.target.value })} 
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3.5 py-2.5 text-sm focus:border-white/40 focus:outline-none"
                    required
                  />
                </div>

                {passwordMsg && (
                  <p className={`text-xs font-semibold ${passwordMsg.startsWith('✓') ? 'text-green-400' : 'text-rose-400'}`}>
                    {passwordMsg}
                  </p>
                )}

                <button 
                  type="submit" 
                  className="rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-4 py-2 text-xs font-bold text-white transition-colors cursor-pointer"
                  id="btn-pass-save"
                >
                  Change Password
                </button>
              </form>
            </div>
          </div>
        )}

        {activeTab === 'admin' && user.role === 'admin' && (
          <AdminPanelView />
        )}

      </main>

    </div>
  );
}

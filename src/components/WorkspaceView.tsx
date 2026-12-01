import React, { useState, useEffect, useMemo, useRef } from 'react';
import { openAuthenticatedNoteDownload } from '../utils/noteDownload';
import { 
  ArrowLeft, 
  BookOpen, 
  FileText, 
  CheckSquare, 
  Layers, 
  Network, 
  Target, 
  Sparkles, 
  MoreVertical, 
  Download, 
  Printer, 
  Share2, 
  Copy, 
  Check, 
  ChevronLeft, 
  ChevronRight, 
  Lightbulb, 
  RotateCcw, 
  Maximize2, 
  Minimize2, 
  Plus, 
  Minus, 
  Loader2, 
  HelpCircle,
  Clock,
  Award,
  Zap,
  Play,
  X,
  Edit3,
  Save,
  PenTool,
  CheckCircle2,
  XCircle,
  SlidersHorizontal,
  Bookmark,
  AlertCircle
} from 'lucide-react';
import { Note, User, Quiz, FlashcardSet, Flashcard } from '../types';
import { normalizeQuizQuestion, evaluateQuizAnswer } from '../utils/quizEvaluator';
import Markdown from 'react-markdown';
import StudyChatPanel from './StudyChatPanel';
import PastelBubbleMapCanvas from './PastelBubbleMapCanvas';
import MindMapViewer from './MindMapViewer';
import XpCrystalSmash from './workspace/XpCrystalSmash';
export type WorkspaceTool = 'notes' | 'quiz' | 'flashcards' | 'mindmap';
export type NoteFormat = 'standard' | 'handwritten';

interface WorkspaceViewProps {
  note: Note;
  onBack: () => void;
  initialTool?: WorkspaceTool;
  user?: User | null;
  onUpdateUser?: (updated: User) => void;
  onNoteUpdated?: (updated: Note) => void;
}

export default function WorkspaceView({
  note: initialNote,
  onBack,
  initialTool = 'notes',
  user,
  onUpdateUser,
  onNoteUpdated
}: WorkspaceViewProps) {
  const [note, setNote] = useState<Note>(initialNote);
  const [activeTool, setActiveTool] = useState<WorkspaceTool>(initialTool);
  const [noteFormat, setNoteFormat] = useState<NoteFormat>('standard');
  const [askAIOpen, setAskAIOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Sync state if initialNote prop changes
  useEffect(() => {
    setNote(initialNote);
  }, [initialNote]);

  // Handwritten note state & generator
  const [generatingHandwritten, setGeneratingHandwritten] = useState(false);
  const [handwrittenError, setHandwrittenError] = useState('');

  const handleGenerateHandwrittenNow = async () => {
    if (generatingHandwritten) return;
    setGeneratingHandwritten(true);
    setHandwrittenError('');
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/notes/generate-handwritten', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: note.id
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate handwritten notes');
      }
      const updated = { ...note, handwrittenText: data.handwrittenText };
      setNote(updated);
      setNoteFormat('handwritten');
      if (onNoteUpdated) onNoteUpdated(updated);
    } catch (err: any) {
      console.error('Handwritten generation error:', err);
      setHandwrittenError(err.message || 'Failed to generate handwritten notes');
    } finally {
      setGeneratingHandwritten(false);
    }
  };

  // ----------------------------------------------------
  // NOTE EDITING STATE & HANDLERS
  // ----------------------------------------------------
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [editTitle, setEditTitle] = useState(note.title || '');
  const [editText, setEditText] = useState(note.notesText || '');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editSaveMsg, setEditSaveMsg] = useState('');

  useEffect(() => {
    setEditTitle(note.title || '');
    setEditText(note.notesText || '');
  }, [note]);

  const handleSaveNoteEdit = async () => {
    setIsSavingEdit(true);
    setEditSaveMsg('');
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/notes/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          id: note.id,
          title: editTitle,
          notesText: editText
        })
      });

      if (res.ok) {
        const updated: Note = { ...note, title: editTitle, notesText: editText };
        setNote(updated);
        if (onNoteUpdated) onNoteUpdated(updated);
        setIsEditingNote(false);
        setEditSaveMsg('✓ Note updated.');
        setTimeout(() => setEditSaveMsg(''), 3000);
      } else {
        alert('Failed to save changes to note.');
      }
    } catch (e) {
      console.error(e);
      alert('Network issue while saving note.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // ----------------------------------------------------
  // QUIZ STATE & RESTORED CONTROLS
  // ----------------------------------------------------
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [quizQuestions, setQuizQuestions] = useState<any[]>([]);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizCurrentIndex, setQuizCurrentIndex] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, string>>({});
  const [quizSubmitting, setQuizSubmitting] = useState(false);
  const [quizResult, setQuizResult] = useState<{
    score: number;
    totalQuestions: number;
    attemptedAnswers?: string[];
  } | null>(null);
  const [quizError, setQuizError] = useState('');

  // Restored Quiz Generation Controls
  const [quizQuestionCount, setQuizQuestionCount] = useState<'10' | '25' | '50'>('10');
  const [quizDifficulty, setQuizDifficulty] = useState<'Standard' | 'Challenging' | 'Exam-Focused'>('Standard');
  const [showQuizConfig, setShowQuizConfig] = useState(false);

  const loadOrGenerateQuiz = async (forceGenerate = false) => {
    setQuizLoading(true);
    setQuizError('');
    try {
      const token = localStorage.getItem('token') || '';
      if (!forceGenerate) {
        const qRes = await fetch(`/api/quiz/get/${note.id}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (qRes.ok) {
          const qData = await qRes.json();
          if (qData.quiz) {
            setQuiz(qData.quiz);
            const parsed = JSON.parse(qData.quiz.questionsJson || '[]');
            setQuizQuestions(parsed);
            setQuizResult(null);
            setQuizLoading(false);
            return;
          }
        }
      }

      // Generate a new quiz with chosen question count and difficulty
      const quizTypeLabel = quizQuestionCount === '10' 
        ? 'Quick Quiz: 10 MCQs' 
        : quizQuestionCount === '25' 
        ? 'Exam Simulation: 25 MCQs' 
        : 'Comprehensive Mastery: 50 MCQs';

      const genRes = await fetch('/api/quiz/generate-standalone', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          youtubeUrl: note.youtubeUrl || 'text-source',
          videoTitle: note.title,
          extractedText: note.notesText,
          quizType: quizTypeLabel,
          difficulty: quizDifficulty,
          language: note.language || 'English'
        })
      });

      if (genRes.ok) {
        const genData = await genRes.json();
        setQuiz(genData.quiz);
        const parsed = JSON.parse(genData.quiz.questionsJson || '[]');
        setQuizQuestions(parsed);
        setQuizAnswers({});
        setQuizCurrentIndex(0);
        setQuizResult(null);
        setShowQuizConfig(false);
        if (genData.creditsRemaining !== undefined) {
          window.dispatchEvent(new CustomEvent('sync-credits', { detail: genData.creditsRemaining }));
        }
      } else {
        const err = await genRes.json().catch(() => ({}));
        setQuizError(err.error || 'Failed to generate quiz for this note.');
      }
    } catch (e: any) {
      setQuizError(e.message || 'Quiz engine connection issue.');
    } finally {
      setQuizLoading(false);
    }
  };

  const handleSelectQuizOption = (optIndex: number) => {
    if (quizResult) return;
    const letters = ['A', 'B', 'C', 'D'];
    const chosen = letters[optIndex] || letters[0];
    setQuizAnswers(prev => ({
      ...prev,
      [quizCurrentIndex]: chosen
    }));
  };

  // XP Crystal Smash Animation States
  const [showXpExplosion, setShowXpExplosion] = useState(false);
  const [lastAttemptId, setLastAttemptId] = useState<string>('');
  const [earnedXpAmount, setEarnedXpAmount] = useState(0);
  const [prevTotalXp, setPrevTotalXp] = useState(user?.xp || user?.totalXp || 0);
  const [newTotalXp, setNewTotalXp] = useState(user?.xp || user?.totalXp || 0);

  const handleSubmitQuiz = async () => {
    if (!quiz || !quizQuestions.length) return;
    setQuizSubmitting(true);
    try {
      const token = localStorage.getItem('token') || '';
      const answersArray = quizQuestions.map((_, i) => quizAnswers[i] || '');
      const res = await fetch('/api/quiz/attempt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          quizId: quiz.id,
          answers: answersArray
        })
      });
      if (res.ok) {
        const data = await res.json();
        const currentXp = user?.xp || user?.totalXp || 0;
        const earned = typeof data.earnedXp === 'number' ? data.earnedXp : 0;
        const isNewReward = data.isNewReward !== false && earned > 0;
        const authoritativeTotal = typeof data.totalXp === 'number' ? data.totalXp : (currentXp + earned);
        const previousTotal = isNewReward ? Math.max(0, authoritativeTotal - earned) : currentXp;
        const attemptId = data.attempt?.id || `att-${Date.now()}`;

        setLastAttemptId(attemptId);
        setPrevTotalXp(previousTotal);
        setEarnedXpAmount(earned);
        setNewTotalXp(authoritativeTotal);

        if (isNewReward) {
          setShowXpExplosion(true);
        }

        window.dispatchEvent(new CustomEvent('user_xp_updated', { detail: { xp: authoritativeTotal } }));

        setQuizResult({
          score: data.score,
          totalQuestions: data.totalQuestions || quizQuestions.length,
          attemptedAnswers: answersArray
        });
      } else {
        alert('Failed to submit quiz attempt.');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setQuizSubmitting(false);
    }
  };

  // ----------------------------------------------------
  // FLASHCARDS STATE & RESTORED CONTROLS
  // ----------------------------------------------------
  const [flashcardSet, setFlashcardSet] = useState<FlashcardSet | null>(null);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [flashcardsLoading, setFlashcardsLoading] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [flashcardsError, setFlashcardsError] = useState('');
  const [cardProgressMap, setCardProgressMap] = useState<Record<number, 'Known' | 'Don\'t Know'>>({});

  // Restored Flashcard Generation Controls
  const [flashcardCount, setFlashcardCount] = useState<'10' | '25' | '50'>('25');
  const [flashcardMode, setFlashcardMode] = useState<'Revision Mode' | 'Exam Mode' | 'Formula Mode' | 'Concept Mode'>('Revision Mode');
  const [showFlashcardConfig, setShowFlashcardConfig] = useState(false);

  // Guard against rapid duplicate generation clicks
  const isFlashcardsGeneratingRef = useRef(false);

  const loadOrGenerateFlashcards = async (forceGenerate = false) => {
    setFlashcardsLoading(true);
    setFlashcardsError('');
    try {
      const token = localStorage.getItem('token') || '';
      if (!forceGenerate) {
        // Direct single-set lookup by note ID
        const getRes = await fetch(`/api/flashcards/get/${note.id}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (getRes.ok) {
          const getData = await getRes.json();
          const found = getData.set || getData.flashcardSet;
          if (found) {
            setFlashcardSet(found);
            const parsed = JSON.parse(found.flashcardsJson || '[]');
            setFlashcards(parsed);
            setCardIndex(0);
            setCardFlipped(false);
            setFlashcardsLoading(false);
            return;
          }
        }

        // Fallback to my-sets lookup
        const res = await fetch('/api/flashcards/my-sets', {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          const match = (data.flashcardSets || []).find((s: any) => String(s.noteId) === String(note.id) || String(s.note_id) === String(note.id) || s.title?.includes(note.title));
          if (match) {
            setFlashcardSet(match);
            const parsed = JSON.parse(match.flashcardsJson || '[]');
            setFlashcards(parsed);
            setCardIndex(0);
            setCardFlipped(false);
            setFlashcardsLoading(false);
            return;
          }
        }

        // If no saved set exists, stop loading and present the setup UI.
        // DO NOT call the POST generation endpoint automatically!
        setFlashcardsLoading(false);
        return;
      }

      // Explicit user action ONLY: forceGenerate === true
      if (isFlashcardsGeneratingRef.current) return;
      isFlashcardsGeneratingRef.current = true;

      const genRes = await fetch('/api/flashcards/generate-from-note', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: note.id,
          mode: flashcardMode,
          cardCount: flashcardCount
        })
      });

      if (genRes.ok) {
        const genData = await genRes.json();
        setFlashcardSet(genData.flashcardSet);
        const parsed = JSON.parse(genData.flashcardSet.flashcardsJson || '[]');
        setFlashcards(parsed);
        setCardIndex(0);
        setCardFlipped(false);
        setShowFlashcardConfig(false);
        if (genData.creditsRemaining !== undefined) {
          window.dispatchEvent(new CustomEvent('sync-credits', { detail: genData.creditsRemaining }));
        }
      } else {
        const err = await genRes.json().catch(() => ({}));
        setFlashcardsError(err.error || 'Failed to generate flashcards.');
      }
    } catch (err: any) {
      setFlashcardsError(err.message || 'Flashcards engine connection issue.');
    } finally {
      isFlashcardsGeneratingRef.current = false;
      setFlashcardsLoading(false);
    }
  };

  const handleMarkDifficulty = async (difficulty: 'Known' | 'Don\'t Know') => {
    if (!flashcardSet) return;
    setCardProgressMap(prev => ({ ...prev, [cardIndex]: difficulty }));

    try {
      const token = localStorage.getItem('token') || '';
      await fetch('/api/flashcards/progress', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          flashcardSetId: flashcardSet.id,
          cardIndex,
          difficultyMarked: difficulty
        })
      });
      if (difficulty === 'Don\'t Know') {
        window.dispatchEvent(new CustomEvent('weak_topics_updated'));
      }
    } catch (e) {
      console.warn("Could not save card progress:", e);
    }

    // Auto advance to next card after difficulty mark
    setTimeout(() => {
      if (cardIndex < flashcards.length - 1) {
        setCardFlipped(false);
        setCardIndex(prev => prev + 1);
      }
    }, 250);
  };

  // ----------------------------------------------------
  // MIND MAP STATE & ALL 8 RESTORED STYLES
  // ----------------------------------------------------
  const [mindMapData, setMindMapData] = useState<any | null>(null);
  const [mindMapLoading, setMindMapLoading] = useState(false);
  const [mindMapError, setMindMapError] = useState('');

  // 2 Mind Map Styles: Expandable Tree Map & Exhaustive Detail Map
  const MIND_MAP_STYLES = [
    'Expandable Tree Map',
    'Exhaustive Detail Map'
  ];
  const [selectedMindMapStyle, setSelectedMindMapStyle] = useState<string>(MIND_MAP_STYLES[0]);
  const [showMindMapConfig, setShowMindMapConfig] = useState(false);

  const mindMapInFlightRef = useRef(false);

  const loadOrGenerateMindMap = async (forceGenerate = false) => {
    if (mindMapInFlightRef.current || mindMapLoading) return;
    mindMapInFlightRef.current = true;
    setMindMapLoading(true);
    setMindMapError('');
    try {
      const token = localStorage.getItem('token') || '';
      if (!forceGenerate) {
        const res = await fetch(`/api/mindmap/get/${note.id}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          const found = data.mindmap || data.mindMap;
          if (found) {
            setMindMapData(typeof found.mindMapJson === 'string' ? JSON.parse(found.mindMapJson) : found.mindMapJson);
            if (found.style || found.mindMapStyle) setSelectedMindMapStyle(found.style || found.mindMapStyle);
            setMindMapLoading(false);
            return;
          }
        }
      }

      // Generate mind map using chosen style
      const genRes = await fetch('/api/mindmap/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: note.id,
          detailLevel: 'comprehensive',
          mindMapStyle: selectedMindMapStyle,
          forceRegenerate: forceGenerate
        })
      });

      if (genRes.ok) {
        const genData = await genRes.json();
        const created = genData.mindMap || genData.mindmap;
        if (created) {
          setMindMapData(typeof created.mindMapJson === 'string' ? JSON.parse(created.mindMapJson) : created.mindMapJson);
        }
        setShowMindMapConfig(false);
        if (genData.creditsRemaining !== undefined) {
          window.dispatchEvent(new CustomEvent('sync-credits', { detail: genData.creditsRemaining }));
        }
      } else {
        const err = await genRes.json().catch(() => ({}));
        setMindMapError(err.error || 'Failed to generate mind map.');
      }
    } catch (err: any) {
      setMindMapError(err.message || 'Mind map engine connection issue.');
    } finally {
      setMindMapLoading(false);
      mindMapInFlightRef.current = false;
    }
  };

  // Auto load when tab switched
  useEffect(() => {
    if (activeTool === 'quiz' && !quiz && !quizLoading) {
      loadOrGenerateQuiz();
    } else if (activeTool === 'flashcards' && !flashcardSet && !flashcardsLoading) {
      loadOrGenerateFlashcards();
    } else if (activeTool === 'mindmap' && !mindMapData && !mindMapLoading) {
      loadOrGenerateMindMap();
    }
  }, [activeTool]);

  const handleCopyShareLink = async () => {
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/notes/share', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ noteId: note.id, isPublic: true })
      });
      if (res.ok) {
        const data = await res.json();
        note.isPublic = true;
        note.shareSlug = data.shareSlug || note.shareSlug;
        const slug = data.shareSlug || note.shareSlug || note.id;
        const url = `${window.location.origin}/shared-note/${slug}`;
        await navigator.clipboard.writeText(url);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      } else {
        const slug = note.shareSlug || note.id;
        const url = `${window.location.origin}/shared-note/${slug}`;
        await navigator.clipboard.writeText(url);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      }
    } catch (e) {
      console.error("Error generating share link:", e);
      const slug = note.shareSlug || note.id;
      const url = `${window.location.origin}/shared-note/${slug}`;
      navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleDownloadAcademicPdf = () => {
    void openAuthenticatedNoteDownload(note.id, 'academic');
  };

  const handleDownloadHandwrittenPdf = () => {
    void openAuthenticatedNoteDownload(note.id, 'handwritten');
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)] flex flex-col md:flex-row bg-[#0b0f17] text-white">
      
      {/* ---------------------------------------------------- */}
      {/* LEFT MINIMAL WORKSPACE RAIL (Desktop) */}
      {/* ---------------------------------------------------- */}
      <aside className="hidden md:flex flex-col items-center justify-between w-16 lg:w-20 border-r border-[#1e293b]/70 bg-[#0d121e] py-4 shrink-0 select-none z-30">
        
        {/* Top: Home / Back action */}
        <div className="flex flex-col items-center gap-6 w-full">
          <button
            onClick={onBack}
            className="p-2.5 rounded-xl text-zinc-400 hover:text-white hover:bg-[#182133] transition-colors cursor-pointer"
            title="Back to Home"
            id="workspace-rail-back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          {/* Navigation Tools List */}
          <nav className="flex flex-col items-center gap-3 w-full px-2">
            


            {/* Notes (Default) */}
            <button
              onClick={() => setActiveTool('notes')}
              className={`flex flex-col items-center justify-center w-full py-2.5 rounded-xl text-[10px] font-medium transition-all cursor-pointer ${
                activeTool === 'notes'
                  ? 'bg-purple-600/20 text-purple-300 border border-purple-500/40 shadow-sm shadow-purple-500/10'
                  : 'text-zinc-400 hover:text-white hover:bg-[#161f30]'
              }`}
              id="workspace-rail-notes"
            >
              <FileText className="h-4 w-4 mb-1" />
              <span>Notes</span>
            </button>

            {/* Quiz */}
            <button
              onClick={() => setActiveTool('quiz')}
              className={`flex flex-col items-center justify-center w-full py-2.5 rounded-xl text-[10px] font-medium transition-all cursor-pointer ${
                activeTool === 'quiz'
                  ? 'bg-purple-600/20 text-purple-300 border border-purple-500/40 shadow-sm shadow-purple-500/10'
                  : 'text-zinc-400 hover:text-white hover:bg-[#161f30]'
              }`}
              id="workspace-rail-quiz"
            >
              <CheckSquare className="h-4 w-4 mb-1" />
              <span>Quiz</span>
            </button>

            {/* Flashcards */}
            <button
              onClick={() => setActiveTool('flashcards')}
              className={`flex flex-col items-center justify-center w-full py-2.5 rounded-xl text-[10px] font-medium transition-all cursor-pointer ${
                activeTool === 'flashcards'
                  ? 'bg-purple-600/20 text-purple-300 border border-purple-500/40 shadow-sm shadow-purple-500/10'
                  : 'text-zinc-400 hover:text-white hover:bg-[#161f30]'
              }`}
              id="workspace-rail-flashcards"
            >
              <Layers className="h-4 w-4 mb-1" />
              <span>Flashcards</span>
            </button>

            {/* Mind Map */}
            <button
              onClick={() => setActiveTool('mindmap')}
              className={`flex flex-col items-center justify-center w-full py-2.5 rounded-xl text-[10px] font-medium transition-all cursor-pointer ${
                activeTool === 'mindmap'
                  ? 'bg-purple-600/20 text-purple-300 border border-purple-500/40 shadow-sm shadow-purple-500/10'
                  : 'text-zinc-400 hover:text-white hover:bg-[#161f30]'
              }`}
              id="workspace-rail-mindmap"
            >
              <Network className="h-4 w-4 mb-1" />
              <span>Mind Map</span>
            </button>

          </nav>
        </div>

        {/* Bottom indicator */}
        <div className="text-[10px] text-zinc-600 font-mono">
          AI v2.4
        </div>
      </aside>

      {/* ---------------------------------------------------- */}
      {/* MAIN WORKSPACE CONTENT AREA */}
      {/* ---------------------------------------------------- */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        
        {/* Workspace Top Header Bar */}
        <header className="h-14 border-b border-[#1e293b]/70 bg-[#0d121e]/80 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between shrink-0 z-20">
          
          {/* Note Title & Standard / Handwritten Toggle */}
          <div className="flex items-center gap-3 min-w-0 pr-4">
            <button 
              onClick={onBack}
              className="md:hidden p-1.5 rounded-lg text-zinc-400 hover:text-white mr-1"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <h1 className="text-sm sm:text-base font-bold text-white truncate max-w-xs sm:max-w-md font-sans">
              {note.title || 'Study Guide'}
            </h1>

            {/* Active tool format switch for Notes */}
            {activeTool === 'notes' && (
              <div className="hidden sm:flex items-center gap-1 bg-[#141b2a] border border-[#223049] rounded-xl p-0.5 text-xs">
                <button
                  onClick={() => setNoteFormat('standard')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer ${
                    noteFormat === 'standard'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Standard Notes
                </button>
                <button
                  onClick={() => setNoteFormat('handwritten')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer ${
                    noteFormat === 'handwritten'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Handwritten Notes
                </button>
              </div>
            )}
          </div>

          {/* Right Header Actions */}
          <div className="flex items-center gap-2">
            
            {/* Edit Note Action (visible in Notes mode) */}
            {activeTool === 'notes' && noteFormat === 'standard' && (
              <button
                onClick={() => setIsEditingNote(prev => !prev)}
                className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  isEditingNote 
                    ? 'bg-indigo-600 text-white' 
                    : 'bg-[#182133] hover:bg-[#202c44] text-zinc-300 border border-[#223049]'
                }`}
                title="Edit note text"
              >
                <Edit3 className="h-3.5 w-3.5 text-indigo-400" />
                <span>{isEditingNote ? 'Cancel' : 'Edit Note'}</span>
              </button>
            )}

            {/* Ask AI Button */}
            <button
              onClick={() => setAskAIOpen(prev => !prev)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                askAIOpen
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                  : 'bg-[#182133] hover:bg-[#202c44] text-purple-300 border border-[#223049]'
              }`}
              id="btn-workspace-ask-ai"
            >
              <Sparkles className="h-3.5 w-3.5 text-purple-400" />
              <span>Ask AI</span>
            </button>

            {/* More Menu Dropdown */}
            <div className="relative">
              <button
                onClick={() => setMoreMenuOpen(prev => !prev)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#182133] transition-colors cursor-pointer"
                title="More options"
              >
                <MoreVertical className="h-4 w-4" />
              </button>

              {moreMenuOpen && (
                <div className="absolute right-0 mt-2 w-52 rounded-xl border border-[#1e293b] bg-[#0f1422] shadow-2xl p-1 text-xs text-zinc-300 z-50 animate-fade-in divide-y divide-[#1e293b]/60">
                  <div className="py-1">
                    <button
                      onClick={() => {
                        setMoreMenuOpen(false);
                        handleDownloadAcademicPdf();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#182133] hover:text-white flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 text-purple-400" />
                      <span>Download Academic PDF</span>
                    </button>

                    <button
                      onClick={() => {
                        setMoreMenuOpen(false);
                        handleDownloadHandwrittenPdf();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#182133] hover:text-white flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Download Handwritten PDF</span>
                    </button>
                  </div>

                  <div className="py-1">
                    <button
                      onClick={() => {
                        setMoreMenuOpen(false);
                        handleCopyShareLink();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#182133] hover:text-white flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5 text-zinc-400" />}
                      <span>{copiedLink ? 'Link Copied!' : 'Share Public Link'}</span>
                    </button>

                    <button
                      onClick={() => {
                        setMoreMenuOpen(false);
                        window.print();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#182133] hover:text-white flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5 text-zinc-400" />
                      <span>Print Document</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

          </div>

        </header>

        {/* Mobile Format Switcher for Notes */}
        {activeTool === 'notes' && (
          <div className="sm:hidden flex items-center justify-around border-b border-[#1e293b] bg-[#0d121e] px-2 py-1 text-xs">
            <button
              onClick={() => setNoteFormat('standard')}
              className={`flex-1 py-1.5 rounded-lg text-center font-medium ${
                noteFormat === 'standard' ? 'bg-purple-600 text-white' : 'text-zinc-400'
              }`}
            >
              Standard Notes
            </button>
            <button
              onClick={() => setNoteFormat('handwritten')}
              className={`flex-1 py-1.5 rounded-lg text-center font-medium ${
                noteFormat === 'handwritten' ? 'bg-purple-600 text-white' : 'text-zinc-400'
              }`}
            >
              Handwritten Notes
            </button>
          </div>
        )}

        {/* Workspace Active Tool Viewport */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 relative">
          
          {/* ------------------------------------------------ */}
          {/* 1. NOTES VIEW (Standard & Handwritten) */}
          {/* ------------------------------------------------ */}
          {activeTool === 'notes' && (
            <div className="max-w-3xl mx-auto space-y-6 animate-fade-in text-left">
              
              {editSaveMsg && (
                <div className="p-3 bg-emerald-950/40 border border-emerald-500/40 rounded-xl text-emerald-400 text-xs">
                  {editSaveMsg}
                </div>
              )}

              {/* Standard Notes Presentation */}
              {noteFormat === 'standard' && (
                <>
                  {isEditingNote ? (
                    // Note Editing Mode
                    <div className="space-y-4 rounded-2xl bg-[#121622] border border-[#1e293b] p-5">
                      <div className="flex items-center justify-between pb-3 border-b border-[#1e293b]">
                        <span className="text-xs font-bold text-white">Edit Study Notes Markdown</span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setIsEditingNote(false)}
                            className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={handleSaveNoteEdit}
                            disabled={isSavingEdit}
                            className="px-4 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md flex items-center gap-1.5"
                          >
                            {isSavingEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                            <span>Save Changes</span>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[11px] font-mono text-zinc-400">Note Title</label>
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full bg-[#182133] border border-[#223049] text-white rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-purple-500"
                        />
                      </div>

                      <div className="space-y-2">
                        <label className="text-[11px] font-mono text-zinc-400">Markdown Content</label>
                        <textarea
                          rows={16}
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          className="w-full bg-[#182133] border border-[#223049] text-white font-mono text-xs rounded-xl p-3.5 focus:outline-none focus:border-purple-500 leading-relaxed"
                        />
                      </div>
                    </div>
                  ) : (
                    // Rich Standard Academic Reader
                    <>
                      <article className="prose prose-invert max-w-none text-zinc-200 leading-relaxed font-sans prose-headings:font-bold prose-headings:text-white prose-headings:tracking-tight prose-h1:text-xl prose-h2:text-lg prose-h3:text-base prose-p:text-sm prose-li:text-sm prose-strong:text-white">
                      <Markdown
                        components={{
                          code({ className, children, ...props }) {
                            const text = String(children);
                            if (text.includes('=') || text.includes('\\') || text.length < 50) {
                              return (
                                <div className="my-3 p-3.5 rounded-xl bg-[#141b2a] border border-[#223049] text-center font-mono text-sm text-cyan-300 font-semibold shadow-inner">
                                  {children}
                                </div>
                              );
                            }
                            return (
                              <code className="bg-[#182133] px-1.5 py-0.5 rounded text-purple-300 font-mono text-xs" {...props}>
                                {children}
                              </code>
                            );
                          },
                          pre({ children }) {
                            return <div className="my-3">{children}</div>;
                          },
                          blockquote({ children }) {
                            return (
                              <blockquote className="border-l-2 border-purple-500 pl-4 py-1 italic text-zinc-400 my-4 bg-purple-950/10 rounded-r-lg">
                                {children}
                              </blockquote>
                            );
                          }
                        }}
                      >
                        {note.notesText || 'No study note text available.'}
                      </Markdown>
                    </article>

                    {/* Attractive Handwritten Notes CTA Card below Standard Note */}
                    <div className="mt-10 p-6 rounded-3xl bg-gradient-to-br from-[#131726] via-[#161a2c] to-[#111422] border border-[#262c42] shadow-2xl relative overflow-hidden text-left">
                      <div className="absolute top-0 right-0 w-80 h-36 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

                      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative z-10">
                        <div className="space-y-2 max-w-xl">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-600/20 text-purple-300 border border-purple-500/30">
                              <Sparkles className="h-3 w-3" />
                              <span>Topper Notebook Replica</span>
                            </span>
                            {note.handwrittenText && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                <Check className="h-3 w-3" /> Ready
                              </span>
                            )}
                          </div>

                          <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                            Your notes are smart. Let's make them look handwritten too.
                          </h3>
                          
                          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                            Convert this standard note into realistic notebook pages with blue gel pen ink, margin highlights, and handwritten exam takeaways.
                          </p>
                        </div>

                        <div className="shrink-0 flex items-center gap-3 w-full md:w-auto">
                          {note.handwrittenText ? (
                            <button
                              type="button"
                              onClick={() => setNoteFormat('handwritten')}
                              className="w-full md:w-auto px-5 py-3 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition-all shadow-lg shadow-purple-600/25 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                            >
                              <BookOpen className="h-4 w-4" />
                              <span>View Handwritten Note</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleGenerateHandwrittenNow}
                              disabled={generatingHandwritten}
                              className="w-full md:w-auto px-6 py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-500 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold transition-all shadow-xl shadow-purple-600/30 flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-98"
                            >
                              {generatingHandwritten ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                  <span>Generating...</span>
                                </>
                              ) : (
                                <>
                                  <PenTool className="h-4 w-4" />
                                  <span>Generate Handwritten Note</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </>
                )}
                </>
              )}

              {/* Handwritten Notes Presentation */}
              {noteFormat === 'handwritten' && (
                note.handwrittenText ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between p-3 rounded-xl bg-[#121622] border border-[#1e293b]">
                      <div className="flex items-center gap-2 text-xs text-zinc-300">
                        <PenTool className="h-4 w-4 text-purple-400" />
                        <span>Realistic Topper Notebook Scanner View</span>
                      </div>
                      <button
                        onClick={handleDownloadHandwrittenPdf}
                        className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md flex items-center gap-1.5"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Export Handwritten PDF</span>
                      </button>
                    </div>

                    {/* Embedded high-fidelity viewer */}
                    <div className="w-full rounded-2xl overflow-hidden border border-[#1e293b] bg-[#111827] shadow-2xl">
                      <iframe 
                        srcDoc={note.handwrittenText || undefined}
                        className="w-full h-[950px] border-0 block"
                        title="Handwritten Notes Preview"
                        loading="lazy"
                      />
                    </div>
                  </div>
                ) : (
                  /* Explicit "Generate Now" Trigger Card */
                  <div className="rounded-3xl border border-[#1e293b] bg-[#111420] p-8 sm:p-12 text-center max-w-2xl mx-auto shadow-2xl space-y-6 animate-fade-in my-8">
                    <div className="mx-auto w-16 h-16 rounded-2xl bg-purple-600/15 border border-purple-500/30 flex items-center justify-center text-purple-400">
                      <BookOpen className="h-8 w-8" />
                    </div>

                    <div className="space-y-2">
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-purple-600/15 text-purple-300 border border-purple-500/30">
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Topper Notebook Synthesis</span>
                      </div>
                      <h3 className="text-2xl font-bold text-white tracking-tight">
                        AI Handwritten Study Notes
                      </h3>
                      <p className="text-sm text-zinc-400 max-w-md mx-auto leading-relaxed">
                        Transform <strong className="text-zinc-200">{note.title}</strong> into realistic handwritten study notes with blue gel pen, bold red headings, yellow highlights, and doodle margins.
                      </p>
                    </div>

                    {handwrittenError && (
                      <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-center gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{handwrittenError}</span>
                      </div>
                    )}

                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={handleGenerateHandwrittenNow}
                        disabled={generatingHandwritten}
                        className="px-8 py-3.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-sm transition-all shadow-xl shadow-purple-600/25 inline-flex items-center gap-2.5 cursor-pointer disabled:opacity-50 active:scale-[0.99]"
                      >
                        {generatingHandwritten ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Synthesizing Handwritten Pages...</span>
                          </>
                        ) : (
                          <>
                            <PenTool className="h-4 w-4" />
                            <span>Generate Handwritten Note</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )
              )}

            </div>
          )}

          {/* ------------------------------------------------ */}
          {/* 2. QUIZ VIEW (Restored Controls + Active Quiz) */}
          {/* ------------------------------------------------ */}
          {activeTool === 'quiz' && (
            <div className="max-w-2xl mx-auto space-y-6 animate-fade-in text-left">
              
              {/* Quiz Header Bar & Controls */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#1e293b]">
                <div>
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <CheckSquare className="h-5 w-5 text-purple-400" />
                    <span>Lecture Quiz</span>
                  </h2>
                  <p className="text-xs text-zinc-400">Test your mastery of this lesson with automated AI questions</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowQuizConfig(prev => !prev)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#141b2a] border border-[#223049] text-xs text-zinc-300 hover:text-white"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-purple-400" />
                    <span>Configure</span>
                  </button>

                  <button
                    onClick={() => loadOrGenerateQuiz(true)}
                    className="p-1.5 rounded-lg bg-[#141b2a] border border-[#223049] text-zinc-400 hover:text-white"
                    title="Regenerate Quiz"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Restored Quiz Generation Configuration Bar */}
              {showQuizConfig && (
                <div className="p-4 rounded-2xl bg-[#121622] border border-[#1e293b] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    {/* Question Count choices */}
                    <div className="space-y-1">
                      <span className="text-[10px] font-mono uppercase text-zinc-400 block">Questions Count</span>
                      <div className="flex items-center gap-1.5">
                        {(['10', '25', '50'] as const).map(count => (
                          <button
                            key={count}
                            onClick={() => setQuizQuestionCount(count)}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                              quizQuestionCount === count 
                                ? 'bg-purple-600 text-white' 
                                : 'bg-[#182133] text-zinc-400 hover:text-white'
                            }`}
                          >
                            {count} Qs
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Difficulty choices */}
                    <div className="space-y-1">
                      <span className="text-[10px] font-mono uppercase text-zinc-400 block">Difficulty</span>
                      <div className="flex items-center gap-1.5">
                        {(['Standard', 'Challenging', 'Exam-Focused'] as const).map(diff => (
                          <button
                            key={diff}
                            onClick={() => setQuizDifficulty(diff)}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                              quizDifficulty === diff 
                                ? 'bg-purple-600 text-white' 
                                : 'bg-[#182133] text-zinc-400 hover:text-white'
                            }`}
                          >
                            {diff}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={() => loadOrGenerateQuiz(true)}
                      disabled={quizLoading}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md flex items-center gap-1.5"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Generate Now</span>
                    </button>
                  </div>
                </div>
              )}

              {quizLoading ? (
                <div className="py-20 flex flex-col items-center justify-center space-y-3 text-zinc-400">
                  <Loader2 className="h-6 w-6 animate-spin text-purple-400" />
                  <p className="text-xs">Formulating quiz questions from your notes...</p>
                </div>
              ) : quizError ? (
                <div className="p-4 rounded-xl border border-red-500/30 bg-red-950/20 text-red-300 text-xs">
                  {quizError}
                  <button onClick={() => loadOrGenerateQuiz(true)} className="block mt-2 font-bold underline">Retry</button>
                </div>
              ) : quizResult ? (
                // Detailed Quiz Results with Explanations
                <div className="space-y-6">
                  <div className="p-6 rounded-2xl bg-[#121622] border border-[#1e293b] text-center space-y-3">
                    <div className="h-12 w-12 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30">
                      <Award className="h-6 w-6" />
                    </div>
                    <h3 className="text-xl font-bold text-white">Quiz Completed!</h3>
                    <p className="text-sm text-zinc-400">
                      You scored <span className="text-emerald-400 font-bold font-mono text-base">{quizResult.score}</span> out of <span className="font-mono">{quizResult.totalQuestions}</span>
                      {' '}({Math.round((quizResult.score / quizResult.totalQuestions) * 100)}% accuracy)
                    </p>
                    <button
                      onClick={() => {
                        setQuizResult(null);
                        setQuizAnswers({});
                        setQuizCurrentIndex(0);
                      }}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white shadow-md cursor-pointer"
                    >
                      Retake Quiz
                    </button>
                  </div>

                  {/* Detailed Answer Key Review with explanations */}
                  <div className="space-y-4 pt-2">
                    <h4 className="text-xs font-mono uppercase tracking-wider text-zinc-400">Answer Key & Explanations:</h4>
                    {quizQuestions.map((rawQ, idx) => {
                      const normQ = normalizeQuizQuestion(rawQ, idx);
                      const ev = evaluateQuizAnswer(normQ, quizAnswers[idx], idx);
                      const isCorrect = ev.isCorrect;
                      return (
                        <div key={idx} className={`p-4 rounded-2xl border ${isCorrect ? 'bg-emerald-950/10 border-emerald-500/20' : 'bg-rose-950/10 border-rose-500/20'} space-y-2`}>
                          <div className="flex gap-2 items-start text-xs font-semibold text-white">
                            <span className="font-mono text-zinc-400">Q{idx + 1}.</span>
                            <span className="flex-1">{normQ.question}</span>
                            <span className={`text-[11px] font-bold ${isCorrect ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {isCorrect ? 'Correct' : 'Incorrect'}
                            </span>
                          </div>
                          <div className="text-xs space-y-0.5">
                            <p className="text-zinc-400">
                              Your answer: <span className={isCorrect ? 'text-emerald-300' : 'text-rose-300'}>
                                {ev.userOption ? `Option ${ev.userOption} — ` : ''}{ev.userAnswer}
                              </span>
                            </p>
                            {!isCorrect && (
                              <p className="text-emerald-400">
                                Correct answer: Option {ev.correctOption} — {ev.correctAnswer}
                              </p>
                            )}
                          </div>
                          {normQ.explanation && (
                            <p className="text-xs text-zinc-400 italic bg-black/30 p-2.5 rounded-lg border border-white/5">
                              <span className="font-bold text-emerald-400 not-italic block mb-0.5">Explanation:</span>
                              {normQ.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : quizQuestions.length > 0 ? (
                // Active Quiz Taking
                <div className="space-y-6">
                  {(() => {
                    const currentQ = quizQuestions[quizCurrentIndex];
                    const selectedChoice = quizAnswers[quizCurrentIndex];
                    const optionsList = Array.isArray(currentQ?.options) 
                      ? currentQ.options 
                      : (typeof currentQ?.options === 'object' ? Object.values(currentQ.options) : []);

                    return (
                      <div className="space-y-6">
                        <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                          <span>QUESTION {quizCurrentIndex + 1} OF {quizQuestions.length}</span>
                          <span>Answered {Object.keys(quizAnswers).length} / {quizQuestions.length}</span>
                        </div>

                        {/* Progress Bar */}
                        <div className="h-1.5 w-full bg-[#182133] rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-gradient-to-r from-indigo-500 to-purple-600 rounded-full transition-all duration-300"
                            style={{ width: `${((quizCurrentIndex + 1) / quizQuestions.length) * 100}%` }}
                          />
                        </div>

                        {/* Question Text */}
                        <h3 className="text-base sm:text-lg font-semibold text-white leading-snug">
                          {currentQ?.question || 'Question prompt'}
                        </h3>

                        {/* Options A, B, C, D */}
                        <div className="space-y-2.5 pt-2">
                          {optionsList.map((opt: string, idx: number) => {
                            const letters = ['A', 'B', 'C', 'D'];
                            const letter = letters[idx] || letters[0];
                            const isSelected = selectedChoice === letter;

                            return (
                              <button
                                key={idx}
                                onClick={() => handleSelectQuizOption(idx)}
                                className={`w-full p-3.5 rounded-xl border text-left flex items-center gap-3.5 transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-[#182133] border-purple-500 text-white shadow-sm shadow-purple-500/20'
                                    : 'bg-[#121622] border-[#1e293b] text-zinc-300 hover:border-zinc-700 hover:text-white'
                                }`}
                              >
                                <div className={`h-6 w-6 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
                                  isSelected 
                                    ? 'bg-purple-600 text-white' 
                                    : 'bg-[#1a2335] text-zinc-400'
                                }`}>
                                  {letter}
                                </div>
                                <span className="text-xs leading-relaxed">{opt}</span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Navigation Actions */}
                        <div className="pt-4 flex items-center justify-between">
                          <button
                            onClick={() => setQuizCurrentIndex(prev => Math.max(0, prev - 1))}
                            disabled={quizCurrentIndex === 0}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                              quizCurrentIndex === 0 ? 'text-zinc-600 opacity-50 cursor-not-allowed' : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            Previous
                          </button>

                          {quizCurrentIndex < quizQuestions.length - 1 ? (
                            <button
                              onClick={() => setQuizCurrentIndex(prev => prev + 1)}
                              className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white shadow-md cursor-pointer flex items-center gap-1.5"
                            >
                              <span>Next</span>
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              onClick={handleSubmitQuiz}
                              disabled={quizSubmitting}
                              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white shadow-md cursor-pointer flex items-center gap-1.5"
                            >
                              {quizSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span>Submit Quiz</span>}
                            </button>
                          )}
                        </div>

                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="py-12 text-center text-zinc-500 text-xs">
                  No questions available. Click configure to generate.
                </div>
              )}

            </div>
          )}

          {/* ------------------------------------------------ */}
          {/* 3. FLASHCARDS VIEW (Restored Controls + 3D Flip) */}
          {/* ------------------------------------------------ */}
          {activeTool === 'flashcards' && (
            <div className="max-w-xl mx-auto space-y-6 animate-fade-in text-left">
              
              {/* Flashcards Header Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#1e293b]">
                <div>
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <Layers className="h-5 w-5 text-purple-400" />
                    <span>Flashcards</span>
                  </h2>
                  <p className="text-xs text-zinc-400">Active recall cards generated from core concepts</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowFlashcardConfig(prev => !prev)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#141b2a] border border-[#223049] text-xs text-zinc-300 hover:text-white"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-purple-400" />
                    <span>Configure</span>
                  </button>

                  <button
                    onClick={() => loadOrGenerateFlashcards(true)}
                    className="p-1.5 rounded-lg bg-[#141b2a] border border-[#223049] text-zinc-400 hover:text-white"
                    title="Regenerate Deck"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Restored Flashcard Generation Configuration Bar */}
              {showFlashcardConfig && (
                <div className="p-4 rounded-2xl bg-[#121622] border border-[#1e293b] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <span className="text-[10px] font-mono uppercase text-zinc-400 block">Deck Size</span>
                      <div className="flex items-center gap-1.5">
                        {(['10', '25', '50'] as const).map(cnt => (
                          <button
                            key={cnt}
                            onClick={() => setFlashcardCount(cnt)}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                              flashcardCount === cnt ? 'bg-purple-600 text-white' : 'bg-[#182133] text-zinc-400'
                            }`}
                          >
                            {cnt} Cards
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] font-mono uppercase text-zinc-400 block">Study Mode</span>
                      <div className="flex items-center gap-1.5">
                        {(['Revision Mode', 'Exam Mode', 'Formula Mode', 'Concept Mode'] as const).map(m => (
                          <button
                            key={m}
                            onClick={() => setFlashcardMode(m)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                              flashcardMode === m ? 'bg-purple-600 text-white' : 'bg-[#182133] text-zinc-400'
                            }`}
                          >
                            {m.replace(' Mode', '')}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={() => loadOrGenerateFlashcards(true)}
                      disabled={flashcardsLoading}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md flex items-center gap-1.5"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Generate Now</span>
                    </button>
                  </div>
                </div>
              )}

              {flashcardsLoading ? (
                <div className="py-20 flex flex-col items-center justify-center space-y-3 text-zinc-400">
                  <Loader2 className="h-6 w-6 animate-spin text-purple-400" />
                  <p className="text-xs">Extracting flashcard concepts from your notes...</p>
                </div>
              ) : flashcardsError ? (
                <div className="p-4 rounded-xl border border-red-500/30 bg-red-950/20 text-red-300 text-xs">
                  {flashcardsError}
                  <button onClick={() => loadOrGenerateFlashcards(true)} className="block mt-2 font-bold underline">Retry</button>
                </div>
              ) : flashcards.length > 0 ? (
                <div className="space-y-6 text-center">
                  
                  {/* Real 3D Perspective Flashcard Flip */}
                  <div className="perspective-1000 w-full min-h-[260px] sm:min-h-[300px]">
                    <div
                      onClick={() => setCardFlipped(prev => !prev)}
                      className={`relative w-full h-full min-h-[260px] sm:min-h-[300px] transition-transform duration-500 transform-style-3d cursor-pointer select-none ${
                        cardFlipped ? 'rotate-y-180' : ''
                      }`}
                    >
                      {/* FRONT FACE */}
                      <div className="absolute inset-0 w-full h-full rounded-2xl bg-[#121622] border border-[#1e293b] p-6 sm:p-8 flex flex-col justify-between shadow-2xl backface-hidden">
                        <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono">
                          <span className="px-2 py-0.5 rounded bg-purple-950/40 text-purple-300 border border-purple-500/20 font-bold">
                            {flashcards[cardIndex]?.topic || 'Concept'}
                          </span>
                          <span>Card {cardIndex + 1} of {flashcards.length}</span>
                        </div>

                        <div className="py-6 flex flex-col items-center justify-center">
                          <div className="h-9 w-9 rounded-full bg-[#182133] border border-[#223049] flex items-center justify-center text-purple-400 mb-4">
                            <Lightbulb className="h-4.5 w-4.5" />
                          </div>
                          <h3 className="text-base sm:text-lg font-bold text-white text-center leading-relaxed">
                            {flashcards[cardIndex]?.front}
                          </h3>
                        </div>

                        <div className="text-[11px] text-zinc-500 font-mono tracking-wider uppercase border-t border-[#1e293b]/60 pt-2">
                          Tap to reveal answer ↺
                        </div>
                      </div>

                      {/* BACK FACE */}
                      <div className="absolute inset-0 w-full h-full rounded-2xl bg-[#151c2c] border border-purple-500/40 p-6 sm:p-8 flex flex-col justify-between shadow-2xl backface-hidden rotate-y-180">
                        <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono">
                          <span className="text-purple-300 font-bold">Answer & Key Takeaway</span>
                          {cardProgressMap[cardIndex] && (
                            <span className="text-emerald-400 font-bold">Marked: {cardProgressMap[cardIndex]}</span>
                          )}
                        </div>

                        <div className="py-4 flex items-center justify-center overflow-y-auto max-h-[160px]">
                          <p className="text-xs sm:text-sm text-zinc-200 text-center leading-relaxed font-sans whitespace-pre-wrap">
                            {flashcards[cardIndex]?.back}
                          </p>
                        </div>

                        <div className="text-[11px] text-zinc-500 font-mono tracking-wider uppercase border-t border-[#1e293b]/60 pt-2">
                          Rate difficulty below to advance
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Restored Review Difficulty Controls */}
                  {cardFlipped ? (
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2 animate-fade-in w-full max-w-sm mx-auto">
                      <button
                        onClick={() => handleMarkDifficulty('Don\'t Know')}
                        className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <span>Don't Know</span>
                        <span>🚨</span>
                      </button>
                      <button
                        onClick={() => handleMarkDifficulty('Known')}
                        className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <span>Known</span>
                        <span>✅</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setCardFlipped(true)}
                      className="px-6 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md cursor-pointer"
                    >
                      Show Answer
                    </button>
                  )}

                  {/* Navigation Controls: < 1 / 10 > */}
                  <div className="flex items-center justify-center gap-6 pt-3">
                    <button
                      onClick={() => {
                        setCardFlipped(false);
                        setCardIndex(prev => Math.max(0, prev - 1));
                      }}
                      disabled={cardIndex === 0}
                      className={`p-2 rounded-xl border border-[#1e293b] ${
                        cardIndex === 0 ? 'text-zinc-600 opacity-50 cursor-not-allowed' : 'text-zinc-300 hover:text-white hover:bg-[#182133] cursor-pointer'
                      }`}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>

                    <span className="text-xs font-mono font-medium text-zinc-400">
                      {cardIndex + 1} / {flashcards.length}
                    </span>

                    <button
                      onClick={() => {
                        setCardFlipped(false);
                        setCardIndex(prev => Math.min(flashcards.length - 1, prev + 1));
                      }}
                      disabled={cardIndex === flashcards.length - 1}
                      className={`p-2 rounded-xl border border-[#1e293b] ${
                        cardIndex === flashcards.length - 1 ? 'text-zinc-600 opacity-50 cursor-not-allowed' : 'text-zinc-300 hover:text-white hover:bg-[#182133] cursor-pointer'
                      }`}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                </div>
              ) : (
                <div className="py-12 text-center text-zinc-500 text-xs">
                  No flashcards found. Click configure to generate.
                </div>
              )}

            </div>
          )}

          {/* ------------------------------------------------ */}
          {/* 4. MIND MAP VIEW (Restored 8 Styles & Canvas) */}
          {/* ------------------------------------------------ */}
          {activeTool === 'mindmap' && (
            <div className="w-full h-full min-h-[500px] flex flex-col space-y-4 animate-fade-in text-left">
              
              {/* Mind Map Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#1e293b]">
                <div>
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <Network className="h-5 w-5 text-purple-400" />
                    <span>Concept Mind Map</span>
                  </h2>
                  <p className="text-xs text-zinc-400">Interactive visual concept tree rendered from your lesson</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowMindMapConfig(prev => !prev)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#141b2a] border border-[#223049] text-xs text-zinc-300 hover:text-white"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-purple-400" />
                    <span>Choose Style</span>
                  </button>
                </div>
              </div>

              {/* Strictly 2 Mind Map Styles: Expandable Tree Map & Exhaustive Detail Map */}
              {showMindMapConfig && (
                <div className="p-4 rounded-2xl bg-[#F0EFEC] dark:bg-[#121622] border border-[#E5DACE] dark:border-[#1e293b] space-y-3">
                  <span className="text-[10px] font-mono uppercase text-[#625F58] dark:text-zinc-400 block">Choose Visual Arrangement Style</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {MIND_MAP_STYLES.map((st) => (
                      <button
                        key={st}
                        onClick={() => setSelectedMindMapStyle(st)}
                        className={`p-3 rounded-xl border text-left text-xs font-semibold transition-all cursor-pointer ${
                          selectedMindMapStyle === st 
                            ? 'bg-[#7C4DEF] text-white border-[#7C4DEF] shadow-xs' 
                            : 'bg-[#FFFFFF] dark:bg-[#182133] text-[#625F58] dark:text-zinc-400 border-[#E5DACE] dark:border-[#223049] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#202c44] hover:text-[#171613] dark:hover:text-white'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold">{st}</span>
                          {selectedMindMapStyle === st && <span className="h-2 w-2 rounded-full bg-white" />}
                        </div>
                        <p className="text-[11px] text-[#625F58] dark:text-zinc-400 font-normal mt-1">
                          {st === 'Expandable Tree Map'
                            ? 'Interactive tree map with expandable branches, circular controls, and left-to-right hierarchy.'
                            : 'Exhaustive breakdown covering 100% of concepts, definitions, and formulas.'}
                        </p>
                      </button>
                    ))}
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={() => loadOrGenerateMindMap(true)}
                      disabled={mindMapLoading}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Generate Now</span>
                    </button>
                  </div>
                </div>
              )}

              {mindMapLoading ? (
                <div className="py-24 flex flex-col items-center justify-center space-y-3 text-zinc-400">
                  <Loader2 className="h-6 w-6 animate-spin text-purple-400" />
                  <p className="text-xs">Synthesizing interactive concept nodes...</p>
                </div>
              ) : mindMapError ? (
                <div className="p-4 rounded-xl border border-red-500/30 bg-red-950/20 text-red-300 text-xs">
                  {mindMapError}
                  <button onClick={() => loadOrGenerateMindMap(true)} className="block mt-2 font-bold underline">Retry</button>
                </div>
              ) : mindMapData ? (
                <div className="w-full">
                  <MindMapViewer 
                    mindMapJson={typeof mindMapData === 'string' ? mindMapData : JSON.stringify(mindMapData)} 
                    title={note.title} 
                    styleName={selectedMindMapStyle}
                    defaultViewMode={selectedMindMapStyle === 'Expandable Tree Map' ? 'expandable-tree' : 'exhaustive'}
                  />
                </div>
              ) : (
                <div className="py-16 text-center text-zinc-500 text-xs">
                  Click to generate the mind map for this topic.
                </div>
              )}

            </div>
          )}



        </div>

      </main>

      {/* ---------------------------------------------------- */}
      {/* MOBILE BOTTOM NAVIGATION BAR */}
      {/* ---------------------------------------------------- */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 h-14 bg-[#0d121e]/95 backdrop-blur-md border-t border-[#1e293b] flex items-center justify-around px-2 z-40">


        <button
          onClick={() => setActiveTool('notes')}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-lg text-[10px] font-medium transition-colors ${
            activeTool === 'notes' ? 'text-purple-400 font-bold' : 'text-zinc-400'
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>Notes</span>
        </button>

        <button
          onClick={() => setActiveTool('quiz')}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-lg text-[10px] font-medium transition-colors ${
            activeTool === 'quiz' ? 'text-purple-400 font-bold' : 'text-zinc-400'
          }`}
        >
          <CheckSquare className="h-4 w-4" />
          <span>Quiz</span>
        </button>

        <button
          onClick={() => setActiveTool('flashcards')}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-lg text-[10px] font-medium transition-colors ${
            activeTool === 'flashcards' ? 'text-purple-400 font-bold' : 'text-zinc-400'
          }`}
        >
          <Layers className="h-4 w-4" />
          <span>Cards</span>
        </button>

        <button
          onClick={() => setActiveTool('mindmap')}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-lg text-[10px] font-medium transition-colors ${
            activeTool === 'mindmap' ? 'text-purple-400 font-bold' : 'text-zinc-400'
          }`}
        >
          <Network className="h-4 w-4" />
          <span>Map</span>
        </button>
      </nav>

      {/* ---------------------------------------------------- */}
      {/* SLIDE-OVER ASK AI PANEL */}
      {/* ---------------------------------------------------- */}
      {askAIOpen && (
        <div className="fixed inset-y-0 right-0 w-full sm:w-96 bg-[#0f1422] border-l border-[#1e293b] shadow-2xl z-50 flex flex-col animate-fade-in">
          <div className="h-14 border-b border-[#1e293b] px-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-purple-400" />
              <span className="text-sm font-bold text-white">Ask AI Teacher</span>
            </div>
            <button
              onClick={() => setAskAIOpen(false)}
              className="p-1 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-hidden p-3">
            <StudyChatPanel
              contextText={note.notesText}
              materialTitle={note.title}
              materialType="notes"
            />
          </div>
        </div>
      )}

      {showXpExplosion && (
        <XpCrystalSmash
          earnedXp={earnedXpAmount}
          previousTotalXp={prevTotalXp}
          newTotalXp={newTotalXp}
          attemptId={lastAttemptId}
          sourceTitle={quiz?.title || note.title}
          onComplete={() => setShowXpExplosion(false)}
        />
      )}

    </div>
  );
}

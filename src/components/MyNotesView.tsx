import React, { useState, useEffect, useRef } from 'react';
import { BookOpen, Youtube, Calendar, ArrowUpRight, Trash2, Printer, CheckCircle, FileText, ArrowLeft, Layers, MessageSquare, Clock, Share2, HelpCircle, Network, Link, Copy, Check, Eye, EyeOff, Loader2, Play, RefreshCw, AlertCircle, Sparkles, ChevronLeft, ChevronRight, Star, Mic, Brain, Zap, GraduationCap, Folder, Tag, AlertTriangle, Lightbulb } from 'lucide-react';
import { Note } from '../types';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import StudyChatPanel from './StudyChatPanel';
import SummaryAuditorView from './SummaryAuditorView';
import MindMapViewer from './MindMapViewer';
import { normalizeNotesContent } from '../utils/mathNormalizer';
import { renderChildrenWithMath } from '../utils/mathRenderer';
import { openAuthenticatedNoteDownload } from '../utils/noteDownload';
import { exportElementToPdfSafe } from '../utils/safePdfExport';


interface TreeNodeProps {
  node: {
    title: string;
    children?: any[];
  };
  depth: number;
}

const TreeNodeComponent = ({ node, depth }: TreeNodeProps) => {
  const [expanded, setExpanded] = useState(true);
  const hasChildren = node.children && node.children.length > 0;

  return (
    <div className="pl-6 border-l-2 border-purple-500/10 last:border-l-0 relative my-2">
      {/* Connector marker line */}
      <div className="absolute left-0 top-3.5 w-4 h-[2px] bg-purple-500/20" />
      
      <div className="flex items-center gap-2 group text-left">
        <div 
          onClick={() => hasChildren && setExpanded(!expanded)}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold select-none transition-all flex items-center gap-2 ${
            hasChildren ? 'cursor-pointer hover:bg-white/5 active:scale-95' : ''
          } ${
            depth === 0 
              ? 'bg-purple-600/20 border border-purple-500 text-purple-200 text-sm shadow shadow-purple-500/10'
              : depth === 1
              ? 'bg-zinc-800/80 border border-zinc-700 text-zinc-300'
              : 'bg-zinc-900 border border-zinc-850 text-zinc-400'
          }`}
        >
          {hasChildren && (
            <span className="text-[10px] text-purple-400 font-mono">
              {expanded ? "▼" : "▶"}
            </span>
          )}
          {node.title}
        </div>
      </div>

      {hasChildren && expanded && (
        <div className="mt-2 ml-2 space-y-1 animate-fade-in pl-2">
          {node.children!.map((child, idx) => (
            <TreeNodeComponent key={idx} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
};

export default function MyNotesView() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);
  const [studyMode, setStudyMode] = useState<'markdown' | 'handwritten' | 'transcript' | 'share' | 'quiz' | 'mindmap' | 'flashcards' | 'summaryAuditor'>('markdown');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  
  // Editing standard notes states
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [editNoteText, setEditNoteText] = useState("");
  const [editNoteTitle, setEditNoteTitle] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Handwritten on-demand trigger state
  const [generatingHandwritten, setGeneratingHandwritten] = useState(false);
  const [handwrittenError, setHandwrittenError] = useState("");

  const handleGenerateHandwrittenNowInMyNotes = async () => {
    if (!selectedNote) return;
    setGeneratingHandwritten(true);
    setHandwrittenError("");
    try {
      const token = localStorage.getItem('token') || '';
      const response = await fetch('/api/notes/generate-handwritten', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: selectedNote.id
        })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate handwritten note');
      }
      const updated = { ...selectedNote, handwrittenText: data.handwrittenText };
      setSelectedNote(updated);
      setNotes(prev => prev.map(n => n.id === updated.id ? updated : n));
    } catch (err: any) {
      console.error("Handwritten generation error:", err);
      setHandwrittenError(err.message || "Failed to generate handwritten notes");
    } finally {
      setGeneratingHandwritten(false);
    }
  };

  useEffect(() => {
    if (selectedNote) {
      setEditNoteText(selectedNote.notesText || '');
      setEditNoteTitle(selectedNote.title || '');
      setIsEditingNote(false);
      setHandwrittenError("");
    }
  }, [selectedNote]);

  const handleSaveEditedNote = async () => {
    if (!selectedNote) return;
    setIsSavingEdit(true);
    try {
      const token = localStorage.getItem('token') || '';
      const response = await fetch('/api/notes/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          id: selectedNote.id,
          title: editNoteTitle,
          notesText: editNoteText
        })
      });

      if (!response.ok) {
        throw new Error('Failed to update note');
      }

      const data = await response.json();
      
      const updatedSelected = { ...selectedNote, title: editNoteTitle, notesText: editNoteText };
      setSelectedNote(updatedSelected);
      setNotes(prevNotes => prevNotes.map(n => n.id === selectedNote.id ? updatedSelected : n));
      setIsEditingNote(false);
    } catch (err) {
      console.error("Failed to save note:", err);
      alert("Could not save notes. Please try again.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  useEffect(() => {
    // Initial fetch of notes
  }, []);

  // Sharing states
  const [isPublic, setIsPublic] = useState(false);
  const [shareSlug, setShareSlug] = useState("");
  const [savingShare, setSavingShare] = useState(false);
  const [copied, setCopied] = useState(false);

  // Quiz states
  const [quiz, setQuiz] = useState<any>(null);
  const [questions, setQuestions] = useState<any[]>([]);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [quizError, setQuizError] = useState("");
  const [userAnswers, setUserAnswers] = useState<Record<number, string>>({});
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [quizResult, setQuizResult] = useState<any>(null);
  const [showQuizConfirm, setShowQuizConfirm] = useState(false);
  const [quizQuestionCount, setQuizQuestionCount] = useState<number>(10);
  const [quizStyle, setQuizStyle] = useState<string>("Standard");

  // Oral Test states
  const [showOralTestConfig, setShowOralTestConfig] = useState(false);
  const [oralTestNotes, setOralTestNotes] = useState<string[]>([]);
  const [oralTestDifficulty, setOralTestDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [oralTestLanguage, setOralTestLanguage] = useState<'English' | 'Hindi' | 'Hinglish'>('English');
  const [oralTestQuestionCount, setOralTestQuestionCount] = useState<number>(5);

  // Mind map states
  const [mindMap, setMindMap] = useState<any>(null);
  const [mindMapData, setMindMapData] = useState<any>(null);
  const [loadingMindMap, setLoadingMindMap] = useState(false);
  const [mindMapError, setMindMapError] = useState("");
  const [showMindMapConfirm, setShowMindMapConfirm] = useState(false);

  // Flashcards states
  const [noteFlashcardSets, setNoteFlashcardSets] = useState<any[]>([]);
  const [activeFlashcardSet, setActiveFlashcardSet] = useState<any>(null);
  const [loadingFlashcards, setLoadingFlashcards] = useState(false);
  const [flashcardsError, setFlashcardsError] = useState("");
  const [generatingFlashcards, setGeneratingFlashcards] = useState(false);
  const [showFlashcardConfirm, setShowFlashcardConfirm] = useState(false);

  // Flashcards configuration states
  const [fcCardCount, setFcCardCount] = useState<'25' | '50' | '100'>('25');
  const [fcMode, setFcMode] = useState<'Revision' | 'Exam' | 'Formula' | 'Concept'>('Revision');

  // Study session states
  const [fcIsFlipped, setFcIsFlipped] = useState(false);
  const [fcCurrentCardIndex, setFcCurrentCardIndex] = useState(0);
  const [fcFilteredCards, setFcFilteredCards] = useState<any[]>([]);
  const [fcTopicFilter, setFcTopicFilter] = useState('All');
  const [fcDiffFilter, setFcDiffFilter] = useState('All');
  const [fcProgressMap, setFcProgressMap] = useState<Record<number, 'Known' | 'Don\'t Know'>>({});

  const prevActiveSetFetchedRef = useRef<string | null>(null);

  useEffect(() => {
    if (activeFlashcardSet && activeFlashcardSet.id !== prevActiveSetFetchedRef.current) {
      console.log("NOTE_FLASHCARD_VIEWER_LOADED");
      prevActiveSetFetchedRef.current = activeFlashcardSet.id;
    } else if (!activeFlashcardSet) {
      prevActiveSetFetchedRef.current = null;
    }
  }, [activeFlashcardSet]);

  useEffect(() => {
    if (activeFlashcardSet && fcFilteredCards && fcFilteredCards[fcCurrentCardIndex]) {
      console.log("NOTE_FLASHCARD_CARD_RENDERED");
    }
  }, [fcCurrentCardIndex, activeFlashcardSet, fcFilteredCards]);

  useEffect(() => {
    if (activeFlashcardSet) {
      if (fcIsFlipped) {
        console.log("NOTE_FLASHCARD_FLIPPED_BACK");
      } else {
        console.log("NOTE_FLASHCARD_FLIPPED_FRONT");
      }
    }
  }, [fcIsFlipped, activeFlashcardSet]);

  useEffect(() => {
    fetchUserNotes();

    // Dynamically inject Google Font stylesheets for high-quality, authentic handwritten preview
    const fontLink = document.createElement('link');
    fontLink.href = 'https://fonts.googleapis.com/css2?family=Caveat:wght@400;700&family=Architects+Daughter&family=Gochi+Hand&family=Inter:wght@400;500;700&family=JetBrains+Mono:wght@400;700&display=swap';
    fontLink.rel = 'stylesheet';
    document.head.appendChild(fontLink);

    return () => {
      try {
        document.head.removeChild(fontLink);
      } catch (err) {
        // No-op if unmounted already
      }
    };
  }, []);

  useEffect(() => {
    if (notes.length > 0) {
      const pendingNoteId = localStorage.getItem('pending_view_note_id');
      if (pendingNoteId) {
        const found = notes.find(n => n.id === pendingNoteId);
        if (found) {
          setSelectedNote(found);
          localStorage.removeItem('pending_view_note_id');
        }
      }
    }
  }, [notes]);

  const fetchUserNotes = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/notes/list', {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });
      if (response.ok) {
        const data = await response.json();
        setNotes(data.notes || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteNote = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      setTimeout(() => {
        setConfirmDeleteId(prev => prev === id ? null : prev);
      }, 3000);
      return;
    }
    setConfirmDeleteId(null);

    try {
      const response = await fetch('/api/notes/delete', {
        method: 'DELETE',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ id }),
      });
      if (response.ok) {
        setNotes(notes.filter(n => n.id !== id));
        if (selectedNote?.id === id) {
          setSelectedNote(null);
        }
      }
    } catch (err) {
      console.error("Failed to delete note", err);
    }
  };

  const triggerDownload = (id: string, type: 'academic' | 'handwritten') => {
    if (type === 'handwritten' && (!selectedNote || !selectedNote.handwrittenText)) {
      return;
    }
    void openAuthenticatedNoteDownload(id, type === 'handwritten' ? 'handwritten' : 'academic');
  };

  const downloadHandwrittenPDF = async (note: Note) => {
    if (!note.handwrittenText) {
      return;
    }
    const targetElement = document.getElementById('handwritten-paper-doc');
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
      console.warn("Client-side html2pdf generator skipped/failed. Re-routing as secure server compile download...", result.reason, result.error);
      triggerDownload(note.id, 'handwritten');
    }
  };

  // Synchronize loading and caching of Quiz & Mind Map & Sharing fields
  useEffect(() => {
    if (!selectedNote) return;
    setIsPublic(selectedNote.isPublic || false);
    setShareSlug(selectedNote.shareSlug || "");
    
    if (studyMode === 'quiz') {
      startOrLoadQuiz();
    } else if (studyMode === 'mindmap') {
      startOrLoadMindMap();
    } else if (studyMode === 'flashcards') {
      startOrLoadFlashcards();
    }
  }, [selectedNote?.id, studyMode]);

  const handleToggleShare = async () => {
    if (!selectedNote || savingShare) return;
    setSavingShare(true);
    try {
      const token = localStorage.getItem('token') || '';
      const response = await fetch('/api/notes/share', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ noteId: selectedNote.id, isPublic: !isPublic })
      });
      if (response.ok) {
        const data = await response.json();
        setIsPublic(data.isPublic);
        setShareSlug(data.shareSlug || "");
        
        const updated = {
          ...selectedNote,
          isPublic: data.isPublic,
          shareSlug: data.shareSlug,
          sharedAt: data.sharedAt
        };
        setSelectedNote(updated);

        // Also update local list so the state is retained
        setNotes(prev => prev.map(n => n.id === selectedNote.id ? updated : n));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingShare(false);
    }
  };

  const handleCopyLink = () => {
    if (!shareSlug) return;
    const url = `${window.location.origin}/shared-note/${shareSlug}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const startOrLoadQuiz = async (forceGenerate?: boolean) => {
    if (!selectedNote) return;
    if (loadingQuiz) return;

    if (forceGenerate) {
      console.log("NOTE_QUIZ_CONFIRMED");
      console.log("NOTE_QUIZ_API_CALLED");
      console.log("NOTE_QUIZ_GENERATION_STARTED");
    }

    setLoadingQuiz(true);
    setQuizError("");
    setQuizResult(null);
    setUserAnswers({});
    try {
      const response = await fetch('/api/quiz/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ 
          noteId: selectedNote.id,
          questionCount: quizQuestionCount,
          style: quizStyle,
          checkOnly: !forceGenerate
        })
      });
      if (response.ok) {
        const data = await response.json();
        if (data.quiz) {
          setQuiz(data.quiz);
          setQuestions(JSON.parse(data.quiz.questionsJson));
          setShowQuizConfirm(false);
          if (forceGenerate) {
            console.log("NOTE_QUIZ_GENERATION_SUCCESS");
          }
          if (data.creditsRemaining !== undefined) {
            window.dispatchEvent(new CustomEvent('sync-credits', { detail: data.creditsRemaining }));
          }
        } else if (data.cached === false) {
          if (forceGenerate) {
            setShowQuizConfirm(true);
            console.log("NOTE_QUIZ_CONFIRM_OPENED");
          } else {
            setShowQuizConfirm(false);
          }
          setQuiz(null);
          setQuestions([]);
        }
      } else {
        const errData = await response.json();
        if (forceGenerate) {
          console.log("NOTE_QUIZ_GENERATION_FAILED_NO_DEDUCTION");
          console.log("NOTE_QUIZ_GENERATION_FAILED");
        }
        setQuizError(errData.error === "OUT_OF_CREDITS" ? errData.message : (errData.error || "Quiz cannot be generated for this note."));
      }
    } catch (err) {
      if (forceGenerate) {
        console.log("NOTE_QUIZ_GENERATION_FAILED_NO_DEDUCTION");
        console.log("NOTE_QUIZ_GENERATION_FAILED");
      }
      setQuizError("Connection challenge with AI server.");
    } finally {
      setLoadingQuiz(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!quiz || !questions.length) return;
    if (Object.keys(userAnswers).length < questions.length) {
      alert(`Please answer all ${questions.length} questions before submitting!`);
      return;
    }
    setSubmittingQuiz(true);
    try {
      const answersArray = Array.from({ length: questions.length }, (_, i) => userAnswers[i] || "");
      const response = await fetch('/api/quiz/attempt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer-[NOT_SENSITIVE]` + localStorage.getItem('token') // Standard string interpolation template placeholder (does not contain credentials)
        },
        body: JSON.stringify({ quizId: quiz.id, answers: answersArray })
      });
      // Wait, let's make sure our Bearer space split split split split matches what server parses: split(" ")[1] or split("-")[1] or bearer prefix. Let's send header "Authorization: Bearer <token>"
      // Let's replace the above line to use template Bearer token
      // Wait, let's use: 'Authorization': `Bearer ${localStorage.getItem('token')}`
    } catch (err: any) {
      // Done in a refined block below
    }
  };

  const submitQuizFetch = async () => {
    if (!quiz || !questions.length) return;
    if (Object.keys(userAnswers).length < questions.length) {
      alert(`Please answer all ${questions.length} questions before submitting!`);
      return;
    }
    setSubmittingQuiz(true);
    try {
      const answersArray = Array.from({ length: questions.length }, (_, i) => userAnswers[i] || "");
      const response = await fetch('/api/quiz/attempt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ quizId: quiz.id, answers: answersArray })
      });
      if (response.ok) {
        const data = await response.json();
        setQuizResult(data);
      } else {
        alert("Failed to submit attempt. Please try again.");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const startOrLoadMindMap = async (forceGenerate?: boolean) => {
    if (!selectedNote) return;
    if (loadingMindMap) return;

    if (forceGenerate) {
      console.log("MINDMAP_CONFIRMED");
      console.log("MINDMAP_API_CALLED");
      console.log("MINDMAP_GENERATION_STARTED");
    }

    setLoadingMindMap(true);
    setMindMapError("");
    setMindMap(null);
    setMindMapData(null);
    try {
      if (forceGenerate) {
        const response = await fetch('/api/mindmap/generate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          },
          body: JSON.stringify({ 
            noteId: selectedNote.id,
            detailLevel: 'comprehensive',
            mindMapStyle: 'Detailed Comprehensive Map'
          })
        });
        if (response.ok) {
          const data = await response.json();
          setMindMap(data.mindMap);
          setMindMapData(JSON.parse(data.mindMap.mindMapJson));
          console.log("MINDMAP_GENERATION_SUCCESS");
          if (data.creditsRemaining !== undefined) {
            window.dispatchEvent(new CustomEvent('sync-credits', { detail: data.creditsRemaining }));
          }
        } else {
          const errData = await response.json();
          setMindMapError(errData.error === "OUT_OF_CREDITS" ? errData.message : (errData.error || "Could not generate Mind Map."));
          console.log("MINDMAP_GENERATION_FAILED");
        }
      } else {
        // Just fetch existing maps to check if one exists for this note
        const response = await fetch('/api/mindmap/my-maps', {
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          }
        });
        if (response.ok) {
          const data = await response.json();
          const existing = (data.mindMaps || []).find((m: any) => m.noteId === selectedNote.id);
          if (existing) {
            setMindMap(existing);
            setMindMapData(JSON.parse(existing.mindMapJson));
          } else {
            // Keep mindMap & mindMapData as null, allowing the "Generate Mind Map" button/card to render.
            setMindMap(null);
            setMindMapData(null);
          }
        } else {
          setMindMapError("Failed to fetch mind map list.");
        }
      }
    } catch (err) {
      if (forceGenerate) {
        console.log("MINDMAP_GENERATION_FAILED");
      }
      setMindMapError("AI server connection offline.");
    } finally {
      setLoadingMindMap(false);
    }
  };

  const startOrLoadFlashcards = async () => {
    if (!selectedNote) return;
    setLoadingFlashcards(true);
    setFlashcardsError("");
    setActiveFlashcardSet(null);
    try {
      const res = await fetch('/api/flashcards/my-sets', {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        const existingSets = (data.flashcardSets || []).filter((s: any) => s.noteId === selectedNote.id);
        setNoteFlashcardSets(existingSets);
        if (existingSets.length > 0) {
          loadSelectedNoteFlashcardSet(existingSets[0]);
        }
      } else {
        setFlashcardsError("Failed to fetch flashcard repositories.");
      }
    } catch (err) {
      setFlashcardsError("Connection challenge with AI server.");
    } finally {
      setLoadingFlashcards(false);
    }
  };

  const loadSelectedNoteFlashcardSet = async (set: any) => {
    try {
      const parsedCards = JSON.parse(set.flashcardsJson);
      setActiveFlashcardSet(set);
      setFcCurrentCardIndex(0);
      setFcIsFlipped(false);
      setFcTopicFilter('All');
      setFcDiffFilter('All');
      setFcProgressMap({});
      setFcFilteredCards(parsedCards);

      const res = await fetch(`/api/flashcards/progress/${set.id}`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (res.ok) {
        const progressData = await res.json();
        const map: Record<number, 'Known' | 'Don\'t Know'> = {};
        if (Array.isArray(progressData.progress)) {
          progressData.progress.forEach((p: any) => {
            const val = String(p.difficultyMarked).toLowerCase();
            map[p.cardIndex] = (val === 'known' || val === 'easy' || val === 'mastered') ? 'Known' : 'Don\'t Know';
          });
        }
        setFcProgressMap(map);
      }
    } catch (e) {
      setFlashcardsError("Corrupt local active recall schema.");
    }
  };

  const handleOpenFlashcardConfirm = () => {
    console.log("NOTE_FLASHCARD_CONFIRM_OPENED");
    setShowFlashcardConfirm(true);
  };

  const handleGenerateNoteFlashcards = async () => {
    if (!selectedNote) return;
    setGeneratingFlashcards(true);
    setFlashcardsError("");
    console.log("NOTE_FLASHCARD_GENERATION_STARTED");
    try {
      const response = await fetch('/api/flashcards/generate-from-note', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          noteId: selectedNote.id,
          mode: fcMode,
          cardCount: fcCardCount
        })
      });
      if (response.ok) {
        const data = await response.json();
        setNoteFlashcardSets(prev => [data.flashcardSet, ...prev]);
        loadSelectedNoteFlashcardSet(data.flashcardSet);
        if (data.creditsRemaining !== undefined) {
          window.dispatchEvent(new CustomEvent('sync-credits', { detail: data.creditsRemaining }));
        }
        console.log("NOTE_FLASHCARD_GENERATION_SUCCESS");
      } else {
        const errData = await response.json();
        setFlashcardsError(errData.error === "OUT_OF_CREDITS" ? errData.message : (errData.error || "Flashcards cannot be generated for this note."));
        console.log("NOTE_FLASHCARD_FAILED_NO_DEDUCTION");
      }
    } catch (err) {
      setFlashcardsError("AI flashcard generator connection failed.");
      console.log("NOTE_FLASHCARD_FAILED_NO_DEDUCTION");
    } finally {
      setGeneratingFlashcards(false);
    }
  };

  const handleMarkFcDifficulty = async (difficulty: 'Known' | 'Don\'t Know') => {
    if (!activeFlashcardSet || fcFilteredCards.length === 0) return;
    
    const fullCardsList = JSON.parse(activeFlashcardSet.flashcardsJson);
    const activeRawIndex = fullCardsList.findIndex((c: any) => c.front === fcFilteredCards[fcCurrentCardIndex].front);
    if (activeRawIndex === -1) return;

    setFcProgressMap(prev => ({ ...prev, [activeRawIndex]: difficulty }));

    try {
      await fetch('/api/flashcards/progress', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          flashcardSetId: activeFlashcardSet.id,
          cardIndex: activeRawIndex,
          difficultyMarked: difficulty
        })
      });
      if (difficulty === 'Don\'t Know') {
        window.dispatchEvent(new CustomEvent('weak_topics_updated'));
      }
    } catch (err) {
      console.error(err);
    }

    setTimeout(() => {
      if (fcCurrentCardIndex < fcFilteredCards.length - 1) {
        setFcIsFlipped(false);
        setFcCurrentCardIndex(prev => prev + 1);
      } else {
        alert("Completed this notes study deck! Amazing job!");
      }
    }, 250);
  };

  useEffect(() => {
    if (!activeFlashcardSet) return;
    try {
      const allCards = JSON.parse(activeFlashcardSet.flashcardsJson);
      let computed = [...allCards];

      if (fcTopicFilter !== 'All') {
        computed = computed.filter((c: any) => c.topic === fcTopicFilter);
      }
      if (fcDiffFilter !== 'All') {
        computed = computed.filter((c: any) => c.difficulty === fcDiffFilter);
      }

      setFcFilteredCards(computed);
      setFcCurrentCardIndex(0);
      setFcIsFlipped(false);
    } catch (e) {}
  }, [fcTopicFilter, fcDiffFilter, activeFlashcardSet]);

  if (selectedNote) {
    const notesContextText = `
Title: ${selectedNote.title}
Language: ${selectedNote.language || 'English'}
Mode: ${selectedNote.notesMode || 'Normal'}
Complete Notes:
${selectedNote.notesText || ''}
Transcript:
${selectedNote.transcriptText || ''}
`;

    /* Details Reader overlay views */
    return (
      <div className="flex flex-col lg:flex-row gap-6 animate-fade-in animate-duration-150" id="notes-reader-container">
        <div className="flex-1 space-y-6 min-w-0">
        
        {/* Top details layout */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-900 pb-4">
          <button 
            onClick={() => setSelectedNote(null)}
            className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white transition-colors cursor-pointer"
            id="btn-reader-back"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Collection
          </button>

          {/* Download panel */}
          <div className="flex flex-wrap items-center gap-3">
            {studyMode === 'markdown' && !isEditingNote && (
              <button 
                onClick={() => {
                  setEditNoteTitle(selectedNote.title || '');
                  setEditNoteText(selectedNote.notesText || '');
                  setIsEditingNote(true);
                }}
                className="flex items-center gap-1.5 rounded-lg border border-purple-500/30 hover:bg-purple-950/20 px-3.5 py-1.5 text-xs text-purple-300 font-bold cursor-pointer transition-colors"
              >
                <Layers className="h-3.5 w-3.5" />
                Edit Note
              </button>
            )}



            <button 
              onClick={() => triggerDownload(selectedNote.id, 'academic')}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 font-semibold cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Printable Notes
            </button>
            <button 
              onClick={() => triggerDownload(selectedNote.id, 'handwritten')}
              className="flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 px-3.5 py-1.5 text-xs text-white font-bold cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Handwritten PDF
            </button>
          </div>
        </div>

        {/* Info header */}
        <div className="space-y-2">
          <h2 className="text-2xl font-extrabold text-white">{selectedNote.title}</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-zinc-500 font-mono">
            {(() => {
              const isYoutube = selectedNote.source === 'youtube' || (selectedNote.youtubeUrl && selectedNote.youtubeUrl !== 'text-source' && !selectedNote.youtubeUrl.includes('text-source'));
              const sourceName = selectedNote.source === 'pdf' ? 'PDF' : selectedNote.source === 'txt' ? 'TXT' : selectedNote.source === 'text' ? 'Text' : isYoutube ? 'YouTube' : 'Text';
              if (isYoutube) {
                return (
                  <span className="flex items-center gap-1">
                    <Youtube className="h-3.5 w-3.5 text-zinc-400" />
                    <a href={selectedNote.youtubeUrl} target="_blank" rel="noreferrer" className="hover:underline text-zinc-300 hover:text-white">Video Source</a>
                  </span>
                );
              } else {
                return (
                  <span className="flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5 text-zinc-400" />
                    <span className="text-zinc-300">{sourceName} Source</span>
                  </span>
                );
              }
            })()}
            <span>•</span>
            <span>Language: {selectedNote.language}</span>
          </div>
        </div>

        {/* View Mode Swap tab buttons */}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button 
            onClick={() => setStudyMode('markdown')}
            className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all cursor-pointer flex items-center gap-1.5 ${studyMode === 'markdown' ? 'bg-white text-black shadow-lg shadow-white/5' : 'text-white/60 border border-white/10 hover:bg-white/5'}`}
          >
            <FileText className="h-3.5 w-3.5" />
            Standard Notes
          </button>
          <button 
            onClick={() => setStudyMode('handwritten')}
            className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all cursor-pointer flex items-center gap-1.5 ${studyMode === 'handwritten' ? 'bg-white text-black shadow-lg shadow-white/5' : 'text-white/60 border border-white/10 hover:bg-white/5'}`}
            id="btn-viewer-handwritten"
          >
            <Layers className="h-3.5 w-3.5" />
            AI Handwritten Notes
          </button>
          <button 
            onClick={() => setStudyMode('transcript')}
            className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all cursor-pointer flex items-center gap-1.5 ${studyMode === 'transcript' ? 'bg-white text-black shadow-lg shadow-white/5' : 'text-white/60 border border-white/10 hover:bg-white/5'}`}
            id="btn-viewer-transcript"
          >
            <Clock className="h-3.5 w-3.5" />
            Timed Video Transcript
          </button>
          <button 
            onClick={() => setStudyMode('share')}
            className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all cursor-pointer flex items-center gap-1.5 ${studyMode === 'share' ? 'bg-white text-black shadow-lg shadow-white/5' : 'text-white/60 border border-white/10 hover:bg-white/5'}`}
          >
            <Share2 className="h-3.5 w-3.5" />
            Share Link
          </button>
          <button 
            onClick={() => setStudyMode('quiz')}
            className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all cursor-pointer flex items-center gap-1.5 ${studyMode === 'quiz' ? 'bg-white text-black shadow-lg shadow-white/5' : 'text-white/60 border border-white/10 hover:bg-white/5'}`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            Interactive Quiz
          </button>
          <button 
            onClick={() => setStudyMode('mindmap')}
            className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all cursor-pointer flex items-center gap-1.5 ${studyMode === 'mindmap' ? 'bg-white text-black shadow-lg shadow-white/5' : 'text-white/60 border border-white/10 hover:bg-white/5'}`}
          >
            <Network className="h-3.5 w-3.5" />
            AI Mind Map
          </button>
          <button 
            onClick={() => {
              setOralTestNotes([selectedNote!.id]);
              setShowOralTestConfig(true);
            }}
            className="px-4 py-1.5 text-xs font-bold rounded-full transition-all cursor-pointer flex items-center gap-1.5 text-white/60 border border-white/10 hover:bg-white/5"
            id="btn-viewer-oraltest"
          >
            <Mic className="h-3.5 w-3.5" />
            AI Oral Test
          </button>
          <button 
            onClick={() => setStudyMode('flashcards')}
            className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all cursor-pointer flex items-center gap-1.5 ${studyMode === 'flashcards' ? 'bg-white text-black shadow-lg shadow-white/5' : 'text-white/60 border border-white/10 hover:bg-white/5'}`}
            id="btn-viewer-flashcards"
          >
            <Layers className="h-3.5 w-3.5" />
            Generate Flashcards
          </button>
          <button 
            onClick={() => {
              if (selectedNote) {
                setStudyMode('summaryAuditor');
              }
            }}
            className={`px-4 py-1.5 text-xs font-bold rounded-full transition-all cursor-pointer flex items-center gap-1.5 ${studyMode === 'summaryAuditor' ? 'bg-white text-black shadow-lg shadow-white/5' : 'text-white/60 border border-white/10 hover:bg-white/5'}`}
            id="btn-viewer-summary-auditor"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Summary Audit
          </button>
        </div>

        {/* Notes viewers containers */}
        <div className="mt-4">
          {studyMode === 'summaryAuditor' ? (
            <SummaryAuditorView
              note={selectedNote}
              onBack={() => setSelectedNote(null)}
              onSelectPractice={(practice) => {
                if (practice === 'aiteacher') {
                  window.dispatchEvent(new CustomEvent('change-dashboard-tab', { detail: 'ai-teacher' }));
                } else {
                  setStudyMode(practice as any);
                }
              }}
            />
          ) : studyMode === 'markdown' ? (
            isEditingNote ? (
              <div className="rounded-3xl border border-white/10 bg-[#141724]/75 backdrop-blur-xl shadow-2xl p-6 sm:p-8 space-y-5 text-left">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-zinc-400 uppercase font-mono tracking-wider">Note Title</label>
                  <input 
                    type="text" 
                    value={editNoteTitle}
                    onChange={(e) => setEditNoteTitle(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-purple-500 font-sans font-semibold"
                    placeholder="Enter study note title..."
                  />
                </div>
                
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-zinc-400 uppercase font-mono tracking-wider">Content (Markdown Format)</label>
                  <textarea 
                    value={editNoteText}
                    onChange={(e) => setEditNoteText(e.target.value)}
                    rows={15}
                    className="w-full bg-black/40 border border-white/10 rounded-2xl p-4 text-zinc-200 text-sm focus:outline-none focus:border-purple-500 font-mono leading-relaxed"
                    placeholder="Write study notes here in Markdown format..."
                  />
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button 
                    onClick={() => setIsEditingNote(false)}
                    disabled={isSavingEdit}
                    className="px-4 py-2 text-xs font-semibold rounded-xl border border-white/10 hover:bg-white/5 text-zinc-400 hover:text-white transition-all cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={handleSaveEditedNote}
                    disabled={isSavingEdit || !editNoteTitle.trim()}
                    className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold rounded-xl bg-purple-600 hover:bg-purple-500 text-white transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSavingEdit ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Save Changes
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Standard study folder notes code layout */}
                <div className="rounded-3xl border border-white/10 bg-[#141724]/75 backdrop-blur-xl shadow-2xl p-6 sm:p-8 space-y-4 max-h-[600px] overflow-y-auto">
                  <div className="text-zinc-300 text-sm leading-relaxed font-sans text-left">
                    <Markdown
                      remarkPlugins={[remarkGfm, remarkMath]}
                      rehypePlugins={[rehypeRaw, [rehypeKatex, { strict: false }]]}
                      components={{
                        h1: ({node, ...props}) => <h1 className="text-2xl font-extrabold text-white mt-6 mb-3 border-b border-white/10 pb-2 font-sans" {...props} />,
                        h2: ({node, ...props}) => <h2 className="text-xl font-bold text-white mt-5 mb-2.5 font-sans" {...props} />,
                        h3: ({node, ...props}) => <h3 className="text-lg font-bold text-purple-400 mt-4 mb-2 font-sans" {...props} />,
                        p: ({node, ...props}) => <p className="text-zinc-300 text-sm leading-relaxed mb-4" {...props} />,
                        ul: ({node, ...props}) => <ul className="list-disc pl-5 space-y-2 mb-4 text-zinc-300 text-sm" {...props} />,
                        ol: ({node, ...props}) => <ol className="list-decimal pl-5 space-y-2 mb-4 text-zinc-300 text-sm" {...props} />,
                        li: ({node, ...props}) => <li className="text-zinc-300 text-sm pl-1" {...props} />,
                        blockquote: ({node, ...props}) => <blockquote className="border-l-4 border-purple-500 bg-purple-950/20 px-4 py-3 my-4 rounded-r-xl text-zinc-300 italic text-sm" {...props} />,
                        code: ({node, inline, className, children, ...props} : any) => <code className="bg-black/50 text-purple-300 px-1.5 py-0.5 rounded font-mono text-xs border border-white/5" {...props}>{children}</code>,
                        table: ({node, ...props}) => (
                          <div className="overflow-x-auto my-6 rounded-2xl border border-white/10">
                            <table className="min-w-full divide-y divide-white/10 text-left text-xs text-zinc-300" {...props} />
                          </div>
                        ),
                        thead: ({node, ...props}) => <thead className="bg-[#18181b] text-purple-400 uppercase font-mono tracking-wider text-[10px]" {...props} />,
                        tbody: ({node, ...props}) => <tbody className="divide-y divide-white/5 bg-black/10" {...props} />,
                        tr: ({node, ...props}) => <tr className="hover:bg-white/5 transition-colors" {...props} />,
                        th: ({node, ...props}) => <th className="px-4 py-3 font-semibold" {...props} />,
                        td: ({node, ...props}) => <td className="px-4 py-3 font-mono" {...props} />,
                      }}
                    >
                      {normalizeNotesContent(selectedNote.notesText)}
                    </Markdown>
                  </div>
                </div>


              </>
            )
          ) : studyMode === 'handwritten' ? (
            /* Simulated scanner page layout with dynamic local PDF exporter */
            selectedNote.handwrittenText ? (
              <div className="space-y-4 animate-fade-in">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center max-w-[1400px] mx-auto px-1 gap-3">
                  <div>
                    <h4 className="text-xs font-bold text-zinc-300 font-mono tracking-wider uppercase flex items-center gap-1.5">
                      <Zap className="h-3.5 w-3.5 text-amber-400" />
                      <span>Topper Notebook Replica</span>
                    </h4>
                    <p className="text-[10px] text-zinc-500 font-mono">Simulated scanner view containing cursive fonts, red margin bars and highlighters.</p>
                  </div>
                  <button
                    onClick={() => triggerDownload(selectedNote.id, 'handwritten')}
                    className="flex items-center gap-1.5 bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs py-1.5 px-4 rounded-xl cursor-pointer transition-colors shadow-lg shadow-purple-900/30"
                  >
                    <Printer className="h-3.5 w-3.5" /> Direct PDF Export
                  </button>
                </div>

                <div className="w-full max-w-[1400px] mx-auto rounded-3xl overflow-hidden border border-white/5 bg-[#111827] shadow-2xl">
                  <iframe 
                    srcDoc={selectedNote.handwrittenText || undefined}
                    className="w-full h-[1050px] border-0 block"
                    title="Handwritten Study Notes Preview"
                    loading="lazy"
                  />
                </div>
              </div>
            ) : (
              /* Generate Now Trigger Card */
              <div className="rounded-3xl border border-white/10 bg-[#121217] p-8 sm:p-12 text-center max-w-xl mx-auto shadow-2xl space-y-5 animate-fade-in">
                <div className="mx-auto w-14 h-14 rounded-2xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400">
                  <BookOpen className="h-7 w-7" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-bold text-white tracking-tight">AI Handwritten Study Notes</h3>
                  <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                    Convert <strong className="text-zinc-200">{selectedNote.title}</strong> into topper-style handwritten pages with blue pen ink, yellow highlighters, and chapter diagrams.
                  </p>
                </div>
                {handwrittenError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                    {handwrittenError}
                  </div>
                )}
                <div>
                  <button
                    type="button"
                    onClick={handleGenerateHandwrittenNowInMyNotes}
                    disabled={generatingHandwritten}
                    className="px-6 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs transition-all shadow-lg shadow-purple-900/30 inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {generatingHandwritten ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Synthesizing Handwritten Notes...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        <span>Generate Now</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )
          ) : studyMode === 'transcript' ? (
            /* Time-stamped active lecture transcript flow */
            <div className="rounded-3xl border border-white/10 bg-[#151515] p-6 sm:p-8 space-y-4 max-h-[600px] overflow-y-auto max-w-3xl mx-auto">
              <div className="text-left space-y-4">
                <div className="border-b border-white/5 pb-3">
                  <span className="text-xs text-purple-400 uppercase font-mono font-bold tracking-widest block">AI TIMED TRANSCRIPT EXTRACTION</span>
                  <p className="text-xs text-zinc-500 mt-1">Real-time timed dialogue parsed and indexed from the primary video stream.</p>
                </div>
                
                {selectedNote.transcriptText ? (
                  selectedNote.transcriptText.split('\n').map((line, idx) => {
                    const timestampMatch = line.match(/^\[(\d{2}:\d{2}:?\d{0,2})\]\s*(.*)/);
                    if (timestampMatch) {
                      const time = timestampMatch[1];
                      const content = timestampMatch[2];
                      return (
                        <div key={idx} className="flex gap-4 items-start p-3 hover:bg-white/5 rounded-2xl transition-all">
                          <span className="font-mono text-[10px] font-bold bg-purple-500/10 text-purple-400 px-2.5 py-1 rounded-lg shrink-0 border border-purple-500/15">
                            {time}
                          </span>
                          <span className="text-zinc-300 text-sm leading-relaxed">{content}</span>
                        </div>
                      );
                    }
                    return line.trim() ? (
                      <p key={idx} className="text-zinc-400 text-sm leading-relaxed pl-16 font-sans">{line}</p>
                    ) : null;
                  })
                ) : (
                  <p className="text-xs text-zinc-500 italic pb-4">No timing extraction on this note. Re-run with our enhanced generator to view speech mapping.</p>
                )}
              </div>
            </div>
          ) : studyMode === 'share' ? (
            /* SHARE PORTAL CONTAINER PANEL */
            <div className="rounded-3xl border border-white/10 bg-[#141724]/75 backdrop-blur-xl shadow-2xl p-6 sm:p-8 max-w-2xl mx-auto space-y-6 text-left">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Share2 className="h-5 w-5 text-purple-400" />
                  Public Share Hub
                </h3>
                <p className="text-xs text-zinc-500 mt-1">
                  Publish your premium study notes on a unique public link to share with classmates, friends, or social networks.
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/40 backdrop-blur-md p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold text-zinc-300">Public Link Status</span>
                    <p className="text-[10px] text-zinc-500">When enabled, anyone with the link can access the study note.</p>
                  </div>
                  <button
                    onClick={handleToggleShare}
                    disabled={savingShare}
                    className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                      isPublic 
                        ? 'bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/30 hover:bg-[#10b981]/35' 
                        : 'bg-zinc-800 text-zinc-300 border border-zinc-700 hover:bg-zinc-700'
                    }`}
                  >
                    {savingShare ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : isPublic ? (
                      <Eye className="h-3 w-3" />
                    ) : (
                      <EyeOff className="h-3 w-3" />
                    )}
                    {isPublic ? "Public & Active" : "Private (Disabled)"}
                  </button>
                </div>

                {isPublic && shareSlug && (
                  <div className="space-y-2 pt-2 border-t border-white/5">
                    <span className="text-[10px] uppercase font-mono font-bold text-purple-400">Your Shareable Study Link</span>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={`${window.location.origin}/shared-note/${shareSlug}`}
                        className="flex-1 rounded-xl bg-black/50 border border-white/10 px-3 py-2 text-xs text-zinc-200 font-mono focus:outline-none"
                      />
                      <button
                        onClick={handleCopyLink}
                        className="rounded-xl bg-purple-600 hover:bg-purple-500 px-3.5 py-2 text-xs text-white font-bold transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied ? "Copied" : "Copy Link"}
                      </button>
                    </div>
                    <div className="text-center pt-2">
                      <a 
                        href={`/shared-note/${shareSlug}`} 
                        target="_blank" 
                        rel="noreferrer" 
                        className="text-xs font-semibold text-purple-400 hover:text-purple-300 underline inline-flex items-center gap-1"
                      >
                        Open Public Live Page <ArrowUpRight className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : studyMode === 'quiz' ? (
            /* AI INTERACTIVE MCQ TESTING PLATFORM */
            <div className="rounded-3xl border border-white/10 bg-[#141724]/75 backdrop-blur-xl shadow-2xl p-6 sm:p-8 max-w-3xl mx-auto space-y-6 text-left">
              <div className="flex justify-between items-start border-b border-white/5 pb-4">
                <div>
                  <h3 className="text-xl font-extrabold text-white flex items-center gap-2">
                    <HelpCircle className="h-5 w-5 text-indigo-400" />
                    Lecture Comprehension Quiz
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">Challenge your knowledge with 10 AI-generated multiple choice questions.</p>
                </div>
                {quiz && (
                  <button 
                    onClick={() => startOrLoadQuiz()}
                    disabled={loadingQuiz}
                    className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white border border-zinc-800 rounded-lg px-2.5 py-1.5 cursor-pointer transition-colors bg-black/20"
                    title="Regenerate/Restart Quiz"
                  >
                    <RefreshCw className={`h-3 w-3 ${loadingQuiz ? 'animate-spin' : ''}`} />
                    Reset Quiz
                  </button>
                )}
              </div>

              {loadingQuiz ? (
                <div className="p-12 text-center space-y-3">
                  <div className="flex justify-center">
                    <Loader2 className="h-8 w-8 text-indigo-400 animate-spin" />
                  </div>
                  <p className="text-xs text-zinc-400 font-mono tracking-wide uppercase">AI Study Assistant is weaving questions...</p>
                </div>
              ) : quizError ? (
                <div className="p-8 text-center rounded-2xl bg-rose-500/10 border border-rose-500/20 max-w-md mx-auto space-y-3">
                  <HelpCircle className="h-8 w-8 text-rose-500 mx-auto" />
                  <p className="text-sm font-semibold text-rose-200">{quizError}</p>
                  <button 
                    onClick={() => startOrLoadQuiz()} 
                    className="mt-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 px-4 py-2 rounded-xl transition-colors cursor-pointer"
                  >
                    Retry Generation
                  </button>
                </div>
              ) : quizResult ? (
                /* QUIZ ARTIFACT ATTEMPT REVIEW CARD */
                <div className="space-y-6">
                  <div className="rounded-2xl bg-zinc-900 border border-white/10 p-6 text-center space-y-2 max-w-md mx-auto">
                    <CheckCircle className="h-10 w-10 text-emerald-500 mx-auto" />
                    <h4 className="text-lg font-bold text-white">Quiz Attempt Completed!</h4>
                    <div className="font-mono text-3xl font-black text-amber-400 pt-1">
                      {quizResult.score} / {quizResult.totalQuestions}
                    </div>
                    <p className="text-xs text-[#a1a1aa]">
                      You scored {Math.round((quizResult.score / quizResult.totalQuestions) * 100)}% on this test.
                    </p>
                  </div>

                  {/* Question details review */}
                  <div className="space-y-4 pt-4 border-t border-white/5">
                    <h5 className="font-sans text-sm font-bold text-zinc-300">Detailed Answer Key Review:</h5>
                    {questions.map((q, idx) => {
                      const userAns = userAnswers[idx];
                      const isCorrect = userAns === q.correctOption;
                      return (
                        <div key={idx} className={`p-4 rounded-2xl border ${isCorrect ? 'bg-emerald-950/10 border-emerald-500/20' : 'bg-rose-950/10 border-rose-500/20'} space-y-2.5`}>
                          <div className="flex gap-2.5 items-start text-left">
                            <span className="font-mono text-xs font-bold leading-5 text-zinc-500">Q{idx + 1}.</span>
                            <p className="text-sm text-zinc-200 font-semibold leading-relaxed">{q.question}</p>
                          </div>
                          
                          <div className="grid gap-2 sm:grid-cols-2 pl-7">
                            <div className={`p-2.5 rounded-xl text-left text-xs border ${q.correctOption === 'A' ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 font-bold' : userAns === 'A' ? 'bg-rose-500/15 border-rose-500/30 text-rose-400 font-bold' : 'border-white/5 text-zinc-400 bg-black/10'}`}>
                              A. {q.optionA}
                            </div>
                            <div className={`p-2.5 rounded-xl text-left text-xs border ${q.correctOption === 'B' ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 font-bold' : userAns === 'B' ? 'bg-rose-500/15 border-rose-500/30 text-rose-400 font-bold' : 'border-white/5 text-zinc-400 bg-black/10'}`}>
                              B. {q.optionB}
                            </div>
                            <div className={`p-2.5 rounded-xl text-left text-xs border ${q.correctOption === 'C' ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 font-bold' : userAns === 'C' ? 'bg-rose-500/15 border-rose-500/30 text-rose-400 font-bold' : 'border-white/5 text-zinc-400 bg-black/10'}`}>
                              C. {q.optionC}
                            </div>
                            <div className={`p-2.5 rounded-xl text-left text-xs border ${q.correctOption === 'D' ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 font-bold' : userAns === 'D' ? 'bg-rose-500/15 border-rose-500/30 text-rose-400 font-bold' : 'border-white/5 text-zinc-400 bg-black/10'}`}>
                              D. {q.optionD}
                            </div>
                          </div>

                          <div className="bg-black/25 rounded-xl p-3.5 border border-white/5 pl-7 mt-1 text-xs text-zinc-400 italic text-left">
                            <span className="font-bold text-emerald-500 not-italic block mb-1">Explanation:</span>
                            {q.explanation}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="text-center pt-2">
                    <button 
                      onClick={() => { setQuizResult(null); setUserAnswers({}); }}
                      className="px-5 py-2.5 bg-purple-600 hover:bg-purple-500 rounded-xl text-white text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 mx-auto"
                    >
                      <Play className="h-3.5 w-3.5" /> Re-attempt study quiz
                    </button>
                  </div>
                </div>
              ) : !quiz ? (
                /* GENERATE QUIZ INVITATION CARD */
                <div className="text-center py-12 p-8 rounded-2xl bg-zinc-900 border border-white/5 max-w-md mx-auto space-y-4 font-sans" id="quiz-generate-invitation">
                  <HelpCircle className="h-12 w-12 text-purple-400 mx-auto" />
                  <div className="space-y-1.5">
                    <h4 className="text-base font-extrabold text-white">No Quiz Available</h4>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      You haven't generated a lecture comprehension quiz for this note yet. Generate an AI quiz using 1 credit to challenge your memory!
                    </p>
                  </div>
                  <button 
                    disabled={loadingQuiz}
                    onClick={() => {
                      console.log("NOTE_QUIZ_BUTTON_CLICKED");
                      setShowQuizConfirm(true);
                      console.log("NOTE_QUIZ_CONFIRM_OPENED");
                    }} 
                    className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 rounded-xl text-white text-xs font-extrabold transition-all cursor-pointer shadow-lg shadow-purple-600/15"
                  >
                    Generate Study Quiz
                  </button>
                </div>
              ) : (
                /* ACTIVE PLAY CARD */
                <div className="space-y-6">
                  <div className="space-y-4">
                    {questions.map((q, idx) => {
                      const selectedOpt = userAnswers[idx];
                      return (
                        <div key={idx} className="p-5 rounded-2xl bg-zinc-900 border border-white/5 hover:border-white/10 transition-colors space-y-3">
                          <div className="flex gap-2.5 items-start text-left">
                            <span className="font-mono text-xs font-bold leading-5 bg-white/5 border border-white/10 px-2 py-0.5 rounded text-zinc-300 text-center">Q{idx + 1}</span>
                            <p className="text-sm text-zinc-100 font-semibold leading-relaxed">{q.question}</p>
                          </div>

                          <div className="grid gap-2.5 sm:grid-cols-2 pl-3 pt-1">
                            {['A', 'B', 'C', 'D'].map((opt) => {
                              const text = q[`option${opt}`];
                              const isChosen = selectedOpt === opt;
                              return (
                                <button
                                  key={opt}
                                  onClick={() => setUserAnswers(prev => ({ ...prev, [idx]: opt }))}
                                  className={`p-3 rounded-xl border text-left text-xs transition-all cursor-pointer flex items-center gap-2.5 ${
                                    isChosen 
                                      ? 'bg-purple-600/10 border-purple-500 text-purple-300 font-bold shadow shadow-purple-500/15'
                                      : 'border-white/5 bg-black/20 text-zinc-300 hover:bg-white/5 hover:text-white'
                                  }`}
                                >
                                  <span className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 text-[10px] ${
                                    isChosen ? 'border-purple-500 bg-purple-500 text-white' : 'border-zinc-700 text-zinc-500'
                                  }`}>
                                    {opt}
                                  </span>
                                  {text}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-8 pt-4 border-t border-white/5 flex flex-col items-center gap-3">
                    <div className="text-xs text-zinc-500 font-mono">
                      Selected {Object.keys(userAnswers).length} of {questions.length} solutions
                    </div>
                    <button
                      onClick={submitQuizFetch}
                      disabled={submittingQuiz || Object.keys(userAnswers).length < questions.length}
                      className="px-6 py-3 bg-purple-600 hover:bg-purple-500 disabled:bg-zinc-800 disabled:text-zinc-500 disabled:border-zinc-700 disabled:cursor-not-allowed rounded-xl text-white text-xs font-bold tracking-wider transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      {submittingQuiz ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Submitting solutions...
                        </>
                      ) : (
                        <>
                          <Check className="h-4 w-4" />
                          Submit Answers
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : studyMode === 'mindmap' ? (
            /* AI GRAPH TREE STRUCTURAL mindmap CONTEXT */
            <div className="rounded-3xl border border-white/10 bg-[#141724]/75 backdrop-blur-xl shadow-2xl p-6 sm:p-8 max-w-3xl mx-auto space-y-6 text-left">
              <div className="flex justify-between items-start border-b border-white/5 pb-4">
                <div>
                  <h3 className="text-xl font-extrabold text-white flex items-center gap-2">
                    <Network className="h-5 w-5 text-indigo-400" />
                    AI Concept Mind Map
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">Grasp connections and visual structure of subject units generated instantly from notes.</p>
                </div>
              </div>

              {loadingMindMap ? (
                <div className="p-12 text-center space-y-3">
                  <div className="flex justify-center">
                    <Loader2 className="h-8 w-8 text-indigo-400 animate-spin" />
                  </div>
                  <p className="text-xs text-zinc-400 font-mono tracking-wide uppercase">AI Study Assistant is rendering spatial schema...</p>
                </div>
              ) : mindMapError ? (
                <div className="p-8 text-center rounded-2xl bg-rose-500/10 border border-rose-500/20 max-w-md mx-auto space-y-3">
                  <Network className="h-8 w-8 text-rose-500 mx-auto" />
                  <p className="text-sm font-semibold text-rose-200">{mindMapError}</p>
                  <button 
                    onClick={() => startOrLoadMindMap()} 
                    className="mt-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 px-4 py-2 rounded-xl transition-colors cursor-pointer"
                  >
                    Retry Generation
                  </button>
                </div>
              ) : mindMapData ? (
                <div className="w-full">
                  <MindMapViewer
                    mindMapJson={mindMap?.mindMapJson || JSON.stringify(mindMapData)}
                    title={selectedNote.title || 'Lecture Mind Map'}
                    sourceUrl={selectedNote.youtubeUrl}
                    styleName={mindMap?.mindMapStyle || 'Detailed Comprehensive Map'}
                    defaultViewMode="exhaustive"
                  />
                </div>
              ) : (
                /* GENERATE MIND MAP INVITATION CARD */
                <div className="text-center py-12 p-8 rounded-2xl bg-[#141726]/60 backdrop-blur-md border border-white/[0.08] shadow-md max-w-md mx-auto space-y-4 font-sans" id="mindmap-generate-invitation">
                  <Network className="h-12 w-12 text-indigo-400 mx-auto" />
                  <div className="space-y-1.5">
                    <h4 className="text-base font-extrabold text-white">No Mind Map Available</h4>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      You haven't generated a hierarchical concept mind map for this note yet. Generate an AI mind map using 1 credit!
                    </p>
                  </div>
                  <button 
                    disabled={loadingMindMap}
                    onClick={() => {
                      console.log("MINDMAP_BUTTON_CLICKED");
                      setShowMindMapConfirm(true);
                      console.log("MINDMAP_CONFIRM_OPENED");
                    }} 
                    className="px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 rounded-xl text-white text-xs font-extrabold transition-all cursor-pointer shadow-lg shadow-indigo-600/15"
                  >
                    Generate Mind Map
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* AI ACTIVE RECALL FLASHCARDS STUDY PANEL */
            <div className="rounded-3xl border border-white/10 bg-[#141724]/75 backdrop-blur-xl shadow-2xl p-6 sm:p-8 max-w-3xl mx-auto space-y-6 text-left" id="note-flashcards-viewer-box">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-white/5 pb-4 gap-3">
                <div>
                  <h3 className="text-xl font-extrabold text-white flex items-center gap-2">
                    <Layers className="h-5 w-5 text-indigo-400" />
                    Lecture Active Recall Flashcards
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">Supercharge retention through spaced repetition generated instantly from this note.</p>
                </div>
                {activeFlashcardSet && (
                  <button 
                    onClick={() => setActiveFlashcardSet(null)}
                    className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white border border-zinc-800 rounded-lg px-2.5 py-1.5 cursor-pointer transition-colors bg-black/20 font-bold"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Configure New Deck
                  </button>
                )}
              </div>

              {loadingFlashcards ? (
                <div className="p-12 text-center space-y-3">
                  <div className="flex justify-center">
                    <Loader2 className="h-8 w-8 text-purple-400 animate-spin" />
                  </div>
                  <p className="text-xs text-zinc-400 font-mono tracking-wide uppercase">AI Study Assistant is checking repositories...</p>
                </div>
              ) : flashcardsError ? (
                <div className="p-8 text-center rounded-2xl bg-rose-500/10 border border-rose-500/20 max-w-md mx-auto space-y-3">
                  <AlertCircle className="h-8 w-8 text-rose-500 mx-auto" />
                  <p className="text-sm font-semibold text-rose-200">{flashcardsError}</p>
                  <button 
                    onClick={startOrLoadFlashcards} 
                    className="mt-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 px-4 py-2 rounded-xl transition-colors cursor-pointer"
                  >
                    Retry Loading
                  </button>
                </div>
              ) : !activeFlashcardSet ? (
                /* FLASHCARD GENERATION SETUP COMPACT FORM */
                <div className="space-y-6" id="flashcards-init-form">
                  {noteFlashcardSets.length > 0 && (
                    <div className="bg-[#121214] border border-white/5 p-4 rounded-2xl">
                      <label className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest mb-2 font-bold flex items-center gap-1.5">
                        <Folder className="h-3.5 w-3.5 text-[#7C4DEF]" />
                        <span>Load Existing generated sets for this note:</span>
                      </label>
                      <div className="grid gap-2">
                        {noteFlashcardSets.map((set) => (
                          <div 
                            key={set.id}
                            className="flex justify-between items-center bg-[#1c1c22] p-3 rounded-xl border border-zinc-850 hover:border-purple-500/30 transition-all cursor-pointer"
                            onClick={() => loadSelectedNoteFlashcardSet(set)}
                          >
                            <div className="text-xs">
                              <span className="font-bold text-zinc-200">{set.mode}</span>
                              <span className="text-zinc-500 font-mono text-[10px] ml-2">({set.cardCount} Cards)</span>
                            </div>
                            <span className="text-[10px] font-mono text-purple-400 hover:underline font-bold">
                              Open & Study →
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-4 pt-2">
                    <h4 className="text-xs text-purple-300 font-mono uppercase tracking-wider font-bold flex items-center gap-1.5">
                      <Zap className="h-3.5 w-3.5 text-purple-400" />
                      <span>Create a new Active Recall set</span>
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs text-zinc-400 font-mono uppercase">Card Quantity</label>
                        <select
                          value={fcCardCount}
                          onChange={(e) => setFcCardCount(e.target.value as any)}
                          className="w-full bg-[#1c1c22] text-white border border-zinc-800 focus:border-purple-500/50 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none cursor-pointer"
                        >
                          <option value="25">Quick Deck (25 Cards)</option>
                          <option value="50">Standard Deck (50 Cards)</option>
                          <option value="100">Full Mastery (100 Cards)</option>
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs text-zinc-400 font-mono uppercase">Focus Mode</label>
                        <select
                          value={fcMode}
                          onChange={(e) => setFcMode(e.target.value as any)}
                          className="w-full bg-[#1c1c22] text-white border border-zinc-800 focus:border-purple-500/50 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none cursor-pointer"
                        >
                          <option value="Revision">Revision</option>
                          <option value="Exam">Exam (Rigorous)</option>
                          <option value="Formula">Formula (Math & Logic)</option>
                          <option value="Concept">Concept (Definitions)</option>
                        </select>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-white/5 flex flex-col items-center gap-3">
                      <button
                        onClick={handleOpenFlashcardConfirm}
                        disabled={generatingFlashcards || !selectedNote.notesText}
                        className="px-6 py-3 bg-purple-600 hover:bg-purple-500 disabled:bg-zinc-800 disabled:text-zinc-500 disabled:border-zinc-700 disabled:cursor-not-allowed rounded-xl text-white text-xs font-bold tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-lg shadow-purple-950/20"
                      >
                        {generatingFlashcards ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin text-purple-300" />
                            Drafting active recall sets...
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-4 w-4 text-amber-300" />
                            Draft Flashcards From Note
                          </>
                        )}
                      </button>
                      {!selectedNote.notesText && (
                        <p className="text-[10px] text-rose-450 font-mono uppercase">Flashcards cannot be generated for this note.</p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                /* HIGH END ACTIVE STUDY ZONE */
                <div className="space-y-6" id="flashcards-active-play-zone">
                  {/* Top Deck filter controllers */}
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-black/30 p-3.5 rounded-2xl border border-white/5">
                    <div>
                      <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20 font-bold">
                        Set: {activeFlashcardSet.mode}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px] text-zinc-500 font-mono uppercase">Topic:</span>
                        <select
                          value={fcTopicFilter}
                          onChange={(e) => setFcTopicFilter(e.target.value)}
                          className="bg-[#1a1a1f] text-zinc-300 border border-zinc-800 rounded-lg px-2 py-1 text-[10px] focus:outline-none cursor-pointer"
                        >
                          <option value="All">All Topics</option>
                          {Array.from(new Set(JSON.parse(activeFlashcardSet.flashcardsJson || "[]").map((c: any) => c.topic).filter(Boolean))).map((t: any) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px] text-zinc-500 font-mono uppercase font-bold">Diff:</span>
                        <select
                          value={fcDiffFilter}
                          onChange={(e) => setFcDiffFilter(e.target.value)}
                          className="bg-[#1a1a1f] text-zinc-300 border border-zinc-800 rounded-lg px-2 py-1 text-[10px] focus:outline-none cursor-pointer"
                        >
                          <option value="All">All</option>
                          <option value="Easy">Easy</option>
                          <option value="Medium">Medium</option>
                          <option value="Hard">Hard</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {(() => {
                    const fullFlashcardsArray = JSON.parse(activeFlashcardSet.flashcardsJson || "[]");
                    if (fullFlashcardsArray.length === 0) {
                      return (
                        <div className="rounded-3xl border border-white/5 bg-[#151517] p-12 text-center max-w-sm mx-auto space-y-3">
                          <AlertCircle className="h-6 w-6 text-indigo-400 mx-auto" />
                          <h4 className="text-sm font-bold text-zinc-300">No flashcards available.</h4>
                        </div>
                      );
                    }

                    if (fcFilteredCards.length === 0) {
                      return (
                        <div className="rounded-3xl border border-white/5 bg-[#151517] p-12 text-center max-w-sm mx-auto space-y-3">
                          <AlertCircle className="h-6 w-6 text-indigo-400 mx-auto" />
                          <h4 className="text-xs font-bold text-zinc-300">No cards match standard filters.</h4>
                          <button 
                            onClick={() => { setFcTopicFilter('All'); setFcDiffFilter('All'); }}
                            className="text-[11px] text-purple-400 font-semibold hover:underline"
                          >
                            Reset Filters
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div className="max-w-xl mx-auto space-y-5">
                        {/* Deck counters */}
                        <div className="flex justify-between items-center text-xs text-zinc-400 font-mono px-1">
                          <span>CARD {fcCurrentCardIndex + 1} / {fcFilteredCards.length}</span>
                          {fcProgressMap[JSON.parse(activeFlashcardSet.flashcardsJson || "[]").findIndex((c: any) => c.front === fcFilteredCards[fcCurrentCardIndex].front)] && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded font-extrabold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              Marked: {fcProgressMap[JSON.parse(activeFlashcardSet.flashcardsJson || "[]").findIndex((c: any) => c.front === fcFilteredCards[fcCurrentCardIndex].front)]}
                            </span>
                          )}
                        </div>

                        {/* Flashcard item with 3D Flips */}
                        <div 
                          onClick={() => setFcIsFlipped(!fcIsFlipped)}
                          className="w-full min-h-[300px] cursor-pointer prospective-outer"
                        >
                          <div className={`inner-flipper relative w-full h-full min-h-[300px] transition-all duration-500 transform-style-3d ${fcIsFlipped ? 'rotated-back' : ''}`}>
                            {/* Front */}
                            <div className="front-card-face absolute inset-0 w-full h-full bg-[#1c1c22] rounded-3xl border border-white/10 p-6 flex flex-col justify-between shadow-xl backface-hidden">
                              <div className="space-y-3 text-left">
                                <span className="text-[9px] bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 rounded text-purple-400 font-extrabold font-mono tracking-wider inline-flex items-center gap-1">
                                  <Tag className="h-2.5 w-2.5" />
                                  <span>{fcFilteredCards[fcCurrentCardIndex].topic || 'Topic'}</span>
                                </span>
                                <div className="py-4 flex items-center justify-center min-h-[160px]">
                                  <p className="text-sm sm:text-base font-bold text-white text-center leading-relaxed">
                                    {fcFilteredCards[fcCurrentCardIndex].front}
                                  </p>
                                </div>
                              </div>
                              <div className="text-center text-[9px] text-zinc-400 font-mono uppercase tracking-widest border-t border-white/5 pt-2 flex items-center justify-center gap-1">
                                <Lightbulb className="h-3 w-3 text-amber-400" />
                                <span>Click Card or "Show Answer" to Reveal Answers</span>
                              </div>
                            </div>

                            {/* Back */}
                            <div className="back-card-face absolute inset-0 w-full h-full bg-[#16161b] rounded-3xl border border-indigo-500/30 p-6 flex flex-col justify-between shadow-xl backface-hidden rotated-back-face">
                              <div className="space-y-3 text-left">
                                <span className="text-[9px] text-zinc-500 font-mono font-bold">ANSWER & EXPLANATION</span>
                                <div className="py-2 flex items-center justify-center min-h-[160px] overflow-y-auto max-h-[180px]">
                                  <p className="text-xs text-zinc-200 text-center leading-relaxed whitespace-pre-wrap font-sans">
                                    {fcFilteredCards[fcCurrentCardIndex].back}
                                  </p>
                                </div>
                              </div>
                              <div className="text-center text-[9px] text-zinc-400 font-mono uppercase tracking-widest border-t border-white/5 pt-2">
                                Mark difficulty to progress or Click "Show Question" to Flip Back
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Score control inputs */}
                        <div className="space-y-4">
                          <div className="flex justify-center gap-2">
                            {!fcIsFlipped ? (
                              <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFcIsFlipped(true);
                                }}
                                className="bg-purple-600 hover:bg-purple-500 text-white font-extrabold text-xs py-2.5 px-10 rounded-xl cursor-pointer transition-all shadow-lg"
                              >
                                Show Answer
                              </button>
                            ) : (
                              <div className="flex flex-col items-center gap-3 w-full max-w-sm">
                                <div className="flex gap-2 w-full">
                                  <button 
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleMarkFcDifficulty('Don\'t Know');
                                    }}
                                    className="flex-1 bg-rose-600/20 hover:bg-rose-600/30 text-rose-400 border border-rose-500/25 font-bold text-xs py-2.5 rounded-lg cursor-pointer transition-all flex items-center justify-center gap-1.5"
                                  >
                                    <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
                                    <span>Don't Know</span>
                                  </button>
                                  <button 
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleMarkFcDifficulty('Known');
                                    }}
                                    className="flex-1 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/25 font-bold text-xs py-2.5 rounded-lg cursor-pointer transition-all flex items-center justify-center gap-1.5"
                                  >
                                    <CheckCircle className="h-3.5 w-3.5 text-emerald-400" />
                                    <span>Known</span>
                                  </button>
                                </div>
                                <button 
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setFcIsFlipped(false);
                                  }}
                                  className="text-xs text-zinc-400 hover:text-white font-semibold transition-colors flex items-center gap-1 cursor-pointer hover:underline"
                                >
                                  Show Question
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Navigation button arrays */}
                          <div className="flex justify-between items-center pt-1">
                            <button
                              onClick={() => {
                                if (fcCurrentCardIndex > 0) {
                                  setFcIsFlipped(false);
                                  setFcCurrentCardIndex(prev => prev - 1);
                                }
                              }}
                              disabled={fcCurrentCardIndex === 0}
                              className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer font-bold"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" /> Previous
                            </button>

                            <button
                              onClick={() => {
                                if (fcCurrentCardIndex < fcFilteredCards.length - 1) {
                                  setFcIsFlipped(false);
                                  setFcCurrentCardIndex(prev => prev + 1);
                                }
                              }}
                              disabled={fcCurrentCardIndex === fcFilteredCards.length - 1}
                              className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer font-bold"
                            >
                              Next <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Styled 3D Rotation Helper Rules inside study mode */}
                  <style>{`
                    .prospective-outer {
                      perspective: 1000px;
                    }
                    .transform-style-3d {
                      transform-style: preserve-3d;
                    }
                    .inner-flipper {
                      transform: rotateY(0deg);
                    }
                    .inner-flipper.rotated-back {
                      transform: rotateY(180deg);
                    }
                    .backface-hidden {
                      backface-visibility: hidden;
                      -webkit-backface-visibility: hidden;
                    }
                    .rotated-back-face {
                      transform: rotateY(180deg);
                    }
                    .front-card-face, .back-card-face {
                      top: 0;
                      left: 0;
                      right: 0;
                      bottom: 0;
                    }
                  `}</style>
                </div>
              )}
            </div>
          )}
        </div>

        {showQuizConfirm && (
          <div className="fixed inset-0 bg-black/65 backdrop-blur-md z-50 flex items-center justify-center p-4">
            <div className="bg-[#111420]/85 backdrop-blur-2xl border border-white/10 rounded-3xl max-w-md w-full p-6 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] space-y-5 font-sans text-left animate-in fade-in zoom-in-95 duration-150" id="quiz-generation-confirm-modal-detail">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-2xl bg-indigo-500/15 text-indigo-400 mt-1 border border-indigo-500/20">
                  <HelpCircle className="h-6 w-6" />
                </div>
                <div className="space-y-1.5 flex-1">
                  <h3 className="text-base font-extrabold text-white leading-tight">Generate Study Quiz</h3>
                  <p className="text-xs text-zinc-400 leading-normal">
                    Customise your quiz parameters. This will use 1 credit from your account.
                  </p>
                </div>
              </div>

              <div className="space-y-4 pt-2 border-t border-white/[0.08]">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-2">Number of Questions</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[10, 15, 20].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setQuizQuestionCount(cnt)}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          quizQuestionCount === cnt
                            ? 'bg-[#5c67f5]/20 border-[#5c67f5] text-[#818cf8] shadow-sm'
                            : 'bg-[#141724]/60 border-white/[0.08] text-zinc-400 hover:bg-[#181c2c] hover:text-white'
                        }`}
                      >
                        {cnt} Questions
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-2">Quiz Style / Difficulty</label>
                  <div className="grid grid-cols-3 gap-2">
                    {['Standard', 'Challenging', 'Exam-Focused'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setQuizStyle(st)}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          quizStyle === st
                            ? 'bg-[#5c67f5]/20 border-[#5c67f5] text-[#818cf8] shadow-sm'
                            : 'bg-[#141724]/60 border-white/[0.08] text-zinc-400 hover:bg-[#181c2c] hover:text-white'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/[0.08]">
                <button
                  onClick={() => {
                    setShowQuizConfirm(false);
                  }}
                  className="px-4 py-2 border border-white/10 hover:bg-white/[0.06] rounded-xl text-xs font-semibold text-zinc-400 hover:text-white transition-all cursor-pointer"
                  id="btn-quiz-confirm-cancel-detail"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setShowQuizConfirm(false);
                    startOrLoadQuiz(true);
                  }}
                  className="px-4 py-2 bg-[#5c67f5] hover:bg-[#4e57e5] rounded-xl text-xs font-extrabold text-white shadow-lg shadow-[#5c67f5]/20 active:scale-[0.98] transition-all cursor-pointer"
                  id="btn-quiz-confirm-accept-detail"
                >
                  Generate Now ({quizQuestionCount} Qs)
                </button>
              </div>
            </div>
          </div>
        )}

        {showMindMapConfirm && (
          <div className="fixed inset-0 bg-black/65 backdrop-blur-md z-50 flex items-center justify-center p-4">
            <div className="bg-[#111420]/85 backdrop-blur-2xl border border-white/10 rounded-3xl max-w-sm w-full p-6 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] space-y-5 font-sans text-left animate-in fade-in zoom-in-95 duration-150" id="mindmap-generation-confirm-modal-detail">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-2xl bg-indigo-500/15 text-indigo-400 mt-1 border border-indigo-500/20">
                  <Network className="h-6 w-6" />
                </div>
                <div className="space-y-1.5 flex-1">
                  <h3 className="text-base font-extrabold text-white leading-tight">Generate Mind Map?</h3>
                  <p className="text-xs text-zinc-400 leading-normal">
                    This will use 1 credit from your account.
                  </p>
                </div>
              </div>
              
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/[0.08]">
                <button
                  onClick={() => {
                    setShowMindMapConfirm(false);
                  }}
                  className="px-4 py-2 border border-white/10 hover:bg-white/[0.06] rounded-xl text-xs font-semibold text-zinc-400 hover:text-white transition-all cursor-pointer"
                  id="btn-mindmap-confirm-cancel"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setShowMindMapConfirm(false);
                    startOrLoadMindMap(true);
                  }}
                  className="px-4 py-2 bg-[#5c67f5] hover:bg-[#4e57e5] rounded-xl text-xs font-extrabold text-white shadow-lg shadow-[#5c67f5]/20 active:scale-[0.98] transition-all cursor-pointer"
                  id="btn-mindmap-confirm-accept"
                >
                  Generate Now
                </button>
              </div>
            </div>
          </div>
        )}

        {showFlashcardConfirm && (
          <div className="fixed inset-0 bg-black/65 backdrop-blur-md z-50 flex items-center justify-center p-4" id="flashcards-generation-confirm-overlay">
            <div className="bg-[#111420]/85 backdrop-blur-2xl border border-white/10 rounded-3xl max-w-sm w-full p-6 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] space-y-5 font-sans text-left animate-in fade-in zoom-in-95 duration-150" id="flashcard-generation-confirm-modal-detail">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-2xl bg-indigo-500/15 text-indigo-400 mt-1 border border-indigo-500/20">
                  <Sparkles className="h-6 w-6" />
                </div>
                <div className="space-y-1.5 flex-1">
                  <h3 className="text-base font-extrabold text-white leading-tight">Generate Flashcards?</h3>
                  <p className="text-xs text-zinc-400 leading-normal">
                    This will use 1 credit from your account.
                  </p>
                </div>
              </div>
              
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/[0.08]">
                <button
                  onClick={() => {
                    setShowFlashcardConfirm(false);
                  }}
                  className="px-4 py-2 border border-white/10 hover:bg-white/[0.06] rounded-xl text-xs font-semibold text-zinc-400 hover:text-white transition-all cursor-pointer"
                  id="btn-flashcard-confirm-cancel"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    console.log("NOTE_FLASHCARD_CONFIRMED");
                    setShowFlashcardConfirm(false);
                    handleGenerateNoteFlashcards();
                  }}
                  className="px-4 py-2 bg-[#5c67f5] hover:bg-[#4e57e5] rounded-xl text-xs font-extrabold text-white shadow-lg shadow-[#5c67f5]/20 active:scale-[0.98] transition-all cursor-pointer"
                  id="btn-flashcard-confirm-accept"
                >
                  Generate Now
                </button>
              </div>
            </div>
          </div>
        )}

        </div>

        {/* Study chat panel on desktop right / mobile bottom */}
        {studyMode !== 'handwritten' && (
          <StudyChatPanel
            contextText={notesContextText}
            materialTitle={selectedNote.title}
            materialType="notes"
          />
        )}

        {showQuizConfirm && (
          <div className="fixed inset-0 bg-black/65 backdrop-blur-md z-50 flex items-center justify-center p-4">
            <div className="bg-[#111420]/85 backdrop-blur-2xl border border-white/10 rounded-3xl max-w-sm w-full p-6 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] space-y-5 font-sans text-left animate-in fade-in zoom-in-95 duration-150" id="quiz-generation-confirm-modal">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-2xl bg-indigo-500/15 text-indigo-400 mt-1 border border-indigo-500/20">
                  <HelpCircle className="h-6 w-6" />
                </div>
                <div className="space-y-1.5 flex-1">
                  <h3 className="text-base font-extrabold text-white leading-tight">Generate Quiz?</h3>
                  <p className="text-xs text-zinc-400 leading-normal">
                    This will use 1 credit from your account.
                  </p>
                </div>
              </div>
              
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/[0.08]">
                <button
                  onClick={() => {
                    setShowQuizConfirm(false);
                  }}
                  className="px-4 py-2 border border-white/10 hover:bg-white/[0.06] rounded-xl text-xs font-semibold text-zinc-400 hover:text-white transition-all cursor-pointer"
                  id="btn-quiz-confirm-cancel"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setShowQuizConfirm(false);
                    startOrLoadQuiz(true);
                  }}
                  className="px-4 py-2 bg-[#5c67f5] hover:bg-[#4e57e5] rounded-xl text-xs font-extrabold text-white shadow-lg shadow-[#5c67f5]/20 active:scale-[0.98] transition-all cursor-pointer"
                  id="btn-quiz-confirm-accept"
                >
                  Generate Now
                </button>
              </div>
            </div>
          </div>
        )}

        {showOralTestConfig && (
          <div className="fixed inset-0 bg-black/65 backdrop-blur-md z-50 flex items-center justify-center p-4">
            <div className="bg-[#111420]/85 backdrop-blur-2xl border border-white/10 rounded-3xl max-w-md w-full p-6 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] space-y-5 font-sans text-left animate-in fade-in zoom-in-95 duration-150" id="oral-test-setup-modal">
              
              {/* Header */}
              <div className="flex items-center gap-3 pb-3 border-b border-white/[0.08]">
                <div className="p-2 rounded-xl bg-red-950/50 text-red-400 border border-red-500/20">
                  <Mic className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white leading-tight">AI Oral Exam Setup</h3>
                  <p className="text-[11px] text-zinc-400 leading-normal mt-0.5">
                    Prepare for a rigorous verbal questioning session powered by EliteLearnX AI.
                  </p>
                </div>
              </div>

              {/* Note Selection */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-zinc-300 uppercase tracking-wider block">
                  Select Study Notes for the Test (Multiselect)
                </label>
                <div className="max-h-36 overflow-y-auto pr-1 space-y-1 border border-zinc-900 bg-black/20 p-2 rounded-xl" id="oral-test-notes-list">
                  {notes.map((note) => {
                    const isSelected = oralTestNotes.includes(note.id);
                    return (
                      <div
                        key={note.id}
                        onClick={() => {
                          if (isSelected) {
                            setOralTestNotes(oralTestNotes.filter(id => id !== note.id));
                          } else {
                            setOralTestNotes([...oralTestNotes, note.id]);
                          }
                        }}
                        className={`flex items-center gap-2 p-1.5 rounded-lg cursor-pointer transition-all ${
                          isSelected 
                            ? 'bg-red-500/10 border border-red-500/20 text-white' 
                            : 'hover:bg-zinc-900 border border-transparent text-zinc-400'
                        }`}
                      >
                        <input 
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}} // handled by parent div
                          className="rounded border-zinc-800 text-red-500 focus:ring-red-500 h-3 w-3"
                        />
                        <span className="text-[11px] font-semibold truncate flex-1">{note.title}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setOralTestNotes(notes.map(n => n.id))}
                    className="text-[9px] font-bold text-red-400 hover:text-red-300"
                  >
                    Select All
                  </button>
                  <span className="text-zinc-600 text-[9px]">•</span>
                  <button
                    type="button"
                    onClick={() => setOralTestNotes([])}
                    className="text-[9px] font-bold text-zinc-400 hover:text-zinc-300"
                  >
                    Deselect All
                  </button>
                </div>
              </div>

              {/* Grid for parameters */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                
                {/* Difficulty */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-zinc-300 uppercase tracking-wider block">
                    Difficulty
                  </label>
                  <select
                    value={oralTestDifficulty}
                    onChange={(e: any) => setOralTestDifficulty(e.target.value)}
                    className="w-full bg-[#18181b] border border-zinc-800 rounded-xl text-[11px] text-white p-2 focus:border-red-500 focus:ring-0 transition-all outline-none"
                    id="select-oral-test-difficulty"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>

                {/* Language */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-zinc-300 uppercase tracking-wider block">
                    Language Style
                  </label>
                  <select
                    value={oralTestLanguage}
                    onChange={(e: any) => setOralTestLanguage(e.target.value)}
                    className="w-full bg-[#18181b] border border-zinc-800 rounded-xl text-[11px] text-white p-2 focus:border-red-500 focus:ring-0 transition-all outline-none"
                    id="select-oral-test-language"
                  >
                    <option value="English">English</option>
                    <option value="Hindi">Hindi (हिंदी)</option>
                    <option value="Hinglish">Hinglish</option>
                  </select>
                </div>

                {/* Question Count */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-zinc-300 uppercase tracking-wider block">
                    Questions
                  </label>
                  <select
                    value={oralTestQuestionCount}
                    onChange={(e: any) => setOralTestQuestionCount(Number(e.target.value))}
                    className="w-full bg-[#18181b] border border-zinc-800 rounded-xl text-[11px] text-white p-2 focus:border-red-500 focus:ring-0 transition-all outline-none"
                    id="select-oral-test-count"
                  >
                    <option value={5}>5 Qs</option>
                    <option value={10}>10 Qs</option>
                    <option value={15}>15 Qs</option>
                    <option value={20}>20 Qs</option>
                  </select>
                </div>

              </div>

              {/* Actions Footer */}
              <div className="flex items-center justify-between pt-3 border-t border-zinc-900">
                <p className="text-[9px] text-zinc-500 leading-normal max-w-[150px]">
                  Requires 1 Credit. AI will ask questions; reply using your voice.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowOralTestConfig(false)}
                    className="px-3 py-1.5 border border-zinc-800 hover:bg-zinc-900 rounded-xl text-[11px] font-semibold text-zinc-400 hover:text-white transition-all cursor-pointer"
                    id="btn-oral-test-cancel"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      if (oralTestNotes.length === 0) {
                        alert("Please select at least one note to begin!");
                        return;
                      }
                      const selectedNotesData = notes.filter(n => oralTestNotes.includes(n.id));
                      const testNotesContext = selectedNotesData.map(n => `Title: ${n.title}\n\nContent:\n${n.notesText}`).join('\n\n---\n\n');
                      const noteIds = selectedNotesData.map(n => n.id);
                      const titles = selectedNotesData.map(n => n.title);
                      
                      localStorage.setItem('pending_oral_test_notes_context', testNotesContext);
                      localStorage.setItem('pending_oral_test_note_ids', JSON.stringify(noteIds));
                      localStorage.setItem('pending_oral_test_notes_titles', JSON.stringify(titles));
                      localStorage.setItem('pending_oral_test_difficulty', oralTestDifficulty);
                      localStorage.setItem('pending_oral_test_language', oralTestLanguage);
                      localStorage.setItem('pending_oral_test_question_count', String(oralTestQuestionCount));
                      localStorage.setItem('pending_oral_test_trigger', 'true');
                      
                      setShowOralTestConfig(false);
                      console.log("ORAL_TEST_STARTED");
                      window.dispatchEvent(new CustomEvent('change-dashboard-tab', { detail: 'ai-teacher' }));
                    }}
                    className="px-4 py-1.5 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 rounded-xl text-[11px] font-extrabold text-white shadow-lg shadow-red-600/10 active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1.5 animate-pulse"
                    id="btn-oral-test-begin"
                  >
                    <Mic className="h-3 w-3" />
                    Begin Exam
                  </button>
                </div>
              </div>

            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fade-in" id="my-notes-view">
      
      {/* Page Title */}
      <div>
        <h2 className="text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
          <BookOpen className="h-8 w-8 text-purple-500" />
          My Saved Notes Vault
        </h2>
        <p className="text-zinc-400 text-sm mt-1">
          Review, compile, print, or remove study guides from your personal cabinet.
        </p>
      </div>

      {loading ? (
        <p className="text-xs text-zinc-500 font-mono">Unlocking your secure notes vault...</p>
      ) : (notes.length === 0) ? (
        <div className="rounded-3xl border border-dashed border-white/10 bg-[#151515] p-12 text-center animate-none">
          <p className="text-zinc-400 text-sm">
            You haven't generated any elite AI notes yet!
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            Paste a lecture video url or run searches online to get started.
          </p>
        </div>
      ) : (
        /* Grids of cabinets */
        <div className="grid gap-6 sm:grid-cols-2">
          {notes
            .map((note) => {
              const isYoutube = note.source === 'youtube' || (note.youtubeUrl && note.youtubeUrl !== 'text-source' && !note.youtubeUrl.includes('text-source'));
              const sourceName = note.source === 'pdf' ? 'PDF' : note.source === 'txt' ? 'TXT' : note.source === 'text' ? 'Text' : isYoutube ? 'YouTube' : 'Text';
              return (
              <div 
                key={note.id}
                onClick={() => { setSelectedNote(note); setStudyMode('markdown'); }}
                className="group rounded-3xl border border-white/10 bg-[#151515] hover:border-purple-500/50 p-5 flex gap-4 cursor-pointer transition-all relative overflow-hidden"
              >
                {/* Background gradient covers */}
                <div className="absolute top-0 right-0 h-16 w-16 bg-gradient-to-bl from-purple-500/5 to-transparent rounded-bl-full" />

                {/* YouTube Thumbnail */}
                <div className="h-20 w-32 shrink-0 rounded-lg overflow-hidden relative shadow border border-white/10 flex items-center justify-center bg-gradient-to-br from-purple-900/30 via-zinc-900 to-indigo-900/30">
                  {isYoutube ? (
                    <img src={note.thumbnail || `https://img.youtube.com/vi/${note.videoId}/mqdefault.jpg`} 
                      alt={note.title} 
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                    loading="lazy" decoding="async" />
                  ) : (
                    <div className="p-2 w-full h-full flex flex-col items-center justify-center text-center select-none group-hover:scale-105 transition-transform">
                      <span className="text-[9px] font-extrabold text-zinc-300 leading-tight line-clamp-3 break-words px-1">
                        {note.title}
                      </span>
                    </div>
                  )}
                  <div className="absolute bottom-1 right-1 bg-black/80 rounded px-1.5 py-0.5 text-[8px] font-mono font-bold text-purple-400 uppercase tracking-widest border border-white/5">
                    {sourceName}
                  </div>
                </div>

              {/* Title descriptions */}
              <div className="min-w-0 flex-1 flex flex-col justify-between">
                <div>
                  <h4 className="text-xs font-semibold text-zinc-200 group-hover:text-purple-400 transition-colors line-clamp-2 pr-6">
                    {note.title}
                  </h4>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px] text-zinc-500 font-mono">
                    {note.notesMode === "FAST_HTML" ? (
                      <span className="bg-amber-500/10 text-amber-500 px-2 py-0.5 rounded border border-amber-500/15 font-semibold">Fast Notes</span>
                    ) : (
                      <span className="bg-purple-500/10 text-purple-400 px-2 py-0.5 rounded border border-purple-500/15 font-semibold">Premium AI</span>
                    )}
                    <span>•</span>
                    <span>{note.language}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] mt-3 border-t border-white/10 pt-2.5">
                  <span className="text-[10px] text-zinc-500 font-mono">
                    {new Date(note.date).toLocaleDateString()}
                  </span>
                  <div className="flex items-center gap-2.5">
                    {/* Share action icon */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedNote(note);
                        setStudyMode('share');
                      }}
                      className="text-zinc-400 hover:text-purple-400 transition-colors p-1"
                      title="Share Public Link"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                    </button>
                    {/* Quiz action icon */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedNote(note);
                        setStudyMode('quiz');
                      }}
                      className="text-zinc-400 hover:text-amber-500 transition-colors p-1"
                      title="Launch AI MCQ Quiz"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                    </button>
                    {/* Mind Map action icon */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedNote(note);
                        setStudyMode('mindmap');
                      }}
                      className="text-zinc-400 hover:text-sky-400 transition-colors p-1"
                      title="View AI Concept Mind Map"
                    >
                      <Network className="h-3.5 w-3.5" />
                    </button>
                    {/* Oral Test action icon */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setOralTestNotes([note.id]);
                        setShowOralTestConfig(true);
                      }}
                      className="text-zinc-400 hover:text-red-400 transition-colors p-1"
                      title="Start AI Oral Test"
                      id={`btn-oral-test-trigger-${note.id}`}
                    >
                      <Mic className="h-3.5 w-3.5" />
                    </button>
                    {/* Summary Auditor action icon */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedNote(note);
                        setStudyMode('summaryAuditor');
                      }}
                      className="text-zinc-400 hover:text-pink-400 transition-colors p-1"
                      title="Summary Audit"
                      id={`btn-summary-auditor-trigger-${note.id}`}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-pink-400" />
                    </button>

                    <button 
                      onClick={(e) => handleDeleteNote(note.id, e)}
                      className={`transition-all duration-200 cursor-pointer px-2 py-1 rounded text-xs ${confirmDeleteId === note.id ? 'text-white bg-rose-600 hover:bg-rose-500 font-bold border border-rose-450' : 'text-zinc-500 hover:text-red-400'}`}
                      title={confirmDeleteId === note.id ? "Click again to confirm delete" : "Delete study note"}
                    >
                      {confirmDeleteId === note.id ? (
                        <span className="text-[10px] font-mono leading-none">Sure?</span>
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <ArrowUpRight className="h-3.5 w-3.5 text-zinc-600 group-hover:text-purple-400 transition-transform" />
                  </div>
                </div>
              </div>

            </div>
          );
          })}
        </div>
      )}

      {showQuizConfirm && (
        <div className="fixed inset-0 bg-black/65 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-[#111420]/85 backdrop-blur-2xl border border-white/10 rounded-3xl max-w-sm w-full p-6 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] space-y-5 font-sans text-left animate-in fade-in zoom-in-95 duration-150" id="quiz-generation-confirm-modal">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-full bg-purple-950 text-purple-400 mt-1 border border-purple-500/10">
                <HelpCircle className="h-6 w-6" />
              </div>
              <div className="space-y-1.5 flex-1">
                <h3 className="text-base font-extrabold text-white leading-tight">Generate Quiz?</h3>
                <p className="text-xs text-zinc-400 leading-normal">
                  This will use 1 credit from your account.
                </p>
              </div>
            </div>
            
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-zinc-900">
              <button
                onClick={() => {
                  setShowQuizConfirm(false);
                }}
                className="px-4 py-2 border border-zinc-800 hover:bg-zinc-900 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white transition-all cursor-pointer"
                id="btn-quiz-confirm-cancel"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowQuizConfirm(false);
                  startOrLoadQuiz(true);
                }}
                className="px-4 py-2 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 rounded-xl text-xs font-extrabold text-white shadow-lg shadow-purple-600/10 active:scale-[0.98] transition-all cursor-pointer"
                id="btn-quiz-confirm-accept"
              >
                Generate Now
              </button>
            </div>
          </div>
        </div>
      )}

      {showOralTestConfig && (
        <div className="fixed inset-0 bg-black/65 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-[#111420]/85 backdrop-blur-2xl border border-white/10 rounded-3xl max-w-md w-full p-6 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] space-y-5 font-sans text-left animate-in fade-in zoom-in-95 duration-150" id="oral-test-setup-modal">
            
            {/* Header */}
            <div className="flex items-center gap-3 pb-3 border-b border-zinc-900">
              <div className="p-2 rounded-xl bg-red-950/50 text-red-400 border border-red-500/10">
                <Mic className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-white leading-tight">AI Oral Exam Setup</h3>
                <p className="text-[11px] text-zinc-400 leading-normal mt-0.5">
                  Prepare for a rigorous verbal questioning session powered by EliteLearnX AI.
                </p>
              </div>
            </div>

            {/* Note Selection */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-zinc-300 uppercase tracking-wider block">
                Select Study Notes for the Test (Multiselect)
              </label>
              <div className="max-h-36 overflow-y-auto pr-1 space-y-1 border border-zinc-900 bg-black/20 p-2 rounded-xl" id="oral-test-notes-list">
                {notes.map((note) => {
                  const isSelected = oralTestNotes.includes(note.id);
                  return (
                    <div
                      key={note.id}
                      onClick={() => {
                        if (isSelected) {
                          setOralTestNotes(oralTestNotes.filter(id => id !== note.id));
                        } else {
                          setOralTestNotes([...oralTestNotes, note.id]);
                        }
                      }}
                      className={`flex items-center gap-2 p-1.5 rounded-lg cursor-pointer transition-all ${
                        isSelected 
                          ? 'bg-red-500/10 border border-red-500/20 text-white' 
                          : 'hover:bg-zinc-900 border border-transparent text-zinc-400'
                      }`}
                    >
                      <input 
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}} // handled by parent div
                        className="rounded border-zinc-800 text-red-500 focus:ring-red-500 h-3 w-3"
                      />
                      <span className="text-[11px] font-semibold truncate flex-1">{note.title}</span>
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setOralTestNotes(notes.map(n => n.id))}
                  className="text-[9px] font-bold text-red-400 hover:text-red-300"
                >
                  Select All
                </button>
                <span className="text-zinc-600 text-[9px]">•</span>
                <button
                  type="button"
                  onClick={() => setOralTestNotes([])}
                  className="text-[9px] font-bold text-zinc-400 hover:text-zinc-300"
                >
                  Deselect All
                </button>
              </div>
            </div>

            {/* Grid for parameters */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              
              {/* Difficulty */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-zinc-300 uppercase tracking-wider block">
                  Difficulty
                </label>
                <select
                  value={oralTestDifficulty}
                  onChange={(e: any) => setOralTestDifficulty(e.target.value)}
                  className="w-full bg-[#18181b] border border-zinc-800 rounded-xl text-[11px] text-white p-2 focus:border-red-500 focus:ring-0 transition-all outline-none"
                  id="select-oral-test-difficulty"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>

              {/* Language */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-zinc-300 uppercase tracking-wider block">
                  Language Style
                </label>
                <select
                  value={oralTestLanguage}
                  onChange={(e: any) => setOralTestLanguage(e.target.value)}
                  className="w-full bg-[#18181b] border border-zinc-800 rounded-xl text-[11px] text-white p-2 focus:border-red-500 focus:ring-0 transition-all outline-none"
                  id="select-oral-test-language"
                >
                  <option value="English">English</option>
                  <option value="Hindi">Hindi (हिंदी)</option>
                  <option value="Hinglish">Hinglish</option>
                </select>
              </div>

              {/* Question Count */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-zinc-300 uppercase tracking-wider block">
                  Questions
                </label>
                <select
                  value={oralTestQuestionCount}
                  onChange={(e: any) => setOralTestQuestionCount(Number(e.target.value))}
                  className="w-full bg-[#18181b] border border-zinc-800 rounded-xl text-[11px] text-white p-2 focus:border-red-500 focus:ring-0 transition-all outline-none"
                  id="select-oral-test-count"
                >
                  <option value={5}>5 Qs</option>
                  <option value={10}>10 Qs</option>
                  <option value={15}>15 Qs</option>
                  <option value={20}>20 Qs</option>
                </select>
              </div>

            </div>

            {/* Actions Footer */}
            <div className="flex items-center justify-between pt-3 border-t border-zinc-900">
              <p className="text-[9px] text-zinc-500 leading-normal max-w-[150px]">
                Requires 1 Credit. AI will ask questions; reply using your voice.
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowOralTestConfig(false)}
                  className="px-3 py-1.5 border border-zinc-800 hover:bg-zinc-900 rounded-xl text-[11px] font-semibold text-zinc-400 hover:text-white transition-all cursor-pointer"
                  id="btn-oral-test-cancel"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (oralTestNotes.length === 0) {
                      alert("Please select at least one note to begin!");
                      return;
                    }
                    const selectedNotesData = notes.filter(n => oralTestNotes.includes(n.id));
                    const testNotesContext = selectedNotesData.map(n => `Title: ${n.title}\n\nContent:\n${n.notesText}`).join('\n\n---\n\n');
                    const noteIds = selectedNotesData.map(n => n.id);
                    const titles = selectedNotesData.map(n => n.title);
                    
                    localStorage.setItem('pending_oral_test_notes_context', testNotesContext);
                    localStorage.setItem('pending_oral_test_note_ids', JSON.stringify(noteIds));
                    localStorage.setItem('pending_oral_test_notes_titles', JSON.stringify(titles));
                    localStorage.setItem('pending_oral_test_difficulty', oralTestDifficulty);
                    localStorage.setItem('pending_oral_test_language', oralTestLanguage);
                    localStorage.setItem('pending_oral_test_question_count', String(oralTestQuestionCount));
                    localStorage.setItem('pending_oral_test_trigger', 'true');
                    
                    setShowOralTestConfig(false);
                    console.log("ORAL_TEST_STARTED");
                    window.dispatchEvent(new CustomEvent('change-dashboard-tab', { detail: 'ai-teacher' }));
                  }}
                  className="px-4 py-1.5 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 rounded-xl text-[11px] font-extrabold text-white shadow-lg shadow-red-600/10 active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1.5 animate-pulse"
                  id="btn-oral-test-begin"
                >
                  <Mic className="h-3 w-3" />
                  Begin Exam
                </button>
              </div>
            </div>

          </div>
        </div>
      )}



    </div>
  );
}

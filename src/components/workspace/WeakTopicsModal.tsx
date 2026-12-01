import React, { useState, useEffect, useMemo } from 'react';
import { User, WeakTopic, Quiz, FlashcardSet } from '../../types';
import { normalizeQuizQuestion, NormalizedQuizQuestion } from '../../utils/quizEvaluator';
import { formatFolderDisplayTitle } from '../../utils/validation';
import { 
  X, 
  Target, 
  Loader2, 
  AlertCircle, 
  CheckCircle, 
  AlertTriangle, 
  BookOpen, 
  ArrowRight, 
  Sparkles, 
  ChevronRight, 
  ChevronDown, 
  Folder, 
  FolderOpen, 
  Layers, 
  Brain, 
  ShieldCheck, 
  Lock, 
  Search, 
  RotateCcw, 
  Check, 
  HelpCircle,
  Trophy
} from 'lucide-react';

interface WeakTopicsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  onNavigateToNote?: (noteId: string) => void;
  onUpdateUser?: (updated: User) => void;
}

interface Explanation {
  easySummary: string;
  importance: string;
  simpleExample: string;
  commonMistake: string;
  quickMemoryTrick: string;
}

export default function WeakTopicsModal({
  isOpen,
  onClose,
  user,
  onNavigateToNote,
  onUpdateUser
}: WeakTopicsModalProps) {
  if (!isOpen) return null;

  const [weakTopics, setWeakTopics] = useState<WeakTopic[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'critical' | 'weak' | 'at_risk' | 'mastered'>('all');
  const [viewMode, setViewMode] = useState<'folder' | 'list'>('folder');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});

  // AI Explanation Modal State
  const [explainingTopic, setExplainingTopic] = useState<WeakTopic | null>(null);
  const [explanationLoading, setExplanationLoading] = useState(false);
  const [explanation, setExplanation] = useState<Explanation | null>(null);

  // Practice Quiz / Flashcard State
  const [practiceModalOpen, setPracticeModalOpen] = useState(false);
  const [practicingTopic, setPracticingTopic] = useState<WeakTopic | null>(null);
  const [practicingGroupItems, setPracticingGroupItems] = useState<WeakTopic[] | null>(null);
  const [practiceType, setPracticeType] = useState<'quiz' | 'flashcard'>('quiz');
  const [practiceLoading, setPracticeLoading] = useState(false);
  const [practiceQuiz, setPracticeQuiz] = useState<Quiz | null>(null);

  // Active Quiz Runner State
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [hasSubmittedAnswer, setHasSubmittedAnswer] = useState(false);
  const [quizScore, setQuizScore] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [submittingResult, setSubmittingResult] = useState(false);
  const [practiceSuccessResult, setPracticeSuccessResult] = useState<any | null>(null);

  // Restriction Modal State
  const [restrictionTopic, setRestrictionTopic] = useState<WeakTopic | null>(null);
  const [masteringGroupId, setMasteringGroupId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      fetchWeakTopics();
    }
  }, [user.id, isOpen]);

  useEffect(() => {
    const handleWeakTopicsUpdated = () => {
      fetchWeakTopics();
    };
    window.addEventListener('weak_topics_updated', handleWeakTopicsUpdated);
    return () => {
      window.removeEventListener('weak_topics_updated', handleWeakTopicsUpdated);
    };
  }, []);

  const fetchWeakTopics = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/weak-topics', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
        const now = Date.now();
        const topics = (data.weakTopics || []).filter((t: WeakTopic) => {
          const createdAtMs = new Date(t.createdAt || (t as any).created_at || t.updatedAt || (t as any).updated_at || now).getTime();
          return (now - createdAtMs) <= FOURTEEN_DAYS_MS;
        });
        setWeakTopics(topics);
      }
    } catch (err) {
      console.error("Error loading weak topics:", err);
    } finally {
      setLoading(false);
    }
  };

  const filteredTopics = useMemo(() => {
    return weakTopics.filter(t => {
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTopic = t.topic?.toLowerCase().includes(q);
        const matchesNote = t.noteTitle?.toLowerCase().includes(q);
        const matchesQuestion = t.questionOrCardText?.toLowerCase().includes(q);
        if (!matchesTopic && !matchesNote && !matchesQuestion) return false;
      }

      return true;
    });
  }, [weakTopics, searchQuery]);

  // Group by Note / Source Title with strict note identity
  const groupedByNote = useMemo(() => {
    const groups: Record<string, { noteTitle: string; noteId?: string; items: WeakTopic[] }> = {};
    filteredTopics.forEach(t => {
      const groupKey = t.noteId 
        ? `note-${t.noteId}` 
        : (t.sourceId ? `source-${t.sourceId}` : `title-${(t.noteTitle || t.parentConcept || 'Independent Concepts').toLowerCase().trim()}`);

      const displayTitle = formatFolderDisplayTitle(t.noteTitle, t.noteId, t.parentConcept);

      if (!groups[groupKey]) {
        groups[groupKey] = {
          noteTitle: displayTitle,
          noteId: t.noteId,
          items: []
        };
      }
      groups[groupKey].items.push(t);
    });
    return groups;
  }, [filteredTopics]);

  const toggleFolder = (folderKey: string) => {
    setExpandedFolders(prev => ({
      ...prev,
      [folderKey]: !prev[folderKey]
    }));
  };

  // 1. ACTION: Explain with AI
  const handleExplainWithAI = async (topic: WeakTopic) => {
    setExplainingTopic(topic);
    setExplanation(null);
    setExplanationLoading(true);
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch(`/api/weak-topics/explain/${topic.id}`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setExplanation(data.explanation);
      }
    } catch (e) {
      console.error("AI explanation error:", e);
    } finally {
      setExplanationLoading(false);
    }
  };

  // 2. ACTION: Practice Group Quiz (10 MCQs)
  const handleStartGroupPractice = async (items: WeakTopic[], noteTitle: string) => {
    if (!items || items.length === 0) return;
    setPracticingTopic(null);
    setPracticingGroupItems(items);
    setPracticeType('quiz');
    setPracticeModalOpen(true);
    setPracticeLoading(true);
    setCurrentQIndex(0);
    setSelectedOption(null);
    setHasSubmittedAnswer(false);
    setQuizScore(0);
    setQuizFinished(false);
    setPracticeSuccessResult(null);

    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/weak-topics/practice-group', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          topicIds: items.map(i => i.id),
          folderTitle: noteTitle
        })
      });
      const data = await res.json();
      if (res.ok && data.quiz) {
        setPracticeQuiz(data.quiz);
      } else {
        alert(data.message || data.error || "Failed to generate group practice quiz.");
        setPracticeModalOpen(false);
      }
    } catch (err) {
      console.error("Group practice quiz generation failed:", err);
      setPracticeModalOpen(false);
    } finally {
      setPracticeLoading(false);
    }
  };



  // Quiz interactive submission
  const parsedQuizQuestions = useMemo<NormalizedQuizQuestion[]>(() => {
    if (!practiceQuiz?.questionsJson) return [];
    try {
      const raw = JSON.parse(practiceQuiz.questionsJson);
      if (Array.isArray(raw)) {
        return raw.map((q: any, idx: number) => normalizeQuizQuestion(q, idx));
      }
      return [];
    } catch (e) {
      return [];
    }
  }, [practiceQuiz]);

  const handleSelectQuizOption = (optText: string, oIdx: number) => {
    if (hasSubmittedAnswer) return;
    setSelectedOption(optText);
    setHasSubmittedAnswer(true);

    const currentQ = parsedQuizQuestions[currentQIndex];
    if (currentQ) {
      const isCorrect = oIdx === currentQ.correctIndex || 
        optText.trim().toLowerCase() === currentQ.correctAnswer.trim().toLowerCase() ||
        String.fromCharCode(65 + oIdx) === currentQ.correctOption;
      if (isCorrect) {
        setQuizScore(prev => prev + 1);
      }
    }
  };

  const handleNextQuizQuestion = async () => {
    if (currentQIndex < parsedQuizQuestions.length - 1) {
      setCurrentQIndex(prev => prev + 1);
      setSelectedOption(null);
      setHasSubmittedAnswer(false);
    } else {
      // Quiz complete -> Record practice result
      setQuizFinished(true);
      await finishPracticeQuiz(quizScore, parsedQuizQuestions.length);
    }
  };

  const finishPracticeQuiz = async (finalScore: number, totalQ: number) => {
    if (!practicingTopic && (!practicingGroupItems || practicingGroupItems.length === 0)) return;
    setSubmittingResult(true);
    try {
      const token = localStorage.getItem('token') || '';
      let res;
      if (practicingGroupItems && practicingGroupItems.length > 0) {
        res = await fetch('/api/weak-topics/record-group-practice-result', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            topicIds: practicingGroupItems.map(i => i.id),
            score: finalScore,
            totalQuestions: totalQ
          })
        });
      } else if (practicingTopic) {
        res = await fetch('/api/weak-topics/record-practice-result', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            topicId: practicingTopic.id,
            score: finalScore,
            totalQuestions: totalQ,
            practiceType: 'quiz'
          })
        });
      }
      if (res && res.ok) {
        const data = await res.json();
        setPracticeSuccessResult(data);
        if (data.xp && onUpdateUser) {
          onUpdateUser({
            ...user,
            xp: data.xp,
            level: data.level || user.level
          });
        }
        await fetchWeakTopics();
      }
    } catch (e) {
      console.error("Could not record practice result:", e);
    } finally {
      setSubmittingResult(false);
    }
  };

  // Flashcards interactive submission



  // Helper for topic card rendering
    // Helper for topic card rendering
  const renderTopicCard = (topic: WeakTopic) => {
    const isCritical = topic.status === 'critical' || (topic.wrongCount && topic.wrongCount >= 3);
    const isWeak = topic.status === 'weak' || (topic.wrongCount === 2);
    const isAtRisk = topic.status === 'at_risk' || (topic.wrongCount === 1 && !topic.mastered);
    const isMastered = topic.status === 'mastered' || topic.mastered;
    const score = topic.masteryScore ?? (isMastered ? 100 : isCritical ? 20 : isWeak ? 45 : 70);

    return (
      <div
        key={topic.id}
        className="p-4 sm:p-5 rounded-2xl bg-[#26241F] border border-[#3B372F] shadow-[0_2px_8px_rgba(0,0,0,0.2),inset_0_1px_0_rgba(255,255,255,0.04)] hover:border-[#524C41] transition-all space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-[#F4F0E8] tracking-tight">
                {topic.topic || topic.parentConcept}
              </span>
              {isMastered && (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border-emerald-500/30">
                  Mastered
                </span>
              )}
            </div>
            {topic.noteTitle && (
              <span className="text-xs text-[#B7AE9E] block mt-1">
                Source: <span className="text-[#F4F0E8] font-medium">{topic.noteTitle}</span>
              </span>
            )}
          </div>
        </div>

        {topic.questionOrCardText && (
          <div className="p-3.5 rounded-xl bg-[#211F1B] border border-[#3B372F] text-xs text-[#B7AE9E] space-y-1">
            <span className="text-[10px] text-[#A69D8D] uppercase font-mono font-semibold block">Failed Question / Concept Challenge</span>
            <p className="leading-relaxed text-[#F4F0E8]">{topic.questionOrCardText}</p>
          </div>
        )}

        {(topic.correctAnswer || topic.userAnswer) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {topic.correctAnswer && (
              <div className="p-3 rounded-xl bg-emerald-950/20 border border-emerald-500/25 text-emerald-300">
                <span className="text-[10px] text-emerald-400 uppercase font-mono font-bold block mb-1">Key Principle (Correct Answer)</span>
                <p className="leading-relaxed text-[11px]">{topic.correctAnswer}</p>
              </div>
            )}
            {topic.userAnswer && (
              <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-500/25 text-rose-300">
                <span className="text-[10px] text-rose-400 uppercase font-mono font-bold block mb-1">Previous Confusion (Your Answer)</span>
                <p className="leading-relaxed text-[11px]">{topic.userAnswer}</p>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between text-[11px] text-[#A69D8D] border-t border-[#3B372F] pt-3">
          <div className="flex items-center gap-3">
            <span>Mistakes: <strong className="text-rose-400 font-mono">{topic.wrongCount || 1}</strong></span>
            {topic.consecutiveCorrect !== undefined && topic.consecutiveCorrect > 0 && (
              <span className="text-emerald-400 font-mono">Streak: {topic.consecutiveCorrect} correct</span>
            )}
          </div>
          {topic.weaknessReason && (
            <span className="italic text-[#A69D8D]">
              {topic.weaknessReason === 'flashcard_hard' ? 'Marked Hard on flashcards' : topic.weaknessReason === 'flashcard_skipped' ? 'Skipped on flashcards' : 'Missed on Quiz'}
            </span>
          )}
        </div>

        {/* ACTION BUTTONS: Explain with AI, Review in Note */}
        <div className="pt-1 flex items-center justify-between gap-2 flex-wrap border-t border-[#3B372F]">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => handleExplainWithAI(topic)}
              className="py-1.5 px-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6b3fe0] text-white text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer shadow-sm border border-[#C3B1FF]/30"
              title="Get intuitive breakdown with mnemonics"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Explain with AI</span>
            </button>
          </div>

          {topic.noteId && onNavigateToNote && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateToNote(topic.noteId!);
              }}
              className="py-1.5 px-3 rounded-xl text-[#625F58] dark:text-[#B7AE9E] hover:text-[#171613] dark:hover:text-[#F4F0E8] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#211F1B] text-xs font-semibold transition-all inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Review in Note</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (<div 
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-6 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div 
        className="relative w-full max-w-4xl bg-[#26241F] border border-[#3B372F] rounded-3xl shadow-[0_24px_48px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden flex flex-col max-h-[92vh] text-left"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-[#3B372F] bg-[#211F1B]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-400 border border-rose-500/20 flex items-center justify-center shadow-lg shadow-rose-500/10 shrink-0">
              <Target className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-extrabold text-[#F4F0E8] tracking-tight truncate">Weak Points Diagnostic & Mastery</h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#26241F] border border-[#3B372F] text-[#B7AE9E]">
                  Adaptive SRS System
                </span>
              </div>
              <p className="text-xs text-[#B7AE9E] truncate">Targeted concept remediation grouped by study notes with AI explanation and practice</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#B7AE9E] hover:text-[#F4F0E8] hover:bg-[#302D26] rounded-xl transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Total Tracked Metric Bar */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-2.5 sm:py-3 bg-[#211F1B] border-b border-[#3B372F] text-xs">
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-[#A69D8D] uppercase font-mono">Total Tracked Concepts:</span>
            <span className="text-sm font-extrabold text-[#F4F0E8] font-mono">{weakTopics.length}</span>
          </div>
        </div>

        {/* View Mode & Search Toolbar */}
        <div className="px-4 sm:px-6 py-3 border-b border-[#3B372F] bg-[#211F1B] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-[#A69D8D] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search concepts or notes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#26241F] border border-[#3B372F] rounded-xl pl-9 pr-3.5 py-2 text-xs text-[#F4F0E8] placeholder:text-[#A69D8D] focus:outline-none focus:border-[#7C4DEF]"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={fetchWeakTopics}
              disabled={loading}
              className="py-1.5 px-3 rounded-xl bg-[#26241F] hover:bg-[#302D26] border border-[#3B372F] text-[#F4F0E8] flex items-center gap-1.5 transition-colors cursor-pointer text-xs font-semibold disabled:opacity-50"
              title="Refresh latest Weak Points"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#7C4DEF]' : ''}`} />
              <span>Refresh</span>
            </button>

            <span className="text-[11px] text-[#A69D8D] font-mono ml-1">View:</span>
            <div className="flex items-center p-1 rounded-xl bg-[#26241F] border border-[#3B372F]">
              <button
                type="button"
                onClick={() => setViewMode('folder')}
                className={`py-1 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'folder' ? 'bg-[#7C4DEF] text-white shadow-sm' : 'text-[#B7AE9E] hover:text-[#F4F0E8]'
                }`}
              >
                <Folder className="w-3.5 h-3.5" />
                <span>Grouped by Note</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`py-1 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'list' ? 'bg-[#7C4DEF] text-white shadow-sm' : 'text-[#B7AE9E] hover:text-[#F4F0E8]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Flat List</span>
              </button>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2 text-[#A69D8D]">
              <Loader2 className="w-7 h-7 animate-spin text-[#7C4DEF]" />
              <span className="text-xs">Analyzing weak points across your study archive...</span>
            </div>
          ) : filteredTopics.length === 0 ? (
            <div className="py-16 text-center rounded-2xl bg-[#211F1B] border border-[#3B372F] p-8 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#26241F] text-emerald-400 flex items-center justify-center mx-auto border border-[#3B372F]">
                <CheckCircle className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-[#F4F0E8]">
                {weakTopics.length === 0 ? "No Weak Points Detected" : "No concepts in this category"}
              </h3>
              <p className="text-xs text-[#B7AE9E] max-w-md mx-auto leading-relaxed">
                {weakTopics.length === 0 
                  ? "As you solve quizzes, review flashcards, or take understanding tests, any missed concepts or knowledge gaps are automatically cataloged here for targeted remediation."
                  : "Great work! You have no weak points matching this specific filter."}
              </p>
            </div>
          ) : viewMode === 'folder' ? (
            // A. NOTE / SOURCE GROUPING (Hierarchical note folders)
            <div className="space-y-4">
              {Object.entries(groupedByNote).map(([folderKey, group]) => {
                const isOpen = !!expandedFolders[folderKey];
                const masteredInGroup = group.items.filter(i => i.mastered).length;
                const avgMasteryInGroup = Math.round(
                  group.items.reduce((acc, curr) => acc + (curr.masteryScore ?? 25), 0) / group.items.length
                );

                const groupAttemptCount = Math.max(0, ...group.items.map(i => i.attemptCount || 0));

                return (
                  <div 
                    key={folderKey}
                    className="rounded-2xl bg-[#26241F] border border-[#3B372F] overflow-hidden transition-all shadow-[0_2px_8px_rgba(0,0,0,0.2),inset_0_1px_0_rgba(255,255,255,0.04)]"
                  >
                    {/* Note Group Folder Header */}
                    <div 
                      onClick={() => toggleFolder(folderKey)}
                      className="p-4 bg-[#211F1B] hover:bg-[#302D26] transition-colors flex items-center justify-between gap-3 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-[#7C4DEF]/15 text-[#C3B1FF] border border-[#7C4DEF]/30 flex items-center justify-center shrink-0">
                          {isOpen ? <FolderOpen className="w-4 h-4" /> : <Folder className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-xs sm:text-sm font-bold text-[#F4F0E8] truncate">
                              {group.noteTitle}
                            </h4>
                          </div>
                          <span className="text-[11px] text-[#B7AE9E]">
                            {group.items.length} {group.items.length === 1 ? 'concept' : 'concepts'} to master · {masteredInGroup} mastered
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <div className="p-1 rounded-lg bg-[#26241F] border border-[#3B372F] text-[#B7AE9E]">
                          <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                        </div>
                      </div>
                    </div>

                    {/* Nested Weak Point Items */}
                    {isOpen && (
                      <div className="p-4 space-y-3 bg-[#171613] border-t border-[#3B372F]">
                        {group.items.map((topic) => renderTopicCard(topic))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            // Flat List View
            <div className="space-y-3">
              {filteredTopics.map((topic) => renderTopicCard(topic))}
            </div>
          )}
        </div>
      </div>

      {/* 1. EXPLAIN WITH AI MODAL */}
      {explainingTopic && (
        <div 
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 p-4 animate-fade-in"
          onClick={() => setExplainingTopic(null)}
        >
          <div 
            className="relative w-full max-w-xl bg-[#26241F] border border-[#3B372F] rounded-3xl p-6 shadow-[0_24px_48px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.06)] text-left space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#3B372F]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#7C4DEF]/15 text-[#C3B1FF] border border-[#7C4DEF]/30 flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] text-[#A69D8D] uppercase font-mono block">AI Concept Breakdown</span>
                  <h3 className="text-sm sm:text-base font-bold text-[#F4F0E8] tracking-tight">
                    {explainingTopic.topic}
                  </h3>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setExplainingTopic(null)}
                className="p-1.5 rounded-lg text-[#B7AE9E] hover:text-[#F4F0E8] hover:bg-[#302D26]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {explanationLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-400">
                <Loader2 className="w-6 h-6 animate-spin text-[#818cf8]" />
                <span className="text-xs">Synthesizing intuitive explanation and memory hooks...</span>
              </div>
            ) : explanation ? (
              <div className="space-y-3.5 text-xs">
                <div className="p-3.5 rounded-xl bg-[#211F1B] border border-[#3B372F] space-y-1">
                  <span className="text-[10px] text-[#C3B1FF] font-bold uppercase font-mono">Plain English Summary</span>
                  <p className="text-[#F4F0E8] leading-relaxed">{explanation.easySummary}</p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#211F1B] border border-[#3B372F] space-y-1">
                  <span className="text-[10px] text-amber-400 font-bold uppercase font-mono">Why This Matters</span>
                  <p className="text-[#F4F0E8] leading-relaxed">{explanation.importance}</p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#211F1B] border border-[#3B372F] space-y-1">
                  <span className="text-[10px] text-emerald-400 font-bold uppercase font-mono">Real-World Example</span>
                  <p className="text-[#F4F0E8] leading-relaxed">{explanation.simpleExample}</p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#211F1B] border border-[#3B372F] space-y-1">
                  <span className="text-[10px] text-rose-400 font-bold uppercase font-mono">Common Pitfall to Avoid</span>
                  <p className="text-[#F4F0E8] leading-relaxed">{explanation.commonMistake}</p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#211F1B] border border-[#7C4DEF]/40 space-y-1">
                  <span className="text-[10px] text-[#C3B1FF] font-bold uppercase font-mono flex items-center gap-1">
                    <Trophy className="w-3.5 h-3.5 text-[#7C4DEF]" />
                    Quick Memory Trick
                  </span>
                  <p className="text-[#F4F0E8] font-medium leading-relaxed">{explanation.quickMemoryTrick}</p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#B7AE9E] py-6 text-center">Unable to load explanation. Please try again.</p>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setExplainingTopic(null)}
                className="py-2 px-4 rounded-xl bg-[#211F1B] hover:bg-[#302D26] border border-[#3B372F] text-[#F4F0E8] text-xs font-semibold cursor-pointer"
              >
                Close Explanation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. PRACTICE QUIZ / FLASHCARDS RUNNER MODAL */}
      {practiceModalOpen && practicingTopic && (
        <div 
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 p-4 animate-fade-in"
          onClick={() => {
            if (quizFinished) setPracticeModalOpen(false);
          }}
        >
          <div 
            className="relative w-full max-w-xl bg-[#26241F] border border-[#3B372F] rounded-3xl p-6 shadow-[0_24px_48px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.06)] text-left space-y-4 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-[#3B372F]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#7C4DEF]/15 text-[#C3B1FF] border border-[#7C4DEF]/30 flex items-center justify-center">
                  {practiceType === 'quiz' ? <Brain className="w-5 h-5 text-[#7C4DEF]" /> : <Layers className="w-5 h-5 text-[#7C4DEF]" />}
                </div>
                <div>
                  <span className="text-[10px] text-[#A69D8D] uppercase font-mono block">
                    {practiceType === 'quiz' ? 'Targeted Practice Quiz (10 MCQs)' : 'Targeted Practice Cards (25)'}
                  </span>
                  <h3 className="text-sm sm:text-base font-bold text-[#F4F0E8] tracking-tight truncate max-w-sm">
                    {practicingTopic.topic}
                  </h3>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setPracticeModalOpen(false)}
                className="p-1.5 rounded-lg text-[#B7AE9E] hover:text-[#F4F0E8] hover:bg-[#302D26]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Practice Content */}
            {(() => {
              if (practiceLoading) {
                return (
                  <div className="py-16 flex flex-col items-center justify-center gap-2 text-[#A69D8D]">
                    <Loader2 className="w-7 h-7 animate-spin text-[#7C4DEF]" />
                    <span className="text-xs">
                      Generating targeted 10 practice MCQs for this weak concept...
                    </span>
                  </div>
                );
              }
              if (!quizFinished) {
                if (parsedQuizQuestions.length === 0) {
                  return <div className="py-12 text-center text-[#A69D8D] text-xs">No practice questions generated.</div>;
                }
                return (
                  <div className="space-y-4 text-xs">
                    {/* Progress Bar */}
                    <div className="flex items-center justify-between text-[#B7AE9E] text-[11px] font-mono">
                      <span>Question {currentQIndex + 1} of {parsedQuizQuestions.length}</span>
                      <span className="text-emerald-400">Score: {quizScore}</span>
                    </div>
                    <div className="w-full bg-[#211F1B] border border-[#3B372F] h-1.5 rounded-full overflow-hidden">
                      <div 
                        className="bg-[#7C4DEF] h-full transition-all"
                        style={{ width: `${((currentQIndex + 1) / parsedQuizQuestions.length) * 100}%` }}
                      />
                    </div>

                    {/* Question Card */}
                    <div className="p-4 sm:p-5 rounded-2xl bg-[#211F1B] border border-[#3B372F] space-y-3">
                      <span className="text-[10px] text-[#A69D8D] uppercase font-mono tracking-wider block">
                        Question {currentQIndex + 1} of {parsedQuizQuestions.length}
                      </span>
                      <h4 className="text-sm sm:text-base font-bold text-[#F4F0E8] leading-relaxed">
                        {parsedQuizQuestions[currentQIndex]?.question}
                      </h4>
                    </div>

                    {/* Options */}
                    <div className="space-y-2.5">
                      {(parsedQuizQuestions[currentQIndex]?.options || []).map((optText: string, oIdx: number) => {
                        const currentQ = parsedQuizQuestions[currentQIndex];
                        const optLetter = String.fromCharCode(65 + oIdx);
                        const isSelected = selectedOption === optText;
                        const isCorrect = hasSubmittedAnswer && (
                          oIdx === currentQ?.correctIndex ||
                          optText.trim().toLowerCase() === currentQ?.correctAnswer.trim().toLowerCase() ||
                          optLetter === currentQ?.correctOption
                        );
                        const isWrong = hasSubmittedAnswer && isSelected && !isCorrect;

                        let btnBg = 'bg-[#211F1B] hover:bg-[#302D26] border-[#3B372F] text-[#F4F0E8]';
                        if (isCorrect) btnBg = 'bg-[#009866]/20 border-[#009866]/50 text-emerald-300';
                        else if (isWrong) btnBg = 'bg-[#ff0032]/20 border-[#ff0032]/50 text-rose-300';
                        else if (isSelected) btnBg = 'bg-[#302D26] border-[#7C4DEF] text-white ring-1 ring-[#7C4DEF]';

                        return (
                          <button
                            key={oIdx}
                            type="button"
                            disabled={hasSubmittedAnswer}
                            onClick={() => handleSelectQuizOption(optText, oIdx)}
                            className={`w-full text-left p-3.5 rounded-xl border text-xs font-semibold transition-all flex items-start gap-3 cursor-pointer ${btnBg}`}
                          >
                            <span className="w-5 h-5 rounded-lg bg-[#171613] border border-[#3B372F] flex items-center justify-center text-[10px] font-mono shrink-0 mt-0.5 text-[#B7AE9E]">
                              {optLetter}
                            </span>
                            <span className="flex-1 leading-relaxed">{optText}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Explanation Reveal */}
                    {hasSubmittedAnswer && (
                      <div className="p-3.5 rounded-xl bg-[#211F1B] border border-[#3B372F] space-y-1">
                        <span className="text-[10px] text-[#C3B1FF] font-bold uppercase font-mono">Explanation</span>
                        <p className="text-[#B7AE9E] text-[11px] leading-relaxed">
                          {parsedQuizQuestions[currentQIndex]?.explanation}
                        </p>
                      </div>
                    )}

                    {hasSubmittedAnswer && (
                      <div className="pt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={handleNextQuizQuestion}
                          className="py-2.5 px-5 rounded-xl bg-[#7C4DEF] hover:bg-[#6b3fe0] text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-sm border border-[#C3B1FF]/30 cursor-pointer"
                        >
                          <span>{currentQIndex === parsedQuizQuestions.length - 1 ? 'Finish Practice' : 'Next Question'}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              } else {
                return (
                  <div className="py-8 text-center space-y-4">
                    <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto shadow-lg ${
                      Math.round((quizScore / (parsedQuizQuestions.length || 1)) * 100) >= 80
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                    }`}>
                      {Math.round((quizScore / (parsedQuizQuestions.length || 1)) * 100) >= 80 ? (
                        <Trophy className="w-7 h-7" />
                      ) : (
                        <Target className="w-7 h-7" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-[#F4F0E8]">
                        Practice Quiz Finished!
                      </h3>
                      <p className="text-xs text-[#B7AE9E] mt-1">
                        Score: <strong className="text-[#F4F0E8]">{quizScore} / {parsedQuizQuestions.length}</strong> ({Math.round((quizScore / (parsedQuizQuestions.length || 1)) * 100)}% Accuracy)
                      </p>
                    </div>

                    {submittingResult ? (
                      <div className="flex items-center justify-center gap-2 text-[#A69D8D] text-xs py-2">
                        <Loader2 className="w-4 h-4 animate-spin text-[#7C4DEF]" />
                        <span>Updating mastery score...</span>
                      </div>
                    ) : practiceSuccessResult ? (
                      <div className="p-4 rounded-2xl bg-[#211F1B] border border-[#3B372F] max-w-sm mx-auto text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[#B7AE9E]">Mastery Status:</span>
                          <span className="font-bold text-[#F4F0E8] uppercase">{practiceSuccessResult.status}</span>
                        </div>
                        {practiceSuccessResult.newlyMastered && (
                          <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 font-bold text-center">
                            <span className="flex items-center justify-center gap-1.5">
                              <Trophy className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                              <span>Mastered! +{practiceSuccessResult.xpAwarded} XP Awarded!</span>
                            </span>
                          </div>
                        )}
                      </div>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => setPracticeModalOpen(false)}
                      className="py-2.5 px-6 rounded-xl bg-[#7C4DEF] hover:bg-[#6b3fe0] text-white text-xs font-bold transition-all cursor-pointer shadow-sm border border-[#C3B1FF]/30"
                    >
                      Done
                    </button>
                  </div>
                );
              }
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Award, 
  Brain, 
  BookOpen, 
  ChevronDown, 
  ChevronUp, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  Info, 
  Sparkles, 
  Search, 
  GraduationCap, 
  Lock, 
  ArrowRight, 
  Zap, 
  Check, 
  X, 
  Layers, 
  HelpCircle, 
  RefreshCw, 
  Lightbulb, 
  FileText, 
  ThumbsUp, 
  AlertTriangle,
  Trophy,
  Bell,
  AlertCircle,
  Flame,
  Folder,
  FolderOpen,
  ShieldAlert,
  SlidersHorizontal
} from "lucide-react";
import { User, WeakTopic, Quiz, FlashcardSet } from "../types";
import { normalizeQuizQuestion } from "../utils/quizEvaluator";
import { formatFolderDisplayTitle } from "../utils/validation";

interface WeakTopicsViewProps {
  user: User;
  onUpdateUser: (updatedUser: User) => void;
  setActiveTab: (tab: any) => void;
}

interface Explanation {
  easySummary: string;
  importance: string;
  simpleExample: string;
  commonMistake: string;
  quickMemoryTrick: string;
}

export default function WeakTopicsView({ user, onUpdateUser, setActiveTab }: WeakTopicsViewProps) {
  const [weakTopics, setWeakTopics] = useState<WeakTopic[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "pending" | "mastered" | "critical" | "weak" | "at_risk" | "unclear">("all");
  const [viewMode, setViewMode] = useState<"folder" | "list">("folder");
  
  // Folders expansion state
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [expandedTopicId, setExpandedTopicId] = useState<string | null>(null);

  // AI Explanation State
  const [explainingId, setExplainingId] = useState<string | null>(null);
  const [explanations, setExplanations] = useState<Record<string, Explanation>>({});

  // Practice States
  const [practicingFolder, setPracticingFolder] = useState<any | null>(null);
  const [practiceType, setPracticeType] = useState<"quiz" | null>(null);
  const [generatingPractice, setGeneratingPractice] = useState(false);
  const [practiceQuiz, setPracticeQuiz] = useState<Quiz | null>(null);

  // Active Quiz State
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [hasSubmittedAnswer, setHasSubmittedAnswer] = useState(false);
  const [quizScore, setQuizScore] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);

  // Active Flashcards State
  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [rememberedCount, setRememberedCount] = useState(0);
  const [flashcardFinished, setFlashcardFinished] = useState(false);

  // Spaced Repetition / Notification preferences State
  const [prefLoading, setPrefLoading] = useState(false);
  const [notifPref, setNotifPref] = useState(user.notificationPreferences || {
    morning: true,
    afternoon: true,
    evening: true
  });

  useEffect(() => {
    if (user.notificationPreferences) {
      setNotifPref(user.notificationPreferences);
    }
  }, [user.notificationPreferences]);

  const handleTogglePreference = async (key: 'morning' | 'afternoon' | 'evening') => {
    setPrefLoading(true);
    const updated = { ...notifPref, [key]: !notifPref[key] };
    setNotifPref(updated);

    try {
      const response = await fetch('/api/gamification/preferences', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || user.id}`
        },
        body: JSON.stringify({ preferences: updated })
      });
      const data = await response.json();
      if (data.success) {
        onUpdateUser({
          ...user,
          notificationPreferences: updated
        });
      }
    } catch (e) {
      console.error(e);
    } finally {
      setPrefLoading(false);
    }
  };

  const fetchWeakTopics = async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const token = localStorage.getItem("token") || user.id;
      const res = await fetch("/api/weak-topics", {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
        const now = Date.now();
        const validTopics = (data.weakTopics || []).filter((t: WeakTopic) => {
          const createdAtMs = new Date(t.createdAt || (t as any).created_at || t.updatedAt || (t as any).updated_at || now).getTime();
          return (now - createdAtMs) <= FOURTEEN_DAYS_MS;
        });
        setWeakTopics(validTopics);
      } else {
        setErrorMsg(data.error || "Failed to load weak topics.");
      }
    } catch (err) {
      console.error(err);
      setErrorMsg("An unexpected network error occurred while loading weak topics.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWeakTopics();

    const handleWeakTopicsUpdated = () => {
      fetchWeakTopics();
    };
    window.addEventListener('weak_topics_updated', handleWeakTopicsUpdated);
    return () => {
      window.removeEventListener('weak_topics_updated', handleWeakTopicsUpdated);
    };
  }, []);

  // Sync explanations from loaded weakTopics
  useEffect(() => {
    if (weakTopics && weakTopics.length > 0) {
      const initialMap: Record<string, Explanation> = {};
      weakTopics.forEach(t => {
        if (t.explanation) {
          initialMap[t.id] = t.explanation;
        }
      });
      setExplanations(prev => ({ ...initialMap, ...prev }));
    }
  }, [weakTopics]);



  const handleExplainTopic = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    
    // 1. If explanation is already in state or attached to topic object, display immediately
    const matchedTopic = weakTopics.find(t => t.id === id);
    if (explanations[id] || matchedTopic?.explanation) {
      if (matchedTopic?.explanation && !explanations[id]) {
        setExplanations(prev => ({ ...prev, [id]: matchedTopic.explanation }));
      }
      setExpandedTopicId(expandedTopicId === id ? null : id);
      return;
    }

    // 2. Fetch explanation from server (server checks Supabase cache before generating)
    setExplainingId(id);
    try {
      const token = localStorage.getItem("token") || user.id;
      const res = await fetch(`/api/weak-topics/explain/${id}`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setExplanations(prev => ({ ...prev, [id]: data.explanation }));
        setWeakTopics(prev => prev.map(t => t.id === id ? { ...t, explanation: data.explanation } : t));
        setExpandedTopicId(id);
      } else {
        alert(data.error || "Failed to fetch explanation.");
      }
    } catch (err) {
      console.error(err);
      alert("Network error. Failed to load explanation.");
    } finally {
      setExplainingId(null);
    }
  };

  const startFolderPractice = async (folder: any) => {
    setPracticingFolder(folder);
    setPracticeType("quiz");
    setGeneratingPractice(true);
    setPracticeQuiz(null);
    setQuizFinished(false);
    setCurrentQuestionIndex(0);
    setQuizScore(0);
    setSelectedOption(null);
    setHasSubmittedAnswer(false);
    try {
      const token = localStorage.getItem("token") || user.id;
      const res = await fetch(`/api/weak-topics/practice-group`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: folder.noteId,
          sourceId: folder.sourceId,
          noteTitle: folder.title,
          folderKey: folder.id
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setPracticeQuiz(data.quiz);
        if (data.xp) {
          onUpdateUser({
            ...user,
            xp: data.xp,
            level: data.level
          });
        }
      } else {
        alert(data.message || data.error || "Failed to start group practice quiz.");
        setPracticingFolder(null);
        setPracticeType(null);
      }
    } catch (err) {
      console.error(err);
      alert("Network error. Failed to initiate group practice.");
      setPracticingFolder(null);
      setPracticeType(null);
    } finally {
      setGeneratingPractice(false);
    }
  };

  const recordFolderResult = async (folder: any, score: number, totalQuestions: number) => {
    try {
      const token = localStorage.getItem("token") || user.id;
      const res = await fetch("/api/weak-topics/record-group-result", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: folder.noteId,
          sourceId: folder.sourceId,
          noteTitle: folder.title,
          score,
          totalQuestions
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.xpAwarded > 0) {
          onUpdateUser({
            ...user,
            xp: data.xp,
            level: data.level
          });
        }
        fetchWeakTopics();
      }
    } catch (e) {
      console.error("Failed to record folder practice result:", e);
    }
  };

  // Interactive Quiz Functions
  const handleQuizAnswerSelect = (option: string) => {
    if (hasSubmittedAnswer) return;
    setSelectedOption(option);
  };

  const submitQuizAnswer = () => {
    if (!selectedOption || !practiceQuiz) return;
    
    let questions: any[] = [];
    try {
      questions = JSON.parse(practiceQuiz.questionsJson);
    } catch (e) {
      console.error(e);
    }

    const currentQuestionRaw = questions[currentQuestionIndex];
    const currentQuestion = normalizeQuizQuestion(currentQuestionRaw, currentQuestionIndex);

    if (selectedOption === currentQuestion.correctOption) {
      setQuizScore(prev => prev + 1);
    }
    setHasSubmittedAnswer(true);
  };

  const handleNextQuizQuestion = () => {
    if (!practiceQuiz) return;
    let questions: any[] = [];
    try {
      questions = JSON.parse(practiceQuiz.questionsJson);
    } catch (e) {
      console.error(e);
    }

    if (currentQuestionIndex + 1 < questions.length) {
      setCurrentQuestionIndex(prev => prev + 1);
      setSelectedOption(null);
      setHasSubmittedAnswer(false);
    } else {
      setQuizFinished(true);
      if (practicingFolder) {
        recordFolderResult(practicingFolder, quizScore, questions.length);
      }
    }
  };

  // Close active practice
  const closePractice = () => {
    setPracticingFolder(null);
    setPracticeType(null);
    setPracticeQuiz(null);
    fetchWeakTopics();
  };

  // Topic grouping into Folders
  const folders = useMemo(() => {
    const map = new Map<string, {
      id: string;
      title: string;
      sourceType: "note" | "quiz" | "flashcard";
      noteId?: string;
      items: WeakTopic[];
    }>();

    weakTopics.forEach((topic) => {
      // Determine folder key & title
      let folderKey = "";
      let folderTitle = "";
      let sourceType: "note" | "quiz" | "flashcard" = "quiz";

      if (topic.noteId) {
        folderKey = `note-${topic.noteId}`;
        folderTitle = formatFolderDisplayTitle(topic.noteTitle, topic.noteId, topic.parentConcept);
        sourceType = "note";
      } else if (topic.sourceId) {
        folderKey = `quiz-${topic.sourceId}`;
        folderTitle = formatFolderDisplayTitle(topic.noteTitle || topic.parentConcept, null, "Standalone Practice Quiz");
        sourceType = topic.sourceType === "flashcard" ? "flashcard" : "quiz";
      } else if (topic.noteTitle && topic.noteTitle !== "Study Source" && topic.noteTitle !== "Quiz Topic") {
        folderKey = `title-${topic.noteTitle.trim().toLowerCase()}-${topic.id || 'item'}`;
        folderTitle = formatFolderDisplayTitle(topic.noteTitle, topic.noteId, topic.parentConcept);
        sourceType = topic.sourceType === "flashcard" ? "flashcard" : "quiz";
      } else {
        folderKey = `general-${topic.id || 'practice'}`;
        folderTitle = "General Diagnostic Topics";
        sourceType = "quiz";
      }

      if (!map.has(folderKey)) {
        map.set(folderKey, {
          id: folderKey,
          title: folderTitle,
          sourceType,
          noteId: topic.noteId,
          items: []
        });
      }

      map.get(folderKey)!.items.push(topic);
    });

    return Array.from(map.values());
  }, [weakTopics]);

  // Set default expanded state for folders on initial load
  useEffect(() => {
    if (folders.length > 0 && Object.keys(expandedFolders).length === 0) {
      const initial: Record<string, boolean> = {};
      folders.forEach(f => {
        initial[f.id] = true; // expanded by default
      });
      setExpandedFolders(initial);
    }
  }, [folders]);

  const toggleFolder = (folderId: string) => {
    setExpandedFolders(prev => ({
      ...prev,
      [folderId]: !prev[folderId]
    }));
  };

  const expandAllFolders = (expand: boolean) => {
    const updated: Record<string, boolean> = {};
    folders.forEach(f => {
      updated[f.id] = expand;
    });
    setExpandedFolders(updated);
  };

  // Filters and searches
  const filterTopic = (topic: WeakTopic) => {
    const matchesSearch = 
      topic.topic.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (topic.noteTitle && topic.noteTitle.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (topic.questionOrCardText && topic.questionOrCardText.toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchesSearch) return false;

    const isUnclear = topic.status === 'unclear' || topic.folderStatus === 'unclear';
    const score = topic.masteryScore ?? (topic.mastered ? 100 : 20);
    const isCritical = !topic.mastered && !isUnclear && (topic.status === 'critical' || score <= 40);
    const isWeak = !topic.mastered && !isUnclear && (topic.status === 'weak' || (score > 40 && score <= 70));
    const isAtRisk = !topic.mastered && !isUnclear && (topic.status === 'at_risk' || (score > 70 && score < 80));

    if (filter === "unclear") return isUnclear;
    if (filter === "critical") return isCritical;
    if (filter === "weak") return isWeak;
    if (filter === "at_risk") return isAtRisk;
    if (filter === "pending") return !topic.mastered && !isUnclear;
    if (filter === "mastered") return topic.mastered;
    return true;
  };

  const filteredTopics = weakTopics.filter(filterTopic);

  // Filtered Folders with matching topics
  const filteredFolders = folders.map(f => {
    const matchingItems = f.items.filter(filterTopic);
    return {
      ...f,
      items: matchingItems,
      totalCount: f.items.length,
      matchingCount: matchingItems.length
    };
  }).filter(f => f.matchingCount > 0);

  // Overall Stats
  const totalCount = weakTopics.length;
  const masteredCount = weakTopics.filter(t => t.mastered).length;
  const unclearCount = weakTopics.filter(t => t.status === 'unclear' || t.folderStatus === 'unclear').length;
  const criticalCount = weakTopics.filter(t => !t.mastered && t.status !== 'unclear' && t.folderStatus !== 'unclear' && (t.status === 'critical' || (t.masteryScore !== undefined && t.masteryScore <= 40))).length;
  const weakCount = weakTopics.filter(t => !t.mastered && t.status !== 'unclear' && t.folderStatus !== 'unclear' && (t.status === 'weak' || (t.masteryScore !== undefined && t.masteryScore > 40 && t.masteryScore <= 70))).length;
  const atRiskCount = weakTopics.filter(t => !t.mastered && t.status !== 'unclear' && t.folderStatus !== 'unclear' && (t.status === 'at_risk' || (t.masteryScore !== undefined && t.masteryScore > 70 && t.masteryScore < 80))).length;

  return (
    <div className="space-y-6 text-left animate-fade-in" id="weak-topics-view">


      


      {/* Main UI Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 bg-[#0F0D1C] border border-[#1C1835] rounded-2xl">
        <div className="space-y-1">
          <span className="text-[10px] font-bold tracking-wider text-purple-400 uppercase flex items-center gap-1.5">
            <Brain className="h-4 w-4 text-purple-400" /> Active Learning Diagnostic Hub
          </span>
          <h2 className="text-2xl font-black text-white">My Weak Topics</h2>
          <p className="text-xs text-zinc-400">
            Automatically organized into source folders (Notes & Quizzes). Score 80%+ on practice quizzes to earn mastery status and unlock +50 XP!
          </p>
        </div>
        
        {/* Progress Box */}
        <div className="bg-[#151228] border border-[#251E4A] px-4 py-3 rounded-xl flex items-center gap-3 shrink-0">
          <div className="p-2 bg-purple-500/10 border border-purple-500/20 rounded-xl text-purple-400">
            <Award className="h-6 w-6" />
          </div>
          <div>
            <div className="text-[9px] uppercase font-mono tracking-wider text-zinc-500">Mastery Rate</div>
            <div className="text-lg font-black text-white">
              {totalCount > 0 ? `${Math.round((masteredCount / totalCount) * 100)}%` : "0%"}
            </div>
            <div className="text-[10px] text-zinc-400 font-medium">
              {masteredCount} of {totalCount} topics mastered
            </div>
          </div>
        </div>
      </div>

      {/* Identified Weak Topics Card */}
      <div className="rounded-2xl border border-zinc-900 bg-[#0F0D1C]/50 p-5 space-y-4">
          <div>
            <h4 className="text-sm font-black text-white flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-rose-500" /> Personalized Weak Topics (MCQ Failure Analysis)
            </h4>
            <p className="text-[10px] text-zinc-400 mt-0.5">Flagged questions organized by note title or quiz source for high-yield revision.</p>
          </div>

          {weakTopics.filter((t: any) => !t.mastered).length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/5 p-8 text-center text-zinc-500">
              <ThumbsUp className="h-8 w-8 text-zinc-600 mx-auto mb-2" />
              <p className="text-xs font-bold text-zinc-400">Flawless performance!</p>
              <p className="text-[10px] text-zinc-500 mt-1">Submit practice tests incorrectly to populate revision focal points.</p>
            </div>
          ) : (
            <div className="max-h-[220px] overflow-y-auto space-y-2.5 pr-2 custom-scrollbar text-left">
              {weakTopics.filter((t: any) => !t.mastered).slice(0, 5).map((topic: any) => (
                <div 
                  key={topic.id}
                  className="rounded-xl border border-white/5 bg-white/2 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-purple-500/20 transition-all"
                >
                  <div className="space-y-1">
                    <p className="text-xs font-black text-white leading-tight">{topic.topic}</p>
                    <p className="text-[9px] text-zinc-500 flex items-center gap-1.5 font-bold">
                      Source: <span className="text-zinc-400">{topic.noteTitle || "Quiz Practice"}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-3 justify-between">
                    <span className={`text-[10px] font-black px-2.5 py-1 rounded-full shrink-0 border ${
                      topic.status === 'critical' || (topic.masteryScore || 0) <= 40 ? 'text-rose-400 bg-rose-500/10 border-rose-500/20' :
                      topic.status === 'weak' || (topic.masteryScore || 0) <= 70 ? 'text-orange-400 bg-orange-500/10 border-orange-500/20' :
                      'text-amber-400 bg-amber-500/10 border-amber-500/20'
                    }`}>
                      {topic.status === 'critical' || (topic.masteryScore || 0) <= 40 ? 'Critical (≤40%)' :
                       topic.status === 'weak' || (topic.masteryScore || 0) <= 70 ? 'Weak (41-70%)' :
                       'At Risk (71-79%)'}
                    </span>
                    <button 
                      onClick={() => {
                        setExpandedTopicId(topic.id);
                        setTimeout(() => {
                          const element = document.getElementById(`topic-card-${topic.id}`);
                          if (element) {
                            element.scrollIntoView({ behavior: "smooth", block: "center" });
                          }
                        }, 100);
                      }}
                      className="inline-flex items-center gap-1 text-[10px] font-black text-purple-400 hover:text-purple-300 transition-colors cursor-pointer bg-purple-500/5 px-3 py-1 rounded-lg border border-purple-500/10 hover:bg-purple-500/10 shrink-0"
                    >
                      Focus Practice <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
              {weakTopics.filter((t: any) => !t.mastered).length > 5 && (
                <div className="text-center text-[10px] text-zinc-500 font-bold mt-2">
                  Showing top 5 of {weakTopics.filter((t: any) => !t.mastered).length} weak topics. Browse folder views below.
                </div>
              )}
            </div>
          )}
        </div>

      {/* Filter, View Switcher, and Search bar */}
      <div className="space-y-3 bg-[#07060B] border border-zinc-900/80 p-4 rounded-2xl">
        <div className="flex flex-col md:flex-row gap-3 justify-between items-stretch md:items-center">
          
          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              placeholder="Search by topic, folder name, question prompt..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#0E0D14] border border-zinc-800 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-600 focus:ring-1 focus:ring-purple-600 transition-all"
            />
          </div>

          {/* View Mode Toggle: Folders vs Flat List */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex bg-[#0E0D14] border border-zinc-800 rounded-xl p-1">
              <button
                onClick={() => setViewMode("folder")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${viewMode === "folder" ? "bg-purple-600 text-white shadow-sm" : "text-zinc-400 hover:text-white"}`}
              >
                <Folder className="h-3.5 w-3.5" /> Grouped by Folder
              </button>
              <button
                onClick={() => setViewMode("list")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${viewMode === "list" ? "bg-purple-600 text-white shadow-sm" : "text-zinc-400 hover:text-white"}`}
              >
                <Layers className="h-3.5 w-3.5" /> All Topics List
              </button>
            </div>

            {viewMode === "folder" && (
              <div className="hidden sm:flex gap-1.5">
                <button
                  onClick={() => expandAllFolders(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[10px] font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer"
                >
                  Expand All
                </button>
                <button
                  onClick={() => expandAllFolders(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[10px] font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer"
                >
                  Collapse All
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Filter Badges */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 pt-1 custom-scrollbar">
          <button
            onClick={() => setFilter("all")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${filter === "all" ? "bg-[#251B4F] text-[#a78bfa] border border-purple-500/30" : "bg-zinc-900/40 text-zinc-400 hover:text-white border border-zinc-800/40"}`}
          >
            All Items ({totalCount})
          </button>
          {unclearCount > 0 && (
            <button
              onClick={() => setFilter("unclear")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${filter === "unclear" ? "bg-amber-950/60 text-amber-400 border border-amber-600/50 shadow-sm" : "bg-amber-950/20 text-amber-400/80 hover:text-amber-300 border border-amber-900/30"}`}
            >
              Unclear 🟡 ({unclearCount})
            </button>
          )}
        </div>
      </div>

      {/* Content Rendering: Folders vs Flat List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 space-y-3">
          <RefreshCw className="h-8 w-8 text-purple-500 animate-spin" />
          <span className="text-xs text-zinc-500 font-mono">Organizing diagnostic folders...</span>
        </div>
      ) : errorMsg ? (
        <div className="p-6 rounded-2xl bg-rose-500/5 border border-rose-500/20 flex items-center gap-3">
          <AlertTriangle className="h-5 w-5 text-rose-500" />
          <span className="text-xs text-rose-200">{errorMsg}</span>
        </div>
      ) : filteredFolders.length === 0 ? (
        <div className="text-center py-20 rounded-2xl border border-dashed border-zinc-900 bg-zinc-950/10 space-y-3">
          <div className="w-12 h-12 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center mx-auto text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-zinc-200">No weak folders in this filter!</h4>
            <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
              {searchQuery ? "No matches found for your current search query." : "All diagnosed concepts in this category have achieved mastery."}
            </p>
          </div>
        </div>
      ) : (
        /* FOLDER GROUPED VIEW */
        <div className="space-y-4">
          {filteredFolders.map((folder) => {
            const isFolderOpen = expandedFolders[folder.id] ?? true;
            const folderMastered = folder.items.filter(i => i.mastered).length;
            const folderCritical = folder.items.filter(i => !i.mastered && (i.status === 'critical' || (i.masteryScore || 0) <= 40)).length;
            const folderWeak = folder.items.filter(i => !i.mastered && (i.status === 'weak' || ((i.masteryScore || 0) > 40 && (i.masteryScore || 0) <= 70))).length;
            const folderAtRisk = folder.items.filter(i => !i.mastered && (i.status === 'at_risk' || ((i.masteryScore || 0) > 70 && (i.masteryScore || 0) < 80))).length;
            const folderMasteryPercent = folder.items.length > 0 ? Math.round((folderMastered / folder.items.length) * 100) : 0;
            const isAllMastered = folder.items.length > 0 && folderMastered === folder.items.length;

            const maxAttempt = Math.max(0, ...folder.items.map(i => i.folderAttemptCount || i.attemptCount || 0));
            const maxScore = Math.max(0, ...folder.items.map(i => i.folderMasteryScore || i.masteryScore || 0));
            const isFolderUnclear = folder.items.some(i => i.status === 'unclear' || i.folderStatus === 'unclear') || (maxAttempt >= 2 && maxScore < 80);
            const isFolderMastered = isAllMastered || folder.items.some(i => i.mastered || i.folderMastered);

            return (
              <div 
                key={folder.id}
                className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                  isFolderMastered ? 'border-emerald-900/30 bg-[#091512]/40' :
                  isFolderUnclear ? 'border-amber-900/30 bg-[#15120C]/40' :
                  folderCritical > 0 ? 'border-rose-900/30 bg-[#12080D]/40' :
                  'border-[#1C1835] bg-[#0C0A17]/60'
                }`}
              >
                {/* Folder Header Bar */}
                <div 
                  onClick={() => toggleFolder(folder.id)}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer select-none bg-gradient-to-r from-white/[0.02] to-transparent hover:from-white/[0.04] transition-all"
                >
                  <div className="flex items-start sm:items-center gap-3">
                    <div className={`p-2.5 rounded-xl shrink-0 border mt-0.5 sm:mt-0 ${
                      isFolderMastered ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' :
                      isFolderUnclear ? 'bg-amber-500/10 border-amber-500/20 text-amber-400' :
                      folderCritical > 0 ? 'bg-rose-500/10 border-rose-500/20 text-rose-400' :
                      'bg-purple-500/10 border-purple-500/20 text-purple-400'
                    }`}>
                      {isFolderOpen ? <FolderOpen className="h-5 w-5" /> : <Folder className="h-5 w-5" />}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-black text-white">{folder.title}</h3>
                        <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-400">
                          {folder.sourceType === "note" ? "📄 Note Source" : "⚡ Standalone Quiz"}
                        </span>
                        {isFolderMastered && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            ✓ Mastered
                          </span>
                        )}
                        {isFolderUnclear && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30">
                            🟡 Unclear Category (Max 2 Attempts)
                          </span>
                        )}
                      </div>
                      
                      {/* Questions count */}
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-400">
                        <span>{folder.items.length} Question{folder.items.length !== 1 ? 's' : ''}</span>
                      </div>
                    </div>
                  </div>

                  {/* Folder Right Controls */}
                  <div className="flex items-center gap-3 self-end sm:self-center">
                    {/* Group Practice Button */}
                    {!isFolderUnclear && !isFolderMastered && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          startFolderPractice(folder);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md cursor-pointer transition-all flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <HelpCircle className="h-4 w-4" /> Complete quiz and pass with 80% to master ({maxAttempt}/2)
                      </button>
                    )}

                    {/* Chevron trigger */}
                    <div className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400">
                      {isFolderOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </div>
                  </div>
                </div>

                {/* Folder Items list */}
                {isFolderOpen && (
                  <div className="p-4 sm:p-5 border-t border-zinc-800/60 bg-[#07050E]/80 space-y-3">
                    {folder.items.map((topic) => renderTopicCard(topic))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

    </div>
  );

  // Render Individual Topic Card
  function renderTopicCard(topic: WeakTopic) {
    const isExpanded = expandedTopicId === topic.id;
    const explanation = explanations[topic.id];
    const score = topic.masteryScore ?? (topic.mastered ? 100 : 20);
    const isCritical = !topic.mastered && (topic.status === 'critical' || score <= 40);
    const isWeak = !topic.mastered && !isCritical && (topic.status === 'weak' || (score > 40 && score <= 70));
    const isAtRisk = !topic.mastered && !isCritical && !isWeak && (topic.status === 'at_risk' || (score > 70 && score < 80));

    return (
      <div 
        key={topic.id}
        id={`topic-card-${topic.id}`}
        className={`rounded-2xl border transition-all duration-200 bg-[#0C0A15]/60 overflow-hidden ${
          topic.mastered ? 'border-emerald-950/30 opacity-90' : 
          isCritical ? 'border-rose-900/40' : 
          isWeak ? 'border-orange-900/40' : 
          isExpanded ? 'border-purple-500/40 ring-1 ring-purple-500/10' : 
          'border-[#18152D] hover:border-zinc-800'
        }`}
      >
        {/* Topic Header */}
        <div 
          onClick={() => setExpandedTopicId(isExpanded ? null : topic.id)}
          className="p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer select-none"
        >
          <div className="flex items-start gap-3 text-left">
            <div className={`p-2.5 rounded-xl shrink-0 border mt-0.5 ${
              topic.mastered ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 
              isCritical ? 'bg-rose-500/10 border-rose-500/20 text-rose-400' : 
              isWeak ? 'bg-orange-500/10 border-orange-500/20 text-orange-400' : 
              'bg-amber-500/10 border-amber-500/20 text-amber-400'
            }`}>
              {topic.sourceType === "quiz" ? <HelpCircle className="h-4.5 w-4.5" /> : <Layers className="h-4.5 w-4.5" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-white tracking-tight">{topic.topic}</h4>
                {topic.mastered && (
                  <span className="text-[9px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold uppercase flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" /> Mastered +50 XP
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5 text-[11px] text-zinc-500 font-medium">
                <span className="flex items-center gap-1">
                  <BookOpen className="h-3 w-3" /> Source: {topic.noteTitle || "Quiz Practice"}
                </span>
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2 shrink-0 self-end md:self-center">
            
            {/* Explain with AI */}
            <button
              onClick={(e) => handleExplainTopic(topic.id, e)}
              disabled={explainingId === topic.id}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-500/10 hover:bg-purple-500/25 border border-purple-500/20 text-[11px] font-bold text-purple-400 transition-all cursor-pointer"
            >
              {explainingId === topic.id ? (
                <>
                  <RefreshCw className="h-3 w-3 animate-spin" /> Explaining...
                </>
              ) : (
                <>
                  <Sparkles className="h-3 w-3" /> Explain with AI
                </>
              )}
            </button>

            {/* Collapsible toggle */}
            <div className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400">
              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </div>

          </div>
        </div>

        {/* Expanded Details */}
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="border-t border-[#18152D] bg-[#0A0813]/80 p-4 md:p-5 space-y-5"
          >
            {/* Diagnosis Context */}
            {topic.questionOrCardText && (
              <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-900 text-xs space-y-2.5">
                <div className="flex items-center gap-1.5 text-zinc-400 font-semibold uppercase tracking-wider text-[10px]">
                  <Info className="h-3.5 w-3.5" /> Question Diagnosis
                </div>
                <div>
                  <span className="font-bold text-zinc-300">Prompt / Question:</span>
                  <p className="text-zinc-400 mt-1 font-medium leading-relaxed">{topic.questionOrCardText}</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/15">
                    <span className="font-bold text-emerald-400 block mb-0.5">Correct Answer:</span>
                    <span className="text-zinc-300 font-medium">{topic.correctAnswer || "Refer to explanation."}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-rose-500/5 border border-rose-500/15">
                    <span className="font-bold text-rose-400 block mb-0.5">Your Recorded Answer:</span>
                    <span className="text-zinc-300 font-medium">{topic.userAnswer || "Incorrect option"}</span>
                  </div>
                </div>
              </div>
            )}

            {/* AI Explanation Breakdown */}
            {explanation && (
              <div className="space-y-3.5">
                <div className="flex items-center gap-1.5 text-purple-400 font-semibold uppercase tracking-wider text-[10px]">
                  <GraduationCap className="h-4 w-4 text-purple-400" /> AI Elite-Tutor Breakdown
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs leading-relaxed">
                  <div className="p-4 rounded-xl bg-purple-950/10 border border-purple-950/20 md:col-span-2 text-zinc-300">
                    <span className="font-bold text-purple-300 flex items-center gap-1.5 mb-1.5 text-xs">
                      <Lightbulb className="h-4 w-4 text-purple-400" /> Topic Summary
                    </span>
                    {explanation.easySummary}
                  </div>

                  <div className="p-4 rounded-xl bg-[#110E24] border border-purple-950/20 text-zinc-300">
                    <span className="font-bold text-purple-400 flex items-center gap-1.5 mb-1.5 text-xs">
                      <FileText className="h-4 w-4 text-purple-400" /> Exam Relevance
                    </span>
                    {explanation.importance}
                  </div>

                  <div className="p-4 rounded-xl bg-[#110E24] border border-purple-950/20 text-zinc-300">
                    <span className="font-bold text-purple-400 flex items-center gap-1.5 mb-1.5 text-xs">
                      <ThumbsUp className="h-4 w-4 text-emerald-400" /> Intuitive Analogy
                    </span>
                    {explanation.simpleExample}
                  </div>

                  <div className="p-4 rounded-xl bg-rose-950/5 border border-rose-950/20 text-zinc-300">
                    <span className="font-bold text-rose-400 flex items-center gap-1.5 mb-1.5 text-xs">
                      <AlertTriangle className="h-4 w-4 text-rose-400" /> Common Trap
                    </span>
                    {explanation.commonMistake}
                  </div>

                  <div className="p-4 rounded-xl bg-emerald-950/5 border border-emerald-950/20 text-zinc-300">
                    <span className="font-bold text-emerald-400 flex items-center gap-1.5 mb-1.5 text-xs">
                      <Zap className="h-4 w-4 text-amber-400" /> Quick Memory Trick
                    </span>
                    {explanation.quickMemoryTrick}
                  </div>
                </div>
              </div>
            )}

          </motion.div>
        )}
      </div>
    );
  }
}

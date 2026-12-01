import React, { useState, useEffect } from 'react';
import { Note, FlashcardSet, Flashcard, User } from '../../types';
import TeacherPendingState from './TeacherPendingState';
import { isInstituteStudentUser } from '../../utils/b2bUtils';
import { 
  Layers, 
  ChevronLeft, 
  ChevronRight, 
  RotateCw, 
  Sparkles, 
  Loader2, 
  Check, 
  Volume2, 
  Shuffle, 
  RotateCcw,
  AlertCircle,
  Tag,
  Star,
  Box,
  PackageCheck,
  Play,
  CheckCircle2,
  Award,
  BookOpen
} from 'lucide-react';
import { classifyError } from '../../utils/errorMapper';
import { EliteFlashcardIllustration } from '../illustrations/EliteIllustrations';
import { MathText } from '../../utils/mathRenderer';
import { useSiteConfig } from '../../context/SiteConfigContext';

interface FlashcardsWorkspaceProps {
  note: Note;
  user?: User;
  onAskAI?: (cardContext?: string) => void;
}

export default function FlashcardsWorkspace({
  note,
  user,
  onAskAI
}: FlashcardsWorkspaceProps) {
  const { cms } = useSiteConfig();
  const isInstituteStudent = isInstituteStudentUser(user, note);
  const [flashcardSet, setFlashcardSet] = useState<FlashcardSet | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  // Generation options
  const [cardCount, setCardCount] = useState<number>(25);
  const [mode, setMode] = useState<'Revision Mode' | 'Exam Mode' | 'Formula Mode' | 'Concept Mode'>('Revision Mode');

  // Study states
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [masteryMap, setMasteryMap] = useState<Record<number, 'Known' | "Don't Know">>({});
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Animation States
  const [isDealing, setIsDealing] = useState(false);
  const [isBoxClosed, setIsBoxClosed] = useState(false);
  const [isClosingBox, setIsClosingBox] = useState(false);
  const [isOpeningBox, setIsOpeningBox] = useState(false);
  const [ratingFeedback, setRatingFeedback] = useState<'Known' | "Don't Know" | null>(null);
  const [fetchError, setFetchError] = useState(false);

  // Guard against concurrent POST requests from rapid clicks
  const isGeneratingRef = React.useRef(false);

  // Check if a flashcard set exists for this note on mount / note switch
  const fetchExistingSet = React.useCallback(async () => {
    setFlashcardSet(null);
    setCurrentIndex(0);
    setIsFlipped(false);
    setMasteryMap({});
    setIsBoxClosed(false);
    setIsClosingBox(false);
    setIsOpeningBox(false);
    setRatingFeedback(null);
    setLoading(true);
    setError('');
    setFetchError(false);
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch(`/api/flashcards/get/${note.id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const found = data.set || data.flashcardSet;
        if (found) {
          setFlashcardSet(found);
          if (data.masteryMap && Object.keys(data.masteryMap).length > 0) {
            setMasteryMap(data.masteryMap);
          }
          setIsDealing(true);
          setTimeout(() => setIsDealing(false), 800);
        } else {
          setFlashcardSet(null);
        }
      } else if (res.status === 404) {
        // Confirmed no deck exists yet for this note
        setFlashcardSet(null);
      } else {
        // Network or server error
        setFetchError(true);
        setError('Unable to load saved flashcards. Please check your connection.');
      }
    } catch (e) {
      console.error("Could not fetch cached flashcards:", e);
      setFetchError(true);
      setError('Connection error while loading flashcards.');
    } finally {
      setLoading(false);
    }
  }, [note.id]);

  useEffect(() => {
    let isMounted = true;
    fetchExistingSet();
    return () => {
      isMounted = false;
    };
  }, [fetchExistingSet]);

  // Generate flashcards from note
  const handleGenerateNow = async (countOverride?: number) => {
    if (isInstituteStudent) {
      setError('Study flashcards must be assigned and published by your institute instructor.');
      return;
    }
    if (isGeneratingRef.current) return;
    isGeneratingRef.current = true;
    setGenerating(true);
    setError('');
    setFetchError(false);
    const count = countOverride || cardCount;
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/flashcards/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: note.id,
          title: note.title,
          noteText: note.notesText,
          cardCount: count,
          mode
        })
      });

      const data = await res.json();
      if (!res.ok) {
        const classified = classifyError(data || res.statusText, res.status);
        throw new Error(classified.error);
      }

      const newSet = data.flashcardSet || data.set;
      if (newSet) {
        setFlashcardSet(newSet);
        setCurrentIndex(0);
        setIsFlipped(false);
        setMasteryMap({});
        setIsBoxClosed(false);
        setIsDealing(true);
        setTimeout(() => setIsDealing(false), 800);
      }
    } catch (err: any) {
      console.error(err);
      const classified = classifyError(err);
      setError(classified.error);
    } finally {
      isGeneratingRef.current = false;
      setGenerating(false);
    }
  };

  const cards: any[] = React.useMemo(() => {
    if (!flashcardSet) return [];
    try {
      if (typeof flashcardSet.flashcardsJson === 'string') {
        const parsed = JSON.parse(flashcardSet.flashcardsJson);
        return Array.isArray(parsed) ? parsed : [];
      }
      if (Array.isArray((flashcardSet as any).flashcards)) return (flashcardSet as any).flashcards;
      if (Array.isArray((flashcardSet as any).flashcardsJson)) return (flashcardSet as any).flashcardsJson;
    } catch (e) {
      console.error("Parse cards failed:", e);
    }
    return [];
  }, [flashcardSet]);

  const currentCard = cards[currentIndex];

  const handleNext = () => {
    setIsFlipped(false);
    setCurrentIndex(prev => (prev < cards.length - 1 ? prev + 1 : 0));
  };

  const handlePrev = () => {
    setIsFlipped(false);
    setCurrentIndex(prev => (prev > 0 ? prev - 1 : cards.length - 1));
  };

  const triggerBoxCollection = () => {
    setIsClosingBox(true);
    setTimeout(() => {
      setIsClosingBox(false);
      setIsBoxClosed(true);
    }, 1200);
  };

  const handleReopenDeck = (resetMastery: boolean = false) => {
    setIsOpeningBox(true);
    setTimeout(() => {
      setIsOpeningBox(false);
      setIsBoxClosed(false);
      setCurrentIndex(0);
      setIsFlipped(false);
      if (resetMastery) {
        setMasteryMap({});
      }
      setIsDealing(true);
      setTimeout(() => setIsDealing(false), 800);
    }, 700);
  };

  const handleRate = async (rating: 'Known' | "Don't Know") => {
    setMasteryMap(prev => ({ ...prev, [currentIndex]: rating }));
    setRatingFeedback(rating);
    setTimeout(() => setRatingFeedback(null), 900);
    
    // Save to progress API
    try {
      const token = localStorage.getItem('token') || '';
      await fetch('/api/flashcards/progress', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          flashcardSetId: flashcardSet?.id || note.id,
          cardIndex: currentIndex,
          status: rating,
          difficultyMarked: rating
        })
      });
      window.dispatchEvent(new CustomEvent('weak_topics_updated'));
    } catch (e) {
      console.error("Progress save failed", e);
    }

    // If this is the last card in the deck, trigger the box collection sequence
    if (currentIndex === cards.length - 1) {
      setTimeout(() => {
        triggerBoxCollection();
      }, 500);
    } else {
      // Auto advance
      setTimeout(() => {
        handleNext();
      }, 250);
    }
  };

  const handleSpeak = (text: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.95;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-[#A69D8D] gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-[#7C4DEF]" />
        <p className="text-sm">Loading flashcards...</p>
      </div>
    );
  }

  // State 1: Generator Setup Screen
  if (!flashcardSet || cards.length === 0) {
    if (isInstituteStudent) {
      return (
        <TeacherPendingState
          featureName="Flashcard Deck"
          title="Flashcards Not Assigned"
          description="Your institute teacher has not generated study flashcards for this note yet. Please check back after class or contact your instructor."
          mascotSrc={cms.flashcardsMascotImageUrl || "/assets/aistudio/Screenshot_2026-10-24_at_10.00.15_PM_30b48528.png"}
          noteTitle={note.title}
        />
      );
    }
    return (
      <div className="w-full max-w-2xl mx-auto py-12 px-4 sm:px-6 text-center animate-fade-in space-y-8">
        
        {/* Mascot Flashcard Illustration or Live Shuffling Overlay during generation */}
        {generating ? (
          <div className="relative mx-auto my-6 py-8 flex flex-col items-center justify-center select-none">
            {/* 3D Card Shuffle Stage */}
            <div className="relative w-48 h-32 mb-6 perspective-1000 flex items-center justify-center">
              <div className="absolute w-40 h-28 bg-[#FFFFFF] border-2 border-[#7C4DEF]/40 rounded-2xl shadow-lg card-shuffle-1 flex flex-col justify-between p-3">
                <div className="w-12 h-2 rounded bg-[#7C4DEF]/20" />
                <div className="w-full h-2 rounded bg-[#F0EFEC]" />
                <div className="w-20 h-2 rounded bg-[#7C4DEF]/30 self-end" />
              </div>
              <div className="absolute w-40 h-28 bg-[#E9DFFF] border-2 border-[#7C4DEF] rounded-2xl shadow-xl card-shuffle-2 flex flex-col justify-between p-3">
                <div className="flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-[#7C4DEF]" />
                  <div className="w-10 h-2 rounded bg-[#7C4DEF]/40" />
                </div>
                <div className="w-3/4 h-2 rounded bg-[#7C4DEF]/20 mx-auto" />
                <div className="w-12 h-2 rounded bg-[#7C4DEF]/30" />
              </div>
              <div className="absolute w-40 h-28 bg-[#7C4DEF] border-2 border-[#6337D6] text-white rounded-2xl shadow-2xl card-shuffle-3 flex flex-col justify-between p-3">
                <div className="flex justify-between items-center">
                  <span className="text-[9px] font-black tracking-widest uppercase text-[#E9DFFF]">ELITE DECK</span>
                  <Layers className="h-3.5 w-3.5 text-white/80" />
                </div>
                <div className="text-center font-bold text-xs tracking-tight">Generating Cards...</div>
                <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
                  <div className="h-full bg-white animate-pulse" />
                </div>
              </div>
            </div>

            <div className="space-y-2 animate-pulse">
              <h3 className="text-xl font-black text-[#171613]">Shuffling & Compiling Deck...</h3>
              <p className="text-xs text-[#625F58] max-w-sm">
                AI is crafting {cardCount} high-yield flashcards in <span className="font-semibold text-[#7C4DEF]">{mode}</span>.
              </p>
            </div>
          </div>
        ) : (
          <div className="relative mx-auto mb-2 flex items-center justify-center animate-fade-in">
            {/* Round Glow Effect in #7C4DEF */}
            <div className="absolute inset-0 m-auto w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#7C4DEF]/35 blur-xl pointer-events-none" />
            
            <img src={cms.flashcardsMascotImageUrl || "/assets/aistudio/Screenshot_2026-10-24_at_10.00.15_PM_30b48528.png"}
              alt={`${cms.siteName || 'EliteLearnX'} Flashcards Mascot`}
              className="relative w-28 h-28 sm:w-32 sm:h-32 object-contain drop-shadow-[0_0_20px_rgba(124,77,239,0.7)] select-none"
            loading="lazy" decoding="async" />
          </div>
        )}

        {!generating && (
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#E9DFFF] text-[#7C4DEF] border border-[#7C4DEF]/30">
              <Layers className="h-4 w-4 text-[#7C4DEF]" />
              <span>Active Recall</span>
            </div>
            <h2 className="text-3xl font-extrabold text-[#171613] tracking-tight">
              Flashcard Study Deck
            </h2>
            <p className="text-sm text-[#625F58] max-w-md mx-auto">
              Master the core concepts of <span className="text-[#171613] font-semibold">{note.title}</span> with interactive spaced-repetition cards.
            </p>
          </div>
        )}

        <div className="p-6 sm:p-8 rounded-3xl bg-[#FFFFFF] border border-[#E5DACE] shadow-sm space-y-6 text-left">
          
          <div className="space-y-3">
            <label className="text-xs font-semibold text-[#625F58] uppercase tracking-wider block">
              Deck Size
            </label>
            <div className="grid grid-cols-3 gap-3">
              {[10, 25, 50].map(count => (
                <button
                  key={count}
                  type="button"
                  disabled={generating}
                  onClick={() => setCardCount(count)}
                  className={`py-3 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer text-center ${
                    cardCount === count
                      ? 'bg-[#7C4DEF] text-white shadow-[0_2px_8px_rgba(124,77,239,0.25)] border border-transparent'
                      : 'bg-[#F0EFEC] dark:bg-[#222222] text-[#625F58] dark:text-[#A8A29E] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#2c2c2c] border border-[#E5DACE] dark:border-[#333333] hover:border-[#7C4DEF]/50'
                  }`}
                >
                  {count} Cards
                  {count === 25 && (
                    <span className="block text-[10px] text-[#E9DFFF] font-normal mt-0.5">Recommended</span>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <label className="text-xs font-semibold text-[#625F58] dark:text-[#A8A29E] uppercase tracking-wider block">
              Study Focus Mode
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['Revision Mode', 'Exam Mode', 'Formula Mode', 'Concept Mode'] as const).map(m => (
                <button
                  key={m}
                  type="button"
                  disabled={generating}
                  onClick={() => setMode(m)}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer text-center ${
                    mode === m
                      ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#7C4DEF] shadow-xs'
                      : 'bg-[#F0EFEC] dark:bg-[#222222] text-[#625F58] dark:text-[#A8A29E] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#2c2c2c] border border-[#E5DACE] dark:border-[#333333] hover:border-[#7C4DEF]/50'
                  }`}
                >
                  {m.replace(' Mode', '')}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-[#FBE8E6] border border-[#FBE8E6] text-[#B42318] text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => handleGenerateNow()}
            disabled={generating}
            className="w-full py-3.5 rounded-2xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-sm transition-all shadow-[0_2px_8px_rgba(124,77,239,0.25)] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-[0.99]"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Creating Deck with AI...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 text-[#E9DFFF]" />
                <span>Generate Deck ({cardCount} Cards)</span>
              </>
            )}
          </button>
        </div>

        {/* Global Styles */}
        <style>{`
          @keyframes cardShuffle1 {
            0%, 100% { transform: translateX(0) rotate(0deg) scale(1); z-index: 10; }
            33% { transform: translateX(-60px) rotate(-12deg) scale(0.95); z-index: 10; }
            66% { transform: translateX(10px) rotate(4deg) scale(0.9); z-index: 1; }
          }
          @keyframes cardShuffle2 {
            0%, 100% { transform: translateX(0) rotate(0deg) scale(1); z-index: 5; }
            33% { transform: translateX(15px) rotate(3deg) scale(0.95); z-index: 1; }
            66% { transform: translateX(-60px) rotate(-10deg) scale(1.02); z-index: 10; }
          }
          @keyframes cardShuffle3 {
            0%, 100% { transform: translateX(0) rotate(0deg) scale(1); z-index: 20; }
            33% { transform: translateX(45px) rotate(10deg) scale(0.9); z-index: 1; }
            66% { transform: translateX(0) rotate(0deg) scale(0.95); z-index: 5; }
          }
          .card-shuffle-1 { animation: cardShuffle1 1.2s infinite ease-in-out; }
          .card-shuffle-2 { animation: cardShuffle2 1.2s infinite ease-in-out; }
          .card-shuffle-3 { animation: cardShuffle3 1.2s infinite ease-in-out; }
        `}</style>

      </div>
    );
  }

  // State 2: Closed Box State (All cards packed in EliteLearnX Box)
  const masteredCount = Object.values(masteryMap).filter(v => v === 'Known').length;
  const progressPercent = Math.round((masteredCount / cards.length) * 100);

  if (isBoxClosed) {
    return (
      <div className="w-full max-w-2xl mx-auto py-10 px-4 sm:px-6 text-center animate-fade-in space-y-8">
        
        {/* Closed EliteLearnX Card Box UI */}
        <div 
          onClick={() => handleReopenDeck(false)}
          className="relative mx-auto my-4 max-w-md p-8 rounded-3xl bg-gradient-to-b from-[#221A3A] via-[#1A142D] to-[#120E22] border-2 border-[#7C4DEF] shadow-[0_15px_35px_rgba(124,77,239,0.3)] cursor-pointer group hover:scale-[1.02] transition-all duration-300 select-none overflow-hidden"
        >
          {/* Ambient Glow */}
          <div className="absolute -top-24 -left-24 w-48 h-48 bg-[#7C4DEF]/30 rounded-full blur-2xl pointer-events-none group-hover:bg-[#7C4DEF]/40 transition-all" />
          <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-emerald-500/20 rounded-full blur-2xl pointer-events-none" />

          {/* Box 3D Lid Visual */}
          <div className="relative z-10 flex flex-col items-center gap-4">
            
            {/* Box Lid Icon & Sparkles */}
            <div className="relative flex items-center justify-center">
              <div className="w-24 h-24 rounded-2xl bg-[#7C4DEF] text-white flex items-center justify-center shadow-lg transform group-hover:-translate-y-2 group-hover:rotate-1 transition-transform duration-300 border border-white/20">
                <Box className="h-12 w-12 text-white drop-shadow" />
              </div>
              <div className="absolute -top-2 -right-2 bg-emerald-500 text-white rounded-full p-1.5 shadow-md border-2 border-[#120E22]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </div>

            {/* Deck Title & Info */}
            <div className="space-y-1.5 text-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-widest bg-[#7C4DEF]/30 text-[#E9DFFF] border border-[#7C4DEF]/50">
                <PackageCheck className="h-3 w-3 text-emerald-400" />
                Deck Stored in Box
              </span>
              <h3 className="text-2xl font-black text-white tracking-tight">
                {note.title}
              </h3>
              <p className="text-xs text-[#A69D8D]">
                {cards.length} Cards • {masteredCount} Mastered ({progressPercent}%)
              </p>
            </div>

            {/* Progress Badge Bar */}
            <div className="w-full max-w-xs h-2 bg-white/10 rounded-full overflow-hidden p-0.5 border border-white/10">
              <div 
                className="h-full bg-gradient-to-r from-[#7C4DEF] to-emerald-400 rounded-full transition-all duration-500" 
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            {/* Tap to Reopen Prompt */}
            <div className="pt-2 flex items-center gap-2 text-xs font-bold text-[#E9DFFF] group-hover:text-white transition-colors">
              <Play className="h-4 w-4 fill-[#7C4DEF] text-[#7C4DEF] group-hover:scale-110 transition-transform" />
              <span>Tap to reopen your cards</span>
            </div>

          </div>
        </div>

        {/* Action Controls below Box */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => handleReopenDeck(false)}
            className="w-full sm:w-auto flex-1 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-xs transition-all shadow-[0_2px_8px_rgba(124,77,239,0.25)] flex items-center justify-center gap-2 cursor-pointer"
          >
            <BookOpen className="h-4 w-4" />
            <span>Reopen & Review</span>
          </button>

          <button
            type="button"
            onClick={() => handleReopenDeck(true)}
            className="w-full sm:w-auto flex-1 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FFFFFF] hover:bg-[#F0EFEC] border border-[#E5DACE] text-[#171613] font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm"
          >
            <RotateCcw className="h-4 w-4 text-[#7C4DEF]" />
            <span>Practice Again</span>
          </button>
        </div>

        {/* CSS for Box opening transition */}
        <style>{`
          @keyframes dealIn {
            0% { opacity: 0; transform: translateY(-40px) scale(0.92) rotate(-3deg); }
            100% { opacity: 1; transform: translateY(0) scale(1) rotate(0deg); }
          }
          .animate-deal-in {
            animation: dealIn 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards;
          }
        `}</style>

      </div>
    );
  }

  // State 3: Active Flashcard Deck Player
  return (
    <div className="w-full max-w-2xl mx-auto py-6 sm:py-8 px-4 sm:px-6 text-left animate-fade-in space-y-6 relative">
      
      {/* Visual Non-blocking Rating Feedback Overlay */}
      {ratingFeedback && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none animate-bounce">
          <div className={`px-4 py-1.5 rounded-full text-xs font-black shadow-lg flex items-center gap-1.5 border ${
            ratingFeedback === 'Known' ? 'bg-[#DCEDE2] text-[#065F46] border-[#DCEDE2]' :
            'bg-[#FBE8E6] text-[#B42318] border-[#FBE8E6]'
          }`}>
            <Sparkles className="h-3.5 w-3.5" />
            <span>{ratingFeedback === 'Known' ? 'Marked Known!' : "Saved to Weak Points"}</span>
          </div>
        </div>
      )}

      {/* Box Closing Transition Effect Overlay */}
      {isClosingBox && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#120E22]/80 backdrop-blur-sm rounded-3xl animate-fade-in">
          <div className="w-20 h-20 rounded-2xl bg-[#7C4DEF] text-white flex items-center justify-center shadow-2xl animate-bounce">
            <Box className="h-10 w-10 text-white" />
          </div>
          <p className="mt-4 text-sm font-black text-white">Packing Deck into Box...</p>
        </div>
      )}

      {/* Box Opening Transition Effect Overlay */}
      {isOpeningBox && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#120E22]/60 backdrop-blur-xs rounded-3xl animate-fade-in">
          <div className="w-16 h-16 rounded-2xl bg-[#7C4DEF] text-white flex items-center justify-center shadow-2xl animate-pulse">
            <Sparkles className="h-8 w-8 text-[#E9DFFF]" />
          </div>
          <p className="mt-3 text-xs font-bold text-white">Dealing Cards...</p>
        </div>
      )}

      {/* Flashcard Header Bar */}
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E5DACE]">
        <div className="flex items-center gap-3">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#171613]">
            Flashcards
          </span>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E9DFFF] text-[#7C4DEF] border border-[#7C4DEF]/30">
            Card {currentIndex + 1} of {cards.length}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-[#625F58] font-mono">
            <span className="text-[#065F46] font-bold">{masteredCount}</span> / {cards.length} Known ({progressPercent}%)
          </div>

          <button
            type="button"
            onClick={triggerBoxCollection}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F0EFEC] hover:bg-[#E5DACE] text-[#171613] text-[11px] font-bold transition-colors cursor-pointer border border-[#E5DACE]"
            title="Pack cards into box"
          >
            <Box className="h-3.5 w-3.5 text-[#7C4DEF]" />
            <span>Store Deck</span>
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-1.5 rounded-full bg-[#F0EFEC] border border-[#E5DACE] overflow-hidden">
        <div 
          className="h-full bg-gradient-to-r from-[#7C4DEF] to-emerald-500 transition-all duration-300"
          style={{ width: `${((currentIndex + 1) / cards.length) * 100}%` }}
        />
      </div>

      {/* 3D Flip Card Container */}
      <div 
        onClick={() => setIsFlipped(!isFlipped)}
        style={{ perspective: 1000, WebkitPerspective: 1000 }}
        className={`w-full min-h-[340px] sm:min-h-[380px] cursor-pointer group prospective-outer rounded-3xl select-none ${isDealing ? 'animate-deal-in' : ''}`}
      >
        <div 
          style={{
            transformStyle: 'preserve-3d',
            WebkitTransformStyle: 'preserve-3d',
            transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
            WebkitTransform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)'
          }}
          className={`inner-flipper relative w-full h-full min-h-[340px] sm:min-h-[380px] transition-transform duration-500 ease-out transform-style-3d ${isFlipped ? 'rotated-back' : ''}`}
        >
          
          {/* FRONT FACE */}
          <div 
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(0deg)'
            }}
            className="front-card-face absolute inset-0 w-full h-full bg-[#FFFFFF] border border-[#E5DACE] hover:border-[#7C4DEF]/50 rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-sm backface-hidden"
          >
            {/* Top Card Meta */}
            <div className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-[#F0EFEC] text-[#625F58] font-medium text-[10px] border border-[#E5DACE] uppercase">
                  Question / Concept
                </span>
                {currentCard?.difficulty && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 text-[10px] border border-amber-500/20">
                    {currentCard.difficulty}
                  </span>
                )}
                {currentCard?.topic && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-[#625F58]">
                    <Tag className="h-3 w-3" />
                    {currentCard.topic}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={(e) => {
                    const c = currentCard as any;
                    handleSpeak(c?.front || c?.question || '', e);
                  }}
                  className="p-1.5 rounded-lg text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] transition-colors cursor-pointer"
                  title="Pronounce question"
                >
                  <Volume2 className={`h-4 w-4 ${isSpeaking ? 'text-[#7C4DEF] animate-pulse' : ''}`} />
                </button>
                <span className="text-[11px] text-[#625F58] flex items-center gap-1">
                  <RotateCw className="h-3 w-3" /> Flip
                </span>
              </div>
            </div>

            {/* Front Card Center Content */}
            <div className="my-auto py-6 text-center">
              <div className="space-y-3">
                <h3 className="text-xl sm:text-2xl font-bold text-[#171613] tracking-tight leading-snug">
                  <MathText text={(currentCard as any)?.front || (currentCard as any)?.question || (currentCard as any)?.title} />
                </h3>
                <p className="text-xs text-[#8A867D]">
                  Click card or press flip to reveal answer
                </p>
              </div>
            </div>

            {/* Front Card Bottom */}
            <div className="pt-4 border-t border-[#E5DACE] flex items-center justify-between text-xs text-[#625F58]">
              <span>Card {currentIndex + 1} of {cards.length}</span>
              {onAskAI && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const c = currentCard as any;
                    onAskAI(`Explain this flashcard concept in detail: "${c?.front || c?.question}"`);
                  }}
                  className="text-xs text-[#7C4DEF] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Ask AI</span>
                </button>
              )}
            </div>
          </div>

          {/* BACK FACE */}
          <div 
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(180deg)',
              WebkitTransform: 'rotateY(180deg)'
            }}
            className="back-card-face rotated-back-face absolute inset-0 w-full h-full bg-[#FFFFFF] border border-[#7C4DEF]/50 rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-sm backface-hidden"
          >
            {/* Top Card Meta */}
            <div className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-[#E9DFFF] text-[#7C4DEF] font-medium text-[10px] border border-[#7C4DEF]/30 uppercase">
                  Explanation / Answer
                </span>
                {masteryMap[currentIndex] && (
                  <span className={`px-2 py-0.5 rounded-md text-[10px] border font-bold ${
                    masteryMap[currentIndex] === 'Known' ? 'bg-[#DCEDE2] text-[#065F46] border-[#DCEDE2]' :
                    'bg-[#FBE8E6] text-[#B42318] border-[#FBE8E6]'
                  }`}>
                    Marked: {masteryMap[currentIndex]}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={(e) => {
                    const c = currentCard as any;
                    handleSpeak(c?.back || c?.answer || c?.explanation || '', e);
                  }}
                  className="p-1.5 rounded-lg text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] transition-colors cursor-pointer"
                  title="Pronounce answer"
                >
                  <Volume2 className={`h-4 w-4 ${isSpeaking ? 'text-[#7C4DEF] animate-pulse' : ''}`} />
                </button>
                <span className="text-[11px] text-[#625F58] flex items-center gap-1">
                  <RotateCw className="h-3 w-3" /> Flip back
                </span>
              </div>
            </div>

            {/* Back Card Center Content */}
            <div className="my-auto py-6 text-center">
              <div className="space-y-4 text-left sm:text-center">
                <div className="text-base sm:text-lg text-[#171613] font-medium leading-relaxed">
                  <MathText text={(currentCard as any)?.back || (currentCard as any)?.answer || (currentCard as any)?.explanation} />
                </div>
                {(currentCard as any)?.formula && (
                  <div className="p-3 rounded-xl bg-[#F0EFEC] border border-[#E5DACE] font-mono text-[#7C4DEF] text-sm inline-block">
                    <MathText text={(currentCard as any).formula} />
                  </div>
                )}
              </div>
            </div>

            {/* Back Card Bottom Rating Controls */}
            <div className="pt-4 border-t border-[#E5DACE] flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
              <div className="w-full flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => handleRate("Don't Know")}
                  className="min-h-[44px] flex-1 py-2.5 px-4 rounded-xl bg-[#FBE8E6] hover:bg-[#FBE8E6]/80 active:scale-95 text-[#B42318] border border-[#FBE8E6] text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>Don't Know</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRate('Known')}
                  className="min-h-[44px] flex-1 py-2.5 px-4 rounded-xl bg-[#DCEDE2] hover:bg-[#DCEDE2]/80 active:scale-95 text-[#065F46] border border-[#DCEDE2] text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>Known</span>
                </button>
              </div>
            </div>
          </div>

        </div>

        <style>{`
          .prospective-outer {
            perspective: 1000px;
          }
          .transform-style-3d {
            transform-style: preserve-3d;
          }
          .inner-flipper {
            transform: rotateY(0deg);
            transition: transform 0.5s cubic-bezier(0.4, 0, 0.2, 1);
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
          @keyframes dealIn {
            0% { opacity: 0; transform: translateY(-30px) scale(0.93) rotate(-2deg); }
            100% { opacity: 1; transform: translateY(0) scale(1) rotate(0deg); }
          }
          .animate-deal-in {
            animation: dealIn 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards;
          }
        `}</style>
      </div>

      {/* Navigation Footer Controls */}
      <div className="flex items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={handlePrev}
          className="min-h-[44px] flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E5DACE] text-xs font-semibold text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] transition-colors cursor-pointer shadow-sm"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Previous</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCurrentIndex(0);
              setIsFlipped(false);
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#FFFFFF] border border-[#E5DACE] text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] transition-colors cursor-pointer text-xs shadow-sm"
            title="Restart deck"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          
          <button
            type="button"
            onClick={() => handleGenerateNow(cardCount)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#FFFFFF] border border-[#E5DACE] text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] transition-colors cursor-pointer text-xs shadow-sm"
            title="Regenerate Deck"
          >
            <RotateCw className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleNext}
          className="min-h-[44px] flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#7C4DEF] text-white hover:bg-[#6337D6] text-xs font-bold transition-all shadow-[0_2px_8px_rgba(124,77,239,0.25)] cursor-pointer"
        >
          <span>Next Card</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

    </div>
  );
}

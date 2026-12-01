import React, { useState, useEffect } from 'react';
import { Layers, Loader2, ArrowRight, Trash2, RotateCcw, ChevronLeft, ChevronRight, HelpCircle, Check, Sparkles, RefreshCw, Tag, AlertCircle, Star, Zap, Brain, Lightbulb, AlertTriangle, Clock } from 'lucide-react';
import { FlashcardSet, Flashcard } from '../types';
import SourceSelector from './SourceSelector';
import { ExtractedSourceData } from '../utils/sourceExtractor';
import StudyChatPanel from './StudyChatPanel';
import { MathText } from '../utils/mathRenderer';

export default function MyFlashcardsSubView() {
  const [sets, setSets] = useState<FlashcardSet[]>([]);
  const [loadingSets, setLoadingSets] = useState(true);
  const [setsError, setSetsError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Flows: list, create, study
  const [currentView, setCurrentView] = useState<'list' | 'create' | 'study'>('list');
  const [activeSet, setActiveSet] = useState<FlashcardSet | null>(null);

  // Standalone Generator States (Flow B)
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [sourceData, setSourceData] = useState<ExtractedSourceData | null>(null);
  const [language, setLanguage] = useState<'English' | 'Hindi' | 'Hinglish' | 'Custom'>('English');
  const [customLanguageText, setCustomLanguageText] = useState('');
  const [cardCount, setCardCount] = useState<'25' | '50' | '100'>('25');
  const [mode, setMode] = useState<'Revision Mode' | 'Exam Mode' | 'Formula Mode' | 'Concept Mode'>('Revision Mode');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');

  // Study states
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [filteredCards, setFilteredCards] = useState<Flashcard[]>([]);
  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [progressMap, setProgressMap] = useState<Record<number, 'Known' | "Don't Know">>({});
  
  // Study Filters
  const [topicFilter, setTopicFilter] = useState('All');
  const [difficultyFilter, setDifficultyFilter] = useState('All');

  // Load all flashcard sets
  const loadSets = async () => {
    setLoadingSets(true);
    setSetsError('');
    try {
      const res = await fetch('/api/flashcards/my-sets', {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        setSets(data.flashcardSets || []);
        console.log("MY_FLASHCARDS_LOADED");
      } else {
        setSetsError('Failed to load flashcard sets.');
      }
    } catch (err) {
      setSetsError('Failed to fetch flashcards from server.');
    } finally {
      setLoadingSets(false);
    }
  };

  useEffect(() => {
    loadSets();
  }, []);

  useEffect(() => {
    const pendingFcId = localStorage.getItem('pending_view_fc_id');
    if (pendingFcId) {
      localStorage.removeItem('pending_view_fc_id');
      const fetchSingleSet = async () => {
        try {
          const res = await fetch(`/api/flashcards/get/${pendingFcId}`, {
            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
          });
          if (res.ok) {
            const data = await res.json();
            if (data.set) {
              startStudy(data.set);
            }
          }
        } catch (err) {
          console.error("Failed to load pending flashcards set", err);
        }
      };
      fetchSingleSet();
    }
  }, []);

  // Fetch progress when we start studying a set
  const loadProgress = async (setId: string) => {
    try {
      const res = await fetch(`/api/flashcards/progress/${setId}`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        const map: Record<number, 'Known' | "Don't Know"> = {};
        if (Array.isArray(data.progress)) {
          data.progress.forEach((p: any) => {
            const raw = p.difficultyMarked || p.status;
            if (raw === 'Known' || raw === 'Easy' || raw === 'Medium') {
              map[p.cardIndex] = 'Known';
            } else {
              map[p.cardIndex] = "Don't Know";
            }
          });
        }
        setProgressMap(map);
      }
    } catch (err) {
      console.error('Failed to load card progress:', err);
    }
  };

  const handleCreateStandalone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceData) {
      setGenError('Please select a study source and provide valid inputs first.');
      return;
    }

    setGenerating(true);
    setGenError('');
    try {
      const res = await fetch('/api/flashcards/generate-standalone', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          youtubeUrl: sourceData.youtubeUrl || (sourceData.sourceType === 'youtube' ? youtubeUrl : 'text-source'),
          language,
          customLanguageText,
          cardCount,
          mode,
          extractedText: sourceData.extractedText || undefined,
          videoTitle: sourceData.title
        })
      });

      if (res.ok) {
        const data = await res.json();
        const newSet = data.flashcardSet;
        setSets(prev => [newSet, ...prev]);
        setYoutubeUrl('');
        setSourceData(null);
        if (data.creditsRemaining !== undefined) {
          window.dispatchEvent(new CustomEvent('sync-credits', { detail: data.creditsRemaining }));
        }
        // Immediately load study
        startStudy(newSet);
      } else {
        const data = await res.json();
        setGenError(data.error === "OUT_OF_CREDITS" ? data.message : (data.error || 'Failed to extract transcript or generate flashcards.'));
      }
    } catch (err) {
      setGenError('Transcript could not be extracted for this video.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteSet = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }

    try {
      const res = await fetch(`/api/flashcards/set/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (res.ok) {
        setSets(prev => prev.filter(s => s.id !== id));
        if (activeSet?.id === id) {
          setCurrentView('list');
          setActiveSet(null);
        }
        setConfirmDeleteId(null);
      }
    } catch (err) {
      console.error('Failed to delete set:', err);
    }
  };

  const startStudy = async (set: FlashcardSet) => {
    try {
      const parsedCards = JSON.parse(set.flashcardsJson);
      setCards(parsedCards);
      setFilteredCards(parsedCards);
      setActiveSet(set);
      setCurrentCardIndex(0);
      setIsFlipped(false);
      setTopicFilter('All');
      setDifficultyFilter('All');
      setProgressMap({});
      setCurrentView('study');
      loadProgress(set.id);
    } catch (e) {
      alert('Corrupt flashcards data saved.');
    }
  };

  const markDifficulty = async (difficulty: 'Known' | "Don't Know") => {
    if (!activeSet || filteredCards.length === 0) return;
    
    const trueIndex = cards.indexOf(filteredCards[currentCardIndex]);
    if (trueIndex === -1) return;

    // optimistic update local state
    setProgressMap(prev => ({ ...prev, [trueIndex]: difficulty }));

    try {
      await fetch('/api/flashcards/progress', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          flashcardSetId: activeSet.id,
          cardIndex: trueIndex,
          status: difficulty,
          difficultyMarked: difficulty
        })
      });
      window.dispatchEvent(new CustomEvent('weak_topics_updated'));
      console.log("FLASHCARD_PROGRESS_SAVED");
    } catch (err) {
      console.error('Failed to report progress:', err);
    }

    // Auto flip back and progress to next card after short delay
    setTimeout(() => {
      if (currentCardIndex < filteredCards.length - 1) {
        setIsFlipped(false);
        setCurrentCardIndex(prev => prev + 1);
      } else {
        alert("Completed this study deck review session! Great job!");
      }
    }, 250);
  };

  // Run filters
  useEffect(() => {
    if (!activeSet) return;
    let computed = [...cards];

    if (topicFilter !== 'All') {
      computed = computed.filter(c => c.topic === topicFilter);
    }
    if (difficultyFilter !== 'All') {
      computed = computed.filter(c => c.difficulty === difficultyFilter);
    }

    setFilteredCards(computed);
    setCurrentCardIndex(0);
    setIsFlipped(false);
  }, [topicFilter, difficultyFilter, cards, activeSet]);

  const uniqueTopics = activeSet ? Array.from(new Set(cards.map(c => c.topic).filter(Boolean))) : [];

  return (
    <div className="space-y-6 animate-fade-in" id="ai-flashcards-page">
      {/* Upper Navigation Action Tab */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
            <Layers className="h-8 w-8 text-purple-400" />
            AI Flashcards & Active Recall
          </h2>
          <p className="text-zinc-400 text-sm mt-1">
            Supercharge your retention with automated exam-focused cards containing definitions, formulas, and common mistakes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {currentView !== 'list' && (
            <button
              onClick={() => {
                setCurrentView('list');
                setActiveSet(null);
                loadSets();
              }}
              className="rounded-lg border border-zinc-800 hover:bg-zinc-900 bg-[#121214] px-4 py-2.5 text-xs font-bold text-zinc-300 transition-all cursor-pointer"
            >
              ← Back to Gallery
            </button>
          )}

          {currentView === 'list' && (
            <button 
              onClick={() => setCurrentView('create')}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 px-4 py-2.5 text-xs font-bold text-white transition-all shadow-lg shadow-purple-900/20 cursor-pointer"
            >
              <Sparkles className="h-4 w-4 text-amber-300" />
              Generate via YouTube Link
            </button>
          )}

          <button 
            onClick={loadSets}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-900 bg-[#121214] px-3.5 py-2.5 text-xs font-bold text-zinc-300 transition-all cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${loadingSets && currentView === 'list' ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* VIEW A: CREATE STANDALONE FLASHCARDS (FLOW B) */}
      {currentView === 'create' && (
        <div className="rounded-3xl border border-purple-500/20 bg-gradient-to-br from-[#1b1437]/50 to-[#121214] p-6 space-y-6 relative overflow-hidden">
          <div className="absolute top-0 right-0 h-40 w-40 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />
          
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-purple-300 flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-400" /> Create Flashcard Set
            </h3>
            <p className="text-xs text-zinc-400">
              Provide your study material source. We will fetch or extract content and produce rigorous study cards.
            </p>
          </div>

          <form onSubmit={handleCreateStandalone} className="space-y-5">
            <div className="space-y-2">
              <SourceSelector 
                token={localStorage.getItem('token') || ''}
                onChange={(data) => {
                  setSourceData(data);
                  if (data && data.sourceType === 'youtube' && data.youtubeUrl) {
                    setYoutubeUrl(data.youtubeUrl);
                  }
                }}
                initialData={sourceData}
                onError={(err) => setGenError(err || '')}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Language Selection */}
              <div className="space-y-2">
                <label className="text-xs text-zinc-400 font-mono tracking-wider">STEP 2: TARGET LANGUAGE</label>
                <div className="grid grid-cols-2 gap-1 bg-[#1a1a20] p-1.5 rounded-xl border border-zinc-800">
                  {(['English', 'Hindi', 'Hinglish', 'Custom'] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setLanguage(lang)}
                      className={`text-center py-2 text-xs font-bold rounded-lg transition-all ${language === lang ? 'bg-purple-600 text-white' : 'text-zinc-400 hover:text-white'}`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
                {language === 'Custom' && (
                  <input
                    type="text"
                    required
                    placeholder="Specify target language..."
                    value={customLanguageText}
                    onChange={(e) => setCustomLanguageText(e.target.value)}
                    className="w-full bg-[#1c1c22] text-white border border-zinc-800 focus:border-purple-500/50 rounded-xl px-3.5 py-2 text-xs focus:outline-none mt-2 transition-colors"
                  />
                )}
              </div>

              {/* Card Count Selection */}
              <div className="space-y-2">
                <label className="text-xs text-zinc-400 font-mono tracking-wider">STEP 3: QUANTITY</label>
                <div className="grid grid-cols-3 gap-1 bg-[#1a1a20] p-1.5 rounded-xl border border-zinc-800">
                  {([
                    { label: 'Quick (25)', value: '25' },
                    { label: 'Std (50)', value: '50' },
                    { label: 'Max (100)', value: '100' }
                  ] as const).map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setCardCount(item.value)}
                      className={`text-center py-2 text-[11px] font-bold rounded-lg transition-all ${cardCount === item.value ? 'bg-purple-600 text-white' : 'text-zinc-400 hover:text-white'}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1 text-[11px] text-purple-300/90 font-medium pt-0.5">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1" />
                  Exam Mix: 20% Easy • 40% Medium • 40% Hard
                </div>
              </div>

              {/* Mode selection */}
              <div className="space-y-2">
                <label className="text-xs text-zinc-400 font-mono tracking-wider">STEP 4: MODE</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as any)}
                  className="w-full bg-[#1c1c22] text-white border border-zinc-800 focus:border-purple-500/50 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none cursor-pointer"
                >
                  <option value="Revision Mode">Revision Mode</option>
                  <option value="Exam Mode">Exam Mode (Rigorous)</option>
                  <option value="Formula Mode">Formula Mode (Math & logic)</option>
                  <option value="Concept Mode">Concept Mode (Definitions & depth)</option>
                </select>
              </div>
            </div>

            {genError && (
              <div className="text-xs text-rose-400 font-medium bg-rose-500/10 rounded-xl border border-rose-500/20 p-3 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{genError}</span>
              </div>
            )}

            <div className="flex justify-end gap-3 border-t border-white/5 pt-4">
              <button 
                type="button"
                onClick={() => setCurrentView('list')}
                className="px-4 py-2 text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
                disabled={generating}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={generating}
                className="flex items-center gap-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 px-6 py-3 text-xs font-extrabold text-white shadow-lg transition-all cursor-pointer"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Fetching Subtitles & Structuring Cards...
                  </>
                ) : (
                  <>
                    Generate Active Recall Set <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VIEW B: GALLERIES OF SETS */}
      {currentView === 'list' && (
        <>
          {loadingSets ? (
            <div className="p-20 text-center space-y-3">
              <div className="flex justify-center">
                <Loader2 className="h-9 w-9 text-purple-400 animate-spin" />
              </div>
              <p className="text-xs text-zinc-500 font-mono uppercase tracking-widest">Retrieving Flashcard Repositories...</p>
            </div>
          ) : setsError ? (
            <div className="p-8 text-center rounded-2xl bg-rose-500/10 border border-rose-500/20 max-w-md mx-auto space-y-2">
              <p className="text-xs font-semibold text-rose-300">{setsError}</p>
            </div>
          ) : (sets.length === 0) ? (
            <div className="rounded-3xl border border-white/5 bg-[#141416] p-10 text-center max-w-lg mx-auto space-y-5">
              <div className="h-12 w-12 rounded-2xl bg-purple-500/10 border border-purple-400/20 flex items-center justify-center mx-auto text-purple-400">
                <Layers className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h4 className="text-base font-bold text-zinc-200">
                  No Flashcard Sets Generated Yet!
                </h4>
                <p className="text-xs text-zinc-500 leading-relaxed max-w-sm mx-auto">
                  Click the 'Generate via YouTube Link' button, or select 'Generate Flashcards' inside any of your generated lecture notes!
                </p>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {sets
                .map((set) => (
                  <div 
                    key={set.id}
                    onClick={() => startStudy(set)}
                    className="rounded-2xl border border-white/5 bg-[#141416] p-5 space-y-4 hover:border-purple-500/30 transition-all duration-300 cursor-pointer flex flex-col justify-between group"
                  >
                    <div className="space-y-3">
                      <div className="flex justify-between items-start gap-2">
                        <span className="text-[10px] bg-purple-500/10 border border-purple-500/20 px-2.5 py-0.5 rounded text-purple-300 font-extrabold uppercase tracking-widest">
                          {set.mode}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] text-zinc-500 font-mono">
                            {new Date(set.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                    <div>
                      <h4 className="text-xs font-extrabold text-zinc-200 group-hover:text-purple-300 transition-colors line-clamp-2 leading-relaxed">
                        {set.title}
                      </h4>
                      <p className="text-[10px] text-zinc-500 font-mono mt-1 leading-snug line-clamp-1">
                        Source: {set.videoTitle || 'Notebook Sync'}
                      </p>
                      
                      <div className="flex flex-wrap items-center gap-1.5 mt-3">
                        <span className="text-[10px] text-zinc-400 bg-zinc-800/50 px-2 py-0.5 rounded font-medium">
                          {set.cardCount} Cards
                        </span>
                        <span className="text-[10px] text-zinc-400 bg-zinc-800/50 px-2 py-0.5 rounded font-medium">
                          {set.language}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-white/5 pt-3.5 flex justify-between items-center text-[10px] font-mono text-zinc-500">
                    <span className="flex items-center gap-1 text-purple-400 font-extrabold uppercase tracking-widest group-hover:underline">
                      Initialize Study session →
                    </span>
                    <button
                      onClick={(e) => handleDeleteSet(set.id, e)}
                      className={`p-1.5 rounded transition-all cursor-pointer flex items-center justify-center ${
                        confirmDeleteId === set.id 
                          ? 'bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-[10px] px-2.5 py-1 uppercase font-mono border border-rose-500/20' 
                          : 'hover:bg-rose-500/10 hover:text-rose-400 text-zinc-500'
                      }`}
                      title={confirmDeleteId === set.id ? "Click again to confirm delete" : "Delete Flashcard Set"}
                    >
                      {confirmDeleteId === set.id ? (
                        <span>Sure?</span>
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* VIEW C: PREMIUM STUDY INTERACTIVE PORTAL */}
      {currentView === 'study' && activeSet && (() => {
        const cardsText = cards.map((c, idx) => `Card ${idx + 1}:\nFront: ${c.front}\nBack: ${c.back}\nTopic: ${c.topic || 'General'}\nImportance: ${c.importance || 'Medium'}`).join('\n\n');
        const flashcardContextText = `
Flashcard Set Title: ${activeSet.title}
Mode: ${activeSet.mode}
Language: ${activeSet.language || 'English'}
Total Cards: ${cards.length}
Cards List:
${cardsText}
`;

        return (
          <div className="flex flex-col lg:flex-row gap-6 animate-fade-in w-full">
            <div className="flex-1 space-y-6 min-w-0">
          {/* Deck Metadata & Workspace Filters */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-[#111113] p-4 rounded-2xl border border-white/5">
            <div>
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20 font-bold">
                Level: {activeSet.mode}
              </span>
              <h3 className="text-base font-extrabold text-white mt-1">{activeSet.title}</h3>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
              {/* Optional topic filters */}
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-zinc-500 font-mono uppercase">Topic:</span>
                <select
                  value={topicFilter}
                  onChange={(e) => setTopicFilter(e.target.value)}
                  className="bg-[#1a1a1f] text-zinc-300 border border-zinc-800 rounded-lg px-2 py-1 text-[11px] focus:outline-none cursor-pointer"
                >
                  <option value="All">All Topics ({cards.length})</option>
                  {uniqueTopics.map((top) => (
                    <option key={top} value={top}>{top}</option>
                  ))}
                </select>
              </div>

              {/* Difficulty filter */}
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-zinc-500 font-mono uppercase">Diff:</span>
                <select
                  value={difficultyFilter}
                  onChange={(e) => setDifficultyFilter(e.target.value)}
                  className="bg-[#1a1a1f] text-zinc-300 border border-zinc-800 rounded-lg px-2 py-1 text-[11px] focus:outline-none cursor-pointer"
                >
                  <option value="All">All ({cards.length})</option>
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>
            </div>
          </div>

          {filteredCards.length === 0 ? (
            <div className="rounded-3xl border border-white/5 bg-[#151517] p-12 text-center max-w-sm mx-auto space-y-4">
              <AlertCircle className="h-8 w-8 text-indigo-400 mx-auto" />
              <h4 className="text-sm font-bold text-zinc-300">No cards match these filters.</h4>
              <button 
                onClick={() => { setTopicFilter('All'); setDifficultyFilter('All'); }}
                className="text-xs text-purple-400 font-semibold hover:underline"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto space-y-5">
              {/* Card counter */}
              <div className="flex justify-between items-center text-xs text-zinc-400 font-mono px-1">
                <span>
                  CARD {currentCardIndex + 1} / {filteredCards.length}
                </span>
                <div className="flex items-center gap-1.5">
                  {progressMap[cards.indexOf(filteredCards[currentCardIndex])] && (
                    <span className={`text-[10px] px-2 py-0.5 rounded font-extrabold uppercase border ${
                      progressMap[cards.indexOf(filteredCards[currentCardIndex])] === 'Known' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                      'bg-rose-500/10 text-rose-400 border-rose-500/20'
                    }`}>
                      Marked: {progressMap[cards.indexOf(filteredCards[currentCardIndex])]}
                    </span>
                  )}
                </div>
              </div>

              {/* Flashcard Component with 3D Flip */}
              <div 
                onClick={() => setIsFlipped(!isFlipped)}
                className="w-full min-h-[320px] cursor-pointer group prospective-outer rounded-3xl"
              >
                <div className={`inner-flipper relative w-full h-full min-h-[320px] transition-all duration-500 transform-style-3d ${isFlipped ? 'rotated-back' : ''}`}>
                  {/* Front card side */}
                  <div className="front-card-face absolute inset-0 w-full h-full bg-[#1c1c22] rounded-3xl border border-white/10 p-7 flex flex-col justify-between align-middle shadow-2xl backface-hidden overflow-y-auto">
                    <div className="space-y-4 text-left">
                      <div className="flex justify-between items-start gap-2 border-b border-white/5 pb-3 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 rounded text-purple-400 font-extrabold font-mono tracking-wider flex items-center gap-1">
                            <Tag className="h-3 w-3" /> {filteredCards[currentCardIndex].topic || 'Topic'}
                          </span>
                          {filteredCards[currentCardIndex].archetype && (
                            <span className="text-[9px] px-2 py-0.5 rounded font-bold border bg-indigo-500/10 text-indigo-300 border-indigo-500/30 flex items-center gap-1">
                              <Zap className="h-2.5 w-2.5 text-indigo-400" />
                              <span>{filteredCards[currentCardIndex].archetype}</span>
                            </span>
                          )}
                        </div>
                        
                        <div className="flex gap-1.5 items-center">
                          {filteredCards[currentCardIndex].difficulty && (
                            <span className={`text-[9px] px-2 py-0.5 rounded font-bold uppercase border ${
                              filteredCards[currentCardIndex].difficulty === 'Easy' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' :
                              filteredCards[currentCardIndex].difficulty === 'Hard' ? 'bg-rose-500/10 text-rose-400 border-rose-500/30' :
                              'bg-amber-500/10 text-amber-400 border-amber-500/30'
                            }`}>
                              {filteredCards[currentCardIndex].difficulty}
                            </span>
                          )}
                          <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${
                            filteredCards[currentCardIndex].importance === 'High' ? 'bg-rose-500/15 text-rose-400' :
                            filteredCards[currentCardIndex].importance === 'Medium' ? 'bg-amber-500/15 text-amber-400' :
                            'bg-zinc-800 text-zinc-400'
                          }`}>
                            {filteredCards[currentCardIndex].importance} Importance
                          </span>
                        </div>
                      </div>

                      <div className="py-6 flex items-center justify-center min-h-[140px]">
                        <div className="text-lg font-bold text-white text-center leading-relaxed">
                          <MathText text={filteredCards[currentCardIndex].front} />
                        </div>
                      </div>
                    </div>

                    <div className="text-center text-[10px] text-zinc-400 font-mono uppercase tracking-widest border-t border-white/5 pt-3 flex items-center justify-center gap-1">
                      <Lightbulb className="h-3 w-3 text-amber-400" />
                      <span>Click anywhere on the card or click "Show Answer" to reveal</span>
                    </div>
                  </div>

                  {/* Back card side */}
                  <div className="back-card-face absolute inset-0 w-full h-full bg-[#16161b] rounded-3xl border border-indigo-500/30 p-7 flex flex-col justify-between align-middle shadow-2xl backface-hidden rotated-back-face overflow-y-auto">
                    <div className="space-y-3 text-left">
                      <div className="flex justify-between items-center border-b border-white/5 pb-2.5">
                        <span className="text-[10px] text-zinc-400 font-mono font-bold tracking-wider">ANSWER & COGNITIVE BREAKDOWN</span>
                        {filteredCards[currentCardIndex].timestamp && (
                          <span className="text-[10px] text-purple-400 font-mono flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            <span>{filteredCards[currentCardIndex].timestamp}</span>
                          </span>
                        )}
                      </div>

                      {/* Core direct answer */}
                      <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 text-sm text-white font-medium leading-relaxed">
                        <MathText text={filteredCards[currentCardIndex].back} />
                      </div>

                      {/* Mechanism / Derivation */}
                      {filteredCards[currentCardIndex].mechanism && (
                        <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-indigo-200 leading-relaxed">
                          <span className="font-bold text-indigo-300 flex items-center gap-1 mb-0.5 text-[11px]">
                            <Brain className="h-3 w-3 text-indigo-400" />
                            <span>Conceptual Mechanism:</span>
                          </span>
                          {filteredCards[currentCardIndex].mechanism}
                        </div>
                      )}

                      {/* Common Trap */}
                      {filteredCards[currentCardIndex].trapToAvoid && (
                        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200 leading-relaxed">
                          <span className="font-bold text-amber-300 flex items-center gap-1 mb-0.5 text-[11px]">
                            <AlertTriangle className="h-3 w-3 text-amber-400" />
                            <span>Common Exam Trap:</span>
                          </span>
                          {filteredCards[currentCardIndex].trapToAvoid.replace(/^⚠️\s*/, '')}
                        </div>
                      )}

                      {/* Mnemonic Hook */}
                      {filteredCards[currentCardIndex].mnemonicHook && (
                        <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/20 text-xs text-sky-200 leading-relaxed">
                          <span className="font-bold text-sky-300 flex items-center gap-1 mb-0.5 text-[11px]">
                            <Lightbulb className="h-3 w-3 text-sky-400" />
                            <span>Memory Anchor / Hook:</span>
                          </span>
                          {filteredCards[currentCardIndex].mnemonicHook.replace(/^💡\s*/, '')}
                        </div>
                      )}
                    </div>

                    <div className="text-center text-[10px] text-zinc-400 font-mono uppercase tracking-widest border-t border-white/5 pt-2 mt-2">
                      Rate difficulty to log progress & proceed
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Actions control */}
              <div className="space-y-4">
                {/* 1. Show answer / rating buttons */}
                <div className="flex justify-center gap-2">
                  {!isFlipped ? (
                    <button 
                      onClick={() => setIsFlipped(true)}
                      className="w-full sm:w-auto bg-purple-600 hover:bg-purple-500 text-white font-extrabold text-xs py-3 px-12 rounded-xl cursor-pointer transition-all shadow-lg"
                    >
                      Show Answer
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 w-full max-w-sm">
                      <button 
                        onClick={() => markDifficulty("Don't Know")}
                        className="bg-rose-600/20 hover:bg-rose-600/30 text-rose-400 border border-rose-500/25 font-bold text-xs py-3 rounded-xl cursor-pointer transition-all"
                      >
                        Don't Know
                      </button>
                      <button 
                        onClick={() => markDifficulty('Known')}
                        className="bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/25 font-bold text-xs py-3 rounded-xl cursor-pointer transition-all"
                      >
                        Known
                      </button>
                    </div>
                  )}
                </div>

                {/* 2. Navigation slide controls */}
                <div className="flex justify-between items-center pt-2">
                  <button
                    onClick={() => {
                      if (currentCardIndex > 0) {
                        setIsFlipped(false);
                        setCurrentCardIndex(prev => prev - 1);
                      }
                    }}
                    disabled={currentCardIndex === 0}
                    className="flex items-center gap-1 text-xs text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer font-bold"
                  >
                    <ChevronLeft className="h-4 w-4" /> Previous
                  </button>

                  <button
                    onClick={() => {
                      if (currentCardIndex < filteredCards.length - 1) {
                        setIsFlipped(false);
                        setCurrentCardIndex(prev => prev + 1);
                      }
                    }}
                    disabled={currentCardIndex === filteredCards.length - 1}
                    className="flex items-center gap-1 text-xs text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer font-bold"
                  >
                    Next <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

            {/* Context-aware study chat */}
            <StudyChatPanel
              contextText={flashcardContextText}
              materialTitle={activeSet.title}
              materialType="flashcards"
            />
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
  );
}

import React, { useState, useEffect } from 'react';
import { Sparkles, Youtube, Search, CheckCircle, Languages, Loader2, Clock, XCircle, ArrowRight, Lock, Check } from 'lucide-react';
import { QueuedTask, User } from '../types';
import { trackAnalyticsEvent } from '../utils/analytics';
import { motion, AnimatePresence } from 'motion/react';
import SourceSelector from './SourceSelector';
import { ExtractedSourceData } from '../utils/sourceExtractor';
import LanguageSelector from './LanguageSelector';
import { validateNoteInput, validateStudyMaterial, cleanTitleFromFilename } from '../utils/validation';

interface CreateNotesViewProps {
  user: User;
  onNoteGenerated: () => void;
  taskQueue: QueuedTask[];
  addTaskToQueue: (taskData: {
    youtubeUrl: string;
    videoTitle: string;
    language: string;
    customLanguageText?: string;
    notesMode?: 'FAST_HTML' | 'PREMIUM_AI';
    extractedText?: string;
    studySource?: string;
  }) => void;
  onNavigate?: (page: string) => void;
  initialYoutubeUrl?: string;
}

interface VideoResult {
  videoId: string;
  title: string;
  thumbnail: string;
  channel: string;
  duration?: string;
  durationMin?: number;
}

export default function CreateNotesView({ user, onNoteGenerated, taskQueue, addTaskToQueue, onNavigate, initialYoutubeUrl }: CreateNotesViewProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [youtubeUrl, setYoutubeUrl] = useState(initialYoutubeUrl || '');
  const [videoTitle, setVideoTitle] = useState('');
  const [sourceData, setSourceData] = useState<ExtractedSourceData | null>(null);
  
  // YouTube Search States
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<VideoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // Notes config states
  const [language, setLanguage] = useState<string>('English');
  const [customLanguageText, setCustomLanguageText] = useState('');
  const [notesMode, setNotesMode] = useState<'FAST_HTML' | 'PREMIUM_AI'>('PREMIUM_AI');
  
  // Notification banner state
  const [successBanner, setSuccessBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Guest duration limit states
  const [checkingDuration, setCheckingDuration] = useState(false);
  const [videoDurationMin, setVideoDurationMin] = useState<number | null>(null);
  const [durationError, setDurationError] = useState<string | null>(null);
  const [showConversionModal, setShowConversionModal] = useState(false);

  // Auto pre-load or check initial link from props
  useEffect(() => {
    if (initialYoutubeUrl && initialYoutubeUrl.trim()) {
      const trimmed = initialYoutubeUrl.trim();
      const isYt = trimmed.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);

      if (isYt) {
        setYoutubeUrl(trimmed);
        const fetchInfo = async () => {
          setCheckingDuration(true);
          try {
            const response = await fetch('/api/youtube/info', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ youtubeUrl: trimmed })
            });
            if (response.ok) {
              const data = await response.json();
              const resolvedTitle = data.title || "YouTube Video Lecture";
              setVideoTitle(resolvedTitle);
              setVideoDurationMin(data.durationMin);
              setSourceData({
                sourceType: 'youtube',
                extractedText: '',
                title: resolvedTitle,
                youtubeUrl: trimmed
              });
              setStep(2);
            } else {
              setVideoTitle("YouTube Video Lecture");
              setSourceData({
                sourceType: 'youtube',
                extractedText: '',
                title: "YouTube Video Lecture",
                youtubeUrl: trimmed
              });
              setStep(2);
            }
          } catch (err) {
            setVideoTitle("YouTube Video Lecture");
            setSourceData({
              sourceType: 'youtube',
              extractedText: '',
              title: "YouTube Video Lecture",
              youtubeUrl: trimmed
            });
            setStep(2);
          } finally {
            setCheckingDuration(false);
          }
        };
        fetchInfo();
      } else {
        // Plain topic or study text entered in prefilled URL/topic box
        setYoutubeUrl('');
        setVideoTitle(trimmed);
        setSourceData({
          sourceType: 'text',
          extractedText: trimmed,
          title: trimmed
        });
        setStep(2);
      }
    }
  }, [initialYoutubeUrl]);

  const handleSearchYouTube = async (query: string) => {
    if (!query.trim()) return;
    setSearching(true);
    setHasSearched(true);
    try {
      const response = await fetch('/api/youtube/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      if (response.ok) {
        const data = await response.json();
        setSearchResults(data.results || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSearching(false);
    }
  };

  const checkDurationBeforeSubmit = async (url: string) => {
    if (!url.trim()) return;
    setCheckingDuration(true);
    setDurationError(null);
    try {
      const response = await fetch('/api/youtube/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ youtubeUrl: url })
      });
      if (response.ok) {
        const data = await response.json();
        setVideoDurationMin(data.durationMin);
      }
    } catch (e) {
      console.error("Duration fetch failed", e);
    } finally {
      setCheckingDuration(false);
    }
    return true;
  };

  const selectVideo = async (video: VideoResult) => {
    const url = `https://www.youtube.com/watch?v=${video.videoId}`;
    setYoutubeUrl(url);
    setVideoTitle(video.title);
    setSourceData({
      sourceType: 'youtube',
      extractedText: '',
      title: video.title,
      youtubeUrl: url
    });
    setStep(2);
    await checkDurationBeforeSubmit(url);
  };

  const handleCreateNotes = () => {
    if (submitting) return;

    if (!sourceData) {
      setErrorMsg("Please select a study source and provide valid inputs first.");
      return;
    }

    // Input validation check separated by source type
    if (sourceData.sourceType !== 'youtube') {
      const validation = validateStudyMaterial({
        sourceType: sourceData.sourceType,
        extractedText: sourceData.extractedText,
        topicOrText: sourceData.title,
        filename: sourceData.title
      });
      if (!validation.isValid) {
        setErrorMsg(validation.reason || "Please enter a valid study topic or content.");
        return;
      }
    }

    // Check credits
    if (user) {
      const remaining = user.creditsRemaining !== undefined ? user.creditsRemaining : 0;
      if (remaining <= 0) {
        setErrorMsg("You have 0 credits remaining. Please upgrade your plan to gain more credits!");
        return;
      }
    }

    setSubmitting(true);
    setErrorMsg('');

    // Dispatch to background Web Worker thread
    const isYtSource = sourceData.sourceType === 'youtube';
    addTaskToQueue({
      youtubeUrl: isYtSource ? (sourceData.youtubeUrl || '') : '',
      videoTitle: sourceData.title || `${isYtSource ? 'YouTube Video' : 'Extracted Material'} Notes`,
      language,
      customLanguageText: language === 'Custom' ? customLanguageText : undefined,
      notesMode,
      extractedText: isYtSource ? undefined : (sourceData.extractedText || sourceData.title),
      studySource: sourceData.sourceType
    });

    // Provide immediate delightful toast confirmation
    setSuccessBanner(`✓ added "${sourceData.title || 'study material'}" to the background queuing pipeline.`);
    setTimeout(() => setSuccessBanner(''), 5500);

    // Reset configuration screen back to search phase so they can multi-task query other things!
    setYoutubeUrl('');
    setVideoTitle('');
    setSourceData(null);
    setStep(1);
    setVideoDurationMin(null);
    setDurationError(null);
    setSubmitting(false);
  };

  return (
    <div className="space-y-8 animate-fade-in" id="create-notes-view">
      
      {/* Page Title & Credit Badge */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/5 pb-4">
        <div>
          <h2 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
            <Youtube className="h-6 w-6 sm:h-8 sm:w-8 text-purple-500 shrink-0" />
            AI Course Materials Generator
          </h2>
          <p className="text-zinc-400 text-xs sm:text-sm mt-1">Transform any web educational lecture into detailed study sheets in the background without blocking the browser.</p>
        </div>

        {/* Dynamic Remaining Credits Badge */}
        {user && (
          <div className="flex flex-wrap gap-3 self-start sm:self-center">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-purple-500/10 to-indigo-500/10 border border-purple-500/30 px-4 py-2.5 shadow-lg shadow-purple-500/5 self-start sm:self-center animate-pulse"
            >
              <div className="h-2 w-2 rounded-full bg-purple-500 animate-ping" />
              <div className="text-left">
                <span className="text-[9px] uppercase font-mono tracking-widest text-zinc-500 block leading-none">Credits Left</span>
                <span className="text-sm font-bold font-mono text-purple-300">
                  {user.creditsRemaining !== undefined ? user.creditsRemaining : 0}
                </span>
              </div>
            </motion.div>
          </div>
        )}
      </div>

      {successBanner && (
        <div className="p-4 bg-purple-950/40 border border-purple-500/20 text-purple-400 text-xs rounded-2xl flex items-center gap-2.5 animate-slide-in">
          <Sparkles className="h-4 w-4 animate-pulse" />
          <span className="font-semibold">{successBanner}</span>
        </div>
      )}

      {/* Main Grid: Left side for inputs, Right side for background task queues monitoring */}
      <div className="grid gap-8 lg:grid-cols-12 items-start">
        
        {/* Left Column: Configurator Form */}
        <div className={taskQueue.length === 0 ? "lg:col-span-12 max-w-3xl mx-auto w-full space-y-6 animate-fade-in" : "lg:col-span-8 space-y-6"}>
          
          {/* Step markers indicators */}
          <div className="grid grid-cols-3 gap-2 border-b border-white/5 pb-4" id="notes-view-stepper">
            {/* Step 1 */}
            <button 
              onClick={() => setStep(1)} 
              className={`flex items-center justify-center gap-1.5 py-1 text-[11px] sm:text-xs font-mono font-bold uppercase transition-all ${step === 1 ? 'text-purple-400' : 'text-zinc-500 hover:text-zinc-300'}`}
            >
              <span className={`h-4.5 w-4.5 sm:h-5 sm:w-5 rounded-full flex items-center justify-center text-[9px] sm:text-[10px] border transition-colors shrink-0 ${step === 1 ? 'border-purple-500 bg-purple-500/10 text-purple-400' : 'border-zinc-800 text-zinc-500'}`}>1</span>
              <span className="truncate">Source</span>
            </button>
            
            {/* Step 2 */}
            <button 
              onClick={() => {
                if (sourceData) {
                  setStep(2);
                }
              }}
              disabled={!sourceData}
              className={`flex items-center justify-center gap-1.5 py-1 text-[11px] sm:text-xs font-mono font-bold uppercase transition-all ${step === 2 ? 'text-purple-400' : 'text-zinc-500 disabled:opacity-40 hover:enabled:text-zinc-300'}`}
            >
              <span className={`h-4.5 w-4.5 sm:h-5 sm:w-5 rounded-full flex items-center justify-center text-[9px] sm:text-[10px] border transition-colors shrink-0 ${step === 2 ? 'border-purple-500 bg-purple-500/10 text-purple-400' : 'border-zinc-800 text-zinc-500'}`}>2</span>
              <span className="truncate">Config</span>
            </button>
            
            {/* Step 3 */}
            <button 
              onClick={() => {
                if (sourceData) {
                  setStep(3);
                }
              }}
              disabled={!sourceData}
              className={`flex items-center justify-center gap-1.5 py-1 text-[11px] sm:text-xs font-mono font-bold uppercase transition-all ${step === 3 ? 'text-purple-400' : 'text-zinc-500 disabled:opacity-40 hover:enabled:text-zinc-300'}`}
            >
              <span className={`h-4.5 w-4.5 sm:h-5 sm:w-5 rounded-full flex items-center justify-center text-[9px] sm:text-[10px] border transition-colors shrink-0 ${step === 3 ? 'border-purple-500 bg-purple-500/10 text-purple-400' : 'border-zinc-800 text-zinc-500'}`}>3</span>
              <span className="truncate">Mode</span>
            </button>
          </div>

          {step === 1 ? (
            /* Choose source */
            <div className="space-y-6">
              <SourceSelector 
                token={localStorage.getItem('token') || ''}
                onChange={(data) => {
                  setSourceData(data);
                  if (data) {
                    setVideoTitle(data.title);
                    if (data.sourceType === 'youtube' && data.youtubeUrl) {
                      setYoutubeUrl(data.youtubeUrl);
                      checkDurationBeforeSubmit(data.youtubeUrl);
                    } else {
                      setYoutubeUrl('');
                    }
                  } else {
                    setYoutubeUrl('');
                    setVideoTitle('');
                  }
                }}
                initialData={sourceData}
                onError={(err) => setErrorMsg(err || '')}
              />

              {(!sourceData || sourceData.sourceType === 'youtube') && (
                /* YouTube search list */
                <div className="rounded-3xl border border-white/10 bg-[#151515] p-6">
                  <h3 className="text-base font-bold text-white mb-2">Search Educational Seminars</h3>
                  <p className="text-xs text-zinc-400 mb-4 font-normal">Search academic toppers guidelines, chemistry pathways, biology labs or code courses.</p>
                  
                  {/* Search box */}
                  <div className="relative flex items-center bg-black/40 border border-white/10 focus-within:border-purple-500/50 focus-within:ring-1 focus-within:ring-purple-500/20 rounded-xl transition-all p-1">
                    <Search className="h-4 w-4 text-zinc-500 ml-3 shrink-0" />
                    <input 
                      type="text" 
                      placeholder="e.g. Stanford Linear Algebra, physics optics..." 
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSearchYouTube(searchQuery)}
                      className="flex-1 bg-transparent px-3 py-2 text-xs focus:outline-none text-white placeholder-zinc-500"
                    />
                    <button 
                      onClick={() => handleSearchYouTube(searchQuery)}
                      className="rounded-lg bg-purple-600 hover:bg-purple-500 hover:shadow-[0_0_12px_rgba(168,85,247,0.35)] px-4 py-2 text-xs font-bold text-white transition-all cursor-pointer shrink-0"
                    >
                      Search
                    </button>
                  </div>

                  {/* Row results - only shown once search has been performed */}
                  {hasSearched && (
                    <div className="mt-6 space-y-3 max-h-[260px] overflow-y-auto" id="youtube-search-results">
                      {searching ? (
                        <div className="py-6 text-center text-xs text-zinc-500 font-mono flex items-center justify-center gap-2">
                          <Loader2 className="h-4 w-4 text-purple-400 animate-spin" />
                          Locating brilliant master seminars...
                        </div>
                      ) : searchResults.length > 0 ? (
                        searchResults.map((v) => (
                          <div 
                            key={v.videoId}
                            onClick={() => selectVideo(v)}
                            className="flex items-center gap-3 p-2 hover:bg-zinc-900/60 rounded-xl cursor-pointer transition-colors border border-transparent hover:border-white/5"
                          >
                            <img src={v.thumbnail || `https://img.youtube.com/vi/${v.videoId}/mqdefault.jpg`} 
                              alt={v.title} 
                              className="h-9 w-16 object-cover rounded-lg shadow"
                            loading="lazy" decoding="async" />
                            <div className="min-w-0 flex-1 text-left">
                              <h4 className="text-xs font-bold text-zinc-200 truncate">{v.title}</h4>
                              <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-zinc-500 font-mono">
                                <span>{v.channel}</span>
                                {v.duration && <span>•</span>}
                                {v.duration && <span className="text-purple-400">{v.duration}</span>}
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="py-6 text-center text-xs text-zinc-500 font-mono">
                          No videos found. Try another query!
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Continue button to Step 2 */}
              <div className="pt-2">
                <button
                  onClick={() => {
                    if (!sourceData) {
                      setErrorMsg("Please provide a valid study source.");
                      return;
                    }
                    setStep(2);
                  }}
                  disabled={!sourceData}
                  className="w-full py-4 bg-purple-600 hover:bg-purple-500 disabled:opacity-40 disabled:hover:bg-purple-600 rounded-xl font-bold text-sm text-white transition-all cursor-pointer shadow-lg shadow-purple-900/20 flex items-center justify-center gap-2"
                >
                  <span>Continue to Configurations</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

            </div>
          ) : step === 2 ? (
            /* Configure settings */
            <div className="rounded-3xl border border-white/10 bg-[#121624]/75 backdrop-blur-xl shadow-2xl p-6 sm:p-8 space-y-6">
              
              <div className="border-b border-zinc-900 pb-4">
                <span className="text-xs text-zinc-500 uppercase tracking-widest font-mono block">Active selection target</span>
                <span className="text-sm font-bold text-white mt-1 block truncate text-left">
                  {sourceData?.title || videoTitle || youtubeUrl}
                </span>
              </div>

              {/* Languages choice */}
              <div className="space-y-3">
                <label className="text-xs font-mono text-zinc-400 flex items-center gap-1.5 uppercase tracking-wider">
                  <Languages className="h-4 w-4 text-purple-400" />
                  Select Target Language
                </label>
                <LanguageSelector
                  value={language}
                  customText={customLanguageText}
                  onChange={(l, custom) => {
                    setLanguage(l);
                    if (custom !== undefined) setCustomLanguageText(custom);
                  }}
                  variant="expanded"
                />
              </div>

              <div className="flex gap-4 pt-4 border-t border-zinc-900/60">
                <button 
                  onClick={() => setStep(1)}
                  className="rounded-xl bg-black border border-white/10 py-3 px-6 text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer transition-all"
                >
                  Back
                </button>
                <button
                  onClick={() => setStep(3)}
                  className="flex-1 py-3 bg-purple-600 hover:bg-purple-500 rounded-xl font-bold text-xs text-white transition-all cursor-pointer shadow-lg shadow-purple-900/20 text-center flex items-center justify-center gap-1.5"
                >
                  Continue to Generation Mode
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

            </div>
          ) : (
            /* Configure Settings - Step 3 (Generation Mode Selection) */
            <div className="rounded-3xl border border-white/10 bg-[#121624]/75 backdrop-blur-xl shadow-2xl p-6 sm:p-8 space-y-6">
              
              <div className="border-b border-zinc-900 pb-4">
                <span className="text-xs text-zinc-500 uppercase tracking-widest font-mono block">Active selection target</span>
                <span className="text-sm font-bold text-white mt-1 block truncate text-left">
                  {videoTitle || youtubeUrl}
                </span>
              </div>

              {/* Title & Subtitle */}
              <div className="text-left space-y-1 pb-2">
                <h3 className="text-xl font-extrabold tracking-tight text-white flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-purple-400 animate-pulse" />
                  Choose Generation Mode
                </h3>
                <p className="text-xs text-zinc-400">
                  Select the note generation experience that fits your needs.
                </p>
              </div>

              {/* Card comparisons */}
              <div className="grid gap-6 md:grid-cols-2">
                
                {/* Card 1: Premium Notes */}
                <div
                  onClick={() => setNotesMode('PREMIUM_AI')}
                  className={`relative flex flex-col justify-between rounded-2xl p-6 border transition-all duration-300 text-left cursor-pointer overflow-hidden group select-none backdrop-blur-md ${
                    notesMode === 'PREMIUM_AI' 
                      ? 'border-purple-500 bg-purple-950/25 shadow-[0_0_25px_rgba(168,85,247,0.25)] scale-[1.02]' 
                      : 'border-white/10 bg-[#121624]/60 hover:border-white/20 hover:bg-[#121624]/90 hover:scale-[1.005]'
                  }`}
                >
                  {/* Glow accent */}
                  <div className={`absolute -right-8 -top-8 w-24 h-24 rounded-full blur-2xl transition-opacity duration-300 ${
                    notesMode === 'PREMIUM_AI' ? 'bg-purple-500/20 opacity-100' : 'bg-purple-500/5 opacity-40 group-hover:opacity-75'
                  }`} />

                  <div className="space-y-3 relative z-10">
                    <div className="flex items-center justify-between w-full">
                      <span className="inline-flex items-center gap-1.5 text-[10px] uppercase font-mono font-bold tracking-wider px-2.5 py-1 rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/20">
                        ⭐ Recommended
                      </span>
                      {notesMode === 'PREMIUM_AI' ? (
                        <div className="h-5 w-5 rounded-full bg-purple-500 flex items-center justify-center text-white shadow-lg shadow-purple-500/30 animate-scale-in">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </div>
                      ) : (
                        <div className="h-5 w-5 rounded-full border border-zinc-700 bg-black/40" />
                      )}
                    </div>

                    <div>
                      <h4 className="text-base font-extrabold text-white">Premium Notes</h4>
                      <div className="text-[11px] font-bold text-purple-400 mt-1">
                        Most Advanced Notes Experience
                      </div>
                      <p className="text-xs text-zinc-300 mt-2.5 leading-relaxed font-normal">
                        Powered by our advanced AI processing system for the highest quality handwritten notes.
                      </p>
                    </div>
                  </div>

                  <div className="relative z-10 mt-6 pt-4 border-t border-zinc-800/80 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-300">
                      <Clock className="h-3.5 w-3.5 text-purple-450" />
                      <span>Generation Time: <strong className="text-zinc-100">2–15 Minutes</strong></span>
                    </div>
                    <div className="text-[9px] uppercase font-mono font-semibold tracking-wider text-zinc-500 text-left">
                      Uses EliteLearnX Premium AI Engine
                    </div>
                  </div>
                </div>

                {/* Card 2: Fast Notes */}
                <div
                  onClick={() => setNotesMode('FAST_HTML')}
                  className={`relative flex flex-col justify-between rounded-2xl p-6 border transition-all duration-300 text-left cursor-pointer overflow-hidden group select-none backdrop-blur-md ${
                    notesMode === 'FAST_HTML' 
                      ? 'border-amber-500 bg-amber-950/25 shadow-[0_0_25px_rgba(245,158,11,0.2)] scale-[1.02]' 
                      : 'border-white/10 bg-[#121624]/60 hover:border-white/20 hover:bg-[#121624]/90 hover:scale-[1.005]'
                  }`}
                >
                  {/* Glow accent */}
                  <div className={`absolute -right-8 -top-8 w-24 h-24 rounded-full blur-2xl transition-opacity duration-300 ${
                    notesMode === 'FAST_HTML' ? 'bg-amber-500/20 opacity-100' : 'bg-amber-500/3 opacity-35 group-hover:opacity-75'
                  }`} />

                  <div className="space-y-3 relative z-10">
                    <div className="flex items-center justify-between w-full">
                      <span className="inline-flex items-center gap-1.5 text-[10px] uppercase font-mono font-bold tracking-wider px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-500 border border-amber-500/20">
                        ⚡ Fastest
                      </span>
                      {notesMode === 'FAST_HTML' ? (
                        <div className="h-5 w-5 rounded-full bg-amber-500 flex items-center justify-center text-black shadow-lg shadow-amber-500/30 animate-scale-in">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </div>
                      ) : (
                        <div className="h-5 w-5 rounded-full border border-zinc-700 bg-black/40" />
                      )}
                    </div>

                    <div>
                      <h4 className="text-base font-extrabold text-white">Fast Notes</h4>
                      <div className="text-[11px] font-bold text-amber-400 mt-1">
                        Lightning-Fast Notes Generation
                      </div>
                      <p className="text-xs text-zinc-300 mt-2.5 leading-relaxed font-normal">
                        Generate clean handwritten notes quickly using our lightweight AI processing engine.
                      </p>
                    </div>
                  </div>

                  <div className="relative z-10 mt-6 pt-4 border-t border-zinc-800/80 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-300">
                      <Clock className="h-3.5 w-3.5 text-amber-500" />
                      <span>Generation Time: <strong className="text-zinc-100">10 Seconds – 2.5 Minutes</strong></span>
                    </div>
                    <div className="text-[9px] uppercase font-mono font-semibold tracking-wider text-zinc-500 text-left">
                      Uses EliteLearnX Lite AI Engine
                    </div>
                  </div>
                </div>

              </div>

              {/* Duration Warning Card */}
              {durationError && (
                <div className="rounded-2xl border border-amber-500/20 bg-amber-950/10 p-5 text-left my-4 font-sans animate-slide-in">
                  <h4 className="text-xs font-bold text-amber-400 flex items-center gap-2">
                    <XCircle className="h-4 w-4 text-amber-500" />
                    Video Duration Limit
                  </h4>
                  <p className="text-[11px] text-zinc-400 mt-1.5 leading-relaxed">
                    {durationError}
                  </p>
                  <button 
                    onClick={() => {
                      if (onNavigate) onNavigate('pricing');
                    }}
                    className="mt-3 px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold rounded-lg cursor-pointer transition-all"
                  >
                    Upgrade Plan
                  </button>
                </div>
              )}

              {errorMsg && (
                <div className="p-3 bg-red-950/40 border border-red-900 rounded-lg text-rose-400 text-xs text-left font-mono">
                  {errorMsg}
                </div>
              )}

              {/* Trigger */}
              <div className="flex gap-4 pt-4 border-t border-zinc-900/60">
                <button 
                  onClick={() => setStep(2)}
                  className="rounded-xl bg-black border border-white/10 py-3 px-6 text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer transition-all"
                >
                  Back
                </button>

                {(() => {
                  const rem = user && user.creditsRemaining !== undefined ? user.creditsRemaining : 0;
                  const isButtonLocked = rem <= 0;

                  if (isButtonLocked) {
                    return (
                      <button 
                        onClick={() => {
                          if (onNavigate) onNavigate('pricing');
                        }}
                        className="flex-1 py-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 rounded-xl font-bold text-xs text-white transition-all shadow-lg shadow-purple-900/40 cursor-pointer text-center flex items-center justify-center gap-1.5"
                        id="btn-generate-notes-locked"
                      >
                        <Lock className="h-3.5 w-3.5 text-zinc-200" />
                        <span>Upgrade Plan</span>
                      </button>
                    );
                  }

                  return (
                    <button 
                      onClick={handleCreateNotes}
                      disabled={checkingDuration || !!durationError || submitting}
                      className={`flex-1 py-3 rounded-xl font-bold text-xs text-white transition-all shadow-lg cursor-pointer ${checkingDuration || durationError || submitting ? 'bg-zinc-800 text-zinc-500 border border-zinc-900/10 cursor-not-allowed shadow-none' : 'bg-purple-600 hover:bg-purple-500 shadow-purple-900/20'}`}
                      id="btn-generate-notes"
                    >
                      {submitting ? (
                        <span className="flex items-center justify-center gap-1.5">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Submitting Note Request...
                        </span>
                      ) : checkingDuration ? (
                        <span className="flex items-center justify-center gap-1.5">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Analyzing Lecture Space...
                        </span>
                      ) : (
                        notesMode === 'PREMIUM_AI' ? 'Generate Premium Notes' : 'Generate Fast Notes'
                      )}
                    </button>
                  );
                })()}
              </div>

            </div>
          )}

        </div>

        {/* Right Column: Background Pipeline Log */}
        {taskQueue.length > 0 && (
          <div className="lg:col-span-4 space-y-4">
          <div className="rounded-3xl border border-white/10 bg-[#121624]/75 backdrop-blur-xl shadow-2xl p-6 space-y-4 text-left">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-purple-400" />
                Active Thread Center
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-white/5 text-[9px] font-bold font-mono text-zinc-500">
                {taskQueue.filter(t => t.status === 'processing' || t.status === 'idle').length} Run
              </span>
            </div>
            
            <p className="text-xs text-zinc-400 leading-relaxed">
              Every note-generation session operates in a separate client background worker thread. You can close this screen, go read other guides, or queue up to 10 class outlines simultaneously.
            </p>

            <div className="space-y-3.5 pt-2">
              {taskQueue.length === 0 ? (
                <div className="p-8 border border-dashed border-white/10 rounded-2xl text-center text-zinc-500 text-xs">
                  <Clock className="h-5 w-5 mx-auto mb-2 text-zinc-600" />
                  No threads currently active. Start configuring a seminar lecture on the left to spawn of workers.
                </div>
              ) : (
                taskQueue.map(t => {
                  const isProcessing = t.status === 'processing';
                  const isFailed = t.status === 'failed';
                  const isCompleted = t.status === 'completed';
                  return (
                    <div 
                      key={t.id} 
                      className={`p-3.5 rounded-2xl border transition-all ${isProcessing ? 'bg-purple-950/10 border-purple-500/25 shadow-md' : 'bg-black/60 border-zinc-900'}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-bold text-zinc-200 truncate" title={t.videoTitle}>
                            {t.videoTitle}
                          </h4>
                          <span className="text-[10px] text-zinc-500 font-mono mt-0.5 block">
                            {t.notesMode === 'FAST_HTML' ? 'Fast Notes' : 'Premium Notes'} • {t.language}
                          </span>
                        </div>
                        <div className="shrink-0 flex items-center mt-0.5">
                          {isProcessing && <Loader2 className="h-3.5 w-3.5 text-purple-400 animate-spin" />}
                          {isFailed && <XCircle className="h-3.5 w-3.5 text-rose-500" />}
                          {isCompleted && <CheckCircle className="h-3.5 w-3.5 text-emerald-500" />}
                          {t.status === 'idle' && <Clock className="h-3.5 w-3.5 text-zinc-500 animate-pulse" />}
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between text-[10px] text-left">
                        <span className="font-mono text-zinc-400 truncate max-w-[170px]" title={t.statusText}>
                          {t.statusText}
                        </span>
                        <span className="text-zinc-500 text-[9px] font-mono shrink-0">
                          {t.addedAt}
                        </span>
                      </div>

                      {isProcessing && (
                        <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden mt-2.5">
                          <div 
                            className="h-full bg-purple-500 transition-all duration-500" 
                            style={{ width: `${t.progress}%` }} 
                          />
                        </div>
                      )}

                      {isCompleted && (
                        <button 
                          onClick={onNoteGenerated}
                          className="mt-3 w-full py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-[10px] font-bold text-zinc-300 flex items-center justify-center gap-1 cursor-pointer"
                        >
                          Access Compiled Book
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}

                      {isFailed && t.error && (
                        <p className="mt-2 text-[9px] text-rose-400 leading-normal font-mono bg-red-950/20 p-1.5 rounded border border-red-900/10">
                          {t.error}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      </div>

    </div>
  );
}

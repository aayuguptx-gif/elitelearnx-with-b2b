import React, { useState, useEffect } from 'react';
import { 
  History, 
  Search, 
  BookOpen, 
  HelpCircle, 
  Network, 
  Layers, 
  Youtube, 
  Clock, 
  ArrowUpRight, 
  ChevronLeft, 
  ChevronRight, 
  AlertCircle,
  Sparkles,
  Coins
} from 'lucide-react';

interface LedgerRecord {
  id: string;
  user_id: string;
  amount: number;
  type: string;
  description: string;
  created_at: string;
  feature_type: string | null;
  source_type: string | null;
  resource_id: string | null;
  resource_title: string | null;
  generation_mode: string | null;
  video_duration_minutes: number | null;
}

interface CreditHistoryViewProps {
  onViewResource: (featureType: string, resourceId: string) => void;
}

export default function CreditHistoryView({ onViewResource }: CreditHistoryViewProps) {
  const [history, setHistory] = useState<LedgerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Filtering & Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'notes' | 'quiz' | 'maps' | 'flashcards'>('all');
  
  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  const fetchHistory = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/credit-ledger', {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        setHistory(data.history || []);
      } else {
        const errData = await response.json();
        setError(errData.error || 'Unable to fetch your generation credit history.');
      }
    } catch (err) {
      setError('Connection offline. Please check your network connection.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  // Filter and search logic
  const filteredHistory = history.filter(item => {
    // 1. Search Query filter (matches against resource_title, description, or feature_type)
    const titleMatch = (item.resource_title || '').toLowerCase().includes(searchQuery.toLowerCase());
    const descMatch = (item.description || '').toLowerCase().includes(searchQuery.toLowerCase());
    const featureMatch = (item.feature_type || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchesSearch = titleMatch || descMatch || featureMatch;

    if (!matchesSearch) return false;

    // 2. Tab Filter
    const featType = (item.feature_type || '').toLowerCase();
    if (activeFilter === 'notes') {
      return featType.includes('note');
    }
    if (activeFilter === 'quiz') {
      return featType.includes('quiz');
    }
    if (activeFilter === 'maps') {
      return featType.includes('map');
    }
    if (activeFilter === 'flashcards') {
      return featType.includes('flashcard');
    }

    return true;
  });

  // Pagination calculations
  const totalItems = filteredHistory.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedItems = filteredHistory.slice(startIndex, startIndex + itemsPerPage);

  const handlePageChange = (page: number) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
    }
  };

  // Helper to render appropriate feature icon
  const getFeatureIcon = (featureType: string | null) => {
    const type = (featureType || '').toLowerCase();
    if (type.includes('note')) {
      return <BookOpen className="h-4 w-4 text-zinc-400" />;
    }
    if (type.includes('quiz')) {
      return <HelpCircle className="h-4 w-4 text-zinc-400" />;
    }
    if (type.includes('map')) {
      return <Network className="h-4 w-4 text-zinc-400" />;
    }
    if (type.includes('flashcard')) {
      return <Layers className="h-4 w-4 text-zinc-400" />;
    }
    return <Sparkles className="h-4 w-4 text-zinc-400" />;
  };

  // Format creation timestamp
  const formatTime = (isoString: string) => {
    try {
      const date = new Date(isoString);
      return date.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (e) {
      return isoString;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header and Title */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="text-2xl font-black tracking-tight text-white flex items-center gap-2">
            <History className="h-6 w-6 text-indigo-400" />
            Credit Generation History
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            Track and view your generated AI materials, video analytics, and credit transactions.
          </p>
        </div>
      </div>

      {/* Filter and Search Bar Section */}
      <div className="flex flex-col md:flex-row gap-4 items-center justify-between bg-[#121622]/70 backdrop-blur-xl p-4 rounded-2xl border border-white/10 shadow-lg">
        {/* Tab Filters */}
        <div className="flex flex-wrap gap-1.5 w-full md:w-auto">
          {(['all', 'notes', 'quiz', 'maps', 'flashcards'] as const).map(filter => (
            <button
              key={filter}
              onClick={() => {
                setActiveFilter(filter);
                setCurrentPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border capitalize ${
                activeFilter === filter
                  ? 'bg-[#5c67f5]/20 border-[#5c67f5] text-[#818cf8] shadow-md shadow-[#5c67f5]/10'
                  : 'bg-[#141724]/60 border-white/[0.08] text-zinc-400 hover:text-white hover:bg-[#181c2c]'
              }`}
            >
              {filter === 'maps' ? 'Mind Maps' : filter}
            </button>
          ))}
        </div>

        {/* Title Search Input */}
        <div className="relative w-full md:max-w-xs shrink-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            placeholder="Search by title..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full rounded-xl border border-white/10 bg-[#0b0d14]/70 backdrop-blur-sm pl-9 pr-3.5 py-2 text-xs text-white focus:border-[#5c67f5] focus:outline-none placeholder:text-zinc-600 transition-colors"
          />
        </div>
      </div>

      {/* Main Timeline Feed Section */}
      {loading ? (
        <div className="min-h-[250px] flex flex-col justify-center items-center gap-3 bg-[#121622]/60 backdrop-blur-md rounded-2xl border border-white/10">
          <div className="h-8 w-8 border-2 border-[#5c67f5]/30 border-t-[#5c67f5] rounded-full animate-spin" />
          <span className="text-xs font-mono text-zinc-500">Querying transaction log nodes...</span>
        </div>
      ) : error ? (
        <div className="p-6 bg-rose-500/10 backdrop-blur-md border border-rose-500/20 rounded-2xl text-center space-y-3">
          <AlertCircle className="h-8 w-8 text-rose-500 mx-auto" />
          <h4 className="text-sm font-bold text-rose-400">Database Access Offline</h4>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">{error}</p>
          <button 
            onClick={fetchHistory}
            className="px-4 py-2 bg-rose-500/15 border border-rose-500/30 rounded-xl text-xs font-bold text-rose-300 hover:bg-rose-500/25 transition-colors cursor-pointer"
          >
            Retry Connection
          </button>
        </div>
      ) : paginatedItems.length === 0 ? (
        <div className="min-h-[300px] flex flex-col justify-center items-center p-8 bg-[#121622]/60 backdrop-blur-md rounded-2xl border border-white/10 text-center">
          <History className="h-12 w-12 text-zinc-600 mb-4 stroke-[1.25]" />
          <h4 className="text-sm font-bold text-zinc-300">No generation history yet</h4>
          <p className="text-xs text-zinc-500 max-w-sm mt-1 leading-relaxed">
            {searchQuery ? "No records match your search criteria." : "Start creating AI study notes, practice quizzes, or interactive mind maps to build up your history ledger!"}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="relative border-l-2 border-zinc-800 ml-4 pl-6 space-y-6">
            {paginatedItems.map((item, index) => {
              const displayFeature = item.feature_type || 'Study Guide';
              const displayTitle = item.resource_title || item.description || 'Untitled Generation';
              const displayCredits = Math.abs(item.amount);
              
              return (
                <div key={item.id || index} className="relative group animate-fade-in">
                  {/* Timeline bullet dot */}
                  <div className="absolute -left-[31px] top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#111112] border-2 border-zinc-700 group-hover:border-[#5c67f5] group-hover:bg-[#5c67f5]/20 transition-all duration-300">
                    <div className="h-1.5 w-1.5 rounded-full bg-zinc-500 group-hover:bg-[#818cf8] transition-colors" />
                  </div>

                  {/* Main Record Card */}
                  <div className="bg-[#141724]/70 backdrop-blur-md rounded-2xl border border-white/10 p-5 hover:border-white/20 transition-all duration-300 shadow-md flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div className="space-y-3 flex-1 min-w-0">
                      
                      {/* Top Badges */}
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Feature Type Badge */}
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider bg-white/5 border border-white/5 text-zinc-200">
                          {getFeatureIcon(item.feature_type)}
                          {displayFeature}
                        </span>

                        {/* Source Type Badge */}
                        {item.source_type && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold text-zinc-400 bg-zinc-950 border border-white/5">
                            {item.source_type.toLowerCase() === 'youtube' ? (
                              <Youtube className="h-3 w-3 text-zinc-400" />
                            ) : (
                              <BookOpen className="h-3 w-3 text-zinc-400" />
                            )}
                            {item.source_type}
                          </span>
                        )}

                        {/* Generation Mode Badge */}
                        {item.generation_mode && (
                          <span className="px-2 py-0.5 rounded-lg text-[10px] font-mono text-zinc-500 bg-zinc-950 border border-transparent uppercase">
                            {item.generation_mode.replace('_', ' ')}
                          </span>
                        )}

                        {/* Video Duration Badge */}
                        {item.video_duration_minutes && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-mono text-zinc-500 bg-zinc-950 border border-transparent">
                            <Clock className="h-3 w-3" />
                            {item.video_duration_minutes} mins
                          </span>
                        )}
                      </div>

                      {/* Generation Title */}
                      <div>
                        <h4 className="text-sm font-bold text-zinc-100 group-hover:text-purple-300 transition-colors leading-relaxed truncate max-w-2xl">
                          {displayTitle}
                        </h4>
                        <div className="flex items-center gap-2 text-[10px] text-zinc-500 font-mono mt-1">
                          <Clock className="h-3.5 w-3.5 text-zinc-600" />
                          <span>Generated on {formatTime(item.created_at)}</span>
                        </div>
                      </div>

                    </div>

                    {/* Right Section: Credits & View Action */}
                    <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center w-full md:w-auto border-t md:border-t-0 border-white/5 pt-3 md:pt-0 gap-3 shrink-0">
                      
                      {/* Credits Deduction Indicator */}
                      <div className="flex items-center gap-1.5 text-right font-mono text-xs font-black px-3 py-1 rounded-xl bg-zinc-950 border border-white/5 text-rose-400">
                        <Coins className="h-4 w-4 text-zinc-400" />
                        -{displayCredits} Credits
                      </div>

                      {/* Navigation Action Button */}
                      {item.resource_id && (
                        <button
                          onClick={() => onViewResource(displayFeature, item.resource_id!)}
                          className="px-3.5 py-1.5 bg-purple-600/10 hover:bg-purple-600 hover:text-white border border-purple-500/20 hover:border-purple-500 rounded-xl text-xs font-black text-purple-400 hover:shadow-md hover:shadow-purple-500/10 transition-all cursor-pointer flex items-center gap-1 group/btn"
                        >
                          View Material
                          <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5" />
                        </button>
                      )}

                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Simple Premium Pagination controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-white/5 pt-4">
              <span className="text-[11px] font-mono text-zinc-500">
                Showing {startIndex + 1}–{Math.min(startIndex + itemsPerPage, totalItems)} of {totalItems} generations
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                  className="p-1.5 rounded-lg border border-white/5 bg-zinc-950 text-zinc-400 hover:text-white hover:bg-zinc-900 disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }).map((_, i) => (
                    <button
                      key={i}
                      onClick={() => handlePageChange(i + 1)}
                      className={`h-7 w-7 rounded-lg text-xs font-mono font-bold border transition-all cursor-pointer ${
                        currentPage === i + 1
                          ? 'bg-purple-600 border-purple-500 text-white'
                          : 'bg-zinc-950/40 border-white/5 text-zinc-400 hover:text-white hover:bg-zinc-900'
                      }`}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  className="p-1.5 rounded-lg border border-white/5 bg-zinc-950 text-zinc-400 hover:text-white hover:bg-zinc-900 disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

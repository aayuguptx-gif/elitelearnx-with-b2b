import React, { useState, useEffect, useMemo } from 'react';
import { 
  ArrowLeft, 
  Layers, 
  Users, 
  Calendar, 
  Clock, 
  Copy, 
  Check, 
  Trophy, 
  Search, 
  RotateCw, 
  ExternalLink, 
  Share2, 
  FileText, 
  AlertCircle, 
  Radio, 
  CheckCircle2, 
  Hourglass, 
  X,
  Play,
  BarChart3,
  Sparkles
} from 'lucide-react';
import { User } from '../../types';
import { 
  MasterQuizHistoryRoom, 
  MasterQuizComputedStatus, 
  RoomDetailsResponse,
  LeaderboardEntry 
} from './MasterQuizTypes';
import { masterQuizAdapter } from './MasterQuizPersistenceAdapter';
import { downloadOverallRankingReportPdf } from './MasterQuizReportExporter';

interface RoomHistoryViewProps {
  user: User;
  onBack: () => void;
  onCreateRoomRedirect: () => void;
  onJoinRoomRedirect: () => void;
  onOpenLobby: (roomCode: string) => void;
}

type TabMode = 'created' | 'joined';

export default function RoomHistoryView({
  user,
  onBack,
  onCreateRoomRedirect,
  onJoinRoomRedirect,
  onOpenLobby
}: RoomHistoryViewProps) {
  const [activeTab, setActiveTab] = useState<TabMode>('created');
  const [createdRooms, setCreatedRooms] = useState<MasterQuizHistoryRoom[]>([]);
  const [joinedRooms, setJoinedRooms] = useState<MasterQuizHistoryRoom[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('All');

  // Copied feedback map: roomCode -> boolean
  const [copiedCodes, setCopiedCodes] = useState<Record<string, boolean>>({});
  const [copiedLinks, setCopiedLinks] = useState<Record<string, boolean>>({});

  // Modals
  const [selectedRoomDetails, setSelectedRoomDetails] = useState<RoomDetailsResponse | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [leaderboardData, setLeaderboardData] = useState<{ roomTitle: string; roomCode: string; entries: LeaderboardEntry[] } | null>(null);
  const [isLoadingLeaderboard, setIsLoadingLeaderboard] = useState(false);

  // Fetch rooms on mount or tab change
  const fetchRooms = async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const [cRes, jRes] = await Promise.all([
        masterQuizAdapter.getCreatedRooms(),
        masterQuizAdapter.getJoinedRooms()
      ]);
      setCreatedRooms(cRes.rooms || []);
      setJoinedRooms(jRes.rooms || []);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load room history.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRooms();
  }, []);

  // Filtered rooms for active tab
  const displayedRooms = useMemo(() => {
    const list = activeTab === 'created' ? createdRooms : joinedRooms;
    return list.filter(r => {
      const matchesSearch = !searchQuery.trim() || 
        r.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.code.toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesStatus = selectedStatus === 'All' || 
        r.computedStatus.toLowerCase() === selectedStatus.toLowerCase();

      return matchesSearch && matchesStatus;
    });
  }, [activeTab, createdRooms, joinedRooms, searchQuery, selectedStatus]);

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCodes(prev => ({ ...prev, [code]: true }));
    setTimeout(() => {
      setCopiedCodes(prev => ({ ...prev, [code]: false }));
    }, 2000);
  };

  const handleCopyLink = (room: MasterQuizHistoryRoom) => {
    const url = room.joiningUrl || `${window.location.origin}/?room=${room.code}`;
    navigator.clipboard.writeText(url);
    setCopiedLinks(prev => ({ ...prev, [room.code]: true }));
    setTimeout(() => {
      setCopiedLinks(prev => ({ ...prev, [room.code]: false }));
    }, 2000);
  };

  const handleViewDetails = async (roomCode: string) => {
    setIsLoadingDetails(true);
    try {
      const details = await masterQuizAdapter.getRoomDetails(roomCode);
      setSelectedRoomDetails(details);
    } catch (err: any) {
      alert(err.message || 'Failed to load room details.');
    } finally {
      setIsLoadingDetails(false);
    }
  };

  const handleViewLeaderboard = async (room: MasterQuizHistoryRoom) => {
    setIsLoadingLeaderboard(true);
    try {
      const lb = await masterQuizAdapter.getLeaderboard(room.code);
      setLeaderboardData({
        roomTitle: room.title,
        roomCode: room.code,
        entries: lb
      });
    } catch (err: any) {
      alert(err.message || 'Failed to load room leaderboard.');
    } finally {
      setIsLoadingLeaderboard(false);
    }
  };

  const handleDownloadReport = async (room: MasterQuizHistoryRoom) => {
    try {
      const lb = await masterQuizAdapter.getLeaderboard(room.code);
      if (!lb || lb.length === 0) {
        alert('No submitted student results available yet for this competition.');
        return;
      }
      await downloadOverallRankingReportPdf(lb, room.title, room.code);
    } catch (err: any) {
      alert(err.message || 'Failed to generate competition report.');
    }
  };

  const renderStatusBadge = (status: MasterQuizComputedStatus) => {
    switch (status) {
      case 'Live':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>Live</span>
          </span>
        );
      case 'Upcoming':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <Hourglass className="w-3 h-3 text-amber-600" />
            <span>Upcoming</span>
          </span>
        );
      case 'Completed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
            <CheckCircle2 className="w-3 h-3 text-blue-600" />
            <span>Completed</span>
          </span>
        );
      case 'Expired':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-stone-100 text-stone-600 border border-stone-200">
            <Clock className="w-3 h-3 text-stone-400" />
            <span>Expired</span>
          </span>
        );
    }
  };

  const formatDateTime = (isoString?: string) => {
    if (!isoString) return 'Immediate';
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString(undefined, { 
        month: 'short', 
        day: 'numeric', 
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return isoString;
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F2E9] text-[#222222] dark:bg-[#222222] dark:text-[#F7F2E9] p-4 sm:p-6 md:p-8 animate-fade-in">
      <div className="max-w-5xl mx-auto space-y-6">

        {/* Top bar */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FFFFFF] border border-[#E5DACE] dark:bg-[#2A2A2A] dark:border-[#383838] dark:text-[#F7F2E9] dark:hover:bg-[#383838] hover:border-[#7C4DEF] hover:bg-[#F0EFEC] text-xs font-semibold text-[#171613] transition-all cursor-pointer shadow-2xs"
          >
            <ArrowLeft className="w-4 h-4 text-[#7C4DEF] dark:text-[#B692FF]" />
            <span>Back to Master Quiz</span>
          </button>

          <button
            type="button"
            onClick={fetchRooms}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFFFFF] border border-[#E5DACE] dark:bg-[#2A2A2A] dark:border-[#383838] dark:text-[#D8D2C5] dark:hover:text-[#F7F2E9] hover:border-[#7C4DEF] text-xs font-medium text-[#625F58] hover:text-[#171613] transition-all cursor-pointer shadow-2xs disabled:opacity-50"
            title="Refresh history"
          >
            <RotateCw className={`w-3.5 h-3.5 text-[#7C4DEF] dark:text-[#B692FF] ${isLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        {/* Page Header */}
        <div className="bg-[#FFFFFF] border border-[#E5DACE] dark:bg-[#2A2A2A] dark:border-[#383838] rounded-2xl p-6 sm:p-8 shadow-xs text-left space-y-2 relative overflow-hidden">
          <div className="absolute right-0 top-0 bottom-0 w-1/4 bg-gradient-to-l from-[#E9DFFF]/20 dark:from-[#7C4DEF]/10 to-transparent pointer-events-none hidden md:block" />
          
          <div className="flex items-center gap-2 text-xs font-bold text-[#7C4DEF] dark:text-[#B692FF] uppercase tracking-wider">
            <Trophy className="w-4 h-4" />
            <span>Competition Archive</span>
          </div>
          
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#171613] dark:text-[#F7F2E9] tracking-tight">
            Room History
          </h1>
          <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#D8D2C5] max-w-2xl leading-relaxed">
            Track the quiz rooms you create and the competitions you join.
          </p>
        </div>

        {/* Two-Option Primary Switcher */}
        <div className="bg-[#EFE9E1] dark:bg-[#222222] p-1.5 rounded-2xl border border-[#E5DACE] dark:border-[#383838] grid grid-cols-2 gap-2 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('created')}
            className={`py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-2.5 ${
              activeTab === 'created'
                ? 'bg-[#FFFFFF] dark:bg-[#2A2A2A] text-[#7C4DEF] dark:text-[#B692FF] shadow-xs border border-[#7C4DEF]/20 dark:border-[#383838]'
                : 'text-[#625F58] dark:text-[#D8D2C5] hover:text-[#171613] dark:hover:text-[#F7F2E9] hover:bg-white/40'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Created Rooms</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              activeTab === 'created' ? 'bg-[#E9DFFF] dark:bg-[#38285C] text-[#7C4DEF] dark:text-[#B692FF]' : 'bg-[#E5DACE] dark:bg-[#383838] text-[#625F58] dark:text-[#D8D2C5]'
            }`}>
              {createdRooms.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('joined')}
            className={`py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-2.5 ${
              activeTab === 'joined'
                ? 'bg-[#FFFFFF] dark:bg-[#2A2A2A] text-[#7C4DEF] dark:text-[#B692FF] shadow-xs border border-[#7C4DEF]/20 dark:border-[#383838]'
                : 'text-[#625F58] dark:text-[#D8D2C5] hover:text-[#171613] dark:hover:text-[#F7F2E9] hover:bg-white/40'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Joined Rooms</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              activeTab === 'joined' ? 'bg-[#E9DFFF] dark:bg-[#38285C] text-[#7C4DEF] dark:text-[#B692FF]' : 'bg-[#E5DACE] dark:bg-[#383838] text-[#625F58] dark:text-[#D8D2C5]'
            }`}>
              {joinedRooms.length}
            </span>
          </button>
        </div>

        {/* Search & Status Filters */}
        <div className="bg-[#FFFFFF] border border-[#E5DACE] dark:bg-[#2A2A2A] dark:border-[#383838] rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          
          {/* Search bar */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#8A867D] dark:text-[#D8D2C5] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={`Search ${activeTab === 'created' ? 'created' : 'joined'} rooms by title or room code...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#222222] text-xs font-medium text-[#171613] dark:text-[#F7F2E9] placeholder:text-[#8A867D] dark:placeholder:text-[#D8D2C5] focus:border-[#7C4DEF] focus:bg-[#FFFFFF] dark:focus:bg-[#2A2A2A] outline-none"
            />
          </div>

          {/* Status chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {['All', 'Upcoming', 'Live', 'Completed', 'Expired'].map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setSelectedStatus(status)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${
                  selectedStatus === status
                    ? 'bg-[#7C4DEF] text-white shadow-2xs'
                    : 'bg-[#FCF8F5] dark:bg-[#222222] text-[#625F58] dark:text-[#D8D2C5] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] hover:text-[#171613] dark:hover:text-[#F7F2E9]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

        </div>

        {/* Error message */}
        {errorMsg && (
          <div className="p-4 rounded-xl bg-rose-50 dark:bg-[#421D1B] border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-100 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Room Cards List */}
        {isLoading ? (
          <div className="bg-[#FFFFFF] border border-[#E5DACE] dark:bg-[#2A2A2A] dark:border-[#383838] rounded-2xl p-12 text-center space-y-3 shadow-xs">
            <RotateCw className="w-6 h-6 text-[#7C4DEF] dark:text-[#B692FF] animate-spin mx-auto" />
            <p className="text-xs font-semibold text-[#625F58] dark:text-[#D8D2C5]">Loading your quiz room history...</p>
          </div>
        ) : displayedRooms.length === 0 ? (
          /* Empty States */
          <div className="bg-[#FFFFFF] border border-[#E5DACE] dark:bg-[#2A2A2A] dark:border-[#383838] rounded-2xl p-10 sm:p-14 text-center space-y-4 shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-[#E9DFFF] dark:bg-[#38285C] text-[#7C4DEF] dark:text-[#B692FF] border border-[#7C4DEF]/30 flex items-center justify-center mx-auto">
              {activeTab === 'created' ? (
                <Layers className="w-7 h-7" />
              ) : (
                <Users className="w-7 h-7" />
              )}
            </div>

            <div className="space-y-1">
              <h3 className="text-base sm:text-lg font-bold text-[#171613] dark:text-[#F7F2E9]">
                {activeTab === 'created'
                  ? "You haven't created any quiz rooms yet."
                  : "You haven't joined any quiz rooms yet."}
              </h3>
              <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#D8D2C5] max-w-md mx-auto leading-relaxed">
                {activeTab === 'created'
                  ? "Host an instant or scheduled live quiz competition from your saved Study Notes."
                  : "Enter a 6-character room code on the Master Quiz landing page to challenge fellow students."}
              </p>
            </div>

            <div className="pt-2">
              {activeTab === 'created' ? (
                <button
                  type="button"
                  onClick={onCreateRoomRedirect}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold transition-all cursor-pointer shadow-2xs"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Create Master Quiz Room</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onJoinRoomRedirect}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold transition-all cursor-pointer shadow-2xs"
                >
                  <Users className="w-4 h-4" />
                  <span>Join a Room</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Grid of Room Cards */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {displayedRooms.map((room) => {
              const isHost = activeTab === 'created';
              const isCopied = copiedCodes[room.code];
              const isLinkCopied = copiedLinks[room.code];

              return (
                <div 
                  key={room.code}
                  className="bg-[#FFFFFF] border border-[#E5DACE] dark:bg-[#2A2A2A] dark:border-[#383838] hover:border-[#7C4DEF]/50 rounded-2xl p-5 shadow-xs text-left flex flex-col justify-between space-y-4 transition-all"
                >
                  <div className="space-y-3">
                    
                    {/* Header Row: Room Code + Status Badge */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-xs bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] px-2.5 py-1 rounded-lg text-[#171613] dark:text-[#F7F2E9]">
                          {room.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(room.code)}
                          className="p-1 rounded-md text-[#8A867D] dark:text-[#D8D2C5] hover:text-[#7C4DEF] dark:hover:text-[#B692FF] hover:bg-[#F0EFEC] dark:hover:bg-[#383838] transition-all cursor-pointer"
                          title="Copy room code"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        {renderStatusBadge(room.computedStatus)}
                      </div>
                    </div>

                    {/* Room Title */}
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-[#171613] dark:text-[#F7F2E9] line-clamp-1">
                        {room.title}
                      </h3>
                      {!isHost && room.hostName && (
                        <p className="text-[11px] font-medium text-[#8A867D] dark:text-[#D8D2C5] pt-0.5">
                          Hosted by: <span className="text-[#171613] dark:text-[#F7F2E9] font-semibold">{room.hostName}</span>
                        </p>
                      )}
                    </div>

                    {/* Metadata Chips */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#625F58] dark:text-[#D8D2C5]">
                      <span className="px-2 py-0.5 rounded-md bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838]">
                        {room.questionCount} Questions
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] capitalize">
                        {room.roomType === 'scheduled' ? 'Scheduled Room' : 'Instant Room'}
                      </span>
                      {isHost && (
                        <span className="px-2 py-0.5 rounded-md bg-[#E9DFFF] dark:bg-[#38285C] text-[#7C4DEF] dark:text-[#B692FF] font-bold">
                          {room.participantCount} Participant{room.participantCount === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>

                    {/* Dates list */}
                    <div className="space-y-1 text-[11px] text-[#8A867D] dark:text-[#D8D2C5] pt-1 border-t border-[#F0EFEC] dark:border-[#383838]">
                      <div className="flex items-center justify-between">
                        <span>Created:</span>
                        <span className="font-medium text-[#171613] dark:text-[#F7F2E9]">{formatDateTime(room.createdAt)}</span>
                      </div>
                      {room.roomType === 'scheduled' && room.scheduledStartTime && (
                        <div className="flex items-center justify-between">
                          <span>Scheduled Start:</span>
                          <span className="font-semibold text-[#7C4DEF] dark:text-[#B692FF]">{formatDateTime(room.scheduledStartTime)}</span>
                        </div>
                      )}
                      {!isHost && room.joinedAt && (
                        <div className="flex items-center justify-between">
                          <span>Joined:</span>
                          <span className="font-medium text-[#171613] dark:text-[#F7F2E9]">{formatDateTime(room.joinedAt)}</span>
                        </div>
                      )}
                    </div>

                  </div>

                  {/* Actions Row */}
                  <div className="pt-2 border-t border-[#F0EFEC] dark:border-[#383838] flex flex-wrap items-center gap-2">
                    
                    {/* View Details button (both Host & Participant) */}
                    <button
                      type="button"
                      onClick={() => handleViewDetails(room.code)}
                      className="px-3 py-2 rounded-xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] text-[11px] font-bold text-[#171613] dark:text-[#F7F2E9] transition-all cursor-pointer shadow-2xs flex-1 sm:flex-initial text-center"
                    >
                      View Details
                    </button>

                    {/* Host Specific Controls */}
                    {isHost ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCopyLink(room)}
                          className="px-3 py-2 rounded-xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] text-[11px] font-bold text-[#171613] dark:text-[#F7F2E9] transition-all cursor-pointer shadow-2xs inline-flex items-center justify-center gap-1.5"
                          title="Copy Joining Link"
                        >
                          {isLinkCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>Copied Link</span>
                            </>
                          ) : (
                            <>
                              <Share2 className="w-3.5 h-3.5 text-[#7C4DEF] dark:text-[#B692FF]" />
                              <span>Copy Link</span>
                            </>
                          )}
                        </button>

                        {(room.computedStatus === 'Live' || room.computedStatus === 'Upcoming') && (
                          <button
                            type="button"
                            onClick={() => onOpenLobby(room.code)}
                            className="px-3.5 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-[11px] font-bold transition-all cursor-pointer shadow-2xs inline-flex items-center justify-center gap-1.5 ml-auto"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Open Lobby</span>
                          </button>
                        )}

                        {(room.computedStatus === 'Completed' || room.computedStatus === 'Live') && (
                          <button
                            type="button"
                            onClick={() => handleViewLeaderboard(room)}
                            className="px-3 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#7C4DEF]/30 dark:border-[#7C4DEF]/50 hover:border-[#7C4DEF] text-[11px] font-bold text-[#7C4DEF] dark:text-[#B692FF] transition-all cursor-pointer shadow-2xs inline-flex items-center justify-center gap-1.5"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                            <span>Leaderboard</span>
                          </button>
                        )}

                        {room.computedStatus === 'Completed' && (
                          <button
                            type="button"
                            onClick={() => handleDownloadReport(room)}
                            className="px-3 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] text-[11px] font-bold text-[#625F58] dark:text-[#D8D2C5] hover:text-[#171613] dark:hover:text-[#F7F2E9] transition-all cursor-pointer shadow-2xs inline-flex items-center justify-center gap-1.5"
                            title="Download PDF Report"
                          >
                            <FileText className="w-3.5 h-3.5 text-[#7C4DEF] dark:text-[#B692FF]" />
                            <span>Report</span>
                          </button>
                        )}
                      </>
                    ) : (
                      /* Participant Specific Controls (NO host controls) */
                      <>
                        {(room.computedStatus === 'Live' || room.computedStatus === 'Upcoming') && (
                          <button
                            type="button"
                            onClick={() => onOpenLobby(room.code)}
                            className="px-3.5 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-[11px] font-bold transition-all cursor-pointer shadow-2xs inline-flex items-center justify-center gap-1.5 ml-auto"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Reopen Room</span>
                          </button>
                        )}

                        {(room.computedStatus === 'Completed' || room.computedStatus === 'Live') && (
                          <button
                            type="button"
                            onClick={() => handleViewLeaderboard(room)}
                            className="px-3 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#7C4DEF]/30 dark:border-[#7C4DEF]/50 hover:border-[#7C4DEF] text-[11px] font-bold text-[#7C4DEF] dark:text-[#B692FF] transition-all cursor-pointer shadow-2xs inline-flex items-center justify-center gap-1.5 ml-auto"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                            <span>View Results</span>
                          </button>
                        )}
                      </>
                    )}

                  </div>

                </div>
              );
            })}
          </div>
        )}

        {/* Modal: Room Details */}
        {selectedRoomDetails && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
            <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-xl text-left relative max-h-[90vh] overflow-y-auto">
              
              <div className="flex items-center justify-between border-b border-[#F0EFEC] dark:border-[#383838] pb-3">
                <div className="flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-[#7C4DEF] dark:text-[#B692FF]" />
                  <h3 className="text-base font-bold text-[#171613] dark:text-[#F7F2E9]">Room Specifications</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRoomDetails(null)}
                  className="p-1 rounded-lg text-[#8A867D] dark:text-[#D8D2C5] hover:text-[#171613] dark:hover:text-[#F7F2E9] hover:bg-[#F0EFEC] dark:hover:bg-[#383838] transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <span className="text-[10px] font-bold text-[#8A867D] dark:text-[#D8D2C5] uppercase tracking-wider block">Competition Title</span>
                  <p className="text-sm font-bold text-[#171613] dark:text-[#F7F2E9] pt-0.5">{selectedRoomDetails.room.title}</p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838]">
                    <span className="text-[10px] font-bold text-[#8A867D] dark:text-[#D8D2C5] uppercase tracking-wider block">Room Code</span>
                    <span className="font-mono font-bold text-sm text-[#7C4DEF] dark:text-[#B692FF]">{selectedRoomDetails.room.code}</span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838]">
                    <span className="text-[10px] font-bold text-[#8A867D] dark:text-[#D8D2C5] uppercase tracking-wider block">Status</span>
                    <div className="pt-0.5">{renderStatusBadge(selectedRoomDetails.room.computedStatus)}</div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838]">
                    <span className="text-[10px] font-bold text-[#8A867D] dark:text-[#D8D2C5] uppercase tracking-wider block">Questions</span>
                    <span className="font-bold text-xs text-[#171613] dark:text-[#F7F2E9]">{selectedRoomDetails.room.questionCount} Questions</span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838]">
                    <span className="text-[10px] font-bold text-[#8A867D] dark:text-[#D8D2C5] uppercase tracking-wider block">Room Type</span>
                    <span className="font-bold text-xs text-[#171613] dark:text-[#F7F2E9] capitalize">{selectedRoomDetails.room.roomType}</span>
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 text-xs text-[#625F58] dark:text-[#D8D2C5]">
                  <div className="flex justify-between">
                    <span>Host:</span>
                    <span className="font-bold text-[#171613] dark:text-[#F7F2E9]">{selectedRoomDetails.room.hostName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Created:</span>
                    <span className="font-medium text-[#171613] dark:text-[#F7F2E9]">{formatDateTime(selectedRoomDetails.room.createdAt)}</span>
                  </div>
                  {selectedRoomDetails.room.scheduledStartTime && (
                    <div className="flex justify-between">
                      <span>Scheduled Start:</span>
                      <span className="font-bold text-[#7C4DEF] dark:text-[#B692FF]">{formatDateTime(selectedRoomDetails.room.scheduledStartTime)}</span>
                    </div>
                  )}
                </div>

                {/* Joining URL */}
                <div className="pt-2">
                  <span className="text-[10px] font-bold text-[#8A867D] dark:text-[#D8D2C5] uppercase tracking-wider block mb-1">Invitation Link</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={selectedRoomDetails.room.joiningUrl}
                      className="flex-1 px-3 py-2 rounded-xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] text-[11px] font-mono text-[#625F58] dark:text-[#D8D2C5] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleCopyLink(selectedRoomDetails.room)}
                      className="px-3 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold transition-all cursor-pointer shrink-0"
                    >
                      Copy
                    </button>
                  </div>
                </div>

                {/* Permitted Participant Roster (Zero Answers, Safe Metadata Only) */}
                <div className="pt-3 border-t border-[#F0EFEC] dark:border-[#383838]">
                  <span className="text-xs font-bold text-[#171613] dark:text-[#F7F2E9] block mb-2">
                    Participants ({selectedRoomDetails.participants.length})
                  </span>
                  <div className="max-h-40 overflow-y-auto space-y-1.5">
                    {selectedRoomDetails.participants.map((p, idx) => (
                      <div key={idx} className="flex items-center justify-between p-2 rounded-lg bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] text-xs">
                        <span className="font-semibold text-[#171613] dark:text-[#F7F2E9]">{p.displayName}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-[#8A867D] dark:text-[#D8D2C5]">{formatDateTime(p.joinedAt)}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            p.status === 'SUBMITTED' ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200' : 'bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                          }`}>
                            {p.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedRoomDetails(null)}
                  className="w-full py-2.5 rounded-xl bg-[#F0EFEC] dark:bg-[#383838] hover:bg-[#E5DACE] dark:hover:bg-[#4A4A4A] text-xs font-bold text-[#171613] dark:text-[#F7F2E9] transition-all cursor-pointer"
                >
                  Close Details
                </button>
              </div>

            </div>
          </div>
        )}

        {/* Modal: Leaderboard */}
        {leaderboardData && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
            <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-xl text-left relative max-h-[90vh] overflow-y-auto">
              
              <div className="flex items-center justify-between border-b border-[#F0EFEC] dark:border-[#383838] pb-3">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-[#7C4DEF] dark:text-[#B692FF]" />
                  <div>
                    <h3 className="text-base font-bold text-[#171613] dark:text-[#F7F2E9]">Competition Standings</h3>
                    <p className="text-[11px] text-[#8A867D] dark:text-[#D8D2C5] font-mono">{leaderboardData.roomCode}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLeaderboardData(null)}
                  className="p-1 rounded-lg text-[#8A867D] dark:text-[#D8D2C5] hover:text-[#171613] dark:hover:text-[#F7F2E9] hover:bg-[#F0EFEC] dark:hover:bg-[#383838] transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3">
                {leaderboardData.entries.length === 0 ? (
                  <p className="text-xs text-[#625F58] dark:text-[#D8D2C5] py-8 text-center font-medium">
                    No participants have completed the quiz yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {leaderboardData.entries.map((entry) => (
                      <div 
                        key={`${entry.rank}-${entry.displayName}`}
                        className={`p-3 rounded-xl border flex items-center justify-between text-xs transition-all ${
                          entry.rank === 1 
                            ? 'bg-amber-50/60 dark:bg-[#3D3000] border-amber-200 dark:border-amber-800' 
                            : entry.rank === 2
                            ? 'bg-stone-50 dark:bg-[#333333] border-stone-200 dark:border-stone-700'
                            : entry.rank === 3
                            ? 'bg-orange-50/40 dark:bg-[#3D2510] border-orange-200 dark:border-orange-800'
                            : 'bg-[#FCF8F5] dark:bg-[#222222] border-[#E5DACE] dark:border-[#383838]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[11px] ${
                            entry.rank === 1 ? 'bg-amber-400 text-white' :
                            entry.rank === 2 ? 'bg-stone-400 text-white' :
                            entry.rank === 3 ? 'bg-amber-600 text-white' :
                            'bg-[#E5DACE] dark:bg-[#383838] text-[#625F58] dark:text-[#D8D2C5]'
                          }`}>
                            {entry.rank}
                          </span>
                          <span className="font-bold text-[#171613] dark:text-[#F7F2E9]">{entry.displayName}</span>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-bold text-[#7C4DEF] dark:text-[#B692FF] text-xs">{entry.score} pts</span>
                          <span className="text-[11px] font-semibold text-[#8A867D] dark:text-[#D8D2C5]">{entry.accuracy}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setLeaderboardData(null)}
                  className="w-full py-2.5 rounded-xl bg-[#F0EFEC] dark:bg-[#383838] hover:bg-[#E5DACE] dark:hover:bg-[#4A4A4A] text-xs font-bold text-[#171613] dark:text-[#F7F2E9] transition-all cursor-pointer"
                >
                  Close Standings
                </button>
              </div>

            </div>
          </div>
        )}

      </div>
    </div>
  );
}

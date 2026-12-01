import React, { useState } from 'react';
import { 
  ArrowLeft, 
  Layers, 
  Users, 
  Sparkles, 
  Play, 
  Calendar, 
  HelpCircle, 
  Key, 
  ArrowRight,
  Trophy,
  CheckCircle2,
  Clock,
  AlertCircle
} from 'lucide-react';
import { User } from '../../types';

interface MasterQuizLandingViewProps {
  user: User;
  onBack: () => void;
  onSelectIndividual: () => void;
  onSelectCreateRoom: () => void;
  onJoinRoom: (code: string, displayName: string) => void;
  onOpenHistory: () => void;
  isLoadingJoin?: boolean;
  externalError?: string;
}

export default function MasterQuizLandingView({
  user,
  onBack,
  onSelectIndividual,
  onSelectCreateRoom,
  onJoinRoom,
  onOpenHistory,
  isLoadingJoin,
  externalError
}: MasterQuizLandingViewProps) {
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState(user.name || user.email?.split('@')[0] || 'Student');
  const [joinError, setJoinError] = useState('');

  const activeError = joinError || externalError;

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError('');
    const cleanCode = roomCodeInput.trim().toUpperCase();
    if (!cleanCode) {
      setJoinError('Please enter a valid Master Quiz room code.');
      return;
    }
    if (!displayNameInput.trim()) {
      setJoinError('Please enter a display name to join.');
      return;
    }

    onJoinRoom(cleanCode, displayNameInput.trim());
  };

  return (
    <div className="min-h-screen bg-[#F7F2E9] text-[#222222] dark:bg-[#222222] dark:text-[#F7F2E9] p-4 sm:p-6 md:p-8 animate-fade-in">
      <div className="max-w-4xl mx-auto space-y-8">
        
        {/* Top bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] hover:bg-[#F0EFEC] dark:hover:bg-[#333333] text-xs font-semibold text-[#171613] dark:text-[#F7F2E9] transition-all cursor-pointer shadow-2xs"
            >
              <ArrowLeft className="w-4 h-4 text-[#7C4DEF]" />
              <span>Return to Dashboard</span>
            </button>

            <button
              type="button"
              onClick={onOpenHistory}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] hover:bg-[#F0EFEC] dark:hover:bg-[#333333] text-xs font-semibold text-[#171613] dark:text-[#F7F2E9] transition-all cursor-pointer shadow-2xs"
            >
              <Clock className="w-4 h-4 text-[#7C4DEF]" />
              <span>Room History</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#E9DFFF] dark:bg-[#38285C] border border-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF] font-bold text-xs">
            <Trophy className="w-3.5 h-3.5" />
            <span>Master Quiz Platform</span>
          </div>
        </div>

        {/* Hero Section */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 sm:p-10 shadow-xs text-left space-y-3 relative overflow-hidden">
          <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-gradient-to-l from-[#E9DFFF]/30 dark:from-[#7C4DEF]/10 to-transparent pointer-events-none hidden md:block" />
          
          <span className="text-xs font-bold text-[#7C4DEF] uppercase tracking-wider block">
            Comprehensive Quiz Engine
          </span>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-[#171613] dark:text-[#F7F2E9] tracking-tight">
            Master Quiz
          </h1>
          <p className="text-sm sm:text-base text-[#625F58] dark:text-[#D8D2C5] max-w-2xl leading-relaxed">
            Test your knowledge individually or challenge others in a live quiz competition.
            Generate 25 or 50 question assessments across your saved study notes.
          </p>
        </div>

        {/* Quick Room History Access Banner */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF]/50 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all text-left">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#E9DFFF] dark:bg-[#38285C] text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#7C4DEF]/20 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[#171613] dark:text-[#F7F2E9]">Quiz Room History</h3>
              <p className="text-[11px] text-[#625F58] dark:text-[#D8D2C5]">Track and reopen created quiz rooms or competitions you joined.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenHistory}
            className="px-4 py-2.5 rounded-xl bg-[#FCF8F5] dark:bg-[#333333] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] hover:bg-[#7C4DEF] hover:text-white dark:hover:bg-[#7C4DEF] text-xs font-bold text-[#171613] dark:text-[#F7F2E9] transition-all cursor-pointer shadow-2xs shrink-0 flex items-center justify-center gap-2 self-start sm:self-auto"
          >
            <span>View Room History</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Quick Join Room Card */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#171613] dark:text-[#F7F2E9] uppercase tracking-wider">
            <Key className="w-4 h-4 text-[#7C4DEF]" />
            <span>Have a Room Code? Join Live Competition</span>
          </div>

          {activeError && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 flex items-start gap-2.5 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
              <div className="flex-1">
                <span className="font-bold block">Room Notice</span>
                <span>{activeError}</span>
              </div>
            </div>
          )}

          <form onSubmit={handleJoinSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              placeholder="Enter Room Code (e.g. MQ-8F32A)"
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              className="px-4 py-3 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#222222] text-xs font-bold font-mono tracking-wider text-[#171613] dark:text-[#F7F2E9] placeholder:text-[#8A867D] dark:placeholder:text-[#A8A499] focus:border-[#7C4DEF] outline-none"
            />

            <input
              type="text"
              placeholder="Your Display Name"
              value={displayNameInput}
              onChange={(e) => setDisplayNameInput(e.target.value)}
              className="px-4 py-3 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#222222] text-xs font-semibold text-[#171613] dark:text-[#F7F2E9] placeholder:text-[#8A867D] dark:placeholder:text-[#A8A499] focus:border-[#7C4DEF] outline-none"
            />

            <button
              type="submit"
              disabled={isLoadingJoin}
              className="py-3 px-5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold transition-all shadow-2xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <span>{isLoadingJoin ? 'Joining Room...' : 'Join Competition'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {joinError && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold">{joinError}</p>
          )}
        </div>

        {/* Two Main Choices */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* CHOICE A: Individual Quiz */}
          <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] rounded-2xl p-6 sm:p-8 shadow-xs text-left flex flex-col justify-between transition-all group">
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#E9DFFF] dark:bg-[#38285C] text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#7C4DEF]/30 flex items-center justify-center">
                <Layers className="w-6 h-6" />
              </div>

              <span className="text-[11px] font-bold text-[#7C4DEF] uppercase tracking-wider block">
                Solo Assessment Mode
              </span>

              <h2 className="text-xl font-bold text-[#171613] dark:text-[#F7F2E9] group-hover:text-[#7C4DEF] transition-colors">
                A. Individual Quiz
              </h2>

              <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#D8D2C5] leading-relaxed">
                Generate and solve a custom 25 or 50 question assessment from your saved study notes or folder collections.
              </p>

              <ul className="space-y-2 text-xs text-[#625F58] dark:text-[#D8D2C5] font-medium pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Choose Folder or Select Multiple Notes (min 2)</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>25 or 50 Question Depth</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Instant topic breakdown & downloadable personal PDF report</span>
                </li>
              </ul>
            </div>

            <div className="pt-6">
              <button
                type="button"
                onClick={onSelectIndividual}
                className="w-full py-3.5 px-5 rounded-xl bg-[#FCF8F5] dark:bg-[#333333] border border-[#E5DACE] dark:border-[#383838] group-hover:border-[#7C4DEF] group-hover:bg-[#7C4DEF] group-hover:text-white dark:group-hover:bg-[#7C4DEF] text-xs font-bold text-[#171613] dark:text-[#F7F2E9] transition-all cursor-pointer flex items-center justify-center gap-2 shadow-2xs"
              >
                <span>Start Individual Quiz</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* CHOICE B: Create a Room */}
          <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] rounded-2xl p-6 sm:p-8 shadow-xs text-left flex flex-col justify-between transition-all group">
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#E9DFFF] dark:bg-[#38285C] text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#7C4DEF]/30 flex items-center justify-center">
                <Users className="w-6 h-6" />
              </div>

              <span className="text-[11px] font-bold text-[#7C4DEF] uppercase tracking-wider block">
                Multiplayer Competition Mode
              </span>

              <h2 className="text-xl font-bold text-[#171613] dark:text-[#F7F2E9] group-hover:text-[#7C4DEF] transition-colors">
                B. Create a Room
              </h2>

              <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#D8D2C5] leading-relaxed">
                Host an instant or scheduled live competition for multiple students via a room code or invitation link.
              </p>

              <ul className="space-y-2 text-xs text-[#625F58] dark:text-[#D8D2C5] font-medium pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Instant or Scheduled Room (up to 10 days ahead)</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Unique 6-char Room Code & Shareable Joining Link</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Live Rankings, Leaderboard & Exportable Ranking Report</span>
                </li>
              </ul>
            </div>

            <div className="pt-6">
              <button
                type="button"
                onClick={onSelectCreateRoom}
                className="w-full py-3.5 px-5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 shadow-2xs"
              >
                <span>Create a Quiz Room</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}

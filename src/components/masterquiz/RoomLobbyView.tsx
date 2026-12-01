import React, { useState, useEffect } from 'react';
import { 
  Users, 
  Copy, 
  Check, 
  Share2, 
  Play, 
  Clock, 
  Calendar, 
  Crown, 
  Sparkles, 
  ArrowLeft, 
  Loader2,
  AlertCircle
} from 'lucide-react';
import { MasterQuizRoom } from './MasterQuizTypes';
import { User } from '../../types';

interface RoomLobbyViewProps {
  room: MasterQuizRoom;
  user: User;
  onStartQuiz: () => void;
  onRefreshRoomState: () => void;
  onLeaveRoom: () => void;
  isLoading: boolean;
}

export default function RoomLobbyView({
  room,
  user,
  onStartQuiz,
  onRefreshRoomState,
  onLeaveRoom,
  isLoading
}: RoomLobbyViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [countdownText, setCountdownText] = useState('');

  const isHost = user.id === room.hostUserId || user.email === room.hostUserId || user.name === room.hostName;

  // Poll room state every 2 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      onRefreshRoomState();
    }, 2500);
    return () => clearInterval(interval);
  }, []);

  // Scheduled countdown timer
  useEffect(() => {
    if (room.roomType !== 'scheduled' || !room.scheduledStartTime) return;

    const updateCountdown = () => {
      const scheduledMs = new Date(room.scheduledStartTime!).getTime();
      const nowMs = Date.now();
      const diffMs = scheduledMs - nowMs;

      if (diffMs <= 0) {
        setCountdownText('Quiz is ready to start!');
      } else {
        const totalSecs = Math.floor(diffMs / 1000);
        const days = Math.floor(totalSecs / 86400);
        const hrs = Math.floor((totalSecs % 86400) / 3600);
        const mins = Math.floor((totalSecs % 3600) / 60);
        const secs = totalSecs % 60;

        let str = '';
        if (days > 0) str += `${days}d `;
        if (hrs > 0 || days > 0) str += `${hrs}h `;
        str += `${mins}m ${secs}s`;
        setCountdownText(str);
      }
    };

    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [room.scheduledStartTime, room.roomType]);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(room.code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyLink = () => {
    const url = room.joiningUrl || `${window.location.origin}/?room=${room.code}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#F7F2E9] text-[#222222] dark:bg-[#222222] dark:text-[#F7F2E9] p-4 sm:p-6 md:p-8 animate-fade-in">
      <div className="max-w-3xl mx-auto space-y-6">
        
        {/* Top bar */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FFFFFF] border border-[#E5DACE] dark:bg-[#2A2A2A] dark:border-[#383838] dark:text-[#F7F2E9] dark:hover:bg-[#383838] hover:border-rose-300 hover:bg-rose-50 text-xs font-semibold text-[#171613] transition-all cursor-pointer shadow-2xs"
          >
            <ArrowLeft className="w-4 h-4 text-[#8A867D] dark:text-[#D8D2C5]" />
            <span>Leave Lobby</span>
          </button>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#E9DFFF] dark:bg-[#38285C] border border-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#B692FF] font-bold text-xs">
            <span className="w-2 h-2 rounded-full bg-[#7C4DEF] dark:bg-[#9B72FF] animate-ping" />
            <span>Lobby Active · Code: {room.code}</span>
          </div>
        </div>

        {/* Room Header Card */}
        <div className="bg-[#FFFFFF] border border-[#E5DACE] dark:bg-[#2A2A2A] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5DACE] dark:border-[#383838] pb-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#7C4DEF] dark:text-[#B692FF] block mb-1">
                {room.roomType === 'scheduled' ? 'Scheduled Master Quiz Room' : 'Instant Master Quiz Competition'}
              </span>
              <h1 className="text-xl sm:text-2xl font-bold text-[#171613] dark:text-[#F7F2E9] tracking-tight">
                {room.title || 'Master Quiz Competition'}
              </h1>
              <p className="text-xs text-[#625F58] dark:text-[#D8D2C5] mt-1">
                Host: <span className="font-bold text-[#171613] dark:text-[#F7F2E9]">{room.hostName}</span> · {room.questionCount} Questions
              </p>
            </div>

            {/* Room Code Box */}
            <div className="p-3 bg-[#FCF8F5] border border-[#E5DACE] dark:bg-[#222222] dark:border-[#383838] rounded-xl text-center shrink-0 min-w-[160px]">
              <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#D8D2C5] block mb-0.5">Room Code</span>
              <span className="text-2xl font-black font-mono tracking-widest text-[#7C4DEF] dark:text-[#B692FF] block">
                {room.code}
              </span>
            </div>
          </div>

          {/* Share Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleCopyCode}
              className="px-4 py-2.5 rounded-xl bg-[#FCF8F5] border border-[#E5DACE] dark:bg-[#222222] dark:border-[#383838] dark:text-[#F7F2E9] hover:border-[#7C4DEF] text-xs font-bold text-[#171613] transition-all cursor-pointer flex items-center gap-2 shadow-2xs"
            >
              {copiedCode ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-4 h-4 text-[#7C4DEF] dark:text-[#B692FF]" />}
              <span>{copiedCode ? 'Code Copied!' : 'Copy Room Code'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyLink}
              className="px-4 py-2.5 rounded-xl bg-[#E9DFFF]/50 border border-[#7C4DEF]/30 dark:bg-[#38285C] dark:text-[#B692FF] hover:bg-[#E9DFFF] text-xs font-bold text-[#7C4DEF] transition-all cursor-pointer flex items-center gap-2 shadow-2xs"
            >
              {copiedLink ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Share2 className="w-4 h-4 text-[#7C4DEF] dark:text-[#B692FF]" />}
              <span>{copiedLink ? 'Link Copied!' : 'Copy Invitation Link'}</span>
            </button>
          </div>
        </div>

        {/* Scheduled Start Banner */}
        {room.roomType === 'scheduled' && room.scheduledStartTime && (
          <div className="p-4 bg-[#FFFBEB] border border-[#FCD34D] dark:bg-[#3D3000] dark:border-[#856404] rounded-2xl flex items-center gap-3 text-left">
            <Calendar className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <strong className="block text-xs font-bold text-amber-950 dark:text-amber-100">
                Scheduled Start: {new Date(room.scheduledStartTime).toLocaleString()}
              </strong>
              <span className="text-xs text-amber-800 dark:text-amber-200 font-semibold mt-0.5 block">
                Time Remaining: {countdownText || 'Calculating...'}
              </span>
            </div>
          </div>
        )}

        {/* Source Material Badge */}
        {room.sourceNoteTitles && room.sourceNoteTitles.length > 0 && (
          <div className="p-4 bg-[#FFFFFF] border border-[#E5DACE] dark:bg-[#2A2A2A] dark:border-[#383838] rounded-2xl text-left space-y-2 shadow-xs">
            <span className="text-xs font-bold uppercase tracking-wider text-[#625F58] dark:text-[#D8D2C5] block">
              Source Material Notes ({room.sourceNoteTitles.length})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {room.sourceNoteTitles.map((t, idx) => (
                <span key={idx} className="px-2.5 py-1 rounded-lg bg-[#FCF8F5] border border-[#E5DACE] dark:bg-[#222222] dark:border-[#383838] dark:text-[#F7F2E9] text-xs text-[#171613] font-medium">
                  📄 {t}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Live Participants Section */}
        <div className="bg-[#FFFFFF] border border-[#E5DACE] dark:bg-[#2A2A2A] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5DACE] dark:border-[#383838] pb-3">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#7C4DEF] dark:text-[#B692FF]" />
              <h3 className="text-sm font-bold text-[#171613] dark:text-[#F7F2E9]">
                Joined Participants ({room.participants?.length || 0})
              </h3>
            </div>
            <span className="text-xs text-[#625F58] dark:text-[#D8D2C5] font-medium animate-pulse">
              Live updates active
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {room.participants && room.participants.length > 0 ? (
              room.participants.map((p, idx) => {
                const isHostUser = p.userId === room.hostUserId || p.displayName === room.hostName;
                return (
                  <div
                    key={p.userId || idx}
                    className="p-3.5 rounded-xl bg-[#FCF8F5] border border-[#E5DACE] dark:bg-[#222222] dark:border-[#383838] flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-[#E9DFFF] dark:bg-[#38285C] text-[#7C4DEF] dark:text-[#B692FF] font-bold text-xs flex items-center justify-center shrink-0">
                        {p.displayName ? p.displayName[0].toUpperCase() : 'P'}
                      </div>
                      <span className="text-xs font-bold text-[#171613] dark:text-[#F7F2E9] truncate">
                        {p.displayName}
                      </span>
                    </div>

                    {isHostUser && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 dark:bg-[#3D3000] dark:border-[#856404] text-amber-800 dark:text-amber-200 text-[10px] font-bold shrink-0 flex items-center gap-1">
                        <Crown className="w-3 h-3 text-amber-600 dark:text-amber-400" /> Host
                      </span>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="col-span-full p-6 text-center text-xs text-[#625F58] dark:text-[#D8D2C5]">
                Waiting for students to enter the room...
              </div>
            )}
          </div>
        </div>

        {/* Host Controls vs Waiting Message */}
        <div className="pt-2">
          {isHost ? (
            <button
              type="button"
              onClick={onStartQuiz}
              disabled={isLoading}
              className="w-full py-4 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-sm transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-[0.99]"
            >
              {isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  <Play className="w-5 h-5 fill-current" />
                  <span>Start Master Quiz Competition Now</span>
                </>
              )}
            </button>
          ) : (
            <div className="p-4 bg-[#E9DFFF]/40 border border-[#7C4DEF]/30 dark:bg-[#38285C]/50 rounded-2xl text-center space-y-1">
              <span className="text-xs font-bold text-[#7C4DEF] dark:text-[#B692FF] block flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Waiting for host ({room.hostName}) to start the quiz...
              </span>
              <span className="text-[11px] text-[#625F58] dark:text-[#D8D2C5]">
                The quiz will launch automatically on your screen as soon as the host starts.
              </span>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

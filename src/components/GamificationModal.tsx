import React, { useState, useEffect } from 'react';
import { User } from '../types';
import { 
  X, 
  Award, 
  Flame, 
  Zap, 
  Trophy, 
  Calendar, 
  CheckCircle, 
  Sparkles, 
  Star, 
  TrendingUp, 
  Loader2 
} from 'lucide-react';

interface GamificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  onUpdateUser: (updatedUser: User) => void;
}

export default function GamificationModal({
  isOpen,
  onClose,
  user,
  onUpdateUser
}: GamificationModalProps) {
  if (!isOpen) return null;

  const [loading, setLoading] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkinMsg, setCheckinMsg] = useState<string | null>(null);
  const [status, setStatus] = useState<any>({
    xp: user.xp || user.totalXp || 0,
    level: user.level || 1,
    currentStreak: user.currentStreak ?? 0,
    longestStreak: user.longestStreak ?? 0,
    todayXp: user.todayXp || 0,
    weeklyXp: user.weeklyXp || 0,
    badges: user.badges || []
  });

  useEffect(() => {
    fetchGamificationStatus();
    const handleSync = () => {
      fetchGamificationStatus();
    };
    window.addEventListener('sync-gamification', handleSync);
    return () => {
      window.removeEventListener('sync-gamification', handleSync);
    };
  }, [user.id]);

  const fetchGamificationStatus = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token') || '';
      const localDate = new Date().toLocaleDateString('en-CA');
      const res = await fetch('/api/gamification/status', {
        headers: { 
          'Authorization': `Bearer ${token}`,
          'X-Client-Date': localDate
        }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.gamification) {
          setStatus(data.gamification);
        }
      }
    } catch (err) {
      console.error("Failed to load gamification status:", err);
    } finally {
      setLoading(false);
    }
  };

  const [restoring, setRestoring] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState<string | null>(null);
  const [showXpAnim, setShowXpAnim] = useState(false);

  const handleRestoreStreak = async () => {
    setRestoring(true);
    setRestoreMsg(null);
    try {
      const token = localStorage.getItem('token') || '';
      const localDate = new Date().toLocaleDateString('en-CA');
      const res = await fetch('/api/gamification/restore-streak', {
        method: 'POST',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'X-Client-Date': localDate
        }
      });
      const data = await res.json();
      if (res.ok) {
        setRestoreMsg("✓ Streak successfully restored!");
        await fetchGamificationStatus();
        window.dispatchEvent(new Event('sync-gamification'));
      } else {
        setRestoreMsg(data.error || "Failed to restore streak.");
      }
    } catch (err) {
      setRestoreMsg("Network error restoring streak.");
    } finally {
      setRestoring(false);
    }
  };

  const handleDailyCheckin = async () => {
    if (checkingIn || status.hasCheckedInToday) return;
    setCheckingIn(true);
    setCheckinMsg(null);
    try {
      const token = localStorage.getItem('token') || '';
      const localDate = new Date().toLocaleDateString('en-CA');
      const res = await fetch('/api/gamification/daily-checkin', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'X-Client-Date': localDate
        },
        body: JSON.stringify({ clientDate: localDate })
      });
      const data = await res.json();
      if (res.ok) {
        setCheckinMsg(data.message || "✓ Daily check-in complete! +10 XP awarded.");
        setShowXpAnim(true);
        setTimeout(() => setShowXpAnim(false), 2500);
        if (data.user) {
          onUpdateUser(data.user);
        }
        await fetchGamificationStatus();
        window.dispatchEvent(new Event('sync-gamification'));
      } else {
        setCheckinMsg(data.error || "Already checked in today.");
        await fetchGamificationStatus();
      }
    } catch (err) {
      setCheckinMsg("Network error performing check-in. Please retry.");
    } finally {
      setCheckingIn(false);
    }
  };

  // Exact old XP calculations preserved
  const level = status.level || user.level || 1;
  const currentXp = status.xp || status.totalXp || user.xp || user.totalXp || 0;

  const getXpForLevel = (lvl: number): number => {
    if (lvl <= 1) return 0;
    if (lvl === 2) return 500;
    if (lvl === 3) return 1200;
    if (lvl === 4) return 2200;
    return 2200 + (lvl - 4) * 1300;
  };

  const prevLevelXp = getXpForLevel(level);
  const nextLevelXp = getXpForLevel(level + 1);
  const levelRange = Math.max(1, nextLevelXp - prevLevelXp);
  const xpInCurrentLevel = Math.max(0, currentXp - prevLevelXp);
  const progressPercent = Math.min(100, Math.max(0, Math.round((xpInCurrentLevel / levelRange) * 100)));
  const xpNeeded = Math.max(0, nextLevelXp - currentXp);

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 sm:p-6 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div 
        className="relative w-full max-w-lg bg-[#26241F] border border-[#3B372F] rounded-3xl shadow-[0_20px_50px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden flex flex-col max-h-[92vh] text-left"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#3B372F] bg-[#211F1B]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center shadow-sm">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#F4F0E8] tracking-tight">Study Mastery & XP</h2>
              <p className="text-xs text-[#B7AE9E]">Track your daily learning consistency, level, and study streaks</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#A69D8D] hover:text-[#F4F0E8] hover:bg-[#302D26] rounded-xl transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Level & Progress Hero Card */}
          <div className="p-5 rounded-2xl bg-[#211F1B] border border-[#3B372F] shadow-[0_4px_16px_rgba(0,0,0,0.2),inset_0_1px_0_rgba(255,255,255,0.04)] relative overflow-hidden">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#7C4DEF] text-white font-extrabold text-lg flex items-center justify-center shadow-[0_4px_12px_rgba(124,77,239,0.3),inset_0_1px_0_rgba(255,255,255,0.2)]">
                  {level}
                </div>
                <div>
                  <span className="text-[10px] text-[#A69D8D] uppercase font-mono tracking-wider">Current Rank</span>
                  <h3 className="text-base font-extrabold text-[#F4F0E8]">
                    {level === 1 ? 'Novice Scholar' : level === 2 ? 'Apprentice Thinker' : level === 3 ? 'Master Learner' : 'Elite Polymath'}
                  </h3>
                </div>
              </div>

              <div className="text-right">
                <span className="text-[10px] text-[#A69D8D] uppercase font-mono tracking-wider">Total XP</span>
                <div className="text-xl font-black text-amber-400 flex items-center justify-end gap-1">
                  <Zap className="w-4 h-4 fill-amber-400" />
                  <span>{currentXp}</span>
                </div>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-mono text-[#A69D8D]">
                <span>{xpInCurrentLevel} / {levelRange} XP</span>
                <span className="text-[#C3B1FF] font-bold">{progressPercent}%</span>
              </div>
              <div className="w-full h-2.5 bg-[#171613] rounded-full overflow-hidden border border-[#3B372F]">
                <div 
                  className="h-full bg-gradient-to-r from-[#7C4DEF] to-emerald-400 rounded-full transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <p className="text-[10px] text-[#A69D8D] text-right pt-0.5">
                {xpNeeded > 0 ? `${xpNeeded} XP needed for Level ${level + 1}` : 'Maximum level achieved!'}
              </p>
            </div>
          </div>

          {/* Quick Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#211F1B] border border-[#3B372F] shadow-sm text-left">
              <div className="flex items-center gap-1.5 text-[#A69D8D] text-[11px] mb-1">
                <Flame className="w-3.5 h-3.5 text-rose-400" />
                <span>Your Active Streak</span>
              </div>
              <div className="text-xl font-bold text-[#F4F0E8]">
                {status.currentStreak ?? 0} {(status.currentStreak ?? 0) === 1 ? 'day' : 'days'}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#211F1B] border border-[#3B372F] shadow-sm text-left">
              <div className="flex items-center gap-1.5 text-[#A69D8D] text-[11px] mb-1">
                <Star className="w-3.5 h-3.5 text-amber-400" />
                <span>Today's XP</span>
              </div>
              <div className="text-xl font-bold text-[#F4F0E8]">
                +{status.todayXp || 0}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#211F1B] border border-[#3B372F] shadow-sm text-left col-span-2 sm:col-span-1">
              <div className="flex items-center gap-1.5 text-[#A69D8D] text-[11px] mb-1">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                <span>Your Personal Best</span>
              </div>
              <div className="text-xl font-bold text-[#F4F0E8]">
                {status.longestStreak ?? 0} days
              </div>
            </div>
          </div>

          {/* Global Platform Best Streak Banner */}
          <div className="p-3.5 rounded-2xl bg-amber-500/5 border border-amber-500/20 shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/25 flex items-center justify-center shrink-0">
                <Trophy className="w-4 h-4" />
              </div>
              <div className="text-left">
                <span className="text-[10px] text-amber-300 font-extrabold uppercase tracking-wider block">Global Best Streak</span>
                {status.globalBestStreak?.hasBestStreak ? (
                  <p className="text-xs font-semibold text-[#F4F0E8]">
                    <span className="text-amber-400 font-bold">{status.globalBestStreak.displayName}</span>
                    <span className="text-[#A69D8D] text-[11px] ml-1.5 font-normal">({status.globalBestStreak.streak} consecutive active days)</span>
                  </p>
                ) : (
                  <p className="text-xs text-[#A69D8D]">No active streaks recorded yet. Start yours today!</p>
                )}
              </div>
            </div>
            {status.globalBestStreak?.hasBestStreak && (
              <div className="text-right shrink-0">
                <span className="text-xs font-mono font-black text-amber-400 bg-amber-400/10 px-2.5 py-1 rounded-lg border border-amber-400/20">
                  {status.globalBestStreak.streak}d 🔥
                </span>
              </div>
            )}
          </div>

          {/* Broken Streak Alert & Monthly Restore CTA */}
          {status.isStreakBroken && (
            <div className="p-4 rounded-2xl bg-rose-950/20 border border-rose-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-left">
              <div>
                <h4 className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-rose-400" />
                  <span>Streak Lapsed ({status.brokenStreakCount ?? 0} Days)</span>
                </h4>
                <p className="text-[11px] text-[#A69D8D] mt-0.5">
                  {status.restoresRemaining > 0 
                    ? `You have ${status.restoresRemaining} of 2 monthly restore(s) available this calendar month.` 
                    : `Monthly restore limit reached (2 of 2 used this month).`}
                </p>
              </div>

              <button
                type="button"
                onClick={handleRestoreStreak}
                disabled={restoring || (status.restoresRemaining ?? 0) <= 0}
                className="py-1.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-all shadow-md shadow-rose-600/20 flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {restoring ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                <span>Restore Streak</span>
              </button>
            </div>
          )}

          {restoreMsg && (
            <div className="p-2.5 rounded-xl bg-[#302D26] border border-[#7C4DEF]/30 text-[#C3B1FF] text-xs text-center">
              {restoreMsg}
            </div>
          )}

          {/* Daily Study Check-in CTA (Locked after claim) */}
          <div className="p-4 rounded-2xl bg-[#211F1B] border border-[#3B372F] shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-left">
            <div>
              <h4 className="text-xs font-bold text-[#F4F0E8] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#C3B1FF]" />
                <span>Daily Study Check-in</span>
              </h4>
              <p className="text-[11px] text-[#A69D8D] mt-0.5">
                {status.hasCheckedInToday 
                  ? "You have already completed today's check-in! Return tomorrow for your next reward."
                  : "Check in each day to record attendance and earn +10 XP."}
              </p>
            </div>

            <div className="relative shrink-0">
              {showXpAnim && (
                <div className="absolute -top-10 left-1/2 -translate-x-1/2 bg-gradient-to-r from-amber-500 to-orange-500 text-white font-black text-xs px-3 py-1 rounded-full shadow-lg shadow-orange-500/40 animate-bounce pointer-events-none z-20 whitespace-nowrap">
                  +10 XP 🎉
                </div>
              )}
              <button
                type="button"
                onClick={handleDailyCheckin}
                disabled={checkingIn || status.hasCheckedInToday}
                className={`py-2 px-3.5 rounded-xl font-semibold text-xs transition-all flex items-center gap-1.5 shrink-0 ${
                  status.hasCheckedInToday 
                    ? "bg-[#302D26] text-[#A69D8D] border border-[#3B372F] cursor-not-allowed opacity-80" 
                    : "bg-[#7C4DEF] hover:bg-[#6A3DE8] text-white shadow-[0_2px_8px_rgba(124,77,239,0.3),inset_0_1px_0_rgba(255,255,255,0.15)] cursor-pointer disabled:opacity-50 active:translate-y-px"
                }`}
              >
                {checkingIn ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : status.hasCheckedInToday ? (
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{status.hasCheckedInToday ? "Checked in today" : "Claim +10 XP"}</span>
              </button>
            </div>
          </div>

          {checkinMsg && (
            <div className="p-2.5 rounded-xl bg-emerald-950/20 border border-emerald-500/30 text-emerald-300 text-xs text-center">
              {checkinMsg}
            </div>
          )}

          {/* Earned Badges Section */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-[#B7AE9E] uppercase tracking-wider font-mono">
              Earned Badges & Milestones
            </h4>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { name: 'Study Starter', desc: 'Generated first study note', icon: Sparkles, color: 'text-amber-400' },
                { name: 'Quiz Apprentice', desc: 'Completed conceptual quiz', icon: CheckCircle, color: 'text-emerald-400' },
                { name: 'Mind Mapper', desc: 'Explored concept tree view', icon: Zap, color: 'text-[#C3B1FF]' },
                { name: 'Daily Dedication', desc: 'Consistent active review', icon: Flame, color: 'text-rose-400' }
              ].map((badge, idx) => {
                const Icon = badge.icon;
                return (
                  <div key={idx} className="p-3 rounded-xl bg-[#211F1B] border border-[#3B372F] hover:border-[#7C4DEF]/40 hover:bg-[#302D26] transition-all flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-[#171613] border border-[#3B372F] flex items-center justify-center shrink-0">
                      <Icon className={`w-4 h-4 ${badge.color}`} />
                    </div>
                    <div className="min-w-0">
                      <h5 className="text-xs font-bold text-[#F4F0E8] truncate">{badge.name}</h5>
                      <p className="text-[10px] text-[#A69D8D] truncate">{badge.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

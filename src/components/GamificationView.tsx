import React, { useState, useEffect } from 'react';
import { 
  Trophy, 
  Zap, 
  Flame, 
  Lock, 
  Award, 
  BookOpen, 
  CheckCircle2, 
  Bell, 
  Clock, 
  Coins, 
  ArrowRight, 
  X,
  ThumbsUp,
  AlertCircle,
  CheckCircle,
  Loader2,
  Sparkles,
  Star,
  TrendingUp
} from 'lucide-react';
import { User } from '../types';

interface GamificationViewProps {
  user: User;
  onUpdateUser: (updatedUser: User) => void;
  setActiveTab: (tab: any) => void;
}

export function GamificationView({ user, onUpdateUser, setActiveTab }: GamificationViewProps) {
  const [prefLoading, setPrefLoading] = useState(false);
  const [selectedBadge, setSelectedBadge] = useState<any | null>(null);
  
  // Confetti particles for celebrations
  const [particles, setParticles] = useState<any[]>([]);
  const [showXpAnim, setShowXpAnim] = useState(false);

  // Calculate XP progress
  const level = user.level || 1;
  const currentXp = user.xp || user.totalXp || 0;
  
  const getXpForLevel = (lvl: number): number => {
    if (lvl <= 1) return 0;
    if (lvl === 2) return 500;
    if (lvl === 3) return 1200;
    if (lvl === 4) return 2200;
    return 2200 + (lvl - 4) * 1300;
  };

  const prevLevelXp = getXpForLevel(level);
  const nextLevelXp = getXpForLevel(level + 1);
  const levelRange = nextLevelXp - prevLevelXp;
  const xpInCurrentLevel = currentXp - prevLevelXp;
  const progressPercent = Math.min(100, Math.max(0, (xpInCurrentLevel / levelRange) * 100));

  // Notification toggles
  const [notifPref, setNotifPref] = useState(user.notificationPreferences || {
    morning: true,
    afternoon: true,
    evening: true
  });

  const [checkingIn, setCheckingIn] = useState(false);
  const [checkedInToday, setCheckedInToday] = useState(Boolean(user.hasCheckedInToday));
  const [globalBestStreak, setGlobalBestStreak] = useState<any>(user.globalBestStreak || null);
  const [loadingBestStreak, setLoadingBestStreak] = useState(true);
  const [checkinMessage, setCheckinMessage] = useState<string | null>(null);

  const fetchGamificationStatus = async () => {
    try {
      const token = localStorage.getItem('token') || user.id;
      if (!token) return;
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
          setCheckedInToday(Boolean(data.gamification.hasCheckedInToday));
          setGlobalBestStreak(data.gamification.globalBestStreak || null);
          onUpdateUser({
            ...user,
            xp: data.gamification.totalXp ?? user.xp,
            totalXp: data.gamification.totalXp ?? user.totalXp,
            todayXp: data.gamification.todayXp ?? user.todayXp,
            currentStreak: data.gamification.currentStreak ?? 0,
            longestStreak: data.gamification.longestStreak ?? 0,
            hasCheckedInToday: data.gamification.hasCheckedInToday,
            globalBestStreak: data.gamification.globalBestStreak
          });
        }
      }
    } catch (err) {
      console.warn("Failed to load gamification status:", err);
    } finally {
      setLoadingBestStreak(false);
    }
  };

  const handleDailyCheckin = async () => {
    if (checkingIn || checkedInToday) return;
    setCheckingIn(true);
    setCheckinMessage(null);
    try {
      const token = localStorage.getItem('token') || user.id;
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
        setCheckedInToday(true);
        setCheckinMessage("✓ Checked in today! +10 XP awarded.");
        setShowXpAnim(true);
        setTimeout(() => setShowXpAnim(false), 2500);
        triggerCelebration();
        if (data.updatedUser) {
          onUpdateUser(data.updatedUser);
        } else if (data.user) {
          onUpdateUser(data.user);
        }
        await fetchGamificationStatus();
        window.dispatchEvent(new Event('sync-gamification'));
      } else {
        if (data.alreadyCheckedIn || data.hasCheckedInToday) {
          setCheckedInToday(true);
          setCheckinMessage("Already checked in today.");
        } else {
          setCheckinMessage(data.error || "Unable to complete check-in.");
        }
        await fetchGamificationStatus();
      }
    } catch (err) {
      console.error("Daily checkin error:", err);
      setCheckinMessage("Network error performing check-in. Please retry.");
    } finally {
      setCheckingIn(false);
    }
  };

  useEffect(() => {
    fetchGamificationStatus();

    // Refresh user state from Supabase to ensure all unlocked badges are synced
    const token = localStorage.getItem('token') || user.id;
    fetch('/api/auth/current', {
      headers: { 'Authorization': `Bearer ${token}` }
    }).then(res => res.json()).then(data => {
      if (data && data.user) {
        onUpdateUser(data.user);
      }
    }).catch(() => null);

    const handleSync = () => {
      fetchGamificationStatus();
    };
    window.addEventListener('sync-gamification', handleSync);
    return () => {
      window.removeEventListener('sync-gamification', handleSync);
    };
  }, []);

  // Load preferences
  useEffect(() => {
    if (user.notificationPreferences) {
      setNotifPref(user.notificationPreferences);
    }
  }, [user.notificationPreferences]);

  // Streak Week Status (Monday to Sunday)
  const weekdays = [
    { label: 'M', value: 1, name: 'Monday' },
    { label: 'T', value: 2, name: 'Tuesday' },
    { label: 'W', value: 3, name: 'Wednesday' },
    { label: 'T', value: 4, name: 'Thursday' },
    { label: 'F', value: 5, name: 'Friday' },
    { label: 'S', value: 6, name: 'Saturday' },
    { label: 'S', value: 0, name: 'Sunday' }
  ];

  const currentDayOfWeek = new Date().getDay();
  const weeklyDaysActive = (user as any).weeklyDaysActive || [];

  // Toggle Preference
  const handleTogglePreference = async (key: 'morning' | 'afternoon' | 'evening') => {
    setPrefLoading(true);
    const updated = { ...notifPref, [key]: !notifPref[key] };
    setNotifPref(updated);

    try {
      const response = await fetch('/api/gamification/preferences', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${user.id}`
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
    } catch (err) {
      console.error('Failed to update notifications preferences:', err);
    } finally {
      setPrefLoading(false);
    }
  };

  // Launch celebration confetti
  const triggerCelebration = () => {
    const newParticles = Array.from({ length: 60 }).map((_, i) => ({
      id: i,
      x: Math.random() * 100, // percentage x
      y: 0, // starts at bottom or top
      size: Math.random() * 8 + 4,
      color: ['#a78bfa', '#ec4899', '#3b82f6', '#10b981', '#f59e0b', '#dc2626'][Math.floor(Math.random() * 6)],
      delay: Math.random() * 0.5,
      duration: Math.random() * 2 + 1.5,
      rotation: Math.random() * 360,
      direction: Math.random() > 0.5 ? 1 : -1
    }));
    setParticles(newParticles);
    setTimeout(() => {
      setParticles([]);
    }, 4000);
  };

  // Trigger once on load if XP is high as interactive feedback
  useEffect(() => {
    triggerCelebration();
  }, []);

  // Standard Badges Dictionary
  const badgeDefinitions = [
    { name: 'Century Learner', desc: 'Reach 100 XP total across study actions.', icon: '🏆', criteria: '100 XP' },
    { name: 'Millennium Learner', desc: 'Reach 1000 XP total to prove expert devotion.', icon: '🎓', criteria: '1000 XP' },
    { name: 'Early Bird', desc: 'Generate study material or Notes before 8:00 AM.', icon: '🌅', criteria: 'Study < 8 AM' },
    { name: 'Night Owl', desc: 'Generate study material or notes after 10:00 PM.', icon: '🦉', criteria: 'Study > 10 PM' },
    { name: 'Weekday Warrior', desc: 'Study on all 5 weekdays (Mon-Fri) in a single week.', icon: '⚔️', criteria: '5 Weekdays' },
    { name: 'Weekend Warrior', desc: 'Keep the study fires burning on Saturday & Sunday.', icon: '🔥', criteria: 'Sat & Sun Active' },
    { name: 'Master Mind', desc: 'Successfully generate 5 conceptual AI mind maps.', icon: '🧠', criteria: '5 Mind Maps' },
    { name: 'Topper Choice', desc: 'Devote yourself to reviewing 10 distinct flashcard sets.', icon: '✨', criteria: '10 Flashcard Sets' },
    { name: 'Perfect Score', desc: 'Get a flawless 100% score on any custom quiz.', icon: '🎯', criteria: '100% Score' },
    { name: 'Speed Demon', desc: 'Race through and complete a quiz in under 2 minutes.', icon: '⚡', criteria: 'Quiz < 2 Mins' }
  ];

  const earnedBadges = user.badges || [];

  return (
    <div className="space-y-8 animate-fade-in text-left pb-12 relative overflow-hidden" id="gamification-workspace">
      
      {/* Self-contained Confetti System */}
      {particles.length > 0 && (
        <div className="absolute inset-0 pointer-events-none z-50 overflow-hidden">
          {particles.map((p) => (
            <div
              key={p.id}
              className="absolute rounded-sm animate-confetti-fall"
              style={{
                left: `${p.x}%`,
                top: `-20px`,
                width: `${p.size}px`,
                height: `${p.size}px`,
                backgroundColor: p.color,
                opacity: 0.8,
                transform: `rotate(${p.rotation}deg)`,
                animation: `confetti-fall ${p.duration}s linear infinite`,
                animationDelay: `${p.delay}s`
              }}
            />
          ))}
        </div>
      )}

      {/* Styled inline animation rules */}
      <style>{`
        @keyframes confetti-fall {
          0% {
            transform: translateY(0) rotate(0deg);
            opacity: 1;
          }
          100% {
            transform: translateY(120vh) rotate(720deg);
            opacity: 0;
          }
        }
      `}</style>

      {/* Hero Header Area */}
      <div className="rounded-3xl border border-white/10 bg-[#121624]/75 backdrop-blur-xl shadow-2xl p-6 md:p-8 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-purple-600/10 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-pink-600/5 rounded-full blur-3xl -ml-20 -mb-20 pointer-events-none" />
        
        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-4 max-w-lg">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-xs font-black text-purple-300">
              <Trophy className="h-3.5 w-3.5 text-purple-400" /> EliteLearnX Study Gamification
            </div>
            
            <h2 className="text-3xl md:text-4xl font-black text-white tracking-tight leading-none">
              Level <span className="text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-pink-400 font-extrabold">{level}</span> Learner
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Earn experience points (XP) for generating study materials, completing quizzes, and staying on top of active recall daily. Let's make learning addictive!
            </p>

            {/* XP PROGRESS BAR */}
            <div className="space-y-2 pt-2">
              <div className="flex justify-between items-end text-xs">
                <span className="font-bold text-zinc-400">XP Progress</span>
                <span className="font-mono text-purple-300 font-bold">{xpInCurrentLevel} / {levelRange} XP ({Math.floor(progressPercent)}%)</span>
              </div>
              <div className="w-full h-4 bg-black/40 rounded-full border border-white/5 overflow-hidden p-0.5 relative">
                <div 
                  className="h-full bg-gradient-to-r from-purple-600 via-purple-500 to-pink-500 rounded-full transition-all duration-1000 ease-out shadow-lg shadow-purple-500/30"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-bold text-zinc-500">
                <span>LVL {level}</span>
                <span>LVL {level + 1} ({nextLevelXp} Total XP)</span>
              </div>
            </div>
          </div>

          {/* Quick Metrics Grid */}
          <div className="grid grid-cols-2 gap-3 min-w-[260px]">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-md p-4 flex flex-col justify-between hover:border-purple-500/30 transition-all">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold text-purple-300 uppercase tracking-widest">Active Streak</span>
                <Flame className="h-5 w-5 text-orange-500 fill-orange-500/20 animate-pulse" />
              </div>
              <div className="mt-2 text-left">
                <p className="text-3xl font-black text-white">{user.currentStreak || 0} <span className="text-xs font-bold text-zinc-500">days</span></p>
                <div className="flex items-center justify-between text-[10px] text-zinc-400 mt-1">
                  <span>Personal Best: {user.longestStreak || 0} days</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-md p-4 flex flex-col justify-between hover:border-purple-500/30 transition-all">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold text-purple-300 uppercase tracking-widest">Total XP</span>
                <Zap className="h-5 w-5 text-yellow-400 fill-yellow-400/10" />
              </div>
              <div className="mt-2 text-left">
                <p className="text-3xl font-black text-white">{user.totalXp || user.xp || 0}</p>
                <p className="text-[10px] text-zinc-400 mt-1">Today's XP: +{user.todayXp || 0}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* GLOBAL PLATFORM BEST STREAK BANNER */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent backdrop-blur-xl border border-amber-500/25 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-left">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/25 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-amber-300 font-extrabold uppercase tracking-wider">
                Platform Best Streak Leaderboard
              </span>
              <span className="text-[9px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full border border-amber-500/30 font-semibold">
                Live
              </span>
            </div>
            {loadingBestStreak ? (
              <p className="text-xs text-zinc-400 animate-pulse mt-0.5">Fetching authoritative best streak across students...</p>
            ) : globalBestStreak?.hasBestStreak ? (
              <p className="text-xs font-semibold text-white mt-0.5">
                Best Streak — <span className="text-amber-400 font-bold">{globalBestStreak.displayName}</span>
                <span className="text-zinc-400 text-[11px] ml-1.5 font-normal">({globalBestStreak.streak} consecutive active days)</span>
              </p>
            ) : (
              <p className="text-xs text-zinc-400 mt-0.5">No active streaks recorded yet across students. Start your daily study consistency today!</p>
            )}
          </div>
        </div>
        {globalBestStreak?.hasBestStreak && (
          <div className="shrink-0 flex items-center gap-2">
            <span className="text-xs font-mono font-black text-amber-400 bg-amber-400/10 px-3 py-1.5 rounded-xl border border-amber-400/20 shadow-sm">
              {globalBestStreak.streak}d Streak 🔥
            </span>
          </div>
        )}
      </div>

      {/* STREAK & COMPLIANCE GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Weekly Habit Heatmap */}
        <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#121624]/60 backdrop-blur-xl p-5 space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h4 className="text-sm font-black text-white flex items-center gap-2">
                <Flame className="h-4 w-4 text-orange-500" /> Weekly Streak Calendar
              </h4>
              <p className="text-[10px] text-zinc-400 mt-0.5">Study daily to unlock massive weekend streaks and +100 bonus XP</p>
            </div>
            <div className="relative flex items-center gap-2">
              {showXpAnim && (
                <div className="absolute -top-10 left-1/2 -translate-x-1/2 bg-gradient-to-r from-amber-500 to-orange-500 text-white font-black text-xs px-3 py-1 rounded-full shadow-lg shadow-orange-500/40 animate-bounce pointer-events-none z-20 whitespace-nowrap">
                  +10 XP 🎉
                </div>
              )}
              <button 
                onClick={handleDailyCheckin}
                disabled={checkingIn || checkedInToday}
                className={`text-[10px] font-black px-3 py-1.5 rounded-lg shadow-md transition-all flex items-center gap-1.5 ${
                  checkedInToday
                    ? "bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 cursor-not-allowed opacity-90"
                    : "bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 border border-orange-400/30 text-white shadow-orange-500/20 active:scale-95 cursor-pointer disabled:opacity-50"
                }`}
              >
                {checkingIn ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : checkedInToday ? (
                  <CheckCircle className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Flame className="h-3.5 w-3.5 text-yellow-200 fill-yellow-200 animate-pulse" />
                )}
                <span>{checkingIn ? "Checking In..." : checkedInToday ? "Checked in today" : "Claim Today's Streak 🔥"}</span>
              </button>
              <button 
                onClick={triggerCelebration}
                className="text-[10px] font-black text-purple-400 bg-purple-500/10 border border-purple-500/20 px-2.5 py-1.5 rounded-lg hover:bg-purple-500/20 active:scale-95 transition-all cursor-pointer"
              >
                🎉
              </button>
            </div>
          </div>
          {checkinMessage && (
            <div className="p-2.5 rounded-xl bg-emerald-950/40 backdrop-blur-sm border border-emerald-500/30 text-emerald-300 text-xs text-center">
              {checkinMessage}
            </div>
          )}

          <div className="grid grid-cols-7 gap-2 pt-2">
            {weekdays.map((day) => {
              const isActive = weeklyDaysActive.includes(day.value);
              const isToday = currentDayOfWeek === day.value;

              return (
                <div 
                  key={day.value}
                  className={`flex flex-col items-center p-3 rounded-xl border transition-all ${
                    isActive
                      ? 'border-orange-500/30 bg-orange-500/10 text-orange-400 shadow-md shadow-orange-500/5'
                      : isToday
                      ? 'border-purple-500/40 bg-purple-500/5 text-purple-300'
                      : 'border-white/5 bg-white/2 text-zinc-500'
                  }`}
                >
                  <span className="text-[10px] font-black uppercase tracking-wider">{day.label}</span>
                  <div className="mt-3 flex items-center justify-center h-8 w-8 rounded-full">
                    {isActive ? (
                      <Flame className="h-6 w-6 text-orange-500 fill-orange-500/20" />
                    ) : (
                      <CheckCircle2 className={`h-5 w-5 ${isToday ? 'text-purple-500/50' : 'text-zinc-800'}`} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Level Up Reward Card */}
        <div className="rounded-2xl border border-white/10 bg-[#121624]/60 backdrop-blur-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h4 className="text-sm font-black text-white flex items-center gap-2">
              <Coins className="h-4 w-4 text-yellow-500" /> Level Up Incentives
            </h4>
            <p className="text-[10px] text-zinc-400 mt-0.5">Reach milestone study tiers to gain automatic bonus credits</p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between p-2 rounded-xl bg-white/2 border border-white/5 text-xs">
              <span className="font-bold text-zinc-300">Credits Per Level Up</span>
              <span className="font-mono text-purple-400 font-extrabold">+10 Credits</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-white/2 border border-white/5 text-xs">
              <span className="font-bold text-zinc-300">Lifetime Cap</span>
              <span className="font-mono text-purple-400 font-extrabold">100 Credits Max</span>
            </div>
          </div>

          <button 
            onClick={() => setActiveTab('billing')}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl text-xs font-extrabold text-white bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 active:scale-98 transition-all cursor-pointer shadow-md shadow-purple-500/15"
          >
            Upgrade Plans <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* WEAK TOPICS */}
      <div className="rounded-2xl border border-zinc-900 bg-zinc-950/40 p-5 space-y-4">
        <div>
          <h4 className="text-sm font-black text-white flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-rose-500" /> Personalized Weak Topics (MCQ Failure Analysis)
          </h4>
          <p className="text-[10px] text-zinc-400 mt-0.5">These topics have been dynamically flagged based on incorrect practice exam submissions.</p>
        </div>

        {!(user as any).weakTopics || ((user as any).weakTopics as any[]).filter((t: any) => !t.mastered).length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/5 p-8 text-center text-zinc-500">
            <ThumbsUp className="h-8 w-8 text-zinc-600 mx-auto mb-2" />
            <p className="text-xs font-bold text-zinc-400">Flawless performance!</p>
            <p className="text-[10px] text-zinc-500 mt-1">Submit practice tests incorrectly to populate weak topic focal points.</p>
          </div>
        ) : (
          <div className="max-h-[250px] overflow-y-auto space-y-2.5 pr-2 custom-scrollbar">
            {((user as any).weakTopics as any[]).filter((t: any) => !t.mastered).map((topic: any) => (
              <div 
                key={topic.id}
                className="rounded-xl border border-white/5 bg-white/2 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-purple-500/20 transition-all"
              >
                <div className="space-y-1 text-left">
                  <p className="text-xs font-black text-white leading-tight">{topic.topicTitle || topic.topic}</p>
                  <p className="text-[9px] text-zinc-500 flex items-center gap-1.5 font-bold">
                    Source Quiz: <span className="text-zinc-400">{topic.quizTitle || topic.noteTitle || "Quiz Topic"}</span>
                  </p>
                </div>
                <div className="flex items-center gap-3 justify-between">
                  <span className="text-[10px] font-black text-rose-400 bg-rose-500/10 border border-rose-500/20 px-2.5 py-1 rounded-full shrink-0">
                    Failed {topic.incorrectCount || topic.attemptCount || 1}x
                  </span>
                  <button 
                    onClick={() => {
                      setActiveTab('weak-topics');
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-black text-purple-400 hover:text-purple-300 transition-colors cursor-pointer bg-purple-500/5 px-3 py-1 rounded-lg border border-purple-500/10 hover:bg-purple-500/10 shrink-0"
                  >
                    Revise Notes <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* BADGES & ACHIEVEMENTS PANEL */}
      <div className="space-y-4">
        <div>
          <h4 className="text-lg font-black text-white flex items-center gap-2">
            <Award className="h-5 w-5 text-indigo-400" /> EliteLearnX Scholar Badges ({earnedBadges.length} / {badgeDefinitions.length} Unlocked)
          </h4>
          <p className="text-xs text-zinc-400 mt-0.5">Unlock collectible merit badges to showcase your academic persistence and elite recall skills.</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {badgeDefinitions.map((badge) => {
            const isUnlocked = earnedBadges.includes(badge.name);

            return (
              <div 
                key={badge.name}
                onClick={() => setSelectedBadge(badge)}
                className={`relative rounded-2xl border p-4 text-center cursor-pointer transition-all hover:-translate-y-1 active:scale-95 ${
                  isUnlocked 
                    ? 'border-purple-500/20 bg-gradient-to-b from-[#170e30]/30 to-[#0e071e]/50 hover:border-purple-500/40 shadow-md shadow-purple-500/5'
                    : 'border-white/5 bg-white/1 opacity-60 hover:opacity-80'
                }`}
              >
                {/* Unlock Overlay Accent */}
                {isUnlocked && (
                  <div className="absolute top-2 right-2 h-2 w-2 rounded-full bg-purple-500 animate-ping" />
                )}

                {/* Badge Emoji/Icon Bubble */}
                <div className={`mx-auto h-14 w-14 rounded-full flex items-center justify-center text-3xl mb-3 shadow-inner ${
                  isUnlocked 
                    ? 'bg-purple-600/10 border border-purple-500/20' 
                    : 'bg-zinc-900 border border-white/5 grayscale'
                }`}>
                  {isUnlocked ? badge.icon : <Lock className="h-5 w-5 text-zinc-600" />}
                </div>

                <p className={`text-xs font-extrabold leading-tight ${isUnlocked ? 'text-white' : 'text-zinc-500'}`}>{badge.name}</p>
                <span className="inline-block mt-2 text-[9px] font-mono tracking-wider uppercase px-2 py-0.5 rounded-full bg-black/40 text-zinc-500 font-bold">
                  {badge.criteria}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* REWARDS LEDGER & COMPLIANCE HISTORY */}
      <div className="rounded-2xl border border-zinc-900 bg-zinc-950/40 p-5 space-y-4">
        <div>
          <h4 className="text-sm font-black text-white flex items-center gap-2">
            <Coins className="h-4 w-4 text-purple-400" /> Milestone Credit Rewards Ledger
          </h4>
          <p className="text-[10px] text-zinc-400 mt-0.5">Historical proof of bonus credits rewarded from leveled accomplishments.</p>
        </div>

        {!user.creditRewards || user.creditRewards.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/5 p-6 text-center text-zinc-500 text-xs">
            No level achievements earned yet. Level up to see rewards logged here!
          </div>
        ) : (
          <div className="space-y-2 max-h-[200px] overflow-y-auto">
            {user.creditRewards.map((reward, idx) => (
              <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-white/2 border border-white/5 text-xs text-left">
                <div>
                  <p className="font-extrabold text-white">{reward.rewardType}</p>
                  <p className="text-[10px] text-zinc-500 font-bold">{new Date(reward.awardedAt).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                </div>
                <span className="font-mono text-purple-400 font-extrabold">+{reward.amount} Credits Granted</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* DETAIL BADGE DIALOG/MODAL */}
      {selectedBadge && (
        <div className="fixed inset-0 bg-black/65 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#111420]/85 backdrop-blur-2xl p-6 text-center space-y-6 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] animate-scale-up relative">
            <button 
              onClick={() => setSelectedBadge(null)}
              className="absolute top-4 right-4 h-8 w-8 rounded-full border border-white/5 bg-zinc-900 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="h-20 w-20 mx-auto rounded-full bg-purple-600/15 border border-purple-500/20 flex items-center justify-center text-5xl">
              {earnedBadges.includes(selectedBadge.name) ? selectedBadge.icon : '🔒'}
            </div>

            <div className="space-y-2">
              <h3 className="text-xl font-black text-white">{selectedBadge.name}</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">{selectedBadge.desc}</p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#0d091e]/50 border border-purple-500/15 text-left text-xs">
              <div className="flex justify-between font-bold">
                <span className="text-zinc-400">Unlock Requirement:</span>
                <span className="text-purple-300">{selectedBadge.criteria}</span>
              </div>
              <div className="flex justify-between font-bold mt-2">
                <span className="text-zinc-400">Status:</span>
                <span className={earnedBadges.includes(selectedBadge.name) ? 'text-green-400' : 'text-zinc-500'}>
                  {earnedBadges.includes(selectedBadge.name) ? '● Unlocked & Active' : '● Locked'}
                </span>
              </div>
            </div>

            <button 
              onClick={() => setSelectedBadge(null)}
              className="w-full py-2.5 rounded-xl text-xs font-black text-purple-300 border border-purple-500/20 hover:bg-purple-500/10 transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

    </div>
  );
}

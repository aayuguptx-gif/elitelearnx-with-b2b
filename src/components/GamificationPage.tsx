import React from 'react';
import { ArrowLeft, Zap, Trophy, Flame, Target, Star, Award, Calendar } from 'lucide-react';
import { User } from '../types';

interface GamificationPageProps {
  user: User;
  onBack: () => void;
}

export default function GamificationPage({ user, onBack }: GamificationPageProps) {
  const level = user.level || 1;
  const currentXp = user.xp || user.totalXp || 0;
  const streak = user.currentStreak ?? user.streak ?? 0;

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

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#0b0f17] text-white py-8 px-4 sm:px-6 lg:px-8 animate-fade-in text-left">
      <div className="max-w-3xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex items-center gap-3 pb-4 border-b border-[#1e293b]/70">
          <button
            onClick={onBack}
            className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-[#182133] transition-colors cursor-pointer"
            title="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white font-sans">
              XP & Learning Progress
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Track your consistency, levels, and study achievements
            </p>
          </div>
        </div>

        {/* Level & Streak Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          
          {/* Level Card */}
          <div className="p-5 rounded-2xl bg-[#121622] border border-[#1e293b] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono text-zinc-400 uppercase tracking-wider">Level Status</span>
              <div className="h-8 w-8 rounded-lg bg-purple-600/20 text-purple-400 border border-purple-500/30 flex items-center justify-center">
                <Trophy className="h-4 w-4" />
              </div>
            </div>
            <div>
              <div className="text-2xl font-bold text-white font-mono">Level {level}</div>
              <p className="text-xs text-zinc-400 mt-0.5">Scholar Rank</p>
            </div>
            {/* XP Progress Bar */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                <span>{currentXp} XP</span>
                <span>{nextLevelXp} XP</span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#182133] overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-indigo-500 to-purple-600 rounded-full transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          </div>

          {/* Streak Card */}
          <div className="p-5 rounded-2xl bg-[#121622] border border-[#1e293b] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono text-zinc-400 uppercase tracking-wider">Daily Streak</span>
              <div className="h-8 w-8 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center">
                <Flame className="h-4 w-4" />
              </div>
            </div>
            <div>
              <div className="text-2xl font-bold text-white font-mono">{streak} Days</div>
              <p className="text-xs text-zinc-400 mt-0.5">Consistent study habits</p>
            </div>
            <p className="text-[11px] text-zinc-500 pt-3">
              Study or complete a lesson today to maintain your daily streak!
            </p>
          </div>

        </div>

      </div>
    </div>
  );
}

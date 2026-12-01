import React from 'react';
import { ArrowLeft, Brain } from 'lucide-react';
import { User } from '../types';
import WeakTopicsView from './WeakTopicsView';

interface WeakPointsPageProps {
  user: User;
  onUpdateUser: (updatedUser: User) => void;
  onBack: () => void;
  onNavigateToWorkspace?: (noteId: string) => void;
}

export default function WeakPointsPage({ user, onUpdateUser, onBack }: WeakPointsPageProps) {
  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#0b0f17] text-white py-8 px-4 sm:px-6 lg:px-8 animate-fade-in text-left">
      <div className="max-w-5xl mx-auto space-y-6">
        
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
              Weak Points & Diagnostic Areas
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Review and master concepts where quizzes and practice detected mistakes
            </p>
          </div>
        </div>

        {/* Existing WeakTopicsView Component */}
        <div className="rounded-3xl border border-white/10 bg-[#0f1422]/75 backdrop-blur-2xl shadow-2xl p-4 sm:p-6">
          <WeakTopicsView
            user={user}
            onUpdateUser={onUpdateUser}
            setActiveTab={() => {}}
          />
        </div>

      </div>
    </div>
  );
}

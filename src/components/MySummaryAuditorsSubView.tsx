import React, { useState, useEffect } from 'react';
import { Sparkles, Loader2, BookOpen, ChevronRight, FileText, Calendar, ArrowRight, BookOpenCheck, Brain, TrendingUp } from 'lucide-react';
import { Note } from '../types';
import SummaryAuditorView from './SummaryAuditorView';

export default function MySummaryAuditorsSubView() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);

  useEffect(() => {
    fetchNotes();
  }, []);

  const fetchNotes = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/notes/list', {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        setNotes(data.notes || []);
      } else {
        const errData = await response.json();
        setError(errData.error || 'Could not fetch study notes.');
      }
    } catch (err) {
      setError('Connection parameters offline.');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectPractice = (practice: string) => {
    // If practice is aiteacher, redirect to ai-teacher tab in Dashboard
    if (practice === 'aiteacher') {
      window.dispatchEvent(new CustomEvent('change-dashboard-tab', { detail: 'ai-teacher' }));
    } else {
      // For other practices, go back to note dashboard or redirect to relevant tabs
      let tabDetail = 'overview';
      if (practice === 'quiz') tabDetail = 'my-tests';
      else if (practice === 'mindmap') tabDetail = 'my-maps';
      else if (practice === 'flashcards') tabDetail = 'my-flashcards';
      window.dispatchEvent(new CustomEvent('change-dashboard-tab', { detail: tabDetail }));
    }
  };

  if (selectedNote) {
    return (
      <div className="animate-fade-in space-y-6">
        <div className="flex items-center gap-3">
          <button 
            onClick={() => setSelectedNote(null)}
            className="text-xs font-bold text-zinc-400 hover:text-white transition-all cursor-pointer flex items-center gap-1 bg-white/5 px-3 py-1.5 rounded-xl border border-white/5"
          >
            ← Choose another note
          </button>
          <div className="text-zinc-500">/</div>
          <span className="text-xs text-zinc-400 font-bold truncate max-w-xs">{selectedNote.title}</span>
        </div>
        <SummaryAuditorView 
          note={selectedNote} 
          onBack={() => setSelectedNote(null)}
          onSelectPractice={handleSelectPractice}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 text-left max-w-5xl mx-auto animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-900 pb-5">
        <div>
          <h2 className="text-2xl font-black text-white flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-pink-400 animate-pulse" />
            AI Active Recall Summary Auditor
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Explain your study materials in your own words. Our AI compares it with the original material to detect gaps, weaknesses, and direct remediation.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="h-64 flex flex-col items-center justify-center">
          <Loader2 className="h-8 w-8 text-purple-500 animate-spin" />
          <p className="text-xs text-zinc-500 mt-2 font-mono">Loading your study notes...</p>
        </div>
      ) : error ? (
        <div className="bg-red-500/10 border border-red-500/20 rounded-2xl p-4 text-xs text-red-300">
          {error}
        </div>
      ) : notes.length === 0 ? (
        <div className="rounded-3xl border border-white/5 bg-black/15 p-12 text-center flex flex-col items-center justify-center min-h-[350px]">
          <BookOpen className="h-12 w-12 text-zinc-700 mb-3" />
          <h4 className="text-sm font-bold text-zinc-300">No Study Materials Found</h4>
          <p className="text-xs text-zinc-500 max-w-sm mt-1.5 leading-relaxed">
            You need to create study notes or transcribe audio lectures first before running an AI summary audit.
          </p>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('change-dashboard-tab', { detail: 'create' }))}
            className="mt-6 px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs rounded-xl cursor-pointer transition-all active:scale-95"
          >
            Create Notes Now <ArrowRight className="h-3.5 w-3.5 inline-block ml-1" />
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {notes.map((note) => (
              <div 
                key={note.id}
                onClick={() => setSelectedNote(note)}
                className="group relative rounded-2xl border border-white/5 bg-[#121212] p-5 hover:bg-[#181818] hover:border-purple-500/30 transition-all duration-300 cursor-pointer flex flex-col justify-between min-h-[160px]"
                id={`note-summary-card-${note.id}`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] font-mono font-bold bg-purple-950/40 text-purple-400 border border-purple-500/10 px-2 py-0.5 rounded-full uppercase">
                      Study Notes
                    </span>
                    <span className="text-[10px] text-zinc-500 flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {new Date(note.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                  </div>
                  <h3 className="text-sm font-extrabold text-white group-hover:text-purple-400 transition-colors line-clamp-2">
                    {note.title}
                  </h3>
                </div>

                <div className="pt-4 border-t border-white/5 flex items-center justify-between text-xs font-bold text-zinc-400 group-hover:text-white transition-colors">
                  <span className="flex items-center gap-1">
                    <Brain className="h-3.5 w-3.5 text-pink-400 animate-pulse" />
                    Test understanding
                  </span>
                  <ChevronRight className="h-4 w-4 transform group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

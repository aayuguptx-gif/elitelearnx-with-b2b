import React, { useState, useMemo } from 'react';
import { 
  ArrowLeft, 
  Search, 
  FileText, 
  Youtube, 
  ArrowRight, 
  Trash2, 
  Calendar, 
  Clock, 
  BookOpen,
  Sparkles,
  CheckCircle2
} from 'lucide-react';
import { Note } from '../types';

interface HistoryPageProps {
  notes: Note[];
  onOpenNote: (note: Note) => void;
  onBack: () => void;
  onDeleteNote?: (id: string) => void;
}

export default function HistoryPage({ notes, onOpenNote, onBack, onDeleteNote }: HistoryPageProps) {
  const [searchTerm, setSearchTerm] = useState('');

  const filteredNotes = useMemo(() => {
    if (!searchTerm.trim()) return notes;
    const q = searchTerm.toLowerCase();
    return notes.filter(n => 
      (n.title && n.title.toLowerCase().includes(q)) || 
      (n.notesText && n.notesText.toLowerCase().includes(q))
    );
  }, [notes, searchTerm]);

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'Recently';
    try {
      const d = new Date(dateStr);
      return isNaN(d.getTime()) ? dateStr : d.toLocaleDateString(undefined, { 
        month: 'short', 
        day: 'numeric', 
        year: 'numeric' 
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#F7F2E9] text-[#302A36] py-8 px-4 sm:px-6 lg:px-8 animate-fade-in text-left">
      <div className="max-w-4xl mx-auto space-y-6">
        
        {/* Header with Back button and Title */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E5DACE]">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="p-2 rounded-xl text-[#766C78] hover:text-[#302A36] hover:bg-[#F0E8DD] border border-transparent hover:border-[#E5DACE] transition-all cursor-pointer"
              title="Back"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#302A36] font-sans">
                All History
              </h1>
              <p className="text-xs text-[#766C78] mt-0.5">
                {notes.length} total saved study workspaces
              </p>
            </div>
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#766C78]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search notes & topics..."
              className="w-full bg-[#FFFCF7] text-xs text-[#302A36] placeholder-[#766C78] pl-9 pr-3.5 py-2.5 rounded-xl border border-[#E5DACE] focus:outline-none focus:border-[#7C4DEF] transition-colors"
            />
          </div>
        </div>

        {/* History List */}
        {filteredNotes.length > 0 ? (
          <div className="space-y-2">
            {filteredNotes.map((note) => (
              <div
                key={note.id}
                onClick={() => onOpenNote(note)}
                className="group flex items-center justify-between p-3.5 rounded-2xl bg-[#FFFCF7] hover:bg-[#F0E8DD] border border-[#E5DACE] hover:border-[#7C4DEF] transition-all cursor-pointer shadow-xs"
              >
                <div className="flex items-center gap-3.5 min-w-0 pr-4">
                  <div className="h-9 w-9 rounded-xl bg-[#F0E8DD] group-hover:bg-[#7C4DEF]/15 border border-[#E5DACE] flex items-center justify-center shrink-0 text-[#766C78] group-hover:text-[#7C4DEF] transition-colors">
                    {note.youtubeUrl && note.youtubeUrl !== 'text-source' ? (
                      <Youtube className="h-4 w-4 text-[#ff0032]" />
                    ) : (
                      <FileText className="h-4 w-4 text-[#7C4DEF]" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-semibold text-[#302A36] truncate">
                      {note.title || 'Untitled Study Guide'}
                    </h3>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-[#766C78] font-mono">
                      <span>{formatDate(note.date)}</span>
                      <span>·</span>
                      <span>Study Notes</span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-3">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenNote(note);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-[#F0E8DD] group-hover:bg-[#7C4DEF] text-[#302A36] group-hover:text-white border border-[#E5DACE] text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                  >
                    <span>Open</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>

                  {onDeleteNote && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm(`Delete "${note.title}"?`)) {
                          onDeleteNote(note.id);
                        }
                      }}
                      className="p-1.5 rounded-lg text-[#766C78] hover:text-[#ff0032] hover:bg-[#F0E8DD] transition-colors cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

              </div>
            ))}
          </div>
        ) : (
          <div className="py-16 text-center space-y-3 rounded-2xl border border-dashed border-[#E5DACE] bg-[#FFFCF7]">
            <p className="text-xs text-[#766C78]">
              {searchTerm ? 'No study guides match your search.' : 'No saved study notes in history yet.'}
            </p>
          </div>
        )}

      </div>
    </div>
  );
}

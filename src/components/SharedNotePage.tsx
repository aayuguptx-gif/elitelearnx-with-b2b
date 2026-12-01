import React, { useState, useEffect } from 'react';
import { 
  Loader2, 
  ArrowLeft, 
  ArrowUpRight, 
  Printer, 
  Youtube, 
  Sparkles, 
  Download, 
  Award,
  FileText
} from 'lucide-react';
import { Note } from '../types';

interface SharedNotePageProps {
  shareSlug: string;
  onNavigate: (page: string) => void;
}

export default function SharedNotePage({ shareSlug, onNavigate }: SharedNotePageProps) {
  const [note, setNote] = useState<Note | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchSharedNote = async () => {
      setLoading(true);
      setError('');
      try {
        const response = await fetch(`/api/public-note/${shareSlug}`);
        if (response.ok) {
          const data = await response.json();
          setNote(data.note);
        } else {
          const errData = await response.json();
          setError(errData.error || 'This shared study note is private or has been disabled.');
        }
      } catch (err) {
        setError('Network connectivity parameters offline.');
      } finally {
        setLoading(false);
      }
    };
    fetchSharedNote();
  }, [shareSlug]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#171613] flex items-center justify-center font-mono text-xs text-[#B7AE9E]">
        <div className="space-y-4 text-center">
          <Loader2 className="h-8 w-8 text-[#7C4DEF] animate-spin mx-auto" />
          <p>Mapping shared lecture database records...</p>
        </div>
      </div>
    );
  }

  if (error || !note) {
    return (
      <div className="min-h-screen bg-[#171613] flex items-center justify-center px-4">
        <div className="rounded-3xl border border-[#3B372F] bg-[#26241F] p-8 text-center max-w-md mx-auto space-y-6 shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
          <div className="h-12 w-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mx-auto text-rose-400">
            <Award className="h-6 w-6" />
          </div>
          <div className="space-y-2">
            <h3 className="text-lg font-bold text-[#F4F0E8]">Access Violation / Note Unreachable</h3>
            <p className="text-xs text-[#B7AE9E] leading-relaxed">
              {error || "This note was unmarked as public or has been disabled by the student account."}
            </p>
          </div>
          <button 
            onClick={() => onNavigate('home')}
            className="w-full rounded-xl bg-[#211F1B] border border-[#3B372F] hover:bg-[#302D26] text-xs font-bold py-2.5 px-4 text-[#F4F0E8] transition-colors cursor-pointer"
          >
            Go to Homepage
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#171613] text-[#F4F0E8] flex flex-col font-sans" id="shared-public-page">
      
      {/* Branding Header Banner */}
      <div className="bg-[#211F1B] border-b border-[#3B372F] px-4 py-2.5 text-center text-xs font-semibold flex flex-wrap items-center justify-center gap-3">
        <div className="flex items-center gap-1.5 text-[#F4F0E8]">
          <Sparkles className="h-4 w-4 text-[#C3B1FF]" />
          <span>You are viewing public high-fidelity study notes compiled by <strong className="text-white">EliteLearnX AI</strong></span>
        </div>
        <button 
          onClick={() => onNavigate('register')}
          className="bg-[#7C4DEF] hover:bg-[#6a3ed6] text-white px-3.5 py-1 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer shadow-[0_2px_8px_rgba(124,77,239,0.3)]"
        >
          Create Your Own Notes Free
        </button>
      </div>

      <div className="max-w-[1400px] w-full mx-auto px-4 py-8 flex-1 space-y-6">
        
        {/* Navigation / Actions Top Block */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[#26241F] p-5 rounded-2xl border border-[#3B372F] shadow-[0_4px_16px_rgba(0,0,0,0.25)]">
          <div className="space-y-1">
            <span className="text-[10px] bg-[#7C4DEF]/15 border border-[#7C4DEF]/30 px-2.5 py-0.5 rounded-lg text-[#C3B1FF] font-bold uppercase tracking-wider">
              Shared Study Guide
            </span>
            <h1 className="text-xl font-bold text-[#F4F0E8] pr-4 leading-snug">{note.title}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A69D8D] font-mono">
              {(() => {
                const isYoutube = note.source === 'youtube' || (note.youtubeUrl && note.youtubeUrl !== 'text-source' && !note.youtubeUrl.includes('text-source'));
                const sourceName = note.source === 'pdf' ? 'PDF' : note.source === 'txt' ? 'TXT' : note.source === 'text' ? 'Text' : isYoutube ? 'YouTube' : 'Text';
                if (isYoutube) {
                  return (
                    <span className="flex items-center gap-1">
                      <Youtube className="h-3.5 w-3.5 text-red-400" />
                      <a href={note.youtubeUrl} target="_blank" rel="noreferrer" className="hover:underline flex items-center gap-0.5 text-[#B7AE9E] hover:text-[#F4F0E8]">
                        Source Video <ArrowUpRight className="h-2.5 w-2.5" />
                      </a>
                    </span>
                  );
                } else {
                  return (
                    <span className="flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5 text-[#C3B1FF]" />
                      <span className="text-[#B7AE9E]">{sourceName} Source</span>
                    </span>
                  );
                }
              })()}
              <span>•</span>
              <span>Language: {note.language}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 self-stretch sm:self-auto justify-end">
            <a
              href={`/api/notes/download/${note.id}/academic`}
              download
              className="flex items-center gap-1.5 rounded-xl border border-[#3B372F] bg-[#211F1B] hover:bg-[#302D26] px-3.5 py-2 text-xs text-[#F4F0E8] font-semibold cursor-pointer transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Printable Notes
            </a>
            <a
              href={`/api/notes/download/${note.id}/handwritten`}
              download
              className="flex items-center gap-1.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6a3ed6] px-4 py-2 text-xs text-white font-semibold cursor-pointer shadow-[0_2px_8px_rgba(124,77,239,0.3)] transition-all"
            >
              <Printer className="h-3.5 w-3.5" />
              Download Handwritten PDF
            </a>
          </div>
        </div>

        {/* Premium replica custom web view */}
        <div className="space-y-4">
          <div className="flex justify-between items-center px-1">
            <h3 className="text-xs font-bold text-[#B7AE9E] font-mono tracking-wider uppercase flex items-center gap-1">
              <FileText className="h-3.5 w-3.5 text-[#C3B1FF]" /> Notebook Scanner Preview
            </h3>
            <span className="text-[10px] text-[#A69D8D] font-mono">100% vector aligned margins</span>
          </div>

          {/* Notebook component wrapper */}
          <div className="w-full rounded-3xl overflow-hidden border border-[#3B372F] bg-[#26241F] shadow-[0_8px_32px_rgba(0,0,0,0.35)] relative">
            <iframe 
              src={`/api/notes/download/${note.id}/handwritten`}
              className="w-full h-[750px] border-0 block"
              title="Handwritten Study Notes Preview"
            />
          </div>
        </div>

      </div>

      {/* Floating Join Badge */}
      <div className="sticky bottom-6 left-1/2 -translate-x-1/2 p-4 max-w-sm w-[90%] bg-[#26241F] rounded-2xl border border-[#3B372F] shadow-[0_8px_32px_rgba(0,0,0,0.4)] flex items-center justify-between gap-4 self-center my-6 z-10">
        <div>
          <p className="text-xs font-bold text-[#F4F0E8]">Liked this study guide?</p>
          <p className="text-[10px] text-[#B7AE9E] mt-0.5">Synthesize any YouTube video or PDF instantly with AI.</p>
        </div>
        <button
          onClick={() => onNavigate('register')}
          className="bg-[#7C4DEF] hover:bg-[#6a3ed6] text-white font-bold text-[10px] uppercase tracking-wider py-2 px-3.5 rounded-xl shadow-[0_2px_8px_rgba(124,77,239,0.3)] transition-all cursor-pointer shrink-0"
        >
          Sign Up Free
        </button>
      </div>

    </div>
  );
}

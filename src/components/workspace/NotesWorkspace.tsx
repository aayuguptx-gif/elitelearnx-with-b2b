import React, { useState, useEffect } from 'react';
import { Note, User } from '../../types';
import TeacherPendingState from './TeacherPendingState';
import { isInstituteStudentUser } from '../../utils/b2bUtils';
import { openAuthenticatedNoteDownload } from '../../utils/noteDownload';
import { 
  Sparkles, 
  Download, 
  Printer, 
  Copy, 
  Check, 
  FileText, 
  Layers, 
  Clock, 
  Share2, 
  Edit3, 
  Brain, 
  Zap, 
  Loader2,
  ExternalLink,
  Save,
  X,
  PenTool,
  AlertCircle,
  BookOpen
} from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import rehypeRaw from 'rehype-raw';
import { normalizeNotesContent } from '../../utils/mathNormalizer';
import { getDisplayTitle } from '../../utils/titleFormatter';
import { useSiteConfig } from '../../context/SiteConfigContext';

interface NotesWorkspaceProps {
  note: Note;
  user?: User;
  onAskAI?: (contextText?: string) => void;
  onUpdateNote?: (updatedNote: Note) => void;
  brandPrimary?: string;
}

export default function NotesWorkspace({
  note,
  user,
  onAskAI,
  onUpdateNote,
  brandPrimary = '#7C4DEF'
}: NotesWorkspaceProps) {
  const { cms } = useSiteConfig();
  const isInstituteStudent = isInstituteStudentUser(user, note);
  const [activeViewMode, setActiveViewMode] = useState<'standard' | 'handwritten' | 'transcript' | 'edit'>('standard');
  const [copied, setCopied] = useState(false);

  // Handwritten on-demand trigger states
  type HandwrittenFlowState = 
    | 'STANDARD_NOTE_READY'
    | 'WAITING_FOR_HANDWRITTEN_REQUEST'
    | 'HANDWRITTEN_GENERATING'
    | 'HANDWRITTEN_READY';

  const [handwrittenContent, setHandwrittenContent] = useState<string>(note.handwrittenText || '');
  const [handwrittenFlowState, setHandwrittenFlowState] = useState<HandwrittenFlowState>(() => {
    return note.handwrittenText ? 'HANDWRITTEN_READY' : 'WAITING_FOR_HANDWRITTEN_REQUEST';
  });
  const [generatingHandwritten, setGeneratingHandwritten] = useState(false);
  const [handwrittenError, setHandwrittenError] = useState('');

  // Keep handwritten content in sync with current note ID and data
  useEffect(() => {
    setHandwrittenContent(note.handwrittenText || '');
    setHandwrittenError('');
    if (note.handwrittenText) {
      setHandwrittenFlowState('HANDWRITTEN_READY');
    } else {
      setHandwrittenFlowState('WAITING_FOR_HANDWRITTEN_REQUEST');
      console.log(`[HANDWRITTEN CTA SHOWN]\nnoteId=${note.id}`);
    }
  }, [note.id, note.handwrittenText]);

  // Edit Note States
  const [editTitle, setEditTitle] = useState(note.title);
  const [editText, setEditText] = useState(note.notesText || '');
  const [savingEdit, setSavingEdit] = useState(false);

  // Share Modal States
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareSlug, setShareSlug] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [loadingShare, setLoadingShare] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [shareError, setShareError] = useState('');

  // Reset per-note view, edit, and share state cleanly on note switch
  useEffect(() => {
    setActiveViewMode('standard');
    setEditTitle(note.title || '');
    setEditText(note.notesText || '');
    setShareModalOpen(false);
    setIsPublic(!!note.isPublic);
    setShareSlug(note.shareSlug || '');
    setShareError('');
    setCopiedShareLink(false);
  }, [note.id]);

  const handleCopy = () => {
    if (!note?.notesText) return;
    navigator.clipboard.writeText(note.notesText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPDF = () => {
    void openAuthenticatedNoteDownload(note.id, 'academic');
  };

  const handleDownloadHandwrittenPDF = () => {
    if (!handwrittenContent) return;
    void openAuthenticatedNoteDownload(note.id, 'handwritten');
  };

  const handleGenerateHandwrittenNow = async () => {
    if (isInstituteStudent) {
      setHandwrittenError('AI Handwritten Notes must be generated and published by your institute teacher.');
      return;
    }
    if (generatingHandwritten) return; // Prevent duplicate clicks
    console.log(`[HANDWRITTEN BUTTON CLICK]\nnoteId=${note.id}`);
    setGeneratingHandwritten(true);
    setHandwrittenFlowState('HANDWRITTEN_GENERATING');
    setHandwrittenError('');
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/notes/generate-handwritten', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: note.id
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate handwritten notes');
      }

      setHandwrittenContent(data.handwrittenText);
      setHandwrittenFlowState('HANDWRITTEN_READY');
      setActiveViewMode('handwritten');
      if (onUpdateNote) {
        onUpdateNote({
          ...note,
          handwrittenText: data.handwrittenText
        });
      }
    } catch (err: any) {
      console.error('Handwritten generation error:', err);
      setHandwrittenFlowState('WAITING_FOR_HANDWRITTEN_REQUEST');
      setHandwrittenError(err.message || 'Something went wrong while generating handwritten notes. Please try again.');
    } finally {
      setGeneratingHandwritten(false);
    }
  };

  const handleSaveEdit = async () => {
    setSavingEdit(true);
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/notes/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          id: note.id,
          title: editTitle,
          notesText: editText
        })
      });
      if (res.ok) {
        const updated = { ...note, title: editTitle, notesText: editText };
        if (onUpdateNote) onUpdateNote(updated);
        setActiveViewMode('standard');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleOpenShare = async () => {
    setShareModalOpen(true);
    setLoadingShare(true);
    setShareError('');
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch(`/api/notes/share-status/${note.id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setIsPublic(!!data.isPublic);
        setShareSlug(data.shareSlug || note.id);
      } else {
        setIsPublic(!!note.isPublic);
        setShareSlug(note.shareSlug || note.id);
      }
    } catch (e) {
      console.error(e);
      setIsPublic(!!note.isPublic);
      setShareSlug(note.shareSlug || note.id);
    } finally {
      setLoadingShare(false);
    }
  };

  const handleToggleShare = async () => {
    if (loadingShare) return;
    setLoadingShare(true);
    setShareError('');
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/notes/share', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: note.id,
          isPublic: !isPublic
        })
      });
      if (res.ok) {
        const data = await res.json();
        setIsPublic(data.isPublic);
        setShareSlug(data.shareSlug || note.id);
        note.isPublic = data.isPublic;
        note.shareSlug = data.shareSlug;
        if (onUpdateNote) {
          onUpdateNote({ ...note, isPublic: data.isPublic, shareSlug: data.shareSlug });
        }
      } else {
        const errData = await res.json().catch(() => ({}));
        setShareError(errData.error || 'Failed to update sharing settings');
      }
    } catch (e: any) {
      console.error(e);
      setShareError(e.message || 'Network error updating sharing settings');
    } finally {
      setLoadingShare(false);
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto py-4 sm:py-8 px-3.5 sm:px-8 text-left animate-fade-in min-w-0 max-w-full overflow-x-hidden">
      
      {/* Article Header */}
      <div className="mb-4 sm:mb-6 pb-4 sm:pb-6 border-b border-[#E5DACE] dark:border-[#2A2926] flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
          {/* Mascot Note Illustration with Round #7C4DEF Glow */}
          <div className="relative shrink-0 hidden sm:flex items-center justify-center">
            <div className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-[#7C4DEF]/35 blur-lg pointer-events-none" />
            <img src={cms.notesMascotImageUrl || "/assets/aistudio/WhatsApp_Image_2026-10-24_at_18.04.32_45a24ceb.png"}
              alt={`${cms.siteName || 'EliteLearnX'} Note Mascot`}
              draggable={false}
              data-protected-image="true"
              onContextMenu={(e) => e.preventDefault()}
              className="relative w-14 h-14 object-contain drop-shadow-[0_0_14px_rgba(124,77,239,0.7)] select-none pointer-events-none"
              loading="lazy" decoding="async" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1.5 sm:mb-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#E9DFFF] text-[#7C4DEF] border border-[#7C4DEF]/30">
                <span className="h-1.5 w-1.5 rounded-full bg-[#7C4DEF]" />
                Study Notes
              </span>
              {note.language && (
                <span className="text-xs text-[#8A867D] font-medium">
                  · {note.language}
                </span>
              )}
              {note.youtubeUrl && (
                <a 
                  href={note.youtubeUrl} 
                  target="_blank" 
                  rel="noreferrer"
                  className="text-xs text-[#7C4DEF] hover:underline font-medium flex items-center gap-1 ml-1"
                >
                  <ExternalLink className="h-3 w-3" />
                  Source
                </a>
              )}
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold text-[#171613] dark:text-white tracking-tight leading-snug break-words">
              {getDisplayTitle(note)}
            </h1>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2 self-start sm:self-auto shrink-0 print:hidden overflow-x-auto no-scrollbar max-w-full py-0.5">
          <button
            type="button"
            onClick={handleCopy}
            className="p-2 sm:px-3 sm:py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#252420] border border-[#E5DACE] dark:border-[#333] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] transition-colors cursor-pointer text-xs flex items-center gap-1.5 shadow-sm shrink-0"
            title="Copy notes content"
          >
            {copied ? <Check className="h-4 w-4 text-[#065F46]" /> : <Copy className="h-4 w-4" />}
            <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="p-2 sm:px-3 sm:py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#252420] border border-[#E5DACE] dark:border-[#333] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] transition-colors cursor-pointer text-xs flex items-center gap-1.5 shadow-sm shrink-0"
            title="Print notes"
          >
            <Printer className="h-4 w-4" />
            <span className="hidden sm:inline">Print</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPDF}
            className="p-2 sm:px-3 sm:py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#252420] border border-[#E5DACE] dark:border-[#333] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] transition-colors cursor-pointer text-xs flex items-center gap-1.5 shadow-sm shrink-0"
            title="Download PDF"
          >
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">PDF</span>
          </button>

          <button
            type="button"
            onClick={handleOpenShare}
            className="p-2 sm:px-3 sm:py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#252420] border border-[#E5DACE] dark:border-[#333] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] transition-colors cursor-pointer text-xs flex items-center gap-1.5 shadow-sm shrink-0"
            title="Share Link"
          >
            <Share2 className="h-4 w-4 text-[#7C4DEF]" />
            <span className="hidden sm:inline">Share</span>
          </button>

          {onAskAI && (
            <button
              type="button"
              onClick={() => onAskAI(`Explain this note: ${note.title}`)}
              className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-[#E9DFFF] border border-[#7C4DEF]/30 text-[#7C4DEF] hover:bg-[#E9DFFF]/80 transition-colors cursor-pointer text-xs font-semibold flex items-center gap-1.5 shadow-sm shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Ask AI</span>
            </button>
          )}
        </div>
      </div>

      {/* View Mode Switcher Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 sm:mb-6 print:hidden">
        <div className="w-full sm:w-auto p-1 bg-[#F0EFEC] dark:bg-[#201E1B] rounded-2xl flex items-center gap-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveViewMode('standard')}
            className={`flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 active:scale-95 ${
              activeViewMode === 'standard'
                ? 'bg-white dark:bg-[#2C2A26] text-[#7C4DEF] shadow-xs font-bold'
                : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
            }`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span><span className="sm:hidden">Notes</span><span className="hidden sm:inline">Standard Notes</span></span>
          </button>

          <button
            type="button"
            onClick={() => setActiveViewMode('handwritten')}
            className={`flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 active:scale-95 ${
              activeViewMode === 'handwritten'
                ? 'bg-white dark:bg-[#2C2A26] text-[#7C4DEF] shadow-xs font-bold'
                : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span><span className="sm:hidden">Handwritten</span><span className="hidden sm:inline">AI Handwritten Note</span></span>
          </button>

          {note.transcriptText && (
            <button
              type="button"
              onClick={() => setActiveViewMode('transcript')}
              className={`flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 active:scale-95 ${
                activeViewMode === 'transcript'
                  ? 'bg-white dark:bg-[#2C2A26] text-[#7C4DEF] shadow-xs font-bold'
                  : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
              }`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span><span className="sm:hidden">Transcript</span><span className="hidden sm:inline">Timed Transcript</span></span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setEditTitle(note.title);
              setEditText(note.notesText || '');
              setActiveViewMode('edit');
            }}
            className={`flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 active:scale-95 ${
              activeViewMode === 'edit'
                ? 'bg-white dark:bg-[#2C2A26] text-[#7C4DEF] shadow-xs font-bold'
                : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
            }`}
          >
            <Edit3 className="h-3.5 w-3.5 shrink-0" />
            <span><span className="sm:hidden">Edit</span><span className="hidden sm:inline">Edit Note</span></span>
          </button>
        </div>
      </div>

      {/* Active Mode Body */}
      {activeViewMode === 'edit' ? (
        <div className="space-y-4 rounded-2xl bg-[#FFFFFF] border border-[#E5DACE] p-5 sm:p-6 text-left shadow-sm">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#171613] uppercase tracking-wider">Note Title</label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-xl bg-[#FFFCF7] border border-[#E5DACE] px-4 py-2.5 text-[#171613] text-sm focus:outline-none focus:border-[#7C4DEF]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#171613] uppercase tracking-wider">Notes Content (Markdown)</label>
            <textarea
              rows={16}
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              className="w-full rounded-xl bg-[#272422] border border-[#333333] p-4 text-[#FFFFFF] text-sm font-mono focus:outline-none focus:border-[#7C4DEF] leading-relaxed"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setActiveViewMode('standard')}
              className="px-4 py-2 rounded-xl text-xs font-medium text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveEdit}
              disabled={savingEdit}
              className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-[#7C4DEF] text-white hover:bg-[#6337D6] transition-colors cursor-pointer disabled:opacity-50 shadow-sm"
            >
              {savingEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              <span>Save Changes</span>
            </button>
          </div>
        </div>
      ) : activeViewMode === 'handwritten' ? (
        handwrittenContent ? (
          <div className="space-y-4 animate-fade-in">
            <div className="flex items-center justify-between p-4 rounded-xl bg-[#FFFFFF] border border-[#E5DACE]">
              <div className="text-xs text-[#625F58]">
                <span className="font-semibold text-[#171613]">Topper Notebook Replica:</span> Simulated handwritten paper styling with cursive annotations.
              </div>
              <button
                type="button"
                onClick={handleDownloadHandwrittenPDF}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7C4DEF] text-white text-xs font-semibold hover:bg-[#6337D6] transition-colors cursor-pointer shadow-sm"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Handwritten PDF</span>
              </button>
            </div>

            <div className="w-full rounded-2xl overflow-hidden border border-[#E5DACE] bg-[#FFFFFF] shadow-sm">
              <iframe
                srcDoc={handwrittenContent || undefined}
                className="w-full h-[500px] sm:h-[850px] min-h-[380px] border-0 block"
                title="Handwritten Notes Preview"
              />
            </div>
          </div>
        ) : isInstituteStudent ? (
          <TeacherPendingState
            featureName="AI Handwritten Notes"
            title="Handwritten Notes Not Yet Available"
            description="Your institute teacher has not generated the AI handwritten notes for this lesson yet. Please check back later or contact your instructor."
            mascotSrc={cms.handwrittenMascotImageUrl || "/assets/aistudio/Screenshot_2026-10-25_at_2.56.36_PM-removebg-preview_7ec5375a.png"}
            noteTitle={note.title}
          />
        ) : (
          /* Explicit "Generate Now" Trigger Card */
          <div className="rounded-3xl border border-[#E5DACE] bg-[#FFFFFF] p-8 sm:p-12 text-center max-w-2xl mx-auto shadow-sm space-y-6 animate-fade-in">
            {/* 3D Handwritten Note Book with Round #7C4DEF Glow */}
            <div className="relative mx-auto mb-2 flex items-center justify-center animate-fade-in">
              {/* Round Glow Effect in #7C4DEF */}
              <div className="absolute inset-0 m-auto w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#7C4DEF]/35 blur-xl pointer-events-none" />
              
              <img src={cms.handwrittenMascotImageUrl || "/assets/aistudio/Screenshot_2026-10-25_at_2.56.36_PM-removebg-preview_7ec5375a.png"}
                alt={`${cms.siteName || 'EliteLearnX'} Handwritten Notes Book`}
                className="relative w-28 h-28 sm:w-32 sm:h-32 object-contain drop-shadow-[0_0_20px_rgba(124,77,239,0.7)] select-none"
              loading="lazy" decoding="async" />
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#E9DFFF] text-[#7C4DEF] border border-[#7C4DEF]/30">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Topper Notebook Synthesis</span>
              </div>
              <h3 className="text-2xl font-bold text-[#171613] tracking-tight">
                AI Handwritten Study Notes
              </h3>
              <p className="text-sm text-[#625F58] max-w-md mx-auto leading-relaxed">
                Transform <strong className="text-[#171613]">{note.title}</strong> into realistic handwritten study notes with blue gel pen, bold red headings, yellow highlights, and doodle margins.
              </p>
            </div>

            {handwrittenError && (
              <div className="p-3.5 rounded-xl bg-[#FBE8E6] border border-[#FBE8E6] text-[#B42318] text-xs flex items-center justify-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{handwrittenError}</span>
              </div>
            )}

            <div className="pt-2">
              <button
                type="button"
                onClick={handleGenerateHandwrittenNow}
                disabled={generatingHandwritten}
                className="px-8 py-3.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-sm transition-all shadow-[0_2px_8px_rgba(124,77,239,0.25)] inline-flex items-center gap-2.5 cursor-pointer disabled:opacity-50 active:scale-[0.99]"
              >
                {generatingHandwritten ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Synthesizing Handwritten Pages...</span>
                  </>
                ) : (
                  <>
                    <PenTool className="h-4 w-4" />
                    <span>Generate Handwritten Note</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )
      ) : activeViewMode === 'transcript' ? (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E5DACE] p-6 space-y-4 max-h-[700px] overflow-y-auto shadow-sm">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#7C4DEF] border-b border-[#E5DACE] pb-2">
            Timed Video Transcript
          </h3>
          <div className="space-y-2 text-sm leading-relaxed text-[#625F58]">
            {note.transcriptText?.split('\n').map((line, idx) => (
              <p key={idx} className="font-sans">{line}</p>
            ))}
          </div>
        </div>
      ) : (
        /* Standard Markdown Reading Flow */
        <article className="prose max-w-none space-y-5 sm:space-y-6 text-[#171613] dark:text-[#F3F1EC] leading-relaxed text-sm sm:text-base font-sans break-words w-full overflow-hidden">
          <div className="space-y-6">
            <Markdown
              remarkPlugins={[remarkGfm, remarkMath]}
              rehypePlugins={[rehypeRaw, [rehypeKatex, { strict: false }]]}
              components={{
                h1: ({ node, ...props }) => (
                  <h2 className="text-xl sm:text-2xl font-bold text-[#171613] mt-8 mb-4 border-b border-[#E5DACE] pb-2 tracking-tight" {...props} />
                ),
                h2: ({ node, ...props }) => (
                  <h3 className="text-lg sm:text-xl font-bold text-[#171613] mt-6 mb-3 tracking-tight flex items-center gap-2" {...props} />
                ),
                h3: ({ node, ...props }) => (
                  <h4 className="text-base sm:text-lg font-semibold text-[#171613] mt-5 mb-2" {...props} />
                ),
                p: ({ node, ...props }) => (
                  <p className="text-[#625F58] leading-relaxed mb-4 text-sm sm:text-[15px]" {...props} />
                ),
                ul: ({ node, ...props }) => (
                  <ul className="list-disc list-outside pl-5 space-y-2 text-[#625F58] my-4 text-sm sm:text-[15px]" {...props} />
                ),
                ol: ({ node, ...props }) => (
                  <ol className="list-decimal list-outside pl-5 space-y-2 text-[#625F58] my-4 text-sm sm:text-[15px]" {...props} />
                ),
                li: ({ node, ...props }) => (
                  <li className="leading-relaxed" {...props} />
                ),
                strong: ({ node, ...props }) => (
                  <strong className="text-[#171613] font-semibold" {...props} />
                ),
                blockquote: ({ node, ...props }) => (
                  <blockquote className="my-4 border-l-2 border-[#7C4DEF] bg-[#F0EFEC] p-4 rounded-r-xl text-[#171613] text-sm italic" {...props} />
                ),
                code: ({ node, className, children, ...props }: any) => {
                  const match = /language-(\w+)/.exec(className || '');
                  const text = String(children).replace(/\n$/, '');
                  const isInline = props.inline !== undefined ? props.inline : !text.includes('\n');
                  
                  const isFormula = text.includes('=') || text.includes('\\') || text.includes('V') || text.includes('q') || text.includes('W');
                  if (isFormula && !match && !isInline) {
                    return (
                      <div className="my-4 p-4 rounded-xl bg-[#F0EFEC] border border-[#E5DACE] text-center shadow-sm">
                        <span className="font-mono text-base sm:text-lg font-bold text-[#7C4DEF] tracking-wider">
                          {text}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <code className="px-1.5 py-0.5 rounded bg-[#F0EFEC] text-[#7C4DEF] font-mono text-xs sm:text-sm border border-[#E5DACE]" {...props}>
                      {children}
                    </code>
                  );
                },
                table: ({ node, ...props }) => (
                  <div className="my-6 overflow-x-auto rounded-xl border border-[#E5DACE]">
                    <table className="w-full text-left text-xs sm:text-sm divide-y divide-[#E5DACE]" {...props} />
                  </div>
                ),
                th: ({ node, ...props }) => (
                  <th className="px-4 py-3 bg-[#F0EFEC] text-[#171613] font-semibold text-xs tracking-wider uppercase" {...props} />
                ),
                td: ({ node, ...props }) => (
                  <td className="px-4 py-3 border-t border-[#E5DACE] text-[#625F58] text-xs sm:text-sm" {...props} />
                )
              }}
            >
              {normalizeNotesContent(note.notesText)}
            </Markdown>
          </div>

          {/* Attractive Handwritten Notes CTA Card below Standard Note */}
          <div className="mt-10 p-6 rounded-3xl bg-[#FFFFFF] border border-[#E5DACE] shadow-sm relative overflow-hidden text-left">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative z-10">
              <div className="space-y-2 max-w-xl">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#E9DFFF] text-[#7C4DEF] border border-[#7C4DEF]/30">
                    <Sparkles className="h-3 w-3" />
                    <span>Topper Notebook Replica</span>
                  </span>
                  {handwrittenContent && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#DCEDE2] text-[#065F46] border border-[#DCEDE2]">
                      <Check className="h-3 w-3" /> Ready
                    </span>
                  )}
                </div>

                <h3 className="text-lg sm:text-xl font-bold text-[#171613] tracking-tight">
                  Your notes are smart. Let's make them look handwritten too.
                </h3>
                
                <p className="text-xs sm:text-sm text-[#625F58] leading-relaxed">
                  Convert this standard note into realistic notebook pages with blue gel pen ink, margin highlights, and handwritten exam takeaways.
                </p>
              </div>

              <div className="shrink-0 flex items-center gap-3 w-full md:w-auto">
                {handwrittenContent ? (
                  <div className="flex items-center gap-2.5 w-full md:w-auto">
                    <button
                      type="button"
                      onClick={() => setActiveViewMode('handwritten')}
                      className="flex-1 md:flex-initial px-5 py-3 rounded-2xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                    >
                      <BookOpen className="h-4 w-4" />
                      <span>View Handwritten Note</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadHandwrittenPDF}
                      className="px-4 py-3 rounded-2xl bg-[#FFFFFF] hover:bg-[#F0EFEC] border border-[#E5DACE] text-[#625F58] text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      title="Export Handwritten PDF"
                    >
                      <Download className="h-4 w-4" />
                      <span>PDF</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleGenerateHandwrittenNow}
                    disabled={generatingHandwritten}
                    id="btn-generate-handwritten-cta"
                    className="w-full md:w-auto px-6 py-3.5 rounded-2xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold transition-all shadow-[0_2px_8px_rgba(124,77,239,0.25)] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-98"
                  >
                    {generatingHandwritten ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Synthesizing Handwritten Note...</span>
                      </>
                    ) : (
                      <>
                        <PenTool className="h-4 w-4" />
                        <span>Generate Handwritten Note</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Inline Error and Retry */}
            {handwrittenError && (
              <div className="mt-4 p-3.5 rounded-2xl bg-[#FBE8E6] border border-[#FBE8E6] text-[#B42318] text-xs flex items-center justify-between gap-3 animate-fade-in">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-[#B42318] shrink-0" />
                  <span>{handwrittenError}</span>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateHandwrittenNow}
                  disabled={generatingHandwritten}
                  className="px-3 py-1.5 rounded-xl bg-white border border-[#E5DACE] text-[#B42318] text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            )}
          </div>

        </article>
      )}

      {/* Share Modal */}
      {shareModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 animate-fade-in">
          <div className="w-full max-w-md rounded-3xl bg-[#FFFFFF] border border-[#E5DACE] p-6 space-y-5 shadow-xl text-left">
            <div className="flex items-center justify-between border-b border-[#E5DACE] pb-3">
              <h3 className="text-base font-bold text-[#171613] flex items-center gap-2">
                <Share2 className="h-4 w-4 text-[#7C4DEF]" />
                Share Study Note
              </h3>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="p-1.5 rounded-xl text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              {shareError && (
                <div className="p-2.5 rounded-xl bg-[#FBE8E6] border border-[#FBE8E6] text-[#B42318] text-xs font-medium">
                  {shareError}
                </div>
              )}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-[#171613]">Public Link</p>
                  <p className="text-[11px] text-[#625F58]">Anyone with this link can view the note.</p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleShare}
                  disabled={loadingShare}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    isPublic
                      ? 'bg-[#DCEDE2] text-[#065F46] border border-[#DCEDE2]'
                      : 'bg-[#FFFFFF] border border-[#E5DACE] text-[#625F58] hover:text-[#171613]'
                  }`}
                >
                  {loadingShare ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : isPublic ? 'Active' : 'Enable Link'}
                </button>
              </div>

              {isPublic && (
                <div className="space-y-1.5 pt-2">
                  <label className="text-[11px] font-semibold text-[#625F58]">Shareable URL</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={`${window.location.origin}/shared-note/${shareSlug}`}
                      className="flex-1 rounded-lg bg-[#FFFCF7] border border-[#E5DACE] px-3 py-2 text-xs text-[#171613] font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}/shared-note/${shareSlug}`);
                        setCopiedShareLink(true);
                        setTimeout(() => setCopiedShareLink(false), 2000);
                      }}
                      className="px-3 py-2 rounded-lg bg-[#7C4DEF] text-white text-xs font-bold hover:bg-[#6337D6] transition-colors cursor-pointer shadow-sm"
                    >
                      {copiedShareLink ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

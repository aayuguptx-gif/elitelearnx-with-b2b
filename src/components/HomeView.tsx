import React, { useState, useRef, useEffect } from 'react';
import { 
  Sparkles, 
  Upload, 
  Link as LinkIcon, 
  FileText, 
  Youtube, 
  Mic, 
  Clock, 
  ArrowRight, 
  X, 
  Loader2,
  SlidersHorizontal,
  ChevronDown,
  Languages,
  Zap
} from 'lucide-react';
import { Note, User } from '../types';
import { extractTextFromFile, extractTextFromWeb, validateYoutubeUrl } from '../utils/sourceExtractor';
import { UPLOAD_ACCEPT_ATTRIBUTE } from '../utils/uploadAllowlist';
import { cleanTitleFromFilename } from '../utils/validation';
import LanguageSelector from './LanguageSelector';

export type NoteLanguage = string;
export type NoteMode = 'PREMIUM_AI' | 'FAST_HTML';

interface HomeViewProps {
  onNavigate: (page: string) => void;
  onStartGeneration: (data: {
    sourceType: 'youtube' | 'text' | 'pdf' | 'txt' | 'web' | 'file';
    title: string;
    url?: string;
    extractedText?: string;
    language?: NoteLanguage;
    notesMode?: NoteMode;
    customLanguageText?: string;
  }) => void;
  recentNotes: Note[];
  onOpenNote: (note: Note) => void;
  user?: User | null;
}

export default function HomeView({ 
  onNavigate, 
  onStartGeneration, 
  recentNotes = [], 
  onOpenNote,
  user
}: HomeViewProps) {
  const [inputText, setInputText] = useState('');
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    type: 'pdf' | 'txt' | 'file';
    text: string;
  } | null>(null);
  const [extractingFile, setExtractingFile] = useState(false);
  const [inputError, setInputError] = useState('');
  const [recordingActive, setRecordingActive] = useState(false);

  // Restored Notes Configuration Controls
  const [language, setLanguage] = useState<NoteLanguage>('English');
  const [customLanguageText, setCustomLanguageText] = useState('');
  const [notesMode, setNotesMode] = useState<NoteMode>('PREMIUM_AI');
  const [showAdvancedConfig, setShowAdvancedConfig] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Take ONLY the 5 most recent notes
  const top5Recent = recentNotes.slice(0, 5);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setInputError('');
    setExtractingFile(true);

    try {
      const token = localStorage.getItem('token') || '';
      const result = await extractTextFromFile(file, token);
      const text = result.text;

      if (text && text.trim()) {
        setAttachedFile({
          name: file.name,
          type: 'file',
          text: text.trim()
        });
        if (!inputText.trim()) {
          setInputText(cleanTitleFromFilename(file.name));
        }
      } else {
        setInputError(`Could not extract readable text from "${file.name}". Please ensure the file has content or paste text directly.`);
      }
    } catch (err: any) {
      console.error(err);
      setInputError(err.message || 'Failed to extract text from file.');
    } finally {
      setExtractingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleVoiceInput = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setInputError('Speech recognition not supported in this browser. Please type or paste content.');
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-US';
      recognition.interimResults = false;

      recognition.onstart = () => {
        setRecordingActive(true);
        setInputError('');
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setInputText(prev => (prev ? `${prev} ${transcript}` : transcript));
      };

      recognition.onerror = () => {
        setRecordingActive(false);
      };

      recognition.onend = () => {
        setRecordingActive(false);
      };

      recognition.start();
    } catch (err) {
      setRecordingActive(false);
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setInputError('');

    const trimmed = inputText.trim();

    if (attachedFile) {
      onStartGeneration({
        sourceType: attachedFile.type,
        title: trimmed || cleanTitleFromFilename(attachedFile.name),
        extractedText: attachedFile.text,
        language,
        notesMode,
        customLanguageText: language === 'Custom' ? customLanguageText : undefined
      });
      return;
    }

    if (!trimmed) {
      setInputError('Please enter a topic, text, or YouTube link to learn.');
      return;
    }

    // Check if YouTube URL
    if (validateYoutubeUrl(trimmed)) {
      onStartGeneration({
        sourceType: 'youtube',
        title: 'YouTube Lecture Notes',
        url: trimmed,
        language,
        notesMode,
        customLanguageText: language === 'Custom' ? customLanguageText : undefined
      });
      return;
    }

    // Check if web link
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      if (extractingFile) return;
      setExtractingFile(true);
      setInputError('');
      const token = localStorage.getItem('token') || '';
      extractTextFromWeb(trimmed, token)
        .then(result => {
          if (!result.text || result.text.trim().length < 50) {
            throw new Error("We couldn't extract enough readable article text from this URL. Please paste the article text or transcript directly.");
          }
          onStartGeneration({
            sourceType: 'web',
            title: result.title || 'Web Content Notes',
            url: trimmed,
            extractedText: result.text.trim(),
            language,
            notesMode,
            customLanguageText: language === 'Custom' ? customLanguageText : undefined
          });
        })
        .catch((err: any) => {
          console.error("Web extraction error in HomeView:", err);
          setInputError(err.message || "We couldn't extract enough readable article text from this URL. Please paste the article text directly.");
        })
        .finally(() => {
          setExtractingFile(false);
        });
      return;
    }

    // Default: text/topic
    onStartGeneration({
      sourceType: 'text',
      title: trimmed.length > 60 ? trimmed.substring(0, 57) + '...' : trimmed,
      extractedText: trimmed,
      language,
      notesMode,
      customLanguageText: language === 'Custom' ? customLanguageText : undefined
    });
  };

  // Helper for human-readable relative time
  const formatTimeAgo = (dateStr?: string) => {
    if (!dateStr) return 'Recently';
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return dateStr;
      const now = new Date();
      const diffSecs = Math.floor((now.getTime() - date.getTime()) / 1000);
      if (diffSecs < 60) return 'Just now';
      if (diffSecs < 3600) return `${Math.floor(diffSecs / 60)}m ago`;
      if (diffSecs < 86400) return `${Math.floor(diffSecs / 3600)}h ago`;
      const diffDays = Math.floor(diffSecs / 86400);
      if (diffDays === 1) return '1 day ago';
      if (diffDays < 30) return `${diffDays} days ago`;
      return date.toLocaleDateString();
    } catch {
      return 'Recently';
    }
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)] flex flex-col justify-between px-4 sm:px-6 lg:px-8 py-10 max-w-4xl mx-auto w-full animate-fade-in text-white" id="home-view">
      
      {/* Hidden File Input */}
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={handleFileUpload} 
        accept={UPLOAD_ACCEPT_ATTRIBUTE} 
        className="hidden" 
      />

      {/* Main Centered Input Hero */}
      <div className="my-auto py-6 text-center space-y-6 w-full max-w-2xl mx-auto">
        
        {/* Subtle Sparkle Icon Halo */}
        <div className="flex justify-center">
          <div className="h-10 w-10 rounded-full bg-[#182133] border border-[#223049] flex items-center justify-center text-purple-400 shadow-sm shadow-purple-500/10">
            <Sparkles className="h-4.5 w-4.5" />
          </div>
        </div>

        {/* Hero Headings */}
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-white font-sans">
            What do you want to learn?
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 font-light">
            Paste a topic, text, link, or upload your content...
          </p>
        </div>

        {/* Restored Compact Controls Toolbar (Language & Mode) */}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs">
          
          {/* Aesthetic Language Selector */}
          <LanguageSelector
            value={language}
            customText={customLanguageText}
            onChange={(l, custom) => {
              setLanguage(l);
              if (custom !== undefined) setCustomLanguageText(custom);
            }}
            dropdownPlacement="bottom"
          />

          {/* Notes Mode Selector */}
          <div className="flex items-center gap-1 bg-[#121622] border border-[#1e293b] rounded-xl px-2.5 py-1 text-zinc-300">
            <Zap className="h-3 w-3 text-amber-400 shrink-0" />
            <select
              value={notesMode}
              onChange={(e) => setNotesMode(e.target.value as NoteMode)}
              className="bg-transparent text-xs text-white focus:outline-none cursor-pointer pr-1"
            >
              <option value="PREMIUM_AI" className="bg-[#121622] text-white">Premium AI</option>
              <option value="FAST_HTML" className="bg-[#121622] text-white">Fast HTML</option>
            </select>
          </div>
        </div>

        {/* Universal Input Card */}
        <form onSubmit={handleSubmit} className="relative text-left">
          <div className="rounded-2xl border border-white/10 bg-[#121622]/70 backdrop-blur-xl p-4 shadow-2xl focus-within:border-indigo-500/60 focus-within:ring-1 focus-within:ring-indigo-500/30 transition-all">
            
            {/* Attached File Chip */}
            {attachedFile && (
              <div className="mb-2.5 inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-purple-950/40 border border-purple-500/30 text-purple-200 text-xs">
                <FileText className="h-3.5 w-3.5 text-purple-400" />
                <span className="truncate max-w-[200px] sm:max-w-xs">{attachedFile.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachedFile(null)}
                  className="hover:text-white cursor-pointer ml-1"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {/* Extracting file spinner */}
            {extractingFile && (
              <div className="mb-2 inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#182133] text-zinc-300 text-xs">
                <Loader2 className="h-3 w-3 animate-spin text-purple-400" />
                <span>Reading document text...</span>
              </div>
            )}

            {/* Textarea Input */}
            <textarea
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                if (inputError) setInputError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="Paste your topic, text, YouTube link..."
              rows={3}
              className="w-full resize-none bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none leading-relaxed font-sans"
              id="universal-input-field"
            />

            {/* Bottom Toolbar & Generate Button */}
            <div className="pt-2 flex items-center justify-between border-t border-[#1e293b]/60 mt-1">
              
              {/* Left Source Action Buttons */}
              <div className="flex items-center gap-1 sm:gap-2 text-zinc-400">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-1.5 rounded-lg hover:text-white hover:bg-[#1a2335] transition-colors cursor-pointer"
                  title="Upload PDF or TXT file"
                  id="btn-input-upload"
                >
                  <Upload className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const url = prompt('Enter a web article or resource URL:');
                    if (url) setInputText(url);
                  }}
                  className="p-1.5 rounded-lg hover:text-white hover:bg-[#1a2335] transition-colors cursor-pointer"
                  title="Attach Web Link"
                  id="btn-input-link"
                >
                  <LinkIcon className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-1.5 rounded-lg hover:text-white hover:bg-[#1a2335] transition-colors cursor-pointer"
                  title="Upload Study Document"
                  id="btn-input-doc"
                >
                  <FileText className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const yt = prompt('Paste YouTube Video URL:');
                    if (yt) setInputText(yt);
                  }}
                  className="p-1.5 rounded-lg hover:text-white hover:bg-[#1a2335] transition-colors cursor-pointer"
                  title="Paste YouTube Link"
                  id="btn-input-yt"
                >
                  <Youtube className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={handleVoiceInput}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    recordingActive ? 'text-red-400 bg-red-950/40 animate-pulse' : 'hover:text-white hover:bg-[#1a2335]'
                  }`}
                  title="Dictate voice note"
                  id="btn-input-mic"
                >
                  <Mic className="h-4 w-4" />
                </button>
              </div>

              {/* Generate Button */}
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-purple-600/20 active:scale-95 transition-all cursor-pointer font-sans"
                id="btn-input-generate"
              >
                <span>Generate</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>

            </div>

          </div>

          {inputError && (
            <p className="text-xs text-rose-400 mt-2 ml-1 text-left">
              {inputError}
            </p>
          )}
        </form>

      </div>

      {/* Recent Notes (Maximum 5 items) */}
      <div className="w-full max-w-2xl mx-auto pt-4 pb-2 text-left" id="home-recent-section">
        
        <div className="flex items-center justify-between mb-3 px-1">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-400">
            <Clock className="h-3.5 w-3.5 text-zinc-400" />
            <span className="uppercase tracking-wider text-[11px] font-semibold text-zinc-300">Recent</span>
          </div>

          {recentNotes.length > 0 && (
            <button
              onClick={() => onNavigate('history')}
              className="text-xs text-purple-400 hover:text-purple-300 transition-colors flex items-center gap-1 cursor-pointer font-medium"
              id="btn-home-view-all-history"
            >
              <span>View All History</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* List of Recent Items */}
        {top5Recent.length > 0 ? (
          <div className="space-y-1.5">
            {top5Recent.map((note) => (
              <div
                key={note.id}
                onClick={() => onOpenNote(note)}
                className="group flex items-center justify-between p-3 rounded-xl bg-[#121622]/60 backdrop-blur-md hover:bg-[#182133]/80 border border-white/[0.08] hover:border-white/20 transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0 pr-3">
                  <div className="h-7 w-7 rounded-lg bg-[#182133] group-hover:bg-purple-600/20 border border-[#223049] flex items-center justify-center shrink-0 text-zinc-400 group-hover:text-purple-300 transition-colors">
                    {note.youtubeUrl && note.youtubeUrl !== 'text-source' ? (
                      <Youtube className="h-3.5 w-3.5 text-red-400" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                  </div>
                  <span className="text-xs font-medium text-zinc-200 group-hover:text-white truncate">
                    {note.title || 'Untitled Study Guide'}
                  </span>
                </div>

                <div className="shrink-0 flex items-center gap-2 text-[11px] text-zinc-500 group-hover:text-zinc-400">
                  <span>{formatTimeAgo(note.date)}</span>
                  <ArrowRight className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity text-purple-400" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4 rounded-xl border border-dashed border-[#1e293b] text-center text-xs text-zinc-500 font-light">
            No recent study notes yet. Enter a topic, link, or upload a document to get started.
          </div>
        )}

      </div>

    </div>
  );
}

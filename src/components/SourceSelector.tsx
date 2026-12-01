import React, { useState, useEffect, useRef } from 'react';
import { Youtube, FileText, Upload, Clipboard, Loader2, CheckCircle, AlertCircle, Mic, Music, Volume2, Globe, RotateCcw } from 'lucide-react';
import { extractTextFromFile, extractTextFromWeb, StudySourceType, ExtractedSourceData, validateYoutubeUrl } from '../utils/sourceExtractor';
import {
  ALLOWED_AUDIO_EXTENSIONS,
  ALLOWED_UPLOAD_SUMMARY,
  AUDIO_UPLOAD_ACCEPT_ATTRIBUTE,
  UPLOAD_ACCEPT_ATTRIBUTE,
  validateSelectedFileClient,
} from '../utils/uploadAllowlist';
import LiveRecordingWaveform from './LiveRecordingWaveform';

interface SourceSelectorProps {
  token: string;
  onChange: (data: ExtractedSourceData | null) => void;
  initialData?: ExtractedSourceData | null;
  onError?: (msg: string | null) => void;
}

export default function SourceSelector({ token, onChange, initialData, onError }: SourceSelectorProps) {
  const [sourceType, setSourceType] = useState<StudySourceType>(initialData?.sourceType || 'youtube');
  const [youtubeUrl, setYoutubeUrl] = useState(initialData?.sourceType === 'youtube' ? initialData.youtubeUrl || '' : '');
  const [youtubeTitle, setYoutubeTitle] = useState(initialData?.sourceType === 'youtube' ? initialData.title || '' : '');
  const [textPaste, setTextPaste] = useState(initialData?.sourceType === 'text' ? initialData.extractedText || '' : '');
  const [textTitle, setTextTitle] = useState(initialData?.sourceType === 'text' ? initialData.title || '' : '');
  
  // Audio state
  const [audioSubTab, setAudioSubTab] = useState<'record' | 'upload'>('record');
  
  // Any Web Link states
  const [webUrl, setWebUrl] = useState(initialData?.sourceType === 'web_link' ? initialData.webUrl || '' : '');
  const [webTitle, setWebTitle] = useState(initialData?.sourceType === 'web_link' ? initialData.title || '' : '');
  const [webText, setWebText] = useState(initialData?.sourceType === 'web_link' ? initialData.extractedText || '' : '');
  
  // File upload states
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedAudioFile, setUploadedAudioFile] = useState<File | null>(null);
  
  // Audio recording states
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [recordedTranscript, setRecordedTranscript] = useState('');
  const [recordingError, setRecordingError] = useState<string | null>(null);
  
  // Extraction state
  const [status, setStatus] = useState<'idle' | 'extracting' | 'success' | 'error'>('idle');
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [currentFileTitle, setCurrentFileTitle] = useState<string>('');
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const recordedBaseRef = useRef<string>('');
  const committedTranscriptRef = useRef<string>('');
  const interimTranscriptRef = useRef<string>('');
  const lastCommittedIndexRef = useRef<number>(-1);
  const isRecordingRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);

  // Unsaved Voice Draft Recovery State
  const [savedVoiceDraft, setSavedVoiceDraft] = useState<{ text: string; updatedAt: number; wordCount: number } | null>(null);

  const saveVoiceDraft = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    try {
      localStorage.setItem('elx_voice_draft_modal', JSON.stringify({
        text: trimmed,
        updatedAt: Date.now(),
        wordCount: trimmed.split(/\s+/).filter(Boolean).length
      }));
    } catch (e) {
      console.warn("Could not save voice draft to localStorage", e);
    }
  };

  const clearVoiceDraft = () => {
    try {
      localStorage.removeItem('elx_voice_draft_modal');
    } catch (e) {}
    setSavedVoiceDraft(null);
  };

  // Check for recovered voice draft on mount (valid up to 24 hours)
  useEffect(() => {
    try {
      const raw = localStorage.getItem('elx_voice_draft_modal');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.text === 'string' && parsed.text.trim().length > 0) {
          if (Date.now() - parsed.updatedAt < 86400000) {
            setSavedVoiceDraft(parsed);
          } else {
            localStorage.removeItem('elx_voice_draft_modal');
          }
        }
      }
    } catch (e) {
      console.warn("Error reading voice draft", e);
    }
  }, []);

  // Protect against accidental tab close or page reload during active recording
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isRecordingRef.current) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Timer Effect
  useEffect(() => {
    let interval: any = null;
    if (isRecording && !isPaused) {
      interval = setInterval(() => {
        setRecordingDuration(prev => prev + 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRecording, isPaused]);

  // Notify parent on state change
  const reportChange = (data: ExtractedSourceData | null) => {
    onChange(data);
  };

  // Synchronize internal state with initialData prop to prevent stale topic/URL leaks
  useEffect(() => {
    if (initialData === null || initialData === undefined) {
      setYoutubeUrl('');
      setYoutubeTitle('');
      setTextPaste('');
      setTextTitle('');
      setWebUrl('');
      setWebTitle('');
      setWebText('');
      setUploadedFile(null);
      setRecordedTranscript('');
      setStatus('idle');
      setStatusMsg('');
      setCurrentFileTitle('');
      if (onError) onError(null);
    } else {
      setSourceType(initialData.sourceType);
      if (initialData.sourceType === 'youtube') {
        setYoutubeUrl(initialData.youtubeUrl || '');
        setYoutubeTitle(initialData.title || '');
      } else if (initialData.sourceType === 'text') {
        setTextPaste(initialData.extractedText || '');
        setTextTitle(initialData.title || '');
      } else if (initialData.sourceType === 'web_link') {
        setWebUrl(initialData.webUrl || '');
        setWebTitle(initialData.title || '');
        setWebText(initialData.extractedText || '');
      } else if (initialData.sourceType === 'file') {
        setCurrentFileTitle(initialData.filename || initialData.title || '');
        setStatus('success');
      }
    }
  }, [initialData]);

  // Reset extraction state when switching tabs
  const handleTabChange = (type: StudySourceType) => {
    // If recording, stop it first
    if (isRecording) {
      stopRecording();
    }

    setSourceType(type);
    setStatus('idle');
    setStatusMsg('');
    if (onError) onError(null);
    setRecordingError(null);
    
    // Auto-update parent based on tab selection
    if (type === 'youtube') {
      if (youtubeUrl && validateYoutubeUrl(youtubeUrl)) {
        reportChange({
          sourceType: 'youtube',
          extractedText: '',
          title: youtubeTitle || 'YouTube Lecture',
          youtubeUrl
        });
      } else {
        reportChange(null);
      }
    } else if (type === 'text') {
      if (textPaste.trim().length >= 30) {
        reportChange({
          sourceType: 'text',
          extractedText: textPaste,
          title: textTitle.trim() || ''
        });
      } else {
        reportChange(null);
      }
    } else if (type === 'audio') {
      if (audioSubTab === 'record') {
        if (recordedTranscript.trim().length >= 20) {
          reportChange({
            sourceType: 'audio',
            extractedText: recordedTranscript,
            title: ''
          });
        } else {
          reportChange(null);
        }
      } else {
        if (uploadedAudioFile && status === 'success') {
          reportChange({
            sourceType: 'audio',
            extractedText: statusMsg,
            title: currentFileTitle || 'Uploaded Audio Material'
          });
        } else {
          reportChange(null);
        }
      }
    } else if (type === 'web_link') {
      if (webUrl && webText) {
        reportChange({
          sourceType: 'web_link',
          extractedText: webText,
          title: webTitle || 'Web Article',
          webUrl
        });
      } else {
        reportChange(null);
      }
    } else {
      reportChange(null); // File waits for extraction success
    }
  };

  // YouTube validation effect
  useEffect(() => {
    if (sourceType === 'youtube') {
      if (youtubeUrl && validateYoutubeUrl(youtubeUrl)) {
        reportChange({
          sourceType: 'youtube',
          extractedText: '',
          title: youtubeTitle || 'YouTube Lecture',
          youtubeUrl
        });
        if (onError) onError(null);
      } else {
        reportChange(null);
      }
    }
  }, [youtubeUrl, youtubeTitle, sourceType]);

  // Text validation effect
  useEffect(() => {
    if (sourceType === 'text') {
      const trimmed = textPaste.trim();
      if (trimmed.length >= 30) {
        reportChange({
          sourceType: 'text',
          extractedText: trimmed,
          title: textTitle.trim() || 'Pasted Study Text'
        });
        if (onError) onError(null);
      } else {
        reportChange(null);
        if (trimmed.length > 0 && trimmed.length < 30) {
          if (onError) onError('Text must be at least 30 characters long to provide enough educational context.');
        }
      }
    }
  }, [textPaste, textTitle, sourceType]);

  // Handle strict study document extraction (PDF, Excel, PowerPoint, MS Office, Pages, TXT, CSV)
  const handleFileChange = async (file: File) => {
    const check = await validateSelectedFileClient(file);
    if (!check.ok) {
      const errText = check.error || 'Unsupported file format.';
      setStatus('error');
      setCurrentFileTitle(file.name);
      setStatusMsg(errText);
      if (onError) onError(errText);
      reportChange(null);
      return;
    }

    setUploadedFile(file);
    setCurrentFileTitle(file.name);
    setStatus('extracting');
    setStatusMsg('Extracting syllabus content & formatting structures from your document...');
    if (onError) onError(null);

    try {
      const result = await extractTextFromFile(file, token);
      setStatus('success');
      setStatusMsg(`Successfully extracted ${result.text.length} characters from "${file.name}".`);
      reportChange({
        sourceType: 'file',
        extractedText: result.text,
        title: file.name.replace(/\.[^/.]+$/, ""),
        filename: file.name
      });
    } catch (err: any) {
      console.error(err);
      setStatus('error');
      const failMsg = err.message || "We couldn't extract enough readable text from this file. Please try another file or paste text manually.";
      setStatusMsg(failMsg);
      if (onError) onError(failMsg);
      reportChange(null);
    }
  };

  // Handle validated audio file upload extraction
  const handleAudioFileChange = async (file: File) => {
    const check = await validateSelectedFileClient(file);
    if (!check.ok || !check.ext || !(ALLOWED_AUDIO_EXTENSIONS as readonly string[]).includes(check.ext)) {
      const unsupportedMsg = check.error && !check.ok
        ? check.error
        : 'Unsupported audio format. Only MP3, WAV, M4A, AAC, OGG, FLAC, and WEBM audio files are allowed.';
      setStatus('error');
      setCurrentFileTitle(file.name);
      setStatusMsg(unsupportedMsg);
      if (onError) onError(unsupportedMsg);
      reportChange(null);
      return;
    }

    setUploadedAudioFile(file);
    setCurrentFileTitle(file.name);
    setStatus('extracting');
    setStatusMsg('Transcribing spoken curriculum dialogues with high-fidelity Gemini models...');
    if (onError) onError(null);

    try {
      const result = await extractTextFromFile(file, token);
      setStatus('success');
      setStatusMsg(`Successfully transcribed ${result.text.length} characters of audio.`);
      reportChange({
        sourceType: 'audio',
        extractedText: result.text,
        title: file.name.replace(/\.[^/.]+$/, ""),
        filename: file.name
      });
    } catch (err: any) {
      console.error(err);
      setStatus('error');
      const failMsg = err.message || "We couldn't extract enough readable text from this file. Please try another file or paste text manually.";
      setStatusMsg(failMsg);
      if (onError) onError(failMsg);
      reportChange(null);
    }
  };

  // SPEECH RECOGNITION RECORDER LOGIC
  const startRecording = (isResume = false) => {
    setRecordingError(null);
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setRecordingError("Your current browser does not support Speech Recognition. Please try another browser (like Chrome or Edge) or use the 'Upload Audio' option instead.");
      return;
    }

    try {
      if (!isResume) {
        recordedBaseRef.current = recordedTranscript.trim();
        committedTranscriptRef.current = '';
        interimTranscriptRef.current = '';
        setRecordingDuration(0);
      }

      setIsRecording(true);
      isRecordingRef.current = true;
      setIsPaused(false);
      isPausedRef.current = false;
      lastCommittedIndexRef.current = -1;

      const rec = new SpeechRecognition();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';

      rec.onstart = () => {
        setIsRecording(true);
      };

      rec.onerror = (e: any) => {
        console.error("SpeechRecognition error", e);
        if (e.error === 'not-allowed') {
          setRecordingError("Microphone access blocked. Please allow microphone permissions in your browser bar and try again.");
          stopRecording();
        } else {
          setRecordingError(`Speech error occurred: ${e.error}`);
        }
      };

      rec.onend = () => {
        if (!isRecordingRef.current || isPausedRef.current) {
          return;
        }
        try {
          startRecording(true);
        } catch (e) {
          stopRecording();
        }
      };

      rec.onresult = (e: any) => {
        let interimTranscript = '';

        for (let i = e.resultIndex; i < e.results.length; ++i) {
          const item = e.results[i];
          if (item.isFinal) {
            if (i > lastCommittedIndexRef.current) {
              const chunk = item[0].transcript.trim();
              if (chunk) {
                committedTranscriptRef.current = committedTranscriptRef.current
                  ? `${committedTranscriptRef.current} ${chunk}`
                  : chunk;
              }
              lastCommittedIndexRef.current = i;
            }
          } else {
            // Temporary hypothesis: overwrite, NEVER accumulate across events
            interimTranscript = item[0].transcript;
          }
        }

        interimTranscriptRef.current = interimTranscript.trim();

        const parts: string[] = [];
        if (recordedBaseRef.current) parts.push(recordedBaseRef.current);
        if (committedTranscriptRef.current) parts.push(committedTranscriptRef.current);
        if (interimTranscriptRef.current) parts.push(interimTranscriptRef.current);

        const display = parts.join(' ').replace(/\s+/g, ' ').trim();
        setRecordedTranscript(display);
        if (display) {
          saveVoiceDraft(display);
        }

        const committed = [recordedBaseRef.current, committedTranscriptRef.current].filter(Boolean).join(' ').trim();
        if (committed.length >= 20) {
          reportChange({
            sourceType: 'audio',
            extractedText: committed,
            title: ''
          });
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch (e: any) {
      console.error(e);
      setRecordingError(`Failed to initialize microphone: ${e.message}`);
      stopRecording();
    }
  };

  const stopRecording = () => {
    isRecordingRef.current = false;
    isPausedRef.current = false;
    setIsRecording(false);
    setIsPaused(false);
    setRecordingDuration(0);

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (err) {
        console.error(err);
      }
      recognitionRef.current = null;
    }

    interimTranscriptRef.current = '';
    const committed = [recordedBaseRef.current, committedTranscriptRef.current].filter(Boolean).join(' ').trim();
    recordedBaseRef.current = committed;
    committedTranscriptRef.current = '';
    setRecordedTranscript(committed);
    if (committed) {
      saveVoiceDraft(committed);
    }
    if (committed.length >= 20) {
      reportChange({
        sourceType: 'audio',
        extractedText: committed,
        title: ''
      });
    }
  };

  const handleTogglePause = () => {
    if (!isRecording) return;
    if (isPaused) {
      startRecording(true);
    } else {
      isPausedRef.current = true;
      setIsPaused(true);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (e) {}
        recognitionRef.current = null;
      }
      interimTranscriptRef.current = '';
      const committed = [recordedBaseRef.current, committedTranscriptRef.current].filter(Boolean).join(' ').trim();
      setRecordedTranscript(committed);
      if (committed) {
        saveVoiceDraft(committed);
      }
    }
  };

  const clearRecordedTranscript = () => {
    recordedBaseRef.current = '';
    committedTranscriptRef.current = '';
    interimTranscriptRef.current = '';
    setRecordedTranscript('');
    clearVoiceDraft();
    reportChange(null);
  };

  return (
    <div className="space-y-6" id="universal-source-selector">
      <div className="flex flex-col gap-2">
        <label className="text-xs text-zinc-400 font-mono block uppercase tracking-wider">STUDY MATERIAL SOURCE</label>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-2.5">
          {/* YouTube */}
          <button
            type="button"
            onClick={() => handleTabChange('youtube')}
            className={`flex items-center justify-center gap-1.5 py-2.5 sm:py-3 px-2 rounded-xl font-bold text-[10.5px] xs:text-xs border transition-all cursor-pointer min-w-0 min-h-[44px] ${
              sourceType === 'youtube'
                ? 'border-indigo-500 bg-indigo-500/15 text-white shadow-[0_0_15px_rgba(99,102,241,0.15)]'
                : 'border-white/10 bg-[#121212]/60 text-zinc-400 hover:border-white/20 hover:bg-[#121212]/95 hover:text-white'
            }`}
          >
            <Youtube className={`h-3.5 w-3.5 shrink-0 ${sourceType === 'youtube' ? 'text-indigo-400' : 'text-zinc-400'}`} />
            <span className="truncate">YouTube Link</span>
          </button>

          {/* Upload File */}
          <button
            type="button"
            onClick={() => handleTabChange('file')}
            className={`flex items-center justify-center gap-1.5 py-2.5 sm:py-3 px-2 rounded-xl font-bold text-[10.5px] xs:text-xs border transition-all cursor-pointer min-w-0 min-h-[44px] ${
              sourceType === 'file'
                ? 'border-indigo-500 bg-indigo-500/15 text-white shadow-[0_0_15px_rgba(99,102,241,0.15)]'
                : 'border-white/10 bg-[#121212]/60 text-zinc-400 hover:border-white/20 hover:bg-[#121212]/95 hover:text-white'
            }`}
          >
            <FileText className={`h-3.5 w-3.5 shrink-0 ${sourceType === 'file' ? 'text-indigo-400' : 'text-zinc-400'}`} />
            <span className="truncate">Upload File</span>
          </button>

          {/* Paste Text */}
          <button
            type="button"
            onClick={() => handleTabChange('text')}
            className={`flex items-center justify-center gap-1.5 py-2.5 sm:py-3 px-2 rounded-xl font-bold text-[10.5px] xs:text-xs border transition-all cursor-pointer min-w-0 min-h-[44px] ${
              sourceType === 'text'
                ? 'border-indigo-500 bg-indigo-500/15 text-white shadow-[0_0_15px_rgba(99,102,241,0.15)]'
                : 'border-white/10 bg-[#121212]/60 text-zinc-400 hover:border-white/20 hover:bg-[#121212]/95 hover:text-white'
            }`}
          >
            <Clipboard className={`h-3.5 w-3.5 shrink-0 ${sourceType === 'text' ? 'text-indigo-400' : 'text-zinc-400'}`} />
            <span className="truncate">Paste Text</span>
          </button>

          {/* Combined Audio */}
          <button
            type="button"
            onClick={() => handleTabChange('audio')}
            className={`flex items-center justify-center gap-1.5 py-2.5 sm:py-3 px-2 rounded-xl font-bold text-[10.5px] xs:text-xs border transition-all cursor-pointer min-w-0 min-h-[44px] ${
              sourceType === 'audio'
                ? 'border-indigo-500 bg-indigo-500/15 text-white shadow-[0_0_15px_rgba(99,102,241,0.15)]'
                : 'border-white/10 bg-[#121212]/60 text-zinc-400 hover:border-white/20 hover:bg-[#121212]/95 hover:text-white'
            }`}
          >
            <Mic className={`h-3.5 w-3.5 shrink-0 ${sourceType === 'audio' ? 'text-indigo-400' : 'text-zinc-400'}`} />
            <span className="truncate">Audio (Record/Upload)</span>
          </button>

          {/* Any Web Link */}
          <button
            type="button"
            onClick={() => handleTabChange('web_link')}
            className={`flex items-center justify-center gap-1.5 py-2.5 sm:py-3 px-2 rounded-xl font-bold text-[10.5px] xs:text-xs border transition-all cursor-pointer min-w-0 min-h-[44px] col-span-2 sm:col-span-1 ${
              sourceType === 'web_link'
                ? 'border-indigo-500 bg-indigo-500/15 text-white shadow-[0_0_15px_rgba(99,102,241,0.15)]'
                : 'border-white/10 bg-[#121212]/60 text-zinc-400 hover:border-white/20 hover:bg-[#121212]/95 hover:text-white'
            }`}
          >
            <Globe className={`h-3.5 w-3.5 shrink-0 ${sourceType === 'web_link' ? 'text-indigo-400' : 'text-zinc-400'}`} />
            <span className="truncate">Any Web Link</span>
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#121622]/70 backdrop-blur-xl shadow-xl p-5">
        {/* TAB 1: YouTube Link */}
        {sourceType === 'youtube' && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white mb-1">YouTube Lecture Link</h3>
              <p className="text-xs text-zinc-400 mb-3">Paste any YouTube lecture link below directly to build academic guides.</p>
            </div>
            <div className="space-y-3">
              <input
                type="url"
                placeholder="e.g. https://www.youtube.com/watch?v=dQw4w9WgXcQ"
                value={youtubeUrl}
                onChange={(e) => {
                  setYoutubeUrl(e.target.value);
                  if (!validateYoutubeUrl(e.target.value) && e.target.value) {
                    if (onError) onError('Please enter a valid YouTube video watch link.');
                  } else {
                    if (onError) onError(null);
                  }
                }}
                className="w-full bg-[#0b0d14]/70 backdrop-blur-sm border border-white/10 rounded-xl px-4 py-3 text-xs text-white focus:outline-none focus:border-indigo-500/50 transition-colors"
              />
              <input
                type="text"
                placeholder="Lecture Title (Optional)"
                value={youtubeTitle}
                onChange={(e) => setYoutubeTitle(e.target.value)}
                className="w-full bg-[#0b0d14]/70 backdrop-blur-sm border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-indigo-500/50 transition-colors"
              />
            </div>
          </div>
        )}

        {/* TAB 2: Upload File */}
        {sourceType === 'file' && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white mb-1">Upload Study File</h3>
              <p className="text-xs text-zinc-400 mb-3">Upload {ALLOWED_UPLOAD_SUMMARY} documents to generate notes.</p>
            </div>
            
            <div 
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files[0];
                if (file) handleFileChange(file);
              }}
              className="border border-dashed border-white/15 hover:border-indigo-400/50 bg-black/30 hover:bg-[#181d2e]/50 backdrop-blur-sm rounded-2xl p-6 text-center cursor-pointer transition-all flex flex-col items-center gap-3 group"
            >
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileChange(file);
                  e.target.value = '';
                }}
                accept={UPLOAD_ACCEPT_ATTRIBUTE}
                className="hidden" 
              />
              <div className="h-10 w-10 rounded-xl bg-purple-500/10 flex items-center justify-center text-purple-400 border border-purple-500/20 group-hover:scale-110 transition-transform">
                <Upload className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-zinc-200">Drag & drop your study document here, or <span className="text-purple-400 hover:underline">browse</span></p>
                <p className="text-[10px] text-zinc-500 mt-1">Allowed only: PDF, MS Office (Word/DOCX/DOC/RTF/ODT), Excel (XLSX/XLS/ODS), PowerPoint (PPTX/PPT/ODP), Pages, TXT, CSV, Images (JPG/PNG/WEBP/GIF/BMP/HEIC) & Audio (MP3/WAV/M4A/AAC/OGG/FLAC/WEBM) up to 15MB.</p>
              </div>
            </div>

            {/* Loading / Status block */}
            {status !== 'idle' && (
              <div className={`rounded-xl border p-4 flex items-start gap-3 animate-fade-in ${
                status === 'extracting' ? 'border-purple-500/20 bg-purple-950/5' :
                status === 'success' ? 'border-green-500/20 bg-green-950/5' :
                'border-red-500/20 bg-red-950/5'
              }`}>
                <div className="mt-0.5">
                  {status === 'extracting' && <Loader2 className="h-4 w-4 text-purple-400 animate-spin" />}
                  {status === 'success' && <CheckCircle className="h-4 w-4 text-green-400" />}
                  {status === 'error' && <AlertCircle className="h-4 w-4 text-red-400" />}
                </div>
                <div className="flex-1 space-y-1">
                  <h4 className="text-xs font-bold text-white">
                    {status === 'extracting' && 'Extracting Study Material'}
                    {status === 'success' && `Ready: ${currentFileTitle}`}
                    {status === 'error' && 'Extraction Failed'}
                  </h4>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    {statusMsg}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Paste Text */}
        {sourceType === 'text' && (
          <div className="space-y-4">
            <div className="flex justify-between items-end">
              <div>
                <h3 className="text-sm font-bold text-white mb-1">Paste Study Text</h3>
                <p className="text-xs text-zinc-400 mb-3">Manually paste references, transcripts, syllabus guides or documentation chunks directly.</p>
              </div>
              <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                textPaste.trim().length >= 100 ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'
              }`}>
                {textPaste.trim().length} / 100 min chars
              </span>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                placeholder="Study Material Topic / Title"
                value={textTitle}
                onChange={(e) => setTextTitle(e.target.value)}
                className="w-full bg-black border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-blue-500/50 transition-colors"
              />
              <textarea
                placeholder="Paste reference materials or custom transcript chunks here (minimum 100 characters to process)..."
                value={textPaste}
                onChange={(e) => setTextPaste(e.target.value)}
                rows={6}
                className="w-full bg-black border border-white/10 rounded-xl px-4 py-3 text-xs text-white focus:outline-none focus:border-blue-500/50 transition-colors font-sans leading-relaxed"
              />
            </div>
          </div>
        )}

        {/* TAB 4: Combined Audio */}
        {sourceType === 'audio' && (
          <div className="space-y-4 animate-fade-in">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="text-sm font-bold text-white mb-1">Audio Materials</h3>
                <p className="text-xs text-zinc-400">Record live lectures or upload validated audio recordings (MP3, WAV, M4A, AAC, OGG, FLAC, WEBM).</p>
              </div>
              
              {/* Dual Selector Switch */}
              <div className="flex bg-black p-1 rounded-xl border border-white/5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setAudioSubTab('record');
                    setStatus('idle');
                    setStatusMsg('');
                    if (onError) onError(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    audioSubTab === 'record'
                      ? 'bg-emerald-950/40 text-emerald-400 border border-emerald-500/20'
                      : 'text-zinc-500 hover:text-zinc-300 border border-transparent'
                  }`}
                >
                  Record Live
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAudioSubTab('upload');
                    setStatus('idle');
                    setStatusMsg('');
                    if (onError) onError(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    audioSubTab === 'upload'
                      ? 'bg-pink-950/40 text-pink-400 border border-pink-500/20'
                      : 'text-zinc-500 hover:text-zinc-300 border border-transparent'
                  }`}
                >
                  Upload File
                </button>
              </div>
            </div>

            {audioSubTab === 'record' ? (
              <div className="flex flex-col items-center justify-center p-6 border border-zinc-800 rounded-2xl bg-black/30 gap-4">
                <button
                  type="button"
                  onClick={isRecording ? stopRecording : () => startRecording(false)}
                  className={`h-16 w-16 rounded-full flex items-center justify-center border transition-all duration-300 relative ${
                    isRecording 
                      ? 'border-red-500 bg-red-500/20 text-red-400 animate-pulse scale-105' 
                      : 'border-emerald-500 bg-emerald-500/15 text-emerald-400 hover:scale-105'
                  }`}
                >
                  <Mic className="h-7 w-7" />
                  {isRecording && (
                    <span className="absolute -inset-2 rounded-full border border-red-500/30 animate-ping" />
                  )}
                </button>

                <div className="text-center space-y-1">
                  <span className={`text-xs font-bold ${isRecording ? 'text-red-400' : 'text-zinc-400'}`}>
                    {isRecording ? 'Listening live... Click again to Stop' : 'Ready to record microphone'}
                  </span>
                  <p className="text-[10px] text-zinc-500">Transcribes standard audio voice input directly.</p>
                </div>

                {recordingError && (
                  <div className="w-full max-w-md rounded-xl border border-red-500/20 bg-red-950/5 p-3 flex items-start gap-2.5 text-left">
                    <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                    <p className="text-[11px] text-red-200 leading-relaxed">
                      {recordingError}
                    </p>
                  </div>
                )}

                {/* Recovered Unsaved Voice Draft Banner */}
                {savedVoiceDraft && !recordedTranscript.trim() && (
                  <div className="w-full max-w-md p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3 text-xs animate-in fade-in duration-200">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-400 shrink-0">
                        <RotateCcw className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 text-left">
                        <p className="font-semibold text-amber-200 truncate">
                          Unsaved Voice Recording Recovered
                        </p>
                        <p className="text-[11px] text-amber-300/80 truncate">
                          {savedVoiceDraft.wordCount} words preserved safely
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setRecordedTranscript(savedVoiceDraft.text);
                          recordedBaseRef.current = savedVoiceDraft.text;
                          reportChange({
                            sourceType: 'audio',
                            extractedText: savedVoiceDraft.text,
                            title: ''
                          });
                          setSavedVoiceDraft(null);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs transition-colors shadow-xs cursor-pointer"
                      >
                        Restore Draft
                      </button>
                      <button
                        type="button"
                        onClick={clearVoiceDraft}
                        className="px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-zinc-400 font-medium text-xs transition-colors cursor-pointer"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                )}

                {recordedTranscript && (
                  <div className="w-full space-y-2 mt-2 text-left animate-fade-in">
                    <div className="flex justify-between items-center border-b border-zinc-800 pb-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">Transcribed Voice Notes:</span>
                      <button
                        type="button"
                        onClick={clearRecordedTranscript}
                        className="text-[10px] font-mono text-zinc-500 hover:text-zinc-300 transition-colors"
                      >
                        Reset Recording
                      </button>
                    </div>
                    <div className="max-h-36 overflow-y-auto p-3.5 rounded-xl border border-zinc-800/60 bg-black/50 text-xs text-zinc-300 leading-relaxed font-sans max-w-full">
                      {recordedTranscript}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div 
                  onClick={() => audioInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files[0];
                    if (file) handleAudioFileChange(file);
                  }}
                  className="border border-dashed border-zinc-700 hover:border-pink-500/50 bg-black/40 hover:bg-pink-950/5 rounded-2xl p-6 text-center cursor-pointer transition-all flex flex-col items-center gap-3 group"
                >
                  <input 
                    type="file" 
                    ref={audioInputRef}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleAudioFileChange(file);
                      e.target.value = '';
                    }}
                    accept={AUDIO_UPLOAD_ACCEPT_ATTRIBUTE}
                    className="hidden" 
                  />
                  <div className="h-10 w-10 rounded-xl bg-indigo-500/10 flex items-center justify-center text-indigo-400 border border-indigo-500/20 group-hover:scale-110 transition-transform">
                    <Volume2 className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-zinc-200">Drag & drop your audio file here, or <span className="text-indigo-400 hover:underline">browse</span></p>
                    <p className="text-[10px] text-zinc-500 mt-1">Allowed audio: MP3, WAV, M4A, AAC, OGG, FLAC, WEBM up to 15MB.</p>
                  </div>
                </div>

                {/* Loading / Status block */}
                {status !== 'idle' && (
                  <div className={`rounded-xl border p-4 flex items-start gap-3 animate-fade-in ${
                    status === 'extracting' ? 'border-indigo-500/20 bg-indigo-950/5' :
                    status === 'success' ? 'border-emerald-500/20 bg-emerald-950/5' :
                    'border-red-500/20 bg-red-950/5'
                  }`}>
                    <div className="mt-0.5">
                      {status === 'extracting' && <Loader2 className="h-4 w-4 text-indigo-400 animate-spin" />}
                      {status === 'success' && <CheckCircle className="h-4 w-4 text-emerald-400" />}
                      {status === 'error' && <AlertCircle className="h-4 w-4 text-red-400" />}
                    </div>
                    <div className="flex-1 space-y-1">
                      <h4 className="text-xs font-bold text-white">
                        {status === 'extracting' && 'Processing Audio Speech'}
                        {status === 'success' && `Ready: ${currentFileTitle}`}
                        {status === 'error' && 'Transcription Failed'}
                      </h4>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        {statusMsg}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: Any Web Link */}
        {sourceType === 'web_link' && (
          <div className="space-y-4 animate-fade-in">
            <div>
              <h3 className="text-sm font-bold text-white mb-1">Any Web Link</h3>
              <p className="text-xs text-zinc-400 mb-3">Paste any website URL (blog post, documentation, news, or wiki page) to parse and extract its educational text.</p>
            </div>
            
            <div className="space-y-3">
              <div className="flex gap-2">
                <input
                  type="url"
                  placeholder="e.g. https://en.wikipedia.org/wiki/Artificial_intelligence"
                  value={webUrl}
                  onChange={(e) => {
                    setWebUrl(e.target.value);
                  }}
                  className="flex-1 bg-black border border-white/10 rounded-xl px-4 py-3 text-xs text-white focus:outline-none focus:border-pink-500/50 transition-colors"
                />
                <button
                  type="button"
                  disabled={!webUrl || status === 'extracting'}
                  onClick={async () => {
                    if (!webUrl.trim()) return;
                    setStatus('extracting');
                    setStatusMsg('Fetching and parsing webpage contents securely...');
                    if (onError) onError(null);
                    try {
                      const result = await extractTextFromWeb(webUrl, token);
                      setWebText(result.text);
                      setWebTitle(result.title);
                      setStatus('success');
                      setStatusMsg(`Successfully extracted webpage content.`);
                      reportChange({
                        sourceType: 'web_link',
                        extractedText: result.text,
                        title: result.title,
                        webUrl: webUrl
                      });
                    } catch (err: any) {
                      console.error(err);
                      setStatus('error');
                      const failMsg = err.message || "Failed to extract text from webpage. Please make sure the URL is public and correct.";
                      setStatusMsg(failMsg);
                      if (onError) onError(failMsg);
                      reportChange(null);
                    }
                  }}
                  className="bg-pink-600 hover:bg-pink-500 disabled:opacity-50 disabled:hover:bg-pink-600 text-white font-bold text-xs px-4 rounded-xl cursor-pointer transition-colors flex items-center gap-1.5 shrink-0"
                >
                  {status === 'extracting' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Globe className="h-3.5 w-3.5" />
                  )}
                  Extract Link
                </button>
              </div>

              {webTitle && status === 'success' && (
                <div className="space-y-2 animate-fade-in">
                  <input
                    type="text"
                    placeholder="Webpage Title"
                    value={webTitle}
                    onChange={(e) => {
                      setWebTitle(e.target.value);
                      reportChange({
                        sourceType: 'web_link',
                        extractedText: webText,
                        title: e.target.value || 'Web Article',
                        webUrl: webUrl
                      });
                    }}
                    className="w-full bg-black border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-pink-500/50 transition-colors"
                  />
                  <div className="max-h-36 overflow-y-auto p-3.5 rounded-xl border border-zinc-800/60 bg-black/50 text-xs text-zinc-400 leading-relaxed font-sans">
                    <p className="text-[10px] font-mono text-zinc-500 mb-1.5 uppercase tracking-wider font-bold">Extracted Content Preview</p>
                    <p className="line-clamp-4 leading-relaxed">{webText}</p>
                  </div>
                </div>
              )}
            </div>

            {/* Loading / Status block */}
            {status !== 'idle' && (
              <div className={`rounded-xl border p-4 flex items-start gap-3 animate-fade-in ${
                status === 'extracting' ? 'border-pink-500/20 bg-pink-950/5' :
                status === 'success' ? 'border-green-500/20 bg-green-950/5' :
                'border-red-500/20 bg-red-950/5'
              }`}>
                <div className="mt-0.5">
                  {status === 'extracting' && <Loader2 className="h-4 w-4 text-pink-400 animate-spin" />}
                  {status === 'success' && <CheckCircle className="h-4 w-4 text-green-400" />}
                  {status === 'error' && <AlertCircle className="h-4 w-4 text-red-400" />}
                </div>
                <div className="flex-1 space-y-1">
                  <h4 className="text-xs font-bold text-white">
                    {status === 'extracting' && 'Extracting Web Content'}
                    {status === 'success' && `Ready: ${webTitle}`}
                    {status === 'error' && 'Extraction Failed'}
                  </h4>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    {statusMsg}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

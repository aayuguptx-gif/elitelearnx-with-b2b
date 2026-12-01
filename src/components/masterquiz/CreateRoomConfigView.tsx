import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, 
  Users, 
  Calendar, 
  Clock, 
  Folder, 
  FileText, 
  CheckCircle2, 
  AlertCircle, 
  Sparkles, 
  Link as LinkIcon
} from 'lucide-react';
import { Note, User } from '../../types';
import { 
  MasterQuizQuestionCount, 
  MasterQuizSourceMode, 
  MasterQuizRoomType, 
  CreateRoomPayload 
} from './MasterQuizTypes';
import { 
  parseScheduledDateTime, 
  getDefaultScheduledDate, 
  getDefaultScheduledTime 
} from './masterQuizScheduleUtils';

interface CreateRoomConfigViewProps {
  user: User;
  onBack: () => void;
  onCreateRoom: (payload: CreateRoomPayload) => void;
  isLoading: boolean;
}

interface FolderOption {
  id: string;
  name: string;
  noteCount: number;
}

export default function CreateRoomConfigView({
  user,
  onBack,
  onCreateRoom,
  isLoading
}: CreateRoomConfigViewProps) {
  const [title, setTitle] = useState('');
  const [roomType, setRoomType] = useState<MasterQuizRoomType>('instant');
  const [questionCount, setQuestionCount] = useState<MasterQuizQuestionCount>(25);
  const [sourceMode, setSourceMode] = useState<MasterQuizSourceMode>('multiple_notes');

  // Scheduled date & time state (defaulted for scheduled rooms)
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledTime, setScheduledTime] = useState('');
  const dateInputRef = React.useRef<HTMLInputElement>(null);
  const timeInputRef = React.useRef<HTMLInputElement>(null);

  // Sources state
  const [userNotes, setUserNotes] = useState<Note[]>([]);
  const [userFolders, setUserFolders] = useState<FolderOption[]>([]);
  const [loadingSources, setLoadingSources] = useState(true);

  // Selections
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [selectedFolderNotes, setSelectedFolderNotes] = useState<Note[]>([]);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);

  const [errorMsg, setErrorMsg] = useState('');

  // Fetch sources
  useEffect(() => {
    const fetchSources = async () => {
      setLoadingSources(true);
      try {
        const token = localStorage.getItem('token') || '';
        const headers = { 'Authorization': `Bearer ${token}` };

        const [notesRes, foldersRes] = await Promise.all([
          fetch('/api/notes/list', { headers }),
          fetch('/api/folders', { headers })
        ]);

        if (notesRes.ok) {
          const data = await notesRes.json();
          setUserNotes(data.notes || []);
        }

        if (foldersRes.ok) {
          const data = await foldersRes.json();
          setUserFolders(data.folders || []);
        }
      } catch (err) {
        console.error('Failed to load sources for room creation:', err);
      } finally {
        setLoadingSources(false);
      }
    };

    fetchSources();
  }, []);

  const handleFolderSelect = async (folderId: string) => {
    setSelectedFolderId(folderId);
    setErrorMsg('');
    if (!folderId) {
      setSelectedFolderNotes([]);
      return;
    }

    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch(`/api/folders/items?folderId=${encodeURIComponent(folderId)}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        // Support both data.notes and data.items
        let notesInFolder: Note[] = [];
        if (Array.isArray(data.notes) && data.notes.length > 0) {
          notesInFolder = data.notes;
        } else if (Array.isArray(data.items) && data.items.length > 0) {
          notesInFolder = data.items;
        } else {
          // Fallback to locally loaded userNotes if folder matches
          notesInFolder = userNotes.filter((n: any) => n.folderId === folderId || n.folder_id === folderId);
        }
        setSelectedFolderNotes(notesInFolder);
        setSelectedNoteIds(notesInFolder.map((n: any) => n.id));
      } else {
        const fallback = userNotes.filter((n: any) => n.folderId === folderId || n.folder_id === folderId);
        if (fallback.length > 0) {
          setSelectedFolderNotes(fallback);
          setSelectedNoteIds(fallback.map(n => n.id));
        }
      }
    } catch (err) {
      console.error('Failed to fetch folder notes:', err);
      const fallback = userNotes.filter((n: any) => n.folderId === folderId || n.folder_id === folderId);
      if (fallback.length > 0) {
        setSelectedFolderNotes(fallback);
        setSelectedNoteIds(fallback.map(n => n.id));
      }
    }
  };

  const handleNoteToggle = (noteId: string) => {
    setErrorMsg('');
    setSelectedNoteIds(prev => 
      prev.includes(noteId) ? prev.filter(id => id !== noteId) : [...prev, noteId]
    );
  };

  const handleSubmit = () => {
    setErrorMsg('');

    // Schedule validations
    let scheduledISO: string | undefined = undefined;

    if (roomType === 'scheduled') {
      const rawDate = (scheduledDate || dateInputRef.current?.value || '').trim();
      const rawTime = (scheduledTime || timeInputRef.current?.value || '').trim();

      if (!rawDate || !rawTime) {
        setErrorMsg('Please specify both date and start time for the scheduled room.');
        return;
      }

      const parsed = parseScheduledDateTime(rawDate, rawTime);
      if (!parsed.isValid) {
        setErrorMsg(parsed.error || 'Please specify both date and start time for the scheduled room.');
        return;
      }

      scheduledISO = parsed.isoString;
    }

    // Source validations
    let finalNotes: Note[] = [];

    if (sourceMode === 'folder') {
      if (!selectedFolderId) {
        setErrorMsg('Please select a folder containing study notes.');
        return;
      }

      let candidateNotes = [...selectedFolderNotes];
      if (candidateNotes.length < 2) {
        const fallback = userNotes.filter((n: any) => n.folderId === selectedFolderId || n.folder_id === selectedFolderId);
        if (fallback.length >= candidateNotes.length) {
          candidateNotes = fallback;
          setSelectedFolderNotes(fallback);
        }
      }

      if (candidateNotes.length < 2) {
        setErrorMsg('Selected folder must contain at least 2 Study Notes. Please add more notes to this folder or select notes manually.');
        return;
      }

      finalNotes = candidateNotes;
    } else {
      if (selectedNoteIds.length < 2) {
        setErrorMsg('Minimum 2 Study Notes required for creating a Master Quiz room.');
        return;
      }

      finalNotes = userNotes.filter(n => selectedNoteIds.includes(n.id));
      if (finalNotes.length < 2) {
        setErrorMsg('Minimum 2 Study Notes required for creating a Master Quiz room.');
        return;
      }
    }

    const selectedFolder = userFolders.find(f => f.id === selectedFolderId);

    onCreateRoom({
      title: title.trim() || `${user.name || 'Student'}'s Master Quiz Competition`,
      roomType,
      scheduledStartTime: scheduledISO,
      sourceMode,
      folderId: selectedFolderId,
      folderName: selectedFolder?.name,
      selectedNoteIds: finalNotes.map(n => n.id),
      selectedNoteTitles: finalNotes.map(n => n.title),
      questionCount
    });
  };

  return (
    <div className="min-h-screen bg-[#F7F2E9] text-[#222222] dark:bg-[#222222] dark:text-[#F7F2E9] p-4 sm:p-6 md:p-8 animate-fade-in">
      <div className="max-w-3xl mx-auto space-y-6">
        
        {/* Navigation Bar */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] hover:bg-[#F0EFEC] dark:hover:bg-[#333333] text-xs font-semibold text-[#171613] dark:text-[#F7F2E9] transition-all cursor-pointer shadow-2xs"
          >
            <ArrowLeft className="w-4 h-4 text-[#7C4DEF]" />
            <span>Back to Master Quiz</span>
          </button>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E9DFFF] dark:bg-[#38285C] border border-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF] font-bold text-xs">
            <Users className="w-3.5 h-3.5" />
            <span>Multiplayer Room</span>
          </div>
        </div>

        {/* Header Title */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left">
          <h1 className="text-xl sm:text-2xl font-bold text-[#171613] dark:text-[#F7F2E9] tracking-tight flex items-center gap-2.5">
            <Users className="w-6 h-6 text-[#7C4DEF]" />
            Create Master Quiz Room
          </h1>
          <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#D8D2C5] mt-1">
            Host a multiplayer competition with an instant room code or schedule a quiz up to 10 days ahead.
          </p>
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="p-4 bg-[#FBE8E6] dark:bg-[#421D1B] border border-rose-200 dark:border-rose-800 rounded-xl text-rose-900 dark:text-rose-200 text-xs font-medium flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Room Title Input */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left space-y-2">
          <label className="text-xs font-bold text-[#171613] dark:text-[#F7F2E9] uppercase tracking-wider block">
            Room Title / Competition Name
          </label>
          <input
            type="text"
            placeholder="e.g. Economics 101 Midterm Challenge"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-4 py-3 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#222222] text-xs font-medium text-[#171613] dark:text-[#F7F2E9] placeholder:text-[#8A867D] dark:placeholder:text-[#A8A499] focus:border-[#7C4DEF] outline-none transition-all"
          />
        </div>

        {/* STEP 1: Room Type Selection */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left space-y-4">
          <label className="text-xs font-bold text-[#171613] dark:text-[#F7F2E9] uppercase tracking-wider block">
            1. Select Room Type
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => { setRoomType('instant'); setErrorMsg(''); }}
              className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start justify-between ${
                roomType === 'instant'
                  ? 'bg-[#E9DFFF]/40 dark:bg-[#38285C] border-[#7C4DEF] ring-1 ring-[#7C4DEF]'
                  : 'bg-[#FCF8F5] dark:bg-[#222222] border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF]/50'
              }`}
            >
              <div>
                <strong className="block text-sm font-bold text-[#171613] dark:text-[#F7F2E9] flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#7C4DEF]" />
                  Instant Room
                </strong>
                <span className="text-xs text-[#625F58] dark:text-[#D8D2C5] block mt-1">
                  Generate room code & link immediately. Host controls when the quiz starts.
                </span>
              </div>
              {roomType === 'instant' && <CheckCircle2 className="w-5 h-5 text-[#7C4DEF] shrink-0" />}
            </button>

            <button
              type="button"
              onClick={() => { 
                setRoomType('scheduled'); 
                setErrorMsg(''); 
                if (!scheduledDate) setScheduledDate(getDefaultScheduledDate(1));
                if (!scheduledTime) setScheduledTime(getDefaultScheduledTime());
              }}
              className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start justify-between ${
                roomType === 'scheduled'
                  ? 'bg-[#E9DFFF]/40 dark:bg-[#38285C] border-[#7C4DEF] ring-1 ring-[#7C4DEF]'
                  : 'bg-[#FCF8F5] dark:bg-[#222222] border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF]/50'
              }`}
            >
              <div>
                <strong className="block text-sm font-bold text-[#171613] dark:text-[#F7F2E9] flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#7C4DEF]" />
                  Schedule Room
                </strong>
                <span className="text-xs text-[#625F58] dark:text-[#D8D2C5] block mt-1">
                  Schedule a competition for a future date & time (up to 10 days ahead).
                </span>
              </div>
              {roomType === 'scheduled' && <CheckCircle2 className="w-5 h-5 text-[#7C4DEF] shrink-0" />}
            </button>
          </div>

          {/* Schedule Inputs */}
          {roomType === 'scheduled' && (
            <div className="p-4 bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] rounded-xl space-y-4 pt-4 animate-fade-in">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-[11px] font-bold text-[#625F58] dark:text-[#D8D2C5] uppercase block mb-1">
                    Scheduled Date
                  </label>
                  <input
                    ref={dateInputRef}
                    type="date"
                    value={scheduledDate}
                    min={getDefaultScheduledDate(0)}
                    max={getDefaultScheduledDate(10)}
                    onChange={(e) => { setScheduledDate(e.target.value); setErrorMsg(''); }}
                    onInput={(e: any) => { if (e.target?.value) { setScheduledDate(e.target.value); setErrorMsg(''); } }}
                    onBlur={(e) => { if (e.target?.value) setScheduledDate(e.target.value); }}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#2A2A2A] text-xs font-semibold text-[#171613] dark:text-[#F7F2E9] outline-none focus:border-[#7C4DEF]"
                  />
                  {/* Date Quick Presets */}
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[
                      { label: 'Tomorrow', offset: 1 },
                      { label: '+2 Days', offset: 2 },
                      { label: '+3 Days', offset: 3 },
                      { label: '+5 Days', offset: 5 },
                      { label: '+7 Days', offset: 7 }
                    ].map(p => (
                      <button
                        key={p.offset}
                        type="button"
                        onClick={() => { setScheduledDate(getDefaultScheduledDate(p.offset)); setErrorMsg(''); }}
                        className="px-2 py-1 rounded bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] text-[10px] font-medium text-[#625F58] dark:text-[#D8D2C5] hover:text-[#7C4DEF] transition-all cursor-pointer"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-[#625F58] dark:text-[#D8D2C5] uppercase block mb-1">
                    Scheduled Start Time
                  </label>
                  <input
                    ref={timeInputRef}
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => { setScheduledTime(e.target.value); setErrorMsg(''); }}
                    onInput={(e: any) => { if (e.target?.value) { setScheduledTime(e.target.value); setErrorMsg(''); } }}
                    onBlur={(e) => { if (e.target?.value) setScheduledTime(e.target.value); }}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#2A2A2A] text-xs font-semibold text-[#171613] dark:text-[#F7F2E9] outline-none focus:border-[#7C4DEF]"
                  />
                  {/* Time Quick Presets */}
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {['10:00', '12:30', '14:30', '17:00', '19:30'].map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => { setScheduledTime(t); setErrorMsg(''); }}
                        className="px-2 py-1 rounded bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] text-[10px] font-medium text-[#625F58] dark:text-[#D8D2C5] hover:text-[#7C4DEF] transition-all cursor-pointer"
                      >
                        {t === '12:30' ? '12:30 PM' : t === '10:00' ? '10:00 AM' : t === '14:30' ? '2:30 PM' : t === '17:00' ? '5:00 PM' : '7:30 PM'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {(scheduledDate || scheduledTime) && (
                <div className="p-2.5 bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-lg text-[11px] text-[#625F58] dark:text-[#D8D2C5] flex items-center justify-between">
                  <span>📅 Scheduled for: <strong className="text-[#171613] dark:text-[#F7F2E9]">{scheduledDate || 'Date not set'}</strong> at <strong className="text-[#171613] dark:text-[#F7F2E9]">{scheduledTime || 'Time not set'}</strong></span>
                  <span className="text-[10px] text-[#7C4DEF] font-semibold">Local Time</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* STEP 2: Question Count */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left space-y-4">
          <label className="text-xs font-bold text-[#171613] dark:text-[#F7F2E9] uppercase tracking-wider block">
            2. Question Count
          </label>
          <div className="grid grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setQuestionCount(25)}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                questionCount === 25
                  ? 'bg-[#E9DFFF]/40 dark:bg-[#38285C] border-[#7C4DEF] ring-1 ring-[#7C4DEF]'
                  : 'bg-[#FCF8F5] dark:bg-[#222222] border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF]/50'
              }`}
            >
              <div>
                <strong className="block text-xs font-bold text-[#171613] dark:text-[#F7F2E9]">25 MCQs</strong>
                <span className="text-[11px] text-[#625F58] dark:text-[#D8D2C5]">Standard competition</span>
              </div>
              {questionCount === 25 && <CheckCircle2 className="w-4 h-4 text-[#7C4DEF]" />}
            </button>

            <button
              type="button"
              onClick={() => setQuestionCount(50)}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                questionCount === 50
                  ? 'bg-[#E9DFFF]/40 dark:bg-[#38285C] border-[#7C4DEF] ring-1 ring-[#7C4DEF]'
                  : 'bg-[#FCF8F5] dark:bg-[#222222] border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF]/50'
              }`}
            >
              <div>
                <strong className="block text-xs font-bold text-[#171613] dark:text-[#F7F2E9]">50 MCQs</strong>
                <span className="text-[11px] text-[#625F58] dark:text-[#D8D2C5]">Championship audit</span>
              </div>
              {questionCount === 50 && <CheckCircle2 className="w-4 h-4 text-[#7C4DEF]" />}
            </button>
          </div>
        </div>

        {/* STEP 3: Source Material Selection */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left space-y-4">
          <label className="text-xs font-bold text-[#171613] dark:text-[#F7F2E9] uppercase tracking-wider block">
            3. Choose Study Source Material (Min 2 Notes)
          </label>

          <div className="grid grid-cols-2 gap-3 p-1 bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] rounded-xl">
            <button
              type="button"
              onClick={() => { setSourceMode('multiple_notes'); setErrorMsg(''); }}
              className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                sourceMode === 'multiple_notes'
                  ? 'bg-[#FFFFFF] dark:bg-[#2A2A2A] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-xs border border-[#E5DACE] dark:border-[#383838]'
                  : 'text-[#625F58] dark:text-[#D8D2C5] hover:text-[#171613] dark:hover:text-[#F7F2E9]'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Select Multiple Notes ({selectedNoteIds.length})</span>
            </button>

            <button
              type="button"
              onClick={() => { setSourceMode('folder'); setErrorMsg(''); }}
              className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                sourceMode === 'folder'
                  ? 'bg-[#FFFFFF] dark:bg-[#2A2A2A] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-xs border border-[#E5DACE] dark:border-[#383838]'
                  : 'text-[#625F58] dark:text-[#D8D2C5] hover:text-[#171613] dark:hover:text-[#F7F2E9]'
              }`}
            >
              <Folder className="w-4 h-4" />
              <span>Select a Folder</span>
            </button>
          </div>

          {sourceMode === 'folder' && (
            <div className="space-y-3 pt-2">
              {loadingSources ? (
                <div className="p-8 text-center text-xs text-[#625F58] dark:text-[#D8D2C5]">Loading folders...</div>
              ) : userFolders.length === 0 ? (
                <div className="p-6 bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] rounded-xl text-center text-xs text-[#625F58] dark:text-[#D8D2C5]">
                  No folders found. Use "Select Multiple Notes" above.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {userFolders.map((folder) => {
                    const isSelected = selectedFolderId === folder.id;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => handleFolderSelect(folder.id)}
                        className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                          isSelected
                            ? 'bg-[#E9DFFF]/40 dark:bg-[#38285C] border-[#7C4DEF] ring-1 ring-[#7C4DEF]'
                            : 'bg-[#FCF8F5] dark:bg-[#222222] border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF]/50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Folder className="w-5 h-5 text-[#7C4DEF] shrink-0" />
                          <div className="truncate">
                            <strong className="block text-xs font-bold text-[#171613] dark:text-[#F7F2E9] truncate">{folder.name}</strong>
                            <span className="text-[11px] text-[#625F58] dark:text-[#D8D2C5]">{folder.noteCount || 0} Notes</span>
                          </div>
                        </div>
                        {isSelected && <CheckCircle2 className="w-4 h-4 text-[#7C4DEF] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {sourceMode === 'multiple_notes' && (
            <div className="space-y-3 pt-2">
              <div className="max-h-56 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {userNotes.map((note) => {
                  const isSelected = selectedNoteIds.includes(note.id);
                  return (
                    <div
                      key={note.id}
                      onClick={() => handleNoteToggle(note.id)}
                      className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                        isSelected
                          ? 'bg-[#E9DFFF]/40 dark:bg-[#38285C] border-[#7C4DEF]'
                          : 'bg-[#FCF8F5] dark:bg-[#222222] border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF]/40'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="w-4 h-4 rounded text-[#7C4DEF] accent-[#7C4DEF] cursor-pointer"
                        />
                        <span className="text-xs font-semibold text-[#171613] dark:text-[#F7F2E9] truncate">
                          {note.title}
                        </span>
                      </div>
                      <span className="text-[10px] text-[#8A867D] dark:text-[#D8D2C5] font-mono shrink-0 ml-2">
                        {new Date(note.date || note.created_at || Date.now()).toLocaleDateString()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* SUBMIT BUTTON */}
        <div className="pt-2">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isLoading}
            className="w-full py-4 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-sm transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-[0.99]"
          >
            {isLoading ? (
              <span>Creating Room & Generating Questions...</span>
            ) : (
              <>
                <Users className="w-5 h-5" />
                <span>Create Room & Launch Lobby</span>
              </>
            )}
          </button>
        </div>

      </div>
    </div>
  );
}

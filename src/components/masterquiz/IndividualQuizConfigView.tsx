import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, 
  Folder, 
  FileText, 
  CheckCircle2, 
  AlertCircle, 
  Sparkles, 
  HelpCircle, 
  X,
  Layers
} from 'lucide-react';
import { Note, User } from '../../types';
import { 
  MasterQuizQuestionCount, 
  MasterQuizSourceMode, 
  IndividualQuizPayload 
} from './MasterQuizTypes';

interface IndividualQuizConfigViewProps {
  user: User;
  onBack: () => void;
  onStartQuiz: (payload: IndividualQuizPayload) => void;
  isLoading: boolean;
}

interface FolderOption {
  id: string;
  name: string;
  noteCount: number;
}

export default function IndividualQuizConfigView({
  user,
  onBack,
  onStartQuiz,
  isLoading
}: IndividualQuizConfigViewProps) {
  const [sourceMode, setSourceMode] = useState<MasterQuizSourceMode>('multiple_notes');
  const [questionCount, setQuestionCount] = useState<MasterQuizQuestionCount>(25);

  // Notes & Folders state
  const [userNotes, setUserNotes] = useState<Note[]>([]);
  const [userFolders, setUserFolders] = useState<FolderOption[]>([]);
  const [loadingSources, setLoadingSources] = useState(true);

  // Selection state
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [selectedFolderNotes, setSelectedFolderNotes] = useState<Note[]>([]);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  
  const [errorMsg, setErrorMsg] = useState('');

  // Fetch Notes & Folders on mount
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
        console.error('Failed to load sources for Master Quiz:', err);
      } finally {
        setLoadingSources(false);
      }
    };

    fetchSources();
  }, []);

  // When folder selection changes, resolve notes in that folder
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
        // Fallback to locally loaded userNotes if API error
        const fallback = userNotes.filter((n: any) => n.folderId === folderId || n.folder_id === folderId);
        if (fallback.length > 0) {
          setSelectedFolderNotes(fallback);
          setSelectedNoteIds(fallback.map(n => n.id));
        }
      }
    } catch (err) {
      console.error('Failed to fetch folder notes:', err);
      // Resilient fallback to userNotes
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

  const handleSelectAllNotes = () => {
    setErrorMsg('');
    if (selectedNoteIds.length === userNotes.length) {
      setSelectedNoteIds([]);
    } else {
      setSelectedNoteIds(userNotes.map(n => n.id));
    }
  };

  const handleSubmit = () => {
    setErrorMsg('');

    let finalNotes: Note[] = [];

    if (sourceMode === 'folder') {
      if (!selectedFolderId) {
        setErrorMsg('Please select a folder containing your study notes.');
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
        setErrorMsg('Minimum 2 Study Notes required for Master Quiz generation. Please select at least 2 notes.');
        return;
      }

      finalNotes = userNotes.filter(n => selectedNoteIds.includes(n.id));
      if (finalNotes.length < 2) {
        setErrorMsg('Minimum 2 Study Notes required for Master Quiz generation. Please select at least 2 notes.');
        return;
      }
    }

    const selectedFolder = userFolders.find(f => f.id === selectedFolderId);

    onStartQuiz({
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
            <Sparkles className="w-3.5 h-3.5" />
            <span>Individual Master Quiz</span>
          </div>
        </div>

        {/* Header Title */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left">
          <h1 className="text-xl sm:text-2xl font-bold text-[#171613] dark:text-[#F7F2E9] tracking-tight flex items-center gap-2.5">
            <Layers className="w-6 h-6 text-[#7C4DEF]" />
            Configure Your Individual Quiz
          </h1>
          <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#D8D2C5] mt-1">
            Generate a comprehensive 25 or 50 question Master Quiz across your saved study notes.
          </p>
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="p-4 bg-[#FBE8E6] dark:bg-[#421D1B] border border-rose-200 dark:border-rose-800 rounded-xl text-rose-900 dark:text-rose-200 text-xs font-medium flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* STEP 1: Question Count Selection */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left space-y-4">
          <label className="text-xs font-bold text-[#171613] dark:text-[#F7F2E9] uppercase tracking-wider block">
            1. Select Question Count
          </label>
          
          <div className="grid grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setQuestionCount(25)}
              className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                questionCount === 25
                  ? 'bg-[#E9DFFF]/40 dark:bg-[#38285C] border-[#7C4DEF] ring-1 ring-[#7C4DEF]'
                  : 'bg-[#FCF8F5] dark:bg-[#222222] border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF]/50'
              }`}
            >
              <div>
                <strong className="block text-base font-bold text-[#171613] dark:text-[#F7F2E9]">25 Questions</strong>
                <span className="text-xs text-[#625F58] dark:text-[#D8D2C5]">Standard assessment (~15-20 min)</span>
              </div>
              {questionCount === 25 && <CheckCircle2 className="w-5 h-5 text-[#7C4DEF]" />}
            </button>

            <button
              type="button"
              onClick={() => setQuestionCount(50)}
              className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                questionCount === 50
                  ? 'bg-[#E9DFFF]/40 dark:bg-[#38285C] border-[#7C4DEF] ring-1 ring-[#7C4DEF]'
                  : 'bg-[#FCF8F5] dark:bg-[#222222] border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF]/50'
              }`}
            >
              <div>
                <strong className="block text-base font-bold text-[#171613] dark:text-[#F7F2E9]">50 Questions</strong>
                <span className="text-xs text-[#625F58] dark:text-[#D8D2C5]">Deep mastery audit (~35-45 min)</span>
              </div>
              {questionCount === 50 && <CheckCircle2 className="w-5 h-5 text-[#7C4DEF]" />}
            </button>
          </div>
        </div>

        {/* STEP 2: Source Selection Mode */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left space-y-4">
          <label className="text-xs font-bold text-[#171613] dark:text-[#F7F2E9] uppercase tracking-wider block">
            2. Choose Study Material Source (Min 2 Notes)
          </label>

          {/* Mode Switch Tabs */}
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

          {/* FOLDER SELECTION CONTENT */}
          {sourceMode === 'folder' && (
            <div className="space-y-3 pt-2">
              {loadingSources ? (
                <div className="p-8 text-center text-xs text-[#625F58] dark:text-[#D8D2C5]">Loading your folders...</div>
              ) : userFolders.length === 0 ? (
                <div className="p-6 bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] rounded-xl text-center text-xs text-[#625F58] dark:text-[#D8D2C5]">
                  No folders found. Switch to "Select Multiple Notes" above to pick from your notes history.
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
                            <span className="text-[11px] text-[#625F58] dark:text-[#D8D2C5]">{folder.noteCount || 0} Study Notes</span>
                          </div>
                        </div>
                        {isSelected && <CheckCircle2 className="w-4 h-4 text-[#7C4DEF] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedFolderNotes.length > 0 && (
                <div className="p-3 bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] rounded-xl text-xs space-y-1.5">
                  <span className="font-bold text-[#171613] dark:text-[#F7F2E9] block">Included Notes in Folder:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedFolderNotes.map(n => (
                      <span key={n.id} className="px-2 py-0.5 rounded-md bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] text-[11px] text-[#171613] dark:text-[#F7F2E9]">
                        📄 {n.title}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MULTIPLE NOTES SELECTION CONTENT */}
          {sourceMode === 'multiple_notes' && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#625F58] dark:text-[#D8D2C5] font-medium">
                  Select at least 2 Study Notes ({selectedNoteIds.length} selected)
                </span>
                <button
                  type="button"
                  onClick={handleSelectAllNotes}
                  className="text-xs font-bold text-[#7C4DEF] dark:text-[#C3B1FF] hover:underline cursor-pointer"
                >
                  {selectedNoteIds.length === userNotes.length ? 'Deselect All' : 'Select All Notes'}
                </button>
              </div>

              {loadingSources ? (
                <div className="p-8 text-center text-xs text-[#625F58] dark:text-[#D8D2C5]">Loading your study notes...</div>
              ) : userNotes.length === 0 ? (
                <div className="p-6 bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] rounded-xl text-center text-xs text-[#625F58] dark:text-[#D8D2C5]">
                  No saved Study Notes found in your account. Please generate and save study notes first.
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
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
                            onChange={() => {}} // Handled by div click
                            className="w-4 h-4 rounded text-[#7C4DEF] focus:ring-[#7C4DEF] accent-[#7C4DEF] cursor-pointer"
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
              )}
            </div>
          )}

        </div>

        {/* START ACTION BUTTON */}
        <div className="pt-2">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isLoading || (sourceMode === 'multiple_notes' && selectedNoteIds.length < 2)}
            className="w-full py-4 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-sm transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]"
          >
            {isLoading ? (
              <span>Generating {questionCount} Question Master Quiz...</span>
            ) : (
              <>
                <Sparkles className="w-5 h-5" />
                <span>Start Individual Master Quiz ({questionCount} MCQs)</span>
              </>
            )}
          </button>
        </div>

      </div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { 
  Folder as FolderIcon, 
  FolderPlus, 
  Search, 
  ArrowLeft, 
  FileText, 
  Edit3, 
  Trash2, 
  FolderOutput, 
  Loader2, 
  Plus, 
  X, 
  Check, 
  Inbox, 
  ChevronRight,
  AlertCircle,
  Calendar,
  ArrowRight
} from 'lucide-react';
import { Note, User } from '../types';
import { getDisplayTitle } from '../utils/titleFormatter';
import { SubjectIllustrationBadge } from './illustrations/EliteIllustrations';

export interface FolderData {
  id: string;
  userId: string;
  name: string;
  color?: string;
  icon?: string;
  createdAt: string;
  updatedAt: string;
  noteCount: number;
  totalItems: number;
}

interface FolderOrganizerViewProps {
  user: User;
  onBack: () => void;
  onSelectNote: (note: Note) => void;
}

export default function FolderOrganizerView({
  user,
  onBack,
  onSelectNote
}: FolderOrganizerViewProps) {
  const [folders, setFolders] = useState<FolderData[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Selected Folder Detail View State
  const [selectedFolder, setSelectedFolder] = useState<FolderData | 'unfiled' | null>(null);
  const [folderNotes, setFolderNotes] = useState<Note[]>([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [itemSearchQuery, setItemSearchQuery] = useState('');

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [folderNameInput, setFolderNameInput] = useState('');
  const [selectedColor, setSelectedColor] = useState('#7C4DEF');
  const [renamingFolder, setRenamingFolder] = useState<FolderData | null>(null);
  const [deletingFolder, setDeletingFolder] = useState<FolderData | null>(null);
  const [modalError, setModalError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // Move Modal State
  const [moveModalItem, setMoveModalItem] = useState<{
    contentId: string;
    title: string;
  } | null>(null);
  const [targetFolderForMove, setTargetFolderForMove] = useState<string>('unfiled');

  const colorOptions = ['#7C4DEF', '#2563EB', '#059669', '#D97706', '#DC2626', '#7E22CE'];

  useEffect(() => {
    fetchFolders();
  }, []);

  useEffect(() => {
    if (selectedFolder) {
      const fId = selectedFolder === 'unfiled' ? 'unfiled' : selectedFolder.id;
      fetchFolderNotes(fId);
    }
  }, [selectedFolder]);

  const fetchFolders = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/folders', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setFolders(data.folders || []);
      }
    } catch (err) {
      console.error("Failed to fetch folders:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchFolderNotes = async (folderId: string) => {
    setItemsLoading(true);
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch(`/api/folders/items?folderId=${encodeURIComponent(folderId)}&type=note`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setFolderNotes(data.notes || []);
      }
    } catch (err) {
      console.error("Failed to fetch folder notes:", err);
    } finally {
      setItemsLoading(false);
    }
  };

  const handleCreateOrRenameFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderNameInput.trim()) {
      setModalError('Folder name cannot be empty.');
      return;
    }

    setActionLoading(true);
    setModalError('');
    const token = localStorage.getItem('token') || '';

    try {
      if (renamingFolder) {
        const res = await fetch('/api/folders/rename', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ folderId: renamingFolder.id, name: folderNameInput.trim() })
        });
        const data = await res.json();
        if (!res.ok) {
          setModalError(data.error || 'Failed to rename folder.');
          setActionLoading(false);
          return;
        }
      } else {
        const res = await fetch('/api/folders/create', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            name: folderNameInput.trim(),
            color: selectedColor
          })
        });
        const data = await res.json();
        if (!res.ok) {
          setModalError(data.error || 'Failed to create folder.');
          setActionLoading(false);
          return;
        }
      }

      setFolderNameInput('');
      setCreateModalOpen(false);
      setRenamingFolder(null);
      await fetchFolders();
    } catch (err: any) {
      setModalError(err.message || 'An error occurred.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteFolder = async () => {
    if (!deletingFolder) return;
    setActionLoading(true);
    const token = localStorage.getItem('token') || '';

    try {
      const res = await fetch('/api/folders/delete', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ folderId: deletingFolder.id })
      });

      if (res.ok) {
        if (selectedFolder && typeof selectedFolder === 'object' && selectedFolder.id === deletingFolder.id) {
          setSelectedFolder(null);
        }
        setDeletingFolder(null);
        await fetchFolders();
      }
    } catch (err) {
      console.error("Failed to delete folder:", err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleMoveNote = async () => {
    if (!moveModalItem) return;
    setActionLoading(true);
    const token = localStorage.getItem('token') || '';

    try {
      const res = await fetch('/api/folders/move', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: moveModalItem.contentId,
          folderId: targetFolderForMove
        })
      });

      if (res.ok) {
        setMoveModalItem(null);
        await fetchFolders();
        if (selectedFolder) {
          const fId = selectedFolder === 'unfiled' ? 'unfiled' : selectedFolder.id;
          await fetchFolderNotes(fId);
        }
      }
    } catch (err) {
      console.error("Failed to move note:", err);
    } finally {
      setActionLoading(false);
    }
  };

  const filteredFolders = folders.filter(f => f.name.toLowerCase().includes(searchQuery.toLowerCase()));

  const filteredNotes = folderNotes.filter(n => {
    if (!itemSearchQuery.trim()) return true;
    return getDisplayTitle(n).toLowerCase().includes(itemSearchQuery.toLowerCase());
  });

  function formatTime(dateStr?: string): string {
    if (!dateStr) return 'Recently';
    try {
      const d = new Date(dateStr);
      return isNaN(d.getTime()) ? 'Recently' : d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
    } catch {
      return 'Recently';
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F2E9] text-[#222222] dark:bg-[#222222] dark:text-[#F7F2E9] p-4 md:p-8 antialiased selection:bg-[#E9DFFF]">
      <div className="max-w-6xl mx-auto space-y-6 text-left">
        
        {/* HEADER BAR */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#E5DACE] dark:border-[#383838] pb-5">
          <div className="flex items-center gap-3">
            <button
              onClick={selectedFolder ? () => setSelectedFolder(null) : onBack}
              className="p-2.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFDF9] dark:bg-[#2A2A2A] hover:bg-[#F0EFEC] dark:hover:bg-[#333333] text-[#625F58] dark:text-[#F7F2E9] hover:text-[#171613] dark:hover:text-[#F7F2E9] transition-all cursor-pointer shadow-xs flex items-center gap-2"
              title="Go Back"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="text-xs font-medium hidden sm:inline">
                {selectedFolder ? 'All Folders' : 'Back'}
              </span>
            </button>
            <div>
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-[#7C4DEF]/10 text-[#7C4DEF]">
                  <FolderIcon className="h-5 w-5" />
                </span>
                <h1 className="text-2xl font-semibold tracking-tight text-[#171613] dark:text-[#F7F2E9]">
                  {selectedFolder === 'unfiled' 
                    ? 'Unfiled Study Notes' 
                    : (selectedFolder ? selectedFolder.name : 'Folder Organizer')}
                </h1>
              </div>
              <p className="text-xs text-[#827F75] dark:text-[#D8D2C5] mt-0.5">
                {selectedFolder 
                  ? 'Access and organize study notes in this folder' 
                  : 'Organize your Study Notes History into custom folders'}
              </p>
            </div>
          </div>

          {!selectedFolder && (
            <div className="flex items-center gap-3">
              <div className="relative flex-1 md:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#A8A499]" />
                <input
                  type="text"
                  placeholder="Search folders..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFDF9] dark:bg-[#2A2A2A] text-xs text-[#222222] dark:text-[#F7F2E9] focus:outline-hidden focus:ring-2 focus:ring-[#7C4DEF]/30 focus:border-[#7C4DEF] transition-all"
                />
              </div>
              <button
                onClick={() => {
                  setFolderNameInput('');
                  setModalError('');
                  setRenamingFolder(null);
                  setCreateModalOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-medium flex items-center gap-2 shadow-xs hover:shadow-md transition-all cursor-pointer shrink-0"
              >
                <FolderPlus className="h-4 w-4" />
                <span>Create Folder</span>
              </button>
            </div>
          )}
        </div>

        {/* OVERVIEW MODE OR FOLDER DETAIL MODE */}
        {!selectedFolder ? (
          /* ================= FOLDER OVERVIEW GRID ================= */
          <div className="space-y-6">
            
            {/* UNFILED CONTENT BANNER */}
            <div 
              onClick={() => setSelectedFolder('unfiled')}
              className="p-5 rounded-2xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFDF9] dark:bg-[#2A2A2A] hover:bg-[#F2EDE2] dark:hover:bg-[#333333] transition-all cursor-pointer shadow-xs hover:shadow-md group flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
            >
              <div className="flex items-center gap-4">
                <div className="p-3 rounded-xl bg-[#625F58]/10 text-[#625F58] dark:text-[#D8D2C5] group-hover:bg-[#7C4DEF]/10 group-hover:text-[#7C4DEF] transition-colors">
                  <Inbox className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#171613] dark:text-[#F7F2E9] group-hover:text-[#7C4DEF] transition-colors flex items-center gap-2">
                    <span>Unfiled Study Notes</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#F0EFEC] dark:bg-[#383838] text-[#625F58] dark:text-[#D8D2C5]">
                      Default Workspace
                    </span>
                  </h3>
                  <p className="text-xs text-[#827F75] dark:text-[#D8D2C5] mt-0.5">
                    View study notes that are not assigned to any folder
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#7C4DEF] shrink-0 self-end sm:self-center">
                <span>View Unfiled Notes</span>
                <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
            </div>

            {/* FOLDER CARDS GRID */}
            {loading ? (
              <div className="flex items-center justify-center py-16 text-[#827F75] dark:text-[#D8D2C5] gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-[#7C4DEF]" />
                <span className="text-xs">Loading folders...</span>
              </div>
            ) : filteredFolders.length === 0 ? (
              <div className="p-12 text-center rounded-2xl border border-dashed border-[#E5DACE] dark:border-[#383838] bg-[#FFFDF9] dark:bg-[#2A2A2A] space-y-3">
                <div className="p-3 rounded-full bg-[#7C4DEF]/10 text-[#7C4DEF] w-fit mx-auto">
                  <FolderIcon className="h-6 w-6" />
                </div>
                <h4 className="text-sm font-semibold text-[#171613] dark:text-[#F7F2E9]">
                  {searchQuery ? 'No folders match your search' : 'No folders created yet'}
                </h4>
                <p className="text-xs text-[#827F75] dark:text-[#D8D2C5] max-w-sm mx-auto">
                  {searchQuery 
                    ? 'Try searching with a different folder name.'
                    : 'Create your first folder to organize your Study Notes History.'}
                </p>
                {!searchQuery && (
                  <button
                    onClick={() => {
                      setFolderNameInput('');
                      setModalError('');
                      setRenamingFolder(null);
                      setCreateModalOpen(true);
                    }}
                    className="mt-2 px-4 py-2 rounded-xl bg-[#7C4DEF] text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer shadow-xs hover:bg-[#6839DC] transition-all"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Create First Folder</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredFolders.map((folder) => (
                  <div
                    key={folder.id}
                    onClick={() => setSelectedFolder(folder)}
                    className="p-5 rounded-2xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFDF9] dark:bg-[#2A2A2A] hover:bg-[#F2EDE2] dark:hover:bg-[#333333] transition-all cursor-pointer shadow-xs hover:shadow-md flex flex-col justify-between group relative overflow-hidden"
                  >
                    {/* Top color bar */}
                    <div 
                      className="absolute top-0 left-0 right-0 h-1.5"
                      style={{ backgroundColor: folder.color || '#7C4DEF' }}
                    />

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div 
                            className="p-2 rounded-xl text-white shadow-xs shrink-0"
                            style={{ backgroundColor: folder.color || '#7C4DEF' }}
                          >
                            <FolderIcon className="h-4 w-4" />
                          </div>
                          <h3 className="text-sm font-semibold text-[#171613] dark:text-[#F7F2E9] group-hover:text-[#7C4DEF] transition-colors truncate">
                            {folder.name}
                          </h3>
                        </div>

                        {/* Folder Action Dropdown Menu */}
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                          <button
                            onClick={() => {
                              setRenamingFolder(folder);
                              setFolderNameInput(folder.name);
                              setSelectedColor(folder.color || '#7C4DEF');
                              setModalError('');
                              setCreateModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg hover:bg-[#E5DACE] dark:hover:bg-[#383838] text-[#625F58] dark:text-[#D8D2C5] hover:text-[#171613] dark:hover:text-[#F7F2E9] cursor-pointer"
                            title="Rename Folder"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => setDeletingFolder(folder)}
                            className="p-1.5 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/40 text-[#625F58] dark:text-[#D8D2C5] hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                            title="Delete Folder"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Content Item Counter */}
                      <div className="my-4">
                        <div className="p-2.5 rounded-xl bg-[#F0EFEC] dark:bg-[#383838] flex items-center gap-2 text-xs">
                          <FileText className="h-4 w-4 text-[#7C4DEF]" />
                          <span className="font-semibold text-[#171613] dark:text-[#F7F2E9]">
                            {folder.noteCount || folder.totalItems || 0} {folder.noteCount === 1 ? 'Study Note' : 'Study Notes'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#E5DACE]/60 dark:border-[#383838] flex items-center justify-between text-[11px] text-[#827F75] dark:text-[#D8D2C5]">
                      <span>{folder.noteCount || 0} notes</span>
                      <span className="flex items-center gap-1 font-medium text-[#7C4DEF] group-hover:translate-x-0.5 transition-transform">
                        Open Folder <ChevronRight className="h-3 w-3" />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* ================= FOLDER DETAIL WORKSPACE ================= */
          <div className="space-y-6">
            
            {/* SEARCH BAR */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-[#FFFDF9] dark:bg-[#2A2A2A] p-3 rounded-2xl border border-[#E5DACE] dark:border-[#383838]">
              <div className="text-xs font-semibold text-[#171613] dark:text-[#F7F2E9] flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#7C4DEF]" />
                <span>
                  {selectedFolder === 'unfiled' ? 'Unfiled Notes' : selectedFolder.name} ({filteredNotes.length})
                </span>
              </div>

              {/* SEARCH INPUT */}
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A8A499]" />
                <input
                  type="text"
                  placeholder="Filter study notes..."
                  value={itemSearchQuery}
                  onChange={(e) => setItemSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFDF9] dark:bg-[#222222] text-xs text-[#222222] dark:text-[#F7F2E9] focus:outline-hidden focus:ring-2 focus:ring-[#7C4DEF]/30 focus:border-[#7C4DEF]"
                />
              </div>
            </div>

            {/* STUDY NOTES CARDS DISPLAY */}
            {itemsLoading ? (
              <div className="flex items-center justify-center py-16 text-[#827F75] dark:text-[#D8D2C5] gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-[#7C4DEF]" />
                <span className="text-xs">Loading study notes...</span>
              </div>
            ) : filteredNotes.length === 0 ? (
              <div className="p-12 text-center rounded-2xl border border-dashed border-[#E5DACE] dark:border-[#383838] bg-[#FFFDF9] dark:bg-[#2A2A2A] space-y-3">
                <div className="p-3 rounded-full bg-[#7C4DEF]/10 text-[#7C4DEF] w-fit mx-auto">
                  <Inbox className="h-6 w-6" />
                </div>
                <h4 className="text-sm font-semibold text-[#171613] dark:text-[#F7F2E9]">No study notes in this folder</h4>
                <p className="text-xs text-[#827F75] dark:text-[#D8D2C5] max-w-sm mx-auto">
                  This folder is currently empty. Assign study notes to this folder from Study Notes History.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {filteredNotes.map(note => {
                  const displayTitle = getDisplayTitle(note);
                  return (
                    <div
                      key={note.id}
                      onClick={() => onSelectNote(note)}
                      className="p-4 sm:p-5 rounded-2xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFDF9] dark:bg-[#2A2A2A] hover:bg-[#F2EDE2] dark:hover:bg-[#333333] hover:border-[#7C4DEF] transition-all cursor-pointer shadow-xs hover:shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 group"
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <SubjectIllustrationBadge title={displayTitle} noteRef={note} className="w-10 h-10 mt-0.5 sm:mt-0 shrink-0" />

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-xs font-bold text-[#171613] dark:text-[#F7F2E9] group-hover:text-[#7C4DEF] transition-colors truncate">
                              {displayTitle}
                            </h4>
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md border bg-[#E9DFFF] dark:bg-[#38285C] text-[#7C4DEF] dark:text-[#C3B1FF] border-[#7C4DEF]/30">
                              Study Notes
                            </span>
                          </div>

                          <div className="flex items-center gap-3 text-[11px] text-[#8A867D] dark:text-[#D8D2C5] font-mono">
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              {formatTime(note.date || (note as any).created_at)}
                            </span>
                            <span>•</span>
                            <span>Source: {note.source || (note as any).source_type || 'Text'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMoveModalItem({
                              contentId: note.id,
                              title: displayTitle
                            });
                          }}
                          className="px-3 py-2 rounded-xl text-xs font-medium border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] hover:bg-[#F0EFEC] dark:hover:bg-[#333333] text-[#171613] dark:text-[#F7F2E9] transition-all cursor-pointer flex items-center gap-1.5 min-h-[44px]"
                          title="Move or change folder"
                        >
                          <FolderOutput className="h-3.5 w-3.5 text-[#7C4DEF]" />
                          <span>Change Folder</span>
                        </button>

                        <div className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl bg-[#F0EFEC] dark:bg-[#383838] group-hover:bg-[#7C4DEF] border border-[#E5DACE] dark:border-[#383838] text-[#171613] dark:text-[#F7F2E9] group-hover:text-white transition-all text-xs font-semibold min-h-[44px] shadow-xs">
                          <span>View Note</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================= CREATE / RENAME MODAL ================= */}
        {createModalOpen && (
          <div className="fixed inset-0 bg-[#171613]/50 dark:bg-black/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-[#FFFDF9] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl w-full max-w-md p-6 space-y-5 shadow-xl animate-in fade-in zoom-in duration-150 text-left">
              <div className="flex items-center justify-between border-b border-[#E5DACE] dark:border-[#383838] pb-3">
                <h3 className="text-sm font-semibold text-[#171613] dark:text-[#F7F2E9]">
                  {renamingFolder ? 'Rename Folder' : 'Create New Folder'}
                </h3>
                <button
                  onClick={() => setCreateModalOpen(false)}
                  className="p-1 rounded-lg hover:bg-[#F0EFEC] dark:hover:bg-[#383838] text-[#827F75] dark:text-[#D8D2C5] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleCreateOrRenameFolder} className="space-y-4">
                {modalError && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{modalError}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#625F58] dark:text-[#D8D2C5]">Folder Name</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    placeholder="e.g., Computer Science • Machine Learning"
                    value={folderNameInput}
                    onChange={(e) => setFolderNameInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#F7F2E9] dark:bg-[#222222] text-xs text-[#222222] dark:text-[#F7F2E9] focus:outline-hidden focus:ring-2 focus:ring-[#7C4DEF]/30 focus:border-[#7C4DEF]"
                    autoFocus
                  />
                </div>

                {!renamingFolder && (
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-[#625F58] dark:text-[#D8D2C5]">Theme Color</label>
                    <div className="flex items-center gap-2">
                      {colorOptions.map(color => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setSelectedColor(color)}
                          className={`w-7 h-7 rounded-full transition-transform cursor-pointer flex items-center justify-center ${
                            selectedColor === color ? 'scale-110 ring-2 ring-offset-2 ring-[#7C4DEF]' : 'hover:scale-105'
                          }`}
                          style={{ backgroundColor: color }}
                        >
                          {selectedColor === color && <Check className="h-3.5 w-3.5 text-white" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5DACE] dark:border-[#383838]">
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] text-xs font-medium text-[#625F58] dark:text-[#D8D2C5] hover:bg-[#F0EFEC] dark:hover:bg-[#383838] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-medium flex items-center gap-2 cursor-pointer shadow-xs disabled:opacity-50"
                  >
                    {actionLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{renamingFolder ? 'Save Changes' : 'Create Folder'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ================= MOVE CONTENT MODAL ================= */}
        {moveModalItem && (
          <div className="fixed inset-0 bg-[#171613]/50 dark:bg-black/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-[#FFFDF9] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl w-full max-w-md p-6 space-y-5 shadow-xl animate-in fade-in zoom-in duration-150 text-left">
              <div className="flex items-center justify-between border-b border-[#E5DACE] dark:border-[#383838] pb-3">
                <h3 className="text-sm font-semibold text-[#171613] dark:text-[#F7F2E9]">Move Study Note</h3>
                <button
                  onClick={() => setMoveModalItem(null)}
                  className="p-1 rounded-lg hover:bg-[#F0EFEC] dark:hover:bg-[#383838] text-[#827F75] dark:text-[#D8D2C5] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-[#F7F2E9] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] text-xs space-y-1">
                  <span className="font-semibold text-[#171613] dark:text-[#F7F2E9] block line-clamp-1">{moveModalItem.title}</span>
                  <span className="text-[#827F75] dark:text-[#D8D2C5]">Study Notes</span>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#625F58] dark:text-[#D8D2C5]">Select Destination Folder</label>
                  <select
                    value={targetFolderForMove}
                    onChange={(e) => setTargetFolderForMove(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#F7F2E9] dark:bg-[#222222] text-xs text-[#222222] dark:text-[#F7F2E9] focus:outline-hidden focus:ring-2 focus:ring-[#7C4DEF]"
                  >
                    <option value="unfiled">Unfiled Workspace (Remove from folder)</option>
                    {folders.map(f => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5DACE] dark:border-[#383838]">
                  <button
                    onClick={() => setMoveModalItem(null)}
                    className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] text-xs font-medium text-[#625F58] dark:text-[#D8D2C5] hover:bg-[#F0EFEC] dark:hover:bg-[#383838] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleMoveNote}
                    disabled={actionLoading}
                    className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-medium flex items-center gap-2 cursor-pointer shadow-xs disabled:opacity-50"
                  >
                    {actionLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Confirm Move</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= SAFE DELETE CONFIRMATION MODAL ================= */}
        {deletingFolder && (
          <div className="fixed inset-0 bg-[#171613]/50 dark:bg-black/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-[#FFFDF9] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl w-full max-w-md p-6 space-y-5 shadow-xl animate-in fade-in zoom-in duration-150 text-left">
              <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
                <div className="p-2.5 rounded-xl bg-red-100 dark:bg-red-950/50 shrink-0">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#171613] dark:text-[#F7F2E9]">Delete Folder</h3>
                  <p className="text-xs text-[#827F75] dark:text-[#D8D2C5]">{deletingFolder.name}</p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs space-y-1">
                <span className="font-semibold">Safe Deletion Guarantee:</span>
                <p>
                  Deleting this folder will <strong>ONLY remove the folder organization</strong>. All underlying study notes will remain <strong>100% safe and accessible</strong> in Unfiled Content.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5DACE] dark:border-[#383838]">
                <button
                  onClick={() => setDeletingFolder(null)}
                  className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] text-xs font-medium text-[#625F58] dark:text-[#D8D2C5] hover:bg-[#F0EFEC] dark:hover:bg-[#383838] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteFolder}
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium flex items-center gap-2 cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {actionLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Confirm Delete Folder</span>
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

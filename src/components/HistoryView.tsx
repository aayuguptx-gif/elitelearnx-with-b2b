import React, { useState, useEffect } from 'react';
import { Note } from '../types';
import { getDisplayTitle } from '../utils/titleFormatter';
import { 
  History, 
  Search, 
  ArrowLeft, 
  Trash2, 
  ArrowRight, 
  Loader2,
  Calendar,
  Folder as FolderIcon,
  FolderPlus,
  X,
  Check,
  CheckCircle2
} from 'lucide-react';
import { EliteEmptyNotesIllustration, SubjectIllustrationBadge } from './illustrations/EliteIllustrations';

interface FolderOption {
  id: string;
  name: string;
  color?: string;
  noteCount?: number;
}

interface HistoryViewProps {
  onBack: () => void;
  onSelectNote: (note: Note) => void;
  onOpenFolders?: () => void;
}

interface HistoryItem {
  id: string;
  type: 'note';
  title: string;
  date: string;
  subtitle: string;
  folderId?: string;
  folderName?: string;
  raw: any;
}

export default function HistoryView({
  onBack,
  onSelectNote,
  onOpenFolders
}: HistoryViewProps) {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [folders, setFolders] = useState<FolderOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Folder Assignment Modal State
  const [assignModalItem, setAssignModalItem] = useState<HistoryItem | null>(null);
  const [assignLoading, setAssignLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // New Folder Creation inside Assignment Modal
  const [showCreateFolderInput, setShowCreateFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [createFolderLoading, setCreateFolderLoading] = useState(false);

  useEffect(() => {
    fetchNotesHistory();
    fetchUserFolders();
  }, []);

  const fetchUserFolders = async () => {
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
    }
  };

  const fetchNotesHistory = async () => {
    setLoading(true);
    const token = localStorage.getItem('token') || '';
    const headers = { 'Authorization': `Bearer ${token}` };

    try {
      const notesRes = await fetch('/api/notes/list', { headers });
      if (notesRes.ok) {
        const data = await notesRes.json();
        const notes: HistoryItem[] = (data.notes || []).map((n: any) => ({
          id: n.id,
          type: 'note' as const,
          title: getDisplayTitle(n),
          date: n.date || n.created_at || new Date().toISOString(),
          subtitle: `Study Notes (${n.source || n.source_type || 'text'})`,
          folderId: n.folderId,
          folderName: n.folderName,
          raw: n
        }));
        notes.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        setItems(notes);
      }
    } catch (err) {
      console.error("Failed to fetch historical notes:", err);
    } finally {
      setLoading(false);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => prev === msg ? null : prev);
    }, 4000);
  };

  const handleAssignToFolder = async (targetFolderId: string | 'unfiled') => {
    if (!assignModalItem) return;
    setAssignLoading(true);

    const token = localStorage.getItem('token') || '';
    try {
      const res = await fetch('/api/folders/move', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: assignModalItem.id,
          folderId: targetFolderId
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        const assignedFolderName = data.folderName || undefined;
        const assignedFolderId = data.folderId || undefined;

        // Instantly update local item state
        setItems(prev => prev.map(item => {
          if (item.id === assignModalItem.id) {
            return {
              ...item,
              folderId: assignedFolderId,
              folderName: assignedFolderName,
              raw: {
                ...item.raw,
                folderId: assignedFolderId,
                folderName: assignedFolderName
              }
            };
          }
          return item;
        }));

        showToast(
          assignedFolderName 
            ? `✓ Assigned "${assignModalItem.title}" to folder "${assignedFolderName}"`
            : `✓ Moved "${assignModalItem.title}" to Unorganized`
        );

        setAssignModalItem(null);
        await fetchUserFolders();
      } else {
        alert(data.error || "Failed to update folder assignment.");
      }
    } catch (err) {
      console.error("Error assigning folder:", err);
    } finally {
      setAssignLoading(false);
    }
  };

  const handleCreateFolderAndAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim() || !assignModalItem) return;
    setCreateFolderLoading(true);

    const token = localStorage.getItem('token') || '';
    try {
      const res = await fetch('/api/folders/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ name: newFolderName.trim() })
      });

      const data = await res.json();
      if (res.ok && data.folder) {
        setNewFolderName('');
        setShowCreateFolderInput(false);
        await fetchUserFolders();
        // Immediately assign note to newly created folder
        await handleAssignToFolder(data.folder.id);
      } else {
        alert(data.error || "Failed to create folder.");
      }
    } catch (err) {
      console.error("Error creating folder:", err);
    } finally {
      setCreateFolderLoading(false);
    }
  };

  const handleDelete = async (item: HistoryItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirmDeleteId !== item.id) {
      setConfirmDeleteId(item.id);
      setTimeout(() => {
        setConfirmDeleteId(prev => prev === item.id ? null : prev);
      }, 3000);
      return;
    }

    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/notes/delete', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ id: item.id })
      });
      if (res.ok) {
        setItems(prev => prev.filter(i => i.id !== item.id));
        showToast(`Note "${item.title}" deleted.`);
      }
    } catch (err) {
      console.error("Failed to delete history item:", err);
    } finally {
      setConfirmDeleteId(null);
    }
  };

  const filteredItems = items.filter(item => {
    const matchesSearch = 
      (item.title && item.title.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (item.subtitle && item.subtitle.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (item.folderName && item.folderName.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesSearch;
  });

  function formatTime(dateStr: string): string {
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
    <div className="min-h-screen bg-[#FCF8F5] text-[#171613] flex flex-col animate-fade-in text-left">
      {/* Toast Confirmation Notification */}
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-[#171613] text-white text-xs px-4 py-3 rounded-xl shadow-lg border border-zinc-700 flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header */}
      <header className="h-16 px-4 sm:px-8 border-b border-[#E5DACE] flex items-center justify-between bg-[#FFFFFF] sticky top-0 z-30 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-xl text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] border border-transparent hover:border-[#E5DACE] transition-all cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
            title="Back to Home"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E9DFFF] text-[#7C4DEF] border border-[#7C4DEF]/30">
              <History className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-extrabold text-[#171613] tracking-tight">
                Study Notes History
              </h1>
              <p className="text-[10px] text-[#625F58] hidden sm:block">
                All generated and saved study notes
              </p>
            </div>
          </div>
        </div>

        <div className="text-xs font-mono text-[#625F58]">
          {items.length} {items.length === 1 ? 'record' : 'records'} total
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-8 py-8 space-y-6">
        {/* Search Strip */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#766C78]" />
            <input
              type="text"
              placeholder="Search study notes or folder names..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#FFFCF7] border border-[#E5DACE] rounded-xl pl-10 pr-4 py-2.5 text-xs text-[#171613] placeholder:text-[#766C78] focus:outline-none focus:border-[#7C4DEF] transition-colors"
            />
          </div>

          {onOpenFolders && (
            <button
              onClick={onOpenFolders}
              className="px-4 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs shrink-0"
            >
              <FolderIcon className="h-4 w-4" />
              <span>Open Folder Organizer</span>
            </button>
          )}
        </div>

        {/* Content Listing */}
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-[#625F58]">
            <Loader2 className="h-6 w-6 animate-spin text-[#7C4DEF]" />
            <span className="text-xs">Loading study notes history...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-20 text-center rounded-2xl bg-[#FFFFFF] border border-[#E5DACE] p-8 space-y-3 shadow-xs">
            <EliteEmptyNotesIllustration className="w-24 h-24 mx-auto mb-1 animate-fade-in" />
            <h3 className="text-sm font-bold text-[#171613]">No note records found</h3>
            <p className="text-xs text-[#625F58] max-w-sm mx-auto">
              {searchQuery ? 'No study notes match your search term.' : 'Generate or save study notes to populate your history.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {filteredItems.map((item) => {
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    if (item.raw) {
                      onSelectNote(item.raw);
                    }
                  }}
                  className="p-4 sm:p-5 rounded-2xl bg-[#FFFFFF] border border-[#E5DACE] hover:border-[#7C4DEF] hover:bg-[#F0EFEC] transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 cursor-pointer group shadow-xs"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <SubjectIllustrationBadge title={item.title} noteRef={item.raw} className="w-10 h-10 mt-0.5 sm:mt-0" />

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[#171613] group-hover:text-[#7C4DEF] truncate">
                          {item.title}
                        </span>
                        
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-md border bg-[#E9DFFF] text-[#7C4DEF] border-[#7C4DEF]/30">
                          Study Notes
                        </span>

                        {/* Folder Badge */}
                        {item.folderName ? (
                          <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-md border bg-[#EFE8FF] text-[#6839DC] border-[#7C4DEF]/40 flex items-center gap-1">
                            <FolderIcon className="h-3 w-3 fill-[#7C4DEF]/20" />
                            <span>{item.folderName}</span>
                          </span>
                        ) : (
                          <span className="text-[10px] font-normal px-2 py-0.5 rounded-md border bg-[#F0EFEC] text-[#827F75] border-[#E5DACE]">
                            Unorganized
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-[#8A867D] font-mono">
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {formatTime(item.date)}
                        </span>
                        <span>•</span>
                        <span>{item.subtitle}</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    {/* Add / Change Folder Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAssignModalItem(item);
                        setShowCreateFolderInput(false);
                      }}
                      className="px-3 py-2 rounded-xl text-xs font-medium border border-[#E5DACE] bg-[#FFFCF7] hover:bg-[#F0EFEC] hover:border-[#7C4DEF] text-[#171613] transition-all cursor-pointer flex items-center gap-1.5 min-h-[44px]"
                      title="Add or change assigned folder"
                    >
                      <FolderIcon className="h-3.5 w-3.5 text-[#7C4DEF]" />
                      <span className="hidden xs:inline">{item.folderName ? 'Change Folder' : 'Add to Folder'}</span>
                      <span className="xs:hidden">Folder</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleDelete(item, e)}
                      className={`p-2 rounded-xl text-xs transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center ${
                        confirmDeleteId === item.id
                          ? 'bg-rose-500/20 text-rose-600 border border-rose-500/30'
                          : 'text-[#8A867D] hover:text-[#B42318] hover:bg-[#FBE8E6]'
                      }`}
                      title={confirmDeleteId === item.id ? "Click again to confirm delete" : "Delete record"}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>

                    <div className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl bg-[#F0EFEC] group-hover:bg-[#7C4DEF] border border-[#E5DACE] text-[#171613] group-hover:text-white transition-all text-xs font-semibold min-h-[44px] shadow-xs">
                      <span>View Note</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* ================= FOLDER ASSIGNMENT MODAL ================= */}
      {assignModalItem && (
        <div className="fixed inset-0 bg-[#171613]/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-[#FFFDF9] border border-[#E5DACE] rounded-2xl w-full max-w-md p-6 space-y-5 shadow-xl animate-in fade-in zoom-in duration-150 text-left">
            
            <div className="flex items-center justify-between border-b border-[#E5DACE] pb-3">
              <div className="flex items-center gap-2">
                <FolderIcon className="h-4 w-4 text-[#7C4DEF]" />
                <h3 className="text-sm font-semibold text-[#171613]">Assign to Folder</h3>
              </div>
              <button
                onClick={() => setAssignModalItem(null)}
                className="p-1 rounded-lg hover:bg-[#F0EFEC] text-[#827F75] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#F7F2E9] border border-[#E5DACE] text-xs space-y-1">
              <span className="font-semibold text-[#171613] block line-clamp-1">{assignModalItem.title}</span>
              <span className="text-[#827F75]">Study Notes • {assignModalItem.folderName ? `Currently in "${assignModalItem.folderName}"` : 'Currently Unorganized'}</span>
            </div>

            {assignLoading ? (
              <div className="py-8 flex flex-col items-center justify-center gap-2 text-[#625F58]">
                <Loader2 className="h-5 w-5 animate-spin text-[#7C4DEF]" />
                <span className="text-xs">Saving folder assignment...</span>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="text-xs font-medium text-[#625F58]">Select Folder</label>
                
                <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                  {/* Option: Unorganized / Remove from folder */}
                  <button
                    type="button"
                    onClick={() => handleAssignToFolder('unfiled')}
                    className={`w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer text-xs ${
                      !assignModalItem.folderId 
                        ? 'border-[#7C4DEF] bg-[#E9DFFF]/40 text-[#171613] font-semibold' 
                        : 'border-[#E5DACE] bg-[#FFFFFF] hover:bg-[#F0EFEC] text-[#625F58]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-3 h-3 rounded-full bg-zinc-300" />
                      <span>Unorganized (No Folder)</span>
                    </div>
                    {!assignModalItem.folderId && <Check className="h-4 w-4 text-[#7C4DEF]" />}
                  </button>

                  {/* Existing Folders List */}
                  {folders.map(folder => {
                    const isCurrent = assignModalItem.folderId === folder.id;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => handleAssignToFolder(folder.id)}
                        className={`w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer text-xs ${
                          isCurrent 
                            ? 'border-[#7C4DEF] bg-[#E9DFFF]/40 text-[#171613] font-semibold' 
                            : 'border-[#E5DACE] bg-[#FFFFFF] hover:bg-[#F0EFEC] text-[#171613]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div 
                            className="w-3 h-3 rounded-full shrink-0" 
                            style={{ backgroundColor: folder.color || '#7C4DEF' }} 
                          />
                          <span className="truncate">{folder.name}</span>
                          {folder.noteCount !== undefined && (
                            <span className="text-[10px] text-[#827F75] font-normal">
                              ({folder.noteCount} {folder.noteCount === 1 ? 'note' : 'notes'})
                            </span>
                          )}
                        </div>
                        {isCurrent && <Check className="h-4 w-4 text-[#7C4DEF] shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {/* Inline Create New Folder Option */}
                {!showCreateFolderInput ? (
                  <button
                    type="button"
                    onClick={() => setShowCreateFolderInput(true)}
                    className="w-full py-2.5 px-3 rounded-xl border border-dashed border-[#7C4DEF] text-[#7C4DEF] hover:bg-[#E9DFFF]/30 text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer mt-3"
                  >
                    <FolderPlus className="h-4 w-4" />
                    <span>+ Create New Folder</span>
                  </button>
                ) : (
                  <form onSubmit={handleCreateFolderAndAssign} className="pt-2 border-t border-[#E5DACE] space-y-2">
                    <label className="text-xs font-medium text-[#171613]">New Folder Name</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        maxLength={100}
                        placeholder="e.g. Economics • Macro"
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-xl border border-[#E5DACE] bg-[#FFFFFF] text-xs focus:outline-none focus:border-[#7C4DEF]"
                        autoFocus
                      />
                      <button
                        type="submit"
                        disabled={createFolderLoading || !newFolderName.trim()}
                        className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {createFolderLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span>Create & Assign</span>}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            <div className="flex items-center justify-end pt-3 border-t border-[#E5DACE]">
              <button
                type="button"
                onClick={() => setAssignModalItem(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DACE] text-xs font-medium text-[#625F58] hover:bg-[#F0EFEC] cursor-pointer"
              >
                Cancel
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}

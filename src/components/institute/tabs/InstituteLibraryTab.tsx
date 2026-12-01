import React from 'react';
import {
  ArrowLeft,
  FolderKanban,
  FileText,
  Calendar,
  Plus,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Eye,
  Upload,
  Target,
  RotateCcw,
  History as HistoryIcon,
  ExternalLink,
  Link as LinkIcon,
  Youtube,
  Mic,
  MicOff,
  Loader2,
  X,
  XCircle,
  ArrowRight,
  Check,
  Folder as FolderIcon,
  FolderPlus,
  Edit3,
  Inbox,
  Search,
  FolderOutput,
  Filter
} from 'lucide-react';
import MindMapViewer from '../../MindMapViewer';
import LiveRecordingWaveform from '../../LiveRecordingWaveform';
import LanguageSelector from '../../LanguageSelector';
import { SubjectIllustrationBadge, EliteEmptyNotesIllustration } from '../../illustrations/EliteIllustrations';
import { hexToRgba } from '../../../utils/brandTheme';
import { UPLOAD_ACCEPT_ATTRIBUTE, ALLOWED_UPLOAD_SUMMARY } from '../../../utils/uploadAllowlist';
import { type InstitutePortalContext } from '../portalTypes';


export default function InstituteLibraryTab({ ctx }: { ctx: InstitutePortalContext }) {
  const {
    teacherSavedAssets,
    dashboardData,
    activeTab,
    setActiveTab,
    librarySubTab,
    setLibrarySubTab,
    libraryFolderSearch,
    setLibraryFolderSearch,
    libraryNotesSearch,
    setLibraryNotesSearch,
    libraryFolderFilter,
    setLibraryFolderFilter,
    selectedDrilldownFolder,
    setSelectedDrilldownFolder,
    createFolderModalOpen,
    setCreateFolderModalOpen,
    folderColorInput,
    setFolderColorInput,
    renamingFolder,
    setRenamingFolder,
    renameFolderName,
    setRenameFolderName,
    renameFolderSubject,
    setRenameFolderSubject,
    renameFolderColor,
    setRenameFolderColor,
    deletingFolder,
    setDeletingFolder,
    movingNoteItem,
    setMovingNoteItem,
    targetFolderForMove,
    setTargetFolderForMove,
    previewNoteModalItem,
    setPreviewNoteModalItem,
    setDeletingNoteModalItem,
    setUnassigningNoteItem,
    folderName,
    setFolderName,
    folderSubject,
    setFolderSubject,
    contentSourceMode,
    setContentSourceMode,
    mcFolderId,
    setMcFolderId,
    mcTitle,
    setMcTitle,
    mcSourceNoteId,
    setMcSourceNoteId,
    setMcSourceArtifactId,
    mcPromptText,
    setMcPromptText,
    mcTargetBatchIds,
    setMcTargetBatchIds,
    mcLanguage,
    setMcLanguage,
    mcCustomLanguageText,
    setMcCustomLanguageText,
    mcAttachedFile,
    setMcAttachedFile,
    mcIsExtractingFile,
    mcExtractError,
    mcUrlModalType,
    setMcUrlModalType,
    mcUrlInput,
    setMcUrlInput,
    mcIsRecording,
    mcIsPaused,
    mcRecordingDuration,
    mcIsGenerating,
    mcFileInputRef,
    mcSpeechBaseTextRef,
    mcSavedVoiceDraft,
    setMcSavedVoiceDraft,
    clearMcVoiceDraft,
    setAsgMasterId,
    getBatchStudentCount,
    themePrimary,
    themeSecondary,
    brand3DBtn,
    brand3DBtnSm,
    brandBadge,
    effectiveRole,
    handleCreateFolder,
    handleRenameFolder,
    handleDeleteFolder,
    handleMoveNote,
    handleOpenNotePreview,
    handleOpenWorkspaceNote,
    handleMcFileUpload,
    stopMcSpeechRecognition,
    handleTogglePauseMcRecording,
    toggleMcSpeechRecognition,
    handleSaveMasterContent
  } = ctx;

  return (
    <>
        {activeTab === 'library' && (() => {
          const allMasterNotes = (dashboardData.masterContents || []).filter((mc: any) => mc.status !== 'archived');
          const unfiledNotesCount = allMasterNotes.filter((mc: any) => !mc.folderId).length;
          const activeFolders = (dashboardData.folders || []).filter((f: any) => f.status !== 'archived');
          const FOLDER_COLORS = ['#7C4DEF', '#2563EB', '#059669', '#D97706', '#DC2626', '#7E22CE', '#0891B2', '#4F46E5'];

          const getFolderById = (fId?: string | null) => {
            if (!fId) return null;
            return activeFolders.find((f: any) => f.id === fId) || null;
          };

          const formatLibraryDate = (dateStr?: string) => {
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
          };

          const filteredFolders = activeFolders.filter((f: any) => {
            if (!libraryFolderSearch.trim()) return true;
            const q = libraryFolderSearch.toLowerCase();
            return (f.name && f.name.toLowerCase().includes(q)) || (f.subject && f.subject.toLowerCase().includes(q));
          });

          const currentDrilldownNotes = selectedDrilldownFolder
            ? allMasterNotes.filter((mc: any) => {
                const matchesFolder = selectedDrilldownFolder === 'unfiled' ? !mc.folderId : mc.folderId === selectedDrilldownFolder.id;
                if (!matchesFolder) return false;
                if (!libraryNotesSearch.trim()) return true;
                const q = libraryNotesSearch.toLowerCase();
                return (
                  (mc.title && mc.title.toLowerCase().includes(q)) ||
                  (mc.subject && mc.subject.toLowerCase().includes(q)) ||
                  (mc.topic && mc.topic.toLowerCase().includes(q))
                );
              })
            : [];

          const filteredHistoryNotes = allMasterNotes.filter((mc: any) => {
            if (libraryFolderFilter === 'unfiled' && mc.folderId) return false;
            if (libraryFolderFilter !== 'all' && libraryFolderFilter !== 'unfiled' && mc.folderId !== libraryFolderFilter) return false;
            if (!libraryNotesSearch.trim()) return true;
            const q = libraryNotesSearch.toLowerCase();
            const f = getFolderById(mc.folderId);
            return (
              (mc.title && mc.title.toLowerCase().includes(q)) ||
              (mc.subject && mc.subject.toLowerCase().includes(q)) ||
              (mc.topic && mc.topic.toLowerCase().includes(q)) ||
              (f && f.name && f.name.toLowerCase().includes(q))
            );
          });

          return (
            <div className="space-y-6">
              {/* Header Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5DACE] dark:border-[#2E2E2E] pb-5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-[#7C4DEF]/10 text-[#7C4DEF]">
                      <FolderKanban className="h-5 w-5" />
                    </span>
                    <h2 className="text-xl font-bold tracking-tight text-[#171613] dark:text-white">
                      Shared Content Library
                    </h2>
                  </div>
                  <p className="text-xs text-[#625F58] dark:text-[#A19D95] mt-0.5">
                    Study Notes, Folders & Batch Sharing
                  </p>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  {/* 3D Segmented Subtab Navigation */}
                  <div className="inline-flex rounded-2xl bg-[#F3EFE9] dark:bg-[#252525] p-1.5 border border-[#DFD6C9] dark:border-[#383838] shadow-[inset_0_2px_4px_rgba(0,0,0,0.05)] gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setLibrarySubTab('folders');
                        setSelectedDrilldownFolder(null);
                      }}
                      style={librarySubTab === 'folders' ? brand3DBtnSm : {}}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 transition-all ${
                        librarySubTab === 'folders'
                          ? 'text-white'
                          : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-white/60 dark:hover:bg-[#303030] font-semibold'
                      }`}
                    >
                      <FolderIcon className="h-3.5 w-3.5" />
                      <span>Folders ({activeFolders.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLibrarySubTab('notes_history')}
                      style={librarySubTab === 'notes_history' ? brand3DBtnSm : {}}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 transition-all ${
                        librarySubTab === 'notes_history'
                          ? 'text-white'
                          : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-white/60 dark:hover:bg-[#303030] font-semibold'
                      }`}
                    >
                      <HistoryIcon className="h-3.5 w-3.5" />
                      <span>Notes History ({allMasterNotes.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLibrarySubTab('create_new')}
                      style={librarySubTab === 'create_new' ? brand3DBtnSm : {}}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 transition-all ${
                        librarySubTab === 'create_new'
                          ? 'text-white'
                          : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-white/60 dark:hover:bg-[#303030] font-semibold'
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>+ Create / Generate</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* ============================================================== */}
              {/* SUBTAB 1: FOLDERS VIEW (3D MODERN CARDS)                       */}
              {/* ============================================================== */}
              {librarySubTab === 'folders' && (
                <div className="space-y-6">
                  {!selectedDrilldownFolder ? (
                    /* Root Folder Overview */
                    <div className="space-y-6">
                      {/* Search & Create Folder Bar */}
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                        <div className="relative flex-1 max-w-md">
                          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#A8A499]" />
                          <input
                            type="text"
                            placeholder="Search folders by name or subject..."
                            value={libraryFolderSearch}
                            onChange={e => setLibraryFolderSearch(e.target.value)}
                            className="w-full bg-white dark:bg-[#1E1E1E] border border-[#DFD6C9] dark:border-[#383838] rounded-2xl pl-10 pr-4 py-2.5 text-xs font-semibold text-[#171613] dark:text-white placeholder:text-[#A8A499] shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] focus:outline-hidden focus:border-[#7C4DEF]"
                          />
                        </div>
                        {effectiveRole !== 'teacher' && (
                          <button
                            type="button"
                            onClick={() => {
                              setFolderName('');
                              setFolderSubject('');
                              setFolderColorInput(themePrimary);
                              setCreateFolderModalOpen(true);
                            }}
                            style={brand3DBtnSm}
                            className="px-5 py-2.5 rounded-2xl text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer active:translate-y-0.5 transition-all shrink-0"
                          >
                            <FolderPlus className="h-4 w-4" />
                            <span>Create Folder</span>
                          </button>
                        )}
                      </div>

                      {/* Unfiled Notes 3D Banner Card */}
                      {effectiveRole !== 'teacher' && (
                        <div
                          onClick={() => setSelectedDrilldownFolder('unfiled')}
                          className="p-6 rounded-3xl border border-[#DFD6C9] dark:border-[#2E2E2E] bg-white dark:bg-[#1E1E1E] hover:bg-[#FAF8F5] dark:hover:bg-[#252525] transition-all cursor-pointer shadow-[0_8px_24px_-8px_rgba(0,0,0,0.05),inset_0_1px_0_rgba(255,255,255,0.9)] hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-6px_rgba(0,0,0,0.08)] group flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-4">
                            <div
                              className="p-3.5 rounded-2xl transition-all"
                              style={brandBadge(0.12)}
                            >
                              <Inbox className="h-6 w-6" style={{ color: themePrimary }} />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-sm font-extrabold text-[#171613] dark:text-white transition-colors">
                                  Unfiled Study Notes
                                </h3>
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#F4EFEA] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#E8E4DD]">
                                  Default Workspace
                                </span>
                              </div>
                              <p className="text-xs text-[#625F58] dark:text-[#A19D95] mt-0.5 font-medium">
                                View study notes that are not organized into any folder
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 self-end sm:self-center">
                            <span className="px-3 py-1.5 rounded-xl bg-[#F4EFEA] dark:bg-[#2A2A2A] text-[#171613] dark:text-white font-black text-xs shadow-xs">
                              {unfiledNotesCount} {unfiledNotesCount === 1 ? 'note' : 'notes'}
                            </span>
                            <span
                              className="group-hover:translate-x-1 transition-all"
                              style={{ color: themePrimary }}
                            >
                              <ArrowRight className="h-4 w-4" />
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Folders Grid */}
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <h3 className="text-xs font-black uppercase tracking-wider text-[#625F58] dark:text-[#A19D95]">
                            Subject Folders ({filteredFolders.length})
                          </h3>
                        </div>

                        {filteredFolders.length === 0 ? (
                          <div className="p-8 text-center rounded-3xl bg-white dark:bg-[#1E1E1E] border border-[#DFD6C9] dark:border-[#2E2E2E] space-y-3 shadow-xs">
                            <FolderIcon className="h-10 w-10 text-[#A8A499] mx-auto" />
                            <p className="text-xs text-[#625F58] dark:text-[#A19D95] font-medium">
                              {libraryFolderSearch ? 'No folders match your search.' : 'No subject folders created yet.'}
                            </p>
                            {!libraryFolderSearch && (
                              <button
                                type="button"
                                onClick={() => {
                                  setFolderName('');
                                  setFolderSubject('');
                                  setFolderColorInput(themePrimary);
                                  setCreateFolderModalOpen(true);
                                }}
                                style={brand3DBtnSm}
                                className="px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                              >
                                <Plus className="h-4 w-4" />
                                <span>Create First Folder</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {filteredFolders.map((f: any) => {
                              const folderColor = f.color || themePrimary;
                              const count = f.noteCount || 0;
                              return (
                                <div
                                  key={f.id}
                                  onClick={() => setSelectedDrilldownFolder(f)}
                                  className="p-5 rounded-3xl bg-white dark:bg-[#1E1E1E] border border-[#DFD6C9] dark:border-[#2E2E2E] hover:border-[#7C4DEF] shadow-[0_8px_20px_-6px_rgba(0,0,0,0.04),inset_0_1px_0_rgba(255,255,255,0.9)] hover:shadow-[0_14px_30px_-6px_rgba(0,0,0,0.08)] hover:-translate-y-1 transition-all cursor-pointer group flex flex-col justify-between space-y-4 relative overflow-hidden"
                                >
                                  {/* Top 3D Color Accent Bar */}
                                  <div
                                    className="absolute top-0 left-0 right-0 h-1.5"
                                    style={{ background: `linear-gradient(90deg, ${folderColor} 0%, ${themeSecondary || folderColor} 100%)` }}
                                  />

                                  <div className="flex items-start justify-between gap-3 pt-1">
                                    <div className="flex items-center gap-3 min-w-0">
                                      <div
                                        className="p-3 rounded-2xl shrink-0 shadow-xs"
                                        style={{ backgroundColor: hexToRgba(folderColor, 0.12), color: folderColor }}
                                      >
                                        <FolderIcon className="h-5 w-5 fill-current" />
                                      </div>
                                      <div className="min-w-0">
                                        <h4 className="text-sm font-extrabold text-[#171613] dark:text-white truncate">
                                          {f.name}
                                        </h4>
                                        <p className="text-[11px] font-semibold text-[#625F58] dark:text-[#A19D95] truncate">
                                          {f.subject || 'General'}
                                        </p>
                                      </div>
                                    </div>

                                    {/* Action icons */}
                                    <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRenamingFolder(f);
                                          setRenameFolderName(f.name);
                                          setRenameFolderSubject(f.subject || '');
                                          setRenameFolderColor(f.color || themePrimary);
                                        }}
                                        className="p-1.5 rounded-xl text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F4EFEA] dark:hover:bg-[#2A2A2A] cursor-pointer transition-all"
                                        title="Rename folder"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDeletingFolder(f)}
                                        className="p-1.5 rounded-xl text-[#625F58] dark:text-[#A19D95] hover:text-[#B42318] hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-all"
                                        title="Delete folder (Study notes will safely move to unfiled)"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-between pt-3 border-t border-[#F0EAE1] dark:border-[#2E2E2E] text-[11px] text-[#625F58] dark:text-[#A19D95]">
                                    <span className="font-extrabold px-2.5 py-1 rounded-xl bg-[#F4EFEA] dark:bg-[#2A2A2A] text-[#171613] dark:text-white text-xs">
                                      {count} {count === 1 ? 'note' : 'notes'}
                                    </span>
                                    <span className="font-medium">{formatLibraryDate(f.createdAt)}</span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* Folder Drilldown View */
                    <div className="space-y-6">
                      {/* Breadcrumb Navigation Bar */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setSelectedDrilldownFolder(null)}
                            className="px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer flex items-center gap-1.5"
                          >
                            <ArrowLeft className="h-4 w-4" />
                            <span>All Folders</span>
                          </button>
                          <div className="flex items-center gap-2">
                            <span className="text-[#625F58]">/</span>
                            <div className="flex items-center gap-2">
                              <span
                                className="p-1.5 rounded-lg"
                                style={{
                                  backgroundColor: selectedDrilldownFolder === 'unfiled' ? '#625F5815' : `${selectedDrilldownFolder.color || '#7C4DEF'}20`,
                                  color: selectedDrilldownFolder === 'unfiled' ? '#625F58' : selectedDrilldownFolder.color || '#7C4DEF'
                                }}
                              >
                                {selectedDrilldownFolder === 'unfiled' ? <Inbox className="h-4 w-4" /> : <FolderIcon className="h-4 w-4" />}
                              </span>
                              <div>
                                <h3 className="text-sm font-bold text-[#171613]">
                                  {selectedDrilldownFolder === 'unfiled' ? 'Unfiled Study Notes' : selectedDrilldownFolder.name}
                                </h3>
                                {selectedDrilldownFolder !== 'unfiled' && selectedDrilldownFolder.subject && (
                                  <p className="text-[10px] text-[#625F58]">{selectedDrilldownFolder.subject}</p>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* If specific folder, allow rename or delete from drilldown header */}
                        {selectedDrilldownFolder !== 'unfiled' && effectiveRole !== 'teacher' && (
                          <div className="flex items-center gap-2 self-end sm:self-center">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingFolder(selectedDrilldownFolder);
                                setRenameFolderName(selectedDrilldownFolder.name);
                                setRenameFolderSubject(selectedDrilldownFolder.subject || '');
                                setRenameFolderColor(selectedDrilldownFolder.color || '#7C4DEF');
                              }}
                              className="px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer flex items-center gap-1.5"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Rename</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingFolder(selectedDrilldownFolder)}
                              className="px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#FBE8E6] dark:hover:bg-rose-950/40 hover:text-[#B42318] text-xs font-semibold text-[#625F58] dark:text-[#A19D95] cursor-pointer flex items-center gap-1.5"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete Folder</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Search notes within folder */}
                      <div className="relative max-w-md">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#A8A499]" />
                        <input
                          type="text"
                          placeholder="Search notes in this folder..."
                          value={libraryNotesSearch}
                          onChange={e => setLibraryNotesSearch(e.target.value)}
                          className="w-full bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838] rounded-xl pl-10 pr-4 py-2 text-xs text-[#171613] dark:text-white placeholder:text-[#A8A499] focus:outline-hidden focus:border-[#7C4DEF]"
                        />
                      </div>

                      {/* List of notes in this folder */}
                      {currentDrilldownNotes.length === 0 ? (
                        <div className="p-12 text-center rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
                          <FileText className="h-10 w-10 text-[#A8A499] mx-auto" />
                          <p className="text-xs text-[#625F58]">
                            {libraryNotesSearch ? 'No notes match your search in this folder.' : 'This folder has no study notes yet.'}
                          </p>
                          <div className="flex items-center justify-center gap-2 pt-2">
                            <button
                              type="button"
                              onClick={() => setLibrarySubTab('notes_history')}
                              className="px-3.5 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer"
                            >
                              Move existing notes here from Notes History
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (selectedDrilldownFolder !== 'unfiled') {
                                  setMcFolderId(selectedDrilldownFolder.id);
                                }
                                setLibrarySubTab('create_new');
                              }}
                              className="px-3.5 py-1.5 rounded-xl bg-[#7C4DEF] text-white text-xs font-semibold cursor-pointer"
                            >
                              + Generate New Note Here
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {currentDrilldownNotes.map((mc: any) => (
                            <div
                              key={mc.id}
                              onClick={() => handleOpenNotePreview(mc)}
                              className="p-4 sm:p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] hover:border-[#7C4DEF] hover:bg-[#F9F6F0] dark:hover:bg-[#252525] transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 cursor-pointer group shadow-xs"
                            >
                              <div className="flex items-start gap-3.5 min-w-0 flex-1">
                                <SubjectIllustrationBadge title={mc.title} noteRef={mc} className="w-10 h-10 mt-0.5 sm:mt-0 shrink-0" />
                                <div className="min-w-0 flex-1 space-y-1.5">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-bold text-[#171613] dark:text-white group-hover:text-[#7C4DEF] transition-colors truncate">
                                      {mc.title}
                                    </span>
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md border bg-[#E9DFFF] text-[#7C4DEF] border-[#7C4DEF]/30 uppercase">
                                      {mc.contentType === 'note' ? 'WORKSPACE' : mc.contentType} • v{mc.version}
                                    </span>
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95]">
                                      Notes
                                    </span>
                                    {mc.hasHandwritten && (
                                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FEF0C7] text-[#B54708]">
                                        Handwritten
                                      </span>
                                    )}
                                    {mc.hasMindmap && (
                                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1]">
                                        Mind Map
                                      </span>
                                    )}
                                    {mc.hasLearningPath && (
                                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#DCEDE2] text-[#065F46]">
                                        Learning Mode
                                      </span>
                                    )}
                                    {mc.hasQuiz && (
                                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FCE7F3] text-[#9D174D]">
                                        Quiz
                                      </span>
                                    )}
                                    {mc.hasFlashcards && (
                                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EDE9FE] text-[#6D28D9]">
                                        Flashcards
                                      </span>
                                    )}
                                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95]">
                                      AI: {mc.aiGenerationCount}x
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-3 text-[11px] text-[#625F58]">
                                    <span className="flex items-center gap-1">
                                      <Calendar className="h-3 w-3" />
                                      {formatLibraryDate(mc.createdAt)}
                                    </span>
                                    <span>•</span>
                                    <span>By {mc.createdByName || 'Teacher'}</span>
                                    {mc.subject && (
                                      <>
                                        <span>•</span>
                                        <span>{mc.subject}</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Note Actions in Folder View */}
                              <div className="flex items-center gap-2 self-end sm:self-center shrink-0" onClick={e => e.stopPropagation()}>
                                <button
                                  type="button"
                                  onClick={() => handleOpenNotePreview(mc)}
                                  className="px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-medium text-[#171613] dark:text-white cursor-pointer flex items-center gap-1"
                                  title="Preview study note"
                                >
                                  <Eye className="h-3.5 w-3.5 text-[#7C4DEF]" />
                                  <span>Preview</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenWorkspaceNote(mc)}
                                  className="px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-medium text-[#171613] dark:text-white cursor-pointer flex items-center gap-1"
                                  title="Open in Full Study Workspace"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                  <span className="hidden md:inline">Workspace</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMovingNoteItem(mc);
                                    setTargetFolderForMove(mc.folderId || 'unfiled');
                                  }}
                                  className="px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-medium text-[#171613] dark:text-white cursor-pointer flex items-center gap-1"
                                  title="Move to another folder"
                                >
                                  <FolderIcon className="h-3.5 w-3.5 text-[#7C4DEF]" />
                                  <span>Move</span>
                                </button>
                                {selectedDrilldownFolder !== 'unfiled' && (
                                  <button
                                    type="button"
                                    onClick={() => handleMoveNote(mc.id, null)}
                                    className="px-2.5 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-medium text-[#625F58] dark:text-[#A19D95] cursor-pointer"
                                    title="Remove from folder (moves to Unfiled Notes without deleting)"
                                  >
                                    Unfile
                                  </button>
                                )}
                                {(() => {
                                  const noteAsgs = (dashboardData.assignments || []).filter(
                                    (a: any) => a.masterContentId === mc.id || a.id === mc.id
                                  );
                                  return noteAsgs.length > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => setUnassigningNoteItem(mc)}
                                      className="px-2.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold cursor-pointer flex items-center gap-1 transition-colors shadow-2xs"
                                      title={`Unassign from all ${noteAsgs.length} batch(es)`}
                                    >
                                      <XCircle className="h-3.5 w-3.5 text-amber-600" />
                                      <span>Unassign</span>
                                    </button>
                                  ) : null;
                                })()}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAsgMasterId(mc.id);
                                    setActiveTab('assignments');
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-semibold cursor-pointer"
                                >
                                  Assign →
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingNoteModalItem(mc)}
                                  className="p-2 rounded-xl text-[#625F58] hover:text-[#B42318] hover:bg-[#FBE8E6] cursor-pointer"
                                  title="Delete note and all assignments"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ============================================================== */}
              {/* SUBTAB 2: NOTES HISTORY VIEW (matches B2C Notes History)       */}
              {/* ============================================================== */}
              {librarySubTab === 'notes_history' && (
                <div className="space-y-6">
                  {/* Search & Filter Strip */}
                  <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                    <div className="relative flex-1 max-w-md">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#A8A499]" />
                      <input
                        type="text"
                        placeholder="Search study notes by title, subject, or folder..."
                        value={libraryNotesSearch}
                        onChange={e => setLibraryNotesSearch(e.target.value)}
                        className="w-full bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838] rounded-xl pl-10 pr-4 py-2.5 text-xs text-[#171613] dark:text-white placeholder:text-[#A8A499] focus:outline-hidden focus:border-[#7C4DEF]"
                      />
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap">
                      {/* Folder Filter Dropdown */}
                      <div className="flex items-center gap-1.5 bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838] rounded-xl px-3 py-1.5 text-xs text-[#171613] dark:text-white">
                        <Filter className="h-3.5 w-3.5 text-[#7C4DEF]" />
                        <span className="font-semibold text-[11px] text-[#625F58]">Folder:</span>
                        <select
                          value={libraryFolderFilter}
                          onChange={e => setLibraryFolderFilter(e.target.value)}
                          className="bg-transparent outline-none text-xs font-medium cursor-pointer"
                        >
                          <option value="all">All Folders ({allMasterNotes.length})</option>
                          <option value="unfiled">Unfiled Notes ({unfiledNotesCount})</option>
                          {activeFolders.map((f: any) => (
                            <option key={f.id} value={f.id}>
                              {f.name} ({f.noteCount || 0})
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        onClick={() => setLibrarySubTab('create_new')}
                        className="px-3.5 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Create Note</span>
                      </button>
                    </div>
                  </div>

                  {/* Count Status */}
                  <div className="flex items-center justify-between text-xs text-[#625F58]">
                    <span>
                      Showing {filteredHistoryNotes.length} of {allMasterNotes.length} saved study notes
                    </span>
                    {libraryFolderFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setLibraryFolderFilter('all')}
                        className="text-[#7C4DEF] hover:underline font-medium cursor-pointer"
                      >
                        Clear folder filter
                      </button>
                    )}
                  </div>

                  {/* Note Cards List */}
                  {filteredHistoryNotes.length === 0 ? (
                    <div className="py-16 text-center rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] p-8 space-y-3">
                      <EliteEmptyNotesIllustration className="w-24 h-24 mx-auto mb-1 opacity-80" />
                      <h4 className="text-sm font-bold text-[#171613]">No study notes found</h4>
                      <p className="text-xs text-[#625F58] max-w-sm mx-auto">
                        {libraryNotesSearch || libraryFolderFilter !== 'all'
                          ? 'Try adjusting your search query or folder filter.'
                          : 'Create your first study note with AI, or import one from your saved notes.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setLibrarySubTab('create_new')}
                        className="px-4 py-2 rounded-xl bg-[#7C4DEF] text-white text-xs font-semibold cursor-pointer"
                      >
                        + Create First Study Note
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredHistoryNotes.map((mc: any) => {
                        const folder = getFolderById(mc.folderId);
                        return (
                          <div
                            key={mc.id}
                            onClick={() => handleOpenNotePreview(mc)}
                            className="p-4 sm:p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] hover:border-[#7C4DEF] hover:bg-[#F9F6F0] dark:hover:bg-[#252525] transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 cursor-pointer group shadow-xs"
                          >
                            <div className="flex items-start gap-3.5 min-w-0 flex-1">
                              <SubjectIllustrationBadge title={mc.title} noteRef={mc} className="w-10 h-10 mt-0.5 sm:mt-0 shrink-0" />
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-bold text-[#171613] dark:text-white group-hover:text-[#7C4DEF] transition-colors truncate">
                                    {mc.title}
                                  </span>

                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md border bg-[#E9DFFF] text-[#7C4DEF] border-[#7C4DEF]/30 uppercase">
                                    {mc.contentType === 'note' ? 'WORKSPACE' : mc.contentType} • v{mc.version}
                                  </span>
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95]">
                                    Notes
                                  </span>
                                  {mc.hasHandwritten && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FEF0C7] text-[#B54708]">
                                      Handwritten
                                    </span>
                                  )}
                                  {mc.hasMindmap && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1]">
                                      Mind Map
                                    </span>
                                  )}
                                  {mc.hasLearningPath && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#DCEDE2] text-[#065F46]">
                                      Learning Mode
                                    </span>
                                  )}
                                  {mc.hasQuiz && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FCE7F3] text-[#9D174D]">
                                      Quiz
                                    </span>
                                  )}
                                  {mc.hasFlashcards && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EDE9FE] text-[#6D28D9]">
                                      Flashcards
                                    </span>
                                  )}

                                  {/* Folder Badge */}
                                  {folder ? (
                                    <span
                                      className="text-[10px] font-semibold px-2.5 py-0.5 rounded-md border flex items-center gap-1"
                                      style={{
                                        backgroundColor: `${folder.color || '#7C4DEF'}15`,
                                        color: folder.color || '#7C4DEF',
                                        borderColor: `${folder.color || '#7C4DEF'}30`
                                      }}
                                    >
                                      <FolderIcon className="h-3 w-3 fill-current" />
                                      <span>{folder.name}</span>
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-md border bg-[#F0EFEC] text-[#827F75] border-[#E5DACE]">
                                      Unorganized
                                    </span>
                                  )}

                                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95]">
                                    AI: {mc.aiGenerationCount}x
                                  </span>
                                </div>

                                <div className="flex items-center gap-3 text-[11px] text-[#625F58] font-mono">
                                  <span className="flex items-center gap-1">
                                    <Calendar className="h-3 w-3" />
                                    {formatLibraryDate(mc.createdAt)}
                                  </span>
                                  <span>•</span>
                                  <span>By {mc.createdByName || 'Teacher'}</span>
                                  {mc.subject && (
                                    <>
                                      <span>•</span>
                                      <span>{mc.subject}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Actions on note card */}
                            <div className="flex items-center gap-2 self-end sm:self-center shrink-0" onClick={e => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => handleOpenNotePreview(mc)}
                                className="px-3 py-2 rounded-xl text-xs font-medium border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] hover:border-[#7C4DEF] text-[#171613] dark:text-white transition-all cursor-pointer flex items-center gap-1.5"
                                title="Read complete study note"
                              >
                                <Eye className="h-3.5 w-3.5 text-[#7C4DEF]" />
                                <span className="hidden xs:inline">Preview</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleOpenWorkspaceNote(mc)}
                                className="px-3 py-2 rounded-xl text-xs font-medium border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] hover:border-[#7C4DEF] text-[#171613] dark:text-white transition-all cursor-pointer flex items-center gap-1.5"
                                title="Open in Full Study Workspace"
                              >
                                <ExternalLink className="h-3.5 w-3.5 text-[#625F58]" />
                                <span className="hidden sm:inline">Workspace</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setMovingNoteItem(mc);
                                  setTargetFolderForMove(mc.folderId || 'unfiled');
                                }}
                                className="px-3 py-2 rounded-xl text-xs font-medium border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] hover:border-[#7C4DEF] text-[#171613] dark:text-white transition-all cursor-pointer flex items-center gap-1.5"
                                title="Add or change assigned folder"
                              >
                                <FolderIcon className="h-3.5 w-3.5 text-[#7C4DEF]" />
                                <span className="hidden xs:inline">{folder ? 'Change Folder' : 'Add to Folder'}</span>
                                <span className="xs:hidden">Folder</span>
                              </button>

                              {(() => {
                                const noteAsgs = (dashboardData.assignments || []).filter(
                                  (a: any) => a.masterContentId === mc.id || a.id === mc.id
                                );
                                return noteAsgs.length > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => setUnassigningNoteItem(mc)}
                                    className="px-2.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                                    title={`Unassign from all ${noteAsgs.length} batch(es)`}
                                  >
                                    <XCircle className="h-3.5 w-3.5 text-amber-600" />
                                    <span>Unassign</span>
                                  </button>
                                ) : null;
                              })()}

                              <button
                                type="button"
                                onClick={() => {
                                  setAsgMasterId(mc.id);
                                  setActiveTab('assignments');
                                }}
                                className="px-3 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-semibold cursor-pointer flex items-center gap-1"
                              >
                                <span>Assign</span>
                                <ArrowRight className="h-3.5 w-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => setDeletingNoteModalItem(mc)}
                                className="p-2 rounded-xl text-[#625F58] hover:text-[#B42318] hover:bg-[#FBE8E6] transition-colors cursor-pointer"
                                title="Delete note and all assignments"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* ============================================================== */}
              {/* SUBTAB 3: CREATE / GENERATE MASTER CONTENT                     */}
              {/* ============================================================== */}
              {librarySubTab === 'create_new' && (
                <div className="space-y-6">
                  {/* Save / Generate Master Content Form */}
                  <form
                    onSubmit={handleSaveMasterContent}
                    className="p-6 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-5 text-xs shadow-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5DACE] dark:border-[#2E2E2E] pb-4">
                      <div>
                        <h3 className="text-sm font-bold text-[#171613]">
                          Create Study Material & Notes
                        </h3>
                        <p className="text-[11px] text-[#625F58] mt-0.5">
                          Create study notes with AI and save them to your institute library to share with students.
                        </p>
                      </div>

                      <div className="inline-flex rounded-2xl bg-[#F3EFE9] dark:bg-[#252525] p-1.5 border border-[#DFD6C9] dark:border-[#383838] shadow-[inset_0_2px_4px_rgba(0,0,0,0.06)] shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => setContentSourceMode('generate_ai')}
                          style={contentSourceMode === 'generate_ai' ? brand3DBtnSm : {}}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                            contentSourceMode === 'generate_ai'
                              ? 'text-white'
                              : 'text-[#625F58] hover:text-[#171613] hover:bg-white/60 font-semibold'
                          }`}
                        >
                          Generate New via AI
                        </button>
                        <button
                          type="button"
                          onClick={() => setContentSourceMode('import_saved')}
                          style={contentSourceMode === 'import_saved' ? brand3DBtnSm : {}}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                            contentSourceMode === 'import_saved'
                              ? 'text-white'
                              : 'text-[#625F58] hover:text-[#171613] hover:bg-white/60 font-semibold'
                          }`}
                        >
                          From Saved Assets
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block font-semibold uppercase text-[10px] text-[#625F58] mb-1">
                          {effectiveRole === 'teacher' ? 'Target Folder * (Required)' : 'Target Folder (Optional)'}
                        </label>
                        <select
                          required={effectiveRole === 'teacher'}
                          value={mcFolderId}
                          onChange={e => setMcFolderId(e.target.value)}
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] text-[#171613] dark:text-white px-3 py-2 outline-none font-medium"
                        >
                          {effectiveRole !== 'teacher' && (
                            <option value="">-- Unfiled / No Folder --</option>
                          )}
                          {activeFolders.map((f: any) => (
                            <option key={f.id} value={f.id}>
                              {f.name} ({f.subject || 'General'})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold uppercase text-[10px] text-[#625F58] mb-1">
                          Title (Auto-detected if left blank)
                        </label>
                        <input
                          type="text"
                          required={contentSourceMode === 'import_saved'}
                          value={mcTitle}
                          onChange={e => setMcTitle(e.target.value)}
                          placeholder="e.g. Chapter 1: Electric Charges & Fields"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] text-[#171613] dark:text-white px-3 py-2 outline-none font-medium"
                        />
                      </div>
                    </div>

                    {contentSourceMode === 'import_saved' ? (
                      <div>
                        <label className="block font-semibold uppercase text-[10px] text-[#625F58] mb-1">
                          Select Existing Saved Note
                        </label>
                        <select
                          value={mcSourceNoteId}
                          onChange={e => {
                            setMcSourceNoteId(e.target.value);
                            setMcSourceArtifactId(e.target.value);
                          }}
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] text-[#171613] dark:text-white px-3 py-2.5 outline-none font-medium"
                        >
                          <option value="">-- Select from your saved notes --</option>
                          {(teacherSavedAssets.notes || []).map((item: any) => (
                            <option key={item.id} value={item.id}>
                              {item.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="block font-semibold uppercase text-[10px] text-[#625F58]">
                            Source Topic, Lecture Text, YouTube Link, Web URL, or File Upload
                          </label>
                        </div>

                        <div className="w-full bg-[#FFFCF7] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] focus-within:border-[#7C4DEF] rounded-2xl p-3.5 space-y-3">
                          <textarea
                            rows={4}
                            value={mcPromptText}
                            onChange={e => {
                              setMcPromptText(e.target.value);
                              mcSpeechBaseTextRef.current = e.target.value;
                            }}
                            placeholder="Paste your topic, lecture text, YouTube link, web URL, or upload PDF/Office/Excel/PPT/Pages/TXT/CSV/Image/Audio..."
                            className="w-full bg-transparent resize-none outline-none text-[#171613] dark:text-white placeholder:text-[#A8A29E] text-xs leading-relaxed"
                          />

                          {/* Recovered Unsaved Voice Draft Banner */}
                          {mcSavedVoiceDraft && !mcPromptText.trim() && (
                            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3 text-xs animate-in fade-in duration-200">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-600 shrink-0">
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </div>
                                <div className="min-w-0 text-left">
                                  <p className="font-semibold text-amber-900 truncate">
                                    Unsaved Voice Recording Recovered
                                  </p>
                                  <p className="text-[11px] text-amber-800/80 truncate">
                                    {mcSavedVoiceDraft.wordCount} words preserved safely from your previous session
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMcPromptText(mcSavedVoiceDraft.text);
                                    mcSpeechBaseTextRef.current = mcSavedVoiceDraft.text;
                                    setMcSavedVoiceDraft(null);
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-[#7C4DEF] hover:bg-[#683cd4] text-white font-medium text-xs transition-colors shadow-xs cursor-pointer"
                                >
                                  Restore Draft
                                </button>
                                <button
                                  type="button"
                                  onClick={clearMcVoiceDraft}
                                  className="px-2.5 py-1.5 rounded-lg hover:bg-black/5 text-[#625F58] font-medium text-xs transition-colors cursor-pointer"
                                >
                                  Discard
                                </button>
                              </div>
                            </div>
                          )}

                          {mcAttachedFile && (
                            <div className="flex items-center gap-2 text-xs bg-[#F0EFEC] border border-[#E5DACE] px-3 py-1.5 rounded-lg text-[#171613] w-fit">
                              <FileText className="h-3.5 w-3.5 text-[#7C4DEF]" />
                              <span className="font-medium truncate max-w-xs">{mcAttachedFile.name}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setMcAttachedFile(null);
                                }}
                                className="text-[#8A867D] hover:text-[#171613] ml-1 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}

                          {mcExtractError && (
                            <div className="text-xs text-[#B42318]">{mcExtractError}</div>
                          )}

                          <LiveRecordingWaveform
                            isRecording={mcIsRecording}
                            isPaused={mcIsPaused}
                            duration={mcRecordingDuration}
                            onTogglePause={handleTogglePauseMcRecording}
                            onDone={stopMcSpeechRecognition}
                          />

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5DACE]">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <input
                                ref={mcFileInputRef}
                                type="file"
                                accept={UPLOAD_ACCEPT_ATTRIBUTE}
                                onChange={handleMcFileUpload}
                                className="hidden"
                              />

                              <button
                                type="button"
                                onClick={() => mcFileInputRef.current?.click()}
                                disabled={mcIsExtractingFile}
                                className="p-2 rounded-xl text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] border border-transparent hover:border-[#E5DACE] transition-all cursor-pointer"
                                title={`Upload study document (${ALLOWED_UPLOAD_SUMMARY})`}
                              >
                                {mcIsExtractingFile ? (
                                  <Loader2 className="h-4 w-4 animate-spin text-[#7C4DEF]" />
                                ) : (
                                  <Upload className="h-4 w-4" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setMcUrlModalType('web');
                                  setMcUrlInput('');
                                }}
                                className="p-2 rounded-xl text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] border border-transparent hover:border-[#E5DACE] transition-all cursor-pointer"
                                title="Paste Web Article URL"
                              >
                                <LinkIcon className="h-4 w-4" />
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setMcUrlModalType('youtube');
                                  setMcUrlInput('');
                                }}
                                className="p-2 rounded-xl text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] border border-transparent hover:border-[#E5DACE] transition-all cursor-pointer"
                                title="Paste YouTube Video URL"
                              >
                                <Youtube className="h-4 w-4" />
                              </button>

                              <button
                                type="button"
                                onClick={toggleMcSpeechRecognition}
                                className={`p-2 rounded-xl transition-all cursor-pointer ${
                                  mcIsRecording
                                    ? 'text-orange-600 bg-orange-500/15 border border-orange-500/30'
                                    : 'text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] border border-transparent hover:border-[#E5DACE]'
                                }`}
                                title={mcIsRecording ? 'Stop Dictation' : 'Voice Dictation'}
                              >
                                {mcIsRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                              </button>

                              <LanguageSelector
                                value={mcLanguage}
                                customText={mcCustomLanguageText}
                                onChange={(l, custom) => {
                                  setMcLanguage(l);
                                  if (custom !== undefined) setMcCustomLanguageText(custom);
                                }}
                                dropdownPlacement="top"
                              />
                            </div>
                          </div>
                        </div>

                        {mcUrlModalType && (
                          <div className="p-3.5 rounded-xl bg-[#F0EFEC] border border-[#E5DACE] flex items-center gap-2">
                            {mcUrlModalType === 'youtube' ? (
                              <Youtube className="h-4 w-4 text-rose-500 shrink-0" />
                            ) : (
                              <LinkIcon className="h-4 w-4 text-[#7C4DEF] shrink-0" />
                            )}
                            <input
                              type="text"
                              value={mcUrlInput}
                              onChange={e => setMcUrlInput(e.target.value)}
                              placeholder={
                                mcUrlModalType === 'youtube'
                                  ? 'https://www.youtube.com/watch?v=...'
                                  : 'https://example.com/article...'
                              }
                              className="flex-1 bg-[#FFFFFF] border border-[#E5DACE] rounded-lg px-3 py-1.5 text-xs outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (mcUrlInput.trim()) {
                                  setMcAttachedFile(null);
                                  setMcPromptText(mcUrlInput.trim());
                                }
                                setMcUrlModalType(null);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#7C4DEF] text-white text-xs font-semibold cursor-pointer"
                            >
                              Attach URL
                            </button>
                            <button
                              type="button"
                              onClick={() => setMcUrlModalType(null)}
                              className="px-2 py-1.5 text-xs text-[#625F58] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <div>
                      <label className="block font-semibold uppercase text-[10px] text-[#625F58] mb-1">
                        Target Batches (Optional)
                      </label>
                      <div className="flex flex-wrap gap-2 p-3 rounded-xl border border-[#E5DACE] bg-[#FFFCF7]">
                        {(dashboardData.batches || [])
                          .filter((b: any) => b.status === 'active')
                          .map((b: any) => {
                            const checked = mcTargetBatchIds.includes(b.id);
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() =>
                                  setMcTargetBatchIds(prev =>
                                    checked ? prev.filter(id => id !== b.id) : [...prev, b.id]
                                  )
                                }
                                style={checked ? brand3DBtnSm : {}}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                                  checked
                                    ? 'text-white shadow-xs'
                                    : 'bg-white border border-[#DFD6C9] text-[#625F58] hover:border-[#7C4DEF]/50 hover:bg-white'
                                }`}
                              >
                                {checked ? '✓ ' : '+ '}
                                {b.name} ({getBatchStudentCount(b)} {getBatchStudentCount(b) === 1 ? 'student' : 'students'})
                              </button>
                            );
                          })}
                        {(dashboardData.batches || []).filter((b: any) => b.status === 'active').length === 0 && (
                          <span className="text-[11px] text-[#827F75] italic">No active batches available.</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#F0EAE1]">
                      <button
                        type="button"
                        onClick={() => setLibrarySubTab('notes_history')}
                        className="px-4 py-2.5 rounded-2xl border border-[#DFD6C9] bg-white hover:bg-[#FAF8F5] text-xs font-bold text-[#171613] cursor-pointer shadow-xs transition-all"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={mcIsGenerating}
                        style={brand3DBtn}
                        className="px-6 py-2.5 rounded-2xl disabled:opacity-50 text-white font-black text-xs uppercase tracking-wider cursor-pointer flex items-center gap-2 active:translate-y-0.5 transition-all"
                      >
                        {mcIsGenerating ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin text-white" />
                            <span>Generating Study Note with AI...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-4 w-4 opacity-90" />
                            <span>Save Note to Library</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* ============================================================== */}
              {/* MODAL 1: CREATE FOLDER MODAL                                   */}
              {/* ============================================================== */}
              {createFolderModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fade-in">
                  <div className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl animate-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <span className="p-2 rounded-xl bg-[#7C4DEF]/10 text-[#7C4DEF]">
                          <FolderPlus className="h-5 w-5" />
                        </span>
                        <h3 className="text-base font-bold text-[#171613]">Create Subject Folder</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCreateFolderModalOpen(false)}
                        className="p-1.5 rounded-lg text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <form onSubmit={handleCreateFolder} className="space-y-4 text-xs">
                      <div>
                        <label className="block font-semibold uppercase text-[10px] text-[#625F58] mb-1">
                          Folder Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={folderName}
                          onChange={e => setFolderName(e.target.value)}
                          placeholder="e.g. Thermodynamics, Organic Chemistry, Calculus"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none font-medium focus:border-[#7C4DEF]"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold uppercase text-[10px] text-[#625F58] mb-1">
                          Subject / Course (Optional)
                        </label>
                        <input
                          type="text"
                          value={folderSubject}
                          onChange={e => setFolderSubject(e.target.value)}
                          placeholder="e.g. Physics, Class 12, JEE Prep"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none font-medium focus:border-[#7C4DEF]"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold uppercase text-[10px] text-[#625F58] mb-1.5">
                          Folder Color Tag
                        </label>
                        <div className="flex items-center gap-2 flex-wrap">
                          {FOLDER_COLORS.map(c => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setFolderColorInput(c)}
                              className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer flex items-center justify-center ${
                                folderColorInput === c ? 'scale-110 border-[#171613]' : 'border-transparent hover:scale-105'
                              }`}
                              style={{ backgroundColor: c }}
                            >
                              {folderColorInput === c && <Check className="h-3.5 w-3.5 text-white" />}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5DACE]">
                        <button
                          type="button"
                          onClick={() => setCreateFolderModalOpen(false)}
                          className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-5 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-bold cursor-pointer shadow-xs"
                        >
                          Create Folder
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* ============================================================== */}
              {/* MODAL 2: RENAME FOLDER MODAL                                   */}
              {/* ============================================================== */}
              {renamingFolder && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fade-in">
                  <div className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl animate-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <span className="p-2 rounded-xl bg-[#7C4DEF]/10 text-[#7C4DEF]">
                          <Edit3 className="h-5 w-5" />
                        </span>
                        <h3 className="text-base font-bold text-[#171613]">Rename Folder</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRenamingFolder(null)}
                        className="p-1.5 rounded-lg text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <form onSubmit={handleRenameFolder} className="space-y-4 text-xs">
                      <div>
                        <label className="block font-semibold uppercase text-[10px] text-[#625F58] mb-1">
                          Folder Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={renameFolderName}
                          onChange={e => setRenameFolderName(e.target.value)}
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none font-medium focus:border-[#7C4DEF]"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold uppercase text-[10px] text-[#625F58] mb-1">
                          Subject / Course
                        </label>
                        <input
                          type="text"
                          value={renameFolderSubject}
                          onChange={e => setRenameFolderSubject(e.target.value)}
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none font-medium focus:border-[#7C4DEF]"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold uppercase text-[10px] text-[#625F58] mb-1.5">
                          Folder Color Tag
                        </label>
                        <div className="flex items-center gap-2 flex-wrap">
                          {FOLDER_COLORS.map(c => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setRenameFolderColor(c)}
                              className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer flex items-center justify-center ${
                                renameFolderColor === c ? 'scale-110 border-[#171613]' : 'border-transparent hover:scale-105'
                              }`}
                              style={{ backgroundColor: c }}
                            >
                              {renameFolderColor === c && <Check className="h-3.5 w-3.5 text-white" />}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5DACE]">
                        <button
                          type="button"
                          onClick={() => setRenamingFolder(null)}
                          className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-5 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-bold cursor-pointer shadow-xs"
                        >
                          Save Changes
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* ============================================================== */}
              {/* MODAL 3: DELETE FOLDER CONFIRMATION (With Unfile Reassurance)   */}
              {/* ============================================================== */}
              {deletingFolder && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fade-in">
                  <div className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
                    <div className="flex items-center gap-3 text-[#B42318]">
                      <div className="p-3 rounded-2xl bg-[#FBE8E6]">
                        <AlertCircle className="h-6 w-6" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-[#171613]">Delete Folder</h3>
                        <p className="text-xs text-[#625F58]">"{deletingFolder.name}"</p>
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-[#FFF9F2] border border-[#F6E1C3] text-xs text-[#8A501F] space-y-1.5 leading-relaxed">
                      <p className="font-bold flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span>Zero Study Notes Will Be Deleted</span>
                      </p>
                      <p>
                        All study notes in this folder will safely remain in your Institute Library and be moved to <strong>Unfiled Study Notes</strong>.
                      </p>
                    </div>

                    <div className="flex items-center justify-end gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => setDeletingFolder(null)}
                        className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer"
                      >
                        Keep Folder
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteFolder}
                        className="px-5 py-2 rounded-xl bg-[#B42318] hover:bg-[#911C13] text-white text-xs font-bold cursor-pointer shadow-xs"
                      >
                        Yes, Delete Folder
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================== */}
              {/* MODAL 4: MOVE / ASSIGN TO FOLDER MODAL                         */}
              {/* ============================================================== */}
              {movingNoteItem && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fade-in">
                  <div className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <span className="p-2 rounded-xl bg-[#7C4DEF]/10 text-[#7C4DEF]">
                          <FolderOutput className="h-5 w-5" />
                        </span>
                        <div>
                          <h3 className="text-base font-bold text-[#171613]">Move Study Note</h3>
                          <p className="text-xs text-[#625F58] truncate max-w-xs">{movingNoteItem.title}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setMovingNoteItem(null)}
                        className="p-1.5 rounded-lg text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {/* Unfiled option */}
                      <label
                        className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                          targetFolderForMove === 'unfiled'
                            ? 'border-[#7C4DEF] bg-[#E9DFFF]/30 font-bold'
                            : 'border-[#E5DACE] hover:bg-[#F0EFEC]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Inbox className="h-4 w-4 text-[#625F58]" />
                          <span className="text-xs">Unfiled Notes (No folder)</span>
                        </div>
                        <input
                          type="radio"
                          name="targetFolder"
                          checked={targetFolderForMove === 'unfiled'}
                          onChange={() => setTargetFolderForMove('unfiled')}
                          className="accent-[#7C4DEF]"
                        />
                      </label>

                      {/* Folder options */}
                      {activeFolders.map((f: any) => (
                        <label
                          key={f.id}
                          className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                            targetFolderForMove === f.id
                              ? 'border-[#7C4DEF] bg-[#E9DFFF]/30 font-bold'
                              : 'border-[#E5DACE] hover:bg-[#F0EFEC]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: f.color || themePrimary }}
                            />
                            <div>
                              <p className="text-xs text-[#171613]">{f.name}</p>
                              <p className="text-[10px] text-[#625F58]">{f.subject || 'General'}</p>
                            </div>
                          </div>
                          <input
                            type="radio"
                            name="targetFolder"
                            checked={targetFolderForMove === f.id}
                            onChange={() => setTargetFolderForMove(f.id)}
                            className="accent-[#7C4DEF]"
                          />
                        </label>
                      ))}
                    </div>

                    <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5DACE]">
                      <button
                        type="button"
                        onClick={() => setMovingNoteItem(null)}
                        className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveNote(movingNoteItem.id, targetFolderForMove)}
                        className="px-5 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-bold cursor-pointer shadow-xs"
                      >
                        Confirm Move
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================== */}
              {/* MODAL 6: NOTE PREVIEW & READER MODAL                           */}
              {/* ============================================================== */}
              {previewNoteModalItem && (() => {
                const item = previewNoteModalItem;
                const payload = item.contentPayload || {};
                const notesText = payload.notesText || (typeof payload === 'string' ? payload : '');
                const handwrittenText = payload.handwrittenText || '';
                const transcriptText = payload.transcriptText || '';
                const questions = Array.isArray(payload.questions) ? payload.questions : [];
                const cards = Array.isArray(payload.cards) ? payload.cards : [];
                const folder = getFolderById(item.folderId);

                return (
                  <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-xs animate-fade-in">
                    <div className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
                      {/* Reader Header */}
                      <div className="p-5 sm:p-6 border-b border-[#E5DACE] dark:border-[#2E2E2E] bg-[#FFFCF7] dark:bg-[#1A1A1A] flex items-start justify-between gap-4">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md border bg-[#E9DFFF] text-[#7C4DEF] border-[#7C4DEF]/30 uppercase">
                              {item.contentType} • v{item.version}
                            </span>
                            {folder ? (
                              <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-md border flex items-center gap-1"
                                style={{
                                  backgroundColor: `${folder.color || '#7C4DEF'}15`,
                                  color: folder.color || '#7C4DEF',
                                  borderColor: `${folder.color || '#7C4DEF'}30`
                                }}
                              >
                                <FolderIcon className="h-3 w-3 fill-current" />
                                <span>{folder.name}</span>
                              </span>
                            ) : (
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded-md border bg-[#F0EFEC] text-[#827F75] border-[#E5DACE]">
                                Unorganized
                              </span>
                            )}
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95]">
                              AI Generation: {item.aiGenerationCount}x
                            </span>
                          </div>
                          <h2 className="text-lg sm:text-xl font-bold text-[#171613] leading-snug">
                            {item.title}
                          </h2>
                          <div className="flex items-center gap-3 text-xs text-[#625F58]">
                            <span>By {item.createdByName || 'Teacher'}</span>
                            <span>•</span>
                            <span>{formatLibraryDate(item.createdAt)}</span>
                            {item.subject && (
                              <>
                                <span>•</span>
                                <span>{item.subject}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setPreviewNoteModalItem(null)}
                          className="p-2 rounded-xl text-[#625F58] hover:text-[#171613] hover:bg-[#F0EFEC] cursor-pointer shrink-0"
                          title="Close reader"
                        >
                          <X className="h-5 w-5" />
                        </button>
                      </div>

                      {/* Reader Body */}
                      <div className="p-6 sm:p-8 overflow-y-auto space-y-6 flex-1 text-xs text-[#171613] leading-relaxed">
                        {notesText && (
                          <div className="space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-[#625F58]">
                              Study Notes Content
                            </h4>
                            <div className="p-5 rounded-2xl bg-[#FFFCF7] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] whitespace-pre-wrap font-sans text-xs sm:text-sm leading-relaxed max-h-96 overflow-y-auto text-[#171613] dark:text-zinc-200">
                              {notesText}
                            </div>
                          </div>
                        )}

                        {handwrittenText && (
                          <div className="space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-[#625F58]">
                              Handwritten Notes Content
                            </h4>
                            <div className="p-5 rounded-2xl bg-[#FFFBF0] border border-[#F6E1C3] whitespace-pre-wrap font-mono text-xs max-h-80 overflow-y-auto text-[#784618]">
                              {handwrittenText}
                            </div>
                          </div>
                        )}

                        {transcriptText && (
                          <div className="space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-[#625F58]">
                              Video / Audio Transcript
                            </h4>
                            <div className="p-4 rounded-2xl bg-[#F0EFEC] border border-[#E5DACE] whitespace-pre-wrap font-mono text-[11px] max-h-60 overflow-y-auto text-[#625F58]">
                              {transcriptText}
                            </div>
                          </div>
                        )}

                        {questions.length > 0 && (
                          <div className="space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-[#625F58]">
                              Quiz Questions ({questions.length})
                            </h4>
                            <div className="space-y-3">
                              {questions.map((q: any, idx: number) => (
                                <div key={q.id || idx} className="p-4 rounded-xl bg-[#FFFCF7] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] space-y-2">
                                  <p className="font-bold text-xs">{idx + 1}. {q.question}</p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-3">
                                    {(q.options || []).map((opt: string, optIdx: number) => (
                                      <div
                                        key={optIdx}
                                        className={`px-3 py-1.5 rounded-lg text-[11px] border ${
                                          optIdx === q.correctAnswer
                                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-bold'
                                            : 'bg-[#FFFFFF] border-[#E5DACE] text-[#625F58]'
                                        }`}
                                      >
                                        {String.fromCharCode(65 + optIdx)}. {opt}
                                      </div>
                                    ))}
                                  </div>
                                  {q.explanation && (
                                    <p className="text-[11px] text-[#625F58] bg-[#F0EFEC] p-2.5 rounded-lg">
                                      <strong>Explanation:</strong> {q.explanation}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {cards.length > 0 && (
                          <div className="space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-[#625F58]">
                              Flashcards ({cards.length})
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {cards.map((c: any, idx: number) => (
                                <div key={c.id || idx} className="p-3.5 rounded-xl bg-[#FFFCF7] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] space-y-2">
                                  <div>
                                    <span className="text-[10px] font-bold text-[#7C4DEF] uppercase">Front</span>
                                    <p className="font-semibold text-xs">{c.front}</p>
                                  </div>
                                  <div className="pt-2 border-t border-[#E5DACE]">
                                    <span className="text-[10px] font-bold text-emerald-600 uppercase">Back</span>
                                    <p className="text-xs text-[#625F58]">{c.back}</p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {item.contentType === 'mindmap' && (
                          <div className="space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-[#625F58]">
                              Hierarchical Concept Mind Map Preview
                            </h4>
                            <div className="min-h-[480px] rounded-2xl border border-[#E5DACE] overflow-hidden bg-white">
                              <MindMapViewer
                                mindMapJson={
                                  typeof payload.mindMapData === 'string'
                                    ? payload.mindMapData
                                    : JSON.stringify(payload.mindMapData || payload || {})
                                }
                                title={item.title}
                                defaultViewMode="expandable-tree"
                              />
                            </div>
                          </div>
                        )}

                        {item.contentType === 'learning_path' && (
                          <div className="space-y-4">
                            <div className="p-4 rounded-xl bg-[#F8F5FF] border border-[#7C4DEF]/20 space-y-1">
                              <span className="text-[10px] font-mono font-bold uppercase text-[#7C4DEF]">
                                Academic Learning Path Course Preview
                              </span>
                              <h3 className="text-sm font-bold text-[#171613]">
                                {payload.title || item.title}
                              </h3>
                              {payload.description && (
                                <p className="text-xs text-[#625F58]">{payload.description}</p>
                              )}
                            </div>
                            {(() => {
                              let lessons: any[] = [];
                              if (Array.isArray(payload.lessons) && payload.lessons.length > 0) {
                                lessons = payload.lessons;
                              } else if (Array.isArray(payload.modules) && payload.modules.length > 0) {
                                payload.modules.forEach((mod: any, mIdx: number) => {
                                  const modLessons = Array.isArray(mod.lessons) ? mod.lessons : [];
                                  if (modLessons.length > 0) {
                                    modLessons.forEach((l: any, lIdx: number) => {
                                      lessons.push({
                                        ...l,
                                        moduleTitle: mod.title || `Module ${mIdx + 1}`
                                      });
                                    });
                                  } else {
                                    lessons.push(mod);
                                  }
                                });
                              }
                              return (
                                <div className="space-y-3">
                                  {lessons.map((les: any, idx: number) => (
                                    <div key={idx} className="p-4 rounded-xl bg-[#FFFCF7] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] space-y-2">
                                      <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-bold text-[#7C4DEF] uppercase">
                                          {les.moduleTitle ? `${les.moduleTitle} • ` : ''}Lesson {idx + 1}
                                        </span>
                                      </div>
                                      <h5 className="font-bold text-xs text-[#171613]">{les.title}</h5>
                                      {les.subtitle && <p className="text-xs text-[#625F58]">{les.subtitle}</p>}
                                      {les.concept && (
                                        <p className="text-xs text-[#625F58] bg-white p-2.5 rounded-lg border border-[#E5DACE]">
                                          <strong>Concept:</strong> {typeof les.concept === 'object' ? (les.concept.definition || les.concept.title) : les.concept}
                                        </p>
                                      )}
                                      {les.explanation && (
                                        <p className="text-xs text-[#171613] whitespace-pre-line leading-relaxed">
                                          {les.explanation}
                                        </p>
                                      )}
                                      {les.example && (
                                        <div className="p-2.5 rounded-lg bg-[#FFFBF0] border border-[#F6E1C3] text-xs text-[#784618]">
                                          <strong>Example:</strong> {les.example}
                                        </div>
                                      )}
                                      {les.quickCheck && (
                                        <div className="p-2.5 rounded-lg bg-[#FAF8F5] border border-[#E5DACE] text-xs text-[#625F58]">
                                          <strong>Quick Check:</strong> {les.quickCheck.question}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>
                        )}

                        {!notesText && !handwrittenText && !transcriptText && questions.length === 0 && cards.length === 0 && item.contentType !== 'mindmap' && item.contentType !== 'learning_path' && (
                          <pre className="p-4 rounded-xl bg-[#F0EFEC] overflow-x-auto text-[11px]">
                            {JSON.stringify(payload, null, 2)}
                          </pre>
                        )}
                      </div>

                      {/* Reader Footer Actions */}
                      <div className="p-4 sm:p-5 border-t border-[#E5DACE] dark:border-[#2E2E2E] bg-[#FFFCF7] dark:bg-[#1A1A1A] flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setMovingNoteItem(item);
                              setTargetFolderForMove(item.folderId || 'unfiled');
                            }}
                            className="px-3.5 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer flex items-center gap-1.5"
                          >
                            <FolderIcon className="h-3.5 w-3.5 text-[#7C4DEF]" />
                            <span>{folder ? 'Change Folder' : 'Move to Folder'}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              handleOpenWorkspaceNote(item);
                              setPreviewNoteModalItem(null);
                            }}
                            className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer flex items-center gap-1.5"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-[#7C4DEF]" />
                            <span>Open in Workspace</span>
                          </button>

                          {(() => {
                            const noteAsgs = (dashboardData.assignments || []).filter(
                              (a: any) => a.masterContentId === item.id || a.id === item.id
                            );
                            return noteAsgs.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setUnassigningNoteItem(item);
                                  setPreviewNoteModalItem(null);
                                }}
                                className="px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold cursor-pointer flex items-center gap-1.5 transition-colors"
                              >
                                <XCircle className="h-3.5 w-3.5 text-amber-600" />
                                <span>Unassign ({noteAsgs.length})</span>
                              </button>
                            ) : null;
                          })()}

                          <button
                            type="button"
                            onClick={() => {
                              setAsgMasterId(item.id);
                              setActiveTab('assignments');
                              setPreviewNoteModalItem(null);
                            }}
                            className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-semibold cursor-pointer flex items-center gap-1.5"
                          >
                            <span>Assign to Batches</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setDeletingNoteModalItem(item);
                              setPreviewNoteModalItem(null);
                            }}
                            className="p-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer transition-colors"
                            title="Delete note"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setPreviewNoteModalItem(null)}
                            className="px-4 py-2 rounded-xl bg-[#F0EFEC] hover:bg-[#E5DACE] text-xs font-semibold text-[#171613] cursor-pointer"
                          >
                            Close
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          );
        })()}

        {/* TAB 6: ASSIGNMENTS (3D ELEGANT MODERN WITH DYNAMIC BRANDING) */}
    </>
  );
}

import React from 'react';
import {
  Layers,
  Trash2,
  XCircle,
  KeyRound
} from 'lucide-react';
import { type InstitutePortalContext } from './portalTypes';


export default function InstituteRootModals({ ctx }: { ctx: InstitutePortalContext }) {
  const {
    user,
    setErrorMsg,
    dashboardData,
    assignTeacherModal,
    setAssignTeacherModal,
    assignTeacherLoading,
    deletingNoteModalItem,
    setDeletingNoteModalItem,
    unassigningAssignment,
    setUnassigningAssignment,
    unassigningNoteItem,
    setUnassigningNoteItem,
    defaultStudentPass,
    defaultTeacherPass,
    resetPasswordModal,
    setResetPasswordModal,
    customResetPasswordInput,
    setCustomResetPasswordInput,
    resettingPasswordLoading,
    handleSaveTeacherAssignments,
    handleDeleteNote,
    handleUnassignAssignment,
    handleUnassignAllForNote,
    handleExecutePasswordReset
  } = ctx;

  return (
    <>
      {/* Individual Student / Teacher Password Reset Modal */}
      {resetPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5DACE] dark:border-[#2E2E2E]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#7C4DEF]/10 dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF] flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#171613] dark:text-white">
                    Reset {resetPasswordModal.role === 'teacher' ? 'Faculty' : 'Student'} Password
                  </h3>
                  <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                    {resetPasswordModal.name} {resetPasswordModal.loginId ? `(${resetPasswordModal.loginId})` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResetPasswordModal(null);
                  setCustomResetPasswordInput('');
                }}
                className="text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
              Generate a fresh temporary password or enter a custom password. The user will be required to change it on next login, and all existing sessions will be revoked.
            </p>

            <div className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#33312B] space-y-2">
              <span className="text-[10px] font-bold uppercase text-[#7C4DEF] dark:text-[#C3B1FF] tracking-wide">
                Option 1: Quick Temporary Password Reset
              </span>
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs font-bold text-[#171613] dark:text-white">
                  {(resetPasswordModal.role === 'teacher' ? defaultTeacherPass : defaultStudentPass) || 'Auto-generate secure random'}
                </span>
                <button
                  type="button"
                  disabled={resettingPasswordLoading}
                  onClick={() =>
                    handleExecutePasswordReset(
                      (resetPasswordModal.role === 'teacher' ? defaultTeacherPass : defaultStudentPass) || undefined
                    )
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors shadow-2xs"
                >
                  {resettingPasswordLoading ? 'Resetting...' : 'Reset Temporary Password'}
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#33312B] space-y-2.5">
              <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95] tracking-wide">
                Option 2: Custom Password
              </span>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={customResetPasswordInput}
                  onChange={e => setCustomResetPasswordInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (customResetPasswordInput.trim().length < 6) {
                        setErrorMsg('Custom password must be at least 6 characters long.');
                        return;
                      }
                      handleExecutePasswordReset(customResetPasswordInput.trim());
                    }
                  }}
                  placeholder="Enter new password (min 6 chars)"
                  className="flex-1 rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-white dark:bg-[#1E1E1E] text-[#171613] dark:text-white px-3 py-2 outline-none font-mono text-xs"
                />
                <button
                  type="button"
                  disabled={resettingPasswordLoading}
                  onClick={() => {
                    if (customResetPasswordInput.trim().length < 6) {
                      setErrorMsg('Custom password must be at least 6 characters long.');
                      return;
                    }
                    handleExecutePasswordReset(customResetPasswordInput.trim());
                  }}
                  className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors shadow-2xs shrink-0 flex items-center justify-center gap-1.5"
                >
                  {resettingPasswordLoading ? 'Applying...' : 'Apply Changes'}
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  setResetPasswordModal(null);
                  setCustomResetPasswordInput('');
                }}
                className="px-4 py-2 rounded-xl bg-[#F0EFEC] dark:bg-[#2C2C2C] hover:bg-[#E5DACE] dark:hover:bg-[#383838] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign Batches & Subject Folders Modal */}
      {assignTeacherModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5DACE] dark:border-[#2E2E2E]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#7C4DEF]/10 dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF] flex items-center justify-center">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#171613] dark:text-white">
                    Assign Batches & Subject Folders
                  </h3>
                  <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                    {assignTeacherModal.name} {assignTeacherModal.loginId ? `(${assignTeacherModal.loginId})` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAssignTeacherModal(null)}
                className="text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
              Configure which academic batches and subject folders this teacher is authorized to access. Notes created by this teacher will strictly save into their assigned folders, and tests can only be scheduled for their assigned batches.
            </p>

            {/* Batch Selection */}
            <div className="space-y-2 p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#33312B]">
              <span className="text-[10px] font-bold uppercase text-[#7C4DEF] dark:text-[#C3B1FF] tracking-wide block">
                Authorized Batches ({assignTeacherModal.batchIds.length} Selected)
              </span>
              {(dashboardData.batches || []).length === 0 ? (
                <p className="text-[11px] text-[#A8A499] italic">No batches created in institute yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(dashboardData.batches || []).map((b: any) => {
                    const isSelected = assignTeacherModal.batchIds.includes(b.id);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          const nextBatches = isSelected
                            ? assignTeacherModal.batchIds.filter(id => id !== b.id)
                            : [...assignTeacherModal.batchIds, b.id];
                          setAssignTeacherModal({ ...assignTeacherModal, batchIds: nextBatches });
                        }}
                        className={`p-2.5 rounded-xl border text-left text-xs font-semibold cursor-pointer transition-all flex items-center justify-between ${
                          isSelected
                            ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF]'
                            : 'bg-white dark:bg-[#1E1E1E] border-[#E5DACE] dark:border-[#3B372F] text-[#625F58] dark:text-[#A19D95]'
                        }`}
                      >
                        <span className="truncate">{b.name}</span>
                        <span className="text-xs font-bold">{isSelected ? '✓' : '+'}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Folder Selection */}
            <div className="space-y-2 p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#33312B]">
              <span className="text-[10px] font-bold uppercase text-[#065F46] dark:text-emerald-300 tracking-wide block">
                Authorized Subject Folders ({assignTeacherModal.folderIds.length} Selected)
              </span>
              {(dashboardData.folders || []).length === 0 ? (
                <p className="text-[11px] text-[#A8A499] italic">No folders created in institute yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(dashboardData.folders || []).map((f: any) => {
                    const isSelected = assignTeacherModal.folderIds.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          const nextFolders = isSelected
                            ? assignTeacherModal.folderIds.filter(id => id !== f.id)
                            : [...assignTeacherModal.folderIds, f.id];
                          setAssignTeacherModal({ ...assignTeacherModal, folderIds: nextFolders });
                        }}
                        className={`p-2.5 rounded-xl border text-left text-xs font-semibold cursor-pointer transition-all flex items-center justify-between ${
                          isSelected
                            ? 'bg-[#DCEDE2] dark:bg-emerald-950/40 border-emerald-500 text-[#065F46] dark:text-emerald-300'
                            : 'bg-white dark:bg-[#1E1E1E] border-[#E5DACE] dark:border-[#3B372F] text-[#625F58] dark:text-[#A19D95]'
                        }`}
                      >
                        <div className="truncate">
                          <p className="truncate font-bold">{f.name}</p>
                          <p className="text-[10px] font-normal opacity-75">{f.subject || 'General'}</p>
                        </div>
                        <span className="text-xs font-bold shrink-0 ml-2">{isSelected ? '✓' : '+'}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAssignTeacherModal(null)}
                className="px-4 py-2 rounded-xl bg-[#F0EFEC] dark:bg-[#2C2C2C] hover:bg-[#E5DACE] dark:hover:bg-[#383838] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={assignTeacherLoading}
                onClick={handleSaveTeacherAssignments}
                className="px-5 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors shadow-2xs"
              >
                {assignTeacherLoading ? 'Saving...' : 'Save Assignments'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* ROOT LEVEL MODAL 5: DELETE NOTE CONFIRMATION                   */}
      {/* ============================================================== */}
      {deletingNoteModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fade-in">
          <div className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 text-[#B42318]">
              <div className="p-3 rounded-2xl bg-[#FBE8E6]">
                <Trash2 className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#171613] dark:text-white">Delete Study Note</h3>
                <p className="text-xs text-[#625F58] truncate max-w-xs">{deletingNoteModalItem.title}</p>
              </div>
            </div>

            <p className="text-xs text-[#625F58] dark:text-[#A19D95] leading-relaxed">
              Are you sure you want to remove this study note from the Institute Library? This will also unassign it from all student batches immediately.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeletingNoteModalItem(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteNote(deletingNoteModalItem.id)}
                className="px-5 py-2 rounded-xl bg-[#B42318] hover:bg-[#911C13] text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                Delete Note
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* ROOT LEVEL MODAL 5B: UNASSIGN ASSIGNMENT CONFIRMATION          */}
      {/* ============================================================== */}
      {unassigningAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fade-in">
          <div className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 text-amber-700">
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                <XCircle className="h-6 w-6 text-amber-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#171613] dark:text-white">Unassign Study Note</h3>
                <p className="text-xs text-[#625F58] truncate max-w-xs">{unassigningAssignment.title}</p>
              </div>
            </div>

            <p className="text-xs text-[#625F58] dark:text-[#A19D95] leading-relaxed">
              Are you sure you want to unassign this study note from its assigned batch(es)? Students enrolled in these batches will no longer see this material in their student portal. You can re-assign it at any time.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setUnassigningAssignment(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleUnassignAssignment(unassigningAssignment.id)}
                className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                Confirm Unassign
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* ROOT LEVEL MODAL 5C: UNASSIGN NOTE FROM ALL BATCHES CONFIRMATION */}
      {/* ============================================================== */}
      {unassigningNoteItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fade-in">
          <div className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 text-amber-700">
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                <XCircle className="h-6 w-6 text-amber-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#171613] dark:text-white">Unassign from All Batches</h3>
                <p className="text-xs text-[#625F58] truncate max-w-xs">{unassigningNoteItem.title}</p>
              </div>
            </div>

            <p className="text-xs text-[#625F58] dark:text-[#A19D95] leading-relaxed">
              Are you sure you want to unassign <strong className="text-[#171613]">{unassigningNoteItem.title}</strong> from all student batches? Students will no longer see or access this study note in their portal.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setUnassigningNoteItem(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFFFF] dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleUnassignAllForNote(unassigningNoteItem.id)}
                className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                Confirm Unassign All
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  );
}

import React, { useEffect, useState } from 'react';
import {
  X,
  UserCheck,
  Layers,
  FolderKanban,
  FileText,
  ClipboardList,
  Save,
  RefreshCw,
  CheckCircle2,
  Phone,
  Send
} from 'lucide-react';

interface TeacherCrmDrawerProps {
  instituteId: string;
  teacherMemberId: string;
  allBatches: any[];
  allFolders: any[];
  themePrimary?: string;
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  onClose: () => void;
  onSaved?: () => void;
}

function formatDurationMinutes(mins: number): string {
  const m = Math.max(0, Math.round(Number(mins || 0)));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

export default function TeacherCrmDrawer({
  instituteId,
  teacherMemberId,
  allBatches,
  allFolders,
  themePrimary = '#7C4DEF',
  apiFetch,
  onClose,
  onSaved
}: TeacherCrmDrawerProps) {
  const [subTab, setSubTab] = useState<'profile' | 'folders' | 'notes' | 'tests'>('profile');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [savedMsg, setSavedMsg] = useState<string>('');
  const [dossier, setDossier] = useState<any | null>(null);

  // Editable fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [crmNotes, setCrmNotes] = useState('');
  const [batchIds, setBatchIds] = useState<string[]>([]);
  const [folderIds, setFolderIds] = useState<string[]>([]);

  const loadDossier = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await apiFetch(`/api/institute/${instituteId}/crm/teachers/${teacherMemberId}`);
      if (data?.success && data.teacher) {
        setDossier(data);
        setName(data.teacher.name || '');
        setEmail(data.teacher.email || '');
        setPhone(data.teacher.phone || '');
        setSpecialization(data.teacher.specialization || '');
        setCrmNotes(data.teacher.crmNotes || '');
        setBatchIds(Array.isArray(data.teacher.batchIds) ? data.teacher.batchIds : []);
        setFolderIds(Array.isArray(data.teacher.folderIds) ? data.teacher.folderIds : []);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load teacher CRM profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDossier();
  }, [instituteId, teacherMemberId]);

  const handleSaveTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    setSavedMsg('');
    try {
      await apiFetch(`/api/institute/${instituteId}/crm/members/${teacherMemberId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          email,
          phone,
          specialization,
          crmNotes,
          batchIds,
          folderIds
        })
      });
      setSavedMsg('Teacher CRM metadata & assignments saved.');
      await loadDossier();
      if (onSaved) onSaved();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save teacher profile.');
    } finally {
      setSaving(false);
    }
  };

  const teacher = dossier?.teacher;
  const metrics = dossier?.metrics || {};

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs animate-fade-in">
      <div className="w-full max-w-3xl bg-[#FCF8F5] dark:bg-[#141414] text-[#171613] dark:text-[#F3F1EC] h-full shadow-2xl border-l border-[#E5DACE] dark:border-[#2E2E2E] flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#F7F2E9] dark:bg-[#1C1C1C] border-b border-[#E5DACE] dark:border-[#2E2E2E] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-2xl text-white font-bold flex items-center justify-center shrink-0 shadow-xs text-sm"
              style={{ backgroundColor: themePrimary }}
            >
              {(teacher?.name || 'T')[0].toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold truncate">
                  {teacher?.name || 'Teacher CRM Profile'}
                </h2>
                {teacher?.loginId && (
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#E9DFFF] dark:bg-[#7C4DEF]/25 text-[#7C4DEF] dark:text-[#C3B1FF]">
                    {teacher.loginId}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] truncate">
                Faculty 360° CRM • Metadata, Assigned Batches, Folders, Notes &amp; Tests Created
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Teacher CRM Drawer"
            className="p-2 rounded-xl bg-white dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] text-[#625F58] hover:text-[#171613] dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="px-4 sm:px-6 py-2.5 bg-white dark:bg-[#1A1A1A] border-b border-[#E5DACE] dark:border-[#2E2E2E] flex items-center gap-1.5 overflow-x-auto shrink-0">
          {[
            { id: 'profile', label: 'Metadata & Batches', icon: UserCheck },
            { id: 'folders', label: `Folders (${(dossier?.foldersCreated?.length || 0) + (dossier?.foldersAssigned?.length || 0)})`, icon: FolderKanban },
            { id: 'notes', label: `Notes (${dossier?.notesCreated?.length || 0} / ${dossier?.notesAssigned?.length || 0})`, icon: FileText },
            { id: 'tests', label: `Tests Created (${dossier?.testsCreated?.length || 0})`, icon: ClipboardList }
          ].map(tab => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors border ${
                  active
                    ? 'text-white border-transparent shadow-xs'
                    : 'bg-[#FCF8F5] dark:bg-[#242424] border-[#E5DACE] dark:border-[#343434] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
                }`}
                style={active ? { backgroundColor: themePrimary } : undefined}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-xs text-[#625F58]">
              <RefreshCw className="w-6 h-6 animate-spin text-[#7C4DEF]" />
              <span>Loading teacher 360° CRM dossier...</span>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="p-3 rounded-xl bg-[#FBE8E6] text-[#B42318] text-xs font-medium">
                  {errorMsg}
                </div>
              )}
              {savedMsg && (
                <div className="p-3 rounded-xl bg-[#DCEDE2] text-[#065F46] text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{savedMsg}</span>
                </div>
              )}

              {/* Top KPI Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="p-3 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                  <span className="text-[10px] font-bold uppercase text-[#625F58]">Batches</span>
                  <p className="text-lg font-black mt-0.5">{metrics.batchesCount ?? 0}</p>
                </div>
                <div className="p-3 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                  <span className="text-[10px] font-bold uppercase text-[#625F58]">Folders</span>
                  <p className="text-lg font-black text-[#7C4DEF] mt-0.5">
                    {metrics.foldersAssignedCount ?? 0}
                    <span className="text-[10px] font-normal text-[#625F58]"> (+{metrics.foldersCreatedCount ?? 0} own)</span>
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                  <span className="text-[10px] font-bold uppercase text-[#625F58]">Notes Created</span>
                  <p className="text-lg font-black mt-0.5">{metrics.notesCreatedCount ?? 0}</p>
                </div>
                <div className="p-3 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                  <span className="text-[10px] font-bold uppercase text-[#625F58]">Notes Assigned</span>
                  <p className="text-lg font-black text-emerald-600 mt-0.5">{metrics.notesAssignedCount ?? 0}</p>
                </div>
                <div className="p-3 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] col-span-2 sm:col-span-1">
                  <span className="text-[10px] font-bold uppercase text-[#625F58]">Tests Created</span>
                  <p className="text-lg font-black text-indigo-600 mt-0.5">{metrics.testsCreatedCount ?? 0}</p>
                </div>
              </div>

              {/* TAB 1: METADATA & BATCHES */}
              {subTab === 'profile' && (
                <div className="space-y-4">
                  <form
                    onSubmit={handleSaveTeacher}
                    className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DACE]/70 dark:border-[#2E2E2E] pb-2.5">
                      <h3 className="text-sm font-bold">Teacher Metadata &amp; Assignments</h3>
                      <span className="text-[11px] text-[#625F58]">
                        Avg Use: <strong>{formatDurationMinutes(teacher?.avgDailyPortalMinutes || 0)}/day</strong> •{' '}
                        Last Login:{' '}
                        <strong>
                          {teacher?.lastLoginAt
                            ? new Date(teacher.lastLoginAt).toLocaleDateString([], { day: 'numeric', month: 'short' })
                            : 'Never'}
                        </strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Faculty Name *</label>
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={e => setName(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Email *</label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={e => setEmail(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Phone Number</label>
                        <div className="relative">
                          <Phone className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#A19D95]" />
                          <input
                            type="tel"
                            value={phone}
                            onChange={e => setPhone(e.target.value)}
                            placeholder="+91 98765 43210"
                            className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Subject Specialization</label>
                        <input
                          type="text"
                          value={specialization}
                          onChange={e => setSpecialization(e.target.value)}
                          placeholder="e.g. Organic Chemistry / Physics"
                          className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[10px] font-bold uppercase text-[#625F58]">Assigned Batches</label>
                      <div className="flex flex-wrap gap-2">
                        {allBatches
                          .filter((b: any) => b.status !== 'archived')
                          .map((b: any) => {
                            const sel = batchIds.includes(b.id);
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() =>
                                  setBatchIds(sel ? batchIds.filter(id => id !== b.id) : [...batchIds, b.id])
                                }
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                                  sel
                                    ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF]'
                                    : 'bg-[#FCF8F5] dark:bg-[#252525] border-[#E5DACE] dark:border-[#383838] text-[#625F58]'
                                }`}
                              >
                                {sel ? '✓ ' : '+ '}
                                {b.name}
                              </button>
                            );
                          })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[10px] font-bold uppercase text-[#625F58]">Authorized Subject Folders</label>
                      <div className="flex flex-wrap gap-2">
                        {allFolders
                          .filter((f: any) => f.status !== 'archived')
                          .map((f: any) => {
                            const sel = folderIds.includes(f.id);
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() =>
                                  setFolderIds(sel ? folderIds.filter(id => id !== f.id) : [...folderIds, f.id])
                                }
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                                  sel
                                    ? 'bg-[#DCEDE2] dark:bg-emerald-950/40 border-emerald-500 text-[#065F46] dark:text-emerald-300'
                                    : 'bg-[#FCF8F5] dark:bg-[#252525] border-[#E5DACE] dark:border-[#383838] text-[#625F58]'
                                }`}
                              >
                                {sel ? '✓ ' : '+ '}
                                {f.name}
                              </button>
                            );
                          })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Admin CRM Notes</label>
                      <textarea
                        rows={2}
                        value={crmNotes}
                        onChange={e => setCrmNotes(e.target.value)}
                        placeholder="Faculty schedule preferences, performance notes..."
                        className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-5 py-2.5 rounded-xl text-white font-bold text-xs flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
                        style={{ backgroundColor: themePrimary }}
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{saving ? 'Saving...' : 'Save Teacher CRM'}</span>
                      </button>
                    </div>
                  </form>

                  {/* Assigned Batches Overview */}
                  <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-2.5 text-xs">
                    <h4 className="font-bold flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-[#7C4DEF]" />
                      <span>Assigned Batch Roster Summary ({(dossier?.batches || []).length})</span>
                    </h4>
                    {(dossier?.batches || []).length === 0 ? (
                      <p className="text-[#625F58]">No batches currently assigned.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {dossier.batches.map((b: any) => (
                          <div
                            key={b.id}
                            className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] flex items-center justify-between"
                          >
                            <div>
                              <p className="font-bold">{b.name}</p>
                              <p className="text-[10px] text-[#625F58]">{b.courseOrSubject || b.subject || 'General'}</p>
                            </div>
                            <span className="px-2 py-0.5 rounded-lg bg-[#E9DFFF] text-[#7C4DEF] text-[10px] font-bold">
                              {b.studentCount || 0} Students
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: FOLDERS CREATED & ASSIGNED */}
              {subTab === 'folders' && (
                <div className="space-y-4 text-xs">
                  <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
                    <h3 className="text-sm font-bold">Folders Created by Teacher ({(dossier?.foldersCreated || []).length})</h3>
                    {(dossier?.foldersCreated || []).length === 0 ? (
                      <p className="text-[#625F58]">This teacher has not created any custom folders.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {dossier.foldersCreated.map((f: any) => (
                          <div key={f.id} className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] flex items-center justify-between">
                            <div>
                              <p className="font-bold">{f.name}</p>
                              <p className="text-[10px] text-[#625F58]">{f.subject || 'General'}</p>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-[#E9DFFF] text-[#7C4DEF] text-[10px] font-bold">
                              {f.noteCount || 0} Notes
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
                    <h3 className="text-sm font-bold">Admin-Assigned Folders ({(dossier?.foldersAssigned || []).length})</h3>
                    {(dossier?.foldersAssigned || []).length === 0 ? (
                      <p className="text-[#625F58]">No folders assigned yet.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {dossier.foldersAssigned.map((f: any) => (
                          <div key={f.id} className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] flex items-center justify-between">
                            <div>
                              <p className="font-bold">{f.name}</p>
                              <p className="text-[10px] text-[#625F58]">{f.subject || 'General'}</p>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-[#DCEDE2] text-[#065F46] text-[10px] font-bold">
                              {f.noteCount || 0} Notes
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: NOTES CREATED & ASSIGNED */}
              {subTab === 'notes' && (
                <div className="space-y-4 text-xs">
                  <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#7C4DEF]" />
                      <span>Master Notes Created ({(dossier?.notesCreated || []).length})</span>
                    </h3>
                    {(dossier?.notesCreated || []).length === 0 ? (
                      <p className="text-[#625F58]">No notes created by this teacher yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {dossier.notesCreated.map((n: any) => (
                          <div key={n.id} className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold truncate">{n.title}</p>
                              <p className="text-[10px] text-[#625F58]">
                                {n.subject || 'General'} • {new Date(n.createdAt).toLocaleDateString()}
                              </p>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-[#E9DFFF] text-[#7C4DEF] text-[10px] font-bold uppercase shrink-0">
                              v{n.version || 1}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Send className="w-4 h-4 text-emerald-600" />
                      <span>Notes Assigned to Batches ({(dossier?.notesAssigned || []).length})</span>
                    </h3>
                    {(dossier?.notesAssigned || []).length === 0 ? (
                      <p className="text-[#625F58]">No note assignments issued by this teacher yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {dossier.notesAssigned.map((a: any) => (
                          <div key={a.id} className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold truncate">{a.title}</p>
                              <p className="text-[10px] text-[#625F58]">
                                {a.subject} • Batches: {(a.batchNames || []).join(', ') || 'All'}
                              </p>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-[#DCEDE2] text-[#065F46] text-[10px] font-bold shrink-0">
                              {a.completedCount}/{a.studentCount} Completed
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 4: TESTS CREATED */}
              {subTab === 'tests' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3 text-xs">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <ClipboardList className="w-4 h-4 text-[#7C4DEF]" />
                    <span>Tests Created by Teacher ({(dossier?.testsCreated || []).length})</span>
                  </h3>
                  {(dossier?.testsCreated || []).length === 0 ? (
                    <p className="text-[#625F58] py-6 text-center">No tests created by this teacher yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {dossier.testsCreated.map((t: any) => (
                        <div key={t.id} className="p-3.5 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm">{t.title}</span>
                              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#E9DFFF] text-[#7C4DEF]">
                                {t.roomCode}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#625F58] mt-0.5">
                              {t.subject} • {t.questionCount} MCQs • {t.durationMinutes} mins • {t.attemptsCount} Submission(s)
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="px-2.5 py-1 rounded-lg bg-[#DCEDE2] text-[#065F46] font-bold text-[11px]">
                              Avg {t.avgScorePercent}%
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

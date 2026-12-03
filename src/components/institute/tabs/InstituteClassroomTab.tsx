import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Plus,
  RefreshCw,
  Layers,
  LayoutList,
  FolderKanban,
  Upload,
  X,
  Link2,
  Loader2,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  Pin,
  FileText
} from 'lucide-react';
import type {
  ClassroomAttachment,
  ClassroomExternalLink,
  ClassroomPostType
} from '../../../institute/instituteTypes';
import { supabase } from '../../../lib/supabase';
import { hexToRgba } from '../../../utils/brandTheme';
import { EmptyStateCard } from '../EmptyStateCard';
import { type InstitutePortalContext } from '../portalTypes';
import {
  ClassroomAttachmentPreviewModal,
  ClassroomFilterBar,
  ClassroomPostCard,
  fetchAuthorizedAttachmentUrl,
  formatClassroomFileSize,
  type EnrichedClassroomPost,
  type PreviewAttachmentState
} from '../components/ClassroomShared';

const PRESET_SUBJECTS = [
  'Physics',
  'Chemistry',
  'Mathematics',
  'Biology',
  'English',
  'Computer Science',
  'Social Studies',
  'General'
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function InstituteClassroomTab({ ctx }: { ctx: InstitutePortalContext }) {
  const {
    activeTab,
    selectedInstituteId,
    dashboardData,
    apiFetch,
    effectiveRole,
    user,
    themePrimary,
    brand3DBtn,
    brandBadge,
    notifySuccess
  } = ctx;

  const [posts, setPosts] = useState<EnrichedClassroomPost[]>([]);
  const [subjectsFromApi, setSubjectsFromApi] = useState<string[]>([]);
  const [accessibleBatches, setAccessibleBatches] = useState<any[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [localError, setLocalError] = useState('');

  // Filters & view state
  const [selectedBatchId, setSelectedBatchId] = useState<string>('all');
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'stream' | 'subjects'>('stream');
  const [collapsedSubjects, setCollapsedSubjects] = useState<Record<string, boolean>>({});
  const [expandedPostIds, setExpandedPostIds] = useState<Record<string, boolean>>({});

  // Attachment preview / download state
  const [busyAttachmentKey, setBusyAttachmentKey] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<PreviewAttachmentState | null>(null);

  // Composer modal state
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<EnrichedClassroomPost | null>(null);
  const [formPostType, setFormPostType] = useState<ClassroomPostType>('material');
  const [formBatchIds, setFormBatchIds] = useState<string[]>([]);
  const [formSubject, setFormSubject] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formBodyText, setFormBodyText] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formIsPinned, setFormIsPinned] = useState(false);
  const [formAttachments, setFormAttachments] = useState<ClassroomAttachment[]>([]);
  const [formLinks, setFormLinks] = useState<ClassroomExternalLink[]>([]);
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [uploadingFiles, setUploadingFiles] = useState<string[]>([]);
  const [savingPost, setSavingPost] = useState(false);
  const [modalError, setModalError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const batchesFallback = useMemo(() => {
    const raw = Array.isArray(dashboardData?.batches) ? dashboardData.batches : [];
    return raw.filter((b: any) => b && !b.archived && b.status !== 'archived');
  }, [dashboardData?.batches]);

  const effectiveBatches = accessibleBatches.length > 0 ? accessibleBatches : batchesFallback;

  const loadClassroomPosts = useCallback(async () => {
    if (!selectedInstituteId || activeTab !== 'classroom') return;
    setLoadingPosts(true);
    setLocalError('');
    try {
      const qs = new URLSearchParams();
      if (selectedBatchId !== 'all') qs.set('batchId', selectedBatchId);
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/classroom/posts?${qs.toString()}`);
      setPosts(Array.isArray(res.posts) ? res.posts : []);
      setSubjectsFromApi(Array.isArray(res.subjects) ? res.subjects : []);
      if (Array.isArray(res.batches)) setAccessibleBatches(res.batches);
    } catch (err: any) {
      setLocalError(err.message || 'Failed to load classroom posts.');
    } finally {
      setLoadingPosts(false);
    }
  }, [selectedInstituteId, activeTab, selectedBatchId]);

  useEffect(() => {
    if (activeTab === 'classroom' && selectedInstituteId) {
      loadClassroomPosts();
    }
  }, [activeTab, selectedInstituteId, selectedBatchId, loadClassroomPosts]);

  // Cleanup blob preview URL when modal closes
  const closePreviewModal = () => {
    if (previewState?.isBlobUrl && previewState.url) {
      try { URL.revokeObjectURL(previewState.url); } catch (_) {}
    }
    setPreviewState(null);
  };

  const canManage =
    effectiveRole === 'platform_admin' ||
    effectiveRole === 'institute_admin' ||
    effectiveRole === 'teacher';

  const currentUserId = String(user?.id || dashboardData?.member?.userId || '');

  // Subjects available for filter pills & quick-pick chips
  const discoveredSubjects = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of posts) {
      const s = (p.subject || 'General').trim();
      map.set(s, (map.get(s) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [posts]);

  const typeCounts = useMemo(() => {
    let material = 0;
    let assignment = 0;
    let announcement = 0;
    for (const p of posts) {
      if (p.postType === 'assignment') assignment++;
      else if (p.postType === 'announcement') announcement++;
      else material++;
    }
    return { material, assignment, announcement };
  }, [posts]);

  const subjectSuggestions = useMemo(() => {
    const set = new Set<string>(subjectsFromApi);
    for (const b of effectiveBatches) {
      const cs = String(b.courseOrSubject || b.subject || '').trim();
      if (cs) set.add(cs);
    }
    for (const preset of PRESET_SUBJECTS) set.add(preset);
    return Array.from(set).filter(Boolean);
  }, [subjectsFromApi, effectiveBatches]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (selectedSubject !== 'all' && p.subject.trim().toLowerCase() !== selectedSubject.toLowerCase()) {
        return false;
      }
      if (selectedType !== 'all' && p.postType !== selectedType) {
        return false;
      }
      if (q) {
        const hay = [
          p.title,
          p.subject,
          p.bodyText,
          p.createdByName,
          p.batchName || '',
          ...(p.attachments || []).map(a => a.fileName)
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, selectedSubject, selectedType, searchQuery]);

  const groupedBySubject = useMemo(() => {
    const groups = new Map<string, EnrichedClassroomPost[]>();
    for (const p of filteredPosts) {
      const subj = (p.subject || 'General').trim();
      if (!groups.has(subj)) groups.set(subj, []);
      groups.get(subj)!.push(p);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredPosts]);

  if (activeTab !== 'classroom') return null;

  const openCreateModal = () => {
    setEditingPost(null);
    setFormPostType('material');
    const defaultBatchIds =
      selectedBatchId !== 'all'
        ? [selectedBatchId]
        : (effectiveBatches.length > 0 ? [effectiveBatches[0].id] : []);
    setFormBatchIds(defaultBatchIds);
    setFormSubject(selectedSubject !== 'all' ? selectedSubject : '');
    setFormTitle('');
    setFormBodyText('');
    setFormDueDate('');
    setFormIsPinned(false);
    setFormAttachments([]);
    setFormLinks([]);
    setNewLinkTitle('');
    setNewLinkUrl('');
    setModalError('');
    setComposerOpen(true);
  };

  const openEditModal = (post: EnrichedClassroomPost) => {
    setEditingPost(post);
    setFormPostType(post.postType);
    setFormBatchIds([post.batchId]);
    setFormSubject(post.subject);
    setFormTitle(post.title);
    setFormBodyText(post.bodyText || '');
    setFormDueDate(toDatetimeLocalValue(post.dueDate));
    setFormIsPinned(Boolean(post.isPinned));
    setFormAttachments(Array.isArray(post.attachments) ? [...post.attachments] : []);
    setFormLinks(Array.isArray(post.links) ? [...post.links] : []);
    setNewLinkTitle('');
    setNewLinkUrl('');
    setModalError('');
    setComposerOpen(true);
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const targetBatchForUpload = formBatchIds[0] || effectiveBatches[0]?.id;
    if (!targetBatchForUpload) {
      setModalError('Please select at least one target batch before uploading files.');
      return;
    }

    setModalError('');
    const files = Array.from(fileList);
    for (const file of files) {
      if (file.size > 25 * 1024 * 1024) {
        setModalError(`"${file.name}" exceeds the 25 MB upload limit.`);
        continue;
      }
      setUploadingFiles(prev => [...prev, file.name]);
      try {
        const prep = await apiFetch(`/api/institute/${selectedInstituteId}/classroom/upload-url`, {
          method: 'POST',
          body: JSON.stringify({
            batchId: targetBatchForUpload,
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            fileSize: file.size
          })
        });

        if (prep.mode === 'supabase') {
          const { error: uploadErr } = await supabase.storage
            .from(prep.bucket || 'institute-classroom-files')
            .uploadToSignedUrl(prep.storagePath, prep.token, file, {
              contentType: file.type || 'application/octet-stream'
            });
          if (uploadErr) {
            throw new Error(uploadErr.message || 'Cloud storage upload failed.');
          }
        } else {
          const fileBase64 = await fileToBase64(file);
          await apiFetch(prep.uploadUrl, {
            method: 'POST',
            body: JSON.stringify({
              storagePath: prep.storagePath,
              fileBase64,
              mimeType: file.type || 'application/octet-stream',
              fileName: file.name
            })
          });
        }

        const newAtt: ClassroomAttachment = {
          id: prep.attachmentId,
          fileName: prep.fileName || file.name,
          mimeType: prep.mimeType || file.type || 'application/octet-stream',
          fileSize: file.size,
          storagePath: prep.storagePath,
          storageBackend: prep.mode === 'local' ? 'local' : 'supabase',
          kind: prep.kind || 'other',
          uploadedAt: new Date().toISOString()
        };
        setFormAttachments(prev => [...prev, newAtt]);
      } catch (err: any) {
        setModalError(err.message || `Failed to upload "${file.name}".`);
      } finally {
        setUploadingFiles(prev => prev.filter(n => n !== file.name));
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAddExternalLink = () => {
    const raw = newLinkUrl.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setModalError('Only http:// or https:// links are allowed.');
        return;
      }
      setFormLinks(prev => [
        ...prev,
        {
          id: `clnk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: newLinkTitle.trim() || parsed.hostname,
          url: parsed.toString()
        }
      ]);
      setNewLinkTitle('');
      setNewLinkUrl('');
      setModalError('');
    } catch {
      setModalError('Please enter a valid URL.');
    }
  };

  const handleSavePost = async (publishStatus: 'published' | 'draft') => {
    if (uploadingFiles.length > 0) {
      setModalError('Please wait for file uploads to finish.');
      return;
    }
    if (!formSubject.trim()) {
      setModalError('Please enter or select a Subject (e.g. Physics, Mathematics).');
      return;
    }
    if (!formTitle.trim()) {
      setModalError('Please enter a Title for this post.');
      return;
    }
    if (!editingPost && formBatchIds.length === 0) {
      setModalError('Please select at least one target batch.');
      return;
    }

    setSavingPost(true);
    setModalError('');
    try {
      const payload = {
        batchIds: formBatchIds,
        subject: formSubject.trim(),
        postType: formPostType,
        title: formTitle.trim(),
        bodyText: formBodyText.trim(),
        attachments: formAttachments,
        links: formLinks,
        dueDate: formDueDate ? new Date(formDueDate).toISOString() : null,
        isPinned: formIsPinned,
        status: publishStatus
      };

      if (editingPost) {
        await apiFetch(`/api/institute/${selectedInstituteId}/classroom/posts/${editingPost.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload)
        });
        notifySuccess?.('Classroom post updated.');
      } else {
        await apiFetch(`/api/institute/${selectedInstituteId}/classroom/posts`, {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        notifySuccess?.(
          publishStatus === 'draft'
            ? 'Saved as draft.'
            : `Published to ${formBatchIds.length} ${formBatchIds.length === 1 ? 'batch' : 'batches'}!`
        );
      }

      setComposerOpen(false);
      await loadClassroomPosts();
    } catch (err: any) {
      setModalError(err.message || 'Failed to save classroom post.');
    } finally {
      setSavingPost(false);
    }
  };

  const handleTogglePin = async (post: EnrichedClassroomPost) => {
    try {
      await apiFetch(`/api/institute/${selectedInstituteId}/classroom/posts/${post.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPinned: !post.isPinned })
      });
      await loadClassroomPosts();
    } catch (err: any) {
      setLocalError(err.message || 'Failed to update pin state.');
    }
  };

  const handlePublishDraft = async (post: EnrichedClassroomPost) => {
    try {
      await apiFetch(`/api/institute/${selectedInstituteId}/classroom/posts/${post.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'published' })
      });
      notifySuccess?.('Draft published to students!');
      await loadClassroomPosts();
    } catch (err: any) {
      setLocalError(err.message || 'Failed to publish draft.');
    }
  };

  const handleDeletePost = async (post: EnrichedClassroomPost) => {
    if (typeof window !== 'undefined' && !window.confirm(`Delete "${post.title}" and all its comments?`)) {
      return;
    }
    try {
      await apiFetch(`/api/institute/${selectedInstituteId}/classroom/posts/${post.id}`, {
        method: 'DELETE'
      });
      setPosts(prev => prev.filter(p => p.id !== post.id));
      notifySuccess?.('Classroom post deleted.');
    } catch (err: any) {
      setLocalError(err.message || 'Failed to delete post.');
    }
  };

  const handlePreviewAttachment = async (postId: string, att: ClassroomAttachment) => {
    setBusyAttachmentKey(`${postId}:${att.id}:preview`);
    try {
      const resolved = await fetchAuthorizedAttachmentUrl(apiFetch, selectedInstituteId, postId, att.id, false);
      setPreviewState({
        ...resolved,
        postId,
        attachmentId: att.id
      });
    } catch (err: any) {
      setLocalError(err.message || 'Failed to preview attachment.');
    } finally {
      setBusyAttachmentKey(null);
    }
  };

  const handleDownloadAttachment = async (postId: string, att: ClassroomAttachment) => {
    await triggerAttachmentDownload(postId, att.id, att.fileName);
  };

  const triggerAttachmentDownload = async (postId: string, attachmentId: string, fileName: string) => {
    setBusyAttachmentKey(`${postId}:${attachmentId}:download`);
    try {
      const resolved = await fetchAuthorizedAttachmentUrl(apiFetch, selectedInstituteId, postId, attachmentId, true);
      const a = document.createElement('a');
      a.href = resolved.url;
      a.download = resolved.fileName || fileName;
      if (!resolved.isBlobUrl) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (resolved.isBlobUrl) {
        setTimeout(() => {
          try { URL.revokeObjectURL(resolved.url); } catch (_) {}
        }, 15_000);
      }
    } catch (err: any) {
      setLocalError(err.message || 'Failed to download attachment.');
    } finally {
      setBusyAttachmentKey(null);
    }
  };

  const handleCommentCountChange = (postId: string, nextCount: number) => {
    setPosts(prev => prev.map(p => (p.id === postId ? { ...p, commentCount: nextCount } : p)));
  };

  const togglePostExpanded = (postId: string) => {
    setExpandedPostIds(prev => ({ ...prev, [postId]: !prev[postId] }));
  };

  const allPostsExpanded =
    filteredPosts.length > 0 && filteredPosts.every(p => Boolean(expandedPostIds[p.id]));

  const handleToggleExpandAll = () => {
    if (allPostsExpanded) {
      setExpandedPostIds({});
      if (viewMode === 'subjects') {
        const nextCollapsed: Record<string, boolean> = {};
        for (const [subj] of groupedBySubject) nextCollapsed[subj] = true;
        setCollapsedSubjects(nextCollapsed);
      }
    } else {
      const nextExpanded: Record<string, boolean> = {};
      for (const p of filteredPosts) nextExpanded[p.id] = true;
      setExpandedPostIds(nextExpanded);
      setCollapsedSubjects({});
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 shadow-xs"
            style={brandBadge(0.12)}
          >
            <BookOpen className="h-5 w-5" style={{ color: themePrimary }} />
          </div>
          <div>
            <h2 className="text-xl font-black tracking-tight text-[#171613] dark:text-[#F3F1EC]">
              Batch Classroom
            </h2>
            <p className="text-xs text-[#625F58] dark:text-[#A19D95] font-medium">
              Publish subject-wise study documents, assignments with instructions, and answer student doubts.
            </p>
          </div>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            disabled={effectiveBatches.length === 0}
            style={brand3DBtn}
            className="px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            <span>Publish Document / Assignment</span>
          </button>
        )}
      </div>

      {/* Controls & Filter Bar */}
      <div className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E6DFD5] dark:border-[#2E2E2E] rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-[0_1px_2px_rgba(23,22,19,0.03)]">
        {/* Top Control Strip: View Switcher, Expand/Collapse All, Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FAF6F0] dark:bg-[#252525] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('stream')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
                viewMode === 'stream'
                  ? 'text-white shadow-xs'
                  : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
              }`}
              style={viewMode === 'stream' ? { backgroundColor: themePrimary } : {}}
            >
              <LayoutList className="h-3.5 w-3.5" />
              <span>Stream</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('subjects')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
                viewMode === 'subjects'
                  ? 'text-white shadow-xs'
                  : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
              }`}
              style={viewMode === 'subjects' ? { backgroundColor: themePrimary } : {}}
            >
              <FolderKanban className="h-3.5 w-3.5" />
              <span>By Subject</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {filteredPosts.length > 0 && (
              <button
                type="button"
                onClick={handleToggleExpandAll}
                className="px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FAF6F0] dark:bg-[#252525] text-xs font-semibold text-[#4A4741] dark:text-[#D5D0C6] hover:bg-[#F2ECE2] dark:hover:bg-[#2E2E2E] flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <ChevronsUpDown className="h-3.5 w-3.5" />
                <span>{allPostsExpanded ? 'Collapse All' : 'Expand All'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={loadClassroomPosts}
              disabled={loadingPosts}
              className="p-2 rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FAF6F0] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white cursor-pointer"
              title="Refresh Classroom"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingPosts ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Modern Responsive Dropdown Filter Bar */}
        <ClassroomFilterBar
          themePrimary={themePrimary}
          totalCount={posts.length}
          filteredCount={filteredPosts.length}
          typeCounts={typeCounts}
          selectedType={selectedType}
          onSelectType={setSelectedType}
          discoveredSubjects={discoveredSubjects}
          selectedSubject={selectedSubject}
          onSelectSubject={setSelectedSubject}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search title, subject, file..."
          batches={effectiveBatches}
          selectedBatchId={selectedBatchId}
          onSelectBatch={(id) => {
            setSelectedBatchId(id);
            setSelectedSubject('all');
          }}
          allBatchesLabel={`All Assigned Batches (${effectiveBatches.length})`}
          alwaysShowBatchDropdown
        />
      </div>

      {localError && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {localError}
          </span>
          <button type="button" onClick={() => setLocalError('')} className="underline text-[11px] cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Content */}
      {effectiveBatches.length === 0 ? (
        <EmptyStateCard
          icon={Layers}
          title="No Active Batches Assigned"
          description={
            effectiveRole === 'teacher'
              ? 'Ask your Institute Admin to assign you to a batch so you can publish classroom documents and assignments.'
              : 'Create a batch first in the Batches tab to start publishing classroom documents and assignments.'
          }
        />
      ) : loadingPosts && posts.length === 0 ? (
        <div className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-2xl p-10 flex items-center justify-center gap-2 text-xs text-[#625F58] dark:text-[#A19D95]">
          <Loader2 className="h-4 w-4 animate-spin" style={{ color: themePrimary }} />
          <span>Loading batch classroom...</span>
        </div>
      ) : filteredPosts.length === 0 ? (
        <EmptyStateCard
          icon={BookOpen}
          title={posts.length === 0 ? 'Classroom Stream is Empty' : 'No Matching Posts'}
          description={
            posts.length === 0
              ? 'Publish your first subject document, PDF notes, or assignment with instructions to share it with students.'
              : 'Try clearing the subject, type, or search filters.'
          }
          actionLabel={posts.length === 0 && canManage ? 'Create First Post' : undefined}
          onAction={posts.length === 0 && canManage ? openCreateModal : undefined}
        />
      ) : viewMode === 'stream' ? (
        <div className="space-y-2.5">
          {filteredPosts.map((post) => (
            <ClassroomPostCard
              key={post.id}
              post={post}
              instituteId={selectedInstituteId}
              themePrimary={themePrimary}
              apiFetch={apiFetch}
              currentUserId={currentUserId}
              canManage={canManage}
              showBatchBadge={selectedBatchId === 'all'}
              expanded={Boolean(expandedPostIds[post.id])}
              onToggleExpand={() => togglePostExpanded(post.id)}
              onPreviewAttachment={handlePreviewAttachment}
              onDownloadAttachment={handleDownloadAttachment}
              busyAttachmentKey={busyAttachmentKey}
              onTogglePin={handleTogglePin}
              onPublishDraft={handlePublishDraft}
              onEdit={openEditModal}
              onDelete={handleDeletePost}
              onCommentCountChange={handleCommentCountChange}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {groupedBySubject.map(([subjectName, subjectPosts]) => {
            const isCollapsed = Boolean(collapsedSubjects[subjectName]);
            return (
              <div
                key={subjectName}
                className="bg-[#FAF6F0] dark:bg-[#161616] border border-[#E5DACE] dark:border-[#2C2C2C] rounded-2xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedSubjects(prev => ({ ...prev, [subjectName]: !prev[subjectName] }))
                  }
                  className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 bg-[#FFFFFF] dark:bg-[#1E1E1E] border-b border-[#EFE7DC] dark:border-[#2A2A2A] cursor-pointer hover:bg-[#FAF7F2]/80 dark:hover:bg-[#232323] transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    {isCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-[#625F58]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#625F58]" />
                    )}
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: themePrimary }}
                    />
                    <h3 className="text-sm sm:text-base font-bold text-[#171613] dark:text-[#F3F1EC]">
                      {subjectName}
                    </h3>
                  </div>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                    style={{
                      backgroundColor: hexToRgba(themePrimary, 0.12),
                      color: themePrimary
                    }}
                  >
                    {subjectPosts.length} {subjectPosts.length === 1 ? 'item' : 'items'}
                  </span>
                </button>

                {!isCollapsed && (
                  <div className="p-3 sm:p-3.5 space-y-2.5">
                    {subjectPosts.map((post) => (
                      <ClassroomPostCard
                        key={post.id}
                        post={post}
                        instituteId={selectedInstituteId}
                        themePrimary={themePrimary}
                        apiFetch={apiFetch}
                        currentUserId={currentUserId}
                        canManage={canManage}
                        showBatchBadge={selectedBatchId === 'all'}
                        expanded={Boolean(expandedPostIds[post.id])}
                        onToggleExpand={() => togglePostExpanded(post.id)}
                        onPreviewAttachment={handlePreviewAttachment}
                        onDownloadAttachment={handleDownloadAttachment}
                        busyAttachmentKey={busyAttachmentKey}
                        onTogglePin={handleTogglePin}
                        onPublishDraft={handlePublishDraft}
                        onEdit={openEditModal}
                        onDelete={handleDeletePost}
                        onCommentCountChange={handleCommentCountChange}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Post Modal */}
      {composerOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="bg-[#FFFFFF] dark:bg-[#1C1C1C] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E5DACE] dark:border-[#2E2E2E] flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-[#171613] dark:text-[#F3F1EC]">
                  {editingPost ? 'Edit Classroom Post' : 'Publish to Batch Classroom'}
                </h3>
                <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                  Share documents, assignments with text instructions, and reference links.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1.5 rounded-xl text-[#625F58] dark:text-[#A19D95] hover:bg-[#F4EFE7] dark:hover:bg-[#2A2A2A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Post Type */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#171613] dark:text-[#F3F1EC]">Post Type</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'material', label: 'Document / Material' },
                    { id: 'assignment', label: 'Assignment' },
                    { id: 'announcement', label: 'Announcement' }
                  ].map((opt) => {
                    const active = formPostType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormPostType(opt.id as ClassroomPostType)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                          active
                            ? 'text-white border-transparent'
                            : 'bg-[#FAF6F0] dark:bg-[#242424] text-[#625F58] dark:text-[#B9B4AA] border-[#E5DACE] dark:border-[#343434]'
                        }`}
                        style={active ? { backgroundColor: themePrimary } : {}}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Target Batches */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#171613] dark:text-[#F3F1EC]">
                  {editingPost ? 'Target Batch' : 'Select Target Batch(es)'}
                </label>
                {editingPost ? (
                  <div className="px-3 py-2 rounded-xl bg-[#FAF6F0] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] text-xs font-semibold text-[#171613] dark:text-[#F3F1EC]">
                    {editingPost.batchName || 'Batch'}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {effectiveBatches.map((b: any) => {
                      const checked = formBatchIds.includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() =>
                            setFormBatchIds(prev =>
                              prev.includes(b.id) ? prev.filter(id => id !== b.id) : [...prev, b.id]
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-all ${
                            checked
                              ? 'text-white border-transparent'
                              : 'bg-[#FAF6F0] dark:bg-[#242424] text-[#625F58] dark:text-[#B9B4AA] border-[#E5DACE] dark:border-[#343434]'
                          }`}
                          style={checked ? { backgroundColor: themePrimary } : {}}
                        >
                          {checked ? '✓ ' : ''}{b.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Flexible Subject Selector + Free Typing */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#171613] dark:text-[#F3F1EC]">
                  Subject <span className="text-[11px] font-normal text-[#7D786F]">(Type any subject or pick below)</span>
                </label>
                <input
                  type="text"
                  value={formSubject}
                  onChange={(e) => setFormSubject(e.target.value)}
                  placeholder="e.g., Physics, Organic Chemistry, Maths, English..."
                  maxLength={80}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6F0] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] text-xs text-[#171613] dark:text-[#F3F1EC] focus:outline-none focus:border-[#9E9487]"
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {subjectSuggestions.slice(0, 12).map((subj) => {
                    const isSelected = formSubject.trim().toLowerCase() === subj.toLowerCase();
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => setFormSubject(subj)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer border transition-all ${
                          isSelected
                            ? 'text-white border-transparent'
                            : 'bg-[#F4EFE7] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#B9B4AA] border-transparent hover:border-[#D5C9B9]'
                        }`}
                        style={isSelected ? { backgroundColor: themePrimary } : {}}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Title */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#171613] dark:text-[#F3F1EC]">Title</label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={
                    formPostType === 'assignment'
                      ? 'e.g., Chapter 4 Electrostatics — Practice Worksheet #2'
                      : 'e.g., Rotational Motion Lecture Notes & Formula Sheet'
                  }
                  maxLength={200}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6F0] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] text-xs text-[#171613] dark:text-[#F3F1EC] focus:outline-none focus:border-[#9E9487]"
                />
              </div>

              {/* Instructions / Description Text */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#171613] dark:text-[#F3F1EC]">
                  Text / Instructions <span className="text-[11px] font-normal text-[#7D786F]">(Optional)</span>
                </label>
                <textarea
                  rows={4}
                  value={formBodyText}
                  onChange={(e) => setFormBodyText(e.target.value)}
                  placeholder="Write detailed instructions, questions, homework guidelines, or key notes for students..."
                  maxLength={15000}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6F0] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] text-xs text-[#171613] dark:text-[#F3F1EC] focus:outline-none focus:border-[#9E9487]"
                />
              </div>

              {/* Due Date & Pin */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#171613] dark:text-[#F3F1EC]">
                    Due Date {formPostType === 'assignment' ? '(Recommended)' : '(Optional)'}
                  </label>
                  <input
                    type="datetime-local"
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#FAF6F0] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] text-xs text-[#171613] dark:text-[#F3F1EC]"
                  />
                </div>

                <label className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#FAF6F0] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsPinned}
                    onChange={(e) => setFormIsPinned(e.target.checked)}
                    className="rounded"
                  />
                  <Pin className="h-3.5 w-3.5" style={{ color: themePrimary }} />
                  <span className="text-xs font-semibold text-[#171613] dark:text-[#F3F1EC]">
                    Pin to top of stream
                  </span>
                </label>
              </div>

              {/* File Uploader */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#171613] dark:text-[#F3F1EC]">
                  Upload Documents (PDF, Images, DOCX, PPTX, XLSX — Max 25 MB each)
                </label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleFilesSelected(e.dataTransfer.files);
                  }}
                  className="border-2 border-dashed border-[#D8CBB8] dark:border-[#383838] rounded-xl p-4 text-center cursor-pointer hover:border-[#9E9487] transition-colors bg-[#FAF6F0] dark:bg-[#222222]"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt"
                    className="hidden"
                    onChange={(e) => handleFilesSelected(e.target.files)}
                  />
                  <Upload className="h-5 w-5 mx-auto mb-1.5" style={{ color: themePrimary }} />
                  <p className="text-xs font-semibold text-[#171613] dark:text-[#F3F1EC]">
                    Click to attach files or drag & drop here
                  </p>
                  <p className="text-[11px] text-[#7D786F] dark:text-[#969188]">
                    Multiple documents supported
                  </p>
                </div>

                {uploadingFiles.length > 0 && (
                  <div className="space-y-1">
                    {uploadingFiles.map((name) => (
                      <div key={name} className="flex items-center gap-2 text-xs text-[#625F58] dark:text-[#A19D95] px-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: themePrimary }} />
                        <span>Uploading {name}...</span>
                      </div>
                    ))}
                  </div>
                )}

                {formAttachments.length > 0 && (
                  <div className="space-y-1.5">
                    {formAttachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FAF6F0] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="h-4 w-4 shrink-0" style={{ color: themePrimary }} />
                          <span className="text-xs font-semibold text-[#171613] dark:text-[#F3F1EC] truncate">
                            {att.fileName}
                          </span>
                          <span className="text-[10px] text-[#7D786F] shrink-0">
                            ({formatClassroomFileSize(att.fileSize)})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setFormAttachments(prev => prev.filter(a => a.id !== att.id))}
                          className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                          title="Remove attachment"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* External Reference Links */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#171613] dark:text-[#F3F1EC]">
                  Reference Links <span className="text-[11px] font-normal text-[#7D786F]">(YouTube, Drive, Websites — Optional)</span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newLinkTitle}
                    onChange={(e) => setNewLinkTitle(e.target.value)}
                    placeholder="Link label (e.g. Video Lecture)"
                    className="sm:w-44 px-3 py-2 rounded-xl bg-[#FAF6F0] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] text-xs text-[#171613] dark:text-[#F3F1EC]"
                  />
                  <input
                    type="url"
                    value={newLinkUrl}
                    onChange={(e) => setNewLinkUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 px-3 py-2 rounded-xl bg-[#FAF6F0] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] text-xs text-[#171613] dark:text-[#F3F1EC]"
                  />
                  <button
                    type="button"
                    onClick={handleAddExternalLink}
                    className="px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FAF6F0] dark:bg-[#242424] text-xs font-bold text-[#171613] dark:text-[#F3F1EC] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </div>
                {formLinks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {formLinks.map((lnk) => (
                      <span
                        key={lnk.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold"
                        style={{
                          backgroundColor: hexToRgba(themePrimary, 0.12),
                          color: themePrimary
                        }}
                      >
                        <span>{lnk.title}</span>
                        <button
                          type="button"
                          onClick={() => setFormLinks(prev => prev.filter(l => l.id !== lnk.id))}
                          className="hover:text-rose-500 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E5DACE] dark:border-[#2E2E2E] flex items-center justify-end gap-2.5 bg-[#FAF6F0] dark:bg-[#171717]">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-[#E5DACE] dark:border-[#343434] text-xs font-semibold text-[#625F58] dark:text-[#B9B4AA] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingPost || uploadingFiles.length > 0}
                onClick={() => handleSavePost('draft')}
                className="px-3.5 py-2 rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FFFFFF] dark:bg-[#242424] text-xs font-bold text-[#171613] dark:text-[#F3F1EC] cursor-pointer disabled:opacity-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={savingPost || uploadingFiles.length > 0}
                onClick={() => handleSavePost('published')}
                style={brand3DBtn}
                className="px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingPost && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{editingPost ? 'Save & Publish' : 'Publish to Batch'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Attachment Preview Modal */}
      <ClassroomAttachmentPreviewModal
        preview={previewState}
        onClose={closePreviewModal}
        onDownload={triggerAttachmentDownload}
      />
    </div>
  );
}

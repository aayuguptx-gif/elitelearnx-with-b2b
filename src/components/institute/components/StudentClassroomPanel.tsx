import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  RefreshCw,
  LayoutList,
  FolderKanban,
  Loader2,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown
} from 'lucide-react';
import type { ClassroomAttachment } from '../../../institute/instituteTypes';
import { hexToRgba } from '../../../utils/brandTheme';
import {
  ClassroomAttachmentPreviewModal,
  ClassroomFilterBar,
  ClassroomPostCard,
  fetchAuthorizedAttachmentUrl,
  type EnrichedClassroomPost,
  type PreviewAttachmentState
} from './ClassroomShared';

export default function StudentClassroomPanel({
  instituteId,
  batches,
  themePrimary,
  apiFetch,
  currentUserId
}: {
  instituteId: string;
  batches: any[];
  themePrimary: string;
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  currentUserId: string;
}) {
  const [posts, setPosts] = useState<EnrichedClassroomPost[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [selectedBatchId, setSelectedBatchId] = useState<string>('all');
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'stream' | 'subjects'>('stream');
  const [collapsedSubjects, setCollapsedSubjects] = useState<Record<string, boolean>>({});
  const [expandedPostIds, setExpandedPostIds] = useState<Record<string, boolean>>({});

  const [busyAttachmentKey, setBusyAttachmentKey] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<PreviewAttachmentState | null>(null);

  const loadPosts = useCallback(async () => {
    if (!instituteId) return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (selectedBatchId !== 'all') qs.set('batchId', selectedBatchId);
      const res = await apiFetch(`/api/institute/${instituteId}/classroom/posts?${qs.toString()}`);
      setPosts(Array.isArray(res.posts) ? res.posts : []);
    } catch (err: any) {
      setError(err.message || 'Could not load batch classroom posts.');
    } finally {
      setLoading(false);
    }
  }, [instituteId, selectedBatchId]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  const closePreviewModal = () => {
    if (previewState?.isBlobUrl && previewState.url) {
      try { URL.revokeObjectURL(previewState.url); } catch (_) {}
    }
    setPreviewState(null);
  };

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

  const handlePreviewAttachment = async (postId: string, att: ClassroomAttachment) => {
    setBusyAttachmentKey(`${postId}:${att.id}:preview`);
    try {
      const resolved = await fetchAuthorizedAttachmentUrl(apiFetch, instituteId, postId, att.id, false);
      setPreviewState({
        ...resolved,
        postId,
        attachmentId: att.id
      });
    } catch (err: any) {
      setError(err.message || 'Could not preview document.');
    } finally {
      setBusyAttachmentKey(null);
    }
  };

  const triggerAttachmentDownload = async (postId: string, attachmentId: string, fileName: string) => {
    setBusyAttachmentKey(`${postId}:${attachmentId}:download`);
    try {
      const resolved = await fetchAuthorizedAttachmentUrl(apiFetch, instituteId, postId, attachmentId, true);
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
      setError(err.message || 'Could not download document.');
    } finally {
      setBusyAttachmentKey(null);
    }
  };

  const handleDownloadAttachment = async (postId: string, att: ClassroomAttachment) => {
    await triggerAttachmentDownload(postId, att.id, att.fileName);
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

  const activeBatches = Array.isArray(batches) ? batches.filter((b: any) => b && !b.archived) : [];

  return (
    <section className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-3xl p-4 sm:p-6 space-y-4 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: hexToRgba(themePrimary, 0.12) }}
          >
            <BookOpen className="h-5 w-5" style={{ color: themePrimary }} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-black text-[#171613] dark:text-[#F3F1EC]">
                Batch Classroom — Documents & Assignments
              </h2>
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                style={{ backgroundColor: hexToRgba(themePrimary, 0.12), color: themePrimary }}
              >
                {posts.length} {posts.length === 1 ? 'Post' : 'Posts'}
              </span>
            </div>
            <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
              Subject-wise study files, assignments from your teachers, and class doubt discussions.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
          <div className="inline-flex rounded-xl border border-[#E5DACE] dark:border-[#303030] bg-[#FAF6F0] dark:bg-[#242424] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('stream')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                viewMode === 'stream' ? 'text-white' : 'text-[#625F58] dark:text-[#A19D95]'
              }`}
              style={viewMode === 'stream' ? { backgroundColor: themePrimary } : {}}
            >
              <LayoutList className="h-3.5 w-3.5" />
              <span>Stream</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('subjects')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                viewMode === 'subjects' ? 'text-white' : 'text-[#625F58] dark:text-[#A19D95]'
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
                className="px-2.5 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#303030] bg-[#FAF6F0] dark:bg-[#242424] text-xs font-semibold text-[#4A4741] dark:text-[#D5D0C6] hover:bg-[#F2ECE2] dark:hover:bg-[#2E2E2E] flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <ChevronsUpDown className="h-3.5 w-3.5" />
                <span>{allPostsExpanded ? 'Collapse All' : 'Expand All'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={loadPosts}
              disabled={loading}
              className="p-2 rounded-xl border border-[#E5DACE] dark:border-[#303030] bg-[#FAF6F0] dark:bg-[#242424] text-[#625F58] dark:text-[#A19D95] cursor-pointer"
              title="Refresh Classroom"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Filters Dropdown Bar */}
      {(posts.length > 0 || searchQuery || selectedType !== 'all' || selectedSubject !== 'all' || selectedBatchId !== 'all' || activeBatches.length > 1) && (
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
          searchPlaceholder="Search notes, assignments..."
          batches={activeBatches}
          selectedBatchId={selectedBatchId}
          onSelectBatch={(id) => {
            setSelectedBatchId(id);
            setSelectedSubject('all');
          }}
          allBatchesLabel="All My Batches"
        />
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError('')} className="underline text-[11px] cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Body */}
      {loading && posts.length === 0 ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#625F58] dark:text-[#A19D95]">
          <Loader2 className="h-4 w-4 animate-spin" style={{ color: themePrimary }} />
          <span>Loading classroom materials & assignments...</span>
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="rounded-2xl bg-[#FAF6F0] dark:bg-[#161616] border border-[#EFE7DC] dark:border-[#2A2A2A] p-6 text-center space-y-1">
          <p className="text-sm font-bold text-[#171613] dark:text-[#F3F1EC]">
            {posts.length === 0 ? 'No Classroom Posts Yet' : 'No Matching Posts'}
          </p>
          <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
            {posts.length === 0
              ? 'When your teachers publish subject documents or assignments to your batch, they will appear here.'
              : 'Try clearing your subject or search filters.'}
          </p>
        </div>
      ) : viewMode === 'stream' ? (
        <div className="space-y-2.5">
          {filteredPosts.map((post) => (
            <ClassroomPostCard
              key={post.id}
              post={post}
              instituteId={instituteId}
              themePrimary={themePrimary}
              apiFetch={apiFetch}
              currentUserId={currentUserId}
              canManage={false}
              showBatchBadge={activeBatches.length > 1 && selectedBatchId === 'all'}
              expanded={Boolean(expandedPostIds[post.id])}
              onToggleExpand={() => togglePostExpanded(post.id)}
              onPreviewAttachment={handlePreviewAttachment}
              onDownloadAttachment={handleDownloadAttachment}
              busyAttachmentKey={busyAttachmentKey}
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
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-[#FFFFFF] dark:bg-[#222222] border-b border-[#EFE7DC] dark:border-[#2C2C2C] cursor-pointer hover:bg-[#FAF7F2]/80 dark:hover:bg-[#272727] transition-colors"
                >
                  <div className="flex items-center gap-2">
                    {isCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-[#625F58]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#625F58]" />
                    )}
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: themePrimary }} />
                    <h3 className="text-sm font-bold text-[#171613] dark:text-[#F3F1EC]">{subjectName}</h3>
                  </div>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                    style={{ backgroundColor: hexToRgba(themePrimary, 0.12), color: themePrimary }}
                  >
                    {subjectPosts.length} {subjectPosts.length === 1 ? 'item' : 'items'}
                  </span>
                </button>

                {!isCollapsed && (
                  <div className="p-3 space-y-2.5">
                    {subjectPosts.map((post) => (
                      <ClassroomPostCard
                        key={post.id}
                        post={post}
                        instituteId={instituteId}
                        themePrimary={themePrimary}
                        apiFetch={apiFetch}
                        currentUserId={currentUserId}
                        canManage={false}
                        showBatchBadge={activeBatches.length > 1 && selectedBatchId === 'all'}
                        expanded={Boolean(expandedPostIds[post.id])}
                        onToggleExpand={() => togglePostExpanded(post.id)}
                        onPreviewAttachment={handlePreviewAttachment}
                        onDownloadAttachment={handleDownloadAttachment}
                        busyAttachmentKey={busyAttachmentKey}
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

      <ClassroomAttachmentPreviewModal
        preview={previewState}
        onClose={closePreviewModal}
        onDownload={triggerAttachmentDownload}
      />
    </section>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Image as ImageIcon,
  FileSpreadsheet,
  Presentation,
  File,
  Download,
  Eye,
  ExternalLink,
  Pin,
  Calendar,
  MessageSquare,
  Send,
  Trash2,
  Edit3,
  CheckCircle2,
  Loader2,
  X,
  BookOpen,
  ClipboardList,
  Megaphone,
  ChevronDown,
  Paperclip,
  Link2,
  Search,
  SlidersHorizontal,
  Check,
  Layers,
  Tag,
  RotateCcw,
  type LucideIcon
} from 'lucide-react';
import type {
  ClassroomAttachment,
  ClassroomAttachmentKind,
  ClassroomPostType,
  InstituteClassroomComment,
  InstituteClassroomPost
} from '../../../institute/instituteTypes';
import { hexToRgba } from '../../../utils/brandTheme';

export interface EnrichedClassroomPost extends InstituteClassroomPost {
  commentCount?: number;
}

export function formatClassroomFileSize(bytes?: number): string {
  const n = Number(bytes || 0);
  if (n <= 0) return 'File';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function getPostTypeMeta(postType: ClassroomPostType) {
  if (postType === 'assignment') {
    return {
      label: 'Assignment',
      icon: ClipboardList,
      badgeClass:
        'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/50',
      tileClass:
        'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/50'
    };
  }
  if (postType === 'announcement') {
    return {
      label: 'Announcement',
      icon: Megaphone,
      badgeClass:
        'bg-sky-50 text-sky-800 border-sky-200/80 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/50',
      tileClass:
        'bg-sky-50 text-sky-700 border-sky-200/70 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/50'
    };
  }
  return {
    label: 'Material',
    icon: BookOpen,
    badgeClass:
      'bg-indigo-50 text-indigo-800 border-indigo-200/80 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/50',
    tileClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/50'
  };
}

export function getAttachmentMeta(kind: ClassroomAttachmentKind) {
  switch (kind) {
    case 'pdf':
      return {
        Icon: FileText,
        shortLabel: 'PDF',
        colorClass: 'text-rose-600 dark:text-rose-400',
        bgClass: 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200/60 dark:border-rose-900/40'
      };
    case 'image':
      return {
        Icon: ImageIcon,
        shortLabel: 'IMG',
        colorClass: 'text-emerald-600 dark:text-emerald-400',
        bgClass: 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-900/40'
      };
    case 'sheet':
      return {
        Icon: FileSpreadsheet,
        shortLabel: 'SHEET',
        colorClass: 'text-teal-600 dark:text-teal-400',
        bgClass: 'bg-teal-50 dark:bg-teal-950/40 border border-teal-200/60 dark:border-teal-900/40'
      };
    case 'slide':
      return {
        Icon: Presentation,
        shortLabel: 'SLIDES',
        colorClass: 'text-orange-600 dark:text-orange-400',
        bgClass: 'bg-orange-50 dark:bg-orange-950/40 border border-orange-200/60 dark:border-orange-900/40'
      };
    case 'doc':
      return {
        Icon: FileText,
        shortLabel: 'DOC',
        colorClass: 'text-blue-600 dark:text-blue-400',
        bgClass: 'bg-blue-50 dark:bg-blue-950/40 border border-blue-200/60 dark:border-blue-900/40'
      };
    default:
      return {
        Icon: File,
        shortLabel: 'FILE',
        colorClass: 'text-[#625F58] dark:text-[#A19D95]',
        bgClass: 'bg-[#F3EFEA] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#363636]'
      };
  }
}

export function getDueDateBadge(dueDate?: string | null) {
  if (!dueDate) return null;
  const dueMs = new Date(dueDate).getTime();
  if (isNaN(dueMs)) return null;
  const diffMs = dueMs - Date.now();
  const formatted = new Date(dueMs).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
  if (diffMs < 0) {
    return {
      text: `Closed ${formatted}`,
      className: 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/50'
    };
  }
  if (diffMs <= 48 * 60 * 60 * 1000) {
    return {
      text: `Due ${formatted}`,
      className: 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50'
    };
  }
  return {
    text: `Due ${formatted}`,
    className: 'bg-[#FAF6F0] text-[#5C5850] border-[#E5DACE] dark:bg-[#262626] dark:text-[#D5D0C6] dark:border-[#363636]'
  };
}

function getHostnameLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return 'External Link';
  }
}

export interface PreviewAttachmentState {
  url: string;
  fileName: string;
  mimeType: string;
  kind: ClassroomAttachmentKind;
  isBlobUrl: boolean;
  postId: string;
  attachmentId: string;
}

export async function fetchAuthorizedAttachmentUrl(
  apiFetch: (url: string, options?: RequestInit) => Promise<any>,
  instituteId: string,
  postId: string,
  attachmentId: string,
  download: boolean
): Promise<{ url: string; fileName: string; mimeType: string; kind: ClassroomAttachmentKind; isBlobUrl: boolean }> {
  const res = await apiFetch(
    `/api/institute/${instituteId}/classroom/posts/${postId}/attachments/${attachmentId}/url${download ? '?download=1' : ''}`
  );
  if (res.mode === 'local' || String(res.url || '').startsWith('/api/')) {
    const token = (typeof window !== 'undefined' ? localStorage.getItem('token') : '') || '';
    const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
    const fileRes = await fetch(res.url, {
      headers: cleanToken ? { Authorization: `Bearer ${cleanToken}` } : {}
    });
    if (!fileRes.ok) {
      throw new Error(`Failed to fetch attachment (${fileRes.status})`);
    }
    const blob = await fileRes.blob();
    const objectUrl = URL.createObjectURL(blob);
    return {
      url: objectUrl,
      fileName: res.fileName || 'document',
      mimeType: res.mimeType || blob.type || 'application/octet-stream',
      kind: res.kind || 'other',
      isBlobUrl: true
    };
  }
  return {
    url: res.url,
    fileName: res.fileName || 'document',
    mimeType: res.mimeType || 'application/octet-stream',
    kind: res.kind || 'other',
    isBlobUrl: false
  };
}

export function ClassroomAttachmentPreviewModal({
  preview,
  onClose,
  onDownload
}: {
  preview: PreviewAttachmentState | null;
  onClose: () => void;
  onDownload: (postId: string, attachmentId: string, fileName: string) => void;
}) {
  if (!preview) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
      <div className="bg-[#FFFFFF] dark:bg-[#1B1B1B] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3 border-b border-[#E5DACE] dark:border-[#2E2E2E] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#171613] dark:text-[#F3F1EC] truncate">{preview.fileName}</h3>
            <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">{preview.mimeType}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onDownload(preview.postId, preview.attachmentId, preview.fileName)}
              className="px-3 py-1.5 rounded-xl bg-[#F4EFE7] dark:bg-[#2A2A2A] text-[#171613] dark:text-[#F3F1EC] text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download</span>
            </button>
            <a
              href={preview.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#343434] text-xs font-semibold text-[#171613] dark:text-[#F3F1EC] flex items-center gap-1.5 hover:bg-[#F7F2E9] dark:hover:bg-[#262626]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Open Tab</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-[#625F58] dark:text-[#A19D95] hover:bg-[#F0EFEC] dark:hover:bg-[#2A2A2A] cursor-pointer"
              aria-label="Close preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-[#F7F2E9] dark:bg-[#111111] overflow-auto flex items-center justify-center min-h-[360px]">
          {preview.kind === 'image' ? (
            <img
              src={preview.url}
              alt={preview.fileName}
              className="max-w-full max-h-[75vh] object-contain p-4"
            />
          ) : (
            <iframe
              src={preview.url}
              title={preview.fileName}
              className="w-full h-[75vh] border-0 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}

function getRoleLabel(role: string) {
  if (role === 'teacher') {
    return { label: 'Teacher', cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300' };
  }
  if (role === 'institute_admin' || role === 'platform_admin') {
    return { label: 'Admin', cls: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300' };
  }
  return { label: 'Student', cls: 'bg-[#F0ECE4] text-[#625F58] dark:bg-[#2B2B2B] dark:text-[#B9B4AA]' };
}

export function ClassroomCommentsSection({
  instituteId,
  postId,
  initialCount = 0,
  currentUserId,
  canModerate,
  themePrimary,
  apiFetch,
  onCountChange,
  embedded = false
}: {
  instituteId: string;
  postId: string;
  initialCount?: number;
  currentUserId: string;
  canModerate: boolean;
  themePrimary: string;
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  onCountChange?: (postId: string, nextCount: number) => void;
  embedded?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [comments, setComments] = useState<InstituteClassroomComment[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadComments = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/api/institute/${instituteId}/classroom/posts/${postId}/comments`);
      const list = Array.isArray(res.comments) ? res.comments : [];
      setComments(list);
      setHasLoaded(true);
      onCountChange?.(postId, list.length);
    } catch (err: any) {
      setError(err.message || 'Could not load comments.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && !hasLoaded) {
      loadComments();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch(`/api/institute/${instituteId}/classroom/posts/${postId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: clean })
      });
      if (res.comment) {
        const next = [...comments, res.comment];
        setComments(next);
        setHasLoaded(true);
        setDraft('');
        onCountChange?.(postId, next.length);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to post comment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (deletingId) return;
    setDeletingId(commentId);
    setError('');
    try {
      await apiFetch(`/api/institute/${instituteId}/classroom/comments/${commentId}`, {
        method: 'DELETE'
      });
      const next = comments.filter(c => c.id !== commentId);
      setComments(next);
      onCountChange?.(postId, next.length);
    } catch (err: any) {
      setError(err.message || 'Failed to delete comment.');
    } finally {
      setDeletingId(null);
    }
  };

  const displayCount = hasLoaded ? comments.length : initialCount;

  return (
    <div className={embedded ? '' : 'pt-3 border-t border-[#EFE7DC] dark:border-[#2C2C2C]'}>
      <button
        type="button"
        onClick={handleToggle}
        className="inline-flex items-center gap-2 text-xs font-semibold text-[#5C5850] dark:text-[#B9B4AA] hover:text-[#171613] dark:hover:text-white cursor-pointer"
      >
        <MessageSquare className="h-3.5 w-3.5" style={{ color: themePrimary }} />
        <span>
          {displayCount === 0
            ? 'Ask a doubt / Add class comment'
            : `${displayCount} Class ${displayCount === 1 ? 'Comment' : 'Comments'} / Doubts`}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-[#8E8980] transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
        />
      </button>

      {expanded && (
        <div className="mt-3 space-y-3 bg-[#FFFFFF] dark:bg-[#161616] border border-[#EAE1D6] dark:border-[#2A2A2A] rounded-xl p-3 sm:p-3.5">
          {loading ? (
            <div className="flex items-center gap-2 text-xs text-[#625F58] dark:text-[#A19D95] py-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Loading class doubts & comments...</span>
            </div>
          ) : comments.length === 0 ? (
            <p className="text-xs text-[#7D786F] dark:text-[#969188]">
              No doubts or comments yet. Be the first to ask a question or share a note!
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {comments.map((c) => {
                const roleBadge = getRoleLabel(c.authorRole);
                const canDelete = canModerate || (currentUserId && c.authorUserId === currentUserId);
                return (
                  <div
                    key={c.id}
                    className="flex items-start gap-2.5 bg-[#FCFBF9] dark:bg-[#1F1F1F] border border-[#EDE6DC] dark:border-[#2E2E2E] rounded-xl p-2.5"
                  >
                    <div
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 text-white"
                      style={{
                        backgroundColor:
                          c.authorRole === 'teacher' ||
                          c.authorRole === 'institute_admin' ||
                          c.authorRole === 'platform_admin'
                            ? themePrimary
                            : '#625F58'
                      }}
                    >
                      {(c.authorName || 'U').trim().charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-[#171613] dark:text-[#F3F1EC]">{c.authorName}</span>
                          <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${roleBadge.cls}`}>
                            {roleBadge.label}
                          </span>
                          <span className="text-[10px] text-[#8E8980]">
                            {new Date(c.createdAt).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                        </div>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(c.id)}
                            disabled={deletingId === c.id}
                            className="p-1 rounded-lg text-[#8E8980] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            title="Delete comment"
                          >
                            {deletingId === c.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3" />
                            )}
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-[#2B2925] dark:text-[#E5E2DC] mt-1 whitespace-pre-wrap break-words">
                        {c.body}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {error && <p className="text-[11px] text-rose-600 dark:text-rose-400">{error}</p>}

          <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={canModerate ? 'Reply to students or post a clarification...' : 'Ask a doubt about this topic...'}
              maxLength={2000}
              className="flex-1 px-3 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#343434] text-xs text-[#171613] dark:text-[#F3F1EC] focus:outline-none focus:border-[#9E9487]"
            />
            <button
              type="submit"
              disabled={!draft.trim() || submitting}
              style={{ backgroundColor: themePrimary }}
              className="px-3.5 py-2 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              <span>Post</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export function ClassroomPostCard({
  post,
  instituteId,
  themePrimary,
  apiFetch,
  currentUserId,
  canManage,
  showBatchBadge = true,
  expanded: controlledExpanded,
  defaultExpanded = false,
  onToggleExpand,
  onPreviewAttachment,
  onDownloadAttachment,
  busyAttachmentKey,
  onTogglePin,
  onPublishDraft,
  onEdit,
  onDelete,
  onCommentCountChange
}: {
  post: EnrichedClassroomPost;
  instituteId: string;
  themePrimary: string;
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  currentUserId: string;
  canManage: boolean;
  showBatchBadge?: boolean;
  expanded?: boolean;
  defaultExpanded?: boolean;
  onToggleExpand?: () => void;
  onPreviewAttachment: (postId: string, att: ClassroomAttachment) => void;
  onDownloadAttachment: (postId: string, att: ClassroomAttachment) => void;
  busyAttachmentKey: string | null;
  onTogglePin?: (post: EnrichedClassroomPost) => void;
  onPublishDraft?: (post: EnrichedClassroomPost) => void;
  onEdit?: (post: EnrichedClassroomPost) => void;
  onDelete?: (post: EnrichedClassroomPost) => void;
  onCommentCountChange?: (postId: string, nextCount: number) => void;
}) {
  const [uncontrolledExpanded, setUncontrolledExpanded] = useState(defaultExpanded);
  const isExpanded = controlledExpanded !== undefined ? controlledExpanded : uncontrolledExpanded;
  const handleToggleCard = () => {
    if (onToggleExpand) {
      onToggleExpand();
    } else {
      setUncontrolledExpanded(prev => !prev);
    }
  };

  const typeMeta = getPostTypeMeta(post.postType);
  const TypeIcon = typeMeta.icon;
  const dueBadge = getDueDateBadge(post.dueDate);
  const attachments = Array.isArray(post.attachments) ? post.attachments : [];
  const links = Array.isArray(post.links) ? post.links : [];
  const commentCount = Number(post.commentCount || 0);
  const formattedDate = new Date(post.createdAt).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  return (
    <article
      className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E6DFD5] dark:border-[#2E2E2E] rounded-2xl shadow-[0_1px_2px_rgba(23,22,19,0.04)] hover:border-[#D5CBBF] dark:hover:border-[#3D3D3D] transition-all overflow-hidden"
      style={
        post.isPinned
          ? { borderColor: hexToRgba(themePrimary, 0.35) }
          : undefined
      }
    >
      {/* Collapsible Header Bar (Band / Open) */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onClick={handleToggleCard}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleToggleCard();
          }
        }}
        className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#FAF7F2]/80 dark:hover:bg-[#242424]/70 transition-colors text-left"
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          {/* Type Icon Tile */}
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${typeMeta.tileClass}`}
          >
            <TypeIcon className="h-[18px] w-[18px]" />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-[15px] font-bold text-[#171613] dark:text-[#F3F1EC] leading-snug truncate max-w-full">
                {post.title}
              </h3>
              {post.isPinned && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                  style={{
                    backgroundColor: hexToRgba(themePrimary, 0.1),
                    color: themePrimary
                  }}
                >
                  <Pin className="h-2.5 w-2.5" /> Pinned
                </span>
              )}
              {post.status === 'draft' && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 shrink-0">
                  Draft
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-[#757067] dark:text-[#9E998F]">
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold"
                style={{
                  backgroundColor: hexToRgba(themePrimary, 0.1),
                  color: themePrimary
                }}
              >
                {post.subject}
              </span>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${typeMeta.badgeClass}`}>
                {typeMeta.label}
              </span>
              {showBatchBadge && post.batchName && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-[#F4EFE7] dark:bg-[#292929] text-[#5C5850] dark:text-[#C8C2B8]">
                  {post.batchName}
                </span>
              )}
              <span className="hidden sm:inline text-[#C9C1B6] dark:text-[#444]">•</span>
              <span className="font-medium text-[#4A4741] dark:text-[#D5D0C6]">
                {post.createdByName || 'Teacher'}
              </span>
              <span className="text-[#C9C1B6] dark:text-[#444]">•</span>
              <span>{formattedDate}</span>
            </div>
          </div>
        </div>

        {/* Right Meta & Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
          {dueBadge && (
            <span
              className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${dueBadge.className}`}
            >
              <Calendar className="h-3 w-3" />
              {dueBadge.text}
            </span>
          )}

          {/* Compact Counts When Collapsed */}
          {!isExpanded && (attachments.length > 0 || links.length > 0 || commentCount > 0) && (
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-medium text-[#757067] dark:text-[#9E998F] mr-1">
              {attachments.length > 0 && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FAF6F0] dark:bg-[#262626] border border-[#EAE1D6] dark:border-[#323232]"
                  title={`${attachments.length} file(s)`}
                >
                  <Paperclip className="h-3 w-3" />
                  {attachments.length}
                </span>
              )}
              {links.length > 0 && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FAF6F0] dark:bg-[#262626] border border-[#EAE1D6] dark:border-[#323232]"
                  title={`${links.length} link(s)`}
                >
                  <Link2 className="h-3 w-3" />
                  {links.length}
                </span>
              )}
              {commentCount > 0 && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FAF6F0] dark:bg-[#262626] border border-[#EAE1D6] dark:border-[#323232]"
                  title={`${commentCount} comment(s)`}
                >
                  <MessageSquare className="h-3 w-3" />
                  {commentCount}
                </span>
              )}
            </div>
          )}

          {canManage && (
            <div className="flex items-center gap-1">
              {post.status === 'draft' && onPublishDraft && (
                <button
                  type="button"
                  onClick={() => onPublishDraft(post)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 text-[11px] font-semibold flex items-center gap-1 cursor-pointer hover:opacity-90"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  <span className="hidden sm:inline">Publish</span>
                </button>
              )}
              {onTogglePin && (
                <button
                  type="button"
                  onClick={() => onTogglePin(post)}
                  className="p-1.5 rounded-lg text-[#757067] dark:text-[#A19D95] hover:bg-[#F4EFE7] dark:hover:bg-[#2A2A2A] cursor-pointer"
                  title={post.isPinned ? 'Unpin post' : 'Pin post to top'}
                >
                  <Pin className="h-3.5 w-3.5" style={post.isPinned ? { color: themePrimary } : undefined} />
                </button>
              )}
              {onEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(post)}
                  className="p-1.5 rounded-lg text-[#757067] dark:text-[#A19D95] hover:bg-[#F4EFE7] dark:hover:bg-[#2A2A2A] cursor-pointer"
                  title="Edit post"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(post)}
                  className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  title="Delete post"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleToggleCard}
            aria-label={isExpanded ? 'Collapse post' : 'Expand post'}
            className="p-1.5 rounded-lg bg-[#FAF6F0] dark:bg-[#262626] border border-[#EAE1D6] dark:border-[#323232] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white cursor-pointer transition-colors"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Expanded Content */}
      {isExpanded && (
        <div className="border-t border-[#F0EAE0] dark:border-[#2A2A2A]">
          {/* Due date mobile/expanded pill */}
          {dueBadge && (
            <div className="px-4 sm:px-5 pt-3 md:hidden">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${dueBadge.className}`}
              >
                <Calendar className="h-3 w-3" />
                {dueBadge.text}
              </span>
            </div>
          )}

          {/* Clean Editorial Body Text */}
          {post.bodyText && (
            <div className="px-4 sm:px-5 pt-4 pb-2">
              {post.postType === 'assignment' && (
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8E8980] mb-1">
                  Instructions
                </p>
              )}
              <div className="text-[13px] sm:text-sm text-[#2B2925] dark:text-[#E5E2DC] leading-relaxed whitespace-pre-wrap break-words">
                {post.bodyText}
              </div>
            </div>
          )}

          {/* Unified Resources Grid: Attachments & External Links */}
          {(attachments.length > 0 || links.length > 0) && (
            <div className="px-4 sm:px-5 py-3.5 space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8E8980]">
                Resources ({attachments.length + links.length})
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {attachments.map((att) => {
                  const meta = getAttachmentMeta(att.kind);
                  const AttIcon = meta.Icon;
                  const canPreview = att.kind === 'pdf' || att.kind === 'image';
                  const isBusyPreview = busyAttachmentKey === `${post.id}:${att.id}:preview`;
                  const isBusyDownload = busyAttachmentKey === `${post.id}:${att.id}:download`;
                  return (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-[#E8E1D7] dark:border-[#303030] bg-[#FCFBF9] dark:bg-[#232323] hover:bg-[#FFFFFF] dark:hover:bg-[#282828] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${meta.bgClass}`}>
                          <AttIcon className={`h-[18px] w-[18px] ${meta.colorClass}`} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#171613] dark:text-[#F3F1EC] truncate">
                            {att.fileName}
                          </p>
                          <p className="text-[11px] text-[#7D786F] dark:text-[#9E998F]">
                            {meta.shortLabel} • {formatClassroomFileSize(att.fileSize)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {canPreview && (
                          <button
                            type="button"
                            onClick={() => onPreviewAttachment(post.id, att)}
                            disabled={Boolean(busyAttachmentKey)}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#F3EFE8] dark:bg-[#2F2F2F] text-[#171613] dark:text-[#F3F1EC] hover:bg-[#E9E2D7] dark:hover:bg-[#3A3A3A] flex items-center gap-1 cursor-pointer transition-colors"
                            title="Preview document"
                          >
                            {isBusyPreview ? <Loader2 className="h-3 w-3 animate-spin" /> : <Eye className="h-3 w-3" />}
                            <span>View</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDownloadAttachment(post.id, att)}
                          disabled={Boolean(busyAttachmentKey)}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-85"
                          style={{
                            backgroundColor: hexToRgba(themePrimary, 0.12),
                            color: themePrimary
                          }}
                          title="Download document"
                        >
                          {isBusyDownload ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                          <span className="hidden sm:inline">Download</span>
                        </button>
                      </div>
                    </div>
                  );
                })}

                {links.map((lnk) => (
                  <a
                    key={lnk.id}
                    href={lnk.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-[#E8E1D7] dark:border-[#303030] bg-[#FCFBF9] dark:bg-[#232323] hover:bg-[#FFFFFF] dark:hover:bg-[#282828] hover:border-[#CFC5B7] dark:hover:border-[#424242] transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200/60 dark:border-sky-900/40 flex items-center justify-center shrink-0">
                        <Link2 className="h-[18px] w-[18px] text-sky-600 dark:text-sky-400" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#171613] dark:text-[#F3F1EC] truncate">
                          {lnk.title || getHostnameLabel(lnk.url)}
                        </p>
                        <p className="text-[11px] text-[#7D786F] dark:text-[#9E998F] truncate">
                          {getHostnameLabel(lnk.url)}
                        </p>
                      </div>
                    </div>

                    <span className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#F3EFE8] dark:bg-[#2F2F2F] text-[#4A4741] dark:text-[#E5E2DC] group-hover:text-[#171613] dark:group-hover:text-white flex items-center gap-1 shrink-0">
                      <span>Open</span>
                      <ExternalLink className="h-3 w-3" />
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Embedded Comments / Doubts Footer */}
          <div className="px-4 sm:px-5 py-3 bg-[#FAF7F2]/60 dark:bg-[#191919] border-t border-[#F0EAE0] dark:border-[#2A2A2A]">
            <ClassroomCommentsSection
              instituteId={instituteId}
              postId={post.id}
              initialCount={commentCount}
              currentUserId={currentUserId}
              canModerate={canManage}
              themePrimary={themePrimary}
              apiFetch={apiFetch}
              onCountChange={onCommentCountChange}
              embedded
            />
          </div>
        </div>
      )}
    </article>
  );
}

interface FilterOption {
  value: string;
  label: string;
  count?: number;
  icon?: LucideIcon;
}

function FilterDropdown({
  label,
  prefix,
  icon: Icon,
  isActive,
  options,
  value,
  onChange,
  themePrimary,
  searchable = false,
  align = 'left',
  fullWidth = false
}: {
  label: string;
  prefix?: string;
  icon: LucideIcon;
  isActive: boolean;
  options: FilterOption[];
  value: string;
  onChange: (val: string) => void;
  themePrimary: string;
  searchable?: boolean;
  align?: 'left' | 'right';
  fullWidth?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(opt => opt.label.toLowerCase().includes(q));
  }, [options, query]);

  return (
    <div ref={containerRef} className={`relative ${fullWidth ? 'w-full' : ''}`}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`h-9 px-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-all ${
          fullWidth ? 'w-full' : 'max-w-[210px]'
        } ${
          isActive
            ? 'shadow-xs'
            : 'bg-[#FFFFFF] dark:bg-[#232323] border-[#E5DACE] dark:border-[#343434] text-[#4A4741] dark:text-[#D5D0C6] hover:border-[#CFC4B5] dark:hover:border-[#4A4A4A]'
        }`}
        style={
          isActive
            ? {
                backgroundColor: hexToRgba(themePrimary, 0.09),
                borderColor: hexToRgba(themePrimary, 0.35),
                color: themePrimary
              }
            : {}
        }
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          <Icon
            className="h-3.5 w-3.5 shrink-0"
            style={isActive ? { color: themePrimary } : {}}
          />
          {prefix && (
            <span
              className={`text-[11px] font-medium shrink-0 ${
                isActive ? 'opacity-80' : 'text-[#8E8980] dark:text-[#8E8980]'
              }`}
            >
              {prefix}:
            </span>
          )}
          <span className="truncate">{label}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute z-30 mt-1.5 min-w-[220px] max-w-[calc(100vw-2.5rem)] ${
            fullWidth ? 'w-full sm:w-64' : 'w-64'
          } ${
            align === 'right' ? 'right-0' : 'left-0'
          } rounded-2xl bg-[#FFFFFF] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#363636] shadow-[0_12px_32px_rgba(23,22,19,0.12)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)] p-1.5 space-y-1`}
        >
          {searchable && (
            <div className="relative px-1 pt-0.5 pb-1 border-b border-[#F0EAE0] dark:border-[#2F2F2F]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3 w-3 text-[#8E8980]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter options..."
                autoFocus
                className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-[#FAF7F2] dark:bg-[#191919] border border-[#E5DACE] dark:border-[#343434] text-[11px] text-[#171613] dark:text-[#F3F1EC] focus:outline-none"
              />
            </div>
          )}

          <div className="max-h-60 overflow-y-auto space-y-0.5">
            {filteredOptions.length === 0 ? (
              <p className="px-3 py-2 text-[11px] text-[#8E8980] text-center">No matching options</p>
            ) : (
              filteredOptions.map((opt) => {
                const selected = opt.value.toLowerCase() === value.toLowerCase();
                const OptIcon = opt.icon;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full px-2.5 py-2 rounded-xl text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      selected
                        ? 'font-bold'
                        : 'font-medium text-[#3D3A34] dark:text-[#DEDAD2] hover:bg-[#FAF6F0] dark:hover:bg-[#2B2B2B]'
                    }`}
                    style={
                      selected
                        ? {
                            backgroundColor: hexToRgba(themePrimary, 0.1),
                            color: themePrimary
                          }
                        : {}
                    }
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {OptIcon && <OptIcon className="h-3.5 w-3.5 shrink-0 opacity-80" />}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {typeof opt.count === 'number' && (
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                            selected
                              ? ''
                              : 'bg-[#F2ECE3] dark:bg-[#2F2F2F] text-[#6E695F] dark:text-[#A8A39A]'
                          }`}
                          style={
                            selected
                              ? {
                                  backgroundColor: hexToRgba(themePrimary, 0.16),
                                  color: themePrimary
                                }
                              : {}
                          }
                        >
                          {opt.count}
                        </span>
                      )}
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export interface ClassroomFilterBarProps {
  themePrimary: string;
  totalCount: number;
  filteredCount: number;
  typeCounts: { material: number; assignment: number; announcement: number };
  selectedType: string;
  onSelectType: (type: string) => void;
  discoveredSubjects: [string, number][];
  selectedSubject: string;
  onSelectSubject: (subject: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchPlaceholder?: string;
  batches?: Array<{ id: string; name: string }>;
  selectedBatchId?: string;
  onSelectBatch?: (batchId: string) => void;
  allBatchesLabel?: string;
  alwaysShowBatchDropdown?: boolean;
}

export function ClassroomFilterBar({
  themePrimary,
  totalCount,
  filteredCount,
  typeCounts,
  selectedType,
  onSelectType,
  discoveredSubjects,
  selectedSubject,
  onSelectSubject,
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Search notes, assignments, files...',
  batches = [],
  selectedBatchId = 'all',
  onSelectBatch,
  allBatchesLabel = 'All Batches',
  alwaysShowBatchDropdown = false
}: ClassroomFilterBarProps) {
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const showBatchDropdown =
    Boolean(onSelectBatch) && (alwaysShowBatchDropdown ? batches.length > 0 : batches.length > 1);
  const showSubjectDropdown = discoveredSubjects.length > 0;

  const activeBatchName = useMemo(() => {
    if (selectedBatchId === 'all') return allBatchesLabel;
    return batches.find(b => b.id === selectedBatchId)?.name || 'Batch';
  }, [batches, selectedBatchId, allBatchesLabel]);

  const typeLabelMap: Record<string, string> = {
    all: 'All Types',
    material: 'Documents',
    assignment: 'Assignments',
    announcement: 'Announcements'
  };

  const batchOptions: FilterOption[] = useMemo(
    () => [
      { value: 'all', label: allBatchesLabel },
      ...batches.map(b => ({ value: b.id, label: b.name }))
    ],
    [batches, allBatchesLabel]
  );

  const typeOptions: FilterOption[] = useMemo(
    () => [
      { value: 'all', label: 'All Types', count: totalCount, icon: Layers },
      { value: 'material', label: 'Documents', count: typeCounts.material, icon: BookOpen },
      { value: 'assignment', label: 'Assignments', count: typeCounts.assignment, icon: ClipboardList },
      { value: 'announcement', label: 'Announcements', count: typeCounts.announcement, icon: Megaphone }
    ],
    [totalCount, typeCounts]
  );

  const subjectOptions: FilterOption[] = useMemo(
    () => [
      { value: 'all', label: 'All Subjects', count: totalCount },
      ...discoveredSubjects.map(([subj, count]) => ({
        value: subj,
        label: subj,
        count
      }))
    ],
    [discoveredSubjects, totalCount]
  );

  const activeDropdownCount =
    (showBatchDropdown && selectedBatchId !== 'all' ? 1 : 0) +
    (selectedType !== 'all' ? 1 : 0) +
    (selectedSubject !== 'all' ? 1 : 0);

  const hasSearch = searchQuery.trim().length > 0;
  const hasAnyActiveFilter = activeDropdownCount > 0 || hasSearch;

  const handleResetAll = () => {
    if (showBatchDropdown && onSelectBatch) onSelectBatch('all');
    onSelectType('all');
    onSelectSubject('all');
    onSearchChange('');
  };

  const typeDropdownEl = (fullWidth: boolean, align: 'left' | 'right' = 'left') => (
    <FilterDropdown
      label={typeLabelMap[selectedType] || 'All Types'}
      prefix={selectedType === 'all' ? undefined : 'Type'}
      icon={Tag}
      isActive={selectedType !== 'all'}
      options={typeOptions}
      value={selectedType}
      onChange={onSelectType}
      themePrimary={themePrimary}
      align={align}
      fullWidth={fullWidth}
    />
  );

  const subjectDropdownEl = (fullWidth: boolean, align: 'left' | 'right' = 'right') => (
    <FilterDropdown
      label={selectedSubject === 'all' ? 'All Subjects' : selectedSubject}
      prefix={selectedSubject === 'all' ? undefined : 'Subject'}
      icon={BookOpen}
      isActive={selectedSubject !== 'all'}
      options={subjectOptions}
      value={selectedSubject}
      onChange={onSelectSubject}
      themePrimary={themePrimary}
      searchable={discoveredSubjects.length >= 6}
      align={align}
      fullWidth={fullWidth}
    />
  );

  const batchDropdownEl = (fullWidth: boolean) =>
    onSelectBatch ? (
      <FilterDropdown
        label={activeBatchName}
        prefix={selectedBatchId === 'all' ? undefined : 'Batch'}
        icon={Layers}
        isActive={selectedBatchId !== 'all'}
        options={batchOptions}
        value={selectedBatchId}
        onChange={onSelectBatch}
        themePrimary={themePrimary}
        searchable={batches.length >= 6}
        align="left"
        fullWidth={fullWidth}
      />
    ) : null;

  return (
    <div className="rounded-2xl bg-[#FAF7F2] dark:bg-[#181818] border border-[#EDE6DC] dark:border-[#2C2C2C] p-2.5 sm:p-3 space-y-2.5">
      {/* Primary Toolbar Row */}
      <div className="flex items-center gap-2">
        {/* Search Input */}
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8E8980] pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full h-9 pl-8 pr-8 rounded-xl bg-[#FFFFFF] dark:bg-[#232323] border border-[#E5DACE] dark:border-[#343434] text-xs text-[#171613] dark:text-[#F3F1EC] placeholder:text-[#9A948A] focus:outline-none focus:border-[#BFB3A3] dark:focus:border-[#4D4D4D] transition-colors"
          />
          {hasSearch && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-[#8E8980] hover:text-[#171613] dark:hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Desktop / Tablet Dropdown Controls */}
        <div className="hidden sm:flex items-center gap-2 shrink-0">
          {showBatchDropdown && batchDropdownEl(false)}
          {typeDropdownEl(false, showSubjectDropdown ? 'left' : 'right')}
          {showSubjectDropdown && subjectDropdownEl(false, 'right')}
          {hasAnyActiveFilter && (
            <button
              type="button"
              onClick={handleResetAll}
              title="Reset all filters"
              className="h-9 px-2.5 rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FFFFFF] dark:bg-[#232323] text-xs font-semibold text-[#625F58] dark:text-[#B5B0A6] hover:text-[#171613] dark:hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Reset</span>
            </button>
          )}
        </div>

        {/* Mobile Filters Toggle Button */}
        <button
          type="button"
          onClick={() => setMobileFiltersOpen(v => !v)}
          aria-expanded={mobileFiltersOpen}
          className={`flex sm:hidden h-9 px-3 rounded-xl border text-xs font-semibold items-center gap-1.5 shrink-0 cursor-pointer transition-all ${
            mobileFiltersOpen || activeDropdownCount > 0
              ? ''
              : 'bg-[#FFFFFF] dark:bg-[#232323] border-[#E5DACE] dark:border-[#343434] text-[#4A4741] dark:text-[#D5D0C6]'
          }`}
          style={
            mobileFiltersOpen || activeDropdownCount > 0
              ? {
                  backgroundColor: hexToRgba(themePrimary, 0.09),
                  borderColor: hexToRgba(themePrimary, 0.35),
                  color: themePrimary
                }
              : {}
          }
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Filters</span>
          {activeDropdownCount > 0 && (
            <span
              className="px-1.5 py-0.5 rounded-full text-[10px] font-bold text-white leading-none"
              style={{ backgroundColor: themePrimary }}
            >
              {activeDropdownCount}
            </span>
          )}
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-150 ${
              mobileFiltersOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {/* Mobile Collapsible Dropdown Drawer */}
      {mobileFiltersOpen && (
        <div className="sm:hidden pt-2.5 border-t border-[#EAE2D6] dark:border-[#2C2C2C] space-y-2">
          {showBatchDropdown && <div>{batchDropdownEl(true)}</div>}
          <div className={`grid gap-2 ${showSubjectDropdown ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {typeDropdownEl(true, 'left')}
            {showSubjectDropdown && subjectDropdownEl(true, 'right')}
          </div>
          {hasAnyActiveFilter && (
            <button
              type="button"
              onClick={() => {
                handleResetAll();
                setMobileFiltersOpen(false);
              }}
              className="w-full h-8 rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FFFFFF] dark:bg-[#232323] text-[11px] font-semibold text-[#625F58] dark:text-[#B5B0A6] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset all filters</span>
            </button>
          )}
        </div>
      )}

      {/* Active Filter Summary Chips */}
      {hasAnyActiveFilter && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EAE2D6] dark:border-[#2A2A2A]">
          <div className="flex flex-wrap items-center gap-1.5">
            {showBatchDropdown && selectedBatchId !== 'all' && onSelectBatch && (
              <button
                type="button"
                onClick={() => onSelectBatch('all')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-opacity hover:opacity-80"
                style={{
                  backgroundColor: hexToRgba(themePrimary, 0.1),
                  color: themePrimary
                }}
              >
                <span>Batch: {activeBatchName}</span>
                <X className="h-3 w-3" />
              </button>
            )}
            {selectedType !== 'all' && (
              <button
                type="button"
                onClick={() => onSelectType('all')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-opacity hover:opacity-80"
                style={{
                  backgroundColor: hexToRgba(themePrimary, 0.1),
                  color: themePrimary
                }}
              >
                <span>Type: {typeLabelMap[selectedType] || selectedType}</span>
                <X className="h-3 w-3" />
              </button>
            )}
            {selectedSubject !== 'all' && (
              <button
                type="button"
                onClick={() => onSelectSubject('all')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-opacity hover:opacity-80"
                style={{
                  backgroundColor: hexToRgba(themePrimary, 0.1),
                  color: themePrimary
                }}
              >
                <span>Subject: {selectedSubject}</span>
                <X className="h-3 w-3" />
              </button>
            )}
            {hasSearch && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-opacity hover:opacity-80"
                style={{
                  backgroundColor: hexToRgba(themePrimary, 0.1),
                  color: themePrimary
                }}
              >
                <span>Search: &ldquo;{searchQuery.trim()}&rdquo;</span>
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 text-[11px] ml-auto">
            <span className="text-[#7D786F] dark:text-[#9E998F] font-medium">
              Showing {filteredCount} of {totalCount}
            </span>
            <button
              type="button"
              onClick={handleResetAll}
              className="font-semibold underline cursor-pointer text-[#625F58] dark:text-[#C4BFB5] hover:text-[#171613] dark:hover:text-white"
            >
              Clear all
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

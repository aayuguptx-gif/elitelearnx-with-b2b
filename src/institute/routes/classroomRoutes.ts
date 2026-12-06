import type { Express, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { supabase, getSupabaseAdmin, USE_SUPABASE } from '../../lib/supabase';
import { instituteStore } from '../instituteStore';
import type {
  ClassroomAttachment,
  ClassroomAttachmentKind,
  ClassroomExternalLink,
  ClassroomPostType,
  Institute,
  InstituteBatch,
  InstituteClassroomComment,
  InstituteClassroomPost,
  InstituteMember
} from '../instituteTypes';
import type { InstituteSubRouterContext } from './routeContext';

export const CLASSROOM_STORAGE_BUCKET = 'institute-classroom-files';
const CLASSROOM_LOCAL_UPLOAD_DIR = path.join(process.cwd(), 'data', 'classroom_uploads');

export function resolveSafeLocalUploadPath(storagePath: string): string | null {
  if (!storagePath || !storagePath.startsWith('local:')) return null;
  const rel = storagePath.slice('local:'.length).replace(/^\/+/, '');
  const resolved = path.resolve(CLASSROOM_LOCAL_UPLOAD_DIR, rel);
  const baseDir = path.resolve(CLASSROOM_LOCAL_UPLOAD_DIR);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

export function registerClassroomRoutes(app: Express, subCtx: InstituteSubRouterContext): void {
  const { authorizeInstituteAccess, genId } = subCtx;
  // ==========================================================================
  // 13. BATCH CLASSROOM (SUBJECT MATERIALS, ASSIGNMENTS & DOUBT COMMENTS)
  // ==========================================================================

  const CLASSROOM_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file
  let classroomBucketVerified = false;

  const CLASSROOM_ALLOWED_EXTENSIONS = new Set([
    '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif',
    '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.csv', '.txt'
  ]);

  const CLASSROOM_ALLOWED_MIME_TYPES = new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/webp',
    'image/gif',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    'application/csv',
    'text/plain',
    'application/octet-stream'
  ]);

  function sanitizeClassroomFileName(rawName: string): string {
    const base = path.basename(String(rawName || 'document')).replace(/[\0<>:"/\\|?*]+/g, '_').trim();
    const cleaned = base.replace(/\s+/g, '_').slice(0, 120);
    return cleaned || 'document';
  }

  function classifyAttachmentKind(mimeType: string, fileName: string): ClassroomAttachmentKind {
    const mime = String(mimeType || '').toLowerCase();
    const ext = path.extname(String(fileName || '')).toLowerCase();
    if (mime === 'application/pdf' || ext === '.pdf') return 'pdf';
    if (mime.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) return 'image';
    if (mime.includes('word') || ext === '.doc' || ext === '.docx' || ext === '.txt') return 'doc';
    if (mime.includes('presentation') || mime.includes('powerpoint') || ext === '.ppt' || ext === '.pptx') return 'slide';
    if (mime.includes('spreadsheet') || mime.includes('excel') || mime.includes('csv') || ['.xls', '.xlsx', '.csv'].includes(ext)) return 'sheet';
    return 'other';
  }

  function isAllowedClassroomFile(fileName: string, mimeType: string): boolean {
    const ext = path.extname(String(fileName || '')).toLowerCase();
    const mime = String(mimeType || '').toLowerCase().split(';')[0].trim();
    if (!CLASSROOM_ALLOWED_EXTENSIONS.has(ext)) return false;
    if (mime && !CLASSROOM_ALLOWED_MIME_TYPES.has(mime)) return false;
    return true;
  }

  function validateClassroomExternalLinks(rawLinks: any): ClassroomExternalLink[] {
    if (!Array.isArray(rawLinks)) return [];
    const out: ClassroomExternalLink[] = [];
    for (const item of rawLinks.slice(0, 10)) {
      if (!item || typeof item !== 'object') continue;
      const rawUrl = String(item.url || '').trim();
      if (!rawUrl) continue;
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
        const title = String(item.title || parsed.hostname || 'Reference Link').trim().slice(0, 120);
        out.push({
          id: String(item.id || genId('clnk')).slice(0, 64),
          title,
          url: parsed.toString()
        });
      } catch {
        // Skip malformed URLs
      }
    }
    return out;
  }

  function sanitizeClassroomAttachments(rawAttachments: any, instituteId: string): ClassroomAttachment[] {
    if (!Array.isArray(rawAttachments)) return [];
    const out: ClassroomAttachment[] = [];
    for (const att of rawAttachments.slice(0, 15)) {
      if (!att || typeof att !== 'object') continue;
      const storagePath = String(att.storagePath || '').trim();
      const backend: 'supabase' | 'local' = att.storageBackend === 'local' || storagePath.startsWith('local:') ? 'local' : 'supabase';
      const expectedPrefix = backend === 'local' ? `local:${instituteId}/` : `${instituteId}/`;
      if (!storagePath.startsWith(expectedPrefix) || storagePath.includes('..')) {
        continue; // Enforce strict tenant path ownership
      }
      const fileName = sanitizeClassroomFileName(att.fileName || 'file');
      const mimeType = String(att.mimeType || 'application/octet-stream').slice(0, 120);
      if (!isAllowedClassroomFile(fileName, mimeType)) continue;
      const fileSize = Math.max(0, Math.min(CLASSROOM_MAX_FILE_BYTES, Number(att.fileSize || 0)));
      out.push({
        id: String(att.id || genId('catt')).slice(0, 64),
        fileName,
        mimeType,
        fileSize,
        storagePath,
        storageBackend: backend,
        kind: classifyAttachmentKind(mimeType, fileName),
        uploadedAt: String(att.uploadedAt || new Date().toISOString())
      });
    }
    return out;
  }


  async function ensureClassroomStorageBucket(adminClient: any): Promise<void> {
    if (classroomBucketVerified || !adminClient?.storage) return;
    try {
      const { data, error } = await adminClient.storage.getBucket(CLASSROOM_STORAGE_BUCKET);
      if (data && !error) {
        classroomBucketVerified = true;
        return;
      }
      const { error: createErr } = await adminClient.storage.createBucket(CLASSROOM_STORAGE_BUCKET, {
        public: false,
        fileSizeLimit: CLASSROOM_MAX_FILE_BYTES
      });
      if (!createErr || String(createErr.message || '').toLowerCase().includes('already exists')) {
        classroomBucketVerified = true;
      } else {
        console.warn('[Classroom Storage] Could not auto-create bucket:', createErr.message);
      }
    } catch (e: any) {
      console.warn('[Classroom Storage] Bucket check warning:', e?.message || e);
    }
  }

  function getAllowedBatchesForActor(ctx: {
    institute: Institute;
    member: InstituteMember | null;
    userId: string;
    effectiveRole: 'platform_admin' | 'institute_admin' | 'teacher' | 'institute_student';
  }): InstituteBatch[] {
    const allBatches = instituteStore
      .getBatches()
      .filter(b => b.instituteId === ctx.institute.id && !b.archived && b.status !== 'archived');

    if (ctx.effectiveRole === 'platform_admin' || ctx.effectiveRole === 'institute_admin') {
      return allBatches;
    }

    const memberBatchSet = new Set(Array.isArray(ctx.member?.batchIds) ? ctx.member!.batchIds : []);
    if (ctx.effectiveRole === 'teacher') {
      return allBatches.filter(
        b => memberBatchSet.has(b.id) || (Array.isArray(b.teacherIds) && b.teacherIds.includes(ctx.userId))
      );
    }
    return allBatches.filter(
      b => memberBatchSet.has(b.id) || (Array.isArray(b.studentIds) && b.studentIds.includes(ctx.userId))
    );
  }

  // 13a. Generate Signed Upload URL (Supabase Storage primary, local fallback)
  app.post('/api/institute/:instituteId/classroom/upload-url', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      const { batchId, fileName, mimeType = 'application/octet-stream', fileSize = 0 } = req.body || {};
      if (!batchId || !fileName) {
        return res.status(400).json({ success: false, error: 'batchId and fileName are required.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      if (!allowedBatches.some(b => b.id === batchId)) {
        return res.status(403).json({
          success: false,
          error: 'You do not have permission to upload classroom files to this batch.'
        });
      }

      const safeName = sanitizeClassroomFileName(fileName);
      const cleanMime = String(mimeType || 'application/octet-stream').split(';')[0].trim().toLowerCase();
      if (!isAllowedClassroomFile(safeName, cleanMime)) {
        return res.status(400).json({
          success: false,
          error: 'Unsupported file type. Allowed: PDF, Images (PNG/JPG/WEBP), Word, PowerPoint, Excel, CSV, TXT.'
        });
      }

      const sizeNum = Number(fileSize || 0);
      if (sizeNum > CLASSROOM_MAX_FILE_BYTES) {
        return res.status(400).json({
          success: false,
          error: 'File exceeds the 25 MB maximum upload size.'
        });
      }

      const attachmentId = genId('catt');
      const relativeStoragePath = `${ctx.institute.id}/${batchId}/${attachmentId}_${safeName}`;
      const kind = classifyAttachmentKind(cleanMime, safeName);

      const adminClient = USE_SUPABASE ? getSupabaseAdmin() : null;
      if (adminClient?.storage) {
        await ensureClassroomStorageBucket(adminClient);
        const { data, error } = await adminClient.storage
          .from(CLASSROOM_STORAGE_BUCKET)
          .createSignedUploadUrl(relativeStoragePath);
        if (!error && data?.signedUrl && data?.token) {
          return res.json({
            success: true,
            mode: 'supabase',
            bucket: CLASSROOM_STORAGE_BUCKET,
            attachmentId,
            fileName: safeName,
            mimeType: cleanMime || 'application/octet-stream',
            storagePath: data.path || relativeStoragePath,
            signedUrl: data.signedUrl,
            token: data.token,
            kind
          });
        }
        console.warn('[Classroom Upload URL] Supabase signed upload fallback to local:', error?.message);
      }

      const localStoragePath = `local:${relativeStoragePath}`;
      return res.json({
        success: true,
        mode: 'local',
        attachmentId,
        fileName: safeName,
        mimeType: cleanMime || 'application/octet-stream',
        storagePath: localStoragePath,
        uploadUrl: `/api/institute/${ctx.institute.id}/classroom/upload-local`,
        kind
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to prepare file upload.' });
    }
  });

  // 13b. Local Disk Upload Fallback (when Supabase admin storage is unavailable)
  app.post('/api/institute/:instituteId/classroom/upload-local', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      const { storagePath, fileBase64, mimeType = '', fileName = '' } = req.body || {};
      if (!storagePath || !fileBase64 || typeof storagePath !== 'string' || typeof fileBase64 !== 'string') {
        return res.status(400).json({ success: false, error: 'storagePath and fileBase64 are required.' });
      }
      if (!storagePath.startsWith(`local:${ctx.institute.id}/`)) {
        return res.status(403).json({ success: false, error: 'Invalid tenant storage path.' });
      }
      const targetPath = resolveSafeLocalUploadPath(storagePath);
      if (!targetPath) {
        return res.status(400).json({ success: false, error: 'Unsafe storage path.' });
      }

      const safeName = sanitizeClassroomFileName(fileName || path.basename(targetPath));
      if (!isAllowedClassroomFile(safeName, mimeType)) {
        return res.status(400).json({ success: false, error: 'Unsupported file type.' });
      }

      const cleanB64 = fileBase64.includes(',') ? fileBase64.split(',').pop()! : fileBase64;
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length === 0 || buf.length > CLASSROOM_MAX_FILE_BYTES) {
        return res.status(400).json({ success: false, error: 'Invalid or oversized file payload (max 25 MB).' });
      }

      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, buf);
      return res.json({ success: true, storagePath, fileSize: buf.length });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Local file upload failed.' });
    }
  });

  // 13c. List Classroom Posts (Role-scoped, Subject/Batch/Type/Search Filterable)
  app.get('/api/institute/:instituteId/classroom/posts', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);

      const allowedBatches = getAllowedBatchesForActor(ctx);
      const allowedBatchMap = new Map(allowedBatches.map(b => [b.id, b]));

      const filterBatchId = String(req.query.batchId || '').trim();
      const filterSubject = String(req.query.subject || '').trim().toLowerCase();
      const filterPostType = String(req.query.postType || '').trim();
      const searchQ = String(req.query.search || '').trim().toLowerCase();

      const allPosts = instituteStore.getClassroomPosts().filter(p => {
        if (p.instituteId !== ctx.institute.id) return false;
        if (!allowedBatchMap.has(p.batchId)) return false;
        if (p.status === 'archived') return false;
        if (ctx.effectiveRole === 'institute_student') {
          return p.status === 'published';
        }
        if (ctx.effectiveRole === 'teacher' && p.status === 'draft') {
          return p.createdByUserId === ctx.userId;
        }
        return true;
      });

      const batchScopedPosts = filterBatchId && filterBatchId !== 'all'
        ? allPosts.filter(p => p.batchId === filterBatchId)
        : allPosts;

      const subjectSet = new Set<string>();
      for (const p of batchScopedPosts) {
        if (p.subject && p.subject.trim()) subjectSet.add(p.subject.trim());
      }
      const subjects = Array.from(subjectSet).sort((a, b) => a.localeCompare(b));

      const filteredPosts = batchScopedPosts.filter(p => {
        if (filterSubject && filterSubject !== 'all' && p.subject.trim().toLowerCase() !== filterSubject) {
          return false;
        }
        if (filterPostType && filterPostType !== 'all' && p.postType !== filterPostType) {
          return false;
        }
        if (searchQ) {
          const haystack = [
            p.title,
            p.subject,
            p.bodyText,
            p.createdByName,
            ...(p.attachments || []).map(a => a.fileName),
            ...(p.links || []).map(l => l.title)
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(searchQ)) return false;
        }
        return true;
      });

      filteredPosts.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      const allComments = instituteStore.getClassroomComments().filter(c => c.instituteId === ctx.institute.id);
      const commentCountByPost = new Map<string, number>();
      for (const c of allComments) {
        commentCountByPost.set(c.postId, (commentCountByPost.get(c.postId) || 0) + 1);
      }

      const enrichedPosts = filteredPosts.map(p => ({
        ...p,
        batchName: allowedBatchMap.get(p.batchId)?.name || p.batchName || 'Batch',
        commentCount: commentCountByPost.get(p.id) || 0
      }));

      return res.json({
        success: true,
        posts: enrichedPosts,
        subjects,
        batches: allowedBatches.map(b => ({
          id: b.id,
          name: b.name,
          courseOrSubject: b.courseOrSubject || b.subject || ''
        }))
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to load classroom posts.' });
    }
  });

  // 13d. Create & Publish (or Draft) Classroom Post across 1 or more batches
  app.post('/api/institute/:instituteId/classroom/posts', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      const {
        batchIds,
        batchId,
        subject,
        postType = 'material',
        title,
        bodyText = '',
        attachments = [],
        links = [],
        dueDate = null,
        isPinned = false,
        status = 'published'
      } = req.body || {};

      const targetBatchIds: string[] = Array.isArray(batchIds) && batchIds.length > 0
        ? Array.from(new Set(batchIds.map((id: any) => String(id).trim()).filter(Boolean)))
        : (batchId ? [String(batchId).trim()] : []);

      if (targetBatchIds.length === 0) {
        return res.status(400).json({ success: false, error: 'Select at least one target batch.' });
      }

      const cleanSubject = String(subject || '').trim().slice(0, 80);
      const cleanTitle = String(title || '').trim().slice(0, 200);
      if (!cleanSubject) {
        return res.status(400).json({ success: false, error: 'Subject is required.' });
      }
      if (!cleanTitle) {
        return res.status(400).json({ success: false, error: 'Title is required.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      const allowedBatchMap = new Map(allowedBatches.map(b => [b.id, b]));
      for (const bId of targetBatchIds) {
        if (!allowedBatchMap.has(bId)) {
          return res.status(403).json({
            success: false,
            error: 'You can only publish to your assigned active batches.'
          });
        }
      }

      const validPostType: ClassroomPostType = ['material', 'assignment', 'announcement'].includes(postType)
        ? postType
        : 'material';
      const validStatus: 'published' | 'draft' = status === 'draft' ? 'draft' : 'published';
      const cleanAttachments = sanitizeClassroomAttachments(attachments, ctx.institute.id);
      const cleanLinks = validateClassroomExternalLinks(links);
      let cleanDueDate: string | null = null;
      if (dueDate) {
        const d = new Date(dueDate);
        if (!isNaN(d.getTime())) cleanDueDate = d.toISOString();
      }

      const nowIso = new Date().toISOString();
      const authorName = ctx.member?.name || ctx.userObj?.name || 'Instructor';
      const createdPosts: InstituteClassroomPost[] = [];

      for (const bId of targetBatchIds) {
        const post: InstituteClassroomPost = {
          id: genId('cpost'),
          instituteId: ctx.institute.id,
          batchId: bId,
          batchName: allowedBatchMap.get(bId)?.name || 'Batch',
          subject: cleanSubject,
          postType: validPostType,
          title: cleanTitle,
          bodyText: String(bodyText || '').trim().slice(0, 15000),
          attachments: cleanAttachments.map(a => ({ ...a })),
          links: cleanLinks.map(l => ({ ...l })),
          dueDate: cleanDueDate,
          isPinned: Boolean(isPinned),
          status: validStatus,
          createdByUserId: ctx.userId,
          createdByName: authorName,
          createdByRole: ctx.effectiveRole,
          createdAt: nowIso,
          updatedAt: nowIso
        };
        instituteStore.upsertClassroomPost(post);
        createdPosts.push(post);
      }

      await instituteStore.flushClassroomOnly();

      return res.json({
        success: true,
        posts: createdPosts.map(p => ({ ...p, commentCount: 0 }))
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to publish classroom post.' });
    }
  });

  // 13e. Update / Pin / Publish Draft Classroom Post
  app.patch('/api/institute/:instituteId/classroom/posts/:postId', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);
      const existing = instituteStore
        .getClassroomPosts()
        .find(p => p.id === req.params.postId && p.instituteId === ctx.institute.id);

      if (!existing) {
        return res.status(404).json({ success: false, error: 'Classroom post not found.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      if (!allowedBatches.some(b => b.id === existing.batchId)) {
        return res.status(403).json({ success: false, error: 'You do not have permission to edit posts in this batch.' });
      }

      const body = req.body || {};
      const updated: InstituteClassroomPost = {
        ...existing,
        subject: body.subject !== undefined ? String(body.subject).trim().slice(0, 80) || existing.subject : existing.subject,
        postType: body.postType && ['material', 'assignment', 'announcement'].includes(body.postType)
          ? body.postType
          : existing.postType,
        title: body.title !== undefined ? String(body.title).trim().slice(0, 200) || existing.title : existing.title,
        bodyText: body.bodyText !== undefined ? String(body.bodyText).trim().slice(0, 15000) : existing.bodyText,
        attachments: body.attachments !== undefined
          ? sanitizeClassroomAttachments(body.attachments, ctx.institute.id)
          : existing.attachments,
        links: body.links !== undefined
          ? validateClassroomExternalLinks(body.links)
          : existing.links,
        dueDate: body.dueDate === null || body.dueDate === ''
          ? null
          : (body.dueDate !== undefined && !isNaN(new Date(body.dueDate).getTime())
              ? new Date(body.dueDate).toISOString()
              : existing.dueDate),
        isPinned: body.isPinned !== undefined ? Boolean(body.isPinned) : existing.isPinned,
        status: body.status && ['published', 'draft', 'archived'].includes(body.status) ? body.status : existing.status,
        updatedAt: new Date().toISOString()
      };

      instituteStore.upsertClassroomPost(updated);
      await instituteStore.flushClassroomOnly();

      const commentCount = instituteStore
        .getClassroomComments()
        .filter(c => c.postId === updated.id && c.instituteId === ctx.institute.id).length;

      return res.json({
        success: true,
        post: { ...updated, commentCount }
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to update classroom post.' });
    }
  });

  // 13f. Delete Classroom Post (and best-effort clean up orphaned storage objects)
  app.delete('/api/institute/:instituteId/classroom/posts/:postId', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);
      const existing = instituteStore
        .getClassroomPosts()
        .find(p => p.id === req.params.postId && p.instituteId === ctx.institute.id);

      if (!existing) {
        return res.status(404).json({ success: false, error: 'Classroom post not found.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      if (!allowedBatches.some(b => b.id === existing.batchId)) {
        return res.status(403).json({ success: false, error: 'You do not have permission to delete posts in this batch.' });
      }

      const removed = instituteStore.deleteClassroomPost(ctx.institute.id, existing.id);
      if (!removed) {
        return res.status(404).json({ success: false, error: 'Classroom post not found.' });
      }
      await instituteStore.flushClassroomOnly();

      // Only delete physical file objects if no other post (e.g. multi-batch publish) references the same path
      const remainingPaths = new Set<string>();
      for (const p of instituteStore.getClassroomPosts()) {
        for (const a of p.attachments || []) {
          remainingPaths.add(a.storagePath);
        }
      }

      const supabasePathsToDelete: string[] = [];
      for (const att of removed.attachments || []) {
        if (remainingPaths.has(att.storagePath)) continue;
        if (att.storageBackend === 'local' || att.storagePath.startsWith('local:')) {
          const diskPath = resolveSafeLocalUploadPath(att.storagePath);
          if (diskPath && fs.existsSync(diskPath)) {
            try { fs.unlinkSync(diskPath); } catch (_) {}
          }
        } else {
          supabasePathsToDelete.push(att.storagePath);
        }
      }

      if (supabasePathsToDelete.length > 0 && USE_SUPABASE) {
        const adminClient = getSupabaseAdmin();
        if (adminClient?.storage) {
          await adminClient.storage.from(CLASSROOM_STORAGE_BUCKET).remove(supabasePathsToDelete).catch(() => {});
        }
      }

      return res.json({ success: true, message: 'Classroom post deleted.' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to delete classroom post.' });
    }
  });

  // 13g. Get Authorized Signed View / Download URL for an Attachment
  app.get(
    '/api/institute/:instituteId/classroom/posts/:postId/attachments/:attachmentId/url',
    async (req: Request, res: Response) => {
      try {
        const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
          'platform_admin',
          'institute_admin',
          'teacher',
          'institute_student'
        ]);
        if (!ctx) return;

        await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);
        const post = instituteStore
          .getClassroomPosts()
          .find(p => p.id === req.params.postId && p.instituteId === ctx.institute.id);

        if (!post || post.status === 'archived') {
          return res.status(404).json({ success: false, error: 'Classroom post not found.' });
        }
        if (ctx.effectiveRole === 'institute_student' && post.status !== 'published') {
          return res.status(403).json({ success: false, error: 'This post is not published yet.' });
        }

        const allowedBatches = getAllowedBatchesForActor(ctx);
        if (!allowedBatches.some(b => b.id === post.batchId)) {
          return res.status(403).json({ success: false, error: 'You do not have access to this batch resource.' });
        }

        const attachment = (post.attachments || []).find(a => a.id === req.params.attachmentId);
        if (!attachment) {
          return res.status(404).json({ success: false, error: 'Attachment not found.' });
        }

        const forceDownload = req.query.download === '1' || req.query.download === 'true';

        if (attachment.storageBackend === 'local' || attachment.storagePath.startsWith('local:')) {
          return res.json({
            success: true,
            mode: 'local',
            url: `/api/institute/${ctx.institute.id}/classroom/posts/${post.id}/attachments/${attachment.id}/file${forceDownload ? '?download=1' : ''}`,
            fileName: attachment.fileName,
            mimeType: attachment.mimeType,
            kind: attachment.kind
          });
        }

        const adminClient = USE_SUPABASE ? getSupabaseAdmin() : null;
        if (!adminClient?.storage) {
          return res.status(503).json({ success: false, error: 'Cloud file storage is currently unavailable.' });
        }

        const options = forceDownload ? { download: attachment.fileName } : undefined;
        const { data, error } = await adminClient.storage
          .from(CLASSROOM_STORAGE_BUCKET)
          .createSignedUrl(attachment.storagePath, 600, options);

        if (error || !data?.signedUrl) {
          return res.status(500).json({ success: false, error: error?.message || 'Could not generate download link.' });
        }

        return res.json({
          success: true,
          mode: 'supabase',
          url: data.signedUrl,
          fileName: attachment.fileName,
          mimeType: attachment.mimeType,
          kind: attachment.kind
        });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err.message || 'Failed to resolve attachment URL.' });
      }
    }
  );

  // 13h. Local Fallback File Streaming Route
  app.get(
    '/api/institute/:instituteId/classroom/posts/:postId/attachments/:attachmentId/file',
    async (req: Request, res: Response) => {
      try {
        const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
          'platform_admin',
          'institute_admin',
          'teacher',
          'institute_student'
        ]);
        if (!ctx) return;

        const post = instituteStore
          .getClassroomPosts()
          .find(p => p.id === req.params.postId && p.instituteId === ctx.institute.id);
        if (!post || (ctx.effectiveRole === 'institute_student' && post.status !== 'published')) {
          return res.status(404).json({ success: false, error: 'Post not found.' });
        }

        const allowedBatches = getAllowedBatchesForActor(ctx);
        if (!allowedBatches.some(b => b.id === post.batchId)) {
          return res.status(403).json({ success: false, error: 'Access denied.' });
        }

        const attachment = (post.attachments || []).find(a => a.id === req.params.attachmentId);
        if (!attachment) {
          return res.status(404).json({ success: false, error: 'Attachment not found.' });
        }

        const diskPath = resolveSafeLocalUploadPath(attachment.storagePath);
        if (!diskPath || !fs.existsSync(diskPath)) {
          return res.status(404).json({ success: false, error: 'Uploaded file not found on server.' });
        }

        const forceDownload = req.query.download === '1' || req.query.download === 'true';
        res.setHeader('Content-Type', attachment.mimeType || 'application/octet-stream');
        res.setHeader(
          'Content-Disposition',
          `${forceDownload ? 'attachment' : 'inline'}; filename="${encodeURIComponent(attachment.fileName)}"`
        );
        return res.sendFile(diskPath);
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err.message || 'Failed to stream file.' });
      }
    }
  );

  // 13i. List Class Comments / Doubts for a Post
  app.get('/api/institute/:instituteId/classroom/posts/:postId/comments', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);
      const post = instituteStore
        .getClassroomPosts()
        .find(p => p.id === req.params.postId && p.instituteId === ctx.institute.id);

      if (!post || post.status === 'archived') {
        return res.status(404).json({ success: false, error: 'Classroom post not found.' });
      }
      if (ctx.effectiveRole === 'institute_student' && post.status !== 'published') {
        return res.status(403).json({ success: false, error: 'Post is not published.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      if (!allowedBatches.some(b => b.id === post.batchId)) {
        return res.status(403).json({ success: false, error: 'You do not have access to this batch.' });
      }

      const comments = instituteStore
        .getClassroomComments()
        .filter(c => c.instituteId === ctx.institute.id && c.postId === post.id)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

      return res.json({ success: true, comments });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to load comments.' });
    }
  });

  // 13j. Add Class Comment / Doubt Reply
  app.post('/api/institute/:instituteId/classroom/posts/:postId/comments', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);
      const post = instituteStore
        .getClassroomPosts()
        .find(p => p.id === req.params.postId && p.instituteId === ctx.institute.id);

      if (!post || post.status === 'archived') {
        return res.status(404).json({ success: false, error: 'Classroom post not found.' });
      }
      if (ctx.effectiveRole === 'institute_student' && post.status !== 'published') {
        return res.status(403).json({ success: false, error: 'Cannot comment on an unpublished draft.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      if (!allowedBatches.some(b => b.id === post.batchId)) {
        return res.status(403).json({ success: false, error: 'You do not have access to this batch.' });
      }

      const cleanBody = String(req.body?.body || '').trim().slice(0, 2000);
      if (!cleanBody) {
        return res.status(400).json({ success: false, error: 'Comment text cannot be empty.' });
      }

      const comment: InstituteClassroomComment = {
        id: genId('ccom'),
        instituteId: ctx.institute.id,
        postId: post.id,
        batchId: post.batchId,
        authorUserId: ctx.userId,
        authorName: ctx.member?.name || ctx.userObj?.name || 'Member',
        authorRole: ctx.effectiveRole,
        body: cleanBody,
        createdAt: new Date().toISOString()
      };

      instituteStore.addClassroomComment(comment);
      await instituteStore.flushClassroomOnly();

      return res.json({ success: true, comment });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to post comment.' });
    }
  });

  // 13k. Delete Class Comment (Author or Batch Teacher/Admin Moderation)
  app.delete('/api/institute/:instituteId/classroom/comments/:commentId', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);
      const comment = instituteStore
        .getClassroomComments()
        .find(c => c.id === req.params.commentId && c.instituteId === ctx.institute.id);

      if (!comment) {
        return res.status(404).json({ success: false, error: 'Comment not found.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      if (!allowedBatches.some(b => b.id === comment.batchId)) {
        return res.status(403).json({ success: false, error: 'You do not have access to this batch.' });
      }

      const isAuthor = comment.authorUserId === ctx.userId;
      const isModerator =
        ctx.effectiveRole === 'platform_admin' ||
        ctx.effectiveRole === 'institute_admin' ||
        ctx.effectiveRole === 'teacher';

      if (!isAuthor && !isModerator) {
        return res.status(403).json({ success: false, error: 'You can only delete your own comments.' });
      }

      instituteStore.deleteClassroomComment(ctx.institute.id, comment.id);
      await instituteStore.flushClassroomOnly();

      return res.json({ success: true, message: 'Comment deleted.' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to delete comment.' });
    }
  });

}

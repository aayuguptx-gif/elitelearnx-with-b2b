import dotenv from 'dotenv';
dotenv.config();

import fs from 'fs';
import path from 'path';
import { supabase, supabaseAdmin, USE_SUPABASE } from '../lib/supabase';

async function migrate() {
  console.log('--- STARTING B2B INSTITUTE SUPABASE MIGRATION ---');
  const client = supabaseAdmin || supabase;
  if (!client) {
    console.error('No Supabase client configured.');
    process.exit(1);
  }

  const dbPath = path.join(process.cwd(), 'data', 'institute_db.json');
  if (!fs.existsSync(dbPath)) {
    console.error('institute_db.json not found at:', dbPath);
    process.exit(1);
  }

  const raw = fs.readFileSync(dbPath, 'utf-8');
  const data = JSON.parse(raw);

  const tablesToMigrate: Array<{
    name: string;
    key: string;
    records: any[];
    transform?: (r: any) => any;
  }> = [
    {
      name: 'institutes',
      key: 'id',
      records: data.institutes || [],
      transform: (i) => ({
        id: String(i.id),
        name: String(i.name || ''),
        code: String(i.code || '').toUpperCase(),
        type: i.type || 'coaching',
        status: i.status || 'pending',
        is_verified: Boolean(i.isVerified),
        owner_user_id: String(i.ownerUserId || ''),
        owner_name: i.ownerName || '',
        contact_email: String(i.contactEmail || ''),
        contact_phone: i.contactPhone || '',
        city: i.city || '',
        state: i.state || '',
        branding: i.branding || {},
        pricing: i.pricing || {},
        onboarding: i.onboarding || {},
        onboarding_completed: Boolean(i.onboardingCompleted),
        feature_flags: i.featureFlags || {},
        default_student_password: (i.defaultStudentPassword && i.defaultStudentPassword !== 'Student@123') ? i.defaultStudentPassword : '',
        default_teacher_password: (i.defaultTeacherPassword && i.defaultTeacherPassword !== 'Teacher@123') ? i.defaultTeacherPassword : '',
        wallet_balance_inr: Number(i.walletBalanceInr || 0),
        seat_limit: Number(i.seatLimit || 500),
        allow_student_b2c_generation: Boolean(i.pricing?.allowStudentB2cGeneration),
        rejection_reason: i.rejectionReason || null,
        approved_at: i.approvedAt || null,
        approved_by: i.approvedBy || null,
        rejected_at: i.rejectedAt || null,
        rejected_by: i.rejectedBy || null,
        submitted_at: i.submittedAt || i.createdAt || new Date().toISOString(),
        created_at: i.createdAt || new Date().toISOString(),
        updated_at: i.updatedAt || new Date().toISOString()
      })
    },
    {
      name: 'institute_batches',
      key: 'id',
      records: data.batches || [],
      transform: (b) => ({
        id: String(b.id),
        institute_id: String(b.instituteId),
        name: String(b.name || ''),
        code: b.code || '',
        grade_or_course: b.gradeOrCourse || '',
        subject: b.subject || '',
        academic_year: b.academicYear || '2026-27',
        schedule_summary: b.scheduleSummary || '',
        teacher_ids: Array.isArray(b.teacherIds) ? b.teacherIds : [],
        student_count: Number(b.studentCount || 0),
        min_students_to_activate: Number(b.minStudentsToActivate || 20),
        archived: Boolean(b.archived),
        created_at: b.createdAt || new Date().toISOString(),
        updated_at: b.updatedAt || new Date().toISOString()
      })
    },
    {
      name: 'institute_members',
      key: 'id',
      records: data.members || [],
      transform: (m) => ({
        id: String(m.id),
        institute_id: String(m.instituteId),
        user_id: String(m.userId),
        role: m.role || 'institute_student',
        status: m.status || 'active',
        login_id: String(m.loginId || ''),
        roll_number: m.rollNumber || m.enrollmentRef || '',
        full_name: String(m.name || 'Member'),
        email: String(m.email || ''),
        phone: m.phone || '',
        parent_phone: m.parentPhone || '',
        batch_ids: Array.isArray(m.batchIds) ? m.batchIds : [],
        folder_ids: Array.isArray(m.folderIds) ? m.folderIds : [],
        plan_duration_months: m.planDurationMonths || 3,
        must_reset_password: Boolean(m.mustResetPassword),
        created_at: m.createdAt || new Date().toISOString(),
        updated_at: m.updatedAt || new Date().toISOString()
      })
    },
    {
      name: 'institute_folders',
      key: 'id',
      records: data.folders || [],
      transform: (f) => ({
        id: String(f.id),
        institute_id: String(f.instituteId),
        name: String(f.name || ''),
        subject: f.subject || '',
        parent_folder_id: f.parentFolderId || null,
        created_by: f.createdBy || '',
        created_at: f.createdAt || new Date().toISOString()
      })
    },
    {
      name: 'institute_master_contents',
      key: 'id',
      records: data.masterContents || [],
      transform: (mc) => ({
        id: String(mc.id),
        institute_id: String(mc.instituteId),
        folder_id: mc.folderId || null,
        title: String(mc.title || ''),
        subject: mc.subject || '',
        topic: mc.topic || '',
        language: mc.language || 'English',
        content_type: mc.contentType || 'notes',
        version: Number(mc.version || 1),
        version_history: Array.isArray(mc.versionHistory) ? mc.versionHistory : [],
        source_note_id: mc.sourceNoteId || null,
        payload: mc.contentPayload || mc.payload || {},
        status: mc.status || 'active',
        ai_generation_count: Number(mc.aiGenerationCount || 1),
        credits_charged: Number(mc.creditsCharged || 1),
        created_by: String(mc.createdByUserId || mc.createdBy || ''),
        created_by_name: mc.createdByName || '',
        created_at: mc.createdAt || new Date().toISOString(),
        updated_at: mc.updatedAt || new Date().toISOString()
      })
    },
    {
      name: 'institute_assignments',
      key: 'id',
      records: data.assignments || [],
      transform: (a) => ({
        id: String(a.id),
        institute_id: String(a.instituteId),
        master_content_id: String(a.masterContentId || a.id),
        master_content_version: Number(a.masterContentVersion || 1),
        batch_ids: Array.isArray(a.batchIds) ? a.batchIds : [],
        student_user_ids: Array.isArray(a.studentUserIds) ? a.studentUserIds : [],
        due_date: a.dueDate || null,
        instructions: a.instructions || '',
        published: Boolean(a.published !== false),
        assigned_by: String(a.assignedByUserId || a.assignedBy || ''),
        assigned_by_name: a.assignedByName || '',
        created_at: a.createdAt || new Date().toISOString()
      })
    },
    {
      name: 'institute_student_progress',
      key: 'id',
      records: data.studentProgress || [],
      transform: (sp) => ({
        id: String(sp.id),
        institute_id: String(sp.instituteId),
        assignment_id: String(sp.assignmentId),
        master_content_id: String(sp.masterContentId),
        student_user_id: String(sp.studentUserId),
        status: sp.status || (sp.completionStatus === 'completed' ? 'completed' : 'not_started'),
        progress_percent: Number(sp.progressPercent || (sp.completionStatus === 'completed' ? 100 : 0)),
        personal_notes: sp.personalNotes || '',
        added_to_workspace: Boolean(sp.addedToWorkspace),
        last_accessed_at: sp.lastStudiedAt || sp.lastAccessedAt || new Date().toISOString(),
        completed_at: sp.completedAt || null
      })
    },
    {
      name: 'institute_scheduled_exams',
      key: 'id',
      records: data.exams || [],
      transform: (e) => ({
        id: String(e.id),
        institute_id: String(e.instituteId),
        title: String(e.title || ''),
        subject: e.subject || '',
        total_marks: Number(e.totalMarks || 100),
        duration_minutes: Number(e.durationMinutes || 60),
        deadline_at: e.deadlineAt || null,
        questions: Array.isArray(e.questions) ? e.questions : [],
        batch_ids: Array.isArray(e.batchIds) ? e.batchIds : [],
        status: e.status || 'scheduled',
        created_by: String(e.createdByUserId || e.createdBy || ''),
        created_at: e.createdAt || new Date().toISOString()
      })
    },
    {
      name: 'institute_exam_attempts',
      key: 'id',
      records: data.examAttempts || [],
      transform: (ea) => ({
        id: String(ea.id),
        exam_id: String(ea.examId),
        institute_id: String(ea.instituteId),
        student_user_id: String(ea.studentUserId),
        student_name: ea.studentName || '',
        login_id: ea.studentLoginId || ea.loginId || '',
        score: Number(ea.marksObtained || ea.score || 0),
        total_marks: Number(ea.totalMarks || 100),
        accuracy_percent: Number(ea.percentage || ea.accuracyPercent || 0),
        correct_count: Number(ea.correctCount || 0),
        wrong_count: Number(ea.wrongCount || 0),
        unanswered_count: Number(ea.unansweredCount || 0),
        answers: ea.answers || {},
        weak_topics: Array.isArray(ea.weakTopics) ? ea.weakTopics : [],
        xp_awarded: Number(ea.xpAwarded || 0),
        status: ea.status || 'submitted',
        submitted_at: ea.submittedAt || null,
        created_at: ea.createdAt || new Date().toISOString()
      })
    },
    {
      name: 'institute_notices',
      key: 'id',
      records: data.notices || [],
      transform: (n) => ({
        id: String(n.id),
        institute_id: String(n.instituteId),
        title: String(n.title || ''),
        content: String(n.content || n.body || ''),
        target_role: n.targetRole || 'all',
        target_batch_ids: Array.isArray(n.targetBatchIds) ? n.targetBatchIds : [],
        priority: n.priority || 'normal',
        created_by_name: n.createdByName || '',
        created_at: n.createdAt || new Date().toISOString()
      })
    },
    {
      name: 'institute_timetable',
      key: 'id',
      records: data.timetable || [],
      transform: (t) => ({
        id: String(t.id),
        institute_id: String(t.instituteId),
        batch_id: t.batchId || null,
        day_of_week: t.dayOfWeek || 'Monday',
        start_time: t.startTime || '',
        end_time: t.endTime || '',
        subject: t.subject || '',
        teacher_name: t.teacherName || '',
        room: t.room || t.roomOrLink || '',
        created_at: t.createdAt || new Date().toISOString()
      })
    },
    {
      name: 'institute_wallet_transactions',
      key: 'id',
      records: data.walletTransactions || [],
      transform: (w) => ({
        id: String(w.id),
        institute_id: String(w.instituteId),
        type: w.type || 'topup',
        amount_inr: Number(w.amount || w.amountInr || 0),
        balance_after_inr: Number(w.balanceAfter || w.balanceAfterInr || 0),
        description: String(w.description || ''),
        created_at: w.createdAt || new Date().toISOString()
      })
    }
  ];

  for (const t of tablesToMigrate) {
    if (t.records.length === 0) {
      console.log(`[${t.name}] No records to migrate.`);
      continue;
    }
    const cleanRows = t.records.map(r => (t.transform ? t.transform(r) : r));
    console.log(`[${t.name}] Upserting ${cleanRows.length} records into Supabase...`);
    const { data: upserted, error } = await client
      .from(t.name)
      .upsert(cleanRows, { onConflict: t.key });

    if (error) {
      console.error(`[${t.name}] FAILED: ${error.message} (code: ${error.code})`);
    } else {
      console.log(`[${t.name}] SUCCESS: ${cleanRows.length} records synced to Supabase.`);
    }
  }

  console.log('--- B2B INSTITUTE SUPABASE MIGRATION FINISHED ---');
}

migrate().catch(console.error);

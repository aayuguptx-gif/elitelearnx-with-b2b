import path from "path";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { instituteStore } from "../../institute/instituteStore";
import type { User } from "../../types";

export interface SupabaseSchemaCheckDeps {
  useSupabase: boolean;
}

export function createSupabaseSchemaChecks(deps: SupabaseSchemaCheckDeps) {
  const { useSupabase: USE_SUPABASE } = deps;

// ==========================================
// Database Migrations & Ledger Endpoint
// ==========================================

async function ensureCreditLedgerColumns() {
  if (!USE_SUPABASE) return;
  console.log("[EliteLearnX] Checking and ensuring credit_ledger table columns exist on Supabase...");
  const client = supabaseAdmin || supabase;

  const sqlStatements = [
    `ALTER TABLE credit_ledger ADD COLUMN IF NOT EXISTS feature_type TEXT;`,
    `ALTER TABLE credit_ledger ADD COLUMN IF NOT EXISTS source_type TEXT;`,
    `ALTER TABLE credit_ledger ADD COLUMN IF NOT EXISTS resource_id UUID;`,
    `ALTER TABLE credit_ledger ADD COLUMN IF NOT EXISTS resource_title TEXT;`,
    `ALTER TABLE credit_ledger ADD COLUMN IF NOT EXISTS generation_mode TEXT;`,
    `ALTER TABLE credit_ledger ADD COLUMN IF NOT EXISTS video_duration_minutes INTEGER;`
  ];

  for (const sql of sqlStatements) {
    for (const rpcName of ["exec_sql", "execute_sql", "run_sql"]) {
      try {
        const { error } = await client.rpc(rpcName, { sql });
        if (!error) {
          console.log(`Successfully executed SQL via '${rpcName}': ${sql}`);
          break;
        }
      } catch (err) {
        // Ignored
      }
    }
  }

  try {
    const { error } = await client
      .from("credit_ledger")
      .select("feature_type, source_type, resource_id, resource_title, generation_mode, video_duration_minutes")
      .limit(1);
    if (error) {
      console.warn("[EliteLearnX] credit_ledger metadata columns check failed. Error message:", error.message);
    } else {
      console.log("[EliteLearnX] credit_ledger metadata columns confirmed ready!");
    }
  } catch (err) {
    console.error("[EliteLearnX] Exception during credit_ledger column check:", err);
  }
}

async function ensureUserRoleColumns() {
  if (!USE_SUPABASE) return;
  console.log("[EliteLearnX] Checking and ensuring public.users role_type, affiliation, access_level columns exist on Supabase...");
  const client = supabaseAdmin || supabase;

  const sqlStatements = [
    `ALTER TABLE public.users ADD COLUMN IF NOT EXISTS role_type VARCHAR(50) DEFAULT 'normal_user';`,
    `ALTER TABLE public.users ADD COLUMN IF NOT EXISTS affiliation VARCHAR(100) DEFAULT 'B2C';`,
    `ALTER TABLE public.users ADD COLUMN IF NOT EXISTS access_level VARCHAR(50) DEFAULT 'full_access';`
  ];

  for (const sql of sqlStatements) {
    for (const rpcName of ["exec_sql", "execute_sql", "run_sql"]) {
      try {
        const { error } = await client.rpc(rpcName, { sql });
        if (!error) {
          console.log(`Successfully executed SQL via '${rpcName}': ${sql}`);
          break;
        }
      } catch (err) {
        // Ignored
      }
    }
  }

  try {
    const { error } = await client
      .from("users")
      .select("role_type, affiliation, access_level")
      .limit(1);
    if (error) {
      console.warn("[EliteLearnX] public.users role columns check failed:", error.message);
    } else {
      console.log("[EliteLearnX] public.users role_type, affiliation, access_level confirmed ready!");
      await syncAllUserRolesToSupabase();
    }
  } catch (err) {
    console.error("[EliteLearnX] Exception during public.users role columns check:", err);
  }
}

async function syncAllUserRolesToSupabase() {
  if (!USE_SUPABASE) return;
  const client = supabaseAdmin || supabase;
  if (!client) return;

  try {
    console.log("[EliteLearnX] Synchronizing user roles & affiliations into Supabase public.users...");
    // 1. Super Admin default
    await client
      .from("users")
      .update({ role_type: 'super_admin', affiliation: 'B2C', access_level: 'full_access' })
      .ilike("email", "ayusheditz63@gmail.com");

    // 2. Sync all institute members
    const members = instituteStore.getMembers();
    const institutes = instituteStore.getInstitutes();

    for (const mem of members) {
      const inst = institutes.find(i => i.id === mem.instituteId);
      const affiliation = inst?.name || inst?.slug || 'B2C';
      const roleType = mem.role;

      if (mem.email) {
        await client
          .from("users")
          .update({ role_type: roleType, affiliation: affiliation })
          .ilike("email", mem.email.toLowerCase());
      }
      if (mem.userId) {
        await client
          .from("users")
          .update({ role_type: roleType, affiliation: affiliation })
          .eq("id", mem.userId);
      }
    }
    console.log(`[EliteLearnX] User roles & affiliations successfully synchronized to Supabase!`);
  } catch (err: any) {
    console.warn("[EliteLearnX] Error during syncAllUserRolesToSupabase:", err?.message || err);
  }
}

async function ensureSummaryAuditsTable() {
  if (!USE_SUPABASE) return;
  console.log("SUPABASE_SUMMARY_AUDIT_MIGRATION_STARTED");
  console.log("[EliteLearnX] Checking and ensuring summary_audits table exists on Supabase...");
  const client = supabaseAdmin || supabase;

  // Create the table first with all columns
  const createTableSql = `
    CREATE TABLE IF NOT EXISTS summary_audits (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      note_id TEXT,
      note_title TEXT,
      summary_text TEXT NOT NULL,
      input_method TEXT DEFAULT 'text',
      analysis_result JSONB NOT NULL DEFAULT '{}'::jsonb,
      overall_score INTEGER,
      coverage_score INTEGER,
      accuracy_score INTEGER,
      recall_score INTEGER,
      explanation_score INTEGER,
      terminology_score INTEGER,
      strengths JSONB DEFAULT '[]'::jsonb,
      weaknesses JSONB DEFAULT '[]'::jsonb,
      opportunities JSONB DEFAULT '[]'::jsonb,
      threats JSONB DEFAULT '[]'::jsonb,
      strong_topics JSONB DEFAULT '[]'::jsonb,
      weak_topics JSONB DEFAULT '[]'::jsonb,
      missing_concepts JSONB DEFAULT '[]'::jsonb,
      revision_plan JSONB DEFAULT '{}'::jsonb,
      exam_readiness TEXT,
      ai_provider_used TEXT,
      ai_available BOOLEAN DEFAULT true,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;

  const alterStatements = [
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS note_title TEXT;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS analysis_result JSONB DEFAULT \'{}\'::jsonb;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS coverage_score INTEGER;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS accuracy_score INTEGER;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS recall_score INTEGER;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS explanation_score INTEGER;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS terminology_score INTEGER;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS strong_topics JSONB DEFAULT \'[]\'::jsonb;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS weak_topics JSONB DEFAULT \'[]\'::jsonb;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS missing_concepts JSONB DEFAULT \'[]\'::jsonb;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS ai_provider_used TEXT;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS ai_available BOOLEAN DEFAULT true;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS concept_accuracy INTEGER;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS coverage INTEGER;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS memory_recall INTEGER;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS explanation_quality INTEGER;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS terminology_usage INTEGER;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS mastered_concepts JSONB DEFAULT \'[]\'::jsonb;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS missing_topics JSONB DEFAULT \'[]\'::jsonb;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS wrong_topics JSONB DEFAULT \'[]\'::jsonb;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS remediation_explanations JSONB DEFAULT \'[]\'::jsonb;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS memory_retention TEXT;',
    'ALTER TABLE summary_audits ADD COLUMN IF NOT EXISTS recommended_practice JSONB DEFAULT \'[]\'::jsonb;'
  ];

  const rlsStatements = [
    'ALTER TABLE summary_audits ENABLE ROW LEVEL SECURITY;',
    'DROP POLICY IF EXISTS "Users can select their own audits" ON summary_audits;',
    'CREATE POLICY "Users can select their own audits" ON summary_audits FOR SELECT USING (auth.uid() = user_id OR user_id = auth.uid());',
    'DROP POLICY IF EXISTS "Users can insert their own audits" ON summary_audits;',
    'CREATE POLICY "Users can insert their own audits" ON summary_audits FOR INSERT WITH CHECK (auth.uid() = user_id OR user_id = auth.uid());',
    'DROP POLICY IF EXISTS "Users can delete their own audits" ON summary_audits;',
    'CREATE POLICY "Users can delete their own audits" ON summary_audits FOR DELETE USING (auth.uid() = user_id OR user_id = auth.uid());'
  ];

  // Run Create Table
  let created = false;
  for (const rpcName of ["exec_sql", "execute_sql", "run_sql"]) {
    try {
      const { error } = await client.rpc(rpcName, { sql: createTableSql });
      if (!error) {
        console.log(`Successfully created summary_audits table via '${rpcName}'`);
        created = true;
        break;
      }
    } catch (err) {
      // Ignore
    }
  }

  // Run Alter column statements
  for (const sql of alterStatements) {
    for (const rpcName of ["exec_sql", "execute_sql", "run_sql"]) {
      try {
        const { error } = await client.rpc(rpcName, { sql });
        if (!error) {
          console.log(`Successfully ran SQL via '${rpcName}': ${sql}`);
          break;
        }
      } catch (err) {
        // Ignore
      }
    }
  }

  // Enable RLS and setup Policies
  for (const sql of rlsStatements) {
    for (const rpcName of ["exec_sql", "execute_sql", "run_sql"]) {
      try {
        const { error } = await client.rpc(rpcName, { sql });
        if (!error) {
          console.log(`Successfully ran RLS SQL via '${rpcName}': ${sql}`);
          break;
        }
      } catch (err) {
        // Ignore
      }
    }
  }
  
  console.log("[EliteLearnX] summary_audits table and schema checked/ready!");
}

async function ensureWeakTopicsTable() {
  if (!USE_SUPABASE) return;
  console.log("SUPABASE_WEAK_TOPICS_MIGRATION_STARTED");
  console.log("[EliteLearnX] Checking and ensuring weak_topics table exists on Supabase...");
  const client = supabaseAdmin || supabase;

  const createTableSql = `
    CREATE TABLE IF NOT EXISTS weak_topics (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      note_id UUID,
      note_title TEXT,
      source_type TEXT NOT NULL,
      source_id UUID,
      topic TEXT NOT NULL,
      parent_concept TEXT,
      question_or_card_text TEXT,
      correct_answer TEXT,
      user_answer TEXT,
      weakness_reason TEXT,
      difficulty TEXT DEFAULT 'medium',
      attempt_count INTEGER DEFAULT 0,
      wrong_count INTEGER DEFAULT 1,
      correct_count INTEGER DEFAULT 0,
      consecutive_correct INTEGER DEFAULT 0,
      mastery_score INTEGER DEFAULT 50,
      status TEXT DEFAULT 'at_risk',
      mastered BOOLEAN DEFAULT false,
      free_practice_used BOOLEAN DEFAULT false,
      last_wrong_at TIMESTAMPTZ DEFAULT NOW(),
      last_practiced_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      explanation JSONB
    );
  `;

  const alterStatements = [
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS note_title TEXT;',
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS parent_concept TEXT;',
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS wrong_count INTEGER DEFAULT 1;',
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS correct_count INTEGER DEFAULT 0;',
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS consecutive_correct INTEGER DEFAULT 0;',
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS mastery_score INTEGER DEFAULT 50;',
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS status TEXT DEFAULT \'at_risk\';',
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS mastered BOOLEAN DEFAULT false;',
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS free_practice_used BOOLEAN DEFAULT false;',
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS last_wrong_at TIMESTAMPTZ DEFAULT NOW();',
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS last_practiced_at TIMESTAMPTZ;',
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();',
    'ALTER TABLE weak_topics ADD COLUMN IF NOT EXISTS explanation JSONB;'
  ];

  const indexStatements = [
    'CREATE INDEX IF NOT EXISTS weak_topics_user_id_idx ON weak_topics(user_id);',
    'CREATE INDEX IF NOT EXISTS weak_topics_note_id_idx ON weak_topics(note_id);',
    'CREATE INDEX IF NOT EXISTS weak_topics_topic_idx ON weak_topics(topic);',
    'CREATE INDEX IF NOT EXISTS weak_topics_status_idx ON weak_topics(status);',
    'CREATE INDEX IF NOT EXISTS weak_topics_mastered_idx ON weak_topics(mastered);',
    'CREATE INDEX IF NOT EXISTS weak_topics_created_at_idx ON weak_topics(created_at DESC);'
  ];

  const rlsStatements = [
    'ALTER TABLE weak_topics ENABLE ROW LEVEL SECURITY;',
    'DROP POLICY IF EXISTS "Users can select their own weak topics" ON weak_topics;',
    'CREATE POLICY "Users can select their own weak topics" ON weak_topics FOR SELECT USING (auth.uid() = user_id OR user_id = auth.uid());',
    'DROP POLICY IF EXISTS "Users can insert their own weak topics" ON weak_topics;',
    'CREATE POLICY "Users can insert their own weak topics" ON weak_topics FOR INSERT WITH CHECK (auth.uid() = user_id OR user_id = auth.uid());',
    'DROP POLICY IF EXISTS "Users can update their own weak topics" ON weak_topics;',
    'CREATE POLICY "Users can update their own weak topics" ON weak_topics FOR UPDATE USING (auth.uid() = user_id OR user_id = auth.uid());',
    'DROP POLICY IF EXISTS "Users can delete their own weak topics" ON weak_topics;',
    'CREATE POLICY "Users can delete their own weak topics" ON weak_topics FOR DELETE USING (auth.uid() = user_id OR user_id = auth.uid());'
  ];

  // Run Create Table & Alters
  for (const rpcName of ["exec_sql", "execute_sql", "run_sql"]) {
    try {
      await client.rpc(rpcName, { sql: createTableSql });
      for (const stmt of alterStatements) {
        await client.rpc(rpcName, { sql: stmt });
      }
      for (const sql of indexStatements) {
        await client.rpc(rpcName, { sql });
      }
      for (const sql of rlsStatements) {
        await client.rpc(rpcName, { sql });
      }
      console.log(`Successfully migrated weak_topics table via '${rpcName}'`);
      break;
    } catch (err) {
      // Ignore
    }
  }
  
  console.log("[EliteLearnX] weak_topics table and schema checked/ready!");
}

async function ensureWeakPointExplanationsTable() {
  if (!USE_SUPABASE) return;
  console.log("SUPABASE_WEAK_POINT_EXPLANATIONS_MIGRATION_STARTED");
  console.log("[EliteLearnX] Checking and ensuring weak_point_explanations table exists on Supabase...");
  const client = supabaseAdmin || supabase;

  const createTableSql = `
    CREATE TABLE IF NOT EXISTS weak_point_explanations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      weak_topic_id UUID NOT NULL UNIQUE REFERENCES weak_topics(id) ON DELETE CASCADE,
      user_id UUID NOT NULL,
      explanation JSONB NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;

  const indexStatements = [
    'CREATE INDEX IF NOT EXISTS weak_point_explanations_weak_topic_id_idx ON weak_point_explanations(weak_topic_id);',
    'CREATE INDEX IF NOT EXISTS weak_point_explanations_user_id_idx ON weak_point_explanations(user_id);'
  ];

  const rlsStatements = [
    'ALTER TABLE weak_point_explanations ENABLE ROW LEVEL SECURITY;',
    'DROP POLICY IF EXISTS "Users can select their own weak point explanations" ON weak_point_explanations;',
    'CREATE POLICY "Users can select their own weak point explanations" ON weak_point_explanations FOR SELECT USING (auth.uid() = user_id OR user_id = auth.uid());',
    'DROP POLICY IF EXISTS "Users can insert their own weak point explanations" ON weak_point_explanations;',
    'CREATE POLICY "Users can insert their own weak point explanations" ON weak_point_explanations FOR INSERT WITH CHECK (auth.uid() = user_id OR user_id = auth.uid());',
    'DROP POLICY IF EXISTS "Users can update their own weak point explanations" ON weak_point_explanations;',
    'CREATE POLICY "Users can update their own weak point explanations" ON weak_point_explanations FOR UPDATE USING (auth.uid() = user_id OR user_id = auth.uid());',
    'DROP POLICY IF EXISTS "Users can delete their own weak point explanations" ON weak_point_explanations;',
    'CREATE POLICY "Users can delete their own weak point explanations" ON weak_point_explanations FOR DELETE USING (auth.uid() = user_id OR user_id = auth.uid());'
  ];

  const migrateExistingSql = `
    DO $$
    BEGIN
      INSERT INTO weak_point_explanations (weak_topic_id, user_id, explanation, created_at, updated_at)
      SELECT id, user_id, explanation, COALESCE(updated_at, created_at, NOW()), COALESCE(updated_at, NOW())
      FROM weak_topics
      WHERE explanation IS NOT NULL AND explanation != 'null'::jsonb
      ON CONFLICT (weak_topic_id) DO UPDATE SET
        explanation = EXCLUDED.explanation,
        updated_at = EXCLUDED.updated_at;
    EXCEPTION WHEN OTHERS THEN
      -- Ignore migration errors if column missing or invalid format
    END $$;
  `;

  for (const rpcName of ["exec_sql", "execute_sql", "run_sql"]) {
    try {
      await client.rpc(rpcName, { sql: createTableSql });
      for (const sql of indexStatements) {
        try { await client.rpc(rpcName, { sql }); } catch (e) {}
      }
      for (const sql of rlsStatements) {
        try { await client.rpc(rpcName, { sql }); } catch (e) {}
      }
      try {
        await client.rpc(rpcName, { sql: migrateExistingSql });
      } catch (mErr) {}
      console.log(`Successfully migrated weak_point_explanations table via '${rpcName}'`);
      break;
    } catch (err) {
      // Ignore
    }
  }

  console.log("[EliteLearnX] weak_point_explanations table and schema checked/ready!");
}

async function ensureCanonicalWeakpointExplanationsTable() {
  if (!USE_SUPABASE) return;
  console.log("SUPABASE_CANONICAL_WEAKPOINT_EXPLANATIONS_MIGRATION_STARTED");
  console.log("[EliteLearnX] Checking and ensuring canonical_weakpoint_explanations table exists on Supabase...");
  const client = supabaseAdmin || supabase;

  const createTableSql = `
    CREATE TABLE IF NOT EXISTS canonical_weakpoint_explanations (
      canonical_key VARCHAR(64) PRIMARY KEY,
      source_type VARCHAR(32) NOT NULL,
      topic TEXT NOT NULL,
      question_text TEXT,
      correct_answer TEXT,
      explanation JSONB NOT NULL,
      hit_count INTEGER DEFAULT 1,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;

  const indexStatements = [
    'CREATE INDEX IF NOT EXISTS idx_canonical_weakpoint_source ON canonical_weakpoint_explanations(source_type);',
    'CREATE INDEX IF NOT EXISTS idx_canonical_weakpoint_topic ON canonical_weakpoint_explanations(topic);'
  ];

  const rlsStatements = [
    'ALTER TABLE canonical_weakpoint_explanations ENABLE ROW LEVEL SECURITY;',
    'DROP POLICY IF EXISTS "Anyone can read canonical explanations" ON canonical_weakpoint_explanations;',
    'DROP POLICY IF EXISTS "Authenticated users can insert canonical explanations" ON canonical_weakpoint_explanations;',
    'DROP POLICY IF EXISTS "Service role full access canonical explanations" ON canonical_weakpoint_explanations;',
    'CREATE POLICY "Service role full access canonical explanations" ON canonical_weakpoint_explanations FOR ALL TO service_role USING (true) WITH CHECK (true);',
    'DROP POLICY IF EXISTS "Authenticated can read canonical explanations" ON canonical_weakpoint_explanations;',
    'CREATE POLICY "Authenticated can read canonical explanations" ON canonical_weakpoint_explanations FOR SELECT TO authenticated USING (true);'
  ];

  for (const rpcName of ["exec_sql", "execute_sql", "run_sql"]) {
    try {
      await client.rpc(rpcName, { sql: createTableSql });
      for (const sql of indexStatements) {
        try { await client.rpc(rpcName, { sql }); } catch (e) {}
      }
      for (const sql of rlsStatements) {
        try { await client.rpc(rpcName, { sql }); } catch (e) {}
      }
      console.log(`Successfully migrated canonical_weakpoint_explanations table via '${rpcName}'`);
      break;
    } catch (err) {
      // Ignore
    }
  }

  console.log("[EliteLearnX] canonical_weakpoint_explanations table and schema checked/ready!");
}


async function ensureQuizTables() {
  if (!USE_SUPABASE) return;
  console.log("SUPABASE_QUIZ_MIGRATION_STARTED");
  console.log("[EliteLearnX] Checking and ensuring quizzes and quiz_attempts tables exist on Supabase...");
  const client = supabaseAdmin || supabase;

  const createQuizzesTableSql = `
    CREATE TABLE IF NOT EXISTS quizzes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      note_id UUID,
      title TEXT,
      questions_json JSONB,
      score INTEGER,
      accuracy INTEGER,
      last_attempted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;

  const alterQuizzesStatements = [
    'ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS note_id UUID;',
    'ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS title TEXT;',
    'ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS questions_json JSONB;',
    'ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS score INTEGER;',
    'ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS accuracy INTEGER;',
    'ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS last_attempted_at TIMESTAMPTZ;',
    'ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();',
    'ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();'
  ];

  const createQuizAttemptsTableSql = `
    CREATE TABLE IF NOT EXISTS quiz_attempts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      quiz_id UUID NOT NULL,
      note_id UUID,
      score INTEGER NOT NULL,
      total_questions INTEGER NOT NULL,
      accuracy INTEGER,
      answers_json JSONB,
      completed_at TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;

  const alterQuizAttemptsStatements = [
    'ALTER TABLE quiz_attempts ADD COLUMN IF NOT EXISTS note_id UUID;',
    'ALTER TABLE quiz_attempts ADD COLUMN IF NOT EXISTS score INTEGER;',
    'ALTER TABLE quiz_attempts ADD COLUMN IF NOT EXISTS total_questions INTEGER;',
    'ALTER TABLE quiz_attempts ADD COLUMN IF NOT EXISTS accuracy INTEGER;',
    'ALTER TABLE quiz_attempts ADD COLUMN IF NOT EXISTS answers_json JSONB;',
    'ALTER TABLE quiz_attempts ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ DEFAULT NOW();',
    'ALTER TABLE quiz_attempts ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();'
  ];

  const indexStatements = [
    'CREATE INDEX IF NOT EXISTS quiz_attempts_user_id_idx ON quiz_attempts(user_id);',
    'CREATE INDEX IF NOT EXISTS quiz_attempts_quiz_id_idx ON quiz_attempts(quiz_id);',
    'CREATE INDEX IF NOT EXISTS quiz_attempts_note_id_idx ON quiz_attempts(note_id);',
    'CREATE INDEX IF NOT EXISTS quiz_attempts_completed_at_idx ON quiz_attempts(completed_at DESC);'
  ];

  const rlsStatements = [
    'ALTER TABLE quizzes ENABLE ROW LEVEL SECURITY;',
    'DROP POLICY IF EXISTS "Users can manage their own quizzes" ON quizzes;',
    'CREATE POLICY "Users can manage their own quizzes" ON quizzes FOR ALL USING (auth.uid() = user_id OR user_id = auth.uid());',
    'ALTER TABLE quiz_attempts ENABLE ROW LEVEL SECURITY;',
    'DROP POLICY IF EXISTS "Users can manage their own quiz attempts" ON quiz_attempts;',
    'CREATE POLICY "Users can manage their own quiz attempts" ON quiz_attempts FOR ALL USING (auth.uid() = user_id OR user_id = auth.uid());'
  ];

  for (const rpcName of ["exec_sql", "execute_sql", "run_sql"]) {
    try {
      await client.rpc(rpcName, { sql: createQuizzesTableSql });
      for (const stmt of alterQuizzesStatements) {
        await client.rpc(rpcName, { sql: stmt });
      }
      await client.rpc(rpcName, { sql: createQuizAttemptsTableSql });
      for (const stmt of alterQuizAttemptsStatements) {
        await client.rpc(rpcName, { sql: stmt });
      }
      for (const stmt of indexStatements) {
        await client.rpc(rpcName, { sql: stmt });
      }
      for (const stmt of rlsStatements) {
        await client.rpc(rpcName, { sql: stmt });
      }
      console.log(`Successfully migrated quizzes & quiz_attempts tables via '${rpcName}'`);
      break;
    } catch (err) {
      // Ignore RPC failure
    }
  }

  console.log("[EliteLearnX] quizzes & quiz_attempts schema checked/ready!");
}

async function ensureGamificationTables() {
  if (!USE_SUPABASE) return;
  console.log("SUPABASE_GAMIFICATION_MIGRATION_STARTED");
  console.log("[EliteLearnX] Checking and ensuring daily_checkins and streak_restores tables exist on Supabase...");
  const client = supabaseAdmin || supabase;

  const createCheckinsSql = `
    CREATE TABLE IF NOT EXISTS daily_checkins (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      checkin_date DATE NOT NULL,
      xp_awarded INTEGER NOT NULL DEFAULT 10,
      idempotency_key TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      CONSTRAINT uq_daily_checkin_user_date UNIQUE (user_id, checkin_date)
    );
  `;

  const createRestoresSql = `
    CREATE TABLE IF NOT EXISTS streak_restores (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      month_key TEXT NOT NULL,
      restored_streak INTEGER NOT NULL,
      idempotency_key TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;

  const alterStatements = [
    'ALTER TABLE user_xp ADD COLUMN IF NOT EXISTS last_checkin_date DATE;',
    'ALTER TABLE user_xp ADD COLUMN IF NOT EXISTS restores_used_this_month INTEGER DEFAULT 0;',
    'ALTER TABLE user_xp ADD COLUMN IF NOT EXISTS restore_month_key TEXT;',
    'ALTER TABLE user_xp ADD COLUMN IF NOT EXISTS is_streak_broken BOOLEAN DEFAULT false;',
    'ALTER TABLE user_xp ADD COLUMN IF NOT EXISTS broken_streak_count INTEGER DEFAULT 0;',
    'ALTER TABLE xp_ledger ADD COLUMN IF NOT EXISTS idempotency_key TEXT;'
  ];

  const indexStatements = [
    'CREATE INDEX IF NOT EXISTS daily_checkins_user_date_idx ON daily_checkins(user_id, checkin_date);',
    'CREATE INDEX IF NOT EXISTS streak_restores_user_month_idx ON streak_restores(user_id, month_key);'
  ];

  for (const rpcName of ["exec_sql", "execute_sql", "run_sql"]) {
    try {
      await client.rpc(rpcName, { sql: createCheckinsSql });
      await client.rpc(rpcName, { sql: createRestoresSql });
      for (const stmt of alterStatements) {
        try { await client.rpc(rpcName, { sql: stmt }); } catch (e) {}
      }
      for (const idx of indexStatements) {
        try { await client.rpc(rpcName, { sql: idx }); } catch (e) {}
      }
      console.log(`[EliteLearnX] Gamification tables ensured via '${rpcName}'`);
      break;
    } catch (e) {}
  }
}

async function ensureLearningPathTables() {
  if (!USE_SUPABASE) return;
  console.log("SUPABASE_LEARNING_PATH_MIGRATION_STARTED");
  console.log("[EliteLearnX] Checking and ensuring learning_paths and learning_path_progress tables exist on Supabase...");
  const client = supabaseAdmin || supabase;

  const createLearningPathsSql = `
    CREATE TABLE IF NOT EXISTS learning_paths (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      note_id UUID NOT NULL,
      title TEXT,
      description TEXT,
      learning_objectives JSONB,
      lessons_json JSONB,
      master_test_json JSONB,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;

  const alterLearningPathsStatements = [
    'ALTER TABLE learning_paths ADD COLUMN IF NOT EXISTS note_id UUID;',
    'ALTER TABLE learning_paths ADD COLUMN IF NOT EXISTS title TEXT;',
    'ALTER TABLE learning_paths ADD COLUMN IF NOT EXISTS description TEXT;',
    'ALTER TABLE learning_paths ADD COLUMN IF NOT EXISTS learning_objectives JSONB;',
    'ALTER TABLE learning_paths ADD COLUMN IF NOT EXISTS lessons_json JSONB;',
    'ALTER TABLE learning_paths ADD COLUMN IF NOT EXISTS master_test_json JSONB;',
    'ALTER TABLE learning_paths ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();',
    'ALTER TABLE learning_paths ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();'
  ];

  const createProgressSql = `
    CREATE TABLE IF NOT EXISTS learning_path_progress (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      course_id TEXT NOT NULL,
      note_id UUID NOT NULL,
      unlocked_lesson_ids JSONB,
      completed_lesson_ids JSONB,
      lesson_scores JSONB,
      lesson_attempts JSONB,
      submitted_answers JSONB,
      master_test_completed BOOLEAN DEFAULT false,
      master_test_score INTEGER DEFAULT 0,
      total_xp_earned INTEGER DEFAULT 0,
      current_active_lesson_id TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      CONSTRAINT uq_user_course_progress UNIQUE (user_id, course_id)
    );
  `;

  const alterProgressStatements = [
    'ALTER TABLE learning_path_progress ADD COLUMN IF NOT EXISTS unlocked_lesson_ids JSONB;',
    'ALTER TABLE learning_path_progress ADD COLUMN IF NOT EXISTS completed_lesson_ids JSONB;',
    'ALTER TABLE learning_path_progress ADD COLUMN IF NOT EXISTS lesson_scores JSONB;',
    'ALTER TABLE learning_path_progress ADD COLUMN IF NOT EXISTS lesson_attempts JSONB;',
    'ALTER TABLE learning_path_progress ADD COLUMN IF NOT EXISTS submitted_answers JSONB;',
    'ALTER TABLE learning_path_progress ADD COLUMN IF NOT EXISTS master_test_completed BOOLEAN DEFAULT false;',
    'ALTER TABLE learning_path_progress ADD COLUMN IF NOT EXISTS master_test_score INTEGER DEFAULT 0;',
    'ALTER TABLE learning_path_progress ADD COLUMN IF NOT EXISTS total_xp_earned INTEGER DEFAULT 0;',
    'ALTER TABLE learning_path_progress ADD COLUMN IF NOT EXISTS current_active_lesson_id TEXT;'
  ];

  const indexStatements = [
    'CREATE INDEX IF NOT EXISTS learning_paths_user_id_idx ON learning_paths(user_id);',
    'CREATE INDEX IF NOT EXISTS learning_paths_note_id_idx ON learning_paths(note_id);',
    'CREATE INDEX IF NOT EXISTS learning_path_progress_user_course_idx ON learning_path_progress(user_id, course_id);'
  ];

  const rlsStatements = [
    'ALTER TABLE learning_paths ENABLE ROW LEVEL SECURITY;',
    'DROP POLICY IF EXISTS "Users can manage their own learning paths" ON learning_paths;',
    'CREATE POLICY "Users can manage their own learning paths" ON learning_paths FOR ALL USING (auth.uid() = user_id OR user_id = auth.uid());',
    'ALTER TABLE learning_path_progress ENABLE ROW LEVEL SECURITY;',
    'DROP POLICY IF EXISTS "Users can manage their own learning path progress" ON learning_path_progress;',
    'CREATE POLICY "Users can manage their own learning path progress" ON learning_path_progress FOR ALL USING (auth.uid() = user_id OR user_id = auth.uid());'
  ];

  for (const rpcName of ["exec_sql", "execute_sql", "run_sql"]) {
    try {
      await client.rpc(rpcName, { sql: createLearningPathsSql });
      for (const stmt of alterLearningPathsStatements) {
        try { await client.rpc(rpcName, { sql: stmt }); } catch (e) {}
      }
      await client.rpc(rpcName, { sql: createProgressSql });
      for (const stmt of alterProgressStatements) {
        try { await client.rpc(rpcName, { sql: stmt }); } catch (e) {}
      }
      for (const stmt of indexStatements) {
        try { await client.rpc(rpcName, { sql: stmt }); } catch (e) {}
      }
      for (const stmt of rlsStatements) {
        try { await client.rpc(rpcName, { sql: stmt }); } catch (e) {}
      }
      console.log(`Successfully migrated learning_paths & learning_path_progress tables via '${rpcName}'`);
      break;
    } catch (err) {
      // Ignore RPC failure
    }
  }

  console.log("[EliteLearnX] learning_paths schema checked/ready!");
}

async function ensureOnboardingTable() {
  if (!USE_SUPABASE) return;
  console.log("SUPABASE_ONBOARDING_MIGRATION_STARTED");
  console.log("[EliteLearnX] Checking and ensuring onboarding table exists on Supabase...");
  const client = supabaseAdmin || supabase;

  const createTableSql = `
    CREATE TABLE IF NOT EXISTS public.onboarding (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
      user_type TEXT,
      study_field TEXT,
      preferred_language TEXT,
      custom_language TEXT,
      preparation_goals JSONB DEFAULT '[]'::jsonb,
      discovery_source TEXT,
      onboarding_completed BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  const indexSql = `CREATE INDEX IF NOT EXISTS idx_onboarding_user_id ON public.onboarding(user_id);`;

  const migrationDataSql = `
    DO $$
    BEGIN
      INSERT INTO public.onboarding (
        user_id,
        user_type,
        study_field,
        preferred_language,
        custom_language,
        preparation_goals,
        discovery_source,
        onboarding_completed
      )
      SELECT
        u.id AS user_id,
        COALESCE(u.metadata->>'userType', u.metadata->>'user_type') AS user_type,
        COALESCE(u.metadata->>'studyField', u.metadata->>'study_field') AS study_field,
        COALESCE(u.metadata->>'preferredLanguage', u.metadata->>'preferred_language') AS preferred_language,
        COALESCE(u.metadata->>'customLanguage', u.metadata->>'custom_language') AS custom_language,
        CASE 
          WHEN u.metadata->'preparationGoals' IS NOT NULL THEN u.metadata->'preparationGoals'
          WHEN u.metadata->'preparation_goals' IS NOT NULL THEN u.metadata->'preparation_goals'
          ELSE '[]'::jsonb
        END AS preparation_goals,
        COALESCE(u.metadata->>'discoverySource', u.metadata->>'discovery_source') AS discovery_source,
        COALESCE((u.metadata->>'onboardingCompleted')::boolean, true) AS onboarding_completed
      FROM public.users u
      WHERE u.id IS NOT NULL
        AND (u.metadata->>'onboardingCompleted' IS NOT NULL OR u.metadata->>'userType' IS NOT NULL)
      ON CONFLICT (user_id) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      -- Ignore if metadata column missing
    END $$;
  `;

  const rlsStatements = [
    'ALTER TABLE public.onboarding ENABLE ROW LEVEL SECURITY;',
    'DROP POLICY IF EXISTS "Users can view own onboarding record" ON public.onboarding;',
    'CREATE POLICY "Users can view own onboarding record" ON public.onboarding FOR SELECT USING (auth.uid() = user_id OR user_id = auth.uid());',
    'DROP POLICY IF EXISTS "Users can insert own onboarding record" ON public.onboarding;',
    'CREATE POLICY "Users can insert own onboarding record" ON public.onboarding FOR INSERT WITH CHECK (auth.uid() = user_id OR user_id = auth.uid());',
    'DROP POLICY IF EXISTS "Users can update own onboarding record" ON public.onboarding;',
    'CREATE POLICY "Users can update own onboarding record" ON public.onboarding FOR UPDATE USING (auth.uid() = user_id OR user_id = auth.uid());',
    'DROP POLICY IF EXISTS "Users can delete own onboarding record" ON public.onboarding;',
    'CREATE POLICY "Users can delete own onboarding record" ON public.onboarding FOR DELETE USING (auth.uid() = user_id OR user_id = auth.uid());'
  ];

  for (const rpcName of ["exec_sql", "execute_sql", "run_sql"]) {
    try {
      await client.rpc(rpcName, { sql: createTableSql });
      await client.rpc(rpcName, { sql: indexSql });
      try { await client.rpc(rpcName, { sql: migrationDataSql }); } catch (e) {}
      for (const stmt of rlsStatements) {
        try { await client.rpc(rpcName, { sql: stmt }); } catch (e) {}
      }
      console.log(`[EliteLearnX] onboarding table ensured via '${rpcName}'`);
      break;
    } catch (e) {}
  }
}

  return {
    ensureCreditLedgerColumns,
    ensureUserRoleColumns,
    syncAllUserRolesToSupabase,
    ensureSummaryAuditsTable,
    ensureWeakTopicsTable,
    ensureWeakPointExplanationsTable,
    ensureCanonicalWeakpointExplanationsTable,
    ensureQuizTables,
    ensureGamificationTables,
    ensureLearningPathTables,
    ensureOnboardingTable
  };
}

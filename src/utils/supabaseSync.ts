// ====================================================
// Client-Side Automatic Supabase Local Data Sync Engine
// ====================================================

export interface SyncStatus {
  isSyncing: boolean;
  lastSyncedAt: string | null;
  syncedCount: number;
  error: string | null;
}

const SYNC_KEY = 'elite_last_supabase_sync_timestamp';

export async function triggerSupabaseDataSync(force: boolean = false): Promise<SyncStatus> {
  const token = localStorage.getItem('token') || '';

  // Safely parse local storage helper
  const safeParseLocal = (key: string, defaultVal: any = []): any => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return defaultVal;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : defaultVal;
    } catch (e) {
      console.warn(`[Sync] LocalStorage parse warning for key ${key}:`, e);
      return defaultVal;
    }
  };

  // Collect other local storage cached data
  const localNotes = safeParseLocal('elite_notes', []);
  const localQuizzes = safeParseLocal('elite_quizzes', []);
  const localFlashcards = safeParseLocal('elite_flashcards', []);
  const localMindmaps = safeParseLocal('elite_mindmaps', []);
  const localXp = safeParseLocal('user_xp_data', null);
  const localWeakTopics = safeParseLocal('weak_topics_data', []);
  const localSummaryAudits = safeParseLocal('analytics_history', []);
  const localQuizAttempts = safeParseLocal('elite_quiz_attempts', safeParseLocal('quiz_attempts', []));

  const payload = {
    notes: Array.isArray(localNotes) ? localNotes : [],
    quizzes: Array.isArray(localQuizzes) ? localQuizzes : [],
    flashcardSets: Array.isArray(localFlashcards) ? localFlashcards : [],
    mindmaps: Array.isArray(localMindmaps) ? localMindmaps : [],
    userXp: localXp,
    weakTopics: Array.isArray(localWeakTopics) ? localWeakTopics : [],
    summaryAudits: Array.isArray(localSummaryAudits) ? localSummaryAudits : [],
    quizAttempts: Array.isArray(localQuizAttempts) ? localQuizAttempts : [],
    oralTestSessions: [],
    aiTeacherChats: [],
    bookmarks: []
  };

  try {
    const res = await fetch('/api/sync-local-data', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      throw new Error(`Sync HTTP ${res.status}`);
    }

    const data = await res.json();
    const nowIso = new Date().toISOString();
    localStorage.setItem(SYNC_KEY, nowIso);

    return {
      isSyncing: false,
      lastSyncedAt: nowIso,
      syncedCount: data.syncedCount || 0,
      error: null
    };
  } catch (err: any) {
    console.error("[SupabaseSync] Sync execution error:", err);
    return {
      isSyncing: false,
      lastSyncedAt: localStorage.getItem(SYNC_KEY),
      syncedCount: 0,
      error: err.message || "Sync failed"
    };
  }
}

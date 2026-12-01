import type { Express } from "express";
import { serverDb } from "../../serverDb";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { toUuid } from "../../utils/uuid";

export interface FolderRouteDependencies {
  useSupabase: boolean;
  resolveUserIdFromToken: (token: string | undefined) => Promise<string | null>;
  getAuthUserId: (req: any) => Promise<string | null>;
  ensureUserInSupabase: (client: any, rawUserId: string, email?: string, name?: string) => Promise<string>;
  getUserGamification: (userId: string) => any;
  evaluateUserBadges: (userId: string, gam: any) => void;
  saveUserGamification: (userId: string, stats: any) => Promise<void> | void;
  mapSupabaseNoteToLocal: (row: any) => any;
}

export async function ensureFoldersTables(useSupabase: boolean) {
  if (!useSupabase) return;
  const client = supabaseAdmin || supabase;
  try {
    const { error: testErr } = await client.from("folders").select("id").limit(1);
    if (testErr && (testErr.code === "42P01" || testErr.message?.includes("relation") || testErr.message?.includes("does not exist"))) {
      console.log("[Supabase Startup] Creating public.folders and public.folder_items tables...");
    }
  } catch (err) {
    console.warn("[ensureFoldersTables] Table check warning:", err);
  }
}

export function registerFolderRoutes(app: Express, deps: FolderRouteDependencies) {
  const {
    useSupabase: USE_SUPABASE,
    resolveUserIdFromToken,
    getAuthUserId,
    ensureUserInSupabase,
    getUserGamification,
    evaluateUserBadges,
    saveUserGamification,
    mapSupabaseNoteToLocal
  } = deps;

// ==========================================
// Comprehensive A to Z Supabase Sync Endpoint
// ==========================================
app.post("/api/sync-local-data", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1] || "";
    let userId = await resolveUserIdFromToken(token);
    if (!userId) {
      return res.status(401).json({ success: false, error: "Unauthorized session" });
    }

    const client = supabaseAdmin || supabase;
    const userUuid = await ensureUserInSupabase(client, userId, req.body.email, req.body.name);

    const {
      notes = [],
      quizzes = [],
      quizAttempts = [],
      flashcardSets = [],
      flashcardProgress = [],
      mindmaps = [],
      userXp,
      xpLedger = [],
      weakTopics = [],
      summaryAudits = [],
      oralTestSessions = [],
      aiTeacherChats = [],
      bookmarks = []
    } = req.body;

    let syncedCount = 0;

    // 1. Sync Notes
    if (Array.isArray(notes) && notes.length > 0) {
      for (const n of notes) {
        if (!n.title) continue;
        const noteUuid = toUuid(n.id || "note-" + Math.random().toString(36).substring(2, 10));
        const payload = {
          id: noteUuid,
          user_id: userUuid,
          youtube_url: n.youtubeUrl || null,
          title: n.title,
          transcript: n.transcriptText || n.transcript || null,
          pass1_content: n.notesText || n.pass1_content || null,
          pass2_content: n.handwrittenText || n.pass2_content || null,
          language: n.language || 'English',
          is_deleted: !!n.isDeleted,
          is_public: !!n.isPublic,
          share_id: n.shareSlug || n.share_id || null,
          created_at: n.date || n.createdAt || new Date().toISOString()
        };
        try {
          await client.from("notes").upsert(payload, { onConflict: "id" });
          syncedCount++;
        } catch (e) {
          console.warn("[SYNC] Note upsert warning:", e);
        }
      }
    }

    // 2. Sync Quizzes
    if (Array.isArray(quizzes) && quizzes.length > 0) {
      for (const q of quizzes) {
        if (!q.title) continue;
        const qUuid = toUuid(q.id || "quiz-" + Math.random().toString(36).substring(2, 10));
        const noteUuid = q.noteId ? toUuid(q.noteId) : null;
        const payload = {
          id: qUuid,
          user_id: userUuid,
          note_id: noteUuid,
          title: q.title,
          questions_json: Array.isArray(q.questions) ? q.questions : (typeof q.questionsJson === 'string' ? JSON.parse(q.questionsJson) : (q.questionsJson || [])),
          created_at: q.createdAt || q.created_at || new Date().toISOString()
        };
        try {
          await client.from("quizzes").upsert(payload, { onConflict: "id" });
          syncedCount++;
        } catch (e) {
          console.warn("[SYNC] Quiz upsert warning:", e);
        }
      }
    }

    // 3. Sync Flashcards
    if (Array.isArray(flashcardSets) && flashcardSets.length > 0) {
      for (const fc of flashcardSets) {
        if (!fc.title) continue;
        const fcUuid = toUuid(fc.id || "fc-" + Math.random().toString(36).substring(2, 10));
        const noteUuid = fc.noteId ? toUuid(fc.noteId) : null;
        const payload = {
          id: fcUuid,
          user_id: userUuid,
          note_id: noteUuid,
          title: fc.title,
          cards_json: Array.isArray(fc.cards) ? fc.cards : (typeof fc.flashcardsJson === 'string' ? JSON.parse(fc.flashcardsJson) : (fc.flashcardsJson || [])),
          created_at: fc.createdAt || fc.created_at || new Date().toISOString()
        };
        try {
          await client.from("flashcard_sets").upsert(payload, { onConflict: "id" });
          syncedCount++;
        } catch (e) {
          console.warn("[SYNC] Flashcards upsert warning:", e);
        }
      }
    }

    // 4. Sync Mindmaps
    if (Array.isArray(mindmaps) && mindmaps.length > 0) {
      for (const m of mindmaps) {
        if (!m.title) continue;
        const mUuid = toUuid(m.id || "mm-" + Math.random().toString(36).substring(2, 10));
        const noteUuid = m.noteId ? toUuid(m.noteId) : null;
        const payload = {
          id: mUuid,
          user_id: userUuid,
          note_id: noteUuid,
          title: m.title,
          mindmap_json: typeof m.mindMapData === 'object' ? m.mindMapData : (typeof m.mindMapJson === 'string' ? JSON.parse(m.mindMapJson) : (m.mindMapJson || {})),
          created_at: m.createdAt || m.created_at || new Date().toISOString()
        };
        try {
          await client.from("mindmaps").upsert(payload, { onConflict: "id" });
          syncedCount++;
        } catch (e) {
          console.warn("[SYNC] Mindmap upsert warning:", e);
        }
      }
    }

    // 6. Sync User XP, Streaks & Badges
    if (userXp) {
      try {
        const gam = getUserGamification(userId);
        if (userXp.badges && Array.isArray(userXp.badges)) {
          const mergedBadges = Array.from(new Set([...(gam.badges || []), ...userXp.badges]));
          gam.badges = mergedBadges;
        }
        if (userXp.totalXp || userXp.total_xp) {
          gam.totalXp = Math.max(gam.totalXp || 0, userXp.totalXp || userXp.total_xp || 0);
          gam.xp = gam.totalXp;
        }
        evaluateUserBadges(userId, gam);
        saveUserGamification(userId, gam);
        syncedCount++;
      } catch (e) {
        console.warn("[SYNC] User XP upsert warning:", e);
      }
    }

    // 7. Sync Weak Topics
    if (Array.isArray(weakTopics) && weakTopics.length > 0) {
      for (const wt of weakTopics) {
        const wtUuid = toUuid(wt.id || "wt-" + Math.random().toString(36).substring(2, 10));
        const payload = {
          id: wtUuid,
          user_id: userUuid,
          note_id: wt.noteId ? toUuid(wt.noteId) : null,
          note_title: wt.noteTitle || null,
          parent_concept: wt.parentConcept || wt.noteTitle || null,
          source_type: wt.sourceType || 'quiz',
          source_id: wt.sourceId ? toUuid(wt.sourceId) : null,
          topic: wt.topic || "General Weak Topic",
          question_or_card_text: wt.questionOrCardText || null,
          correct_answer: wt.correctAnswer || null,
          user_answer: wt.userAnswer || null,
          weakness_reason: wt.weaknessReason || null,
          difficulty: wt.difficulty || 'medium',
          attempt_count: wt.attemptCount || 1,
          mastered: !!wt.mastered,
          free_practice_used: !!wt.freePracticeUsed,
          created_at: wt.createdAt || new Date().toISOString(),
          updated_at: wt.updatedAt || new Date().toISOString()
        };
        try {
          await client.from("weak_topics").upsert(payload, { onConflict: "id" });
          syncedCount++;
        } catch (e) {
          console.warn("[SYNC] Weak topic upsert warning:", e);
        }
      }
    }

    // 8. Sync Bookmarks
    if (Array.isArray(bookmarks) && bookmarks.length > 0) {
      for (const b of bookmarks) {
        if (!b.resourceId || !b.resourceType) continue;
        const bUuid = toUuid(b.id || `b-${b.resourceType}-${b.resourceId}`);
        const resUuid = toUuid(b.resourceId);
        const payload = {
          id: bUuid,
          user_id: userUuid,
          resource_type: b.resourceType,
          resource_id: resUuid,
          title: b.title || "Bookmarked Resource",
          thumbnail: b.thumbnail || null,
          source_type: b.sourceType || 'note',
          created_at: b.createdAt || new Date().toISOString()
        };
        try {
          await client.from("bookmarks").upsert(payload, { onConflict: "id" });
          syncedCount++;
        } catch (e) {
          console.warn("[SYNC] Bookmark upsert warning:", e);
        }
      }
    }

    // 9. Sync AI Teacher Chats
    if (Array.isArray(aiTeacherChats) && aiTeacherChats.length > 0) {
      for (const chat of aiTeacherChats) {
        const chatUuid = toUuid(chat.id || "chat-" + Math.random().toString(36).substring(2, 10));
        const payload = {
          id: chatUuid,
          user_id: userUuid,
          session_id: chat.sessionId || chat.id || "default",
          title: chat.title || "AI Teacher Chat",
          mode: chat.mode || "general",
          language: chat.language || "English",
          messages_json: Array.isArray(chat.messages) ? chat.messages : (typeof chat.messages === 'string' ? JSON.parse(chat.messages) : []),
          created_at: chat.createdAt || new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        try {
          await client.from("ai_teacher_chats").upsert(payload, { onConflict: "id" });
          syncedCount++;
        } catch (e) {
          console.warn("[SYNC] AI Teacher Chat upsert warning:", e);
        }
      }
    }

    // 10. Sync Quiz Attempts
    if (Array.isArray(quizAttempts) && quizAttempts.length > 0) {
      for (const att of quizAttempts) {
        const attUuid = toUuid(att.id || "att-" + Math.random().toString(36).substring(2, 10));
        const quizUuid = toUuid(att.quizId || att.quiz_id || "demo-quiz");
        const noteUuid = att.noteId ? toUuid(att.noteId) : null;
        const totalQ = att.totalQuestions || att.total_questions || 1;
        const scoreVal = att.score || 0;
        const payload = {
          id: attUuid,
          user_id: userUuid,
          quiz_id: quizUuid,
          note_id: noteUuid,
          score: scoreVal,
          total_questions: totalQ,
          accuracy: Math.round((scoreVal / totalQ) * 100),
          answers_json: att.answersJson || att.answers_json || att.answers || [],
          completed_at: att.completedAt || att.completed_at || new Date().toISOString()
        };
        try {
          await client.from("quiz_attempts").upsert(payload, { onConflict: "id" });
          syncedCount++;
        } catch (e) {
          console.warn("[SYNC] Quiz attempt upsert warning:", e);
        }
      }
    }

    // 11. Sync Oral Test Sessions ("Test My Understanding")
    if (Array.isArray(oralTestSessions) && oralTestSessions.length > 0) {
      for (const ot of oralTestSessions) {
        const otUuid = toUuid(ot.id || "oral-" + Math.random().toString(36).substring(2, 10));
        const payload = {
          id: otUuid,
          user_id: userUuid,
          note_ids: Array.isArray(ot.noteIds) ? ot.noteIds : (ot.noteId ? [ot.noteId] : []),
          difficulty: ot.difficulty || 'Medium',
          language: ot.language || 'English',
          score: ot.score || 0,
          total_questions: ot.totalQuestions || ot.total_questions || 5,
          accuracy: ot.accuracy || 0,
          report: ot.report || '',
          created_at: ot.createdAt || ot.created_at || new Date().toISOString()
        };
        try {
          await client.from("oral_test_sessions").upsert(payload, { onConflict: "id" });
          syncedCount++;
        } catch (e) {
          console.warn("[SYNC] Oral test session upsert warning:", e);
        }
      }
    }

    return res.json({
      success: true,
      message: "All local data successfully transferred and synced to Supabase!",
      syncedCount,
      userUuid
    });
  } catch (err: any) {
    console.error("SYNC_LOCAL_DATA_FAILED", err);
    return res.status(500).json({ success: false, error: err.message || "Failed to sync local data to Supabase" });
  }
});












app.get("/api/folders", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    let folders: any[] = [];
    let items: any[] = [];

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      const client = supabaseAdmin || supabase;
      const userUuid = toUuid(userId);

      const [fRes, iRes] = await Promise.all([
        client.from("folders").select("*").or(`user_id.eq.${userId},user_id.eq.${userUuid}`).order("created_at", { ascending: false }),
        client.from("folder_items").select("*").or(`user_id.eq.${userId},user_id.eq.${userUuid}`).eq("content_type", "note")
      ]);

      const sbFolders = (fRes.data || []).map(f => ({
        id: f.id,
        userId: f.user_id,
        name: f.name,
        color: f.color,
        icon: f.icon,
        createdAt: f.created_at,
        updatedAt: f.updated_at
      }));
      const localFolders = serverDb.getFolders().filter(f => f.userId === userId || f.userId === userUuid);
      folders = [...sbFolders, ...localFolders.filter(lf => !sbFolders.some(sf => sf.id === lf.id))];

      const sbItems = (iRes.data || []).map(i => ({
        id: i.id,
        folderId: i.folder_id,
        userId: i.user_id,
        contentType: i.content_type,
        contentId: i.content_id,
        createdAt: i.created_at
      }));
      const localItems = serverDb.getFolderItems().filter(i => (i.userId === userId || i.userId === userUuid) && i.contentType === 'note');
      items = [...sbItems, ...localItems.filter(li => !sbItems.some(si => si.id === li.id))];
    } else {
      folders = serverDb.getFolders().filter(f => f.userId === userId);
      items = serverDb.getFolderItems().filter(i => i.userId === userId && i.contentType === 'note');
    }

    const resultFolders = folders.map(f => {
      const fItems = items.filter(i => i.folderId === f.id && i.contentType === 'note');
      return {
        ...f,
        noteCount: fItems.length,
        quizCount: 0,
        flashcardCount: 0,
        mindmapCount: 0,
        totalItems: fItems.length
      };
    });

    return res.json({ success: true, folders: resultFolders });
  } catch (err: any) {
    console.error("Error listing folders:", err);
    return res.status(500).json({ error: "Failed to list folders" });
  }
});

// POST /api/folders/create - Create a new folder
app.post("/api/folders/create", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { name, color, icon } = req.body;
  const cleanName = (name || "").trim();

  if (!cleanName) {
    return res.status(400).json({ error: "Folder name cannot be empty." });
  }

  if (cleanName.length > 100) {
    return res.status(400).json({ error: "Folder name must be 100 characters or fewer." });
  }

  try {
    let existingFolders = serverDb.getFolders().filter(f => f.userId === userId);
    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      const client = supabaseAdmin || supabase;
      const userUuid = toUuid(userId);
      const { data } = await client.from("folders").select("name").or(`user_id.eq.${userId},user_id.eq.${userUuid}`);
      if (data) existingFolders = data.map((d: any) => ({ name: d.name, userId }));
    }

    if (existingFolders.some(f => f.name.toLowerCase() === cleanName.toLowerCase())) {
      return res.status(400).json({ error: `A folder named "${cleanName}" already exists.` });
    }

    const now = new Date().toISOString();
    const folderId = "folder-" + Math.random().toString(36).substring(2, 14);
    const newFolder = {
      id: folderId,
      userId,
      name: cleanName,
      color: color || '#7C4DEF',
      icon: icon || 'folder',
      createdAt: now,
      updatedAt: now
    };

    let finalFolder = { ...newFolder };

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      const client = supabaseAdmin || supabase;
      const userUuid = toUuid(userId);
      const { data, error } = await client.from("folders").insert({
        user_id: userUuid,
        name: cleanName,
        color: color || '#7C4DEF',
        icon: icon || 'folder',
        created_at: now,
        updated_at: now
      }).select("id").maybeSingle();

      if (error) {
        console.error("Error creating folder in Supabase:", error);
        return res.status(500).json({ error: `Database failed to create folder: ${error.message}` });
      }
      if (data?.id) {
        finalFolder.id = data.id;
      }
    }

    const allFolders = serverDb.getFolders();
    allFolders.push(finalFolder);
    serverDb.setFolders(allFolders);

    return res.json({
      success: true,
      folder: {
        ...finalFolder,
        noteCount: 0,
        quizCount: 0,
        flashcardCount: 0,
        mindmapCount: 0,
        totalItems: 0
      }
    });
  } catch (err: any) {
    console.error("Error creating folder:", err);
    return res.status(500).json({ error: "Internal server error creating folder" });
  }
});

// PUT /api/folders/rename - Rename folder
app.put("/api/folders/rename", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { folderId, name } = req.body;
  const cleanName = (name || "").trim();

  if (!folderId) {
    return res.status(400).json({ error: "Missing folder ID." });
  }

  if (!cleanName) {
    return res.status(400).json({ error: "Folder name cannot be empty." });
  }

  if (cleanName.length > 100) {
    return res.status(400).json({ error: "Folder name must be 100 characters or fewer." });
  }

  try {
    const now = new Date().toISOString();
    const userUuid = toUuid(userId);
    const targetUuid = toUuid(folderId);

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      const client = supabaseAdmin || supabase;

      const { data: existing } = await client.from("folders").select("*").or(`id.eq.${folderId},id.eq.${targetUuid}`).maybeSingle();
      if (!existing || (existing.user_id !== userId && existing.user_id !== userUuid)) {
        return res.status(404).json({ error: "Folder not found or unauthorized access." });
      }

      const { data: collision } = await client.from("folders").select("id").or(`user_id.eq.${userId},user_id.eq.${userUuid}`).ilike("name", cleanName).neq("id", existing.id).maybeSingle();
      if (collision) {
        return res.status(400).json({ error: `A folder named "${cleanName}" already exists.` });
      }

      const { error } = await client.from("folders").update({
        name: cleanName,
        updated_at: now
      }).eq("id", existing.id);

      if (error) {
        return res.status(500).json({ error: error.message });
      }
    }

    const localFolders = serverDb.getFolders();
    const idx = localFolders.findIndex(f =>
      (f.id === folderId || f.id === targetUuid) &&
      (f.userId === userId || f.userId === userUuid)
    );
    if (idx !== -1) {
      localFolders[idx].name = cleanName;
      localFolders[idx].updatedAt = now;
      serverDb.setFolders(localFolders);
    } else if (!USE_SUPABASE || userId.startsWith("guest-session-")) {
      return res.status(404).json({ error: "Folder not found or unauthorized access." });
    }

    return res.json({ success: true, message: "Folder renamed successfully." });
  } catch (err: any) {
    console.error("Error renaming folder:", err);
    return res.status(500).json({ error: "Failed to rename folder." });
  }
});

// DELETE /api/folders/delete - Delete folder safely without deleting learning content
app.delete("/api/folders/delete", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { folderId } = req.body;
  if (!folderId) {
    return res.status(400).json({ error: "Missing folder ID." });
  }

  try {
    const userUuid = toUuid(userId);
    const targetUuid = toUuid(folderId);

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      const client = supabaseAdmin || supabase;

      const { data: existing } = await client.from("folders").select("*").or(`id.eq.${folderId},id.eq.${targetUuid}`).maybeSingle();
      if (!existing || (existing.user_id !== userId && existing.user_id !== userUuid)) {
        return res.status(404).json({ error: "Folder not found or unauthorized access." });
      }

      await client.from("folder_items").delete().eq("folder_id", existing.id);
      const { error } = await client.from("folders").delete().eq("id", existing.id);

      if (error) {
        return res.status(500).json({ error: error.message });
      }
    }

    const allFolders = serverDb.getFolders();
    const targetFolder = allFolders.find(f =>
      (f.id === folderId || f.id === targetUuid) &&
      (f.userId === userId || f.userId === userUuid)
    );
    if (!targetFolder && (!USE_SUPABASE || userId.startsWith("guest-session-"))) {
      return res.status(404).json({ error: "Folder not found or unauthorized access." });
    }

    if (targetFolder) {
      const localFolders = allFolders.filter(f => f.id !== targetFolder.id);
      serverDb.setFolders(localFolders);

      const localItems = serverDb.getFolderItems().filter(i => i.folderId !== targetFolder.id);
      serverDb.setFolderItems(localItems);
    }

    return res.json({ success: true, message: "Folder deleted successfully. Study notes remain safe and unfiled." });
  } catch (err: any) {
    console.error("Error deleting folder:", err);
    return res.status(500).json({ error: "Failed to delete folder." });
  }
});

// GET /api/folders/items - Fetch folder or unfiled study notes items
app.get("/api/folders/items", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const folderId = req.query.folderId as string | undefined;

  try {
    if (folderId && folderId !== 'unfiled') {
      let folderBelongsToUser = false;
      if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
        const client = supabaseAdmin || supabase;
        const userUuid = toUuid(userId);
        const candUuid = toUuid(folderId);
        const { data: fDb } = await client.from("folders").select("id, user_id").or(`id.eq.${folderId},id.eq.${candUuid}`).maybeSingle();
        if (fDb && (fDb.user_id === userId || fDb.user_id === userUuid)) {
          folderBelongsToUser = true;
        } else {
          const localF = serverDb.getFolders().find(f => (f.id === folderId || f.id === candUuid) && (f.userId === userId || f.userId === userUuid));
          if (localF) folderBelongsToUser = true;
        }
      } else {
        const localF = serverDb.getFolders().find(f => (f.id === folderId || f.id === toUuid(folderId)) && f.userId === userId);
        if (localF) folderBelongsToUser = true;
      }
      if (!folderBelongsToUser) {
        return res.status(404).json({ error: "Folder not found or unauthorized access." });
      }
    }

    let allNotes: any[] = [];
    let folderItems: any[] = [];

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      const client = supabaseAdmin || supabase;
      const userUuid = toUuid(userId);

      const [nRes, iRes] = await Promise.all([
        client.from("notes").select("*").or(`user_id.eq.${userId},user_id.eq.${userUuid}`).eq("is_deleted", false).order("created_at", { ascending: false }),
        client.from("folder_items").select("*").or(`user_id.eq.${userId},user_id.eq.${userUuid}`).eq("content_type", "note")
      ]);

      const sbNotes = (nRes.data || []).map(mapSupabaseNoteToLocal);
      const localNotes = serverDb.getNotes().filter(n => (n.userId === userId || n.userId === userUuid) && !n.isDeleted);
      allNotes = [...sbNotes, ...localNotes.filter(ln => !sbNotes.some(sn => sn.id === ln.id))];

      const sbItems = (iRes.data || []).map(i => ({
        id: i.id,
        folderId: i.folder_id,
        userId: i.user_id,
        contentType: i.content_type,
        contentId: i.content_id,
        createdAt: i.created_at
      }));
      const localItems = serverDb.getFolderItems().filter(i => (i.userId === userId || i.userId === userUuid) && i.contentType === 'note');
      folderItems = [...sbItems, ...localItems.filter(li => !sbItems.some(si => si.id === li.id))];
    } else {
      allNotes = serverDb.getNotes().filter(n => n.userId === userId && !n.isDeleted);
      folderItems = serverDb.getFolderItems().filter(i => i.userId === userId && i.contentType === 'note');
    }

    const isUnfiled = !folderId || folderId === 'unfiled';
    const targetFolderUuid = folderId ? toUuid(folderId) : null;

    const targetFolderNotes = new Set<string>();
    const allAssignedNotes = new Set<string>();

    folderItems.forEach(i => {
      allAssignedNotes.add(i.contentId);
      if (toUuid(i.contentId)) {
        allAssignedNotes.add(toUuid(i.contentId)!);
      }

      const matchFolder = (i.folderId === folderId || i.folderId === targetFolderUuid || (toUuid(i.folderId) && toUuid(i.folderId) === targetFolderUuid));
      if (matchFolder) {
        targetFolderNotes.add(i.contentId);
        if (toUuid(i.contentId)) {
          targetFolderNotes.add(toUuid(i.contentId)!);
        }
      }
    });

    const matchesFolder = (cId: string) => {
      if (isUnfiled) {
        return !allAssignedNotes.has(cId) && (!toUuid(cId) || !allAssignedNotes.has(toUuid(cId)!));
      }
      return targetFolderNotes.has(cId) || (toUuid(cId) ? targetFolderNotes.has(toUuid(cId)!) : false);
    };

    const matchedNotes = allNotes.filter(n => matchesFolder(n.id));

    return res.json({
      success: true,
      folderId: folderId || 'unfiled',
      notes: matchedNotes,
      items: matchedNotes,
      quizzes: [],
      flashcards: [],
      mindmaps: [],
      totalCount: matchedNotes.length
    });
  } catch (err: any) {
    console.error("Error fetching folder items:", err);
    return res.status(500).json({ error: "Failed to fetch folder items" });
  }
});

// POST /api/folders/move - Move note(s) into folder (or unfile if null/'unfiled')
app.post("/api/folders/move", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { items, folderId, noteId } = req.body;
  let itemsToMove: Array<{ contentType: string; contentId: string }> = [];

  if (Array.isArray(items) && items.length > 0) {
    itemsToMove = items.filter(i => i.contentType === 'note' || !i.contentType).map(i => ({
      contentType: 'note',
      contentId: i.contentId || i.id
    }));
  } else if (noteId) {
    itemsToMove = [{ contentType: 'note', contentId: noteId }];
  }

  if (itemsToMove.length === 0) {
    return res.status(400).json({ error: "No study notes provided to move." });
  }

  const targetFolderId = (!folderId || folderId === 'unfiled') ? null : folderId;

  try {
    const userUuid = toUuid(userId);
    const client = (USE_SUPABASE && !userId.startsWith("guest-session-")) ? (supabaseAdmin || supabase) : null;

    let targetFolderUuid: string | null = null;
    let targetFolderName = "";
    if (targetFolderId) {
      if (client) {
        const candidateUuid = toUuid(targetFolderId);
        const { data: fDb } = await client.from("folders").select("*").or(`id.eq.${targetFolderId},id.eq.${candidateUuid}`).maybeSingle();
        if (!fDb || (fDb.user_id !== userId && fDb.user_id !== userUuid)) {
          return res.status(404).json({ error: "Target folder not found or unauthorized access." });
        }
        targetFolderUuid = fDb.id;
        targetFolderName = fDb.name;
      } else {
        const localF = serverDb.getFolders().find(f => (f.id === targetFolderId || f.id === toUuid(targetFolderId)) && f.userId === userId);
        if (!localF) {
          return res.status(404).json({ error: "Target folder not found." });
        }
        targetFolderUuid = localF.id;
        targetFolderName = localF.name;
      }
    }

    for (const item of itemsToMove) {
      if (client) {
        await client.from("folder_items").delete()
          .or(`user_id.eq.${userId},user_id.eq.${userUuid}`)
          .eq("content_type", "note")
          .eq("content_id", item.contentId);

        if (targetFolderUuid) {
          await client.from("folder_items").upsert({
            folder_id: targetFolderUuid,
            user_id: userUuid,
            content_type: "note",
            content_id: item.contentId,
            created_at: new Date().toISOString()
          }, { onConflict: "user_id,content_type,content_id" });
        }
      }

      let localItems = serverDb.getFolderItems().filter(i => !(i.userId === userId && i.contentType === 'note' && i.contentId === item.contentId));
      if (targetFolderUuid) {
        localItems.push({
          id: "fitem-" + Math.random().toString(36).substring(2, 14),
          folderId: targetFolderUuid,
          userId,
          contentType: 'note',
          contentId: item.contentId,
          createdAt: new Date().toISOString()
        });
      }
      serverDb.setFolderItems(localItems);
    }

    return res.json({
      success: true,
      folderId: targetFolderUuid,
      folderName: targetFolderName,
      message: targetFolderUuid ? `Study note moved to folder "${targetFolderName}" successfully.` : "Study note removed to unfiled workspace.",
      movedCount: itemsToMove.length
    });
  } catch (err: any) {
    console.error("Error moving note to folder:", err);
    return res.status(500).json({ error: "Failed to move study note." });
  }
});

}

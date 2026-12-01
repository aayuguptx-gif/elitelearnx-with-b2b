import type { Express } from "express";
import { serverDb } from "../../serverDb";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { toUuid } from "../../utils/uuid";
import type { Note, Quiz } from "../../types";

export interface NoteShareRouteDependencies {
  useSupabase: boolean;
  getAuthUserId: (req: any) => Promise<string | null>;
  mapSupabaseNoteToLocal: (dbNote: any) => Note;
}

export function registerNoteShareRoutes(app: Express, deps: NoteShareRouteDependencies) {
  const {
    useSupabase: USE_SUPABASE,
    getAuthUserId,
    mapSupabaseNoteToLocal
  } = deps;

// ==========================================
// FEATURE 1: Public Share Note Routes
// ==========================================

// Get a public note by shareSlug
app.get("/api/public-note/:shareSlug", async (req, res) => {
  const { shareSlug } = req.params;
  if (!shareSlug) {
    return res.status(400).json({ error: "Missing share slug" });
  }

  let note: Note | undefined = undefined;

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbNote, error } = await client
        .from("notes")
        .select("*")
        .eq("share_id", shareSlug)
        .eq("is_public", true)
        .eq("is_deleted", false)
        .maybeSingle();

      if (dbNote && !error) {
        note = mapSupabaseNoteToLocal(dbNote);
      }
    } catch (err) {
      console.error("Exception fetching public note from Supabase:", err);
    }
  }

  if (!note) {
    note = serverDb.getNotes().find(n => n.shareSlug === shareSlug && n.isPublic && !n.isDeleted);
  }

  if (!note) {
    return res.status(404).json({ error: "Shared note not found or access disabled" });
  }

  console.log("PUBLIC_NOTE_VIEWED");

  // Only return public data to prevent private data exposure
  res.json({
    success: true,
    note: {
      id: note.id,
      title: note.title,
      notesText: note.notesText,
      handwrittenText: note.handwrittenText,
      youtubeUrl: note.youtubeUrl,
      videoId: note.videoId,
      date: note.date,
      notesType: note.notesType,
      language: note.language,
      shareSlug: note.shareSlug,
      sharedAt: note.sharedAt,
      isPublic: note.isPublic
    }
  });
});

// Get share status for a note
app.get("/api/notes/share-status/:noteId", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { noteId } = req.params;
  let note = serverDb.getNotes().find(n => n.id === noteId && (n.userId === userId || n.userId === toUuid(userId)) && !n.isDeleted);

  if (!note && USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data } = await client.from("notes").select("*").eq("id", noteId).eq("user_id", userId).maybeSingle();
      if (data) {
        note = mapSupabaseNoteToLocal(data);
      }
    } catch (e) {
      console.error("Error fetching share-status from Supabase:", e);
    }
  }

  if (!note) {
    return res.status(404).json({ error: "Note not found or access denied" });
  }

  res.json({
    success: true,
    isPublic: !!note.isPublic,
    shareSlug: note.shareSlug || (note.isPublic ? `sn-${note.id.slice(0, 8)}` : ""),
    sharedAt: note.sharedAt
  });
});

// Configure sharing for a note (supports /api/notes/share and /api/notes/toggle-share)
app.post(["/api/notes/share", "/api/notes/toggle-share"], async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { noteId, isPublic } = req.body;
  if (!noteId) {
    return res.status(400).json({ error: "Missing Note ID" });
  }

  let dbNote: any = null;
  let computedShareSlug = "";

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from("notes")
        .select("*")
        .eq("id", noteId)
        .eq("user_id", userId)
        .maybeSingle();

      if (data && !error) {
        dbNote = data;
        computedShareSlug = dbNote.share_id || ("sn-" + Math.random().toString(36).substring(2, 11) + Math.random().toString(36).substring(2, 11));
        
        const { error: updateError } = await client
          .from("notes")
          .update({
            is_public: !!isPublic,
            share_id: !!isPublic ? computedShareSlug : dbNote.share_id
          })
          .eq("id", noteId)
          .eq("user_id", userId);

        if (updateError) {
          console.error("Supabase note share update failed:", updateError);
        }
      }
    } catch (err) {
      console.error("Exception in Supabase note share:", err);
    }
  }

  const notes = serverDb.getNotes();
  const noteIndex = notes.findIndex(n => n.id === noteId && (n.userId === userId || n.userId === toUuid(userId)) && !n.isDeleted);
  
  if (noteIndex === -1 && !dbNote) {
    return res.status(404).json({ error: "Note not found or access denied" });
  }

  let finalIsPublic = !!isPublic;
  let finalShareSlug = computedShareSlug;
  let finalSharedAt = new Date().toISOString();

  if (noteIndex !== -1) {
    const note = notes[noteIndex];
    note.isPublic = !!isPublic;
    
    if (note.isPublic) {
      note.sharedAt = finalSharedAt;
      if (!note.shareSlug) {
        note.shareSlug = computedShareSlug || ("sn-" + Math.random().toString(36).substring(2, 11) + Math.random().toString(36).substring(2, 11));
      }
      finalShareSlug = note.shareSlug;
      console.log("SHARE_LINK_CREATED");
    } else {
      finalSharedAt = "";
      finalShareSlug = note.shareSlug || computedShareSlug || "";
      console.log("SHARE_LINK_DISABLED");
    }
    serverDb.setNotes(notes);
  } else if (dbNote) {
    if (finalIsPublic) {
      console.log("SHARE_LINK_CREATED");
    } else {
      finalSharedAt = "";
      finalShareSlug = dbNote.share_id || "";
      console.log("SHARE_LINK_DISABLED");
    }
  }

  res.json({
    success: true,
    isPublic: finalIsPublic,
    shareSlug: finalShareSlug,
    sharedAt: finalIsPublic ? finalSharedAt : undefined
  });
});

}

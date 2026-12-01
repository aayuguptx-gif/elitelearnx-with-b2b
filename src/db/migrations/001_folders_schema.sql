-- =========================================================================
-- ELITELEARNX - FOLDER ORGANIZER ADDITIVE SCHEMA MIGRATION
-- Non-destructive additive migration for folders and folder memberships
-- =========================================================================

-- 1. Create public.folders table
CREATE TABLE IF NOT EXISTS public.folders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL,
    name TEXT NOT NULL CHECK (char_length(trim(name)) > 0 AND char_length(name) <= 100),
    color TEXT DEFAULT '#7C4DEF',
    icon TEXT DEFAULT 'folder',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for user query performance
CREATE INDEX IF NOT EXISTS idx_folders_user_id ON public.folders(user_id);

-- Enable RLS
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;

-- Folders RLS Policies
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'folders' AND policyname = 'Users can select own folders') THEN
        CREATE POLICY "Users can select own folders" ON public.folders FOR SELECT USING (user_id = auth.uid()::text OR user_id = auth.jwt()->>'sub');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'folders' AND policyname = 'Users can insert own folders') THEN
        CREATE POLICY "Users can insert own folders" ON public.folders FOR INSERT WITH CHECK (user_id = auth.uid()::text OR user_id = auth.jwt()->>'sub');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'folders' AND policyname = 'Users can update own folders') THEN
        CREATE POLICY "Users can update own folders" ON public.folders FOR UPDATE USING (user_id = auth.uid()::text OR user_id = auth.jwt()->>'sub');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'folders' AND policyname = 'Users can delete own folders') THEN
        CREATE POLICY "Users can delete own folders" ON public.folders FOR DELETE USING (user_id = auth.uid()::text OR user_id = auth.jwt()->>'sub');
    END IF;
END $$;


-- 2. Create public.folder_items table
CREATE TABLE IF NOT EXISTS public.folder_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    folder_id UUID NOT NULL REFERENCES public.folders(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    content_type TEXT NOT NULL CHECK (content_type IN ('note', 'quiz', 'flashcard', 'mindmap')),
    content_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_user_content_membership UNIQUE (user_id, content_type, content_id)
);

-- Index for folder membership lookups and unfiled queries
CREATE INDEX IF NOT EXISTS idx_folder_items_folder_id ON public.folder_items(folder_id);
CREATE INDEX IF NOT EXISTS idx_folder_items_user_content ON public.folder_items(user_id, content_type, content_id);

-- Enable RLS
ALTER TABLE public.folder_items ENABLE ROW LEVEL SECURITY;

-- Folder Items RLS Policies
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'folder_items' AND policyname = 'Users can select own folder items') THEN
        CREATE POLICY "Users can select own folder items" ON public.folder_items FOR SELECT USING (user_id = auth.uid()::text OR user_id = auth.jwt()->>'sub');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'folder_items' AND policyname = 'Users can insert own folder items') THEN
        CREATE POLICY "Users can insert own folder items" ON public.folder_items FOR INSERT WITH CHECK (user_id = auth.uid()::text OR user_id = auth.jwt()->>'sub');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'folder_items' AND policyname = 'Users can update own folder items') THEN
        CREATE POLICY "Users can update own folder items" ON public.folder_items FOR UPDATE USING (user_id = auth.uid()::text OR user_id = auth.jwt()->>'sub');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'folder_items' AND policyname = 'Users can delete own folder items') THEN
        CREATE POLICY "Users can delete own folder items" ON public.folder_items FOR DELETE USING (user_id = auth.uid()::text OR user_id = auth.jwt()->>'sub');
    END IF;
END $$;

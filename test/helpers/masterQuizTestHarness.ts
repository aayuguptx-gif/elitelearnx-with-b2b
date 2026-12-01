import './offlineEnvInit';
import http from 'http';
import express from 'express';
import { createAuthService } from '../../src/server/services/authService';
import { createSupabaseUserSync } from '../../src/server/services/supabaseUserSync';
import { createGamificationCore } from '../../src/server/services/gamificationCore';
import { createCreditsService } from '../../src/server/services/creditsService';
import { createSupabasePersist } from '../../src/server/services/supabasePersist';
import { createLearningHelpers, UNIVERSAL_QUIZ_QUALITY_PROMPT } from '../../src/server/services/learningHelpers';
import { generateId, isAdmin } from '../../src/server/services/coreHelpers';
import { generateWithProviderFallback } from '../../src/server/services/aiProviders';
import { registerAuthRoutes } from '../../src/server/routes/authRoutes';
import { registerFolderRoutes } from '../../src/server/routes/folderRoutes';
import { registerMasterQuizRoutes } from '../../src/server/routes/masterQuizRoutes';

export interface MasterQuizTestServer {
  baseUrl: string;
  close: () => Promise<void>;
}

/**
 * Starts an isolated ephemeral Express server with real auth, folder, and Master Quiz routes
 * backed by in-memory serverDb + live AI provider fallback (USE_SUPABASE=false, DISABLE_LOCAL_DISK_DB=true).
 */
export async function startMasterQuizTestServer(): Promise<MasterQuizTestServer> {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const useSupabase = false;

  const { sessions, resolveUserIdFromToken, getAuthUserId } = createAuthService({ useSupabase });
  const { ensureUserInSupabase } = createSupabaseUserSync({ useSupabase, isAdmin });
  const {
    getUserGamification,
    saveUserGamification,
    evaluateUserBadges,
    enrichUser
  } = createGamificationCore({ useSupabase, ensureUserInSupabase });

  const { getSupabaseCredits, getUserCreditSummary } = createCreditsService({
    useSupabase,
    enrichUser
  });

  const { mapSupabaseNoteToLocal } = createSupabasePersist({
    useSupabase,
    generateId,
    ensureUserInSupabase
  });

  const { getAuthoritativeSavedNote } = createLearningHelpers({
    useSupabase,
    generateId,
    ensureUserInSupabase,
    mapSupabaseNoteToLocal
  });

  registerAuthRoutes(app, {
    useSupabase,
    sessions,
    resolveUserIdFromToken,
    getAuthUserId,
    ensureUserInSupabase,
    enrichUser,
    getSupabaseCredits,
    getUserCreditSummary
  });

  registerFolderRoutes(app, {
    useSupabase,
    resolveUserIdFromToken,
    getAuthUserId,
    ensureUserInSupabase,
    getUserGamification,
    evaluateUserBadges,
    saveUserGamification,
    mapSupabaseNoteToLocal
  });

  registerMasterQuizRoutes(app, {
    useSupabase,
    getAuthUserId,
    getAuthoritativeSavedNote,
    generateWithProviderFallback,
    universalQuizQualityPrompt: UNIVERSAL_QUIZ_QUALITY_PROMPT
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      })
  };
}

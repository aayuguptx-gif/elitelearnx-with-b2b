/**
 * Centralized registry and cleanup helpers for client-side localStorage & sessionStorage.
 * Ensures logout and session invalidation remove all user/session/draft/pending keys
 * without leaving stale clutter or wiping device UI preferences like theme.
 */

export const PRESERVED_PREFERENCE_KEYS = ['elitelearnx_theme'] as const;

export const AUTH_STORAGE_KEYS = [
  'token',
  'refresh_token',
  'token_expires_at',
  'guest_token',
  'guestSessionId'
] as const;

export const USER_LOCAL_STORAGE_KEYS = [
  ...AUTH_STORAGE_KEYS,
  'elite_portal_mode',
  'elite_institute_member',
  'elite_institute_branding',
  'elite_active_note',
  'elite_voice_draft',
  'elx_voice_draft_b2b',
  'elx_voice_draft_home',
  'elx_voice_draft_modal',
  'analytics_history',
  'registeredFromPopup',
  'pending_checkout_plan',
  'pending_coupon',
  'pending_view_note_id',
  'pending_view_quiz_id',
  'pending_view_fc_id',
  'pending_view_map_id',
  'pending_oral_test_notes_context',
  'pending_oral_test_note_ids',
  'pending_oral_test_notes_titles',
  'pending_oral_test_difficulty',
  'pending_oral_test_language',
  'pending_oral_test_question_count',
  'pending_oral_test_trigger'
] as const;

export const USER_LOCAL_STORAGE_PREFIXES = [
  'elx_voice_draft_',
  'pending_oral_test_',
  'pending_view_',
  'elite_'
] as const;

export const USER_SESSION_STORAGE_KEYS = [
  'active_master_quiz_room',
  'pending_master_quiz_room',
  'pending_onboarding_inst_id'
] as const;

export const USER_SESSION_STORAGE_PREFIXES = [
  'elitelearnx_celebrated_'
] as const;

export interface StorageLike {
  length: number;
  key(index: number): string | null;
  removeItem(key: string): void;
}

function getDefaultLocalStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function getDefaultSessionStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function removeMatchingPrefixKeys(
  storage: StorageLike,
  prefixes: readonly string[],
  preservedKeys: ReadonlySet<string>
): void {
  const keysToRemove: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (!key || preservedKeys.has(key)) continue;
    if (prefixes.some(prefix => key.startsWith(prefix))) {
      keysToRemove.push(key);
    }
  }
  for (const key of keysToRemove) {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage quota/security errors on cleanup
    }
  }
}

/**
 * Clears only authentication token keys (e.g. on 401 token expiry).
 */
export function clearAuthStorage(localStore: StorageLike | null = getDefaultLocalStorage()): void {
  if (!localStore) return;
  for (const key of AUTH_STORAGE_KEYS) {
    try {
      localStore.removeItem(key);
    } catch {
      // Ignore
    }
  }
}

/**
 * Clears all user-scoped localStorage and sessionStorage keys on logout,
 * preserving device UI preferences such as `elitelearnx_theme`.
 */
export function clearAllUserStorage(options?: {
  preserveTheme?: boolean;
  localStore?: StorageLike | null;
  sessionStore?: StorageLike | null;
}): void {
  const preserveTheme = options?.preserveTheme ?? true;
  const localStore = options?.localStore !== undefined ? options.localStore : getDefaultLocalStorage();
  const sessionStore = options?.sessionStore !== undefined ? options.sessionStore : getDefaultSessionStorage();

  const preserved = new Set<string>(preserveTheme ? PRESERVED_PREFERENCE_KEYS : []);

  if (localStore) {
    for (const key of USER_LOCAL_STORAGE_KEYS) {
      if (preserved.has(key)) continue;
      try {
        localStore.removeItem(key);
      } catch {
        // Ignore
      }
    }
    removeMatchingPrefixKeys(localStore, USER_LOCAL_STORAGE_PREFIXES, preserved);
  }

  if (sessionStore) {
    for (const key of USER_SESSION_STORAGE_KEYS) {
      try {
        sessionStore.removeItem(key);
      } catch {
        // Ignore
      }
    }
    removeMatchingPrefixKeys(sessionStore, USER_SESSION_STORAGE_PREFIXES, preserved);
  }
}

import assert from 'node:assert/strict';
import {
  clearAllUserStorage,
  clearAuthStorage,
  USER_LOCAL_STORAGE_KEYS,
  USER_SESSION_STORAGE_KEYS,
  type StorageLike
} from '../src/utils/clientStorage';

class MockStorage implements StorageLike {
  private map = new Map<string, string>();

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  get length(): number {
    return this.map.size;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

let passed = 0;
let failed = 0;

function runTest(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`✅ ${name}`);
    passed += 1;
  } catch (err: any) {
    console.error(`❌ ${name}:`, err?.message || err);
    failed += 1;
  }
}

runTest('clearAllUserStorage removes all registered & prefixed user keys while preserving theme', () => {
  const local = new MockStorage();
  const session = new MockStorage();

  for (const key of USER_LOCAL_STORAGE_KEYS) {
    local.setItem(key, 'value');
  }
  local.setItem('elx_voice_draft_custom', 'draft');
  local.setItem('elite_custom_flag', '1');
  local.setItem('elitelearnx_theme', 'dark');
  local.setItem('unrelated_vendor_key', 'keep');

  for (const key of USER_SESSION_STORAGE_KEYS) {
    session.setItem(key, 'session-val');
  }
  session.setItem('elitelearnx_celebrated_course_42', 'true');
  session.setItem('other_session_key', 'keep');

  clearAllUserStorage({ localStore: local, sessionStore: session });

  for (const key of USER_LOCAL_STORAGE_KEYS) {
    assert.equal(local.getItem(key), null, `Expected ${key} to be cleared`);
  }
  assert.equal(local.getItem('elx_voice_draft_custom'), null);
  assert.equal(local.getItem('elite_custom_flag'), null);
  assert.equal(local.getItem('elitelearnx_theme'), 'dark');
  assert.equal(local.getItem('unrelated_vendor_key'), 'keep');

  for (const key of USER_SESSION_STORAGE_KEYS) {
    assert.equal(session.getItem(key), null, `Expected session ${key} to be cleared`);
  }
  assert.equal(session.getItem('elitelearnx_celebrated_course_42'), null);
  assert.equal(session.getItem('other_session_key'), 'keep');
});

runTest('clearAuthStorage removes only auth keys and leaves preferences/drafts intact', () => {
  const local = new MockStorage();
  local.setItem('token', 'jwt');
  local.setItem('refresh_token', 'rt');
  local.setItem('token_expires_at', '12345');
  local.setItem('guest_token', 'gt');
  local.setItem('guestSessionId', 'gs');
  local.setItem('elitelearnx_theme', 'light');
  local.setItem('elx_voice_draft_home', 'notes draft');

  clearAuthStorage(local);

  assert.equal(local.getItem('token'), null);
  assert.equal(local.getItem('refresh_token'), null);
  assert.equal(local.getItem('token_expires_at'), null);
  assert.equal(local.getItem('guest_token'), null);
  assert.equal(local.getItem('guestSessionId'), null);
  assert.equal(local.getItem('elitelearnx_theme'), 'light');
  assert.equal(local.getItem('elx_voice_draft_home'), 'notes draft');
});

console.log(`\nClient storage suite: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

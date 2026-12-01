import assert from 'assert';
import { classifyError, getErrorMessage } from '../src/utils/errorMapper';

console.log('==========================================================================');
console.log('RUNNING USER-FRIENDLY ERROR TOAST MAPPER TESTS');
console.log('==========================================================================');

let passed = 0;

// 1. Raw PostgreSQL / PostgREST error strings & codes must map to friendly messages
{
  const cases = [
    { input: 'infinite recursion detected in policy for relation "users" (42P17)', forbidden: '42P17' },
    { input: 'insert or update on table "batches" violates foreign key constraint "fk_inst" (23503)', forbidden: '23503' },
    { input: 'duplicate key value violates unique constraint "users_email_key" (23505)', forbidden: '23505' },
    { input: { code: '23502', message: 'null value in column "name" violates not-null constraint' }, forbidden: '23502' },
    { input: { error: 'invalid input syntax for type uuid: "abc" (22P02)' }, forbidden: '22P02' },
    { input: { code: 'PGRST116', error: 'JSON object requested, multiple (or no) rows returned' }, forbidden: 'PGRST116' },
  ];

  for (const c of cases) {
    const msg = getErrorMessage(c.input);
    assert.ok(!msg.includes(c.forbidden), `Raw DB code ${c.forbidden} leaked in: ${msg}`);
    assert.ok(msg.length > 10, 'Friendly message must be descriptive');

    const classified = classifyError(c.input);
    assert.ok(!classified.error.includes(c.forbidden), `classifyError leaked ${c.forbidden}`);
  }
  console.log('✅ [PASS] PostgreSQL/PostgREST raw codes (42P17, 23503, 23505, 23502, 22P02, PGRST116) sanitized');
  passed++;
}

// 2. Normal business validation messages are preserved
{
  const msg = getErrorMessage({ error: 'Batch selection is compulsory.' });
  assert.strictEqual(msg, 'Batch selection is compulsory.');
  console.log('✅ [PASS] Normal user-facing validation messages preserved');
  passed++;
}

console.log(`\nTEST SUMMARY: ${passed} passed, 0 failed.`);

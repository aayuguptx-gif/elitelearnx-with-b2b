import assert from 'assert';
import {
  AiTaskQueue,
  ProviderCircuitBreaker,
  isRetryableAiError,
  recordKeyQuotaCooldown,
  clearKeyCooldown,
  getShortestKeyCooldownRemainingMs,
} from '../src/utils/aiQueue';

async function runTests() {
  console.log('==========================================================================');
  console.log('RUNNING AI PROVIDER CIRCUIT BREAKER & RETRY QUEUE TESTS');
  console.log('==========================================================================');

  let passed = 0;

  // 1. Exponential backoff on ProviderCircuitBreaker trips
  {
    const cb = new ProviderCircuitBreaker(2, 100, 1000);
    assert.strictEqual(cb.canAttempt('gemini'), true);

    cb.recordFailure('gemini');
    assert.strictEqual(cb.canAttempt('gemini'), true); // 1 < threshold 2

    cb.recordFailure('gemini'); // Trip 1 -> 100ms
    assert.strictEqual(cb.canAttempt('gemini'), false);
    const snap1 = cb.getSnapshot().gemini;
    assert.strictEqual(snap1.state, 'OPEN');
    assert.strictEqual(snap1.tripCount, 1);
    assert.ok(snap1.openRemainingMs > 0 && snap1.openRemainingMs <= 105);

    // Wait for HALF_OPEN probe
    await new Promise((r) => setTimeout(r, 120));
    assert.strictEqual(cb.canAttempt('gemini'), true); // HALF_OPEN probe

    cb.recordFailure('gemini'); // Trip 2 -> 200ms
    const snap2 = cb.getSnapshot().gemini;
    assert.strictEqual(snap2.state, 'OPEN');
    assert.strictEqual(snap2.tripCount, 2);
    assert.ok(snap2.openRemainingMs > 120 && snap2.openRemainingMs <= 210);

    cb.recordSuccess('gemini');
    const snapReset = cb.getSnapshot().gemini;
    assert.strictEqual(snapReset.state, 'CLOSED');
    assert.strictEqual(snapReset.tripCount, 0);
    assert.strictEqual(snapReset.failures, 0);
    console.log('✅ [PASS] ProviderCircuitBreaker exponential backoff & reset');
    passed++;
  }

  // 2. AiTaskQueue.enqueueWithRetry retries transient 429/503 and skips 400
  {
    const q = new AiTaskQueue({ maxConcurrency: 2, maxQueueSize: 20 });
    let attempts = 0;
    const result = await q.enqueueWithRetry(
      async () => {
        attempts++;
        if (attempts < 3) {
          const err: any = new Error('HTTP 429 rate limit');
          err.status = 429;
          throw err;
        }
        return 'ok';
      },
      { maxRetries: 2, baseDelayMs: 50, maxDelayMs: 120, label: 'test-retry' }
    );
    assert.strictEqual(result, 'ok');
    assert.strictEqual(attempts, 3);
    assert.strictEqual(q.getStats().retried, 2);

    // Non-retryable 400 should fail immediately without retry
    let badAttempts = 0;
    await assert.rejects(
      () =>
        q.enqueueWithRetry(
          async () => {
            badAttempts++;
            const err: any = new Error('HTTP 400 Bad Request');
            err.status = 400;
            throw err;
          },
          { maxRetries: 2, baseDelayMs: 50, maxDelayMs: 100 }
        ),
      /400/
    );
    assert.strictEqual(badAttempts, 1);
    assert.strictEqual(isRetryableAiError({ status: 400, message: 'Bad Request' }), false);
    assert.strictEqual(isRetryableAiError({ status: 503, message: 'Overload' }), true);
    console.log('✅ [PASS] AiTaskQueue.enqueueWithRetry transient retry & 400 fast-fail');
    passed++;
  }

  // 3. getShortestKeyCooldownRemainingMs checks all keys vs partial cooldown
  {
    const k1 = 'test-key-1';
    const k2 = 'test-key-2';
    clearKeyCooldown(k1);
    clearKeyCooldown(k2);

    recordKeyQuotaCooldown(k1);
    assert.strictEqual(getShortestKeyCooldownRemainingMs([k1, k2]), 0);

    recordKeyQuotaCooldown(k2);
    const remaining = getShortestKeyCooldownRemainingMs([k1, k2]);
    assert.ok(remaining > 20_000 && remaining <= 30_500);

    clearKeyCooldown(k1);
    clearKeyCooldown(k2);
    console.log('✅ [PASS] getShortestKeyCooldownRemainingMs all-keys vs partial cooldown');
    passed++;
  }

  console.log(`\nTEST SUMMARY: ${passed} passed, 0 failed.`);
}

runTests().catch((err) => {
  console.error('❌ [FAIL]', err);
  process.exit(1);
});

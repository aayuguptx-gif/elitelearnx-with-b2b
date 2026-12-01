import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { serverDb } from '../src/serverDb';
import { createCreditsService } from '../src/server/services/creditsService';

async function runTests() {
  console.log('==========================================================================');
  console.log('RUNNING TRANSACTION ROLLBACK & AUTOMATIC CREDIT REFUND TESTS');
  console.log('==========================================================================');

  let passed = 0;

  // 1. Registered local user credit deduction + idempotent automatic refund
  {
    const origUsers = serverDb.getUsers();
    const origLedger = serverDb.getCreditLedger();
    const testUserId = `rollback-test-user-${Date.now()}`;
    const testGenId = `rollback-test-gen-${Date.now()}`;

    try {
      serverDb.setUsers([
        ...origUsers,
        {
          id: testUserId,
          email: `${testUserId}@example.com`,
          name: 'Rollback Test User',
          creditsRemaining: 5,
        } as any,
      ]);

      const { handleCreditDeductionOnSuccess, refundCreditOnFailure } = createCreditsService({
        useSupabase: false,
        enrichUser: async (u) => u,
      });

      const afterDeduct = await handleCreditDeductionOnSuccess(
        testUserId,
        testGenId,
        'note',
        'Test note deduction',
        { headers: {}, ip: '127.0.0.1' },
        2
      );
      assert.strictEqual(afterDeduct, 3);

      // First refund must restore 2 credits (3 -> 5)
      const refund1 = await refundCreditOnFailure(
        testUserId,
        testGenId,
        { headers: {}, ip: '127.0.0.1' },
        2,
        'AI note generation failed'
      );
      assert.strictEqual(refund1.refunded, true);
      assert.strictEqual(refund1.creditsRemaining, 5);

      // Second refund for the same generationId must be a safe no-op (no double refund)
      const refund2 = await refundCreditOnFailure(
        testUserId,
        testGenId,
        { headers: {}, ip: '127.0.0.1' },
        2
      );
      assert.strictEqual(refund2.refunded, false);

      const finalUser = serverDb.getUsers().find((u) => u.id === testUserId);
      assert.strictEqual(finalUser?.creditsRemaining, 5);
      console.log('✅ [PASS] Idempotent automatic credit refund on AI generation failure');
      passed++;
    } finally {
      serverDb.setUsers(origUsers);
      serverDb.setCreditLedger(origLedger);
    }
  }

  // 2. Contract check: notesRoutes catch block + instituteRouter wallet rollback
  {
    const notesSrc = fs.readFileSync(path.resolve('src/server/routes/notesRoutes.ts'), 'utf8');
    assert.ok(
      notesSrc.includes('await refundCredit(job.userId, job.id, req, job.requiredCredits || 1)'),
      'notesRoutes pipeline catch block must await refundCredit'
    );

    const instSrc = fs.readFileSync(path.resolve('src/institute/instituteRouter.ts'), 'utf8');
    assert.ok(
      instSrc.includes('function rollbackWalletTransaction('),
      'instituteRouter must define rollbackWalletTransaction'
    );
    assert.ok(
      instSrc.includes('rollbackWalletTransaction({'),
      'instituteRouter must invoke rollbackWalletTransaction on post-deduction failure'
    );
    console.log('✅ [PASS] Pipeline catch & institute wallet rollback contracts verified');
    passed++;
  }

  console.log(`\nTEST SUMMARY: ${passed} passed, 0 failed.`);
}

runTests().catch((err) => {
  console.error('❌ [FAIL]', err);
  process.exit(1);
});

import assert from 'assert';
import {
  registerLifecycleTimer,
  stopAllLifecycleTimers,
  getActiveLifecycleTimerNames,
  reapStaleMasterQuizState,
  reapEmptyLiveKitRooms,
} from '../src/server/services/roomLifecycleManager';

async function runTests() {
  console.log('==========================================================================');
  console.log('RUNNING LIVEKIT & MASTER QUIZ ROOM LIFECYCLE CLEANUP TESTS');
  console.log('==========================================================================');

  let passed = 0;

  // 1. Timer deduplication & clean shutdown
  {
    stopAllLifecycleTimers();
    const h1 = registerLifecycleTimer('test-reaper', 60_000, () => {});
    const h2 = registerLifecycleTimer('test-reaper', 60_000, () => {});
    assert.notStrictEqual(h1, h2);
    assert.deepStrictEqual(getActiveLifecycleTimerNames(), ['test-reaper']);

    const stopped = stopAllLifecycleTimers();
    assert.strictEqual(stopped, 1);
    assert.deepStrictEqual(getActiveLifecycleTimerNames(), []);
    console.log('✅ [PASS] Singleton timer registry prevents duplicate zombie intervals');
    passed++;
  }

  // 2. Empty/stale Master Quiz room & individual session reaping
  {
    const now = Date.now();
    const rooms: Record<string, any> = {
      EMPTY_OLD: {
        status: 'WAITING',
        roomType: 'instant',
        createdAt: new Date(now - 50 * 60 * 1000).toISOString(),
        participants: [],
      },
      ACTIVE_WITH_USERS: {
        status: 'WAITING',
        roomType: 'instant',
        createdAt: new Date(now - 50 * 60 * 1000).toISOString(),
        participants: [{ userId: 'u1' }],
      },
      FUTURE_SCHEDULED: {
        status: 'CREATED',
        roomType: 'scheduled',
        scheduledStartTime: new Date(now + 60 * 60 * 1000).toISOString(),
        createdAt: new Date(now - 60 * 60 * 1000).toISOString(),
        participants: [],
      },
      COMPLETED_OLD: {
        status: 'COMPLETED',
        createdAt: new Date(now - 90 * 60 * 1000).toISOString(),
        completedAt: new Date(now - 35 * 60 * 1000).toISOString(),
        participants: [],
      },
    };
    const individualSessions: Record<string, any> = {
      OLD_SESSION: { createdAt: new Date(now - 7 * 60 * 60 * 1000).toISOString() },
      FRESH_SESSION: { createdAt: new Date(now - 10 * 60 * 1000).toISOString() },
    };

    const summary = reapStaleMasterQuizState(rooms, individualSessions, now);
    assert.deepStrictEqual(summary.reapedRooms.sort(), ['COMPLETED_OLD', 'EMPTY_OLD']);
    assert.deepStrictEqual(summary.reapedIndividualSessions, ['OLD_SESSION']);
    assert.ok(rooms.ACTIVE_WITH_USERS, 'Active room with participants must be preserved');
    assert.ok(rooms.FUTURE_SCHEDULED, 'Future scheduled room must be preserved');
    assert.ok(individualSessions.FRESH_SESSION, 'Fresh individual session must be preserved');
    console.log('✅ [PASS] reapStaleMasterQuizState reaps empty/stale rooms & preserves active/scheduled ones');
    passed++;
  }

  // 3. LiveKit reaper no-ops cleanly when LiveKit env vars are absent
  {
    const prevUrl = process.env.LIVEKIT_URL;
    delete process.env.LIVEKIT_URL;
    const reaped = await reapEmptyLiveKitRooms(900);
    assert.deepStrictEqual(reaped, []);
    if (prevUrl !== undefined) process.env.LIVEKIT_URL = prevUrl;
    console.log('✅ [PASS] reapEmptyLiveKitRooms handles missing LiveKit config gracefully');
    passed++;
  }

  console.log(`\nTEST SUMMARY: ${passed} passed, 0 failed.`);
}

runTests().catch((err) => {
  console.error('❌ [FAIL]', err);
  process.exit(1);
});

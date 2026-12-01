import assert from 'assert';
import http from 'http';
import express from 'express';
import { instituteStore } from '../src/institute/instituteStore';
import { serverDb } from '../src/serverDb';

async function runAdminRoleAssignmentSuite() {
  console.log('🧪 Starting Super Admin Dynamic Role & Permission Suite...\n');

  const app = express();
  app.use(express.json());

  const mockSessions: Record<string, string> = {};

  // Mock server setup
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`📡 Mock admin test server running at ${baseUrl}`);

  // Test setup data
  const superAdminId = `usr-super-${Date.now()}`;
  const readOnlyAdminId = `usr-auditor-${Date.now()}`;
  const targetUserId = `usr-target-${Date.now()}`;
  const instId = `inst-test-${Date.now()}`;

  // Create test institute
  const testInstitute = {
    id: instId,
    name: 'Allen Career Institute Kota',
    domain: 'allen.in',
    slug: 'allen-kota',
    directorName: 'Director Allen',
    directorEmail: `director-${Date.now()}@allen.in`,
    directorPasswordHash: 'hashed123',
    batchNames: ['NEET Top 50', 'JEE Advanced Prime'],
    createdAt: new Date().toISOString(),
    status: 'active' as const
  };
  instituteStore.setInstitutes([...instituteStore.getInstitutes(), testInstitute as any]);

  // Seed local users into serverDb
  const initialUsers = [
    {
      id: superAdminId,
      email: 'admin@elitelearnx.com',
      name: 'Platform Super Admin',
      role: 'admin' as const,
      roleType: 'super_admin' as const,
      accessLevel: 'full_access' as const,
      affiliation: 'B2C'
    },
    {
      id: readOnlyAdminId,
      email: 'auditor@elitelearnx.com',
      name: 'Audit Officer',
      role: 'admin' as const,
      roleType: 'super_admin' as const,
      accessLevel: 'read_only' as const,
      affiliation: 'B2C'
    },
    {
      id: targetUserId,
      email: `learner-${Date.now()}@example.com`,
      name: 'Rohan Sharma',
      role: 'user' as const,
      roleType: 'normal_user' as const,
      affiliation: 'B2C'
    }
  ];
  serverDb.setUsers([...serverDb.getUsers(), ...initialUsers as any]);

  const superToken = `super-token-${Date.now()}`;
  const auditorToken = `auditor-token-${Date.now()}`;
  mockSessions[superToken] = superAdminId;
  mockSessions[auditorToken] = readOnlyAdminId;

  // Middleware mimicking server.ts verifyAdmin logic
  const verifyAdminMiddleware = (req: any, res: any, next: any) => {
    const token = req.headers.authorization?.replace('Bearer ', '').trim();
    const userId = mockSessions[token];
    if (!userId) return res.status(401).json({ error: 'Unauthorized access' });

    const user = serverDb.getUsers().find(u => u.id === userId);
    if (!user || (user.role !== 'admin' && user.roleType !== 'super_admin')) {
      return res.status(403).json({ error: 'Access Denied' });
    }

    req.adminUserId = userId;
    req.adminEmail = user.email;
    req.adminAccessLevel = user.accessLevel || 'full_access';
    next();
  };

  // Register endpoints matching server.ts implementation
  app.get('/api/admin/users-list', verifyAdminMiddleware, (req, res) => {
    const allUsers = serverDb.getUsers();
    const allMembers = instituteStore.getMembers();
    const allInstitutes = instituteStore.getInstitutes();

    const formatted = allUsers.map(u => {
      let roleType = u.roleType || (u.role === 'admin' ? 'super_admin' : 'normal_user');
      let affiliation = u.affiliation || 'B2C';
      let accessLevel = u.accessLevel || (roleType === 'super_admin' ? 'full_access' : undefined);

      const mem = allMembers.find(m => m.userId === u.id || (u.email && m.email?.toLowerCase() === u.email.toLowerCase()));
      if (mem) {
        if (roleType === 'normal_user') {
          roleType = mem.role as any;
        }
        if (affiliation === 'B2C') {
          const inst = allInstitutes.find(i => i.id === mem.instituteId);
          if (inst) affiliation = inst.name;
        }
      }

      return {
        id: u.id,
        email: u.email,
        name: u.name,
        roleType,
        affiliation,
        accessLevel
      };
    });

    res.json({ users: formatted });
  });

  app.post('/api/admin/users/action', verifyAdminMiddleware, (req: any, res) => {
    const { action, targetUserId, newRoleType, instituteId, accessLevel } = req.body;

    // Check read-only Super Admin restriction
    if (req.adminAccessLevel === 'read_only') {
      return res.status(403).json({
        error: "Action denied. This Super Admin account has 'read_only' audit mode permissions."
      });
    }

    if (action === 'assign-role') {
      if (!targetUserId || !newRoleType) {
        return res.status(400).json({ error: 'targetUserId and newRoleType are required.' });
      }

      const users = serverDb.getUsers();
      const targetUser = users.find(u => u.id === targetUserId);
      if (!targetUser) {
        return res.status(404).json({ error: 'Target user not found.' });
      }

      let updatedRoleType = newRoleType;
      let updatedAffiliation = 'B2C';
      let updatedAccessLevel = accessLevel || 'full_access';

      if (newRoleType === 'super_admin') {
        updatedRoleType = 'super_admin';
        updatedAffiliation = 'B2C';
        targetUser.role = 'admin';
        targetUser.roleType = 'super_admin';
        targetUser.affiliation = 'B2C';
        targetUser.accessLevel = updatedAccessLevel;
        serverDb.setUsers(users);
      } else if (newRoleType === 'institute_admin') {
        if (!instituteId) {
          return res.status(400).json({ error: 'instituteId is required when assigning institute_admin role.' });
        }
        const inst = instituteStore.getInstitutes().find(i => i.id === instituteId);
        if (!inst) {
          return res.status(404).json({ error: 'Selected institute not found.' });
        }
        updatedRoleType = 'institute_admin';
        updatedAffiliation = inst.name;
        targetUser.role = 'user';
        targetUser.roleType = 'institute_admin';
        targetUser.affiliation = inst.name;
        delete targetUser.accessLevel;
        serverDb.setUsers(users);

        // Add or update member in instituteStore
        const currentMembers = instituteStore.getMembers();
        const existingIdx = currentMembers.findIndex(m => m.userId === targetUser.id || m.email?.toLowerCase() === targetUser.email.toLowerCase());
        if (existingIdx >= 0) {
          currentMembers[existingIdx].role = 'institute_admin';
          currentMembers[existingIdx].instituteId = inst.id;
        } else {
          currentMembers.push({
            id: `mem-${Date.now()}`,
            instituteId: inst.id,
            userId: targetUser.id,
            role: 'institute_admin',
            name: targetUser.name || 'Institute Admin',
            loginId: `ELX-ADM-1234`,
            email: targetUser.email,
            status: 'active',
            batchIds: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          });
        }
        instituteStore.setMembers(currentMembers);
      } else {
        // normal_user
        updatedRoleType = 'normal_user';
        updatedAffiliation = 'B2C';
        targetUser.role = 'user';
        targetUser.roleType = 'normal_user';
        targetUser.affiliation = 'B2C';
        delete targetUser.accessLevel;
        serverDb.setUsers(users);

        // Clean up previous institute memberships
        const remainingMembers = instituteStore.getMembers().filter(m => m.userId !== targetUser.id && m.email?.toLowerCase() !== targetUser.email.toLowerCase());
        instituteStore.setMembers(remainingMembers);
      }

      return res.json({
        success: true,
        message: `User role successfully assigned to ${updatedRoleType} (${updatedAffiliation})`,
        roleType: updatedRoleType,
        affiliation: updatedAffiliation,
        accessLevel: updatedAccessLevel
      });
    }

    res.status(400).json({ error: 'Unsupported action' });
  });

  // ==================== TEST CASES ====================

  // Case 1: Initial state check
  console.log('📌 Test 1: Verify Initial User Listing shows Normal User with B2C affiliation');
  {
    const res = await fetch(`${baseUrl}/api/admin/users-list`, {
      headers: { 'Authorization': `Bearer ${superToken}` }
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    const rohan = data.users.find((u: any) => u.id === targetUserId);
    assert.ok(rohan, 'Rohan Sharma should be present');
    assert.strictEqual(rohan.roleType, 'normal_user');
    assert.strictEqual(rohan.affiliation, 'B2C');
    console.log('   ✓ Initial state verified: roleType=normal_user, affiliation=B2C');
  }

  // Case 2: Convert Normal User -> Platform Super Admin (Full Control)
  console.log('\n📌 Test 2: Convert Normal User to Platform Super Admin (Full Control)');
  {
    const res = await fetch(`${baseUrl}/api/admin/users/action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${superToken}`
      },
      body: JSON.stringify({
        action: 'assign-role',
        targetUserId,
        newRoleType: 'super_admin',
        accessLevel: 'full_access'
      })
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.roleType, 'super_admin');
    assert.strictEqual(data.affiliation, 'B2C');
    assert.strictEqual(data.accessLevel, 'full_access');

    // Verify in users-list
    const listRes = await fetch(`${baseUrl}/api/admin/users-list`, {
      headers: { 'Authorization': `Bearer ${superToken}` }
    });
    const listData = await listRes.json();
    if (!listData.users) {
      console.log('DEBUG listRes error:', listRes.status, listData);
    }
    const updated = listData.users.find((u: any) => u.id === targetUserId);
    assert.strictEqual(updated.roleType, 'super_admin');
    assert.strictEqual(updated.affiliation, 'B2C');
    assert.strictEqual(updated.accessLevel, 'full_access');
    console.log('   ✓ Super Admin promotion verified with full_access and B2C affiliation');
  }

  // Case 3: Convert Super Admin to Read-Only Auditor
  console.log('\n📌 Test 3: Change Super Admin Access Level to Read-Only (Audit Mode)');
  {
    const res = await fetch(`${baseUrl}/api/admin/users/action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${superToken}`
      },
      body: JSON.stringify({
        action: 'assign-role',
        targetUserId,
        newRoleType: 'super_admin',
        accessLevel: 'read_only'
      })
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.accessLevel, 'read_only');
    console.log('   ✓ Read-only permission flag successfully applied');
  }

  // Case 4: Verify Read-Only Super Admin is blocked from performing mutations (403 Forbidden)
  console.log('\n📌 Test 4: Verify Read-Only Super Admin cannot perform role mutations');
  {
    const res = await fetch(`${baseUrl}/api/admin/users/action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${auditorToken}`
      },
      body: JSON.stringify({
        action: 'assign-role',
        targetUserId,
        newRoleType: 'normal_user'
      })
    });
    assert.strictEqual(res.status, 403, 'Read-only admin should receive 403 Forbidden');
    const data = await res.json();
    assert.ok(data.error.includes('read_only'), 'Error message should clearly state read_only restriction');
    console.log('   ✓ Read-only guard verified: returned 403 Forbidden with proper warning');
  }

  // Case 5: Convert User to Institute Admin (Allen Career Institute)
  console.log('\n📌 Test 5: Convert User to Institute Admin with Institute Affiliation');
  {
    const res = await fetch(`${baseUrl}/api/admin/users/action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${superToken}`
      },
      body: JSON.stringify({
        action: 'assign-role',
        targetUserId,
        newRoleType: 'institute_admin',
        instituteId: instId
      })
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.roleType, 'institute_admin');
    assert.strictEqual(data.affiliation, 'Allen Career Institute Kota');

    // Verify in users-list
    const listRes = await fetch(`${baseUrl}/api/admin/users-list`, {
      headers: { 'Authorization': `Bearer ${superToken}` }
    });
    const listData = await listRes.json();
    if (!listData.users) {
      console.log('DEBUG listRes error:', listRes.status, listData);
    }
    const updated = listData.users.find((u: any) => u.id === targetUserId);
    assert.strictEqual(updated.roleType, 'institute_admin');
    assert.strictEqual(updated.affiliation, 'Allen Career Institute Kota');

    // Verify member exists in instituteStore
    const members = instituteStore.getMembers().filter(m => m.instituteId === instId && m.userId === targetUserId);
    assert.strictEqual(members.length, 1);
    assert.strictEqual(members[0].role, 'institute_admin');
    console.log('   ✓ Institute Admin conversion verified with affiliation and instituteStore membership');
  }

  // Case 6: Revert back to Normal B2C Student
  console.log('\n📌 Test 6: Revert User back to Normal B2C Student');
  {
    const res = await fetch(`${baseUrl}/api/admin/users/action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${superToken}`
      },
      body: JSON.stringify({
        action: 'assign-role',
        targetUserId,
        newRoleType: 'normal_user'
      })
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.roleType, 'normal_user');
    assert.strictEqual(data.affiliation, 'B2C');

    // Verify members cleaned up
    const members = instituteStore.getMembers().filter(m => m.userId === targetUserId);
    assert.strictEqual(members.length, 0, 'User should no longer be in institute members');
    console.log('   ✓ Revert to Normal User verified: affiliation=B2C, institute memberships cleaned up');
  }

  // Teardown
  server.close();
  console.log('\n🎉 ALL 6 DYNAMIC ROLE & PERMISSION TEST CASES PASSED FLAWLESSLY!\n');
}

runAdminRoleAssignmentSuite().catch(err => {
  console.error('❌ Test suite failed:', err);
  process.exit(1);
});

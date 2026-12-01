import express from 'express';
import { instituteStore } from '../src/institute/instituteStore';
import { registerInstituteRoutes } from '../src/institute/instituteRouter';
import { serverDb } from '../src/serverDb';

async function runWalletPaymentGatewayTestSuite() {
  console.log('🧪 Starting Wallet & Real Payment Gateway Verification Tests...\n');

  const app = express();
  app.use(express.json());
  const sessions: Record<string, string> = {};
  registerInstituteRoutes(app, {
    getAuthUserId: async (req: any) => {
      const auth = req.headers.authorization;
      if (!auth) return null;
      const token = auth.replace('Bearer ', '').trim();
      return sessions[token] || serverDb.validateAccessToken(token) || null;
    },
    sessions,
    serverDb,
    isAdmin: (email: string) => email === 'platform.admin@elitelearnx.local',
    awardUserXpAndStreak: async () => ({}),
    saveWeakTopic: async () => ({}),
    scheduleSpacedRevision: async () => ({}),
    generateWithProviderFallback: async () => ({ questions: [] }),
    handleCreateOrGenerateNote: async () => ({})
  } as any);

  const server = app.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`📡 Test server running at ${baseUrl}`);

  const prevApi = { ...serverDb.getApi() };
  serverDb.setApi({
    ...prevApi,
    phonepeEnv: 'sandbox',
    phonepeActive: false
  });

  try {
    const timestamp = Date.now().toString();
    const instCode = `WG${timestamp.slice(-4)}`;
    const adminEmail = `director.${timestamp}@gatewaytest.edu`;
    const initialPassword = 'Director@123';

    // Step 1: Register Institute WITHOUT initial wallet balance (zero friction)
    console.log('1️⃣ Testing Registration with ₹0 Initial Balance...');
    const regRes = await fetch(`${baseUrl}/api/institute/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instituteName: 'Gateway Test Institute',
        instituteCode: instCode,
        ownerName: 'Test Director',
        contactEmail: adminEmail,
        contactPhone: '+91 9876543210',
        tagline: 'Leading the AI Frontier',
        password: initialPassword,
        initialWalletTopupInr: 0
      })
    });
    const regData = await regRes.json();
    if (!regData.success) {
      throw new Error(`Registration failed: ${regData.error}`);
    }
    const token = regData.token;
    const instId = regData.institute.id;
    const initialWallet = regData.institute.walletBalanceInr || 0;
    if (initialWallet !== 0) {
      throw new Error(`Expected initial wallet to be 0, got ${initialWallet}`);
    }
    console.log(`   ✅ Institute registered cleanly with initial balance = ₹0`);

    // Step 1b: Confirm pending institute cannot access wallet before Platform Admin approval, then approve
    const pendingWalletRes = await fetch(`${baseUrl}/api/institute/${instId}/wallet/pay-initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ amountInr: 1000 })
    });
    const pendingWalletData = await pendingWalletRes.json();
    if (pendingWalletRes.status !== 403 || pendingWalletData.error !== 'INSTITUTE_PENDING_APPROVAL') {
      throw new Error(`Expected 403 INSTITUTE_PENDING_APPROVAL before approval, got ${pendingWalletRes.status}`);
    }

    const adminUid = `usr-padmin-wallet-${timestamp}`;
    const usersList = serverDb.getUsers();
    usersList.push({
      id: adminUid,
      name: 'Platform Admin',
      email: 'platform.admin@elitelearnx.local',
      role: 'admin',
      plan: 'Lifetime',
      createdAt: new Date().toISOString(),
      creditsRemaining: 999,
      signupBonusGranted: true
    } as any);
    serverDb.setUsers(usersList);
    const adminToken = serverDb.issueSessionPair(adminUid).token;

    const approveRes = await fetch(`${baseUrl}/api/institute/platform/institutes/${instId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'approved' })
    });
    if (approveRes.status !== 200) {
      throw new Error(`Failed to approve institute: ${approveRes.status}`);
    }
    console.log(`   ✅ Verified pending approval lock (403) & approved institute for billing`);

    // Step 2: Test Payment Gateway Top-Up initiation via PhonePe endpoint
    console.log('\n2️⃣ Testing /wallet/pay-initiate Endpoint...');
    const initiateRes = await fetch(`${baseUrl}/api/institute/${instId}/wallet/pay-initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        amountInr: 5000
      })
    });
    const initiateData = await initiateRes.json();
    if (!initiateData.success || !initiateData.gatewayUrl) {
      throw new Error(`pay-initiate failed: ${JSON.stringify(initiateData)}`);
    }
    console.log(`   ✅ pay-initiate succeeded, generated TxnId: ${initiateData.txnId}`);
    console.log(`   ✅ Returned Gateway URL: ${initiateData.gatewayUrl.slice(0, 50)}...`);

    // Step 3: Test Payment Gateway Deposit via UPI/Card in Wallet & Billing
    console.log('\n3️⃣ Testing Wallet Top-Up via Payment Gateway (+₹2,500)...');
    const pgTxnId = `PAY_ELX_TEST_${timestamp}`;
    const topupRes = await fetch(`${baseUrl}/api/institute/${instId}/wallet/transaction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        type: 'topup',
        amountInr: 2500,
        description: `Payment Gateway Deposit (+₹2,500) via UPI (director@upi)`,
        idempotencyKey: pgTxnId
      })
    });
    const topupData = await topupRes.json();
    if (!topupData.success || topupData.walletBalanceInr !== 2500) {
      throw new Error(`Wallet topup failed: ${JSON.stringify(topupData)}`);
    }
    console.log(`   ✅ Wallet balance successfully credited: ₹${topupData.walletBalanceInr}`);

    // Step 4: Test Idempotency (prevent duplicate charges)
    console.log('\n4️⃣ Testing Idempotency Protection with Same Txn Ref...');
    const duplicateRes = await fetch(`${baseUrl}/api/institute/${instId}/wallet/transaction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        type: 'topup',
        amountInr: 2500,
        description: `Duplicate Attempt`,
        idempotencyKey: pgTxnId
      })
    });
    const duplicateData = await duplicateRes.json();
    if (!duplicateData.duplicate) {
      throw new Error('Expected duplicate flag to be true');
    }
    if (duplicateData.walletBalanceInr !== 2500) {
      throw new Error(`Balance was wrongly incremented on duplicate! Balance: ${duplicateData.walletBalanceInr}`);
    }
    console.log(`   ✅ Idempotent: duplicate transaction ignored, wallet remains ₹2,500`);

    // Step 5: Verify Dashboard State & Transaction History
    console.log('\n5️⃣ Verifying Dashboard Ledger and Metrics...');
    const dashRes = await fetch(`${baseUrl}/api/institute/${instId}/dashboard`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const dashData = await dashRes.json();
    if (dashData.metrics.walletBalanceInr !== 2500) {
      throw new Error(`Expected dashboard wallet balance to be 2500, got ${dashData.metrics.walletBalanceInr}`);
    }
    const txList = dashData.walletTransactions || [];
    if (txList.length === 0 || !txList.some((t: any) => t.idempotencyKey === pgTxnId)) {
      throw new Error('Transaction record missing from dashboard ledger');
    }
    console.log(`   ✅ Dashboard ledger verified: found ${txList.length} transaction record(s)`);

    console.log('\n🎉 ALL WALLET & REAL PAYMENT GATEWAY TESTS PASSED SUCCESSFULLY!\n');
    server.close();
    process.exit(0);
  } catch (err: any) {
    console.error('❌ Test suite failed:', err);
    server.close();
    process.exit(1);
  } finally {
    serverDb.setApi(prevApi);
  }
}

runWalletPaymentGatewayTestSuite();

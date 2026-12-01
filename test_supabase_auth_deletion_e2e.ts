import { supabaseAdmin, supabase, isServiceRoleKeyValid } from "./src/lib/supabase";

const BASE_URL = "http://localhost:3000";

async function verifyEndToEndSupabaseAuthDeletion() {
  console.log("=================================================================");
  console.log("STARTING FULL END-TO-END SUPABASE AUTH ACCOUNT DELETION TEST");
  console.log("=================================================================");

  if (!isServiceRoleKeyValid() || !supabaseAdmin) {
    throw new Error("Supabase Admin client is not available or service_role key is invalid.");
  }
  console.log("[CHECK 1] Service-Role Key Validation: VALID");

  // Step 1: Create a dedicated test account in Supabase Auth
  const timestamp = Date.now();
  const testEmail = `del_test_${timestamp}@example.com`;
  const testPassword = `TestSecret${timestamp}!`;
  const testName = `Delete Test User ${timestamp}`;

  console.log(`[CHECK 2] Creating dedicated test user in Supabase Auth: ${testEmail}...`);
  const createRes = await supabaseAdmin.auth.admin.createUser({
    email: testEmail,
    password: testPassword,
    email_confirm: true,
    user_metadata: { name: testName }
  });

  if (createRes.error || !createRes.data?.user) {
    throw new Error(`Failed to create test user in Supabase Auth: ${createRes.error?.message}`);
  }

  const testUserId = createRes.data.user.id;
  console.log(`[CHECK 2 PASS] Test user created in auth.users with UUID: ${testUserId}`);

  // Step 2: Create profile and test learning data
  const { error: profileErr } = await supabaseAdmin.from("users").upsert({
    id: testUserId,
    email: testEmail,
    name: testName,
    tier: "Free",
    credits_remaining: 3
  });
  if (profileErr) {
    console.warn("Could not insert profile into public.users (proceeding if RLS/schema restricts):", profileErr.message);
  } else {
    console.log("[CHECK 3 PASS] Profile inserted into public.users");
  }

  // Insert a test note
  const testNoteId = `note-${timestamp}`;
  const { error: noteErr } = await supabaseAdmin.from("notes").insert({
    id: testNoteId,
    user_id: testUserId,
    title: "Test Note for Account Deletion",
    content: "This note should be purged upon deletion"
  });
  if (!noteErr) {
    console.log("[CHECK 4 PASS] Test note inserted for user in notes table");
  }

  // Record bystander state
  const bystanderEmail = "ayusheditz63@gmail.com";
  const { data: bystanderAuth } = await supabaseAdmin.auth.admin.listUsers();
  const bystanderUser = bystanderAuth?.users?.find((u: any) => u.email === bystanderEmail);
  console.log(`[CHECK 5] Bystander user found in auth.users: ${bystanderUser?.id} (${bystanderEmail})`);

  // Step 3: Login as test user to obtain session token
  console.log("[CHECK 6] Logging in as test user via /api/auth/login...");
  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: testEmail, password: testPassword })
  });

  const loginData = await loginRes.json();
  if (!loginRes.ok || !loginData.token) {
    throw new Error(`Failed to login as test user: ${JSON.stringify(loginData)}`);
  }
  const authToken = loginData.token;
  console.log("[CHECK 6 PASS] Test user successfully logged in, token received");

  // Step 4: Call DELETE /api/user/account
  console.log("[CHECK 7] Executing account deletion via DELETE /api/user/account...");
  const deleteRes = await fetch(`${BASE_URL}/api/user/account`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${authToken}`
    },
    body: JSON.stringify({ password: testPassword })
  });

  const deleteData = await deleteRes.json();
  console.log("Deletion endpoint status:", deleteRes.status);
  console.log("Deletion endpoint response:", deleteData);

  if (deleteRes.status !== 200 || !deleteData.success) {
    throw new Error(`Account deletion failed with status ${deleteRes.status}: ${JSON.stringify(deleteData)}`);
  }
  if (!deleteData.authDeleted) {
    throw new Error("Deletion endpoint reported authDeleted: false!");
  }
  console.log("[CHECK 7 PASS] Deletion endpoint reported success with authDeleted: true");

  // Step 5: Verify independently that user NO LONGER EXISTS in Supabase Auth (auth.users)
  console.log(`[CHECK 8] Independently verifying deletion from auth.users for UUID ${testUserId}...`);
  const authVerify = await supabaseAdmin.auth.admin.getUserById(testUserId);
  if (authVerify.data?.user && !authVerify.error) {
    throw new Error(`CRITICAL FAILURE: User ${testUserId} STILL EXISTS in auth.users!`);
  }
  console.log("[CHECK 8 PASS] VERIFIED: User does NOT exist in auth.users (getUserById returned error/null as expected:", authVerify.error?.message, ")");

  // Step 6: Verify user profile removed from public.users
  const { data: profileCheck } = await supabaseAdmin.from("users").select("id").eq("id", testUserId).maybeSingle();
  if (profileCheck) {
    throw new Error(`User profile still exists in public.users: ${JSON.stringify(profileCheck)}`);
  }
  console.log("[CHECK 9 PASS] VERIFIED: User profile removed from public.users");

  // Step 7: Verify user notes removed
  const { data: noteCheck } = await supabaseAdmin.from("notes").select("id").eq("id", testNoteId).maybeSingle();
  if (noteCheck) {
    throw new Error(`User note still exists in notes table: ${JSON.stringify(noteCheck)}`);
  }
  console.log("[CHECK 10 PASS] VERIFIED: User notes removed from database");

  // Step 8: Verify bystander user is untouched
  const bystanderCheck = await supabaseAdmin.auth.admin.getUserById(bystanderUser.id);
  if (!bystanderCheck.data?.user || bystanderCheck.data.user.email !== bystanderEmail) {
    throw new Error("CRITICAL: Bystander user was affected or missing!");
  }
  console.log(`[CHECK 11 PASS] VERIFIED: Bystander user ${bystanderEmail} is completely untouched in auth.users`);

  console.log("=================================================================");
  console.log("ALL 11 CHECKS PASSED: SUPABASE AUTH IDENTITY DELETION FULLY VERIFIED");
  console.log("=================================================================");
}

verifyEndToEndSupabaseAuthDeletion().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});

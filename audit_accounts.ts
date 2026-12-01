import dotenv from "dotenv";
dotenv.config({ override: true });
import { supabaseAdmin, supabase, USE_SUPABASE } from "./src/lib/supabase";

async function auditAccounts() {
  console.log("=== EliteLearnX: Supabase Auth vs public.users Audit ===");
  if (!USE_SUPABASE) {
    console.log("Supabase is disabled (USE_SUPABASE=false).");
    return;
  }

  const client = supabaseAdmin || supabase;

  // 1. Get all public.users
  const { data: publicUsers, error: pubError } = await client.from("users").select("id, email, name, created_at");
  if (pubError) {
    console.error("Error fetching public.users:", pubError.message);
  } else {
    console.log(`Total public.users records: ${publicUsers?.length || 0}`);
  }

  // 2. Get all auth.users (via admin api if available)
  let authUsers: any[] = [];
  try {
    const { data: listData, error: authError } = await supabaseAdmin.auth.admin.listUsers();
    if (authError) {
      console.error("Error fetching auth.users via admin API:", authError.message);
    } else {
      authUsers = Array.isArray(listData) ? listData : (listData?.users || []);
      console.log(`Total auth.users records: ${authUsers.length}`);
    }
  } catch (err: any) {
    console.error("Exception fetching auth.users:", err.message);
  }

  const pubMap = new Map((publicUsers || []).map((u: any) => [u.id, u]));
  const authMap = new Map(authUsers.map((u: any) => [u.id, u]));

  const matchingIds: string[] = [];
  const orphanedPublic: any[] = [];
  const authWithoutPublic: any[] = [];

  for (const pUser of (publicUsers || [])) {
    if (authMap.has(pUser.id)) {
      matchingIds.push(pUser.id);
    } else {
      const matchedByEmail = authUsers.find(a => a.email?.toLowerCase() === pUser.email?.toLowerCase());
      if (matchedByEmail) {
        orphanedPublic.push({ ...pUser, authEmailMatch: matchedByEmail.id });
      } else {
        orphanedPublic.push(pUser);
      }
    }
  }

  for (const aUser of authUsers) {
    if (!pubMap.has(aUser.id)) {
      authWithoutPublic.push(aUser);
    }
  }

  console.log("\n--- Audit Results ---");
  console.log(`Matching UUIDs: ${matchingIds.length}`);
  console.log(`Public profiles without matching Auth users (Orphaned): ${orphanedPublic.length}`);
  if (orphanedPublic.length > 0) {
    console.log("Orphaned Public Users:", JSON.stringify(orphanedPublic, null, 2));
  }
  console.log(`Auth users without public profiles: ${authWithoutPublic.length}`);
  if (authWithoutPublic.length > 0) {
    console.log("Auth Users Without Public Profiles:", JSON.stringify(authWithoutPublic.map(u => ({ id: u.id, email: u.email })), null, 2));
  }
}

auditAccounts().catch(console.error);

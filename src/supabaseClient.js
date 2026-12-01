import { createClient } from "@supabase/supabase-js";

// =========================================================================
// SUPABASE CLIENT CONNECTION CONFIGURATION
// =========================================================================
// Paste your Supabase URL and Public Anon Key inside the quotes below.
//
// Your provided credentials:
// - URL: https://prxkzmrquvfmjjbbbdhm.supabase.co
// - Public Key: sb_publishable_skbi1f1cmXZSFhCyf9Oa-g_NS6Mqzj0
// =========================================================================

const SUPABASE_URL = "{{SUPABASE_URL}}"; 
const SUPABASE_PUBLIC_KEY = "{{SUPABASE_KEY}}";

// Initialize and export the single Supabase client instance.
// Using fallbacks if the placeholders have not been replaced yet.
export const supabase = createClient(
  SUPABASE_URL === "{{SUPABASE_URL}}" ? "https://prxkzmrquvfmjjbbbdhm.supabase.co" : SUPABASE_URL,
  SUPABASE_PUBLIC_KEY === "{{SUPABASE_KEY}}" ? "sb_publishable_skbi1f1cmXZSFhCyf9Oa-g_NS6Mqzj0" : SUPABASE_PUBLIC_KEY
);

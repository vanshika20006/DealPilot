import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { HOSTED_DEMO } from "./dealpilot/deployment";

// Both values are publishable by design. Never provide a secret or service-role key.
// A hosted showcase intentionally has no connection to the owner's database.
const supabaseUrl = import.meta.env["VITE_SUPABASE_URL"]?.trim();
const publishableKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"]?.trim();
export const isSupabaseConfigured =
  !HOSTED_DEMO &&
  Boolean(supabaseUrl?.startsWith("https://") && publishableKey?.startsWith("sb_publishable_"));

let client: SupabaseClient | undefined;

/** Browser only: the session lives in the browser, so call this from effects, queries and handlers. */
export function getSupabase(): SupabaseClient {
  if (!isSupabaseConfigured || !supabaseUrl || !publishableKey) {
    throw new Error(
      "Supabase is not configured for this workspace. Demo results remain available.",
    );
  }
  client ??= createClient(supabaseUrl, publishableKey);
  return client;
}

import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseKey &&
  supabaseUrl !== "https://placeholder.supabase.co" &&
  !supabaseUrl.includes("YOUR_SUPABASE")
);

if (!supabaseUrl || !supabaseKey) {
  console.warn(
    "[Supabase] Configuration is missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env or GitHub repository secrets."
  );
}

export const supabase = createClient(
  supabaseUrl || "https://placeholder.supabase.co",
  supabaseKey || "placeholder-anon-key",
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: typeof window !== "undefined" ? window.localStorage : undefined
    }
  }
);

export default supabase;


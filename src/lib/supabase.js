import { createClient } from "@supabase/supabase-js";

const stripWrappingQuotes = (value) => value.replace(/^(['"])(.*)\1$/, "$2").trim();

const supabaseUrl =
  typeof import.meta.env.VITE_SUPABASE_URL === "string"
    ? stripWrappingQuotes(import.meta.env.VITE_SUPABASE_URL.trim())
    : "";

const supabaseKey =
  typeof import.meta.env.VITE_SUPABASE_ANON_KEY === "string"
    ? stripWrappingQuotes(import.meta.env.VITE_SUPABASE_ANON_KEY.trim())
    : "";

const isValidHttpUrl = (value) => {
  if (typeof value !== "string" || value.length === 0) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
};

export const isSupabaseConfigured = Boolean(
  typeof supabaseUrl === "string" &&
  typeof supabaseKey === "string" &&
  supabaseUrl.length > 0 &&
  supabaseKey.length > 0 &&
  isValidHttpUrl(supabaseUrl) &&
  supabaseUrl !== "https://placeholder.supabase.co" &&
  supabaseUrl !== "https://your-project-id.supabase.co" &&
  !supabaseUrl.includes("YOUR_SUPABASE") &&
  !supabaseKey.includes("your-anon") &&
  !supabaseKey.startsWith("sb_secret_")
);

if (!isSupabaseConfigured) {
  console.warn(
    "[Supabase] Configuration is missing. Set non-empty VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file or GitHub repository secrets."
  );
}

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: typeof window !== "undefined" ? window.localStorage : undefined
      }
    })
  : createClient("https://placeholder.supabase.co", "placeholder-anon-key", {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    });

const MISSING_COLUMN_REGEX = /Could not find the '([^']+)' column/i;
const MAX_SAFE_INSERT_RETRIES = 10;

/**
 * Resilient Supabase table insert helper.
 * Retries up to 10 times when PostgREST reports extra/missing columns,
 * stripping each unrecognized column from a shallow copy of payload.
 */
export async function safeInsert(table, payload) {
  const sanitizedPayload = { ...(payload || {}) };
  let lastError = null;

  for (let attempt = 0; attempt <= MAX_SAFE_INSERT_RETRIES; attempt += 1) {
    const { data, error } = await supabase
      .from(table)
      .insert([sanitizedPayload])
      .select();

    if (!error) {
      return {
        data: Array.isArray(data) ? data[0] ?? null : data,
        rows: Array.isArray(data) ? data : data ? [data] : [],
        error: null
      };
    }

    lastError = error;
    const match = String(error.message || "").match(MISSING_COLUMN_REGEX);
    const missingColumn = match?.[1];

    if (
      missingColumn &&
      Object.prototype.hasOwnProperty.call(sanitizedPayload, missingColumn) &&
      Object.keys(sanitizedPayload).length > 1 &&
      attempt < MAX_SAFE_INSERT_RETRIES
    ) {
      delete sanitizedPayload[missingColumn];
      continue;
    }

    break;
  }

  return { data: null, rows: [], error: lastError };
}

export default supabase;

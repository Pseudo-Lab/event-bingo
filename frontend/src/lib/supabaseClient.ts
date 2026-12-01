import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_STORAGE_KEY = "event-bingo.supabase.auth.v1";
const SHARED_STORAGE_MIGRATION_KEY = `${SUPABASE_STORAGE_KEY}.shared-storage`;

const hasWindow = () => typeof window !== "undefined";

const migrateTabLocalSession = () => {
  if (!hasWindow()) return;
  try {
    const legacy = window.sessionStorage.getItem(SUPABASE_STORAGE_KEY);
    if (legacy && !window.localStorage.getItem(SUPABASE_STORAGE_KEY) &&
        !window.localStorage.getItem(SHARED_STORAGE_MIGRATION_KEY)) {
      window.localStorage.setItem(SUPABASE_STORAGE_KEY, legacy);
    }
    // Keep the marker after signout: an old tab must not revive its saved token.
    window.localStorage.setItem(SHARED_STORAGE_MIGRATION_KEY, "1");
    window.sessionStorage.removeItem(SUPABASE_STORAGE_KEY);
  } catch {
    // The SDK handles browsers where persistent storage is unavailable.
  }
};

const getEnvValue = (value: string | undefined) => value?.trim() ?? "";

export const getSupabaseUrl = () => getEnvValue(import.meta.env.VITE_SUPABASE_URL);
export const getSupabaseAnonKey = () => getEnvValue(import.meta.env.VITE_SUPABASE_ANON_KEY);
export const isSupabaseConfigured = () =>
  getSupabaseUrl().length > 0 && getSupabaseAnonKey().length > 0;

let supabaseClient: SupabaseClient | null = null;

export const getSupabaseClient = () => {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase 환경 변수가 설정되지 않았습니다.");
  }

  if (!supabaseClient) {
    migrateTabLocalSession();
    supabaseClient = createClient(getSupabaseUrl(), getSupabaseAnonKey(), {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
        storageKey: SUPABASE_STORAGE_KEY,
      },
    });
  }

  return supabaseClient;
};

export const maybeGetSupabaseClient = () => {
  if (!isSupabaseConfigured()) {
    return null;
  }

  return getSupabaseClient();
};

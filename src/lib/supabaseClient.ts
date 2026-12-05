import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Public client URL & publishable key for project `cinematics-industries` (eu-west-1).
// All tables are protected by PostgreSQL Row-Level Security (RLS).
// Override anytime via VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY environment variables.
const FALLBACK_SUPABASE_URL = 'https://ockfcebnfclpsfzjyfun.supabase.co';
const FALLBACK_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_UWsgcJeSTLfCyOpUDm5jfg_OtqiT19g';

export const SUPABASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
  FALLBACK_SUPABASE_URL;

export const SUPABASE_ANON_KEY =
  (typeof import.meta !== 'undefined' &&
    (import.meta.env?.VITE_SUPABASE_ANON_KEY || import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY)) ||
  FALLBACK_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let clientSingleton: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (typeof window === 'undefined') return null;
  if (!clientSingleton) {
    clientSingleton = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'cinematics-industries-auth',
      },
      realtime: {
        params: {
          eventsPerSecond: 8,
        },
      },
    });
  }
  return clientSingleton;
}

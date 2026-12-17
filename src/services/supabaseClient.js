import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

function isAllowedUrl(value) {
  try {
    const u = new URL(value);
    if (u.protocol === 'https:') return true;
    // plain http only for a local Supabase stack during development
    return u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Refuse to run with a privileged key in the browser (A02/A04).
 * Legacy JWT keys carry a "role" claim; new-style keys are prefixed sb_secret_.
 */
export function isPrivilegedKey(key) {
  if (!key) return false;
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.role === 'service_role' || payload?.role === 'supabase_admin';
  } catch {
    return false;
  }
}

export const privilegedKeyDetected = isPrivilegedKey(anonKey);
export const isSupabaseConfigured = Boolean(url && anonKey && isAllowedUrl(url) && !privilegedKeyDetected);

export const supabase = isSupabaseConfigured
  ? createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
      realtime: { params: { eventsPerSecond: 5 } },
    })
  : null;

export const PHOTO_BUCKET = 'submission-photos';

import { callRpc, runQuery, requireClient } from './api';
import { AppError, normalizeError } from '../utils/errorHandler';
import { publicSiteUrl } from '../utils/url';
import { PUBLIC_SIGNUP_ROLES } from '../utils/permissions';
import { PHOTO_BUCKET } from './supabaseClient';

export async function signIn(email, password) {
  const client = requireClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    const e = normalizeError(error);
    // Generic message: never reveal whether the email exists.
    if (['invalid_credentials', 'unknown', 'invalid_input'].includes(e.code)) throw new AppError('invalid_credentials');
    throw e;
  }
  callRpc('record_sign_in').catch(() => {});
  return data;
}

/**
 * Public sign-up. The requested role is only a HINT for the database trigger,
 * which accepts driver/contributor and ignores anything else.
 */
export async function signUp({ email, password, fullName, phone, role, language }) {
  const client = requireClient();
  const safeRole = PUBLIC_SIGNUP_ROLES.includes(role) ? role : 'driver';
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${publicSiteUrl()}/auth/callback`,
      data: { full_name: fullName, phone: phone || null, role: safeRole, language },
    },
  });
  if (error) throw normalizeError(error);
  return data;
}

export async function signOut({ everywhere = false } = {}) {
  const client = requireClient();
  const { error } = await client.auth.signOut({ scope: everywhere ? 'global' : 'local' });
  if (error) throw normalizeError(error);
}

export async function requestPasswordReset(email) {
  const client = requireClient();
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${publicSiteUrl()}/reset-password` });
  // Same response whether or not the account exists (no user enumeration).
  if (error && normalizeError(error).code === 'auth_rate_limited') throw normalizeError(error);
}

export async function updatePassword(password) {
  const client = requireClient();
  const { error } = await client.auth.updateUser({ password });
  if (error) throw normalizeError(error);
}

export async function fetchProfile(userId) {
  const client = requireClient();
  return runQuery(
    client
      .from('profiles')
      .select('id,full_name,phone,role,preferred_vehicle,preferred_language,is_disabled,created_at')
      .eq('id', userId)
      .maybeSingle(),
  );
}

export async function updateProfile(userId, values) {
  const client = requireClient();
  return runQuery(
    client
      .from('profiles')
      .update({
        full_name: values.fullName,
        phone: values.phone || null,
        preferred_vehicle: values.preferredVehicle,
        preferred_language: values.preferredLanguage,
      })
      .eq('id', userId)
      .select('id')
      .single(),
  );
}

/** Deletes unpublished photos, then the account (cascade), then signs out. */
export async function deleteMyAccount() {
  const client = requireClient();
  const paths = await callRpc('my_deletable_photo_paths');
  if (Array.isArray(paths) && paths.length) {
    const { error } = await client.storage.from(PHOTO_BUCKET).remove(paths);
    if (error) throw new AppError('storage', { cause: error });
  }
  await callRpc('delete_my_account');
  await client.auth.signOut({ scope: 'local' }).catch(() => {});
}

/* ---------------- notifications ---------------- */

export async function fetchNotifications(userId) {
  const client = requireClient();
  return runQuery(
    client.from('notifications').select('id,kind,params,link,read_at,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(50),
  );
}

export async function markNotificationsRead(userId, ids = null) {
  const client = requireClient();
  let q = client.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null);
  if (ids) q = q.in('id', ids);
  return runQuery(q);
}

export function subscribeToNotifications(userId, onInsert) {
  const client = requireClient();
  const channel = client
    .channel(`notifications-${userId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, (payload) =>
      onInsert(payload.new),
    )
    .subscribe();
  return () => client.removeChannel(channel);
}

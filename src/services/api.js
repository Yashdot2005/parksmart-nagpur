import { supabase, isSupabaseConfigured } from './supabaseClient';
import { AppError, normalizeError, withTimeout } from '../utils/errorHandler';

const DEFAULT_TIMEOUT = 15000;

export function requireClient() {
  if (!isSupabaseConfigured || !supabase) throw new AppError('not_configured');
  return supabase;
}

/**
 * Calls a Postgres RPC. Never assumes success: errors (including the
 * {"error":"forbidden"} convention) are normalised and thrown.
 */
export async function callRpc(name, args = {}, { timeoutMs = DEFAULT_TIMEOUT } = {}) {
  const client = requireClient();
  let result;
  try {
    result = await withTimeout(client.rpc(name, args), timeoutMs);
  } catch (err) {
    throw normalizeError(err);
  }
  if (result.error) throw normalizeError(result.error);
  if (result.data && typeof result.data === 'object' && !Array.isArray(result.data) && result.data.error) {
    throw new AppError(String(result.data.error));
  }
  return result.data;
}

/** Runs a supabase-js query builder with timeout + error normalisation. */
export async function runQuery(builder, { timeoutMs = DEFAULT_TIMEOUT } = {}) {
  let result;
  try {
    result = await withTimeout(builder, timeoutMs);
  } catch (err) {
    throw normalizeError(err);
  }
  if (result.error) throw normalizeError(result.error);
  return result.data;
}

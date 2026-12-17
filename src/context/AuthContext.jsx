import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../services/supabaseClient';
import { fetchProfile, signOut as signOutService } from '../services/authService';
import { setLanguage } from '../i18n';
import { logError } from '../utils/errorHandler';

const AuthContext = createContext(null);

/**
 * Holds the Supabase session and the caller's profile (role). Fails closed:
 * if the profile cannot be loaded, or the account is disabled, `role` is null
 * and every protected route denies access.
 */
export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [profileError, setProfileError] = useState(null);
  const [recovery, setRecovery] = useState(false);

  const loadProfile = useCallback(async (userId) => {
    if (!userId) {
      setProfile(null);
      return null;
    }
    try {
      const p = await fetchProfile(userId);
      setProfile(p || null);
      setProfileError(p ? null : 'not_found');
      if (p?.preferred_language) setLanguage(p.preferred_language);
      return p;
    } catch (err) {
      logError('profile', err);
      setProfile(null);
      setProfileError('load_failed');
      return null;
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;
    let active = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;
        setSession(data.session);
        await loadProfile(data.session?.user?.id);
      })
      .catch((err) => logError('getSession', err))
      .finally(() => active && setLoading(false));

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (!active) return;
      setSession(next);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') {
        setProfile(null);
        return;
      }
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'INITIAL_SESSION') {
        // defer: never await Supabase calls inside the auth callback
        setTimeout(() => active && loadProfile(next?.user?.id), 0);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signOut = useCallback(async (opts) => {
    try {
      await signOutService(opts);
    } finally {
      setSession(null);
      setProfile(null);
    }
  }, []);

  const value = useMemo(() => {
    const user = session?.user ?? null;
    const effectiveProfile = profile && !profile.is_disabled ? profile : null;
    return {
      configured: isSupabaseConfigured,
      loading,
      session,
      user,
      profile: effectiveProfile,
      rawProfile: profile,
      role: user && effectiveProfile ? effectiveProfile.role : null,
      isAuthenticated: Boolean(user),
      isDisabled: Boolean(profile?.is_disabled),
      profileError,
      recovery,
      clearRecovery: () => setRecovery(false),
      refreshProfile: () => loadProfile(user?.id),
      signOut,
    };
  }, [session, profile, loading, profileError, recovery, loadProfile, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Test helper: provide a fixed auth state. */
export function MockAuthProvider({ value, children }) {
  const merged = {
    configured: true,
    loading: false,
    session: null,
    user: null,
    profile: null,
    rawProfile: null,
    role: null,
    isAuthenticated: false,
    isDisabled: false,
    profileError: null,
    recovery: false,
    clearRecovery: () => {},
    refreshProfile: async () => null,
    signOut: async () => {},
    ...value,
  };
  return <AuthContext.Provider value={merged}>{children}</AuthContext.Provider>;
}

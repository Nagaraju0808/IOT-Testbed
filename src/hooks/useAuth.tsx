/**
 * Authentication state for the whole app.
 *
 * status:
 *   loading       checking the stored session
 *   config_error  Supabase env vars missing or unsafe
 *   signed_out    no session (sessionExpired=true when it ended unexpectedly)
 *   unauthorized  signed in, but NOT an active team member -> no data access
 *   ready         signed in team member
 *   error         membership could not be checked (network etc.)
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { getConfigError, setRememberMe, supabase } from '@/lib/supabase';
import type { TeamMember } from '@/types/db';
import { friendlyError } from '@/services/errors';
import { PREVIEW, previewMember } from '@/lib/preview';

export type AuthStatus = 'loading' | 'config_error' | 'signed_out' | 'unauthorized' | 'ready' | 'error';

interface AuthState {
  status: AuthStatus;
  session: Session | null;
  member: TeamMember | null;
  error: string | null;
  sessionExpired: boolean;
  passwordRecovery: boolean;
  signIn: (email: string, password: string, remember: boolean) => Promise<string | null>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<string | null>;
  updatePassword: (password: string) => Promise<string | null>;
  retry: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  if (PREVIEW) return <PreviewAuth>{children}</PreviewAuth>;
  return <RealAuthProvider>{children}</RealAuthProvider>;
}

/** Local preview only: a signed-in member without Supabase (see lib/preview.ts). */
function PreviewAuth({ children }: { children: ReactNode }) {
  const noop = async () => null;
  const value: AuthState = {
    status: 'ready', session: null, member: previewMember() as unknown as TeamMember, error: null, sessionExpired: false, passwordRecovery: false,
    signIn: noop, signOut: async () => {}, sendPasswordReset: noop, updatePassword: noop, retry: () => {},
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function RealAuthProvider({ children }: { children: ReactNode }) {
  const configError = getConfigError();
  const [status, setStatus] = useState<AuthStatus>(configError ? 'config_error' : 'loading');
  const [session, setSession] = useState<Session | null>(null);
  const [member, setMember] = useState<TeamMember | null>(null);
  const [error, setError] = useState<string | null>(configError?.message ?? null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const userSignedOut = useRef(false);
  const [attempt, setAttempt] = useState(0);

  const loadMember = useCallback(async (s: Session | null) => {
    setSession(s);
    if (!s) {
      setMember(null);
      setStatus('signed_out');
      return;
    }
    setStatus((prev) => (prev === 'ready' ? prev : 'loading'));
    // RLS only returns team_members rows to active members, so a
    // non-member gets zero rows here and is shown the "not authorised" page.
    const { data, error: err } = await supabase()
      .from('team_members')
      .select('*')
      .eq('user_id', s.user.id)
      .eq('active', true)
      .maybeSingle();
    if (err) {
      setError(friendlyError(err));
      setStatus('error');
      return;
    }
    setMember((data as TeamMember | null) ?? null);
    setStatus(data ? 'ready' : 'unauthorized');
  }, []);

  useEffect(() => {
    if (configError) return;
    const sb = supabase();
    let active = true;
    sb.auth.getSession().then(({ data, error: err }) => {
      if (!active) return;
      if (err) setSessionExpired(true);
      void loadMember(data.session);
    });
    const { data: sub } = sb.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      if (event === 'SIGNED_OUT') {
        if (!userSignedOut.current) setSessionExpired(true);
        userSignedOut.current = false;
        setMember(null);
        setSession(null);
        setStatus('signed_out');
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        // defer: supabase-js advises not to await other calls inside the callback
        setTimeout(() => void loadMember(s), 0);
      }
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [configError, loadMember, attempt]);

  const signIn = useCallback(async (email: string, password: string, remember: boolean) => {
    setRememberMe(remember);
    setSessionExpired(false);
    const { error: err } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
    if (!err) return null;
    if (/invalid login credentials/i.test(err.message)) return 'Incorrect email or password.';
    if (/email not confirmed/i.test(err.message)) return 'This account has not been confirmed yet. Ask your lab admin.';
    if (/rate limit|too many/i.test(err.message)) return 'Too many attempts. Wait a minute and try again.';
    return friendlyError(err);
  }, []);

  const signOut = useCallback(async () => {
    userSignedOut.current = true;
    setSessionExpired(false);
    await supabase().auth.signOut();
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    const { error: err } = await supabase().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return err ? friendlyError(err) : null;
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const { error: err } = await supabase().auth.updateUser({ password });
    if (!err) setPasswordRecovery(false);
    return err ? friendlyError(err) : null;
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      status, session, member, error, sessionExpired, passwordRecovery,
      signIn, signOut, sendPasswordReset, updatePassword,
      retry: () => setAttempt((a) => a + 1),
    }),
    [status, session, member, error, sessionExpired, passwordRecovery, signIn, signOut, sendPasswordReset, updatePassword],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

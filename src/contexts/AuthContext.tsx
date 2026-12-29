import * as React from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getMyProfile, type ProfileRow } from '@/services/auth';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: ProfileRow | null;
  isLoading: boolean;
  isConfigured: boolean;
  refreshProfile: () => Promise<ProfileRow | null>;
  signOut: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null);
  const [profile, setProfile] = React.useState<ProfileRow | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(isSupabaseConfigured);

  const loadProfile = React.useCallback(async (userId: string | undefined) => {
    if (!userId || !supabase) {
      setProfile(null);
      return null;
    }
    try {
      const next = await getMyProfile(userId);
      setProfile(next);
      return next;
    } catch {
      setProfile(null);
      return null;
    }
  }, []);

  React.useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!isMounted) return;
        setSession(data.session);
        await loadProfile(data.session?.user?.id);
        if (isMounted) setIsLoading(false);
      })
      .catch(() => {
        if (isMounted) setIsLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) return;
      setSession(nextSession);
      void loadProfile(nextSession?.user?.id);
      setIsLoading(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  const refreshProfile = React.useCallback(async () => {
    return loadProfile(session?.user?.id);
  }, [loadProfile, session?.user?.id]);

  const signOut = React.useCallback(async () => {
    try {
      sessionStorage.removeItem('circleo_pending_invite_token');
    } catch {
      // Ignore storage errors
    }
    if (!supabase) return;
    try {
      await supabase.auth.signOut();
    } finally {
      setProfile(null);
    }
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      isLoading,
      isConfigured: isSupabaseConfigured,
      refreshProfile,
      signOut,
    }),
    [session, profile, isLoading, refreshProfile, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { RECORD_STATUS, ROUTES, TABLES } from '../constants/cmsContract';

const INACTIVE_LOGIN_REDIRECT = `${ROUTES.LOGIN}?error=inactive`;
const USER_PROFILE_COLUMNS =
  'userId, firstName, lastName, username, email, user_type, record_status, stamp';

export const AuthContext = createContext(null);

function RouterNavigateBridge({ navigateRef }) {
  const navigate = useNavigate();
  navigateRef.current = navigate;

  useEffect(() => {
    navigateRef.current = navigate;
    return () => {
      navigateRef.current = null;
    };
  }, [navigate, navigateRef]);

  return null;
}

async function fetchUserProfile(userId) {
  return supabase
    .from(TABLES.USER)
    .select(USER_PROFILE_COLUMNS)
    .eq('userId', userId)
    .maybeSingle();
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const inRouter = useInRouterContext();
  const isMountedRef = useRef(true);
  const latestRequestIdRef = useRef(0);
  const hasAuthEventRef = useRef(false);
  const navigateRef = useRef(null);
  const pendingTimersRef = useRef(new Set());

  const redirectToInactiveLogin = useCallback(() => {
    if (navigateRef.current) {
      navigateRef.current(INACTIVE_LOGIN_REDIRECT, { replace: true });
      return;
    }
    if (typeof window !== 'undefined' && window.location) {
      window.location.assign(INACTIVE_LOGIN_REDIRECT);
    }
  }, []);

  const syncSessionAndGuard = useCallback(
    async (event, nextSession) => {
      const requestId = ++latestRequestIdRef.current;

      if (!nextSession?.user || event === 'SIGNED_OUT') {
        if (isMountedRef.current) {
          setSession(null);
          setProfile(null);
          setLoading(false);
        }
        return;
      }

      if (isMountedRef.current) {
        setLoading(true);
      }

      let userProfile = null;
      let queryError = null;
      try {
        const result = await fetchUserProfile(nextSession.user.id);
        userProfile = result?.data ?? null;
        queryError = result?.error ?? null;
      } catch (err) {
        queryError = err;
      }

      if (!isMountedRef.current || requestId !== latestRequestIdRef.current) {
        return;
      }

      const isActive =
        !queryError &&
        Boolean(userProfile) &&
        userProfile.record_status === RECORD_STATUS.ACTIVE;

      if (!isActive) {
        setSession(null);
        setProfile(null);
        setLoading(false);
        try {
          await supabase.auth.signOut();
        } catch {
          // Proceed with inactive redirect even if signOut rejects.
        }
        if (isMountedRef.current && requestId === latestRequestIdRef.current) {
          redirectToInactiveLogin();
        }
        return;
      }

      setSession(nextSession);
      setProfile(userProfile);
      setLoading(false);
    },
    [redirectToInactiveLogin]
  );

  useEffect(() => {
    isMountedRef.current = true;
    hasAuthEventRef.current = false;
    const timers = pendingTimersRef.current;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      hasAuthEventRef.current = true;
      const timerId = setTimeout(() => {
        timers.delete(timerId);
        void syncSessionAndGuard(event, nextSession);
      }, 0);
      timers.add(timerId);
    });

    if (typeof supabase.auth.getSession === 'function') {
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (!isMountedRef.current || hasAuthEventRef.current) {
            return;
          }
          void syncSessionAndGuard('INITIAL_SESSION', data?.session ?? null);
        })
        .catch(() => {
          if (!isMountedRef.current || hasAuthEventRef.current) {
            return;
          }
          setSession(null);
          setProfile(null);
          setLoading(false);
        });
    } else {
      setLoading(false);
    }

    return () => {
      isMountedRef.current = false;
      timers.forEach((timerId) => clearTimeout(timerId));
      timers.clear();
      subscription?.unsubscribe();
    };
  }, [syncSessionAndGuard]);

  const signOut = useCallback(async () => {
    latestRequestIdRef.current += 1;
    const result = await supabase.auth.signOut();
    if (isMountedRef.current) {
      setSession(null);
      setProfile(null);
      setLoading(false);
    }
    return result;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session?.user) {
      return null;
    }

    const requestId = ++latestRequestIdRef.current;
    let userProfile = null;
    let queryError = null;
    try {
      const result = await fetchUserProfile(session.user.id);
      userProfile = result?.data ?? null;
      queryError = result?.error ?? null;
    } catch (err) {
      queryError = err;
    }

    if (!isMountedRef.current || requestId !== latestRequestIdRef.current) {
      return null;
    }

    if (
      queryError ||
      !userProfile ||
      userProfile.record_status !== RECORD_STATUS.ACTIVE
    ) {
      setSession(null);
      setProfile(null);
      setLoading(false);
      try {
        await supabase.auth.signOut();
      } catch {
        // Proceed with inactive redirect even if signOut rejects.
      }
      if (isMountedRef.current && requestId === latestRequestIdRef.current) {
        redirectToInactiveLogin();
      }
      return null;
    }

    setProfile(userProfile);
    return userProfile;
  }, [session, redirectToInactiveLogin]);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      loading,
      isAuthenticated: Boolean(
        session && profile && profile.record_status === RECORD_STATUS.ACTIVE
      ),
      signOut,
      refreshProfile,
    }),
    [session, profile, loading, signOut, refreshProfile]
  );

  return (
    <AuthContext.Provider value={value}>
      {inRouter && <RouterNavigateBridge navigateRef={navigateRef} />}
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthProvider;

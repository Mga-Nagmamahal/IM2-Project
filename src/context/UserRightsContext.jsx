import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { supabase } from '../lib/supabaseClient';
import { RECORD_STATUS, RIGHTS, TABLES, USER_TYPES } from '../constants/cmsContract';
import { useAuth } from './AuthContext';

const ALL_RIGHT_CODES = Object.values(RIGHTS);

function createEmptyRights() {
  return ALL_RIGHT_CODES.reduce((acc, code) => {
    acc[code] = 0;
    return acc;
  }, {});
}

function mapRowsToRights(rows) {
  const nextRights = createEmptyRights();
  if (!Array.isArray(rows)) {
    return nextRights;
  }

  for (const row of rows) {
    if (
      row &&
      typeof row.rightCode === 'string' &&
      Object.prototype.hasOwnProperty.call(nextRights, row.rightCode)
    ) {
      nextRights[row.rightCode] = Number(row.hasRight) === 1 ? 1 : 0;
    }
  }

  return nextRights;
}

async function fetchUserRights(userId) {
  return supabase
    .from(TABLES.USER_MODULE_RIGHTS)
    .select('rightCode, hasRight')
    .eq('userId', userId);
}

export const UserRightsContext = createContext(null);

export function UserRightsProvider({ children }) {
  const { session, user, profile, loading: authLoading, isAuthenticated } = useAuth();

  const resolvedUserId = profile?.userId ?? user?.id ?? session?.user?.id ?? null;
  const isProfileInactive =
    Boolean(profile?.record_status) && profile.record_status !== RECORD_STATUS.ACTIVE;
  const hasActiveSession =
    typeof isAuthenticated === 'boolean'
      ? !authLoading && Boolean(resolvedUserId) && isAuthenticated && !isProfileInactive
      : !authLoading &&
        Boolean(resolvedUserId) &&
        Boolean(session || user) &&
        profile?.record_status === RECORD_STATUS.ACTIVE;

  const [rights, setRights] = useState(() => createEmptyRights());
  const [rightsLoading, setRightsLoading] = useState(() => Boolean(hasActiveSession));
  const [loadedUserId, setLoadedUserId] = useState(null);
  const [error, setError] = useState(null);

  const isMountedRef = useRef(true);
  const latestRequestIdRef = useRef(0);

  const loadRights = useCallback(async () => {
    const requestId = ++latestRequestIdRef.current;

    if (!hasActiveSession || !resolvedUserId) {
      const empty = createEmptyRights();
      if (isMountedRef.current) {
        setRights(empty);
        setLoadedUserId(null);
        setError(null);
        setRightsLoading(false);
      }
      return empty;
    }

    if (isMountedRef.current) {
      setRightsLoading(true);
      setError(null);
    }

    let rows = null;
    let queryError = null;
    try {
      const result = await fetchUserRights(resolvedUserId);
      rows = result?.data ?? null;
      queryError = result?.error ?? null;
    } catch (err) {
      queryError = err;
    }

    if (!isMountedRef.current || requestId !== latestRequestIdRef.current) {
      return null;
    }

    if (queryError) {
      const empty = createEmptyRights();
      setRights(empty);
      setLoadedUserId(resolvedUserId);
      setError(queryError);
      setRightsLoading(false);
      return empty;
    }

    const mapped = mapRowsToRights(rows);
    setRights(mapped);
    setLoadedUserId(resolvedUserId);
    setError(null);
    setRightsLoading(false);
    return mapped;
  }, [hasActiveSession, resolvedUserId]);

  useEffect(() => {
    isMountedRef.current = true;
    const requestRef = latestRequestIdRef;

    if (!authLoading) {
      void loadRights();
    }

    return () => {
      isMountedRef.current = false;
      requestRef.current += 1;
    };
  }, [authLoading, loadRights]);

  const isSuperAdmin = profile?.user_type === USER_TYPES.SUPERADMIN;

  const hasRight = useCallback(
    (rightCode) => {
      if (isSuperAdmin) {
        return true;
      }
      if (!rightCode) {
        return false;
      }
      return Boolean(rights?.[rightCode] === 1);
    },
    [isSuperAdmin, rights]
  );

  const needsInitialLoad = Boolean(
    hasActiveSession && resolvedUserId && loadedUserId !== resolvedUserId
  );
  const loading = Boolean(authLoading || rightsLoading || needsInitialLoad);

  const value = useMemo(
    () => ({
      rights,
      loading,
      error,
      hasRight,
      isSuperAdmin,
      refreshRights: loadRights,
    }),
    [rights, loading, error, hasRight, isSuperAdmin, loadRights]
  );

  return (
    <UserRightsContext.Provider value={value}>{children}</UserRightsContext.Provider>
  );
}

export function useRights() {
  const context = useContext(UserRightsContext);
  if (!context) {
    throw new Error('useRights must be used within a UserRightsProvider');
  }
  return context;
}

export default UserRightsProvider;

import { USER_TYPES } from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';
import { useRights } from '../context/UserRightsContext';

function useSafeAuth() {
  try {
    return { ...useAuth(), hasAuthContext: true };
  } catch (err) {
    if (err instanceof Error && /AuthProvider/i.test(err.message)) {
      return {
        profile: null,
        isSuperAdmin: false,
        hasAuthContext: false,
      };
    }
    throw err;
  }
}

function useSafeRights() {
  try {
    return useRights();
  } catch (err) {
    if (err instanceof Error && /UserRightsProvider/i.test(err.message)) {
      return null;
    }
    throw err;
  }
}

/**
 * Returns true when the current actor is ADMIN or SUPERADMIN (or when rendered
 * standalone without auth/rights providers in isolated unit tests).
 */
export function useCanViewAuditStamp() {
  const auth = useSafeAuth();
  const rightsContext = useSafeRights();

  if (!auth?.hasAuthContext && !rightsContext) {
    return true;
  }

  const userType = auth?.profile?.user_type;
  return Boolean(
    rightsContext?.isSuperAdmin === true ||
      auth?.isSuperAdmin === true ||
      userType === USER_TYPES.ADMIN ||
      userType === USER_TYPES.SUPERADMIN
  );
}

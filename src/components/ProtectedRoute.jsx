import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ROUTES } from '../constants/cmsContract';

export default function ProtectedRoute({
  isAuthenticated = true,
  redirectTo = ROUTES.LOGIN,
  children,
}) {
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to={redirectTo} state={{ from: location }} replace />;
  }

  return children ?? <Outlet />;
}

import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { safeInternalPath } from '../utils/url';
import { homePathForRole } from '../utils/permissions';
import { Spinner } from '../components/common/ui';
import { ForbiddenPage, NotConfiguredPage, AccountDisabledPage } from '../pages/public/StatusPages';

/**
 * UI route guard. This is a convenience only - the database (RLS + RPC role
 * checks) is the real authorisation boundary. Fails closed: unknown role,
 * missing profile or disabled account -> no access.
 */
export default function ProtectedRoute({ roles, children }) {
  const { configured, loading, isAuthenticated, role, isDisabled } = useAuth();
  const location = useLocation();

  if (!configured) return <NotConfiguredPage />;
  if (loading) return <Spinner className="min-h-[50vh]" />;
  if (!isAuthenticated) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (isDisabled) return <AccountDisabledPage />;
  if (!role) return <ForbiddenPage />;
  if (roles && !roles.includes(role)) return <ForbiddenPage />;
  return children ?? <Outlet />;
}

/** For /login, /register: signed-in users go to the safe `next` path or their home. */
export function GuestOnlyRoute({ children }) {
  const { isAuthenticated, role, loading } = useAuth();
  const [params] = useSearchParams();
  if (loading) return <Spinner className="min-h-[50vh]" />;
  if (isAuthenticated && role) return <Navigate to={safeInternalPath(params.get('next'), homePathForRole(role))} replace />;
  return children ?? <Outlet />;
}

import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Spinner } from './Ui.jsx';

export default function ProtectedRoute({ roles, allowDuringPasswordChange = false }) {
  const { isAuthenticated, role, user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.mustChangePassword && !allowDuringPasswordChange) {
    return <Navigate to="/change-password" replace />;
  }
  if (roles && !roles.includes(role)) return <Navigate to={role ? `/${role}` : '/login'} replace />;
  return <Outlet />;
}

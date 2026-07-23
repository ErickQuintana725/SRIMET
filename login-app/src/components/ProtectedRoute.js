import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const ProtectedRoute = () => {
  const { user } = useAuth();
  const location = useLocation();

  return user ? <Outlet /> : <Navigate to={`/login?returnUrl=${encodeURIComponent(location.pathname)}`} />;
};

export default ProtectedRoute;

import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const Login = () => {
  const [searchParams] = useSearchParams();
  const { login } = useAuth();
  const returnUrl = searchParams.get("returnUrl") || "/home";

  useEffect(() => {
    login(returnUrl);
  }, [returnUrl, login]);

  return <h2>Redirigiendo al servicio de autenticación...</h2>;
};

export default Login;

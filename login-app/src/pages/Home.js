import {
  useEffect,
  useState,
} from "react";

import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Layout from "../components/layout/Layout";
import NotificacionesUsuario from "../components/NotificacionesUsuario";
import "./Home.css";

const Home = () => {
  const navigate = useNavigate();
  const { logout } = useAuth();

  const [
    avisoAdmin,
    setAvisoAdmin,
  ] = useState("");

  useEffect(() => {
    const aviso =
      sessionStorage.getItem(
        "adminNotice"
      );

    if (aviso) {
      setAvisoAdmin(aviso);

      sessionStorage.removeItem(
        "adminNotice"
      );
    }
  }, []);

  return (
    <Layout>
      <NotificacionesUsuario />
      <div className="home">
      <button
        type="button"
        className="home__logout"
        onClick={logout}
      >
        Cerrar sesión
      </button>
        {avisoAdmin && (
          <div
            className="home__notice"
            role="status"
          >
            {avisoAdmin}
          </div>
        )}

        <h1 className="home__question">
          ¿Qué deseas hacer?
        </h1>

        <div className="home__actions">
          <button
            className="home__btn"
            onClick={() =>
              navigate("/reservar")
            }
          >
            Reservar
            <br />
            un espacio
          </button>

          <button
            className="home__btn"
            onClick={() =>
              navigate("/cancelar")
            }
          >
            Cancelar una
            <br />
            reservación
          </button>
        </div>
      </div>
    </Layout>
  );
};

export default Home;
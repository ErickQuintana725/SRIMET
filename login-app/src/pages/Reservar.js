import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Layout from "../components/layout/Layout";
import { getEspacios } from "../services/api";
import "./Reservar.css";

const Reservar = () => {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [espacios, setEspacios] = useState([]);
  const [espacioSeleccionado, setEspacioSeleccionado] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    getEspacios()
      .then(data => {
        setEspacios(data);
        setCargando(false);
      })
      .catch(err => {
        setError('No se pudieron cargar los espacios.');
        setCargando(false);
      });
  }, []);

  const handleSeleccionar = (espacio) => {
    setEspacioSeleccionado(espacio.id_espacio);
    navigate(`/reservar/${espacio.id_espacio}`);
  };

  return (
    <Layout>
      <div className="reservar">
      <button
        type="button"
        className="reservar__logout"
        onClick={logout}
      >
        Cerrar sesión
      </button>
        <h1 className="reservar__question">¿Qué deseas hacer?</h1>

        <div className="reservar__actions">
          <button className="reservar__btn reservar__btn--active">
            Reservar<br />un espacio
          </button>
          <button
            className="reservar__btn"
            onClick={() => navigate("/cancelar")}
          >
            Cancelar una<br />reservación
          </button>
        </div>

        <div className="reservar__panel">
          <p className="reservar__panel-title">¿Qué espacio deseas reservar?</p>

          {cargando && <p className="reservar__mensaje">Cargando espacios...</p>}
          {error   && <p className="reservar__mensaje reservar__mensaje--error">{error}</p>}

          {!cargando && !error && (
            <ul className="reservar__lista">
              {espacios.map(espacio => (
                <li
                  key={espacio.id_espacio}
                  className={`reservar__item ${espacioSeleccionado === espacio.id_espacio ? 'reservar__item--seleccionado' : ''}`}
                  onClick={() => handleSeleccionar(espacio)}
                >
                  {espacio.nombre_espacio}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Layout>
  );
};

export default Reservar;

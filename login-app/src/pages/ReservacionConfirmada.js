import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Layout from "../components/layout/Layout";
import { useAuth } from "../context/AuthContext";
import { cancelarReservacion } from "../services/api";
import "./ReservacionConfirmada.css";

const formatFecha = (fecha) => {
  if (!fecha) return '';
  const [y, m, d] = fecha.split('-');

  const meses = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
  ];

  return `${parseInt(d)} de ${meses[parseInt(m) - 1]} del ${y}`;
};

const formatHora = (hora) => {
  if (!hora) return '';
  return `${hora.slice(0, 5)} hrs`;
};

const ReservacionConfirmada = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const reserva = location.state;

  const [modalAbierto, setModalAbierto] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [cancelada, setCancelada] = useState(false);
  const [error, setError] = useState('');

  const volverInicio = () => {
    navigate(user?.esAdmin ? '/admin' : '/home');
  };

  const abrirModalCancelacion = () => {
    if (cancelada) return;
    setError('');
    setModalAbierto(true);
  };

  const cerrarModalCancelacion = () => {
    if (cancelando) return;
    setModalAbierto(false);
  };

  const confirmarCancelacion = async () => {
    if (!reserva?.folio) return;

    setCancelando(true);
    setError('');

    try {
      await cancelarReservacion(reserva.folio);
      setCancelada(true);
      setModalAbierto(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setCancelando(false);
    }
  };

  if (!reserva) {
    return (
      <Layout>
        <main className="rc">
          <section className="rc__card">
            <h1 className="rc__titulo">No hay información de reservación</h1>
            <p className="rc__texto">
              Regresa al inicio para realizar una nueva reservación.
            </p>

            <button className="rc__btn rc__btn--azul" onClick={volverInicio}>
              Volver al inicio
            </button>
          </section>
        </main>
      </Layout>
    );
  }

  return (
    <Layout>
      <main className="rc">
        <section className="rc__card">
          <h1 className="rc__titulo">Has reservado correctamente:</h1>

          <div className="rc__datos">
            <p><strong>{reserva.nombreEspacio}</strong></p>
            <p>{formatFecha(reserva.fecha)}</p>
            <p>{formatHora(reserva.horaInicio)} a {formatHora(reserva.horaFin)}</p>
          </div>

          <p className="rc__texto">
            Se ha registrado correctamente la información de tu reservación.
          </p>

          <p className="rc__folio">
            Tu clave de cancelación es <strong>{reserva.folio}</strong>
          </p>

          <p className="rc__aviso">
            *Guarda esta clave, la necesitarás si deseas que alguien más cancele tu reservación
          </p>

          {cancelada && (
            <div className="rc__cancelada">
              <p>
                Has cancelado tu reservación actual, las horas que hayas seleccionado volverán a estar disponibles.
              </p>
              <p>Vuelve al inicio.</p>
            </div>
          )}

          {error && (
            <p className="rc__error">{error}</p>
          )}

          <div className="rc__acciones">
            <button
              className="rc__btn rc__btn--rojo"
              onClick={abrirModalCancelacion}
              disabled={cancelada}
            >
              {cancelada ? 'Reservación cancelada' : 'Cancelar esta reservación'}
            </button>

            <button className="rc__btn rc__btn--azul" onClick={volverInicio}>
              Volver al inicio
            </button>
          </div>
        </section>

        {modalAbierto && (
          <div className="rc__modal-fondo">
            <div className="rc__modal">
              <p className="rc__modal-texto">
                Cancelarás la reservación recién hecha.
              </p>

              <div className="rc__modal-acciones">
                <button
                  className="rc__modal-btn rc__modal-btn--confirmar"
                  onClick={confirmarCancelacion}
                  disabled={cancelando}
                >
                  {cancelando ? 'Cancelando...' : 'Confirmar'}
                </button>

                <button
                  className="rc__modal-btn rc__modal-btn--cancelar"
                  onClick={cerrarModalCancelacion}
                  disabled={cancelando}
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </Layout>
  );
};

export default ReservacionConfirmada;
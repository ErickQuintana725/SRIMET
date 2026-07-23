import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Layout from "../components/layout/Layout";
import { useAuth } from "../context/AuthContext";

import {
  getMisReservaciones,
  getReservacionPorFolio,
  cancelarReservacion,
} from "../services/api";

import "./Cancelar.css";

const FORMATO_CLAVE = /^[A-Z]{2}-\d{6}$/;

const formatFecha = (fecha) => {
  if (!fecha) return "";

  const base = String(fecha).split("T")[0];
  const [y, m, d] = base.split("-");

  const meses = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
  ];

  return `${parseInt(d, 10)} de ${
    meses[parseInt(m, 10) - 1]
  } del ${y}`;
};

const formatHora = (hora) => {
  if (!hora) return "";

  return `${String(hora).slice(0, 5)} hrs`;
};

const mensajeNoCancelable = (estado) => {
  if (estado === "concluida") {
    return "Esta reservación ya concluyó, por lo tanto ya no puede cancelarse.";
  }

  return "Esta reservación ya fue cancelada anteriormente.";
};

const DetalleReservacion = ({
  reserva,
  cancelando,
  onCancelar,
  inline = false,
}) => {
  const estado =
    reserva.estado_calculado ||
    reserva.estado_reservacion;

  return (
    <div
      className={`cancelar-page__detail ${
        inline
          ? "cancelar-page__detail--inline"
          : ""
      }`}
    >
      <h3 className="cancelar-page__detail-title">
        {inline
          ? "Detalle de la reservación seleccionada"
          : "Reservación encontrada"}
      </h3>

      <div className="cancelar-page__detail-box">
        {!inline && (
          <>
            <p>
              <strong>Clave:</strong>{" "}
              {reserva.folio_publico}
            </p>

            <p>
              <strong>Espacio:</strong>{" "}
              {reserva.nombre_espacio}
            </p>

            <p>
              <strong>Fecha:</strong>{" "}
              {formatFecha(reserva.fecha_reservada)}
            </p>

            <p>
              <strong>Horario:</strong>{" "}
              {formatHora(reserva.hora_inicio)} a{" "}
              {formatHora(reserva.hora_fin)}
            </p>
          </>
        )}

        <p>
          <strong>Solicitante:</strong>{" "}
          {reserva.nombre_solicitante}
        </p>

        <p>
          <strong>Responsable:</strong>{" "}
          {reserva.nombre_responsable}
        </p>
      </div>

      {estado !== "activa" ? (
        <p className="cancelar-page__warning">
          {mensajeNoCancelable(estado)}
        </p>
      ) : (
        <button
          type="button"
          className="cancelar-page__btn cancelar-page__btn--danger"
          onClick={() => onCancelar(reserva)}
          disabled={cancelando}
        >
          {cancelando
            ? "Cancelando..."
            : "Cancelar esta reservación"}
        </button>
      )}
    </div>
  );
};

const Cancelar = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [
    misReservaciones,
    setMisReservaciones,
  ] = useState([]);

  const [
    cargandoMis,
    setCargandoMis,
  ] = useState(true);

  const [
    seleccionada,
    setSeleccionada,
  ] = useState(null);

  const [
    folioBusqueda,
    setFolioBusqueda,
  ] = useState("");

  const [
    buscandoFolio,
    setBuscandoFolio,
  ] = useState(false);

  const [
    reservacionFolio,
    setReservacionFolio,
  ] = useState(null);

  const [
    errorFolio,
    setErrorFolio,
  ] = useState("");

  const [
    cancelando,
    setCancelando,
  ] = useState(false);

  const [
    errorGeneral,
    setErrorGeneral,
  ] = useState("");

  const [
    modalResultado,
    setModalResultado,
  ] = useState(null);

  const rutaInicio = user?.esAdmin
    ? "/admin"
    : "/home";

  const cargarMisReservaciones = async () => {
    if (!user?.Nombre) return;

    setCargandoMis(true);
    setErrorGeneral("");

    try {
      const data =
        await getMisReservaciones(
          user.Nombre
        );

      setMisReservaciones(data);

      if (
        seleccionada &&
        !data.some(
          (item) =>
            item.folio_publico ===
            seleccionada.folio_publico
        )
      ) {
        setSeleccionada(null);
      }
    } catch (err) {
      setErrorGeneral(err.message);
    } finally {
      setCargandoMis(false);
    }
  };

  useEffect(() => {
    cargarMisReservaciones();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.Nombre]);

  const buscarPorFolio = async () => {
    const clave = folioBusqueda
      .trim()
      .toUpperCase();

    if (!clave) {
      setErrorFolio(
        "Ingresa una clave para buscar."
      );

      setReservacionFolio(null);
      return;
    }

    if (!FORMATO_CLAVE.test(clave)) {
      setErrorFolio(
        "La clave debe tener el formato AA-000000."
      );

      setReservacionFolio(null);
      return;
    }

    setBuscandoFolio(true);
    setErrorFolio("");
    setReservacionFolio(null);

    try {
      const data =
        await getReservacionPorFolio(
          clave
        );

      setReservacionFolio(data);
    } catch (err) {
      setErrorFolio(err.message);
    } finally {
      setBuscandoFolio(false);
    }
  };

  const ejecutarCancelacion = async (
    reserva
  ) => {
    if (!reserva?.folio_publico) return;

    setCancelando(true);
    setErrorGeneral("");
    setErrorFolio("");

    try {
      const result =
        await cancelarReservacion(
          reserva.folio_publico
        );

      const cancelada =
        result.reservacion;

      setMisReservaciones((prev) =>
        prev.filter(
          (item) =>
            item.folio_publico !==
            cancelada.folio_publico
        )
      );

      if (
        seleccionada?.folio_publico ===
        cancelada.folio_publico
      ) {
        setSeleccionada(null);
      }

      if (
        reservacionFolio?.folio_publico ===
        cancelada.folio_publico
      ) {
        setReservacionFolio(null);
        setFolioBusqueda("");
      }

      setModalResultado(cancelada);
    } catch (err) {
      setErrorGeneral(err.message);
    } finally {
      setCancelando(false);
    }
  };

  const cerrarModalResultado = () => {
    setModalResultado(null);
    setReservacionFolio(null);
    setFolioBusqueda("");
    setErrorFolio("");
  };

  return (
    <Layout>
      <main className="cancelar-page">
        <div className="cancelar-page__header">
          <h1 className="cancelar-page__title">
            Cancelar reservaciones
          </h1>

          <p className="cancelar-page__subtitle">
            Puedes cancelar una reservación
            creada por ti o buscar otra
            mediante su clave.
          </p>
        </div>

        {errorGeneral && (
          <div className="cancelar-page__global-error">
            {errorGeneral}
          </div>
        )}

        <div className="cancelar-page__grid">
          {/* Opción A */}
          <section className="cancelar-page__panel">
            <div className="cancelar-page__panel-head">
              <span className="cancelar-page__badge">
                Opción A
              </span>

              <h2 className="cancelar-page__panel-title">
                Cancelar una de tus reservaciones
              </h2>
            </div>

            <p className="cancelar-page__panel-text">
              Aquí aparecen únicamente tus
              reservaciones que todavía pueden
              cancelarse.
            </p>

            {cargandoMis && (
              <p className="cancelar-page__empty">
                Cargando tus reservaciones...
              </p>
            )}

            {!cargandoMis &&
              misReservaciones.length === 0 && (
                <p className="cancelar-page__empty">
                  No tienes reservaciones pendientes
                  por cancelar.
                </p>
              )}

            {!cargandoMis &&
              misReservaciones.length > 0 && (
                <div className="cancelar-page__list">
                  {misReservaciones.map(
                    (reserva) => {
                      const activa =
                        seleccionada?.folio_publico ===
                        reserva.folio_publico;

                      return (
                        <div
                          key={
                            reserva.folio_publico
                          }
                          className="cancelar-page__list-entry"
                        >
                          <button
                            type="button"
                            className={`cancelar-page__item ${
                              activa
                                ? "cancelar-page__item--active"
                                : ""
                            }`}
                            onClick={() =>
                              setSeleccionada(
                                activa
                                  ? null
                                  : reserva
                              )
                            }
                          >
                            <div className="cancelar-page__item-top">
                              <span className="cancelar-page__folio">
                                {
                                  reserva.folio_publico
                                }
                              </span>

                              <span className="cancelar-page__status">
                                Activa
                              </span>
                            </div>

                            <p className="cancelar-page__item-name">
                              {
                                reserva.nombre_espacio
                              }
                            </p>

                            <p className="cancelar-page__item-meta">
                              {formatFecha(
                                reserva.fecha_reservada
                              )}
                            </p>

                            <p className="cancelar-page__item-meta">
                              {formatHora(
                                reserva.hora_inicio
                              )}{" "}
                              a{" "}
                              {formatHora(
                                reserva.hora_fin
                              )}
                            </p>
                          </button>

                          {activa && (
                            <DetalleReservacion
                              reserva={reserva}
                              cancelando={
                                cancelando
                              }
                              onCancelar={
                                ejecutarCancelacion
                              }
                              inline
                            />
                          )}
                        </div>
                      );
                    }
                  )}
                </div>
              )}
          </section>

          {/* Opción B */}
          <section className="cancelar-page__panel">
            <div className="cancelar-page__panel-head">
              <span className="cancelar-page__badge">
                Opción B
              </span>

              <h2 className="cancelar-page__panel-title">
                Cancelar con clave
              </h2>
            </div>

            <p className="cancelar-page__panel-text">
              Ingresa la clave de la reservación
              que deseas buscar. Esta opción
              permite cancelar cualquier
              reservación pendiente si conoces
              su clave.
            </p>

            <div className="cancelar-page__search">
              <input
                type="text"
                className="cancelar-page__input"
                value={folioBusqueda}
                onChange={(e) =>
                  setFolioBusqueda(
                    e.target.value.toUpperCase()
                  )
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    buscarPorFolio();
                  }
                }}
                placeholder="Ej. QF-482193"
                maxLength={9}
              />

              <button
                type="button"
                className="cancelar-page__btn cancelar-page__btn--primary"
                onClick={buscarPorFolio}
                disabled={buscandoFolio}
              >
                {buscandoFolio
                  ? "Buscando..."
                  : "Buscar clave"}
              </button>
            </div>

            {errorFolio && (
              <p className="cancelar-page__error">
                {errorFolio}
              </p>
            )}

            {reservacionFolio && (
              <DetalleReservacion
                reserva={reservacionFolio}
                cancelando={cancelando}
                onCancelar={
                  ejecutarCancelacion
                }
              />
            )}
          </section>
        </div>

        {modalResultado && (
          <div className="cancelar-page__modal-overlay">
            <div className="cancelar-page__modal">
              <h3 className="cancelar-page__modal-title">
                Reservación cancelada correctamente
              </h3>

              <div className="cancelar-page__modal-box">
                <p>
                  <strong>Clave:</strong>{" "}
                  {modalResultado.folio_publico}
                </p>

                <p>
                  <strong>Espacio:</strong>{" "}
                  {modalResultado.nombre_espacio}
                </p>

                <p>
                  <strong>Fecha:</strong>{" "}
                  {formatFecha(
                    modalResultado.fecha_reservada
                  )}
                </p>

                <p>
                  <strong>Horario:</strong>{" "}
                  {formatHora(
                    modalResultado.hora_inicio
                  )}{" "}
                  a{" "}
                  {formatHora(
                    modalResultado.hora_fin
                  )}
                </p>

                <p>
                  <strong>Solicitante:</strong>{" "}
                  {
                    modalResultado.nombre_solicitante
                  }
                </p>

                <p>
                  <strong>Responsable:</strong>{" "}
                  {
                    modalResultado.nombre_responsable
                  }
                </p>
              </div>

              <p className="cancelar-page__modal-message">
                Las horas de esta reservación ya
                volvieron a estar disponibles.
              </p>

              <div className="cancelar-page__modal-actions">
                <button
                  type="button"
                  className="cancelar-page__btn cancelar-page__btn--secondary"
                  onClick={cerrarModalResultado}
                >
                  Cancelar una más
                </button>

                <button
                  type="button"
                  className="cancelar-page__btn cancelar-page__btn--primary"
                  onClick={() =>
                    navigate(rutaInicio)
                  }
                >
                  Volver al inicio
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </Layout>
  );
};

export default Cancelar;
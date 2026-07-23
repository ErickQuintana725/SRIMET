import { useEffect, useMemo, useState } from "react";
import Layout from "../components/layout/Layout";
import { getHistorialReservaciones } from "../services/api";
import "./HistorialReservaciones.css";

const normalizarTexto = (texto) =>
  String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const obtenerEstadoVisual = (estado) => {
  if (estado === "cancelada") {
    return {
      texto: "Cancelada",
      clase: "cancelada",
    };
  }

  if (estado === "concluida") {
    return {
      texto: "Concluida",
      clase: "concluida",
    };
  }

  return {
    texto: "Reservada",
    clase: "reservada",
  };
};

const HistorialReservaciones = () => {
  const [reservaciones, setReservaciones] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const [busqueda, setBusqueda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("todos");

  useEffect(() => {
    const cargarHistorial = async () => {
      setCargando(true);
      setError("");

      try {
        const data = await getHistorialReservaciones();
        setReservaciones(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setCargando(false);
      }
    };

    cargarHistorial();
  }, []);

  const reservacionesFiltradas = useMemo(() => {
    const texto = normalizarTexto(busqueda.trim());

    return reservaciones.filter((reservacion) => {
      const coincideEstado =
        filtroEstado === "todos" ||
        reservacion.estado_calculado === filtroEstado;

      if (!coincideEstado) {
        return false;
      }

      if (!texto) {
        return true;
      }

      const contenido = normalizarTexto([
        reservacion.nombre_solicitante,
        reservacion.nombre_responsable,
        reservacion.nombre_espacio,
        reservacion.folio_publico,
        reservacion.fecha_creacion,
        reservacion.fecha_reservada_texto,
      ].join(" "));

      return contenido.includes(texto);
    });
  }, [reservaciones, busqueda, filtroEstado]);

  return (
    <Layout>
      <main className="historial">
        <section className="historial__header">
          <h1 className="historial__title">
            Historial de reservaciones
          </h1>

          <p className="historial__subtitle">
            Consulta las reservaciones registradas, su fecha de creación,
            el horario reservado y su estado actual.
          </p>
        </section>

        <section className="historial__filters">
          <label className="historial__field historial__field--search">
            <span>Buscar</span>

            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Nombre, espacio o clave"
            />
          </label>

          <label className="historial__field">
            <span>Estado</span>

            <select
              value={filtroEstado}
              onChange={(e) => setFiltroEstado(e.target.value)}
            >
              <option value="todos">Todos</option>
              <option value="activa">Reservadas</option>
              <option value="concluida">Concluidas</option>
              <option value="cancelada">Canceladas</option>
            </select>
          </label>

          <div className="historial__counter">
            {reservacionesFiltradas.length} reservación
            {reservacionesFiltradas.length === 1 ? "" : "es"}
          </div>
        </section>

        {error && (
          <p className="historial__message historial__message--error">
            {error}
          </p>
        )}

        <section className="historial__card">
          {cargando && (
            <p className="historial__message">
              Cargando historial...
            </p>
          )}

          {!cargando && reservaciones.length === 0 && (
            <p className="historial__message">
              Todavía no hay reservaciones registradas.
            </p>
          )}

          {!cargando &&
            reservaciones.length > 0 &&
            reservacionesFiltradas.length === 0 && (
              <p className="historial__message">
                No se encontraron reservaciones con los filtros seleccionados.
              </p>
            )}

          {!cargando && reservacionesFiltradas.length > 0 && (
            <div className="historial__table-scroll">
              <table className="historial__table">
                <thead>
                  <tr>
                    <th>Solicitante</th>
                    <th>Responsable</th>
                    <th>Espacio</th>
                    <th>Fecha de creación</th>
                    <th>Fecha reservada</th>
                    <th>Horario</th>
                    <th>Estado</th>
                    <th>Fecha de cancelación</th>
                    <th>Clave</th>
                  </tr>
                </thead>

                <tbody>
                  {reservacionesFiltradas.map((reservacion, index) => {
                    const estado = obtenerEstadoVisual(
                      reservacion.estado_calculado
                    );

                    const key =
                      reservacion.folio_publico ||
                      `${reservacion.creado_el}-${index}`;

                    return (
                      <tr key={key}>
                        <td>
                          <strong>
                            {reservacion.nombre_solicitante}
                          </strong>
                        </td>

                        <td>
                          {reservacion.nombre_responsable}
                        </td>

                        <td>
                          {reservacion.nombre_espacio}
                        </td>

                        <td>
                          <div className="historial__date">
                            <span>
                              {reservacion.fecha_creacion}
                            </span>

                            <small>
                              {reservacion.hora_creacion} hrs
                            </small>
                          </div>
                        </td>

                        <td>
                          {reservacion.fecha_reservada_texto}
                        </td>

                        <td className="historial__schedule">
                          {reservacion.hora_inicio} a{" "}
                          {reservacion.hora_fin} hrs
                        </td>

                        <td>
                          <span
                            className={`historial__status historial__status--${estado.clase}`}
                          >
                            {estado.texto}
                          </span>
                        </td>

                        <td>
                          {reservacion.fecha_cancelacion_texto ? (
                            <div className="historial__date">
                              <span>
                                {reservacion.fecha_cancelacion_texto}
                              </span>

                              <small>
                                {reservacion.hora_cancelacion} hrs
                              </small>
                            </div>
                          ) : (
                            <span className="historial__empty-value">
                              —
                            </span>
                          )}
                        </td>

                        <td>
                          <span className="historial__key">
                            {reservacion.folio_publico || "—"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </Layout>
  );
};

export default HistorialReservaciones;
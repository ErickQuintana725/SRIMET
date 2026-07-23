import { useEffect, useMemo, useState } from "react";
import Layout from "../components/layout/Layout";
import {
  getAgendaSemanal,
  getCalendarioAcademicoAdmin,
  getEspacios,
} from "../services/api";
import "./AgendaSemana.css";

const DIAS_CALENDARIO = ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sa"];
const MESES = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
];

const obtenerFechaMexico = () => {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (tipo) => partes.find((parte) => parte.type === tipo)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
};

const parseFechaUTC = (fecha) => new Date(`${fecha}T00:00:00Z`);

const sumarDias = (fecha, dias) => {
  const date = parseFechaUTC(fecha);
  date.setUTCDate(date.getUTCDate() + dias);
  return date.toISOString().slice(0, 10);
};

const formatFechaCorta = (fecha) => {
  if (!fecha) return "—";
  const [anio, mes, dia] = fecha.split("-");
  return `${dia}/${mes}/${anio}`;
};

const formatHora = (hora) => `${String(hora).padStart(2, "0")}:00`;

const fechaDentroPeriodo = (fecha, periodo) =>
  Boolean(
    fecha &&
      periodo &&
      fecha >= periodo.fecha_inicio &&
      fecha <= periodo.fecha_fin
  );

const nombrePeriodo = (periodo) => {
  const nombre = String(
    periodo?.nombre_semestre || periodo?.etiqueta || "—"
  )
    .replace(/^Semestre\s+/i, "")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s*\/\s*/g, "/")
    .trim();

  return `Semestre ${nombre}`;
};

const crearTooltip = (celda) => {
  if (!celda) return "";
  if (celda.estado === "libre") return "Disponible";
  if (celda.estado === "fijo") return "Horario fijo";
  if (celda.estado === "inhabil") {
    return celda.detalle?.motivo || "Fecha inhábil";
  }
  if (["reservado", "concluida"].includes(celda.estado)) {
    return "Haz clic para consultar los detalles de la reservación";
  }
  return "";
};

const AgendaSemana = () => {
  const hoyMexico = useMemo(() => obtenerFechaMexico(), []);

  const [espacios, setEspacios] = useState([]);
  const [idEspacio, setIdEspacio] = useState("");
  const [periodos, setPeriodos] = useState([]);
  const [idPeriodo, setIdPeriodo] = useState("");
  const [fechaReferencia, setFechaReferencia] = useState(hoyMexico);

  const [agenda, setAgenda] = useState(null);
  const [cargandoInicial, setCargandoInicial] = useState(true);
  const [cargandoAgenda, setCargandoAgenda] = useState(false);
  const [error, setError] = useState("");

  const [calendarioAbierto, setCalendarioAbierto] = useState(false);
  const [mesVista, setMesVista] = useState(() => parseFechaUTC(hoyMexico).getUTCMonth());
  const [anioVista, setAnioVista] = useState(() => parseFechaUTC(hoyMexico).getUTCFullYear());
  const [detalleSeleccionado, setDetalleSeleccionado] = useState(null);

  const periodoSeleccionado = useMemo(
    () =>
      periodos.find(
        (periodo) => String(periodo.id_semestre) === String(idPeriodo)
      ) || null,
    [periodos, idPeriodo]
  );

  const espacioSeleccionado = useMemo(
    () =>
      espacios.find(
        (espacio) => String(espacio.id_espacio) === String(idEspacio)
      ) || null,
    [espacios, idEspacio]
  );

  useEffect(() => {
    const cargarInicial = async () => {
      setCargandoInicial(true);
      setError("");

      try {
        const [espaciosData, calendarioData] = await Promise.all([
          getEspacios(),
          getCalendarioAcademicoAdmin(),
        ]);

        const espaciosOrdenados = [...espaciosData].sort((a, b) =>
          a.nombre_espacio.localeCompare(b.nombre_espacio, "es", {
            sensitivity: "base",
          })
        );
        setEspacios(espaciosOrdenados);
        if (espaciosOrdenados.length > 0) {
          setIdEspacio(String(espaciosOrdenados[0].id_espacio));
        }

        const periodosOrdenados = [...(calendarioData.semestres || [])].sort(
          (a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio)
        );
        setPeriodos(periodosOrdenados);

        if (periodosOrdenados.length > 0) {
          const hoy = calendarioData.hoy || hoyMexico;
          const periodoInicial =
            periodosOrdenados.find((periodo) => fechaDentroPeriodo(hoy, periodo)) ||
            periodosOrdenados.find((periodo) => periodo.fecha_inicio > hoy) ||
            periodosOrdenados[periodosOrdenados.length - 1];

          setIdPeriodo(String(periodoInicial.id_semestre));
          setFechaReferencia(
            fechaDentroPeriodo(hoy, periodoInicial)
              ? hoy
              : periodoInicial.fecha_inicio
          );
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setCargandoInicial(false);
      }
    };

    cargarInicial();
  }, [hoyMexico]);

  useEffect(() => {
    if (!idEspacio || !fechaReferencia || !periodoSeleccionado) return;

    const cargarAgenda = async () => {
      setCargandoAgenda(true);
      setError("");

      try {
        const data = await getAgendaSemanal(
          idEspacio,
          fechaReferencia,
          periodoSeleccionado
        );
        setAgenda(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setCargandoAgenda(false);
      }
    };

    cargarAgenda();
  }, [idEspacio, fechaReferencia, periodoSeleccionado]);

  useEffect(() => {
    const date = parseFechaUTC(fechaReferencia);
    setMesVista(date.getUTCMonth());
    setAnioVista(date.getUTCFullYear());
  }, [fechaReferencia]);

  useEffect(() => {
    if (!detalleSeleccionado) return undefined;

    const cerrarConEscape = (evento) => {
      if (evento.key === "Escape") setDetalleSeleccionado(null);
    };

    window.addEventListener("keydown", cerrarConEscape);
    return () => window.removeEventListener("keydown", cerrarConEscape);
  }, [detalleSeleccionado]);

  const cambiarPeriodo = (evento) => {
    const nuevoId = evento.target.value;
    const nuevoPeriodo = periodos.find(
      (periodo) => String(periodo.id_semestre) === String(nuevoId)
    );

    if (!nuevoPeriodo) return;

    setIdPeriodo(nuevoId);
    setCalendarioAbierto(false);

    if (fechaDentroPeriodo(fechaReferencia, nuevoPeriodo)) return;

    setFechaReferencia(
      fechaDentroPeriodo(hoyMexico, nuevoPeriodo)
        ? hoyMexico
        : nuevoPeriodo.fecha_inicio
    );
  };

  const moverSemana = (dias) => {
    if (!periodoSeleccionado) return;

    const candidata = sumarDias(fechaReferencia, dias);

    if (candidata < periodoSeleccionado.fecha_inicio) {
      setFechaReferencia(periodoSeleccionado.fecha_inicio);
      return;
    }

    if (candidata > periodoSeleccionado.fecha_fin) {
      setFechaReferencia(periodoSeleccionado.fecha_fin);
      return;
    }

    setFechaReferencia(candidata);
  };

  const puedeMoverAnterior = Boolean(
    periodoSeleccionado && fechaReferencia > periodoSeleccionado.fecha_inicio
  );
  const puedeMoverSiguiente = Boolean(
    periodoSeleccionado && fechaReferencia < periodoSeleccionado.fecha_fin
  );

  const claveMesVista = `${anioVista}-${String(mesVista + 1).padStart(2, "0")}`;
  const claveMesInicio = periodoSeleccionado?.fecha_inicio.slice(0, 7) || "";
  const claveMesFin = periodoSeleccionado?.fecha_fin.slice(0, 7) || "";

  const puedeIrMesAnterior = Boolean(
    periodoSeleccionado && claveMesVista > claveMesInicio
  );
  const puedeIrMesSiguiente = Boolean(
    periodoSeleccionado && claveMesVista < claveMesFin
  );

  const cambiarMes = (direccion) => {
    if (direccion < 0 && !puedeIrMesAnterior) return;
    if (direccion > 0 && !puedeIrMesSiguiente) return;

    const fecha = new Date(Date.UTC(anioVista, mesVista + direccion, 1));
    setMesVista(fecha.getUTCMonth());
    setAnioVista(fecha.getUTCFullYear());
  };

  const celdasCalendario = useMemo(() => {
    const diasEnMes = new Date(Date.UTC(anioVista, mesVista + 1, 0)).getUTCDate();
    const primerDia = new Date(Date.UTC(anioVista, mesVista, 1)).getUTCDay();
    const celdas = Array.from({ length: primerDia }, () => null);

    for (let dia = 1; dia <= diasEnMes; dia += 1) celdas.push(dia);
    return celdas;
  }, [anioVista, mesVista]);

  const seleccionarDiaCalendario = (dia) => {
    if (!dia || !periodoSeleccionado) return;

    const fecha = `${anioVista}-${String(mesVista + 1).padStart(2, "0")}-${String(
      dia
    ).padStart(2, "0")}`;

    if (!fechaDentroPeriodo(fecha, periodoSeleccionado)) return;

    setFechaReferencia(fecha);
    setCalendarioAbierto(false);
  };

  const abrirCalendario = () => {
    const fecha = parseFechaUTC(fechaReferencia);
    setMesVista(fecha.getUTCMonth());
    setAnioVista(fecha.getUTCFullYear());
    setCalendarioAbierto((actual) => !actual);
  };

  const abrirDetalle = (celda, dia) => {
    if (!celda || !["reservado", "concluida"].includes(celda.estado)) return;

    setDetalleSeleccionado({
      estado: celda.estado,
      fecha: dia.fecha,
      espacio: espacioSeleccionado?.nombre_espacio || "—",
      ...celda.detalle,
    });
  };

  return (
    <Layout>
      <main className="agenda">
        <section className="agenda__header">
          <h1 className="agenda__title">Agenda por semana</h1>
          <p className="agenda__subtitle">
            Consulta la disponibilidad semanal de cada espacio.
          </p>
        </section>

        <section className="agenda__controls">
          <label className="agenda__field">
            <span>Espacio</span>
            <select
              value={idEspacio}
              onChange={(evento) => setIdEspacio(evento.target.value)}
              disabled={cargandoInicial}
            >
              {espacios.map((espacio) => (
                <option key={espacio.id_espacio} value={espacio.id_espacio}>
                  {espacio.nombre_espacio}
                </option>
              ))}
            </select>
          </label>

          <div className="agenda__week">
            <button
              type="button"
              className="agenda__nav-btn"
              onClick={() => moverSemana(-7)}
              disabled={!puedeMoverAnterior}
              aria-label="Semana anterior"
            >
              ‹
            </button>

            <div className="agenda__week-label">
              <span>Semana</span>
              <strong>
                {agenda
                  ? `${formatFechaCorta(agenda.lunes)} - ${formatFechaCorta(
                      agenda.sabado
                    )}`
                  : "—"}
              </strong>
            </div>

            <button
              type="button"
              className="agenda__nav-btn"
              onClick={() => moverSemana(7)}
              disabled={!puedeMoverSiguiente}
              aria-label="Semana siguiente"
            >
              ›
            </button>
          </div>

          <div className="agenda__calendar-wrap">
            <button
              type="button"
              className="agenda__date-btn"
              onClick={abrirCalendario}
              disabled={!periodoSeleccionado}
            >
              Elegir fecha
            </button>

            {calendarioAbierto && periodoSeleccionado && (
              <div className="agenda__calendar">
                <div className="agenda__cal-nav">
                  <button
                    type="button"
                    onClick={() => cambiarMes(-1)}
                    disabled={!puedeIrMesAnterior}
                    aria-label="Mes anterior"
                  >
                    ‹
                  </button>
                  <strong>
                    {MESES[mesVista]} {anioVista}
                  </strong>
                  <button
                    type="button"
                    onClick={() => cambiarMes(1)}
                    disabled={!puedeIrMesSiguiente}
                    aria-label="Mes siguiente"
                  >
                    ›
                  </button>
                </div>

                <div className="agenda__cal-grid">
                  {DIAS_CALENDARIO.map((dia) => (
                    <span key={dia} className="agenda__cal-head">
                      {dia}
                    </span>
                  ))}

                  {celdasCalendario.map((dia, indice) => {
                    const fechaDia = dia
                      ? `${anioVista}-${String(mesVista + 1).padStart(
                          2,
                          "0"
                        )}-${String(dia).padStart(2, "0")}`
                      : "";
                    const dentro = fechaDentroPeriodo(
                      fechaDia,
                      periodoSeleccionado
                    );
                    const seleccionada = fechaDia === fechaReferencia;

                    return (
                      <button
                        key={`${fechaDia || "vacio"}-${indice}`}
                        type="button"
                        className={`agenda__cal-day ${
                          !dia ? "agenda__cal-day--empty" : ""
                        } ${
                          seleccionada ? "agenda__cal-day--selected" : ""
                        }`}
                        disabled={!dia || !dentro}
                        onClick={() => seleccionarDiaCalendario(dia)}
                      >
                        {dia}
                      </button>
                    );
                  })}
                </div>

                <p className="agenda__cal-range">
                  {formatFechaCorta(periodoSeleccionado.fecha_inicio)} al{" "}
                  {formatFechaCorta(periodoSeleccionado.fecha_fin)}
                </p>
              </div>
            )}
          </div>

          <label className="agenda__semester-field">
            <span>Semestre</span>
            <select
              className="agenda__semester"
              value={idPeriodo}
              onChange={cambiarPeriodo}
              disabled={cargandoInicial || periodos.length === 0}
            >
              {periodos.length === 0 && <option value="">Semestre —</option>}
              {periodos.map((periodo) => (
                <option key={periodo.id_semestre} value={periodo.id_semestre}>
                  {nombrePeriodo(periodo)}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="agenda__legend">
          <span className="agenda__legend-item agenda__legend-item--libre">Libre</span>
          <span className="agenda__legend-item agenda__legend-item--fijo">Fijo</span>
          <span className="agenda__legend-item agenda__legend-item--reservado">Reservado</span>
          <span className="agenda__legend-item agenda__legend-item--concluida">Concluida</span>
          <span className="agenda__legend-item agenda__legend-item--inhabil">Inhábil</span>
        </section>

        {error && <p className="agenda__error">{error}</p>}

        <section className="agenda__table-card">
          {cargandoAgenda && <p className="agenda__loading">Cargando agenda...</p>}

          {!cargandoAgenda && agenda && (
            <div className="agenda__table-scroll">
              <table className="agenda__table">
                <thead>
                  <tr>
                    <th>Hora</th>
                    {agenda.dias.map((dia) => (
                      <th key={dia.fecha}>
                        <span>{dia.nombre}</span>
                        <small>{formatFechaCorta(dia.fecha)}</small>
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {agenda.horas.map((hora) => (
                    <tr key={hora}>
                      <th>{formatHora(hora)}</th>

                      {agenda.dias.map((dia) => {
                        const dentroPeriodo = fechaDentroPeriodo(
                          dia.fecha,
                          periodoSeleccionado
                        );
                        const original = agenda.celdas?.[dia.fecha]?.[hora];
                        const celda = dentroPeriodo
                          ? original
                          : {
                              estado: "inhabil",
                              texto: "Inhábil",
                              detalle: {
                                motivo: "Fecha fuera del semestre seleccionado",
                              },
                            };
                        const consultable = ["reservado", "concluida"].includes(
                          celda?.estado
                        );

                        return (
                          <td key={`${dia.fecha}-${hora}`}>
                            {consultable ? (
                              <button
                                type="button"
                                className={`agenda__cell agenda__cell--button agenda__cell--${celda.estado}`}
                                title={crearTooltip(celda)}
                                onClick={() => abrirDetalle(celda, dia)}
                              >
                                {celda.texto}
                              </button>
                            ) : (
                              <div
                                className={`agenda__cell agenda__cell--${
                                  celda?.estado || "libre"
                                }`}
                                title={crearTooltip(celda)}
                              >
                                {celda?.texto || "Libre"}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {detalleSeleccionado && (
        <div
          className="agenda__modal-backdrop"
          onMouseDown={() => setDetalleSeleccionado(null)}
        >
          <section
            className="agenda__modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="agenda-detalle-titulo"
            onMouseDown={(evento) => evento.stopPropagation()}
          >
            <button
              type="button"
              className="agenda__modal-close"
              onClick={() => setDetalleSeleccionado(null)}
              aria-label="Cerrar"
            >
              ×
            </button>

            <span
              className={`agenda__modal-status agenda__modal-status--${detalleSeleccionado.estado}`}
            >
              {detalleSeleccionado.estado === "concluida"
                ? "Reservación concluida"
                : "Reservación activa"}
            </span>

            <h2 id="agenda-detalle-titulo">Detalle de la reservación</h2>

            <dl className="agenda__modal-detail">
              <div><dt>Clave</dt><dd>{detalleSeleccionado.folio || "—"}</dd></div>
              <div><dt>Espacio</dt><dd>{detalleSeleccionado.espacio}</dd></div>
              <div><dt>Fecha</dt><dd>{formatFechaCorta(detalleSeleccionado.fecha)}</dd></div>
              <div>
                <dt>Horario</dt>
                <dd>
                  {detalleSeleccionado.hora_inicio || "—"} a{" "}
                  {detalleSeleccionado.hora_fin || "—"} hrs
                </dd>
              </div>
              <div><dt>Solicitante</dt><dd>{detalleSeleccionado.solicitante || "—"}</dd></div>
              <div><dt>Responsable</dt><dd>{detalleSeleccionado.responsable || "—"}</dd></div>
            </dl>

            <button
              type="button"
              className="agenda__modal-button"
              onClick={() => setDetalleSeleccionado(null)}
            >
              Cerrar
            </button>
          </section>
        </div>
      )}
    </Layout>
  );
};

export default AgendaSemana;

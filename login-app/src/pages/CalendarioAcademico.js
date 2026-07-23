import { useEffect, useMemo, useRef, useState } from "react";
import Layout from "../components/layout/Layout";
import {
  getCalendarioAcademicoAdmin,
  cambiarModoCalendario,
  previsualizarSemestreCalendario,
  guardarSemestreCalendario,
  desactivarSemestreCalendario,
  previsualizarDiasInhabilesCalendario,
  guardarDiasInhabilesCalendario,
} from "../services/api";
import "./CalendarioAcademico.css";

const DIAS = ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sa"];
const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const hoyLocal = () => {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const valor = (tipo) => partes.find((parte) => parte.type === tipo)?.value;
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
};

const fechaTexto = (fecha) => {
  if (!fecha) return "—";
  const [anio, mes, dia] = String(fecha).slice(0, 10).split("-");
  return `${dia}/${mes}/${anio}`;
};

const parseFecha = (fecha) => new Date(`${fecha}T12:00:00Z`);

const sumarDias = (fecha, dias) => {
  const date = parseFecha(fecha);
  date.setUTCDate(date.getUTCDate() + dias);
  return date.toISOString().slice(0, 10);
};

const sumarMeses = (fecha, meses) => {
  const date = parseFecha(fecha);
  date.setUTCMonth(date.getUTCMonth() + meses);
  return date.toISOString().slice(0, 10);
};

const estadoPeriodo = (periodo, hoy) => {
  if (periodo.fecha_fin < hoy) return "concluido";
  if (periodo.fecha_inicio > hoy) return "futuro";
  return "actual";
};

const nombrePeriodo = (periodo) =>
  String(periodo?.nombre_semestre || "")
    .replace(/^Semestre\s+/i, "")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s*\/\s*/g, "/")
    .trim();

const siguienteNombrePeriodo = (ultimo) => {
  const nombre = nombrePeriodo(ultimo);
  const coincidencia = nombre.match(/^(\d{4})-(\d{4})\/(I|II)$/i);

  if (coincidencia) {
    const inicio = Number(coincidencia[1]);
    const fin = Number(coincidencia[2]);
    const numero = coincidencia[3].toUpperCase();

    return numero === "I"
      ? `${inicio}-${fin}/II`
      : `${fin}-${fin + 1}/I`;
  }

  const fechaBase = ultimo?.fecha_fin || hoyLocal();
  const anio = Number(fechaBase.slice(0, 4));
  const mes = Number(fechaBase.slice(5, 7));
  return mes < 7 ? `${anio}-${anio + 1}/I` : `${anio}-${anio + 1}/II`;
};

const mesesEntre = (inicio, fin) => {
  const desde = parseFecha(`${inicio.slice(0, 7)}-01`);
  const hasta = parseFecha(`${fin.slice(0, 7)}-01`);
  const meses = [];
  const actual = new Date(desde);

  while (actual <= hasta) {
    meses.push({ anio: actual.getUTCFullYear(), mes: actual.getUTCMonth() });
    actual.setUTCMonth(actual.getUTCMonth() + 1);
  }
  return meses;
};

const fechasDeRango = (inicio, fin) => {
  const fechas = [];
  let fecha = inicio;
  while (fecha <= fin) {
    fechas.push(fecha);
    fecha = sumarDias(fecha, 1);
  }
  return fechas;
};

const fechasBloqueadas = (bloqueos, periodo) => {
  if (!periodo) return new Set();
  const resultado = new Set();

  bloqueos.forEach((bloqueo) => {
    if (
      bloqueo.fecha_fin < periodo.fecha_inicio ||
      bloqueo.fecha_inicio > periodo.fecha_fin
    ) return;

    const inicio =
      bloqueo.fecha_inicio < periodo.fecha_inicio
        ? periodo.fecha_inicio
        : bloqueo.fecha_inicio;
    const fin =
      bloqueo.fecha_fin > periodo.fecha_fin
        ? periodo.fecha_fin
        : bloqueo.fecha_fin;

    fechasDeRango(inicio, fin).forEach((fecha) => resultado.add(fecha));
  });

  return resultado;
};


const SelectorFecha = ({
  label,
  value,
  onChange,
  align = "left",
  disabled = false,
}) => {
  const contenedorRef = useRef(null);
  const fechaBase = value || hoyLocal();
  const fechaBaseDate = parseFecha(fechaBase);

  const [abierto, setAbierto] = useState(false);
  const [anioVista, setAnioVista] = useState(fechaBaseDate.getUTCFullYear());
  const [mesVista, setMesVista] = useState(fechaBaseDate.getUTCMonth());

  useEffect(() => {
    if (!value) return;
    const fecha = parseFecha(value);
    setAnioVista(fecha.getUTCFullYear());
    setMesVista(fecha.getUTCMonth());
  }, [value]);

  useEffect(() => {
    if (!abierto) return undefined;

    const cerrarFuera = (evento) => {
      if (!contenedorRef.current?.contains(evento.target)) setAbierto(false);
    };
    const cerrarEscape = (evento) => {
      if (evento.key === "Escape") setAbierto(false);
    };

    document.addEventListener("mousedown", cerrarFuera);
    window.addEventListener("keydown", cerrarEscape);
    return () => {
      document.removeEventListener("mousedown", cerrarFuera);
      window.removeEventListener("keydown", cerrarEscape);
    };
  }, [abierto]);

  const primerDia = new Date(Date.UTC(anioVista, mesVista, 1)).getUTCDay();
  const diasMes = new Date(Date.UTC(anioVista, mesVista + 1, 0)).getUTCDate();
  const celdas = Array.from({ length: primerDia }, () => null);
  for (let dia = 1; dia <= diasMes; dia += 1) celdas.push(dia);

  const moverMes = (cantidad) => {
    const fecha = new Date(Date.UTC(anioVista, mesVista + cantidad, 1));
    setAnioVista(fecha.getUTCFullYear());
    setMesVista(fecha.getUTCMonth());
  };

  const elegirDia = (dia) => {
    const nuevaFecha = `${anioVista}-${String(mesVista + 1).padStart(2, "0")}-${String(
      dia
    ).padStart(2, "0")}`;
    onChange(nuevaFecha);
    setAbierto(false);
  };

  const abrir = () => {
    if (disabled) return;
    const fecha = parseFecha(value || hoyLocal());
    setAnioVista(fecha.getUTCFullYear());
    setMesVista(fecha.getUTCMonth());
    setAbierto((actual) => !actual);
  };

  return (
    <div className="cal-acad__date-field" ref={contenedorRef}>
      <span className="cal-acad__date-label">{label}</span>
      <button
        type="button"
        className="cal-acad__date-trigger"
        onClick={abrir}
        disabled={disabled}
        aria-expanded={abierto}
      >
        <span>{value ? fechaTexto(value) : "Seleccionar fecha"}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 2v3M17 2v3M3.5 9h17M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 20.5H5A1.5 1.5 0 0 1 3.5 19V6A1.5 1.5 0 0 1 5 4.5Z" />
        </svg>
      </button>

      {abierto && (
        <div
          className={`cal-acad__date-popover ${
            align === "right" ? "cal-acad__date-popover--right" : ""
          }`}
        >
          <div className="cal-acad__date-nav">
            <button type="button" onClick={() => moverMes(-1)} aria-label="Mes anterior">‹</button>
            <strong>{MESES[mesVista]} {anioVista}</strong>
            <button type="button" onClick={() => moverMes(1)} aria-label="Mes siguiente">›</button>
          </div>

          <div className="cal-acad__date-grid">
            {DIAS.map((dia) => (
              <span key={dia} className="cal-acad__date-head">{dia}</span>
            ))}

            {celdas.map((dia, indice) => {
              if (!dia) {
                return <span key={`vacio-${indice}`} className="cal-acad__date-empty" />;
              }

              const fecha = `${anioVista}-${String(mesVista + 1).padStart(2, "0")}-${String(
                dia
              ).padStart(2, "0")}`;
              const seleccionada = fecha === value;
              const hoy = fecha === hoyLocal();

              return (
                <button
                  type="button"
                  key={fecha}
                  className={`cal-acad__date-day ${
                    seleccionada ? "cal-acad__date-day--selected" : ""
                  } ${hoy ? "cal-acad__date-day--today" : ""}`}
                  onClick={() => elegirDia(dia)}
                >
                  {dia}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const ListaAfectadas = ({ reservaciones }) => {
  if (!reservaciones?.length) return null;

  return (
    <div className="cal-acad__afectadas">
      {reservaciones.map((reservacion) => (
        <article className="cal-acad__afectada" key={reservacion.folio}>
          <strong>{reservacion.nombre_solicitante}</strong>
          <span>{reservacion.nombre_espacio}</span>
          <span>
            {fechaTexto(reservacion.fecha_reservada)}, {reservacion.hora_inicio}–
            {reservacion.hora_fin} hrs
          </span>
          {!reservacion.aviso_automatico && (
            <small>Sin cuenta vinculada para aviso automático</small>
          )}
        </article>
      ))}
    </div>
  );
};

const MesCalendario = ({
  anio,
  mes,
  periodo,
  hoy,
  seleccionadas,
  editando,
  editable,
  onToggle,
  onNeedEdit,
}) => {
  const primerDia = new Date(Date.UTC(anio, mes, 1)).getUTCDay();
  const diasMes = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  const celdas = Array.from({ length: primerDia }, () => null);
  for (let dia = 1; dia <= diasMes; dia += 1) celdas.push(dia);

  return (
    <article className="cal-acad__month">
      <h3>{MESES[mes]} {anio}</h3>
      <div className="cal-acad__month-grid">
        {DIAS.map((dia) => (
          <span className="cal-acad__day-head" key={dia}>{dia}</span>
        ))}

        {celdas.map((dia, indice) => {
          if (!dia) return <span className="cal-acad__day-empty" key={`v-${indice}`} />;

          const fecha = `${anio}-${String(mes + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
          const dentro = fecha >= periodo.fecha_inicio && fecha <= periodo.fecha_fin;
          const domingo = new Date(`${fecha}T12:00:00Z`).getUTCDay() === 0;
          const inhabil = domingo || seleccionadas.has(fecha);
          const pasada = fecha < hoy;
          const puedePulsar = dentro && !domingo && !pasada && editable;
          const puedeCambiar = puedePulsar && editando;

          return (
            <button
              type="button"
              key={fecha}
              className={`cal-acad__day ${
                inhabil ? "cal-acad__day--inhabil" : ""
              } ${domingo ? "cal-acad__day--domingo" : ""} ${
                !dentro ? "cal-acad__day--outside" : ""
              } ${pasada ? "cal-acad__day--past" : ""} ${
                puedePulsar && !editando ? "cal-acad__day--awaiting-edit" : ""
              }`}
              disabled={!puedePulsar}
              onClick={() => (puedeCambiar ? onToggle(fecha) : onNeedEdit())}
              title={
                domingo
                  ? "Los domingos siempre están bloqueados"
                  : !editable
                    ? "Periodo de solo lectura"
                    : pasada
                      ? "Las fechas pasadas no pueden modificarse"
                      : !editando
                        ? "Activa primero el botón Editar días inhábiles"
                        : inhabil
                          ? "Volver a marcar como día hábil"
                          : "Marcar como día inhábil"
              }
            >
              {dia}
            </button>
          );
        })}
      </div>
    </article>
  );
};

const CalendarioAcademico = () => {
  const [datos, setDatos] = useState({
    modo: "automatico",
    hoy: hoyLocal(),
    semestres: [],
    bloqueos: [],
  });
  const [cargando, setCargando] = useState(true);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");

  const [modalSemestre, setModalSemestre] = useState(false);
  const [semestreForm, setSemestreForm] = useState({
    id_semestre: null,
    nombre_semestre: "",
    fecha_inicio: "",
    fecha_fin: "",
  });
  const [errorModal, setErrorModal] = useState("");
  const [confirmacion, setConfirmacion] = useState(null);
  const [errorConfirmacion, setErrorConfirmacion] = useState("");
  const [confirmarDesactivar, setConfirmarDesactivar] = useState(null);
  const [errorDesactivar, setErrorDesactivar] = useState("");

  const [idPeriodoDias, setIdPeriodoDias] = useState("");
  const [editandoDias, setEditandoDias] = useState(false);
  const [diasSeleccionados, setDiasSeleccionados] = useState(new Set());
  const [diasOriginales, setDiasOriginales] = useState(new Set());
  const [avisoDias, setAvisoDias] = useState("");

  const cargar = async () => {
    setCargando(true);
    setError("");

    try {
      const respuesta = await getCalendarioAcademicoAdmin();
      setDatos(respuesta);
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => { cargar(); }, []);

  const periodosOrdenados = useMemo(
    () => [...datos.semestres].sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio)),
    [datos.semestres]
  );

  const periodoActual = useMemo(
    () => periodosOrdenados.find((periodo) => estadoPeriodo(periodo, datos.hoy) === "actual") || null,
    [periodosOrdenados, datos.hoy]
  );

  const periodoSiguiente = useMemo(
    () => periodosOrdenados.find((periodo) => periodo.fecha_inicio > datos.hoy) || null,
    [periodosOrdenados, datos.hoy]
  );

  const periodoDias = useMemo(
    () => periodosOrdenados.find((periodo) => String(periodo.id_semestre) === String(idPeriodoDias)) || null,
    [periodosOrdenados, idPeriodoDias]
  );

  const periodoDiasEditable = Boolean(
    periodoDias &&
      (String(periodoDias.id_semestre) === String(periodoActual?.id_semestre) ||
        String(periodoDias.id_semestre) === String(periodoSiguiente?.id_semestre))
  );

  useEffect(() => {
    if (!periodosOrdenados.length) {
      setIdPeriodoDias("");
      return;
    }

    const sigueExistiendo = periodosOrdenados.some(
      (periodo) => String(periodo.id_semestre) === String(idPeriodoDias)
    );
    if (sigueExistiendo) return;

    const inicial = periodoActual || periodoSiguiente || periodosOrdenados[periodosOrdenados.length - 1];
    setIdPeriodoDias(String(inicial.id_semestre));
  }, [periodosOrdenados, periodoActual, periodoSiguiente, idPeriodoDias]);

  useEffect(() => {
    if (!periodoDias) return;
    const bloqueadas = fechasBloqueadas(datos.bloqueos, periodoDias);
    setDiasSeleccionados(new Set(bloqueadas));
    setDiasOriginales(new Set(bloqueadas));
    setEditandoDias(false);
    setAvisoDias("");
  }, [periodoDias, datos.bloqueos]);

  const limpiarMensajes = () => {
    setError("");
    setMensaje("");
  };

  const cambiarModo = async () => {
    const modo = datos.modo === "automatico" ? "personalizado" : "automatico";
    setProcesando(true);
    limpiarMensajes();

    try {
      const respuesta = await cambiarModoCalendario(modo);
      setMensaje(respuesta.mensaje);
      await cargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(false);
    }
  };

  const abrirNuevoSemestre = () => {
    const ultimo = periodosOrdenados[periodosOrdenados.length - 1] || null;
    const inicio = ultimo ? sumarDias(ultimo.fecha_fin, 1) : datos.hoy;
    const fin = sumarDias(sumarMeses(inicio, 6), -1);

    setSemestreForm({
      id_semestre: null,
      nombre_semestre: siguienteNombrePeriodo(ultimo),
      fecha_inicio: inicio,
      fecha_fin: fin,
    });
    setErrorModal("");
    setModalSemestre(true);
  };

  const abrirEditarSemestre = (periodo) => {
    setSemestreForm({
      id_semestre: periodo.id_semestre,
      nombre_semestre: nombrePeriodo(periodo),
      fecha_inicio: periodo.fecha_inicio,
      fecha_fin: periodo.fecha_fin,
    });
    setErrorModal("");
    setModalSemestre(true);
  };

  const validarSemestreForm = () => {
    if (!semestreForm.nombre_semestre.trim()) return "Escribe el nombre del periodo semestral.";
    if (!semestreForm.fecha_inicio || !semestreForm.fecha_fin) return "Selecciona las fechas inicial y final.";
    if (semestreForm.fecha_inicio > semestreForm.fecha_fin) return "La fecha inicial no puede ser posterior a la fecha final.";
    return "";
  };

  const guardarSemestreDirecto = async (datosForm) => {
    const respuesta = await guardarSemestreCalendario(datosForm.id_semestre, {
      ...datosForm,
      nombre_semestre: nombrePeriodo(datosForm),
    });
    setModalSemestre(false);
    setConfirmacion(null);
    setMensaje(respuesta.mensaje);
    await cargar();
  };

  const solicitarGuardarSemestre = async () => {
    const validacion = validarSemestreForm();
    if (validacion) {
      setErrorModal(validacion);
      return;
    }

    setProcesando(true);
    setErrorModal("");

    try {
      const vista = await previsualizarSemestreCalendario({
        ...semestreForm,
        nombre_semestre: nombrePeriodo(semestreForm),
      });

      if (vista.ajustes_automaticos?.length > 0) {
        setErrorConfirmacion("");
        setConfirmacion({ tipo: "semestre", vista, datos: semestreForm });
      } else {
        await guardarSemestreDirecto(semestreForm);
      }
    } catch (err) {
      setErrorModal(err.message);
    } finally {
      setProcesando(false);
    }
  };

  const abrirDesactivarPeriodo = (periodo) => {
    setErrorDesactivar("");
    setConfirmarDesactivar(periodo);
  };

  const desactivarPeriodo = async () => {
    if (!confirmarDesactivar) return;
    setProcesando(true);
    setErrorDesactivar("");
    limpiarMensajes();

    try {
      const respuesta = await desactivarSemestreCalendario(confirmarDesactivar.id_semestre);
      setConfirmarDesactivar(null);
      setMensaje(respuesta.mensaje);
      await cargar();
    } catch (err) {
      setErrorDesactivar(err.message);
    } finally {
      setProcesando(false);
    }
  };

  const solicitarActivarEdicionDias = () => {
    setAvisoDias(
      'Activa primero el botón «Editar días inhábiles» para marcar o desmarcar fechas.'
    );
    setError("");
    setMensaje("");
  };

  const toggleDia = (fecha) => {
    setAvisoDias("");
    setDiasSeleccionados((actuales) => {
      const siguientes = new Set(actuales);
      if (siguientes.has(fecha)) siguientes.delete(fecha);
      else siguientes.add(fecha);
      return siguientes;
    });
    limpiarMensajes();
  };

  const descartarDias = () => {
    setDiasSeleccionados(new Set(diasOriginales));
    setEditandoDias(false);
    setAvisoDias("");
    setMensaje("Cambios de días inhábiles descartados.");
    setError("");
  };

  const payloadDias = (confirmar = false) => ({
    id_semestre: periodoDias.id_semestre,
    fecha_inicio: periodoDias.fecha_inicio,
    fecha_fin: periodoDias.fecha_fin,
    fechas: [...diasSeleccionados].sort(),
    confirmar_cancelaciones: confirmar,
  });

  const guardarDiasDirecto = async (confirmar = false) => {
    const respuesta = await guardarDiasInhabilesCalendario(payloadDias(confirmar));
    setConfirmacion(null);
    setEditandoDias(false);
    setAvisoDias("");
    setMensaje(respuesta.mensaje);
    await cargar();
  };

  const solicitarGuardarDias = async () => {
    if (!periodoDias || !periodoDiasEditable) return;
    setProcesando(true);
    limpiarMensajes();

    try {
      const vista = await previsualizarDiasInhabilesCalendario(payloadDias(false));
      if (vista.total_afectadas > 0) {
        setErrorConfirmacion("");
        setConfirmacion({ tipo: "dias", vista });
      } else {
        await guardarDiasDirecto(true);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(false);
    }
  };

  const confirmarOperacion = async () => {
    if (!confirmacion) return;
    setProcesando(true);

    try {
      if (confirmacion.tipo === "dias") {
        await guardarDiasDirecto(true);
      } else {
        await guardarSemestreDirecto(confirmacion.datos);
      }
    } catch (err) {
      setErrorConfirmacion(err.message);
    } finally {
      setProcesando(false);
    }
  };

  const mesesPeriodo = useMemo(
    () => (periodoDias ? mesesEntre(periodoDias.fecha_inicio, periodoDias.fecha_fin) : []),
    [periodoDias]
  );

  const hayCambiosDias = useMemo(() => {
    const actuales = [...diasSeleccionados].sort().join("|");
    const originales = [...diasOriginales].sort().join("|");
    return actuales !== originales;
  }, [diasSeleccionados, diasOriginales]);

  return (
    <Layout>
      <main className="cal-acad">
        <header className="cal-acad__header">
          <h1>Periodos semestrales y días inhábiles</h1>
          <p>
            Define cómo se delimitan los semestres y selecciona los días en los que
            no se permitirán nuevas reservaciones.
          </p>
        </header>

        <section className="cal-acad__mode">
          <div>
            <span className="cal-acad__eyebrow">Configuración de periodos</span>
            <h2>{datos.modo === "automatico" ? "Modo automático" : "Modo personalizado"}</h2>
            <p>
              {datos.modo === "automatico"
                ? "El sistema crea dos semestres por año: enero a junio y julio a diciembre. Las fechas se calculan automáticamente y no necesitan edición."
                : "Los límites de cada semestre son definidos por los perfiles administrativos."}
            </p>
          </div>

          <label className="cal-acad__switch">
            <span>Automático</span>
            <input
              type="checkbox"
              checked={datos.modo === "personalizado"}
              onChange={cambiarModo}
              disabled={procesando}
            />
            <span className="cal-acad__switch-track"><span /></span>
            <span>Personalizado</span>
          </label>
        </section>

        {datos.modo === "automatico" ? (
          <section className="cal-acad__automatic-info">
            <h2>Funcionamiento automático</h2>
            <p>
              El primer semestre del ciclo cubre del 1 de julio al 31 de diciembre
              y se identifica con <strong>/I</strong>. El segundo cubre del 1 de enero
              al 30 de junio y se identifica con <strong>/II</strong>. Al comenzar un
              nuevo año, los nombres y las fechas se actualizan sin intervención del
              administrador.
            </p>
            <p>
              Las fechas que queden fuera de un periodo personalizado se consideran
              inhábiles y no permiten nuevas reservaciones.
            </p>
          </section>
        ) : (
          <section className="cal-acad__section">
            <div className="cal-acad__section-head">
              <div>
                <h2>Periodos semestrales</h2>
                <p>
                  Los periodos concluidos son de solo lectura. Solo pueden modificarse
                  el actual y el siguiente. Los espacios entre periodos permanecen no
                  reservables.
                </p>
              </div>
              <button
                type="button"
                className="cal-acad__btn cal-acad__btn--primary"
                onClick={abrirNuevoSemestre}
                disabled={procesando}
              >
                Agregar periodo
              </button>
            </div>

            {cargando ? (
              <p className="cal-acad__empty">Cargando periodos...</p>
            ) : (
              <div className="cal-acad__periods">
                {periodosOrdenados.map((periodo) => {
                  const estado = estadoPeriodo(periodo, datos.hoy);
                  const editable =
                    String(periodo.id_semestre) === String(periodoActual?.id_semestre) ||
                    String(periodo.id_semestre) === String(periodoSiguiente?.id_semestre);

                  return (
                    <article className="cal-acad__period" key={periodo.id_semestre}>
                      <div className="cal-acad__period-top">
                        <span className={`cal-acad__status cal-acad__status--${estado}`}>
                          {estado === "actual" ? "Actual" : estado === "futuro" ? "Futuro" : "Concluido"}
                        </span>
                        {!editable && <span className="cal-acad__readonly">Solo lectura</span>}
                      </div>
                      <h3>{nombrePeriodo(periodo)}</h3>
                      <p>{fechaTexto(periodo.fecha_inicio)} — {fechaTexto(periodo.fecha_fin)}</p>

                      {editable && (
                        <div className="cal-acad__actions">
                          <button type="button" onClick={() => abrirEditarSemestre(periodo)}>Editar</button>
                          <button
                            type="button"
                            className="cal-acad__danger-link"
                            onClick={() => abrirDesactivarPeriodo(periodo)}
                          >
                            Desactivar
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        <section className="cal-acad__section cal-acad__section--calendar">
          <div className="cal-acad__section-head cal-acad__section-head--calendar">
            <div>
              <h2>Días inhábiles</h2>
              <p>
                Los domingos permanecen bloqueados de forma permanente. Marca o
                desmarca otros días en el semestre actual o en el siguiente.
              </p>
              <p className="cal-acad__edit-hint">
                Activa el botón «Editar días inhábiles» para poder modificar las fechas.
              </p>
            </div>

            <label className="cal-acad__period-select">
              <span>Semestre</span>
              <select
                value={idPeriodoDias}
                onChange={(evento) => setIdPeriodoDias(evento.target.value)}
                disabled={procesando || periodosOrdenados.length === 0}
              >
                {periodosOrdenados.map((periodo) => (
                  <option key={periodo.id_semestre} value={periodo.id_semestre}>
                    {nombrePeriodo(periodo)}
                    {estadoPeriodo(periodo, datos.hoy) === "concluido" ? " · Solo lectura" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {periodoDias && (
            <>
              <div className="cal-acad__calendar-toolbar">
                <div className="cal-acad__calendar-legend">
                  <span><i className="cal-acad__dot cal-acad__dot--habil" />Hábil</span>
                  <span><i className="cal-acad__dot cal-acad__dot--inhabil" />Inhábil</span>
                  <span><i className="cal-acad__dot cal-acad__dot--domingo" />Domingo</span>
                </div>

                {!editandoDias ? (
                  <button
                    type="button"
                    className="cal-acad__btn cal-acad__btn--primary"
                    onClick={() => { setEditandoDias(true); setAvisoDias(""); }}
                    disabled={!periodoDiasEditable || procesando}
                  >
                    {periodoDiasEditable ? "Editar días inhábiles" : "Periodo de solo lectura"}
                  </button>
                ) : (
                  <div className="cal-acad__calendar-actions">
                    <button type="button" className="cal-acad__btn" onClick={descartarDias} disabled={procesando}>
                      Descartar cambios
                    </button>
                    <button
                      type="button"
                      className="cal-acad__btn cal-acad__btn--primary"
                      onClick={solicitarGuardarDias}
                      disabled={procesando || !hayCambiosDias}
                    >
                      Guardar cambios
                    </button>
                  </div>
                )}
              </div>

              {avisoDias && (
                <div className="cal-acad__edit-notice" role="status" aria-live="polite">
                  {avisoDias}
                </div>
              )}

              <div className="cal-acad__months">
                {mesesPeriodo.map(({ anio, mes }) => (
                  <MesCalendario
                    key={`${anio}-${mes}`}
                    anio={anio}
                    mes={mes}
                    periodo={periodoDias}
                    hoy={datos.hoy}
                    seleccionadas={diasSeleccionados}
                    editando={editandoDias}
                    editable={periodoDiasEditable}
                    onToggle={toggleDia}
                    onNeedEdit={solicitarActivarEdicionDias}
                  />
                ))}
              </div>
            </>
          )}
        </section>

        <div className="cal-acad__message-area" aria-live="polite">
          {error && <div className="cal-acad__message cal-acad__message--error">{error}</div>}
          {mensaje && <div className="cal-acad__message cal-acad__message--success">{mensaje}</div>}
        </div>

        {modalSemestre && (
          <div className="cal-acad__overlay">
            <div className="cal-acad__modal cal-acad__modal--semester" role="dialog" aria-modal="true">
              <h2>{semestreForm.id_semestre ? "Editar periodo semestral" : "Agregar periodo semestral"}</h2>

              <label>
                Nombre del periodo
                <input
                  value={semestreForm.nombre_semestre}
                  onChange={(evento) => setSemestreForm((actual) => ({ ...actual, nombre_semestre: evento.target.value }))}
                  placeholder="Ej. 2026-2027/I"
                />
              </label>

              <div className="cal-acad__form-grid">
                <SelectorFecha
                  label="Fecha inicial"
                  value={semestreForm.fecha_inicio}
                  onChange={(fecha) =>
                    setSemestreForm((actual) => ({
                      ...actual,
                      fecha_inicio: fecha,
                    }))
                  }
                  disabled={procesando}
                />
                <SelectorFecha
                  label="Fecha final"
                  value={semestreForm.fecha_fin}
                  onChange={(fecha) =>
                    setSemestreForm((actual) => ({
                      ...actual,
                      fecha_fin: fecha,
                    }))
                  }
                  align="right"
                  disabled={procesando}
                />
              </div>

              {errorModal && <p className="cal-acad__modal-error">{errorModal}</p>}

              <div className="cal-acad__modal-actions">
                <button type="button" className="cal-acad__btn" onClick={() => setModalSemestre(false)} disabled={procesando}>
                  Cancelar
                </button>
                <button type="button" className="cal-acad__btn cal-acad__btn--primary" onClick={solicitarGuardarSemestre} disabled={procesando}>
                  Revisar y guardar
                </button>
              </div>
            </div>
          </div>
        )}

        {confirmarDesactivar && (
          <div className="cal-acad__overlay">
            <div className="cal-acad__modal" role="dialog" aria-modal="true">
              <h2>Desactivar periodo semestral</h2>
              <p>
                El periodo <strong>{nombrePeriodo(confirmarDesactivar)}</strong> dejará
                de delimitar fechas reservables. Las reservaciones existentes se
                conservarán, pero las fechas que queden fuera de otro periodo no
                admitirán nuevas reservaciones.
              </p>
              {errorDesactivar && (
                <p className="cal-acad__modal-error">{errorDesactivar}</p>
              )}
              <div className="cal-acad__modal-actions">
                <button
                  type="button"
                  className="cal-acad__btn"
                  onClick={() => {
                    setConfirmarDesactivar(null);
                    setErrorDesactivar("");
                  }}
                  disabled={procesando}
                >
                  Cancelar
                </button>
                <button type="button" className="cal-acad__btn cal-acad__btn--danger" onClick={desactivarPeriodo} disabled={procesando}>Desactivar</button>
              </div>
            </div>
          </div>
        )}

        {confirmacion && (
          <div className="cal-acad__overlay cal-acad__overlay--front">
            <div className="cal-acad__modal cal-acad__modal--wide" role="dialog" aria-modal="true">
              <h2>
                {confirmacion.tipo === "dias"
                  ? "Hay reservaciones en los días seleccionados"
                  : "Se recorrerán periodos vecinos"}
              </h2>

              {confirmacion.tipo === "dias" ? (
                <p>
                  Si continúas, se cancelarán {confirmacion.vista.total_afectadas}{" "}
                  reservación(es) pendiente(s). Las personas con una cuenta vinculada
                  recibirán una notificación en su siguiente acceso.
                </p>
              ) : (
                <p>
                  Para evitar traslapes, el sistema ajustará automáticamente los
                  límites de los periodos indicados. Las reservaciones existentes
                  permanecerán activas.
                </p>
              )}

              {confirmacion.vista.ajustes_automaticos?.length > 0 && (
                <div className="cal-acad__adjustments">
                  <strong>Ajustes que se realizarán:</strong>
                  {confirmacion.vista.ajustes_automaticos.map((ajuste) => (
                    <p key={`${ajuste.id_semestre}-${ajuste.campo}`}>
                      {nombrePeriodo({ nombre_semestre: ajuste.nombre_semestre })}: {fechaTexto(ajuste.valor_anterior)} → {fechaTexto(ajuste.valor_nuevo)}
                    </p>
                  ))}
                </div>
              )}

              <ListaAfectadas reservaciones={confirmacion.vista.reservaciones_afectadas} />

              {errorConfirmacion && (
                <p className="cal-acad__modal-error">{errorConfirmacion}</p>
              )}

              <div className="cal-acad__modal-actions">
                <button
                  type="button"
                  className="cal-acad__btn"
                  onClick={() => {
                    setConfirmacion(null);
                    setErrorConfirmacion("");
                  }}
                  disabled={procesando}
                >
                  Cancelar
                </button>
                <button type="button" className={`cal-acad__btn ${confirmacion.tipo === "dias" ? "cal-acad__btn--danger" : "cal-acad__btn--primary"}`} onClick={confirmarOperacion} disabled={procesando}>
                  {confirmacion.tipo === "dias" ? "Inhabilitar y cancelar reservaciones" : "Continuar con los ajustes"}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </Layout>
  );
};

export default CalendarioAcademico;

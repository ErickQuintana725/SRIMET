import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Layout from "../components/layout/Layout";
import {
  getHorarioFijoEspacioAdmin,
  guardarHorarioFijoEspacioAdmin,
} from "../services/api";
import "./EditarHorarioFijo.css";

const keyBloque = (dia, hora) => `${dia}-${hora}`;

const nombreSemestre = (semestre) =>
  String(semestre?.nombre_semestre || semestre?.etiqueta || "Semestre —")
    .replace(/^Semestre\s+/i, "")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s*\/\s*/g, "/")
    .trim();

const EditarHorarioFijo = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [espacio, setEspacio] = useState(null);
  const [semestres, setSemestres] = useState([]);
  const [idSemestre, setIdSemestre] = useState("");
  const [semestre, setSemestre] = useState(null);
  const [dias, setDias] = useState([]);
  const [horas, setHoras] = useState([]);
  const [bloqueados, setBloqueados] = useState({});
  const [bloqueadosOriginales, setBloqueadosOriginales] = useState({});

  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");

  const hayCambios = useMemo(
    () => JSON.stringify(bloqueados) !== JSON.stringify(bloqueadosOriginales),
    [bloqueados, bloqueadosOriginales]
  );

  const editable = Boolean(semestre?.editable);

  const cargarHorario = async (semestreSolicitado = "") => {
    setCargando(true);
    setError("");
    setMensaje("");

    try {
      const data = await getHorarioFijoEspacioAdmin(id, semestreSolicitado);
      const mapa = {};

      data.bloqueados.forEach((bloque) => {
        mapa[keyBloque(bloque.dia, bloque.hora)] = true;
      });

      setEspacio(data.espacio);
      setSemestres(data.semestres || []);
      setSemestre(data.semestre);
      setIdSemestre(String(data.semestre.id_semestre));
      setDias(data.dias);
      setHoras(data.horas);
      setBloqueados(mapa);
      setBloqueadosOriginales(mapa);
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargarHorario();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const cambiarSemestre = (evento) => {
    const nuevoId = evento.target.value;

    if (hayCambios) {
      setError(
        "Descarta o guarda los cambios antes de consultar otro semestre."
      );
      return;
    }

    setIdSemestre(nuevoId);
    cargarHorario(nuevoId);
  };

  const toggleBloque = (dia, hora) => {
    if (!editable) return;

    const key = keyBloque(dia, hora);
    setBloqueados((actuales) => {
      const siguientes = { ...actuales };
      if (siguientes[key]) delete siguientes[key];
      else siguientes[key] = true;
      return siguientes;
    });
    setMensaje("");
    setError("");
  };

  const descartarCambios = () => {
    setBloqueados({ ...bloqueadosOriginales });
    setMensaje("Cambios descartados.");
    setError("");
  };

  const guardarCambios = async () => {
    if (!editable) return;

    const listaBloqueados = Object.keys(bloqueados).map((key) => {
      const partes = key.split("-");
      const hora = Number(partes.pop());
      return { dia: partes.join("-"), hora };
    });

    setGuardando(true);
    setError("");
    setMensaje("");

    try {
      const respuesta = await guardarHorarioFijoEspacioAdmin(
        id,
        idSemestre,
        listaBloqueados
      );
      setBloqueadosOriginales({ ...bloqueados });
      setMensaje(respuesta.mensaje || "Horarios fijos guardados correctamente.");
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Layout>
      <main className="ehf">
        <section className="ehf__header">
          <h1 className="ehf__title">
            {espacio
              ? `Horarios fijos de ${espacio.nombre_espacio}`
              : "Espacios y horarios fijos"}
          </h1>

          <label className="ehf__semester-field">
            <span>Semestre</span>
            <select
              value={idSemestre}
              onChange={cambiarSemestre}
              disabled={cargando || guardando}
            >
              {semestres.map((periodo) => (
                <option key={periodo.id_semestre} value={periodo.id_semestre}>
                  {`Semestre ${nombreSemestre(periodo)}${
                    periodo.estado === "concluido" ? " · Solo lectura" : ""
                  }`}
                </option>
              ))}
            </select>
          </label>

          <p className="ehf__help">
            {editable
              ? "Selecciona las horas que deben permanecer bloqueadas durante el semestre. Los cambios se aplican únicamente al periodo elegido y se guardan hasta presionar “Guardar cambios”."
              : "Este semestre ya concluyó. Puedes consultar sus horarios fijos, pero no modificarlos."}
          </p>
        </section>

        {cargando && <p className="ehf__notice">Cargando horario...</p>}

        {!cargando && (
          <>
            <section className="ehf__legend">
              <span className="ehf__legend-item ehf__legend-item--libre">Libre</span>
              <span className="ehf__legend-item ehf__legend-item--bloqueado">Bloqueado</span>
              {!editable && (
                <span className="ehf__legend-item ehf__legend-item--lectura">
                  Solo lectura
                </span>
              )}
            </section>

            <section className="ehf__table-card">
              <div className="ehf__table-scroll">
                <table className="ehf__table">
                  <thead>
                    <tr>
                      <th>Hora</th>
                      {dias.map((dia) => <th key={dia}>{dia}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {horas.map((hora) => (
                      <tr key={hora}>
                        <th>{String(hora).padStart(2, "0")}:00 hrs</th>
                        {dias.map((dia) => {
                          const bloqueado = Boolean(
                            bloqueados[keyBloque(dia, hora)]
                          );

                          return (
                            <td key={`${dia}-${hora}`}>
                              <button
                                type="button"
                                className={`ehf__cell ${
                                  bloqueado
                                    ? "ehf__cell--bloqueado"
                                    : "ehf__cell--libre"
                                } ${!editable ? "ehf__cell--readonly" : ""}`}
                                onClick={() => toggleBloque(dia, hora)}
                                disabled={!editable}
                              >
                                {bloqueado ? "Bloqueado" : "Libre"}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="ehf__actions">
              <button
                type="button"
                className="ehf__btn ehf__btn--secondary"
                onClick={() => navigate("/admin/gestionar-espacios")}
                disabled={guardando}
              >
                Volver
              </button>
              <button
                type="button"
                className="ehf__btn ehf__btn--ghost"
                onClick={descartarCambios}
                disabled={guardando || !hayCambios || !editable}
              >
                Descartar cambios
              </button>
              <button
                type="button"
                className="ehf__btn ehf__btn--primary"
                onClick={guardarCambios}
                disabled={guardando || !hayCambios || !editable}
              >
                {guardando ? "Guardando..." : "Guardar cambios"}
              </button>
            </section>

            <div className="ehf__message-area" aria-live="polite">
              {error && <p className="ehf__message ehf__message--error">{error}</p>}
              {mensaje && <p className="ehf__message ehf__message--success">{mensaje}</p>}
            </div>
          </>
        )}
      </main>
    </Layout>
  );
};

export default EditarHorarioFijo;

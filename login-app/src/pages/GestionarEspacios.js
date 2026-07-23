import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Layout from "../components/layout/Layout";
import {
  getEspaciosAdmin,
  crearEspacioAdmin,
  cambiarNombreEspacioAdmin,
  desactivarEspacioAdmin,
} from "../services/api";
import "./GestionarEspacios.css";

const ordenarEspacios = (lista) =>
  [...lista].sort((a, b) =>
    a.nombre_espacio.localeCompare(b.nombre_espacio, "es", {
      sensitivity: "base",
    })
  );

const GestionarEspacios = () => {
  const navigate = useNavigate();
  const inputRef = useRef(null);

  const [espacios, setEspacios] = useState([]);
  const [seleccionadoId, setSeleccionadoId] = useState(null);
  const [editandoId, setEditandoId] = useState(null);
  const [nombreEditado, setNombreEditado] = useState("");
  const [agregando, setAgregando] = useState(false);
  const [nombreNuevo, setNombreNuevo] = useState("");

  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [modalEliminar, setModalEliminar] = useState(false);

  const seleccionado = useMemo(
    () =>
      espacios.find(
        (espacio) => Number(espacio.id_espacio) === Number(seleccionadoId)
      ) || null,
    [espacios, seleccionadoId]
  );

  useEffect(() => {
    const cargarEspacios = async () => {
      setCargando(true);
      setError("");

      try {
        const data = await getEspaciosAdmin();
        setEspacios(ordenarEspacios(data));
        setSeleccionadoId(null);
      } catch (err) {
        setError(err.message);
      } finally {
        setCargando(false);
      }
    };

    cargarEspacios();
  }, []);

  useEffect(() => {
    if ((editandoId || agregando) && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editandoId, agregando]);

  const limpiarMensajes = () => {
    setMensaje("");
    setError("");
  };

  const seleccionarEspacio = (espacio) => {
    if (editandoId || agregando) return;

    setSeleccionadoId((actual) =>
      Number(actual) === Number(espacio.id_espacio) ? null : espacio.id_espacio
    );
    limpiarMensajes();
  };

  const iniciarCambioNombre = () => {
    if (!seleccionado) return;
    setEditandoId(seleccionado.id_espacio);
    setNombreEditado(seleccionado.nombre_espacio);
    limpiarMensajes();
  };

  const cancelarCambioNombre = () => {
    setEditandoId(null);
    setNombreEditado("");
    setError("");
  };

  const guardarCambioNombre = async () => {
    if (!editandoId) return;

    const nombre = nombreEditado.trim();
    if (!nombre) {
      setError("El nombre del espacio no puede estar vacío.");
      return;
    }

    setGuardando(true);
    limpiarMensajes();

    try {
      const actualizado = await cambiarNombreEspacioAdmin(editandoId, nombre);
      setEspacios((actuales) =>
        ordenarEspacios(
          actuales.map((espacio) =>
            espacio.id_espacio === actualizado.id_espacio ? actualizado : espacio
          )
        )
      );
      setSeleccionadoId(actualizado.id_espacio);
      setEditandoId(null);
      setNombreEditado("");
      setMensaje("Nombre actualizado correctamente.");
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const iniciarAgregar = () => {
    setAgregando(true);
    setNombreNuevo("");
    setSeleccionadoId(null);
    setEditandoId(null);
    limpiarMensajes();
  };

  const cancelarAgregar = () => {
    setAgregando(false);
    setNombreNuevo("");
    setError("");
  };

  const guardarNuevoEspacio = async () => {
    const nombre = nombreNuevo.trim();
    if (!nombre) {
      setError("Escribe el nombre del nuevo espacio.");
      return;
    }

    setGuardando(true);
    limpiarMensajes();

    try {
      const nuevo = await crearEspacioAdmin(nombre);
      setEspacios((actuales) => ordenarEspacios([...actuales, nuevo]));
      setSeleccionadoId(nuevo.id_espacio);
      setAgregando(false);
      setNombreNuevo("");
      setMensaje("Espacio agregado correctamente.");
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const manejarTecla = (evento, guardar, cancelar) => {
    if (evento.key === "Enter") guardar();
    if (evento.key === "Escape") cancelar();
  };

  const confirmarEliminar = async () => {
    if (!seleccionado) return;

    setGuardando(true);
    setError("");

    try {
      await desactivarEspacioAdmin(seleccionado.id_espacio);
      setEspacios((actuales) =>
        actuales.filter(
          (espacio) => espacio.id_espacio !== seleccionado.id_espacio
        )
      );
      setSeleccionadoId(null);
      setModalEliminar(false);
      setMensaje("Espacio eliminado correctamente.");
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Layout>
      <main className="ge">
        <section className="ge__header">
          <h1 className="ge__title">Espacios y horarios fijos</h1>
          <p className="ge__subtitle">
            Agrega, cambia el nombre o elimina espacios. También puedes consultar y
            configurar sus horarios fijos por semestre.
          </p>
        </section>

        <section className="ge__card">
          <h2 className="ge__question">¿Cuál espacio quieres modificar?</h2>

          {cargando && <p className="ge__notice">Cargando espacios...</p>}

          {!cargando && espacios.length === 0 && !agregando && (
            <p className="ge__notice">No hay espacios activos. Agrega uno para comenzar.</p>
          )}

          {!cargando && (
            <div className="ge__list">
              {espacios.map((espacio) => {
                const activo = Number(seleccionadoId) === Number(espacio.id_espacio);
                const editando = Number(editandoId) === Number(espacio.id_espacio);

                return (
                  <div key={espacio.id_espacio} className="ge__row">
                    {editando ? (
                      <div className="ge__edit-box">
                        <input
                          ref={inputRef}
                          className="ge__input-name"
                          value={nombreEditado}
                          onChange={(evento) => setNombreEditado(evento.target.value)}
                          onKeyDown={(evento) =>
                            manejarTecla(
                              evento,
                              guardarCambioNombre,
                              cancelarCambioNombre
                            )
                          }
                          disabled={guardando}
                          aria-label="Nuevo nombre del espacio"
                        />
                        <div className="ge__confirm-actions">
                          <button
                            type="button"
                            className="ge__mini-btn ge__mini-btn--accept"
                            onClick={guardarCambioNombre}
                            disabled={guardando}
                          >
                            Aceptar
                          </button>
                          <button
                            type="button"
                            className="ge__mini-btn"
                            onClick={cancelarCambioNombre}
                            disabled={guardando}
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={`ge__space ${activo ? "ge__space--active" : ""}`}
                        onClick={() => seleccionarEspacio(espacio)}
                        aria-expanded={activo}
                      >
                        {espacio.nombre_espacio}
                      </button>
                    )}

                    {activo && !editando && (
                      <div className="ge__actions">
                        <button
                          type="button"
                          className="ge__btn ge__btn--primary"
                          onClick={() =>
                            navigate(
                              `/admin/gestionar-espacios/${espacio.id_espacio}/horario`
                            )
                          }
                        >
                          Editar horarios fijos
                        </button>
                        <button
                          type="button"
                          className="ge__btn ge__btn--blue-light"
                          onClick={iniciarCambioNombre}
                        >
                          Cambiar nombre
                        </button>
                        <button
                          type="button"
                          className="ge__btn ge__btn--danger"
                          onClick={() => setModalEliminar(true)}
                        >
                          Eliminar
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {agregando && (
                <div className="ge__row ge__row--new">
                  <div className="ge__edit-box">
                    <input
                      ref={inputRef}
                      className="ge__input-name"
                      value={nombreNuevo}
                      onChange={(evento) => setNombreNuevo(evento.target.value)}
                      onKeyDown={(evento) =>
                        manejarTecla(evento, guardarNuevoEspacio, cancelarAgregar)
                      }
                      placeholder="Nombre del nuevo espacio"
                      disabled={guardando}
                    />
                    <div className="ge__confirm-actions">
                      <button
                        type="button"
                        className="ge__mini-btn ge__mini-btn--accept"
                        onClick={guardarNuevoEspacio}
                        disabled={guardando}
                      >
                        Aceptar
                      </button>
                      <button
                        type="button"
                        className="ge__mini-btn"
                        onClick={cancelarAgregar}
                        disabled={guardando}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {!agregando && (
            <button
              type="button"
              className="ge__add"
              onClick={iniciarAgregar}
              disabled={guardando || Boolean(editandoId)}
            >
              Agregar espacio +
            </button>
          )}

          <div className="ge__message-area" aria-live="polite">
            {error && <p className="ge__message ge__message--error">{error}</p>}
            {mensaje && <p className="ge__message ge__message--success">{mensaje}</p>}
          </div>
        </section>

        {modalEliminar && seleccionado && (
          <div className="ge__modal-overlay">
            <div className="ge__modal" role="dialog" aria-modal="true">
              <h3 className="ge__modal-title">Eliminar espacio</h3>
              <p className="ge__modal-text">
                ¿Estás seguro de que deseas eliminar el espacio{" "}
                <strong>{seleccionado.nombre_espacio}</strong>?
              </p>
              <p className="ge__modal-warning">
                El espacio dejará de estar disponible para nuevas reservaciones. Su
                historial, folios y registros administrativos se conservarán.
              </p>
              <div className="ge__modal-actions">
                <button
                  type="button"
                  className="ge__btn ge__btn--danger"
                  onClick={confirmarEliminar}
                  disabled={guardando}
                >
                  {guardando ? "Eliminando..." : "Confirmar eliminación"}
                </button>
                <button
                  type="button"
                  className="ge__btn ge__btn--secondary"
                  onClick={() => setModalEliminar(false)}
                  disabled={guardando}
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

export default GestionarEspacios;

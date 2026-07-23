import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import Layout from "../components/layout/Layout";
import { useAuth } from "../context/AuthContext";

import {
  getAdministradores,
  agregarAdministrador,
  eliminarAdministrador,
} from "../services/api";

import "./Administradores.css";

const AvatarPersona = () => (
  <svg
    className="admins__avatar-icon"
    viewBox="0 0 120 120"
    aria-hidden="true"
  >
    <circle
      cx="60"
      cy="60"
      r="56"
      className="admins__avatar-bg"
    />

    <circle
      cx="60"
      cy="42"
      r="19"
      className="admins__avatar-shape"
    />

    <path
      className="admins__avatar-shape"
      d="M25 93V81c0-20 16-31 35-31s35 11 35 31v12H25Zm12-11h46v-2c0-11-10-18-23-18s-23 7-23 18v2Z"
    />
  </svg>
);

const nombreVisible = (admin) =>
  admin?.nombre?.trim() ||
  "Pendiente de primer acceso";

const Administradores = () => {
  const { user, logout } = useAuth();
  const inputRef = useRef(null);

  const [
    administradores,
    setAdministradores,
  ] = useState([]);

  const [cargando, setCargando] =
    useState(true);

  const [procesando, setProcesando] =
    useState(false);

  const [error, setError] =
    useState("");

  const [errorModal, setErrorModal] =
    useState("");

  const [mensaje, setMensaje] =
    useState("");

  const [
    modalAgregar,
    setModalAgregar,
  ] = useState(false);

  const [claveNueva, setClaveNueva] =
    useState("");

  const [
    modalEliminar,
    setModalEliminar,
  ] = useState(null);

  const claveActual = useMemo(
    () =>
      String(
        user?.Usuario ||
        user?.Clave ||
        ""
      ).trim(),
    [user]
  );

  const cargarAdministradores =
    async () => {
      setCargando(true);
      setError("");

      try {
        const data =
          await getAdministradores();

        setAdministradores(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setCargando(false);
      }
    };

  useEffect(() => {
    cargarAdministradores();
  }, []);

  useEffect(() => {
    if (
      modalAgregar &&
      inputRef.current
    ) {
      inputRef.current.focus();
    }
  }, [modalAgregar]);

  const abrirAgregar = () => {
    setClaveNueva("");
    setError("");
    setErrorModal("");
    setMensaje("");
    setModalAgregar(true);
  };

  const guardarAdministrador =
    async () => {
      const clave =
        claveNueva.trim();

      if (
        !/^[A-Za-z0-9]{1,20}$/.test(
          clave
        )
      ) {
        setErrorModal(
          "Ingresa una clave válida de hasta 20 caracteres."
        );

        return;
      }

      setProcesando(true);
      setErrorModal("");

      try {
        const resultado =
          await agregarAdministrador(
            clave
          );

        setAdministradores(
          (actuales) => {
            const sinDuplicado =
              actuales.filter(
                (admin) =>
                  admin.clave_unica !==
                  resultado
                    .administrador
                    .clave_unica
              );

            return [
              ...sinDuplicado,
              resultado.administrador,
            ].sort((a, b) => {
              if (
                a.clave_unica ===
                claveActual
              ) {
                return -1;
              }

              if (
                b.clave_unica ===
                claveActual
              ) {
                return 1;
              }

              return nombreVisible(
                a
              ).localeCompare(
                nombreVisible(b),
                "es"
              );
            });
          }
        );

        setModalAgregar(false);
        setClaveNueva("");

        setMensaje(
          `${resultado.mensaje}. El nombre aparecerá cuando esa cuenta inicie sesión por primera vez.`
        );
      } catch (err) {
        setErrorModal(err.message);
      } finally {
        setProcesando(false);
      }
    };

  const solicitarEliminar = (
    admin
  ) => {
    setError("");
    setMensaje("");

    if (
      administradores.length <= 1
    ) {
      setModalEliminar({
        tipo: "ultimo",
        admin,
      });

      return;
    }

    if (
      admin.clave_unica ===
      claveActual
    ) {
      setModalEliminar({
        tipo: "propio",
        admin,
      });

      return;
    }

    setModalEliminar({
      tipo: "otro",
      admin,
    });
  };

  const confirmarEliminar =
    async () => {
      if (
        !modalEliminar?.admin ||
        modalEliminar.tipo ===
          "ultimo"
      ) {
        return;
      }

      setProcesando(true);
      setError("");

      try {
        const resultado =
          await eliminarAdministrador(
            modalEliminar.admin
              .clave_unica
          );

        if (
          resultado.auto_eliminacion
        ) {
          setModalEliminar(null);
          logout();
          return;
        }

        setAdministradores(
          (actuales) =>
            actuales.filter(
              (admin) =>
                admin.clave_unica !==
                modalEliminar.admin
                  .clave_unica
            )
        );

        setModalEliminar(null);

        setMensaje(
          "Administrador eliminado correctamente."
        );
      } catch (err) {
        if (
          err.codigo === "LAST_ADMIN"
        ) {
          setModalEliminar({
            tipo: "ultimo",
            admin:
              modalEliminar.admin,
          });
        } else {
          setError(err.message);
          setModalEliminar(null);
        }
      } finally {
        setProcesando(false);
      }
    };

  const textoModalEliminar = () => {
    if (!modalEliminar) {
      return null;
    }

    const admin =
      modalEliminar.admin;

    const nombre =
      nombreVisible(admin);

    if (
      modalEliminar.tipo ===
      "ultimo"
    ) {
      return {
        titulo:
          "No es posible eliminar este administrador",

        contenido:
          "El sistema necesita conservar al menos una cuenta administrativa activa. Agrega otro administrador antes de eliminar esta cuenta.",
      };
    }

    if (
      modalEliminar.tipo ===
      "propio"
    ) {
      return {
        titulo:
          "Eliminar tus propios permisos",

        contenido:
          "Estás a punto de eliminar tus propios permisos de administrador. Al confirmar, se cerrará tu sesión y no podrás volver a acceder a las funciones administrativas, salvo que otro administrador vuelva a agregarte.",
      };
    }

    return {
      titulo:
        "Eliminar administrador",

      contenido:
        `Estás a punto de retirar los permisos de administrador de ${nombre}, clave ${admin.clave_unica}. Si esta persona está usando el sistema, perderá el acceso administrativo cuando realice su siguiente acción y continuará como usuario común.`,
    };
  };

  const contenidoModal =
    textoModalEliminar();

  return (
    <Layout>
      <main className="admins">
        <section className="admins__header">
          <h1 className="admins__title">
            Perfiles administrativos
          </h1>

          <p className="admins__subtitle">
            Agrega o retira permisos
            administrativos. Las contraseñas
            no se almacenan en SRIMET; el
            acceso continúa validándose
            mediante el autenticador
            institucional.
          </p>
        </section>

        <div className="admins__toolbar">
          <div>
            <strong>
              {administradores.length}
            </strong>{" "}

            administrador
            {administradores.length === 1
              ? ""
              : "es"}{" "}
            activo
            {administradores.length === 1
              ? ""
              : "s"}
          </div>

          <button
            type="button"
            className="admins__add-btn"
            onClick={abrirAgregar}
          >
            Agregar administrador
          </button>
        </div>

        {error && (
          <p className="admins__message admins__message--error">
            {error}
          </p>
        )}

        {mensaje && (
          <p className="admins__message admins__message--success">
            {mensaje}
          </p>
        )}

        {cargando && (
          <p className="admins__empty">
            Cargando administradores...
          </p>
        )}

        {!cargando &&
          administradores.length ===
            0 && (
            <p className="admins__empty">
              No hay administradores
              activos. Revisa la
              configuración de la base
              de datos.
            </p>
          )}

        {!cargando &&
          administradores.length > 0 && (
            <section className="admins__grid">
              {administradores.map(
                (admin) => {
                  const esActual =
                    admin.clave_unica ===
                    claveActual;

                  return (
                    <article
                      className="admins__card"
                      key={
                        admin.clave_unica
                      }
                    >
                      {esActual && (
                        <span className="admins__you">
                          Tú
                        </span>
                      )}

                      <div className="admins__avatar">
                        <AvatarPersona />
                      </div>

                      <h2
                        className={`admins__name ${
                          admin.nombre_pendiente
                            ? "admins__name--pending"
                            : ""
                        }`}
                      >
                        {nombreVisible(
                          admin
                        )}
                      </h2>

                      <p className="admins__key">
                        <span>Clave</span>

                        <strong>
                          {
                            admin.clave_unica
                          }
                        </strong>
                      </p>

                      <button
                        type="button"
                        className="admins__delete-btn"
                        onClick={() =>
                          solicitarEliminar(
                            admin
                          )
                        }
                      >
                        Eliminar administrador
                      </button>
                    </article>
                  );
                }
              )}
            </section>
          )}

        {modalAgregar && (
          <div className="admins__modal-overlay">
            <div className="admins__modal">
              <h2 className="admins__modal-title">
                Agregar administrador
              </h2>

              <p className="admins__modal-text">
                Ingresa la clave
                institucional de la cuenta.
                El nombre se completará
                automáticamente cuando esa
                persona inicie sesión por
                primera vez.
              </p>

              <label className="admins__field">
                <span>
                  Clave institucional
                </span>

                <input
                  ref={inputRef}
                  type="text"
                  value={claveNueva}
                  onChange={(e) =>
                    setClaveNueva(
                      e.target.value.trimStart()
                    )
                  }
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter"
                    ) {
                      guardarAdministrador();
                    }

                    if (
                      e.key === "Escape"
                    ) {
                      setModalAgregar(
                        false
                      );
                    }
                  }}
                  maxLength={20}
                  placeholder="Ej. 35637"
                  disabled={procesando}
                />
              </label>

              {errorModal && (
                <p className="admins__modal-error">
                  {errorModal}
                </p>
              )}

              <div className="admins__modal-actions">
                <button
                  type="button"
                  className="admins__btn admins__btn--secondary"
                  onClick={() =>
                    setModalAgregar(false)
                  }
                  disabled={procesando}
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  className="admins__btn admins__btn--primary"
                  onClick={
                    guardarAdministrador
                  }
                  disabled={procesando}
                >
                  {procesando
                    ? "Agregando..."
                    : "Agregar"}
                </button>
              </div>
            </div>
          </div>
        )}

        {modalEliminar &&
          contenidoModal && (
            <div className="admins__modal-overlay">
              <div className="admins__modal">
                <h2 className="admins__modal-title">
                  {
                    contenidoModal.titulo
                  }
                </h2>

                <p className="admins__modal-text">
                  {
                    contenidoModal.contenido
                  }
                </p>

                {modalEliminar.tipo ===
                "ultimo" ? (
                  <div className="admins__modal-actions admins__modal-actions--center">
                    <button
                      type="button"
                      className="admins__btn admins__btn--primary"
                      onClick={() =>
                        setModalEliminar(
                          null
                        )
                      }
                    >
                      Entendido
                    </button>
                  </div>
                ) : (
                  <div className="admins__modal-actions">
                    <button
                      type="button"
                      className="admins__btn admins__btn--secondary"
                      onClick={() =>
                        setModalEliminar(
                          null
                        )
                      }
                      disabled={
                        procesando
                      }
                    >
                      Cancelar
                    </button>

                    <button
                      type="button"
                      className="admins__btn admins__btn--danger"
                      onClick={
                        confirmarEliminar
                      }
                      disabled={
                        procesando
                      }
                    >
                      {procesando
                        ? "Eliminando..."
                        : modalEliminar.tipo ===
                            "propio"
                          ? "Eliminar mis permisos"
                          : "Eliminar administrador"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
      </main>
    </Layout>
  );
};

export default Administradores;
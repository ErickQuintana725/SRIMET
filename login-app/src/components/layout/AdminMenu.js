import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  useLocation,
  useNavigate,
} from "react-router-dom";

import { useAuth } from "../../context/AuthContext";
import "./AdminMenu.css";

const DURACION_CIERRE = 240;

const IconoMenu = ({ tipo }) => {
  const props = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };

  if (tipo === "reservaciones") {
    return (
      <svg {...props}>
        <rect
          x="3"
          y="5"
          width="18"
          height="16"
          rx="2"
        />

        <path d="M7 3v4M17 3v4M3 10h18" />
        <path d="m8.5 15 2 2 4.5-4.5" />
      </svg>
    );
  }

  if (tipo === "agenda") {
    return (
      <svg {...props}>
        <rect
          x="3"
          y="4"
          width="18"
          height="17"
          rx="2"
        />

        <path d="M8 2v4M16 2v4M3 9h18" />
        <path d="M7 13h3M14 13h3M7 17h3M14 17h3" />
      </svg>
    );
  }

  if (tipo === "historial") {
    return (
      <svg {...props}>
        <path d="M3 12a9 9 0 1 0 3-6.7" />
        <path d="M3 4v5h5M12 7v5l3 2" />
      </svg>
    );
  }

  if (tipo === "espacios") {
    return (
      <svg {...props}>
        <path d="M4 21V7l8-4 8 4v14" />
        <path d="M9 21v-6h6v6M8 9h1M15 9h1M8 12h1M15 12h1" />
      </svg>
    );
  }

  if (tipo === "calendario") {
    return (
      <svg {...props}>
        <rect
          x="3"
          y="4"
          width="15"
          height="16"
          rx="2"
        />

        <path d="M7 2v4M14 2v4M3 9h15" />
        <path d="M19 14v6M16 17h6" />
      </svg>
    );
  }

  if (tipo === "salir") {
    return (
      <svg {...props}>
        <path d="M10 17l5-5-5-5" />
        <path d="M15 12H3" />
        <path d="M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
      </svg>
    );
  }

  return (
    <svg {...props}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M19 8v6M16 11h6" />
    </svg>
  );
};

const opciones = [
  {
    ruta: "/admin",
    etiqueta: "Reservaciones y cancelaciones",
    icono: "reservaciones",

    activa: (rutaActual) =>
      rutaActual === "/admin" ||
      rutaActual === "/home" ||
      rutaActual === "/reservar" ||
      rutaActual.startsWith("/reservar/") ||
      rutaActual === "/reservacion-confirmada" ||
      rutaActual === "/cancelar",
  },

  {
    ruta: "/admin/agenda-semana",
    etiqueta: "Agenda por semana",
    icono: "agenda",

    activa: (rutaActual) =>
      rutaActual.startsWith(
        "/admin/agenda-semana"
      ),
  },

  {
    ruta: "/admin/historial-reservaciones",
    etiqueta: "Historial de reservaciones",
    icono: "historial",

    activa: (rutaActual) =>
      rutaActual.startsWith(
        "/admin/historial-reservaciones"
      ),
  },

  {
    ruta: "/admin/gestionar-espacios",
    etiqueta: "Espacios y horarios fijos",
    icono: "espacios",

    activa: (rutaActual) =>
      rutaActual.startsWith(
        "/admin/gestionar-espacios"
      ),
  },

  {
    ruta: "/admin/calendario-academico",
    etiqueta: "Periodos semestrales y días inhábiles",
    icono: "calendario",

    activa: (rutaActual) =>
      rutaActual.startsWith(
        "/admin/calendario-academico"
      ),
  },

  {
    ruta: "/admin/administradores",
    etiqueta: "Perfiles administrativos",
    icono: "administradores",

    activa: (rutaActual) =>
      rutaActual.startsWith(
        "/admin/administradores"
      ),
  },
];

const obtenerNombreSeccion = (rutaActual) => {
  const opcionActual = opciones.find((opcion) => opcion.activa(rutaActual));

  return opcionActual?.etiqueta || "Administración del sistema";
};

const AdminMenu = () => {
  const [visible, setVisible] =
    useState(false);

  const [cerrando, setCerrando] =
    useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const { logout } = useAuth();

  const temporizadorRef =
    useRef(null);

  const nombreSeccion =
    obtenerNombreSeccion(
      location.pathname
    );

  const abrirMenu = () => {
    if (temporizadorRef.current) {
      window.clearTimeout(
        temporizadorRef.current
      );
    }

    setCerrando(false);
    setVisible(true);
  };

  const cerrarMenu = useCallback(
    (despuesDeCerrar) => {
      if (!visible || cerrando) {
        return;
      }

      setCerrando(true);

      temporizadorRef.current =
        window.setTimeout(() => {
          setVisible(false);
          setCerrando(false);

          despuesDeCerrar?.();
        }, DURACION_CIERRE);
    },
    [visible, cerrando]
  );

  const navegarA = (ruta) => {
    if (
      location.pathname === ruta
    ) {
      cerrarMenu();
      return;
    }

    cerrarMenu(() => {
      navigate(ruta);
    });
  };

  const cerrarSesion = () => {
    cerrarMenu(() => {
      logout();
    });
  };

  useEffect(() => {
    if (!visible) {
      return undefined;
    }

    const manejarTecla = (
      evento
    ) => {
      if (evento.key === "Escape") {
        cerrarMenu();
      }
    };

    const overflowAnterior =
      document.body.style.overflow;

    document.body.style.overflow =
      "hidden";

    window.addEventListener(
      "keydown",
      manejarTecla
    );

    return () => {
      document.body.style.overflow =
        overflowAnterior;

      window.removeEventListener(
        "keydown",
        manejarTecla
      );
    };
  }, [visible, cerrarMenu]);

  useEffect(() => {
    return () => {
      if (
        temporizadorRef.current
      ) {
        window.clearTimeout(
          temporizadorRef.current
        );
      }
    };
  }, []);

  return (
    <>
      <div className="admin-bar">
        <button
          type="button"
          className="admin-bar__button"
          onClick={abrirMenu}
          aria-label="Abrir menú de administración"
          aria-expanded={visible}
          aria-controls="admin-navigation"
        >
          <span aria-hidden="true">
            ☰
          </span>
        </button>

        <span
          className="admin-bar__section"
          title={nombreSeccion}
        >
          {nombreSeccion}
        </span>
      </div>

      {visible && (
        <div
          className={`admin-menu__overlay ${
            cerrando
              ? "admin-menu__overlay--closing"
              : ""
          }`}
          onClick={() =>
            cerrarMenu()
          }
        >
          <aside
            id="admin-navigation"
            className={`admin-menu ${
              cerrando
                ? "admin-menu--closing"
                : ""
            }`}
            onClick={(evento) =>
              evento.stopPropagation()
            }
            aria-label="Navegación administrativa"
          >
            <div className="admin-menu__header">
              <span className="admin-menu__title">
                Administración del sistema
              </span>

              <button
                type="button"
                className="admin-menu__close"
                onClick={() =>
                  cerrarMenu()
                }
                aria-label="Cerrar menú"
              >
                ×
              </button>
            </div>

            <nav className="admin-menu__nav">
              {opciones.map(
                (opcion) => {
                  const activa =
                    opcion.activa(
                      location.pathname
                    );

                  return (
                    <button
                      key={
                        opcion.ruta
                      }
                      type="button"
                      className={`admin-menu__item ${
                        activa
                          ? "admin-menu__item--active"
                          : ""
                      }`}
                      onClick={() =>
                        navegarA(
                          opcion.ruta
                        )
                      }
                      aria-current={
                        activa
                          ? "page"
                          : undefined
                      }
                    >
                      <span className="admin-menu__icon">
                        <IconoMenu
                          tipo={
                            opcion.icono
                          }
                        />
                      </span>

                      <span className="admin-menu__label">
                        {
                          opcion.etiqueta
                        }
                      </span>
                    </button>
                  );
                }
              )}
            </nav>
            <div className="admin-menu__footer">
              <button
                type="button"
                className="admin-menu__item admin-menu__logout"
                onClick={cerrarSesion}
              >
                <span className="admin-menu__icon">
                  <IconoMenu tipo="salir" />
                </span>

                <span className="admin-menu__label">
                  Cerrar sesión
                </span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};

export default AdminMenu;
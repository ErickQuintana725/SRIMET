import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import {
  getNotificacionesUsuario,
  marcarNotificacionLeida,
} from "../services/api";
import "./NotificacionesUsuario.css";

const fechaBonita = (fecha) => {
  if (!fecha) return "";

  return new Intl.DateTimeFormat("es-MX", {
    timeZone: "America/Mexico_City",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${String(fecha).slice(0, 10)}T12:00:00`));
};

const NotificacionesUsuario = () => {
  const { user } = useAuth();
  const [notificaciones, setNotificaciones] = useState([]);
  const [administradores, setAdministradores] = useState([]);
  const [leyenda, setLeyenda] = useState("");
  const [procesando, setProcesando] = useState(false);

  const claveUsuario = String(user?.Usuario || user?.Clave || "").trim();

  useEffect(() => {
    if (!claveUsuario) return;

    let activo = true;

    getNotificacionesUsuario(claveUsuario)
      .then((respuesta) => {
        if (!activo) return;
        setNotificaciones(respuesta.notificaciones || []);
        setAdministradores(respuesta.personas_administradoras_sistema || []);
        setLeyenda(respuesta.leyenda_contacto || "");
      })
      .catch((error) => {
        console.warn("No se pudieron cargar las notificaciones:", error.message);
      });

    return () => {
      activo = false;
    };
  }, [claveUsuario]);

  const actual = notificaciones[0];

  const entender = async () => {
    if (!actual || procesando) return;

    setProcesando(true);

    try {
      await marcarNotificacionLeida(actual.id_notificacion, claveUsuario);
      setNotificaciones((lista) => lista.slice(1));
    } catch (error) {
      console.error("No se pudo marcar la notificación:", error.message);
    } finally {
      setProcesando(false);
    }
  };

  if (!actual) return null;

  const datos = actual.datos || {};

  return (
    <div className="noti-usuario__overlay" role="dialog" aria-modal="true">
      <section className="noti-usuario__modal">
        <span className="noti-usuario__badge">Aviso importante</span>
        <h2>{actual.titulo}</h2>

        <p>
          Tu reservación del <strong>{fechaBonita(datos.fecha_reservada)}</strong>, de{" "}
          <strong>{datos.hora_inicio} a {datos.hora_fin} horas</strong>, en{" "}
          <strong>{datos.nombre_espacio}</strong>, fue cancelada.
        </p>

        <div className="noti-usuario__reason">
          <strong>Motivo</strong>
          <span>{datos.motivo || actual.mensaje}</span>
        </div>

        <div className="noti-usuario__contacts">
          <p>{leyenda}</p>

          {administradores.length > 0 ? (
            <ul>
              {administradores.map((nombre) => (
                <li key={nombre}>{nombre}</li>
              ))}
            </ul>
          ) : (
            <p>
              Ponte en contacto con el equipo responsable del Sistema de Reservaciones del IMET.
            </p>
          )}
        </div>

        {notificaciones.length > 1 && (
          <p className="noti-usuario__remaining">
            Después de este aviso quedan {notificaciones.length - 1} notificación(es) pendiente(s).
          </p>
        )}

        <button type="button" onClick={entender} disabled={procesando}>
          {procesando ? "Guardando..." : "Entendido"}
        </button>
      </section>
    </div>
  );
};

export default NotificacionesUsuario;

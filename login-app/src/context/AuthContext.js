import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { loginConfig } from "../config";
import { verificarAdmin } from "../services/api";
import moment from "moment";

const AuthContext = createContext();

// ======================================================
// MODO TEMPORAL DE DESARROLLO
// true  = entra sin autenticación institucional
// false = usa nuevamente el login de la UASLP
// ======================================================
const MODO_LOCAL_SIN_AUTH = true;

const USUARIO_LOCAL = {
  Usuario: "352901",
  Tipo: "LOCAL",
  Nombre: "USUARIO LOCAL",
  Clave: "352901",
  Email: "",
  Rol: "admin",
  esAdmin: true,
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const navigate = useNavigate();

  const convertirAUsuarioComun = useCallback(
    (mensaje) => {
      setUser((usuarioActual) => {
        if (!usuarioActual) {
          return usuarioActual;
        }

        const usuarioComun = {
          ...usuarioActual,
          Rol: "usuario",
          esAdmin: false,
        };

        try {
          const sesion = JSON.parse(
            localStorage.getItem("CurrentLog")
          );

          if (sesion) {
            localStorage.setItem(
              "CurrentLog",
              JSON.stringify({
                ...sesion,
                user: usuarioComun,
              })
            );
          }
        } catch (error) {
          console.warn(
            "No se pudo actualizar la sesión local:",
            error
          );
        }

        return usuarioComun;
      });

      sessionStorage.setItem(
        "adminNotice",
        mensaje ||
          "Tus permisos de administrador fueron retirados. Puedes continuar utilizando el sistema como usuario."
      );

      navigate("/home", {
        replace: true,
      });
    },
    [navigate]
  );

  useEffect(() => {
    const manejarPermisoRevocado = (evento) => {
      convertirAUsuarioComun(
        evento.detail?.mensaje
      );
    };

    window.addEventListener(
      "srimet:admin-revoked",
      manejarPermisoRevocado
    );

    return () => {
      window.removeEventListener(
        "srimet:admin-revoked",
        manejarPermisoRevocado
      );
    };
  }, [convertirAUsuarioComun]);

  /** 🔹 Verifica si la sesión sigue activa */
  const verificarSesion = useCallback(() => {
    const session = JSON.parse(
      localStorage.getItem("CurrentLog")
    );

    if (
      session &&
      moment().isBefore(moment(session.expiresAt))
    ) {
      setUser(session.user);
      console.log(
        "✅ Sesión activa:",
        session.user
      );
    } else {
      console.warn(
        "❌ Sesión expirada o inexistente."
      );
    }
  }, []);

  useEffect(() => {
    if (!user) {
      autenticar();
    }
  }, [user]);

  /** 🔹 Autenticación principal */
  const autenticar = async () => {
    if (user) return;

    // ==================================================
    // TEMPORAL: entrar sin autenticación de la UASLP
    // ==================================================
    if (MODO_LOCAL_SIN_AUTH) {
      console.warn(
        "⚠️ SRIMET está usando el modo local sin autenticación UASLP."
      );

      // Evita que queden tickets viejos del login institucional.
      localStorage.removeItem("ticket");
      localStorage.removeItem("SC");

      const sesionTemporal = {
        ticket: {
          Ticket: "LOCAL",
          ClaveSesion: "LOCAL",
        },
        user: USUARIO_LOCAL,
        expiresAt: moment()
          .add(12, "hours")
          .toISOString(),
      };

      localStorage.setItem(
        "CurrentLog",
        JSON.stringify(sesionTemporal)
      );

      setUser(USUARIO_LOCAL);

      navigate("/admin", {
        replace: true,
      });

      return;
    }

    console.log("🔍 Iniciando autenticación...");

    let ticket = localStorage.getItem("ticket");

    // Si ya hay un Ticket en la URL, usarlo
    // en vez de generar uno nuevo.
    const params = new URLSearchParams(
      window.location.search
    );

    if (params.has("Ticket")) {
      ticket = params.get("Ticket");

      localStorage.setItem(
        "ticket",
        ticket
      );

      console.log(
        "🎟️ Ticket obtenido desde URL:",
        ticket
      );
    }

    console.log(
      "🎟️ Ticket en localStorage:",
      ticket
    );

    if (ticket) {
      let claveSesion =
        localStorage.getItem("SC");

      if (!claveSesion) {
        console.warn(
          "❌ No se encontró clave de sesión en localStorage. Generando una nueva..."
        );

        claveSesion =
          await generarClaveSesion(ticket);

        localStorage.setItem(
          "SC",
          claveSesion
        );
      }

      console.log(
        "🔑 Clave de sesión en localStorage:",
        claveSesion
      );

      const usuarioAutenticado =
        await verificarTicket(
          ticket,
          claveSesion
        );

      if (usuarioAutenticado) {
        console.log(
          "✅ Ticket válido. Iniciando sesión continua..."
        );

        if (usuarioAutenticado.esAdmin) {
          navigate("/admin");
        } else {
          navigate("/home");
        }

        return;
      } else {
        console.warn(
          "❌ Ticket inválido. No se redirige."
        );

        await crearNuevoTicket();
      }
    } else {
      console.warn(
        "❌ No se encontró ticket. Creando uno nuevo..."
      );

      await crearNuevoTicket();
    }
  };

  /** 🔹 Iniciar sesión continua */
  const iniciarSesionContinua = async (
    dataUsuario
  ) => {
    console.log(
      "🔄 Iniciando sesión continua..."
    );

    const ticket = {
      Ticket: localStorage.getItem("ticket"),
      ClaveSesion: localStorage.getItem("SC"),
    };

    const usuarioBase = {
      Usuario: dataUsuario.Usuario,
      Tipo: dataUsuario.Tipo,
      Nombre: dataUsuario.Nombre,
      Clave: dataUsuario.Clave,
      Email: dataUsuario.Email,
    };

    let esAdmin = false;

    try {
      const claveUnica = String(
        usuarioBase.Usuario ||
          usuarioBase.Clave ||
          ""
      ).trim();

      if (claveUnica) {
        esAdmin = await verificarAdmin(
          claveUnica,
          usuarioBase.Nombre
        );
      }
    } catch (error) {
      console.warn(
        "No se pudo verificar si el usuario es administrador:",
        error.message
      );
    }

    const user = {
      ...usuarioBase,
      Rol: esAdmin
        ? "admin"
        : "usuario",
      esAdmin,
    };

    const expiresAt = moment().add(
      loginConfig.expiresAt,
      "seconds"
    );

    const CurrentSession = {
      ticket,
      user,
      expiresAt,
    };

    localStorage.setItem(
      "CurrentLog",
      JSON.stringify(
        CurrentSession
      )
    );

    setUser(user);

    console.log(
      "✅ Sesión continua iniciada correctamente:",
      CurrentSession
    );

    return user;
  };

  /** 🔹 Verificar ticket con el backend */
  const verificarTicket = async (
    ticket,
    claveSesion
  ) => {
    try {
      console.log(
        "🔍 Verificando ticket con el backend..."
      );

      if (
        !ticket ||
        !claveSesion
      ) {
        console.warn(
          "❌ No hay ticket o clave de sesión disponibles."
        );

        return false;
      }

      const body = JSON.stringify(
        `{ \"Ticket\": \"${ticket}\", \"claveSesion\": \"${claveSesion}\" }`
      );

      console.log(
        "📩 Enviando verificación con el siguiente body:",
        body
      );

      const response = await fetch(
        `${loginConfig.serviceUrl}ValidaCliente`,
        {
          method: "POST",
          headers: {
            "Content-Type":
              "application/json",
          },
          body: body,
        }
      );

      if (!response.ok) {
        console.error(
          "❌ Error en la respuesta de la API al verificar ticket:",
          response.status
        );

        return false;
      }

      let valido =
        await response.json();

      console.log(
        "✅ Respuesta de la API:",
        valido
      );

      if (valido === 1) {
        console.log(
          "✅ Ticket válido. Obteniendo EstadoUsuario..."
        );

        const estadoResponse =
          await fetch(
            `${loginConfig.serviceUrl}EstadoUsuario`,
            {
              method: "POST",
              headers: {
                "Content-Type":
                  "application/json",
              },
              body: body,
            }
          );

        // Capturar respuesta original
        let respuestaTexto =
          await estadoResponse.text();

        console.log(
          "🔍 Respuesta de la API en formato original:",
          respuestaTexto
        );

        respuestaTexto =
          respuestaTexto.trim();

        if (
          respuestaTexto.startsWith(
            '"'
          ) &&
          respuestaTexto.endsWith(
            '"'
          )
        ) {
          respuestaTexto =
            respuestaTexto.slice(
              1,
              -1
            );
        }

        respuestaTexto =
          respuestaTexto.replace(
            /'/g,
            `"`
          );

        console.log(
          "✅ JSON corregido:",
          respuestaTexto
        );

        const estadoUsuario =
          JSON.parse(
            respuestaTexto
          );

        console.log(
          "✅ JSON correctamente parseado:",
          estadoUsuario
        );

        if (
          estadoUsuario &&
          !estadoUsuario.hasOwnProperty(
            "TextoError"
          )
        ) {
          if (
            estadoUsuario.Autenticado ===
            "True"
          ) {
            console.log(
              "✅ Usuario autenticado correctamente."
            );

            const usuarioAutenticado =
              await iniciarSesionContinua(
                estadoUsuario
              );

            return usuarioAutenticado;
          } else {
            console.warn(
              "❌ Usuario no autenticado."
            );

            return false;
          }
        } else {
          console.warn(
            "❌ Error en validación del usuario."
          );

          return false;
        }
      }

      return false;
    } catch (error) {
      console.error(
        "❌ Error al verificar ticket:",
        error
      );

      return false;
    }
  };

  /** 🔹 Crear un nuevo ticket si no existe */
  const crearNuevoTicket = async () => {
    try {
      console.log(
        "🔍 Solicitando un nuevo ticket al backend..."
      );

      const body = JSON.stringify(
        `{ \"idAplicacion\": \"${loginConfig.serviceClientId}\", \"ReturnUrl\": \"${loginConfig.serviceReturnURL}\" }`
      );

      console.log(
        "📩 Body enviado a API:",
        body
      );

      const response = await fetch(
        `${loginConfig.serviceUrl}NuevaSesionConUrlRetorno`,
        {
          method: "POST",
          headers: {
            "Content-Type":
              "application/json",
          },
          body: body,
        }
      );

      if (!response.ok) {
        console.error(
          "❌ Error en la respuesta de la API al solicitar un ticket:",
          response.status
        );

        return null;
      }

      let ticketData =
        await response.text();

      console.log(
        "🔍 Ticket recibido en formato original:",
        ticketData
      );

      ticketData =
        ticketData.trim();

      if (
        ticketData.startsWith(
          '"'
        ) &&
        ticketData.endsWith(
          '"'
        )
      ) {
        ticketData =
          ticketData.slice(
            1,
            -1
          );
      }

      ticketData =
        ticketData.replace(
          /'/g,
          `"`
        );

      ticketData =
        JSON.parse(
          ticketData
        );

      console.log(
        "✅ Ticket correctamente parseado:",
        ticketData
      );

      if (
        ticketData &&
        ticketData.Ticket
      ) {
        localStorage.setItem(
          "ticket",
          ticketData.Ticket
        );

        localStorage.setItem(
          "SC",
          ticketData.ClaveSesion
        );

        const loginUrl =
          `${loginConfig.serviceLoginFormUrl}?Ticket=${ticketData.Ticket}`;

        console.log(
          "🔀 Redirigiendo al login institucional:",
          loginUrl
        );

        window.location.href =
          loginUrl;

        return ticketData.Ticket;
      } else {
        console.warn(
          "❌ No se recibió un ticket válido del backend."
        );

        return null;
      }
    } catch (error) {
      console.error(
        "❌ Error creando nuevo ticket:",
        error
      );

      return null;
    }
  };

  /** 🔹 Generar clave de sesión si no está en localStorage */
  const generarClaveSesion = async (
    ticket
  ) => {
    try {
      console.log(
        "🔍 Solicitando clave de sesión para el ticket:",
        ticket
      );

      const body =
        JSON.stringify({
          Ticket: ticket,
        });

      const response =
        await fetch(
          `${loginConfig.serviceUrl}GenerarClaveSesion`,
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body: body,
          }
        );

      if (!response.ok) {
        console.error(
          "❌ Error en la API al generar clave de sesión:",
          response.status
        );

        return null;
      }

      const claveSesion =
        await response.text();

      console.log(
        "✅ Clave de sesión generada:",
        claveSesion
      );

      return claveSesion;
    } catch (error) {
      console.error(
        "❌ Error generando clave de sesión:",
        error
      );

      return null;
    }
  };

  /** 🔹 Cerrar sesión */
  const logout = () => {
    console.log(
      "🚪 Cerrando sesión..."
    );

    localStorage.removeItem(
      "CurrentLog"
    );

    localStorage.removeItem(
      "ticket"
    );

    localStorage.removeItem(
      "SC"
    );

    setUser(null);

    navigate("/login");
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        login: autenticar,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () =>
  useContext(AuthContext);
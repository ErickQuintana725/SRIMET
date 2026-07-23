const API_URL = '/api';

const leerSesionActual = () => {
  try {
    return JSON.parse(
      localStorage.getItem('CurrentLog')
    );
  } catch {
    return null;
  }
};

const obtenerClaveActual = () => {
  const session = leerSesionActual();

  return String(
    session?.user?.Usuario ||
    session?.user?.Clave ||
    ""
  ).trim();
};

const leerRespuesta = async (response) => {
  try {
    return await response.json();
  } catch {
    return {};
  }
};

const crearErrorApi = (
  data,
  mensajeDefault
) => {
  const error = new Error(
    data?.error || mensajeDefault
  );

  error.codigo = data?.codigo;
  error.data = data;

  return error;
};

const fetchAdmin = async (
  ruta,
  options = {}
) => {
  const claveActual = obtenerClaveActual();

  const response = await fetch(
    `${API_URL}${ruta}`,
    {
      ...options,

      headers: {
        ...(options.body
          ? {
              'Content-Type':
                'application/json',
            }
          : {}),

        ...(options.headers || {}),

        'X-Admin-Clave': claveActual,
      },
    }
  );

  const data = await leerRespuesta(response);

  if (
    response.status === 403 &&
    data.codigo === 'ADMIN_REVOKED'
  ) {
    window.dispatchEvent(
      new CustomEvent(
        'srimet:admin-revoked',
        {
          detail: {
            mensaje:
              'Tus permisos de administrador fueron retirados. Puedes continuar utilizando el sistema como usuario.',
          },
        }
      )
    );
  }

  if (!response.ok) {
    throw crearErrorApi(
      data,
      'Error al realizar la operación administrativa'
    );
  }

  return data;
};

/* =========================
   FUNCIONES DE USUARIO
   ========================= */

export const getEspacios = async () => {
  const response = await fetch(
    `${API_URL}/espacios`
  );

  const data = await leerRespuesta(response);

  if (!response.ok) {
    throw crearErrorApi(
      data,
      'Error al obtener espacios'
    );
  }

  return data;
};

export const crearReservacion = async (
  datos
) => {
  const response = await fetch(
    `${API_URL}/reservaciones`,
    {
      method: 'POST',

      headers: {
        'Content-Type': 'application/json',
      },

      body: JSON.stringify(datos),
    }
  );

  const data = await leerRespuesta(response);

  if (!response.ok) {
    throw crearErrorApi(
      data,
      'Error al crear reservación'
    );
  }

  return data;
};

export const cancelarReservacion = async (
  folioPublico
) => {
  const response = await fetch(
    `${API_URL}/reservaciones/${folioPublico}/cancelar`,
    {
      method: 'PATCH',
    }
  );

  const data = await leerRespuesta(response);

  if (!response.ok) {
    throw crearErrorApi(
      data,
      'Error al cancelar reservación'
    );
  }

  return data;
};

export const getDisponibilidad = async (
  idEspacio,
  fecha
) => {
  const response = await fetch(
    `${API_URL}/espacios/${idEspacio}/disponibilidad?fecha=${fecha}`
  );

  const data = await leerRespuesta(response);

  if (!response.ok) {
    throw crearErrorApi(
      data,
      'Error al obtener disponibilidad'
    );
  }

  return data;
};

export const getMisReservaciones = async (
  nombreSolicitante
) => {
  const response = await fetch(
    `${API_URL}/reservaciones?solicitante=${encodeURIComponent(
      nombreSolicitante
    )}`
  );

  const data = await leerRespuesta(response);

  if (!response.ok) {
    throw crearErrorApi(
      data,
      'Error al obtener tus reservaciones'
    );
  }

  return data;
};

export const getReservacionPorFolio = async (
  folioPublico
) => {
  const response = await fetch(
    `${API_URL}/reservaciones/${encodeURIComponent(
      folioPublico
    )}`
  );

  const data = await leerRespuesta(response);

  if (!response.ok) {
    throw crearErrorApi(
      data,
      'Error al buscar la reservación'
    );
  }

  return data;
};

/*
 * Esta petición ocurre antes de que el usuario
 * tenga un rol asignado, por eso no usa fetchAdmin.
 */
export const verificarAdmin = async (
  claveUnica,
  nombre = ''
) => {
  const response = await fetch(
    `${API_URL}/admin/verificar`,
    {
      method: 'POST',

      headers: {
        'Content-Type': 'application/json',
      },

      body: JSON.stringify({
        clave_unica: claveUnica,
        nombre,
      }),
    }
  );

  const data = await leerRespuesta(response);

  if (!response.ok) {
    throw crearErrorApi(
      data,
      'Error al verificar administrador'
    );
  }

  return data.esAdmin;
};

/* =========================
   FUNCIONES ADMINISTRATIVAS
   ========================= */

export const getAgendaSemanal = async (
  idEspacio,
  fecha,
  semestre = null
) => {
  const params = new URLSearchParams({
    id_espacio: String(idEspacio),
    fecha: String(fecha),
  });

  if (semestre?.id_semestre !== undefined && semestre?.id_semestre !== null) {
    params.set('id_semestre', String(semestre.id_semestre));
  }
  if (semestre?.fecha_inicio) {
    params.set('semestre_inicio', String(semestre.fecha_inicio));
  }
  if (semestre?.fecha_fin) {
    params.set('semestre_fin', String(semestre.fecha_fin));
  }

  return fetchAdmin(`/admin/agenda-semanal?${params.toString()}`);
};

export const getEspaciosAdmin = async () =>
  fetchAdmin('/admin/espacios');

export const crearEspacioAdmin = async (
  nombreEspacio
) =>
  fetchAdmin('/admin/espacios', {
    method: 'POST',

    body: JSON.stringify({
      nombre_espacio: nombreEspacio,
    }),
  });

export const cambiarNombreEspacioAdmin =
  async (
    idEspacio,
    nombreEspacio
  ) =>
    fetchAdmin(
      `/admin/espacios/${idEspacio}/nombre`,
      {
        method: 'PATCH',

        body: JSON.stringify({
          nombre_espacio: nombreEspacio,
        }),
      }
    );

export const desactivarEspacioAdmin = async (
  idEspacio
) =>
  fetchAdmin(
    `/admin/espacios/${idEspacio}/desactivar`,
    {
      method: 'PATCH',
    }
  );

export const getHorarioFijoEspacioAdmin =
  async (idEspacio, idSemestre = '') =>
    fetchAdmin(
      `/admin/espacios/${idEspacio}/horarios-fijos${
        idSemestre
          ? `?id_semestre=${encodeURIComponent(idSemestre)}`
          : ''
      }`
    );

export const guardarHorarioFijoEspacioAdmin =
  async (
    idEspacio,
    idSemestre,
    bloqueados
  ) =>
    fetchAdmin(
      `/admin/espacios/${idEspacio}/horarios-fijos`,
      {
        method: 'PUT',

        body: JSON.stringify({
          id_semestre: idSemestre,
          bloqueados,
        }),
      }
    );

export const getHistorialReservaciones =
  async () =>
    fetchAdmin(
      '/admin/historial-reservaciones'
    );

export const getAdministradores = async () =>
  fetchAdmin('/admin/administradores');

export const agregarAdministrador = async (
  claveUnica
) =>
  fetchAdmin('/admin/administradores', {
    method: 'POST',

    body: JSON.stringify({
      clave_unica: claveUnica,
    }),
  });

export const eliminarAdministrador = async (
  claveUnica
) =>
  fetchAdmin(
    `/admin/administradores/${encodeURIComponent(
      claveUnica
    )}/desactivar`,
    {
      method: 'PATCH',
    }
  );

export const getCalendarioAcademicoAdmin = async () =>
  fetchAdmin('/admin/calendario/estado');

export const cambiarModoCalendario = async (modo) =>
  fetchAdmin('/admin/calendario/modo', {
    method: 'PATCH',
    body: JSON.stringify({ modo }),
  });

export const previsualizarSemestreCalendario = async (datos) =>
  fetchAdmin('/admin/calendario/semestres/previsualizar', {
    method: 'POST',
    body: JSON.stringify(datos),
  });

export const guardarSemestreCalendario = async (idSemestre, datos) =>
  fetchAdmin(
    idSemestre
      ? `/admin/calendario/semestres/${idSemestre}`
      : '/admin/calendario/semestres',
    {
      method: idSemestre ? 'PUT' : 'POST',
      body: JSON.stringify(datos),
    }
  );

export const desactivarSemestreCalendario = async (idSemestre) =>
  fetchAdmin(`/admin/calendario/semestres/${idSemestre}/desactivar`, {
    method: 'PATCH',
  });

export const previsualizarDiasInhabilesCalendario = async (datos) =>
  fetchAdmin('/admin/calendario/dias-inhabiles/previsualizar', {
    method: 'POST',
    body: JSON.stringify(datos),
  });

export const guardarDiasInhabilesCalendario = async (datos) =>
  fetchAdmin('/admin/calendario/dias-inhabiles', {
    method: 'PUT',
    body: JSON.stringify(datos),
  });

export const previsualizarBloqueoCalendario = async (datos) =>
  fetchAdmin('/admin/calendario/bloqueos/previsualizar', {
    method: 'POST',
    body: JSON.stringify(datos),
  });

export const guardarBloqueoCalendario = async (idBloqueo, datos) =>
  fetchAdmin(
    idBloqueo
      ? `/admin/calendario/bloqueos/${idBloqueo}`
      : '/admin/calendario/bloqueos',
    {
      method: idBloqueo ? 'PUT' : 'POST',
      body: JSON.stringify(datos),
    }
  );

export const desactivarBloqueoCalendario = async (idBloqueo) =>
  fetchAdmin(`/admin/calendario/bloqueos/${idBloqueo}/desactivar`, {
    method: 'PATCH',
  });

export const getCalendarioPublico = async (desde, hasta) => {
  const response = await fetch(
    `${API_URL}/calendario/estado?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`
  );
  const data = await leerRespuesta(response);
  if (!response.ok) {
    throw crearErrorApi(data, 'Error al obtener el calendario semestral');
  }
  return data;
};

export const validarFechaCalendario = async (fecha) => {
  const response = await fetch(
    `${API_URL}/calendario/validar-fecha?fecha=${encodeURIComponent(fecha)}`
  );
  const data = await leerRespuesta(response);
  if (!response.ok) {
    throw crearErrorApi(data, 'Error al validar la fecha');
  }
  return data;
};

export const getNotificacionesUsuario = async (claveUsuario) => {
  const response = await fetch(`${API_URL}/notificaciones`, {
    headers: {
      'X-Usuario-Clave': String(claveUsuario || '').trim(),
    },
  });
  const data = await leerRespuesta(response);
  if (!response.ok) {
    throw crearErrorApi(data, 'Error al obtener las notificaciones');
  }
  return data;
};

export const marcarNotificacionLeida = async (idNotificacion, claveUsuario) => {
  const response = await fetch(
    `${API_URL}/notificaciones/${idNotificacion}/leer`,
    {
      method: 'PATCH',
      headers: {
        'X-Usuario-Clave': String(claveUsuario || '').trim(),
      },
    }
  );
  const data = await leerRespuesta(response);
  if (!response.ok) {
    throw crearErrorApi(data, 'Error al marcar la notificación');
  }
  return data;
};

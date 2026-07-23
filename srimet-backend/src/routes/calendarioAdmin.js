const express = require('express');
const router = express.Router();
const pool = require('../config/db');

const {
  fechaSQL,
  obtenerAhoraMexico,
  sumarDiasISO,
  reservacionPendiente,
  obtenerSemestreAutomatico,
  obtenerModoEfectivoBD,
  fechaCubiertaPorSemestres,
} = require('../utils/calendario');

const formatoFechaValido = (fecha) => /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || ''));

const normalizarAdminClave = (req) =>
  String(req.get('x-admin-clave') || '').trim();

const requerirAdministradorActivo = async (req, res, next) => {
  const clave = normalizarAdminClave(req);

  if (!clave) {
    return res.status(401).json({
      codigo: 'ADMIN_KEY_REQUIRED',
      error: 'No se recibió la clave de la persona administradora del Sistema de Reservaciones del IMET.',
    });
  }

  try {
    const result = await pool.query(
      `SELECT id_admin, clave_unica, nombre
       FROM administradores
       WHERE clave_unica = $1
         AND activo = true
       LIMIT 1`,
      [clave]
    );

    if (result.rows.length === 0) {
      return res.status(403).json({
        codigo: 'ADMIN_REVOKED',
        error: 'Tus permisos para administrar el Sistema de Reservaciones del IMET ya no están activos.',
      });
    }

    req.administrador = result.rows[0];
    next();
  } catch (error) {
    console.error('Error al validar permisos de calendario:', error.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
};

router.use(requerirAdministradorActivo);

const obtenerModo = async (client = pool) =>
  obtenerModoEfectivoBD(client);

const obtenerSemestresActivos = async (client = pool, bloquear = false) => {
  const result = await client.query(
    `SELECT
       id_semestre,
       nombre_semestre,
       fecha_inicio,
       fecha_fin,
       estado_activo,
       creado_el,
       actualizado_el
     FROM semestres
     WHERE estado_activo = true
     ORDER BY fecha_inicio ASC
     ${bloquear ? 'FOR UPDATE' : ''}`
  );

  return result.rows.map((semestre) => ({
    ...semestre,
    fecha_inicio: fechaSQL(semestre.fecha_inicio),
    fecha_fin: fechaSQL(semestre.fecha_fin),
  }));
};


const obtenerSemestresVisibles = async (client = pool) => {
  const hoy = obtenerAhoraMexico().fecha;
  const result = await client.query(
    `SELECT
       id_semestre,
       nombre_semestre,
       fecha_inicio,
       fecha_fin,
       estado_activo,
       creado_el,
       actualizado_el
     FROM semestres
     WHERE estado_activo = true
        OR fecha_fin < $1
     ORDER BY fecha_inicio ASC, id_semestre ASC`,
    [hoy]
  );

  return result.rows.map((semestre) => ({
    ...semestre,
    fecha_inicio: fechaSQL(semestre.fecha_inicio),
    fecha_fin: fechaSQL(semestre.fecha_fin),
  }));
};

const obtenerBloqueosActivos = async (client = pool, bloquear = false) => {
  const result = await client.query(
    `SELECT
       id_bloqueo,
       fecha_inicio,
       fecha_fin,
       motivo,
       activo,
       clave_admin_creador,
       creado_el,
       actualizado_el
     FROM bloqueos_calendario
     WHERE activo = true
     ORDER BY fecha_inicio ASC, fecha_fin ASC
     ${bloquear ? 'FOR UPDATE' : ''}`
  );

  return result.rows.map((bloqueo) => ({
    ...bloqueo,
    fecha_inicio: fechaSQL(bloqueo.fecha_inicio),
    fecha_fin: fechaSQL(bloqueo.fecha_fin),
  }));
};

const obtenerReservacionesPendientes = async (client = pool, bloquear = false) => {
  const result = await client.query(
    `SELECT
       r.folio,
       r.folio_publico,
       r.clave_solicitante,
       r.nombre_solicitante,
       r.nombre_responsable,
       r.fecha_reservada,
       TO_CHAR(r.hora_inicio, 'HH24:MI') AS hora_inicio,
       TO_CHAR(r.hora_fin, 'HH24:MI') AS hora_fin,
       r.estado_reservacion,
       e.nombre_espacio
     FROM reservaciones r
     INNER JOIN espacios e
       ON e.id_espacio = r.id_espacio
     WHERE r.estado_reservacion = 'activa'
     ORDER BY r.fecha_reservada ASC, r.hora_inicio ASC
     ${bloquear ? 'FOR UPDATE OF r' : ''}`
  );

  return result.rows
    .map((reservacion) => ({
      ...reservacion,
      fecha_reservada: fechaSQL(reservacion.fecha_reservada),
    }))
    .filter(reservacionPendiente);
};

const serializarAfectada = (reservacion) => ({
  folio: reservacion.folio_publico,
  clave_solicitante: reservacion.clave_solicitante || null,
  nombre_solicitante: reservacion.nombre_solicitante,
  nombre_responsable: reservacion.nombre_responsable,
  nombre_espacio: reservacion.nombre_espacio,
  fecha_reservada: reservacion.fecha_reservada,
  hora_inicio: reservacion.hora_inicio,
  hora_fin: reservacion.hora_fin,
  aviso_automatico: Boolean(reservacion.clave_solicitante),
});

const crearNotificacionCancelacion = async (
  client,
  reservacion,
  { tipo, titulo, motivo, origen }
) => {
  if (!reservacion.clave_solicitante) return false;

  const mensaje =
    `Tu reservación del ${reservacion.fecha_reservada}, ` +
    `de ${reservacion.hora_inicio} a ${reservacion.hora_fin} horas, ` +
    `en ${reservacion.nombre_espacio}, fue cancelada. Motivo: ${motivo}.`;

  await client.query(
    `INSERT INTO notificaciones_usuario
      (clave_usuario, tipo, titulo, mensaje, datos)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [
      reservacion.clave_solicitante,
      tipo,
      titulo,
      mensaje,
      JSON.stringify({
        folio_publico: reservacion.folio_publico,
        fecha_reservada: reservacion.fecha_reservada,
        hora_inicio: reservacion.hora_inicio,
        hora_fin: reservacion.hora_fin,
        nombre_espacio: reservacion.nombre_espacio,
        motivo,
        origen,
      }),
    ]
  );

  return true;
};

const cancelarReservaciones = async (
  client,
  reservaciones,
  {
    tipoCancelacion,
    motivo,
    claveAdmin,
    idBloqueo = null,
    tituloNotificacion,
    origen,
  }
) => {
  let notificadas = 0;

  for (const reservacion of reservaciones) {
    await client.query(
      `UPDATE reservaciones
       SET estado_reservacion = 'cancelada',
           fecha_cancelacion = NOW(),
           tipo_cancelacion = $2,
           motivo_cancelacion = $3,
           clave_admin_cancelacion = $4,
           id_bloqueo_cancelacion = $5
       WHERE folio = $1
         AND estado_reservacion = 'activa'`,
      [
        reservacion.folio,
        tipoCancelacion,
        motivo,
        claveAdmin,
        idBloqueo,
      ]
    );

    const creada = await crearNotificacionCancelacion(client, reservacion, {
      tipo: tipoCancelacion,
      titulo: tituloNotificacion,
      motivo,
      origen,
    });

    if (creada) notificadas += 1;
  }

  return notificadas;
};

const materializarPeriodoAutomaticoActual = async (client) => {
  const hoy = obtenerAhoraMexico().fecha;
  const existentesVigentes = await client.query(
    `SELECT id_semestre, nombre_semestre, fecha_inicio, fecha_fin, estado_activo
     FROM semestres
     WHERE estado_activo = true
       AND fecha_fin >= $1
     ORDER BY fecha_inicio ASC
     FOR UPDATE`,
    [hoy]
  );

  if (existentesVigentes.rows.length > 0) {
    return existentesVigentes.rows.map((semestre) => ({
      ...semestre,
      fecha_inicio: fechaSQL(semestre.fecha_inicio),
      fecha_fin: fechaSQL(semestre.fecha_fin),
      automatico: false,
    }));
  }

  const automatico = obtenerSemestreAutomatico(hoy);
  const existenteMismoRango = await client.query(
    `SELECT id_semestre, nombre_semestre, fecha_inicio, fecha_fin, estado_activo
     FROM semestres
     WHERE fecha_inicio = $1
       AND fecha_fin = $2
     ORDER BY estado_activo DESC, id_semestre DESC
     LIMIT 1
     FOR UPDATE`,
    [automatico.fecha_inicio, automatico.fecha_fin]
  );

  if (existenteMismoRango.rows.length > 0) {
    const reactivado = await client.query(
      `UPDATE semestres
       SET nombre_semestre = $2,
           estado_activo = true,
           actualizado_el = NOW()
       WHERE id_semestre = $1
       RETURNING id_semestre, nombre_semestre, fecha_inicio, fecha_fin, estado_activo`,
      [existenteMismoRango.rows[0].id_semestre, automatico.nombre_semestre]
    );

    return reactivado.rows.map((semestre) => ({
      ...semestre,
      fecha_inicio: fechaSQL(semestre.fecha_inicio),
      fecha_fin: fechaSQL(semestre.fecha_fin),
      automatico: false,
    }));
  }

  const creado = await client.query(
    `INSERT INTO semestres
      (nombre_semestre, fecha_inicio, fecha_fin, estado_activo, actualizado_el)
     VALUES ($1, $2, $3, true, NOW())
     RETURNING id_semestre, nombre_semestre, fecha_inicio, fecha_fin, estado_activo`,
    [automatico.nombre_semestre, automatico.fecha_inicio, automatico.fecha_fin]
  );

  return creado.rows.map((semestre) => ({
    ...semestre,
    fecha_inicio: fechaSQL(semestre.fecha_inicio),
    fecha_fin: fechaSQL(semestre.fecha_fin),
    automatico: false,
  }));
};


const proponerCambioSemestre = (semestresOriginales, datos) => {
  const idObjetivo = datos.id_semestre ? Number(datos.id_semestre) : null;
  const inicioNuevo = String(datos.fecha_inicio || '').slice(0, 10);
  const finNuevo = String(datos.fecha_fin || '').slice(0, 10);
  const nombreNuevo = String(datos.nombre_semestre || '').trim();

  if (!nombreNuevo) throw new Error('El nombre del periodo semestral es requerido.');
  if (!formatoFechaValido(inicioNuevo) || !formatoFechaValido(finNuevo)) {
    throw new Error('Las fechas deben usar el formato YYYY-MM-DD.');
  }
  if (inicioNuevo > finNuevo) {
    throw new Error('La fecha inicial no puede ser posterior a la fecha final.');
  }

  const semestres = semestresOriginales.map((semestre) => ({ ...semestre }));
  const indiceOriginal = idObjetivo
    ? semestres.findIndex((semestre) => Number(semestre.id_semestre) === idObjetivo)
    : -1;
  const original = indiceOriginal >= 0 ? { ...semestres[indiceOriginal] } : null;

  const objetivo = {
    ...(original || {}),
    id_semestre: idObjetivo || 'nuevo',
    nombre_semestre: nombreNuevo,
    fecha_inicio: inicioNuevo,
    fecha_fin: finNuevo,
    estado_activo: true,
  };

  if (indiceOriginal >= 0) semestres.splice(indiceOriginal, 1);
  semestres.push(objetivo);
  semestres.sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio));

  const indice = semestres.findIndex(
    (semestre) => String(semestre.id_semestre) === String(objetivo.id_semestre)
  );
  const anterior = indice > 0 ? semestres[indice - 1] : null;
  const siguiente = indice < semestres.length - 1 ? semestres[indice + 1] : null;
  const ajustes = [];

  if (anterior) {
    const hayTraslape = anterior.fecha_fin >= objetivo.fecha_inicio;

    if (hayTraslape) {
      const nuevaFechaFin = sumarDiasISO(objetivo.fecha_inicio, -1);
      if (nuevaFechaFin < anterior.fecha_inicio) {
        throw new Error(
          `El ajuste dejaría sin duración al periodo ${anterior.nombre_semestre}.`
        );
      }

      ajustes.push({
        id_semestre: anterior.id_semestre,
        campo: 'fecha_fin',
        valor_anterior: anterior.fecha_fin,
        valor_nuevo: nuevaFechaFin,
        nombre_semestre: anterior.nombre_semestre,
      });
      anterior.fecha_fin = nuevaFechaFin;
    }
  }

  if (siguiente) {
    const hayTraslape = siguiente.fecha_inicio <= objetivo.fecha_fin;

    if (hayTraslape) {
      const nuevaFechaInicio = sumarDiasISO(objetivo.fecha_fin, 1);
      if (nuevaFechaInicio > siguiente.fecha_fin) {
        throw new Error(
          `El ajuste dejaría sin duración al periodo ${siguiente.nombre_semestre}.`
        );
      }

      ajustes.push({
        id_semestre: siguiente.id_semestre,
        campo: 'fecha_inicio',
        valor_anterior: siguiente.fecha_inicio,
        valor_nuevo: nuevaFechaInicio,
        nombre_semestre: siguiente.nombre_semestre,
      });
      siguiente.fecha_inicio = nuevaFechaInicio;
    }
  }

  for (let index = 1; index < semestres.length; index += 1) {
    if (semestres[index - 1].fecha_fin >= semestres[index].fecha_inicio) {
      throw new Error(
        `Los periodos ${semestres[index - 1].nombre_semestre} y ` +
        `${semestres[index].nombre_semestre} todavía se traslapan.`
      );
    }
  }

  return { semestres, objetivo, original, ajustes };
};

const calcularAfectadasPorSemestre = (
  reservaciones,
  semestresAntes,
  semestresDespues
) => reservaciones.filter((reservacion) => {
  const estabaCubierta = fechaCubiertaPorSemestres(
    reservacion.fecha_reservada,
    semestresAntes
  );
  const seguiraCubierta = fechaCubiertaPorSemestres(
    reservacion.fecha_reservada,
    semestresDespues
  );

  return estabaCubierta && !seguiraCubierta;
});

const calcularAfectadasPorRango = (reservaciones, inicio, fin) =>
  reservaciones.filter(
    (reservacion) =>
      reservacion.fecha_reservada >= inicio &&
      reservacion.fecha_reservada <= fin
  );

// GET /api/admin/calendario/estado
router.get('/estado', async (req, res) => {
  try {
    const [modo, semestresBD, bloqueos] = await Promise.all([
      obtenerModo(),
      obtenerSemestresVisibles(),
      obtenerBloqueosActivos(),
    ]);

    const hoy = obtenerAhoraMexico().fecha;
    const semestres = modo === 'automatico'
      ? [obtenerSemestreAutomatico(hoy)]
      : semestresBD;

    res.json({ modo, hoy, semestres, bloqueos });
  } catch (error) {
    console.error('Error al obtener estado del calendario:', error.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PATCH /api/admin/calendario/modo
router.patch('/modo', async (req, res) => {
  const modo = String(req.body?.modo || '').trim();

  if (!['automatico', 'personalizado'].includes(modo)) {
    return res.status(400).json({ error: 'Modo de calendario inválido.' });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    if (modo === 'personalizado') {
      await materializarPeriodoAutomaticoActual(client);
    }

    await client.query(
      `UPDATE configuracion_calendario
       SET modo = $1,
           clave_admin_actualizacion = $2,
           actualizado_el = NOW()
       WHERE id_configuracion = 1`,
      [modo, req.administrador.clave_unica]
    );

    await client.query('COMMIT');
    res.json({ mensaje: `Modo ${modo} activado correctamente.`, modo });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al cambiar modo del calendario:', error.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  } finally {
    client.release();
  }
});

// POST /api/admin/calendario/semestres/previsualizar
router.post('/semestres/previsualizar', async (req, res) => {
  try {
    const modo = await obtenerModo();
    let semestresAntes = await obtenerSemestresActivos();

    if (modo === 'automatico') {
      semestresAntes = [obtenerSemestreAutomatico(obtenerAhoraMexico().fecha)];
    }

    const propuesta = proponerCambioSemestre(semestresAntes, req.body || {});

    res.json({
      ajustes_automaticos: propuesta.ajustes,
      reservaciones_afectadas: [],
      total_afectadas: 0,
      requiere_confirmacion: propuesta.ajustes.length > 0,
      mensaje:
        propuesta.ajustes.length > 0
          ? 'El cambio recorrerá los límites de los periodos vecinos para evitar traslapes.'
          : 'El periodo puede guardarse sin ajustar otros periodos.',
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// POST /api/admin/calendario/semestres
// PUT  /api/admin/calendario/semestres/:id
const guardarSemestre = async (req, res) => {
  const client = await pool.connect();
  const idSemestre = req.params.id ? Number(req.params.id) : null;

  try {
    await client.query('BEGIN');

    const modo = await obtenerModo(client);
    if (modo === 'automatico') {
      await materializarPeriodoAutomaticoActual(client);
      await client.query(
        `UPDATE configuracion_calendario
         SET modo = 'personalizado',
             clave_admin_actualizacion = $1,
             actualizado_el = NOW()
         WHERE id_configuracion = 1`,
        [req.administrador.clave_unica]
      );
    }

    const semestresAntes = await obtenerSemestresActivos(client, true);
    const propuesta = proponerCambioSemestre(semestresAntes, {
      ...req.body,
      id_semestre: idSemestre,
    });

    let semestreGuardado;

    if (idSemestre) {
      const result = await client.query(
        `UPDATE semestres
         SET nombre_semestre = $2,
             fecha_inicio = $3,
             fecha_fin = $4,
             actualizado_el = NOW()
         WHERE id_semestre = $1
           AND estado_activo = true
         RETURNING *`,
        [
          idSemestre,
          propuesta.objetivo.nombre_semestre,
          propuesta.objetivo.fecha_inicio,
          propuesta.objetivo.fecha_fin,
        ]
      );

      if (result.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'No se encontró el periodo semestral.' });
      }

      semestreGuardado = result.rows[0];
    } else {
      const result = await client.query(
        `INSERT INTO semestres
          (nombre_semestre, fecha_inicio, fecha_fin, estado_activo, actualizado_el)
         VALUES ($1, $2, $3, true, NOW())
         RETURNING *`,
        [
          propuesta.objetivo.nombre_semestre,
          propuesta.objetivo.fecha_inicio,
          propuesta.objetivo.fecha_fin,
        ]
      );
      semestreGuardado = result.rows[0];
    }

    for (const ajuste of propuesta.ajustes) {
      await client.query(
        `UPDATE semestres
         SET ${ajuste.campo === 'fecha_inicio' ? 'fecha_inicio' : 'fecha_fin'} = $2,
             actualizado_el = NOW()
         WHERE id_semestre = $1`,
        [ajuste.id_semestre, ajuste.valor_nuevo]
      );
    }

    const modoFinal = await obtenerModo(client);
    await client.query('COMMIT');

    res.status(idSemestre ? 200 : 201).json({
      mensaje:
        modoFinal === 'automatico'
          ? 'Periodo semestral guardado. Como ya no existe un periodo personalizado actual o futuro, el sistema volvió al modo automático.'
          : 'Periodo semestral guardado correctamente.',
      semestre: {
        ...semestreGuardado,
        fecha_inicio: fechaSQL(semestreGuardado.fecha_inicio),
        fecha_fin: fechaSQL(semestreGuardado.fecha_fin),
      },
      ajustes_automaticos: propuesta.ajustes,
      reservaciones_canceladas: 0,
      notificaciones_creadas: 0,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al guardar periodo semestral:', error.message);
    res.status(400).json({ error: error.message });
  } finally {
    client.release();
  }
};

router.post('/semestres', guardarSemestre);
router.put('/semestres/:id', guardarSemestre);

// PATCH /api/admin/calendario/semestres/:id/desactivar
router.patch('/semestres/:id/desactivar', async (req, res) => {
  const id = Number(req.params.id);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const result = await client.query(
      `UPDATE semestres
       SET estado_activo = false,
           actualizado_el = NOW()
       WHERE id_semestre = $1
         AND estado_activo = true
       RETURNING id_semestre`,
      [id]
    );

    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'No se encontró el periodo semestral.' });
    }

    const modoFinal = await obtenerModo(client);
    await client.query('COMMIT');

    res.json({
      mensaje:
        modoFinal === 'automatico'
          ? 'Periodo semestral desactivado. Como no queda otro periodo personalizado actual o futuro, el sistema volvió al modo automático.'
          : 'Periodo semestral desactivado. Las reservaciones existentes se conservarán y las fechas que queden fuera de otro periodo no admitirán nuevas reservaciones.',
      modo: modoFinal,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al desactivar periodo:', error.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  } finally {
    client.release();
  }
});



const enumerarFechas = (inicio, fin) => {
  const fechas = [];
  let actual = fechaSQL(inicio);
  const limite = fechaSQL(fin);

  while (actual && actual <= limite) {
    fechas.push(actual);
    actual = sumarDiasISO(actual, 1);
  }

  return fechas;
};

const esDomingo = (fecha) =>
  new Date(`${fecha}T12:00:00Z`).getUTCDay() === 0;

const normalizarFechasInhabiles = (fechas, inicio, fin) =>
  [...new Set((Array.isArray(fechas) ? fechas : [])
    .map((fecha) => String(fecha || '').slice(0, 10))
    .filter((fecha) =>
      formatoFechaValido(fecha) &&
      fecha >= inicio &&
      fecha <= fin &&
      !esDomingo(fecha)
    ))].sort();

const resolverPeriodoSolicitado = async (client, datos) => {
  const inicio = String(datos?.fecha_inicio || '').slice(0, 10);
  const fin = String(datos?.fecha_fin || '').slice(0, 10);
  const id = datos?.id_semestre;

  if (!formatoFechaValido(inicio) || !formatoFechaValido(fin) || inicio > fin) {
    throw new Error('El periodo semestral seleccionado no es válido.');
  }

  const modo = await obtenerModo(client);

  if (modo === 'automatico') {
    const periodo = obtenerSemestreAutomatico(obtenerAhoraMexico().fecha);

    if (periodo.fecha_inicio !== inicio || periodo.fecha_fin !== fin) {
      throw new Error('El periodo no corresponde al calendario automático vigente.');
    }

    return periodo;
  }

  const result = await client.query(
    `SELECT id_semestre, nombre_semestre, fecha_inicio, fecha_fin, estado_activo
     FROM semestres
     WHERE estado_activo = true
       AND id_semestre = $1
       AND fecha_inicio = $2
       AND fecha_fin = $3
     LIMIT 1`,
    [Number(id), inicio, fin]
  );

  if (result.rows.length === 0) {
    throw new Error('No se encontró el periodo semestral seleccionado.');
  }

  return {
    ...result.rows[0],
    fecha_inicio: fechaSQL(result.rows[0].fecha_inicio),
    fecha_fin: fechaSQL(result.rows[0].fecha_fin),
    automatico: false,
  };
};

const obtenerFechasBloqueadasEnPeriodo = (bloqueos, inicio, fin) => {
  const fechas = new Set();

  bloqueos.forEach((bloqueo) => {
    const desde = fechaSQL(bloqueo.fecha_inicio) < inicio
      ? inicio
      : fechaSQL(bloqueo.fecha_inicio);
    const hasta = fechaSQL(bloqueo.fecha_fin) > fin
      ? fin
      : fechaSQL(bloqueo.fecha_fin);

    enumerarFechas(desde, hasta).forEach((fecha) => {
      if (!esDomingo(fecha)) fechas.add(fecha);
    });
  });

  return fechas;
};

const validarPeriodoEditable = async (client, periodo) => {
  const hoy = obtenerAhoraMexico().fecha;

  if (periodo.fecha_fin < hoy) {
    throw new Error('Los días inhábiles de periodos concluidos son de solo lectura.');
  }

  const modo = await obtenerModo(client);
  let periodos;

  if (modo === 'automatico') {
    periodos = [obtenerSemestreAutomatico(hoy)];
  } else {
    periodos = await obtenerSemestresActivos(client);
  }

  periodos.sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio));

  const actual = periodos.find(
    (item) => item.fecha_inicio <= hoy && item.fecha_fin >= hoy
  );
  const siguiente = periodos.find((item) => item.fecha_inicio > hoy);
  const permitidos = [actual, siguiente].filter(Boolean);

  const permitido = permitidos.some((item) =>
    String(item.id_semestre) === String(periodo.id_semestre) ||
    (item.fecha_inicio === periodo.fecha_inicio && item.fecha_fin === periodo.fecha_fin)
  );

  if (!permitido) {
    throw new Error(
      'Solo pueden modificarse los días inhábiles del semestre actual y del siguiente.'
    );
  }
};

// POST /api/admin/calendario/dias-inhabiles/previsualizar
router.post('/dias-inhabiles/previsualizar', async (req, res) => {
  try {
    const periodo = await resolverPeriodoSolicitado(pool, req.body || {});
    await validarPeriodoEditable(pool, periodo);

    const deseadas = normalizarFechasInhabiles(
      req.body?.fechas,
      periodo.fecha_inicio,
      periodo.fecha_fin
    );

    const bloqueos = await obtenerBloqueosActivos();
    const actuales = obtenerFechasBloqueadasEnPeriodo(
      bloqueos,
      periodo.fecha_inicio,
      periodo.fecha_fin
    );
    const agregadas = deseadas.filter((fecha) => !actuales.has(fecha));
    const reservaciones = await obtenerReservacionesPendientes();
    const agregadasSet = new Set(agregadas);
    const afectadas = reservaciones.filter((reservacion) =>
      agregadasSet.has(reservacion.fecha_reservada)
    );

    res.json({
      fechas_agregadas: agregadas,
      total_afectadas: afectadas.length,
      requiere_confirmacion: afectadas.length > 0,
      reservaciones_afectadas: afectadas.map(serializarAfectada),
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// PUT /api/admin/calendario/dias-inhabiles
router.put('/dias-inhabiles', async (req, res) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const periodo = await resolverPeriodoSolicitado(client, req.body || {});
    await validarPeriodoEditable(client, periodo);

    const deseadas = normalizarFechasInhabiles(
      req.body?.fechas,
      periodo.fecha_inicio,
      periodo.fecha_fin
    );
    const confirmar = req.body?.confirmar_cancelaciones === true;

    const bloqueosResult = await client.query(
      `SELECT id_bloqueo, fecha_inicio, fecha_fin, motivo, clave_admin_creador
       FROM bloqueos_calendario
       WHERE activo = true
         AND fecha_fin >= $1
         AND fecha_inicio <= $2
       ORDER BY fecha_inicio ASC
       FOR UPDATE`,
      [periodo.fecha_inicio, periodo.fecha_fin]
    );

    const bloqueos = bloqueosResult.rows.map((bloqueo) => ({
      ...bloqueo,
      fecha_inicio: fechaSQL(bloqueo.fecha_inicio),
      fecha_fin: fechaSQL(bloqueo.fecha_fin),
    }));
    const actuales = obtenerFechasBloqueadasEnPeriodo(
      bloqueos,
      periodo.fecha_inicio,
      periodo.fecha_fin
    );
    const agregadas = deseadas.filter((fecha) => !actuales.has(fecha));
    const agregadasSet = new Set(agregadas);

    const reservaciones = await obtenerReservacionesPendientes(client, true);
    const afectadas = reservaciones.filter((reservacion) =>
      agregadasSet.has(reservacion.fecha_reservada)
    );

    if (afectadas.length > 0 && !confirmar) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        codigo: 'RESERVACIONES_AFECTADAS',
        error: `Los días seleccionados tienen ${afectadas.length} reservación(es) pendiente(s).`,
        reservaciones_afectadas: afectadas.map(serializarAfectada),
      });
    }

    for (const bloqueo of bloqueos) {
      await client.query(
        `UPDATE bloqueos_calendario
         SET activo = false,
             actualizado_el = NOW()
         WHERE id_bloqueo = $1`,
        [bloqueo.id_bloqueo]
      );

      if (bloqueo.fecha_inicio < periodo.fecha_inicio) {
        await client.query(
          `INSERT INTO bloqueos_calendario
            (fecha_inicio, fecha_fin, motivo, clave_admin_creador)
           VALUES ($1, $2, $3, $4)`,
          [
            bloqueo.fecha_inicio,
            sumarDiasISO(periodo.fecha_inicio, -1),
            bloqueo.motivo,
            bloqueo.clave_admin_creador || req.administrador.clave_unica,
          ]
        );
      }

      if (bloqueo.fecha_fin > periodo.fecha_fin) {
        await client.query(
          `INSERT INTO bloqueos_calendario
            (fecha_inicio, fecha_fin, motivo, clave_admin_creador)
           VALUES ($1, $2, $3, $4)`,
          [
            sumarDiasISO(periodo.fecha_fin, 1),
            bloqueo.fecha_fin,
            bloqueo.motivo,
            bloqueo.clave_admin_creador || req.administrador.clave_unica,
          ]
        );
      }
    }

    for (const fecha of deseadas) {
      await client.query(
        `INSERT INTO bloqueos_calendario
          (fecha_inicio, fecha_fin, motivo, clave_admin_creador)
         VALUES ($1, $1, $2, $3)`,
        [
          fecha,
          'Día inhábil del periodo semestral.',
          req.administrador.clave_unica,
        ]
      );
    }

    const notificadas = await cancelarReservaciones(client, afectadas, {
      tipoCancelacion: 'dia_inhabil',
      motivo: 'La fecha fue declarada inhábil para el Sistema de Reservaciones del IMET.',
      claveAdmin: req.administrador.clave_unica,
      tituloNotificacion: 'Reservación cancelada por fecha inhábil',
      origen: 'dia_inhabil',
    });

    await client.query('COMMIT');

    res.json({
      mensaje:
        afectadas.length > 0
          ? 'Los días inhábiles se guardaron y las reservaciones afectadas fueron canceladas.'
          : 'Los días inhábiles se guardaron correctamente.',
      fechas: deseadas,
      reservaciones_canceladas: afectadas.length,
      notificaciones_creadas: notificadas,
      sin_aviso_automatico: afectadas.length - notificadas,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al guardar días inhábiles:', error.message);
    res.status(400).json({ error: error.message });
  } finally {
    client.release();
  }
});

// POST /api/admin/calendario/bloqueos/previsualizar
router.post('/bloqueos/previsualizar', async (req, res) => {
  const inicio = String(req.body?.fecha_inicio || '').slice(0, 10);
  const fin = String(req.body?.fecha_fin || '').slice(0, 10);
  const hoy = obtenerAhoraMexico().fecha;

  if (!formatoFechaValido(inicio) || !formatoFechaValido(fin)) {
    return res.status(400).json({ error: 'Las fechas deben usar el formato YYYY-MM-DD.' });
  }
  if (inicio > fin) {
    return res.status(400).json({ error: 'La fecha inicial no puede ser posterior a la final.' });
  }
  if (inicio < hoy) {
    return res.status(400).json({ error: 'No se pueden crear periodos inhábiles en fechas pasadas.' });
  }

  try {
    const reservaciones = await obtenerReservacionesPendientes();
    const afectadas = calcularAfectadasPorRango(reservaciones, inicio, fin);
    const ahora = obtenerAhoraMexico();
    const enCurso = afectadas.filter(
      (reservacion) =>
        reservacion.fecha_reservada === ahora.fecha &&
        reservacion.hora_inicio <= ahora.hora &&
        reservacion.hora_fin > ahora.hora
    ).length;

    res.json({
      total_afectadas: afectadas.length,
      reservaciones_en_curso: enCurso,
      requiere_confirmacion: afectadas.length > 0,
      reservaciones_afectadas: afectadas.map(serializarAfectada),
    });
  } catch (error) {
    console.error('Error al previsualizar bloqueo:', error.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

const guardarBloqueo = async (req, res) => {
  const idBloqueo = req.params.id ? Number(req.params.id) : null;
  const inicio = String(req.body?.fecha_inicio || '').slice(0, 10);
  const fin = String(req.body?.fecha_fin || '').slice(0, 10);
  const motivo = String(req.body?.motivo || '').trim();
  const confirmar = req.body?.confirmar_cancelaciones === true;
  const hoy = obtenerAhoraMexico().fecha;

  if (!formatoFechaValido(inicio) || !formatoFechaValido(fin)) {
    return res.status(400).json({ error: 'Las fechas deben usar el formato YYYY-MM-DD.' });
  }
  if (inicio > fin) {
    return res.status(400).json({ error: 'La fecha inicial no puede ser posterior a la final.' });
  }
  if (inicio < hoy) {
    return res.status(400).json({ error: 'No se pueden crear periodos inhábiles en fechas pasadas.' });
  }
  if (!motivo) {
    return res.status(400).json({ error: 'El motivo es requerido.' });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    if (idBloqueo) {
      const existe = await client.query(
        `SELECT id_bloqueo
         FROM bloqueos_calendario
         WHERE id_bloqueo = $1
           AND activo = true
         FOR UPDATE`,
        [idBloqueo]
      );

      if (existe.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'No se encontró el periodo inhábil.' });
      }
    }

    const reservaciones = await obtenerReservacionesPendientes(client, true);
    const afectadas = calcularAfectadasPorRango(reservaciones, inicio, fin);

    if (afectadas.length > 0 && !confirmar) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        codigo: 'RESERVACIONES_AFECTADAS',
        error:
          `La fecha o rango seleccionado tiene ${afectadas.length} reservación(es) pendiente(s).`,
        reservaciones_afectadas: afectadas.map(serializarAfectada),
      });
    }

    let bloqueo;

    if (idBloqueo) {
      const result = await client.query(
        `UPDATE bloqueos_calendario
         SET fecha_inicio = $2,
             fecha_fin = $3,
             motivo = $4,
             actualizado_el = NOW()
         WHERE id_bloqueo = $1
         RETURNING *`,
        [idBloqueo, inicio, fin, motivo]
      );
      bloqueo = result.rows[0];
    } else {
      const result = await client.query(
        `INSERT INTO bloqueos_calendario
          (fecha_inicio, fecha_fin, motivo, clave_admin_creador)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [inicio, fin, motivo, req.administrador.clave_unica]
      );
      bloqueo = result.rows[0];
    }

    const motivoCancelacion =
      `La fecha fue declarada inhábil para el Sistema de Reservaciones del IMET. ${motivo}`;

    const notificadas = await cancelarReservaciones(client, afectadas, {
      tipoCancelacion: 'dia_inhabil',
      motivo: motivoCancelacion,
      claveAdmin: req.administrador.clave_unica,
      idBloqueo: bloqueo.id_bloqueo,
      tituloNotificacion: 'Reservación cancelada por fecha inhábil',
      origen: 'dia_inhabil',
    });

    await client.query('COMMIT');

    res.status(idBloqueo ? 200 : 201).json({
      mensaje:
        afectadas.length > 0
          ? 'La fecha quedó inhabilitada y las reservaciones pendientes fueron canceladas.'
          : 'La fecha o rango quedó inhabilitado correctamente.',
      bloqueo: {
        ...bloqueo,
        fecha_inicio: fechaSQL(bloqueo.fecha_inicio),
        fecha_fin: fechaSQL(bloqueo.fecha_fin),
      },
      reservaciones_canceladas: afectadas.length,
      notificaciones_creadas: notificadas,
      sin_aviso_automatico: afectadas.length - notificadas,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al guardar periodo inhábil:', error.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  } finally {
    client.release();
  }
};

router.post('/bloqueos', guardarBloqueo);
router.put('/bloqueos/:id', guardarBloqueo);

// PATCH /api/admin/calendario/bloqueos/:id/desactivar
router.patch('/bloqueos/:id/desactivar', async (req, res) => {
  const id = Number(req.params.id);

  try {
    const result = await pool.query(
      `UPDATE bloqueos_calendario
       SET activo = false,
           actualizado_el = NOW()
       WHERE id_bloqueo = $1
         AND activo = true
       RETURNING id_bloqueo`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No se encontró el periodo inhábil.' });
    }

    res.json({
      mensaje:
        'El periodo volvió a estar habilitado. Las reservaciones canceladas anteriormente no se reactivarán.',
    });
  } catch (error) {
    console.error('Error al habilitar fecha:', error.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;

const express = require('express');
const router = express.Router();
const pool = require('../config/db');

const {
  parseHora,
  fechaSQL,
  obtenerAhoraMexico,
  reservacionConcluida,
  obtenerEstadoCalculado,
} = require('../utils/fechaMexico');

const {
  obtenerSemestreAutomatico,
  obtenerModoEfectivoBD,
} = require('../utils/calendario');

const HORAS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

const DIAS_SEMANA = [
  { key: 'lunes', nombre: 'Lunes', corto: 'Lu', offset: 0 },
  { key: 'martes', nombre: 'Martes', corto: 'Ma', offset: 1 },
  { key: 'miercoles', nombre: 'Miércoles', corto: 'Mi', offset: 2 },
  { key: 'jueves', nombre: 'Jueves', corto: 'Ju', offset: 3 },
  { key: 'viernes', nombre: 'Viernes', corto: 'Vi', offset: 4 },
  { key: 'sabado', nombre: 'Sábado', corto: 'Sa', offset: 5 },
];

const normalizarTexto = (texto) =>
  String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const bloqueTraslapa = (horaBloque, horaInicio, horaFin) => {
  const inicio = parseHora(horaInicio);
  const fin = parseHora(horaFin);

  if (inicio === null || fin === null) return false;

  const bloqueInicio = horaBloque;
  const bloqueFin = horaBloque + 1;

  return inicio < bloqueFin && fin > bloqueInicio;
};

const parseFechaUTC = (fecha) => new Date(`${fecha}T00:00:00Z`);

const formatFechaUTC = (date) => date.toISOString().slice(0, 10);

const sumarDias = (fecha, dias) => {
  const date = parseFechaUTC(fecha);
  date.setUTCDate(date.getUTCDate() + dias);
  return formatFechaUTC(date);
};

const obtenerLunesSemana = (fecha) => {
  const date = parseFechaUTC(fecha);
  const dia = date.getUTCDay(); // domingo = 0, lunes = 1...
  const diferencia = dia === 0 ? -6 : 1 - dia;

  return sumarDias(fecha, diferencia);
};

const calcularEtiquetaSemestre = (fecha) => {
  const [anio, mesTexto] = fecha.split('-');
  const year = parseInt(anio, 10);
  const mes = parseInt(mesTexto, 10);

  if (mes >= 1 && mes <= 6) {
    return `Semestre ${year - 1}-${year}/II`;
  }

  return `Semestre ${year}-${year + 1}/I`;
};

const diaIncluidoEnHorarioFijo = (diasClase, nombreDia) => {
  const dias = normalizarTexto(diasClase);
  const dia = normalizarTexto(nombreDia);

  return dias.includes(dia);
};

// POST /api/admin/verificar
// Comprueba el permiso y actualiza el nombre oficial cuando inicia sesión.
router.post('/verificar', async (req, res) => {
  const claveUnica = String(req.body?.clave_unica || '').trim();
  const nombre = String(req.body?.nombre || '').trim();

  if (!claveUnica) {
    return res.status(400).json({
      error: 'La clave única es requerida',
    });
  }

  try {
    const result = await pool.query(
      `UPDATE administradores
       SET nombre = CASE
         WHEN $2 <> '' THEN $2
         ELSE nombre
       END
       WHERE clave_unica = $1
         AND activo = true
       RETURNING id_admin, clave_unica, nombre, activo`,
      [claveUnica, nombre]
    );

    res.json({
      esAdmin: result.rows.length > 0,
      admin: result.rows[0] || null,
    });
  } catch (err) {
    console.error(
      'Error al verificar administrador:',
      err.message
    );

    res.status(500).json({
      error: 'Error interno del servidor',
    });
  }
});

// Compatibilidad temporal con el endpoint anterior.
router.get('/verificar/:claveUnica', async (req, res) => {
  const claveUnica = String(
    req.params.claveUnica || ''
  ).trim();

  try {
    const result = await pool.query(
      `SELECT id_admin, clave_unica, nombre, activo
       FROM administradores
       WHERE clave_unica = $1
         AND activo = true
       LIMIT 1`,
      [claveUnica]
    );

    res.json({
      esAdmin: result.rows.length > 0,
      admin: result.rows[0] || null,
    });
  } catch (err) {
    console.error(
      'Error al verificar administrador:',
      err.message
    );

    res.status(500).json({
      error: 'Error interno del servidor',
    });
  }
});

// Protege todas las rutas administrativas colocadas
// después de este punto.
const requerirAdministradorActivo = async (
  req,
  res,
  next
) => {
  const claveUnica = String(
    req.get('x-admin-clave') || ''
  ).trim();

  if (!claveUnica) {
    return res.status(401).json({
      codigo: 'ADMIN_KEY_REQUIRED',
      error: 'No se recibió la clave del administrador',
    });
  }

  try {
    const result = await pool.query(
      `SELECT id_admin, clave_unica, nombre, activo
       FROM administradores
       WHERE clave_unica = $1
         AND activo = true
       LIMIT 1`,
      [claveUnica]
    );

    if (result.rows.length === 0) {
      return res.status(403).json({
        codigo: 'ADMIN_REVOKED',
        error:
          'Tus permisos de administrador ya no están activos',
      });
    }

    req.administrador = result.rows[0];
    next();
  } catch (err) {
    console.error(
      'Error al validar permisos administrativos:',
      err.message
    );

    res.status(500).json({
      error: 'Error interno del servidor',
    });
  }
};

router.use(requerirAdministradorActivo);

// GET /api/admin/agenda-semanal?id_espacio=1&fecha=2026-06-18
router.get('/agenda-semanal', async (req, res) => {
  const {
    id_espacio,
    fecha,
    id_semestre,
    semestre_inicio,
    semestre_fin,
  } = req.query;

  if (!id_espacio || !fecha) {
    return res.status(400).json({
      error: 'Se requiere id_espacio y fecha',
    });
  }

  try {
    const lunes = obtenerLunesSemana(fecha);
    const sabado = sumarDias(lunes, 5);

    const bloqueosResult = await pool.query(
      `SELECT id_bloqueo, fecha_inicio, fecha_fin, motivo
      FROM bloqueos_calendario
      WHERE activo = true
        AND fecha_fin >= $1
        AND fecha_inicio <= $2`,
      [lunes, sabado]
    );

    const dias = DIAS_SEMANA.map((dia) => ({
      ...dia,
      fecha: sumarDias(lunes, dia.offset),
    }));

    const semestreResult = await pool.query(
      `SELECT id_semestre, fecha_inicio, fecha_fin, estado_activo
       FROM semestres
       WHERE estado_activo = true
         AND fecha_inicio <= $1
         AND fecha_fin >= $1
       ORDER BY fecha_inicio DESC
       LIMIT 1`,
      [fecha]
    );

    const semestreDefinido = semestreResult.rows[0] || null;

    const reservacionesResult = await pool.query(
      `SELECT
         folio_publico,
         fecha_reservada,
         TO_CHAR(hora_inicio, 'HH24:MI') AS hora_inicio,
         TO_CHAR(hora_fin, 'HH24:MI') AS hora_fin,
         nombre_solicitante,
         nombre_responsable
       FROM reservaciones
       WHERE id_espacio = $1
         AND fecha_reservada >= $2
         AND fecha_reservada <= $3
         AND estado_reservacion = 'activa'`,
      [id_espacio, lunes, sabado]
    );

    const idSemestreNumerico = /^\d+$/.test(String(id_semestre || ''))
      ? Number(id_semestre)
      : null;
    const limitesSemestreValidos =
      /^\d{4}-\d{2}-\d{2}$/.test(String(semestre_inicio || '')) &&
      /^\d{4}-\d{2}-\d{2}$/.test(String(semestre_fin || ''));

    let filtroSemestre = `s.fecha_inicio <= $3 AND s.fecha_fin >= $2`;
    let parametrosHorarios = [id_espacio, lunes, sabado];

    if (idSemestreNumerico) {
      // Al seleccionar un semestre almacenado en la base de datos solo se
      // necesitan dos parámetros. Antes se utilizaba $4 dejando $2 y $3 sin
      // referencia, lo que provocaba un error de PostgreSQL al cargar la agenda.
      filtroSemestre = `hf.id_semestre = $2`;
      parametrosHorarios = [id_espacio, idSemestreNumerico];
    } else if (limitesSemestreValidos) {
      // Los periodos automáticos no tienen un id numérico. Se recuperan los
      // horarios de cualquier semestre de la base que se traslape con el rango
      // automático seleccionado.
      filtroSemestre = `s.fecha_inicio <= $3 AND s.fecha_fin >= $2`;
      parametrosHorarios = [id_espacio, semestre_inicio, semestre_fin];
    }

    const horariosFijosResult = await pool.query(
      `SELECT
         hf.id_horario_fijo,
         hf.dias_clase,
         TO_CHAR(hf.hora_inicio, 'HH24:MI') AS hora_inicio,
         TO_CHAR(hf.hora_fin, 'HH24:MI') AS hora_fin,
         s.fecha_inicio,
         s.fecha_fin
       FROM horarios_fijos hf
       INNER JOIN semestres s
         ON s.id_semestre = hf.id_semestre
       WHERE hf.id_espacio = $1
         AND ${filtroSemestre}`,
      parametrosHorarios
    );

    const celdas = {};

    dias.forEach((dia) => {
      celdas[dia.fecha] = {};

      const bloqueoDia = bloqueosResult.rows.find((bloqueo) => {
        const inicio = fechaSQL(bloqueo.fecha_inicio);
        const fin = fechaSQL(bloqueo.fecha_fin);
        return dia.fecha >= inicio && dia.fecha <= fin;
      });

      HORAS.forEach((hora) => {
        if (bloqueoDia) {
          celdas[dia.fecha][hora] = {
            estado: 'inhabil',
            texto: 'Inhábil',
            detalle: {
              motivo: bloqueoDia.motivo,
            },
          };

          return;
        }
        
        const reservacion = reservacionesResult.rows.find((r) => {
          return (
            fechaSQL(r.fecha_reservada) === dia.fecha &&
            bloqueTraslapa(hora, r.hora_inicio, r.hora_fin)
          );
        });

        if (reservacion) {
          const concluida = reservacionConcluida(
            reservacion.fecha_reservada,
            reservacion.hora_fin
          );

          celdas[dia.fecha][hora] = {
            estado: concluida ? 'concluida' : 'reservado',
            texto: concluida ? 'Concluida' : 'Reservado',
            detalle: {
              folio: reservacion.folio_publico,
              solicitante: reservacion.nombre_solicitante,
              responsable: reservacion.nombre_responsable,
              hora_inicio: reservacion.hora_inicio,
              hora_fin: reservacion.hora_fin,
            },
          };

          return;
        }

        const horarioFijo = horariosFijosResult.rows.find((hf) => {
          const inicioSemestre = fechaSQL(hf.fecha_inicio);
          const finSemestre = fechaSQL(hf.fecha_fin);

          return (
            dia.fecha >= inicioSemestre &&
            dia.fecha <= finSemestre &&
            diaIncluidoEnHorarioFijo(hf.dias_clase, dia.nombre) &&
            bloqueTraslapa(hora, hf.hora_inicio, hf.hora_fin)
          );
        });

        if (horarioFijo) {
          celdas[dia.fecha][hora] = {
            estado: 'fijo',
            texto: 'Fijo',
            detalle: {
              dias_clase: horarioFijo.dias_clase,
              hora_inicio: horarioFijo.hora_inicio,
              hora_fin: horarioFijo.hora_fin,
            },
          };

          return;
        }

        celdas[dia.fecha][hora] = {
          estado: 'libre',
          texto: 'Libre',
          detalle: null,
        };
      });
    });

    res.json({
      id_espacio: Number(id_espacio),
      fechaReferencia: fecha,
      lunes,
      sabado,
      dias,
      horas: HORAS,
      semestre: {
        definidoEnBD: Boolean(semestreDefinido),
        etiqueta: calcularEtiquetaSemestre(fecha),
        fecha_inicio: semestreDefinido ? fechaSQL(semestreDefinido.fecha_inicio) : null,
        fecha_fin: semestreDefinido ? fechaSQL(semestreDefinido.fecha_fin) : null,
      },
      celdas,
    });
  } catch (err) {
    console.error('Error al obtener agenda por semana:', err.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ===============================
// GESTIÓN DE ESPACIOS Y HORARIOS FIJOS
// ===============================

const DIAS_HORARIO_FIJO = [
  { nombre: 'Lunes', iso: 1 },
  { nombre: 'Martes', iso: 2 },
  { nombre: 'Miércoles', iso: 3 },
  { nombre: 'Jueves', iso: 4 },
  { nombre: 'Viernes', iso: 5 },
  { nombre: 'Sábado', iso: 6 },
];

const horaTexto = (hora) => `${String(hora).padStart(2, '0')}:00`;

const normalizarNombreSemestre = (nombre, fechaInicio) => {
  const texto = String(nombre || '').trim();
  if (texto) {
    return texto
      .replace(/\s*-\s*/g, '-')
      .replace(/\s*\/\s*/g, '/')
      .replace(/^Semestre\s+/i, '');
  }

  return calcularEtiquetaSemestre(fechaInicio).replace(/^Semestre\s+/i, '');
};

const obtenerPeriodosHorario = async (client) => {
  const hoy = obtenerAhoraMexico().fecha;
  const modo = await obtenerModoEfectivoBD(client);
  let periodos = [];

  if (modo === 'automatico') {
    const automatico = obtenerSemestreAutomatico(hoy);

    let actualResult = await client.query(
      `SELECT id_semestre, nombre_semestre, fecha_inicio, fecha_fin, estado_activo
       FROM semestres
       WHERE fecha_inicio = $1
         AND fecha_fin = $2
       ORDER BY estado_activo DESC, id_semestre DESC
       LIMIT 1`,
      [automatico.fecha_inicio, automatico.fecha_fin]
    );

    if (actualResult.rows.length === 0) {
      actualResult = await client.query(
        `INSERT INTO semestres
          (nombre_semestre, fecha_inicio, fecha_fin, estado_activo, actualizado_el)
         VALUES ($1, $2, $3, true, NOW())
         RETURNING id_semestre, nombre_semestre, fecha_inicio, fecha_fin, estado_activo`,
        [automatico.nombre_semestre, automatico.fecha_inicio, automatico.fecha_fin]
      );
    } else if (
      actualResult.rows[0].estado_activo !== true ||
      !actualResult.rows[0].nombre_semestre
    ) {
      actualResult = await client.query(
        `UPDATE semestres
         SET nombre_semestre = $2,
             estado_activo = true,
             actualizado_el = NOW()
         WHERE id_semestre = $1
         RETURNING id_semestre, nombre_semestre, fecha_inicio, fecha_fin, estado_activo`,
        [actualResult.rows[0].id_semestre, automatico.nombre_semestre]
      );
    }

    const actual = {
      ...actualResult.rows[0],
      fecha_inicio: fechaSQL(actualResult.rows[0].fecha_inicio),
      fecha_fin: fechaSQL(actualResult.rows[0].fecha_fin),
      automatico: true,
    };

    const pasadosResult = await client.query(
      `SELECT
         s.id_semestre,
         s.nombre_semestre,
         s.fecha_inicio,
         s.fecha_fin,
         s.estado_activo,
         (SELECT COUNT(*)::int
          FROM horarios_fijos hf
          WHERE hf.id_semestre = s.id_semestre) AS total_horarios
       FROM semestres s
       WHERE s.fecha_fin < $1
       ORDER BY s.fecha_inicio ASC, total_horarios DESC, s.id_semestre ASC`,
      [automatico.fecha_inicio]
    );

    const vistos = new Set();
    periodos = pasadosResult.rows
      .map((semestre) => ({
        ...semestre,
        fecha_inicio: fechaSQL(semestre.fecha_inicio),
        fecha_fin: fechaSQL(semestre.fecha_fin),
        automatico: false,
      }))
      .filter((semestre) => {
        const clave = `${semestre.fecha_inicio}|${semestre.fecha_fin}`;
        if (vistos.has(clave)) return false;
        vistos.add(clave);
        return true;
      });
    periodos.push(actual);
  } else {
    const result = await client.query(
      `SELECT id_semestre, nombre_semestre, fecha_inicio, fecha_fin, estado_activo
       FROM semestres
       WHERE estado_activo = true
          OR fecha_fin < $1
       ORDER BY fecha_inicio ASC, id_semestre ASC`,
      [hoy]
    );

    periodos = result.rows.map((semestre) => ({
      ...semestre,
      fecha_inicio: fechaSQL(semestre.fecha_inicio),
      fecha_fin: fechaSQL(semestre.fecha_fin),
      automatico: false,
    }));
  }

  periodos.sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio));
  const actual = periodos.find(
    (periodo) => periodo.fecha_inicio <= hoy && periodo.fecha_fin >= hoy
  );
  const siguiente = periodos.find((periodo) => periodo.fecha_inicio > hoy);

  return {
    modo,
    hoy,
    periodos: periodos.map((periodo) => {
      const estado =
        periodo.fecha_fin < hoy
          ? 'concluido'
          : periodo.fecha_inicio > hoy
            ? 'futuro'
            : 'actual';

      return {
        ...periodo,
        nombre_semestre: normalizarNombreSemestre(
          periodo.nombre_semestre,
          periodo.fecha_inicio
        ),
        etiqueta: `Semestre ${normalizarNombreSemestre(
          periodo.nombre_semestre,
          periodo.fecha_inicio
        )}`,
        estado,
        editable:
          Number(periodo.id_semestre) === Number(actual?.id_semestre) ||
          Number(periodo.id_semestre) === Number(siguiente?.id_semestre),
      };
    }),
  };
};


const seleccionarPeriodoHorario = (periodos, idSolicitado, hoy) => {
  if (idSolicitado) {
    const encontrado = periodos.find(
      (periodo) => String(periodo.id_semestre) === String(idSolicitado)
    );
    if (encontrado) return encontrado;
  }

  return (
    periodos.find(
      (periodo) => periodo.fecha_inicio <= hoy && periodo.fecha_fin >= hoy
    ) ||
    periodos.find((periodo) => periodo.fecha_inicio > hoy) ||
    periodos[periodos.length - 1] ||
    null
  );
};

const crearMapaBloqueadosDesdeBD = (horariosFijos) => {
  const bloqueados = [];

  horariosFijos.forEach((hf) => {
    DIAS_HORARIO_FIJO.forEach((dia) => {
      if (!diaIncluidoEnHorarioFijo(hf.dias_clase, dia.nombre)) return;

      HORAS.forEach((hora) => {
        if (bloqueTraslapa(hora, hf.hora_inicio, hf.hora_fin)) {
          bloqueados.push({
            dia: dia.nombre,
            hora,
          });
        }
      });
    });
  });

  return bloqueados;
};

// GET /api/admin/espacios
router.get('/espacios', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id_espacio, nombre_espacio, estado_espacio
       FROM espacios
       WHERE estado_espacio = 'activo'
       ORDER BY LOWER(nombre_espacio) ASC, id_espacio ASC`
    );

    res.json(result.rows);
  } catch (err) {
    console.error('Error al obtener espacios:', err.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /api/admin/espacios
router.post('/espacios', async (req, res) => {
  const { nombre_espacio } = req.body;

  const nombre = String(nombre_espacio || '').trim();

  if (!nombre) {
    return res.status(400).json({ error: 'El nombre del espacio es requerido' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO espacios (nombre_espacio, estado_espacio)
       VALUES ($1, 'activo')
       RETURNING id_espacio, nombre_espacio, estado_espacio`,
      [nombre]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Error al crear espacio:', err.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PATCH /api/admin/espacios/:id/nombre
router.patch('/espacios/:id/nombre', async (req, res) => {
  const { id } = req.params;
  const { nombre_espacio } = req.body;

  const nombre = String(nombre_espacio || '').trim();

  if (!nombre) {
    return res.status(400).json({ error: 'El nombre del espacio no puede estar vacío' });
  }

  try {
    const result = await pool.query(
      `UPDATE espacios
       SET nombre_espacio = $1,
           actualizado_el = NOW()
       WHERE id_espacio = $2
         AND estado_espacio = 'activo'
       RETURNING id_espacio, nombre_espacio, estado_espacio`,
      [nombre, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No se encontró un espacio activo con ese ID' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error al cambiar nombre del espacio:', err.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PATCH /api/admin/espacios/:id/desactivar
router.patch('/espacios/:id/desactivar', async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `UPDATE espacios
       SET estado_espacio = 'inactivo',
           actualizado_el = NOW()
       WHERE id_espacio = $1
         AND estado_espacio = 'activo'
       RETURNING id_espacio, nombre_espacio, estado_espacio`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No se encontró un espacio activo con ese ID' });
    }

    res.json({
      mensaje: 'Espacio desactivado correctamente',
      espacio: result.rows[0],
    });
  } catch (err) {
    console.error('Error al desactivar espacio:', err.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/admin/espacios/:id/horarios-fijos
router.get('/espacios/:id/horarios-fijos', async (req, res) => {
  const { id } = req.params;
  const idSemestreSolicitado = req.query.id_semestre;
  const client = await pool.connect();

  try {
    const espacioResult = await client.query(
      `SELECT id_espacio, nombre_espacio, estado_espacio
       FROM espacios
       WHERE id_espacio = $1
         AND estado_espacio = 'activo'`,
      [id]
    );

    if (espacioResult.rows.length === 0) {
      return res.status(404).json({ error: 'No se encontró un espacio activo con ese ID' });
    }

    const { modo, hoy, periodos } = await obtenerPeriodosHorario(client);
    const semestre = seleccionarPeriodoHorario(
      periodos,
      idSemestreSolicitado,
      hoy
    );

    if (!semestre) {
      return res.status(404).json({
        error: 'No hay periodos semestrales disponibles para consultar.',
      });
    }

    const horariosResult = await client.query(
      `SELECT
         id_horario_fijo,
         dias_clase,
         TO_CHAR(hora_inicio, 'HH24:MI') AS hora_inicio,
         TO_CHAR(hora_fin, 'HH24:MI') AS hora_fin
       FROM horarios_fijos
       WHERE id_espacio = $1
         AND id_semestre = $2`,
      [id, semestre.id_semestre]
    );

    res.json({
      espacio: espacioResult.rows[0],
      modo,
      hoy,
      semestres: periodos,
      semestre,
      dias: DIAS_HORARIO_FIJO.map((d) => d.nombre),
      horas: HORAS,
      bloqueados: crearMapaBloqueadosDesdeBD(horariosResult.rows),
    });
  } catch (err) {
    console.error('Error al obtener horarios fijos:', err.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  } finally {
    client.release();
  }
});

// PUT /api/admin/espacios/:id/horarios-fijos
router.put('/espacios/:id/horarios-fijos', async (req, res) => {
  const { id } = req.params;
  const { id_semestre, bloqueados } = req.body;

  if (!Array.isArray(bloqueados)) {
    return res.status(400).json({ error: 'La lista de horarios bloqueados es inválida' });
  }

  if (!id_semestre) {
    return res.status(400).json({ error: 'Selecciona el semestre que deseas modificar' });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const espacioResult = await client.query(
      `SELECT id_espacio, nombre_espacio
       FROM espacios
       WHERE id_espacio = $1
         AND estado_espacio = 'activo'`,
      [id]
    );

    if (espacioResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'No se encontró un espacio activo con ese ID' });
    }

    const { periodos } = await obtenerPeriodosHorario(client);
    const semestre = periodos.find(
      (periodo) => String(periodo.id_semestre) === String(id_semestre)
    );

    if (!semestre) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'No se encontró el semestre seleccionado' });
    }

    if (!semestre.editable) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        error: 'Los horarios fijos de este semestre son de solo lectura.',
      });
    }

    for (const bloque of bloqueados) {
      const dia = DIAS_HORARIO_FIJO.find((d) => d.nombre === bloque.dia);
      const hora = Number(bloque.hora);

      if (!dia || !HORAS.includes(hora)) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Uno de los bloques enviados es inválido' });
      }

      const horaInicio = horaTexto(hora);
      const horaFin = horaTexto(hora + 1);

      const conflicto = await client.query(
        `SELECT
           folio_publico,
           fecha_reservada,
           TO_CHAR(hora_inicio, 'HH24:MI') AS hora_inicio,
           TO_CHAR(hora_fin, 'HH24:MI') AS hora_fin,
           nombre_solicitante
         FROM reservaciones
         WHERE id_espacio = $1
           AND estado_reservacion = 'activa'
           AND fecha_reservada >= $2
           AND fecha_reservada <= $3
           AND EXTRACT(ISODOW FROM fecha_reservada)::int = $4
           AND hora_inicio < $6::time
           AND hora_fin > $5::time
         LIMIT 1`,
        [
          id,
          semestre.fecha_inicio,
          semestre.fecha_fin,
          dia.iso,
          horaInicio,
          horaFin,
        ]
      );

      if (conflicto.rows.length > 0) {
        await client.query('ROLLBACK');
        const reservacion = conflicto.rows[0];

        return res.status(409).json({
          error: `No se puede bloquear ${bloque.dia} ${horaInicio}-${horaFin} porque ya existe una reservación activa en ese horario.`,
          conflicto: reservacion,
        });
      }
    }

    await client.query(
      `DELETE FROM horarios_fijos
       WHERE id_espacio = $1
         AND id_semestre = $2`,
      [id, semestre.id_semestre]
    );

    for (const bloque of bloqueados) {
      const hora = Number(bloque.hora);

      await client.query(
        `INSERT INTO horarios_fijos
          (id_espacio, id_semestre, dias_clase, hora_inicio, hora_fin)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          id,
          semestre.id_semestre,
          bloque.dia,
          horaTexto(hora),
          horaTexto(hora + 1),
        ]
      );
    }

    await client.query('COMMIT');

    res.json({
      mensaje: 'Horarios fijos actualizados correctamente',
      espacio: espacioResult.rows[0],
      semestre,
      bloqueados,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al guardar horarios fijos:', err.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  } finally {
    client.release();
  }
});

// GET /api/admin/historial-reservaciones
router.get('/historial-reservaciones', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         r.folio_publico,
         r.nombre_solicitante,
         r.nombre_responsable,

         COALESCE(
           e.nombre_espacio,
           'Espacio no disponible'
         ) AS nombre_espacio,

         r.fecha_reservada,

         TO_CHAR(
           r.fecha_reservada,
           'DD/MM/YYYY'
         ) AS fecha_reservada_texto,

         TO_CHAR(
           r.hora_inicio,
           'HH24:MI'
         ) AS hora_inicio,

         TO_CHAR(
           r.hora_fin,
           'HH24:MI'
         ) AS hora_fin,

         r.estado_reservacion,

         r.creado_el,

         TO_CHAR(
           r.creado_el,
           'DD/MM/YYYY'
         ) AS fecha_creacion,

         TO_CHAR(
           r.creado_el,
           'HH24:MI'
         ) AS hora_creacion,

         r.fecha_cancelacion,

         CASE
           WHEN r.fecha_cancelacion IS NULL
             THEN NULL
           ELSE TO_CHAR(
             r.fecha_cancelacion,
             'DD/MM/YYYY'
           )
         END AS fecha_cancelacion_texto,

         CASE
           WHEN r.fecha_cancelacion IS NULL
             THEN NULL
           ELSE TO_CHAR(
             r.fecha_cancelacion,
             'HH24:MI'
           )
         END AS hora_cancelacion

       FROM reservaciones r

       LEFT JOIN espacios e
         ON e.id_espacio = r.id_espacio

       ORDER BY
         r.creado_el DESC,
         r.folio DESC`
    );

    const reservaciones = result.rows.map((reservacion) => ({
      ...reservacion,
      estado_calculado: obtenerEstadoCalculado(reservacion),
    }));

    res.json(reservaciones);
  } catch (error) {
    console.error(
      'Error al obtener historial de reservaciones:',
      error.message
    );

    res.status(500).json({
      error: 'Error interno del servidor',
    });
  }
});

// ===============================
// GESTIÓN DE ADMINISTRADORES
// ===============================

// GET /api/admin/administradores
router.get('/administradores', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         id_admin,
         clave_unica,
         nombre,
         activo,
         creado_el
       FROM administradores
       WHERE activo = true
       ORDER BY
         CASE
           WHEN clave_unica = $1 THEN 0
           ELSE 1
         END,
         COALESCE(nombre, ''),
         clave_unica`,
      [req.administrador.clave_unica]
    );

    res.json(
      result.rows.map((admin) => ({
        ...admin,

        nombre_pendiente:
          !admin.nombre ||
          !admin.nombre.trim(),

        es_actual:
          admin.clave_unica ===
          req.administrador.clave_unica,
      }))
    );
  } catch (err) {
    console.error(
      'Error al obtener administradores:',
      err.message
    );

    res.status(500).json({
      error: 'Error interno del servidor',
    });
  }
});

// POST /api/admin/administradores
router.post('/administradores', async (req, res) => {
  const claveUnica = String(
    req.body?.clave_unica || ''
  ).trim();

  if (!/^[A-Za-z0-9]{1,20}$/.test(claveUnica)) {
    return res.status(400).json({
      codigo: 'INVALID_ADMIN_KEY',
      error:
        'Ingresa una clave válida de hasta 20 caracteres',
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const existente = await client.query(
      `SELECT id_admin, clave_unica, nombre, activo
       FROM administradores
       WHERE clave_unica = $1
       FOR UPDATE`,
      [claveUnica]
    );

    let administrador;
    let reactivado = false;

    if (existente.rows.length > 0) {
      if (existente.rows[0].activo) {
        await client.query('ROLLBACK');

        return res.status(409).json({
          codigo: 'ADMIN_ALREADY_ACTIVE',
          error:
            'Esta clave ya pertenece a un administrador activo',
        });
      }

      const actualizado = await client.query(
        `UPDATE administradores
         SET activo = true
         WHERE clave_unica = $1
         RETURNING
           id_admin,
           clave_unica,
           nombre,
           activo,
           creado_el`,
        [claveUnica]
      );

      administrador = actualizado.rows[0];
      reactivado = true;
    } else {
      const creado = await client.query(
        `INSERT INTO administradores
          (clave_unica, nombre, activo)
         VALUES ($1, NULL, true)
         RETURNING
           id_admin,
           clave_unica,
           nombre,
           activo,
           creado_el`,
        [claveUnica]
      );

      administrador = creado.rows[0];
    }

    await client.query('COMMIT');

    res.status(reactivado ? 200 : 201).json({
      mensaje: reactivado
        ? 'Administrador reactivado correctamente'
        : 'Administrador agregado correctamente',

      administrador: {
        ...administrador,

        nombre_pendiente:
          !administrador.nombre ||
          !administrador.nombre.trim(),

        es_actual:
          administrador.clave_unica ===
          req.administrador.clave_unica,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');

    console.error(
      'Error al agregar administrador:',
      err.message
    );

    if (err.code === '23505') {
      return res.status(409).json({
        codigo: 'ADMIN_ALREADY_EXISTS',
        error: 'La clave ya está registrada',
      });
    }

    res.status(500).json({
      error: 'Error interno del servidor',
    });
  } finally {
    client.release();
  }
});

// PATCH /api/admin/administradores/:claveUnica/desactivar
router.patch(
  '/administradores/:claveUnica/desactivar',
  async (req, res) => {
    const claveObjetivo = String(
      req.params.claveUnica || ''
    ).trim();

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      /*
       * Bloquea todos los administradores activos.
       * Esto impide que dos eliminaciones simultáneas
       * dejen el sistema sin administradores.
       */
      const activos = await client.query(
        `SELECT
           id_admin,
           clave_unica,
           nombre,
           activo
         FROM administradores
         WHERE activo = true
         ORDER BY id_admin
         FOR UPDATE`
      );

      const objetivo = activos.rows.find(
        (admin) =>
          admin.clave_unica === claveObjetivo
      );

      if (!objetivo) {
        await client.query('ROLLBACK');

        return res.status(404).json({
          codigo: 'ADMIN_NOT_FOUND',
          error:
            'No se encontró un administrador activo con esa clave',
        });
      }

      if (activos.rows.length <= 1) {
        await client.query('ROLLBACK');

        return res.status(409).json({
          codigo: 'LAST_ADMIN',
          error:
            'No puedes eliminar al último administrador activo',
        });
      }

      const actualizado = await client.query(
        `UPDATE administradores
         SET activo = false
         WHERE clave_unica = $1
           AND activo = true
         RETURNING
           id_admin,
           clave_unica,
           nombre,
           activo`,
        [claveObjetivo]
      );

      await client.query('COMMIT');

      const autoEliminacion =
        claveObjetivo ===
        req.administrador.clave_unica;

      res.json({
        mensaje: autoEliminacion
          ? 'Tus permisos de administrador fueron retirados'
          : 'Administrador eliminado correctamente',

        auto_eliminacion: autoEliminacion,
        administrador: actualizado.rows[0],
      });
    } catch (err) {
      await client.query('ROLLBACK');

      console.error(
        'Error al eliminar administrador:',
        err.message
      );

      res.status(500).json({
        error: 'Error interno del servidor',
      });
    } finally {
      client.release();
    }
  }
);

module.exports = router;
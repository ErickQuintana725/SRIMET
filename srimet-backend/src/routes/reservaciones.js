const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const pool = require('../config/db');

const {
  obtenerEstadoCalculado,
  reservacionConcluida,
} = require('../utils/fechaMexico');

const {
  validarFechaReservableBD,
} = require('../utils/calendario');

const FORMATO_CLAVE = /^[A-Z]{2}-\d{6}$/;

const generarCandidatoClave = () => {
  const letras = Array.from({ length: 2 }, () =>
    String.fromCharCode(65 + crypto.randomInt(0, 26))
  ).join('');

  const numeros = String(
    crypto.randomInt(0, 1_000_000)
  ).padStart(6, '0');

  return `${letras}-${numeros}`;
};

const asignarClavePublicaUnica = async (
  client,
  folioInterno
) => {
  for (let intento = 0; intento < 20; intento += 1) {
    const clave = generarCandidatoClave();

    try {
      await client.query(
        `UPDATE reservaciones
         SET folio_publico = $1
         WHERE folio = $2`,
        [clave, folioInterno]
      );

      return clave;
    } catch (error) {
      // 23505 = violación de restricción UNIQUE.
      // Si casualmente se repite una clave, genera otra.
      if (error.code === '23505') {
        continue;
      }

      throw error;
    }
  }

  throw new Error(
    'No fue posible generar una clave pública única'
  );
};

const normalizarClave = (valor) =>
  String(valor || '').trim().toUpperCase();

// POST /api/reservaciones
router.post('/', async (req, res) => {
  const {
    id_espacio,
    fecha_reservada,
    hora_inicio,
    hora_fin,
    nombre_solicitante,
    nombre_responsable,
    clave_solicitante,
  } = req.body;

  if (
    !id_espacio ||
    !fecha_reservada ||
    !hora_inicio ||
    !hora_fin ||
    !nombre_solicitante ||
    !nombre_responsable
  ) {
    return res.status(400).json({
      error: 'Todos los campos son requeridos',
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const validacionFecha = await validarFechaReservableBD(
      client,
      fecha_reservada
    );

    if (!validacionFecha.permitida) {
      await client.query('ROLLBACK');

      return res.status(409).json({
        codigo: validacionFecha.codigo,
        error: validacionFecha.motivo,
      });
    }

    const traslape = await client.query(
      `SELECT folio
       FROM reservaciones
       WHERE id_espacio = $1
         AND fecha_reservada = $2
         AND estado_reservacion = 'activa'
         AND hora_inicio < $4
         AND hora_fin > $3`,
      [
        id_espacio,
        fecha_reservada,
        hora_inicio,
        hora_fin,
      ]
    );

    if (traslape.rows.length > 0) {
      await client.query('ROLLBACK');

      return res.status(409).json({
        error: 'El horario seleccionado ya está ocupado',
      });
    }

    const result = await client.query(
      `INSERT INTO reservaciones
        (
          id_espacio,
          fecha_reservada,
          hora_inicio,
          hora_fin,
          nombre_solicitante,
          nombre_responsable,
          clave_solicitante
        )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING folio`,
      [
        id_espacio,
        fecha_reservada,
        hora_inicio,
        hora_fin,
        nombre_solicitante,
        nombre_responsable,
        String(clave_solicitante || '').trim() || null,
      ]
    );

    const folioInterno = result.rows[0].folio;

    const clavePublica =
      await asignarClavePublicaUnica(
        client,
        folioInterno
      );

    await client.query('COMMIT');

    res.status(201).json({
      folio: folioInterno,
      folio_publico: clavePublica,
      mensaje: 'Reservación creada exitosamente',
    });
  } catch (error) {
    await client.query('ROLLBACK');

    console.error(
      'Error al crear reservación:',
      error.message
    );

    res.status(500).json({
      error: 'Error interno del servidor',
    });
  } finally {
    client.release();
  }
});

// GET /api/reservaciones?solicitante=Nombre
// Devuelve únicamente reservaciones que aún pueden cancelarse.
router.get('/', async (req, res) => {
  const { solicitante } = req.query;

  if (!solicitante) {
    return res.status(400).json({
      error: 'Debes proporcionar el nombre del solicitante',
    });
  }

  try {
    const result = await pool.query(
      `SELECT
         r.folio_publico,
         e.nombre_espacio,
         r.fecha_reservada,
         TO_CHAR(r.hora_inicio, 'HH24:MI') AS hora_inicio,
         TO_CHAR(r.hora_fin, 'HH24:MI') AS hora_fin,
         r.nombre_solicitante,
         r.nombre_responsable,
         r.estado_reservacion
       FROM reservaciones r
       INNER JOIN espacios e
         ON e.id_espacio = r.id_espacio
       WHERE r.nombre_solicitante = $1
         AND r.estado_reservacion = 'activa'
         AND r.folio_publico IS NOT NULL
       ORDER BY
         r.fecha_reservada ASC,
         r.hora_inicio ASC`,
      [solicitante]
    );

    const cancelables = result.rows
      .filter(
        (reservacion) =>
          !reservacionConcluida(
            reservacion.fecha_reservada,
            reservacion.hora_fin
          )
      )
      .map((reservacion) => ({
        ...reservacion,
        estado_calculado: 'activa',
      }));

    res.json(cancelables);
  } catch (error) {
    console.error(
      'Error al obtener reservaciones del usuario:',
      error.message
    );

    res.status(500).json({
      error: 'Error interno del servidor',
    });
  }
});

// GET /api/reservaciones/:folioPublico
router.get('/:folioPublico', async (req, res) => {
  const clavePublica = normalizarClave(
    req.params.folioPublico
  );

  if (!FORMATO_CLAVE.test(clavePublica)) {
    return res.status(400).json({
      error: 'La clave debe tener el formato AA-000000',
    });
  }

  try {
    const result = await pool.query(
      `SELECT
         r.folio_publico,
         e.nombre_espacio,
         r.fecha_reservada,
         TO_CHAR(r.hora_inicio, 'HH24:MI') AS hora_inicio,
         TO_CHAR(r.hora_fin, 'HH24:MI') AS hora_fin,
         r.nombre_solicitante,
         r.nombre_responsable,
         r.estado_reservacion
       FROM reservaciones r
       INNER JOIN espacios e
         ON e.id_espacio = r.id_espacio
       WHERE r.folio_publico = $1
         AND r.estado_reservacion = 'activa'`,
      [clavePublica]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        error:
          'No se encontró una reservación pendiente con esa clave',
      });
    }

    const reservacion = result.rows[0];

    if (
      reservacionConcluida(
        reservacion.fecha_reservada,
        reservacion.hora_fin
      )
    ) {
      return res.status(404).json({
        error:
          'No se encontró una reservación pendiente con esa clave',
      });
    }

    res.json({
      ...reservacion,
      estado_calculado: 'activa',
    });
  } catch (error) {
    console.error(
      'Error al buscar reservación por clave:',
      error.message
    );

    res.status(500).json({
      error: 'Error interno del servidor',
    });
  }
});

// PATCH /api/reservaciones/:folioPublico/cancelar
router.patch(
  '/:folioPublico/cancelar',
  async (req, res) => {
    const clavePublica = normalizarClave(
      req.params.folioPublico
    );

    if (!FORMATO_CLAVE.test(clavePublica)) {
      return res.status(400).json({
        error:
          'La clave debe tener el formato AA-000000',
      });
    }

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const encontrada = await client.query(
        `SELECT
           r.folio,
           r.folio_publico,
           r.id_espacio,
           e.nombre_espacio,
           r.fecha_reservada,
           TO_CHAR(r.hora_inicio, 'HH24:MI') AS hora_inicio,
           TO_CHAR(r.hora_fin, 'HH24:MI') AS hora_fin,
           r.nombre_solicitante,
           r.nombre_responsable,
           r.estado_reservacion
         FROM reservaciones r
         INNER JOIN espacios e
           ON e.id_espacio = r.id_espacio
         WHERE r.folio_publico = $1
         FOR UPDATE OF r`,
        [clavePublica]
      );

      if (encontrada.rows.length === 0) {
        await client.query('ROLLBACK');

        return res.status(404).json({
          error:
            'No se encontró una reservación con esa clave',
        });
      }

      const reservacion = encontrada.rows[0];

      const estadoCalculado =
        obtenerEstadoCalculado(reservacion);

      if (estadoCalculado === 'cancelada') {
        await client.query('ROLLBACK');

        return res.status(409).json({
          error:
            'La reservación ya fue cancelada anteriormente',
        });
      }

      if (estadoCalculado === 'concluida') {
        await client.query('ROLLBACK');

        return res.status(409).json({
          error:
            'La reservación ya concluyó y no puede cancelarse',
        });
      }

      await client.query(
        `UPDATE reservaciones
         SET estado_reservacion = 'cancelada',
             fecha_cancelacion = NOW()
         WHERE folio = $1`,
        [reservacion.folio]
      );

      await client.query('COMMIT');

      res.json({
        mensaje:
          'Reservación cancelada correctamente',
        reservacion: {
          folio_publico:
            reservacion.folio_publico,
          nombre_espacio:
            reservacion.nombre_espacio,
          fecha_reservada:
            reservacion.fecha_reservada,
          hora_inicio:
            reservacion.hora_inicio,
          hora_fin:
            reservacion.hora_fin,
          nombre_solicitante:
            reservacion.nombre_solicitante,
          nombre_responsable:
            reservacion.nombre_responsable,
          estado_reservacion: 'cancelada',
          estado_calculado: 'cancelada',
        },
      });
    } catch (error) {
      await client.query('ROLLBACK');

      console.error(
        'Error al cancelar reservación:',
        error.message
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
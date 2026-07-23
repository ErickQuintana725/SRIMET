const express = require('express');
const router = express.Router();
const pool = require('../config/db');

const obtenerClaveUsuario = (req) =>
  String(req.get('x-usuario-clave') || '').trim();

const requerirClaveUsuario = (req, res, next) => {
  const clave = obtenerClaveUsuario(req);

  if (!clave) {
    return res.status(401).json({
      error: 'No se recibió la clave del usuario.',
    });
  }

  req.claveUsuario = clave;
  next();
};

router.use(requerirClaveUsuario);

// GET /api/notificaciones
router.get('/', async (req, res) => {
  try {
    const [notificacionesResult, administradoresResult] = await Promise.all([
      pool.query(
        `SELECT
           id_notificacion,
           tipo,
           titulo,
           mensaje,
           datos,
           creado_el
         FROM notificaciones_usuario
         WHERE clave_usuario = $1
           AND leida = false
         ORDER BY creado_el ASC, id_notificacion ASC`,
        [req.claveUsuario]
      ),
      pool.query(
        `SELECT nombre
         FROM administradores
         WHERE activo = true
           AND nombre IS NOT NULL
           AND BTRIM(nombre) <> ''
         ORDER BY nombre ASC`
      ),
    ]);

    res.json({
      notificaciones: notificacionesResult.rows,
      personas_administradoras_sistema: administradoresResult.rows.map(
        (fila) => fila.nombre
      ),
      leyenda_contacto:
        'Si tienes dudas, ponte en contacto con alguna de las personas administradoras del Sistema de Reservaciones del IMET.',
    });
  } catch (error) {
    console.error('Error al obtener notificaciones:', error.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PATCH /api/notificaciones/:id/leer
router.patch('/:id/leer', async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Notificación inválida.' });
  }

  try {
    const result = await pool.query(
      `UPDATE notificaciones_usuario
       SET leida = true,
           leida_el = NOW()
       WHERE id_notificacion = $1
         AND clave_usuario = $2
         AND leida = false
       RETURNING id_notificacion`,
      [id, req.claveUsuario]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No se encontró la notificación pendiente.' });
    }

    res.json({ mensaje: 'Notificación marcada como leída.' });
  } catch (error) {
    console.error('Error al marcar notificación:', error.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;

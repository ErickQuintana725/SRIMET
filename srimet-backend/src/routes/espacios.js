const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const {
  validarFechaReservableBD,
} = require('../utils/calendario');

// GET /api/espacios — obtener todos los espacios activos
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id_espacio, nombre_espacio
       FROM Espacios
       WHERE estado_espacio = 'activo'
       ORDER BY nombre_espacio ASC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error al obtener espacios:', err.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/espacios/:id/disponibilidad?fecha=YYYY-MM-DD
// Devuelve las horas ocupadas para un espacio en una fecha dada
router.get('/:id/disponibilidad', async (req, res) => {
  const { id } = req.params;
  const { fecha } = req.query;

  if (!fecha) {
    return res.status(400).json({ error: 'Se requiere el parámetro fecha (YYYY-MM-DD)' });
  }

  const validacionFecha = await validarFechaReservableBD(pool, fecha);

  if (!validacionFecha.permitida) {
    return res.json({
      diaInhabil: true,
      codigo: validacionFecha.codigo,
      motivo: validacionFecha.motivo,
      horasOcupadas: [],
    });
  }

  try {
    // Día de la semana en español para comparar con horarios fijos
    const diasSemana = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const diaSemana = diasSemana[new Date(fecha + 'T12:00:00').getDay()];

    // 1. Horas ocupadas por reservaciones activas en esa fecha
    const reservaciones = await pool.query(
      `SELECT hora_inicio, hora_fin
       FROM Reservaciones
       WHERE id_espacio = $1
         AND fecha_reservada = $2
         AND estado_reservacion = 'activa'`,
      [id, fecha]
    );

    // 2. Horas ocupadas por horarios fijos del semestre activo ese día
    const horariosFijos = await pool.query(
      `SELECT hf.hora_inicio, hf.hora_fin
       FROM Horarios_Fijos hf
       JOIN Semestres s ON hf.id_semestre = s.id_semestre
       WHERE hf.id_espacio = $1
         AND s.estado_activo = TRUE
         AND s.fecha_inicio <= $2
         AND s.fecha_fin >= $2
         AND hf.dias_clase ILIKE $3`,
      [id, fecha, `%${diaSemana}%`]
    );

    // Construir lista de horas ocupadas (franjas de 1 hora, de 7 a 20)
    const horasOcupadas = new Set();

    const marcarOcupadas = (rows) => {
      rows.forEach(row => {
        const inicio = parseInt(row.hora_inicio.split(':')[0]);
        const fin    = parseInt(row.hora_fin.split(':')[0]);
        for (let h = inicio; h < fin; h++) {
          horasOcupadas.add(h);
        }
      });
    };

    marcarOcupadas(reservaciones.rows);
    marcarOcupadas(horariosFijos.rows);

    res.json({ horasOcupadas: Array.from(horasOcupadas).sort((a, b) => a - b) });
    res.json({
      diaInhabil: false,
      horasOcupadas: Array.from(horasOcupadas).sort((a, b) => a - b),
    });
  } catch (err) {
    console.error('Error al obtener disponibilidad:', err.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;

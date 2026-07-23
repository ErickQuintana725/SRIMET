const express = require('express');
const router = express.Router();
const pool = require('../config/db');

const {
  fechaSQL,
  obtenerAhoraMexico,
  obtenerSemestreAutomatico,
  obtenerModoEfectivoBD,
  validarFechaReservableBD,
} = require('../utils/calendario');

const obtenerModo = async (cliente = pool) =>
  obtenerModoEfectivoBD(cliente);

const obtenerSemestres = async (desde, hasta, cliente = pool) => {
  const modo = await obtenerModo(cliente);

  if (modo === 'automatico') {
    const periodo = obtenerSemestreAutomatico(obtenerAhoraMexico().fecha);
    const visible = periodo.fecha_fin >= desde && periodo.fecha_inicio <= hasta;

    return {
      modo,
      semestres: visible ? [periodo] : [],
    };
  }

  const result = await cliente.query(
    `SELECT
       id_semestre,
       nombre_semestre,
       fecha_inicio,
       fecha_fin,
       estado_activo
     FROM semestres
     WHERE estado_activo = true
       AND fecha_fin >= $1
       AND fecha_inicio <= $2
     ORDER BY fecha_inicio ASC`,
    [desde, hasta]
  );

  return {
    modo,
    semestres: result.rows.map((semestre) => ({
      ...semestre,
      fecha_inicio: fechaSQL(semestre.fecha_inicio),
      fecha_fin: fechaSQL(semestre.fecha_fin),
      automatico: false,
    })),
  };
};

const obtenerBloqueos = async (desde, hasta, cliente = pool) => {
  const result = await cliente.query(
    `SELECT
       id_bloqueo,
       fecha_inicio,
       fecha_fin,
       motivo
     FROM bloqueos_calendario
     WHERE activo = true
       AND fecha_fin >= $1
       AND fecha_inicio <= $2
     ORDER BY fecha_inicio ASC, fecha_fin ASC`,
    [desde, hasta]
  );

  return result.rows.map((bloqueo) => ({
    ...bloqueo,
    fecha_inicio: fechaSQL(bloqueo.fecha_inicio),
    fecha_fin: fechaSQL(bloqueo.fecha_fin),
  }));
};

// GET /api/calendario/estado?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
router.get('/estado', async (req, res) => {
  const hoy = obtenerAhoraMexico().fecha;
  const desde = String(req.query.desde || hoy).slice(0, 10);
  const hasta = String(req.query.hasta || desde).slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    return res.status(400).json({ error: 'Las fechas deben usar el formato YYYY-MM-DD' });
  }

  if (desde > hasta) {
    return res.status(400).json({ error: 'La fecha inicial no puede ser posterior a la final' });
  }

  try {
    const [{ modo, semestres }, bloqueos] = await Promise.all([
      obtenerSemestres(desde, hasta),
      obtenerBloqueos(desde, hasta),
    ]);

    res.json({
      modo,
      hoy,
      semestres,
      bloqueos,
    });
  } catch (error) {
    console.error('Error al obtener calendario público:', error.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/calendario/validar-fecha?fecha=YYYY-MM-DD
router.get('/validar-fecha', async (req, res) => {
  const fecha = String(req.query.fecha || '').slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return res.status(400).json({ error: 'La fecha es requerida en formato YYYY-MM-DD' });
  }

  try {
    const resultado = await validarFechaReservableBD(pool, fecha);
    res.json(resultado);
  } catch (error) {
    console.error('Error al validar fecha:', error.message);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;
module.exports.obtenerModo = obtenerModo;
module.exports.obtenerSemestres = obtenerSemestres;
module.exports.obtenerBloqueos = obtenerBloqueos;

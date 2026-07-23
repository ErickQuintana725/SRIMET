const ZONA_HORARIA = 'America/Mexico_City';

const fechaSQL = (valor) => {
  if (!valor) return '';
  if (typeof valor === 'string') return valor.slice(0, 10);
  return valor.toISOString().slice(0, 10);
};

const obtenerAhoraMexico = () => {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_HORARIA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());

  const valor = (tipo) => partes.find((parte) => parte.type === tipo)?.value;

  return {
    fecha: `${valor('year')}-${valor('month')}-${valor('day')}`,
    hora: `${valor('hour')}:${valor('minute')}:${valor('second')}`,
  };
};

const sumarDiasISO = (fecha, dias) => {
  const base = new Date(`${fechaSQL(fecha)}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + Number(dias));
  return base.toISOString().slice(0, 10);
};

const compararHora = (a, b) =>
  String(a || '').slice(0, 8).localeCompare(String(b || '').slice(0, 8));

const reservacionPendiente = (reservacion) => {
  if (reservacion.estado_reservacion !== 'activa') return false;

  const ahora = obtenerAhoraMexico();
  const fecha = fechaSQL(reservacion.fecha_reservada);
  const horaFin = String(reservacion.hora_fin || '').slice(0, 8);

  if (fecha > ahora.fecha) return true;
  if (fecha < ahora.fecha) return false;

  return compararHora(horaFin, ahora.hora) > 0;
};

const obtenerSemestreAutomatico = (fecha = obtenerAhoraMexico().fecha) => {
  const valor = fechaSQL(fecha) || obtenerAhoraMexico().fecha;
  const anio = Number(valor.slice(0, 4));
  const mes = Number(valor.slice(5, 7));

  if (mes <= 6) {
    return {
      id_semestre: `auto-${anio}-ii`,
      nombre_semestre: `${anio - 1}-${anio}/II`,
      fecha_inicio: `${anio}-01-01`,
      fecha_fin: `${anio}-06-30`,
      estado_activo: true,
      automatico: true,
    };
  }

  return {
    id_semestre: `auto-${anio}-i`,
    nombre_semestre: `${anio}-${anio + 1}/I`,
    fecha_inicio: `${anio}-07-01`,
    fecha_fin: `${anio}-12-31`,
    estado_activo: true,
    automatico: true,
  };
};

const generarSemestresAutomaticos = (desde, hasta) => {
  const inicio = fechaSQL(desde);
  const fin = fechaSQL(hasta);
  const anioInicio = Number(inicio.slice(0, 4)) - 1;
  const anioFin = Number(fin.slice(0, 4)) + 1;
  const periodos = [];

  for (let anio = anioInicio; anio <= anioFin; anio += 1) {
    periodos.push(obtenerSemestreAutomatico(`${anio}-01-01`));
    periodos.push(obtenerSemestreAutomatico(`${anio}-07-01`));
  }

  const unicos = new Map();
  periodos.forEach((periodo) => unicos.set(periodo.id_semestre, periodo));

  return [...unicos.values()].filter(
    (periodo) => periodo.fecha_fin >= inicio && periodo.fecha_inicio <= fin
  );
};

const obtenerModoEfectivoBD = async (cliente, { actualizar = true } = {}) => {
  const configResult = await cliente.query(
    `SELECT modo
     FROM configuracion_calendario
     WHERE id_configuracion = 1`
  );
  const configurado = configResult.rows[0]?.modo || 'automatico';

  if (configurado !== 'personalizado') return 'automatico';

  const hoy = obtenerAhoraMexico().fecha;
  const vigentesResult = await cliente.query(
    `SELECT 1
     FROM semestres
     WHERE estado_activo = true
       AND fecha_fin >= $1
     LIMIT 1`,
    [hoy]
  );

  if (vigentesResult.rows.length > 0) return 'personalizado';

  if (actualizar) {
    await cliente.query(
      `INSERT INTO configuracion_calendario
        (id_configuracion, modo, actualizado_el)
       VALUES (1, 'automatico', NOW())
       ON CONFLICT (id_configuracion)
       DO UPDATE SET
         modo = 'automatico',
         actualizado_el = NOW()`
    );
  }

  return 'automatico';
};

const fechaCubiertaPorSemestres = (fecha, semestres) => {
  const valor = fechaSQL(fecha);
  return semestres.some(
    (semestre) =>
      semestre.estado_activo !== false &&
      fechaSQL(semestre.fecha_inicio) <= valor &&
      fechaSQL(semestre.fecha_fin) >= valor
  );
};

const validarFechaReservableBD = async (cliente, fecha) => {
  const valor = fechaSQL(fecha);
  const hoy = obtenerAhoraMexico().fecha;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return {
      permitida: false,
      codigo: 'FECHA_INVALIDA',
      motivo: 'La fecha no tiene un formato válido.',
    };
  }

  if (valor < hoy) {
    return {
      permitida: false,
      codigo: 'FECHA_PASADA',
      motivo: 'No se pueden crear reservaciones en fechas pasadas.',
    };
  }

  if (new Date(`${valor}T12:00:00Z`).getUTCDay() === 0) {
    return {
      permitida: false,
      codigo: 'DOMINGO',
      motivo: 'Los domingos no están disponibles para reservaciones.',
    };
  }

  const bloqueoResult = await cliente.query(
    `SELECT id_bloqueo, fecha_inicio, fecha_fin, motivo
     FROM bloqueos_calendario
     WHERE activo = true
       AND fecha_inicio <= $1
       AND fecha_fin >= $1
     ORDER BY fecha_inicio DESC
     LIMIT 1`,
    [valor]
  );

  if (bloqueoResult.rows.length > 0) {
    const bloqueo = bloqueoResult.rows[0];
    return {
      permitida: false,
      codigo: 'DIA_INHABIL',
      motivo: bloqueo.motivo,
      bloqueo: {
        ...bloqueo,
        fecha_inicio: fechaSQL(bloqueo.fecha_inicio),
        fecha_fin: fechaSQL(bloqueo.fecha_fin),
      },
    };
  }

  const modo = await obtenerModoEfectivoBD(cliente);

  if (modo === 'personalizado') {
    const semestreResult = await cliente.query(
      `SELECT id_semestre, nombre_semestre, fecha_inicio, fecha_fin
       FROM semestres
       WHERE estado_activo = true
         AND fecha_inicio <= $1
         AND fecha_fin >= $1
       ORDER BY fecha_inicio DESC
       LIMIT 1`,
      [valor]
    );

    if (semestreResult.rows.length === 0) {
      return {
        permitida: false,
        codigo: 'FUERA_DE_PERIODO',
        motivo: 'La fecha está fuera de los periodos semestrales configurados.',
      };
    }

    return {
      permitida: true,
      codigo: 'DISPONIBLE',
      motivo: null,
      semestre: {
        ...semestreResult.rows[0],
        fecha_inicio: fechaSQL(semestreResult.rows[0].fecha_inicio),
        fecha_fin: fechaSQL(semestreResult.rows[0].fecha_fin),
        automatico: false,
      },
    };
  }

  const semestre = obtenerSemestreAutomatico(hoy);
  if (valor < semestre.fecha_inicio || valor > semestre.fecha_fin) {
    return {
      permitida: false,
      codigo: 'FUERA_DE_PERIODO',
      motivo: 'La fecha está fuera del periodo semestral automático vigente.',
    };
  }

  return {
    permitida: true,
    codigo: 'DISPONIBLE',
    motivo: null,
    semestre,
  };
};

module.exports = {
  ZONA_HORARIA,
  fechaSQL,
  obtenerAhoraMexico,
  sumarDiasISO,
  reservacionPendiente,
  obtenerSemestreAutomatico,
  generarSemestresAutomaticos,
  obtenerModoEfectivoBD,
  fechaCubiertaPorSemestres,
  validarFechaReservableBD,
};

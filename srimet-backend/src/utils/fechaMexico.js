const ZONA_HORARIA = 'America/Mexico_City';

const parseHora = (hora) => {
  if (typeof hora === 'number' && Number.isFinite(hora)) {
    return hora;
  }

  const texto = String(hora || '');
  const match = texto.match(/(\d{1,2}):(\d{2})/);

  if (!match) return null;

  const horas = parseInt(match[1], 10);
  const minutos = parseInt(match[2], 10);

  return horas + minutos / 60;
};

const fechaSQL = (valor) => {
  if (!valor) return '';

  if (typeof valor === 'string') {
    return valor.slice(0, 10);
  }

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

  const get = (tipo) =>
    partes.find((parte) => parte.type === tipo)?.value;

  const fecha = `${get('year')}-${get('month')}-${get('day')}`;

  const hora =
    parseInt(get('hour'), 10) +
    parseInt(get('minute'), 10) / 60 +
    parseInt(get('second'), 10) / 3600;

  return {
    fecha,
    hora,
  };
};

const reservacionConcluida = (fechaReservada, horaFin) => {
  const ahora = obtenerAhoraMexico();
  const fecha = fechaSQL(fechaReservada);
  const fin = parseHora(horaFin);

  if (!fecha || fin === null) return false;

  if (fecha < ahora.fecha) return true;
  if (fecha > ahora.fecha) return false;

  return fin <= ahora.hora;
};

const obtenerEstadoCalculado = (reservacion) => {
  if (reservacion.estado_reservacion === 'cancelada') {
    return 'cancelada';
  }

  if (
    reservacionConcluida(
      reservacion.fecha_reservada,
      reservacion.hora_fin
    )
  ) {
    return 'concluida';
  }

  return 'activa';
};

module.exports = {
  ZONA_HORARIA,
  parseHora,
  fechaSQL,
  obtenerAhoraMexico,
  reservacionConcluida,
  obtenerEstadoCalculado,
};
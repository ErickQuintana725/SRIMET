import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Layout from "../components/layout/Layout";

import {
  getEspacios,
  getDisponibilidad,
  crearReservacion,
  getCalendarioPublico,
} from "../services/api";

import "./ReservarDetalle.css";

const HORAS = [
  7, 8, 9, 10, 11, 12, 13,
  14, 15, 16, 17, 18, 19,
];

const ZONA_HORARIA = "America/Mexico_City";

const formatHora = (hora) =>
  `${String(hora).padStart(2, "0")}:00 hrs`;

const normalizarFechaCalendario = (valor) => {
  if (!valor) return "";

  return String(valor).slice(0, 10);
};

const obtenerAhoraMexico = () => {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_HORARIA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());

  const obtener = (tipo) =>
    partes.find(
      (parte) => parte.type === tipo
    )?.value;

  const anio = Number(obtener("year"));
  const mesNumero = Number(obtener("month"));
  const dia = Number(obtener("day"));
  const hora = Number(obtener("hour"));
  const minuto = Number(obtener("minute"));

  return {
    fecha: `${anio}-${String(
      mesNumero
    ).padStart(2, "0")}-${String(dia).padStart(
      2,
      "0"
    )}`,
    anio,
    mes: mesNumero - 1,
    dia,
    hora,
    minuto,
  };
};

const obtenerFinSemestreDefault = (fecha) => {
  const [anioTexto, mesTexto] =
    fecha.split("-");

  const anio = Number(anioTexto);
  const mes = Number(mesTexto);

  return mes <= 6
    ? `${anio}-06-30`
    : `${anio}-12-31`;
};

const construirFechaISO = (
  anio,
  mes,
  dia
) =>
  `${anio}-${String(mes + 1).padStart(
    2,
    "0"
  )}-${String(dia).padStart(2, "0")}`;

const esDomingoFecha = (fecha) => {
  const [anio, mes, dia] = fecha
    .split("-")
    .map(Number);

  return (
    new Date(
      Date.UTC(anio, mes - 1, dia)
    ).getUTCDay() === 0
  );
};

const normalizarClave = (clave) =>
  String(clave)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const obtenerCampo = (
  objeto,
  nombres
) => {
  if (
    !objeto ||
    typeof objeto !== "object"
  ) {
    return undefined;
  }

  const nombresNormalizados =
    nombres.map(normalizarClave);

  const entrada = Object.entries(
    objeto
  ).find(([clave]) =>
    nombresNormalizados.includes(
      normalizarClave(clave)
    )
  );

  return entrada
    ? entrada[1]
    : undefined;
};

const valorEsVerdadero = (valor) => {
  if (typeof valor === "boolean") {
    return valor;
  }

  if (typeof valor === "number") {
    return valor === 1;
  }

  if (typeof valor === "string") {
    const texto = valor
      .trim()
      .toLowerCase();

    return [
      "true",
      "1",
      "si",
      "sí",
      "ocupado",
      "ocupada",
      "reservado",
      "reservada",
      "no disponible",
      "bloqueado",
      "bloqueada",
    ].includes(texto);
  }

  return Boolean(valor);
};

const estadoIndicaOcupado = (
  estado
) => {
  if (
    estado === undefined ||
    estado === null
  ) {
    return null;
  }

  const texto = String(estado)
    .trim()
    .toLowerCase();

  if (
    [
      "ocupado",
      "ocupada",
      "reservado",
      "reservada",
      "no disponible",
      "nodisponible",
      "bloqueado",
      "bloqueada",
      "busy",
    ].includes(texto)
  ) {
    return true;
  }

  if (
    [
      "disponible",
      "libre",
      "available",
      "free",
    ].includes(texto)
  ) {
    return false;
  }

  return null;
};

const obtenerHoraNumerica = (
  valor
) => {
  if (
    valor === null ||
    valor === undefined
  ) {
    return null;
  }

  if (
    typeof valor === "number" &&
    Number.isFinite(valor)
  ) {
    return HORAS.includes(valor)
      ? valor
      : null;
  }

  if (
    valor instanceof Date &&
    !Number.isNaN(valor.getTime())
  ) {
    const horaLocal =
      valor.getHours();

    return HORAS.includes(horaLocal)
      ? horaLocal
      : null;
  }

  if (typeof valor !== "string") {
    return null;
  }

  const texto = valor.trim();

  if (
    /^\d{4}-\d{2}-\d{2}T/.test(
      texto
    )
  ) {
    const fecha = new Date(texto);

    if (
      !Number.isNaN(fecha.getTime())
    ) {
      const horaLocal =
        fecha.getHours();

      if (HORAS.includes(horaLocal)) {
        return horaLocal;
      }
    }
  }

  const horaConMinutos = texto.match(
    /(?:^|T|\s)(\d{1,2}):[0-5]\d(?::[0-5]\d)?/
  );

  if (horaConMinutos) {
    const hora = parseInt(
      horaConMinutos[1],
      10
    );

    return HORAS.includes(hora)
      ? hora
      : null;
  }

  const horaSimple = texto.match(
    /^\s*(\d{1,2})\s*(?:h|hr|hrs|hora|horas)?\s*$/i
  );

  if (horaSimple) {
    const hora = parseInt(
      horaSimple[1],
      10
    );

    return HORAS.includes(hora)
      ? hora
      : null;
  }

  return null;
};

const obtenerHorasDeRango = (
  inicio,
  fin
) => {
  const horaInicio =
    obtenerHoraNumerica(inicio);

  const horaFin =
    obtenerHoraNumerica(fin);

  if (horaInicio === null) {
    return [];
  }

  if (
    horaFin === null ||
    horaFin <= horaInicio
  ) {
    return [horaInicio];
  }

  return HORAS.filter(
    (hora) =>
      hora >= horaInicio &&
      hora < horaFin
  );
};

const normalizarHorasOcupadas = (
  data
) => {
  const ocupadas = new Set();

  const agregarHoras = (
    inicio,
    fin
  ) => {
    obtenerHorasDeRango(
      inicio,
      fin
    ).forEach((hora) =>
      ocupadas.add(hora)
    );
  };

  const inferirContextoOcupado = (
    nombre,
    contextoPadre
  ) => {
    const clave =
      normalizarClave(nombre);

    if (
      clave.includes(
        "horasdisponibles"
      ) ||
      clave.includes("disponibles") ||
      clave.includes("available") ||
      clave.includes("libres")
    ) {
      return false;
    }

    if (
      clave.includes("ocupad") ||
      clave.includes("reserv") ||
      clave.includes("bloque") ||
      clave.includes(
        "nodisponible"
      ) ||
      clave.includes("busy") ||
      clave.includes("clase")
    ) {
      return true;
    }

    return contextoPadre;
  };

  const procesarItem = (
    item,
    contextoOcupado = true
  ) => {
    if (
      item === null ||
      item === undefined
    ) {
      return;
    }

    if (
      typeof item === "number" ||
      typeof item === "string" ||
      item instanceof Date
    ) {
      if (contextoOcupado) {
        agregarHoras(item);
      }

      return;
    }

    if (Array.isArray(item)) {
      item.forEach((subItem) =>
        procesarItem(
          subItem,
          contextoOcupado
        )
      );

      return;
    }

    if (typeof item !== "object") {
      return;
    }

    const disponible =
      obtenerCampo(item, [
        "disponible",
        "is_disponible",
        "isDisponible",
        "available",
        "is_available",
        "libre",
      ]);

    const ocupado =
      obtenerCampo(item, [
        "ocupado",
        "ocupada",
        "is_ocupado",
        "isOcupado",
        "reservado",
        "reservada",
        "bloqueado",
        "bloqueada",
        "busy",
        "no_disponible",
        "noDisponible",
      ]);

    const estado =
      obtenerCampo(item, [
        "estado",
        "estatus",
        "status",
      ]);

    const estadoOcupado =
      estadoIndicaOcupado(estado);

    let debeAgregar =
      contextoOcupado;

    if (disponible !== undefined) {
      debeAgregar =
        !valorEsVerdadero(disponible);
    }

    if (ocupado !== undefined) {
      debeAgregar =
        valorEsVerdadero(ocupado);
    }

    if (estadoOcupado !== null) {
      debeAgregar = estadoOcupado;
    }

    const inicio =
      obtenerCampo(item, [
        "hora_inicio",
        "horaInicio",
        "HoraInicio",
        "hora_inicial",
        "horaInicial",
        "inicio",
        "start",
        "start_time",
        "startTime",
        "desde",
        "from",
        "hora",
        "hour",
        "time",
        "hora_ocupada",
        "horaOcupada",
      ]);

    const fin =
      obtenerCampo(item, [
        "hora_fin",
        "horaFin",
        "HoraFin",
        "hora_final",
        "horaFinal",
        "fin",
        "end",
        "end_time",
        "endTime",
        "hasta",
        "to",
      ]);

    if (
      debeAgregar &&
      inicio !== undefined
    ) {
      agregarHoras(inicio, fin);
    }

    Object.entries(item).forEach(
      ([clave, valor]) => {
        if (Array.isArray(valor)) {
          procesarItem(
            valor,
            inferirContextoOcupado(
              clave,
              contextoOcupado
            )
          );
        }
      }
    );
  };

  procesarItem(data, true);

  return [...ocupadas].sort(
    (a, b) => a - b
  );
};

const formatFecha = (fecha) => {
  if (!fecha) return "";

  const [y, m, d] =
    fecha.split("-");

  const meses = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
  ];

  return `${parseInt(
    d,
    10
  )} de ${
    meses[parseInt(m, 10) - 1]
  } del ${y}`;
};

const ReservarDetalle = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [
    nombreEspacio,
    setNombreEspacio,
  ] = useState("");

  const [
    fechaSeleccionada,
    setFechaSeleccionada,
  ] = useState("");

  const [
    horasOcupadas,
    setHorasOcupadas,
  ] = useState([]);

  const [
    rangoSeleccionado,
    setRangoSeleccionado,
  ] = useState(null);

  const [
    horaAncla,
    setHoraAncla,
  ] = useState(null);

  const [
    nombreResponsable,
    setNombreResponsable,
  ] = useState("");

  const [
    cargandoDisp,
    setCargandoDisp,
  ] = useState(false);

  const [
    enviando,
    setEnviando,
  ] = useState(false);

  const [
    mensaje,
    setMensaje,
  ] = useState(null);

  const [
    calendarioMes,
    setCalendarioMes,
  ] = useState({
    modo: "automatico",
    semestres: [],
    bloqueos: [],
  });

  const [
    ahoraMexico,
    setAhoraMexico,
  ] = useState(() =>
    obtenerAhoraMexico()
  );

  const [
    mesVista,
    setMesVista,
  ] = useState(
    () => obtenerAhoraMexico().mes
  );

  const [
    anioVista,
    setAnioVista,
  ] = useState(
    () => obtenerAhoraMexico().anio
  );

  const meses = [
    "Ene",
    "Feb",
    "Mar",
    "Abr",
    "May",
    "Jun",
    "Jul",
    "Ago",
    "Sep",
    "Oct",
    "Nov",
    "Dic",
  ];

  const diasSemana = [
    "Do",
    "Lu",
    "Ma",
    "Mi",
    "Ju",
    "Vi",
    "Sa",
  ];

  const fechaHoy =
    ahoraMexico.fecha;

  const fechaFinSemestreDefault =
    obtenerFinSemestreDefault(
      fechaHoy
    );

  const fechasFinPersonalizadas =
    calendarioMes.semestres
      .map((semestre) =>
        normalizarFechaCalendario(
          semestre.fecha_fin
        )
      )
      .filter(Boolean);

  const fechaFinNavegacion =
    calendarioMes.modo ===
      "personalizado" &&
    fechasFinPersonalizadas.length > 0
      ? fechasFinPersonalizadas.reduce(
          (mayor, fecha) =>
            fecha > mayor
              ? fecha
              : mayor,
          fechasFinPersonalizadas[0]
        )
      : fechaFinSemestreDefault;

  const [
    anioFinNavegacion,
    mesFinNavegacionTexto,
  ] = fechaFinNavegacion.split("-");

  const mesFinNavegacion =
    Number(
      mesFinNavegacionTexto
    ) - 1;

  const fechaDeDia = (dia) => {
    if (!dia) return "";

    return construirFechaISO(
      anioVista,
      mesVista,
      dia
    );
  };

  const obtenerRestriccionPorFecha = (
    fecha
  ) => {
    if (!fecha) {
      return {
        bloqueada: true,
        motivo: "",
      };
    }

    if (fecha < fechaHoy) {
      return {
        bloqueada: true,
        motivo: "Fecha pasada",
        pasada: true,
      };
    }

    if (esDomingoFecha(fecha)) {
      return {
        bloqueada: true,
        motivo:
          "No se puede reservar en domingo",
        domingo: true,
      };
    }

    const bloqueo =
      calendarioMes.bloqueos.find(
        (item) => {
          const fechaInicio =
            normalizarFechaCalendario(
              item.fecha_inicio
            );

          const fechaFin =
            normalizarFechaCalendario(
              item.fecha_fin
            );

          return (
            fechaInicio <= fecha &&
            fechaFin >= fecha
          );
        }
      );

    if (bloqueo) {
      return {
        bloqueada: true,
        motivo: `Fecha inhábil: ${
          bloqueo.motivo ||
          "No disponible"
        }`,
        inhabil: true,
      };
    }

    if (
      calendarioMes.modo ===
      "personalizado"
    ) {
      const dentroDeSemestre =
        calendarioMes.semestres.some(
          (semestre) => {
            const fechaInicio =
              normalizarFechaCalendario(
                semestre.fecha_inicio
              );

            const fechaFin =
              normalizarFechaCalendario(
                semestre.fecha_fin
              );

            return (
              fechaInicio <= fecha &&
              fechaFin >= fecha
            );
          }
        );

      if (!dentroDeSemestre) {
        return {
          bloqueada: true,
          motivo:
            "Fuera de periodo semestral",
          fueraPeriodo: true,
        };
      }
    } else if (
      fecha >
      fechaFinSemestreDefault
    ) {
      return {
        bloqueada: true,
        motivo:
          "Fuera del semestre actual",
        fueraPeriodo: true,
      };
    }

    return {
      bloqueada: false,
      motivo: "",
    };
  };

  const obtenerRestriccionFecha = (
    dia
  ) =>
    obtenerRestriccionPorFecha(
      fechaDeDia(dia)
    );

  const esFechaActual =
    fechaSeleccionada === fechaHoy;

  const esHoraTerminada = (hora) =>
    esFechaActual &&
    hora < ahoraMexico.hora;

  const puedeIrMesAnterior =
    anioVista > ahoraMexico.anio ||
    (anioVista ===
      ahoraMexico.anio &&
      mesVista >
        ahoraMexico.mes);

  const puedeIrMesSiguiente =
    anioVista <
      Number(
        anioFinNavegacion
      ) ||
    (anioVista ===
      Number(
        anioFinNavegacion
      ) &&
      mesVista <
        mesFinNavegacion);

  useEffect(() => {
    const actualizarReloj = () => {
      setAhoraMexico(
        obtenerAhoraMexico()
      );
    };

    const intervalo = setInterval(
      actualizarReloj,
      60_000
    );

    return () =>
      clearInterval(intervalo);
  }, []);

  useEffect(() => {
    getEspacios()
      .then((data) => {
        const espacio = data.find(
          (item) =>
            String(
              item.id_espacio
            ) === String(id)
        );

        if (espacio) {
          setNombreEspacio(
            espacio.nombre_espacio
          );
        }
      })
      .catch((error) => {
        console.error(
          "Error al obtener el espacio:",
          error
        );
      });
  }, [id]);

  useEffect(() => {
    let efectoActivo = true;

    const primerDiaMes =
      `${anioVista}-${String(
        mesVista + 1
      ).padStart(2, "0")}-01`;

    const ultimoNumero =
      new Date(
        anioVista,
        mesVista + 1,
        0
      ).getDate();

    const ultimoDiaMes =
      `${anioVista}-${String(
        mesVista + 1
      ).padStart(2, "0")}-${String(
        ultimoNumero
      ).padStart(2, "0")}`;

    getCalendarioPublico(
      primerDiaMes,
      ultimoDiaMes
    )
      .then((data) => {
        if (!efectoActivo) {
          return;
        }

        setCalendarioMes({
          modo:
            data?.modo ===
            "personalizado"
              ? "personalizado"
              : "automatico",

          semestres:
            Array.isArray(
              data?.semestres
            )
              ? data.semestres
              : [],

          bloqueos:
            Array.isArray(
              data?.bloqueos
            )
              ? data.bloqueos
              : [],
        });
      })
      .catch((error) => {
        console.error(
          "No se pudo cargar el calendario semestral:",
          error
        );

        if (efectoActivo) {
          setCalendarioMes({
            modo: "automatico",
            semestres: [],
            bloqueos: [],
          });
        }
      });

    return () => {
      efectoActivo = false;
    };
  }, [anioVista, mesVista]);

  useEffect(() => {
    if (!fechaSeleccionada) {
      return;
    }

    const restriccion =
      obtenerRestriccionPorFecha(
        fechaSeleccionada
      );

    if (
      !restriccion.bloqueada
    ) {
      return;
    }

    setFechaSeleccionada("");
    setHorasOcupadas([]);
    setRangoSeleccionado(null);
    setHoraAncla(null);

    setMensaje({
      tipo: "error",
      texto:
        restriccion.motivo ||
        "La fecha seleccionada ya no está disponible.",
    });

    // Solo debe ejecutarse cuando cambia
    // la configuración cargada del calendario.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendarioMes]);

  useEffect(() => {
    if (!fechaSeleccionada) {
      return;
    }

    setCargandoDisp(true);
    setRangoSeleccionado(null);
    setHoraAncla(null);
    setHorasOcupadas([]);

    getDisponibilidad(
      id,
      fechaSeleccionada
    )
      .then((data) => {
        if (
          data?.diaInhabil ||
          data?.dia_inhabil
        ) {
          setFechaSeleccionada("");
          setHorasOcupadas([]);
          setRangoSeleccionado(null);
          setHoraAncla(null);

          setMensaje({
            tipo: "error",
            texto:
              data.motivo ||
              "La fecha no está disponible para reservaciones.",
          });

          setCargandoDisp(false);
          return;
        }

        const ocupadas =
          normalizarHorasOcupadas(
            data
          );

        console.log(
          "Disponibilidad recibida:",
          data,
          "Horas ocupadas normalizadas:",
          ocupadas
        );

        setHorasOcupadas(
          ocupadas
        );

        setCargandoDisp(false);
      })
      .catch((error) => {
        console.error(
          "Error al obtener disponibilidad:",
          error
        );

        setMensaje({
          tipo: "error",
          texto:
            error.message ||
            "No se pudo obtener la disponibilidad.",
        });

        setCargandoDisp(false);
      });
  }, [fechaSeleccionada, id]);

  const diasEnMes =
    new Date(
      anioVista,
      mesVista + 1,
      0
    ).getDate();

  const primerDia =
    new Date(
      anioVista,
      mesVista,
      1
    ).getDay();

  const celdas = [];

  for (
    let i = 0;
    i < primerDia;
    i += 1
  ) {
    celdas.push(null);
  }

  for (
    let dia = 1;
    dia <= diasEnMes;
    dia += 1
  ) {
    celdas.push(dia);
  }

  const seleccionarDia = (dia) => {
    if (!dia) return;

    const restriccion =
      obtenerRestriccionFecha(
        dia
      );

    if (restriccion.bloqueada) {
      setMensaje({
        tipo: "error",
        texto:
          restriccion.motivo,
      });

      return;
    }

    setMensaje(null);

    setFechaSeleccionada(
      fechaDeDia(dia)
    );
  };

  const mesPrev = () => {
    if (!puedeIrMesAnterior) {
      return;
    }

    if (mesVista === 0) {
      setMesVista(11);

      setAnioVista(
        (anio) => anio - 1
      );
    } else {
      setMesVista(
        (mes) => mes - 1
      );
    }
  };

  const mesNext = () => {
    if (!puedeIrMesSiguiente) {
      return;
    }

    if (mesVista === 11) {
      setMesVista(0);

      setAnioVista(
        (anio) => anio + 1
      );
    } else {
      setMesVista(
        (mes) => mes + 1
      );
    }
  };

  const limpiarSeleccion = () => {
    setRangoSeleccionado(null);
    setHoraAncla(null);
  };

  useEffect(() => {
    if (
      !rangoSeleccionado ||
      fechaSeleccionada !==
        ahoraMexico.fecha
    ) {
      return;
    }

    if (
      rangoSeleccionado.fin <
      ahoraMexico.hora
    ) {
      limpiarSeleccion();
      return;
    }

    if (
      rangoSeleccionado.inicio <
      ahoraMexico.hora
    ) {
      setRangoSeleccionado({
        inicio:
          ahoraMexico.hora,
        fin:
          rangoSeleccionado.fin,
      });

      setHoraAncla(
        ahoraMexico.hora
      );
    }
  }, [
    ahoraMexico.fecha,
    ahoraMexico.hora,
    fechaSeleccionada,
    rangoSeleccionado,
  ]);

  const horaNoSeleccionable = (
    hora
  ) =>
    horasOcupadas.includes(
      hora
    ) ||
    esHoraTerminada(hora);

  const calcularRangoCortado = (
    inicio,
    fin
  ) => {
    const direccion =
      inicio <= fin ? 1 : -1;

    let horaActual = inicio;
    let ultimaLibre = null;

    while (
      direccion === 1
        ? horaActual <= fin
        : horaActual >= fin
    ) {
      if (
        horaNoSeleccionable(
          horaActual
        )
      ) {
        break;
      }

      ultimaLibre = horaActual;
      horaActual += direccion;
    }

    if (ultimaLibre === null) {
      return null;
    }

    return {
      inicio: Math.min(
        inicio,
        ultimaLibre
      ),
      fin: Math.max(
        inicio,
        ultimaLibre
      ),
    };
  };

  const handleHoraClick = (
    hora
  ) => {
    if (
      horaNoSeleccionable(hora)
    ) {
      return;
    }

    if (!rangoSeleccionado) {
      setRangoSeleccionado({
        inicio: hora,
        fin: hora,
      });

      setHoraAncla(hora);
      return;
    }

    const { inicio, fin } =
      rangoSeleccionado;

    const seleccionUnica =
      inicio === fin;

    const estaSeleccionada =
      hora >= inicio &&
      hora <= fin;

    if (
      seleccionUnica &&
      hora === inicio
    ) {
      limpiarSeleccion();
      return;
    }

    if (estaSeleccionada) {
      if (hora === inicio) {
        setRangoSeleccionado({
          inicio: inicio + 1,
          fin,
        });

        setHoraAncla(
          inicio + 1
        );

        return;
      }

      if (hora === fin) {
        setRangoSeleccionado({
          inicio,
          fin: fin - 1,
        });

        setHoraAncla(
          fin - 1
        );

        return;
      }

      if (
        horaAncla !== null &&
        horaAncla >= hora
      ) {
        setRangoSeleccionado({
          inicio,
          fin: hora,
        });

        setHoraAncla(hora);
        return;
      }

      setRangoSeleccionado({
        inicio: hora,
        fin,
      });

      setHoraAncla(hora);
      return;
    }

    const desde =
      hora < inicio
        ? inicio
        : fin;

    const nuevoRango =
      calcularRangoCortado(
        desde,
        hora
      );

    if (!nuevoRango) {
      return;
    }

    setRangoSeleccionado({
      inicio: Math.min(
        inicio,
        nuevoRango.inicio
      ),

      fin: Math.max(
        fin,
        nuevoRango.fin
      ),
    });
  };

  const getEstadoHora = (
    hora
  ) => {
    if (
      esHoraTerminada(hora)
    ) {
      return "terminada";
    }

    if (
      horasOcupadas.includes(
        hora
      )
    ) {
      return "ocupada";
    }

    if (
      rangoSeleccionado &&
      hora >=
        rangoSeleccionado.inicio &&
      hora <=
        rangoSeleccionado.fin
    ) {
      return "seleccionada";
    }

    return "disponible";
  };

  const handleConfirmar =
    async () => {
      if (!fechaSeleccionada) {
        return setMensaje({
          tipo: "error",
          texto:
            "Selecciona una fecha.",
        });
      }

      const restriccionFecha =
        obtenerRestriccionPorFecha(
          fechaSeleccionada
        );

      if (
        restriccionFecha.bloqueada
      ) {
        limpiarSeleccion();

        return setMensaje({
          tipo: "error",
          texto:
            restriccionFecha.motivo ||
            "La fecha seleccionada ya no está disponible para reservar.",
        });
      }

      if (!rangoSeleccionado) {
        return setMensaje({
          tipo: "error",
          texto:
            "Selecciona al menos una hora.",
        });
      }

      if (
        fechaSeleccionada ===
          fechaHoy &&
        rangoSeleccionado.inicio <
          ahoraMexico.hora
      ) {
        limpiarSeleccion();

        return setMensaje({
          tipo: "error",
          texto:
            "La hora seleccionada ya terminó. Elige un horario disponible.",
        });
      }

      if (
        !nombreResponsable.trim()
      ) {
        return setMensaje({
          tipo: "error",
          texto:
            "Escribe el nombre del académico responsable.",
        });
      }

      const horaInicio =
        rangoSeleccionado.inicio;

      const horaFin =
        rangoSeleccionado.fin + 1;

      setEnviando(true);
      setMensaje(null);

      try {
        const result =
          await crearReservacion({
            id_espacio:
              parseInt(id, 10),

            fecha_reservada:
              fechaSeleccionada,

            hora_inicio:
              `${String(
                horaInicio
              ).padStart(
                2,
                "0"
              )}:00`,

            hora_fin:
              `${String(
                horaFin
              ).padStart(
                2,
                "0"
              )}:00`,

            nombre_solicitante:
              user?.Nombre || "",

            clave_solicitante:
              String(
                user?.Usuario ||
                  user?.Clave ||
                  ""
              ).trim(),

            nombre_responsable:
              nombreResponsable.trim(),
          });

        navigate(
          "/reservacion-confirmada",
          {
            state: {
              folio:
                result.folio_publico,

              nombreEspacio,

              fecha:
                fechaSeleccionada,

              horaInicio:
                `${String(
                  horaInicio
                ).padStart(
                  2,
                  "0"
                )}:00`,

              horaFin:
                `${String(
                  horaFin
                ).padStart(
                  2,
                  "0"
                )}:00`,
            },
          }
        );
      } catch (error) {
        setMensaje({
          tipo: "error",
          texto:
            error.message ||
            "No fue posible crear la reservación.",
        });
      } finally {
        setEnviando(false);
      }
    };

  const diaSeleccionado =
    fechaSeleccionada
      ? parseInt(
          fechaSeleccionada.split(
            "-"
          )[2],
          10
        )
      : null;

  const mesSeleccionado =
    fechaSeleccionada
      ? parseInt(
          fechaSeleccionada.split(
            "-"
          )[1],
          10
        ) - 1
      : null;

  const anioSeleccionado =
    fechaSeleccionada
      ? parseInt(
          fechaSeleccionada.split(
            "-"
          )[0],
          10
        )
      : null;

  const diaActivo =
    diaSeleccionado &&
    mesSeleccionado ===
      mesVista &&
    anioSeleccionado ===
      anioVista;

  return (
    <Layout>
      <div className="rd">
        <h1 className="rd__titulo">
          Estás reservando:{" "}
          {nombreEspacio}
        </h1>

        <div className="rd__grid">
          {/* Columna 1: Calendario */}
          <div className="rd__col">
            <h2 className="rd__subtitulo">
              1. Elige una fecha
            </h2>

            <div className="rd__calendar">
              <div className="rd__cal-nav">
                <button
                  type="button"
                  className="rd__cal-btn"
                  onClick={mesPrev}
                  disabled={
                    !puedeIrMesAnterior
                  }
                  title={
                    !puedeIrMesAnterior
                      ? "No puedes ir a meses anteriores"
                      : "Mes anterior"
                  }
                >
                  ‹
                </button>

                <span className="rd__cal-mes">
                  {meses[mesVista]}{" "}
                  {anioVista}
                </span>

                <button
                  type="button"
                  className="rd__cal-btn"
                  onClick={mesNext}
                  disabled={
                    !puedeIrMesSiguiente
                  }
                  title={
                    !puedeIrMesSiguiente
                      ? "Fin del periodo disponible"
                      : "Mes siguiente"
                  }
                >
                  ›
                </button>
              </div>

              <div className="rd__cal-grid">
                {diasSemana.map(
                  (diaSemana) => (
                    <span
                      key={diaSemana}
                      className="rd__cal-header"
                    >
                      {diaSemana}
                    </span>
                  )
                )}

                {celdas.map(
                  (dia, indice) => {
                    const restriccion =
                      obtenerRestriccionFecha(
                        dia
                      );

                    const domingo =
                      Boolean(
                        restriccion.domingo
                      );

                    const activo =
                      diaActivo &&
                      dia ===
                        diaSeleccionado &&
                      !restriccion.bloqueada;

                    return (
                      <button
                        type="button"
                        key={indice}
                        className={[
                          "rd__cal-dia",

                          !dia
                            ? "rd__cal-dia--vacio"
                            : "",

                          restriccion.pasada
                            ? "rd__cal-dia--pasado"
                            : "",

                          domingo
                            ? "rd__cal-dia--domingo"
                            : "",

                          restriccion.inhabil
                            ? "rd__cal-dia--inhabil"
                            : "",

                          restriccion.fueraPeriodo
                            ? "rd__cal-dia--fuera-periodo"
                            : "",

                          activo
                            ? "rd__cal-dia--activo"
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        onClick={() =>
                          seleccionarDia(
                            dia
                          )
                        }
                        disabled={
                          !dia ||
                          restriccion.bloqueada
                        }
                        title={
                          restriccion.motivo
                        }
                      >
                        {dia}
                      </button>
                    );
                  }
                )}
              </div>
            </div>
          </div>

          {/* Columna 2: Horarios */}
          <div className="rd__col">
            <h2 className="rd__subtitulo">
              2. Elige un horario
            </h2>

            <div className="rd__horario-campos">
              <div className="rd__campo-hora">
                <span className="rd__label">
                  Hora de inicio:
                </span>

                <span className="rd__valor">
                  {rangoSeleccionado
                    ? formatHora(
                        rangoSeleccionado.inicio
                      )
                    : "—"}
                </span>
              </div>

              <div className="rd__campo-hora">
                <span className="rd__label">
                  Hora de término:
                </span>

                <span className="rd__valor">
                  {rangoSeleccionado
                    ? formatHora(
                        rangoSeleccionado.fin +
                          1
                      )
                    : "—"}
                </span>
              </div>
            </div>

            {!fechaSeleccionada && (
              <p className="rd__aviso">
                Selecciona una fecha
                primero
              </p>
            )}

            {fechaSeleccionada &&
              cargandoDisp && (
                <p className="rd__aviso">
                  Cargando
                  disponibilidad...
                </p>
              )}

            {fechaSeleccionada &&
              !cargandoDisp && (
                <>
                  <p className="rd__instruccion">
                    Selecciona los
                    recuadros disponibles
                    de las horas que cubrirá
                    tu reservación.
                  </p>

                  <div className="rd__horas">
                    {HORAS.map(
                      (hora) => {
                        const estado =
                          getEstadoHora(
                            hora
                          );

                        return (
                          <button
                            type="button"
                            key={hora}
                            className={`rd__hora rd__hora--${estado}`}
                            onClick={() =>
                              handleHoraClick(
                                hora
                              )
                            }
                            disabled={
                              estado ===
                                "ocupada" ||
                              estado ===
                                "terminada"
                            }
                          >
                            {formatHora(
                              hora
                            )}
                            &nbsp;&nbsp;

                            {estado ===
                            "disponible"
                              ? "Disponible"
                              : ""}

                            {estado ===
                            "ocupada"
                              ? "Ocupado"
                              : ""}

                            {estado ===
                            "terminada"
                              ? "Terminada"
                              : ""}

                            {estado ===
                            "seleccionada"
                              ? "Seleccionada"
                              : ""}
                          </button>
                        );
                      }
                    )}
                  </div>
                </>
              )}
          </div>

          {/* Columna 3 */}
          <div className="rd__col">
            <h2 className="rd__subtitulo">
              3. Llena el nombre del
              responsable
            </h2>

            <div className="rd__form">
              <label className="rd__form-label">
                Nombre de quien hace la
                reservación:
              </label>

              <input
                className="rd__input rd__input--readonly"
                type="text"
                value={
                  user?.Nombre || ""
                }
                readOnly
              />

              <label className="rd__form-label">
                Nombre del académico
                responsable:
              </label>

              <input
                className="rd__input"
                type="text"
                value={
                  nombreResponsable
                }
                onChange={(evento) =>
                  setNombreResponsable(
                    evento.target.value
                  )
                }
                placeholder="Nombre del responsable, puede ser tu mismo nombre"
              />
            </div>

            {fechaSeleccionada &&
              rangoSeleccionado && (
                <div className="rd__resumen">
                  <p>
                    <strong>
                      Reservación:
                    </strong>{" "}
                    {nombreEspacio}
                  </p>

                  <p>
                    {formatFecha(
                      fechaSeleccionada
                    )}
                  </p>

                  <p>
                    {formatHora(
                      rangoSeleccionado.inicio
                    )}{" "}
                    a{" "}
                    {formatHora(
                      rangoSeleccionado.fin +
                        1
                    )}
                  </p>
                </div>
              )}

            <button
              type="button"
              className="rd__confirmar"
              onClick={
                handleConfirmar
              }
              disabled={enviando}
            >
              {enviando
                ? "Confirmando..."
                : "Confirmar"}
            </button>

            {mensaje && (
              <p
                className={`rd__mensaje rd__mensaje--${mensaje.tipo}`}
              >
                {mensaje.texto}
              </p>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default ReservarDetalle;
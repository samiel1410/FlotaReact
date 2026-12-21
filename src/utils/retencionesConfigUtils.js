export const MODOS_RETENCION = {
  NORMAL: 'NORMAL',
  AGENCIA: 'AGENCIA',
  SIN_RETENCION: 'SIN_RETENCION',
  SIN_RETENCION_TOTAL: 'SIN_RETENCION_TOTAL',
};

export const OPCIONES_MODO = [
  { value: MODOS_RETENCION.NORMAL, label: 'Normal (busero / agencia)' },
  { value: MODOS_RETENCION.AGENCIA, label: '% de la agencia' },
  { value: MODOS_RETENCION.SIN_RETENCION, label: 'Sin retención de %' },
  { value: MODOS_RETENCION.SIN_RETENCION_TOTAL, label: 'Sin retención total' },
];


export const OPCIONES_MODO_SIMPLE = [
  {
    value: MODOS_RETENCION.NORMAL,
    label: 'Normal',
    descripcion: 'Cobra el % del busero; si no tiene, el % de la agencia.',
  },
  {
    value: MODOS_RETENCION.AGENCIA,
    label: '% de la agencia',
    descripcion: 'Cobra siempre el % de la agencia.',
  },
  {
    value: MODOS_RETENCION.SIN_RETENCION,
    label: 'Sin retención de comisión',
    descripcion: 'No descuenta el % de comisión; las cuotas y multas siguen aplicando.',
  },
  {
    value: MODOS_RETENCION.SIN_RETENCION_TOTAL,
    label: 'No retener nada (entrega completa)',
    descripcion: 'No descuenta % ni cuotas ni deudas.',
  },
];

export const descripcionModo = (modo) => (
  OPCIONES_MODO_SIMPLE.find((op) => op.value === modo)?.descripcion
  || OPCIONES_MODO_SIMPLE[0].descripcion
);

export const etiquetaModoSimple = (modo) => (
  OPCIONES_MODO_SIMPLE.find((op) => op.value === modo)?.label || 'Normal'
);

export const DIAS_CORTOS = {
  lunes: 'Lun',
  martes: 'Mar',
  miercoles: 'Mié',
  jueves: 'Jue',
  viernes: 'Vie',
  sabado: 'Sáb',
  domingo: 'Dom',
};

export const esModoValido = (modo) => Object.values(MODOS_RETENCION).includes(modo);

export const etiquetaModo = (modo) => {
  if (modo === MODOS_RETENCION.SIN_RETENCION_TOTAL) return 'Sin retención total';
  if (modo === MODOS_RETENCION.SIN_RETENCION) return 'Sin retención de %';
  if (modo === MODOS_RETENCION.AGENCIA) return '% de la agencia';
  return 'Normal';
};

export const etiquetaModoCorta = (modo) => {
  if (modo === MODOS_RETENCION.SIN_RETENCION_TOTAL) return 'Entrega completa';
  if (modo === MODOS_RETENCION.SIN_RETENCION) return 'Sin retención';
  if (modo === MODOS_RETENCION.AGENCIA) return '% Agencia';
  return 'Normal';
};

export const colorModo = (modo) => {
  if (modo === MODOS_RETENCION.SIN_RETENCION_TOTAL) return 'bg-rose-600 text-white border-rose-700';
  if (modo === MODOS_RETENCION.SIN_RETENCION) return 'bg-rose-100 text-rose-700 border-rose-200';
  if (modo === MODOS_RETENCION.AGENCIA) return 'bg-indigo-100 text-indigo-700 border-indigo-200';
  return 'bg-slate-100 text-slate-600 border-slate-200';
};

export const dinero = (valor) => `$${Number(valor || 0).toFixed(2)}`;

/** Clave de ruta completa (`id:`) o de horario específico (`id:HH:MM`). */
export const claveRuta = (idRuta) => `${Number(idRuta)}:`;
export const claveFrecuencia = (idRuta, hora = '') => `${Number(idRuta)}:${hora || ''}`;

export const separarClave = (clave) => {
  const texto = String(clave ?? '');
  const separador = texto.indexOf(':');
  if (separador < 0) return { idRuta: 0, hora: '' };
  return {
    idRuta: Number(texto.slice(0, separador)) || 0,
    hora: texto.slice(separador + 1),
  };
};

export const parsearPorcentaje = (valor) => {
  const texto = String(valor ?? '').trim();
  if (!texto) return null;
  const numero = Number(texto.replace(',', '.'));
  if (!Number.isFinite(numero) || numero < 0 || numero > 100) return NaN;
  return Math.round(numero * 100) / 100;
};

export const parsearMonto = (valor) => {
  const texto = String(valor ?? '').trim();
  if (!texto) return null;
  const numero = Number(texto.replace(',', '.'));
  if (!Number.isFinite(numero) || numero < 0) return NaN;
  return Math.round(numero * 100) / 100;
};

export const modoEfectivoRuta = (estado, idRuta) => (
  estado.porRuta.get(Number(idRuta)) || estado.modoGeneral
);

export const modoEfectivoFrecuencia = (estado, idRuta, hora) => (
  estado.porFrecuencia.get(claveFrecuencia(idRuta, hora))
  || modoEfectivoRuta(estado, idRuta)
);

const clonarEstado = (estado) => ({
  modoGeneral: estado.modoGeneral,
  porRuta: new Map(estado.porRuta),
  porFrecuencia: new Map(estado.porFrecuencia),
});

const limpiarExcepcionesRedundantes = (estado, idRuta) => {
  const efectivoRuta = modoEfectivoRuta(estado, idRuta);
  const prefijo = `${Number(idRuta)}:`;
  for (const [clave, modo] of estado.porFrecuencia.entries()) {
    if (clave.startsWith(prefijo) && modo === efectivoRuta) {
      estado.porFrecuencia.delete(clave);
    }
  }
};

/**
 * Estado editable de los modos por ruta/horario a partir de la configuración
 * guardada. Solo conserva excepciones explícitas que difieren de lo heredado.
 */
export const construirEstadoModos = ({ modoGeneral = MODOS_RETENCION.NORMAL, rutas = [] } = {}) => {
  const general = esModoValido(modoGeneral) ? modoGeneral : MODOS_RETENCION.NORMAL;
  const estado = { modoGeneral: general, porRuta: new Map(), porFrecuencia: new Map() };

  for (const ruta of rutas || []) {
    const idRuta = Number(ruta.id_ruta);
    if (!idRuta) continue;
    if (
      ruta.configurada_ruta
      && esModoValido(ruta.modo_ruta)
      && ruta.modo_ruta !== general
    ) {
      estado.porRuta.set(idRuta, ruta.modo_ruta);
    }
    const efectivoRuta = estado.porRuta.get(idRuta) || general;
    for (const f of ruta.frecuencias || []) {
      if (!f.configurada) continue;
      const modo = esModoValido(f.modo) ? f.modo : MODOS_RETENCION.NORMAL;
      if (modo !== efectivoRuta) {
        estado.porFrecuencia.set(claveFrecuencia(idRuta, f.hora), modo);
      }
    }
  }

  return estado;
};

export const cambiarModoGeneral = (estado, modo) => {
  const nuevoModo = esModoValido(modo) ? modo : MODOS_RETENCION.NORMAL;
  const siguiente = clonarEstado(estado);
  siguiente.modoGeneral = nuevoModo;

  for (const [idRuta, modoRuta] of [...siguiente.porRuta.entries()]) {
    if (modoRuta === nuevoModo) siguiente.porRuta.delete(idRuta);
  }
  const rutasAfectadas = new Set([
    ...siguiente.porRuta.keys(),
    ...[...siguiente.porFrecuencia.keys()].map((clave) => separarClave(clave).idRuta),
  ]);
  for (const idRuta of rutasAfectadas) limpiarExcepcionesRedundantes(siguiente, idRuta);
  return siguiente;
};

export const cambiarModoRuta = (estado, idRuta, modo) => {
  const id = Number(idRuta);
  const nuevoModo = esModoValido(modo) ? modo : MODOS_RETENCION.NORMAL;
  const siguiente = clonarEstado(estado);
  if (nuevoModo === siguiente.modoGeneral) siguiente.porRuta.delete(id);
  else siguiente.porRuta.set(id, nuevoModo);
  limpiarExcepcionesRedundantes(siguiente, id);
  return siguiente;
};

export const cambiarModoFrecuencia = (estado, idRuta, hora, modo) => {
  const nuevoModo = esModoValido(modo) ? modo : MODOS_RETENCION.NORMAL;
  const siguiente = clonarEstado(estado);
  const clave = claveFrecuencia(idRuta, hora);
  if (nuevoModo === modoEfectivoRuta(siguiente, idRuta)) siguiente.porFrecuencia.delete(clave);
  else siguiente.porFrecuencia.set(clave, nuevoModo);
  return siguiente;
};

export const contarExcepcionesModos = (estado) => (
  estado.porRuta.size + estado.porFrecuencia.size
);

/** Payload para POST /sucursal/retencionesFrecuencia. */
export const construirPayloadModos = (estado) => {
  const items = [];
  for (const [idRuta, modo] of estado.porRuta.entries()) {
    if (modo !== estado.modoGeneral) items.push({ id_ruta: Number(idRuta), hora: '', modo });
  }
  for (const [clave, modo] of estado.porFrecuencia.entries()) {
    const { idRuta, hora } = separarClave(clave);
    if (!idRuta) continue;
    if (modo !== modoEfectivoRuta(estado, idRuta)) {
      items.push({ id_ruta: idRuta, hora, modo });
    }
  }
  return { modo_general: estado.modoGeneral, items };
};

/**
 * Todas las claves de frecuencia de las rutas. Las rutas sin horarios usan su
 * clave de ruta completa (`id:`). `excluirClave` permite construir "todas
 * menos esa hora".
 */
export const todasLasFrecuenciasDeRutas = (rutas = [], excluirClave = null) => {
  const claves = [];
  for (const ruta of rutas || []) {
    const idRuta = Number(ruta.id_ruta);
    if (!idRuta) continue;
    const frecuencias = ruta.frecuencias || [];
    if (frecuencias.length === 0) {
      const clave = claveRuta(idRuta);
      if (clave !== excluirClave) claves.push(clave);
      continue;
    }
    for (const f of frecuencias) {
      const clave = claveFrecuencia(idRuta, f.hora);
      if (clave !== excluirClave) claves.push(clave);
    }
  }
  return claves;
};

export const rutaEstaCompleta = (seleccion, idRuta) => (
  seleccion.has(claveRuta(Number(idRuta)))
);

export const alternarRutaCompleta = (seleccion, idRuta, frecuencias = []) => {
  const siguiente = new Set(seleccion);
  const id = Number(idRuta);
  const completa = rutaEstaCompleta(siguiente, id);
  siguiente.delete(claveRuta(id));
  for (const f of frecuencias || []) siguiente.delete(claveFrecuencia(id, f.hora));
  if (!completa) siguiente.add(claveRuta(id));
  return siguiente;
};

/**
 * Marca/desmarca una hora. Si la ruta está marcada como "toda la ruta", al
 * desmarcar una hora se queda con las demás: "todas menos esa".
 */
export const alternarHoraRuta = (seleccion, idRuta, hora, frecuencias = []) => {
  const siguiente = new Set(seleccion);
  const id = Number(idRuta);
  const clave = claveFrecuencia(id, hora);
  const completa = rutaEstaCompleta(siguiente, id);

  if (siguiente.has(clave) && !completa) {
    siguiente.delete(clave);
    return siguiente;
  }

  if (completa) {
    siguiente.delete(claveRuta(id));
    for (const f of frecuencias || []) {
      if (f.hora !== hora) siguiente.add(claveFrecuencia(id, f.hora));
    }
    return siguiente;
  }

  siguiente.add(clave);
  return siguiente;
};


/** Aplica una excepción de modo a una ruta completa o a una hora concreta. */
export const establecerExcepcionModo = (estado, { idRuta, hora = '', modo } = {}) => {
  const id = Number(idRuta);
  if (!id) return clonarEstado(estado);
  return hora
    ? cambiarModoFrecuencia(estado, id, hora, modo)
    : cambiarModoRuta(estado, id, modo);
};

/** Quita una excepción de ruta u hora y limpia las que quedan redundantes. */
export const quitarExcepcionModo = (estado, idRuta, hora = '') => {
  const id = Number(idRuta);
  const siguiente = clonarEstado(estado);
  if (!id) return siguiente;
  if (hora) {
    siguiente.porFrecuencia.delete(claveFrecuencia(id, hora));
    return siguiente;
  }
  siguiente.porRuta.delete(id);
  limpiarExcepcionesRedundantes(siguiente, id);
  return siguiente;
};

/** Lista legible de excepciones (ruta completa u hora) para la pantalla simple. */
export const listarExcepcionesModos = (estado, rutas = []) => {
  const nombreRuta = (idRuta) => (
    (rutas || []).find((r) => Number(r.id_ruta) === Number(idRuta))?.nombre_ruta
    || `Ruta #${idRuta}`
  );
  const items = [];

  for (const [idRuta, modo] of estado.porRuta.entries()) {
    if (modo === estado.modoGeneral) continue;
    items.push({
      tipo: 'ruta',
      idRuta: Number(idRuta),
      hora: '',
      modo,
      rutaNombre: nombreRuta(idRuta),
      detalle: 'Toda la ruta',
    });
  }

  for (const [clave, modo] of estado.porFrecuencia.entries()) {
    const { idRuta, hora } = separarClave(clave);
    if (!idRuta || !hora) continue;
    if (modo === modoEfectivoRuta(estado, idRuta)) continue;
    items.push({
      tipo: 'hora',
      idRuta,
      hora,
      modo,
      rutaNombre: nombreRuta(idRuta),
      detalle: `Hora ${hora}`,
    });
  }

  return items.sort((a, b) => {
    const porRuta = a.rutaNombre.localeCompare(b.rutaNombre, 'es');
    if (porRuta !== 0) return porRuta;
    const aCompleta = a.hora === '';
    const bCompleta = b.hora === '';
    if (aCompleta !== bCompleta) return aCompleta ? -1 : 1;
    return a.hora.localeCompare(b.hora);
  });
};

/** Construye el item de un concepto para POST /sucursal/conceptosFrecuencia. */
export const construirItemConcepto = ({
  origen,
  idTipoCobros = 0,
  idTipoDeuda = 0,
  modo = 'TODAS',
  seleccion = new Set(),
  montos = new Map(),
} = {}) => {
  const base = {
    origen,
    id_tipo_cobros: origen === 'COBRO' ? Number(idTipoCobros) : 0,
    id_tipo_deuda: origen === 'DEUDA' ? Number(idTipoDeuda) : 0,
  };

  if (modo !== 'ESPECIFICA') {
    return { ok: true, item: { ...base, todas: true, frecuencias: [] } };
  }
  if (!seleccion || seleccion.size === 0) {
    return { ok: false, error: 'Marca al menos una ruta u hora, o usa «Todas las frecuencias».' };
  }

  const frecuencias = [];
  for (const clave of seleccion) {
    const { idRuta, hora } = separarClave(clave);
    if (!idRuta) continue;
    const monto = parsearMonto(montos?.get(clave));
    if (Number.isNaN(monto)) {
      return { ok: false, error: 'Hay un monto por frecuencia inválido (debe ser un número mayor o igual a 0).' };
    }
    frecuencias.push({ id_ruta: idRuta, hora, monto });
  }
  if (frecuencias.length === 0) {
    return { ok: false, error: 'Marca al menos una ruta u hora, o usa «Todas las frecuencias».' };
  }
  frecuencias.sort((a, b) => (a.id_ruta - b.id_ruta) || a.hora.localeCompare(b.hora));
  return { ok: true, item: { ...base, todas: false, frecuencias } };
};

/** Deja solo los conceptos del catálogo de tipos de cobro (excluye deudas y multas). */
export const filtrarTiposCobro = (conceptos) => (
  Array.isArray(conceptos) ? conceptos.filter((c) => c?.origen === 'COBRO') : []
);

/** Estado de un tipo de cobro en una ruta: no aplica, toda la ruta o algunas horas. */
export const estadoConceptoEnRuta = (concepto, idRuta) => {
  const id = Number(idRuta);
  if (!id) return { activo: false, alcance: 'TODA', horas: [] };
  if (concepto?.todas) return { activo: true, alcance: 'TODA', horas: [] };

  const freqs = (concepto?.frecuencias || []).filter((f) => Number(f.id_ruta) === id);
  if (freqs.length === 0) return { activo: false, alcance: 'TODA', horas: [] };
  if (freqs.some((f) => !f.hora)) return { activo: true, alcance: 'TODA', horas: [] };

  return {
    activo: true,
    alcance: 'HORAS',
    horas: [...new Set(freqs.map((f) => f.hora).filter(Boolean))].sort(),
  };
};

/** Claves de ruta/hora que representan la configuración guardada de un concepto. */
export const seleccionOriginalConcepto = (concepto, rutas = []) => {
  if (concepto?.todas) {
    return new Set((rutas || [])
      .map((r) => Number(r.id_ruta))
      .filter(Boolean)
      .map((idRuta) => claveRuta(idRuta)));
  }
  return new Set((concepto?.frecuencias || [])
    .filter((f) => Number(f.id_ruta))
    .map((f) => claveFrecuencia(f.id_ruta, f.hora || '')));
};

/**
 * Reemplaza la configuración de una ruta dentro de un tipo de cobro,
 * conservando las demás rutas y los montos fijos ya guardados.
 */
export const actualizarConceptoEnRuta = (
  concepto,
  { idRuta, activo, alcance = 'TODA', horas = [] } = {},
  rutas = []
) => {
  const id = Number(idRuta);
  const seleccion = seleccionOriginalConcepto(concepto, rutas);
  const montosOriginales = new Map();
  for (const f of concepto?.frecuencias || []) {
    if (f?.monto === null || f?.monto === undefined) continue;
    const clave = claveFrecuencia(f.id_ruta, f.hora || '');
    montosOriginales.set(clave, Number(f.monto));
  }

  const claveDeRuta = claveRuta(id);
  const montoRuta = montosOriginales.get(claveDeRuta);
  const montos = new Map(montosOriginales);
  const prefijo = `${id}:`;
  for (const clave of [...seleccion]) {
    if (clave.startsWith(prefijo)) seleccion.delete(clave);
  }
  for (const clave of [...montos.keys()]) {
    if (clave.startsWith(prefijo)) montos.delete(clave);
  }

  if (activo && id) {
    const ruta = (rutas || []).find((r) => Number(r.id_ruta) === id);
    const horasRuta = (ruta?.frecuencias || []).map((f) => f.hora).filter(Boolean);
    const asignarMonto = (claveNueva) => {
      if (montosOriginales.has(claveNueva)) montos.set(claveNueva, montosOriginales.get(claveNueva));
      else if (montoRuta !== undefined) montos.set(claveNueva, montoRuta);
    };

    if (alcance === 'TODA' || horasRuta.length === 0) {
      seleccion.add(claveDeRuta);
      asignarMonto(claveDeRuta);
    } else {
      const marcadas = new Set(horas || []);
      for (const hora of horasRuta) {
        if (!marcadas.has(hora)) continue;
        const clave = claveFrecuencia(id, hora);
        seleccion.add(clave);
        asignarMonto(clave);
      }
    }
  }

  return { seleccion, montos };
};

export const mismoConjuntoClaves = (a, b) => (
  a.size === b.size && [...a].every((clave) => b.has(clave))
);

export const listarTiposCobroEnRuta = (conceptos, idRuta) => {
  const resultado = [];
  for (const concepto of conceptos || []) {
    if (
      concepto?.origen !== 'COBRO'
      || concepto.aplica_sucursal === false
      || concepto.activo_global === false
    ) continue;
    const estado = estadoConceptoEnRuta(concepto, idRuta);
    if (!estado.activo) continue;
    resultado.push({
      key: concepto.key,
      nombre: concepto.nombre,
      monto: Number(concepto.monto) || 0,
      alcance: estado.alcance,
      horas: estado.horas,
    });
  }
  return resultado;
};

/** Construye el item de un tipo de cobro tras cambiar su configuración en una ruta. */
export const construirItemTiposCobroRuta = (concepto, estadoRuta, rutas = []) => {
  const { seleccion, montos } = actualizarConceptoEnRuta(concepto, estadoRuta, rutas);
  if (seleccion.size === 0) {
    return { ok: false, error: 'Debe aplicarse en al menos una ruta u hora.' };
  }

  const todasLasRutas = (rutas || []).length > 0
    && seleccion.size === (rutas || []).length
    && (rutas || []).every((r) => seleccion.has(claveRuta(r.id_ruta)));

  return construirItemConcepto({
    origen: concepto.origen,
    idTipoCobros: concepto.id_tipo_cobros,
    idTipoDeuda: concepto.id_tipo_deuda,
    modo: todasLasRutas ? 'TODAS' : 'ESPECIFICA',
    seleccion,
    montos,
  });
};

/** Excepciones guardadas de una ruta: modo para toda la ruta y horas especiales. */
export const listarExcepcionesRuta = (estado, idRuta) => {
  const id = Number(idRuta);
  if (!id) return { modoRuta: '', horas: [] };
  const horas = [];
  for (const [clave, modo] of estado.porFrecuencia.entries()) {
    const { idRuta: idFila, hora } = separarClave(clave);
    if (idFila === id && hora) horas.push({ hora, modo });
  }
  horas.sort((a, b) => a.hora.localeCompare(b.hora));
  return { modoRuta: estado.porRuta.get(id) || '', horas };
};

/**
 * Aplica la configuración elegida para una ruta completa:
 * - TODAS: un modo para todas las horas de la ruta.
 * - HORAS: un modo para las horas marcadas y otro (o el general) para las demás.
 */
export const aplicarConfiguracionRuta = (
  estado,
  { idRuta, alcance = 'TODAS', modo, horas = [], modoResto = '' } = {}
) => {
  const id = Number(idRuta);
  const siguiente = clonarEstado(estado);
  if (!id) return siguiente;

  siguiente.porRuta.delete(id);
  for (const clave of [...siguiente.porFrecuencia.keys()]) {
    if (separarClave(clave).idRuta === id) siguiente.porFrecuencia.delete(clave);
  }

  const general = siguiente.modoGeneral;
  const modoFinal = esModoValido(modo) ? modo : MODOS_RETENCION.NORMAL;

  if (alcance === 'HORAS') {
    const resto = esModoValido(modoResto) ? modoResto : general;
    if (resto !== general) siguiente.porRuta.set(id, resto);
    for (const hora of new Set(horas || [])) {
      const textoHora = String(hora || '').trim();
      if (!textoHora) continue;
      if (modoFinal !== resto) {
        siguiente.porFrecuencia.set(claveFrecuencia(id, textoHora), modoFinal);
      }
    }
    return siguiente;
  }

  if (modoFinal !== general) siguiente.porRuta.set(id, modoFinal);
  return siguiente;
};

export const TEMPLATE_STORAGE_KEY = 'plantillas_asientos';
export const TEMPLATE_MIGRATION_KEY = 'plantillas_asientos_migracion_v1';

export const normalizarConfigAsientos = (config) => {
  let parsed = config;
  if (typeof config === 'string') {
    try { parsed = JSON.parse(config); } catch { return null; }
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.pisos)) return null;
  return {
    gridWidth: Number(parsed.gridWidth) || 12,
    gridHeight: Number(parsed.gridHeight) || 12,
    pisos: parsed.pisos.map((piso) => {
      const ordenado = {};
      Object.keys(piso || {}).sort().forEach((key) => {
        const match = key.match(/^(?:cell|mc)_(\d+)_(\d+)_(\d+)$/);
        const newKey = match ? `mc_${match[1]}_${match[2]}_${match[3]}` : key;
        const valor = piso[key];
        if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
          const celda = {};
          Object.keys(valor).sort().forEach((campo) => { celda[campo] = valor[campo]; });
          ordenado[newKey] = celda;
        } else {
          ordenado[newKey] = valor;
        }
      });
      return ordenado;
    }),
  };
};

export const serializarConfigAsientos = (config) => {
  const normalizada = normalizarConfigAsientos(config);
  return normalizada ? JSON.stringify(normalizada) : null;
};

export const configsAsientosIguales = (a, b) => {
  const ca = serializarConfigAsientos(a);
  const cb = serializarConfigAsientos(b);
  return !!ca && ca === cb;
};

export const normalizarPlantilla = (t) => {
  if (!t) return null;
  const config = normalizarConfigAsientos(t.config);
  if (!config) return null;
  const id = t.id ?? t.id_plantilla_asientos;
  if (id === undefined || id === null) return null;
  return { id, nombre: String(t.nombre || '').trim(), config };
};

export const contarAsientosConfig = (config) => {
  const normalizada = normalizarConfigAsientos(config);
  if (!normalizada) return 0;
  let total = 0;
  for (const piso of normalizada.pisos) {
    for (const valor of Object.values(piso || {})) {
      if (valor && valor.tipo === 'asiento') total++;
    }
  }
  return total;
};

export const detallePlantilla = (plantilla) => {
  const config = normalizarConfigAsientos(plantilla?.config);
  if (!config) return '';
  const total = contarAsientosConfig(config);
  return `${total} asiento${total === 1 ? '' : 's'} · ${config.gridWidth}×${config.gridHeight}`;
};

export const etiquetaPlantilla = (plantilla) => {
  const nombre = String(plantilla?.nombre || '').trim();
  const detalle = detallePlantilla(plantilla);
  return detalle ? `${nombre} (${detalle})` : nombre;
};

const normalizarNombrePlantilla = (nombre) => String(nombre || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '');

const digitosDeNombre = (nombre) => (String(nombre || '').match(/\d+/g) || []).join('|');

export const distanciaEdicion = (a = '', b = '') => {
  const s = String(a);
  const t = String(b);
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  let anterior = Array.from({ length: t.length + 1 }, (_, j) => j);
  for (let i = 1; i <= s.length; i++) {
    const actual = [i];
    for (let j = 1; j <= t.length; j++) {
      const costo = s[i - 1] === t[j - 1] ? 0 : 1;
      actual[j] = Math.min(anterior[j] + 1, actual[j - 1] + 1, anterior[j - 1] + costo);
    }
    anterior = actual;
  }
  return anterior[t.length];
};

export const buscarPlantillaPorNombre = (nombre, plantillas = []) => {
  const clave = normalizarNombrePlantilla(nombre);
  if (!clave) return null;
  return plantillas.find((t) => normalizarNombrePlantilla(t?.nombre) === clave) || null;
};

/**
 * Detecta nombres casi idénticos (una errata, distinto espaciado o acentos)
 * para evitar crear plantillas duplicadas como "39AsintosHo" y "39AsientosHo".
 * No considera parecidas plantillas con distinto número de asientos ni con
 * sufijos de orientación ("Ho") que cambian la cuadrícula.
 */
export const buscarPlantillaSimilar = (nombre, plantillas = []) => {
  const clave = normalizarNombrePlantilla(nombre);
  const digitos = digitosDeNombre(nombre);
  if (!clave) return null;
  let mejor = null;
  let mejorDistancia = Infinity;
  for (const plantilla of plantillas) {
    const claveT = normalizarNombrePlantilla(plantilla?.nombre);
    if (!claveT || claveT === clave) continue;
    if (digitosDeNombre(plantilla?.nombre) !== digitos) continue;
    if (Math.abs(claveT.length - clave.length) > 1) continue;
    const distancia = distanciaEdicion(clave, claveT);
    if (distancia <= 1 && distancia < mejorDistancia) {
      mejor = plantilla;
      mejorDistancia = distancia;
    }
  }
  return mejor;
};

export const resolverPlantillaParaMapa = (config, plantillaId, plantillas = []) => {
  if (plantillaId === null || plantillaId === undefined || plantillaId === '') return null;
  const normalizada = normalizarConfigAsientos(config);
  if (!normalizada) return null;
  const plantilla = plantillas.find((t) => String(t?.id) === String(plantillaId));
  if (!plantilla) return null;
  return configsAsientosIguales(plantilla.config, normalizada) ? plantilla.id : null;
};

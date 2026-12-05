export const TARIFAS = [
  { label: 'Normal', value: 1 },
  { label: '50% 3ra Edad', value: 2 },
  { label: '50% Menor', value: 3 },
  { label: '50% Discap.', value: 4 },
  { label: '50% Estudiante', value: 5 },
  { label: 'Gratis Cortesía', value: 6 },
];

export const getTarifaLabel = (val) => {
  const t = TARIFAS.find(t => t.value === val);
  return t ? t.label : 'Normal';
};

export const calcularValorConTarifa = (precio, tarifaTexto) => {
  if (tarifaTexto === 'Normal') return precio;
  if (tarifaTexto.includes('50%')) return precio / 2;
  return 0; // Gratis Cortesía
};

export const calcularDescuento = (precio, tarifaTexto) => {
  if (tarifaTexto === 'Normal') return 0;
  if (tarifaTexto.includes('50%')) return precio / 2;
  return precio; // Gratis Cortesía
};

export const calcularEdad = (fechaNacimiento) => {
  if (!fechaNacimiento) return null;
  const nac = new Date(fechaNacimiento);
  const hoy = new Date();
  let edad = hoy.getFullYear() - nac.getFullYear();
  const mes = hoy.getMonth() - nac.getMonth();
  if (mes < 0 || (mes === 0 && hoy.getDate() < nac.getDate())) edad--;
  return edad;
};

export const tarifaDesdeEdad = (edad) => {
  if (edad === null || edad === undefined) return 1;
  if (edad < 17) return 3;
  if (edad >= 60) return 2;
  return 1;
};

export const horaAMinutos = (horaStr) => {
  if (!horaStr) return 0;
  const [horas, minutos] = horaStr.split(':').map(Number);
  return horas * 60 + (minutos || 0);
};

/// Tolerancia por defecto para vender boletos después de la salida.
/// El backend envía `minutos_gracia_venta` en cada viaje; este es el respaldo.
export const MINUTOS_GRACIA_VENTA = 10;

export const formatearHoraCorta = (hora) => (hora ? String(hora).substring(0, 5) : '');

// Hora de salida del origen del viaje: es la misma para todas las agencias,
// así la frecuencia no cambia según la oficina que vende.
export const obtenerHoraOrigenViaje = (viaje) => (
  viaje?.hora_origen_salida ||
  viaje?.hora_salida_rutas ||
  viaje?.hora ||
  viaje?.hora_salida ||
  ''
);

// Hora en que el bus pasa por la parada de la oficina actual.
export const obtenerHoraSalidaParada = (viaje) => (
  viaje?.hora_salida_parada ||
  obtenerHoraOrigenViaje(viaje)
);

export const obtenerSalidaEfectiva = (viaje, fechaFallback) => {
  if (!viaje) return null;

  const fecha = String(viaje.fecha_viaje || fechaFallback || '').slice(0, 10);
  const hora = String(
    viaje.hora_origen_salida ||
    viaje.hora_salida_rutas ||
    viaje.hora ||
    viaje.hora_salida ||
    ''
  ).slice(0, 8);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^\d{2}:\d{2}(:\d{2})?$/.test(hora)) {
    return null;
  }

  const salida = new Date(`${fecha}T${hora.length === 5 ? `${hora}:00` : hora}`);
  if (Number.isNaN(salida.getTime())) return null;

  const minutosOffset = Number(viaje.minutos_offset_parada ?? viaje.minutos_aplicados ?? 0);
  if (Number.isFinite(minutosOffset) && minutosOffset > 0) {
    salida.setMinutes(salida.getMinutes() + minutosOffset);
  }

  return salida;
};

/**
 * Hasta qué hora se puede vender en la oficina actual: hora en que el bus
 * pasa por la parada + tolerancia de venta. Devuelve `{ hora, dias, fecha }`
 * o `null` si el viaje no trae una hora válida.
 */
export const obtenerHoraLimiteVenta = (viaje, fechaFallback) => {
  const salida = obtenerSalidaEfectiva(viaje, fechaFallback);
  if (!salida) return null;

  const minutosGracia = Number(viaje?.minutos_gracia_venta ?? MINUTOS_GRACIA_VENTA);
  const gracia = Number.isFinite(minutosGracia) ? minutosGracia : MINUTOS_GRACIA_VENTA;
  const limite = new Date(salida.getTime() + gracia * 60000);

  const fechaBase = String(viaje?.fecha_viaje || fechaFallback || '').slice(0, 10);
  const fechaLimite = `${limite.getFullYear()}-${String(limite.getMonth() + 1).padStart(2, '0')}-${String(limite.getDate()).padStart(2, '0')}`;
  const dias = /^\d{4}-\d{2}-\d{2}$/.test(fechaBase)
    ? Math.round((new Date(`${fechaLimite}T00:00:00`) - new Date(`${fechaBase}T00:00:00`)) / 86400000)
    : 0;

  return {
    hora: `${String(limite.getHours()).padStart(2, '0')}:${String(limite.getMinutes()).padStart(2, '0')}`,
    dias: Number.isFinite(dias) ? dias : 0,
    fecha: limite
  };
};

export const hoyLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const getSessionUser = () => {
  let user = {};
  try {
    const userData = sessionStorage.getItem('user_data') || localStorage.getItem('user_data');
    if (userData) user = { ...user, ...JSON.parse(userData) };
  } catch (e) { }
  try {
    const usuario = sessionStorage.getItem('usuario') || localStorage.getItem('usuario');
    if (usuario) user = { ...user, ...JSON.parse(usuario) };
  } catch (e) { }
  return user;
};

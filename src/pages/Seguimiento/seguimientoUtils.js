/** El estado 3 es el que registra el sistema al entregar; el 10 se mantiene por compatibilidad. */
export const esEstadoEntregado = (value) => ['3', '10'].includes(String(value));

/** Estado 2 = POR ENTREGAR: ingreso de la guía a la oficina de llegada. */
export const esEstadoIngresoOficina = (value) => String(value) === '2';

export const esSuperAdminUsuario = (user) =>
  Number(user?.rol_usuario ?? user?.rol ?? 0) === 5 || user?.is_super_admin === true;

/**
 * Solo el Super Administrador puede dar de baja un ingreso a oficina
 * (seguimiento POR ENTREGAR) de una guía aún no entregada.
 */
export const puedeDarDeBajaIngresoOficina = ({
  user,
  record,
  isNotaVenta = false,
  guiaAnulada = false,
  guiaEntregada = false,
}) =>
  !isNotaVenta &&
  esSuperAdminUsuario(user) &&
  esEstadoIngresoOficina(record?.estado_seguimiento) &&
  !guiaAnulada &&
  !guiaEntregada;

import { api, clienteApi } from '../config/axios';
import { normalizarCorreo, validarCorreo } from '../utils/emailValidation';
import { inferirTipoIdentificacion, tipoIdentificacionACodigo } from '../utils/identificacionUtils';
import { normalizarTelefono } from '../utils/telefonoUtils';
import { obtenerConRespaldoPrincipal } from './clienteLookupFallback';

/**
 * El catálogo que usan las guías vive en el microservicio `clientesfp`
 * (base central). El módulo "Clientes" del sistema guarda en la base del
 * tenant, así que un cliente registrado allí no aparecía en las guías y el
 * formulario volvía a pedir correo/teléfono. Este servicio une ambos
 * directorios: completa el contacto desde la base del tenant y lo sincroniza
 * a la central para que la próxima búsqueda ya lo encuentre completo.
 */

export { normalizarTelefono };

const filasDe = (data) => (Array.isArray(data) ? data : data ? [data] : [])
  .filter((fila) => fila && typeof fila === 'object');

const emailValido = (email) => Boolean(email) && validarCorreo(email, { permitirVacio: true }).valido;

const contactoDe = (fila) => {
  if (!fila) return { email: '', telefono: '' };
  return {
    email: normalizarCorreo(fila.email_cliente ?? fila.correo_cliente ?? fila.email),
    telefono: normalizarTelefono(fila.telefono_cliente ?? fila.telefono ?? fila.celular),
  };
};

const buscarEnDirectorioLocal = async (identificacion) => {
  try {
    const { data } = await api.get('/cliente/clientebusquedaIdentificacion', {
      params: { identificacion_busqueda: identificacion },
    });
    if (data?.success === false) return null;
    return filasDe(data?.data)[0] || null;
  } catch (error) {
    console.warn('[clientes] No se pudo consultar el directorio local:', error?.message);
    return null;
  }
};

const crearEnDirectorioCentral = async (local) => {
  const tipo = tipoIdentificacionACodigo(local.tipo_identificacion_cliente || local.tipo_identificacion)
    || inferirTipoIdentificacion(local.identificacion_cliente);
  const contacto = contactoDe(local);
  const telefono = contacto.telefono;
  // No propagar al directorio central correos de relleno o inválidos.
  const email = emailValido(contacto.email) ? contacto.email : '';

  const { data } = await clienteApi.post('/cliente/ingresarActualizarCliente', {
    identificacion_cliente: local.identificacion_cliente,
    tipo_identificacion_cliente: tipo,
    nombre_cliente: local.nombre_cliente || '',
    direccion_cliente: local.direccion_cliente || '',
    correo_cliente: email,
    telefono_cliente: telefono,
    fecha_nacimiento: local.fecha_nacimiento || null,
  });

  const creado = filasDe(data?.data)[0];
  if (!creado) return null;
  return {
    ...creado,
    tipo_identificacion_cliente: creado.tipo_identificacion_cliente || tipo,
  };
};

const sincronizarContactoEnCentral = async (central, contacto) => {
  const tipo = tipoIdentificacionACodigo(central.tipo_identificacion_cliente)
    || central.tipo_identificacion_cliente;

  await clienteApi.post('/cliente/actualizarCliente', {
    id_cliente: central.id_cliente || null,
    identificacion_original: central.identificacion_cliente,
    identificacion_cliente: central.identificacion_cliente,
    tipo_identificacion_cliente: tipo,
    nombre_cliente: central.nombre_cliente || '',
    direccion_cliente: central.direccion_cliente || '',
    correo_cliente: contacto.email,
    telefono_cliente: contacto.telefono,
    fecha_nacimiento: null,
  });
};

export const buscarClientePorIdentificacion = async (identificacion) => {
  const payload = await obtenerConRespaldoPrincipal(
    async () => {
      const { data } = await clienteApi.get('/cliente/clientebusquedaIdentificacion', {
        params: { identificacion_busqueda: identificacion },
      });
      return data;
    },
    () => buscarEnDirectorioLocal(identificacion),
  );

  const filas = filasDe(payload?.data);
  const central = filas[0];

  // No está en el directorio central: puede ser un cliente registrado desde
  // el módulo "Clientes" (base del tenant). Se crea en la central y se usa.
  if (!central) {
    if (payload?.success === false) return payload;

    const local = await buscarEnDirectorioLocal(identificacion);
    if (!local) return payload;

    try {
      const creado = await crearEnDirectorioCentral(local);
      if (creado) {
        return { ...payload, success: true, total: 1, data: [creado], fuente: 'directorio-local' };
      }
    } catch (error) {
      console.warn('[clientes] No se pudo registrar el cliente local en el directorio central:', error?.message);
    }

    return payload;
  }

  const contactoCentral = contactoDe(central);
  const faltaContacto = !emailValido(contactoCentral.email) || !contactoCentral.telefono;
  if (!faltaContacto) return payload;

  const local = await buscarEnDirectorioLocal(identificacion);
  const contactoLocal = contactoDe(local);

  const email = emailValido(contactoLocal.email) ? contactoLocal.email : contactoCentral.email;
  const telefono = contactoLocal.telefono || contactoCentral.telefono;

  if (email === contactoCentral.email && telefono === contactoCentral.telefono) {
    return payload;
  }

  try {
    await sincronizarContactoEnCentral(central, { email, telefono });
  } catch (error) {
    console.warn('[clientes] No se pudo sincronizar el contacto al directorio central:', error?.message);
  }

  return {
    ...payload,
    success: true,
    total: payload?.total ?? 1,
    data: [{ ...central, email_cliente: email, telefono_cliente: telefono }, ...filas.slice(1)],
  };
};

// ─── Guardado del contacto capturado al emitir una guía o un boleto ─────────

// Identificaciones del cliente genérico: su contacto es compartido y no debe
// recibir el correo/celular de un cliente real.
const IDENTIFICACIONES_GENERICAS = new Set(['9999999999', '9999999999999']);

const esClienteGenerico = (identificacion, nombre) => {
  const documento = String(identificacion ?? '').replace(/\D/g, '');
  return IDENTIFICACIONES_GENERICAS.has(documento)
    || String(nombre ?? '').trim().toUpperCase() === 'CONSUMIDOR FINAL';
};

/**
 * Guarda en el directorio de clientes el correo/celular que el oficinista
 * capturó al emitir una guía o un boleto. Antes esos datos quedaban solo en el
 * documento y el cliente que volvía a comprar los tenía que dictar otra vez.
 *
 * Nunca borra un dato existente: solo completa o reemplaza con valores no
 * vacíos. Se escribe en el directorio central (el que consultan guías y
 * boletería) y en la base del tenant (listado Clientes).
 */
export const guardarContactoCliente = async (cliente = {}) => {
  const identificacion = String(
    cliente.identificacion || cliente.identificacion_cliente || ''
  ).trim().toUpperCase();
  const nombre = String(cliente.nombre || cliente.nombre_cliente || '').trim();
  if (!identificacion || esClienteGenerico(identificacion, nombre)) {
    return { success: true, omitido: true };
  }

  const emailCapturado = normalizarCorreo(cliente.email || cliente.correo_cliente || cliente.email_cliente);
  // Un correo inválido/de relleno no se guarda ni se propaga como contacto.
  const email = emailValido(emailCapturado) ? emailCapturado : '';
  const telefono = normalizarTelefono(cliente.telefono || cliente.telefono_cliente);
  if (!email && !telefono) {
    return { success: true, omitido: true };
  }

  let central = null;
  try {
    const { data } = await clienteApi.get('/cliente/clientebusquedaIdentificacion', {
      params: { identificacion_busqueda: identificacion },
    });
    central = filasDe(data?.data)[0] || null;
  } catch (error) {
    console.warn('[clientes] No se pudo consultar el cliente antes de guardar el contacto:', error?.message);
  }

  const emailCentral = emailValido(normalizarCorreo(central?.email_cliente))
    ? normalizarCorreo(central?.email_cliente)
    : '';
  const telefonoCentral = normalizarTelefono(central?.telefono_cliente);

  const registro = {
    id_cliente: central?.id_cliente ?? null,
    identificacion_cliente: identificacion,
    tipo_identificacion_cliente: tipoIdentificacionACodigo(
      central?.tipo_identificacion_cliente || cliente.tipo_identificacion
    ) || inferirTipoIdentificacion(identificacion),
    nombre_cliente: nombre || central?.nombre_cliente || '',
    direccion_cliente: String(cliente.direccion || cliente.direccion_cliente || '').trim()
      || central?.direccion_cliente || '',
    correo_cliente: email || emailCentral,
    telefono_cliente: telefono || telefonoCentral,
    fecha_nacimiento: central?.fecha_nacimiento || null,
  };

  const resultado = { success: true, central: true, local: true };

  const centralCambia = !central
    || registro.correo_cliente !== emailCentral
    || registro.telefono_cliente !== telefonoCentral
    || (!String(central.nombre_cliente || '').trim() && Boolean(registro.nombre_cliente))
    || (!String(central.direccion_cliente || '').trim() && Boolean(registro.direccion_cliente));

  if (centralCambia) {
    try {
      const { data } = await clienteApi.post('/cliente/ingresarActualizarCliente', registro);
      if (data?.success === false) {
        resultado.success = false;
        resultado.central = false;
      }
    } catch (error) {
      console.warn('[clientes] El directorio central no guardó el contacto:', error?.message);
      resultado.success = false;
      resultado.central = false;
    }
  }

  try {
    // Sin id_cliente: el id del directorio central no es el de la base del
    // tenant; el backend local resuelve el cliente por identificación.
    const { data } = await api.post('/cliente/ingresarActualizarCliente', {
      identificacion_cliente: registro.identificacion_cliente,
      tipo_identificacion_cliente: registro.tipo_identificacion_cliente,
      nombre_cliente: registro.nombre_cliente,
      direccion_cliente: registro.direccion_cliente,
      correo_cliente: registro.correo_cliente,
      telefono_cliente: registro.telefono_cliente,
      fecha_nacimiento: registro.fecha_nacimiento,
    });
    if (data?.success === false) resultado.local = false;
  } catch (error) {
    console.warn('[clientes] La base del tenant no guardó el contacto:', error?.message);
    resultado.local = false;
  }

  return resultado;
};

/**
 * Guarda el contacto de varios clientes de un documento (remitente,
 * destinatario, "Otros"). Devuelve false si al menos uno no se pudo guardar.
 */
export const guardarContactosClientes = async (clientes = []) => {
  const lista = clientes.filter(
    (cliente) => cliente && (cliente.identificacion || cliente.identificacion_cliente)
  );
  if (lista.length === 0) return true;

  const resultados = await Promise.allSettled(
    lista.map((cliente) => guardarContactoCliente(cliente))
  );
  return resultados.every(
    (resultado) => resultado.status === 'fulfilled' && resultado.value?.success !== false
  );
};

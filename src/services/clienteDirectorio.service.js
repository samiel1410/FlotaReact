import { api, clienteApi } from '../config/axios';
import { normalizarCorreo, validarCorreo } from '../utils/emailValidation';
import { inferirTipoIdentificacion, tipoIdentificacionACodigo } from '../utils/identificacionUtils';

/**
 * El catálogo que usan las guías vive en el microservicio `clientesfp`
 * (base central). El módulo "Clientes" del sistema guarda en la base del
 * tenant, así que un cliente registrado allí no aparecía en las guías y el
 * formulario volvía a pedir correo/teléfono. Este servicio une ambos
 * directorios: completa el contacto desde la base del tenant y lo sincroniza
 * a la central para que la próxima búsqueda ya lo encuentre completo.
 */

const TOKENS_VACIOS = new Set(['', 'null', 'undefined', 'nan', 'none', 'ninguno', 'n/a', 'na']);

export const normalizarTelefono = (valor) => {
  const texto = valor === null || valor === undefined ? '' : String(valor).trim();
  if (TOKENS_VACIOS.has(texto.toLowerCase())) return '';
  return texto.replace(/\D/g, '');
};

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
  const { email, telefono } = contactoDe(local);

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
  const { data: payload } = await clienteApi.get('/cliente/clientebusquedaIdentificacion', {
    params: { identificacion_busqueda: identificacion },
  });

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

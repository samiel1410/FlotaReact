import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { clienteApi } from '../../../config/axios';
import { guardarContactoCliente, normalizarTelefono } from '../../../services/clienteDirectorio.service';
import { validarCorreo, describirCorreo, normalizarCorreo } from '../../../utils/emailValidation';
import {
  esCorreoGenerico,
  generarCorreoGenerico,
  normalizarConfigCorreoGenerico,
} from '../../../utils/correoGenerico';
import {
  inferirTipoIdentificacionCliente,
  maxLengthIdentificacion,
  normalizarTipoIdentificacion,
  sanitizarIdentificacion,
  tipoIdentificacionACodigo,
  validarIdentificacion as validarDocumentoIdentificacion,
} from '../../../utils/identificacionUtils';

const TIPOS_IDENTIFICACION = [
  { value: 'Cedula', label: 'Cédula' },
  { value: 'RUC', label: 'RUC' },
  { value: 'Pasaporte', label: 'Pasaporte' },
  { value: 'Exterior', label: 'Extranjero (Identificación del exterior)' },
];

// Código corto de la utilidad ('C'/'R'/'P'/'E') → valor del combo del modal.
const TIPO_MODAL_POR_CODIGO = {
  C: 'Cedula',
  R: 'RUC',
  P: 'Pasaporte',
  E: 'Exterior',
};

const tipoParaModal = (identificacion, tipo = null) =>
  TIPO_MODAL_POR_CODIGO[inferirTipoIdentificacionCliente(identificacion, tipo)] || 'Cedula';

export const NuevoClienteModal = ({ isOpen, onClose, onClienteCreado, clienteInicial, identificacionInicial = '', isForcedEdit = false, correoGenericoConfig }) => {
  const configCorreoGenerico = normalizarConfigCorreoGenerico(correoGenericoConfig);
  const correoGenericoPara = (ident) => generarCorreoGenerico({
    identificacion: ident,
    ...configCorreoGenerico,
  });
  const [tipoIdentificacion, setTipoIdentificacion] = useState('Cedula');
  const [identificacion, setIdentificacion] = useState('');
  const [nombres, setNombres] = useState('');
  const [direccion, setDireccion] = useState('');
  const [celular, setCelular] = useState('');
  const [correo, setCorreo] = useState('');
  const [fechaNacimiento, setFechaNacimiento] = useState('');
  const [saving, setSaving] = useState(false);
  const [validacionId, setValidacionId] = useState(null); // null | { valido: bool, msg: string }

  // Cargar datos del cliente a editar cuando se abre el modal
  useEffect(() => {
    if (!isOpen) return;
    if (clienteInicial) {
      // El backend devuelve la etiqueta ('CÉDULA', 'PASAPORTE',
      // 'IDENTIFICACIÓN DEL EXTERIOR'…) o el código SRI ('05', '06', '08').
      const id = String(clienteInicial.identificacion_cliente || clienteInicial.identificacion || '')
        .trim()
        .toUpperCase();
      const tipoGuardado = normalizarTipoIdentificacion(clienteInicial.tipo_identificacion_cliente);

      setTipoIdentificacion(tipoParaModal(id, tipoGuardado));
      setIdentificacion(id);
      setNombres(clienteInicial.nombre_cliente || clienteInicial.nombres || '');
      setDireccion(clienteInicial.direccion_cliente || clienteInicial.direccion || '');
      setCelular(normalizarTelefono(clienteInicial.telefono_cliente || clienteInicial.celular || ''));
      const correoGuardado = normalizarCorreo(clienteInicial.email_cliente || clienteInicial.correo || '');
      const correoInicial = validarCorreo(correoGuardado, { permitirVacio: true }).valido
        ? correoGuardado
        : '';
      const correoAuto = !correoInicial && configCorreoGenerico.habilitado ? correoGenericoPara(id) : '';
      setCorreo(correoInicial || correoAuto);
      setFechaNacimiento(clienteInicial.fecha_nacimiento || clienteInicial.fechaNacimiento || '');
      setValidacionId(null);
    } else {
      resetForm();
      // Precarga la identificación buscada (cédula, RUC o pasaporte) sin
      // descartar letras: los documentos de extranjeros son alfanuméricos.
      const ci = String(identificacionInicial || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (ci) {
        setTipoIdentificacion(tipoParaModal(ci));
        setIdentificacion(ci);
        if (configCorreoGenerico.habilitado) setCorreo(correoGenericoPara(ci));
      }
    }
  }, [isOpen, clienteInicial, identificacionInicial]);

  const resetForm = () => {
    setTipoIdentificacion('Cedula');
    setIdentificacion('');
    setNombres('');
    setDireccion('');
    setCelular('');
    setCorreo('');
    setFechaNacimiento('');
    setValidacionId(null);
  };

  const esEdicion = !!clienteInicial;
  const usarCorreoGenerico = Boolean(correo) && esCorreoGenerico(correo, configCorreoGenerico);
  const correoGenericoPosible = correoGenericoPara(identificacion);

  const actualizarCorreoPorIdentificacion = (valor) => {
    const auto = correoGenericoPara(valor);
    if (!auto) return;
    if (usarCorreoGenerico || (!correo && configCorreoGenerico.habilitado)) {
      setCorreo(auto);
    }
  };

  const validarIdentificacion = (tipo, valor) => {
    if (!valor) return null;
    const resultado = validarDocumentoIdentificacion(valor, tipo);
    return { valido: resultado.valido, msg: resultado.mensaje };
  };

  // Solo se deduce cédula/RUC cuando el usuario no eligió explícitamente un
  // documento de extranjero: si eligió Pasaporte/Exterior, su elección manda
  // (un pasaporte puede ser solo numérico y no tener 10 ni 13 dígitos).
  const getEffectiveTipo = (id, currentTipo) => {
    if (currentTipo === 'Pasaporte' || currentTipo === 'Exterior') return currentTipo;
    const valor = String(id ?? '').trim();
    // Si aparece una letra es un pasaporte / documento del exterior, aunque
    // el combo esté en Cédula: así se puede pegar el pasaporte directamente.
    if (/[A-Za-z]/.test(valor)) return 'Pasaporte';
    if (/^\d{13}$/.test(valor)) return 'RUC';
    if (/^\d{10}$/.test(valor)) return 'Cedula';
    return currentTipo;
  };

  const handleIdentificacionChange = (e) => {
    const effectiveTipo = getEffectiveTipo(e.target.value, tipoIdentificacion);
    const val = sanitizarIdentificacion(e.target.value, effectiveTipo)
      .slice(0, maxLengthIdentificacion(effectiveTipo));
    setIdentificacion(val);
    if (effectiveTipo !== tipoIdentificacion) setTipoIdentificacion(effectiveTipo);
    setValidacionId(validarIdentificacion(effectiveTipo, val));
    actualizarCorreoPorIdentificacion(val);
  };

  const handleTipoChange = (e) => {
    const nuevoTipo = e.target.value;
    const valor = sanitizarIdentificacion(identificacion, nuevoTipo)
      .slice(0, maxLengthIdentificacion(nuevoTipo));
    setTipoIdentificacion(nuevoTipo);
    setIdentificacion(valor);
    setValidacionId(validarIdentificacion(nuevoTipo, valor));
    actualizarCorreoPorIdentificacion(valor);
  };

  const getMaxLength = () => maxLengthIdentificacion(tipoIdentificacion);

  const handleGuardar = async () => {
    console.log('[NuevoClienteModal] Guardar cliente:', { tipoIdentificacion, identificacion, nombres, direccion, celular, correo, fechaNacimiento });
    if (!identificacion) { console.log('[NuevoClienteModal] ⛔ Validación: falta identificación'); toast.error('Ingrese la identificación'); return; }
    const validacionDocumento = validarIdentificacion(tipoIdentificacion, identificacion);
    if (validacionDocumento && !validacionDocumento.valido) {
      toast.error(validacionDocumento.msg);
      return;
    }
    if (!nombres) { console.log('[NuevoClienteModal] ⛔ Validación: falta nombre'); toast.error('Ingrese los nombres'); return; }
    // El correo genérico es intencional (no recibe mensajes); solo se valida
    // que los correos reales tengan un formato/dominio confiable.
    if (correo && !usarCorreoGenerico) {
      const validacionCorreo = validarCorreo(correo);
      if (!validacionCorreo.valido) {
        toast.error(describirCorreo(validacionCorreo));
        return;
      }
    }
    console.log('[NuevoClienteModal] ✅ Validación pasó, enviando petición...');

    setSaving(true);
    try {
      // El directorio de clientes guarda el código SRI (05 cédula, 04 RUC,
      // 06 pasaporte, 08 exterior) y así lo devuelve en las búsquedas.
      const tipoIdentificacionCodigo = tipoIdentificacionACodigo(tipoIdentificacion) || tipoIdentificacion;
      const telefonoCapturado = normalizarTelefono(celular);
      const correoCapturado = normalizarCorreo(correo);
      // El correo genérico del sistema no es un correo real del cliente.
      const correoParaGuardar = correoCapturado && !esCorreoGenerico(correoCapturado, configCorreoGenerico)
        ? correoCapturado
        : '';

      // Se completa con lo que el cliente ya tiene en el directorio: guardar
      // al mismo cliente sin escribir el contacto (o con un relleno) no puede
      // borrar el teléfono/correo que ya estaba registrado.
      let existente = null;
      try {
        const busqueda = await clienteApi.get('/cliente/clientebusquedaIdentificacion', {
          params: { identificacion_busqueda: identificacion }
        });
        existente = busqueda?.data?.data?.[0] || null;
      } catch (errorBusqueda) {
        console.warn('[NuevoClienteModal] No se pudo consultar el cliente antes de guardar:', errorBusqueda?.message);
      }
      const correoExistenteRaw = normalizarCorreo(existente?.email_cliente);
      const correoExistente = validarCorreo(correoExistenteRaw, { permitirVacio: true }).valido
        ? correoExistenteRaw
        : '';
      const telefonoFinal = telefonoCapturado || normalizarTelefono(existente?.telefono_cliente);
      const correoFinal = correoParaGuardar || correoExistente;
      const nombreFinal = nombres || existente?.nombre_cliente || '';
      const direccionFinal = direccion || existente?.direccion_cliente || '';

      const body = {
        tipo_identificacion_cliente: tipoIdentificacionCodigo,
        identificacion_cliente: identificacion,
        nombre_cliente: nombreFinal,
        direccion_cliente: direccionFinal,
        telefono_cliente: telefonoFinal,
        email_cliente: correoFinal,
        fecha_nacimiento: fechaNacimiento || existente?.fecha_nacimiento || null,
      };
      // Si es edición, incluir el id_cliente para que el backend actualice
      if (esEdicion) {
        body.id_cliente = clienteInicial.id_cliente;
      }
      const response = await clienteApi.post('/cliente/ingresarActualizarCliente', body);
      const data = response.data;
      if (data.success) {
        // El directorio central ya quedó con los datos; este paso espeja el
        // contacto en la base del tenant (listado Clientes).
        void guardarContactoCliente({
          identificacion,
          tipo_identificacion: tipoIdentificacionCodigo,
          nombre: nombreFinal,
          direccion: direccionFinal,
          telefono: telefonoFinal,
          email: correoFinal,
        });
        // tipo 3 = cliente ya existía, buscar su ID
        if (data.tipo === 3) {
          const searchRes = await clienteApi.get('/cliente/clientebusquedaIdentificacion', {
            params: { identificacion_busqueda: identificacion }
          });
          const searchData = searchRes.data;
          if (searchData.success && searchData.total > 0) {
            const existing = searchData.data[0];
            const correoExisting = normalizarCorreo(existing.email_cliente);
            const nuevoCliente = {
              id_cliente: existing.id_cliente,
              identificacion_cliente: identificacion,
              tipo_identificacion_cliente: existing.tipo_identificacion_cliente || tipoIdentificacionCodigo,
              nombre_cliente: existing.nombre_cliente,
              direccion_cliente: existing.direccion_cliente,
              telefono_cliente: normalizarTelefono(existing.telefono_cliente),
              email_cliente: validarCorreo(correoExisting, { permitirVacio: true }).valido ? correoExisting : '',
              fecha_nacimiento: existing.fecha_nacimiento,
            };
            onClienteCreado(nuevoCliente, esEdicion);
            resetForm();
            onClose();
            return;
          }
        }
        const clienteData = Array.isArray(data.data) ? data.data[0] : data.data || {};
        const correoRespuesta = normalizarCorreo(clienteData?.email_cliente ?? correoFinal);
        const nuevoCliente = {
          id_cliente: clienteData?.id_cliente || data.id_cliente,
          identificacion_cliente: identificacion,
          tipo_identificacion_cliente: clienteData?.tipo_identificacion_cliente || tipoIdentificacionCodigo,
          nombre_cliente: clienteData?.nombre_cliente || nombreFinal,
          direccion_cliente: clienteData?.direccion_cliente || direccionFinal,
          telefono_cliente: normalizarTelefono(clienteData?.telefono_cliente ?? telefonoFinal),
          email_cliente: validarCorreo(correoRespuesta, { permitirVacio: true }).valido ? correoRespuesta : '',
          fecha_nacimiento: fechaNacimiento,
        };
        onClienteCreado(nuevoCliente, esEdicion);
        resetForm();
        onClose();
      } else {
        toast.error(data.message || 'Error al crear cliente');
      }
    } catch (err) {
      console.error('[NuevoClienteModal] Error:', err);
      toast.error(err.mensajeUsuario || 'Error al conectar con el servidor de clientes');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(0,0,0,0.5)', zIndex: 1000,
      display: 'flex', alignItems: 'center', justifyContent: 'center'
    }}>
      <div style={{
        background: 'white', borderRadius: 8, width: 500, maxWidth: '90%',
        boxShadow: '0 10px 40px rgba(0,0,0,0.2)', overflow: 'hidden'
      }}>
        <div style={{
          background: '#0a365d', color: 'white', padding: '12px 16px',
          fontSize: 15, fontWeight: 'bold', display: 'flex',
          justifyContent: 'space-between', alignItems: 'center'
        }}>
          <span><i className="fas fa-user-plus" style={{ marginRight: 8 }}></i>{esEdicion ? 'Actualizar Cliente' : 'Nuevo Cliente'}</span>
          {!isForcedEdit && (
            <button onClick={() => { resetForm(); onClose(); }}
              style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer', fontSize: 18 }}>
              <i className="fas fa-times"></i>
            </button>
          )}
        </div>
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 600, width: 120 }}>Tipo Identificación:</label>
            <select value={tipoIdentificacion}
              onChange={handleTipoChange}
              style={{ flex: 1, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: 12 }}>
              {TIPOS_IDENTIFICACION.map(t => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ fontSize: 12, fontWeight: 600, width: 120 }}>Identificación:</label>
              <input type="text" value={identificacion}
                onChange={handleIdentificacionChange}
                maxLength={getMaxLength()}
                style={{
                  flex: 1, padding: '6px 8px', borderRadius: 4, fontSize: 12,
                  border: validacionId
                    ? (validacionId.valido ? '2px solid #22c55e' : '2px solid #ef4444')
                    : '1px solid #cbd5e1',
                  outline: 'none',
                  background: validacionId && !validacionId.valido ? '#fef2f2' : 'white'
                }} />
            </div>
            {validacionId && (
              <div style={{
                fontSize: 10, fontWeight: 600, marginTop: 3, marginLeft: 128,
                color: validacionId.valido ? '#16a34a' : '#dc2626'
              }}>
                <i className={`fas ${validacionId.valido ? 'fa-check-circle' : 'fa-exclamation-circle'}`} style={{ marginRight: 4 }}></i>
                {validacionId.msg}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 600, width: 120 }}>Nombres:</label>
            <input type="text" value={nombres}
              onChange={e => setNombres(e.target.value)}
              style={{ flex: 1, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: 12 }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 600, width: 120 }}>Dirección:</label>
            <input type="text" value={direccion}
              onChange={e => setDireccion(e.target.value)}
              style={{ flex: 1, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: 12 }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 600, width: 120 }}>Celular:</label>
            <input type="text" value={celular}
              onChange={e => setCelular(e.target.value.replace(/\D/g, ''))}
              maxLength={10}
              placeholder="Solo números"
              style={{ flex: 1, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: 12 }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 600, width: 120 }}>Correo:</label>
            <input type="email" value={correo}
              onChange={e => setCorreo(e.target.value)}
              placeholder={usarCorreoGenerico ? 'Correo genérico' : ''}
              style={{ flex: 1, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: 12 }} />
          </div>
          {(!correo || usarCorreoGenerico) && (
            <div style={{ paddingLeft: 128 }}>
              <label
                title={correoGenericoPosible ? `Se generará: ${correoGenericoPosible}` : 'Ingrese primero la identificación'}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11,
                  color: '#0a365d', cursor: correoGenericoPosible ? 'pointer' : 'not-allowed'
                }}
              >
                <input
                  type="checkbox"
                  checked={usarCorreoGenerico}
                  disabled={!correoGenericoPosible}
                  onChange={e => setCorreo(e.target.checked ? correoGenericoPosible : '')}
                  style={{ margin: 0 }}
                />
                Usar correo genérico
              </label>
            </div>
          )}
          {correo && !usarCorreoGenerico && !validarCorreo(correo).valido && (
            <div style={{ fontSize: 11, color: '#c0392b', paddingLeft: 128 }}>
              <i className="fas fa-exclamation-triangle" style={{ marginRight: 4 }}></i>
              {describirCorreo(validarCorreo(correo))}
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 600, width: 120 }}>F. Nacimiento:</label>
            <input type="date" value={fechaNacimiento}
              onChange={e => setFechaNacimiento(e.target.value)}
              style={{ flex: 1, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: 12 }} />
          </div>
        </div>
        <div style={{ padding: '12px 16px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          {!isForcedEdit && (
            <button onClick={() => { resetForm(); onClose(); }}
              style={{ padding: '8px 16px', border: '1px solid #cbd5e1', borderRadius: 4, background: 'white', cursor: 'pointer', fontSize: 12 }}>
              Cancelar
            </button>
          )}
          <button onClick={handleGuardar} disabled={saving}
            style={{
              padding: '8px 16px', border: 'none', borderRadius: 4,
              background: '#0a365d', color: 'white', cursor: 'pointer',
              fontSize: 12, fontWeight: 'bold', opacity: saving ? 0.7 : 1
            }}>
            {saving ? 'Guardando...' : (esEdicion ? 'Actualizar Cliente' : 'Guardar Cliente')}
          </button>
        </div>
      </div>
    </div>
  );
};

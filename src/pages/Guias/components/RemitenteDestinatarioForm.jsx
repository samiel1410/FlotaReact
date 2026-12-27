import { useState, useEffect, useRef } from 'react';
import { GuiaService } from '../../../services/guia.service';
import { clienteApi } from '../../../config/axios';
import Modal from '../../../components/common/Modal';
import toast from 'react-hot-toast';
import {
  validarIdentificacion,
  validarIdentificacionGuia,
  inferirTipoIdentificacion,
  maxLengthIdentificacion,
  sanitizarIdentificacion
} from '../../../utils/identificacionUtils';
import { validarCorreo, describirCorreo, normalizarCorreo } from '../../../utils/emailValidation';
import { normalizarTelefono, guardarContactoCliente } from '../../../services/clienteDirectorio.service';

export const RemitenteDestinatarioForm = ({ tipo, cliente, onChange, onConvenioFound, onDestinatarioAutoFill, autoCompletarDestinatario = true, error, resetSignal = 0 }) => {
  const [busqueda, setBusqueda] = useState('');
  const [loading, setLoading] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newCliente, setNewCliente] = useState({
    identificacion_cliente: '',
    tipo_identificacion_cliente: '05',
    nombre_cliente: '',
    direccion_cliente: '',
    correo_cliente: '',
    telefono_cliente: ''
  });

  // ── Estado para el Modal de Edición ─────────────────
  const [showEditModal, setShowEditModal] = useState(false);
  const [editFormData, setEditFormData] = useState({
    id_cliente: null,
    identificacion_cliente: '',
    tipo_identificacion_cliente: '05',
    nombre_cliente: '',
    direccion_cliente: '',
    correo_cliente: '',
    telefono_cliente: ''
  });
  const [editLoading, setEditLoading] = useState(false);
  const [isForcedEdit, setIsForcedEdit] = useState(false);

  // ── Reset externo (nueva guía tras guardar): limpiar búsqueda y modales ──
  const resetRef = useRef(resetSignal);
  useEffect(() => {
    if (resetSignal !== resetRef.current) {
      resetRef.current = resetSignal;
      setBusqueda('');
      setShowCreateForm(false);
      setShowEditModal(false);
      setNewCliente({
        identificacion_cliente: '',
        tipo_identificacion_cliente: '05',
        nombre_cliente: '',
        direccion_cliente: '',
        correo_cliente: '',
        telefono_cliente: ''
      });
    }
  }, [resetSignal]);

  const iconColor = tipo === 'Remitente' ? '#3498db' : '#e67e22';
  const isRemitente = tipo === 'Remitente';
  const esConsumidorFinal = cliente?.id_cliente === 683 || cliente?.nombres === 'CONSUMIDOR FINAL';

  const handleSearch = async () => {
    if (!busqueda || busqueda.trim().length < 3) {
      toast.error('Ingrese al menos 3 caracteres para buscar');
      return;
    }
    // Validar cédula (10), RUC (13) o pasaporte (alfanumérico 5-20)
    if (!validarIdentificacionGuia(busqueda.trim()).valido) {
      toast.error(validarIdentificacionGuia(busqueda.trim()).mensaje);
      return;
    }
    setLoading(true);
    try {
      const result = await GuiaService.buscarClientePorIdentificacion(busqueda.trim());
      if (result && result.data && result.data.length > 0) {
        const cli = result.data[0];
        const clienteData = {
          id_cliente: cli.id_cliente || cli.id,
          cedula: cli.identificacion_cliente || cli.cedula || cli.ruc_cliente,
          nombres: cli.nombre_cliente || cli.nombres || '',
          direccion: cli.direccion_cliente || cli.direccion || '',
          telefono: normalizarTelefono(cli.telefono_cliente ?? cli.telefono),
          email: normalizarCorreo(cli.email_cliente ?? cli.correo_cliente ?? cli.email),
          telefono2: cli.telefono2 || '',
          fecha_nacimiento: cli.fecha_nacimiento || '',
          tipo_identificacion: inferirTipoIdentificacion(
            cli.identificacion_cliente || cli.cedula || cli.ruc_cliente,
            cli.tipo_identificacion_cliente || cli.tipo_identificacion
          )
        };
        
        const validacionEmailCliente = validarCorreo(clienteData.email, { permitirVacio: true });
        const faltaTelefono = !clienteData.telefono;
        const faltaCorreo = !clienteData.email || !validacionEmailCliente.valido;
        if (faltaCorreo || faltaTelefono) {
          if (clienteData.email && !validacionEmailCliente.valido) {
            toast.error(`El correo del ${tipo.toLowerCase()} no es válido: ${describirCorreo(validacionEmailCliente)}`);
          } else if (faltaCorreo && faltaTelefono) {
            toast.error(`El ${tipo.toLowerCase()} no tiene correo ni teléfono registrados. Complete ambos datos para continuar.`);
          } else if (faltaCorreo) {
            toast.error(`El ${tipo.toLowerCase()} no tiene un correo válido registrado. Complete el correo para continuar.`);
          } else {
            toast.error(`El ${tipo.toLowerCase()} no tiene teléfono registrado. Complete el teléfono para continuar.`);
          }
          setEditFormData({
            id_cliente: clienteData.id_cliente,
            identificacion_cliente: clienteData.cedula || '',
            tipo_identificacion_cliente: inferirTipoIdentificacion(clienteData.cedula, cli.tipo_identificacion_cliente || cli.tipo_identificacion),
            nombre_cliente: clienteData.nombres || '',
            direccion_cliente: clienteData.direccion || '',
            telefono_cliente: (clienteData.telefono || '').replace(/\D/g, '').slice(0, 10),
            correo_cliente: clienteData.email || '',
            fecha_nacimiento: clienteData.fecha_nacimiento || '',
            provincia: cli.provincia || '',
            canton: cli.canton || '',
            telefono2: clienteData.telefono2 || ''
          });
          setIsForcedEdit(true);
          setShowEditModal(true);
          return;
        }

        onChange(clienteData);
        
        // Si es remitente, autocompletar destinatario (ExtJS: params { cedula })
        if (isRemitente && autoCompletarDestinatario && onDestinatarioAutoFill && clienteData.cedula) {
          try {
            const ultDest = await GuiaService.getUltimoDestinatarioPorRemitente(clienteData.cedula);
            if (ultDest?.success && ultDest.data) {
              onDestinatarioAutoFill(ultDest.data);
            }
          } catch (e) {
          }
        }
        
        toast.success(`${tipo} encontrado: ${clienteData.nombres}`);
      } else {
        toast.error(`${tipo} no encontrado. Puede crear uno nuevo.`);
        setShowCreateForm(true);
        setNewCliente(prev => ({
          ...prev,
          identificacion_cliente: busqueda.trim(),
          tipo_identificacion_cliente: inferirTipoIdentificacion(busqueda.trim())
        }));
      }
    } catch (error) {
      console.error('Error buscando cliente:', error);
      toast.error(error.mensajeUsuario || 'No se pudo buscar el cliente. Intente nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateClient = async () => {
    if (!newCliente.nombre_cliente || !newCliente.identificacion_cliente) {
      toast.error('Identificación y Nombre son obligatorios');
      return;
    }
    const validacionIdentificacion = validarIdentificacion(
      newCliente.identificacion_cliente,
      newCliente.tipo_identificacion_cliente
    );
    if (!validacionIdentificacion.valido) {
      toast.error(validacionIdentificacion.mensaje);
      return;
    }
    if (newCliente.correo_cliente) {
      const validacionCorreo = validarCorreo(newCliente.correo_cliente);
      if (!validacionCorreo.valido) {
        toast.error(describirCorreo(validacionCorreo));
        return;
      }
    }
    setLoading(true);
    const emailNuevo = normalizarCorreo(newCliente.correo_cliente);
    const telefonoNuevo = normalizarTelefono(newCliente.telefono_cliente).slice(0, 10);

    // Si el cliente ya existe en el directorio (p. ej. compró boletos antes),
    // se conserva su teléfono/correo: crear el remitente o destinatario de una
    // guía sin escribir el contacto no puede borrar lo que ya estaba guardado.
    let existente = null;
    try {
      const busqueda = await clienteApi.get('/cliente/clientebusquedaIdentificacion', {
        params: { identificacion_busqueda: newCliente.identificacion_cliente }
      });
      existente = busqueda?.data?.data?.[0] || null;
    } catch (errorBusqueda) {
      console.warn('No se pudo consultar el cliente antes de crearlo:', errorBusqueda?.message);
    }
    const correoExistente = normalizarCorreo(existente?.email_cliente);
    const emailFinal = emailNuevo
      || (validarCorreo(correoExistente, { permitirVacio: true }).valido ? correoExistente : '');
    const telefonoFinal = telefonoNuevo || normalizarTelefono(existente?.telefono_cliente).slice(0, 10);
    const nombreFinal = newCliente.nombre_cliente || existente?.nombre_cliente || '';
    const direccionFinal = newCliente.direccion_cliente || existente?.direccion_cliente || '';

    const clienteData = {
      id_cliente: null,
      cedula: newCliente.identificacion_cliente,
      nombres: nombreFinal,
      direccion: direccionFinal,
      telefono: telefonoFinal,
      email: emailFinal,
      telefono2: newCliente.telefono2,
      tipo_identificacion: inferirTipoIdentificacion(
        newCliente.identificacion_cliente,
        newCliente.tipo_identificacion_cliente
      )
    };
    try {
      // El directorio de clientes es externo: si rechaza el pasaporte no debe
      // impedir vender la guía, porque la identificación se guarda en la guía.
      const respuesta = await clienteApi.post('/cliente/ingresarActualizarCliente', {
        identificacion_cliente: newCliente.identificacion_cliente,
        tipo_identificacion_cliente: newCliente.tipo_identificacion_cliente,
        nombre_cliente: nombreFinal,
        direccion_cliente: direccionFinal,
        correo_cliente: emailFinal,
        telefono_cliente: telefonoFinal
      });
      const creado = respuesta?.data?.data?.[0];
      const correoGuardado = normalizarCorreo(creado?.email_cliente ?? emailFinal);
      onChange({
        ...clienteData,
        id_cliente: creado?.id_cliente ?? null,
        email: validarCorreo(correoGuardado, { permitirVacio: true }).valido ? correoGuardado : '',
        telefono: normalizarTelefono(creado?.telefono_cliente ?? telefonoFinal)
      });
      setShowCreateForm(false);
      if (respuesta?.data?.success === false) {
        toast(
          `${tipo} agregado solo para esta guía (el directorio de clientes rechazó la identificación).`,
          { icon: '⚠️', duration: 5000 }
        );
      } else {
        toast.success(`${tipo} creado exitosamente`);
      }
    } catch (error) {
      console.error('Error creando cliente en el directorio:', error);
      onChange(clienteData);
      setShowCreateForm(false);
      toast(
        `${tipo} agregado solo para esta guía (el directorio de clientes rechazó la identificación).`,
        { icon: '⚠️', duration: 5000 }
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editFormData.nombre_cliente) {
      toast.error('El nombre es obligatorio');
      return;
    }
    if (!editFormData.telefono_cliente) {
      toast.error('El teléfono es obligatorio');
      return;
    }
    if (!editFormData.correo_cliente) {
      toast.error('El correo es obligatorio');
      return;
    }
    const validacionCorreoEdicion = validarCorreo(editFormData.correo_cliente);
    if (!validacionCorreoEdicion.valido) {
      toast.error(describirCorreo(validacionCorreoEdicion));
      return;
    }
    const validacionIdentificacion = validarIdentificacion(
      editFormData.identificacion_cliente,
      editFormData.tipo_identificacion_cliente
    );
    if (!validacionIdentificacion.valido) {
      toast.error(validacionIdentificacion.mensaje);
      return;
    }
    setEditLoading(true);
    try {
      const payload = {
        id_cliente: editFormData.id_cliente || cliente?.id_cliente || null,
        identificacion_original: cliente?.cedula || null,
        identificacion_cliente: editFormData.identificacion_cliente,
        tipo_identificacion_cliente: editFormData.tipo_identificacion_cliente,
        nombre_cliente: editFormData.nombre_cliente,
        direccion_cliente: editFormData.direccion_cliente,
        correo_cliente: editFormData.correo_cliente || editFormData.email_cliente || '',
        telefono_cliente: (editFormData.telefono_cliente || '').replace(/\D/g, '').slice(0, 10),
        // Vacío no es una fecha válida para MySQL: el backend conserva la
        // fecha de nacimiento cuando no se envía.
        fecha_nacimiento: editFormData.fecha_nacimiento || null
      };
      const respuesta = await clienteApi.post('/cliente/actualizarCliente', payload);
      if (respuesta?.data?.success === false) {
        toast.error(respuesta.data.mensaje || respuesta.data.message || 'No se pudo actualizar el cliente');
        return;
      }

      // La respuesta puede no traer la fila; en ese caso se relee el
      // directorio para confirmar que correo y teléfono quedaron guardados.
      let registroGuardado = respuesta?.data?.data?.[0] || null;
      if (!registroGuardado) {
        try {
          const verificacion = await clienteApi.get('/cliente/clientebusquedaIdentificacion', {
            params: { identificacion_busqueda: payload.identificacion_cliente }
          });
          registroGuardado = verificacion?.data?.data?.[0] || null;
        } catch (e) {
          console.warn('No se pudo verificar el cliente actualizado:', e?.message);
        }
      }

      const emailGuardado = normalizarCorreo(
        registroGuardado?.email_cliente ?? registroGuardado?.correo_cliente ?? payload.correo_cliente
      );
      const telefonoGuardado = normalizarTelefono(
        registroGuardado?.telefono_cliente ?? payload.telefono_cliente
      );

      if (registroGuardado && (!emailGuardado || !telefonoGuardado)) {
        toast.error('El directorio de clientes no guardó el correo o el teléfono. Intente nuevamente.');
        return;
      }

      // El directorio central ya quedó actualizado; este paso espeja el mismo
      // contacto en la base del tenant para que el módulo Clientes lo muestre.
      void guardarContactoCliente({
        identificacion: payload.identificacion_cliente,
        tipo_identificacion: payload.tipo_identificacion_cliente,
        nombre: payload.nombre_cliente,
        direccion: payload.direccion_cliente,
        telefono: telefonoGuardado || payload.telefono_cliente,
        email: emailGuardado || payload.correo_cliente,
      });

      // Actualizar el estado local del cliente
      const clienteActualizado = {
        ...(cliente || {}),
        id_cliente: registroGuardado?.id_cliente || editFormData.id_cliente || cliente?.id_cliente,
        cedula: registroGuardado?.identificacion_cliente || editFormData.identificacion_cliente,
        nombres: registroGuardado?.nombre_cliente || editFormData.nombre_cliente,
        direccion: registroGuardado?.direccion_cliente || editFormData.direccion_cliente,
        telefono: telefonoGuardado || (editFormData.telefono_cliente || '').replace(/\D/g, '').slice(0, 10),
        email: emailGuardado,
        fecha_nacimiento: registroGuardado?.fecha_nacimiento || editFormData.fecha_nacimiento || '',
        tipo_identificacion: editFormData.tipo_identificacion_cliente,
        telefono2: editFormData.telefono2 || ''
      };
      onChange(clienteActualizado);
      
      if (isForcedEdit && isRemitente && autoCompletarDestinatario && onDestinatarioAutoFill && clienteActualizado.cedula) {
        try {
          const ultDest = await GuiaService.getUltimoDestinatarioPorRemitente(clienteActualizado.cedula);
          if (ultDest?.success && ultDest.data) {
            onDestinatarioAutoFill(ultDest.data);
          }
        } catch (e) {
        }
      }

      setShowEditModal(false);
      setIsForcedEdit(false);
      toast.success(`${tipo} actualizado exitosamente`);
    } catch (error) {
      console.error('Error actualizando cliente:', error);
      toast.error(
        error?.response?.data?.mensaje
        || error?.response?.data?.message
        || error?.mensajeUsuario
        || 'Error al actualizar el cliente'
      );
    } finally {
      setEditLoading(false);
    }
  };

  const validacionCorreoNuevo = validarCorreo(newCliente.correo_cliente, { permitirVacio: true });
  const validacionCorreoEdicionVisual = validarCorreo(editFormData.correo_cliente, { permitirVacio: true });

  const inputClass = "w-full h-8 px-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 bg-white text-slate-700";
  const labelClass = "block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1";

  return (
    <div className="ng-section bg-white" style={{ borderTop: `3px solid ${iconColor}`, outline: error ? '2px solid #ef4444' : undefined, outlineOffset: '-1px' }}>
      <h3 className="section-title">
        <i className={`fas fa-user`} style={{color: iconColor, marginRight: '8px'}}></i>
        {tipo}
      </h3>
      
      {!cliente ? (
        <div className="search-client-box">
          {!showCreateForm ? (
            <>
              <div className="form-group" style={{ flex: 1 }}>
                <label>{isRemitente ? 'Cédula / RUC / Pasaporte del Remitente' : 'Cédula / RUC / Pasaporte del Destinatario'}</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input 
                    type="text" 
                    className={inputClass}
                    placeholder="Cédula, RUC o pasaporte" 
                    value={busqueda} 
                    onChange={(e) => setBusqueda(sanitizarIdentificacion(e.target.value))} 
                    onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                    disabled={loading}
                    maxLength={20}
                  />
                  <button type="button" className="btn-primary" onClick={handleSearch} disabled={loading} style={{ minWidth: '36px' }}>
                    {loading ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-search"></i>}
                  </button>
                </div>
              </div>
              <button type="button" className="btn-link" onClick={() => { setShowCreateForm(true); setNewCliente(prev => ({ ...prev, identificacion_cliente: busqueda, tipo_identificacion_cliente: inferirTipoIdentificacion(busqueda) })); }} style={{ fontSize: '11px', color: iconColor, marginTop: '4px' }}>
                <i className="fas fa-plus-circle"></i> Crear nuevo {tipo.toLowerCase()}
              </button>
              {!isRemitente && (
                <button type="button" className="btn-link" onClick={() => {
                  onChange({
                    id_cliente: 683,
                    cedula: '9999999999999',
                    nombres: 'CONSUMIDOR FINAL',
                    direccion: 'S/D',
                    telefono: '9999999999',
                    email: '',
                    telefono2: ''
                  });
                  toast.success('Consumidor Final seleccionado');
                }} style={{ fontSize: '11px', color: '#dc2626', marginTop: '4px', marginLeft: '8px' }}>
                  <i className="fas fa-user-check"></i> Consumidor Final
                </button>
              )}
            </>
          ) : (
            /* Formulario de creación rápida */
            <div className="create-client-form" style={{ padding: '10px', background: '#f8fafc', borderRadius: '8px' }}>
              <h4 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px', color: '#334155' }}>
                <i className="fas fa-user-plus"></i> Crear {tipo}
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                <div>
                  <label className={labelClass}>Identificación *</label>
                  <input className={inputClass} value={newCliente.identificacion_cliente} 
                    maxLength={maxLengthIdentificacion(newCliente.tipo_identificacion_cliente)}
                    onChange={(e) => setNewCliente({...newCliente, identificacion_cliente: sanitizarIdentificacion(e.target.value, newCliente.tipo_identificacion_cliente)})} />
                </div>
                <div>
                  <label className={labelClass}>Tipo ID</label>
                  <select className={inputClass} value={newCliente.tipo_identificacion_cliente}
                    onChange={(e) => {
                      const tipo = e.target.value;
                      setNewCliente(prev => ({
                        ...prev,
                        tipo_identificacion_cliente: tipo,
                        identificacion_cliente: sanitizarIdentificacion(prev.identificacion_cliente, tipo)
                          .slice(0, maxLengthIdentificacion(tipo))
                      }));
                    }}>
                  <option value="05">Cédula</option>
                  <option value="04">RUC</option>
                  <option value="06">Pasaporte</option>
                  <option value="08">Identificación del Exterior</option>
                </select>
              </div>
              <div style={{ gridColumn: 'span 2' }}>
                <label className={labelClass}>Nombre / Razón Social *</label>
                <input className={inputClass} value={newCliente.nombre_cliente}
                    onChange={(e) => setNewCliente({...newCliente, nombre_cliente: e.target.value.toUpperCase()})} />
                </div>
                <div>
                  <label className={labelClass}>Dirección</label>
                  <input className={inputClass} value={newCliente.direccion_cliente}
                    onChange={(e) => setNewCliente({...newCliente, direccion_cliente: e.target.value.toUpperCase()})} />
                </div>
                <div>
                  <label className={labelClass}>Teléfono</label>
                  <input className={inputClass} inputMode="numeric" maxLength={10} value={newCliente.telefono_cliente}
                    onChange={(e) => setNewCliente({...newCliente, telefono_cliente: e.target.value.replace(/\D/g, '').slice(0, 10)})} />
                </div>
                <div style={{ gridColumn: 'span 2' }}>
                  <label className={labelClass}>Email</label>
                  <input className={inputClass} type="email" value={newCliente.correo_cliente}
                    onChange={(e) => setNewCliente({...newCliente, correo_cliente: e.target.value})} />
                  {validacionCorreoNuevo.tieneCorreo && !validacionCorreoNuevo.valido && (
                    <p className="text-[10px] text-red-600 mt-1">
                      <i className="fas fa-exclamation-triangle mr-1"></i>{describirCorreo(validacionCorreoNuevo)}
                    </p>
                  )}
                </div>

              </div>
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '10px' }}>
                <button type="button" onClick={() => setShowCreateForm(false)} 
                  className="px-3 py-1.5 border border-slate-200 text-slate-600 rounded-md hover:bg-slate-50 text-xs font-bold">
                  Cancelar
                </button>
                <button type="button" onClick={handleCreateClient} disabled={loading}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-bold shadow-sm disabled:opacity-70">
                  {loading ? <><i className="fas fa-spinner fa-spin"></i> Guardando...</> : <><i className="fas fa-save"></i> Guardar</>}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="client-info-box" style={{ padding: '10px', background: '#f0fdf4', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
          <div className="client-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h4 style={{ fontSize: '13px', fontWeight: 700, color: '#166534', margin: 0 }}>{cliente.nombres}</h4>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button className="btn-icon" onClick={() => {
                setEditFormData({
                  id_cliente: cliente.id_cliente || null,
                  identificacion_cliente: cliente.cedula || '',
                  tipo_identificacion_cliente: inferirTipoIdentificacion(cliente.cedula, cliente.tipo_identificacion),
                  nombre_cliente: cliente.nombres || '',
                  direccion_cliente: cliente.direccion || '',
                  telefono_cliente: normalizarTelefono(cliente.telefono).slice(0, 10),
                  correo_cliente: normalizarCorreo(cliente.email),
                  fecha_nacimiento: cliente.fecha_nacimiento || '',
                  provincia: cliente.provincia || '',
                  canton: cliente.canton || '',
                  telefono2: cliente.telefono2 || ''
                });
                setIsForcedEdit(false);
                setShowEditModal(true);
              }} title="Editar Cliente" style={{ background: '#3b82f6', border: 'none', cursor: 'pointer', color: 'white', borderRadius: '6px', padding: '4px 10px', fontSize: '11px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <i className="fas fa-pen"></i> Editar
              </button>
              <button className="btn-icon" onClick={() => { onChange(null); if (onConvenioFound) onConvenioFound(null); }} title="Cambiar Cliente" style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <i className="fas fa-times-circle" style={{color: '#ef4444'}}></i>
              </button>
            </div>
          </div>
          <div className="client-details" style={{ fontSize: '11px', marginTop: '6px', lineHeight: '1.6' }}>
            <p style={{ margin: 0 }}><strong>Identificación:</strong> {cliente.cedula}</p>
            {esConsumidorFinal ? (
              <div style={{ display: 'grid', gap: '6px', marginTop: '6px' }}>
                <div>
                  <label style={{ fontSize: '9px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '2px', display: 'block' }}>Nombre</label>
                  <input type="text" className={inputClass} value={cliente.nombres}
                    onChange={(e) => onChange({ ...cliente, nombres: e.target.value.toUpperCase() })}
                    placeholder="Nombre del consumidor final" />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                  <div>
                    <label style={{ fontSize: '9px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '2px', display: 'block' }}>Teléfono</label>
                    <input type="text" className={inputClass} inputMode="numeric" maxLength={10} value={cliente.telefono}
                      onChange={(e) => onChange({ ...cliente, telefono: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                      placeholder="Teléfono" />
                  </div>
                  <div>
                    <label style={{ fontSize: '9px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '2px', display: 'block' }}>Email</label>
                    <input type="email" className={inputClass} value={cliente.email}
                      onChange={(e) => onChange({ ...cliente, email: e.target.value })}
                      placeholder="correo@ejemplo.com" />
                  </div>
                </div>
                <div>
                  <label style={{ fontSize: '9px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '2px', display: 'block' }}>Dirección</label>
                  <input type="text" className={inputClass} value={cliente.direccion}
                    onChange={(e) => onChange({ ...cliente, direccion: e.target.value.toUpperCase() })}
                    placeholder="Dirección" />
                </div>
              </div>
            ) : (
              <>
                <p style={{ margin: 0 }}><strong>Dirección:</strong> {cliente.direccion}</p>
                <p style={{ margin: 0 }}><strong>Teléfono:</strong> {cliente.telefono}</p>
                {cliente.email && <p style={{ margin: 0 }}><strong>Email:</strong> {cliente.email}</p>}
              </>
            )}
          </div>
        </div>
      )}
      
      {/* ── Modal Editar Cliente ──────────────────────────────── */}
      <Modal isOpen={showEditModal} onClose={() => { if (!editLoading && !isForcedEdit) setShowEditModal(false); }} title={`Editar ${tipo}`} width="max-w-lg">
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label className={labelClass}>Identificación</label>
              <input className={inputClass} value={editFormData.identificacion_cliente}
                maxLength={maxLengthIdentificacion(editFormData.tipo_identificacion_cliente)}
                onChange={(e) => setEditFormData({...editFormData, identificacion_cliente: sanitizarIdentificacion(e.target.value, editFormData.tipo_identificacion_cliente)})} />
            </div>
            <div>
              <label className={labelClass}>Tipo ID</label>
              <select className={inputClass} value={editFormData.tipo_identificacion_cliente}
                onChange={(e) => {
                  const tipo = e.target.value;
                  setEditFormData(prev => ({
                    ...prev,
                    tipo_identificacion_cliente: tipo,
                    identificacion_cliente: sanitizarIdentificacion(prev.identificacion_cliente, tipo)
                      .slice(0, maxLengthIdentificacion(tipo))
                  }));
                }}>
                  <option value="05">Cédula</option>
                  <option value="04">RUC</option>
                  <option value="06">Pasaporte</option>
                  <option value="08">Identificación del Exterior</option>
                </select>
              </div>
              <div style={{ gridColumn: 'span 2' }}>
                <label className={labelClass}>Nombre / Razón Social *</label>
                <input className={inputClass} value={editFormData.nombre_cliente}
                onChange={(e) => setEditFormData({...editFormData, nombre_cliente: e.target.value.toUpperCase()})} />
            </div>
            <div>
              <label className={labelClass}>Dirección</label>
              <input className={inputClass} value={editFormData.direccion_cliente}
                onChange={(e) => setEditFormData({...editFormData, direccion_cliente: e.target.value.toUpperCase()})} />
            </div>
            <div>
              <label className={labelClass}>Teléfono</label>
              <input className={inputClass} inputMode="numeric" maxLength={10} value={editFormData.telefono_cliente}
                onChange={(e) => setEditFormData({...editFormData, telefono_cliente: e.target.value.replace(/\D/g, '').slice(0, 10)})} />
            </div>
            <div style={{ gridColumn: 'span 2' }}>
              <label className={labelClass}>Email</label>
              <input className={inputClass} type="email" value={editFormData.correo_cliente}
                onChange={(e) => setEditFormData({...editFormData, correo_cliente: e.target.value})} />
              {validacionCorreoEdicionVisual.tieneCorreo && !validacionCorreoEdicionVisual.valido && (
                <p className="text-[10px] text-red-600 mt-1">
                  <i className="fas fa-exclamation-triangle mr-1"></i>{describirCorreo(validacionCorreoEdicionVisual)}
                </p>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px', borderTop: '1px solid #e2e8f0', paddingTop: '14px' }}>
            {!isForcedEdit && (
              <button onClick={() => { if (!editLoading) setShowEditModal(false); }}
                disabled={editLoading}
                className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 text-xs font-bold disabled:opacity-50">
                Cancelar
              </button>
            )}
            <button onClick={handleSaveEdit} disabled={editLoading}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow-sm disabled:opacity-70 flex items-center gap-2">
              {editLoading ? <><i className="fas fa-spinner fa-spin"></i> Guardando...</> : <><i className="fas fa-save"></i> Actualizar Cliente</>}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
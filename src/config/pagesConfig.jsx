import UsuarioForm from '../pages/Usuarios/components/UsuarioForm';
import { BusForm } from '../pages/Buses/components/BusForm';
import { VehiculoForm } from '../pages/Vehiculos/components/VehiculoForm';
import SucursalForm from '../pages/Agencias/components/SucursalForm';
import BancoForm from '../pages/Bancos/components/BancoForm';
import ConvenioForm from '../pages/Convenios/components/ConvenioForm';
import LugarForm from '../pages/Lugares/components/LugarForm';
import TipoEnvioForm from '../pages/TipoEnvio/components/TipoEnvioForm';
import SocioForm from '../pages/Socios/components/SocioForm';
import { SocioFotoCell } from '../pages/Socios/components/SocioFotoCell';
import SubRutaForm from '../pages/SubRutas/components/SubRutaForm';
import InventarioForm from '../pages/Inventario/components/InventarioForm';
import NewCantonForm from '../pages/Canton/components/NewCantonForm';
import NewFormaPagoForm from '../pages/FormaPago/components/NewFormaPagoForm';
import NewRolForm from '../pages/Roles/components/NewRolForm';
import NewProvinciaForm from '../pages/Provincia/components/NewProvinciaForm';
import NewAlimentoForm from '../pages/Alimentos/components/NewAlimentoForm';
import NewDestinoForm from '../pages/Destino/components/NewDestinoForm';
import ClienteForm from '../pages/Clientes/components/ClienteForm';
import { TipoCobroForm } from '../pages/TipoCobros/components/TipoCobroForm';
import { SucursalesBadgeCell } from '../pages/TipoCobros/components/SucursalesBadgeCell';
import { NuevaGuiaCompaniaForm } from '../pages/Guias/components/NuevaGuiaCompaniaForm';
import { createAperturaAction, createBuscarCajaAction, createCerrarAction } from './cajaUtils';
import { ESTADOS_ASIENTO, normalizarColoresAsientos, normalizarColorIdentificacion } from './coloresAsientos';
import { api, authApi } from '../config/axios';
import toast from 'react-hot-toast';
import comprobantesService from '../services/comprobantes.service';
import Swal from 'sweetalert2';
import { buildPdfUrl } from '../utils/pdfUrlUtils';

// Configuración centralizada para todas las páginas genéricas de listado

// MySQL devuelve '0000-00-00 00:00:00' cuando aún no hay cierre y algunas
// columnas traen un valor por defecto (p. ej. 2022-01-01) que no es un cierre
// real. Se descarta si es anterior o igual a la apertura de la misma caja.
const formatFechaHora = (v, row) => {
  if (!v) return '-';
  const txt = String(v).trim();
  if (!txt || txt.startsWith('0000-00-00')) return '-';
  const [fecha, hora] = txt.replace('T', ' ').split(' ');
  const anio = parseInt(String(fecha).slice(0, 4), 10);
  if (!anio || anio < 2000) return '-';

  if (row && row.fecha_caja) {
    const apertura = String(row.fecha_caja).replace('T', ' ').slice(0, 19);
    const cierre = txt.replace('T', ' ').slice(0, 19);
    if (apertura && cierre <= apertura) return '-';
  }

  if (!hora || hora === '00:00:00') return fecha;
  return `${fecha} ${hora.substring(0, 5)}`;
};

// Nombre del usuario en sesión para los pies de PDF (los scripts PHP lo reciben por query).
const obtenerNombreImpresion = () => {
  try {
    const u = JSON.parse(sessionStorage.getItem('user_data') || localStorage.getItem('user_data') || '{}') || {};
    return `${u.nombre_usuario || ''} ${u.apellido_usuario || ''}`.trim() || u.username || '';
  } catch {
    return '';
  }
};

// `cuadre_caja` histórico solo distingue CUADRADO / SIN CUADRAR; el detalle
// real (SOBRANTE o FALTANTE y su valor) está en estado_arqueo_caja.
const renderCuadre = (v, row) => {
  const estado = String(row?.estado_arqueo_caja || v || '').trim().toUpperCase();
  if (!estado) return '-';

  const diferencia = Math.abs(Number(row?.total_estado_arqueo ?? 0));
  const muestraDiferencia = diferencia > 0 && (estado === 'SOBRANTE' || estado === 'FALTANTE');
  const detalle = muestraDiferencia ? ` $${diferencia.toFixed(2)}` : '';

  let color = 'text-slate-600';
  if (estado === 'CUADRADO' || estado === 'CUADRADA') color = 'text-emerald-600 font-bold';
  else if (estado === 'FALTANTE') color = 'text-red-600 font-bold';
  else if (estado === 'SOBRANTE') color = 'text-amber-600 font-bold';
  else if (estado === 'EN PROCESO') color = 'text-blue-600';

  return <span className={`font-mono ${color}`}>{estado}{detalle}</span>;
};

// Roles con permiso de administración (mismos que valida el backend).
const ROLES_ADMIN = [1, 5];
const esRolAdmin = (valor) => ROLES_ADMIN.includes(Number(valor || 0));

// Un usuario que no es administrador no puede editar ni eliminar cuentas
// administrativas desde el listado (evita escalamiento de privilegios).
const usuarioSesionEsAdmin = () => {
  try {
    const datos = JSON.parse(sessionStorage.getItem('user_data') || localStorage.getItem('user_data') || '{}');
    return [datos.rol_usuario, datos.rol, datos.id_fkrol_usuario, datos.id_rol].some(esRolAdmin);
  } catch {
    return false;
  }
};

const puedeGestionarUsuario = (row) => usuarioSesionEsAdmin()
  || (!esRolAdmin(row?.rol_usuario) && !esRolAdmin(row?.id_fkrol_usuario));

// Un administrador puede editar cajas cerradas sin solicitud aprobada; el
// resto de usuarios sigue requiriendo la solicitud (regla del flujo de caja).
const puedeEditarCajaCerrada = (row) => {
  const solicitudAprobada = row?.estado_solicitud == 2 || row?.estado_solicitud === 'APROBADA';
  if (solicitudAprobada) return true;
  try {
    const user = comprobantesService.getCurrentUser();
    const roles = [user?.rol_usuario, user?.id_fkrol_usuario, user?.id_rol]
      .map(v => Number(v || 0));
    return roles.some(rol => ROLES_ADMIN.includes(rol));
  } catch {
    return false;
  }
};

// El listado paginado no trae las denominaciones de apertura/cierre. Antes de
// abrir la edición se completa la fila con el detalle real de la caja para que
// los campos no aparezcan en $0.00 y al guardar no se borren los valores.
const cargarCajaCompleta = async (endpointInfo, idCaja, row) => {
  if (!endpointInfo || !idCaja) return row;
  try {
    const res = await api.get(endpointInfo, { params: { id_caja: idCaja } });
    const info = Array.isArray(res.data?.data) ? res.data.data[0] : res.data?.data;
    // Si el endpoint responde un error en texto (p. ej. {data: "..."}) no se
    // debe mezclar: la fila del listado ya trae las denominaciones.
    if (!info || typeof info !== 'object' || Array.isArray(info)) {
      console.warn(`[caja] ${endpointInfo} no devolvió el detalle (id_caja=${idCaja})`, res.data);
      return row;
    }
    const merged = { ...row };
    Object.entries(info).forEach(([key, value]) => {
      if (value !== undefined && value !== null) merged[key] = value;
    });
    // El detalle devuelve fecha y hora por separado; el listado trae el
    // timestamp completo, que es el que usa el formulario de edición.
    const fechaRow = String(row?.fecha_hora_cierre || '');
    if (fechaRow && !fechaRow.startsWith('0000-00-00')) {
      merged.fecha_hora_cierre = row.fecha_hora_cierre;
    }
    return merged;
  } catch {
    return row;
  }
};

export const PAGES_CONFIG = {

  // ─── ADMINISTRACIÓN ─────────────────────────────────────────────────────────

  vehiculos: {
    title: 'Vehículos', subtitle: 'Gestión de vehículos de la cooperativa (Camión, Camioneta, Automóvil)',
    icon: 'fas fa-truck-pickup', iconBg: 'bg-indigo-100', iconColor: 'text-indigo-600',
    endpoint: '/vehiculo/seleccionarVehiculos',
    idField: 'id_vehiculo',
    deleteEndpoint: '/vehiculo/eliminarVehiculo',
    actions: {
      create: true, edit: true, delete: true
    },
    formComponent: VehiculoForm,
    columns: [
      { key: 'numero_vehiculo', label: 'N° Vehículo', render: v => <span className="font-bold text-slate-800">#{v || '-'}</span> },
      { 
        key: 'tipo_vehiculo', label: 'Tipo', 
        render: v => {
          const t = (v || 'Camión').toUpperCase();
          if (t === 'CAMIÓN' || t === 'CAMION') {
            return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200/60"><i className="fas fa-truck text-[9px]"></i> Camión</span>;
          }
          if (t === 'CAMIONETA') {
            return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-black bg-teal-50 text-teal-700 border border-teal-200/60"><i className="fas fa-truck-pickup text-[9px]"></i> Camioneta</span>;
          }
          return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-black bg-blue-50 text-blue-700 border border-blue-200/60"><i className="fas fa-car text-[9px]"></i> Automóvil</span>;
        }
      },
      { key: 'placa_vehiculo', label: 'Placa', render: v => <span className="font-mono font-bold text-slate-700">{v || '-'}</span> },
      { key: 'marca_vehiculo', label: 'Marca', render: v => v || '-' },
      { key: 'modelo_vehiculo', label: 'Modelo', render: v => v || '-' },
      { 
        key: 'responsable_vehiculo', label: 'Responsable', 
        render: (_, r) => r.personal_nombre || r.nombre_responsable || '-'
      },
      { key: 'telefono_responsable', label: 'Teléfono', render: (_, r) => r.per_celular_personal || r.telefono_responsable || '-' },
      { key: 'estado_vehiculo', label: 'Estado', renderType: 'status' }
    ],
    filters: [
      {
        key: 'tipo', label: 'Tipo de Vehículo', type: 'select', options: [
          { value: '', label: 'Todos los tipos' },
          { value: 'Camión', label: 'Camión' },
          { value: 'Camioneta', label: 'Camioneta' },
          { value: 'Automóvil', label: 'Automóvil' }
        ]
      },
      { key: 'busqueda', label: 'Buscar (Número, Placa, Responsable)', type: 'text' },
      {
        key: 'estado', label: 'Estado', type: 'select', options: [
          { value: '', label: 'Todos' },
          { value: '1', label: 'Activo' },
          { value: '0', label: 'Inactivo' }
        ]
      }
    ],
    customParams: (page, pageSize, filters) => ({
      tipo: filters.tipo || '',
      busqueda: filters.busqueda || '',
      estado: filters.estado !== undefined ? filters.estado : '',
      numero_bloque: page + 1,
      tamanio_bloque: pageSize
    }),
    saveHandler: async (formData) => {
      const res = await api.post('/vehiculo/insertarActualizarVehiculo', formData);
      return res.data;
    }
  },

  buses: {
    title: 'Buses', subtitle: 'Gestión de flota de buses',
    icon: 'fas fa-bus', iconBg: 'bg-blue-100', iconColor: 'text-blue-600',
    endpoint: '/buses/seleccionarBuses',
    idField: 'id_buses',
    deleteEndpoint: '/buses/eliminarBus',
    actions: {
      create: true, edit: true, delete: true, custom: [
        { id: 'mapa', icon: 'fas fa-chair', tooltip: 'Configurar Mapa', color: 'text-blue-600' }
      ]
    },
    formComponent: BusForm,
    columns: [
      { key: 'codigo_buses', label: 'Código' },
      { key: 'disco_buses', label: 'Disco' },
      { key: 'placa_buses', label: 'Placa' },
      { key: 'marca_buses', label: 'Marca', render: v => v || '-' },
      { key: 'modelo_buses', label: 'Modelo', render: v => v || '-' },
      { key: 'anio_buses', label: 'Año' },
      { key: 'motor_buses', label: 'Motor', render: v => v || '-' },
      { key: 'chasis_buses', label: 'Chasis', render: v => v || '-' },
      { key: 'capacidad_buses', label: 'Cap.', render: v => v || '-' },
      { key: 'pisos_buses', label: 'Pisos', render: v => v == 2 ? '2 Pisos' : '1 Piso' },
      { key: 'busero', label: 'Conductor', render: (_, r) => `${r.per_cedula_personal || ''} - ${r.per_nombres_persona || ''} ${r.per_apellidos_personal || ''}`.trim().replace(/^-\s*|\s*-$/g, '') || '-' },
      { key: 'auxiliar', label: 'Auxiliar', render: (_, r) => r.id_fkauxiliar_buses ? `${r.auxiliar_cedula || ''} - ${r.auxiliar_nombres || ''} ${r.auxiliar_apellidos || ''}`.trim().replace(/^-\s*|\s*-$/g, '') : '-' },
      {
        key: 'socios_nombres', label: 'Socios',
        render: (_, r) => {
          const socios = r.socios || r.socios_nombres || [];
          if (Array.isArray(socios) && socios.length > 0) {
            return socios.map(s =>
              `${s.per_cedula_personal || ''} - ${s.per_nombres_persona || ''} ${s.per_apellidos_personal || ''}`.trim().replace(/^-\s*|\s*-$/g, '')
            ).join(', ');
          }
          // Fallback: mostrar el id_fksocio_buses
          if (r.id_fksocio_buses) {
            return `Socio #${r.id_fksocio_buses}`;
          }
          return <span className="text-slate-300">—</span>;
        }
      },
      { key: 'fecha_creacion_buses', label: 'F. Creación', render: v => v ? v.split(' ')[0] : '' },
      { key: 'estado_buses', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'disco_busqueda', label: 'N° Bus / Disco', type: 'text' },
      { key: 'id_socio', label: 'Socio', type: 'select' },
      { key: 'placa_busqueda', label: 'Placa', type: 'text' },
      { key: 'codigo_busqueda', label: 'Código', type: 'text' },
      { key: 'anio_busqueda', label: 'Año', type: 'text' },
      {
        key: 'estado_busqueda', label: 'Estado', type: 'select', options: [
          { value: '1', label: 'Activo' },
          { value: '0', label: 'Inactivo' }
        ]
      },
    ],
    customParams: (page, pageSize, filters) => ({
      disco_busqueda: filters.disco_busqueda || filters.bus_disco || '',
      id_socio: filters.id_socio || '',
      placa_busqueda: filters.placa_busqueda || filters.bus_placa || '',
      id_personal: filters.id_personal || '',
      codigo_busqueda: filters.codigo_busqueda || '',
      anio_busqueda: filters.anio_busqueda || '',
      estado_busqueda: filters.estado_busqueda || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  usuarios: {
    title: 'Usuarios', subtitle: 'Gestión de usuarios del sistema',
    icon: 'fas fa-users', iconBg: 'bg-indigo-100', iconColor: 'text-indigo-600',
    endpoint: '/usuario/usuarioSeleccionarPaginado',
    idField: 'id_usuario',
    deleteEndpoint: '/usuario/eliminarUsuario',
    actions: {
      create: true,
      edit: puedeGestionarUsuario,
      delete: puedeGestionarUsuario,
      custom: [
        {
          id: 'copy-credentials',
          icon: 'fas fa-user-lock',
          tooltip: 'Cambiar y Copiar Credenciales',
          color: 'text-violet-600 hover:bg-violet-50',
          showIf: (_row) => {
            try {
              const userData = JSON.parse(sessionStorage.getItem('user_data') || '{}');
              const myRole = parseInt(userData.rol_usuario || userData.rol || 0);
              return myRole === 5;
            } catch {
              return false;
            }
          },
          handler: async (row) => {
            const username = row.username_usuario || '';
            const nombre = `${row.nombre_usuario || ''} ${row.apellido_usuario || ''}`.trim();

            const { value: password, isConfirmed } = await Swal.fire({
              title: `<span style="font-size:14px;font-weight:900;color:#1e1b4b">🔐 Establecer contraseña</span>`,
              html: `
                <div style="text-align:left;font-size:12px;color:#64748b;margin-bottom:8px;font-weight:600">
                  <i class="fas fa-user-circle" style="color:#7c3aed;margin-right:5px"></i>${nombre || username}
                  <code style="background:#f1f5f9;padding:2px 6px;border-radius:4px;font-size:11px;color:#1e293b;margin-left:6px">${username}</code>
                </div>
                <div style="text-align:left">
                  <label style="font-size:10px;font-weight:900;color:#475569;text-transform:uppercase;letter-spacing:.05em;display:block;margin-bottom:4px">
                    <i class="fas fa-lock" style="color:#7c3aed;margin-right:4px"></i>Nueva Contraseña
                  </label>
                  <div style="display:flex;gap:6px;align-items:center">
                    <input id="cred-pwd" type="password" placeholder="Ingresa la nueva contraseña..."
                      style="flex:1;padding:9px 12px;border:1.5px solid #e2e8f0;border-radius:8px;font-size:13px;font-weight:700;color:#1e293b;font-family:monospace;outline:none;transition:border .2s"
                      onfocus="this.style.borderColor='#7c3aed'" onblur="this.style.borderColor='#e2e8f0'"/>
                    <button type="button"
                      onclick="const i=document.getElementById('cred-pwd');i.type=i.type==='password'?'text':'password';this.innerHTML=i.type==='password'?'<i class=\\'fas fa-eye\\'></i>':'<i class=\\'fas fa-eye-slash\\'></i>'"
                      style="width:36px;height:36px;border-radius:8px;border:1.5px solid #e2e8f0;background:white;cursor:pointer;color:#94a3b8;font-size:13px;display:flex;align-items:center;justify-content:center;flex-shrink:0">
                      <i class="fas fa-eye"></i>
                    </button>
                  </div>
                  <p style="font-size:9.5px;color:#f59e0b;margin-top:8px;font-weight:700;display:flex;align-items:center;gap:4px">
                    <i class="fas fa-triangle-exclamation"></i>
                    Se cambiará la contraseña del usuario y se copiará al portapapeles.
                  </p>
                </div>
              `,
              showCancelButton: true,
              confirmButtonText: '<i class="fas fa-save" style="margin-right:5px"></i> Guardar y Copiar',
              cancelButtonText: 'Cancelar',
              confirmButtonColor: '#7c3aed',
              cancelButtonColor: '#64748b',
              customClass: { popup: 'rounded-2xl', confirmButton: 'rounded-xl', cancelButton: 'rounded-xl' },
              preConfirm: () => {
                const pwd = document.getElementById('cred-pwd')?.value || '';
                if (!pwd) { Swal.showValidationMessage('La contraseña no puede estar vacía'); return false; }
                if (pwd.length < 4) { Swal.showValidationMessage('Mínimo 4 caracteres'); return false; }
                return pwd;
              }
            });

            if (isConfirmed && password) {
              try {
                Swal.fire({ title: 'Guardando...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

                // Usa el endpoint real de actualización pasando todos los datos del usuario + nueva clave
                const res = await api.post('/usuario/insertarActualizarUsuario', {
                  id_usuario: row.id_usuario,
                  username_usuario: row.username_usuario,
                  nombre_usuario: row.nombre_usuario,
                  apellido_usuario: row.apellido_usuario,
                  correo_usuario: row.correo_usuario,
                  telefono_usuario: row.telefono_usuario,
                  rol_usuario: row.rol_usuario,
                  id_fkrol_usuario: row.id_fkrol_usuario,
                  id_fksucursal_usuario: row.id_fksucursal_usuario,
                  id_fkprovincia_usuario: row.id_fkprovincia_usuario,
                  id_fkdestino_usuario: row.id_fkdestino_usuario,
                  id_fkciudad_usuario: row.id_fkdestino_usuario,
                  punto_emision_usuario: row.punto_emision_usuario,
                  punto_emision_boleteria: row.punto_emision_boleteria,
                  estado_usuario: row.estado_usuario,
                  per_personal_usuario: row.per_personal_usuario,
                  clave_usuario: password,  // se hashea en SHA1 en el backend
                });

                Swal.close();

                if (res.data && res.data.success === false) {
                  Swal.fire('Error', res.data.data || res.data.mensaje || 'No se pudo actualizar la contraseña', 'error');
                  return;
                }

                // Copiar usuario + contraseña al portapapeles
                await navigator.clipboard.writeText(`Usuario: ${username}\nContraseña: ${password}`);

                toast.success('✅ Contraseña actualizada y copiada al portapapeles', {
                  duration: 4000,
                  style: { borderRadius: '10px', background: '#1e1b4b', color: '#fff', fontSize: '12px', fontWeight: '700' }
                });
              } catch (err) {
                Swal.close();
                toast.error('Error: ' + (err.response?.data?.mensaje || err.message));
              }
            }
          }
        },
        {
          id: 'login-as',
          icon: 'fas fa-key',
          tooltip: 'Ingresar como este usuario',
          color: 'text-emerald-600 hover:bg-emerald-50',
          showIf: (row) => {
            // Suplantar usuarios es una acción exclusiva de administradores.
            if (!usuarioSesionEsAdmin()) return false;
            // No tiene sentido suplantar a otro Super Admin.
            const targetRole = parseInt(row.rol_usuario);
            return targetRole !== 5;
          },
          handler: async (row) => {
            const targetUsername = row.username_usuario || row.username || row.usuario || '';
            const targetDisplayName = row.nombre_usuario || targetUsername || 'el usuario';

            if (!targetUsername) {
              Swal.fire('Error', 'No se pudo determinar el nombre de usuario', 'error');
              return;
            }

            try {
              Swal.fire({
                title: 'Generando acceso...',
                text: `Preparando sesión para ${targetDisplayName}`,
                allowOutsideClick: false,
                didOpen: () => Swal.showLoading()
              });

              // authApi no tiene interceptor de token, lo pasamos manualmente desde session o local storage
              const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
              const impersonate = () => authApi.post('/auth/admin/impersonate', {
                username: targetUsername
              }, {
                headers: { Authorization: `Bearer ${token}` }
              });

              let res;
              try {
                res = await impersonate();
              } catch (error) {
                if (
                  error.response?.status !== 404 ||
                  error.response?.data?.mensaje !== 'Usuario no encontrado o inactivo'
                ) {
                  throw error;
                }

                await api.post('/usuario/sincronizarAuth', { id_usuario: row.id_usuario });
                res = await impersonate();
              }

              Swal.close();

              if (res.data && res.data.success) {
                // Guardar en localStorage para que la nueva pestaña lo lea
                const loginAsKey = 'login_as_' + Date.now();
                localStorage.setItem(loginAsKey, JSON.stringify({
                  token: res.data.token,
                  refresh_token: res.data.refresh_token,
                  user: res.data.user,
                  backend_url: res.data.backend_url,
                  db_name: res.data.db_name,
                  db_host: res.data.db_host,
                  db_user: res.data.db_user,
                  db_pass: res.data.db_pass
                }));

                // Abrir nueva pestaña con la ruta exacta respetando subcarpetas si existen
                const basePath = window.location.pathname.endsWith('/') ? window.location.pathname : window.location.pathname + '/';
                const baseUrl = `${window.location.origin}${basePath}`;
                window.open(`${baseUrl}#/login-as?key=${loginAsKey}`, '_blank');
              } else {
                Swal.fire('Error', res.data?.mensaje || 'No se pudo generar el acceso', 'error');
              }
            } catch (e) {
              Swal.close();
              Swal.fire('Error', e.response?.data?.mensaje || e.message || 'Error al conectar con el servidor de autenticación', 'error');
            }
          }
        }
      ]
    },
    formComponent: UsuarioForm,
    columns: [
      { key: 'username_usuario', label: 'Usuario' },
      { key: 'nombre', label: 'Nombre', render: (_, r) => `${r.nombre_usuario || ''} ${r.apellido_usuario || ''}`.trim() },
      {
        key: 'rol_usuario', label: 'Rol Móvil', render: v => {
          if (v == 1) return 'Administrador';
          if (v == 2) return 'Busero';
          if (v == 4) return 'Oficinista';
          if (v == 5) return 'Super Administrador';
          return v;
        }
      },
      { key: 'nombre_rol', label: 'Rol Web' },
      { key: 'nombre_sucursal', label: 'Sucursal' },
      {
        key: 'puntos_emision',
        label: 'Ptos. Emisión',
        render: (_, r) => {
          const pGuia = r.punto_emision_usuario ? String(r.punto_emision_usuario).trim() : '';
          const pBol = r.punto_emision_boleteria ? String(r.punto_emision_boleteria).trim() : '';

          if (!pGuia && !pBol) return <span className="text-slate-300 font-mono text-xs">—</span>;

          return (
            <div className="flex flex-wrap items-center gap-1.5 py-0.5">
              {pGuia && (
                <span
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/80 font-mono text-[11px] font-bold shadow-xs"
                  title="Punto de Emisión Guías / Encomiendas"
                >
                  <span className="text-[9px] font-sans font-black text-blue-500 uppercase tracking-tight">G:</span>
                  <span>{pGuia}</span>
                </span>
              )}
              {pBol && (
                <span
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-mono text-[11px] font-bold shadow-xs"
                  title="Punto de Emisión Boletería / Pasajes"
                >
                  <span className="text-[9px] font-sans font-black text-emerald-500 uppercase tracking-tight">B:</span>
                  <span>{pBol}</span>
                </span>
              )}
            </div>
          );
        }
      },
      { key: 'fecha_creacion_usuario', label: 'F. Creación', render: v => v ? v.split(' ')[0] : '' },
      { key: 'estado_usuario', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre_busqueda', label: 'Nombre/Usuario', type: 'text' },
      {
        key: 'estado_busqueda', label: 'Estado', type: 'select', options: [
          { value: '1', label: 'Activo' },
          { value: '0', label: 'Inactivo' }
        ]
      },
    ],
    customParams: (page, pageSize, filters) => ({
      nombre_busqueda: filters.nombre_busqueda || '',
      estado_busqueda: filters.estado_busqueda || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  sucursales: {
    title: 'Agencias / Sucursales', subtitle: 'Puntos de atención y agencias',
    icon: 'fas fa-building', iconBg: 'bg-amber-100', iconColor: 'text-amber-600',
    endpoint: '/sucursal/sucursalselect',
    idField: 'id_sucursal',
    deleteEndpoint: '/sucursal/eliminarSucursal',
    actions: {
      create: true,
      edit: true,
      delete: true,
      custom: [
        {
          id: 'orden-retenciones',
          icon: 'fas fa-sort-amount-down',
          tooltip: 'Orden de Retenciones',
          color: 'text-sky-600 hover:bg-sky-50',
          handler: async (row, ctx) => {
            try {
              const confRes = await api.get('/configuracion/selectconfiguracion');
              const conf = confRes?.data?.data?.[0] || {};
              const habilitado = Number(conf.retenciones_por_frecuencia) === 1 || conf.retenciones_por_frecuencia === true;

              if (!habilitado) {
                Swal.fire({
                  icon: 'info',
                  title: 'Opción deshabilitada',
                  html: 'Activa <b>Retenciones por Frecuencias</b> en <b>Configuración → Boletería</b> para configurar el orden de las retenciones.',
                  confirmButtonText: 'Entendido',
                  confirmButtonColor: '#0284c7',
                });
                return;
              }

              const { OrdenRetencionesModal } = await import('../pages/Agencias/components/OrdenRetencionesModal');
              if (ctx?.openCustomModal) {
                ctx.openCustomModal(
                  OrdenRetencionesModal,
                  { initialData: row },
                  `Orden de Retenciones — ${row.nombre_sucursal || 'Agencia'}`,
                  'max-w-3xl'
                );
              }
            } catch (error) {
              console.error('Error abriendo orden de retenciones:', error);
              toast.error('No se pudo abrir la configuración del orden de retenciones');
            }
          },
        },
      ],
    },
    formComponent: SucursalForm,
    columns: [
      { key: 'nombre_sucursal', label: 'Nombre' },
      { key: 'suc_codigo_sucursal', label: 'Código' },
      { key: 'ciudad_sucursal', label: 'Ciudad' },
      { key: 'ruc_sucursal', label: 'RUC' },
      { key: 'telefono_sucursal', label: 'Teléfono' },
      { key: 'direccion_sucursal', label: 'Dirección' },
      { key: 'punto_emision_sucursal', label: 'P.E. Guías', render: v => v || '-' },
      { key: 'punto_emision_boleteria_sucursal', label: 'P.E. Boletería', render: v => v || '-' },
      { key: 'porcentaje_retencion', label: '% Ret.', render: v => `${parseFloat(v || 0).toFixed(2)} %` },
      {
        key: 'anden_sucursal',
        label: 'Piso / Andén',
        render: (_, row) => {
          const piso = Number(row?.piso_sucursal) > 0 ? `Piso ${row.piso_sucursal}` : '';
          const anden = row?.anden_sucursal ? `Andén ${row.anden_sucursal}` : '';
          return [piso, anden].filter(Boolean).join(' · ') || 'Ruta';
        },
      },
      {
        key: 'color_asiento_libre',
        label: 'Colores asientos',
        render: (_, row) => {
          const colores = normalizarColoresAsientos(row);
          return (
            <div className="flex items-center gap-1">
              {ESTADOS_ASIENTO.map((estado) => (
                <span
                  key={estado.key}
                  title={`${estado.label}: ${colores[estado.campo]}`}
                  className="w-3 h-3 rounded-full border border-white shadow-sm"
                  style={{ background: colores[estado.campo] }}
                />
              ))}
            </div>
          );
        },
      },
      {
        key: 'color_identificacion_sucursal',
        label: 'Color de venta',
        render: (valor) => {
          const color = normalizarColorIdentificacion(valor);
          if (!color) {
            return <span className="text-[10px] font-bold text-slate-300 uppercase">Automático</span>;
          }
          return (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3.5 h-3.5 rounded-full border border-white shadow-sm"
                style={{ background: color }}
              />
              <span className="text-[10px] font-bold text-slate-500 uppercase">{color}</span>
            </span>
          );
        },
      },
    ],
    filters: [
      { key: 'nombre_sucursal', label: 'Nombre', type: 'text' },
    ]
  },

  roles: {
    title: 'Roles', subtitle: 'Gestión de roles y permisos',
    icon: 'fas fa-user-shield', iconBg: 'bg-rose-100', iconColor: 'text-rose-600',
    endpoint: '/roles/rolesSeleccionPaginado',
    idField: 'id_rol',
    deleteEndpoint: '/roles/roleseliminar',
    actions: {
      create: true, edit: true, delete: true, custom: [
        { id: 'permisos', icon: 'fas fa-wrench', tooltip: 'Gestionar Permisos', color: 'text-amber-600' }
      ]
    },
    formComponent: NewRolForm,
    columns: [
      { key: 'nombre_rol', label: 'Nombre' },
      { key: 'fecha_creacion_rol', label: 'F. Creación', render: v => v ? v.split(' ')[0] : '' },
      { key: 'estado_rol', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre_busqueda', label: 'Nombre', type: 'text' },
    ],
    customParams: (page, pageSize, filters) => ({
      nombre: filters.nombre_busqueda || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  ciudades: {
    title: 'Ciudades', subtitle: 'Gestión de ciudades y cantones',
    icon: 'fas fa-city', iconBg: 'bg-emerald-100', iconColor: 'text-emerald-600',
    endpoint: '/canton/cantonSeleccionPaginado',
    idField: 'id_canton',
    deleteEndpoint: '/canton/cantonEliminar',
    actions: { create: true, edit: true, delete: true },
    formComponent: NewCantonForm,
    columns: [
      { key: 'nombre_canton', label: 'Nombre' },
      { key: 'nombre_provincia', label: 'Provincia' },
    ],
    filters: [
      { key: 'nombre', label: 'Nombre', type: 'text' },
    ],
    // Backend uses `page` (1-based) instead of `start` (offset)
    customParams: (page, pageSize, filters) => ({
      nombre: filters.nombre || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  convenios: {
    title: 'Convenios', subtitle: 'Gestión de convenios corporativos',
    icon: 'fas fa-handshake', iconBg: 'bg-cyan-100', iconColor: 'text-cyan-600',
    endpoint: '/companiaasociada/companiaasociadaSeleccionPaginado',
    idField: 'id_compania_asociada',
    deleteEndpoint: '/companiaasociada/companiaasociadaeliminar',
    actions: { create: true, edit: true, delete: true },
    formComponent: ConvenioForm,
    columns: [
      { key: 'nombre_compania_asociada', label: 'Nombre' },
      { key: 'direccion_compania_asociada', label: 'Dirección' },
      { key: 'es_propia', label: 'Mi Coop.', render: v => Number(v) === 1 ? '★ MÍA' : '-' },
      { key: 'estado_compania_asociada', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre', label: 'Nombre', type: 'text' },
      { key: 'ruc', label: 'RUC', type: 'text' },
    ],
    // Override para paginación: backend usa numero_bloque/tamanio_bloque
    customParams: (page, pageSize, filters) => ({
      ...filters,
      numero_bloque: page + 1,
      tamanio_bloque: pageSize,
    }),
  },

  "tipo-envios": {
    title: 'Tipos de Envío', subtitle: 'Categorías de encomiendas',
    icon: 'fas fa-box-open', iconBg: 'bg-orange-100', iconColor: 'text-orange-600',
    endpoint: '/tipoenvio/tipoenvioSeleccionPaginado',
    idField: 'id_tipo_envio',
    deleteEndpoint: '/tipoenvio/tipoEnvioEliminar',
    actions: { create: true, edit: true, delete: true },
    formComponent: TipoEnvioForm,
    columns: [
      { key: 'cod_tipo_envio', label: 'Código', render: v => v || '-' },
      { key: 'nombre_envio', label: 'Nombre' },
      { key: 'costo_envio', label: 'Costo', render: v => v ? `$ ${parseFloat(v).toFixed(2)}` : '-' },
      {
        key: 'tipo_impuesto', label: 'Impuesto',
        render: v => {
          const val = String(v ?? '').trim();
          if (val === '0' || val === '' || val === 'null') return '0%';
          if (val === '1') return '12%';
          if (val === '2') return '13%';
          if (val === '3') return '14%';
          if (val === '4') return '15%';
          if (val === '5') return '16%';
          const num = parseInt(val, 10);
          if (!isNaN(num) && num > 0) return `${11 + num}%`;
          return v || '-';
        }
      },
      { key: 'observacion_tipo_envio', label: 'Descripción', render: v => v || '-' },
      { key: 'estado_tipo_envio', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre_busqueda', label: 'Nombre', type: 'text' },
    ],
    customParams: (page, pageSize, filters) => ({
      nombre: filters.nombre_busqueda || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  "forma-pago": {
    title: 'Formas de Pago', subtitle: 'Métodos de pago aceptados',
    icon: 'fas fa-credit-card', iconBg: 'bg-rose-100', iconColor: 'text-rose-600',
    endpoint: '/formapago/formapagoSeleccionPaginado',
    idField: 'id_forma_pago',
    deleteEndpoint: '/formapago/formapagoeliminar',
    actions: { create: true, edit: true, delete: true },
    formComponent: NewFormaPagoForm,
    columns: [
      { key: 'nombre_forma_pago', label: 'Nombre' },
      { key: 'codigo_forma_pago', label: 'Código' },
      { key: 'estado_forma_pago_cuenta', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre_busqueda', label: 'Nombre', type: 'text' },
    ],
    customParams: (page, pageSize, filters) => ({
      nombre: filters.nombre_busqueda || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  socios: {
    title: 'Socios', subtitle: 'Listado de socios de la cooperativa',
    icon: 'fas fa-users', iconBg: 'bg-emerald-100', iconColor: 'text-emerald-600',
    endpoint: '/personal/SociosSeleccionar',
    idField: 'id_personal',
    deleteEndpoint: '/personal/eliminarPersonal',
    formComponent: SocioForm,
    actions: {
      create: true, edit: true, delete: true, custom: [
        {
          id: 'pdf',
          icon: 'fas fa-file-pdf',
          tooltip: 'Hoja de Vida',
          color: 'text-red-500 hover:border-red-200 hover:bg-red-50',
          modal: (row) => buildPdfUrl(`/php/socio/hoja_vida_personal.php?id_personal=${row.id_personal}`),
          handler: () => { }
        }
      ]
    },
    columns: [
      { key: 'foto', label: 'Foto', render: (_, r) => <SocioFotoCell socio={r} /> },
      { key: 'per_cedula_personal', label: 'Cédula', render: (v, r) => v || r.soc_cedula || '' },
      { key: 'per_nombres_persona', label: 'Nombres', render: (v, r) => v || r.soc_nombres || '' },
      { key: 'per_apellidos_personal', label: 'Apellidos', render: (v, r) => v || r.soc_apellidos || '' },
      { key: 'celular_personal', label: 'Celular', render: (v, r) => v || r.soc_telefono || '' },
      {
        key: 'perfil_personal', label: 'Perfiles', render: (v) => {
          if (!v) return '-';
          const perfiles = String(v).split(',').map(p => p.trim());
          return (
            <div className="flex gap-1 flex-wrap">
              {perfiles.includes('2') && <span className="bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded text-[9px] font-bold">Socio</span>}
              {perfiles.includes('0') && <span className="bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded text-[9px] font-bold">Conductor</span>}
              {perfiles.includes('1') && <span className="bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded text-[9px] font-bold">Auxiliar</span>}
            </div>
          );
        }
      },
      {
        key: 'licencia_info', label: 'Licencia', render: (_, r) => {
          if (!r.tipo_licencia) return '-';
          const tipos = { '1': 'Tipo A', '2': 'Tipo B', '3': 'Tipo C', '4': 'Tipo D', '5': 'Tipo E' };
          return (
            <div className="text-[10px]">
              <div><b>{tipos[r.tipo_licencia] || 'Tipo ' + r.tipo_licencia}</b></div>
              {r.puntos_licencia && <div className="text-slate-500">{r.puntos_licencia} Pts</div>}
            </div>
          );
        }
      },
      {
        key: 'porcentaje_individual', label: 'Comisión', render: (_, r) => {
          if (r.tiene_porcentaje_individual == 1) {
            return <span className="bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded text-[9px] font-bold">{parseFloat(r.porcentaje_individual || 0)}% (Ind)</span>;
          }
          return <span className="text-slate-400 text-[10px]">-</span>;
        }
      },
      { key: 'estado_personal', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre_busqueda', label: 'Nombres/Cédula', type: 'text' },
    ],
    customParams: (page, pageSize, filters) => ({
      nombre_busqueda: filters.nombre_busqueda || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  rutas: {
    title: 'Rutas', subtitle: 'Listado de rutas. Para crearlas o editarlas use "Config. Rutas"',
    icon: 'fas fa-route', iconBg: 'bg-blue-100', iconColor: 'text-blue-600',
    endpoint: '/rutas/rutasSeleccionPaginado',
    idField: 'id_rutas',
    deleteEndpoint: '/rutas/eliminarRuta',
    actions: { create: false, edit: false, delete: true },
    columns: [
      { key: 'codigo_rutas', label: 'Código' },
      { key: 'nombre_rutas', label: 'Nombre' },
      { key: 'origen_nombre', label: 'Origen' },
      { key: 'destino_nombre', label: 'Destino' },
      { key: 'valor_rutas', label: 'Tarifa', render: v => v ? `$ ${parseFloat(v).toFixed(2)}` : '-' },
      { key: 'estado_rutas', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre_busqueda', label: 'Nombre', type: 'text' },
    ],
    customParams: (page, pageSize, filters) => ({
      nombre: filters.nombre_busqueda || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  bancos: {
    title: 'Bancos', subtitle: 'Entidades bancarias registradas',
    icon: 'fas fa-university', iconBg: 'bg-indigo-100', iconColor: 'text-indigo-600',
    endpoint: '/banco/listadobanco',
    idField: 'id_banco',
    deleteEndpoint: '/banco/bancoeliminar',
    actions: { create: true, edit: true, delete: true },
    formComponent: BancoForm,
    columns: [
      { key: 'ban_nombre', label: 'Nombre' },
      { key: 'numero_cuenta', label: 'N° Cuenta', render: v => v || '-' },
      { key: 'tipo_cuenta', label: 'Tipo Cuenta', render: v => v || '-' },
      { key: 'ban_estado', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre', label: 'Nombre', type: 'text' },
    ]
  },

  alimentos: {
    title: 'Alimentos', subtitle: 'Gestión de servicios de alimentación',
    icon: 'fas fa-utensils', iconBg: 'bg-orange-100', iconColor: 'text-orange-600',
    endpoint: '/alimentos/listar',
    idField: 'id_alimentos',
    deleteEndpoint: '/alimentos/eliminar',
    actions: { create: true, edit: true, delete: true },
    formComponent: NewAlimentoForm,
    columns: [
      { key: 'nombre_alimentos', label: 'Nombre' },
      { key: 'precio_alimentos', label: 'Costo', render: v => `$ ${parseFloat(v || 0).toFixed(2)}` },
      {
        key: 'alimento_por_asiento', label: 'Por asiento',
        render: v => (Number(v) === 1
          ? <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs font-bold">Sí</span>
          : <span className="text-slate-400 text-xs">No</span>)
      },
      {
        key: 'costo_socio_alimentos', label: 'Costo socio',
        render: v => (Number(v) > 0 ? `$ ${parseFloat(v).toFixed(2)}` : '-')
      },
      { key: 'estado_alimentos', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre', label: 'Nombre', type: 'text' },
    ]
  },

  inventario: {
    title: 'Inventario', subtitle: 'Control de stock y productos',
    icon: 'fas fa-boxes', iconBg: 'bg-amber-100', iconColor: 'text-amber-600',
    endpoint: '/inventario/gestioninventario',
    idField: 'id_inventario',
    deleteEndpoint: '/inventario/inventarioeliminar',
    actions: { create: true, edit: true, delete: false },
    formComponent: InventarioForm,
    columns: [
      { key: 'nombre_alimentos', label: 'Producto', render: (v, r) => v || r.inv_nombre || '' },
      { key: 'nombre_sucursal', label: 'Sucursal', render: v => v || '-' },
      {
        key: 'stock_actual', label: 'Stock', render: v => {
          const n = parseInt(v || 0);
          return <span style={{ color: n > 5 ? '#10b981' : '#ef4444', fontWeight: 800 }}>{n}</span>;
        }
      },
      { key: 'precio_alimentos', label: 'Precio', render: v => v ? `$ ${parseFloat(v).toFixed(2)}` : '-' },
      { key: 'fecha_actualizacion', label: 'Última Actualiz.', render: v => v ? v.split(' ')[0] : '-' },
    ],
    filters: [
      { key: 'nombre', label: 'Producto', type: 'text' },
    ]
  },

  'sub-rutas': {
    title: 'Sub Rutas', subtitle: 'Segmentos y tramos de ruta',
    icon: 'fas fa-code-branch', iconBg: 'bg-purple-100', iconColor: 'text-purple-600',
    endpoint: '/sub_rutas/subrutasSeleccionPaginado',
    idField: 'id_sub_rutas',
    deleteEndpoint: '/sub_rutas/eliminarSubRuta',
    actions: { create: true, edit: true, delete: true },
    formComponent: SubRutaForm,
    columns: [
      { key: 'codigo_sub_rutas', label: 'Código' },
      { key: 'nombre_sub_rutas', label: 'Nombre' },
      { key: 'origen_nombre', label: 'Origen', render: v => v || '-' },
      { key: 'destino_nombre', label: 'Destino', render: v => v || '-' },
      { key: 'minutos_sub_rutas', label: 'Minutos', render: v => v ? `${v} min` : '-' },
      { key: 'hora_salida_sub_rutas', label: 'H. Salida', render: v => v || '-' },
      { key: 'estado_sub_rutas', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre_busqueda', label: 'Nombre', type: 'text' },
      {
        key: 'estado_busqueda', label: 'Estado', type: 'select', options: [
          { value: '1', label: 'Activo' },
          { value: '0', label: 'Inactivo' },
        ]
      },
    ],
    customParams: (page, pageSize, filters) => ({
      nombre_busqueda: filters.nombre_busqueda || '',
      estado_busqueda: filters.estado_busqueda || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  provincias: {
    title: 'Provincias', subtitle: 'División política provincial',
    icon: 'fas fa-map', iconBg: 'bg-sky-100', iconColor: 'text-sky-600',
    endpoint: '/provincia/provinciaSeleccionPaginado',
    idField: 'id_provincia',
    deleteEndpoint: '/provincia/provinciaEliminar',
    actions: { create: true, edit: true, delete: true },
    formComponent: NewProvinciaForm,
    columns: [
      { key: 'nombre_provincia', label: 'Nombre' },
    ],
    filters: [
      { key: 'nombre', label: 'Nombre', type: 'text' },
    ],
    customParams: (page, pageSize, filters) => ({
      nombre: filters.nombre || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  lugares: {
    title: 'Lugares', subtitle: 'Puntos de interés y paradas',
    icon: 'fas fa-map-marker-alt', iconBg: 'bg-rose-100', iconColor: 'text-rose-600',
    endpoint: '/lugares/listadolugares',
    idField: 'id_lugar',
    deleteEndpoint: '/lugares/lugareliminar',
    actions: { create: true, edit: true, delete: true },
    formComponent: LugarForm,
    columns: [
      { key: 'lug_nombre', label: 'Nombre', render: (v, r) => v || r.nombre_lugar || '' },
      { key: 'nombre_canton', label: 'Ciudad/Cantón', render: v => v || '-' },
      { key: 'nombre_provincia', label: 'Provincia', render: v => v || '-' },
      { key: 'lug_estado', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre', label: 'Nombre', type: 'text' },
    ]
  },

  'anulacion-boleteria': {
    isSpecialPage: true,
    title: 'Anulación Boletería', subtitle: 'Buscar facturas y anular boletos emitidos',
    icon: 'fas fa-ban', iconBg: 'bg-red-100', iconColor: 'text-red-600',
  },

  'auditoria-rutas': {
    title: 'Auditoría de Rutas', subtitle: 'Validación de rutas y sucursales vinculadas',
    icon: 'fas fa-sitemap', iconBg: 'bg-indigo-100', iconColor: 'text-indigo-600',
    endpoint: '/rutas/auditoriaRutasGrid',
    actions: {
      custom: [
        { id: 'edit-origen', icon: 'fas fa-edit', tooltip: 'Editar Origen/Sucursal', color: 'text-blue-600' },
        { id: 'edit-destino', icon: 'fas fa-edit', tooltip: 'Editar Destino/Sucursal', color: 'text-indigo-600' }
      ]
    },
    columns: [
      { key: 'viaje_ruta_group', label: 'Ruta/Viaje' },
      { key: 'text', label: 'Sub-ruta (Segmento)' },
      { key: 'origen', label: 'Origen' },
      {
        key: 'sucursal_origen', label: 'Sucursal Origen', render: v => {
          const isMissing = !v || v === 'Sin vincular';
          return isMissing ? 'No vinculada' : (v || 'No vinculada');
        }
      },
      { key: 'destino', label: 'Destino' },
      {
        key: 'sucursal_destino', label: 'Sucursal Destino', render: v => {
          const isMissing = !v || v === 'Sin vincular';
          return isMissing ? 'No vinculada' : (v || 'No vinculada');
        }
      },
    ],
    filters: [
      { key: 'busqueda', label: 'Buscar', type: 'text' },
    ]
  },


  impresoras: {
    title: 'Impresoras', subtitle: 'Configuración de impresoras con QZ Tray',
    icon: 'fas fa-print', iconBg: 'bg-pink-100', iconColor: 'text-pink-600',
    isSpecialPage: true,
  },

  "despacho-guias": {
    title: 'Despacho de Guías', subtitle: 'Gestión de despacho de guías',
    icon: 'fas fa-shipping-fast', iconBg: 'bg-teal-100', iconColor: 'text-teal-600',
    endpoint: '/guias/despacho',
    columns: [
      { key: 'gui_numero', label: 'Número de Guía' },
      { key: 'gui_fecha', label: 'Fecha' },
      { key: 'gui_estado', label: 'Estado' },
    ],
    filters: [
      { key: 'guia', label: 'Número de Guía', type: 'text' },
    ]
  },

  despacho: {
    title: 'Despacho General', subtitle: 'Gestión de despachos de viajes y guías',
    icon: 'fas fa-truck', iconBg: 'bg-cyan-100', iconColor: 'text-cyan-600',
    endpoint: '/despacho/listado',
    columns: [
      { key: 'des_tipo', label: 'Tipo' },
      { key: 'des_referencia', label: 'Referencia' },
      { key: 'des_fecha', label: 'Fecha' },
      { key: 'des_estado', label: 'Estado' },
    ],
    filters: [
      { key: 'tipo', label: 'Tipo', type: 'select', options: [{ value: 'viaje', label: 'Viaje' }, { value: 'guia', label: 'Guía' }] },
    ]
  },

  reportes: {
    title: 'Reportes', subtitle: 'Generación de reportes y documentos',
    icon: 'fas fa-file-pdf', iconBg: 'bg-slate-100', iconColor: 'text-slate-600',
    endpoint: '/reportes/listado',
    actions: {
      custom: [
        { id: 'view', icon: 'fas fa-eye', tooltip: 'Ver Reporte', color: 'text-blue-600' },
        { id: 'download', icon: 'fas fa-download', tooltip: 'Descargar PDF', color: 'text-rose-600' }
      ]
    },
    columns: [
      { key: 'rep_nombre', label: 'Nombre del Reporte' },
      { key: 'rep_tipo', label: 'Tipo' },
      { key: 'rep_fecha', label: 'Fecha' },
      { key: 'rep_usuario', label: 'Generado por' },
    ],
    filters: [
      { key: 'nombre', label: 'Nombre', type: 'text' },
    ]
  },

  configuracion: {
    title: 'Configuración', subtitle: 'Parámetros globales del sistema',
    icon: 'fas fa-cogs', iconBg: 'bg-slate-200', iconColor: 'text-slate-700',
    endpoint: '/configuracion/seleccionar',
    actions: { edit: true },
    columns: [
      { key: 'cfg_clave', label: 'Parámetro' },
      { key: 'cfg_valor', label: 'Valor' },
      { key: 'cfg_descripcion', label: 'Descripción' },
    ],
    filters: [
      { key: 'clave', label: 'Parámetro', type: 'text' },
    ]
  },

  // ─── CAJAS (3 tipos con lógica idéntica, endpoints diferentes) ──────────────

  // Función helper compartida para construir las acciones de caja
  // Parámetro `prefix` puede ser 'caja', 'caja_boleteria', o 'cajaretenciones'
  // Las acciones están inlineadas por módulo para evitar dependencias externas.

  caja: {
    title: 'Cajas (Guías)', subtitle: 'Listado de cajas de guías/encomiendas',
    icon: 'fas fa-cash-register', iconBg: 'bg-blue-100', iconColor: 'text-blue-600',
    endpoint: '/caja/listadoCaja',
    idField: 'id_caja',
    showRowIndex: false,
    columns: [
      { key: 'numero_caja', label: '#' },
      { key: 'fecha_caja', label: 'Fecha', render: v => v ? v.split('T')[0] || v.split(' ')[0] : '-' },
      { key: 'fecha_hora_cierre', label: 'Fecha Cierre', render: formatFechaHora },
      { key: 'nombre_sucursal', label: 'Sucursal' },
      { key: 'usuario', label: 'Usuario' },
      { key: 'apertura_total_caja', label: '($)Apertura', render: v => `$${parseFloat(v || 0).toFixed(2)}` },
      { key: 'cierre_total_caja', label: '($)Cierre', render: v => v ? `$${parseFloat(v).toFixed(2)}` : '-' },
      {
        key: 'monto_a_tener', label: '($)Esperado en Caja',
        render: (v, row) => {
          const val = row.monto_a_tener;
          return val == null
            ? <span className="text-slate-400">-</span>
            : <span className="font-mono font-bold text-emerald-600">${parseFloat(val).toFixed(2)}</span>;
        }
      },
      { key: 'cuadre_caja', label: 'Cuadre', render: renderCuadre },
      {
        key: 'estado_caja', label: 'Estado',
        render: v => {
          const isApert = v === 'APERTURADA';
          return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${isApert ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
            <i className={`fas fa-circle text-[6px]`}></i>{v || '-'}
          </span>;
        }
      },
      {
        key: 'estado_solicitud', label: 'Solicitud',
        render: v => {
          if (v == 0 || v == null) return <span title="Sin solicitud"><i className="fas fa-info-circle text-slate-400"></i></span>;
          if (v == 1) return <span title="Solicitud Enviada"><i className="fas fa-info-circle text-amber-500"></i></span>;
          if (v == 2) return <span title="Solicitud Aprobada"><i className="fas fa-info-circle text-emerald-500"></i></span>;
          return '-';
        }
      },
    ],
    filters: [
      { key: 'buscar', label: 'Buscar (N° caja, usuario, sucursal)', type: 'text' },
      { key: 'desde', label: 'Desde', type: 'date' },
      { key: 'hasta', label: 'Hasta', type: 'date' },
      {
        key: 'estado', label: 'Estado', type: 'select', options: [
          { value: '', label: 'TODOS' },
          { value: 'APERTURADA', label: 'APERTURADA' },
          { value: 'CERRADA', label: 'CERRADA' },
        ], defaultValue: ''
      },
    ],
    customParams: (page, pageSize, filters) => ({
      buscar: filters.buscar || '',
      desde: filters.desde || '',
      hasta: filters.hasta || '',
      estado: filters.estado || '',
      apertura: filters.apertura || '',
      page: page + 1,
      limit: pageSize,
    }),
    actions: {
      bulkActions: [
        createAperturaAction('/caja/insertarAperturaCaja'),
        createBuscarCajaAction()
      ],
      custom: [
        {
          id: 'impresion', icon: 'fas fa-print', tooltip: 'Impresión Rápida',
          color: 'text-slate-600 hover:bg-slate-50',
          modal: (row) => buildPdfUrl(`/php/pdfCajaImpresion.php?id_caja=${row.id_caja}`),
          modalTitle: 'Impresión Rápida'
        },
        {
          id: 'info-comprobante', icon: 'fas fa-vote-yea', tooltip: 'Información Comprobante',
          color: 'text-indigo-600 hover:bg-indigo-50',
          handler: async (row, ctx) => {
            if (ctx && ctx.openCustomModal) {
              const { InfoComprobanteForm } = await import('../components/common/InfoComprobanteModal');
              ctx.openCustomModal(
                InfoComprobanteForm,
                {
                  initialNumero: row.numero_comprobante || '',
                  initialBanco: row.banco || '',
                  onConfirm: async (formValues) => {
                    try {
                      const res = await api.post('/caja/guardarInfoComprobante', { id_caja: row.id_caja, ...formValues });
                      if (res.data?.success) {
                        toast.success('Comprobante guardado');
                        ctx.closeCustomModal();
                        if (ctx.refreshList) ctx.refreshList();
                      } else {
                        toast.error(res.data?.message || 'Error al guardar');
                      }
                    } catch (e) {
                      toast.error('Error al guardar comprobante');
                    }
                  }
                },
                'Información Comprobante'
              );
            }
          }
        },
        {
          id: 'editar', icon: 'fas fa-edit', tooltip: 'Editar Caja',
          color: 'text-amber-500 hover:bg-amber-50',
          handler: async (row, ctx) => {
            if (row.estado_caja === 'CERRADA' && !puedeEditarCajaCerrada(row)) {
              toast.error('No se puede editar una caja cerrada sin solicitud aprobada');
              return;
            }
            if (ctx && ctx.openCustomModal) {
              const cajaParaEditar = await cargarCajaCompleta('/caja/informacionCaja', row.id_caja, row);
              const { default: EditarCajaVista } = await import('../components/common/EditarCajaVista');
              ctx.openCustomModal(
                EditarCajaVista,
                {
                  caja: cajaParaEditar,
                  endpointEditar: '/caja/editarCaja',
                  endpointDetalle: '/caja/detalleCaja',
                  endpointListadoDetalle: '/caja/listadodetallecaja',
                  endpointEliminarDetalle: '/caja/eliminarDetalleCaja',
                  onSuccess: () => {
                    if (ctx.refreshList) ctx.refreshList();
                  }
                },
                null,
                'w-full max-w-full h-full max-h-full m-0 p-0 rounded-none'
              );
            }
          }
        },
        {
          id: 'ver-movimientos', icon: 'fas fa-eye', tooltip: 'Ver Ingresos y Egresos',
          color: 'text-indigo-600 hover:bg-indigo-50',
          handler: async (row, ctx) => {
            if (ctx && ctx.openCustomModal) {
              const cajaParaVer = await cargarCajaCompleta('/caja/informacionCaja', row.id_caja, row);
              const { default: EditarCajaVista } = await import('../components/common/EditarCajaVista');
              ctx.openCustomModal(
                EditarCajaVista,
                {
                  caja: cajaParaVer,
                  endpointEditar: '/caja/editarCaja',
                  endpointDetalle: '/caja/detalleCaja',
                  endpointListadoDetalle: '/caja/listadodetallecaja',
                  endpointEliminarDetalle: '/caja/eliminarDetalleCaja',
                  readOnly: true
                },
                null,
                'w-full max-w-full h-full max-h-full m-0 p-0 rounded-none'
              );
            }
          }
        },
        {
          id: 'arqueo', icon: 'fas fa-file-pdf', tooltip: 'Arqueo PDF',
          color: 'text-red-600 hover:bg-red-50',
          modal: (row) => buildPdfUrl(`/php/pdfArqueoCaja.php?id_caja=${row.id_caja}`),
          modalTitle: 'Arqueo de Caja'
        }, {
          id: 'comprobantes', icon: 'fas fa-receipt', tooltip: 'Reporte Comprobantes2',
          color: 'text-indigo-600 hover:bg-indigo-50',
          modal: (row) => buildPdfUrl(`/php/pdfComprobantesxCaja.php?idcaja=${row.id_caja}`),
          modalTitle: 'Reporte de Comprobantes'
        },
        createCerrarAction('id_caja', '/caja/cerrarCaja'),
        {
          id: 'solicitud', icon: 'fas fa-share-square', tooltip: 'Solicitar Edición',
          color: 'text-sky-600 hover:bg-sky-50',
          showIf: (row) => row.estado_caja === 'CERRADA' && (row.estado_solicitud || 0) == 0,
          handler: async (row, ctx) => {
            try {
              const res = await api.get('/caja/enviarSolicituEdicion', { params: { id_caja: row.id_caja } });
              if (res.data?.success) {
                toast.success('Solicitud enviada correctamente');
                if (ctx && ctx.refreshList) ctx.refreshList();
              } else {
                toast.error(res.data?.message || 'No se pudo enviar la solicitud');
              }
            } catch {
              toast.error('Error al enviar solicitud');
            }
          }
        },
        {
          id: 'aprobar_solicitud', icon: 'fas fa-check-circle', tooltip: 'Aprobar Solicitud',
          color: 'text-emerald-600 hover:bg-emerald-50',
          showIf: (row) => {
            const pendiente = row.estado_solicitud == 1 || row.estado_solicitud === 'PENDIENTE';
            if (!pendiente) return false;
            try {
              const u = JSON.parse(sessionStorage.getItem('user_data') || '{}');
              const rol = parseInt(u.rol_usuario || u.rol || 0, 10);
              return rol === 1 || rol === 5;
            } catch {
              return false;
            }
          },
          handler: async (row, ctx) => {
            try {
              const res = await api.post('/caja/aprobarSolicitud', { id_caja: row.id_caja });
              if (res.data?.success) {
                toast.success('Solicitud aprobada correctamente');
                if (ctx && ctx.refreshList) ctx.refreshList();
              } else {
                toast.error(res.data?.message || 'Error al aprobar solicitud');
              }
            } catch {
              toast.error('Error al aprobar solicitud');
            }
          }
        },
      ]
    },
  },

  "caja-boleteria": {
    title: 'Caja Boletería', subtitle: 'Listado de cajas del módulo de boletos',
    icon: 'fas fa-ticket-alt', iconBg: 'bg-teal-100', iconColor: 'text-teal-600',
    endpoint: '/caja_boleteria/listadoCaja',
    idField: 'id_caja_boleteria',
    showRowIndex: false,
    columns: [
      { key: 'numero_caja', label: '#' },
      { key: 'fecha_caja', label: 'Fecha', render: v => v ? v.split('T')[0] || v.split(' ')[0] : '-' },
      { key: 'fecha_hora_cierre', label: 'Fecha Cierre', render: formatFechaHora },
      { key: 'nombre_sucursal', label: 'Sucursal' },
      { key: 'usuario', label: 'Usuario' },
      { key: 'apertura_total_caja', label: '($)Apertura', render: v => `${parseFloat(v || 0).toFixed(2)}` },
      { key: 'total_vendido', label: '($)Vendido', render: v => <span className="font-mono text-slate-700">${parseFloat(v || 0).toFixed(2)}</span> },
      { key: 'total_retenido', label: '($)Retenido', render: v => <span className="font-mono font-bold text-amber-600">${parseFloat(v || 0).toFixed(2)}</span> },
      { key: 'total_entregado', label: '($)Entregado', render: v => <span className="font-mono text-indigo-600">${parseFloat(v || 0).toFixed(2)}</span> },
      { key: 'cierre_total_caja', label: '($)Cierre', render: v => v ? `${parseFloat(v).toFixed(2)}` : '-' },
      {
        key: 'monto_a_tener', label: '($)Monto a Tener',
        render: (v, row) => {
          const val = row.monto_a_tener ?? row.apertura_total_caja;
          return <span className="font-mono font-bold text-emerald-600">${parseFloat(val || 0).toFixed(2)}</span>;
        }
      },
      { key: 'cuadre_caja', label: 'Cuadre', render: renderCuadre },
      {
        key: 'estado_caja', label: 'Estado',
        render: v => {
          const isApert = v === 'APERTURADA';
          return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${isApert ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
            <i className="fas fa-circle text-[6px]"></i>{v || '-'}
          </span>;
        }
      },
      {
        key: 'estado_solicitud', label: 'Solicitud',
        render: v => {
          if (v == 0 || v == null) return <span title="Sin solicitud"><i className="fas fa-info-circle text-slate-400"></i></span>;
          if (v == 1) return <span title="Solicitud Enviada"><i className="fas fa-info-circle text-amber-500"></i></span>;
          if (v == 2) return <span title="Solicitud Aprobada"><i className="fas fa-info-circle text-emerald-500"></i></span>;
          return '-';
        }
      },
    ],
    // Tarjetas de totales: se calculan sobre lo cargado en la pagina.
    // Lo RETENIDO es el efectivo que queda en la oficina; el resto va al bus.
    summaryCards: (rows) => {
      const lista = rows || [];
      // Prioridad: la caja APERTURADA del usuario logueado. Si no hay, se
      // resumen las cajas que estan en el listado.
      let usuario = {};
      try { usuario = JSON.parse(sessionStorage.getItem('usuario') || '{}') || {}; } catch { /* sesión no disponible */ }
      const idUsuario = Number(usuario.id_usuario || usuario.id_usuario_original || usuario.id) || 0;
      const nombreUsuario = String(usuario.nombre_usuario || usuario.username || '').trim().toLowerCase();

      const esDelUsuario = (r) => {
        if (idUsuario && Number(r.id_fkusuario_caja) === idUsuario) return true;
        if (nombreUsuario) {
          const u = String(r.usuario || '').trim().toLowerCase();
          if (u && (u === nombreUsuario || u.startsWith(nombreUsuario) || nombreUsuario.startsWith(u))) return true;
        }
        return false;
      };

      const aperturadas = lista.filter(r => r.estado_caja === 'APERTURADA');
      const mias = aperturadas.filter(esDelUsuario);
      const base = mias.length ? mias : (aperturadas.length ? aperturadas : lista);
      const alcance = mias.length || aperturadas.length ? 'caja aperturada' : 'cajas listadas';

      const vendido = base.reduce((s, r) => s + (parseFloat(r.total_vendido) || 0), 0);
      const retenido = base.reduce((s, r) => s + (parseFloat(r.total_retenido) || 0), 0);
      const entregado = base.reduce((s, r) => s + (parseFloat(r.total_entregado) || 0), 0);
      const f = (n) => '$' + n.toFixed(2);
      return [
        { label: 'Total vendido', value: f(vendido), icon: 'fas fa-cash-register', iconBg: 'bg-slate-100', iconColor: 'text-slate-600', valueColor: 'text-slate-800', border: 'border-slate-200', hint: 'Boletos vendidos — ' + alcance },
        { label: 'Total retenido', value: f(retenido), icon: 'fas fa-hand-holding-usd', iconBg: 'bg-amber-100', iconColor: 'text-amber-600', valueColor: 'text-amber-700', border: 'border-amber-200', hint: 'Queda en la oficina — ' + alcance },
        { label: 'Total entregado', value: f(entregado), icon: 'fas fa-truck', iconBg: 'bg-indigo-100', iconColor: 'text-indigo-600', valueColor: 'text-indigo-700', border: 'border-indigo-200', hint: 'Se entrega al bus — ' + alcance },
      ];
    },
    filters: [
      { key: 'desde', label: 'Desde', type: 'date' },
      { key: 'hasta', label: 'Hasta', type: 'date' },
      {
        key: 'estado', label: 'Estado', type: 'select', options: [
          { value: '', label: 'TODOS' },
          { value: 'APERTURADA', label: 'APERTURADA' },
          { value: 'CERRADA', label: 'CERRADA' },
        ], defaultValue: ''
      },
    ],
    customParams: (page, pageSize, filters) => ({
      desde: filters.desde || '',
      hasta: filters.hasta || '',
      estado: filters.estado || '',
      apertura: filters.apertura || '',
      page: page + 1,
      limit: pageSize,
    }),
    actions: {
      bulkActions: [
        createAperturaAction('/caja_boleteria/insertarAperturaCaja'),
        createBuscarCajaAction()
      ],
      custom: [
        {
          id: 'impresion', icon: 'fas fa-print', tooltip: 'Impresión Rápida',
          color: 'text-slate-600 hover:bg-slate-50',
          modal: (row) => buildPdfUrl(`/php/pdfCajaBoleteriaImpresion.php?id_caja=${row.id_caja_boleteria}`),
          modalTitle: 'Impresión Rápida'
        },
        {
          id: 'info-comprobante', icon: 'fas fa-vote-yea', tooltip: 'Información Comprobante',
          color: 'text-indigo-600 hover:bg-indigo-50',
          handler: async (row, ctx) => {
            if (ctx && ctx.openCustomModal) {
              const { InfoComprobanteForm } = await import('../components/common/InfoComprobanteModal');
              ctx.openCustomModal(
                InfoComprobanteForm,
                {
                  initialNumero: row.numero_comprobante || '',
                  initialBanco: row.banco || '',
                  onConfirm: async (formValues) => {
                    try {
                      const res = await api.post('/caja_boleteria/guardarInfoComprobante', { id_caja: row.id_caja_boleteria, ...formValues });
                      if (res.data?.success) {
                        toast.success('Comprobante guardado');
                        ctx.closeCustomModal();
                        if (ctx.refreshList) ctx.refreshList();
                      } else {
                        toast.error(res.data?.message || 'Error al guardar');
                      }
                    } catch (e) {
                      toast.error('Error al guardar comprobante');
                    }
                  }
                },
                'Información Comprobante'
              );
            }
          }
        },
        {
          id: 'editar', icon: 'fas fa-edit', tooltip: 'Editar Caja',
          color: 'text-amber-500 hover:bg-amber-50',
          handler: async (row, ctx) => {
            if (row.estado_caja === 'CERRADA' && !puedeEditarCajaCerrada(row)) {
              toast.error('No se puede editar una caja cerrada sin solicitud aprobada');
              return;
            }
            if (ctx && ctx.openCustomModal) {
              const cajaParaEditar = await cargarCajaCompleta(
                '/caja_boleteria/informacionCaja',
                row.id_caja_boleteria || row.id_caja,
                row
              );
              const { default: EditarCajaVista } = await import('../components/common/EditarCajaVista');
              ctx.openCustomModal(
                EditarCajaVista,
                {
                  caja: cajaParaEditar,
                  endpointEditar: '/caja_boleteria/editarCaja',
                  endpointDetalle: '/caja_boleteria/detalleCaja',
                  endpointListadoDetalle: '/caja_boleteria/listadodetallecaja',
                  endpointEliminarDetalle: '/caja_boleteria/eliminarDetalleCaja',
                  onSuccess: () => {
                    if (ctx.refreshList) ctx.refreshList();
                  }
                },
                null,
                'w-full max-w-full h-full max-h-full m-0 p-0 rounded-none'
              );
            }
          }
        },
        {
          id: 'arqueo', icon: 'fas fa-file-pdf', tooltip: 'Arqueo PDF',
          color: 'text-red-600 hover:bg-red-50',
          modal: (row) => buildPdfUrl(`/php/pdfArqueoCajaBoleteria.php?id_caja=${row.id_caja_boleteria}`),
          modalTitle: 'Arqueo de Caja'
        }, {
          id: 'comprobantes', icon: 'fas fa-receipt', tooltip: 'Reporte Comprobantes2',
          color: 'text-indigo-600 hover:bg-indigo-50',
          modal: (row) => buildPdfUrl(`/php/pdfComprobantesxCaja.php?idcaja=${row.id_caja_boleteria}`),
          modalTitle: 'Reporte de Comprobantes'
        },
        createCerrarAction('id_caja_boleteria', '/caja_boleteria/cerrarCaja'),
        {
          id: 'solicitud', icon: 'fas fa-share-square', tooltip: 'Solicitar Edición',
          color: 'text-sky-600 hover:bg-sky-50',
          showIf: (row) => row.estado_caja === 'CERRADA' && row.estado_solicitud != 1,
          handler: async (row, ctx) => {
            try {
              const res = await api.get('/caja_boleteria/enviarSolicituEdicion', { params: { id_caja: row.id_caja_boleteria } });
              if (res.data?.success) {
                toast.success('Solicitud enviada correctamente');
                if (ctx && ctx.refreshList) ctx.refreshList();
              } else {
                toast.error(res.data?.message || 'No se pudo enviar la solicitud');
              }
            } catch {
              toast.error('Error al enviar solicitud');
            }
          }
        },
      ]
    },
  },

  "caja-cobros": {
    title: 'Caja Cobros', subtitle: 'Listado de cajas del módulo de retenciones/cobros',
    icon: 'fas fa-hand-holding-usd', iconBg: 'bg-amber-100', iconColor: 'text-amber-600',
    endpoint: '/cajaretenciones/listadoCaja',
    idField: 'id_caja_retenciones',
    showRowIndex: false,
    columns: [
      { key: 'numero_caja', label: '#' },
      { key: 'fecha_caja', label: 'Fecha', render: v => v ? v.split('T')[0] || v.split(' ')[0] : '-' },
      { key: 'fecha_hora_cierre', label: 'Fecha Cierre', render: formatFechaHora },
      { key: 'nombre_sucursal', label: 'Sucursal' },
      { key: 'usuario', label: 'Usuario' },
      { key: 'apertura_total_caja', label: '($)Apertura', render: v => `$${parseFloat(v || 0).toFixed(2)}` },
      { key: 'cierre_total_caja', label: '($)Cierre', render: v => v ? `$${parseFloat(v).toFixed(2)}` : '-' },
      {
        key: 'monto_a_tener', label: '($)Monto a Tener',
        render: (v, row) => {
          const val = row.monto_a_tener ?? row.apertura_total_caja;
          return <span className="font-mono font-bold text-emerald-600">${parseFloat(val || 0).toFixed(2)}</span>;
        }
      },
      { key: 'cuadre_caja', label: 'Cuadre', render: renderCuadre },
      {
        key: 'estado_caja', label: 'Estado',
        render: v => {
          const isApert = v === 'APERTURADA';
          return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${isApert ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
            <i className="fas fa-circle text-[6px]"></i>{v || '-'}
          </span>;
        }
      },
      {
        key: 'estado_solicitud', label: 'Solicitud',
        render: v => {
          if (v == 0 || v == null) return <span title="Sin solicitud"><i className="fas fa-info-circle text-slate-400"></i></span>;
          if (v == 1) return <span title="Solicitud Enviada"><i className="fas fa-info-circle text-amber-500"></i></span>;
          if (v == 2) return <span title="Solicitud Aprobada"><i className="fas fa-info-circle text-emerald-500"></i></span>;
          return '-';
        }
      },
    ],
    filters: [
      { key: 'desde', label: 'Desde', type: 'date' },
      { key: 'hasta', label: 'Hasta', type: 'date' },
      {
        key: 'estado', label: 'Estado', type: 'select', options: [
          { value: '', label: 'TODOS' },
          { value: 'APERTURADA', label: 'APERTURADA' },
          { value: 'CERRADA', label: 'CERRADA' },
        ], defaultValue: ''
      },
    ],
    customParams: (page, pageSize, filters) => ({
      desde: filters.desde || '',
      hasta: filters.hasta || '',
      estado: filters.estado || '',
      apertura: filters.apertura || '',
      page: page + 1,
      limit: pageSize,
    }),
    actions: {
      bulkActions: [
        createAperturaAction('/cajaretenciones/insertarAperturaCaja'),
        createBuscarCajaAction()
      ],
      custom: [
        {
          id: 'impresion', icon: 'fas fa-print', tooltip: 'Impresión Rápida',
          color: 'text-slate-600 hover:bg-slate-50',
          modal: (row) => buildPdfUrl(`/php/pdfCajaRetencionImpresion.php?id_caja=${row.id_caja_retenciones}`),
          modalTitle: 'Impresión Rápida'
        },
        {
          id: 'info-comprobante', icon: 'fas fa-vote-yea', tooltip: 'Información Comprobante',
          color: 'text-indigo-600 hover:bg-indigo-50',
          handler: async (row, ctx) => {
            if (ctx && ctx.openCustomModal) {
              const { InfoComprobanteForm } = await import('../components/common/InfoComprobanteModal');
              ctx.openCustomModal(
                InfoComprobanteForm,
                {
                  initialNumero: row.numero_comprobante || '',
                  initialBanco: row.banco || '',
                  onConfirm: async (formValues) => {
                    try {
                      const res = await api.post('/cajaretenciones/guardarInfoComprobante', { id_caja: row.id_caja_retenciones, ...formValues });
                      if (res.data?.success) {
                        toast.success('Comprobante guardado');
                        ctx.closeCustomModal();
                        if (ctx.refreshList) ctx.refreshList();
                      } else {
                        toast.error(res.data?.message || 'Error al guardar');
                      }
                    } catch (e) {
                      toast.error('Error al guardar comprobante');
                    }
                  }
                },
                'Información Comprobante'
              );
            }
          }
        },
        {
          id: 'editar', icon: 'fas fa-edit', tooltip: 'Editar Caja',
          color: 'text-amber-500 hover:bg-amber-50',
          handler: async (row, ctx) => {
            if (row.estado_caja === 'CERRADA' && !puedeEditarCajaCerrada(row)) {
              toast.error('No se puede editar una caja cerrada sin solicitud aprobada');
              return;
            }
            if (ctx && ctx.openCustomModal) {
              const cajaParaEditar = await cargarCajaCompleta(
                '/cajaretenciones/informacionCaja',
                row.id_caja_retenciones || row.id_caja,
                row
              );
              const { default: EditarCajaVista } = await import('../components/common/EditarCajaVista');
              ctx.openCustomModal(
                EditarCajaVista,
                {
                  caja: cajaParaEditar,
                  endpointEditar: '/cajaretenciones/editarCaja',
                  endpointDetalle: '/cajaretenciones/detalleCaja',
                  endpointListadoDetalle: '/cajaretenciones/listadodetallecaja',
                  endpointEliminarDetalle: '/cajaretenciones/eliminarDetalleCaja',
                  onSuccess: () => {
                    if (ctx.refreshList) ctx.refreshList();
                  }
                },
                null,
                'w-full max-w-full h-full max-h-full m-0 p-0 rounded-none'
              );
            }
          }
        },
        {
          id: 'arqueo', icon: 'fas fa-file-pdf', tooltip: 'Arqueo PDF',
          color: 'text-red-600 hover:bg-red-50',
          modal: (row) => buildPdfUrl(`/php/pdfArqueoCajaRetenciones.php?id_caja=${row.id_caja_retenciones}`),
          modalTitle: 'Arqueo de Caja'
        }, {
          id: 'comprobantes', icon: 'fas fa-receipt', tooltip: 'Reporte Comprobantes2',
          color: 'text-indigo-600 hover:bg-indigo-50',
          modal: (row) => buildPdfUrl(`/php/pdfComprobantesxCaja.php?idcaja=${row.id_caja_retenciones}`),
          modalTitle: 'Reporte de Comprobantes'
        },
        createCerrarAction('id_caja_retenciones', '/cajaretenciones/cerrarCaja'),
        {
          id: 'solicitud', icon: 'fas fa-share-square', tooltip: 'Solicitar Edición',
          color: 'text-sky-600 hover:bg-sky-50',
          showIf: (row) => row.estado_caja === 'CERRADA' && row.estado_solicitud != 1,
          handler: async (row, ctx) => {
            try {
              const res = await api.get('/cajaretenciones/enviarSolicituEdicion', { params: { id_caja: row.id_caja_retenciones } });
              if (res.data?.success) {
                toast.success('Solicitud enviada correctamente');
                if (ctx && ctx.refreshList) ctx.refreshList();
              } else {
                toast.error(res.data?.message || 'No se pudo enviar la solicitud');
              }
            } catch {
              toast.error('Error al enviar solicitud');
            }
          }
        },
      ]
    },
  },

  "caja-nota-venta": {
    title: 'Cajas Notas de Venta', subtitle: 'Listado de cajas del módulo de notas de venta (encomiendas)',
    icon: 'fas fa-cash-register', iconBg: 'bg-emerald-100', iconColor: 'text-emerald-600',
    endpoint: '/caja_nota_venta/listadoCaja',
    idField: 'id_caja',
    showRowIndex: false,
    columns: [
      { key: 'numero_caja', label: '#' },
      { key: 'fecha_caja', label: 'Fecha', render: v => v ? v.split('T')[0] || v.split(' ')[0] : '-' },
      { key: 'fecha_hora_cierre', label: 'Fecha Cierre', render: formatFechaHora },
      { key: 'nombre_sucursal', label: 'Sucursal' },
      { key: 'usuario', label: 'Usuario' },
      { key: 'apertura_total_caja', label: '($)Apertura', render: v => `$${parseFloat(v || 0).toFixed(2)}` },
      { key: 'cierre_total_caja', label: '($)Cierre', render: v => v ? `$${parseFloat(v).toFixed(2)}` : '-' },
      {
        key: 'monto_a_tener', label: '($)Monto a Tener',
        render: (v, row) => {
          const val = row.monto_a_tener ?? row.apertura_total_caja;
          return <span className="font-mono font-bold text-emerald-600">${parseFloat(val || 0).toFixed(2)}</span>;
        }
      },
      { key: 'cuadre_caja', label: 'Cuadre', render: renderCuadre },
      {
        key: 'estado_caja', label: 'Estado',
        render: v => {
          const isApert = v === 'APERTURADA';
          return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${isApert ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
            <i className="fas fa-circle text-[6px]"></i>{v || '-'}
          </span>;
        }
      },
      {
        key: 'estado_solicitud', label: 'Solicitud',
        render: v => {
          if (v == 0 || v == null) return <span title="Sin solicitud"><i className="fas fa-info-circle text-slate-400"></i></span>;
          if (v == 1) return <span title="Solicitud Enviada"><i className="fas fa-info-circle text-amber-500"></i></span>;
          if (v == 2) return <span title="Solicitud Aprobada"><i className="fas fa-info-circle text-emerald-500"></i></span>;
          return '-';
        }
      },
    ],
    filters: [
      { key: 'desde', label: 'Desde', type: 'date' },
      { key: 'hasta', label: 'Hasta', type: 'date' },
      {
        key: 'estado', label: 'Estado', type: 'select', options: [
          { value: '', label: 'TODOS' },
          { value: 'APERTURADA', label: 'APERTURADA' },
          { value: 'CERRADA', label: 'CERRADA' },
        ], defaultValue: ''
      },
    ],
    customParams: (page, pageSize, filters) => ({
      desde: filters.desde || '',
      hasta: filters.hasta || '',
      estado: filters.estado || '',
      apertura: filters.apertura || '',
      page: page + 1,
      limit: pageSize,
    }),
    actions: {
      bulkActions: [
        createAperturaAction('/caja_nota_venta/insertarAperturaCaja'),
        createBuscarCajaAction()
      ],
      custom: [
        {
          id: 'impresion', icon: 'fas fa-print', tooltip: 'Impresión Rápida',
          color: 'text-slate-600 hover:bg-slate-50',
          modal: (row) => buildPdfUrl(`/php/pdfCajaNotaVentaImpresion.php?id_caja=${row.id_caja}`),
          modalTitle: 'Impresión Rápida'
        },
        {
          id: 'info-comprobante', icon: 'fas fa-vote-yea', tooltip: 'Información Comprobante',
          color: 'text-indigo-600 hover:bg-indigo-50',
          handler: async (row, ctx) => {
            if (ctx && ctx.openCustomModal) {
              const { InfoComprobanteForm } = await import('../components/common/InfoComprobanteModal');
              ctx.openCustomModal(
                InfoComprobanteForm,
                {
                  initialNumero: row.numero_comprobante || '',
                  initialBanco: row.banco || '',
                  onConfirm: async (formValues) => {
                    try {
                      const res = await api.post('/caja_nota_venta/guardarInfoComprobante', { id_caja: row.id_caja, ...formValues });
                      if (res.data?.success) {
                        toast.success('Comprobante guardado');
                        ctx.closeCustomModal();
                        if (ctx.refreshList) ctx.refreshList();
                      } else {
                        toast.error(res.data?.message || 'Error al guardar');
                      }
                    } catch (e) {
                      toast.error('Error al guardar comprobante');
                    }
                  }
                },
                'Información Comprobante'
              );
            }
          }
        },
        {
          id: 'editar', icon: 'fas fa-edit', tooltip: 'Editar Caja',
          color: 'text-amber-500 hover:bg-amber-50',
          handler: async (row, ctx) => {
            if (row.estado_caja === 'CERRADA' && !puedeEditarCajaCerrada(row)) {
              toast.error('No se puede editar una caja cerrada sin solicitud aprobada');
              return;
            }
            if (ctx && ctx.openCustomModal) {
              const { default: EditarCajaVista } = await import('../components/common/EditarCajaVista');
              ctx.openCustomModal(
                EditarCajaVista,
                {
                  caja: row,
                  endpointEditar: '/caja_nota_venta/editarCaja',
                  endpointDetalle: '/caja_nota_venta/detalleCaja',
                  endpointListadoDetalle: '/caja_nota_venta/listadodetallecaja',
                  endpointEliminarDetalle: '/caja_nota_venta/eliminarDetalleCaja',
                  onSuccess: () => {
                    if (ctx.refreshList) ctx.refreshList();
                  }
                },
                null,
                'w-full max-w-full h-full max-h-full m-0 p-0 rounded-none'
              );
            }
          }
        },
        {
          id: 'ver-movimientos', icon: 'fas fa-eye', tooltip: 'Ver Ingresos y Egresos',
          color: 'text-indigo-600 hover:bg-indigo-50',
          handler: async (row, ctx) => {
            if (ctx && ctx.openCustomModal) {
              const { default: EditarCajaVista } = await import('../components/common/EditarCajaVista');
              ctx.openCustomModal(
                EditarCajaVista,
                {
                  caja: row,
                  endpointEditar: '/caja_nota_venta/editarCaja',
                  endpointDetalle: '/caja_nota_venta/detalleCaja',
                  endpointListadoDetalle: '/caja_nota_venta/listadodetallecaja',
                  endpointEliminarDetalle: '/caja_nota_venta/eliminarDetalleCaja',
                  readOnly: true
                },
                null,
                'w-full max-w-full h-full max-h-full m-0 p-0 rounded-none'
              );
            }
          }
        },
        {
          id: 'arqueo', icon: 'fas fa-file-pdf', tooltip: 'Arqueo PDF',
          color: 'text-red-600 hover:bg-red-50',
          modal: (row) => buildPdfUrl(`/php/pdfArqueoCajaNotaVenta.php?id_caja=${row.id_caja}`),
          modalTitle: 'Arqueo de Caja'
        },
        {
          id: 'comprobantes', icon: 'fas fa-receipt', tooltip: 'Reporte Comprobantes2',
          color: 'text-indigo-600 hover:bg-indigo-50',
          modal: (row) => buildPdfUrl(`/php/pdfComprobantesxCajaNotaVenta.php?idcaja=${row.id_caja}`),
          modalTitle: 'Reporte de Comprobantes'
        },
        createCerrarAction('id_caja', '/caja_nota_venta/cerrarCaja'),
        {
          id: 'solicitud', icon: 'fas fa-share-square', tooltip: 'Solicitar Edición',
          color: 'text-sky-600 hover:bg-sky-50',
          showIf: (row) => row.estado_caja === 'CERRADA' && row.estado_solicitud != 1,
          handler: async (row, ctx) => {
            try {
              const res = await api.get('/caja_nota_venta/enviarSolicituEdicion', { params: { id_caja: row.id_caja } });
              if (res.data?.success) {
                toast.success('Solicitud enviada correctamente');
                if (ctx && ctx.refreshList) ctx.refreshList();
              } else {
                toast.error(res.data?.message || 'No se pudo enviar la solicitud');
              }
            } catch {
              toast.error('Error al enviar solicitud');
            }
          }
        },
        {
          id: 'aprobar_solicitud', icon: 'fas fa-check-circle', tooltip: 'Aprobar Solicitud',
          color: 'text-emerald-600 hover:bg-emerald-50',
          showIf: (row) => row.estado_solicitud == 1 || row.estado_solicitud === 'PENDIENTE',
          handler: async (row, ctx) => {
            try {
              const res = await api.post('/caja_nota_venta/aprobarSolicitud', { id_caja: row.id_caja });
              if (res.data?.success) {
                toast.success('Solicitud aprobada correctamente');
                if (ctx && ctx.refreshList) ctx.refreshList();
              } else {
                toast.error(res.data?.message || 'Error al aprobar solicitud');
              }
            } catch {
              toast.error('Error al aprobar solicitud');
            }
          }
        },
      ]
    },
  },



  "despacho-viaje": {
    title: 'Despacho de Viaje', subtitle: 'Gestión de despacho de un viaje específico',
    icon: 'fas fa-bus-alt', iconBg: 'bg-purple-100', iconColor: 'text-purple-600',
    endpoint: '/despacho_viaje/despachoViajeSeleccionPaginado',
    columns: [
      { key: 'via_id', label: 'Viaje ID' },
      { key: 'bus_disco', label: 'Bus' },
      { key: 'per_nombre', label: 'Conductor' },
      { key: 'via_estado', label: 'Estado' },
    ],
    filters: [
      { key: 'bus', label: 'Bus Disco', type: 'text' },
    ],
    customParams: (page, pageSize, filters) => ({
      id_bus: filters.bus || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  "reportes-boleteria": {
    title: 'Reportes de Boletería', subtitle: 'Generación de informes de ventas de boletos',
    icon: 'fas fa-file-alt', iconBg: 'bg-yellow-100', iconColor: 'text-yellow-600',
    endpoint: '/boleteria/boleteriaListado',
    columns: [
      { key: 'id_boleteria', label: 'ID' },
      { key: 'factura_boleteria', label: 'Factura' },
      { key: 'ruc_cliente_boleteria', label: 'RUC Cliente' },
      { key: 'fecha_boleteria', label: 'Fecha', render: v => v ? v.split(' ')[0] : '' },
      { key: 'total_boleteria', label: 'Total', render: v => `$ ${parseFloat(v || 0).toFixed(2)}` },
    ],
    filters: [
      { key: 'factura', label: 'Factura', type: 'text' },
      { key: 'desde', label: 'Desde', type: 'date' },
      { key: 'hasta', label: 'Hasta', type: 'date' },
    ],
    customParams: (page, pageSize, filters) => ({
      factura: filters.factura || '',
      desde: filters.desde || '',
      hasta: filters.hasta || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  verificaciones: {
    isSpecialPage: true,
    title: 'Verificaciones', subtitle: 'Verificación de anulaciones de boletería y encomiendas',
    icon: 'fas fa-check-circle', iconBg: 'bg-green-100', iconColor: 'text-green-600',
  },

  destinos: {
    title: 'Destinos', subtitle: 'Puntos de entrega y origen',
    icon: 'fas fa-map-marker-alt', iconBg: 'bg-rose-100', iconColor: 'text-rose-600',
    endpoint: '/destino/destinoSeleccionPaginado',
    idField: 'id_destino',
    deleteEndpoint: '/destino/destinoeliminar',
    actions: { create: true, edit: true, delete: true },
    formComponent: NewDestinoForm,
    columns: [
      { key: 'nombre_destino', label: 'Nombre' },
      { key: 'lugar_destino', label: 'Ciudad/Lugar' },
      { key: 'nombre_compania_asociada', label: 'Compañía' },
      { key: 'estado_destino', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre_busqueda', label: 'Nombre', type: 'text' },
      {
        key: 'id_compania',
        label: 'Compañía',
        type: 'select',
        endpoint: '/companiaasociada/companiaasociadaSeleccionPaginadoCombo',
        optionValue: 'id_compania_asociada',
        optionLabel: 'nombre_compania_asociada'
      },
      {
        key: 'lugar',
        label: 'Lugar',
        type: 'select',
        endpoint: '/locacion/seleccionarCiudad',
        optionValue: 'nombre_canton',
        optionLabel: 'nombre_canton'
      },
      {
        key: 'estado',
        label: 'Estado',
        type: 'select',
        options: [
          { value: '', label: 'Todos' },
          { value: '1', label: 'Activo' },
          { value: '0', label: 'Inactivo' }
        ]
      }
    ],
    customParams: (page, pageSize, filters) => ({
      nombre: filters.nombre_busqueda || '',
      id_compania: filters.id_compania || '',
      lugar: filters.lugar || '',
      estado: filters.estado || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  pasajeros: {
    title: 'Listado de Pasajeros', subtitle: 'Historial de pasajeros',
    icon: 'fas fa-users', iconBg: 'bg-blue-100', iconColor: 'text-blue-600',
    endpoint: '/boleteria/listadoPasajeros',
    columns: [
      { key: 'pas_cedula', label: 'Cédula' },
      { key: 'pas_nombre', label: 'Nombre' },
      { key: 'pas_apellido', label: 'Apellido' },
      { key: 'pas_telefono', label: 'Teléfono' },
    ],
    filters: [
      { key: 'pas_cedula', label: 'Cédula', type: 'text' },
    ]
  },

  reservaciones: {
    title: 'Reservaciones', subtitle: 'Reservas de asientos activas',
    icon: 'fas fa-calendar-check', iconBg: 'bg-indigo-100', iconColor: 'text-indigo-600',
    endpoint: '/boleto/listadoReservas',
    actions: {
      custom: [
        {
          id: 'confirmar', icon: 'fas fa-check-circle',
          tooltip: 'Confirmar reserva (vender boleto)',
          color: 'text-emerald-600 hover:bg-emerald-50 border-emerald-200',
          showIf: (row) => row.estado_reserva == 1 || row.estado_reserva === '1',
          handler: async (row) => {
            const result = await Swal.fire({
              title: '¿Confirmar reserva?',
              text: `Se marcará el boleto #${row.id_boleto || row.numero_boleto} como VENDIDO. ¿Desea continuar?`,
              icon: 'question',
              showCancelButton: true,
              confirmButtonText: 'Sí, confirmar',
              confirmButtonColor: '#059669',
              cancelButtonText: 'Cancelar'
            });
            if (!result.isConfirmed) return;

            try {
              const res = await api.post('/boleto/confirmarReserva', { id_boleto: row.id_boleto });
              if (res.data?.success) {
                Swal.fire('✔ Confirmada', 'La reserva se ha convertido en venta exitosamente', 'success');
                window.dispatchEvent(new CustomEvent('refresh-list'));
              } else {
                Swal.fire('Error', res.data?.message || 'No se pudo confirmar la reserva', 'error');
              }
            } catch (e) {
              Swal.fire('Error', e.response?.data?.message || 'Error de conexión', 'error');
            }
          }
        },
        {
          id: 'anular', icon: 'fas fa-ban',
          tooltip: 'Solicitar anulación de reserva',
          color: 'text-rose-600 hover:bg-rose-50 border-rose-200',
          showIf: (row) => row.estado_reserva == 1 || row.estado_reserva === '1',
          handler: async (row) => {
            const { value: motivo } = await Swal.fire({
              title: 'Solicitar anulación de reserva',
              text: `La reserva #${row.id_boleto} quedará pendiente de aprobación por un administrador.`,
              icon: 'warning',
              input: 'textarea',
              inputPlaceholder: 'Motivo de anulación...',
              inputAttributes: { required: 'required' },
              showCancelButton: true,
              confirmButtonText: 'Enviar solicitud',
              confirmButtonColor: '#d97706',
              cancelButtonText: 'Cancelar',
              inputValidator: (v) => !v && 'Debe ingresar un motivo'
            });
            if (!motivo) return;

            try {
              const res = await api.post('/boleto/anularReserva', { id_boleto: row.id_boleto, motivo_anulacion: motivo });
              if (res.data?.success) {
                Swal.fire(
                  res.data?.pendiente ? 'Solicitud enviada' : 'Anulada',
                  res.data?.message || 'Solicitud de anulación registrada. Pendiente de aprobación.',
                  'success'
                );
                window.dispatchEvent(new CustomEvent('refresh-list'));
              } else {
                Swal.fire('Error', res.data?.message || 'No se pudo solicitar la anulación', 'error');
              }
            } catch (e) {
              Swal.fire('Error', e.response?.data?.message || 'Error de conexión', 'error');
            }
          }
        }
      ]
    },
    columns: [
      { key: 'id_boleto', label: 'N° Boleto' },
      { key: 'numero_boleto', label: 'Número' },
      { key: 'fecha_creacion_reserva', label: 'F. Reserva', render: v => v ? v.split(' ')[0] : '-' },
      { key: 'nombre_reservante', label: 'Reservante' },
      { key: 'nombres_boleto', label: 'Pasajero(s)' },
      { key: 'identificacion_boleto', label: 'Identificación' },
      { key: 'nombre_rutas', label: 'Ruta' },
      {
        key: 'estado_reserva', label: 'Estado',
        render: v => {
          const activa = v == 1 || v === '1';
          return (
            <span className={`px-2 py-0.5 rounded-lg text-[9px] uppercase font-black flex items-center gap-1 w-max border ${activa ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-rose-50 text-rose-600 border-rose-100'}`}>
              <span className={`w-1 h-1 rounded-full ${activa ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`}></span>
              {activa ? 'Activa' : 'Vencida'}
            </span>
          );
        }
      },
    ],
    filters: [
      { key: 'numero_boleto', label: 'N° Boleto', type: 'text' },
      { key: 'reservante', label: 'Reservante/Identificación', type: 'text' },
      { key: 'fecha', label: 'Fecha', type: 'date' },
    ],
    customParams: (page, pageSize, filters) => ({
      numero_boleto: filters.numero_boleto || '',
      reservante: filters.reservante || '',
      fecha: filters.fecha || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  clientes: {
    title: 'Clientes', subtitle: 'Gestión de clientes del sistema',
    icon: 'fas fa-user-tie', iconBg: 'bg-sky-100', iconColor: 'text-sky-600',
    endpoint: '/cliente/clienteListado',
    idField: 'id_cliente',
    deleteEndpoint: '/cliente/eliminarCliente',
    actions: { create: true, edit: true, delete: true },
    formComponent: ClienteForm,
    columns: [
      {
        key: 'tipo_identificacion_cliente', label: 'Tipo ID', render: v => {
          if (v === 'C') return 'Cédula';
          if (v === 'R') return 'RUC';
          if (v === 'P') return 'Pasaporte';
          return v || '-';
        }
      },
      { key: 'identificacion_cliente', label: 'Identificación' },
      { key: 'nombre_cliente', label: 'Cliente' },
      { key: 'email_cliente', label: 'Correo', render: v => v || '-' },
      { key: 'direccion_cliente', label: 'Dirección', render: v => v || '-' },
      { key: 'telefono_cliente', label: 'Teléfono', render: v => v || '-' },
      { key: 'estado_cliente', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'nombre_busqueda', label: 'Nombre', type: 'text' },
      {
        key: 'estado_busqueda', label: 'Estado', type: 'select', options: [
          { value: '1', label: 'Activo' },
          { value: '0', label: 'Inactivo' },
        ]
      },
    ]
  },

  buseros: {
    isSpecialPage: true,
    title: 'Socios', subtitle: 'Reporte de ventas y retenido por busero',
    icon: 'fas fa-id-card', iconBg: 'bg-indigo-100', iconColor: 'text-indigo-600',
  },

  recaudado: {
    title: 'Facturas / Recaudado', subtitle: 'Listado de facturas emitidas',
    icon: 'fas fa-file-invoice-dollar', iconBg: 'bg-green-100', iconColor: 'text-green-600',
    endpoint: '/factura/facturalistado',
    columns: [
      { key: 'fac_numero', label: 'N° Factura' },
      { key: 'fac_fecha', label: 'Fecha' },
      { key: 'cli_nombre', label: 'Cliente' },
      { key: 'fac_total', label: 'Total', render: v => `$${parseFloat(v || 0).toFixed(2)}` },
    ],
    filters: [
      { key: 'nombrecliente', label: 'Cliente', type: 'text' },
    ]
  },

  aprobaciones: {
    title: 'Aprobaciones', subtitle: 'Control de movimientos y solicitudes de caja',
    icon: 'fas fa-check-circle', iconBg: 'bg-green-100', iconColor: 'text-green-600',
    endpoint: '/caja/listadodetallecajaAprobacion',
    idField: 'id_caja_detalle',
    summaryCards: (rows, meta) => {
      const normalizar = (v) => String(v || '').trim().toUpperCase();
      const lista = Array.isArray(rows) ? rows : [];
      const esPendiente = (r) => normalizar(r.estado_caja_detalle) === 'PENDIENTE';
      const esAprobado = (r) => ['EMITIDA', 'ANULADA'].includes(normalizar(r.estado_caja_detalle));
      const esNoAprobado = (r) => normalizar(r.estado_caja_detalle) === 'CANCELADO';
      const sumar = (filas) => filas.reduce((s, r) => s + (parseFloat(r.monto_caja_detalle) || 0), 0);
      const resumen = meta || {
        pendientes: lista.filter(esPendiente).length,
        aprobados: lista.filter(esAprobado).length,
        no_aprobados: lista.filter(esNoAprobado).length,
        monto_pendiente: sumar(lista.filter(esPendiente)),
        monto_aprobado: sumar(lista.filter(esAprobado)),
        monto_no_aprobado: sumar(lista.filter(esNoAprobado)),
      };
      const dinero = (v) => `$${Number(v || 0).toFixed(2)}`;
      return [
        { label: 'Pendientes', value: String(Number(resumen.pendientes || 0)), icon: 'fas fa-hourglass-half', iconBg: 'bg-amber-100', iconColor: 'text-amber-600', valueColor: 'text-amber-700', border: 'border-amber-200', hint: `${dinero(resumen.monto_pendiente)} por aprobar` },
        { label: 'Aprobados', value: String(Number(resumen.aprobados || 0)), icon: 'fas fa-check-circle', iconBg: 'bg-emerald-100', iconColor: 'text-emerald-600', valueColor: 'text-emerald-700', border: 'border-emerald-200', hint: `${dinero(resumen.monto_aprobado)} aprobados` },
        { label: 'No aprobados', value: String(Number(resumen.no_aprobados || 0)), icon: 'fas fa-times-circle', iconBg: 'bg-rose-100', iconColor: 'text-rose-600', valueColor: 'text-rose-700', border: 'border-rose-200', hint: `${dinero(resumen.monto_no_aprobado)} rechazados` },
      ];
    },
    columns: [
      { key: 'numero_detalle_caja', label: '#' },
      {
        key: 'tipo_caja_detalle', label: 'Tipo',
        render: v => {
          const tipo = String(v || '').toUpperCase();
          return (
            <span className={`font-black ${tipo === 'INGRESO' ? 'text-emerald-600' : 'text-rose-600'}`}>
              {tipo || '-'}
            </span>
          );
        }
      },
      {
        key: '__tipo_solicitud', label: 'Solicitud',
        render: (_, row) => row.motivo_anulacion_detalle_caja
          ? <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-rose-50 text-rose-700 border border-rose-100">ANULACIÓN</span>
          : <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-50 text-emerald-700 border border-emerald-100">ALTA</span>
      },
      {
        key: 'estado_caja_detalle', label: 'Estado',
        render: v => {
          const estado = String(v || '').trim().toUpperCase();
          const estilos = {
            PENDIENTE: 'bg-amber-50 text-amber-700 border-amber-200',
            EMITIDA: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            ANULADA: 'bg-teal-50 text-teal-700 border-teal-200',
            CANCELADO: 'bg-rose-50 text-rose-700 border-rose-200',
          };
          const etiquetas = {
            PENDIENTE: 'Pendiente',
            EMITIDA: 'Aprobado',
            ANULADA: 'Anulada',
            CANCELADO: 'No aprobado',
          };
          const titulos = {
            PENDIENTE: 'Pendiente de aprobación',
            EMITIDA: 'Movimiento aprobado',
            ANULADA: 'Solicitud de anulación aprobada: el movimiento quedó anulado',
            CANCELADO: 'Solicitud rechazada: no aprobada',
          };
          return (
            <span
              title={titulos[estado] || estado}
              className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${estilos[estado] || 'bg-slate-50 text-slate-600 border-slate-200'}`}
            >
              {etiquetas[estado] || estado || '-'}
            </span>
          );
        }
      },
      { key: 'usuario', label: 'Usuario' },
      { key: 'nombre_sucursal', label: 'Sucursal' },
      { key: 'fecha_caja_detalle', label: 'Fecha' },
      { key: 'nombre_socio_caja_detalle', label: 'Socio' },
      { key: 'numero_documento_caja_detalle', label: '# Documento' },
      { key: 'observacion_caja_detalle', label: 'Observación', render: v => v || '-' },
      { key: 'motivo_anulacion_detalle_caja', label: 'Motivo anulación', render: v => v || '-' },
      {
        key: 'motivo_cancelacion_detalle_caja', label: 'Motivo rechazo',
        render: (v, row) => v
          ? (
            <span title={row.usuario_cancelacion ? `Rechazado por: ${row.usuario_cancelacion}` : undefined}>
              {v}
              {row.usuario_cancelacion
                ? <span className="block text-[8px] font-bold text-slate-400 normal-case">Por: {String(row.usuario_cancelacion).trim()}</span>
                : null}
            </span>
          )
          : '-'
      },
      { key: 'monto_caja_detalle', label: 'Monto', render: v => `$${parseFloat(v || 0).toFixed(2)}` },
    ],
    filters: [
      {
        key: 'estado', label: 'Estado', type: 'select', defaultValue: 'PENDIENTE', autoApply: true,
        options: [
          { value: 'PENDIENTE', label: 'Pendientes' },
          { value: 'APROBADO', label: 'Aprobados' },
          { value: 'NO_APROBADO', label: 'No aprobados' },
        ],
      },
      { key: 'usuario', label: 'Usuario', type: 'text', placeholder: 'Usuario (nombre o ID)...' },
      { key: 'fecha', label: 'Fecha', type: 'date' },
    ],
    actions: {
      bulkActions: [
        {
          id: 'pdf-a4',
          icon: 'fas fa-file-pdf',
          label: 'Reporte A4',
          color: 'bg-rose-600 hover:bg-rose-700 text-white',
          handler: (ctx) => {
            const filtros = ctx?.filters || {};
            const impresor = obtenerNombreImpresion();
            const params = new URLSearchParams();
            params.set('estado', filtros.estado || 'TODOS');
            if (filtros.usuario) params.set('usuario', filtros.usuario);
            if (filtros.fecha) params.set('fecha', filtros.fecha);
            if (impresor) params.set('usuario_impresion', impresor);
            const url = buildPdfUrl(`/php/pdfAprobacionesA4.php?${params.toString()}`);
            if (ctx?.openPdfPreview) ctx.openPdfPreview(url, 'Reporte de Aprobaciones (A4)');
          },
        },
      ],
      custom: [
        {
          id: 'imprimir', icon: 'fas fa-print',
          tooltip: 'Imprimir solicitud (POS / A4)',
          color: 'text-slate-600 hover:bg-slate-50',
          handler: async (row, ctx) => {
            const numero = row.numero_detalle_caja ?? row.id_caja_detalle;
            const eleccion = await Swal.fire({
              title: `Imprimir solicitud #${numero}`,
              html: '<span class="text-slate-500">Seleccione el formato del PDF</span>',
              icon: 'question',
              showDenyButton: true,
              showCancelButton: true,
              confirmButtonText: '<i class="fas fa-receipt"></i> POS (80mm)',
              denyButtonText: '<i class="fas fa-file-pdf"></i> A4',
              cancelButtonText: 'Cancelar',
              confirmButtonColor: '#0f172a',
              denyButtonColor: '#1d4ed8',
              cancelButtonColor: '#64748b',
            });
            let formato = null;
            if (eleccion.isConfirmed) formato = 'pos';
            else if (eleccion.isDenied) formato = 'a4';
            if (!formato) return;

            const params = new URLSearchParams();
            params.set('id_caja_detalle', row.id_caja_detalle);
            params.set('formato', formato);
            const impresor = obtenerNombreImpresion();
            if (impresor) params.set('usuario_impresion', impresor);
            const url = buildPdfUrl(`/php/pdfAprobacionSolicitud.php?${params.toString()}`);
            const titulo = `Solicitud #${numero} · ${formato === 'pos' ? 'POS 80mm' : 'A4'}`;
            if (ctx?.openPdfPreview) ctx.openPdfPreview(url, titulo);
            else window.open(url, '_blank');
          }
        },
        {
          id: 'aprobar', icon: 'fas fa-check-circle',
          tooltip: 'Aprobar',
          color: 'text-emerald-600 hover:bg-emerald-50',
          showIf: (row) => String(row.estado_caja_detalle || '').trim().toUpperCase() === 'PENDIENTE',
          handler: async (row) => {
            const esAnulacion = !!row.motivo_anulacion_detalle_caja;
            const result = await Swal.fire({
              title: esAnulacion ? 'Confirmar Anulación' : 'Confirmar Aprobación',
              text: esAnulacion
                ? '¿Aprobar la ANULACIÓN de este movimiento? El movimiento dejará de afectar la caja.'
                : '¿Está seguro que desea APROBAR este movimiento?',
              icon: 'question',
              showCancelButton: true,
              confirmButtonText: esAnulacion ? 'Sí, anular' : 'Sí, aprobar',
              confirmButtonColor: esAnulacion ? '#e11d48' : '#059669',
              cancelButtonText: 'Cancelar'
            });
            if (result.isConfirmed) {
              try {
                const endpoint = esAnulacion ? '/caja/aprobarAnulacionDetalle' : '/caja/aprobarDetalleCaja';
                const res = await api.post(endpoint, { id_caja_detalle: row.id_caja_detalle });
                if (res.data?.success) {
                  Swal.fire('Éxito', esAnulacion ? 'Anulación aprobada' : 'Movimiento aprobado', 'success');
                  window.dispatchEvent(new CustomEvent('refresh-list'));
                } else {
                  Swal.fire('Error', res.data?.message || res.data?.mensaje || res.data?.msg || 'Error al aprobar', 'error');
                }
              } catch (e) {
                Swal.fire('Error', e.response?.data?.message || 'Ocurrió un error al procesar la solicitud', 'error');
              }
            }
          }
        },
        {
          id: 'cancelar', icon: 'fas fa-ban',
          tooltip: 'Cancelar',
          color: 'text-rose-600 hover:bg-rose-50',
          showIf: (row) => String(row.estado_caja_detalle || '').trim().toUpperCase() === 'PENDIENTE',
          handler: async (row) => {
            const esAnulacion = !!row.motivo_anulacion_detalle_caja;
            const { value: motivo } = await Swal.fire({
              title: esAnulacion ? 'Rechazar anulación' : 'Rechazar movimiento',
              input: 'textarea',
              inputPlaceholder: esAnulacion
                ? 'Ingrese el motivo del rechazo de la anulación...'
                : 'Ingrese el motivo del rechazo del movimiento...',
              inputAttributes: { required: 'required' },
              showCancelButton: true,
              confirmButtonText: 'CONFIRMAR RECHAZO',
              confirmButtonColor: '#e11d48',
              cancelButtonText: 'Cerrar',
              inputValidator: (v) => !v && 'Debe ingresar un motivo',
            });
            if (!motivo) return;
            try {
              const res = esAnulacion
                ? await api.post('/caja/cancelarAnulacion', {
                    id_egreso: row.id_caja_detalle,
                    motivoAnulacion: motivo
                  })
                : await api.post('/caja/cancelarDetalleCaja', {
                    id_caja_detalle: row.id_caja_detalle,
                    motivoAnulacion: motivo
                  });
              if (res.data?.success) {
                Swal.fire('Éxito', esAnulacion ? 'Anulación rechazada' : 'Movimiento rechazado', 'success');
                window.dispatchEvent(new CustomEvent('refresh-list'));
              } else {
                Swal.fire('Error', res.data?.message || res.data?.mensaje || res.data?.msg || 'Error al procesar', 'error');
              }
            } catch (e) {
              Swal.fire('Error', e.response?.data?.message || 'Ocurrió un error al procesar la solicitud', 'error');
            }
          }
        }
      ]
    },
    customParams: (page, pageSize, filters) => ({
      estado: filters.estado || 'TODOS',
      usuario: filters.usuario || '',
      fecha: filters.fecha || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  'cajas-comprobantes': {
    isSpecialPage: true,
    title: 'Cajas Comprobantes', subtitle: 'Cuadre de cajas con comprobantes',
    icon: 'fas fa-cash-register', iconBg: 'bg-amber-100', iconColor: 'text-amber-600',
    endpoint: '/cajaretenciones/listadoCajaComprobantes',
    columns: [
      { key: 'numero_caja', label: '#' },
      { key: 'fecha_caja', label: 'FECHA', render: v => v ? v.split(' ')[0] : '-' },
      { key: 'nombre_sucursal', label: 'SUCURSAL' },
      { key: 'usuario', label: 'USUARIO' },
      {
        key: 'estado_caja', label: 'ESTADO',
        render: v => {
          const ap = v === 'APERTURADA' || !v;
          return (
            <span className={"px-2 py-0.5 rounded-full text-[8px] font-black uppercase " + (ap ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700')}>
              {ap ? 'APERTURADA' : 'CERRADA'}
            </span>
          );
        }
      },
      { key: 'apertura_total_caja', label: '($)APERTURA', render: v => `$${parseFloat(v || 0).toFixed(2)}` },
      { key: 'cierre_total_caja', label: '($)CIERRE', render: v => v ? `$${parseFloat(v).toFixed(2)}` : '-' },
      { key: 'numero_comprobante_cierre', label: 'COMPROBANTE', render: v => v || '-' },
      { key: 'banco_cierre', label: 'BANCO', render: v => v || '-' },
      { key: 'horas_desde_cierre', label: 'HRS CIERRE', render: v => v || '-' },
    ],
    idField: 'id_caja_retenciones',
    filters: [
      { key: 'desde', label: 'Desde', type: 'date' },
      { key: 'hasta', label: 'Hasta', type: 'date' },
      {
        key: 'estado', label: 'Estado', type: 'select',
        options: [
          { value: '', label: 'TODOS' },
          { value: 'APERTURADA', label: 'APERTURADA' },
          { value: 'CERRADA', label: 'CERRADA' },
        ],
        defaultValue: ''
      },
    ],
    customParams: (page, pageSize, filters) => ({
      desde: filters.desde || '',
      hasta: filters.hasta || '',
      estado: filters.estado || '',
      page: page + 1,
      limit: pageSize,
    }),
    actions: {
      custom: [
        {
          id: 'ver-imagen', icon: 'fas fa-image',
          tooltip: 'Ver Imagen Comprobante',
          color: 'text-blue-600 hover:bg-blue-50',
          handler: (row) => {
            const ruta = row.ruta_imagen_comprobante_cierre;
            if (!ruta) {
              toast.error('No hay imagen disponible');
              return;
            }
            const baseUrl = import.meta.env.VITE_URL_BASE || window.location.origin;
            window.open(baseUrl + '/' + ruta, '_blank');
          }
        },
      ],
    },
  },

  comprobantes: {
    title: 'Comprobantes', subtitle: 'Comprobantes de retención y pago',
    icon: 'fas fa-receipt', iconBg: 'bg-slate-100', iconColor: 'text-slate-600',
    endpoint: '/comprobantecobro/comprobantescobrolistado',
    columns: [
      { key: 'numero_comprobante_cobro', label: 'NÚMERO' },
      { key: 'fecha_emision_comprobante_cobro', label: 'F.EMISIÓN', render: v => v ? v.split(' ')[0] : '-' },
      {
        key: 'documento', label: 'DOCUMENTO',
        render: (_, r) => {
          const peSuc = r.punto_emision_sucursal || '';
          const peFac = r.punto_emision_factura || '';
          const numFac = r.numero_factura || '';
          if (!peSuc && !peFac && !numFac) return <span className="text-slate-300">—</span>;
          const facturaStr = [peSuc, peFac, numFac].filter(Boolean).join('-');
          return (
            <span className="text-[10px] font-bold">
              <span className="text-slate-400">Factura:</span> {facturaStr}
            </span>
          );
        }
      },
      {
        key: 'cliente', label: 'CLIENTE',
        render: (_, r) => {
          const ruc = r.identificacion_cliente || '';
          const nombre = r.nombre_cliente || '';
          if (!ruc && !nombre) return <span className="text-slate-300">—</span>;
          return (
            <div className="text-[9px] leading-tight">
              <div className="text-slate-400"><b>RUC:</b> {ruc}</div>
              <div><b>Cliente:</b> {nombre}</div>
            </div>
          );
        }
      },
      { key: 'nombre_forma_pago', label: 'F.PAGO', render: v => v || <span className="text-slate-300">—</span> },
      { key: 'concepto_detalle_comprobante_cobro', label: 'DETALLE', render: v => v || <span className="text-slate-300">—</span> },
      { key: 'monto_comprobante_cobro', label: 'MONTO', render: v => `$${parseFloat(v || 0).toFixed(2)}` },
      {
        key: 'estado_comprobante_cobro', label: 'ESTADO',
        render: v => {
          if (!v) return <span className="text-slate-300">—</span>;
          const isPendiente = v === 'PENDIENTE';
          const isAnulada = v === 'ANULADA';
          const isCobrada = v === 'COBRADA';
          let color = 'bg-slate-100 text-slate-600 border-slate-200';
          if (isPendiente) color = 'bg-amber-50 text-amber-700 border-amber-200';
          if (isAnulada) color = 'bg-rose-50 text-rose-700 border-rose-200';
          if (isCobrada) color = 'bg-emerald-50 text-emerald-700 border-emerald-200';
          return <span className={"px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-wider border " + color}>{v}</span>;
        }
      },
    ],
    filters: [
      { key: 'cedula_busqueda', label: 'RUC', type: 'text' },
      { key: 'cliente_busqueda', label: 'Cliente', type: 'text' },
      { key: 'monto_busqueda', label: 'Monto', type: 'text' },
      {
        key: 'comboMes', label: 'Mes', type: 'select',
        options: [
          { value: '', label: 'Todos' },
          { value: '01', label: 'Enero' }, { value: '02', label: 'Febrero' },
          { value: '03', label: 'Marzo' }, { value: '04', label: 'Abril' },
          { value: '05', label: 'Mayo' }, { value: '06', label: 'Junio' },
          { value: '07', label: 'Julio' }, { value: '08', label: 'Agosto' },
          { value: '09', label: 'Septiembre' }, { value: '10', label: 'Octubre' },
          { value: '11', label: 'Noviembre' }, { value: '12', label: 'Diciembre' },
        ]
      },
      {
        key: 'comboAnio', label: 'Año', type: 'select',
        options: [
          { value: '', label: 'Todos' },
          { value: '2019', label: '2019' }, { value: '2020', label: '2020' },
          { value: '2021', label: '2021' }, { value: '2022', label: '2022' },
          { value: '2023', label: '2023' }, { value: '2024', label: '2024' },
          { value: '2025', label: '2025' }, { value: '2026', label: '2026' },
        ]
      },
      { key: 'fechaini', label: 'Desde', type: 'date' },
      { key: 'fechalast', label: 'Hasta', type: 'date' },
      { key: 'numero_factura', label: 'Factura', type: 'text' },
      {
        key: 'formapago', label: 'F.Pago', type: 'select',
        options: [
          { value: '', label: 'Todas' },
          { value: '1', label: 'Efectivo' },
          { value: '2', label: 'Transferencia' },
          { value: '3', label: 'Cheque' },
          { value: '4', label: 'Tarjeta' },
        ]
      },
    ],
    actions: {
      custom: [
        {
          id: 'anular', icon: 'fas fa-ban',
          tooltip: 'Anular Comprobante',
          color: 'text-rose-600 hover:bg-rose-50',
          handler: async (row, ctx) => {
            if (row.estado_comprobante_cobro === 'ANULADA') {
              toast('Comprobante ya anulado', { icon: 'ℹ️' });
              return;
            }
            if (row.estado_comprobante_cobro === 'PENDIENTE') {
              const user = comprobantesService.getCurrentUser();
              const userRole = parseInt(user?.rol_usuario || '0');
              if (userRole === 4) {
                toast('Este comprobante está pendiente de anular', { icon: 'ℹ️' });
                return;
              }
            }
            if (ctx && ctx.openCustomModal) {
              const { MotivoModal } = await import('../components/common/MotivoModal');
              ctx.openCustomModal(
                MotivoModal,
                {
                  title: 'Motivo de Anulación de Comprobante',
                  onConfirm: async (motivo) => {
                    try {
                      const res = await comprobantesService.anularIndividual(row, motivo);
                      if (res.success || res === true) {
                        toast.success('Comprobante anulado correctamente');
                        ctx.closeCustomModal();
                        if (ctx.refreshList) ctx.refreshList();
                      } else {
                        toast.error(res.message || res.msg || 'No se pudo anular el comprobante');
                      }
                    } catch (err) {
                      toast.error('Error al anular el comprobante');
                    }
                  }
                },
                'Anular Comprobante'
              );
            }
          }
        },
        {
          id: 'ver', icon: 'fas fa-eye',
          tooltip: 'Ver Comprobante',
          color: 'text-blue-600 hover:bg-blue-50',
          handler: (row) => {
            const imagen = row.archivo_comprobante_cobro;
            if (!imagen) {
              toast.error('No hay imagen disponible para este comprobante');
              return;
            }
            const src = 'data:image/png;base64,' + imagen;
            const w = window.open('');
            w.document.write(`<img src="${src}" style="max-width:100%;" />`);
          }
        },
        {
          id: 'pdf', icon: 'fas fa-file-pdf',
          tooltip: 'PDF',
          color: 'text-red-600 hover:bg-red-50',
          handler: async (row) => {
            try {
              toast.loading('Generando PDF...', { id: 'pdf-toast' });
              const pdfUrl = await comprobantesService.generarPdf(row.id_comprobante_cobro);
              toast.dismiss('pdf-toast');
              window.open(pdfUrl, '_blank');
            } catch (err) {
              toast.dismiss('pdf-toast');
              toast.error(err.message || 'Error al generar el PDF');
            }
          },
        },
      ],
      bulkActions: [
        {
          id: 'anular-pendientes',
          icon: 'fas fa-redo',
          label: 'Anular Pendientes',
          color: 'bg-rose-100 text-rose-700 hover:bg-rose-200',
          handler: async (row, ctx) => {
            if (ctx && ctx.openCustomModal) {
              const { MotivoModal } = await import('../components/common/MotivoModal');
              ctx.openCustomModal(
                MotivoModal,
                {
                  title: 'Anular Todos los Pendientes',
                  onConfirm: async (motivo) => {
                    try {
                      const res = await comprobantesService.anularPendientes(motivo);
                      if (res.success || res === true) {
                        toast.success('Comprobantes pendientes anulados correctamente');
                        ctx.closeCustomModal();
                        if (ctx.refreshList) ctx.refreshList();
                      } else {
                        toast.error(res.message || res.msg || 'No se pudieron anular los comprobantes');
                      }
                    } catch (err) {
                      toast.error('Error al anular los comprobantes');
                    }
                  }
                },
                'Anular Pendientes'
              );
            }
          }
        },
      ],
    },
    customParams: (page, pageSize, filters) => ({
      ruc: filters.cedula_busqueda || '',
      nombre: filters.cliente_busqueda || '',
      monto: filters.monto_busqueda || '',
      formapago: filters.formapago || '',
      fechaini: filters.fechaini || '',
      fechalast: filters.fechalast || '',
      mes: filters.comboMes || '',
      anio: filters.comboAnio || '',
      factura: filters.numero_factura || '',
      page: page + 1,
      limit: pageSize,
    }),
  },



  "guias-companias": {
    title: 'Guías Compañías', subtitle: 'Encomiendas de otras compañías',
    icon: 'fas fa-truck-moving', iconBg: 'bg-blue-100', iconColor: 'text-blue-600',
    endpoint: '/guias_companias/listar',
    idField: 'id',
    actions: {
      create: true,
      edit: false,
      delete: false,
      custom: [
        {
          id: 'pdf',
          icon: 'fas fa-file-pdf',
          tooltip: 'Imprimir PDF',
          color: 'text-red-500 hover:border-red-200 hover:bg-red-50',
          modal: (row) => {
            const baseUrl = import.meta.env.VITE_URL_BASE || window.location.origin;
            const esLlegaSucursal = Number(row.es_guia_llega_sucursal) === 1;
            const esGuiaUsuario = Number(row.es_guia_usuario) === 1;
            const estado = String(row.estado_guia_companias);

            if (!esGuiaUsuario && !esLlegaSucursal) {
              toast.error('No se puede determinar el tipo de PDF para esta guía.');
              return '';
            }
            if (estado === '2') {
              toast('La guía está ANULADA y no se puede imprimir.', { icon: '⚠️' });
              return '';
            }
            // DESPACHADA → comprobante de entrega (con firmas)
            if (estado === '1') {
              return baseUrl + buildPdfUrl(`/php/pdfGuiaEntregasCompania.php?id_guia=${row.id}`);
            }
            // RECEPTADA → comprobante de recepción
            return baseUrl + buildPdfUrl(`/php/pdfGuiaRecibesCompania.php?id_guia=${row.id}`);
          }
        },
        {
          id: 'entregar',
          icon: 'fas fa-truck',
          tooltip: 'Entregar Guía',
          color: 'text-blue-500 hover:border-blue-200 hover:bg-blue-50',
          showIf: (row) => String(row.es_guia_llega_sucursal) === '1',
          handler: async (row, ctx) => {
            if (String(row.estado_guia_companias) === '1') {
              toast('Esta guía ya fue entregada.', { icon: '⚠️' });
              return;
            }
            try {
              const res = await api.post('/guias_companias/entregar', { id_guia: row.id });
              if (res.data?.success) {
                toast.success('Guía entregada correctamente');
                if (ctx && ctx.refreshList) ctx.refreshList();
              } else {
                toast.error(res.data?.msg || 'Error al entregar la guía');
              }
            } catch (error) {
              toast.error('No se pudo entregar la guía');
            }
          }
        },
        {
          id: 'anular',
          icon: 'fas fa-ban',
          tooltip: 'Anular Guía',
          color: 'text-orange-500 hover:border-orange-200 hover:bg-orange-50',
          showIf: (row) => String(row.es_guia_usuario) === '1' && String(row.es_guia_llega_sucursal) !== '1' && String(row.estado_guia_companias) !== '2',
          handler: async (row, ctx) => {
            try {
              const res = await api.post('/guias_companias/anular', { id_guia: row.id });
              if (res.data?.success) {
                toast.success('Guía anulada correctamente');
                if (ctx && ctx.refreshList) ctx.refreshList();
              } else {
                toast.error(res.data?.msg || 'No se pudo anular la guía');
              }
            } catch (error) {
              toast.error('No se pudo anular la guía');
            }
          }
        }
      ]
    },
    formComponent: NuevaGuiaCompaniaForm,
    columns: [
      { key: 'numero_guia', label: 'N° Guía' },
      { key: 'nombre_compania_asociada', label: 'Compañía' },
      {
        key: 'valor_comision', label: 'Comisión', render: (v, r) => (
          <div className="bg-green-50 text-green-800 p-1 rounded font-bold text-xs">
            <div>%: {r.porcentaje_comision}</div>
            <div className="text-sm">Valor: ${v}</div>
            <div>Neto: ${r.valor_neto}</div>
          </div>
        )
      },
      {
        key: 'fecha_procesamiento', label: 'Fechas', render: (v, r) => (
          <div className="text-xs">
            <div><b>Proc:</b> {v}</div>
            <div><b>Entr:</b> {r.fecha_entregada || ''}</div>
          </div>
        )
      },
      { key: 'nombre_sucursal', label: 'Sucursal' },
      {
        key: 'nombre_cliente', label: 'Remitente', render: (v, r) => (
          <div className="text-xs">
            <div><b>RUC:</b> {r.identificacion_cliente || ''}</div>
            <div><b>Razón:</b> {v || ''}</div>
          </div>
        )
      },
      {
        key: 'estado_guia_companias', label: 'Estado', render: v => {
          if (String(v) === '0') return <span className="bg-green-100 text-green-800 px-2 py-1 rounded text-xs font-bold">RECEPTADA</span>;
          if (String(v) === '1') return <span className="bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-xs font-bold">DESPACHADA</span>;
          if (String(v) === '2') return <span className="bg-red-100 text-red-800 px-2 py-1 rounded text-xs font-bold">ANULADA</span>;
          return v;
        }
      },
    ],
    filters: [
      { key: 'numero_guia', label: 'N° Guía', type: 'text' },
      { key: 'fecha_desde', label: 'Desde', type: 'date' },
      { key: 'fecha_hasta', label: 'Hasta', type: 'date' },
      {
        key: 'estado', label: 'Estado', type: 'select', options: [
          { value: '', label: 'TODOS' },
          { value: '0', label: 'RECEPTADA' },
          { value: '1', label: 'DESPACHADA' },
          { value: '2', label: 'ANULADA' },
        ]
      },
    ],
    customParams: (page, pageSize, filters) => ({
      nombre: filters.numero_guia || '',
      fecha_desde: filters.fecha_desde || '',
      fecha_hasta: filters.fecha_hasta || '',
      estado: filters.estado || '',
      page: page + 1,
      limit: pageSize,
    }),
  },

  entregas: {
    title: 'Entrega de Guías', subtitle: 'Guías entregadas al destinatario',
    icon: 'fas fa-hand-holding-usd', iconBg: 'bg-green-100', iconColor: 'text-green-600',
    endpoint: '/guia/guialistadoEntregadas',
    columns: [
      { key: 'gui_numero', label: 'N° Guía' },
      { key: 'ent_fecha', label: 'Fecha Entrega' },
    ],
    filters: [
      { key: 'gui_numero', label: 'N° Guía', type: 'text' },
    ]
  },

  "tipo-cobros": {
    title: 'Tipo de Cobros', subtitle: 'Categorías de cobros disponibles',
    icon: 'fas fa-tags', iconBg: 'bg-blue-100', iconColor: 'text-blue-600',
    endpoint: '/tipo_cobros/tipoCobros',
    idField: 'id_tipo_cobros',
    deleteEndpoint: '/tipo_cobros/tipoCobrosEliminar',
    actions: { create: true, edit: true, delete: true },
    formComponent: TipoCobroForm,
    columns: [
      { key: 'nombre_tipo_cobros', label: 'Nombre' },
      { key: 'valor_tipo_cobros', label: 'Valor', render: v => `$ ${parseFloat(v || 0).toFixed(2)}` },
      {
        key: 'prioridad_cobros_tipo', label: 'Orden de Cobro', render: v => {
          const num = parseInt(v) || 3;
          if (num === 1) return <span className="inline-flex items-center gap-1 bg-red-100 text-red-700 px-2 py-0.5 rounded text-[10px] font-black border border-red-200"><i className="fas fa-arrow-up text-[8px]"></i> 1° (Máxima)</span>;
          if (num === 2) return <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-800 px-2 py-0.5 rounded text-[10px] font-black border border-amber-200">2° (Alta)</span>;
          if (num === 3) return <span className="inline-flex items-center gap-1 bg-blue-100 text-blue-800 px-2 py-0.5 rounded text-[10px] font-bold border border-blue-200">3° (Media)</span>;
          if (num <= 5) return <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[10px] font-semibold border border-slate-200">{num}° (Baja)</span>;
          return <span className="inline-flex items-center gap-1 bg-slate-50 text-slate-500 px-2 py-0.5 rounded text-[10px] font-medium">{num}°</span>;
        }
      },
      {
        key: 'tipo_cobros_automaticos', label: 'Automático', render: v => v == 1
          ? <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-[9px] font-bold">Sí</span>
          : <span className="text-slate-400">No</span>
      },
      {
        key: 'cobrar_una_vez_dia', label: '1 vez por viaje (oficina)', render: v => v == 1
          ? <span className="bg-violet-100 text-violet-700 px-2 py-0.5 rounded text-[9px] font-bold">Sí</span>
          : <span className="text-slate-400">No</span>
      },
      {
        key: 'cobro_total_despacho', label: 'Cobro en Despacho', render: v => v == 1
          ? <span className="bg-rose-100 text-rose-700 px-2 py-0.5 rounded text-[9px] font-bold">100% Boletos</span>
          : <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded text-[9px] font-medium">Tope % Agencia</span>
      },
      {
        key: 'sucursales_nombres', label: 'Oficinas / Sucursales', render: (v, r) => <SucursalesBadgeCell value={v} row={r} />
      },
      { key: 'estado_tipo_cobros', label: 'Estado', renderType: 'status' },
    ],
    filters: [{ key: 'nombre_tipo_cobros', label: 'Nombre', type: 'text' }]
  },

  anulaciones: {
    isSpecialPage: true,
    title: 'Anulaciones', subtitle: 'Anulación de facturas, guías, comprobantes, egresos/ingresos y boletos',
    icon: 'fas fa-ban', iconBg: 'bg-red-100', iconColor: 'text-red-600',
  },

  viajes: {
    title: 'Listado de Viajes', subtitle: 'Viajes programados y realizados',
    icon: 'fas fa-road', iconBg: 'bg-violet-100', iconColor: 'text-violet-600',
    endpoint: '/viajes/ListadoViajes',
    columns: [
      { key: 'id_viaje', label: 'ID' },
      { key: 'rut_nombre', label: 'Ruta', render: (v, r) => v || r.nombre_ruta || '-' },
      { key: 'placa_buses', label: 'Placa', render: (v, r) => v || r.bus_placa || '-' },
      { key: 'disco_buses', label: 'Disco', render: (v, r) => v || r.bus_disco || '-' },
      { key: 'fecha_salida_viaje', label: 'Fecha Salida', render: v => v ? v.split(' ')[0] : '-' },
      { key: 'hora_salida_viaje', label: 'Hora', render: (v, r) => v || r.hora_salida || '-' },
      { key: 'estado_viaje', label: 'Estado', renderType: 'status' },
    ],
    filters: [
      { key: 'fecha_busqueda', label: 'Fecha', type: 'date' },
      {
        key: 'estado_busqueda', label: 'Estado', type: 'select', options: [
          { value: '1', label: 'Activo' },
          { value: '0', label: 'Inactivo' },
        ]
      },
    ]
  }

};

// Fin de la configuración

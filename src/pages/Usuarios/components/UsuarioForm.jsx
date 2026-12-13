import React, { useState, useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';
import ToggleSwitch from '../../../components/common/ToggleSwitch';
import { useAuth } from '../../../hooks/useAuth';
import { ALL_PERMISSIONS, normalizarPermisos } from '../../../config/permisos';

const ROLES_ADMIN = [1, 5];
const esRolAdmin = (valor) => ROLES_ADMIN.includes(Number(valor || 0));

const UsuarioForm = ({ initialData, onSubmit, onCancel }) => {
  const isEditing = !!initialData;
  const navigate = useNavigate();
  const { user, hasPermission, hasRole } = useAuth();
  const sesionEsAdmin = hasRole('admin') || hasRole('administrador') ||
    [user?.rol_usuario, user?.rol, user?.id_fkrol_usuario, user?.id_rol].some(esRolAdmin);
  const { register, handleSubmit, watch, setValue, reset, formState: { errors } } = useForm({
    defaultValues: isEditing ? {
      ...initialData,
      estado_usuario: initialData.estado_usuario ?? initialData.estado ?? 1
    } : {
      rol_usuario: '',
      id_fkrol_usuario: '',
      nombre_usuario: '',
      apellido_usuario: '',
      username_usuario: '',
      telefono_usuario: '',
      punto_emision_usuario: '',
      punto_emision_boleteria: '',
      correo_usuario: '',
      clave_usuario: '',
      id_fksucursal_usuario: '',
      id_fkprovincia_usuario: '',
      id_fkciudad_usuario: '',

      estado_usuario: 1,
      per_personal_usuario: 0,
      genera_tasa: false
    }
  });

  const [loading, setLoading] = useState(false);
  const [permisosRol, setPermisosRol] = useState({ id: null, data: null, error: false });
  const [combos, setCombos] = useState({
    roles: [],
    sucursales: [],
    provincias: [],
    ciudades: [],
  });

  // Watch for cascading combo values
  const selectedProvincia = watch('id_fkprovincia_usuario');
  const selectedSucursal = watch('id_fksucursal_usuario');
  const selectedRolWeb = watch('id_fkrol_usuario');

  // El permiso de tasa solo se ofrece en agencias con torniquete (genera_tasa = 1)
  const sucursalGeneraTasa = combos.sucursales.some(
    (s) => String(s.suc_codigo_sucursal) === String(selectedSucursal || '') && Number(s.genera_tasa) === 1
  );

  useEffect(() => {
    // Load initial standalone combos
    const loadCombos = async () => {
      try {
        const [rolesRes, sucursalesRes, provRes] = await Promise.all([
          api.get('/roles/rolesSeleccionCombo'),
          api.get('/sucursal/sucursalselect'),
          api.get('/locacion/seleccionarProvincia') // As per Provincia.js legacy store
        ]);
        
        setCombos(prev => ({
          ...prev,
          roles: rolesRes.data.data || [],
          sucursales: sucursalesRes.data.data || [],
          provincias: provRes.data.data || []
        }));
      } catch (err) {
        console.error('Error cargando combos:', err);
      }
    };
    loadCombos();
  }, []);

  useEffect(() => {
    if (!selectedRolWeb) return undefined;
    let activo = true;

    api.post('/roles/selectRolesAcciones', { id_rol: selectedRolWeb })
      .then((res) => {
        if (!activo) return;
        const raw = res.data?.data?.[0]?.descripcion_rol;
        setPermisosRol({ id: String(selectedRolWeb), data: normalizarPermisos(raw), error: false });
      })
      .catch(() => {
        if (activo) setPermisosRol({ id: String(selectedRolWeb), data: null, error: true });
      });

    return () => { activo = false; };
  }, [selectedRolWeb]);

  const resumenRol = useMemo(() => {
    if (!permisosRol.data) return null;

    let total = 0;
    const modulos = [];
    Object.entries(ALL_PERMISSIONS).forEach(([clave, config]) => {
      const activos = Object.keys(config.permisos).filter(permiso => permisosRol.data[clave]?.[permiso] === true);
      total += activos.length;
      if (activos.length > 0) modulos.push({ clave, label: config.label, count: activos.length });
    });

    return {
      modulos,
      total,
      boleteriaEnLinea: permisosRol.data.boletos?.boleteria_en_linea === true,
    };
  }, [permisosRol.data]);

  const rolCargado = String(selectedRolWeb || '') === permisosRol.id;

  useEffect(() => {
    if (initialData) {
      // Usar reset() en lugar de múltiples setValue para sincronizar TODO el formulario
      // reset() es más robusto porque React Hook Form lo maneja como una actualización completa
      reset({
        rol_usuario: String(initialData.rol_usuario || initialData.rol || ''),
        id_fkrol_usuario: String(initialData.id_fkrol_usuario || ''),
        nombre_usuario: initialData.nombre_usuario || '',
        apellido_usuario: initialData.apellido_usuario || '',
        username_usuario: initialData.username_usuario || '',
        telefono_usuario: initialData.telefono_usuario || '',
        correo_usuario: initialData.correo_usuario || '',
        punto_emision_usuario: String(initialData.punto_emision_usuario || ''),
        punto_emision_boleteria: String(initialData.punto_emision_boleteria || ''),
        id_fksucursal_usuario: String(initialData.id_fksucursal_usuario ?? ''),
        id_fkprovincia_usuario: String(initialData.id_fkprovincia_usuario ?? ''),
        estado_usuario: initialData.estado_usuario ?? initialData.estado ?? 1,
        per_personal_usuario: initialData.per_personal_usuario || 0,
        genera_tasa: initialData.genera_tasa === 1 || initialData.genera_tasa === true,
        // id_fkciudad_usuario se setea en los efectos de cascada
      });
    }
  }, [initialData, reset]);

  // Al cambiar a una agencia sin torniquete se limpia el permiso de tasa.
  // Se espera a que carguen las sucursales para no borrar el valor al editar.
  useEffect(() => {
    if (combos.sucursales.length > 0 && !sucursalGeneraTasa) {
      setValue('genera_tasa', false);
    }
  }, [sucursalGeneraTasa, combos.sucursales.length, setValue]);

  // Load Ciudades based on Provincia
  useEffect(() => {
    if (selectedProvincia) {
      api.get(`/locacion/seleccionarCiudad?id_provincia=${selectedProvincia}`).then(res => {
        const data = res.data.data || [];
        setCombos(prev => ({ ...prev, ciudades: data }));
        // Asegurar selección al editar
        if (isEditing && initialData.id_fkciudad_usuario) {
          setValue('id_fkciudad_usuario', String(initialData.id_fkciudad_usuario));
        }
      });
    }
  }, [selectedProvincia, isEditing, initialData, setValue]);

  const onFormSubmit = async (data) => {
    if (!sesionEsAdmin && (esRolAdmin(data.rol_usuario) || esRolAdmin(data.id_fkrol_usuario))) {
      toast.error('Solo un administrador puede asignar roles de administrador.');
      return;
    }
    setLoading(true);
    try {
      const payload = { 
        ...data, 
        estado_usuario: data.estado_usuario ? '1' : '0',
        id_fkdestino_usuario: data.id_fkciudad_usuario // Asignamos la ciudad como destino internamente
      };
      const res = await api.post('/usuario/insertarActualizarUsuario', {
        ...payload,
        ...(isEditing ? { id_usuario: initialData.id_usuario } : {})
      });
      if (res.data && res.data.success === false) {
        toast.error('Error: ' + (res.data.data || res.data.mensaje || 'Revise los campos requeridos'));
        return;
      }
      toast.success(isEditing ? 'Usuario actualizado correctamente' : 'Usuario creado correctamente');
      onSubmit(data);
    } catch (err) {
      console.error('Error guardando usuario:', err);
      toast.error('Error al guardar el usuario. ' + (err.response?.data?.mensaje || err.message));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        
        {/* Roles */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Rol Móvil <span className="text-red-500">*</span></label>
          <select 
            {...register('rol_usuario', { required: 'El rol móvil es requerido' })} 
            value={watch('rol_usuario') || ''}
            className="w-full border-slate-300 rounded-md shadow-sm focus:border-blue-500 focus:ring focus:ring-blue-200 p-2 border"
          >
            <option value="">Seleccionar</option>
            {sesionEsAdmin && <option value="1">Administrador</option>}
            <option value="2">Busero</option>
            <option value="4">Oficinista</option>
            {sesionEsAdmin && <option value="5">Super Administrador</option>}
          </select>
          {errors.rol_usuario && <span className="text-red-500 text-xs">{errors.rol_usuario.message}</span>}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Rol Web <span className="text-red-500">*</span></label>
          <select 
            {...register('id_fkrol_usuario', { required: 'El rol web es requerido' })} 
            value={watch('id_fkrol_usuario') || ''}
            className="w-full border-slate-300 rounded-md shadow-sm focus:border-blue-500 focus:ring focus:ring-blue-200 p-2 border"
          >
            <option value="">Seleccionar</option>
            {combos.roles
              .filter(r => sesionEsAdmin || !esRolAdmin(r.id_rol))
              .map(r => (
                <option key={r.id_rol} value={r.id_rol}>{r.nombre_rol}</option>
              ))}
          </select>
          {!sesionEsAdmin && (
            <p className="mt-1 text-[10px] text-slate-400">
              Solo puedes asignar roles operativos. Los roles administrativos los gestiona un administrador.
            </p>
          )}
          {errors.id_fkrol_usuario && <span className="text-red-500 text-xs">{errors.id_fkrol_usuario.message}</span>}

          {selectedRolWeb && (
            <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Permisos del rol
                  {resumenRol && (
                    <span className="ml-1.5 font-mono text-[10px] font-semibold normal-case tracking-normal text-slate-400">
                      {resumenRol.total} activo(s)
                    </span>
                  )}
                </span>
                {hasPermission('administracion.gestion_roles') && (
                  <button
                    type="button"
                    onClick={() => navigate(`/roles/permisos/${selectedRolWeb}`, {
                      state: { rol: combos.roles.find(r => String(r.id_rol) === String(selectedRolWeb)) }
                    })}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-800"
                  >
                    <i className="fas fa-shield-alt mr-1"></i> Editar permisos
                  </button>
                )}
              </div>

              {!rolCargado ? (
                <p className="text-[11px] text-slate-400 mt-1">
                  <i className="fas fa-spinner fa-spin mr-1"></i> Cargando permisos del rol...
                </p>
              ) : permisosRol.error ? (
                <p className="text-[11px] text-red-500 mt-1">
                  No se pudieron cargar los permisos de este rol.
                </p>
              ) : resumenRol ? (
                <>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {resumenRol.modulos.length === 0 ? (
                      <span className="text-[11px] text-slate-400">Sin permisos asignados</span>
                    ) : resumenRol.modulos.map(modulo => (
                      <span
                        key={modulo.clave}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600"
                        title={`${modulo.label}: ${modulo.count} permiso(s)`}
                      >
                        {modulo.label}
                        <span className="text-slate-400">{modulo.count}</span>
                      </span>
                    ))}
                  </div>
                  <p className={`text-[11px] font-semibold mt-1.5 ${resumenRol.boleteriaEnLinea ? 'text-emerald-600' : 'text-amber-600'}`}>
                    <i className={`fas ${resumenRol.boleteriaEnLinea ? 'fa-check-circle' : 'fa-exclamation-circle'} mr-1`}></i>
                    {resumenRol.boleteriaEnLinea
                      ? 'Con acceso a Boletería en Línea'
                      : 'Sin acceso a Boletería en Línea (active el permiso en el rol)'}
                  </p>
                </>
              ) : null}
            </div>
          )}
        </div>

        {/* Datos Personales */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Nombre <span className="text-red-500">*</span></label>
          <input 
            type="text" 
            {...register('nombre_usuario', { 
              required: 'El nombre es requerido', 
              pattern: { 
                value: /^[a-zA-Z0-9áíóúéñÑ\s]+$/, 
                message: 'Formato de nombre inválido' 
              }
            })} 
            className="w-full border-slate-300 rounded-md shadow-sm p-2 border"
          />
          {errors.nombre_usuario && <span className="text-red-500 text-xs">{errors.nombre_usuario.message}</span>}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Apellido <span className="text-red-500">*</span></label>
          <input 
            type="text" 
            {...register('apellido_usuario', { 
              required: 'El apellido es requerido',
              minLength: { value: 2, message: 'El apellido debe tener al menos 2 caracteres' }
            })} 
            className="w-full border-slate-300 rounded-md shadow-sm p-2 border"
          />
          {errors.apellido_usuario && <span className="text-red-500 text-xs">{errors.apellido_usuario.message}</span>}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Usuario (Username) <span className="text-red-500">*</span></label>
          <input 
            type="text" 
            {...register('username_usuario', { required: 'El nombre de usuario es requerido' })} 
            className="w-full border-slate-300 rounded-md shadow-sm p-2 border"
          />
          {errors.username_usuario && <span className="text-red-500 text-xs">{errors.username_usuario.message}</span>}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Teléfono <span className="text-red-500">*</span></label>
          <input 
            type="text" 
            maxLength="10"
            {...register('telefono_usuario', { 
              required: 'El teléfono es requerido', 
              pattern: { 
                value: /^[0-9]{10}$/, 
                message: 'El teléfono debe tener 10 dígitos numéricos' 
              }
            })} 
            className="w-full border-slate-300 rounded-md shadow-sm p-2 border"
            onChange={e => e.target.value = e.target.value.replace(/\D/g, '')}
          />
          {errors.telefono_usuario && <span className="text-red-500 text-xs">{errors.telefono_usuario.message}</span>}
        </div>

        {/* Puntos de Emisión */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">P. Venta G. <span className="text-red-500">*</span></label>
          <input 
            type="text" 
            maxLength="3"
            {...register('punto_emision_usuario', { 
              required: 'El punto de venta G. es requerido', 
              pattern: { 
                value: /^[0-9]+$/, 
                message: 'Debe ser un número' 
              }
            })} 
            className="w-full border-slate-300 rounded-md shadow-sm p-2 border"
            onChange={e => e.target.value = e.target.value.replace(/\D/g, '')}
          />
          {errors.punto_emision_usuario && <span className="text-red-500 text-xs">{errors.punto_emision_usuario.message}</span>}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">P. Venta B. <span className="text-red-500">*</span></label>
          <input 
            type="text" 
            maxLength="3"
            {...register('punto_emision_boleteria', { 
              required: 'El punto de venta B. es requerido', 
              pattern: { 
                value: /^[0-9]+$/, 
                message: 'Debe ser un número' 
              }
            })} 
            className="w-full border-slate-300 rounded-md shadow-sm p-2 border"
            onChange={e => e.target.value = e.target.value.replace(/\D/g, '')}
          />
          {errors.punto_emision_boleteria && <span className="text-red-500 text-xs">{errors.punto_emision_boleteria.message}</span>}
        </div>

        {/* Credenciales */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Correo <span className="text-red-500">*</span></label>
          <input 
            type="email" 
            {...register('correo_usuario', { 
              required: 'El correo es requerido', 
              pattern: { 
                value: /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,4}$/, 
                message: 'Formato de correo inválido' 
              }
            })} 
            className="w-full border-slate-300 rounded-md shadow-sm p-2 border"
          />
          {errors.correo_usuario && <span className="text-red-500 text-xs">{errors.correo_usuario.message}</span>}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Clave <span className="text-red-500">*</span></label>
          <input 
            type="password" 
            {...register('clave_usuario', { required: !isEditing ? 'La clave es requerida' : false })} 
            placeholder={isEditing ? "(Dejar en blanco para no cambiar)" : ""}
            className="w-full border-slate-300 rounded-md shadow-sm p-2 border"
          />
          {errors.clave_usuario && <span className="text-red-500 text-xs">{errors.clave_usuario.message}</span>}
        </div>

        {/* Locaciones */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Sucursal <span className="text-red-500">*</span></label>
          <select 
            {...register('id_fksucursal_usuario', { required: 'La sucursal es requerida' })} 
            value={watch('id_fksucursal_usuario') || ''}
            className="w-full border-slate-300 rounded-md shadow-sm p-2 border"
          >
            <option value="">Seleccionar</option>
            {combos.sucursales.map(s => (
              <option key={s.suc_codigo_sucursal} value={s.suc_codigo_sucursal}>{s.nombre_sucursal || s.suc_nombre}</option>
            ))}
          </select>
          {errors.id_fksucursal_usuario && <span className="text-red-500 text-xs">{errors.id_fksucursal_usuario.message}</span>}
        </div>

        {/* La tasa FTTG solo aplica a agencias con torniquete */}
        {sucursalGeneraTasa && (
          <div className="md:col-span-2 border border-cyan-200 bg-cyan-50/50 rounded-xl p-3">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                {...register('genera_tasa')}
                className="w-4 h-4 mt-0.5 text-cyan-600 border-slate-300 rounded focus:ring-cyan-500"
              />
              <span>
                <span className="block text-sm font-semibold text-slate-800">Generar tasa de terminal (FTTG)</span>
                <span className="block text-xs text-slate-500">
                  Este usuario emite la tasa y el QR del torniquete en cada boleto que venda en esta agencia.
                  Si se desmarca, sus ventas no generan tasa.
                </span>
              </span>
            </label>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Provincia <span className="text-red-500">*</span></label>
          <select 
            {...register('id_fkprovincia_usuario', { required: 'La provincia es requerida' })} 
            value={watch('id_fkprovincia_usuario') || ''}
            className="w-full border-slate-300 rounded-md shadow-sm p-2 border"
          >
            <option value="">Seleccionar</option>
            {combos.provincias.map(p => (
              <option key={p.id_provincia} value={p.id_provincia}>{p.nombre_provincia}</option>
            ))}
          </select>
          {errors.id_fkprovincia_usuario && <span className="text-red-500 text-xs">{errors.id_fkprovincia_usuario.message}</span>}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Ciudad <span className="text-red-500">*</span></label>
          <select 
            {...register('id_fkciudad_usuario', { required: selectedProvincia ? 'La ciudad es requerida' : false })} 
            value={watch('id_fkciudad_usuario') || ''}
            className="w-full border-slate-300 rounded-md shadow-sm p-2 border disabled:bg-slate-100"
            disabled={!selectedProvincia}
          >
            <option value="">Seleccionar</option>
            {combos.ciudades.map(c => (
              <option key={c.id_canton} value={c.id_canton}>{c.nombre_canton}</option>
            ))}
          </select>
          {errors.id_fkciudad_usuario && <span className="text-red-500 text-xs">{errors.id_fkciudad_usuario.message}</span>}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Estado</label>
          <ToggleSwitch 
            register={register('estado_usuario')}
          />
        </div>
      </div>

      <div className="flex justify-end space-x-3 pt-6 border-t border-slate-100 mt-6">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 font-medium"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 shadow-sm font-medium flex items-center"
        >
          {loading ? (
            <><i className="fas fa-spinner fa-spin mr-2"></i> Guardando...</>
          ) : (
            <><i className="fas fa-save mr-2"></i> Guardar</>
          )}
        </button>
      </div>
    </form>
  );
};

export default UsuarioForm;

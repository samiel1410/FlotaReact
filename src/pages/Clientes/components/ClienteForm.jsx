import React, { useState } from 'react';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { api, clienteApi } from '../../../config/axios';
import { CONFIG } from '../../../config/env';
import toast from 'react-hot-toast';
import { validarCorreo, describirCorreo, normalizarCorreo } from '../../../utils/emailValidation';
import { normalizarTelefono } from '../../../services/clienteDirectorio.service';
import {
  validarIdentificacion,
  tipoIdentificacionACodigoCorto,
  sanitizarIdentificacion,
  maxLengthIdentificacion,
} from '../../../utils/identificacionUtils';

const ClienteForm = ({ initialData, onSubmit, onCancel }) => {
  const isEditing = !!initialData;
  const [loading, setLoading] = useState(false);
  const [fotoPreview, setFotoPreview] = useState(initialData?.foto_cliente ? `${CONFIG.API_URL || 'http://localhost:3002'}/cliente/fotos/${initialData.foto_cliente}` : null);
  const [fotoBase64, setFotoBase64] = useState(null);

  // El listado entrega la etiqueta ("PASAPORTE"); el formulario usa el código corto.
  const tipoInicial = isEditing
    ? (tipoIdentificacionACodigoCorto(initialData.tipo_identificacion_cliente)
      || tipoIdentificacionACodigoCorto(initialData.tipo_identificacion)
      || 'C')
    : 'C';
  const estadoInicial = String(initialData?.estado_cliente ?? initialData?.estado_clientes ?? 1) === '1';

  const { register, control, handleSubmit, setValue, formState: { errors } } = useForm({
    defaultValues: isEditing ? {
      tipo_identificacion_cliente: tipoInicial,
      identificacion_cliente: initialData.identificacion_cliente || '',
      nombre_cliente: initialData.nombre_cliente || '',
      email_cliente: initialData.email_cliente || '',
      direccion_cliente: initialData.direccion_cliente || '',
      telefono_cliente: initialData.telefono_cliente || '',
      estado_clientes: estadoInicial,
    } : {
      tipo_identificacion_cliente: 'C',
      identificacion_cliente: '',
      nombre_cliente: '',
      email_cliente: '',
      direccion_cliente: '',
      telefono_cliente: '',
      estado_clientes: true,
    }
  });

  const tipoIdentificacion = useWatch({ control, name: 'tipo_identificacion_cliente' });
  const identificacionActual = useWatch({ control, name: 'identificacion_cliente' });

  const onFormSubmit = async (data) => {
    setLoading(true);
    try {
      const payload = {
        ...data,
        telefono_cliente: (data.telefono_cliente || '').replace(/\D/g, '').slice(0, 10),
        estado_clientes: data.estado_clientes ? '1' : '0'
      };
      if (isEditing) payload.id_cliente = initialData.id_cliente || initialData.id_clientes;
      if (fotoBase64) payload.foto_cliente = fotoBase64;

      const res = await api.post('/cliente/ingresarActualizarCliente', payload);
      // tipo 3 = el cliente ya existía por su identificación. El backend ahora
      // igual guarda el correo/teléfono que se envió (actualizado: true).
      const yaExistia = res.data?.success && res.data?.tipo === 3;
      if (res.data?.success) {
        if (yaExistia && !res.data?.actualizado && !isEditing) {
          toast('El cliente ya estaba registrado con esos datos.', { icon: 'ℹ️' });
        } else {
          toast.success(isEditing || yaExistia ? 'Cliente actualizado' : 'Cliente creado');
        }
        onSubmit(data);

        // Las guías buscan en el directorio central (clientesfp), no en la
        // base del tenant. Sin este espejo, un cliente registrado aquí volvía
        // a pedir correo/teléfono la primera vez que se usaba en una guía.
        try {
          // Busca el registro central por la identificación anterior y por la
          // nueva, para no duplicarlo si en este formulario se cambió el documento.
          const identificaciones = [
            initialData?.identificacion_cliente,
            data.identificacion_cliente
          ].filter(Boolean);

          let centralActual = null;
          for (const identificacion of [...new Set(identificaciones)]) {
            const busqueda = await clienteApi.get('/cliente/clientebusquedaIdentificacion', {
              params: { identificacion_busqueda: identificacion }
            });
            centralActual = busqueda?.data?.data?.[0] || null;
            if (centralActual) break;
          }

          // Nunca borrar un contacto que ya existía en el directorio central:
          // un teléfono de relleno o un correo inválido no pisan el dato real.
          const correoFormulario = normalizarCorreo(data.email_cliente);
          const correoCentral = normalizarCorreo(centralActual?.email_cliente);
          const correo = (validarCorreo(correoFormulario, { permitirVacio: true }).valido ? correoFormulario : '')
            || (validarCorreo(correoCentral, { permitirVacio: true }).valido ? correoCentral : '');
          const telefono = normalizarTelefono(payload.telefono_cliente)
            || normalizarTelefono(centralActual?.telefono_cliente);

          await clienteApi.post('/cliente/ingresarActualizarCliente', {
            id_cliente: centralActual?.id_cliente ?? null,
            identificacion_cliente: data.identificacion_cliente,
            tipo_identificacion_cliente: payload.tipo_identificacion_cliente,
            nombre_cliente: data.nombre_cliente || centralActual?.nombre_cliente || '',
            direccion_cliente: data.direccion_cliente || centralActual?.direccion_cliente || '',
            correo_cliente: correo,
            telefono_cliente: telefono,
            fecha_nacimiento: null,
          });
        } catch (syncError) {
          console.warn('No se pudo sincronizar el cliente con el directorio central:', syncError?.message);
          toast('El cliente se guardó, pero no se pudo sincronizar con el directorio de guías.', {
            icon: '⚠️',
            duration: 5000
          });
        }
      } else {
        toast.error(res.data?.mensaje || 'Error al guardar');
      }
    } catch (err) {
      toast.error('Error de servidor: ' + (err.response?.data?.mensaje || err.message));
    } finally {
      setLoading(false);
    }
  };

  const inputClass = "w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-all bg-white text-slate-800";
  const labelClass = "block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5";

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 800;
        const MAX_HEIGHT = 800;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        
        const webpDataUrl = canvas.toDataURL('image/webp', 0.8);
        setFotoPreview(webpDataUrl);
        setFotoBase64(webpDataUrl);
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  return (
    <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-5">
      <div className="flex flex-col items-center mb-6">
        <div className="relative w-28 h-28 mb-3 rounded-full overflow-hidden border-4 border-slate-100 shadow-sm bg-slate-50 flex items-center justify-center">
          {fotoPreview ? (
            <img src={fotoPreview} alt="Preview" className="object-cover w-full h-full" />
          ) : (
            <i className="fas fa-camera text-3xl text-slate-300"></i>
          )}
          <label className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 cursor-pointer transition-opacity">
            <i className="fas fa-upload text-white text-xl"></i>
            <input type="file" accept="image/*" className="hidden" onChange={handleImageChange} />
          </label>
        </div>
        <span className="text-xs text-slate-500 font-medium">Foto del Cliente</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className={labelClass}>Tipo Identificación *</label>
          <Controller
            control={control}
            name="tipo_identificacion_cliente"
            render={({ field }) => (
              <select
                name={field.name}
                ref={field.ref}
                value={field.value}
                onBlur={field.onBlur}
                onChange={(e) => {
                  const nuevoTipo = e.target.value;
                  field.onChange(nuevoTipo);
                  setValue(
                    'identificacion_cliente',
                    sanitizarIdentificacion(identificacionActual, nuevoTipo),
                    { shouldValidate: true, shouldDirty: true }
                  );
                }}
                className={inputClass}
              >
                <option value="C">Cédula</option>
                <option value="R">RUC</option>
                <option value="P">Pasaporte</option>
                <option value="E">Identificación del Exterior</option>
              </select>
            )}
          />
        </div>

        <div>
          <label className={labelClass}>Identificación *</label>
          <Controller
            control={control}
            name="identificacion_cliente"
            rules={{
              required: 'Requerido',
              validate: (valor) => {
                const validacion = validarIdentificacion(valor, tipoIdentificacion);
                return validacion.valido || validacion.mensaje;
              }
            }}
            render={({ field }) => (
              <input
                type="text"
                name={field.name}
                ref={field.ref}
                value={field.value}
                onBlur={field.onBlur}
                onChange={(e) => field.onChange(sanitizarIdentificacion(e.target.value, tipoIdentificacion))}
                className={inputClass}
                placeholder={tipoIdentificacion === 'C' ? 'Ej: 1800123456' : tipoIdentificacion === 'R' ? 'Ej: 1791882253001' : 'Pasaporte / identificación'}
                maxLength={maxLengthIdentificacion(tipoIdentificacion)}
              />
            )}
          />
          {errors.identificacion_cliente && <span className="text-rose-500 text-[9px] font-bold uppercase">{errors.identificacion_cliente.message}</span>}
        </div>

        <div className="md:col-span-2">
          <label className={labelClass}>Nombre / Razón Social *</label>
          <input
            type="text"
            {...register('nombre_cliente', { required: 'Requerido' })}
            className={inputClass}
            placeholder="Nombre completo del cliente"
          />
          {errors.nombre_cliente && <span className="text-rose-500 text-[9px] font-bold uppercase">{errors.nombre_cliente.message}</span>}
        </div>

        <div>
          <label className={labelClass}>Correo</label>
          <input
            type="email"
            {...register('email_cliente', {
              validate: (valor) => {
                if (!valor) return true;
                const validacion = validarCorreo(valor);
                // El correo genérico del sistema es un dato intencional para
                // facturación (no recibe correo), no un error del formulario.
                if (validacion.valido || validacion.codigo === 'CORREO_GENERICO') return true;
                return describirCorreo(validacion);
              }
            })}
            className={inputClass}
            placeholder="correo@ejemplo.com"
          />
          {errors.email_cliente && (
            <span className="text-rose-500 text-[9px] font-bold uppercase">{errors.email_cliente.message}</span>
          )}
        </div>

        <div>
          <label className={labelClass}>Teléfono</label>
          <input
            type="text"
            inputMode="numeric"
            maxLength={10}
            {...register('telefono_cliente', {
              pattern: { value: /^\d*$/, message: 'Solo se permiten números' },
              maxLength: { value: 10, message: 'Máximo 10 dígitos' }
            })}
            className={inputClass}
            placeholder="Ej: 0998765432"
            onChange={e => setValue('telefono_cliente', e.target.value.replace(/\D/g, '').slice(0, 10), { shouldValidate: true })}
          />
          {errors.telefono_cliente && <span className="text-rose-500 text-[9px] font-bold uppercase">{errors.telefono_cliente.message}</span>}
        </div>

        <div className="md:col-span-2">
          <label className={labelClass}>Dirección</label>
          <input
            type="text"
            {...register('direccion_cliente')}
            className={inputClass}
            placeholder="Dirección completa"
          />
        </div>

        <div>
          <label className={labelClass}>Estado</label>
          <label className="relative inline-flex items-center cursor-pointer mt-1">
            <input type="checkbox" className="sr-only peer" {...register('estado_clientes')} />
            <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
            <span className="ml-3 text-sm font-semibold text-slate-700">Activo</span>
          </label>
        </div>
      </div>

      <div className="flex justify-end gap-3 pt-5 border-t border-slate-100">
        <button type="button" onClick={onCancel}
          className="px-5 py-2 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 text-sm font-bold transition-all">
          <i className="fas fa-times mr-2"></i>Cancelar
        </button>
        <button type="submit" disabled={loading}
          className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-bold transition-all shadow-sm disabled:opacity-70 flex items-center gap-2">
          {loading ? <><i className="fas fa-spinner fa-spin"></i>Guardando...</> : <><i className="fas fa-save"></i>Guardar</>}
        </button>
      </div>
    </form>
  );
};

export default ClienteForm;
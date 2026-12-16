import { useState, useEffect, useRef, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import { api, clienteApi } from '../../config/axios';
import { useAuth } from '../../hooks/useAuth';
import Swal from 'sweetalert2';
import toast from 'react-hot-toast';
import { getSistemaModo, getSistemaModoPlan, setSistemaModoCache } from '../../services/sistema.service';
import { APARIENCIA_DEFAULT, aplicarApariencia, construirPaleta, normalizarColor } from '../../services/apariencia.service';
import { WhatsAppTestForm } from './components/WhatsAppTestForm';
import { LeyendaEditor } from './components/LeyendaEditor';
import { CONFIG } from '../../config/env';
import {
  CORREO_GENERICO_DEFAULTS,
  esDominioCorreoGenericoValido,
  generarCorreoGenerico,
  limpiarDominioCorreoGenerico,
  limpiarPrefijoCorreoGenerico,
} from '../../utils/correoGenerico';

const inputClass = "w-full pl-3 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-100 focus:border-blue-400 outline-none transition-all";
const labelClass = "block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2";

const PRESETS_COLOR_SIDEBAR = ['#0f172a', '#1e293b', '#0b3b60', '#14532d', '#4c1d95', '#7f1d1d', '#0f766e', '#f8fafc'];
const PRESETS_COLOR_HEADER = ['#ffffff', '#f8fafc', '#e2e8f0', '#1e293b', '#0f172a', '#1d4ed8', '#0f766e', '#b91c1c'];

const resolveLogoUrl = (img) => {
  if (!img) return null;
  if (img.startsWith('data:') || img.startsWith('blob:')) return img;
  if (img.startsWith('http')) return img;
  if (img.startsWith('/') || img.startsWith('uploads/')) {
    const baseUrl = CONFIG.API_URL || '';
    return img.startsWith('/') ? `${baseUrl}${img}` : `${baseUrl}/${img}`;
  }
  return `data:image/png;base64,${img}`;
};

export const ConfiguracionPage = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('general');
  const [loading, setLoading] = useState(true);
  const [configData, setConfigData] = useState({});
  const [formasPago, setFormasPago] = useState([]);
  const [formatosImpresion, setFormatosImpresion] = useState([]);
  const [tiposDeuda, setTiposDeuda] = useState([]);
  const [sistemaModo, setSistemaModo] = useState('prueba');
  const [savingModo, setSavingModo] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configCargada, setConfigCargada] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [logoPreview, setLogoPreview] = useState(null);
  const [logoFile, setLogoFile] = useState(null);
  const [firmaFile, setFirmaFile] = useState(null);
  const [buscandoRuc, setBuscandoRuc] = useState(false);
  const [rucDesbloqueado, setRucDesbloqueado] = useState(false);
  const [rucTieneDatos, setRucTieneDatos] = useState(false);
  const [historialJob, setHistorialJob] = useState([]);
  const fileInputRef = useRef(null);
  const firmaInputRef = useRef(null);

  const isFetchingRef = useRef(false);

  const cargarHistorialJob = useCallback(async () => {
    try {
      const res = await api.get('/factura/historialJobSRI');
      if (res.data?.success) {
        setHistorialJob(res.data.data || []);
      }
    } catch (e) {
      // Silencioso si falla
    }
  }, []);

  const { register, handleSubmit, setValue, getValues, watch, reset } = useForm({
    values: configData
  });

  useEffect(() => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    const fetchConfig = async () => {
      try {
        const [confRes, fpRes, impRes, tdRes] = await Promise.all([
          api.get('/configuracion/configuracionSeleccion'),
          api.get('/formapago/formapagoSeleccionPaginadoCombo'),
          api.get('/impresoras/formatos-impresion'),
          api.get('/promesa-pago/tiposDeuda').catch(() => ({ data: { data: [] } })),
        ]);

        if (tdRes?.data?.data) setTiposDeuda(tdRes.data.data);

        if (fpRes.data && fpRes.data.data) {
          setFormasPago(fpRes.data.data);
        }

        if (impRes.data && impRes.data.success && impRes.data.data) {
          setFormatosImpresion(impRes.data.data);
        }

        if (confRes.data && confRes.data.data && confRes.data.data.length > 0) {
          const conf = confRes.data.data[0];
          const newConf = {
            id_configuracion: conf.id_configuracion,
            iva: conf.iva || 15,
            leyenda_ticket: conf.leyenda_ticket || '',
            leyenda: conf.leyendamensaje_configuracion || conf.leyenda_ticket || '',
            formapago: conf.id_forma_pago_configuracion != null ? String(conf.id_forma_pago_configuracion) : '',
            numero_factura: conf.numero_factura != null ? String(conf.numero_factura) : '',
            numero_version: conf.version_sistema || '',
            maneja_leyenda: conf.mostrar_leyenda_ticket === 1 || conf.mostrar_leyenda_ticket === true,

            leyenda_boleteria: conf.leyenda_boleteria || '',
            maneja_leyenda_boleteria: conf.mostrar_leyenda_boleteria === 1 || conf.mostrar_leyenda_boleteria === true,

            leyenda_nota_venta: conf.leyenda_nota_venta || '',
            maneja_leyenda_nota_venta: conf.mostrar_leyenda_nota_venta === 1 || conf.mostrar_leyenda_nota_venta === true,

            id_empresa: conf.id_empresa || '',
            razon_social_empresa: conf.razon_social_empresa || '',
            nombre_comercial_empresa: conf.nombre_comercial_empresa || '',
            ruc_empresa: conf.ruc_empresa || '',
            direccion_empresa: conf.direccion_empresa || '',
            telefono_empresa: conf.telefono_empresa || '',
            correo_empresa: conf.correo_empresa || '',
            imagen_empresa: conf.imagen_empresa || null,

            password_p12: '',
            ambiente_sri: String(conf.ambiente_sri || '1'),
            regimen_fiscal: String(conf.regimen_fiscal || '1'),
            obligado_contabilidad: conf.obligado_contabilidad || 'SI',
            contribuyente_especial: conf.contribuyente_especial || '',
            leyenda_sri: conf.leyenda_sri || '',
            dir_matriz_empresa: conf.dir_matriz_empresa || conf.direccion_empresa || '',
            dir_establecimiento_empresa: conf.dir_establecimiento_empresa || '',
            actividad_economica_empresa: conf.actividad_economica_empresa || '',
            agente_retencion: String(conf.agente_retencion || 'NO'),
            resolucion_agente_retencion: conf.resolucion_agente_retencion || '',
            autorizar_factura_sri: conf.autorizar_factura_sri === 1 || conf.autorizar_factura_sri === true,
            autorizar_boleto_sri: conf.autorizar_boleto_sri === 1 || conf.autorizar_boleto_sri === true,
            ejecutar_job_sri_automatico: conf.ejecutar_job_sri_automatico === undefined ? true : (conf.ejecutar_job_sri_automatico === 1 || conf.ejecutar_job_sri_automatico === true),
            habilitar_tasas_ttg: conf.habilitar_tasas_ttg === 1 || conf.habilitar_tasas_ttg === true,
            enviar_whatsapp: conf.enviar_whatsapp === 1 || conf.enviar_whatsapp === true,
            cobrar_iva_guia: conf.cobrar_iva_guia === 1 || conf.cobrar_iva_guia === true,
            imprimir_boucher_guia: conf.imprimir_boucher_guia === 1 || conf.imprimir_boucher_guia === true,
            formato_impresion: conf.formato_impresion || '80mm',
            descuento_global_boleto: conf.descuento_global_boleto === 1 || conf.descuento_global_boleto === true,
            omitir_confirmacion_boleto: conf.omitir_confirmacion_boleto === 1 || conf.omitir_confirmacion_boleto === true,
            permitir_consumidor_final: conf.permitir_consumidor_final === undefined || conf.permitir_consumidor_final === 1 || conf.permitir_consumidor_final === true,
            retenciones_por_frecuencia: Number(conf.retenciones_por_frecuencia) === 1 || conf.retenciones_por_frecuencia === true,
            autocompletar_destinatario_remitente: conf.autocompletar_destinatario_remitente === undefined ? true : (conf.autocompletar_destinatario_remitente === 1 || conf.autocompletar_destinatario_remitente === true),
            promesa_pago_habilitado: conf.promesa_pago_habilitado === undefined ? true : (conf.promesa_pago_habilitado === 1 || conf.promesa_pago_habilitado === true),
            promesa_pago_dia_corte: conf.promesa_pago_dia_corte ?? 25,
            promesa_pago_dias_aviso: conf.promesa_pago_dias_aviso ?? 5,
            promesa_pago_max_cuotas: conf.promesa_pago_max_cuotas ?? 12,
            promesa_pago_tipo_deuda: conf.promesa_pago_tipo_deuda ?? 3,
            color_sidebar: normalizarColor(conf.color_sidebar, APARIENCIA_DEFAULT.sidebar),
            color_header: normalizarColor(conf.color_header, APARIENCIA_DEFAULT.header),
            correo_generico_habilitado: conf.correo_generico_habilitado === 1 || conf.correo_generico_habilitado === true,
            correo_generico_prefijo: conf.correo_generico_prefijo || CORREO_GENERICO_DEFAULTS.prefijo,
            correo_generico_dominio: conf.correo_generico_dominio || CORREO_GENERICO_DEFAULTS.dominio,
          };
          setConfigData(newConf);
          reset(newConf);
          aplicarApariencia({ sidebar: newConf.color_sidebar, header: newConf.color_header });
          setRucTieneDatos(!!conf.ruc_empresa);
          setConfigCargada(true);
          setLoadError('');
        } else {
          // Sin datos NO se debe permitir guardar: un formulario vacío borraría la configuración
          setConfigCargada(false);
          setLoadError(
            (confRes.data && typeof confRes.data.data === 'string' && confRes.data.data) ||
            'No se pudo cargar la configuración de la empresa. Recargue la página antes de guardar.'
          );
        }
      } catch (error) {
        console.error("Error cargando configuración:", error);
        setConfigCargada(false);
        setLoadError('No se pudo cargar la configuración. Recargue la página antes de guardar.');
      } finally {
        setLoading(false);
      }
    };
    fetchConfig();

    getSistemaModo().then(modo => {
      setSistemaModo(modo);
    });
  }, []);

  useEffect(() => {
    if (activeTab === 'sri') {
      cargarHistorialJob();
    }
  }, [activeTab, cargarHistorialJob]);

  useEffect(() => {
    if (configData.imagen_empresa) {
      setLogoPreview(resolveLogoUrl(configData.imagen_empresa));
    }
  }, [configData.imagen_empresa]);

  const esProduccion = sistemaModo === 'produccion';

  const colorSidebarPreview = watch('color_sidebar') || APARIENCIA_DEFAULT.sidebar;
  const colorHeaderPreview = watch('color_header') || APARIENCIA_DEFAULT.header;
  const leyendaGuias = watch('leyenda');
  const leyendaGuiaNotaVenta = watch('leyenda_nota_venta');
  const leyendaBoletos = watch('leyenda_boleteria');
  const prefijoCorreoGenerico = watch('correo_generico_prefijo');
  const dominioCorreoGenerico = watch('correo_generico_dominio');
  const ejemploCorreoGenerico = generarCorreoGenerico({
    identificacion: '1712345678',
    prefijo: prefijoCorreoGenerico || CORREO_GENERICO_DEFAULTS.prefijo,
    dominio: dominioCorreoGenerico || CORREO_GENERICO_DEFAULTS.dominio,
  }) || `cliente1712345678@${CORREO_GENERICO_DEFAULTS.dominio}`;
  const paletaPreview = construirPaleta(colorSidebarPreview, colorHeaderPreview);

  const previsualizarColores = (parcial = {}) => {
    aplicarApariencia({
      sidebar: parcial.sidebar ?? getValues('color_sidebar') ?? APARIENCIA_DEFAULT.sidebar,
      header: parcial.header ?? getValues('color_header') ?? APARIENCIA_DEFAULT.header,
    });
  };

  const seleccionarColor = (campo, valor) => {
    const color = valor || (campo === 'color_sidebar' ? APARIENCIA_DEFAULT.sidebar : APARIENCIA_DEFAULT.header);
    setValue(campo, color, { shouldDirty: true });
    previsualizarColores(campo === 'color_sidebar' ? { sidebar: color } : { header: color });
  };

  const handleModoChange = async (nuevoModo) => {
    if (nuevoModo === sistemaModo || esProduccion) return;

    const plan = await getSistemaModoPlan();
    const fmt = (n) => Number(n || 0).toLocaleString('es-EC');

    const gruposHtml = plan?.grupos
      ? plan.grupos.map((g) => {
        const filas = g.tablas.reduce((acc, t) => acc + (t.filas || 0), 0);
        return `<li>• ${g.nombre} <span style="color:#94a3b8;">(${g.tablas.length} tablas${filas ? `, ${fmt(filas)} reg.` : ''})</span></li>`;
      }).join('')
      : `
            <li>• Guías, detalle de guías, guías entregadas</li>
            <li>• Boletos, detalle de boletos, reservas</li>
            <li>• Facturas y detalle de facturas</li>
            <li>• Cajas (principal, boletería, retenciones)</li>
            <li>• Comprobantes de cobro</li>
            <li>• Viajes, itinerarios</li>
            <li>• Despachos</li>
            <li>• Cobros, seguimientos</li>
            <li>• Inventario y movimientos</li>
          `;

    const totalHtml = plan
      ? `<p style="margin: 8px 0 0 0; font-weight: 600; color: #991b1b;">
           ${plan.totalTablas} tablas — ${fmt(plan.totalFilas)} registros serán eliminados.
         </p>`
      : '';

    const backupHtml = plan?.backupActivo
      ? `<p style="margin-top: 8px; color: #0369a1; font-size: 12px;">
           <i>Se creará un respaldo (bk_prod_*) de las tablas con datos antes de borrar.</i>
         </p>`
      : '';

    const result = await Swal.fire({
      title: '¿Cambiar a Producción?',
      html: `
        <div style="text-align: left; font-size: 13px;">
          <p style="margin-bottom: 12px; font-weight: 600; color: #dc2626;">
            ⚠️ Esta acción eliminará TODOS los datos transaccionales:
          </p>
          <ul style="list-style: none; padding: 0; margin: 0 0 12px 0; line-height: 1.8; max-height: 240px; overflow-y: auto;">
            ${gruposHtml}
          </ul>
          ${totalHtml}
          <p style="color: #991b1b; font-weight: 600;">Los datos maestros (usuarios, buses, rutas, clientes, etc.) NO se eliminarán.</p>
          ${backupHtml}
          <p style="margin-top: 12px; color: #64748b;">Esta operación no se puede deshacer.</p>
        </div>
      `,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, cambiar a Producción',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#dc2626',
      reverseButtons: true,
    });
    if (!result.isConfirmed) return;

    const confirm2 = await Swal.fire({
      title: '¿Estás completamente seguro?',
      text: 'Escribe "PRODUCCION" para confirmar',
      input: 'text',
      inputPlaceholder: 'Escribe PRODUCCION',
      showCancelButton: true,
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#dc2626',
      preConfirm: (value) => {
        if (value !== 'PRODUCCION') {
          Swal.showValidationMessage('Debes escribir PRODUCCION para confirmar');
        }
      }
    });
    if (!confirm2.isConfirmed) return;

    setSavingModo(true);
    try {
      const res = await api.post('/sistema/modo', { modo: nuevoModo });
      if (res.data?.success) {
        const data = res.data.data || {};
        setSistemaModo(nuevoModo);
        setSistemaModoCache(nuevoModo);

        const avisos = [];
        if (data.tablasError > 0) {
          const detalle = (data.errores || [])
            .map((e) => `${e.tabla}${e.codigo ? ` (${e.codigo})` : ''}`)
            .join(', ');
          avisos.push(`No se pudieron vaciar ${data.tablasError} tabla(s): ${detalle}`);
        }
        if (data.tablasFaltantes?.length) {
          avisos.push(`Tablas inexistentes en esta base: ${data.tablasFaltantes.join(', ')}`);
        }

        if (avisos.length) {
          toast(res.data.message || 'Modo actualizado con advertencias', { icon: '⚠️', duration: 8000 });
          Swal.fire({
            title: 'Modo actualizado con advertencias',
            html: `<div style="text-align:left;font-size:13px;line-height:1.7">
                     ${avisos.map((a) => `<p>• ${a}</p>`).join('')}
                     <p style="margin-top:8px;color:#64748b">Revisa la tabla <b>sistema_modo_auditoria</b> para el detalle.</p>
                   </div>`,
            icon: 'warning',
            confirmButtonText: 'Entendido'
          });
        } else {
          toast.success(res.data.message || 'Modo actualizado correctamente');
        }
      } else {
        toast.error(res.data?.message || 'Error al cambiar el modo');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error de conexión con el servidor');
    } finally {
      setSavingModo(false);
    }
  };

  const shouldSendValue = (value) => {
    if (value === undefined || value === null) return false;
    if (typeof value === 'string') return value.trim() !== '';
    return true;
  };

  const handleSave = async (data) => {
    if (savingConfig) return;

    // Si la configuración no se cargó, guardar dejaría la empresa en blanco
    if (!configCargada) {
      toast.error('La configuración no se cargó correctamente. Recargue la página antes de guardar.');
      return;
    }

    const esVacio = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
    const datosEmpresaBorrados =
      (!esVacio(configData.razon_social_empresa) && esVacio(data.razon_social_empresa)) ||
      (!esVacio(configData.ruc_empresa) && esVacio(data.ruc_empresa)) ||
      (!esVacio(configData.direccion_empresa) && esVacio(data.direccion_empresa));

    if (datosEmpresaBorrados) {
      toast.error('No se permite borrar la Razón Social, el RUC ni la Dirección de la empresa.');
      return;
    }

    const prefijoCorreoGenericoLimpio = limpiarPrefijoCorreoGenerico(data.correo_generico_prefijo)
      || CORREO_GENERICO_DEFAULTS.prefijo;
    const dominioCorreoGenericoLimpio = limpiarDominioCorreoGenerico(data.correo_generico_dominio)
      || CORREO_GENERICO_DEFAULTS.dominio;
    if (!esDominioCorreoGenericoValido(dominioCorreoGenericoLimpio)) {
      toast.error('El dominio para el correo genérico no es válido (ejemplo: flotapelileo.com.ec).');
      return;
    }
    data = {
      ...data,
      correo_generico_prefijo: prefijoCorreoGenericoLimpio,
      correo_generico_dominio: dominioCorreoGenericoLimpio,
    };

    setSavingConfig(true);
    try {
      let finalFirmaPath = null;
      let finalPassword = data.password_p12;

      // 1. Upload Firma if selected
      if (firmaFile) {
        const formData = new FormData();
        formData.append('firma', firmaFile);
        formData.append('ruc_empresa', data.ruc_empresa || 'DEFAULT_RUC');

        try {
          const resFirma = await fetch(CONFIG.API_FIRMA + '/subir-firma', {
            method: 'POST',
            body: formData
          });
          const firmaResult = await resFirma.json();
          if (firmaResult.success) {
            finalFirmaPath = firmaResult.path;
          } else {
            toast.error('Error al subir firma: ' + (firmaResult.message || firmaResult.error || ''));
            return;
          }
        } catch (e) {
          console.error(e);
          toast.error('Error al conectar con el servicio de firmas');
          return;
        }
      }

      // 2. Encrypt password if provided
      if (finalPassword && finalPassword.trim() !== '') {
        try {
          // fetch direct to avoid api interceptor messing with content-type for non-backend url
          const resClave = await fetch(CONFIG.API_FIRMA + '/encrypt-clave', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ clave: finalPassword })
          });
          const claveResult = await resClave.json();
          if (claveResult && claveResult.clave_encriptada) {
            finalPassword = claveResult.clave_encriptada;
          }
        } catch (e) {
          console.error('Error encrypting password', e);
        }
      } else {
        delete data.password_p12;
        finalPassword = undefined;
      }

      // Campos que se manejan por separado — excluir del bucle general
      // imagen_empresa: el logo se sube aparte a /empresa/empresaActualizar (BLOB en BD)
      const CAMPOS_ESPECIALES = ['password_p12', 'firma_empresa', 'imagen_empresa'];

      const payload = Object.entries(data).reduce((acc, [key, value]) => {
        if (CAMPOS_ESPECIALES.includes(key)) return acc; // se agregan abajo si aplican
        if (value === undefined || value === null) return acc;
        // Un campo vacío no debe sobrescribir lo que ya está guardado en la base de datos
        if (typeof value === 'string' && value.trim() === '') return acc;

        if (key === 'maneja_leyenda' || key === 'maneja_leyenda_boleteria' || key === 'maneja_leyenda_nota_venta' || key === 'autorizar_factura_sri' || key === 'autorizar_boleto_sri' || key === 'ejecutar_job_sri_automatico' || key === 'habilitar_tasas_ttg' || key === 'enviar_whatsapp' || key === 'descuento_global_boleto' || key === 'omitir_confirmacion_boleto' || key === 'permitir_consumidor_final' || key === 'autocompletar_destinatario_remitente' || key === 'promesa_pago_habilitado' || key === 'retenciones_por_frecuencia' || key === 'correo_generico_habilitado') {
          acc[key] = +!!value;
        } else if (key === 'cobrar_iva_guia' || key === 'imprimir_boucher_guia') {
          acc[key] = value ? 1 : 0;
        } else if (key === 'dir_matriz_empresa') {
          acc[key] = value || data.direccion_empresa;
        } else {
          acc[key] = value;
        }

        return acc;
      }, {});

      // Solo enviar firma si el usuario subió un archivo nuevo
      if (finalFirmaPath) payload.firma_empresa = finalFirmaPath;

      // Solo enviar clave si el usuario escribió una contraseña nueva (no vacía)
      if (finalPassword !== undefined && shouldSendValue(finalPassword)) {
        payload.password_p12 = finalPassword;
      }
      // Si no hay clave nueva ni firma nueva → no se tocan esos campos en la BD

      const response = await api.post('/configuracion/Actualizarconfiguracion', payload);
      if (response.data && response.data.success) {
        // Si hay un nuevo logo, subirlo al endpoint de empresa para procesarlo a WebP
        if (logoFile) {
          const logoReader = new FileReader();
          const logoBase64 = await new Promise((resolve) => {
            logoReader.onload = (e) => resolve(e.target.result);
            logoReader.readAsDataURL(logoFile);
          });
          await api.post('/empresa/empresaActualizar', {
            imagen_empresa: logoBase64,
          });
          setLogoFile(null);

          try {
            const empRes = await api.get('/empresa/selectempresa');
            if (empRes.data?.success && empRes.data?.data?.length > 0) {
              const updatedImg = empRes.data.data[0].imagen_empresa;
              data.imagen_empresa = updatedImg;
              setLogoPreview(resolveLogoUrl(updatedImg));
              if (updatedImg && updatedImg.length < 3500) {
                try {
                  document.cookie = `empresa_logo=${encodeURIComponent(updatedImg)}; path=/; max-age=31536000; SameSite=Lax`;
                } catch (_) {}
              }
              const stored = sessionStorage.getItem('empresa_data');
              if (stored) {
                const emp = JSON.parse(stored);
                emp.imagen = updatedImg;
                sessionStorage.setItem('empresa_data', JSON.stringify(emp));
              }
            }
          } catch (e) {
            console.error('Error al sincronizar logo actualizado:', e);
          }
        }

        toast.success('Configuración guardada correctamente');
        setFirmaFile(null); // limpiar firma seleccionada
        if (firmaInputRef.current) firmaInputRef.current.value = '';
        setConfigData(prev => ({ ...prev, ...data }));
        reset({ ...configData, ...data });

        // Aplicar de inmediato los colores del sidebar/header
        aplicarApariencia({
          sidebar: data.color_sidebar || configData.color_sidebar || APARIENCIA_DEFAULT.sidebar,
          header: data.color_header || configData.color_header || APARIENCIA_DEFAULT.header,
        });

        // Actualizar sessionStorage para el header
        // El logo NO se toca aquí: solo cambia cuando se sube uno nuevo (bloque de logoFile)
        const stored = sessionStorage.getItem('empresa_data');
        if (stored) {
          const emp = JSON.parse(stored);
          emp.nombre = data.razon_social_empresa || data.nombre_comercial_empresa || emp.nombre;
          emp.cobrar_iva_guia = data.cobrar_iva_guia ? 1 : 0;
          sessionStorage.setItem('empresa_data', JSON.stringify(emp));
        }
      } else {
        toast.error(response.data?.mensaje || 'Ocurrió un error al guardar la configuración');
      }
    } catch (error) {
      console.error('Error al guardar:', error);
      toast.error('Error de conexión al guardar');
    } finally {
      setSavingConfig(false);
    }
  };

  // ── Búsqueda de RUC en API de clientes ──────────────────────
  const handleSearchRuc = useCallback(async () => {
    const ruc = getValues('ruc_empresa')?.trim();
    if (!ruc || ruc.length < 10) {
      toast.error('Ingrese un RUC/Cédula válido (mínimo 10 dígitos)');
      return;
    }
    setBuscandoRuc(true);
    try {
      const response = await clienteApi.get('/cliente/clientebusquedaIdentificacion', {
        params: { identificacion_busqueda: ruc }
      });
      const result = response.data;
      if (result.success && result.total > 0 && result.data?.length > 0) {
        const c = result.data[0];

        setValue('razon_social_empresa', c.razon_social || c.nombre_cliente || '');
        setValue('nombre_comercial_empresa', c.nombre_comercial || '');
        setValue('direccion_empresa', c.direccion_cliente || '');
        setValue('telefono_empresa', c.telefono_cliente || '');
        setValue('correo_empresa', c.email_cliente || '');
        setValue('dir_matriz_empresa', c.direccion_cliente || '');

        setValue('actividad_economica_empresa', c.actividad_economica || '');

        // Régimen fiscal (texto del SRI → número del select)
        if (c.regimen) {
          const regimenMap = {
            'GENERAL': '1',
            'RIMPE EMPRENDEDOR': '2',
            'RIMPE POPULAR': '3',
            'MICROEMPRESA': '4',
            'RISE': '5',
            'AGROPECUARIO': '6'
          };
          const key = c.regimen.toUpperCase().trim();
          setValue('regimen_fiscal', regimenMap[key] || '1');
        }

        // Datos SRI
        if (c.obligado_contabilidad) {
          setValue('obligado_contabilidad', c.obligado_contabilidad === 'SI' ? 'SI' : 'NO');
        }
        if (c.agente_retencion) {
          setValue('agente_retencion', 'SI');
          setValue('resolucion_agente_retencion', String(c.agente_retencion).replace(/[^\d]/g, '') || c.agente_retencion);
        }
        if (c.estado_contribuyente || c.tipo_contribuyente) {
          const leyenda = [c.estado_contribuyente, c.tipo_contribuyente].filter(Boolean).join(' — ');
          setValue('leyenda_sri', leyenda);
        }

        // Bloquear para evitar sobreescritura accidental
        setRucTieneDatos(true);
        setRucDesbloqueado(false);

        toast.success(`Datos cargados: ${c.razon_social || c.nombre_cliente}`);
      } else {
        toast.error('No se encontraron datos para ese RUC');
      }
    } catch (err) {
      console.error('Error buscando RUC:', err);
      toast.error(err.mensajeUsuario || ('Error al consultar RUC: ' + (err.response?.data?.mensaje || err.message)));
    } finally {
      setBuscandoRuc(false);
    }
  }, [setValue, getValues]);

  const handleFormatoImpresionChange = async (e) => {
    const val = e.target.value;
    if (val === '__AGREGAR__') {
      const currentVal = getValues('formato_impresion') || '80mm';
      setValue('formato_impresion', currentVal);

      const { value: formValues } = await Swal.fire({
        title: 'Agregar Nuevo Formato de Impresión',
        html: `
          <div style="text-align: left; font-size: 13px;">
            <label style="display: block; font-weight: bold; margin-bottom: 4px; color: #475569;">Ancho en Milímetros (mm) *</label>
            <input id="swal-val-mm" type="number" class="swal2-input" placeholder="Ej: 60" style="margin-bottom: 12px; width: 100%; box-sizing: border-box;">
            
            <label style="display: block; font-weight: bold; margin-bottom: 4px; color: #475569;">Nombre / Descripción del Formato</label>
            <input id="swal-nombre" type="text" class="swal2-input" placeholder="Ej: 60 mm — Impresora Personalizada" style="width: 100%; box-sizing: border-box;">
          </div>
        `,
        focusConfirm: false,
        showCancelButton: true,
        confirmButtonText: '<i class="fas fa-plus"></i> Agregar Formato',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#9333ea',
        preConfirm: () => {
          const valor_mm = document.getElementById('swal-val-mm')?.value;
          const nombre_formato = document.getElementById('swal-nombre')?.value;
          if (!valor_mm || isNaN(valor_mm) || Number(valor_mm) <= 0) {
            Swal.showValidationMessage('Ingrese un ancho en mm válido (mayor a 0)');
            return false;
          }
          return { valor_mm: parseInt(valor_mm), nombre_formato };
        }
      });

      if (formValues) {
        try {
          const res = await api.post('/configuracion/formatoImpresionInsertar', formValues);
          if (res.data?.success) {
            toast.success(res.data.message || 'Formato agregado correctamente');
            const nuevoCodigo = res.data.data?.codigo_formato || `${formValues.valor_mm}mm`;
            const fiRes = await api.get('/configuracion/formatoImpresionSeleccion');
            if (fiRes.data?.data) {
              setFormatosImpresion(fiRes.data.data);
            }
            setValue('formato_impresion', nuevoCodigo);
          } else {
            toast.error(res.data?.message || 'Error al agregar formato');
          }
        } catch (err) {
          toast.error('Error de conexión al agregar formato');
        }
      }
    }
  };

  if (loading) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-4">
          <i className="fas fa-circle-notch fa-spin text-4xl text-blue-500"></i>
          <span className="text-slate-500 font-medium">Cargando configuración...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 overflow-y-auto bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6 pb-32">

      {/* Cabecera */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200">
        <div className="flex items-center gap-4">
          <div className="h-12 w-12 bg-slate-800 text-white rounded-xl flex items-center justify-center text-xl shadow-sm">
            <i className="fas fa-cog"></i>
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-800 tracking-tight">Configuración del Sistema</h1>
            <p className="text-sm font-medium text-slate-500 mt-0.5">
              Parámetros globales, datos de la empresa y facturación electrónica
            </p>
          </div>
        </div>
      </div>

      {/* Error de carga: se bloquea el guardado para no borrar datos */}
      {loadError && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-start gap-3">
          <i className="fas fa-triangle-exclamation text-red-500 mt-0.5 text-lg"></i>
          <div className="text-sm text-red-800">
            <p className="font-bold">No se pudo cargar la configuración de la empresa</p>
            <p className="mt-1 break-words">{loadError}</p>
            <p className="mt-1 text-red-700/80">
              Por seguridad el botón <strong>Guardar</strong> está deshabilitado: guardar un formulario vacío borraría los datos existentes.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-3 px-3 py-1.5 bg-red-600 text-white text-xs font-bold rounded-lg hover:bg-red-700 transition-colors"
            >
              Recargar página
            </button>
          </div>
        </div>
      )}

      {/* Pestañas */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50/50 px-6 pt-4">
          <nav className="flex space-x-8" aria-label="Tabs">
            <button type="button" onClick={() => setActiveTab('general')}
              className={`py-4 px-1 inline-flex items-center gap-2 border-b-2 font-bold text-sm transition-colors ${
                activeTab === 'general' ? 'border-blue-500 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
              }`}>
              <i className="fas fa-sliders-h text-lg"></i> General
            </button>
            <button type="button" onClick={() => setActiveTab('empresa')}
              className={`py-4 px-1 inline-flex items-center gap-2 border-b-2 font-bold text-sm transition-colors ${
                activeTab === 'empresa' ? 'border-emerald-500 text-emerald-600' : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
              }`}>
              <i className="fas fa-building text-lg"></i> Empresa
            </button>
            <button type="button" onClick={() => setActiveTab('apariencia')}
              className={`py-4 px-1 inline-flex items-center gap-2 border-b-2 font-bold text-sm transition-colors ${
                activeTab === 'apariencia' ? 'border-fuchsia-500 text-fuchsia-600' : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
              }`}>
              <i className="fas fa-palette text-lg"></i> Apariencia
            </button>
            <button type="button" onClick={() => setActiveTab('whatsapp')}
              className={`py-4 px-1 inline-flex items-center gap-2 border-b-2 font-bold text-sm transition-colors ${
                activeTab === 'whatsapp' ? 'border-green-500 text-green-600' : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
              }`}>
              <i className="fab fa-whatsapp text-lg"></i> WhatsApp
            </button>
            <button type="button" onClick={() => setActiveTab('impresiones')}
              className={`py-4 px-1 inline-flex items-center gap-2 border-b-2 font-bold text-sm transition-colors ${
                activeTab === 'impresiones' ? 'border-purple-500 text-purple-600' : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
              }`}>
              <i className="fas fa-print text-lg"></i> Impresiones
            </button>
          </nav>
        </div>

        <div className="p-6">
          {/* eslint-disable-next-line react-hooks/refs -- falso positivo: handleSave es event handler de RHF */}
          <form onSubmit={handleSubmit(handleSave)} className="space-y-6">
            {/* ════ TAB GENERAL ════ */}
            <div className={activeTab === 'general' ? 'grid grid-cols-1 md:grid-cols-2 gap-8' : 'hidden'}>
                <div className="space-y-4">
                  <h2 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2 mb-4">
                    <i className="fas fa-cog text-blue-500 mr-2"></i>Sistema
                  </h2>
                  <div>
                    <label className={labelClass}>Forma de Pago</label>
                    <select {...register('formapago')} className={inputClass}>
                      <option value="">Seleccionar...</option>
                      {formasPago.map(fp => (
                        <option key={fp.id_forma_pago} value={fp.id_forma_pago}>{fp.nombre_forma_pago}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}># Factura</label>
                    <input type="text" {...register('numero_factura')} className={inputClass} placeholder="Solo números" />
                  </div>
                  <div>
                    <label className={labelClass}>Versión</label>
                    <input type="text" {...register('numero_version')} className={inputClass} placeholder="Ej: 1.0.0" />
                  </div>
                  <div>
                    <label className={labelClass}>Tipo Tarifa</label>
                    <select {...register('tipo_tarifa_configuracion')} className={inputClass}>
                      <option value="1">TODOS</option>
                      <option value="0">TARIFA NORMAL</option>
                    </select>
                  </div>
                  <div className="pt-2 border-t border-slate-100 mt-2">
                    <h3 className="text-sm font-bold text-slate-800 mb-3">
                      <i className="fas fa-toggle-on text-amber-600 mr-2"></i>Estado del Sistema
                    </h3>
                    <div className="flex items-center gap-3">
                      <select
                        value={sistemaModo}
                        onChange={(e) => handleModoChange(e.target.value)}
                        disabled={savingModo || esProduccion || user?.rol_usuario !== 5}
                        className="w-full max-w-xs px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-blue-100 focus:border-blue-400 outline-none transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <option value="prueba">🔧 Modo Prueba</option>
                        <option value="produccion">🚀 Producción</option>
                      </select>
                      {savingModo && (
                        <div className="flex items-center gap-2 text-sm text-blue-600">
                          <div className="w-4 h-4 border-2 border-blue-200 border-t-blue-600 rounded-full animate-spin"></div>
                          Guardando...
                        </div>
                      )}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        sistemaModo === 'prueba'
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : 'bg-red-50 text-red-700 border border-red-200'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${
                          sistemaModo === 'prueba' ? 'bg-amber-500' : 'bg-red-500'
                        }`}></span>
                        {sistemaModo === 'prueba' ? 'Los datos son de prueba' : 'Irreversible — No se puede regresar a pruebas'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 mt-2">
                    <h3 className="text-sm font-bold text-slate-800 mb-3">
                      <i className="fas fa-ticket-alt text-blue-600 mr-2"></i>Boletería
                    </h3>
                    <div className="space-y-3">
                      <div className="flex items-start gap-3 p-3 bg-blue-50/60 border border-blue-200 rounded-xl">
                        <input
                          type="checkbox"
                          {...register('descuento_global_boleto')}
                          id="descuento_global_boleto"
                          className="w-4 h-4 text-blue-600 bg-slate-100 border-slate-300 rounded focus:ring-blue-500 mt-0.5 cursor-pointer"
                        />
                        <div>
                          <label htmlFor="descuento_global_boleto" className="text-sm font-bold text-slate-800 cursor-pointer">
                            Habilitar Descuentos Globales en Boletos
                          </label>
                          <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                            Al activar esta opción, cuando se seleccione una tarifa con descuento (ej: 50% 3ra Edad), se mantendrá activa para todos los asientos seleccionados y los que se sigan agregando. Al desactivarla, el descuento se aplica solo al primer asiento y vuelve automáticamente a tarifa Normal.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 bg-blue-50/60 border border-blue-200 rounded-xl">
                        <input
                          type="checkbox"
                          {...register('omitir_confirmacion_boleto')}
                          id="omitir_confirmacion_boleto"
                          className="w-4 h-4 text-blue-600 bg-slate-100 border-slate-300 rounded focus:ring-blue-500 mt-0.5 cursor-pointer"
                        />
                        <div>
                          <label htmlFor="omitir_confirmacion_boleto" className="text-sm font-bold text-slate-800 cursor-pointer">
                            Omitir Mensaje de Confirmación al Guardar Boleto
                          </label>
                          <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                            Al activar esta opción, al presionar 'Guardar Boleto', la venta se registrará directamente sin mostrar la ventana emergente de confirmación previa (modo rápido).
                          </p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 bg-blue-50/60 border border-blue-200 rounded-xl">
                        <input
                          type="checkbox"
                          {...register('permitir_consumidor_final')}
                          id="permitir_consumidor_final"
                          className="w-4 h-4 text-blue-600 bg-slate-100 border-slate-300 rounded focus:ring-blue-500 mt-0.5 cursor-pointer"
                        />
                        <div>
                          <label htmlFor="permitir_consumidor_final" className="text-sm font-bold text-slate-800 cursor-pointer">
                            Mostrar Botón Consumidor Final en Boletos
                          </label>
                          <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                            Al activar esta opción se muestra el botón 'CF' en Nuevo Boleto para vender rápidamente a consumidor final. Al desactivarla, el botón se oculta.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 bg-indigo-50/60 border border-indigo-200 rounded-xl">
                        <input
                          type="checkbox"
                          {...register('retenciones_por_frecuencia')}
                          id="retenciones_por_frecuencia"
                          className="w-4 h-4 text-indigo-600 bg-slate-100 border-slate-300 rounded focus:ring-indigo-500 mt-0.5 cursor-pointer"
                        />
                        <div>
                          <label htmlFor="retenciones_por_frecuencia" className="text-sm font-bold text-slate-800 cursor-pointer">
                            Retenciones por Frecuencias
                          </label>
                          <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                            Habilita en Agencias la configuración de retenciones por ruta y horario/frecuencia. Permite dejar una frecuencia sin retención del porcentaje de comisión o forzar el porcentaje de la agencia, ignorando el porcentaje individual del busero. Si está desactivada, se mantiene el comportamiento actual (porcentaje del busero o de la agencia).
                          </p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 bg-cyan-50/60 border border-cyan-200 rounded-xl">
                        <input
                          type="checkbox"
                          {...register('habilitar_tasas_ttg')}
                          id="habilitar_tasas_ttg"
                          className="w-4 h-4 text-cyan-600 bg-slate-100 border-slate-300 rounded focus:ring-cyan-500 mt-0.5 cursor-pointer"
                        />
                        <div>
                          <label htmlFor="habilitar_tasas_ttg" className="text-sm font-bold text-slate-800 cursor-pointer">
                            Habilitar Tasas TTG (Terminal Guayaquil)
                          </label>
                          <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                            Interruptor general de la tasa de uso de terminal FTTG. Al activarlo, solo las agencias con el check "Generar tasa de terminal (FTTG)" enviarán la tasa y emitirán el QR en cada boleto.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 mt-2">
                    <h3 className="text-sm font-bold text-slate-800 mb-3">
                      <i className="fas fa-box text-emerald-600 mr-2"></i>Guías
                    </h3>
                    <div className="space-y-3">
                      <div className="flex items-start gap-3 p-3 bg-emerald-50/60 border border-emerald-200 rounded-xl">
                        <input
                          type="checkbox"
                          {...register('autocompletar_destinatario_remitente')}
                          id="autocompletar_destinatario_remitente"
                          className="w-4 h-4 text-emerald-600 bg-slate-100 border-slate-300 rounded focus:ring-emerald-500 mt-0.5 cursor-pointer"
                        />
                        <div>
                          <label htmlFor="autocompletar_destinatario_remitente" className="text-sm font-bold text-slate-800 cursor-pointer">
                            Autocompletar Destinatario al Buscar Remitente
                          </label>
                          <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                            Al activar esta opción, al buscar un remitente con envíos previos se carga automáticamente el destinatario del último envío. Al desactivarla, el destinatario debe buscarse manualmente en cada guía.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 mt-2">
                    <h3 className="text-sm font-bold text-slate-800 mb-3">
                      <i className="fas fa-envelope text-sky-600 mr-2"></i>Correo genérico (clientes sin correo)
                    </h3>
                    <div className="space-y-3">
                      <div className="flex items-start gap-3 p-3 bg-sky-50/60 border border-sky-200 rounded-xl">
                        <input
                          type="checkbox"
                          {...register('correo_generico_habilitado')}
                          id="correo_generico_habilitado"
                          className="w-4 h-4 text-sky-600 bg-slate-100 border-slate-300 rounded focus:ring-sky-500 mt-0.5 cursor-pointer"
                        />
                        <div>
                          <label htmlFor="correo_generico_habilitado" className="text-sm font-bold text-slate-800 cursor-pointer">
                            Rellenar automáticamente un correo genérico cuando el cliente no tiene correo
                          </label>
                          <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                            Aplica en Boletería, Encomiendas (guías) y Notas de venta. Al activarlo, si el cliente no tiene correo se llena automáticamente con el correo generado según su identificación. Si lo dejas desactivado, el oficinista igual puede marcar manualmente la casilla "Usar correo genérico" en cada formulario.
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className={labelClass}>Prefijo</label>
                          <input
                            type="text"
                            {...register('correo_generico_prefijo')}
                            className={inputClass}
                            placeholder={CORREO_GENERICO_DEFAULTS.prefijo}
                            maxLength={30}
                          />
                          <p className="text-[10px] text-slate-400 mt-1">Solo letras y números (ej: cliente).</p>
                        </div>
                        <div>
                          <label className={labelClass}>Dominio</label>
                          <input
                            type="text"
                            {...register('correo_generico_dominio')}
                            className={inputClass}
                            placeholder={CORREO_GENERICO_DEFAULTS.dominio}
                            maxLength={100}
                          />
                          <p className="text-[10px] text-slate-400 mt-1">Debe ser un dominio con correo (MX) válido.</p>
                        </div>
                      </div>

                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600">
                        <span className="font-bold text-slate-700">Ejemplo:</span>{' '}
                        <code className="text-sky-700 font-semibold break-all">{ejemploCorreoGenerico}</code>
                        <p className="mt-1 text-slate-500">
                          Se arma con el prefijo, la identificación del cliente (sin guiones ni espacios) y el dominio configurado.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="space-y-4">
                  <h2 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2 mb-4">
                    <i className="fas fa-file-alt text-blue-500 mr-2"></i>Leyendas
                  </h2>
                  <div>
                    <label className={labelClass}>Leyenda Guías</label>
                    <LeyendaEditor
                      value={leyendaGuias || ''}
                      onChange={(valor) => setValue('leyenda', valor, { shouldDirty: true })}
                      placeholder="Texto en las guías de transporte..."
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" {...register('maneja_leyenda')} id="maneja_leyenda" className="w-4 h-4 text-blue-600 bg-slate-100 border-slate-300 rounded focus:ring-blue-500" />
                    <label htmlFor="maneja_leyenda" className="text-sm font-semibold text-slate-700 cursor-pointer">Mostrar en Guías</label>
                  </div>
                  <div>
                    <label className={labelClass}>Leyenda Guías Nota de Venta</label>
                    <LeyendaEditor
                      value={leyendaGuiaNotaVenta || ''}
                      onChange={(valor) => setValue('leyenda_nota_venta', valor, { shouldDirty: true })}
                      placeholder="Texto en las guías de nota de venta..."
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" {...register('maneja_leyenda_nota_venta')} id="maneja_leyenda_nota_venta" className="w-4 h-4 text-blue-600 bg-slate-100 border-slate-300 rounded focus:ring-blue-500" />
                    <label htmlFor="maneja_leyenda_nota_venta" className="text-sm font-semibold text-slate-700 cursor-pointer">Mostrar en Guías Nota de Venta</label>
                  </div>
                  <div>
                    <label className={labelClass}>Leyenda Boletos</label>
                    <LeyendaEditor
                      value={leyendaBoletos || ''}
                      onChange={(valor) => setValue('leyenda_boleteria', valor, { shouldDirty: true })}
                      placeholder="Texto en los boletos..."
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" {...register('maneja_leyenda_boleteria')} id="maneja_leyenda_boleteria" className="w-4 h-4 text-blue-600 bg-slate-100 border-slate-300 rounded focus:ring-blue-500" />
                    <label htmlFor="maneja_leyenda_boleteria" className="text-sm font-semibold text-slate-700 cursor-pointer">Mostrar en Boletos</label>
                  </div>

                  <div className="pt-3 border-t border-slate-100 mt-2">
                    <h2 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2 mb-4">
                      <i className="fas fa-calendar-check text-emerald-500 mr-2"></i>Promesas de Pago
                    </h2>

                    <div className="flex items-start gap-3 p-3 bg-emerald-50/60 border border-emerald-200 rounded-xl">
                      <input
                        type="checkbox"
                        {...register('promesa_pago_habilitado')}
                        id="promesa_pago_habilitado"
                        className="w-4 h-4 text-emerald-600 bg-slate-100 border-slate-300 rounded focus:ring-emerald-500 mt-0.5 cursor-pointer"
                      />
                      <div>
                        <label htmlFor="promesa_pago_habilitado" className="text-sm font-bold text-slate-800 cursor-pointer">
                          Habilitar Promesas de Pago
                        </label>
                        <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                          Permite registrar promesas de la cuota administrativa con una o varias fechas.
                          Mientras la promesa esté vigente no se retiene la cuota.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 mt-3">
                      <div>
                        <label className={labelClass}>Día de corte</label>
                        <input
                          type="number"
                          min="1"
                          max="31"
                          {...register('promesa_pago_dia_corte')}
                          className={inputClass}
                        />
                        <p className="text-[10px] text-slate-400 mt-1">
                          Del 1 al {watch('promesa_pago_dia_corte') || 25} no se retiene; desde el día siguiente sí.
                        </p>
                      </div>
                      <div>
                        <label className={labelClass}>Días de aviso en caja</label>
                        <input
                          type="number"
                          min="0"
                          max="30"
                          {...register('promesa_pago_dias_aviso')}
                          className={inputClass}
                        />
                        <p className="text-[10px] text-slate-400 mt-1">
                          Anticipación con la que aparece en "Promesas por Cobrar".
                        </p>
                      </div>
                      <div>
                        <label className={labelClass}>Máximo de fechas</label>
                        <input
                          type="number"
                          min="1"
                          max="60"
                          {...register('promesa_pago_max_cuotas')}
                          className={inputClass}
                        />
                        <p className="text-[10px] text-slate-400 mt-1">
                          Cantidad máxima de cuotas por promesa.
                        </p>
                      </div>
                      <div>
                        <label className={labelClass}>Tipo de cuota administrativa</label>
                        <select {...register('promesa_pago_tipo_deuda')} className={inputClass}>
                          <option value="">Seleccionar...</option>
                          {tiposDeuda.map((t) => (
                            <option key={t.id_tipo_deuda} value={t.id_tipo_deuda}>{t.nombre}</option>
                          ))}
                        </select>
                        <p className="text-[10px] text-slate-400 mt-1">
                          Tipo de deuda que se controla con la promesa (por defecto Cuota administrativa).
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
            </div>

            {/* ════ TAB EMPRESA (unificado) ════ */}
            <div className={activeTab === 'empresa' ? 'grid grid-cols-1 md:grid-cols-2 gap-8' : 'hidden'}>
                {/* Col 1: Datos principales */}
                <div className="space-y-4">
                  <h2 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2 mb-4">
                    <i className="fas fa-info-circle text-emerald-500 mr-2"></i>Información General
                  </h2>

                  {/* RUC con buscador - ARRIBA DE TODO */}
                  <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-4 -mx-1">
                    <label className={labelClass}>
                      RUC / Cédula
                      <span className="text-[10px] font-normal text-slate-400 ml-2">
                        (Busca y llena datos automáticamente)
                      </span>
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <input
                          type="text"
                          maxLength={15}
                          {...register('ruc_empresa')}
                          className={inputClass + ' pr-8 ' + (rucTieneDatos && !rucDesbloqueado ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : '')}
                          placeholder="Ej: 0190155722001"
                          readOnly={rucTieneDatos && !rucDesbloqueado}
                          onCopy={rucTieneDatos && !rucDesbloqueado ? (e) => e.preventDefault() : undefined}
                        />
                        {rucTieneDatos && !rucDesbloqueado && (
                          <i className="fas fa-lock absolute right-3 top-1/2 -translate-y-1/2 text-amber-400 text-sm"></i>
                        )}
                      </div>

                      {rucTieneDatos && !rucDesbloqueado ? (
                        <button
                          type="button"
                          onClick={() => setRucDesbloqueado(true)}
                          className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-bold transition-all flex items-center gap-1.5 shrink-0 shadow-sm"
                          title="Habilitar búsqueda para actualizar datos"
                        >
                          <i className="fas fa-unlock-alt"></i>
                          <span className="hidden sm:inline">Desbloquear</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleSearchRuc}
                          disabled={buscandoRuc}
                          className="px-3 py-2 bg-indigo-500 hover:bg-indigo-600 disabled:bg-indigo-300 text-white rounded-lg text-sm font-bold transition-all flex items-center gap-1.5 shrink-0 shadow-sm"
                          title="Buscar datos de la empresa por RUC"
                        >
                          {buscandoRuc ? (
                            <i className="fas fa-spinner fa-spin"></i>
                          ) : (
                            <><i className="fas fa-search"></i><span className="hidden sm:inline">Buscar</span></>
                          )}
                        </button>
                      )}
                    </div>
                    {rucTieneDatos && !rucDesbloqueado && (
                      <p className="text-[11px] text-amber-600 font-medium mt-1.5 flex items-center gap-1">
                        <i className="fas fa-check-circle"></i>
                        Datos cargados. Presiona "Desbloquear" para buscar de nuevo.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>Razón Social</label>
                    <input type="text" {...register('razon_social_empresa')} className={inputClass} placeholder="Nombre legal de la empresa" />
                  </div>
                  <div>
                    <label className={labelClass}>Nombre Comercial</label>
                    <input type="text" {...register('nombre_comercial_empresa')} className={inputClass} placeholder="Si está vacío se usa Razón Social" />
                  </div>
                  <div>
                    <label className={labelClass}>Dirección</label>
                    <input type="text" {...register('direccion_empresa')} className={inputClass} placeholder="Dirección fiscal completa" />
                  </div>
                  <div>
                    <label className={labelClass}>Teléfono</label>
                    <input type="text" {...register('telefono_empresa')} className={inputClass} placeholder="Ej: 0987654321" />
                  </div>
                  <div>
                    <label className={labelClass}>Correo</label>
                    <input type="email" {...register('correo_empresa')} className={inputClass} placeholder="correo@empresa.com" />
                  </div>
                  <div>
                    <label className={labelClass}>Actividad Económica</label>
                    <input type="text" {...register('actividad_economica_empresa')} className={inputClass + ' bg-slate-100 text-slate-600'} placeholder="Se carga automáticamente del SRI" readOnly />
                  </div>
                </div>

                {/* Col 2: SRI + Archivos */}
                <div className="space-y-4">
                  <h2 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2 mb-4">
                    <i className="fas fa-file-invoice-dollar text-emerald-500 mr-2"></i>Facturación SRI
                  </h2>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Dir. Matriz</label>
                      <input type="text" {...register('dir_matriz_empresa')} className={inputClass} placeholder="Matriz" />
                    </div>
                    <div>
                      <label className={labelClass}>Dir. Establecimiento</label>
                      <input type="text" {...register('dir_establecimiento_empresa')} className={inputClass} placeholder="Sucursal" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Régimen Fiscal</label>
                      <select {...register('regimen_fiscal')} className={inputClass}>
                        <option value="1">Régimen General</option>
                        <option value="2">RIMPE — Emprendedor</option>
                        <option value="3">RIMPE — Popular</option>
                        <option value="4">Régimen Microempresa</option>
                        <option value="5">RISE — Simplificado</option>
                        <option value="6">Régimen Agropecuario</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Obligado Contab.</label>
                      <select {...register('obligado_contabilidad')} className={inputClass}>
                        <option value="SI">SÍ</option>
                        <option value="NO">NO</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className={labelClass}>Contribuyente Especial</label>
                    <input type="text" {...register('contribuyente_especial')} className={inputClass} placeholder="N° Resolución" />
                  </div>
                  <div>
                    <label className={labelClass}>Leyenda SRI</label>
                    <textarea {...register('leyenda_sri')} rows="2" className={inputClass} placeholder="Ej: Contribuyente Especial" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Ambiente SRI</label>
                      <select {...register('ambiente_sri')} className={inputClass}>
                        <option value="1">Pruebas</option>
                        <option value="2">Producción</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Password P12</label>
                      <input type="password" {...register('password_p12')} className={inputClass} placeholder="Dejar en blanco si no cambia" autoComplete="new-password" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Agente de Retención</label>
                      <select {...register('agente_retencion')} className={inputClass}>
                        <option value="SI">SÍ</option>
                        <option value="NO">NO</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>N° Resolución Agente</label>
                      <input type="text" {...register('resolucion_agente_retencion')} className={inputClass} placeholder="Ej: 1" />
                    </div>
                  </div>
                  <div>
                    <label className={labelClass}>Firma (.p12 / .pfx)</label>
                    <input
                      ref={firmaInputRef}
                      type="file"
                      accept=".p12,.pfx"
                      className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer"
                      onChange={(e) => {
                        const file = e.target.files[0];
                        if (file) setFirmaFile(file);
                        else setFirmaFile(null);
                      }}
                    />
                    {configData.password_p12 !== undefined && (
                      <p className="text-xs text-slate-400 mt-1">Ya existe una firma cargada. Sube una nueva para reemplazarla.</p>
                    )}
                  </div>
                  <div className="pt-4 border-t border-slate-100">
                    <h2 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2 mb-4">
                      <i className="fas fa-image text-emerald-500 mr-2"></i>Logo de la Empresa
                    </h2>
                    <div className="flex items-start gap-6">
                      <div className="flex-shrink-0">
                        {logoPreview ? (
                          <img src={logoPreview} alt="Logo" className="w-24 h-24 object-contain border border-slate-200 rounded-lg p-1 bg-white" />
                        ) : (
                          <div className="w-24 h-24 border-2 border-dashed border-slate-300 rounded-lg flex items-center justify-center text-slate-400 bg-slate-50">
                            <i className="fas fa-image text-3xl"></i>
                          </div>
                        )}
                      </div>
                      <div className="flex-1 space-y-2">
                        <label className={labelClass}>Seleccionar archivo</label>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/jpg"
                          className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer"
                          onChange={(e) => {
                            const file = e.target.files[0];
                            if (file) {
                              setLogoFile(file);
                              const reader = new FileReader();
                              reader.onload = (evt) => setLogoPreview(evt.target.result);
                              reader.readAsDataURL(file);
                            }
                          }}
                        />
                        <p className="text-xs text-slate-400">Formatos: PNG, JPG. Se redimensionará automáticamente.</p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 pt-4 border-t border-slate-100">
                    <label className={labelClass}>Autorización SRI</label>
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center gap-2 p-2 bg-emerald-50/60 border border-emerald-200 rounded-lg">
                        <input type="checkbox" {...register('ejecutar_job_sri_automatico')} id="ejecutar_job_sri_automatico" className="w-4 h-4 text-emerald-600 bg-slate-100 border-slate-300 rounded focus:ring-emerald-500" />
                        <div>
                          <label htmlFor="ejecutar_job_sri_automatico" className="text-sm font-bold text-slate-800 cursor-pointer">Habilitar Job Automático Programado (SRI)</label>
                          <p className="text-[11px] text-slate-500">Procesa periódicamente comprobantes pendientes en segundo plano.</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          {...register('autorizar_factura_sri')}
                          id="autorizar_factura_sri"
                          className="w-4 h-4 text-emerald-600 bg-slate-100 border-slate-300 rounded focus:ring-emerald-500"
                        />
                        <label
                          htmlFor="autorizar_factura_sri"
                          className="text-sm font-semibold text-slate-700 cursor-pointer"
                        >
                          Autorizar Guías inmediatamente al guardar
                        </label>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          {...register('autorizar_boleto_sri')}
                          id="autorizar_boleto_sri"
                          className="w-4 h-4 text-emerald-600 bg-slate-100 border-slate-300 rounded focus:ring-emerald-500"
                        />
                        <label
                          htmlFor="autorizar_boleto_sri"
                          className="text-sm font-semibold text-slate-700 cursor-pointer"
                        >
                          Autorizar Boletos inmediatamente al guardar
                        </label>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={async () => {
                          const tId = toast.loading('Ejecutando proceso masivo SRI...');
                          try {
                            const res = await api.post('/factura/ejecutarJobSRI');
                            if (res.data?.success) {
                              toast.success(`Job SRI completado. Facturas procesadas: ${res.data.facturasProcesadas}, Boletos procesados: ${res.data.boletosProcesados}`, { id: tId, duration: 6000 });
                              cargarHistorialJob();
                            } else {
                              toast.error(`Error en Job SRI: ${res.data?.message}`, { id: tId });
                            }
                          } catch (err) {
                            toast.error(`Error al ejecutar Job SRI: ${err.message}`, { id: tId });
                          }
                        }}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all flex items-center gap-2 shadow-sm"
                      >
                        <i className="fas fa-sync-alt"></i>
                        Ejecutar Job Horario SRI Ahora
                      </button>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Procesa y envía inmediatamente todas las facturas y boletos pendientes al SRI sin esperar a la hora automática.
                      </p>
                    </div>

                    {/* Tabla Historial de Trabajos Automáticos */}
                    <div className="mt-6 pt-4 border-t border-slate-200">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                          <i className="fas fa-history text-slate-500 mr-1.5"></i> Historial de Trabajos Automáticos (SRI)
                        </h3>
                        <button
                          type="button"
                          onClick={() => cargarHistorialJob()}
                          className="text-xs font-semibold text-emerald-600 hover:text-emerald-800 transition-colors"
                        >
                          <i className="fas fa-redo-alt mr-1"></i> Actualizar
                        </button>
                      </div>

                      {historialJob.length === 0 ? (
                        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-center text-xs text-slate-400">
                          No hay registros de trabajos automáticos aún.
                        </div>
                      ) : (
                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-100 text-slate-600 font-bold uppercase text-[10px]">
                              <tr>
                                <th className="px-3 py-2">Fecha / Hora</th>
                                <th className="px-3 py-2">Tipo</th>
                                <th className="px-3 py-2 text-center">Facturas (Aut / Rech)</th>
                                <th className="px-3 py-2 text-center">Boletos (Aut / Rech)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white">
                              {historialJob.map((item) => (
                                <tr key={item.id_job_run} className="hover:bg-slate-50">
                                  <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                                    {(() => {
                                      if (!item.fecha_ejecucion) return '-';
                                      const str = String(item.fecha_ejecucion);
                                      if (!str.includes('Z') && !str.includes('+') && !str.includes('T')) {
                                        const parts = str.split(' ');
                                        if (parts.length === 2) {
                                          const [yy, mm, dd] = parts[0].split('-');
                                          const [hh, min, ss] = parts[1].split(':');
                                          if (yy && mm && dd && hh && min) {
                                            const dLocal = new Date(Number(yy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(ss || 0));
                                            return dLocal.toLocaleString('es-EC');
                                          }
                                        }
                                      }
                                      const d = new Date(str);
                                      return !isNaN(d.getTime())
                                        ? d.toLocaleString('es-EC', { timeZone: 'America/Guayaquil' })
                                        : str;
                                    })()}
                                  </td>
                                  <td className="px-3 py-2">
                                    <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                                      item.tipo_ejecucion === 'MANUAL' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700'
                                    }`}>
                                      {item.tipo_ejecucion}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 text-center">
                                    <span className="text-emerald-600 font-bold">{item.facturas_autorizadas}</span>
                                    <span className="text-slate-400 mx-1">/</span>
                                    <span className="text-rose-600 font-bold">{item.facturas_rechazadas}</span>
                                    <span className="text-slate-400 text-[10px] ml-1">({item.facturas_procesadas} tot)</span>
                                  </td>
                                  <td className="px-3 py-2 text-center">
                                    <span className="text-emerald-600 font-bold">{item.boletos_autorizados}</span>
                                    <span className="text-slate-400 mx-1">/</span>
                                    <span className="text-rose-600 font-bold">{item.boletos_rechazados}</span>
                                    <span className="text-slate-400 text-[10px] ml-1">({item.boletos_procesados} tot)</span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 pt-4 border-t border-slate-100">
                    <label className={labelClass}>IVA en Guías</label>
                    <div className="flex items-center gap-3">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input type="checkbox" {...register('cobrar_iva_guia')} className="sr-only peer" />
                        <div className="w-14 h-7 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-emerald-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-emerald-500"></div>
                      </label>
                      <div>
                        <p className="text-sm font-semibold text-slate-700">Cobrar IVA en Guías</p>
                        <p className="text-xs text-slate-400">Cuando está desactivado, el IVA se fuerza a 0 en todas las guías</p>
                      </div>
                    </div>
                  </div>
                </div>
            </div>

            {/* ════ TAB IMPRESIONES ════ */}
            <div className={activeTab === 'impresiones' ? 'grid grid-cols-1 md:grid-cols-2 gap-8' : 'hidden'}>
                <div className="space-y-6">
                  <h2 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2 mb-4">
                    <i className="fas fa-print text-purple-500 mr-2"></i>Configuración de Impresiones
                  </h2>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex items-center justify-between">
                      <div className="flex items-start gap-4">
                        <div className={`p-3 rounded-full ${configData?.imprimir_boucher_guia === false ? 'bg-slate-100 text-slate-500' : 'bg-purple-50 text-purple-500'}`}>
                          <i className="fas fa-copy text-2xl"></i>
                        </div>
                        <div>
                          <h3 className="text-base font-bold text-slate-800 mb-1">
                            Imprimir Hojas Extras (Boucher Guía)
                          </h3>
                          <p className="text-sm text-slate-500 max-w-sm leading-relaxed">
                            Activa o desactiva la impresión de hojas extra por cada bulto al imprimir guías y notas de venta.
                          </p>
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer ml-4">
                        <input type="checkbox" {...register('imprimir_boucher_guia')} className="sr-only peer" />
                        <div className="w-14 h-7 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-purple-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-purple-500"></div>
                      </label>
                    </div>
                  </div>

                  {/* Formato de Impresión Térmica */}
                  <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex items-start gap-4">
                      <div className="p-3 bg-purple-50 text-purple-600 rounded-full">
                        <i className="fas fa-receipt text-2xl"></i>
                      </div>
                      <div className="flex-1">
                        <h3 className="text-base font-bold text-slate-800 mb-1">
                          Formato de Impresión Térmica
                        </h3>
                        <p className="text-sm text-slate-500 max-w-md leading-relaxed mb-4">
                          Define el ancho de papel (en mm) utilizado por tus impresoras térmicas de tickets, guías y reportes.
                        </p>

                        <div className="space-y-4">
                          <div>
                            <label className={labelClass}>Seleccionar Ancho de Papel (mm)</label>
                            <select
                              {...register('formato_impresion', {
                                onChange: (e) => handleFormatoImpresionChange(e)
                              })}
                              className={inputClass + ' font-medium text-slate-700 bg-white border-slate-300'}
                            >
                              {formatosImpresion.length > 0 ? (
                                formatosImpresion.map((f) => (
                                  <option key={f.id_formato_impresion} value={f.codigo_formato}>
                                    {f.nombre_formato}
                                  </option>
                                ))
                              ) : (
                                <>
                                  <option value="80mm">80 mm — Estándar Térmico (Recomendado)</option>
                                  <option value="72mm">72 mm — Área útil 80mm</option>
                                  <option value="58mm">58 mm — Térmica Compacta (Ticket POS)</option>
                                  <option value="56mm">56 mm — Ancho angosto</option>
                                  <option value="48mm">48 mm — Mini Ticket</option>
                                </>
                              )}
                              <option value="__AGREGAR__" className="font-bold text-purple-700 bg-purple-50">
                                ➕ Agregar Nuevo Formato...
                              </option>
                            </select>
                          </div>

                          <div className="p-3 bg-purple-50/50 border border-purple-100 rounded-lg flex items-center justify-between text-xs font-semibold text-purple-700">
                            <span className="flex items-center gap-1.5">
                              <i className="fas fa-check-circle text-purple-500"></i>
                              Se aplicará a guías, notas de venta, boletos y reportes térmicos.
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
            </div>

            {/* ════ TAB APARIENCIA ════ */}
            <div className={activeTab === 'apariencia' ? 'grid grid-cols-1 lg:grid-cols-2 gap-8' : 'hidden'}>
                <div className="space-y-5">
                  <h2 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2 mb-4">
                    <i className="fas fa-palette text-fuchsia-500 mr-2"></i>Colores del layout
                  </h2>
                  <p className="text-sm text-slate-500 leading-relaxed">
                    Personalice el color de fondo del menú lateral y de la barra superior. El texto y los íconos se ajustan
                    automáticamente entre claro y oscuro para mantener la legibilidad.
                  </p>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <label className={labelClass} htmlFor="color_sidebar">Color del sidebar (menú lateral)</label>
                    <div className="flex items-center gap-3">
                      <input
                        id="color_sidebar"
                        type="color"
                        {...register('color_sidebar', {
                          onChange: (e) => previsualizarColores({ sidebar: e.target.value }),
                        })}
                        className="h-11 w-16 p-1 bg-white border border-slate-200 rounded-lg cursor-pointer"
                      />
                      <span className="font-mono text-xs font-bold text-slate-600 uppercase">{colorSidebarPreview}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {PRESETS_COLOR_SIDEBAR.map((color) => (
                        <button
                          key={color}
                          type="button"
                          title={color}
                          onClick={() => seleccionarColor('color_sidebar', color)}
                          className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                            String(colorSidebarPreview).toLowerCase() === color ? 'border-fuchsia-500' : 'border-white shadow'
                          }`}
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <label className={labelClass} htmlFor="color_header">Color del header (barra superior)</label>
                    <div className="flex items-center gap-3">
                      <input
                        id="color_header"
                        type="color"
                        {...register('color_header', {
                          onChange: (e) => previsualizarColores({ header: e.target.value }),
                        })}
                        className="h-11 w-16 p-1 bg-white border border-slate-200 rounded-lg cursor-pointer"
                      />
                      <span className="font-mono text-xs font-bold text-slate-600 uppercase">{colorHeaderPreview}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {PRESETS_COLOR_HEADER.map((color) => (
                        <button
                          key={color}
                          type="button"
                          title={color}
                          onClick={() => seleccionarColor('color_header', color)}
                          className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                            String(colorHeaderPreview).toLowerCase() === color ? 'border-fuchsia-500' : 'border-slate-200 shadow'
                          }`}
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                    <i className="fas fa-circle-info text-amber-500 mt-0.5"></i>
                    <p className="text-[11px] text-amber-800 leading-relaxed">
                      Los cambios se previsualizan al instante y quedan guardados al presionar
                      <strong> Guardar Configuración</strong>.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setValue('color_sidebar', APARIENCIA_DEFAULT.sidebar, { shouldDirty: true });
                      setValue('color_header', APARIENCIA_DEFAULT.header, { shouldDirty: true });
                      aplicarApariencia(APARIENCIA_DEFAULT);
                    }}
                    className="px-4 py-2 text-xs font-bold text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <i className="fas fa-rotate-left mr-2"></i>Restablecer colores predeterminados
                  </button>
                </div>

                <div>
                  <h2 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2 mb-4">
                    <i className="fas fa-eye text-slate-500 mr-2"></i>Vista previa
                  </h2>
                  <div className="rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                    <div className="flex min-h-[220px]" style={{ backgroundColor: paletaPreview.sidebar.bg }}>
                      <div className="w-36 p-2 space-y-1 border-r" style={{ borderColor: paletaPreview.sidebar.border }}>
                        <div
                          className="h-9 rounded-lg flex items-center justify-center text-[11px] font-black uppercase tracking-wider"
                          style={{ backgroundColor: paletaPreview.sidebar.brandBg, color: paletaPreview.sidebar.fg }}
                        >
                          Easysplus
                        </div>
                        <div
                          className="h-7 rounded-md flex items-center gap-2 px-2 text-[10px] font-semibold"
                          style={{ backgroundColor: paletaPreview.sidebar.activeBg, color: paletaPreview.sidebar.activeFg }}
                        >
                          <i className="fas fa-home text-[9px]"></i> Inicio
                        </div>
                        {['Guías', 'Caja', 'Reportes'].map((item) => (
                          <div
                            key={item}
                            className="h-7 rounded-md flex items-center gap-2 px-2 text-[10px] font-medium"
                            style={{ color: paletaPreview.sidebar.fgMuted }}
                          >
                            <i className="fas fa-angle-right text-[9px]"></i> {item}
                          </div>
                        ))}
                      </div>
                      <div className="flex-1 flex flex-col">
                        <div
                          className="h-11 px-3 flex items-center justify-between border-b"
                          style={{ backgroundColor: paletaPreview.header.bg, borderColor: paletaPreview.header.border }}
                        >
                          <span className="text-[11px] font-bold" style={{ color: paletaPreview.header.fg }}>Easysplus</span>
                          <span className="text-[10px] font-semibold" style={{ color: paletaPreview.header.fgMuted }}>Usuario</span>
                        </div>
                        <div className="flex-1 bg-slate-50 p-3 space-y-2">
                          <div className="h-3 w-2/3 bg-white rounded border border-slate-200"></div>
                          <div className="h-3 w-1/2 bg-white rounded border border-slate-200"></div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
            </div>

            {/* ════ TAB WHATSAPP ════ */}
            <div className={activeTab === 'whatsapp' ? 'grid grid-cols-1 md:grid-cols-2 gap-8' : 'hidden'}>
                <div className="space-y-6">
                  <h2 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2 mb-4">
                    <i className="fab fa-whatsapp text-green-500 mr-2"></i>Configuración de WhatsApp
                  </h2>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex items-center justify-between">
                      <div className="flex items-start gap-4">
                        <div className={`p-3 rounded-full ${configData?.enviar_whatsapp === false ? 'bg-red-50 text-red-500' : 'bg-green-50 text-green-500'}`}>
                          <i className={`fab fa-whatsapp text-2xl`}></i>
                        </div>
                        <div>
                          <h3 className="text-base font-bold text-slate-800 mb-1">
                            Envío Automático de WhatsApp
                          </h3>
                          <p className="text-sm text-slate-500 max-w-sm leading-relaxed">
                            Activa o desactiva el envío automático de notificaciones de guías, notas de venta y boletos a los clientes.
                          </p>
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer ml-4">
                        <input type="checkbox" {...register('enviar_whatsapp')} className="sr-only peer" />
                        <div className="w-14 h-7 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-green-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-green-500"></div>
                      </label>
                    </div>
                  </div>

                  <h2 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2 mb-4 mt-8">
                    <i className="fas fa-paper-plane text-slate-500 mr-2"></i>Enviar Mensaje de Prueba
                  </h2>

                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-sm text-slate-600 mb-4">
                    <i className="fas fa-info-circle mr-2"></i>
                    El servidor proxy envía la solicitud a <code className="text-xs bg-slate-200 px-1 py-0.5 rounded text-slate-800">https://whatsappnotif.easysplus.com/</code>
                  </div>

                  <WhatsAppTestForm />
                </div>

                <div className="space-y-4">
                  <h2 className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-2 mb-4">
                    <i className="fas fa-clock text-slate-500 mr-2"></i>Últimos Envíos
                  </h2>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-6 text-center text-sm text-slate-400">
                    <i className="fas fa-history text-2xl mb-2 block opacity-50"></i>
                    Los mensajes enviados aparecerán aquí durante la sesión
                  </div>
                </div>
            </div>

            {/* Acciones */}
            <div className="flex justify-end pt-6 border-t border-slate-200 mt-8">
              <button
                type="submit"
                disabled={savingConfig || !configCargada}
                title={!configCargada ? 'La configuración no se cargó correctamente' : undefined}
                className="px-6 py-2.5 bg-slate-800 text-white font-bold rounded-xl shadow-md shadow-slate-200 hover:bg-slate-700 hover:shadow-lg hover:-translate-y-0.5 transition-all flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-md"
              >
                {savingConfig ? (
                  <>
                    <i className="fas fa-circle-notch fa-spin"></i>
                    <span>Guardando configuración...</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-save"></i>
                    <span>Guardar Configuración</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
    </div>
  );
};
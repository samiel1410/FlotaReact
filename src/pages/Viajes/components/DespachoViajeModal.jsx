import React, { useState, useEffect, useMemo, useRef } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../../config/axios';
import ViajesService from '../../../services/viajes.service';
import { buildPdfUrl } from '../../../utils/pdfUrlUtils';
import { useAuth } from '../../../context/AuthContext';
import { OperacionesService } from '../../../services/operaciones.service';
import { MediosPagoEditor, limpiarMedio, validarMediosLocal, fmtMoney, pagoMultipleHabilitado } from '../../../components/operaciones/MediosPagoEditor';
import { DespachoAjustesDespacho } from './despacho/DespachoAjustesDespacho';

// Margen para centavos de redondeo (venta por cabecera vs. suma de detalles).
// Debe coincidir con el que valida el backend en despacharViajesClases.
const TOLERANCIA_ENTREGA = 0.05;
const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

const ajustesIniciales = () => ({
  devolucion: { monto: '', motivo: '', autoriza: '' },
  egresos: [],
});

export const DespachoViajeModal = ({ trip, onClose }) => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [buses, setBuses] = useState([]);
  const [personal, setPersonal] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [detalle, setDetalle] = useState(null);

  const [form, setForm] = useState({
    id_viaje: trip?.id_viajes || '',
    codigo_viaje: trip?.id_viajes || '',
    nombre_ruta: trip?.nombre_ruta || '',
    id_ruta: trip?.id_ruta || '',
    fecha_salida: trip?.fecha_viaje || new Date().toISOString().split('T')[0],
    hora_salida: trip?.hora_salida || '',
    bus_disco: '',
    nombre_chofer: '',
    nombre_auxiliar: '',
    tarifa: '',
    metodo_pago: '',
    numero_comprobante: '',
    imagen_comprobante: '',
    recorrido: '',
    motivo: '',
    aprobado: '',
  });

  const [ajustes, setAjustes] = useState(ajustesIniciales);
  // «Retener todo (100%)»: decisión manual del despacho; el excedente queda
  // como saldo a favor del socio/bus.
  const [retenerTodo, setRetenerTodo] = useState(false);
  const [mediosPago, setMediosPago] = useState([]);
  const [configPago, setConfigPago] = useState({ pago_multiple_habilitado: 1, transferencia_comprobante_obligatorio: 1 });
  const [recalculandoRetencion, setRecalculandoRetencion] = useState(false);

  // Neto que debe entregar la oficina en este turno. Es el mínimo permitido:
  // el oficinista puede entregar más, pero nunca menos.
  const entregaEsperada = useMemo(() => {
    if (retenerTodo) return 0;
    const misValores = detalle?.valores?.sucursal_usuario || {};
    const pendiente = detalle?.despacho_pendiente;
    const valor = (pendiente?.hay_pendientes ? pendiente.entrega : null)
      ?? misValores.entrega
      ?? detalle?.valores?.entrega
      ?? 0;
    return round2(Math.max(0, parseFloat(valor) || 0));
  }, [detalle, retenerTodo]);

  // Retención del turno: techo de la devolución autorizada.
  const retencionDisponible = useMemo(() => {
    const misValores = detalle?.valores?.sucursal_usuario || {};
    const pendiente = detalle?.despacho_pendiente;
    if (retenerTodo) {
      return round2(Math.max(0, parseFloat(pendiente?.boletos ?? misValores.boletos ?? 0) || 0));
    }
    const valor = (pendiente?.hay_pendientes ? pendiente.retencion : null)
      ?? misValores.retencion_aplicada
      ?? detalle?.valores?.retencion
      ?? 0;
    return round2(Math.max(0, parseFloat(valor) || 0));
  }, [detalle, retenerTodo]);

  const devolucionMonto = round2(Math.max(0, parseFloat(ajustes.devolucion.monto) || 0));
  const totalEgresos = round2(
    (ajustes.egresos || []).reduce((s, e) => s + (parseFloat(e?.monto) || 0), 0)
  );
  // Neto real que recibe el conductor: base + devolución autorizada - egresos.
  const netoAjustado = round2(Math.max(0, entregaEsperada + devolucionMonto - totalEgresos));

  const montoEntrega = parseFloat(form.tarifa);
  const montoIngresado = Number.isFinite(montoEntrega) && montoEntrega >= 0;
  const idOperador = String(user?.id_usuario ?? user?.id ?? '');
  const entregaIncompleta = Boolean(detalle) && montoIngresado && montoEntrega + TOLERANCIA_ENTREGA < netoAjustado;
  const entregaExtra = Boolean(detalle) && montoIngresado && montoEntrega - TOLERANCIA_ENTREGA > netoAjustado;
  const autorizacionValida = Boolean(form.aprobado) && String(form.aprobado) !== idOperador;
  const faltaAutorizacion = entregaExtra && !autorizacionValida;
  const validacionMedios = validarMediosLocal(mediosPago, configPago);
  const requiereMedios = netoAjustado > 0.009;
  const pagoCompleto = requiereMedios ? validacionMedios.ok : true;

  // Al cambiar los ajustes, el monto a entregar se sincroniza con el neto.
  // Si cambia el neto, los medios ya digitados quedan obsoletos: se limpian
  // para que el editor vuelva a iniciar con el nuevo monto a entregar.
  const ultimoNetoAjustado = useRef(null);
  useEffect(() => {
    if (!detalle) return;
    if (ultimoNetoAjustado.current === netoAjustado) return;
    const esPrimeraCarga = ultimoNetoAjustado.current === null;
    ultimoNetoAjustado.current = netoAjustado;
    setForm((f) => ({ ...f, tarifa: netoAjustado.toFixed(2) }));
    if (!esPrimeraCarga) setMediosPago([]);
  }, [netoAjustado, detalle]);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [bRes, pRes, uRes] = await Promise.all([
          ViajesService.getBuses(),
          ViajesService.getPersonal({ limit: 9999 }),
          ViajesService.getUsuarios(),
        ]);
        if (bRes.success) setBuses(bRes.data);
        if (pRes.success) setPersonal(pRes.data);
        if (uRes.success) setUsuarios(uRes.data);
        OperacionesService.getConfiguracion().then((cfg) => { if (cfg.success && cfg.data) setConfigPago(cfg.data); }).catch(() => {});

        // Cargar detalle del viaje si está disponible
        if (trip?.id_viajes) {
          const detailRes = await ViajesService.getTripDetail(trip.id_viajes);
          if (detailRes.success) {
            setDetalle(detailRes.data);
            setForm(f => ({
              ...f,
              bus_disco: detailRes.data?.unidad?.id || '',
              nombre_chofer: detailRes.data?.conductor?.id || '',
              nombre_auxiliar: detailRes.data?.auxiliar?.id || '',
              tarifa: detailRes.data?.valores?.sucursal_usuario?.entrega ?? detailRes.data?.valores?.entrega ?? '',
            }));
          }
        }
      } catch (e) { console.error('Error loading combos:', e); }
    };
    loadData();
  }, [trip]);

  const handleActualizarBus = async () => {
    if (!form.bus_disco || !form.nombre_chofer || !form.nombre_auxiliar) {
      toast.error('Debe seleccionar bus, chofer y auxiliar');
      return;
    }
    setLoading(true);
    try {
      const res = await ViajesService.changeBusTrip({
        id_viaje: form.id_viaje,
        id_bus: form.bus_disco,
        id_chofer: form.nombre_chofer,
        id_auxiliar: form.nombre_auxiliar,
      });
      if (res.success) toast.success('Bus actualizado correctamente');
      else toast.error(res.message);
    } catch (e) { toast.error('Error al actualizar bus'); }
    finally { setLoading(false); }
  };

  const handleRetenerTodoChange = async (checked) => {
    if (loading || recalculandoRetencion) return;
    setRetenerTodo(checked);
    if (!trip?.id_viajes) return;
    setRecalculandoRetencion(true);
    try {
      const detailRes = await ViajesService.getTripDetail(trip.id_viajes, null, checked);
      if (detailRes.success) {
        setDetalle(detailRes.data);
      } else {
        setRetenerTodo(!checked);
        toast.error(detailRes.message || 'No se pudo recalcular el despacho');
      }
    } catch (e) {
      console.error('No se pudo recalcular el despacho con retener todo:', e);
      setRetenerTodo(!checked);
      toast.error('No se pudo recalcular el despacho');
    } finally {
      setRecalculandoRetencion(false);
    }
  };

  const handleDespachar = async () => {
    if (recalculandoRetencion) {
      toast.error('Espere a que termine de recalcularse la retención');
      return;
    }
    if (requiereMedios && !validacionMedios.ok) {
      toast.error(validacionMedios.error || 'Complete los medios de pago del dinero entregado');
      return;
    }
    const monto = parseFloat(form.tarifa);
    if (!Number.isFinite(monto) || monto < 0) {
      toast.error('Ingrese el dinero que entrega el oficinista');
      return;
    }
    // Ajustes autorizados: devolución de retención (motivo + quién autoriza)
    // y egresos pagados por la oficina.
    if (devolucionMonto > retencionDisponible + 0.009) {
      toast.error(`La devolución no puede superar la retención del turno ($${retencionDisponible.toFixed(2)})`);
      return;
    }
    if (devolucionMonto > 0) {
      if (String(ajustes.devolucion.motivo || '').trim().length < 3) {
        toast.error('Ingrese el motivo de la devolución de retención');
        return;
      }
      if (!ajustes.devolucion.autoriza) {
        toast.error('Seleccione quién autorizó la devolución de retención');
        return;
      }
      if (String(ajustes.devolucion.autoriza) === idOperador) {
        toast.error('La devolución debe ser autorizada por otro usuario');
        return;
      }
    }
    for (const egreso of ajustes.egresos) {
      const montoEgreso = parseFloat(egreso.monto) || 0;
      const motivoEgreso = String(egreso.motivo || '').trim();
      if (montoEgreso <= 0 && !motivoEgreso) continue;
      if (montoEgreso <= 0) {
        toast.error('Ingrese el monto de cada egreso');
        return;
      }
      if (motivoEgreso.length < 3) {
        toast.error('Describa el motivo de cada egreso');
        return;
      }
    }
    if (entregaEsperada + devolucionMonto - totalEgresos < -0.05) {
      toast.error('Los egresos superan el dinero disponible para entregar al conductor');
      return;
    }
    // Mismas reglas que valida el backend: nunca menos que el neto del turno
    // (con devoluciones y egresos) y, si entrega más, autorización de otro usuario.
    if (detalle && monto + TOLERANCIA_ENTREGA < netoAjustado) {
      toast.error(`No puede entregar menos de $${netoAjustado.toFixed(2)} (neto del turno con ajustes)`);
      return;
    }
    if (detalle && monto - TOLERANCIA_ENTREGA > netoAjustado) {
      if (!form.aprobado) {
        toast.error(`Para entregar más de $${netoAjustado.toFixed(2)} seleccione quién autoriza`);
        return;
      }
      if (String(form.aprobado) === idOperador) {
        toast.error('La autorización debe ser de otro usuario, no del que despacha');
        return;
      }
    }
    setLoading(true);
    try {
      // Usar el endpoint v1 (POST /viajes/despacharViajes) que soporta tarifa, motivo, aprobado, etc.
      const esTransferenciaLegacy = mediosPago.some((m) => m.tipo === 'TRANSFERENCIA');
      const transferenciaPrincipal = mediosPago.find((m) => m.tipo === 'TRANSFERENCIA');
      const metodoLegacy = requiereMedios && esTransferenciaLegacy ? 'TRANSFERENCIA' : 'EFECTIVO';
      const res = await api.post('/viajes/despacharViajes', {
        codigo_viaje: form.id_viaje,
        // El <select> usa id_buses como valor; se envía también como id_bus
        // para que el backend no lo confunda con un número de disco.
        id_bus: form.bus_disco,
        bus_disco: form.bus_disco,
        nombre_chofer: form.nombre_chofer,
        nombre_auxiliar: form.nombre_auxiliar,
        tarifa: monto.toFixed(2),
        motivo: form.motivo || '',
        aprobado: form.aprobado || '',
        id_ruta: form.id_ruta,
        fecha_salida: form.fecha_salida,
        hora_salida: form.hora_salida,
        recorrido: form.recorrido || '',
        metodo_pago: metodoLegacy,
        numero_comprobante: metodoLegacy === 'TRANSFERENCIA' ? String(transferenciaPrincipal?.numero_comprobante || '').trim() : '',
        imagen_comprobante: metodoLegacy === 'TRANSFERENCIA' ? String(transferenciaPrincipal?.archivo || '') : '',
        retener_todo: retenerTodo,
        devolucion: {
          monto: devolucionMonto,
          motivo: String(ajustes.devolucion.motivo || '').trim(),
          id_usuario_autoriza: parseInt(ajustes.devolucion.autoriza, 10) || 0,
        },
        egresos: (ajustes.egresos || [])
          .map((e) => ({
            monto: round2(parseFloat(e.monto) || 0),
            motivo: String(e.motivo || '').trim(),
          }))
          .filter((e) => e.monto > 0),
      });
      if (res.data?.success) {
        const idDespachoNuevo = res.data?.data?.idDespacho || res.data?.data?.id_despacho;
        if (requiereMedios && idDespachoNuevo && pagoMultipleHabilitado(configPago)) {
          const pagoRes = await OperacionesService.registrarMediosDespacho({
            id_despacho: idDespachoNuevo,
            medios: mediosPago.map(limpiarMedio),
            observacion: 'Pago del dinero entregado en el despacho',
          });
          if (!pagoRes.success) {
            toast.error(`Despacho registrado, pero no se registraron los medios de pago: ${pagoRes.message || 'error desconocido'}`, { duration: 9000 });
          }
        }
        toast.success('Viaje despachado exitosamente');
        // Abrir PDF de despacho y PDF de listado de pasajeros
        const baseUrl = import.meta.env.VITE_URL_BASE || window.location.origin;
        const nombreUsuario = user?.nombre_usuario || user?.nombre || user?.username || '';
        const paramsDespacho = idDespachoNuevo
          ? `id_despacho=${idDespachoNuevo}&id_viajes=${form.id_viaje}`
          : `id_viajes=${form.id_viaje}`;
        const idUsuario = user?.id_usuario ? `&id_usuario=${user.id_usuario}` : '';
        window.open(baseUrl + buildPdfUrl(`/php/despachoViajePdf.php?${paramsDespacho}&usuario=${encodeURIComponent(nombreUsuario)}${idUsuario}`), '_blank');
        // La lista se imprime con el mismo despacho/corte: si no, mostraba toda
        // la venta del viaje (otras oficinas y turnos) y no cuadraba con la hoja.
        const paramsPasajeros = idDespachoNuevo
          ? `id_despacho=${idDespachoNuevo}&id_viaje=${form.id_viaje}`
          : `id_viaje=${form.id_viaje}`;
        window.open(baseUrl + buildPdfUrl(`/php/imprimirPasajeros.php?${paramsPasajeros}&usuario=${encodeURIComponent(nombreUsuario)}${idUsuario}`), '_blank');
        onClose(true);
      } else {
        toast.error(res.data?.message || 'Error al despachar');
      }
    } catch (e) {
      toast.error(e.response?.data?.message || 'Error al despachar viaje');
    }
    finally { setLoading(false); }
  };

  const inputCls = 'w-full h-9 px-3 text-xs font-semibold border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none bg-white transition-all';
  const labelCls = 'block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <style>{`@keyframes fadeIn { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }`}</style>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden" style={{ animation: 'fadeIn 0.2s ease-out' }}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 bg-purple-100 text-purple-600 rounded-xl flex items-center justify-center">
              <i className="fas fa-shipping-fast"></i>
            </div>
            <div>
              <h2 className="text-base font-black text-slate-800">Despacho Viaje #{trip?.id_viajes}</h2>
              <p className="text-[10px] font-bold text-slate-400">{trip?.nombre_ruta || ''}</p>
            </div>
          </div>
          <button onClick={onClose} className="h-8 w-8 rounded-lg hover:bg-slate-200 text-slate-400 transition-colors">
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-6 space-y-4">
          {/* Info del viaje */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3 bg-indigo-50 rounded-xl border border-indigo-100">
            <div>
              <span className={labelCls}>Código</span>
              <p className="text-sm font-black text-indigo-700">{form.id_viaje}</p>
            </div>
            <div>
              <span className={labelCls}>Ruta</span>
              <p className="text-sm font-semibold text-slate-700 truncate">{form.nombre_ruta}</p>
            </div>
            <div>
              <span className={labelCls}>Fecha</span>
              <input type="date" value={form.fecha_salida}
                onChange={e => setForm(f => ({ ...f, fecha_salida: e.target.value }))}
                className={inputCls} />
            </div>
            <div>
              <span className={labelCls}>Hora</span>
              <input type="time" value={form.hora_salida}
                onChange={e => setForm(f => ({ ...f, hora_salida: e.target.value }))}
                className={inputCls} />
            </div>
          </div>

          {/* Bus + Actualizar */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Bus Disco</label>
              <select value={form.bus_disco} onChange={e => setForm(f => ({ ...f, bus_disco: e.target.value }))}
                className={inputCls}>
                <option value="">Seleccionar...</option>
                {buses.map(b => (
                  <option key={b.id_buses || b.bus_id} value={b.id_buses || b.bus_id}>
                    {b.disco_buses || b.codigo_buses} - {b.placa_buses || ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Chofer</label>
              <select value={form.nombre_chofer} onChange={e => setForm(f => ({ ...f, nombre_chofer: e.target.value }))}
                className={inputCls}>
                <option value="">Seleccionar...</option>
                {personal.map(p => (
                  <option key={p.id_personal || p.per_codigo_personal} value={p.id_personal || p.per_codigo_personal}>
                    {p.per_nombres_persona || p.nombre_personal}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className={labelCls}>Auxiliar</label>
                <select value={form.nombre_auxiliar} onChange={e => setForm(f => ({ ...f, nombre_auxiliar: e.target.value }))}
                  className={inputCls}>
                  <option value="">Seleccionar...</option>
                  {personal.map(p => (
                    <option key={p.id_personal || p.per_codigo_personal} value={p.id_personal || p.per_codigo_personal}>
                      {p.per_nombres_persona || p.nombre_personal}
                    </option>
                  ))}
                </select>
              </div>
              <button onClick={handleActualizarBus} disabled={loading}
                className="h-9 px-3 bg-amber-500 hover:bg-amber-600 text-white text-[9px] font-black rounded-lg transition-all flex items-center gap-1 uppercase tracking-wider whitespace-nowrap shadow-sm">
                <i className="fas fa-sync-alt text-[10px]"></i> ACTUALIZAR
              </button>
            </div>
          </div>

          {/* Resumen de valores (desde detalle). Se usa la sucursal del usuario:
              el despacho entrega solo la venta de MI oficina posterior a su
              último corte (turno), no la venta completa del viaje. */}
          {detalle && (
            (() => {
              const misValores = detalle.valores?.sucursal_usuario || {};
              const boletos = parseFloat(misValores.boletos ?? detalle.valores?.boletos ?? 0);
              const retencion = parseFloat(misValores.retencion_aplicada ?? misValores.retencion ?? detalle.valores?.retencion ?? 0);
              const entrega = netoAjustado;
              const pasajeros = detalle.despacho_pendiente?.pasajeros?.length
                ?? misValores.cantidad_boletos
                ?? detalle.cantidad_boletos
                ?? 0;
              return (
                <div className="grid grid-cols-3 gap-3 p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                  <div className="text-center">
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider">Boletos</span>
                    <p className="text-lg font-black text-emerald-700">${boletos.toFixed(2)}</p>
                    <span className="text-[10px] text-slate-500">{pasajeros} pasajeros</span>
                  </div>
                  <div className="text-center">
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider">Retención</span>
                    <p className="text-lg font-black text-amber-600">${retencion.toFixed(2)}</p>
                    <span className="text-[10px] text-slate-500">CxC + % sucursal</span>
                  </div>
                  <div className="text-center">
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider">A Entregar</span>
                    <p className="text-lg font-black text-blue-700">${entrega.toFixed(2)}</p>
                    <span className="text-[10px] text-slate-500">Neto conductor</span>
                  </div>
                </div>
              );
            })()
          )}

          {/* Aviso de despacho por turno: ya existe una entrega previa de mi
              oficina y este despacho cubre solo las ventas nuevas. */}
          {detalle?.despachado_en_mi_sucursal && detalle?.despacho_pendiente?.hay_pendientes && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] font-semibold text-amber-900 flex items-start gap-2">
              <i className="fas fa-layer-group text-amber-600 mt-0.5" />
              <span>
                Su oficina ya tiene el despacho #{detalle.despacho_pendiente.desde_despacho_id || ''}.
                Este despacho entregará solo las <b>{detalle.despacho_pendiente.cantidad_boletos} venta(s) nueva(s)</b>
                {' '}por <b>${detalle.despacho_pendiente.entrega}</b>.
              </span>
            </div>
          )}

          {/* Opción manual «Retener todo»: retiene el 100% de la venta del
              turno aunque el socio no tenga deuda; el excedente queda como
              saldo a favor del socio/bus. */}
          <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
            retenerTodo ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200 hover:border-amber-200'
          }`}>
            <input
              type="checkbox"
              checked={retenerTodo}
              onChange={(e) => handleRetenerTodoChange(e.target.checked)}
              disabled={loading || recalculandoRetencion}
              className="mt-0.5 h-4 w-4 accent-amber-600 cursor-pointer"
            />
            <span className="flex-1">
              <span className="block text-[11px] font-black text-slate-800 uppercase tracking-wide">
                <i className="fas fa-lock text-amber-600 mr-1" />Retener todo (100%)
              </span>
              <span className="block text-[10px] text-slate-500 font-medium leading-snug mt-0.5">
                No se entrega dinero al conductor. Se retiene toda la venta del turno, se descuentan las deudas/cuotas
                y el excedente queda como <b>saldo a favor</b> del socio/bus.
              </span>
              {retenerTodo && Number(detalle?.valores?.saldo_favor || 0) > 0 && (
                <span className="block mt-1 text-[10px] font-bold text-amber-800">
                  Saldo a favor a generar: ${Number(detalle.valores.saldo_favor).toFixed(2)} · A entregar: $0.00
                </span>
              )}
            </span>
          </label>

          {/* Dinero a entregar + autorización.
              El oficinista registra con qué medios entrega el dinero (efectivo,
              transferencias/depósitos con su comprobante o combinación).
              El total no puede ser menor al neto del turno; si es mayor,
              otro usuario autoriza. */}
          <div className="rounded-xl border border-slate-200 p-3">
            <div className="mb-3">
              <DespachoAjustesDespacho
                devolucion={ajustes.devolucion}
                onDevolucionChange={(cambio) => setAjustes((a) => ({
                  ...a,
                  devolucion: { ...a.devolucion, ...cambio },
                }))}
                egresos={ajustes.egresos}
                onEgresosChange={(egresos) => setAjustes((a) => ({ ...a, egresos }))}
                usuarios={usuarios}
                idOperador={idOperador}
                retencion={retencionDisponible}
                entregaBase={entregaEsperada}
                netoAjustado={netoAjustado}
                disabled={loading}
              />
            </div>
            {requiereMedios ? (
              <MediosPagoEditor
                medios={mediosPago}
                onChange={(lista) => {
                  setMediosPago(lista);
                  const totalLista = Math.round(lista.reduce((acc, m) => acc + (Number(m.monto) || 0), 0) * 100) / 100;
                  setForm((f) => ({ ...f, tarifa: totalLista.toFixed(2) }));
                }}
                config={configPago}
                disabled={loading}
                montoInicial={netoAjustado.toFixed(2)}
                titulo="Dinero a entregar — medios de pago"
                permitirCheque={false}
              />
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800">
                <i className="fas fa-circle-check mr-1.5" />No se entrega dinero al conductor en este turno; no se requiere medio de pago.
              </div>
            )}
            <p className="-mt-1 text-[10px] font-semibold text-slate-400">
              Neto del turno con ajustes: {fmtMoney(netoAjustado)} · puede entregar igual o más, nunca menos.
            </p>
            {entregaExtra && (
              <p className="mt-2 text-[10px] font-bold text-amber-700">
                <i className="fas fa-shield-halved mr-1" />
                Entrega extra de ${(montoEntrega - netoAjustado).toFixed(2)}: requiere autorización
              </p>
            )}
          </div>
          <div>
            <label className={labelCls}>
              {entregaExtra ? 'Autoriza la entrega extra *' : 'Autoriza (solo si entrega más)'}
            </label>
            <select value={form.aprobado} onChange={e => setForm(f => ({ ...f, aprobado: e.target.value }))}
              className={`${inputCls} ${faltaAutorizacion ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20' : ''}`}>
              <option value="">{entregaExtra ? 'Seleccione quién autoriza...' : 'Sin autorización requerida'}</option>
              {usuarios.map(u => {
                const esOperador = String(u.id_usuario) === idOperador;
                return (
                  <option key={u.id_usuario} value={u.id_usuario} disabled={esOperador}>
                    {u.nombre_usuario}{esOperador ? ' (usted)' : ''}
                  </option>
                );
              })}
            </select>
            {faltaAutorizacion && (
              <p className="mt-1 text-[10px] font-bold text-rose-600">
                <i className="fas fa-user-shield mr-1" />Seleccione otro usuario para autorizar el excedente
              </p>
            )}
          </div>

          <div>
            <label className={labelCls}>Recorrido</label>
            <textarea value={form.recorrido} rows={2} placeholder="Describa el recorrido..."
              onChange={e => setForm(f => ({ ...f, recorrido: e.target.value }))}
              className={`${inputCls} resize-none h-16 pt-2`} />
          </div>
          <div>
            <label className={labelCls}>Motivo del Cambio</label>
            <input type="text" value={form.motivo} placeholder="Escriba el motivo del cambio..."
              onChange={e => setForm(f => ({ ...f, motivo: e.target.value }))}
              className={inputCls} />
          </div>

          {/* Pasajeros que cubre ESTE despacho: si la oficina ya despachó un
              turno, solo se listan las ventas posteriores a ese corte. */}
          {(() => {
            const pasajerosLista = detalle?.despacho_pendiente?.hay_pendientes
              ? detalle.despacho_pendiente.pasajeros
              : (detalle?.asientos || []);
            if (!pasajerosLista || pasajerosLista.length === 0) return null;
            return (
              <div>
                <label className={labelCls}>Pasajeros ({pasajerosLista.length})</label>
                <div className="max-h-32 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {pasajerosLista.map((a, i) => (
                    <div key={i} className="flex items-center justify-between px-3 py-1.5 text-[10px]">
                      <span className="font-bold text-slate-600 w-8">#{a.numero}</span>
                      <span className="font-semibold text-slate-700 flex-1">{a.pasajero?.nombre || '—'}</span>
                      <span className="text-slate-400 w-20">{a.pasajero?.destino || ''}</span>
                      <span className="font-bold text-emerald-600 w-16 text-right">${parseFloat(a.pasajero?.precio || 0).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-3 border-t border-slate-200 bg-slate-50">
          <button onClick={onClose}
            className="h-9 px-5 text-[10px] font-black text-slate-500 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-all uppercase tracking-widest">
            Cancelar
          </button>
          <button onClick={handleDespachar}
            disabled={loading || recalculandoRetencion || !form.bus_disco || entregaIncompleta || faltaAutorizacion || !pagoCompleto}
            title={!pagoCompleto
              ? (validacionMedios.error || 'Complete los medios de pago')
              : (entregaIncompleta
                ? `No puede entregar menos de $${netoAjustado.toFixed(2)}`
                : (faltaAutorizacion ? 'Seleccione quién autoriza la entrega extra' : ''))}
            className="h-9 px-6 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 uppercase tracking-widest shadow-sm">
            {loading ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-paper-plane"></i>}
            {loading ? 'Despachando...' : `Despachar ${montoIngresado ? `$${montoEntrega.toFixed(2)}` : 'Viaje'}`}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DespachoViajeModal;

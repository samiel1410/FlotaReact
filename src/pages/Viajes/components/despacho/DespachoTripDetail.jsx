import React from 'react';
import DespachoOcupacionBar from './DespachoOcupacionBar';
import DespachoAsientosTable from './DespachoAsientosTable';
import { MediosPagoEditor } from '../../../../components/operaciones/MediosPagoEditor';
import DespachoAjustesDespacho from './DespachoAjustesDespacho';
import { buildPdfUrl } from '../../../../utils/pdfUrlUtils';
import { useAuth } from '../../../../context/AuthContext';

const formatFecha = (f) => {
  if (!f) return '--/--/----';
  const d = new Date(f);
  return d.toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

export const DespachoTripDetail = ({
  selectedTrip,
  detailLoading,
  detailData,
  despachando,
  noCumpliendo = false,
  onDespachar,
  onNoCumple,
  onOpenUnidadModal,
  onOpenConductorModal,
  onOpenRetencionesModal,
  pagoDespacho = {},
  onPagoChange,
  mediosPago = [],
  configPagoDespacho = {},
  onMediosChange,
  usuarios = [],
  ajustesDespacho = { devolucion: { monto: '', motivo: '', autoriza: '' }, egresos: [] },
  onDevolucionChange,
  onEgresosChange,
  retencionBase = 0,
  netoBase = 0,
  netoAjustado = 0,
  retenerTodo = false,
  recalculandoRetencion = false,
  onRetenerTodoChange,
  idOperador = '',
}) => {
  const { user } = useAuth();

  const tripId = selectedTrip?.id_viajes || selectedTrip?.id_viaje || null;
  const isDespachado = detailData?.despachado_en_mi_sucursal !== undefined
    ? detailData.despachado_en_mi_sucursal
    : Number(selectedTrip?.estado || selectedTrip?.estado_viajes || 0) === 2;
  // Despacho por turno: aunque la oficina ya haya despachado, si se vendieron
  // más boletos después de ese corte se debe poder despachar el nuevo turno.
  const pendienteDespacho = detailData?.despacho_pendiente || null;
  const hayVentasPendientes = pendienteDespacho
    ? Boolean(pendienteDespacho.hay_pendientes)
    : !isDespachado;
  const despachosDelViaje = detailData?.despachos_viaje || [];
  const baseUrl = import.meta.env.VITE_URL_BASE || window.location.origin;

  const totalAsientosOcupados = detailData?.asientos?.length || detailData?.cantidad_boletos || 0;
  const capacidadBus = detailData?.capacidad_bus || 40;
  const ocupacionPct = Math.round((totalAsientosOcupados / capacidadBus) * 100);

  const todosAsientos = React.useMemo(() => detailData?.asientos || [], [detailData?.asientos]);
  const asientosSucursalBackend = detailData?.asientos_sucursal;

  // 1. Agrupar sucursales con ventas en este viaje
  const sucursalesEnViaje = React.useMemo(() => {
    const map = new Map();
    todosAsientos.forEach(a => {
      const id = Number(a.id_sucursal || a.pasajero?.id_sucursal || 0);
      const codigo = String(a.suc_codigo || a.pasajero?.suc_codigo || '').trim();
      const nombre = String(a.nombre_sucursal || a.pasajero?.nombre_sucursal || 'Oficina').trim();
      const key = id > 0 ? `id_${id}` : (codigo ? `code_${codigo}` : `nom_${nombre}`);
      if (!map.has(key)) {
        map.set(key, { key, id, codigo, nombre, count: 0, total: 0 });
      }
      const item = map.get(key);
      item.count += 1;
      item.total += parseFloat(a.pasajero?.precio || a.total_boleto_detalle || 0);
    });
    return Array.from(map.values());
  }, [todosAsientos]);

  // 2. Extraer datos de la sucursal del usuario logueado o detectada por backend
  const backendSucId = Number(detailData?.sucursal_actual?.id_sucursal || 0);
  const backendSucCodigo = String(detailData?.sucursal_actual?.suc_codigo || '').trim();
  const backendSucNombre = String(detailData?.sucursal_actual?.nombre_sucursal || '').trim().toLowerCase();

  // Despachos de MI oficina en el viaje. Una oficina puede tener varios turnos
  // (#490 y #503); decir que todo se liquidó "en el despacho #503" no cuadraba
  // con lo que muestra la hoja de ese despacho.
  const despachosMiOficinaLabel = React.useMemo(() => {
    const rows = (detailData?.despachos_viaje || []).filter(d => {
      if (backendSucId > 0 && Number(d.id_sucursal) === backendSucId) return true;
      if (backendSucCodigo && String(d.suc_codigo_sucursal || '') === backendSucCodigo) return true;
      const nombre = String(d.nombre_sucursal || '').trim().toLowerCase();
      return Boolean(backendSucNombre && nombre && nombre === backendSucNombre);
    });
    if (rows.length === 0) return '';
    const ids = rows.map(r => `#${r.id_despacho_viaje}`);
    return ids.length === 1
      ? `liquidada en el despacho ${ids[0]}`
      : `liquidada en los despachos ${ids.join(' y ')}`;
  }, [detailData?.despachos_viaje, backendSucId, backendSucCodigo, backendSucNombre]);

  const userSucursalId = Number(
    user?.id_fksucursal_usuario ||
    user?.id_sucursal ||
    user?.id_fksucursal ||
    user?.sucursal_usuario ||
    user?.suc_codigo_sucursal ||
    user?.sucursal?.id_sucursal ||
    0
  );
  const userSucursalCodigo = String(user?.suc_codigo_sucursal || user?.punto_emision_sucursal || user?.sucursal_usuario || '').trim();
  const userSucursalNombre = typeof user?.nombre_sucursal === 'string'
    ? user.nombre_sucursal
    : typeof user?.sucursal_usuario === 'string' && isNaN(Number(user.sucursal_usuario))
    ? user.sucursal_usuario
    : typeof user?.sucursal === 'string'
    ? user.sucursal
    : typeof user?.sucursal?.nombre_sucursal === 'string'
    ? user.sucursal.nombre_sucursal
    : '';

  // 3. Detectar la sucursal del usuario dentro de las sucursales con ventas del viaje
  const miSucursalActiva = React.useMemo(() => {
    if (sucursalesEnViaje.length === 0) return null;
    if (backendSucId > 0) {
      const match = sucursalesEnViaje.find(s => Number(s.id) === backendSucId);
      if (match) return match;
    }
    if (backendSucCodigo) {
      const match = sucursalesEnViaje.find(s => s.codigo === backendSucCodigo || String(s.id) === backendSucCodigo);
      if (match) return match;
    }
    if (backendSucNombre) {
      const match = sucursalesEnViaje.find(s => s.nombre.toLowerCase().includes(backendSucNombre) || backendSucNombre.includes(s.nombre.toLowerCase()));
      if (match) return match;
    }
    if (userSucursalId > 0) {
      const matchId = sucursalesEnViaje.find(s => Number(s.id) === userSucursalId);
      if (matchId) return matchId;
    }
    if (userSucursalCodigo) {
      const matchCod = sucursalesEnViaje.find(s => s.codigo === userSucursalCodigo || String(s.id) === userSucursalCodigo);
      if (matchCod) return matchCod;
    }
    if (userSucursalNombre) {
      const nomU = userSucursalNombre.toLowerCase();
      const matchNom = sucursalesEnViaje.find(s => {
        const nomS = s.nombre.toLowerCase();
        return nomS.includes(nomU) || nomU.includes(nomS);
      });
      if (matchNom) return matchNom;
    }
    // Fallback: primera sucursal con boletos
    return sucursalesEnViaje[0];
  }, [sucursalesEnViaje, backendSucId, backendSucCodigo, backendSucNombre, userSucursalId, userSucursalCodigo, userSucursalNombre]);

  // Estado del filtro: 'SUCURSAL' (por defecto) o clave específica o 'TODOS'
  const [selectedSucursalKey, setSelectedSucursalKey] = React.useState('SUCURSAL');

  // Resetear siempre a 'SUCURSAL' por defecto cuando se selecciona otro viaje
  // (ajuste de estado durante el render, sin efecto: así no hay renders en
  // cascada ni parpadeo con el detalle del viaje anterior).
  const [tripIdFiltro, setTripIdFiltro] = React.useState(tripId);
  if (tripId !== tripIdFiltro) {
    setTripIdFiltro(tripId);
    setSelectedSucursalKey('SUCURSAL');
  }

  const targetSucursalActiva = React.useMemo(() => {
    if (selectedSucursalKey === 'TODOS') return null;
    return (selectedSucursalKey === 'SUCURSAL')
      ? miSucursalActiva
      : sucursalesEnViaje.find(s => s.key === selectedSucursalKey);
  }, [selectedSucursalKey, miSucursalActiva, sucursalesEnViaje]);

  // La vista arranca en "mi sucursal", pero si mi oficina NO vendió boletos en
  // este viaje los valores salían en $0.00 aunque el viaje tenga ventas de otra
  // oficina (viaje 2349: Oficina Tena $21.56 vista desde ENCOMIENDAS GUAYAQUIL).
  // En ese caso se pasa automáticamente al consolidado para ver lo que se
  // retendría / entregaría. Si la oficina SÍ vendió (aunque ya haya despachado
  // todo) se mantiene su vista: pasar al consolidado hacía que el total de
  // Loreto apareciera sumado con la venta de El Coca.
  const [marcaAutoVista, setMarcaAutoVista] = React.useState(null);
  const hayAsientosViaje = (detailData?.asientos?.length || 0) > 0;
  const miOficinaVendioEnViaje = (detailData?.asientos_sucursal?.length || 0) > 0;
  const marcaAutoVistaActual = detailData ? `${tripId}-${miOficinaVendioEnViaje}` : null;
  if (marcaAutoVistaActual && marcaAutoVistaActual !== marcaAutoVista) {
    setMarcaAutoVista(marcaAutoVistaActual);
    if (selectedSucursalKey === 'SUCURSAL' && hayAsientosViaje && !miOficinaVendioEnViaje) {
      setSelectedSucursalKey('TODOS');
    }
  }

  // Asientos filtrados según pestaña (directamente del backend para 'SUCURSAL' o completo para 'TODOS')
  const asientosFiltrados = React.useMemo(() => {
    if (selectedSucursalKey === 'TODOS') {
      return todosAsientos;
    }
    if (selectedSucursalKey === 'SUCURSAL' && asientosSucursalBackend && asientosSucursalBackend.length > 0) {
      return asientosSucursalBackend;
    }
    if (!targetSucursalActiva) return todosAsientos;

    return todosAsientos.filter(a => {
      const aId = Number(a.id_sucursal || a.pasajero?.id_sucursal || 0);
      const aCod = String(a.suc_codigo || a.pasajero?.suc_codigo || '').trim();
      const aNom = String(a.nombre_sucursal || a.pasajero?.nombre_sucursal || '').trim().toLowerCase();

      if (targetSucursalActiva.id > 0 && aId > 0 && aId === targetSucursalActiva.id) return true;
      if (targetSucursalActiva.codigo && aCod && aCod === targetSucursalActiva.codigo) return true;
      if (targetSucursalActiva.nombre && aNom && (aNom.includes(targetSucursalActiva.nombre.toLowerCase()) || targetSucursalActiva.nombre.toLowerCase().includes(aNom))) return true;
      return false;
    });
  }, [todosAsientos, selectedSucursalKey, targetSucursalActiva, asientosSucursalBackend]);

  const valoresVista = React.useMemo(() => {
    const globalBoletos = parseFloat(detailData?.valores?.boletos || 0);
    const globalRetencion = parseFloat(detailData?.valores?.retencion || 0);
    const globalEntrega = parseFloat(detailData?.valores?.entrega || 0);

    const sucVal = detailData?.valores?.sucursal_usuario || null;
    const asientosOficina = detailData?.asientos_sucursal || [];
    const hayVentasOficina = asientosOficina.length > 0;

    // La liquidación es SIEMPRE la de mi oficina cuando vendió en este viaje,
    // aunque la lista de pasajeros esté en "Ver Lista Completa". Esa pestaña
    // filtra pasajeros, no el dinero que entrega mi oficina: si la liquidación
    // seguía a la pestaña, el total de Loreto aparecía sumado con El Coca.
    const verMiOficina = Boolean(sucVal)
      && (selectedSucursalKey === 'SUCURSAL' || (selectedSucursalKey === 'TODOS' && hayVentasOficina));

    if (verMiOficina) {
      const porcentajeOficina = parseFloat(sucVal.porcentaje_retencion || 0);
      const sinRetencionFrecuencia = sucVal.modo_retencion_frecuencia === 'SIN_RETENCION';
      const sucursalNombre = sucVal.nombre_sucursal || targetSucursalActiva?.nombre || 'Mi Sucursal';
      // `retencion_aplicada` es lo realmente retenido del corte pendiente;
      // `retencion` sigue siendo el techo (%) de la sucursal.
      const retencionPendiente = sucVal.retencion_aplicada !== undefined
        ? parseFloat(sucVal.retencion_aplicada || 0)
        : parseFloat(sucVal.retencion || 0);
      const cantidadPendiente = Number(sucVal.cantidad_boletos || 0);
      const boletosPendiente = parseFloat(sucVal.boletos || 0);
      const totalOficina = sucVal.total_boletos !== undefined
        ? parseFloat(sucVal.total_boletos || 0)
        : asientosOficina.reduce((s, a) => s + parseFloat(a.pasajero?.precio ?? a.total_boleto_detalle ?? 0), 0);
      const cantidadOficina = sucVal.cantidad_total_boletos !== undefined
        ? Number(sucVal.cantidad_total_boletos || 0)
        : asientosOficina.length;

      // Hay venta posterior al último despacho de la oficina: la liquidación
      // muestra ese turno, que es lo que entregará el próximo despacho.
      if (cantidadPendiente > 0 || boletosPendiente > 0) {
        return {
          boletos: boletosPendiente,
          cantidad: cantidadPendiente,
          retencion: retencionPendiente,
          retencion_aplicada: retencionPendiente,
          retencion_techo: parseFloat(sucVal.retencion || 0),
          entrega: Math.max(0, boletosPendiente - retencionPendiente),
          devolucion: 0,
          egresos: 0,
          porcentaje_retencion: porcentajeOficina,
          esPorSucursal: true,
          esTurnoPendiente: true,
          sucursalNombre,
          total_boletos: totalOficina,
          cantidad_total_boletos: cantidadOficina
        };
      }

      // Sin venta pendiente: se muestra la venta acumulada de la oficina en el
      // viaje, nunca el consolidado de las otras sucursales.
      const retenidoOficina = parseFloat(sucVal.retencion_total ?? retencionPendiente) || 0;
      const devolucionOficina = parseFloat(sucVal.devolucion_total || 0) || 0;
      const egresosOficina = parseFloat(sucVal.egresos_total || 0) || 0;
      return {
        boletos: totalOficina,
        cantidad: cantidadOficina,
        retencion: retenidoOficina,
        retencion_aplicada: retenidoOficina,
        retencion_techo: sinRetencionFrecuencia
          ? 0
          : Math.round(totalOficina * (porcentajeOficina / 100) * 100) / 100,
        entrega: sucVal.entrega_total !== undefined
          ? Math.max(0, parseFloat(sucVal.entrega_total) || 0)
          : Math.max(0, totalOficina - retenidoOficina + devolucionOficina - egresosOficina),
        devolucion: devolucionOficina,
        egresos: egresosOficina,
        porcentaje_retencion: porcentajeOficina,
        esPorSucursal: true,
        esTurnoPendiente: false,
        sucursalNombre,
        total_boletos: totalOficina,
        cantidad_total_boletos: cantidadOficina
      };
    }

    if (selectedSucursalKey === 'TODOS') {
      return {
        boletos: globalBoletos,
        cantidad: Number(detailData?.valores?.cantidad_boletos || 0),
        retencion: globalRetencion,
        retencion_techo: parseFloat(detailData?.valores?.retencion_porcentual || 0),
        entrega: globalEntrega,
        devolucion: parseFloat(detailData?.valores?.devolucion || 0) || 0,
        egresos: parseFloat(detailData?.valores?.egresos || 0) || 0,
        esPorSucursal: false,
        esTurnoPendiente: false,
        sucursalNombre: 'General'
      };
    }

    // Buscar el desglose que la consulta backend ya calculó exactamente para esta sucursal
    const desgloseMatch = (detailData?.valores?.sucursales_desglose || []).find(s => {
      if (targetSucursalActiva?.id > 0 && Number(s.id_sucursal) === targetSucursalActiva.id) return true;
      if (targetSucursalActiva?.codigo && String(s.suc_codigo) === targetSucursalActiva.codigo) return true;
      if (targetSucursalActiva?.nombre && s.nombre_sucursal && s.nombre_sucursal.toLowerCase().includes(targetSucursalActiva.nombre.toLowerCase())) return true;
      return false;
    });

    if (desgloseMatch) {
      return {
        boletos: parseFloat(desgloseMatch.total_boletos || 0),
        cantidad: Number(desgloseMatch.cantidad_boletos || 0),
        retencion: parseFloat(desgloseMatch.retencion_monto || 0),
        retencion_techo: parseFloat(desgloseMatch.total_boletos || 0) * (parseFloat(desgloseMatch.porcentaje_retencion || 0) / 100),
        entrega: parseFloat(desgloseMatch.entrega ?? Math.max(0, desgloseMatch.total_boletos - desgloseMatch.retencion_monto)),
        porcentaje_retencion: parseFloat(desgloseMatch.porcentaje_retencion || 0),
        esPorSucursal: true,
        esTurnoPendiente: false,
        sucursalNombre: targetSucursalActiva?.nombre || desgloseMatch.nombre_sucursal
      };
    }

    return {
      boletos: globalBoletos,
      cantidad: Number(detailData?.valores?.cantidad_boletos || 0),
      retencion: globalRetencion,
      retencion_techo: parseFloat(detailData?.valores?.retencion_porcentual || 0),
      entrega: globalEntrega,
      devolucion: parseFloat(detailData?.valores?.devolucion || 0) || 0,
      egresos: parseFloat(detailData?.valores?.egresos || 0) || 0,
      esPorSucursal: false,
      esTurnoPendiente: false,
      sucursalNombre: 'General'
    };
  }, [detailData?.valores, detailData?.asientos_sucursal, selectedSucursalKey, targetSucursalActiva]);

  // Texto del encabezado de la liquidación: deja claro si se muestra el turno
  // pendiente, la venta acumulada de la oficina o el consolidado del viaje.
  const resumenLiquidacion = !valoresVista.esPorSucursal
    ? 'Valores consolidados de todas las sucursales del viaje'
    : valoresVista.esTurnoPendiente
      ? `Turno a despachar: ${Number(valoresVista.cantidad || 0)} pasajero(s) por $${Number(valoresVista.boletos || 0).toFixed(2)} USD de ${valoresVista.sucursalNombre}${Number(valoresVista.cantidad_total_boletos || 0) > Number(valoresVista.cantidad || 0) ? ` · ${Number(valoresVista.cantidad_total_boletos || 0)} pasajero(s) de su oficina en el viaje` : ''}`
      : Number(valoresVista.total_boletos || 0) > 0
        ? `Venta de ${valoresVista.sucursalNombre} en este viaje: ${Number(valoresVista.cantidad_total_boletos || 0)} pasajero(s) por $${Number(valoresVista.total_boletos || 0).toFixed(2)} USD${despachosMiOficinaLabel ? ` · ${despachosMiOficinaLabel}` : (detailData?.id_despacho_mi_sucursal ? ` · liquidada en el despacho #${detailData.id_despacho_mi_sucursal}` : '')}`
        : 'Su oficina no tiene ventas en este viaje';

  const liquidacionEntregada = valoresVista.esPorSucursal
    && !valoresVista.esTurnoPendiente
    && Boolean(detailData?.id_despacho_mi_sucursal);

  // Desglose visible de lo que se retiene: cuotas fijas (accidentes, consorcio,
  // multas) y deudas del socio. Va debajo del resumen para que el oficinista vea
  // CADA concepto y no solo el total (antes solo se explicaba la cuota
  // administrativa y parecía que la cuota de accidentes no se cobraba).
  const desgloseRetencion = (() => {
    const simulados = (detailData?.valores?.conceptos_retencion || [])
      .filter((c) => Number(c.aplicado) > 0)
      .map((c) => ({
        nombre: c.concepto,
        monto: Number(c.aplicado || 0),
        tope: c.tope,
        esCuotaFija: Boolean(c.es_cuota_fija),
      }));
    if (simulados.length > 0) {
      return { titulo: 'Se retendrá en este despacho', items: simulados };
    }
    const aplicados = (detailData?.valores?.retenciones_detalle || [])
      .filter((r) => Number(r.monto) > 0)
      .map((r) => ({
        nombre: r.nombre,
        monto: Number(r.monto || 0),
        tope: r.tope || (r.cobro_total_despacho == 1 ? 'TOTAL' : null),
      }));
    return { titulo: 'Retenciones aplicadas en este viaje', items: aplicados };
  })();

  // Valores visibles: mientras haya venta por despachar se suman los ajustes
  // que el oficinista está capturando; si ya se despachó, vienen del backend.
  const devolucionMostrada = hayVentasPendientes
    ? (Number(ajustesDespacho?.devolucion?.monto) || 0)
    : (Number(valoresVista.devolucion) || 0);
  const egresosMostrados = hayVentasPendientes
    ? (ajustesDespacho?.egresos || []).reduce((s, e) => s + (Number(e?.monto) || 0), 0)
    : (Number(valoresVista.egresos) || 0);
  const entregaMostrada = hayVentasPendientes
    ? (Number(netoAjustado) || 0)
    : valoresVista.entrega;

  // Pago visible en el propio panel (sin ventanas aparte): la oficina elige
  // efectivo o transferencia, ingresa el monto y, si es transferencia, el
  // número y la foto del comprobante antes de pulsar DESPACHAR.
  const bloquePagoDespacho = hayVentasPendientes ? (
    <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
      <div className="flex items-center gap-2 mb-2">
        <i className="fas fa-money-check-dollar text-emerald-600 text-xs" />
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">Forma de pago del despacho</span>
      </div>
      <label className={`flex items-start gap-2.5 p-3 mb-3 rounded-xl border cursor-pointer transition-all ${
        retenerTodo ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200 hover:border-amber-200'
      }`}>
        <input
          type="checkbox"
          checked={retenerTodo}
          onChange={(e) => onRetenerTodoChange?.(e.target.checked)}
          disabled={despachando || noCumpliendo || recalculandoRetencion}
          className="mt-0.5 h-4 w-4 accent-amber-600 cursor-pointer"
        />
        <span className="flex-1">
          <span className="block text-[11px] font-black text-slate-800 uppercase tracking-wide">
            <i className="fas fa-lock text-amber-600 mr-1" />Retener todo (100%)
          </span>
          <span className="block text-[10px] text-slate-500 font-medium leading-snug mt-0.5">
            No se entrega dinero al conductor. Se descuenta la deuda/cuota y el excedente queda como saldo a favor del socio/bus.
          </span>
          {retenerTodo && Number(detailData?.valores?.saldo_favor || 0) > 0 && (
            <span className="block mt-1 text-[10px] font-bold text-amber-800">
              Saldo a favor a generar: ${Number(detailData.valores.saldo_favor).toFixed(2)} · A entregar: $0.00
            </span>
          )}
        </span>
      </label>
      <div className="mb-3">
        <DespachoAjustesDespacho
          devolucion={ajustesDespacho.devolucion}
          onDevolucionChange={onDevolucionChange}
          egresos={ajustesDespacho.egresos}
          onEgresosChange={onEgresosChange}
          usuarios={usuarios}
          idOperador={idOperador}
          retencion={retencionBase}
          entregaBase={netoBase}
          netoAjustado={netoAjustado}
          disabled={despachando || noCumpliendo}
        />
      </div>
      {Number(netoAjustado) > 0.009 ? (
        <MediosPagoEditor
          key={`medios-despacho-panel-${Number(netoAjustado).toFixed(2)}`}
          medios={mediosPago}
          onChange={onMediosChange}
          config={configPagoDespacho}
          disabled={despachando || noCumpliendo}
          montoInicial={Number(netoAjustado).toFixed(2)}
          titulo="Dinero a entregar — medios de pago"
          permitirCheque={false}
        />
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800">
          <i className="fas fa-circle-check mr-1.5" />No se entrega dinero al conductor en este turno; no se requiere medio de pago.
        </div>
      )}
      <p className="mt-1 text-[10px] font-semibold text-slate-400">
        Neto del turno con ajustes: ${Number(netoAjustado || 0).toFixed(2)} · puede entregar igual o más, nunca menos.
      </p>
    </div>
  ) : null;

  // ── Renderizado Condicional después de declarar todos los Hooks ──
  if (!selectedTrip) {
    return (
      <main className="flex-1 overflow-y-auto bg-slate-50 p-6 flex flex-col items-center justify-center text-center">
        <div className="w-20 h-20 rounded-3xl bg-white border border-slate-200 flex items-center justify-center text-slate-300 shadow-sm mb-4">
          <i className="fas fa-hand-pointer text-3xl text-blue-500/70 animate-bounce" />
        </div>
        <h3 className="text-base font-bold text-slate-700">Seleccione un viaje del listado</h3>
        <p className="text-xs text-slate-400 mt-1 max-w-sm">
          Haga clic en cualquier viaje de la izquierda para revisar lista de pasajeros, validar asignaciones de tripulación y realizar el despacho operativo.
        </p>
      </main>
    );
  }

  if (detailLoading) {
    return (
      <main className="flex-1 overflow-y-auto bg-slate-50 p-6 flex flex-col items-center justify-center gap-3">
        <i className="fas fa-circle-notch fa-spin text-3xl text-blue-600" />
        <p className="text-xs font-bold text-slate-500">Cargando información del viaje...</p>
      </main>
    );
  }

  if (!detailData) {
    return (
      <main className="flex-1 overflow-y-auto bg-slate-50 p-6 flex items-center justify-center text-slate-400">
        <p className="text-sm font-semibold">No se pudo cargar la información del viaje</p>
      </main>
    );
  }

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 p-6 flex flex-col">
      <div className="max-w-5xl mx-auto w-full space-y-4 pb-12">
        
        {/* ═══ TARJETA HERO: CABECERA DEL VIAJE (DISEÑO CLARO) ═══ */}
        <div className="bg-gradient-to-r from-blue-50 via-white to-indigo-50/50 rounded-2xl p-5 text-slate-800 shadow-sm border border-blue-200/80">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="bg-blue-600 text-white font-black text-[11px] px-3 py-0.5 rounded-full uppercase tracking-wider shadow-sm">
                  N° VIAJE #{tripId}
                </span>
                {selectedTrip.codigo_viaje && (
                  <span className="bg-slate-100 text-slate-700 text-[10px] font-bold px-2.5 py-0.5 rounded-md border border-slate-200">
                    Frecuencia: {selectedTrip.codigo_viaje}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-2xl font-black tracking-tight text-slate-900">
                <span>{selectedTrip.origen || 'Origen'}</span>
                <i className="fas fa-arrow-right text-blue-600 text-base mx-1" />
                <span>{selectedTrip.destino || 'Destino'}</span>
              </div>
            </div>

            <div className="text-right">
              <div className="text-3xl font-black tracking-tight leading-none text-blue-700 font-mono">
                {selectedTrip.hora_salida || '--:--'}
              </div>
              {/* Es la hora de paso por mi oficina, no la salida del origen. */}
              {selectedTrip.tipo_punto === 'PARADA' && selectedTrip.hora_origen && (
                <div className="text-[10px] font-bold text-indigo-600 mt-1">
                  Pasa por aquí · sale del origen {selectedTrip.hora_origen}
                </div>
              )}
              <div className="text-xs font-bold text-slate-500 mt-1.5 flex items-center justify-end gap-1.5">
                <i className="far fa-calendar-alt text-blue-500" />
                {formatFecha(selectedTrip.fecha_viaje)}
              </div>
            </div>
          </div>
        </div>

        {/* ═══ BARRA DE OCUPACIÓN Y CAPACIDAD ═══ */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-xs">
                <i className="fas fa-chair" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-800">Ocupación de Asientos</span>
                <span className="text-[11px] text-slate-500 ml-2">
                  ({totalAsientosOcupados} de {capacidadBus} asientos ocupados)
                </span>
              </div>
            </div>

            <span className="text-xs font-black text-slate-800 font-mono">
              {ocupacionPct}%
            </span>
          </div>

          <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <DespachoOcupacionBar capacidad={capacidadBus} ocupados={totalAsientosOcupados} />
          </div>
        </div>

        {/* ═══ TARJETAS DE TRIPULACIÓN Y UNIDAD ═══ */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          
          {/* 1. Unidad / Bus */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <i className="fas fa-bus text-blue-600" /> Unidad Asignada
                </span>
                {parseFloat(detailData.cxc || detailData.valores?.cxc || '0') > 0 && (
                  <span className="bg-rose-50 text-rose-700 text-[10px] font-bold px-2 py-0.5 rounded-full border border-rose-200">
                    CxC: ${parseFloat(detailData.cxc || detailData.valores?.cxc || 0).toFixed(2)}
                  </span>
                )}
              </div>
              <div className="text-xl font-black text-slate-900">
                {detailData.unidad?.numero_unidad ? `Bus ${detailData.unidad.numero_unidad}` : 'Sin Unidad'}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Placa: <b className="text-slate-800 font-mono">{detailData.unidad?.placa || '-'}</b>
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenUnidadModal}
              className="mt-3.5 w-full h-8 text-xs font-bold border border-blue-200 text-blue-700 bg-blue-50/70 hover:bg-blue-100 rounded-xl transition-all flex items-center justify-center gap-1.5 active:scale-95 shadow-sm"
            >
              <i className="fas fa-exchange-alt text-blue-600 text-[10px]" />
              <span>Cambiar Unidad</span>
            </button>
          </div>

          {/* 2. Conductor */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <i className="fas fa-id-card text-emerald-600" /> Conductor Principal
                </span>
              </div>
              <div className="text-sm font-bold text-slate-900 truncate" title={detailData.conductor?.nombre}>
                {detailData.conductor?.nombre || 'Sin Conductor Asignado'}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Cédula: <b className="text-slate-800 font-mono">{detailData.conductor?.cedula || '-'}</b>
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenConductorModal}
              className="mt-3.5 w-full h-8 text-xs font-bold border border-emerald-200 text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100 rounded-xl transition-all flex items-center justify-center gap-1.5 active:scale-95 shadow-sm"
            >
              <i className="fas fa-user-edit text-emerald-600 text-[10px]" />
              <span>Cambiar Conductor</span>
            </button>
          </div>

          {/* 3. Auxiliar */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <i className="fas fa-user-friends text-purple-600" /> Auxiliar / Azafata
                </span>
              </div>
              <div className="text-sm font-bold text-slate-900 truncate" title={detailData.auxiliar?.nombre}>
                {detailData.auxiliar?.nombre || 'Sin Auxiliar'}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Cédula: <b className="text-slate-800 font-mono">{detailData.auxiliar?.cedula || '-'}</b>
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenConductorModal}
              className="mt-3.5 w-full h-8 text-xs font-bold border border-purple-200 text-purple-700 bg-purple-50/70 hover:bg-purple-100 rounded-xl transition-all flex items-center justify-center gap-1.5 active:scale-95 shadow-sm"
            >
              <i className="fas fa-user-plus text-purple-600 text-[10px]" />
              <span>Gestionar Auxiliar</span>
            </button>
          </div>

        </div>

        {/* ═══ TABLA DE PASAJEROS & MANIFIESTO CON PESTAÑAS SUCURSAL / COMPLETO ═══ */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex flex-wrap items-center justify-between border-b border-slate-200 px-4 pt-3 bg-slate-50/70 gap-2">
            
            {/* Pestañas de Filtro: Solo Sucursal del usuario vs Ver Lista Completa */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setSelectedSucursalKey('SUCURSAL')}
                className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-1.5 transition-all border-b-2 ${
                  selectedSucursalKey === 'SUCURSAL'
                    ? 'border-blue-600 text-blue-700 font-black'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <i className="fas fa-building text-xs" />
                <span>
                  Solo Sucursal {detailData.sucursal_actual?.nombre_sucursal ? `(${detailData.sucursal_actual.nombre_sucursal})` : (miSucursalActiva?.nombre ? `(${miSucursalActiva.nombre})` : userSucursalNombre ? `(${userSucursalNombre})` : '')}
                </span>
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                  selectedSucursalKey === 'SUCURSAL'
                    ? 'bg-blue-100 text-blue-800 border-blue-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}>
                  {detailData.asientos_sucursal?.length ?? miSucursalActiva?.count ?? 0}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedSucursalKey('TODOS')}
                className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-1.5 transition-all border-b-2 ${
                  selectedSucursalKey === 'TODOS'
                    ? 'border-blue-600 text-blue-700 font-black'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <i className="fas fa-users text-xs" />
                <span>Ver Lista Completa de Pasajeros</span>
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                  selectedSucursalKey === 'TODOS'
                    ? 'bg-blue-100 text-blue-800 border-blue-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}>
                  {totalAsientosOcupados}
                </span>
              </button>
            </div>

            {/* Botón Imprimir Manifiesto */}
            <button
              type="button"
              onClick={() => {
                const activeSuc = (selectedSucursalKey === 'TODOS')
                  ? null
                  : (selectedSucursalKey === 'SUCURSAL' ? miSucursalActiva : sucursalesEnViaje.find(s => s.key === selectedSucursalKey));
                const sucursalParam = (activeSuc && activeSuc.id > 0)
                  ? `&id_sucursal=${activeSuc.id}`
                  : '';
                const usuarioParam = user?.id_usuario ? `&id_usuario=${user.id_usuario}` : '';
                window.open(`${baseUrl}/php/imprimirPasajeros.php?id_viaje=${tripId}${sucursalParam}${usuarioParam}`, '_blank');
              }}
              className="mb-2 text-xs font-bold text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl border border-blue-200 flex items-center gap-1.5 transition-all shadow-sm active:scale-95"
              title={selectedSucursalKey === 'TODOS' ? 'Imprimir manifiesto general de todas las sucursales' : 'Imprimir manifiesto de pasajeros de esta sucursal'}
            >
              <i className="fas fa-print text-xs text-blue-600" />
              <span>{selectedSucursalKey === 'TODOS' ? 'Imprimir Manifiesto Completo' : 'Imprimir Manifiesto Sucursal'}</span>
            </button>
          </div>

          <div className="p-0">
            <DespachoAsientosTable asientos={asientosFiltrados} mostrarSucursalColumna={selectedSucursalKey === 'TODOS'} />
          </div>
        </div>

        {/* ═══ RESUMEN FINANCIERO Y LIQUIDACIÓN (DISEÑO CLARO) ═══ */}
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200">
          <div className="flex flex-wrap items-center justify-between mb-4 pb-2.5 border-b border-slate-100 gap-2">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <i className="fas fa-calculator text-blue-600 text-sm" />
                Liquidación Financiera {valoresVista.esPorSucursal ? `— Sucursal ${valoresVista.sucursalNombre}` : 'General del Viaje'}
              </span>
              <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                {resumenLiquidacion}
              </p>
            </div>
            {valoresVista.esPorSucursal && (
              <span className="bg-blue-50 text-blue-700 text-[10px] font-bold px-2.5 py-1 rounded-full border border-blue-200 flex items-center gap-1.5">
                <i className="fas fa-filter text-[9px]" />
                {selectedSucursalKey === 'TODOS' ? 'Liquidación solo de su oficina' : `Filtrado por: ${valoresVista.sucursalNombre}`}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="bg-blue-50/60 border border-blue-200/80 rounded-xl p-3.5 text-center">
              <p className="text-[10px] uppercase font-bold tracking-wider text-blue-700">Total Boletos {valoresVista.esPorSucursal ? `(${valoresVista.sucursalNombre})` : ''}</p>
              <p className="text-2xl font-black font-mono text-blue-900 mt-1">
                ${valoresVista.boletos.toFixed(2)}
              </p>
            </div>

            <div
              onClick={() => onOpenRetencionesModal && onOpenRetencionesModal(
                {
                  ...valoresVista,
                  entrega: Number(entregaMostrada) || 0,
                  devolucion: devolucionMostrada,
                  egresos: egresosMostrados,
                },
                targetSucursalActiva || detailData?.sucursal_actual
              )}
              className="bg-rose-50/60 hover:bg-rose-100/70 border border-rose-200/80 hover:border-rose-300 rounded-xl p-3.5 text-center cursor-pointer transition-all shadow-sm hover:shadow-md group active:scale-95 relative"
              title="Haga clic para ver el desglose detallado de retenciones y cobros"
            >
              <div className="flex items-center justify-center gap-1.5">
                <p className="text-[10px] uppercase font-bold tracking-wider text-rose-700">Retenciones / Gastos</p>
                <i className="fas fa-search-plus text-[10px] text-rose-400 group-hover:text-rose-600 transition-colors" />
              </div>
              <p className="text-2xl font-black font-mono text-rose-600 mt-1">
                -${valoresVista.retencion.toFixed(2)}
              </p>
              {(devolucionMostrada > 0.009 || egresosMostrados > 0.009) && (
                <span className="text-[9px] font-bold text-slate-500 block mt-0.5">
                  {devolucionMostrada > 0.009 && (
                    <span className="text-emerald-700">+ Devolución ${devolucionMostrada.toFixed(2)}</span>
                  )}
                  {egresosMostrados > 0.009 && (
                    <span className="text-rose-500">
                      {devolucionMostrada > 0.009 ? ' · ' : ''}
                      - Egresos ${egresosMostrados.toFixed(2)}
                    </span>
                  )}
                </span>
              )}
              {(valoresVista.retencion_techo ?? 0) > valoresVista.retencion + 0.009 && (
                <span className="text-[9px] font-bold text-slate-400 block mt-0.5">
                  Techo del %: ${(valoresVista.retencion_techo || 0).toFixed(2)}
                </span>
              )}
              <div className="mt-1 flex items-center justify-center">
                <span className="inline-flex items-center gap-1 text-[9px] font-bold text-rose-600 bg-white/90 group-hover:bg-rose-200/90 px-2 py-0.5 rounded-full border border-rose-200 transition-colors shadow-xs">
                  <i className="fas fa-list text-[8px]" /> Ver detalle
                </span>
              </div>
            </div>

            <div className="bg-emerald-50 border-2 border-emerald-300 rounded-xl p-3.5 text-center shadow-sm">
              <p className="text-[10px] uppercase font-bold tracking-wider text-emerald-800">
                {liquidacionEntregada ? 'Neto Entregado' : 'Neto a Entregar'} {valoresVista.esPorSucursal ? `(${valoresVista.sucursalNombre})` : ''}
              </p>
              <p className="text-2xl font-black font-mono text-emerald-700 mt-1">
                ${Number(entregaMostrada || 0).toFixed(2)}
              </p>
            </div>
          </div>

          {/* Desglose de cada concepto retenido (cuota de accidentes, consorcio,
              multas, cuota administrativa...). Sin esto solo se veía el total y
              el aviso de la cuota administrativa, y parecía que la cuota fija de
              accidentes no se estaba descontando. */}
          {desgloseRetencion.items.length > 0 && (
            <div className="mt-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <i className="fas fa-receipt text-rose-500" />
                  {desgloseRetencion.titulo}
                </span>
                <span className="text-[10px] font-black text-rose-600 font-mono">
                  -${desgloseRetencion.items.reduce((s, i) => s + i.monto, 0).toFixed(2)}
                </span>
              </div>
              <div className="divide-y divide-slate-200/70">
                {desgloseRetencion.items.map((item, i) => (
                  <div key={i} className="flex items-center justify-between py-1 text-[11px]">
                    <span className="text-slate-700 font-semibold truncate pr-2">
                      {item.nombre}
                      {item.tope === 'TOTAL' && (
                        <span className="ml-1.5 text-[8px] font-black text-rose-600 bg-rose-50 border border-rose-200 px-1 py-0.5 rounded">
                          {item.esCuotaFija ? 'Cuota fija' : '100% boletos'}
                        </span>
                      )}
                      {item.tope === 'SOBRANTE' && (
                        <span className="ml-1.5 text-[8px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-1 py-0.5 rounded">
                          Sobrante del %
                        </span>
                      )}
                    </span>
                    <span className="font-mono font-bold text-rose-600 whitespace-nowrap">
                      -${item.monto.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* La promesa de pago es selectiva: cubre solo los conceptos
              seleccionados. Las cuotas fijas y multas no incluidas se siguen
              reteniendo; el aviso evita que el oficinista crea que falló el cobro. */}
          {detailData?.valores?.promesa_vigente && (
            <div className="mt-3 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
              <div className="flex items-center gap-2">
                <i className="fas fa-handshake-angle text-emerald-600 text-xs" />
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800">
                  Promesa de pago vigente
                </span>
              </div>
              <p className="mt-1 text-[11px] text-emerald-900/80 font-semibold leading-snug">
                Este bus tiene una promesa de pago activa: se dejan de retener los conceptos que la promesa
                cubre. Las cuotas fijas del despacho (accidentes, consorcio), las multas y las demás deudas
                no incluidas se siguen descontando.
              </p>
            </div>
          )}

          {/* La ruta nace en otra ciudad: esta oficina solo vende un tramo. */}
          {detailData?.valores?.oficina_es_origen_ruta === false && (
            <div className="mt-3 bg-amber-50 border border-amber-200 rounded-xl p-3">
              <div className="flex items-center gap-2">
                <i className="fas fa-route text-amber-600 text-xs" />
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-800">
                  Venta de tramo: su oficina no es el origen de la ruta
                </span>
              </div>
              <p className="mt-1 text-[11px] text-amber-900/80 font-semibold leading-snug">
                {detailData?.valores?.ruta_retencion?.nombre_ruta
                  ? `La ruta «${detailData.valores.ruta_retencion.nombre_ruta}» nace en otra ciudad. `
                  : ''}
                Esta oficina vendió pasajes para un bus que solo pasa por aquí: la venta se entrega completa
                y la retención se aplica en la oficina de origen.
              </p>
            </div>
          )}

          {/* Avisos de retenciones: deudas/cuotas pendientes del bus o socio.
              Son informativos y NO se imprimen en la hoja de despacho. */}
          {(detailData?.valores?.avisos_retencion || []).length > 0 && (
            <div className="mt-3.5 bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1.5">
              <div className="flex items-center gap-2">
                <i className="fas fa-exclamation-triangle text-amber-600 text-xs" />
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-800">
                  Cobros pendientes del bus / socio
                </span>
                <span className="ml-auto text-[9px] font-bold text-amber-700 bg-white/80 border border-amber-200 rounded-full px-2 py-0.5 whitespace-nowrap">
                  <i className="fas fa-eye-slash mr-1" />
                  Solo pantalla · no se imprime
                </span>
              </div>
              {detailData.valores.avisos_retencion.map((a, i) => (
                <p key={i} className="text-[11px] text-amber-900 leading-snug">{a.mensaje}</p>
              ))}
            </div>
          )}
        </div>

        {/* ═══ BOTÓN DE ACCIÓN PRINCIPAL (DESPACHO / REIMPRESIÓN) ═══ */}
        <div className="pt-2 flex flex-col items-center gap-2">
          {isDespachado ? (
            <div className="w-full max-w-md flex flex-col gap-2">
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between shadow-sm">
                <div className="flex items-center gap-2">
                  <i className="fas fa-check-circle text-emerald-600 text-sm" />
                  <span>Despachado en {detailData?.sucursal_actual?.nombre_sucursal || 'esta sucursal'} {detailData?.id_despacho_mi_sucursal ? `(#${detailData.id_despacho_mi_sucursal})` : ''}</span>
                </div>
                {despachosDelViaje.length > 1 && (
                  <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full border border-emerald-200">
                    {despachosDelViaje.length} despachos
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  const nombreUsuario = user?.nombre_usuario || user?.nombre || user?.username || '';
                  // Reimprimir el despacho de MI oficina, no el último del viaje:
                  // en un cambio de turno el último despacho es de otro oficinista.
                  const idDespachoOficina = detailData?.id_despacho_mi_sucursal;
                  const params = idDespachoOficina
                    ? `id_despacho=${idDespachoOficina}&id_viajes=${tripId}`
                    : `id_viajes=${tripId}`;
                  const idUsuario = user?.id_usuario ? `&id_usuario=${user.id_usuario}` : '';
                  const pdfUrl = baseUrl + buildPdfUrl(`/php/despachoViajePdf.php?${params}&usuario=${encodeURIComponent(nombreUsuario)}${idUsuario}`);
                  window.open(pdfUrl, '_blank');
                }}
                className="w-full h-12 text-xs font-bold rounded-xl text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 shadow-sm flex items-center justify-center gap-2 transition-all active:scale-95"
              >
                <i className="fas fa-print text-blue-600" />
                <span>Reimprimir Hoja de Despacho ({detailData?.sucursal_actual?.nombre_sucursal || 'PDF'})</span>
              </button>

              {hayVentasPendientes && (
                <>
                  {bloquePagoDespacho}
                  <div className="bg-amber-50 border border-amber-200 text-amber-900 px-3.5 py-2.5 rounded-xl text-[11px] font-semibold flex flex-col gap-1 shadow-sm">
                    <span className="flex items-center gap-1.5 font-black uppercase tracking-wider text-[10px] text-amber-800">
                      <i className="fas fa-layer-group text-amber-600" />
                      Ventas nuevas de este turno
                    </span>
                    <span>
                      {pendienteDespacho?.cantidad_boletos || 0} boleto(s) por ${pendienteDespacho?.boletos || '0.00'} ·
                      retención ${pendienteDespacho?.retencion || '0.00'} ·
                      a entregar <b>${pendienteDespacho?.entrega || '0.00'}</b>
                    </span>
                    <span className="text-[10px] font-medium text-amber-700">
                      Se despachan aparte de las ya entregadas en el despacho #{pendienteDespacho?.desde_despacho_id || ''}.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onDespachar}
                    disabled={despachando || noCumpliendo}
                    className="w-full h-12 text-xs font-extrabold rounded-xl text-white tracking-wider shadow-lg flex items-center justify-center gap-2 transition-all transform hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:transform-none"
                    style={{
                      background: despachando ? '#64748b' : 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
                      boxShadow: '0 8px 20px -4px rgba(16, 185, 129, 0.35)'
                    }}
                  >
                    {despachando ? (
                      <>
                        <i className="fas fa-spinner fa-spin text-base" />
                        <span>Despachando SRI...</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-check-circle text-base" />
                        <span>DESPACHAR TURNO N° {tripId}</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
              {despachosDelViaje.length > 0 && (
                <div className="w-full max-w-md bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs text-amber-900 shadow-sm flex flex-col gap-1">
                  <div className="flex items-center justify-between font-bold text-[11px]">
                    <span className="flex items-center gap-1.5 text-amber-800">
                      <i className="fas fa-info-circle text-amber-600" />
                      Despacho existente en otras oficinas:
                    </span>
                    <span className="bg-amber-100 text-amber-800 text-[10px] px-2 py-0.5 rounded-full">
                      {despachosDelViaje.length} registrado(s)
                    </span>
                  </div>
                  <div className="text-[10px] text-amber-700 font-medium">
                    {despachosDelViaje.map(d => `${d.nombre_sucursal || 'Oficina'} (#${d.id_despacho_viaje} - ${d.nombre_usuario || 'Oficinista'})`).join(' • ')}
                  </div>
                </div>
              )}

              {bloquePagoDespacho}

              <div className="w-full max-w-md flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onDespachar}
                  disabled={despachando || noCumpliendo || !hayVentasPendientes}
                  className="flex-1 h-13 text-sm font-extrabold rounded-xl text-white tracking-wider shadow-lg flex items-center justify-center gap-2 transition-all transform hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:transform-none"
                  style={{
                    background: despachando
                      ? '#64748b'
                      : 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
                    boxShadow: '0 8px 20px -4px rgba(16, 185, 129, 0.35)'
                  }}
                >
                  {despachando ? (
                    <>
                      <i className="fas fa-spinner fa-spin text-base" />
                      <span>Despachando SRI...</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-check-circle text-base" />
                      <span>DESPACHAR N° {tripId} {detailData?.sucursal_actual?.nombre_sucursal ? `(${detailData.sucursal_actual.nombre_sucursal})` : ''}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onNoCumple}
                  disabled={despachando || noCumpliendo}
                  className="h-13 px-4 text-xs font-bold rounded-xl text-rose-700 bg-rose-50 hover:bg-rose-100/90 border border-rose-200 shadow-sm flex items-center justify-center gap-1.5 transition-all transform hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 whitespace-nowrap"
                  title="Anular viaje como 'No Cumple' (elimina cobros automáticos pendientes y omite en auto-despachos)"
                >
                  {noCumpliendo ? (
                    <>
                      <i className="fas fa-spinner fa-spin text-sm text-rose-600" />
                      <span>Anulando...</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-ban text-sm text-rose-500" />
                      <span>No Cumple</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-[11px] text-slate-400 font-medium text-center">
                Al despachar se emitirá la hoja de ruta en SRI. Si el bus no salió, presione <strong>No Cumple</strong> para anular el viaje y sus deudas.
              </p>
              {!hayVentasPendientes && (
                <p className="text-[11px] font-semibold text-amber-700 text-center">
                  Su oficina no tiene ventas pendientes de despacho en este viaje.
                </p>
              )}
            </>
          )}
        </div>

      </div>
    </main>
  );
};

export default DespachoTripDetail;

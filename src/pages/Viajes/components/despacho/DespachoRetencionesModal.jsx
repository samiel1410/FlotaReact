import React from 'react';

const formatFecha = (f) => {
  if (!f || f === '0000-00-00' || String(f).startsWith('0000-00-00')) return null;
  try {
    const d = new Date(f);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return null;
  }
};

const fmt = (v) => `$${parseFloat(v || 0).toFixed(2)}`;

// Tipo de cobro de cada concepto: se deduce de cómo lo aplica el motor
// (multa, cuota fija, costo por asiento, deuda, cobro del bus o comisión %),
// sin depender del nombre que el inquilino le haya puesto al concepto.
const TIPOS_COBRO = {
  MULTA: {
    key: 'MULTA',
    label: 'Multa',
    icon: 'fa-gavel',
    clase: 'bg-rose-50 text-rose-700 border-rose-200',
    detalle: 'Multa: se descuenta primero y del 100% de la venta.',
  },
  CUOTA_FIJA: {
    key: 'CUOTA_FIJA',
    label: 'Cuota fija',
    icon: 'fa-coins',
    clase: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    detalle: 'Cuota fija del despacho (accidentes, consorcio, unión): se descuenta del 100% de la venta.',
  },
  COSTO_ASIENTO: {
    key: 'COSTO_ASIENTO',
    label: 'Costo por asiento',
    icon: 'fa-boxes-stacked',
    clase: 'bg-teal-50 text-teal-700 border-teal-200',
    detalle: 'Costo directo por pasajero (ej. aguas): se descuenta de toda la venta.',
  },
  DEUDA_SOCIO: {
    key: 'DEUDA_SOCIO',
    label: 'Deuda del socio',
    icon: 'fa-user-tag',
    clase: 'bg-purple-50 text-purple-700 border-purple-200',
    detalle: 'Deuda pendiente del socio o del bus que se descuenta en el despacho.',
  },
  COBRO_BUS: {
    key: 'COBRO_BUS',
    label: 'Cobro del bus',
    icon: 'fa-file-invoice-dollar',
    clase: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    detalle: 'Cobro del bus: se descuenta del 100% de la venta hasta saldar su saldo.',
  },
  COBRO_AUTOMATICO: {
    key: 'COBRO_AUTOMATICO',
    label: 'Cobro automático',
    icon: 'fa-robot',
    clase: 'bg-blue-50 text-blue-700 border-blue-200',
    detalle: 'Cobro que el sistema genera automáticamente en el despacho.',
  },
  SOBRANTE: {
    key: 'SOBRANTE',
    label: 'Sobrante del %',
    icon: 'fa-percent',
    clase: 'bg-amber-50 text-amber-700 border-amber-200',
    detalle: 'Se descuenta del sobrante que queda después de la comisión.',
  },
  COMISION: {
    key: 'COMISION',
    label: 'Comisión % oficina',
    icon: 'fa-percentage',
    clase: 'bg-sky-50 text-sky-700 border-sky-200',
    detalle: 'Comisión/cuota administrativa: se descuenta del % de retención configurado para la oficina.',
  },
};

const getTipoCobro = (item = {}) => {
  const esDeuda = item.origen === 'DEUDA' || item.tipo === 'DEUDA_SOCIO';

  if (item.es_multa) return TIPOS_COBRO.MULTA;
  if (item.es_cuota_fija || item.esCuotaFija) return TIPOS_COBRO.CUOTA_FIJA;
  if (item.bolsa_total) return TIPOS_COBRO.COSTO_ASIENTO;
  // En las retenciones ya aplicadas el histórico solo marca el cobro
  // automático; si además fue total, es una cuota fija del despacho.
  if (item.tipo === 'COBRO_AUTOMATICO' && Number(item.cobro_total_despacho) === 1) return TIPOS_COBRO.CUOTA_FIJA;
  if (esDeuda) return TIPOS_COBRO.DEUDA_SOCIO;
  if (item.tope === 'TOTAL') return TIPOS_COBRO.COBRO_BUS;
  if (item.tope === 'SOBRANTE') return TIPOS_COBRO.SOBRANTE;
  if (item.tipo === 'COBRO_AUTOMATICO') return TIPOS_COBRO.COBRO_AUTOMATICO;
  return TIPOS_COBRO.COMISION;
};

// De dónde sale el dinero de cada concepto (complementa al tipo de cobro).
const getBaseCobroTexto = (item = {}) => {
  if (item.tope === 'TOTAL' || item.bolsa_total) return '100% de la venta';
  if (item.tope === 'SOBRANTE') return 'del sobrante del %';
  const pct = parseFloat(item.porcentaje_usado ?? 0) || 0;
  return pct > 0 ? `del ${pct.toFixed(2)}% de la oficina` : 'del % de la oficina';
};

export const DespachoRetencionesModal = ({
  valores,
  valoresVista,
  sucursalActual,
  deudas,
  unidad,
  viajeDesc,
  onClose,
}) => {
  // Determinar la sucursal activa
  const valoresSucursal = valoresVista?.esPorSucursal
    ? valoresVista
    : (valores?.sucursal_usuario || (valores?.sucursales_desglose?.length === 1 ? valores.sucursales_desglose[0] : null));

  const nombreSucursalActiva = valoresVista?.sucursalNombre || sucursalActual?.nombre_sucursal || valores?.sucursal_usuario?.nombre_sucursal || 'Mi Sucursal';

  // Boletos de la sucursal activa: si esa sucursal no vendió boletos en este viaje
  // el modal arranca en "Consolidado General" para no mostrar todo en $0.00.
  const boletosSucursalActiva = parseFloat(
    (valoresVista?.esPorSucursal ? valoresVista?.boletos : valores?.sucursal_usuario?.boletos) ?? 0
  ) || 0;

  const [modoVista, setModoVista] = React.useState(
    valoresSucursal && boletosSucursalActiva > 0 ? 'SUCURSAL' : 'GENERAL'
  );

  const avisosRetencion = React.useMemo(() => valores?.avisos_retencion || [], [valores?.avisos_retencion]);
  const frecuenciaRetencion = valores?.frecuencia_retencion || null;
  const conceptosTodos = React.useMemo(() => valores?.conceptos_retencion || [], [valores?.conceptos_retencion]);
  const conceptosRetencion = React.useMemo(
    // Solo los conceptos que REALMENTE se cobran: los que quedan en $0 no aportan
    // nada aquí (su saldo pendiente ya se informa en "Cobros pendientes").
    () => conceptosTodos.filter(c => parseFloat(c.aplicado || 0) > 0),
    [conceptosTodos]
  );
  const conceptosSinFrecuencia = React.useMemo(
    () => conceptosTodos.filter(c => c.aplica === false && c.motivo_no_aplica === 'NO_APLICA_FRECUENCIA'),
    [conceptosTodos]
  );
  const oficinaNoEsOrigenRuta = valores?.oficina_es_origen_ruta === false;
  const rutaRetencion = valores?.ruta_retencion || null;
  const conceptosPendientes = React.useMemo(() => valores?.conceptos_pendientes || [], [valores?.conceptos_pendientes]);

  // Resumen por TIPO de cobro de lo que realmente se va a retener en el
  // próximo despacho (los conceptos ya vienen filtrados a los que se cobran).
  const resumenTiposCobro = React.useMemo(() => {
    const mapa = new Map();
    for (const c of conceptosRetencion) {
      const aplicado = parseFloat(c.aplicado || 0);
      if (!(aplicado > 0)) continue;
      const tipo = getTipoCobro(c);
      const acumulado = mapa.get(tipo.key) || { ...tipo, cantidad: 0, monto: 0 };
      acumulado.cantidad += 1;
      acumulado.monto += aplicado;
      mapa.set(tipo.key, acumulado);
    }
    return [...mapa.values()].sort((a, b) => b.monto - a.monto);
  }, [conceptosRetencion]);

  // Tipo de cobro por nombre: las retenciones ya aplicadas no conservan los
  // flags del motor (bolsa_total / es_cuota_fija), así que se recuperan del
  // desglose de conceptos para no etiquetar mal, por ejemplo, AGUAS.
  const tipoCobroPorConcepto = React.useMemo(() => {
    const mapa = new Map();
    for (const c of conceptosTodos) {
      const nombre = String(c.concepto || '').trim();
      if (nombre && !mapa.has(nombre)) mapa.set(nombre, getTipoCobro(c));
    }
    return mapa;
  }, [conceptosTodos]);

  // Ajustes autorizados del despacho (devolución de retención / egresos).
  const devolucionAjuste = parseFloat(valoresVista?.devolucion ?? valores?.devolucion ?? 0) || 0;
  const egresosAjuste = parseFloat(valoresVista?.egresos ?? valores?.egresos ?? 0) || 0;
  const ajustesDetalle = Array.isArray(valores?.ajustes_despacho) ? valores.ajustes_despacho : [];
  // En el turno pendiente los ajustes se capturan en el panel de despacho; los
  // históricos pertenecen a despachos anteriores y no deben mezclarse aquí.
  const ajustesDetalleMostrar = valoresVista?.esTurnoPendiente ? [] : ajustesDetalle;

  const isSucursal = modoVista === 'SUCURSAL' && valoresSucursal;

  const totalBoletos = isSucursal
    ? parseFloat(valoresSucursal?.boletos ?? valoresSucursal?.total_boletos ?? valores?.boletos ?? 0)
    : parseFloat(valores?.boletos ?? 0);

  const totalRetenciones = isSucursal
    ? parseFloat(valoresSucursal?.retencion_aplicada ?? valoresSucursal?.retencion ?? valoresSucursal?.retencion_monto ?? valores?.retencion ?? 0)
    : parseFloat(valores?.retencion ?? 0);

  // Techo del % de retención (lo máximo que se podría retener con el porcentaje configurado)
  const techoRetencion = parseFloat(
    (isSucursal
      ? (valoresSucursal?.retencion_techo ?? valoresSucursal?.retencion ?? valoresSucursal?.retencion_monto)
      : valores?.retencion_porcentual) ?? 0
  ) || 0;

  const totalEntrega = isSucursal
    ? parseFloat(valoresSucursal?.entrega ?? (totalBoletos - totalRetenciones))
    : parseFloat(valores?.entrega ?? 0);

  // Cuando la oficina ya despachó toda su venta, el neto es lo ENTREGADO, no
  // un saldo pendiente: el rótulo debe decirlo para no confundirlo con dinero
  // que aún está en la caja.
  const saldoEntregado = Boolean(isSucursal && valoresVista?.esPorSucursal && valoresVista?.esTurnoPendiente === false);

  // Filtrar desglose de sucursales según el modo
  const sucursalesDesgloseFiltrado = React.useMemo(() => {
    const todosDesgloses = valores?.sucursales_desglose || [];
    if (!isSucursal) return todosDesgloses;

    const sucId = Number(sucursalActual?.id_sucursal || valoresSucursal?.id_sucursal || 0);
    const sucCod = String(sucursalActual?.suc_codigo || valoresSucursal?.suc_codigo || '').trim();
    const sucNom = String(nombreSucursalActiva || '').trim().toLowerCase();

    const matches = todosDesgloses.filter(s => {
      const sId = Number(s.id_sucursal || 0);
      const sCod = String(s.suc_codigo || '').trim();
      const sNom = String(s.nombre_sucursal || '').trim().toLowerCase();

      if (sucId > 0 && sId === sucId) return true;
      if (sucCod && sCod === sucCod) return true;
      if (sucNom && (sNom.includes(sucNom) || sucNom.includes(sNom))) return true;
      return false;
    });

    // La fila de la oficina debe cuadrar con el encabezado: `valoresVista`
    // trae la venta acumulada (o el turno pendiente) ya liquidada, mientras
    // que el desglose del backend puede traer solo el turno pendiente.
    return [{
      ...(matches[0] || {}),
      nombre_sucursal: nombreSucursalActiva,
      cantidad_boletos: valoresSucursal?.cantidad ?? valoresSucursal?.cantidad_boletos ?? matches[0]?.cantidad_boletos ?? 0,
      total_boletos: totalBoletos,
      porcentaje_retencion: valoresSucursal?.porcentaje_retencion ?? matches[0]?.porcentaje_retencion ?? 0,
      retencion_calculada: totalRetenciones,
      retencion_monto: totalRetenciones
    }];
  }, [valores?.sucursales_desglose, isSucursal, sucursalActual, valoresSucursal, nombreSucursalActiva, totalBoletos, totalRetenciones]);

  const retencionesRaw = valores?.retenciones_detalle || [];
  // Se ordena por el ORDEN REAL de aplicación que calculó el backend (así el
  // listado coincide con la secuencia en que se fue consumiendo el dinero).
  const retenciones = [...retencionesRaw].sort((a, b) => {
    const seqA = Number(a.orden_secuencia || 0);
    const seqB = Number(b.orden_secuencia || 0);
    if (seqA !== seqB) return seqA - seqB;

    const grpA = Number(a.grupo ?? (a.cobro_total_despacho == 1 ? 0 : (a.tipo === 'DEUDA_SOCIO' ? 1 : 2)));
    const grpB = Number(b.grupo ?? (b.cobro_total_despacho == 1 ? 0 : (b.tipo === 'DEUDA_SOCIO' ? 1 : 2)));
    if (grpA !== grpB) return grpA - grpB;

    const prioA = Number(a.prioridad ?? 3);
    const prioB = Number(b.prioridad ?? 3);
    return prioA - prioB;
  });

  const deudasItems = deudas?.items || [];

  // Resumen por tipo de lo YA retenido: se muestra también en viajes ya
  // despachados, donde el backend no envía `conceptos_retencion`.
  const resumenTiposCobroAplicadas = React.useMemo(() => {
    const mapa = new Map();
    for (const item of retenciones) {
      const monto = parseFloat(item.monto || 0);
      if (!(monto > 0)) continue;
      const tipo = tipoCobroPorConcepto.get(String(item.nombre || '').trim()) || getTipoCobro(item);
      const acumulado = mapa.get(tipo.key) || { ...tipo, cantidad: 0, monto: 0 };
      acumulado.cantidad += 1;
      acumulado.monto += monto;
      mapa.set(tipo.key, acumulado);
    }
    return [...mapa.values()].sort((a, b) => b.monto - a.monto);
  }, [retenciones, tipoCobroPorConcepto]);

  // IDs de deudas del socio que ya están incluidas en retenciones (para no duplicar)
  const idsDeudaEnRetenciones = new Set(
    retenciones.filter(r => r.tipo === 'DEUDA_SOCIO').map(r => r.id)
  );

  // Solo mostrar en "Otras Deudas" las que NO están siendo cobradas en este viaje
  const deudasNoIncluidas = deudasItems.filter(d => !idsDeudaEnRetenciones.has(d.id_deuda));

  const getPrioridadBadge = (item) => {
    const esCobro = item.tipo !== 'DEUDA_SOCIO';
    const esCobroTotal = Number(item.cobro_total_despacho) === 1;

    if (item.es_cuota_fija || item.esCuotaFija) {
      return (
        <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-md border border-emerald-200">
          <i className="fas fa-coins text-[9px]" /> Cuota fija del despacho
        </span>
      );
    }

    if (item.tope === 'SOBRANTE') {
      return (
        <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-md border border-emerald-200">
          <i className="fas fa-percent text-[9px]" /> Sobrante del %
        </span>
      );
    }

    // Sólo es "multa" cuando el concepto es realmente una multa (deuda con tope
    // del 100%); un cobro con tope del 100% es un cobro, no una multa.
    if (item.es_multa) {
      return (
        <span className="inline-flex items-center gap-1 bg-rose-100 text-rose-800 text-[10px] font-extrabold px-2 py-0.5 rounded-md border border-rose-200">
          <i className="fas fa-bolt text-[9px]" /> Multa (100% Boletos)
        </span>
      );
    }
    if (esCobro && esCobroTotal) {
      return (
        <span className="inline-flex items-center gap-1 bg-indigo-100 text-indigo-800 text-[10px] font-bold px-2 py-0.5 rounded-md border border-indigo-200">
          <i className="fas fa-file-invoice-dollar text-[9px]" /> Cobro 100% Boletos
        </span>
      );
    }
    if (item.tipo === 'DEUDA_SOCIO') {
      return (
        <span className="inline-flex items-center gap-1 bg-purple-100 text-purple-800 text-[10px] font-bold px-2 py-0.5 rounded-md border border-purple-200">
          <i className="fas fa-user-tag text-[9px]" /> Deuda Socio (Prio {item.prioridad || 1})
        </span>
      );
    }
    
    // Cobros de Unidad (Grupo 2)
    const prio = item.prioridad || 3;
    const prioLabels = {
      1: 'Orden 1 (Máxima)',
      2: 'Orden 2 (Alta)',
      3: 'Orden 3 (Media-Alta)',
      4: 'Orden 4 (Media)',
      5: 'Orden 5 (Media-Baja)',
      6: 'Orden 6 (Baja)',
      7: 'Orden 7 (Baja 2)',
      8: 'Orden 8 (Muy Baja)',
      9: 'Orden 9 (Muy Baja 2)',
      10: 'Orden 10 (Mínima)',
    };
    const label = prioLabels[prio] || `Orden ${prio}`;

    const colorClasses = {
      1: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      2: 'bg-blue-100 text-blue-800 border-blue-300',
      3: 'bg-indigo-100 text-indigo-800 border-indigo-300',
      4: 'bg-amber-100 text-amber-800 border-amber-300',
      5: 'bg-amber-100/80 text-amber-700 border-amber-200',
      6: 'bg-slate-100 text-slate-700 border-slate-300',
      7: 'bg-slate-100 text-slate-700 border-slate-300',
      8: 'bg-slate-100 text-slate-600 border-slate-200',
      9: 'bg-slate-100 text-slate-600 border-slate-200',
      10: 'bg-slate-100 text-slate-500 border-slate-200',
    };
    const colorClass = colorClasses[prio] || 'bg-slate-100 text-slate-700 border-slate-200';

    return (
      <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${colorClass}`}>
        <i className="fas fa-sort-amount-down text-[9px]" /> {label}
      </span>
    );
  };

  const tipoBadge = (item) => {
    if (item.tipo === 'COBRO_AUTOMATICO') return (
      <span className="bg-blue-50 text-blue-700 text-[9px] font-bold px-1.5 py-0.5 rounded border border-blue-200">
        Automático
      </span>
    );
    if (item.tipo === 'SISTEMA') return (
      <span className="bg-slate-100 text-slate-700 text-[9px] font-bold px-1.5 py-0.5 rounded border border-slate-200">
        Concepto del sistema
      </span>
    );
    return null;
  };

  const dotColor = (item) => {
    if (item.tipo === 'COBRO_AUTOMATICO') return 'bg-blue-500';
    if (item.tipo === 'DEUDA_SOCIO') return 'bg-purple-500';
    if (item.tipo === 'SISTEMA') return 'bg-slate-400';
    if (item.cobro_total_despacho == 1) return 'bg-rose-600';
    return 'bg-indigo-500';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-150 flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="bg-slate-50 px-6 py-4 flex flex-wrap items-center justify-between border-b border-slate-200 shrink-0 gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center shadow-sm">
              <i className="fas fa-receipt text-lg" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-800 flex items-center gap-2">
                <span>Desglose de Retenciones y Gastos</span>
                {isSucursal && (
                  <span className="bg-blue-100 text-blue-800 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-blue-200">
                    {nombreSucursalActiva}
                  </span>
                )}
                {valores?.promesa_vigente && (
                  <span
                    className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border bg-amber-100 text-amber-800 border-amber-200"
                    title="La promesa vigente cubre solo los conceptos seleccionados. Las cuotas fijas del despacho (accidentes, consorcio), las multas y las demás deudas no incluidas se siguen reteniendo."
                  >
                    Promesa de pago vigente
                  </span>
                )}
                {!valores?.promesa_vigente && valores?.sin_retencion_total && (
                  <span
                    className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border bg-rose-600 text-white border-rose-700"
                    title="La ruta/frecuencia está configurada con entrega completa para esta agencia."
                  >
                    Frecuencia sin retención total
                  </span>
                )}
                {oficinaNoEsOrigenRuta && (
                  <span
                    className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border bg-amber-100 text-amber-800 border-amber-200"
                    title="La ruta nace en otra ciudad: esta oficina solo vende un tramo y entrega la venta completa."
                  >
                    Oficina no es origen de la ruta
                  </span>
                )}
                {frecuenciaRetencion && frecuenciaRetencion.modo !== 'NORMAL' && (
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                      frecuenciaRetencion.modo === 'SIN_RETENCION'
                        ? 'bg-rose-100 text-rose-700 border-rose-200'
                        : frecuenciaRetencion.modo === 'SIN_RETENCION_TOTAL'
                          ? 'bg-rose-600 text-white border-rose-700'
                          : 'bg-indigo-100 text-indigo-700 border-indigo-200'
                    }`}
                    title={`Ruta ${frecuenciaRetencion.id_ruta || ''} · ${frecuenciaRetencion.hora || 'toda la ruta'}`}
                  >
                    {frecuenciaRetencion.modo === 'SIN_RETENCION'
                      ? 'Frecuencia sin retención de %'
                      : frecuenciaRetencion.modo === 'SIN_RETENCION_TOTAL'
                        ? 'Frecuencia sin retención total'
                        : 'Retención con % de la agencia'}
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500 font-medium">{viajeDesc} {unidad?.numero_unidad ? `— Bus ${unidad.numero_unidad}` : ''}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Pestañas / Filtro Sucursal vs General dentro del Modal */}
            <div className="flex items-center bg-slate-200/80 p-0.5 rounded-xl border border-slate-300/60 text-xs font-bold">
              <button
                type="button"
                onClick={() => setModoVista('SUCURSAL')}
                className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 ${
                  modoVista === 'SUCURSAL'
                    ? 'bg-white text-blue-700 shadow-sm font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <i className="fas fa-building text-[10px]" />
                <span>Solo {nombreSucursalActiva}</span>
              </button>
              <button
                type="button"
                onClick={() => setModoVista('GENERAL')}
                className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 ${
                  modoVista === 'GENERAL'
                    ? 'bg-white text-blue-700 shadow-sm font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <i className="fas fa-globe text-[10px]" />
                <span>Consolidado General</span>
              </button>
            </div>

            <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 flex items-center justify-center transition-colors">
              <i className="fas fa-times text-sm" />
            </button>
          </div>
        </div>

        {/* Resumen Superior */}
        <div className="p-4 bg-gradient-to-r from-slate-50 via-rose-50/30 to-slate-50 border-b border-slate-200 shrink-0 grid grid-cols-3 gap-3">
          <div className="bg-white p-3 rounded-xl border border-blue-100 shadow-sm text-center">
            <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider block">
              Recaudación Boletos {isSucursal ? `(${nombreSucursalActiva})` : ''}
            </span>
            <span className="text-base font-black font-mono text-blue-900 mt-0.5 block">{fmt(totalBoletos)}</span>
          </div>
          <div className="bg-white p-3 rounded-xl border border-rose-200 shadow-sm text-center">
            <span className="text-[10px] font-bold text-rose-600 uppercase tracking-wider block">
              Total Retenido {isSucursal ? `(${nombreSucursalActiva})` : ''}
            </span>
            <span className="text-base font-black font-mono text-rose-600 mt-0.5 block">-{fmt(totalRetenciones)}</span>
            {techoRetencion > totalRetenciones + 0.009 && (
              <span className="text-[9px] font-bold text-slate-400 block mt-0.5">
                Techo del %: {fmt(techoRetencion)}
              </span>
            )}
          </div>
          <div className="bg-white p-3 rounded-xl border border-emerald-200 shadow-sm text-center">
            <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">
              {saldoEntregado ? 'Neto Entregado' : 'Neto a Entregar'} {isSucursal ? `(${nombreSucursalActiva})` : ''}
            </span>
            <span className="text-base font-black font-mono text-emerald-700 mt-0.5 block">{fmt(totalEntrega)}</span>
          </div>
        </div>

        {/* Contenido */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">

          {(devolucionAjuste > 0.009 || egresosAjuste > 0.009) && (
            <div className="border border-emerald-200 rounded-xl overflow-hidden bg-emerald-50/40 shadow-sm">
              <div className="bg-emerald-50 px-4 py-2.5 border-b border-emerald-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <i className="fas fa-sliders-h text-emerald-600 text-xs" />
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-emerald-900">
                    Ajustes autorizados del despacho
                  </h4>
                </div>
                <span className="text-[10px] font-black font-mono text-emerald-800">
                  {devolucionAjuste > 0.009 ? `+$${devolucionAjuste.toFixed(2)}` : ''}
                  {devolucionAjuste > 0.009 && egresosAjuste > 0.009 ? ' · ' : ''}
                  {egresosAjuste > 0.009 ? `-$${egresosAjuste.toFixed(2)}` : ''}
                </span>
              </div>
              <div className="px-4 py-2.5 space-y-1.5">
                {devolucionAjuste > 0.009 && (
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
                    <span className="flex items-center gap-1.5">
                      <i className="fas fa-rotate-left text-emerald-600 text-[10px]" />
                      Devolución de retención
                    </span>
                    <span className="font-mono text-emerald-700">+${devolucionAjuste.toFixed(2)}</span>
                  </div>
                )}
                {egresosAjuste > 0.009 && (
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
                    <span className="flex items-center gap-1.5">
                      <i className="fas fa-receipt text-rose-500 text-[10px]" />
                      Egresos pagados por la oficina
                    </span>
                    <span className="font-mono text-rose-600">-${egresosAjuste.toFixed(2)}</span>
                  </div>
                )}
                {ajustesDetalleMostrar.map((ajuste, index) => {
                  const esDevolucion = String(ajuste.tipo || '').toUpperCase() === 'DEVOLUCION';
                  return (
                    <p key={index} className="text-[10px] font-semibold text-slate-500 leading-snug">
                      <b className={esDevolucion ? 'text-emerald-700' : 'text-rose-600'}>
                        {esDevolucion ? 'Devolución' : 'Egreso'} ${Number(ajuste.monto || 0).toFixed(2)}:
                      </b>{' '}
                      {ajuste.motivo || 'Sin motivo'}
                      {esDevolucion && ajuste.nombre_usuario_autoriza
                        ? ` · Autoriza: ${ajuste.nombre_usuario_autoriza}`
                        : ''}
                    </p>
                  );
                })}
              </div>
            </div>
          )}

          {oficinaNoEsOrigenRuta && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
              <div className="flex items-center gap-2">
                <i className="fas fa-route text-amber-600 text-xs" />
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-800">
                  Venta de tramo: esta oficina no es el origen de la ruta
                </span>
              </div>
              <p className="mt-1 text-[11px] text-amber-900/80 font-semibold leading-snug">
                {rutaRetencion?.nombre_ruta ? `La ruta «${rutaRetencion.nombre_ruta}» nace en otra ciudad. ` : ''}
                Esta oficina vendió pasajes para un bus que solo pasa por aquí, así que su venta se entrega
                completa: no se descuenta comisión ni cuotas fijas. La retención corresponde a la oficina de origen.
              </p>
            </div>
          )}

          {conceptosSinFrecuencia.length > 0 && (
            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3">
              <div className="flex items-center gap-2">
                <i className="fas fa-clock text-indigo-600 text-xs" />
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-800">
                  Conceptos que no aplican en esta frecuencia
                </span>
              </div>
              <p className="mt-1 text-[11px] text-indigo-900/80 font-semibold leading-snug">
                {conceptosSinFrecuencia.map((c) => c.concepto).join(', ')}.
                {' '}Están configurados solo para otras rutas u horarios de esta oficina.
              </p>
            </div>
          )}

          {/* Desglose de Retenciones por Sucursal de Venta */}
          {sucursalesDesgloseFiltrado && sucursalesDesgloseFiltrado.length > 0 && (
            <div className="border border-blue-200 rounded-xl overflow-hidden bg-blue-50/20 shadow-sm">
              <div className="bg-blue-50/80 px-4 py-2.5 border-b border-blue-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <i className="fas fa-building text-blue-600 text-xs" />
                  <h4 className="text-xs font-black uppercase tracking-wider text-blue-900">
                    {isSucursal ? `Retención de Sucursal: ${nombreSucursalActiva}` : 'Retención por Sucursal / Oficina de Venta'}
                  </h4>
                </div>
                <span className="text-[10px] font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full border border-blue-200">
                  {sucursalesDesgloseFiltrado.length} {sucursalesDesgloseFiltrado.length === 1 ? 'sucursal' : 'sucursales'}
                </span>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-blue-100 text-slate-500 text-[10px] font-black uppercase tracking-wider">
                    <th className="px-3 py-2 text-left">Sucursal</th>
                    <th className="px-3 py-2 text-center w-24">Boletos</th>
                    <th className="px-3 py-2 text-right w-28">Total Venta</th>
                    <th className="px-3 py-2 text-center w-28">% Retención</th>
                    <th className="px-3 py-2 text-right w-28 text-rose-600">Retención</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blue-50">
                  {sucursalesDesgloseFiltrado.map((suc, sIdx) => (
                    <tr key={sIdx} className="hover:bg-blue-50/40 transition-colors">
                      <td className="px-3 py-2 font-bold text-slate-800 flex items-center gap-1.5">
                        <i className="fas fa-map-marker-alt text-blue-500 text-[10px]" />
                        {suc.nombre_sucursal || 'Oficina Principal'}
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-slate-700">
                        {suc.cantidad_boletos}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-slate-800">
                        {fmt(suc.total_boletos)}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span className="bg-indigo-50 text-indigo-700 font-mono font-black text-[10px] px-2 py-0.5 rounded-md border border-indigo-200">
                          {parseFloat(suc.porcentaje_retencion || 0).toFixed(2)}%
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-black text-rose-600 text-[12px]">
                        -{fmt(suc.retencion_calculada ?? suc.retencion_monto)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Banner de Jerarquía de Deducción */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 shadow-sm">
            <div className="flex items-center gap-2 font-bold text-slate-700">
              <i className="fas fa-layer-group text-rose-500" />
              <span>Jerarquía de Descuento:</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="bg-rose-100 text-rose-800 font-extrabold px-2 py-0.5 rounded border border-rose-200">1° Multas (100% Boletos)</span>
              <span className="text-slate-400">➔</span>
              <span className="bg-purple-100 text-purple-800 font-bold px-2 py-0.5 rounded border border-purple-200">2° Deudas Socio</span>
              <span className="text-slate-400">➔</span>
              <span className="bg-indigo-100 text-indigo-800 font-bold px-2 py-0.5 rounded border border-indigo-200">3° Cobros de Bus (Orden 1..10)</span>
            </div>
          </div>

          {/* Avisos de retenciones: deudas/cuotas del bus o socio que quedaron pendientes */}
          {avisosRetencion.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 shadow-sm">
              <div className="flex items-center gap-2 mb-1.5">
                <i className="fas fa-exclamation-triangle text-amber-600 text-xs" />
                <h4 className="text-[11px] font-black uppercase tracking-wider text-amber-800">
                  Cobros pendientes del bus / socio ({avisosRetencion.length})
                </h4>
              </div>
              <ul className="space-y-1.5">
                {avisosRetencion.map((a, i) => (
                  <li key={i} className="flex items-start gap-2 text-[11px] text-amber-900 leading-snug">
                    <i className="fas fa-circle text-[5px] mt-1.5 text-amber-500 shrink-0" />
                    <span>{a.mensaje}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Orden de aplicación por concepto (motor único de retenciones) */}
          {conceptosRetencion.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
              <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <i className="fas fa-sitemap text-slate-500 text-xs" />
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">
                    Orden de aplicación de conceptos
                  </h4>
                </div>
                <span className="text-[10px] font-bold text-slate-600 bg-white px-2 py-0.5 rounded-full border border-slate-200">
                  {conceptosRetencion.length} concepto{conceptosRetencion.length === 1 ? '' : 's'}
                </span>
              </div>

              {resumenTiposCobro.length > 0 && (
                <div
                  className="bg-white px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center gap-1.5"
                  title="Tipos de cobro que se descontarán en el despacho de esta oficina"
                >
                  <span className="text-[9px] font-black uppercase tracking-wider text-slate-500 mr-0.5">
                    Tipos de cobro a retener:
                  </span>
                  {resumenTiposCobro.map((tipo) => (
                    <span
                      key={tipo.key}
                      title={tipo.detalle}
                      className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg border ${tipo.clase}`}
                    >
                      <i className={`fas ${tipo.icon} text-[9px]`} />
                      {tipo.label}
                      <span className="font-mono font-black">-{fmt(tipo.monto)}</span>
                      {tipo.cantidad > 1 && (
                        <span className="text-[9px] font-black opacity-70">×{tipo.cantidad}</span>
                      )}
                    </span>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-xs">
                <thead>
                  <tr className="bg-slate-50/60 border-b border-slate-100 text-slate-500 text-[10px] font-black uppercase tracking-wider">
                    <th className="px-3 py-2 text-center w-14">Orden</th>
                    <th className="px-3 py-2 text-left">Concepto</th>
                    <th className="px-3 py-2 text-center w-40">Tipo de cobro</th>
                    <th className="px-3 py-2 text-right w-24">Saldo</th>
                    <th className="px-3 py-2 text-right w-24 text-rose-600">Retenido</th>
                    <th className="px-3 py-2 text-right w-28 text-amber-700">Queda pendiente</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {conceptosRetencion.map((c, i) => {
                    const aplicado = parseFloat(c.aplicado || 0);
                    const saldo = parseFloat(c.saldo || 0);
                    const pendiente = Math.max(0, saldo - aplicado);
                    const omitido = Boolean(c.omitido_por_falta_porcentaje);
                    const aplica = c.aplica !== false;
                    const motivoNoAplica = c.motivo_no_aplica || null;
                    const tipoCobro = getTipoCobro(c);
                    return (
                      <tr key={i} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-3 py-2.5 text-center">
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 border border-slate-300 font-mono font-bold text-slate-700 text-[11px]">
                            {i + 1}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-col gap-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-800">{c.concepto}</span>
                              <span className={`text-[9px] font-black px-1.5 py-0.5 rounded border ${
                                c.origen === 'COBRO'
                                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                  : 'bg-purple-50 text-purple-700 border-purple-200'
                              }`}>
                                {c.origen === 'COBRO' ? 'COBRO' : c.origen === 'SISTEMA' ? 'SISTEMA' : 'DEUDA'}
                              </span>
                              {c.cobrar_siempre ? (
                                <span className="text-[9px] font-black px-1.5 py-0.5 rounded border bg-rose-50 text-rose-700 border-rose-200">
                                  SIEMPRE
                                </span>
                              ) : null}
                            </div>
                            {omitido && (
                              <span className="text-[10px] text-amber-600 font-bold">
                                Pendiente: la sucursal no retiene % de la venta, no hay dinero para descontar
                              </span>
                            )}
                            {!aplica && (
                              <span className="text-[10px] text-slate-500 font-bold">
                                No se cobra: {motivoNoAplica === 'NO_APLICA_SUCURSAL'
                                  ? 'este cobro no aplica a la sucursal de este despacho'
                                  : motivoNoAplica === 'NO_APLICA_FRECUENCIA'
                                    ? 'este concepto está configurado solo para otras rutas u horarios de la oficina'
                                    : motivoNoAplica === 'YA_COBRADO_VIAJE'
                                      ? 'ya se cobró en un despacho anterior de esta oficina para este mismo viaje'
                                      : motivoNoAplica === 'YA_COBRADO_HOY'
                                        ? 'ya se cobró en otro despacho del bus'
                                        : 'no aplica en este despacho'}
                              </span>
                            )}
                            {aplica && !omitido && pendiente > 0 && aplicado > 0 && (
                              <span className="text-[10px] text-slate-500 font-bold">
                                Descontado parcialmente, queda saldo para el próximo despacho
                              </span>
                            )}
                            {aplica && !omitido && pendiente > 0 && aplicado === 0 && (
                              <span className="text-[10px] text-slate-500 font-bold">
                                Pendiente: no alcanzó el dinero de este despacho
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            title={tipoCobro.detalle}
                            className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded border ${tipoCobro.clase}`}
                          >
                            <i className={`fas ${tipoCobro.icon} text-[9px]`} /> {tipoCobro.label}
                          </span>
                          <span className="block text-[9px] text-slate-400 font-mono mt-0.5">
                            {getBaseCobroTexto(c)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-700">{fmt(saldo)}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-black text-rose-600">
                          {aplicado > 0 ? `-${fmt(aplicado)}` : <span className="text-slate-300">—</span>}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-amber-700">
                          {!aplica
                            ? <span className="text-[10px] font-black text-slate-500">NO SE COBRA</span>
                            : (omitido || pendiente > 0 ? fmt(pendiente) : <span className="text-slate-300">—</span>)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </div>
          )}

          {/* Tabla de retenciones */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-2">
                <i className="fas fa-list-ul text-rose-500" />
                Retenciones Aplicadas ({retenciones.length})
              </h4>
              <span className="text-[11px] font-medium text-slate-500">
                Ordenadas estrictamente según la prioridad configurada
              </span>
            </div>

            {retenciones.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-8 text-center text-slate-400">
                <i className="fas fa-hand-holding-usd text-3xl text-slate-300 mb-2" />
                <p className="text-xs font-bold text-slate-600">
                  {conceptosRetencion.length > 0 ? 'Retenciones aún no registradas' : 'No hay retenciones aplicadas'}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {conceptosRetencion.length > 0
                    ? 'El desglose de arriba es lo que descontará el próximo despacho de su oficina: esta venta todavía no se ha liquidado.'
                    : conceptosPendientes.length > 0
                      ? `${conceptosPendientes.length} concepto(s) con saldo pendiente (revisa los avisos).`
                      : 'Este viaje no tiene comisiones ni cobros pendientes por descontar.'}
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                {resumenTiposCobroAplicadas.length > 0 && (
                  <div className="bg-white px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center gap-1.5">
                    <span className="text-[9px] font-black uppercase tracking-wider text-slate-500 mr-0.5">
                      Tipos de cobro retenidos:
                    </span>
                    {resumenTiposCobroAplicadas.map((tipo) => (
                      <span
                        key={tipo.key}
                        title={tipo.detalle}
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg border ${tipo.clase}`}
                      >
                        <i className={`fas ${tipo.icon} text-[9px]`} />
                        {tipo.label}
                        <span className="font-mono font-black">-{fmt(tipo.monto)}</span>
                        {tipo.cantidad > 1 && (
                          <span className="text-[9px] font-black opacity-70">×{tipo.cantidad}</span>
                        )}
                      </span>
                    ))}
                  </div>
                )}
                <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[10px] font-black uppercase tracking-wider">
                      <th className="px-3 py-2.5 text-center w-14">Orden</th>
                      <th className="px-3 py-2.5 text-left">Concepto / Gasto</th>
                      <th className="px-3 py-2.5 text-center w-40">Tipo de cobro</th>
                      <th className="px-3 py-2.5 text-right w-24">Deuda Total</th>
                      <th className="px-3 py-2.5 text-right w-24 text-rose-600">Se Cobra</th>
                      <th className="px-3 py-2.5 text-right w-28 text-amber-700">Saldo Restante</th>
                      <th className="px-3 py-2.5 text-center w-24">Fecha</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {retenciones.map((item, idx) => {
                      const saldoRestante = parseFloat(item.saldo_restante ?? 0);
                      const montoCobrado = parseFloat(item.monto || 0);
                      const totalDeuda = montoCobrado + saldoRestante;
                      const fechaFmt = formatFecha(item.fecha);
                      const tipoCobro = tipoCobroPorConcepto.get(String(item.nombre || '').trim())
                        || getTipoCobro(item);

                      return (
                        <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                          {/* Secuencia / Orden de cobro */}
                          <td className="px-3 py-3 text-center">
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 border border-slate-300 font-mono font-bold text-slate-700 text-[11px]">
                              {idx + 1}
                            </span>
                          </td>

                          {/* Concepto + origen + prioridad */}
                          <td className="px-3 py-3">
                            <div className="flex flex-col gap-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor(item)}`} />
                                <span className="font-bold text-slate-800">{item.nombre}</span>
                                {tipoBadge(item)}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {getPrioridadBadge(item)}
                                {item.observacion && (
                                  <span className="text-[10px] text-slate-400 italic">{item.observacion}</span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Tipo de cobro */}
                          <td className="px-3 py-3 text-center">
                            <span
                              title={tipoCobro.detalle}
                              className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded border ${tipoCobro.clase}`}
                            >
                              <i className={`fas ${tipoCobro.icon} text-[9px]`} /> {tipoCobro.label}
                            </span>
                            <span className="block text-[9px] text-slate-400 font-mono mt-0.5">
                              {getBaseCobroTexto(item)}
                            </span>
                          </td>

                          {/* Deuda Total */}
                          <td className="px-3 py-3 text-right font-mono text-slate-500 text-[11px]">
                            {fmt(totalDeuda)}
                          </td>

                          {/* Monto cobrado este viaje */}
                          <td className="px-3 py-3 text-right">
                            <span className="font-black font-mono text-rose-600 text-[12px]">-{fmt(montoCobrado)}</span>
                          </td>

                          {/* Saldo restante tras este cobro */}
                          <td className="px-3 py-3 text-right">
                            {saldoRestante > 0 ? (
                              <span className="font-bold font-mono text-amber-700 text-[11px] bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
                                {fmt(saldoRestante)}
                              </span>
                            ) : (
                              <span className="text-emerald-600 font-bold text-[10px] bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                                ✓ Saldado
                              </span>
                            )}
                          </td>

                          {/* Fecha */}
                          <td className="px-3 py-3 text-center font-mono text-[11px] text-slate-500">
                            {item.tipo === 'COBRO_AUTOMATICO' || item.tipo === 'DEUDA_SOCIO' ? (
                              <span className="text-blue-500 text-[10px] bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">En despacho</span>
                            ) : fechaFmt ? (
                              <span className="inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 font-medium">
                                <i className="far fa-calendar-alt text-[9px] text-slate-400" />
                                {fechaFmt}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[10px] italic">Sin fecha</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-rose-50/60 border-t-2 border-rose-200 text-slate-800 font-extrabold">
                      <td colSpan={4} className="px-3 py-2.5 text-right uppercase tracking-wider text-[11px] text-rose-800">
                        Total Retenciones / Gastos Deducidos:
                      </td>
                      <td className="px-3 py-2.5 text-right font-black font-mono text-rose-700 text-sm">
                        -{fmt(totalRetenciones)}
                      </td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
                </div>
              </div>
            )}
          </div>

          {/* Deudas NO incluidas en este despacho */}
          {deudasNoIncluidas.length > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-200">
              <h4 className="text-xs font-black uppercase tracking-wider text-amber-700 mb-2.5 flex items-center gap-2">
                <i className="fas fa-exclamation-circle text-amber-500" />
                Deudas Pendientes NO Cobradas en este Viaje ({deudasNoIncluidas.length})
                <span className="text-[10px] font-medium text-slate-400 normal-case">
                  {deudasNoIncluidas.every((d) => d.cubierta_por_promesa)
                    ? '— cubiertas por promesa de pago'
                    : '— sin retención disponible'}
                </span>
              </h4>
              <div className="border border-amber-200 rounded-xl overflow-hidden bg-amber-50/30">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-amber-100/50 border-b border-amber-200 text-amber-900 text-[10px] font-black uppercase tracking-wider">
                      <th className="px-4 py-2 text-left">Concepto / Tipo</th>
                      <th className="px-4 py-2 text-right w-32">Saldo Pendiente</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100">
                    {deudasNoIncluidas.map((d, i) => (
                      <tr key={i}>
                        <td className="px-4 py-2.5 font-medium text-slate-700">
                          {d.concepto || d.tipo_nombre || 'Deuda'}
                          {d.cubierta_por_promesa && (
                            <span className="ml-2 inline-flex items-center gap-1 bg-amber-100 text-amber-800 text-[9px] font-bold px-1.5 py-0.5 rounded border border-amber-200 align-middle">
                              <i className="fas fa-handshake text-[8px]" /> Cubierta por promesa
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-black font-mono text-amber-800">
                          {fmt(d.saldo_pendiente)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Botón de cierre */}
        <div className="bg-slate-50 px-6 py-3.5 border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-bold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 rounded-xl border border-slate-200 shadow-sm transition-all active:scale-95"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};

export default DespachoRetencionesModal;

import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import Modal from '../../components/common/Modal';
import SocioBusSelector from '../../components/common/SocioBusSelector';
import AperturaCajaCobrosModal from '../../components/common/AperturaCajaCobrosModal';
import { dialog } from '../../components/common/dialog/dialog';
import { api } from '../../config/axios';
import { cajaCobrosService } from '../../services/cajaCobros.service';
import { OperacionesService } from '../../services/operaciones.service';
import { MediosPagoEditor, limpiarMedio, validarMediosLocal, fmtMoney, hoyLocalISO } from '../../components/operaciones/MediosPagoEditor';

const badge = (estado) => ({
  VIGENTE: 'bg-amber-100 text-amber-800 border-amber-200',
  CUMPLIDO: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  ANULADO: 'bg-slate-100 text-slate-600 border-slate-200',
}[estado] || 'bg-slate-100 text-slate-600 border-slate-200');

const Input = ({ label, children }) => (
  <div>
    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">{label}</label>
    {children}
  </div>
);
const inputCls = 'h-9 px-3 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none w-full';

const NuevoConvenioModal = ({ onClose, onSuccess }) => {
  const [idSocio, setIdSocio] = useState('');
  const [idBusIgnorado, setIdBusIgnorado] = useState('');
  const [cartera, setCartera] = useState([]);
  const [cargandoCartera, setCargandoCartera] = useState(false);
  const [seleccionados, setSeleccionados] = useState({});
  const [fechaInicio, setFechaInicio] = useState(hoyLocalISO());
  const [fechaVencimiento, setFechaVencimiento] = useState('');
  const [observacion, setObservacion] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!idSocio) { setCartera([]); setSeleccionados({}); return; }
    let activo = true;
    (async () => {
      setCargandoCartera(true);
      try {
        const res = await api.get('/deuda/carteraSocio', { params: { id_socio: idSocio } });
        if (!activo) return;
        const rows = (res.data?.data || []).filter((d) => Number(d.saldo_pendiente) > 0 && !['pagado', 'anulado'].includes(String(d.estado || '').toLowerCase()));
        setCartera(rows);
        setSeleccionados({});
      } catch {
        if (activo) { setCartera([]); toast.error('No se pudo cargar la cartera del socio'); }
      } finally { if (activo) setCargandoCartera(false); }
    })();
    return () => { activo = false; };
  }, [idSocio]);

  const clave = (d) => `${d.fuente === 'cobro' ? 'COBRO' : 'DEUDA'}:${d.id_deuda}`;
  const seleccionadosLista = useMemo(() => cartera.filter((d) => seleccionados[clave(d)]?.checked), [cartera, seleccionados]);
  const totalComprometido = useMemo(() => Math.round(seleccionadosLista.reduce((s, d) => s + (Number(seleccionados[clave(d)]?.monto) || 0), 0) * 100) / 100, [seleccionadosLista, seleccionados]);

  const toggle = (d) => {
    const k = clave(d);
    setSeleccionados((prev) => {
      const next = { ...prev };
      if (next[k]?.checked) delete next[k];
      else next[k] = { checked: true, monto: Number(d.saldo_pendiente || 0).toFixed(2) };
      return next;
    });
  };
  const cambiarMonto = (d, monto) => {
    const k = clave(d);
    setSeleccionados((prev) => ({ ...prev, [k]: { ...(prev[k] || { checked: true }), checked: true, monto } }));
  };

  const guardar = async () => {
    if (!idSocio) { toast.error('Seleccione el socio'); return; }
    if (!seleccionadosLista.length) { toast.error('Seleccione al menos una deuda o cobro'); return; }
    for (const d of seleccionadosLista) {
      const m = Number(seleccionados[clave(d)].monto);
      if (!(m > 0) || m > Number(d.saldo_pendiente) + 0.009) {
        toast.error(`Monto inválido para ${d.concepto}: debe ser mayor a 0 y no superar ${fmtMoney(d.saldo_pendiente)}`);
        return;
      }
    }
    if (!fechaInicio) { toast.error('Seleccione la fecha de inicio'); return; }
    if (fechaVencimiento && fechaVencimiento < fechaInicio) { toast.error('La fecha de vencimiento debe ser posterior a la de inicio'); return; }
    setGuardando(true);
    try {
      const res = await OperacionesService.crearConvenio({
        id_socio: Number(idSocio),
        fecha_inicio: fechaInicio,
        fecha_vencimiento: fechaVencimiento || null,
        observacion: observacion.trim(),
        documentos: seleccionadosLista.map((d) => ({
          tipo: d.fuente === 'cobro' ? 'COBRO' : 'DEUDA',
          id: Number(d.id_deuda),
          monto: Number(seleccionados[clave(d)].monto),
        })),
      });
      if (!res.success) { toast.error(res.message || 'No se pudo crear el convenio'); return; }
      toast.success(`Convenio ${res.data?.numero_convenio || ''} creado`);
      onSuccess?.();
      onClose?.();
    } finally { setGuardando(false); }
  };

  return (
    <Modal isOpen={true} onClose={onClose} title="Nuevo convenio de pago" width="max-w-4xl">
      <div className="space-y-4">
        <SocioBusSelector
          idSocio={idSocio}
          idBus={idBusIgnorado}
          onSocioChange={setIdSocio}
          onBusChange={setIdBusIgnorado}
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input label="Fecha de inicio *"><input type="date" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} className={inputCls} /></Input>
          <Input label="Fecha de vencimiento"><input type="date" value={fechaVencimiento} onChange={(e) => setFechaVencimiento(e.target.value)} className={inputCls} /></Input>
          <Input label="Observación"><input type="text" value={observacion} onChange={(e) => setObservacion(e.target.value)} placeholder="Condiciones del convenio..." className={inputCls} /></Input>
        </div>

        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <p className="text-[11px] font-black text-slate-600 uppercase tracking-wider">Deudas y cobros pendientes del socio</p>
            <p className="text-[11px] font-bold text-indigo-700">Comprometido: {fmtMoney(totalComprometido)}</p>
          </div>
          {!idSocio ? (
            <p className="py-6 text-center text-xs text-slate-400">Busque y seleccione un socio para ver su cartera pendiente.</p>
          ) : cargandoCartera ? (
            <p className="py-6 text-center text-xs text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando cartera...</p>
          ) : cartera.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">El socio no tiene deudas ni cobros pendientes.</p>
          ) : (
            <div className="max-h-64 overflow-auto">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 text-[10px] text-slate-500 uppercase sticky top-0">
                  <tr>
                    <th className="px-3 py-2 w-8"></th>
                    <th className="px-3 py-2 text-left">Tipo</th>
                    <th className="px-3 py-2 text-left">Concepto</th>
                    <th className="px-3 py-2 text-left">Bus</th>
                    <th className="px-3 py-2 text-right">Saldo</th>
                    <th className="px-3 py-2 text-right w-32">Monto a convenir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cartera.map((d) => {
                    const k = clave(d);
                    const sel = seleccionados[k];
                    return (
                      <tr key={k} className={sel?.checked ? 'bg-indigo-50/60' : ''}>
                        <td className="px-3 py-2 text-center">
                          <input type="checkbox" checked={Boolean(sel?.checked)} onChange={() => toggle(d)} className="h-4 w-4 accent-indigo-600" />
                        </td>
                        <td className="px-3 py-2">
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-black ${d.fuente === 'cobro' ? 'bg-violet-100 text-violet-700' : 'bg-blue-100 text-blue-700'}`}>{String(d.fuente || 'deuda').toUpperCase()}</span>
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-700">{d.concepto}<div className="text-[10px] text-slate-400">#{d.id_deuda} · {d.tipo_nombre}</div></td>
                        <td className="px-3 py-2 text-slate-500">{d.disco_buses || '-'}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-rose-600">{fmtMoney(d.saldo_pendiente)}</td>
                        <td className="px-3 py-2">
                          <input
                            type="number" min="0.01" max={d.saldo_pendiente} step="0.01"
                            value={sel?.monto ?? Number(d.saldo_pendiente).toFixed(2)}
                            disabled={!sel?.checked}
                            onChange={(e) => cambiarMonto(d, e.target.value)}
                            className="w-full h-8 px-2 text-right font-mono text-xs border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-400"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button onClick={onClose} disabled={guardando} className="px-4 py-2 text-xs font-bold bg-slate-100 text-slate-600 rounded-xl hover:bg-slate-200">Cancelar</button>
          <button onClick={guardar} disabled={guardando || !seleccionadosLista.length} className="px-5 py-2 text-xs font-bold bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50">
            {guardando ? <i className="fas fa-spinner fa-spin mr-1.5" /> : <i className="fas fa-file-signature mr-1.5" />}
            Crear convenio ({fmtMoney(totalComprometido)})
          </button>
        </div>
      </div>
    </Modal>
  );
};

const PagoConvenioModal = ({ convenio, onClose, onSuccess }) => {
  const saldo = Math.max(0, Number(convenio.monto_comprometido || convenio.monto_total || 0) - Number(convenio.monto_pagado || 0));
  const [medios, setMedios] = useState([]);
  const [config, setConfig] = useState({});
  const [caja, setCaja] = useState(null);
  const [cargandoCaja, setCargandoCaja] = useState(true);
  const [showApertura, setShowApertura] = useState(false);
  const [observacion, setObservacion] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [idempotencia] = useState(() => `conv-${convenio.id_convenio_pago}-${Date.now()}`);

  const cargarCaja = useCallback(async () => {
    setCargandoCaja(true);
    try {
      const res = await cajaCobrosService.validarCaja();
      setCaja(res.success && res.data?.id_caja ? res.data : null);
    } finally { setCargandoCaja(false); }
  }, []);

  useEffect(() => {
    cargarCaja();
    OperacionesService.getConfiguracion().then((res) => { if (res.success) setConfig(res.data || {}); });
  }, [cargarCaja]);

  const validacion = useMemo(() => validarMediosLocal(medios, config), [medios, config]);

  const guardar = async () => {
    if (!validacion.ok) { toast.error(validacion.error); return; }
    if (validacion.total > saldo + 0.009) { toast.error(`El total no puede superar el saldo del convenio (${fmtMoney(saldo)})`); return; }
    setGuardando(true);
    try {
      const res = await OperacionesService.registrarPagoObligaciones({
        id_convenio_pago: convenio.id_convenio_pago,
        medios: medios.map(limpiarMedio),
        id_caja: caja?.id_caja || undefined,
        observacion: observacion.trim(),
        idempotency_key: idempotencia,
      });
      if (!res.success) { toast.error(res.message || 'No se pudo registrar el pago'); return; }
      toast.success(`Pago registrado. Recibo N° ${res.data?.numero_recibo || ''}`);
      onSuccess?.();
      onClose?.();
    } finally { setGuardando(false); }
  };

  return (
    <>
      <Modal isOpen={true} onClose={onClose} title={`Registrar pago — ${convenio.numero_convenio || ''}`} width="max-w-2xl">
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
            <p className="text-slate-500">Socio: <b className="text-slate-800">{convenio.socio_nombre || '-'}</b></p>
            <p className="text-slate-500">Saldo pendiente del convenio: <b className="text-rose-600 font-mono font-black">{fmtMoney(saldo)}</b></p>
            <p className="text-[10px] text-slate-400">El pago se aplica automáticamente a los documentos pendientes en orden de registro.</p>
          </div>
          {!caja?.id_caja && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 flex items-center justify-between gap-3">
              <span><i className="fas fa-triangle-exclamation mr-1.5" />{cargandoCaja ? 'Verificando caja de cobros...' : 'No hay caja de cobros abierta en su oficina (necesaria si recibe efectivo).'}</span>
              {!cargandoCaja && <button type="button" onClick={() => setShowApertura(true)} className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold whitespace-nowrap">Aperturar caja</button>}
            </div>
          )}
          {caja?.id_caja && <p className="text-[11px] font-bold text-emerald-700"><i className="fas fa-lock-open mr-1" />Caja de cobros abierta #{caja.id_caja}</p>}
          <MediosPagoEditor
            medios={medios} onChange={setMedios} config={config} disabled={guardando}
            montoInicial={saldo.toFixed(2)} titulo="Medios de pago del convenio (puede combinar)"
          />
          <Input label="Observación">
            <input type="text" value={observacion} onChange={(e) => setObservacion(e.target.value)} placeholder="Ej: pago según convenio, entrega de cheque..." className={inputCls} />
          </Input>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button onClick={onClose} disabled={guardando} className="px-4 py-2 text-xs font-bold bg-slate-100 text-slate-600 rounded-xl hover:bg-slate-200">Cancelar</button>
            <button onClick={guardar} disabled={guardando || !validacion.ok} className="px-5 py-2 text-xs font-bold bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 disabled:opacity-50">
              {guardando ? <i className="fas fa-spinner fa-spin mr-1.5" /> : <i className="fas fa-hand-holding-dollar mr-1.5" />}Registrar pago
            </button>
          </div>
        </div>
      </Modal>
      <AperturaCajaCobrosModal isOpen={showApertura} onClose={() => setShowApertura(false)} onSuccess={() => { setShowApertura(false); cargarCaja(); }} />
    </>
  );
};

const DetalleConvenioModal = ({ id, onClose, onChanged }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pagando, setPagando] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await OperacionesService.detalleConvenio(id);
      if (res.success) setData(res.data || null);
      else toast.error(res.message || 'No se pudo cargar el convenio');
    } finally { setLoading(false); }
  }, [id]);

  useEffect(() => { cargar(); }, [cargar]);

  const anular = async () => {
    const r = await dialog.fire({
      title: 'Anular convenio', input: 'text', inputLabel: 'Motivo de anulación', inputPlaceholder: 'Describa el motivo...',
      showCancelButton: true, confirmButtonColor: '#dc2626', confirmButtonText: 'Anular', cancelButtonText: 'Cancelar',
      inputValidator: (v) => (!v || v.trim().length < 3 ? 'Ingrese un motivo (mínimo 3 caracteres)' : undefined),
    });
    if (!r.isConfirmed) return;
    const res = await OperacionesService.anularConvenio({ id_convenio_pago: data.id_convenio_pago, motivo: r.value.trim() });
    if (!res.success) { toast.error(res.message || 'No se pudo anular'); return; }
    toast.success('Convenio anulado');
    onChanged?.();
    onClose?.();
  };

  return (
    <>
      <Modal isOpen={true} onClose={onClose} title={`Convenio ${data?.numero_convenio || ''}`} width="max-w-4xl">
        {loading ? <p className="py-10 text-center text-xs text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando...</p> : !data ? <p className="py-10 text-center text-xs text-slate-400">No encontrado.</p> : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3"><p className="text-[10px] text-slate-400 font-bold uppercase">Socio</p><p className="font-bold text-slate-800">{data.socio_nombre}</p><p className="text-[10px] text-slate-500">{data.socio_cedula}</p></div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3"><p className="text-[10px] text-slate-400 font-bold uppercase">Estado</p><span className={`inline-block mt-1 px-2 py-0.5 rounded-full border text-[10px] font-black ${badge(data.estado)}`}>{data.estado}</span></div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3"><p className="text-[10px] text-slate-400 font-bold uppercase">Comprometido / Pagado</p><p className="font-mono font-black text-slate-800">{fmtMoney(data.monto_total)} <span className="text-emerald-600">/ {fmtMoney((data.detalles || []).reduce((s, d) => s + Number(d.monto_pagado || 0), 0))}</span></p></div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3"><p className="text-[10px] text-slate-400 font-bold uppercase">Vigencia</p><p className="font-semibold text-slate-700">{String(data.fecha_inicio || '').slice(0, 10)}{data.fecha_vencimiento ? ` → ${String(data.fecha_vencimiento).slice(0, 10)}` : ''}</p></div>
            </div>
            {data.observacion && <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3"><b>Observación:</b> {data.observacion}</p>}

            <div>
              <p className="text-[11px] font-black text-slate-600 uppercase tracking-wider mb-1.5">Documentos del convenio</p>
              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-52 overflow-y-auto">
                <table className="min-w-full text-xs">
                  <thead className="bg-slate-50 text-[10px] text-slate-500 uppercase sticky top-0"><tr><th className="px-3 py-2 text-left">Doc</th><th className="px-3 py-2 text-left">Concepto</th><th className="px-3 py-2 text-left">Bus</th><th className="px-3 py-2 text-right">Comprometido</th><th className="px-3 py-2 text-right">Pagado</th><th className="px-3 py-2 text-left">Estado</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.detalles || []).map((d) => (
                      <tr key={d.id_convenio_pago_detalle}>
                        <td className="px-3 py-2"><span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{d.documento_tipo}</span> #{d.documento_id}</td>
                        <td className="px-3 py-2 font-semibold text-slate-700">{d.concepto || '-'}</td>
                        <td className="px-3 py-2 text-slate-500">{d.disco_buses || '-'}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold">{fmtMoney(d.monto_comprometido)}</td>
                        <td className="px-3 py-2 text-right font-mono text-emerald-700">{fmtMoney(d.monto_pagado)}</td>
                        <td className="px-3 py-2"><span className={`px-1.5 py-0.5 rounded text-[9px] font-black ${d.estado === 'PAGADO' ? 'bg-emerald-100 text-emerald-700' : d.estado === 'ANULADO' ? 'bg-slate-100 text-slate-500' : 'bg-amber-100 text-amber-700'}`}>{d.estado}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <p className="text-[11px] font-black text-slate-600 uppercase tracking-wider mb-1.5">Pagos registrados</p>
              {(data.pagos || []).length === 0 ? <p className="text-xs text-slate-400">Aún no hay pagos registrados.</p> : (
                <div className="border border-slate-200 rounded-xl overflow-hidden max-h-44 overflow-y-auto">
                  <table className="min-w-full text-xs">
                    <thead className="bg-slate-50 text-[10px] text-slate-500 uppercase sticky top-0"><tr><th className="px-3 py-2 text-left">Fecha</th><th className="px-3 py-2 text-left">Recibo</th><th className="px-3 py-2 text-left">Medio</th><th className="px-3 py-2 text-right">Monto</th><th className="px-3 py-2 text-left">Estado</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data.pagos || []).map((p, idx) => (
                        <tr key={`${p.id_pago_medio || p.id_pago}-${idx}`}>
                          <td className="px-3 py-2 text-slate-600">{String(p.fecha_pago || '').slice(0, 16)}</td>
                          <td className="px-3 py-2 font-mono">#{String(p.id_pago).padStart(8, '0')}</td>
                          <td className="px-3 py-2">{p.tipo || '-'}{p.numero_comprobante ? ` · ${p.numero_comprobante}` : ''}{p.banco_nombre ? ` · ${p.banco_nombre}` : ''}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold">{fmtMoney(p.monto)}</td>
                          <td className="px-3 py-2"><span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${p.estado_medio === 'APLICADO' ? 'bg-emerald-100 text-emerald-700' : p.estado_medio === 'EN_CARTERA' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{p.estado_medio || p.estado}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              {data.estado === 'VIGENTE' && (
                <>
                  <button onClick={anular} className="px-4 py-2 text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 rounded-xl hover:bg-rose-100"><i className="fas fa-ban mr-1.5" />Anular convenio</button>
                  <button onClick={() => setPagando(true)} className="px-5 py-2 text-xs font-bold bg-emerald-600 text-white rounded-xl hover:bg-emerald-700"><i className="fas fa-hand-holding-dollar mr-1.5" />Registrar pago</button>
                </>
              )}
              <button onClick={onClose} className="px-4 py-2 text-xs font-bold bg-slate-100 text-slate-600 rounded-xl hover:bg-slate-200">Cerrar</button>
            </div>
          </div>
        )}
      </Modal>
      {pagando && data && (
        <PagoConvenioModal
          convenio={{ ...data, monto_comprometido: (data.detalles || []).reduce((s, d) => s + Number(d.monto_comprometido || 0), 0), monto_pagado: (data.detalles || []).reduce((s, d) => s + Number(d.monto_pagado || 0), 0) }}
          onClose={() => setPagando(false)}
          onSuccess={() => { setPagando(false); cargar(); onChanged?.(); }}
        />
      )}
    </>
  );
};

export const ConveniosPagoPage = () => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filtros, setFiltros] = useState({ estado: 'VIGENTE', buscar: '' });
  const [nuevo, setNuevo] = useState(false);
  const [detalleId, setDetalleId] = useState(null);

  const cargar = useCallback(async (f = filtros) => {
    setLoading(true);
    try {
      const params = {};
      if (f.estado) params.estado = f.estado;
      if (f.buscar.trim()) params.buscar = f.buscar.trim();
      const res = await OperacionesService.listarConvenios(params);
      if (!res.success) { toast.error(res.message || 'No se pudieron cargar los convenios'); setRows([]); return; }
      setRows(res.data || []);
    } finally { setLoading(false); }
  }, [filtros]);

  useEffect(() => { cargar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-xl font-black text-slate-800 flex items-center gap-2"><i className="fas fa-file-signature text-indigo-600" /> Convenios de pago</h1>
          <p className="text-xs text-slate-500 mt-1">Agrupe deudas y cobros de un socio en un convenio y registre pagos en efectivo, transferencia o cheque, incluso en oficina matriz.</p>
        </div>
        <button onClick={() => setNuevo(true)} className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5"><i className="fas fa-plus" />Nuevo convenio</button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-3 border-b border-slate-100 flex flex-wrap items-end gap-2.5">
          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Estado</label>
            <select value={filtros.estado} onChange={(e) => setFiltros((f) => ({ ...f, estado: e.target.value }))} className={`${inputCls} w-auto`}>
              <option value="VIGENTE">Vigentes</option><option value="CUMPLIDO">Cumplidos</option><option value="ANULADO">Anulados</option><option value="TODOS">Todos</option>
            </select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Buscar</label>
            <input type="text" value={filtros.buscar} onChange={(e) => setFiltros((f) => ({ ...f, buscar: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') cargar(); }} placeholder="N° convenio, socio, cédula..." className={inputCls} />
          </div>
          <button onClick={() => cargar()} disabled={loading} className="h-9 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold"><i className="fas fa-magnifying-glass mr-1.5" />Consultar</button>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
              <tr><th className="px-3 py-2.5 text-left">Convenio</th><th className="px-3 py-2.5 text-left">Socio</th><th className="px-3 py-2.5 text-left">Oficina</th><th className="px-3 py-2.5 text-center">Docs</th><th className="px-3 py-2.5 text-right">Comprometido</th><th className="px-3 py-2.5 text-right">Pagado</th><th className="px-3 py-2.5 text-right">Saldo</th><th className="px-3 py-2.5 text-left">Estado</th><th className="px-3 py-2.5 text-center">Ver</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? <tr><td colSpan={9} className="py-10 text-center text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando convenios...</td></tr>
              : rows.length === 0 ? <tr><td colSpan={9} className="py-10 text-center text-slate-400 font-semibold">No hay convenios registrados con este filtro.</td></tr>
              : rows.map((r) => {
                const saldo = Math.max(0, Number(r.monto_comprometido || 0) - Number(r.monto_pagado || 0));
                return (
                  <tr key={r.id_convenio_pago} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-mono font-black text-indigo-700">{r.numero_convenio}<div className="text-[10px] text-slate-400 font-sans font-medium">{String(r.fecha_creacion || '').slice(0, 10)}</div></td>
                    <td className="px-3 py-2.5"><p className="font-bold text-slate-800">{r.socio_nombre || '-'}</p><p className="text-[10px] text-slate-400">{r.socio_cedula || ''}</p></td>
                    <td className="px-3 py-2.5 text-slate-600">{r.nombre_sucursal || '-'}</td>
                    <td className="px-3 py-2.5 text-center font-bold">{r.cantidad_documentos}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold">{fmtMoney(r.monto_comprometido)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-700">{fmtMoney(r.monto_pagado)}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-black text-rose-600">{fmtMoney(saldo)}</td>
                    <td className="px-3 py-2.5"><span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-black ${badge(r.estado)}`}>{r.estado}</span></td>
                    <td className="px-3 py-2.5 text-center"><button onClick={() => setDetalleId(r.id_convenio_pago)} className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold hover:bg-indigo-100"><i className="fas fa-eye mr-1" />Detalle</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {nuevo && <NuevoConvenioModal onClose={() => setNuevo(false)} onSuccess={() => cargar()} />}
      {detalleId && <DetalleConvenioModal id={detalleId} onClose={() => setDetalleId(null)} onChanged={() => cargar()} />}
    </div>
  );
};

export default ConveniosPagoPage;

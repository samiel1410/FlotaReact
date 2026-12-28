import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import Modal from '../../components/common/Modal';
import { dialog } from '../../components/common/dialog/dialog';
import { OperacionesService } from '../../services/operaciones.service';
import { fmtMoney, hoyLocalISO } from '../../components/operaciones/MediosPagoEditor';

const inputCls = 'h-9 px-3 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none w-full';
const labelCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1';
const badgeEstado = (estado) => ({
  PENDIENTE: 'bg-amber-100 text-amber-800 border-amber-200',
  PAGADO: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  ANULADO: 'bg-slate-100 text-slate-600 border-slate-200',
}[estado] || 'bg-slate-100 text-slate-600 border-slate-200');

const TIPO_DOC_LABEL = { GUIA: 'Guía', NOTA_VENTA: 'Nota de venta', GUIA_COMPANIA: 'Guía compañía' };

const RedespachoPage = () => {
  const [tab, setTab] = useState('nuevo');
  const [habilitado, setHabilitado] = useState(true);
  const [configRows, setConfigRows] = useState([]);
  const [configForm, setConfigForm] = useState({});
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  const [documentos, setDocumentos] = useState([]);
  const [baseCalculo, setBaseCalculo] = useState('SUBTOTAL');
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [buscarDoc, setBuscarDoc] = useState('');
  const [seleccionados, setSeleccionados] = useState({});
  const [form, setForm] = useState({
    fecha: hoyLocalISO(),
    id_compania_asociada: '',
    porcentaje: '',
    base_calculo: 'SUBTOTAL',
    hora_frecuencia: '',
    ruta_nombre: '',
    origen: '',
    destino: '',
    observacion: '',
    pagar_ahora: false,
    caja_modulo: '',
  });
  const [creando, setCreando] = useState(false);

  const [redespachos, setRedespachos] = useState([]);
  const [loadingLista, setLoadingLista] = useState(false);
  const [filtrosLista, setFiltrosLista] = useState({ estado: 'TODOS', buscar: '' });
  const [detalle, setDetalle] = useState(null);
  const [loadingDetalle, setLoadingDetalle] = useState(false);

  const cargarConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const res = await OperacionesService.listarConfigRedespacho();
      if (!res.success) { toast.error(res.message || 'No se pudo cargar la configuración de redespacho'); return; }
      setHabilitado(Boolean(res.habilitado));
      const rows = Array.isArray(res.data) ? res.data : [];
      setConfigRows(rows);
      const next = {};
      rows.forEach((r) => {
        next[r.id_compania_asociada] = {
          porcentaje_default: String(Number(r.porcentaje_default || 0)),
          base_calculo: r.base_calculo || 'SUBTOTAL',
          dias_pago: String(Number(r.dias_pago || 0)),
          activo: Boolean(Number(r.activo) === 1),
        };
      });
      setConfigForm(next);
      setForm((f) => {
        if (f.id_compania_asociada) return f;
        const prim = rows.find((r) => Number(r.activo) === 1 && Number(r.estado_compania_asociada) === 1) || rows[0];
        if (!prim) return f;
        return {
          ...f,
          id_compania_asociada: String(prim.id_compania_asociada),
          porcentaje: String(Number(prim.porcentaje_default || 0)),
          base_calculo: prim.base_calculo || 'SUBTOTAL',
        };
      });
    } finally { setLoadingConfig(false); }
  }, []);

  const cargarDocumentos = useCallback(async (idCompania, buscar = '') => {
    if (!idCompania) { setDocumentos([]); return; }
    setLoadingDocs(true);
    try {
      const params = { id_compania_asociada: idCompania };
      if (buscar.trim()) params.buscar = buscar.trim();
      const res = await OperacionesService.documentosElegibles(params);
      if (!res.success) { toast.error(res.message || 'No se pudieron cargar documentos elegibles'); setDocumentos([]); return; }
      setDocumentos(Array.isArray(res.data) ? res.data : []);
      setBaseCalculo(res.base_calculo || 'SUBTOTAL');
      setSeleccionados({});
    } finally { setLoadingDocs(false); }
  }, []);

  const cargarRedespachos = useCallback(async (f = filtrosLista) => {
    setLoadingLista(true);
    try {
      const params = {};
      if (f.estado && f.estado !== 'TODOS') params.estado = f.estado;
      if (f.buscar.trim()) params.buscar = f.buscar.trim();
      const res = await OperacionesService.listarRedespachos(params);
      if (!res.success) { toast.error(res.message || 'No se pudieron cargar los redespachos'); setRedespachos([]); return; }
      setRedespachos(Array.isArray(res.data) ? res.data : []);
    } finally { setLoadingLista(false); }
  }, [filtrosLista]);

  useEffect(() => { cargarConfig(); }, [cargarConfig]);
  useEffect(() => { cargarRedespachos(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (form.id_compania_asociada) cargarDocumentos(form.id_compania_asociada, buscarDoc);
  }, [form.id_compania_asociada]); // eslint-disable-line react-hooks/exhaustive-deps

  const companiaSeleccionada = useMemo(
    () => configRows.find((r) => String(r.id_compania_asociada) === String(form.id_compania_asociada)),
    [configRows, form.id_compania_asociada]
  );

  const seleccionarCompania = (id) => {
    const c = configRows.find((r) => String(r.id_compania_asociada) === String(id));
    setForm((f) => ({
      ...f,
      id_compania_asociada: id,
      porcentaje: c ? String(Number(c.porcentaje_default || 0)) : '',
      base_calculo: c?.base_calculo || 'SUBTOTAL',
    }));
  };

  const docsSeleccionados = useMemo(
    () => documentos.filter((d) => seleccionados[`${d.documento_tipo}:${d.documento_id}`]),
    [documentos, seleccionados]
  );
  const totalDocumentos = useMemo(
    () => Math.round(docsSeleccionados.reduce((s, d) => s + (Number(d.valor) || 0), 0) * 100) / 100,
    [docsSeleccionados]
  );
  const pctNum = Number(String(form.porcentaje).replace(',', '.'));
  const pctValido = Number.isFinite(pctNum) && pctNum >= 0 && pctNum <= 100;
  const valorConvenio = pctValido ? Math.round(totalDocumentos * pctNum) / 100 : 0;
  const valorEmpresa = Math.round((totalDocumentos - valorConvenio) * 100) / 100;

  const toggleDoc = (d) => {
    const k = `${d.documento_tipo}:${d.documento_id}`;
    setSeleccionados((prev) => {
      const next = { ...prev };
      if (next[k]) delete next[k]; else next[k] = true;
      return next;
    });
  };
  const toggleTodos = () => {
    if (docsSeleccionados.length === documentos.length) setSeleccionados({});
    else setSeleccionados(Object.fromEntries(documentos.map((d) => [`${d.documento_tipo}:${d.documento_id}`, true])));
  };

  const crear = async () => {
    if (!form.id_compania_asociada) { toast.error('Seleccione el convenio/compañía'); return; }
    if (!docsSeleccionados.length) { toast.error('Seleccione al menos una guía o nota de venta'); return; }
    if (!pctValido) { toast.error('El porcentaje debe estar entre 0 y 100'); return; }
    if (!form.fecha) { toast.error('Seleccione la fecha del redespacho'); return; }
    setCreando(true);
    try {
      const res = await OperacionesService.crearRedespacho({
        fecha: form.fecha,
        hora_frecuencia: form.hora_frecuencia || undefined,
        id_compania_asociada: Number(form.id_compania_asociada),
        porcentaje: pctNum,
        base_calculo: form.base_calculo || baseCalculo,
        ruta_nombre: form.ruta_nombre.trim() || undefined,
        origen: form.origen.trim() || undefined,
        destino: form.destino.trim() || undefined,
        observacion: form.observacion.trim(),
        documentos: docsSeleccionados.map((d) => ({ tipo: d.documento_tipo, id: d.documento_id })),
        pagar_ahora: Boolean(form.pagar_ahora),
        caja_modulo: form.pagar_ahora && form.caja_modulo ? form.caja_modulo : undefined,
      });
      if (!res.success) { toast.error(res.message || 'No se pudo registrar el redespacho'); return; }
      toast.success(`${res.message || 'Redespacho registrado'} · ${res.data?.numero_redespacho || ''}`);
      setSeleccionados({});
      setForm((f) => ({ ...f, observacion: '', pagar_ahora: false }));
      cargarDocumentos(form.id_compania_asociada, buscarDoc);
      cargarRedespachos();
      setTab('historial');
    } finally { setCreando(false); }
  };

  const guardarConfigFila = async (row) => {
    const f = configForm[row.id_compania_asociada] || {};
    const pct = Number(String(f.porcentaje_default).replace(',', '.'));
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) { toast.error('Porcentaje inválido (0 a 100)'); return; }
    setSavingConfig(true);
    try {
      const res = await OperacionesService.guardarConfigRedespacho({
        id_compania_asociada: Number(row.id_compania_asociada),
        porcentaje_default: pct,
        base_calculo: f.base_calculo || 'SUBTOTAL',
        dias_pago: parseInt(f.dias_pago, 10) || 0,
        activo: Boolean(f.activo),
      });
      if (!res.success) { toast.error(res.message || 'No se pudo guardar la configuración'); return; }
      toast.success(`Configuración de ${row.nombre_compania_asociada} guardada`);
      await cargarConfig();
    } finally { setSavingConfig(false); }
  };

  const pagarRedespacho = async (rd) => {
    const r = await dialog.fire({
      title: '¿Pagar redespacho?',
      html: `Se registrará un egreso de caja por <b>${fmtMoney(rd.valor_convenio)}</b> por el redespacho <b>${rd.numero_redespacho}</b>.`,
      icon: 'question', showCancelButton: true, confirmButtonText: 'Pagar y generar egreso', cancelButtonText: 'Cancelar', confirmButtonColor: '#059669',
    });
    if (!r.isConfirmed) return;
    const res = await OperacionesService.pagarRedespacho({ id_redespacho: rd.id_redespacho });
    if (!res.success) { toast.error(res.message || 'No se pudo pagar el redespacho'); return; }
    toast.success('Redespacho pagado y egreso generado');
    cargarRedespachos();
  };

  const anularRedespacho = async (rd) => {
    const r = await dialog.fire({
      title: 'Anular redespacho', input: 'text', inputLabel: 'Motivo de anulación', inputPlaceholder: 'Describa el motivo...',
      showCancelButton: true, confirmButtonText: 'Anular redespacho', cancelButtonText: 'Cancelar', confirmButtonColor: '#dc2626',
      inputValidator: (v) => (!v || v.trim().length < 3 ? 'Ingrese un motivo (mínimo 3 caracteres)' : undefined),
    });
    if (!r.isConfirmed) return;
    const res = await OperacionesService.anularRedespacho({ id_redespacho: rd.id_redespacho, motivo: r.value.trim() });
    if (!res.success) { toast.error(res.message || 'No se pudo anular el redespacho'); return; }
    toast.success('Redespacho anulado');
    cargarRedespachos();
    cargarDocumentos(form.id_compania_asociada, buscarDoc);
  };

  const verDetalle = async (rd) => {
    setLoadingDetalle(true);
    try {
      const res = await OperacionesService.detalleRedespacho(rd.id_redespacho);
      if (!res.success) { toast.error(res.message || 'No se pudo cargar el detalle'); return; }
      setDetalle(res.data);
    } finally { setLoadingDetalle(false); }
  };

  const companiasActivas = configRows.filter((r) => Number(r.estado_compania_asociada) === 1 && Number(r.activo) === 1);

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-xl font-black text-slate-800 flex items-center gap-2"><i className="fas fa-truck-fast text-indigo-600" /> Redespacho de encomiendas</h1>
          <p className="text-xs text-slate-500 mt-1">Registre guías y notas de venta redespachadas por turno/frecuencia, con porcentaje por convenio y egreso automático de caja.</p>
        </div>
        <div className="flex rounded-xl bg-slate-100 p-1">
          {[['nuevo', 'Nuevo redespacho', 'fa-plus'], ['historial', 'Historial', 'fa-list'], ['config', 'Configuración', 'fa-gear']].map(([id, label, icon]) => (
            <button key={id} onClick={() => setTab(id)} className={`h-8 px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${tab === id ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
              <i className={`fas ${icon}`} />{label}
            </button>
          ))}
        </div>
      </div>

      {!habilitado && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 text-amber-800 px-4 py-3 text-xs font-semibold"><i className="fas fa-triangle-exclamation mr-2" />El módulo de redespacho está deshabilitado en la configuración operativa de la empresa. Actívelo para poder registrar o pagar redespachos.</div>
      )}

      {tab === 'nuevo' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
            <h2 className="text-xs font-black text-slate-700 uppercase tracking-wider"><i className="fas fa-sliders text-indigo-500 mr-1.5" />Datos del redespacho</h2>
            <div>
              <label className={labelCls}>Convenio / compañía *</label>
              <select value={form.id_compania_asociada} onChange={(e) => seleccionarCompania(e.target.value)} className={inputCls} disabled={!habilitado}>
                <option value="">Seleccione...</option>
                {configRows.map((c) => (
                  <option key={c.id_compania_asociada} value={c.id_compania_asociada} disabled={Number(c.estado_compania_asociada) !== 1 || Number(c.activo) !== 1}>
                    {c.nombre_compania_asociada}{Number(c.activo) !== 1 ? ' (sin configurar)' : ''}
                  </option>
                ))}
              </select>
              {companiaSeleccionada && <p className="mt-1 text-[10px] text-slate-400">Configuración guardada: {Number(companiaSeleccionada.porcentaje_default || 0).toFixed(2)}% sobre {companiaSeleccionada.base_calculo === 'TOTAL' ? 'total' : 'subtotal'} · {companiaSeleccionada.dias_pago || 0} día(s) de pago</p>}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div><label className={labelCls}>Fecha *</label><input type="date" value={form.fecha} onChange={(e) => setForm((f) => ({ ...f, fecha: e.target.value }))} className={inputCls} /></div>
              <div><label className={labelCls}>Hora / turno</label><input type="time" value={form.hora_frecuencia} onChange={(e) => setForm((f) => ({ ...f, hora_frecuencia: e.target.value }))} className={inputCls} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div><label className={labelCls}>Ruta / frecuencia</label><input type="text" value={form.ruta_nombre} onChange={(e) => setForm((f) => ({ ...f, ruta_nombre: e.target.value }))} placeholder="Ej: Ambato - Guayaquil" className={inputCls} /></div>
              <div><label className={labelCls}>Destino</label><input type="text" value={form.destino} onChange={(e) => setForm((f) => ({ ...f, destino: e.target.value }))} placeholder="Ej: Guayaquil" className={inputCls} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div><label className={labelCls}>Origen / oficina</label><input type="text" value={form.origen} onChange={(e) => setForm((f) => ({ ...f, origen: e.target.value }))} placeholder="Ej: Ambato" className={inputCls} /></div>
              <div><label className={labelCls}>Base de cálculo</label><select value={form.base_calculo} onChange={(e) => setForm((f) => ({ ...f, base_calculo: e.target.value }))} className={inputCls}><option value="SUBTOTAL">Subtotal de guías</option><option value="TOTAL">Total de guías</option></select></div>
            </div>
            <div>
              <label className={labelCls}>Porcentaje para el convenio (%) * <span className="normal-case font-semibold text-slate-400">editable antes de confirmar</span></label>
              <div className="flex items-center gap-2">
                <input type="number" min="0" max="100" step="0.01" value={form.porcentaje} onChange={(e) => setForm((f) => ({ ...f, porcentaje: e.target.value }))} className={inputCls} />
                <button type="button" onClick={() => setForm((f) => ({ ...f, porcentaje: String(Number(companiaSeleccionada?.porcentaje_default || 0)) }))} className="h-9 px-3 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-bold whitespace-nowrap hover:bg-slate-200" title="Restablecer al porcentaje configurado">Restablecer</button>
              </div>
            </div>
            <div>
              <label className={labelCls}>Observación</label>
              <textarea rows={2} value={form.observacion} onChange={(e) => setForm((f) => ({ ...f, observacion: e.target.value }))} placeholder="Detalle del turno o del convenio..." className={`${inputCls} h-16 py-2 resize-none`} />
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <label className="flex items-start gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={form.pagar_ahora} onChange={(e) => setForm((f) => ({ ...f, pagar_ahora: e.target.checked }))} className="mt-0.5 h-4 w-4 accent-emerald-600" />
                <span>Pagar ahora y generar egreso de caja <span className="block text-[10px] font-medium text-slate-400">Si lo deja sin marcar quedará PENDIENTE de pago.</span></span>
              </label>
              {form.pagar_ahora && (
                <select value={form.caja_modulo} onChange={(e) => setForm((f) => ({ ...f, caja_modulo: e.target.value }))} className={inputCls}>
                  <option value="">Caja automática (Notas → Nota Venta; resto → Encomiendas)</option>
                  <option value="CAJA_ENCOMIENDAS">Caja Encomiendas</option>
                  <option value="CAJA_NOTA_VENTA">Caja Notas de Venta</option>
                </select>
              )}
            </div>
            <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3 space-y-1 text-xs">
              <div className="flex justify-between"><span className="text-slate-500 font-semibold">Documentos seleccionados</span><span className="font-black text-slate-800">{docsSeleccionados.length}</span></div>
              <div className="flex justify-between"><span className="text-slate-500 font-semibold">Valor guías / notas ({form.base_calculo === 'TOTAL' ? 'total' : 'subtotal'})</span><span className="font-mono font-bold text-slate-800">{fmtMoney(totalDocumentos)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500 font-semibold">Valor convenio ({pctValido ? pctNum.toFixed(2) : '0.00'}%)</span><span className="font-mono font-black text-indigo-700">{fmtMoney(valorConvenio)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500 font-semibold">Valor empresa</span><span className="font-mono font-bold text-emerald-700">{fmtMoney(valorEmpresa)}</span></div>
            </div>
            <button onClick={crear} disabled={creando || !habilitado || !docsSeleccionados.length} className="w-full h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black uppercase tracking-wider disabled:opacity-40 flex items-center justify-center gap-2">
              {creando ? <i className="fas fa-spinner fa-spin" /> : <i className="fas fa-truck-fast" />}
              {form.pagar_ahora ? 'Registrar y pagar redespacho' : 'Registrar redespacho pendiente'}
            </button>
          </div>

          <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
            <div className="p-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-black text-slate-700 uppercase tracking-wider"><i className="fas fa-boxes-stacked text-indigo-500 mr-1.5" />Guías y notas disponibles</h2>
                <p className="text-[10px] text-slate-400 mt-0.5">Solo documentos activos que no están en otro redespacho. Los valores se toman del {baseCalculo === 'TOTAL' ? 'total' : 'subtotal'} de cada documento.</p>
              </div>
              <div className="flex items-center gap-2">
                <input type="text" value={buscarDoc} onChange={(e) => setBuscarDoc(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') cargarDocumentos(form.id_compania_asociada, buscarDoc); }} placeholder="N° guía o destino..." className={`${inputCls} w-44`} />
                <button onClick={() => cargarDocumentos(form.id_compania_asociada, buscarDoc)} disabled={!form.id_compania_asociada || loadingDocs} className="h-9 px-3 rounded-lg bg-slate-800 text-white text-xs font-bold disabled:opacity-40"><i className="fas fa-magnifying-glass" /></button>
              </div>
            </div>
            <div className="overflow-auto max-h-[560px]">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-2 w-8"><input type="checkbox" checked={documentos.length > 0 && docsSeleccionados.length === documentos.length} onChange={toggleTodos} className="h-4 w-4 accent-indigo-600" /></th>
                    <th className="px-3 py-2 text-left">Documento</th>
                    <th className="px-3 py-2 text-left">Tipo</th>
                    <th className="px-3 py-2 text-left">Destino</th>
                    <th className="px-3 py-2 text-left">Fecha</th>
                    <th className="px-3 py-2 text-right">Subtotal</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-3 py-2 text-right">Valor base</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!form.id_compania_asociada ? (
                    <tr><td colSpan={8} className="py-12 text-center text-slate-400 font-semibold">Seleccione un convenio/compañía para cargar los documentos disponibles.</td></tr>
                  ) : loadingDocs ? (
                    <tr><td colSpan={8} className="py-12 text-center text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando documentos...</td></tr>
                  ) : documentos.length === 0 ? (
                    <tr><td colSpan={8} className="py-12 text-center text-slate-400 font-semibold">No hay guías, notas de venta ni guías de compañía disponibles para redespachar.</td></tr>
                  ) : documentos.map((d) => {
                    const k = `${d.documento_tipo}:${d.documento_id}`;
                    const checked = Boolean(seleccionados[k]);
                    return (
                      <tr key={k} onClick={() => toggleDoc(d)} className={`cursor-pointer ${checked ? 'bg-indigo-50/70' : 'hover:bg-slate-50'}`}>
                        <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={checked} onChange={() => toggleDoc(d)} className="h-4 w-4 accent-indigo-600" /></td>
                        <td className="px-3 py-2 font-mono font-bold text-slate-800">{d.numero_documento}<span className="block text-[10px] text-slate-400 font-sans font-medium">#{d.documento_id}</span></td>
                        <td className="px-3 py-2"><span className={`px-1.5 py-0.5 rounded text-[9px] font-black ${d.documento_tipo === 'NOTA_VENTA' ? 'bg-violet-100 text-violet-700' : d.documento_tipo === 'GUIA_COMPANIA' ? 'bg-cyan-100 text-cyan-700' : 'bg-blue-100 text-blue-700'}`}>{TIPO_DOC_LABEL[d.documento_tipo] || d.documento_tipo}</span></td>
                        <td className="px-3 py-2 text-slate-600">{d.destino || '-'}</td>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{String(d.fecha || '').slice(0, 10)}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600">{fmtMoney(d.valor_subtotal)}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600">{fmtMoney(d.valor_total)}</td>
                        <td className="px-3 py-2 text-right font-mono font-black text-indigo-700">{fmtMoney(d.valor)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'historial' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-3 border-b border-slate-100 flex flex-wrap items-end gap-2.5">
            <div>
              <label className={labelCls}>Estado</label>
              <select value={filtrosLista.estado} onChange={(e) => setFiltrosLista((f) => ({ ...f, estado: e.target.value }))} className={`${inputCls} w-auto`}>
                <option value="TODOS">Todos</option><option value="PENDIENTE">Pendientes de pago</option><option value="PAGADO">Pagados</option><option value="ANULADO">Anulados</option>
              </select>
            </div>
            <div className="flex-1 min-w-[200px]"><label className={labelCls}>Buscar</label><input type="text" value={filtrosLista.buscar} onChange={(e) => setFiltrosLista((f) => ({ ...f, buscar: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') cargarRedespachos(); }} placeholder="N° redespacho, ruta, convenio..." className={inputCls} /></div>
            <button onClick={() => cargarRedespachos()} disabled={loadingLista} className="h-9 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold"><i className="fas fa-magnifying-glass mr-1.5" />Consultar</button>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-2.5 text-left">N° redespacho</th><th className="px-3 py-2.5 text-left">Fecha / hora</th><th className="px-3 py-2.5 text-left">Ruta / frecuencia</th><th className="px-3 py-2.5 text-left">Convenio</th><th className="px-3 py-2.5 text-center">Docs</th><th className="px-3 py-2.5 text-right">Valor guías</th><th className="px-3 py-2.5 text-right">%</th><th className="px-3 py-2.5 text-right">Valor convenio</th><th className="px-3 py-2.5 text-left">Estado</th><th className="px-3 py-2.5 text-center">Acciones</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {loadingLista ? <tr><td colSpan={10} className="py-10 text-center text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando redespachos...</td></tr>
                : redespachos.length === 0 ? <tr><td colSpan={10} className="py-10 text-center text-slate-400 font-semibold">No hay redespachos registrados.</td></tr>
                : redespachos.map((r) => (
                  <tr key={r.id_redespacho} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-mono font-black text-indigo-700">{r.numero_redespacho}<div className="text-[10px] text-slate-400 font-sans font-medium">{r.nombre_sucursal || ''}</div></td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{String(r.fecha || '').slice(0, 10)}<span className="block text-[10px] text-slate-400">{r.hora_frecuencia || ''}</span></td>
                    <td className="px-3 py-2.5 font-semibold text-slate-700">{r.ruta_nombre || '-'}<div className="text-[10px] text-slate-400 font-normal">{[r.origen, r.destino].filter(Boolean).join(' → ')}</div></td>
                    <td className="px-3 py-2.5 text-slate-600">{r.nombre_compania_asociada || '-'}</td>
                    <td className="px-3 py-2.5 text-center font-bold">{r.cantidad_documentos}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{fmtMoney(r.valor_documentos)}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold">{Number(r.porcentaje || 0).toFixed(2)}%</td>
                    <td className="px-3 py-2.5 text-right font-mono font-black text-indigo-700">{fmtMoney(r.valor_convenio)}</td>
                    <td className="px-3 py-2.5"><span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-black ${badgeEstado(r.estado)}`}>{r.estado}</span>{r.caja_modulo && <div className="text-[9px] text-slate-400 mt-0.5">{r.caja_modulo === 'CAJA_NOTA_VENTA' ? 'Caja Notas Venta' : 'Caja Encomiendas'} #{r.id_caja}</div>}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center justify-center gap-1.5">
                        <button onClick={() => verDetalle(r)} disabled={loadingDetalle} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 font-bold" title="Ver detalle"><i className="fas fa-eye" /></button>
                        {r.estado === 'PENDIENTE' && <button onClick={() => pagarRedespacho(r)} className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 font-bold" title="Pagar y generar egreso"><i className="fas fa-money-bill-transfer mr-1" />Pagar</button>}
                        {r.estado !== 'ANULADO' && <button onClick={() => anularRedespacho(r)} className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-bold" title="Anular"><i className="fas fa-ban" /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'config' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100">
            <h2 className="text-xs font-black text-slate-700 uppercase tracking-wider"><i className="fas fa-gear text-indigo-500 mr-1.5" />Porcentaje de redespacho por convenio / compañía</h2>
            <p className="text-[11px] text-slate-500 mt-1">Configure el porcentaje por defecto que recibe cada convenio sobre el subtotal o total de las guías, los días de pago y si está activo. Al crear un redespacho el porcentaje se puede editar antes de confirmar.</p>
          </div>
          {loadingConfig ? <p className="py-10 text-center text-xs text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando...</p> : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-2.5 text-left">Convenio / compañía</th><th className="px-3 py-2.5 text-left">RUC</th><th className="px-3 py-2.5 text-left w-28">% por defecto</th><th className="px-3 py-2.5 text-left w-36">Base de cálculo</th><th className="px-3 py-2.5 text-left w-24">Días pago</th><th className="px-3 py-2.5 text-center w-24">Activo</th><th className="px-3 py-2.5 text-center w-28">Guardar</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {configRows.length === 0 ? <tr><td colSpan={7} className="py-10 text-center text-slate-400 font-semibold">No hay compañías/convenios registrados en la empresa.</td></tr> : configRows.map((r) => {
                    const f = configForm[r.id_compania_asociada] || { porcentaje_default: '0', base_calculo: 'SUBTOTAL', dias_pago: '0', activo: false };
                    const setF = (cambio) => setConfigForm((prev) => ({ ...prev, [r.id_compania_asociada]: { ...f, ...cambio } }));
                    return (
                      <tr key={r.id_compania_asociada}>
                        <td className="px-3 py-2.5 font-bold text-slate-800">{r.nombre_compania_asociada}{Number(r.estado_compania_asociada) !== 1 && <span className="ml-1.5 text-[9px] font-black px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">INACTIVA</span>}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-500">{r.ruc_compania_asociada || '-'}</td>
                        <td className="px-3 py-2.5"><input type="number" min="0" max="100" step="0.01" value={f.porcentaje_default} onChange={(e) => setF({ porcentaje_default: e.target.value })} className={inputCls} /></td>
                        <td className="px-3 py-2.5"><select value={f.base_calculo} onChange={(e) => setF({ base_calculo: e.target.value })} className={inputCls}><option value="SUBTOTAL">Subtotal</option><option value="TOTAL">Total</option></select></td>
                        <td className="px-3 py-2.5"><input type="number" min="0" step="1" value={f.dias_pago} onChange={(e) => setF({ dias_pago: e.target.value })} className={inputCls} /></td>
                        <td className="px-3 py-2.5 text-center"><input type="checkbox" checked={Boolean(f.activo)} onChange={(e) => setF({ activo: e.target.checked })} className="h-4 w-4 accent-emerald-600" /></td>
                        <td className="px-3 py-2.5 text-center"><button onClick={() => guardarConfigFila(r)} disabled={savingConfig} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold hover:bg-indigo-700 disabled:opacity-50"><i className="fas fa-save mr-1" />Guardar</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {detalle && (
        <Modal isOpen={true} onClose={() => setDetalle(null)} title={`Redespacho ${detalle.numero_redespacho || ''}`} width="max-w-3xl">
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3"><p className="text-[10px] font-black text-slate-400 uppercase">Fecha / turno</p><p className="font-bold text-slate-800">{String(detalle.fecha || '').slice(0, 10)} {detalle.hora_frecuencia || ''}</p></div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3"><p className="text-[10px] font-black text-slate-400 uppercase">Convenio</p><p className="font-bold text-slate-800">{detalle.nombre_compania_asociada || '-'}</p></div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3"><p className="text-[10px] font-black text-slate-400 uppercase">Ruta / frecuencia</p><p className="font-bold text-slate-800">{detalle.ruta_nombre || '-'}</p></div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3"><p className="text-[10px] font-black text-slate-400 uppercase">Estado</p><span className={`inline-block mt-1 px-2 py-0.5 rounded-full border text-[10px] font-black ${badgeEstado(detalle.estado)}`}>{detalle.estado}</span></div>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3"><p className="text-[10px] font-black text-indigo-500 uppercase">Valor guías</p><p className="font-mono font-black text-indigo-800">{fmtMoney(detalle.valor_documentos)}</p></div>
              <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3"><p className="text-[10px] font-black text-indigo-500 uppercase">Porcentaje convenio</p><p className="font-mono font-black text-indigo-800">{Number(detalle.porcentaje || 0).toFixed(2)}% = {fmtMoney(detalle.valor_convenio)}</p></div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3"><p className="text-[10px] font-black text-emerald-600 uppercase">Valor empresa</p><p className="font-mono font-black text-emerald-800">{fmtMoney(detalle.valor_empresa)}</p></div>
            </div>
            <div>
              <p className="text-[11px] font-black text-slate-600 uppercase mb-1.5">Documentos ({detalle.documentos?.length || 0})</p>
              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                <table className="min-w-full text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500 sticky top-0"><tr><th className="px-3 py-2 text-left">Tipo</th><th className="px-3 py-2 text-left">Número</th><th className="px-3 py-2 text-left">Destino</th><th className="px-3 py-2 text-right">Valor</th><th className="px-3 py-2 text-left">Estado</th></tr></thead><tbody className="divide-y divide-slate-100">{(detalle.documentos || []).map((d) => <tr key={d.id_redespacho_documento}><td className="px-3 py-2 font-bold text-slate-600">{TIPO_DOC_LABEL[d.documento_tipo] || d.documento_tipo}</td><td className="px-3 py-2 font-mono">{d.numero_documento}</td><td className="px-3 py-2 text-slate-600">{d.destino || '-'}</td><td className="px-3 py-2 text-right font-mono font-bold">{fmtMoney(d.valor)}</td><td className="px-3 py-2"><span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${d.estado === 'ACTIVO' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{d.estado}</span></td></tr>)}</tbody></table>
              </div>
            </div>
            {(detalle.movimientos || []).length > 0 && (
              <div>
                <p className="text-[11px] font-black text-slate-600 uppercase mb-1.5">Movimientos de caja</p>
                <div className="border border-slate-200 rounded-xl overflow-hidden"><table className="min-w-full text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-2 text-left">Tipo</th><th className="px-3 py-2 text-left">Caja</th><th className="px-3 py-2 text-left">Movimiento</th><th className="px-3 py-2 text-left">Estado</th></tr></thead><tbody className="divide-y divide-slate-100">{(detalle.movimientos || []).map((m) => <tr key={m.id_caja_movimiento_origen}><td className="px-3 py-2 font-bold">{m.tipo_movimiento}</td><td className="px-3 py-2">{m.caja_modulo} #{m.id_caja}</td><td className="px-3 py-2 font-mono">#{m.id_movimiento}</td><td className="px-3 py-2">{m.estado}</td></tr>)}</tbody></table></div>
              </div>
            )}
            <div className="flex justify-end"><button onClick={() => setDetalle(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-slate-600 font-bold hover:bg-slate-200">Cerrar</button></div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default RedespachoPage;

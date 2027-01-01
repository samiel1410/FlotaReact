import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { api } from '../../config/axios';
import { OperacionesService } from '../../services/operaciones.service';
import { fmtMoney, hoyLocalISO } from '../../components/operaciones/MediosPagoEditor';
import { useAuth } from '../../hooks/useAuth';

const inputCls = 'h-9 px-3 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none';
const ESTADOS_VIAJE = [
  { value: '', label: 'Todos' },
  { value: '2', label: 'Despachado / Cumplido' },
  { value: '1', label: 'En curso' },
  { value: '0', label: 'No cumple' },
  { value: '3', label: 'Cancelado' },
];

const fechaBonita = (f) => {
  const s = String(f || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '-';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
};

const ReporteViajesDespachadosContenido = () => {
  const hoy = hoyLocalISO();
  const hace7 = useMemo(() => {
    const d = new Date(); d.setDate(d.getDate() - 7);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);
  const [filtros, setFiltros] = useState({ fecha_desde: hace7, fecha_hasta: hoy, id_sucursal: '', id_ruta: '', id_bus: '', estado: '' });
  const [aplicados, setAplicados] = useState(null);
  const [rows, setRows] = useState([]);
  const [totales, setTotales] = useState({ despachos: 0, boletos: 0, venta: 0, retenido: 0, entregado: 0 });
  const [loading, setLoading] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [sucursales, setSucursales] = useState([]);
  const [rutas, setRutas] = useState([]);
  const [buses, setBuses] = useState([]);

  useEffect(() => {
    Promise.allSettled([
      api.get('/sucursal/sucursalListar', { params: { limit: 200 } }),
      api.get('/rutas/rutasSeleccionCombo'),
      api.get('/buses/seleccionarBusesCombo'),
    ]).then(([s, r, b]) => {
      if (s.status === 'fulfilled') setSucursales(Array.isArray(s.value.data?.data) ? s.value.data.data : (Array.isArray(s.value.data) ? s.value.data : []));
      if (r.status === 'fulfilled') setRutas(Array.isArray(r.value.data?.data) ? r.value.data.data : (Array.isArray(r.value.data) ? r.value.data : []));
      if (b.status === 'fulfilled') setBuses(Array.isArray(b.value.data?.data) ? b.value.data.data : (Array.isArray(b.value.data) ? b.value.data : []));
    });
  }, []);

  const cargar = useCallback(async (f = filtros) => {
    if (!f.fecha_desde || !f.fecha_hasta) { toast.error('Seleccione el rango de fechas'); return; }
    if (f.fecha_desde > f.fecha_hasta) { toast.error('La fecha inicial no puede ser posterior a la final'); return; }
    setLoading(true);
    try {
      const params = { fecha_desde: f.fecha_desde, fecha_hasta: f.fecha_hasta };
      if (f.id_sucursal) params.id_sucursal = f.id_sucursal;
      if (f.id_ruta) params.id_ruta = f.id_ruta;
      if (f.id_bus) params.id_bus = f.id_bus;
      if (f.estado !== '') params.estado = f.estado;
      const res = await OperacionesService.getViajesDespachados(params);
      if (!res.success) { toast.error(res.message || 'No se pudo generar el reporte'); setRows([]); return; }
      setRows(Array.isArray(res.data) ? res.data : []);
      setTotales(res.totales || { despachos: 0, boletos: 0, venta: 0, retenido: 0, entregado: 0 });
      setAplicados({ ...f });
    } finally { setLoading(false); }
  }, [filtros]);

  useEffect(() => { cargar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const filtrosTexto = useMemo(() => {
    const f = aplicados || filtros;
    const partes = [`Del ${fechaBonita(f.fecha_desde)} al ${fechaBonita(f.fecha_hasta)}`];
    const suc = sucursales.find((s) => String(s.id_sucursal) === String(f.id_sucursal));
    if (suc) partes.push(`Oficina: ${suc.nombre_sucursal}`);
    const ruta = rutas.find((r) => String(r.id_rutas) === String(f.id_ruta));
    if (ruta) partes.push(`Ruta: ${ruta.nombre_rutas}`);
    const bus = buses.find((b) => String(b.id_buses) === String(f.id_bus));
    if (bus) partes.push(`Bus: ${bus.disco_buses}`);
    const est = ESTADOS_VIAJE.find((e) => String(e.value) === String(f.estado));
    if (est && est.value !== '') partes.push(`Estado: ${est.label}`);
    return partes.join('  ·  ');
  }, [aplicados, filtros, sucursales, rutas, buses]);

  const exportarExcel = async () => {
    if (!rows.length) { toast.error('No hay datos para exportar'); return; }
    setExportando(true);
    try {
      const mod = await import('exceljs');
      const ExcelJS = mod.default || mod;
      const wb = new ExcelJS.Workbook();
      wb.creator = 'Sistema de Flota';
      wb.created = new Date();
      const ws = wb.addWorksheet('Viajes despachados', { views: [{ state: 'frozen', ySplit: 4 }] });
      ws.mergeCells('A1:O1'); ws.getCell('A1').value = 'REPORTE DETALLADO DE VIAJES DESPACHADOS';
      ws.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF1E293B' } };
      ws.mergeCells('A2:O2'); ws.getCell('A2').value = filtrosTexto;
      ws.getCell('A2').font = { italic: true, size: 10, color: { argb: 'FF64748B' } };
      ws.mergeCells('A3:O3'); ws.getCell('A3').value = `Despachos: ${totales.despachos} · Boletos: ${totales.boletos} · Venta: $${Number(totales.venta || 0).toFixed(2)} · Retenido: $${Number(totales.retenido || 0).toFixed(2)} · Entregado: $${Number(totales.entregado || 0).toFixed(2)}`;
      ws.getCell('A3').font = { bold: true, size: 10, color: { argb: 'FF334155' } };
      const headers = ['Fecha', 'Hora', 'Ruta / frecuencia', 'Bus', 'Placa', 'Conductor', 'Oficina', 'Despachado por', 'Estado viaje', 'Boletos', 'Venta', 'Retenido', 'Entregado', 'Medios de pago', 'Observación / motivo'];
      const headerRow = ws.getRow(5);
      headers.forEach((h, i) => {
        const c = headerRow.getCell(i + 1);
        c.value = h; c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
        c.alignment = { vertical: 'middle', horizontal: i >= 9 && i <= 12 ? 'right' : 'left' };
      });
      headerRow.height = 22;
      rows.forEach((r) => {
        const row = ws.addRow([
          fechaBonita(r.fecha_viaje), String(r.hora_despacho || '').slice(0, 5), r.ruta || '', r.disco_buses ? `Bus ${r.disco_buses}` : '', r.placa_buses || '',
          r.conductor || '', r.nombre_sucursal || '', r.usuario_despacha || '', r.estado_viaje || '',
          Number(r.boletos_viaje || 0), Number(r.venta_viaje || 0), Number(r.retenido_despacho || 0), Number(r.entregado_despacho || 0), r.medios_pago_resumen || '', r.motivo_despacho_viaje || '',
        ]);
        [10, 11, 12, 13].forEach((ci) => { row.getCell(ci).numFmt = '"$"#,##0.00'; });
        row.alignment = { vertical: 'top', wrapText: true };
      });
      const widths = [11, 7, 30, 10, 10, 26, 20, 22, 20, 8, 11, 11, 11, 34, 26];
      widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
      ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: headers.length } };
      const totalRow = ws.addRow(['TOTALES', '', '', '', '', '', '', '', '', Number(totales.boletos || 0), Number(totales.venta || 0), Number(totales.retenido || 0), Number(totales.entregado || 0), '', '']);
      totalRow.font = { bold: true };
      [11, 12, 13].forEach((ci) => { totalRow.getCell(ci).numFmt = '"$"#,##0.00'; });
      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `Viajes_Despachados_${aplicados?.fecha_desde || filtros.fecha_desde}_${aplicados?.fecha_hasta || filtros.fecha_hasta}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success('Reporte Excel generado');
    } catch (e) {
      console.error(e);
      toast.error('No se pudo generar el archivo Excel');
    } finally { setExportando(false); }
  };

  const exportarPdf = async () => {
    if (!rows.length) { toast.error('No hay datos para exportar'); return; }
    setExportando(true);
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
      const W = doc.internal.pageSize.getWidth();
      const M = 28;
      let y = 34;
      const nuevaPagina = () => { doc.addPage(); y = 34; };
      const encabezado = () => {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(30, 41, 59);
        doc.text('REPORTE DETALLADO DE VIAJES DESPACHADOS', M, y);
        y += 14;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
        doc.text(filtrosTexto, M, y);
        y += 12;
        doc.setTextColor(51, 65, 85); doc.setFont('helvetica', 'bold');
        doc.text(`Despachos: ${totales.despachos}   Boletos: ${totales.boletos}   Venta: ${fmtMoney(totales.venta)}   Retenido: ${fmtMoney(totales.retenido)}   Entregado: ${fmtMoney(totales.entregado)}`, M, y);
        y += 14;
      };
      const columnas = [
        { t: 'Fecha', w: 48 }, { t: 'Hora', w: 28 }, { t: 'Ruta / frecuencia', w: 112 }, { t: 'Bus', w: 36 }, { t: 'Conductor', w: 84 },
        { t: 'Oficina', w: 66 }, { t: 'Despacha', w: 72 }, { t: 'Estado', w: 58 }, { t: 'Boletos', w: 34, r: true },
        { t: 'Venta', w: 50, r: true }, { t: 'Retenido', w: 50, r: true }, { t: 'Entregado', w: 50, r: true }, { t: 'Medios de pago', w: 70 },
      ];
      const totalW = columnas.reduce((s, c) => s + c.w, 0);
      const escala = (W - M * 2) / totalW;
      const cabeceraTabla = () => {
        doc.setFillColor(30, 58, 138); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(6.8);
        let x = M;
        columnas.forEach((c) => {
          const w = c.w * escala;
          doc.rect(x, y - 8, w, 14, 'F');
          doc.text(c.t, c.r ? x + w - 3 : x + 2, y + 1, { align: c.r ? 'right' : 'left', maxWidth: w - 4 });
          x += w;
        });
        y += 14;
      };
      encabezado(); cabeceraTabla();
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5);
      rows.forEach((r, idx) => {
        const fila = [
          fechaBonita(r.fecha_viaje), String(r.hora_despacho || '').slice(0, 5), r.ruta || '', r.disco_buses ? `Bus ${r.disco_buses}` : '', r.conductor || '',
          r.nombre_sucursal || '', r.usuario_despacha || '', r.estado_viaje || '', String(r.boletos_viaje || 0),
          Number(r.venta_viaje || 0).toFixed(2), Number(r.retenido_despacho || 0).toFixed(2), Number(r.entregado_despacho || 0).toFixed(2), r.medios_pago_resumen || '',
        ];
        const alturas = fila.map((txt, i) => doc.splitTextToSize(String(txt || '-'), columnas[i].w * escala - 4).slice(0, 3));
        const alto = Math.max(11, ...alturas.map((l) => l.length * 8 + 3));
        if (y + alto > doc.internal.pageSize.getHeight() - 26) { nuevaPagina(); cabeceraTabla(); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); }
        if (idx % 2 === 0) { doc.setFillColor(241, 245, 249); doc.rect(M, y - 8, W - M * 2, alto, 'F'); }
        let x = M;
        doc.setTextColor(30, 41, 59);
        fila.forEach((txt, i) => {
          const w = columnas[i].w * escala;
          doc.text(alturas[i], columnas[i].r ? x + w - 3 : x + 2, y, { align: columnas[i].r ? 'right' : 'left' });
          x += w;
        });
        y += alto;
      });
      const paginas = doc.getNumberOfPages();
      for (let p = 1; p <= paginas; p += 1) {
        doc.setPage(p); doc.setFontSize(7); doc.setTextColor(148, 163, 184);
        doc.text(`Página ${p} de ${paginas} · Generado ${new Date().toLocaleString('es-EC')}`, W - M, doc.internal.pageSize.getHeight() - 14, { align: 'right' });
      }
      doc.save(`Viajes_Despachados_${aplicados?.fecha_desde || filtros.fecha_desde}_${aplicados?.fecha_hasta || filtros.fecha_hasta}.pdf`);
      toast.success('Reporte PDF generado');
    } catch (e) {
      console.error(e);
      toast.error('No se pudo generar el PDF');
    } finally { setExportando(false); }
  };

  return (
    <div className="p-4 md:p-6 max-w-[1500px] mx-auto space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-xl font-black text-slate-800 flex items-center gap-2"><i className="fas fa-file-invoice text-indigo-600" /> Reporte detallado de viajes despachados</h1>
          <p className="text-xs text-slate-500 mt-1">Consulta gerencial y de secretaría: qué viaje salió, desde qué oficina, con qué unidad, conductor, valores y medios de pago.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={exportarExcel} disabled={exportando || !rows.length} className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 flex items-center gap-1.5"><i className="fas fa-file-excel" />Excel</button>
          <button onClick={exportarPdf} disabled={exportando || !rows.length} className="h-9 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-40 flex items-center gap-1.5"><i className="fas fa-file-pdf" />PDF</button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 flex flex-wrap items-end gap-2.5">
        <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Desde *</label><input type="date" value={filtros.fecha_desde} onChange={(e) => setFiltros((f) => ({ ...f, fecha_desde: e.target.value }))} className={inputCls} /></div>
        <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Hasta *</label><input type="date" value={filtros.fecha_hasta} onChange={(e) => setFiltros((f) => ({ ...f, fecha_hasta: e.target.value }))} className={inputCls} /></div>
        <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Oficina</label><select value={filtros.id_sucursal} onChange={(e) => setFiltros((f) => ({ ...f, id_sucursal: e.target.value }))} className={inputCls}><option value="">Todas</option>{sucursales.map((s) => <option key={s.id_sucursal} value={s.id_sucursal}>{s.nombre_sucursal}</option>)}</select></div>
        <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Ruta / frecuencia</label><select value={filtros.id_ruta} onChange={(e) => setFiltros((f) => ({ ...f, id_ruta: e.target.value }))} className={`${inputCls} max-w-[220px]`}><option value="">Todas</option>{rutas.map((r) => <option key={r.id_rutas} value={r.id_rutas}>{r.nombre_rutas}</option>)}</select></div>
        <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Bus</label><select value={filtros.id_bus} onChange={(e) => setFiltros((f) => ({ ...f, id_bus: e.target.value }))} className={inputCls}><option value="">Todos</option>{buses.map((b) => <option key={b.id_buses} value={b.id_buses}>Bus {b.disco_buses}</option>)}</select></div>
        <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Estado del viaje</label><select value={filtros.estado} onChange={(e) => setFiltros((f) => ({ ...f, estado: e.target.value }))} className={inputCls}>{ESTADOS_VIAJE.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}</select></div>
        <button onClick={() => cargar()} disabled={loading} className="h-9 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"><i className={`fas ${loading ? 'fa-spinner fa-spin' : 'fa-magnifying-glass'}`} />Generar reporte</button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-[10px] font-black text-slate-400 uppercase">Despachos</p><p className="text-xl font-black font-mono text-slate-800">{totales.despachos || 0}</p></div>
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-3"><p className="text-[10px] font-black text-blue-500 uppercase">Boletos vendidos</p><p className="text-xl font-black font-mono text-blue-800">{totales.boletos || 0}</p></div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3"><p className="text-[10px] font-black text-indigo-500 uppercase">Venta viajes</p><p className="text-xl font-black font-mono text-indigo-800">{fmtMoney(totales.venta)}</p></div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3"><p className="text-[10px] font-black text-amber-600 uppercase">Retenido</p><p className="text-xl font-black font-mono text-amber-800">{fmtMoney(totales.retenido)}</p></div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3"><p className="text-[10px] font-black text-emerald-600 uppercase">Entregado</p><p className="text-xl font-black font-mono text-emerald-800">{fmtMoney(totales.entregado)}</p></div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
              <tr><th className="px-3 py-2.5 text-left">Fecha / hora</th><th className="px-3 py-2.5 text-left">Ruta / frecuencia</th><th className="px-3 py-2.5 text-left">Bus / placa</th><th className="px-3 py-2.5 text-left">Conductor</th><th className="px-3 py-2.5 text-left">Oficina despacha</th><th className="px-3 py-2.5 text-left">Despachado por</th><th className="px-3 py-2.5 text-left">Estado</th><th className="px-3 py-2.5 text-right">Boletos</th><th className="px-3 py-2.5 text-right">Venta</th><th className="px-3 py-2.5 text-right">Retenido</th><th className="px-3 py-2.5 text-right">Entregado</th><th className="px-3 py-2.5 text-left">Medios de pago</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? <tr><td colSpan={12} className="py-12 text-center text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Generando reporte...</td></tr>
              : rows.length === 0 ? <tr><td colSpan={12} className="py-12 text-center text-slate-400 font-semibold">No hay viajes despachados en el rango y filtros seleccionados.</td></tr>
              : rows.map((r) => (
                <tr key={r.id_despacho_viaje} className="hover:bg-slate-50/70 align-top">
                  <td className="px-3 py-2.5 whitespace-nowrap"><p className="font-bold text-slate-800">{fechaBonita(r.fecha_viaje)}</p><p className="text-[10px] font-mono text-slate-400">{String(r.hora_despacho || '').slice(0, 5)} · Desp. #{r.id_despacho_viaje}</p></td>
                  <td className="px-3 py-2.5 font-semibold text-slate-700 max-w-[190px]">{r.ruta || '-'}<p className="text-[10px] text-slate-400 font-normal">Viaje #{r.id_viaje}{r.motivo_despacho_viaje ? ` · ${r.motivo_despacho_viaje}` : ''}</p></td>
                  <td className="px-3 py-2.5"><p className="font-bold text-slate-700">{r.disco_buses ? `Bus ${r.disco_buses}` : '-'}</p><p className="text-[10px] font-mono text-slate-400">{r.placa_buses || ''}</p></td>
                  <td className="px-3 py-2.5 text-slate-600 max-w-[170px]">{r.conductor || '-'}</td>
                  <td className="px-3 py-2.5 font-semibold text-slate-700">{r.nombre_sucursal || '-'}</td>
                  <td className="px-3 py-2.5 text-slate-600">{r.usuario_despacha || '-'}</td>
                  <td className="px-3 py-2.5"><span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${Number(r.estado_viajes) === 2 ? 'bg-emerald-100 text-emerald-800' : Number(r.estado_viajes) === 3 ? 'bg-slate-200 text-slate-600' : Number(r.estado_viajes) === 0 ? 'bg-rose-100 text-rose-800' : 'bg-blue-100 text-blue-800'}`}>{r.estado_viaje}</span></td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-600">{r.boletos_viaje}</td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-800">{fmtMoney(r.venta_viaje)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-amber-700">{fmtMoney(r.retenido_despacho)}</td>
                  <td className="px-3 py-2.5 text-right font-mono font-black text-emerald-700">{fmtMoney(r.entregado_despacho)}</td>
                  <td className="px-3 py-2.5 text-[11px] text-slate-600 max-w-[230px]">{r.medios_pago?.length ? r.medios_pago.map((m, i) => <span key={i} className="inline-block mr-1 mb-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold">{m.tipo} {fmtMoney(m.monto)}{m.numero_comprobante ? ` · ${m.numero_comprobante}` : ''}{m.banco_nombre ? ` · ${m.banco_nombre}` : ''}</span>) : (r.medios_pago_resumen || '-')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const ReporteViajesDespachadosPage = () => {
  const { hasPermission } = useAuth();
  if (!hasPermission('reportes.viajes_despachados')) {
    return <Navigate to="/inicio" replace />;
  }
  return <ReporteViajesDespachadosContenido />;
};

export default ReporteViajesDespachadosPage;

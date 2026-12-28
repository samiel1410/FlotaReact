import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';

export const fmtMoney = (v) => `$${Number(v || 0).toFixed(2)}`;
export const hoyLocalISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const MAX_MB = 10;
const MIME_OK = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf'];
const esFalso = (v) => v === false || v === 0 || v === '0' || v === 'false';
export const pagoMultipleHabilitado = (config) => !esFalso(config?.pago_multiple_habilitado);
export const comprobanteTransferenciaObligatorio = (config) => !esFalso(config?.transferencia_comprobante_obligatorio);

const filaVacia = (tipo = 'EFECTIVO', monto = '') => ({
  uid: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
  tipo,
  monto: monto === '' || monto === null || monto === undefined ? '' : String(monto),
  numero_comprobante: '',
  id_banco: '',
  banco_nombre: '',
  fecha_emision: '',
  fecha_cobro: '',
  pagador: '',
  archivo: '',
  archivo_nombre: '',
  observacion: '',
});

export const limpiarMedio = (m) => {
  const tipo = m.tipo;
  const out = { tipo, monto: Number(m.monto) };
  if (tipo === 'EFECTIVO') return out;
  out.numero_comprobante = String(m.numero_comprobante || '').trim();
  if (m.pagador) out.pagador = String(m.pagador).trim();
  if (m.fecha_emision) out.fecha_emision = m.fecha_emision;
  if (m.observacion) out.observacion = String(m.observacion).trim();
  if (tipo === 'TRANSFERENCIA') {
    if (m.archivo) out.archivo = m.archivo;
    if (m.archivo_nombre) out.archivo_nombre = m.archivo_nombre;
  }
  if (tipo === 'CHEQUE') {
    out.id_banco = m.id_banco ? Number(m.id_banco) : null;
    out.banco_nombre = String(m.banco_nombre || '').trim();
    out.fecha_cobro = m.fecha_cobro || '';
    if (m.archivo) out.archivo = m.archivo;
    if (m.archivo_nombre) out.archivo_nombre = m.archivo_nombre;
  }
  return out;
};

/** Valida localmente las filas y devuelve el primer error encontrado. */
export const validarMediosLocal = (medios, config = {}, { montoEsperado = null, tolerancia = 0.01 } = {}) => {
  const lista = Array.isArray(medios) ? medios : [];
  if (!lista.length) return { ok: false, error: 'Agregue al menos un medio de pago.' };
  if (!pagoMultipleHabilitado(config) && lista.length > 1) {
    return { ok: false, error: 'La empresa no tiene habilitado el pago con varios medios.' };
  }
  let total = 0;
  const vistos = new Set();
  for (let i = 0; i < lista.length; i += 1) {
    const m = lista[i];
    const n = i + 1;
    const monto = Number(m.monto);
    if (!Number.isFinite(monto) || monto <= 0) return { ok: false, error: `Fila ${n}: ingrese un monto mayor a cero.` };
    total += Math.round((monto + Number.EPSILON) * 100) / 100;
    if (m.tipo !== 'EFECTIVO') {
      const num = String(m.numero_comprobante || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!num) return { ok: false, error: `Fila ${n}: ingrese el número de comprobante.` };
      if (vistos.has(num)) return { ok: false, error: `Fila ${n}: el número de comprobante ${m.numero_comprobante} está repetido.` };
      vistos.add(num);
      if (m.tipo === 'TRANSFERENCIA' && comprobanteTransferenciaObligatorio(config) && !m.archivo) {
        return { ok: false, error: `Fila ${n}: adjunte el comprobante de la transferencia/depósito.` };
      }
      if (m.tipo === 'CHEQUE') {
        if (!m.id_banco && !String(m.banco_nombre || '').trim()) return { ok: false, error: `Fila ${n}: seleccione el banco del cheque.` };
        if (!m.fecha_cobro) return { ok: false, error: `Fila ${n}: indique la fecha de cobro del cheque.` };
      }
    }
  }
  const totalRed = Math.round((total + Number.EPSILON) * 100) / 100;
  if (montoEsperado !== null && montoEsperado !== undefined && Math.abs(totalRed - Number(montoEsperado)) > tolerancia) {
    return { ok: false, error: `Los medios suman ${fmtMoney(totalRed)} y deben sumar ${fmtMoney(montoEsperado)}.` };
  }
  return { ok: true, total: totalRed };
};

const inputCls = 'w-full h-9 px-2.5 text-xs font-semibold border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none bg-white transition-all disabled:bg-slate-50 disabled:text-slate-400';
const labelCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1';

const TIPO_META = {
  EFECTIVO: { label: 'Efectivo', icon: 'fa-money-bill-wave', badge: 'bg-emerald-100 text-emerald-700' },
  TRANSFERENCIA: { label: 'Transferencia / Depósito', icon: 'fa-building-columns', badge: 'bg-blue-100 text-blue-700' },
  CHEQUE: { label: 'Cheque', icon: 'fa-money-check-dollar', badge: 'bg-violet-100 text-violet-700' },
};

/**
 * Editor reutilizable de medios de pago múltiples.
 * Cada fila es efectivo, transferencia/depósito (con comprobante adjunto) o
 * cheque (banco, número y fecha de cobro). Los números de comprobante se
 * validan únicos dentro del pago; el backend además valida unicidad por empresa.
 */
export const MediosPagoEditor = ({
  medios,
  onChange,
  montoEsperado = null,
  config = {},
  disabled = false,
  permitirCheque = true,
  permitirEfectivo = true,
  permitirTransferencia = true,
  montoInicial = '',
  mostrarObservacion = false,
  titulo = 'Medios de pago',
}) => {
  const [bancos, setBancos] = useState([]);
  const fileRefs = useRef({});
  const lista = Array.isArray(medios) ? medios : [];

  useEffect(() => {
    let activo = true;
    import('../../services/operaciones.service').then(({ OperacionesService }) =>
      OperacionesService.getBancos().then((res) => {
        if (activo && res.success) setBancos(Array.isArray(res.data) ? res.data : []);
      })
    ).catch(() => {});
    return () => { activo = false; };
  }, []);

  const tiposDisponibles = useMemo(() => [
    permitirEfectivo && 'EFECTIVO',
    permitirTransferencia && 'TRANSFERENCIA',
    permitirCheque && 'CHEQUE',
  ].filter(Boolean), [permitirEfectivo, permitirTransferencia, permitirCheque]);

  useEffect(() => {
    if (!lista.length && !disabled && tiposDisponibles.length) {
      onChange([filaVacia(tiposDisponibles[0], montoInicial)]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista.length, disabled]);

  const total = useMemo(() => Math.round(lista.reduce((s, m) => s + (Number(m.monto) || 0), 0) * 100) / 100, [lista]);
  const diferencia = montoEsperado !== null && montoEsperado !== undefined ? Math.round((Number(montoEsperado) - total) * 100) / 100 : null;
  const validacion = useMemo(() => validarMediosLocal(lista, config, { montoEsperado }), [lista, config, montoEsperado]);

  const actualizar = (uid, cambios) => {
    onChange(lista.map((m) => (m.uid === uid ? { ...m, ...cambios } : m)));
  };

  const agregar = () => {
    if (!pagoMultipleHabilitado(config) && lista.length >= 1) {
      toast.error('La empresa no tiene habilitado el pago con múltiples medios.');
      return;
    }
    const restante = diferencia !== null && diferencia > 0 ? diferencia.toFixed(2) : '';
    const usado = lista[lista.length - 1]?.tipo;
    const siguiente = tiposDisponibles.find((t) => t !== usado) || tiposDisponibles[0];
    onChange([...lista, filaVacia(siguiente, restante)]);
  };

  const quitar = (uid) => {
    if (lista.length <= 1) {
      toast.error('Debe quedar al menos un medio de pago.');
      return;
    }
    onChange(lista.filter((m) => m.uid !== uid));
  };

  const subirArchivo = (uid, file) => {
    if (!file) return;
    if (!MIME_OK.includes(file.type)) {
      toast.error('El comprobante debe ser una imagen (JPG, PNG, WEBP) o PDF.');
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      toast.error(`El comprobante no puede superar los ${MAX_MB} MB.`);
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => actualizar(uid, { archivo: String(reader.result || ''), archivo_nombre: file.name });
    reader.readAsDataURL(file);
  };

  const esMultiple = pagoMultipleHabilitado(config);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <i className="fas fa-coins text-indigo-500" /> {titulo}
          </p>
          {montoEsperado !== null && montoEsperado !== undefined && (
            <p className="text-[10px] text-slate-500 font-semibold mt-0.5">
              Total a cubrir: <b className="font-mono text-slate-700">{fmtMoney(montoEsperado)}</b>
            </p>
          )}
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={agregar}
            disabled={!esMultiple && lista.length >= 1}
            title={!esMultiple ? 'Pago con varios medios deshabilitado para esta empresa' : 'Agregar otro medio de pago'}
            className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
          >
            <i className="fas fa-plus" /> Agregar medio
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {lista.map((m, idx) => {
          const meta = TIPO_META[m.tipo] || TIPO_META.EFECTIVO;
          return (
            <div key={m.uid || idx} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500">
                  <span className={`h-6 w-6 rounded-md ${meta.badge} inline-flex items-center justify-center`}>
                    <i className={`fas ${meta.icon} text-[11px]`} />
                  </span>
                  Medio #{idx + 1}
                </span>
                {!disabled && lista.length > 1 && (
                  <button type="button" onClick={() => quitar(m.uid)} className="text-[10px] font-bold text-rose-500 hover:text-rose-700">
                    <i className="fas fa-trash-can mr-1" />Quitar
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className={labelCls}>Tipo *</label>
                  <select
                    value={m.tipo}
                    disabled={disabled || tiposDisponibles.length <= 1}
                    onChange={(e) => actualizar(m.uid, { tipo: e.target.value, id_banco: '', banco_nombre: '', fecha_cobro: '', archivo: '', archivo_nombre: '' })}
                    className={inputCls}
                  >
                    {tiposDisponibles.map((t) => <option key={t} value={t}>{TIPO_META[t].label}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Monto ($) *</label>
                  <input
                    type="number" min="0.01" step="0.01" inputMode="decimal"
                    value={m.monto}
                    disabled={disabled}
                    onChange={(e) => actualizar(m.uid, { monto: e.target.value })}
                    placeholder="0.00"
                    className={`${inputCls} font-mono font-black text-emerald-700`}
                  />
                </div>
                {m.tipo !== 'EFECTIVO' && (
                  <div>
                    <label className={labelCls}>N° comprobante *</label>
                    <input
                      type="text" value={m.numero_comprobante}
                      disabled={disabled}
                      onChange={(e) => actualizar(m.uid, { numero_comprobante: e.target.value })}
                      placeholder="Ej: 001-123456"
                      maxLength={120}
                      className={`${inputCls} uppercase`}
                    />
                  </div>
                )}
              </div>

              {m.tipo === 'CHEQUE' && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Banco *</label>
                    {bancos.length > 0 ? (
                      <select
                        value={m.id_banco}
                        disabled={disabled}
                        onChange={(e) => {
                          const b = bancos.find((x) => String(x.id_banco) === String(e.target.value));
                          actualizar(m.uid, { id_banco: e.target.value, banco_nombre: b?.nombre_banco || '' });
                        }}
                        className={inputCls}
                      >
                        <option value="">Seleccione banco...</option>
                        {bancos.map((b) => <option key={b.id_banco} value={b.id_banco}>{b.nombre_banco}</option>)}
                      </select>
                    ) : (
                      <input
                        type="text" value={m.banco_nombre}
                        disabled={disabled}
                        onChange={(e) => actualizar(m.uid, { banco_nombre: e.target.value })}
                        placeholder="Nombre del banco"
                        className={inputCls}
                      />
                    )}
                  </div>
                  <div>
                    <label className={labelCls}>Fecha de cobro *</label>
                    <input
                      type="date" value={m.fecha_cobro}
                      disabled={disabled}
                      onChange={(e) => actualizar(m.uid, { fecha_cobro: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>F. emisión</label>
                    <input
                      type="date" value={m.fecha_emision || ''}
                      disabled={disabled}
                      onChange={(e) => actualizar(m.uid, { fecha_emision: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                </div>
              )}

              {(m.tipo === 'TRANSFERENCIA' || m.tipo === 'CHEQUE') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className={labelCls}>Pagador / titular</label>
                    <input
                      type="text" value={m.pagador || ''}
                      disabled={disabled}
                      onChange={(e) => actualizar(m.uid, { pagador: e.target.value })}
                      placeholder="Opcional"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>
                      {m.tipo === 'TRANSFERENCIA'
                        ? <>Comprobante (imagen/PDF) {comprobanteTransferenciaObligatorio(config) ? '*' : ''}</>
                        : 'Imagen del cheque (opcional)'}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        ref={(el) => { if (el) fileRefs.current[m.uid] = el; }}
                        type="file"
                        accept="image/png,image/jpeg,image/jpg,image/webp,application/pdf"
                        disabled={disabled}
                        onChange={(e) => subirArchivo(m.uid, e.target.files?.[0])}
                        className="block w-full text-[10px] text-slate-500 file:mr-2 file:py-1.5 file:px-2.5 file:rounded-lg file:border-0 file:text-[10px] file:font-bold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 disabled:opacity-50"
                      />
                      {m.archivo && (
                        <>
                          <a href={m.archivo} target="_blank" rel="noreferrer" title={m.archivo_nombre || 'Ver comprobante'} className="h-8 w-8 shrink-0 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 inline-flex items-center justify-center">
                            <i className="fas fa-paperclip" />
                          </a>
                          {!disabled && (
                            <button type="button" onClick={() => { actualizar(m.uid, { archivo: '', archivo_nombre: '' }); if (fileRefs.current[m.uid]) fileRefs.current[m.uid].value = ''; }} title="Quitar archivo" className="h-8 w-8 shrink-0 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 inline-flex items-center justify-center">
                              <i className="fas fa-xmark" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {mostrarObservacion && (
                <div>
                  <label className={labelCls}>Observación</label>
                  <input
                    type="text" value={m.observacion || ''}
                    disabled={disabled}
                    onChange={(e) => actualizar(m.uid, { observacion: e.target.value })}
                    placeholder="Opcional para este medio"
                    className={inputCls}
                  />
                </div>
              )}
            </div>
          );
        })}

        {!lista.length && (
          <p className="text-xs text-slate-400 text-center py-3">Sin medios de pago registrados.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-[11px]">
        <span className="font-bold text-slate-600">
          Total medios: <span className="font-mono font-black text-slate-800">{fmtMoney(total)}</span>
          <span className="mx-1.5 text-slate-300">·</span>
          <span className="font-semibold text-slate-500">{lista.length} medio{lista.length === 1 ? '' : 's'}</span>
        </span>
        {diferencia !== null && (
          Math.abs(diferencia) <= 0.009 ? (
            <span className="font-bold text-emerald-600"><i className="fas fa-circle-check mr-1" />Cuadra exactamente</span>
          ) : (
            <span className={`font-bold ${diferencia < 0 ? 'text-rose-600' : 'text-amber-600'}`}>
              {diferencia < 0 ? `Excede en ${fmtMoney(Math.abs(diferencia))}` : `Falta ${fmtMoney(diferencia)}`}
            </span>
          )
        )}
      </div>
      {!disabled && !validacion.ok && lista.length > 0 && (
        <p className="text-[10px] font-semibold text-rose-600">
          <i className="fas fa-triangle-exclamation mr-1" />{validacion.error}
        </p>
      )}
    </div>
  );
};

export default MediosPagoEditor;

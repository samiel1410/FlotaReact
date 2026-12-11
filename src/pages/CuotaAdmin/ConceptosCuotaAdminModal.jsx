import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import Modal from '../../components/common/Modal';
import { dialog } from '../../components/common/dialog/dialog';
import { cobrosService } from '../../services/cobros.service';

const formatCurrency = (v) => `$${parseFloat(v || 0).toFixed(2)}`;

const vacio = { id_concepto_cuota: 0, nombre_concepto: '', valor: '', descripcion: '' };

/**
 * Catálogo de conceptos que componen la cuota administrativa.
 * Cada concepto tiene un valor fijo que se puede ajustar al generar la cuota;
 * el total de la cuota es la suma de los conceptos seleccionados.
 */
export const ConceptosCuotaAdminModal = ({ conceptos = [], onClose, onSaved }) => {
  const [form, setForm] = useState(vacio);
  const [guardando, setGuardando] = useState(false);
  const [eliminando, setEliminando] = useState(0);

  const editando = Number(form.id_concepto_cuota) > 0;
  const activos = useMemo(() => conceptos.filter((c) => c.activo !== false), [conceptos]);
  const inactivos = useMemo(() => conceptos.filter((c) => c.activo === false), [conceptos]);
  const totalCatalogo = useMemo(
    () => activos.reduce((t, c) => t + parseFloat(c.valor || 0), 0),
    [activos]
  );

  const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  const limpiar = () => setForm(vacio);

  const guardar = async (e) => {
    e?.preventDefault();
    if (!form.nombre_concepto.trim()) {
      toast.error('Escriba el nombre del concepto');
      return;
    }
    if (!(parseFloat(form.valor) > 0)) {
      toast.error('El valor del concepto debe ser mayor a 0');
      return;
    }

    setGuardando(true);
    try {
      const res = await cobrosService.guardarConceptoCuotaAdmin({
        id_concepto_cuota: form.id_concepto_cuota || undefined,
        nombre_concepto: form.nombre_concepto.trim(),
        valor: parseFloat(form.valor),
        descripcion: form.descripcion.trim()
      });
      if (res.success) {
        toast.success(res.message || 'Concepto guardado');
        limpiar();
        await onSaved?.();
      } else {
        toast.error(res.message || 'No se pudo guardar el concepto');
      }
    } catch {
      toast.error('Error de conexión al guardar el concepto');
    } finally {
      setGuardando(false);
    }
  };

  const editar = (concepto) => {
    setForm({
      id_concepto_cuota: concepto.id_concepto_cuota,
      nombre_concepto: concepto.nombre_concepto || '',
      valor: parseFloat(concepto.valor || 0).toFixed(2),
      descripcion: concepto.descripcion || ''
    });
  };

  const eliminar = async (concepto) => {
    const confirm = await dialog.fire({
      title: '¿Eliminar el concepto?',
      html: `<div style="font-size:13px;line-height:1.6;text-align:left;">
               Se eliminará <b>${concepto.nombre_concepto}</b> (${formatCurrency(concepto.valor)}).<br>
               ${concepto.usos > 0
                 ? `Ya se usó en <b>${concepto.usos}</b> cuota(s), así que solo se <b>desactivará</b> para conservar el historial.`
                 : 'Todavía no se ha usado en ninguna cuota.'}
             </div>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#64748b',
      confirmButtonText: '<i class="fas fa-trash mr-1"></i> Eliminar',
      cancelButtonText: 'Cancelar'
    });
    if (!confirm.isConfirmed) return;

    setEliminando(concepto.id_concepto_cuota);
    try {
      const res = await cobrosService.eliminarConceptoCuotaAdmin({ id_concepto_cuota: concepto.id_concepto_cuota });
      if (res.success) {
        toast.success(res.message || 'Concepto eliminado');
        if (Number(form.id_concepto_cuota) === Number(concepto.id_concepto_cuota)) limpiar();
        await onSaved?.();
      } else {
        toast.error(res.message || 'No se pudo eliminar el concepto');
      }
    } catch {
      toast.error('Error de conexión al eliminar el concepto');
    } finally {
      setEliminando(0);
    }
  };

  const reactivar = async (concepto) => {
    setGuardando(true);
    try {
      const res = await cobrosService.guardarConceptoCuotaAdmin({
        id_concepto_cuota: concepto.id_concepto_cuota,
        nombre_concepto: concepto.nombre_concepto,
        valor: parseFloat(concepto.valor || 0),
        descripcion: concepto.descripcion || '',
        activo: true
      });
      if (res.success) {
        toast.success('Concepto reactivado');
        await onSaved?.();
      } else {
        toast.error(res.message || 'No se pudo reactivar el concepto');
      }
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Conceptos de la Cuota Administrativa" width="max-w-4xl">
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* ── Catálogo ── */}
        <div className="lg:col-span-3">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider">
              Conceptos activos ({activos.length})
            </h4>
            <span className="text-[11px] font-mono font-bold text-emerald-700">
              Suma: {formatCurrency(totalCatalogo)}
            </span>
          </div>

          {activos.length === 0 ? (
            <div className="border border-dashed border-slate-300 rounded-xl p-6 text-center">
              <i className="fas fa-list-check text-2xl text-slate-300 mb-2" />
              <p className="text-xs text-slate-500">
                Todavía no hay conceptos. Cree el primero con el formulario de la derecha.
              </p>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
              {activos.map((c) => (
                <div key={c.id_concepto_cuota} className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50/70">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-slate-700 truncate">{c.nombre_concepto}</p>
                    <p className="text-[10px] text-slate-400 truncate">
                      {c.descripcion || 'Sin descripción'}
                      {c.usos > 0 ? ` · usado en ${c.usos} cuota(s)` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-mono font-black text-slate-700 shrink-0">
                    {formatCurrency(c.valor)}
                  </span>
                  <button
                    type="button"
                    onClick={() => editar(c)}
                    className="w-7 h-7 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition-all"
                    title="Editar concepto"
                  >
                    <i className="fas fa-pen text-[11px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => eliminar(c)}
                    disabled={eliminando === c.id_concepto_cuota}
                    className="w-7 h-7 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-all disabled:opacity-40"
                    title="Eliminar o desactivar concepto"
                  >
                    <i className={`fas ${eliminando === c.id_concepto_cuota ? 'fa-spinner fa-spin' : 'fa-trash'} text-[11px]`} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {inactivos.length > 0 && (
            <div className="mt-4">
              <h4 className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-2">
                Desactivados ({inactivos.length})
              </h4>
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden bg-slate-50/50">
                {inactivos.map((c) => (
                  <div key={c.id_concepto_cuota} className="flex items-center gap-2 px-3 py-2">
                    <span className="flex-1 text-xs font-semibold text-slate-400 truncate line-through">
                      {c.nombre_concepto}
                    </span>
                    <span className="text-xs font-mono text-slate-400">{formatCurrency(c.valor)}</span>
                    <button
                      type="button"
                      onClick={() => reactivar(c)}
                      disabled={guardando}
                      className="text-[10px] font-bold text-emerald-700 hover:text-emerald-800 disabled:opacity-50"
                    >
                      Reactivar
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="mt-3 text-[11px] text-slate-500 leading-relaxed">
            Al generar la cuota se seleccionan los conceptos aplicables y el total se calcula con su suma.
            El valor de cada concepto se puede ajustar en ese momento sin modificar el catálogo.
          </p>
        </div>

        {/* ── Formulario ── */}
        <div className="lg:col-span-2">
          <form onSubmit={guardar} className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
            <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider">
              {editando ? 'Editar concepto' : 'Nuevo concepto'}
            </h4>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Nombre <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={form.nombre_concepto}
                onChange={(e) => set('nombre_concepto', e.target.value)}
                maxLength={120}
                placeholder="Ej: Fondo de accidentes"
                className="w-full h-9 px-3 text-xs font-semibold bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Valor ($) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">$</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={form.valor}
                  onChange={(e) => set('valor', e.target.value)}
                  placeholder="0.00"
                  className="w-full h-9 pl-7 pr-3 text-sm font-mono font-black bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Descripción
              </label>
              <textarea
                value={form.descripcion}
                onChange={(e) => set('descripcion', e.target.value)}
                maxLength={255}
                rows={2}
                placeholder="Detalle opcional del concepto"
                className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={guardando}
                className="flex-1 h-9 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-50 transition-all flex items-center justify-center gap-1.5"
              >
                {guardando ? <i className="fas fa-spinner fa-spin" /> : <i className={`fas ${editando ? 'fa-save' : 'fa-plus'}`} />}
                <span>{editando ? 'Guardar cambios' : 'Crear concepto'}</span>
              </button>
              {editando && (
                <button
                  type="button"
                  onClick={limpiar}
                  className="h-9 px-3 text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </Modal>
  );
};

export default ConceptosCuotaAdminModal;

import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { OperacionesService } from '../../services/operaciones.service';

const OPCIONES = [
  {
    seccion: 'Retenciones',
    icon: 'fas fa-percent',
    items: [
      { key: 'retenciones_por_frecuencia', titulo: 'Retenciones por frecuencia', desc: 'Habilita configurar qué se retiene en cada ruta y horario de cada oficina (por ejemplo, no retener nada en Tena – El Coca).' },
      { key: 'retencion_total_habilitada', titulo: 'Retención total (100%)', desc: 'Permite retener toda la venta del turno en un despacho manual o de forma permanente para una unidad/socio, aunque no tenga deudas.' },
    ],
  },
  {
    seccion: 'Cobros y comprobantes',
    icon: 'fas fa-receipt',
    items: [
      { key: 'pago_multiple_habilitado', titulo: 'Pago con varios medios', desc: 'Permite combinar efectivo, transferencias/depósitos y cheques en un mismo pago, en boletería, encomiendas, despachos y cobros de deudas.' },
      { key: 'transferencia_comprobante_obligatorio', titulo: 'Exigir comprobante en transferencias', desc: 'Obliga a adjuntar la imagen o PDF del comprobante por cada transferencia o depósito registrado.' },
      { key: 'multa_cobro_cualquier_oficina', titulo: 'Cobrar multas en cualquier oficina', desc: 'Habilita que las multas se cobren en cualquier oficina de la empresa, sin importar su valor u oficina de origen.' },
    ],
  },
  {
    seccion: 'Encomiendas y bonos',
    icon: 'fas fa-boxes',
    items: [
      { key: 'redespacho_habilitado', titulo: 'Redespacho de encomiendas', desc: 'Habilita el módulo de redespacho por turno/frecuencia con porcentaje por convenio y egreso automático de caja.' },
      { key: 'bonos_habilitados', titulo: 'Bonos por oficina', desc: 'Habilita el registro de bonos con egreso de caja de Boletería, Encomiendas o Notas de Venta de la oficina del usuario.' },
    ],
  },
];

export const ConfiguracionOperativaPage = () => {
  const [data, setData] = useState(null);
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [puedeEditar, setPuedeEditar] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await OperacionesService.getConfiguracion();
      if (!res.success) {
        toast.error(res.message || 'No se pudo cargar la configuración');
        return;
      }
      setData(res.data || {});
      setForm(res.data || {});
      setPuedeEditar(Boolean(res.puede_editar));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const cambios = OPCIONES.flatMap((s) => s.items).filter((i) => Boolean(data?.[i.key]) !== Boolean(form?.[i.key]));

  const guardar = async () => {
    if (!cambios.length) return;
    setSaving(true);
    try {
      const payload = {};
      for (const item of cambios) payload[item.key] = Boolean(form[item.key]);
      const res = await OperacionesService.guardarConfiguracion(payload);
      if (!res.success) {
        toast.error(res.message || 'No se pudo guardar la configuración');
        return;
      }
      setData(res.data || {});
      setForm(res.data || {});
      toast.success('Configuración operativa guardada');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-xl font-black text-slate-800 flex items-center gap-2">
            <i className="fas fa-sliders text-indigo-600" /> Configuración operativa de la empresa
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Cada empresa tiene su propia configuración. Estos interruptores activan o desactivan las funciones operativas de esta empresa.
          </p>
        </div>
        <button onClick={cargar} disabled={loading} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-50">
          <i className={`fas fa-rotate-right mr-1.5 ${loading ? 'fa-spin' : ''}`} />Actualizar
        </button>
      </div>

      {!loading && !puedeEditar && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 text-amber-800 px-4 py-3 text-xs font-semibold flex items-center gap-2">
          <i className="fas fa-eye" /> Solo puede consultar la configuración. Para modificarla se requiere el permiso «Configuración operativa».
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-slate-400 text-sm"><i className="fas fa-spinner fa-spin mr-2" />Cargando configuración...</div>
      ) : (
        <>
          {OPCIONES.map((grupo) => (
            <section key={grupo.seccion} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <header className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center gap-2">
                <i className={`${grupo.icon} text-indigo-500 text-sm`} />
                <h2 className="text-xs font-black text-slate-700 uppercase tracking-wider">{grupo.seccion}</h2>
              </header>
              <div className="divide-y divide-slate-100">
                {grupo.items.map((item) => {
                  const activo = Boolean(form[item.key]);
                  const original = Boolean(data?.[item.key]);
                  const cambiado = activo !== original;
                  return (
                    <div key={item.key} className={`px-4 py-3.5 flex items-start justify-between gap-4 ${cambiado ? 'bg-amber-50/50' : ''}`}>
                      <div className="flex-1">
                        <p className="text-sm font-bold text-slate-800 flex items-center gap-2">
                          {item.titulo}
                          {cambiado && <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">Sin guardar</span>}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">{item.desc}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activo}
                        disabled={!puedeEditar || saving}
                        onClick={() => setForm((f) => ({ ...f, [item.key]: !activo }))}
                        className={`relative w-12 h-6 rounded-full transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${activo ? 'bg-emerald-500' : 'bg-slate-300'}`}
                      >
                        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${activo ? 'left-6' : 'left-0.5'}`} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          <div className="sticky bottom-3 flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 shadow-lg rounded-2xl px-4 py-3">
            <p className="text-xs text-slate-500 font-semibold">
              {cambios.length ? `${cambios.length} cambio(s) pendiente(s) de guardar` : 'Sin cambios pendientes'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!cambios.length || saving}
                onClick={() => setForm(data || {})}
                className="h-9 px-4 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold hover:bg-slate-200 disabled:opacity-40"
              >
                Descartar
              </button>
              <button
                type="button"
                disabled={!cambios.length || saving || !puedeEditar}
                onClick={guardar}
                className="h-9 px-5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-40 flex items-center gap-1.5"
              >
                {saving ? <i className="fas fa-spinner fa-spin" /> : <i className="fas fa-save" />}
                Guardar cambios
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default ConfiguracionOperativaPage;

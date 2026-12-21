import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';
import { parsearPorcentaje } from '../../../utils/retencionesConfigUtils';

const inicialesDe = (nombre = '') => {
  const partes = String(nombre).trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
};

const BuseroRetencionRow = ({ busero, porcentajeSucursal, onGuardado }) => {
  const [usaIndividual, setUsaIndividual] = useState(!busero.usa_porcentaje_sucursal);
  const [porcentaje, setPorcentaje] = useState(
    busero.porcentaje_individual !== null && busero.porcentaje_individual !== undefined
      ? Number(busero.porcentaje_individual).toFixed(2)
      : ''
  );
  const [saving, setSaving] = useState(false);

  const porcentajeNum = parsearPorcentaje(porcentaje);
  const invalido = usaIndividual && (porcentajeNum === null || Number.isNaN(porcentajeNum));
  const cambioUso = usaIndividual !== !busero.usa_porcentaje_sucursal;
  const cambioValor = usaIndividual
    && !invalido
    && Math.abs(porcentajeNum - Number(busero.porcentaje_individual ?? 0)) > 0.0001;
  const dirty = cambioUso || cambioValor;
  const inactivo = Number(busero.estado) === 0;

  const guardar = async () => {
    if (saving || !dirty) return;
    if (invalido) {
      toast.error('Escribe un porcentaje individual entre 0 y 100.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.post('/sucursal/guardarConfiguracionBusero', {
        id_socio: busero.id_socio,
        usar_porcentaje_sucursal: !usaIndividual,
        porcentaje_individual: usaIndividual ? porcentajeNum : null,
      });
      if (res.data?.success) {
        toast.success(`Porcentaje de ${busero.nombre_completo || 'busero'} actualizado`);
        setUsaIndividual(!res.data.usa_porcentaje_sucursal);
        setPorcentaje(
          res.data.porcentaje_individual !== null && res.data.porcentaje_individual !== undefined
            ? Number(res.data.porcentaje_individual).toFixed(2)
            : ''
        );
        onGuardado?.(busero.id_socio, {
          usa_porcentaje_sucursal: res.data.usa_porcentaje_sucursal,
          porcentaje_individual: res.data.porcentaje_individual,
          origen_config: 'socio_retencion_config',
        });
      } else {
        toast.error(res.data?.mensaje || 'No se pudo guardar el porcentaje');
      }
    } catch (error) {
      console.error('Error guardando porcentaje del busero:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar');
    } finally {
      setSaving(false);
    }
  };

  const descartar = () => {
    setUsaIndividual(!busero.usa_porcentaje_sucursal);
    setPorcentaje(
      busero.porcentaje_individual !== null && busero.porcentaje_individual !== undefined
        ? Number(busero.porcentaje_individual).toFixed(2)
        : ''
    );
  };

  const porcentajeOficina = Number(porcentajeSucursal || 0);

  return (
    <div className={`rounded-xl border bg-white px-3 py-2.5 transition-all ${dirty ? 'border-indigo-300 bg-indigo-50/30' : 'border-slate-200'}`}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[10px] font-black text-indigo-600">
          {inicialesDe(busero.nombre_completo)}
        </div>

        <div className="min-w-[170px] flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="text-xs font-black uppercase tracking-tight text-slate-800">
              {busero.nombre_completo || `Busero #${busero.id_socio}`}
            </p>
            {inactivo && (
              <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[8px] font-black text-slate-500">
                INACTIVO
              </span>
            )}
            {busero.origen_config === 'socio_retencion_config' && (
              <span
                className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[8px] font-black text-indigo-600"
                title="Configurado desde esta pantalla de retenciones"
              >
                CONFIG. PROPIA
              </span>
            )}
          </div>
          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
            {busero.codigo ? `Código ${busero.codigo} · ` : ''}
            {busero.cedula || 'Sin cédula'}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <label
            className={`flex cursor-pointer select-none items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-black transition-all ${
              usaIndividual
                ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                : 'border-slate-200 bg-white text-slate-500'
            }`}
            title="Si se desmarca, el busero usa el % de retención de la oficina."
          >
            <input
              type="checkbox"
              checked={usaIndividual}
              disabled={saving}
              onChange={(e) => setUsaIndividual(e.target.checked)}
              className="h-3.5 w-3.5 accent-indigo-600"
            />
            % individual
          </label>

          {usaIndividual ? (
            <div className="relative w-24">
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={porcentaje}
                disabled={saving}
                onChange={(e) => setPorcentaje(e.target.value)}
                placeholder="Ej: 12.50"
                className={`h-8 w-full rounded-lg border bg-white pl-2 pr-6 text-right font-mono text-[11px] font-black outline-none focus:ring-2 focus:ring-indigo-500/10 ${
                  invalido ? 'border-rose-300 text-rose-700' : 'border-slate-200 text-indigo-800 focus:border-indigo-400'
                }`}
              />
              <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-black text-slate-400">%</span>
            </div>
          ) : (
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] font-black text-slate-600">
              Oficina: {porcentajeOficina.toFixed(2)}%
            </span>
          )}

          {dirty && (
            <button
              type="button"
              onClick={descartar}
              disabled={saving}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              Descartar
            </button>
          )}
          <button
            type="button"
            onClick={guardar}
            disabled={saving || !dirty || invalido}
            className="flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-[10px] font-bold text-white shadow-sm transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <><i className="fas fa-circle-notch fa-spin" /> Guardando...</>
            ) : (
              <><i className="fas fa-save" /> Guardar</>
            )}
          </button>
        </div>
      </div>

      <p className={`mt-1.5 pl-11 text-[10px] font-semibold leading-snug ${invalido ? 'text-rose-600' : 'text-slate-500'}`}>
        {invalido
          ? 'Escribe un porcentaje entre 0 y 100.'
          : usaIndividual
            ? `En rutas u horas en modo Normal retendrá ${porcentajeNum.toFixed(2)}%; en modo «% de la agencia» se usará ${porcentajeOficina.toFixed(2)}%.`
            : `Retendrá según el porcentaje de la oficina seleccionada (${porcentajeOficina.toFixed(2)}%), salvo excepciones configuradas en «Comisión por viaje y hora».`}
      </p>
    </div>
  );
};

export const BuserosRetencionPanel = ({
  idSucursal,
  porcentajeSucursal,
}) => {
  const [busceros, setBusceros] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState('todos');

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/sucursal/buserosRetencion', {
        params: { id_sucursal: idSucursal },
      });
      if (res.data?.success) {
        setBusceros(res.data.data?.buseros || []);
      } else {
        toast.error(res.data?.mensaje || 'No se pudieron cargar los buseros');
        setBusceros([]);
      }
    } catch (error) {
      console.error('Error cargando buseros de retención:', error);
      toast.error('Error de comunicación al cargar los buseros');
      setBusceros([]);
    } finally {
      setLoading(false);
    }
  }, [idSucursal]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const conteos = useMemo(() => {
    const individuales = busceros.filter((b) => !b.usa_porcentaje_sucursal).length;
    return {
      total: busceros.length,
      individuales,
      oficina: busceros.length - individuales,
    };
  }, [busceros]);

  const filtrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return busceros.filter((b) => {
      if (filtro === 'individual' && b.usa_porcentaje_sucursal) return false;
      if (filtro === 'oficina' && !b.usa_porcentaje_sucursal) return false;
      if (!texto) return true;
      return [b.nombre_completo, b.cedula, b.codigo]
        .some((valor) => String(valor || '').toLowerCase().includes(texto));
    });
  }, [busceros, busqueda, filtro]);

  const onGuardado = (idSocio, cambios) => {
    setBusceros((prev) => prev.map((b) => (
      b.id_socio === idSocio ? { ...b, ...cambios } : b
    )));
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 px-4 py-3">
        <div className="flex items-start gap-2.5">
          <i className="fas fa-user-tie mt-0.5 text-indigo-600" />
          <div className="space-y-1 text-[11px] font-semibold leading-snug text-slate-600">
            <p>
              El <b>porcentaje individual del busero</b> es general para todas las oficinas y se usa en los
              viajes en modo <b>Normal</b>. Si la ruta u hora está configurada como <b>% de la agencia</b>,
              manda el porcentaje de la oficina; si está como <b>Sin retención</b>, no se retiene comisión.
            </p>
            <p className="text-[10px] text-slate-500">
              Sin porcentaje individual, el busero usa el % de retención de la oficina que despacha
              ({Number(porcentajeSucursal || 0).toFixed(2)}% en la sucursal seleccionada).
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar busero por nombre, cédula o código..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
          />
        </div>
        <div className="flex items-center rounded-xl border border-slate-200 bg-white p-1">
          {[
            { id: 'todos', label: `Todos (${conteos.total})` },
            { id: 'individual', label: `% individual (${conteos.individuales})` },
            { id: 'oficina', label: `% oficina (${conteos.oficina})` },
          ].map((op) => (
            <button
              key={op.id}
              type="button"
              onClick={() => setFiltro(op.id)}
              className={`rounded-lg px-2.5 py-1.5 text-[10px] font-bold transition-all ${
                filtro === op.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {op.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-14 text-slate-400">
          <i className="fas fa-circle-notch fa-spin text-2xl text-indigo-500" />
          <p className="text-xs font-bold">Cargando buseros...</p>
        </div>
      ) : filtrados.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center text-xs font-bold text-slate-400">
          No hay buseros con ese criterio.
        </div>
      ) : (
        <div className="space-y-2">
          {filtrados.map((busero) => (
            <BuseroRetencionRow
              key={`${busero.id_socio}:${idSucursal}`}
              busero={busero}
              porcentajeSucursal={porcentajeSucursal}
              onGuardado={onGuardado}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default BuserosRetencionPanel;

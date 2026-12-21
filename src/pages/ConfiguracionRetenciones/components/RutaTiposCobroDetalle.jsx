import React, { useMemo, useState } from 'react';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';
import {
  actualizarConceptoEnRuta,
  construirItemTiposCobroRuta,
  estadoConceptoEnRuta,
  mismoConjuntoClaves,
} from '../../../utils/retencionesConfigUtils';

const TODA_LA_RUTA = '__TODA__';

const crearSelecciones = (conceptos, frecuencias, idRuta) => {
  const conHoras = frecuencias.length > 0;
  const mapa = new Map();
  for (const concepto of conceptos) {
    const estado = estadoConceptoEnRuta(concepto, idRuta);
    if (!conHoras) {
      mapa.set(concepto.key, new Set(estado.activo ? [TODA_LA_RUTA] : []));
    } else if (!estado.activo) {
      mapa.set(concepto.key, new Set());
    } else if (estado.alcance === 'TODA') {
      mapa.set(concepto.key, new Set(frecuencias.map((f) => f.hora)));
    } else {
      const horasRuta = new Set(frecuencias.map((f) => f.hora));
      mapa.set(concepto.key, new Set(estado.horas.filter((h) => horasRuta.has(h))));
    }
  }
  return mapa;
};

const clonarSelecciones = (mapa) => new Map(
  [...mapa.entries()].map(([key, set]) => [key, new Set(set)])
);

export const RutaTiposCobroDetalle = ({
  ruta,
  rutas = [],
  conceptos = [],
  idSucursal,
  habilitado,
  onCerrar,
  onGuardado,
}) => {
  const idRuta = Number(ruta.id_ruta);
  const frecuencias = useMemo(
    () => [...(ruta.frecuencias || [])].sort((a, b) => String(a.hora).localeCompare(String(b.hora))),
    [ruta.frecuencias]
  );
  const conHoras = frecuencias.length > 0;
  const iniciales = useMemo(
    () => crearSelecciones(conceptos, frecuencias, idRuta),
    [conceptos, frecuencias, idRuta]
  );
  const [selecciones, setSelecciones] = useState(() => clonarSelecciones(iniciales));
  const [saving, setSaving] = useState(false);

  const toggleCelda = (key, valor) => {
    if (saving || !habilitado) return;
    setSelecciones((prev) => {
      const siguiente = clonarSelecciones(prev);
      const set = siguiente.get(key) || new Set();
      if (set.has(valor)) set.delete(valor);
      else set.add(valor);
      siguiente.set(key, set);
      return siguiente;
    });
  };

  const toggleTodosEnValor = (valor) => {
    if (saving || !habilitado) return;
    setSelecciones((prev) => {
      const siguiente = clonarSelecciones(prev);
      const todos = conceptos.length > 0 && conceptos.every((c) => {
        const set = siguiente.get(c.key) || new Set();
        return set.has(valor);
      });
      for (const concepto of conceptos) {
        const set = siguiente.get(concepto.key) || new Set();
        if (todos) set.delete(valor);
        else set.add(valor);
        siguiente.set(concepto.key, set);
      }
      return siguiente;
    });
  };

  const marcarTodo = () => {
    if (saving || !habilitado) return;
    setSelecciones(new Map(conceptos.map((c) => [
      c.key,
      new Set(conHoras ? frecuencias.map((f) => f.hora) : [TODA_LA_RUTA]),
    ])));
  };

  const limpiarTodo = () => {
    if (saving || !habilitado) return;
    setSelecciones(new Map(conceptos.map((c) => [c.key, new Set()])));
  };

  const calculo = useMemo(() => {
    const items = [];
    const actualizaciones = [];
    const errores = [];
    const rutasLista = rutas || [];

    for (const concepto of conceptos) {
      const actual = selecciones.get(concepto.key) || new Set();
      const inicial = iniciales.get(concepto.key) || new Set();
      if (mismoConjuntoClaves(actual, inicial)) continue;

      let estadoRuta;
      if (conHoras) {
        const horas = frecuencias.map((f) => f.hora).filter((h) => actual.has(h));
        estadoRuta = {
          idRuta,
          activo: horas.length > 0,
          alcance: horas.length === frecuencias.length ? 'TODA' : 'HORAS',
          horas,
        };
      } else {
        estadoRuta = {
          idRuta,
          activo: actual.has(TODA_LA_RUTA),
          alcance: 'TODA',
          horas: [],
        };
      }

      const { seleccion } = actualizarConceptoEnRuta(concepto, estadoRuta, rutasLista);
      if (seleccion.size === 0) {
        errores.push({
          key: concepto.key,
          mensaje: `«${concepto.nombre}» debe aplicarse en al menos una ruta u hora. Para quitarlo de la agencia usa la pestaña Sucursales.`,
        });
        continue;
      }

      const resultado = construirItemTiposCobroRuta(concepto, estadoRuta, rutasLista);
      if (!resultado.ok) {
        errores.push({ key: concepto.key, mensaje: `«${concepto.nombre}»: ${resultado.error}` });
        continue;
      }

      items.push(resultado.item);
      actualizaciones.push({
        key: concepto.key,
        todas: Boolean(resultado.item.todas),
        frecuencias: resultado.item.todas ? [] : resultado.item.frecuencias.map((f) => ({ ...f })),
      });
    }

    return { items, actualizaciones, errores };
  }, [conceptos, selecciones, iniciales, frecuencias, conHoras, idRuta, rutas]);

  const puedeGuardar = !saving
    && habilitado
    && calculo.items.length > 0
    && calculo.errores.length === 0;

  const guardar = async () => {
    if (!puedeGuardar) return;
    setSaving(true);
    try {
      const res = await api.post('/sucursal/conceptosFrecuencia', {
        id_sucursal: idSucursal,
        items: calculo.items,
      });
      if (res.data?.success) {
        toast.success('Tipos de cobro de la ruta actualizados');
        onGuardado?.(calculo.actualizaciones);
        onCerrar?.();
      } else {
        toast.error(res.data?.mensaje || 'No se pudieron guardar los tipos de cobro de la ruta');
      }
    } catch (error) {
      console.error('Error guardando tipos de cobro de la ruta:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar');
    } finally {
      setSaving(false);
    }
  };

  const pintarBotonTipo = (concepto, valor) => {
    const activa = (selecciones.get(concepto.key) || new Set()).has(valor);
    return (
      <button
        key={`${concepto.key}:${valor}`}
        type="button"
        aria-pressed={activa}
        disabled={saving || !habilitado}
        title={`${concepto.nombre} · $${Number(concepto.monto || 0).toFixed(2)} · Valor fijo`}
        onClick={() => toggleCelda(concepto.key, valor)}
        className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[10px] font-black transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
          activa
            ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
            : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
        }`}
      >
        <i className={`fas ${activa ? 'fa-check-square' : 'fa-square'} text-[9px]`} />
        {concepto.nombre}
      </button>
    );
  };

  const renderFila = (valor, etiqueta, inactiva = false) => {
    const todos = conceptos.length > 0 && conceptos.every((c) => (
      (selecciones.get(c.key) || new Set()).has(valor)
    ));
    return (
      <div
        key={valor}
        className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5"
      >
        <div className="flex w-24 shrink-0 flex-col">
          <span className="font-mono text-xs font-black text-slate-700">{etiqueta}</span>
          {inactiva && <span className="text-[8px] font-bold uppercase text-slate-400">Inactiva</span>}
        </div>
        <div className="flex min-w-[200px] flex-1 flex-wrap gap-1.5">
          {conceptos.map((concepto) => pintarBotonTipo(concepto, valor))}
        </div>
        <button
          type="button"
          disabled={saving || !habilitado}
          onClick={() => toggleTodosEnValor(valor)}
          className="rounded-md border border-slate-200 px-2 py-1 text-[9px] font-bold text-slate-500 hover:bg-slate-50 disabled:opacity-50"
        >
          {todos ? 'Quitar todos' : 'Aplicar todos'}
        </button>
      </div>
    );
  };

  return (
    <div className="border-t border-indigo-100 bg-indigo-50/20 px-4 py-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">
          {conHoras ? 'Horarios de la ruta' : 'Toda la ruta'}
        </p>
        <div className="flex items-center gap-1.5 text-[10px] font-bold">
          <button
            type="button"
            onClick={marcarTodo}
            disabled={saving || !habilitado}
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            Marcar todo
          </button>
          <button
            type="button"
            onClick={limpiarTodo}
            disabled={saving || !habilitado}
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            Limpiar
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {conHoras
          ? frecuencias.map((f) => renderFila(f.hora, f.hora, !f.activo))
          : renderFila(TODA_LA_RUTA, 'Toda la ruta')}
      </div>

      <p className="mt-2 text-[10px] font-semibold text-slate-400">
        Marca los tipos de cobro que se aplican en cada horario. Cada tipo de cobro se cobra siempre por su valor fijo.
      </p>

      {calculo.errores.length > 0 && (
        <div className="mt-2.5 space-y-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
          {calculo.errores.map((error) => (
            <p key={error.key} className="text-[10px] font-bold text-rose-700">
              <i className="fas fa-exclamation-circle mr-1" /> {error.mensaje}
            </p>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
        <button
          type="button"
          onClick={onCerrar}
          disabled={saving}
          className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={!puedeGuardar}
          onClick={guardar}
          className="flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? (
            <><i className="fas fa-circle-notch fa-spin" /> Guardando...</>
          ) : (
            <><i className="fas fa-save" /> Guardar cambios</>
          )}
        </button>
      </div>
    </div>
  );
};

export default RutaTiposCobroDetalle;

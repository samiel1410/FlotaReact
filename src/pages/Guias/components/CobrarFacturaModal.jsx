import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import Modal from '../../../components/common/Modal';
import { api } from '../../../config/axios';
import { OperacionesService } from '../../../services/operaciones.service';
import { evaluarCobroGuia, TOLERANCIA_COBRO_GUIA } from '../../../utils/cobroGuiaUtils';
import { MediosPagoEditor, limpiarMedio, validarMediosLocal, fmtMoney } from '../../../components/operaciones/MediosPagoEditor';

/**
 * Modal para cobrar una factura de guía o una nota de venta.
 * Permite uno o varios medios de pago (efectivo, transferencia/depósito con
 * comprobante o cheque) y abonos parciales. Los números de comprobante son
 * únicos por empresa; el pago queda registrado en la caja de Encomiendas
 * (guías) o Notas de Venta.
 */
export const CobrarFacturaModal = ({ guia, onClose, onSuccess, isNotaVenta = false, facturaDataPreloaded = null, cajaId = null }) => {
  const [loadingInit, setLoadingInit] = useState(true);
  const [saving, setSaving] = useState(false);
  const [facturaData, setFacturaData] = useState(null);
  const [documentoId, setDocumentoId] = useState(null);
  const [numeroDocumento, setNumeroDocumento] = useState('');
  const [config, setConfig] = useState({});
  const [medios, setMedios] = useState([]);
  const [monto, setMonto] = useState('');
  const [observacion, setObservacion] = useState('');
  const [idempotencia, setIdempotencia] = useState(() => `doc-${guia?.id_guia || ''}-${Date.now()}`);

  useEffect(() => {
    let activo = true;
    (async () => {
      try {
        const configRes = await OperacionesService.getConfiguracion();
        if (activo && configRes.success) setConfig(configRes.data || {});

        if (isNotaVenta) {
          const { GuiaNotaVentaService } = await import('../../../services/guiaNotaVenta.service');
          const infoRes = await GuiaNotaVentaService.informacionGuia(guia.id_guia);
          if (!activo) return;
          let gInfo = infoRes?.data || infoRes;
          if (Array.isArray(gInfo)) gInfo = gInfo[0];
          if (!gInfo) {
            toast.error('La guía no contiene información válida');
            onClose?.();
            return;
          }
          const restante = parseFloat(gInfo.por_cobrar !== undefined ? gInfo.por_cobrar : (gInfo.total_guia || 0)) || 0;
          const totalGuia = parseFloat(gInfo.total_guia || restante) || 0;
          if (restante <= TOLERANCIA_COBRO_GUIA) {
            toast.success('La nota de venta ya se encuentra cobrada en su totalidad');
            onClose?.();
            return;
          }
          setFacturaData({ total_factura: totalGuia.toFixed(2), id_fkcliente_factura: gInfo.id_fkcliente_remitente });
          setDocumentoId(Number(guia.id_guia));
          setNumeroDocumento(`NV ${gInfo.punto_emision_guia || ''}-${gInfo.numero_guia || guia.id_guia}`);
          setMonto(restante.toFixed(2));
          return;
        }

        let fData = facturaDataPreloaded;
        if (!fData) {
          const factDataRes = await api.get(`/factura/autorizadofacturaxguia?id_guia=${guia.id_guia}`);
          const facturas = factDataRes?.data?.data || [];
          if (facturas.length > 0) fData = facturas[0];
        }
        if (!activo) return;
        if (!fData) {
          toast.error('Esta guía no tiene una factura autorizada para cobrar. Debe facturar la guía primero.');
          onClose?.();
          return;
        }
        let cobrado = 0;
        try {
          const sumRes = await api.get(`/factura/facturaidguicobradasuma?id_guia=${guia.id_guia}`);
          const sumData = sumRes?.data?.data !== undefined ? sumRes.data.data : sumRes?.data;
          cobrado = parseFloat(sumData?.total_factura || sumData || 0) || 0;
        } catch (e) { console.warn('[CobrarFacturaModal] Error obteniendo cobrado:', e); }
        const totalAFacturar = parseFloat(fData.total_factura || 0);
        const { cobrada, saldoPendiente } = evaluarCobroGuia(totalAFacturar, cobrado);
        if (cobrada) {
          toast.success('La guía ya se encuentra cobrada en su totalidad');
          onClose?.();
          return;
        }
        setFacturaData({ ...fData, total_factura: totalAFacturar.toFixed(2), saldo_pendiente: saldoPendiente.toFixed(2) });
        setDocumentoId(Number(fData.id_factura));
        setNumeroDocumento(`${fData.punto_emision_sucursal || ''}-${fData.punto_emision_factura || ''}-${String(fData.numero_factura || '').padStart(9, '0')}`);
        setMonto(saldoPendiente.toFixed(2));
      } catch (err) {
        console.error('Error inicializando modal de cobro', err);
        if (activo) { toast.error('Error al cargar datos de factura'); onClose?.(); }
      } finally { if (activo) setLoadingInit(false); }
    })();
    return () => { activo = false; };
  }, [guia?.id_guia]); // eslint-disable-line react-hooks/exhaustive-deps

  const saldo = Number(facturaData?.saldo_pendiente ?? facturaData?.total_factura ?? 0);
  const montoNum = Number(monto);
  const montoValido = Number.isFinite(montoNum) && montoNum > 0 && montoNum <= saldo + 0.009;
  const validacion = useMemo(() => validarMediosLocal(medios, config, { montoEsperado: montoValido ? montoNum : null }), [medios, config, montoValido, montoNum]);

  // Si hay un solo medio y el usuario cambia el monto a cobrar (total o abono),
  // la fila acompaña ese monto; con varios medios cada uno se edita a mano.
  useEffect(() => {
    if (!montoValido) return;
    setMedios((prev) => {
      if (prev.length !== 1 || Number(prev[0].monto) === montoNum) return prev;
      return [{ ...prev[0], monto: String(montoNum) }];
    });
  }, [montoNum, montoValido]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!documentoId) { toast.error('No se identificó el documento a cobrar'); return; }
    if (!montoValido) { toast.error(`El monto debe ser mayor a 0 y no superar el saldo pendiente (${fmtMoney(saldo)})`); return; }
    if (!validacion.ok) { toast.error(validacion.error || 'Revise los medios de pago'); return; }
    setSaving(true);
    try {
      const res = await OperacionesService.registrarPagoDocumento({
        documento_tipo: isNotaVenta ? 'FACTURA_NOTA_VENTA' : 'FACTURA_GUIA',
        id_factura: documentoId,
        id_guia: isNotaVenta ? guia.id_guia : undefined,
        medios: medios.map(limpiarMedio),
        observacion: observacion.trim() || `Cobro ${isNotaVenta ? 'nota de venta' : 'guía'} ${numeroDocumento}`,
        id_caja: cajaId || undefined,
        idempotency_key: idempotencia,
      });
      if (!res.success) {
        toast.error(res.message || 'Error al registrar el cobro');
        return;
      }
      toast.success(res.message || 'Cobro registrado correctamente');
      onSuccess?.(res.data);
      onClose?.();
    } catch (err) {
      console.error(err);
      toast.error('Ocurrió un error al guardar el comprobante');
    } finally { setSaving(false); }
  };

  return (
    <Modal isOpen={true} onClose={saving ? undefined : onClose} title="Realizar cobro" width="max-w-2xl">
      {loadingInit ? (
        <div className="py-12 flex flex-col items-center gap-3">
          <i className="fas fa-spinner fa-spin text-2xl text-indigo-600" />
          <p className="text-xs font-semibold text-slate-500">Cargando información del documento...</p>
        </div>
      ) : !facturaData ? null : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <div><p className="text-[10px] font-black text-slate-400 uppercase">Documento</p><p className="font-mono font-bold text-slate-800">{numeroDocumento}</p><p className="text-[10px] text-slate-500">{isNotaVenta ? 'Nota de venta' : 'Factura de guía'}</p></div>
            <div><p className="text-[10px] font-black text-slate-400 uppercase">Guía</p><p className="font-semibold text-slate-700">#{guia?.id_guia} {guia?.destino_guia || guia?.destino || ''}</p></div>
            <div><p className="text-[10px] font-black text-slate-400 uppercase">Saldo pendiente</p><p className="font-mono font-black text-rose-600">{fmtMoney(saldo)}</p></div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">Monto a cobrar ($) *</label>
              <input
                type="number" min="0.01" max={saldo} step="0.01" value={monto}
                disabled={saving}
                onChange={(e) => { setMonto(e.target.value); setIdempotencia(`doc-${guia?.id_guia || ''}-${Date.now()}`); }}
                className="w-full h-9 px-3 text-xs font-mono font-black text-emerald-700 border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
              />
              {montoValido && montoNum < saldo - 0.009 && <p className="text-[10px] font-bold text-amber-600 mt-1">Abono parcial · saldo restante: {fmtMoney(saldo - montoNum)}</p>}
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">Observación</label>
              <input type="text" value={observacion} disabled={saving} onChange={(e) => setObservacion(e.target.value)} placeholder="Ej: pago en ventanilla, transferencia..." className="w-full h-9 px-3 text-xs font-semibold border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none" />
            </div>
          </div>

          <MediosPagoEditor
            medios={medios} onChange={setMedios} config={config} disabled={saving}
            montoEsperado={montoValido ? montoNum : null}
            montoInicial={saldo.toFixed(2)}
            titulo="Medios de pago del cobro"
          />

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl disabled:opacity-50">Cancelar</button>
            <button type="submit" disabled={saving || !montoValido || !validacion.ok} className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-50 flex items-center gap-1.5">
              {saving ? <i className="fas fa-spinner fa-spin" /> : <i className="fas fa-hand-holding-dollar" />}
              {saving ? 'Registrando...' : `Registrar cobro ${validacion.ok ? fmtMoney(validacion.total) : ''}`}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};

export default CobrarFacturaModal;

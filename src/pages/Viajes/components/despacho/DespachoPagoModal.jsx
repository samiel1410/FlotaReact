import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { DatosPagoDespacho } from './DatosPagoDespacho';

const round2 = (valor) => Math.round((Number(valor) + Number.EPSILON) * 100) / 100;

/**
 * Paso de pago del despacho v2 (panel Despacho Viajes).
 *
 * La oficina indica si entrega el dinero en efectivo o por transferencia.
 * En efectivo solo ingresa el monto; en transferencia además el número y la
 * foto del comprobante. El despacho se registra al confirmar este modal.
 */
export const DespachoPagoModal = ({ trip, detalle, montoSugerido = 0, onClose, onConfirm }) => {
  const sugerido = round2(Math.max(0, Number(montoSugerido) || 0));
  const [metodoPago, setMetodoPago] = useState('');
  const [monto, setMonto] = useState(sugerido > 0 ? sugerido.toFixed(2) : '');
  const [numeroComprobante, setNumeroComprobante] = useState('');
  const [imagenComprobante, setImagenComprobante] = useState('');
  const [saving, setSaving] = useState(false);

  const esTransferencia = metodoPago === 'TRANSFERENCIA';
  const pagoCompleto = Boolean(metodoPago)
    && (!esTransferencia || (String(numeroComprobante).trim() !== '' && Boolean(imagenComprobante)));

  const nombreRuta = useMemo(
    () => trip?.nombre_ruta || trip?.ruta || '',
    [trip]
  );

  const handleConfirmar = async () => {
    if (!metodoPago) {
      toast.error('Seleccione la forma de pago: efectivo o transferencia');
      return;
    }
    if (esTransferencia) {
      if (!String(numeroComprobante).trim()) {
        toast.error('Ingrese el número de comprobante de la transferencia');
        return;
      }
      if (!imagenComprobante) {
        toast.error('Suba la foto del comprobante de la transferencia');
        return;
      }
    }
    const valor = parseFloat(monto);
    if (!Number.isFinite(valor) || valor < 0) {
      toast.error('Ingrese el monto que entrega la oficina');
      return;
    }

    setSaving(true);
    try {
      await onConfirm({
        monto: round2(valor),
        metodoPago,
        numeroComprobante: esTransferencia ? String(numeroComprobante).trim() : '',
        imagenComprobante: esTransferencia ? imagenComprobante : '',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 bg-emerald-100 text-emerald-600 rounded-xl flex items-center justify-center">
              <i className="fas fa-money-check-dollar"></i>
            </div>
            <div>
              <h2 className="text-base font-black text-slate-800">Pago del despacho — Viaje #{trip?.id_viajes || trip?.id_viaje}</h2>
              <p className="text-[10px] font-bold text-slate-400">{nombreRuta}</p>
            </div>
          </div>
          <button onClick={onClose} disabled={saving} className="h-8 w-8 rounded-lg hover:bg-slate-200 text-slate-400 transition-colors">
            <i className="fas fa-times"></i>
          </button>
        </div>

        <div className="flex-1 overflow-auto p-6 space-y-4">
          <div className="grid grid-cols-3 gap-3 p-3 bg-emerald-50 rounded-xl border border-emerald-100">
            <div className="text-center">
              <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider">Pasajeros</span>
              <p className="text-lg font-black text-emerald-700">
                {Number(detalle?.despacho_pendiente?.cantidad_boletos ?? detalle?.valores?.sucursal_usuario?.cantidad_boletos ?? detalle?.cantidad_boletos ?? 0)}
              </p>
            </div>
            <div className="text-center">
              <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider">Venta del turno</span>
              <p className="text-lg font-black text-emerald-700">
                ${Number(detalle?.despacho_pendiente?.boletos ?? detalle?.valores?.sucursal_usuario?.boletos ?? detalle?.valores?.boletos ?? 0).toFixed(2)}
              </p>
            </div>
            <div className="text-center">
              <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider">Neto a entregar</span>
              <p className="text-lg font-black text-blue-700">${sugerido.toFixed(2)}</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-3">
            <DatosPagoDespacho
              metodoPago={metodoPago}
              onMetodoPagoChange={setMetodoPago}
              monto={monto}
              onMontoChange={setMonto}
              numeroComprobante={numeroComprobante}
              onNumeroComprobanteChange={setNumeroComprobante}
              imagenComprobante={imagenComprobante}
              onImagenComprobanteChange={(dataUrl) => setImagenComprobante(dataUrl)}
              montoLabel="Dinero a entregar"
              montoHint={`Neto del turno: $${sugerido.toFixed(2)}`}
              disabled={saving}
            />
          </div>

          <p className="text-[10px] text-slate-400">
            <i className="fas fa-circle-info mr-1"></i>
            El comprobante de la transferencia queda adjunto al despacho y se puede revisar en Despachos Oficina.
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-3 border-t border-slate-200 bg-slate-50">
          <button onClick={onClose} disabled={saving}
            className="h-9 px-5 text-[10px] font-black text-slate-500 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-all uppercase tracking-widest">
            Cancelar
          </button>
          <button onClick={handleConfirmar} disabled={saving || !pagoCompleto}
            title={!metodoPago ? 'Seleccione la forma de pago' : (!pagoCompleto ? 'Complete el número y la foto del comprobante' : '')}
            className="h-9 px-6 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 uppercase tracking-widest shadow-sm">
            {saving ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-paper-plane"></i>}
            {saving ? 'Despachando...' : 'Confirmar despacho'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DespachoPagoModal;

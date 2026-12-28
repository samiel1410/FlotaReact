import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import Modal from './Modal';
import AperturaCajaCobrosModal from './AperturaCajaCobrosModal';
import { dialog } from './dialog/dialog';
import { cajaCobrosService } from '../../services/cajaCobros.service';
import { OperacionesService } from '../../services/operaciones.service';
import { MediosPagoEditor, limpiarMedio, validarMediosLocal, fmtMoney } from '../operaciones/MediosPagoEditor';

const uidLocal = () => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

/**
 * Registro de pago de deuda (cuota administrativa, multa, cartera del socio)
 * con uno o varios medios: efectivo, transferencia/depósito con comprobante o
 * cheque (banco, número y fecha de cobro). El pago entra a la Caja de Cobros
 * de la oficina del usuario y puede registrarse en cualquier oficina.
 */
export const PagoDeudaModal = ({ item, titulo = 'Registrar pago', onClose, onSuccess }) => {
  const saldo = parseFloat(item?.saldo_pendiente ?? item?.valor_original ?? item?.monto ?? 0);
  const docId = Number(item?.id_deuda || item?.id_cobros || 0);
  const docTipo = docId > 0
    ? (String(item?.fuente || '').toLowerCase() === 'cobro' || (!item?.id_deuda && item?.id_cobros) ? 'COBRO' : 'DEUDA')
    : null;

  const [medios, setMedios] = useState([]);
  const [observacion, setObservacion] = useState('');
  const [config, setConfig] = useState({});
  const [caja, setCaja] = useState(null);
  const [cargandoCaja, setCargandoCaja] = useState(true);
  const [showApertura, setShowApertura] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [idempotencia] = useState(() => `pago-${uidLocal()}`);

  const cargarCaja = useCallback(async () => {
    setCargandoCaja(true);
    try {
      const res = await cajaCobrosService.validarCaja();
      setCaja(res.success && res.data?.id_caja ? res.data : null);
    } catch {
      setCaja(null);
    } finally {
      setCargandoCaja(false);
    }
  }, []);

  useEffect(() => {
    cargarCaja();
    OperacionesService.getConfiguracion().then((res) => {
      if (res.success) setConfig(res.data || {});
    });
  }, [cargarCaja]);

  const validacion = useMemo(() => validarMediosLocal(medios, config), [medios, config]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!docTipo || !docId) {
      toast.error('Este registro no tiene una deuda o cobro válido para pagar.');
      return;
    }
    if (!validacion.ok) {
      toast.error(validacion.error || 'Revise los medios de pago');
      return;
    }
    if (saldo > 0 && validacion.total > saldo + 0.009) {
      toast.error(`El total (${fmtMoney(validacion.total)}) no puede superar el saldo pendiente (${fmtMoney(saldo)})`);
      return;
    }
    if (!caja?.id_caja) {
      toast.error('Abra una caja de cobros antes de registrar el pago');
      return;
    }
    setGuardando(true);
    try {
      const res = await OperacionesService.registrarPagoObligaciones({
        documentos: [{ tipo: docTipo, id: docId, monto: validacion.total }],
        medios: medios.map(limpiarMedio),
        id_caja: caja.id_caja,
        observacion: observacion.trim(),
        idempotency_key: idempotencia,
      });
      if (!res.success) {
        toast.error(res.message || 'Error al registrar el pago');
        if (/caja/i.test(res.message || '')) cargarCaja();
        return;
      }
      const data = res.data || {};
      await dialog.fire({
        title: 'Pago registrado',
        html: `Recibo <b>N° ${data.numero_recibo || data.id_pago || ''}</b> por <b>${fmtMoney(data.monto_total || validacion.total)}</b>.<br/>
               Medios: ${(data.medios || []).map((m) => `${m.tipo} ${fmtMoney(m.monto)}${m.numero_comprobante ? ` (${m.numero_comprobante})` : ''}`).join(' + ')}`,
        icon: 'success',
        confirmButtonText: 'Aceptar',
        confirmButtonColor: '#059669',
      });
      onSuccess?.();
      onClose?.();
    } catch {
      toast.error('Error al procesar el pago');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <Modal isOpen={true} onClose={onClose} title={titulo} width="max-w-2xl">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1 text-xs">
            {item?.socio_nombre && (
              <p className="text-slate-500">Socio: <b className="text-slate-800">{item.socio_nombre}</b></p>
            )}
            {item?.disco_buses && (
              <p className="text-slate-500">Bus: <b className="text-slate-800">Bus {item.disco_buses}</b></p>
            )}
            {item?.concepto && (
              <p className="text-slate-500">Concepto: <b className="text-slate-800">{item.concepto}</b></p>
            )}
            <p className="text-slate-500">Saldo pendiente: <b className="text-rose-600 font-mono font-black">{fmtMoney(saldo)}</b></p>
          </div>

          <div className={`rounded-xl border p-3 text-xs flex items-center justify-between gap-3 ${
            caja?.id_caja
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}>
            <span className="font-semibold">
              <i className={`fas ${caja?.id_caja ? 'fa-lock-open' : 'fa-triangle-exclamation'} mr-1.5`} />
              {cargandoCaja
                ? 'Verificando caja...'
                : caja?.id_caja
                  ? `Caja de cobros abierta #${caja.id_caja}`
                  : 'No hay caja de cobros aperturada en su oficina'}
            </span>
            {!cargandoCaja && !caja?.id_caja && (
              <button
                type="button"
                onClick={() => setShowApertura(true)}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold whitespace-nowrap"
              >
                Aperturar caja
              </button>
            )}
          </div>

          <MediosPagoEditor
            medios={medios}
            onChange={setMedios}
            config={config}
            disabled={guardando}
            montoInicial={saldo > 0 ? saldo.toFixed(2) : ''}
            titulo="Forma de pago (puede combinar medios)"
            mostrarObservacion
          />
          {saldo > 0 && validacion.ok && validacion.total < saldo - 0.009 && (
            <p className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <i className="fas fa-circle-info mr-1" />Es un abono parcial de {fmtMoney(validacion.total)}; el saldo restante será {fmtMoney(saldo - validacion.total)}.
            </p>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Observación</label>
            <textarea
              rows={2}
              value={observacion}
              onChange={(e) => setObservacion(e.target.value)}
              placeholder="Ej: pago en ventanilla, abono de cuota..."
              className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-slate-700"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={guardando}
              className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando || !validacion.ok || !caja?.id_caja}
              className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-50 transition-all shadow-sm flex items-center gap-1.5"
            >
              {guardando ? <i className="fas fa-spinner fa-spin" /> : <i className="fas fa-check" />}
              <span>{guardando ? 'Procesando...' : `Confirmar pago ${validacion.ok ? fmtMoney(validacion.total) : ''}`}</span>
            </button>
          </div>
        </form>
      </Modal>

      <AperturaCajaCobrosModal
        isOpen={showApertura}
        onClose={() => setShowApertura(false)}
        onSuccess={() => {
          setShowApertura(false);
          cargarCaja();
        }}
      />
    </>
  );
};

export default PagoDeudaModal;

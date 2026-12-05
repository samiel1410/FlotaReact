import { useState } from 'react';
import Modal from '../../../components/common/Modal';
import { promesaPagoService } from '../../../services/promesaPago.service';
import toast from 'react-hot-toast';

const formatCurrency = (v) => `$${parseFloat(v || 0).toFixed(2)}`;

/**
 * Anulación de una promesa de pago. Es un modal React (no SweetAlert) porque
 * lleva un formulario con motivo y una operación asíncrona que debe bloquear
 * los botones mientras se guarda.
 */
export const AnularPromesaModal = ({ promesa, onClose, onSuccess }) => {
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (guardando) return;
    const texto = motivo.trim();
    if (!texto) {
      setError('Debe indicar el motivo de la anulación');
      return;
    }
    setError('');
    setGuardando(true);
    try {
      const res = await promesaPagoService.anular({
        id_promesa_pago: promesa.id_promesa_pago,
        motivo: texto,
      });
      if (!res.success) {
        setError(res.message || 'No se pudo anular la promesa');
        return;
      }
      toast.success(res.message || 'Promesa anulada');
      onSuccess?.();
      onClose?.();
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={() => { if (!guardando) onClose?.(); }}
      title="Anular promesa de pago"
      width="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-800 flex items-start gap-2">
          <i className="fas fa-exclamation-triangle text-rose-600 mt-0.5" />
          <div>
            Se anulará la promesa de <b>{promesa.socio_nombre || 'el socio'}</b> por{' '}
            <b>{formatCurrency(promesa.monto_total)}</b>. La cuota administrativa volverá a estar sujeta a
            retención. Si la promesa ya tiene abonos, esos cobros <b>no se revierten</b>: solo se cancelan las
            cuotas pendientes.
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">Motivo de la anulación *</label>
          <textarea
            value={motivo}
            onChange={(e) => { setMotivo(e.target.value); if (error) setError(''); }}
            rows={3}
            maxLength={255}
            autoFocus
            placeholder="Ej. El socio canceló directamente en ventanilla"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-700 focus:ring-2 focus:ring-rose-500 focus:outline-none"
          />
          <div className="flex items-center justify-between mt-1">
            <span className="text-[10px] font-semibold text-rose-600">{error}</span>
            <span className="text-[10px] text-slate-400">{motivo.length}/255</span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {guardando ? <i className="fas fa-circle-notch fa-spin" /> : <i className="fas fa-ban" />}
            {guardando ? 'Anulando...' : 'Anular promesa'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default AnularPromesaModal;

import { useRef } from 'react';
import toast from 'react-hot-toast';

const MAX_MB = 8;

const inputCls = 'w-full h-9 px-3 text-xs font-semibold border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none bg-white transition-all';
const labelCls = 'block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1';

/**
 * Datos de pago del despacho: forma de pago, monto y, si es transferencia,
 * número y foto del comprobante. Lo usan los dos flujos de despacho
 * (modal de Lista de Viajes y panel de Despacho Viajes).
 */
export const DatosPagoDespacho = ({
  metodoPago,
  onMetodoPagoChange,
  monto,
  onMontoChange,
  numeroComprobante,
  onNumeroComprobanteChange,
  imagenComprobante,
  onImagenComprobanteChange,
  montoLabel = 'Monto a entregar',
  montoHint = null,
  montoError = null,
  disabled = false,
}) => {
  const fileRef = useRef(null);

  const handleArchivo = (e) => {
    const archivo = e.target.files?.[0];
    if (!archivo) {
      onImagenComprobanteChange('', '');
      return;
    }
    if (!/^image\//.test(archivo.type)) {
      toast.error('El comprobante debe ser una imagen (JPG, PNG, etc.)');
      e.target.value = '';
      return;
    }
    if (archivo.size > MAX_MB * 1024 * 1024) {
      toast.error(`La imagen no puede superar los ${MAX_MB} MB`);
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      onImagenComprobanteChange(String(reader.result || ''), archivo.name);
    };
    reader.readAsDataURL(archivo);
  };

  const quitarArchivo = () => {
    onImagenComprobanteChange('', '');
    if (fileRef.current) fileRef.current.value = '';
  };

  const esTransferencia = metodoPago === 'TRANSFERENCIA';

  return (
    <div className="space-y-3">
      <div>
        <label className={labelCls}>Forma de pago *</label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onMetodoPagoChange('EFECTIVO')}
            className={`h-10 rounded-lg border-2 text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2 disabled:opacity-50 ${
              metodoPago === 'EFECTIVO'
                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 shadow-sm'
                : 'border-slate-200 bg-white text-slate-500 hover:border-emerald-300 hover:text-emerald-600'
            }`}
          >
            <i className="fas fa-money-bill-wave"></i>
            Efectivo
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onMetodoPagoChange('TRANSFERENCIA')}
            className={`h-10 rounded-lg border-2 text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2 disabled:opacity-50 ${
              esTransferencia
                ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-sm'
                : 'border-slate-200 bg-white text-slate-500 hover:border-blue-300 hover:text-blue-600'
            }`}
          >
            <i className="fas fa-building-columns"></i>
            Transferencia
          </button>
        </div>
      </div>

      <div className={`grid grid-cols-1 gap-3 ${esTransferencia ? 'md:grid-cols-2' : ''}`}>
        <div>
          <label className={labelCls}>{esTransferencia ? 'Monto transferido' : montoLabel}</label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-black pointer-events-none">$</span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={monto}
              disabled={disabled}
              onChange={(e) => onMontoChange(e.target.value)}
              className={`${inputCls} pl-6 ${montoError ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20' : ''}`}
              placeholder="0.00"
            />
          </div>
          {montoError ? (
            <p className="mt-1 text-[10px] font-bold text-rose-600">
              <i className="fas fa-ban mr-1" />{montoError}
            </p>
          ) : montoHint ? (
            <p className="mt-1 text-[9px] font-semibold text-slate-400">{montoHint}</p>
          ) : null}
        </div>

        {esTransferencia && (
          <div>
            <label className={labelCls}>N° de comprobante *</label>
            <input
              type="text"
              value={numeroComprobante}
              disabled={disabled}
              onChange={(e) => onNumeroComprobanteChange(e.target.value)}
              className={inputCls}
              placeholder="Ej: 0012345"
              maxLength={100}
            />
          </div>
        )}
      </div>

      {esTransferencia && (
        <div>
          <label className={labelCls}>Foto del comprobante *</label>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            disabled={disabled}
            onChange={handleArchivo}
            className="hidden"
          />
          {imagenComprobante ? (
            <div className="flex items-center gap-3 p-2 border border-blue-200 bg-blue-50 rounded-lg">
              <img
                src={imagenComprobante}
                alt="Comprobante de transferencia"
                className="h-14 w-14 object-cover rounded border border-blue-200 bg-white"
              />
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-bold text-blue-800 truncate">Comprobante cargado</p>
                <p className="text-[9px] text-blue-600">Listo para adjuntar al despacho</p>
              </div>
              <button
                type="button"
                disabled={disabled}
                onClick={quitarArchivo}
                className="h-8 px-3 text-[9px] font-black uppercase tracking-widest text-rose-600 bg-white border border-rose-200 rounded-lg hover:bg-rose-50 transition-all"
              >
                <i className="fas fa-trash-alt mr-1"></i>Quitar
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={() => fileRef.current?.click()}
              className="w-full h-16 border-2 border-dashed border-slate-300 rounded-lg text-slate-500 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/50 transition-all flex flex-col items-center justify-center gap-1"
            >
              <i className="fas fa-camera text-base"></i>
              <span className="text-[9px] font-black uppercase tracking-widest">Subir foto del comprobante</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default DatosPagoDespacho;

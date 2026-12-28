import { useState, useEffect, useRef } from 'react';
import { usePdfBlobUrl } from '../../../../hooks/usePdfBlobUrl';

export const PdfPreviewModal = ({ url: sourceUrl, title, onClose }) => {
  const [loadedUrl, setLoadedUrl] = useState(null);
  const iframeRef = useRef(null);
  const { url, loading, error, retry } = usePdfBlobUrl(sourceUrl);
  const displayUrl = url || (sourceUrl || '');
  const isBusy = loading || (!!url && loadedUrl !== url);

  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="absolute inset-0 bg-slate-900/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-full max-w-4xl bg-white rounded-xl shadow-2xl flex flex-col overflow-hidden" style={{ height: '90vh' }}>
        <div className="bg-slate-800 px-5 py-3 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-red-500/20 text-red-400 flex items-center justify-center">
              <i className="fas fa-file-pdf text-sm" />
            </span>
            <h3 className="text-white font-bold text-sm">{title || 'Vista previa del documento'}</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.open(displayUrl, '_blank')}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors"
              title="Abrir en nueva pestaña"
            >
              <i className="fas fa-external-link-alt" />
              <span>Nueva pestaña</span>
            </button>
            <button
              onClick={() => {
                if (iframeRef.current) {
                  iframeRef.current.contentWindow?.print();
                } else {
                  window.open(displayUrl, '_blank');
                }
              }}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors"
              title="Imprimir"
            >
              <i className="fas fa-print" />
              <span>Imprimir</span>
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg transition-colors"
            >
              <i className="fas fa-times" />
            </button>
          </div>
        </div>
        <div className="flex-1 relative bg-slate-100">
          {isBusy && !error && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center text-slate-400">
                <i className="fas fa-spinner fa-spin text-3xl mb-3 block text-blue-500" />
                <p className="text-sm font-medium">Cargando documento...</p>
              </div>
            </div>
          )}
          {error && !loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="w-11 h-11 rounded-full bg-red-50 text-red-500 flex items-center justify-center">
                <i className="fas fa-file-pdf text-lg" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">No se pudo cargar el documento</p>
                <p className="text-xs text-slate-500 mt-1">{error}</p>
              </div>
              <button
                onClick={retry}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-lg border border-slate-300 transition-colors"
              >
                Reintentar
              </button>
            </div>
          )}
          {url && !error && (
            <iframe
              ref={iframeRef}
              src={url}
              title={title || 'PDF'}
              className="w-full h-full border-0"
              style={{ display: loadedUrl === url ? 'block' : 'none' }}
              onLoad={() => setLoadedUrl(url)}
            />
          )}
        </div>
      </div>
    </div>
  );
};

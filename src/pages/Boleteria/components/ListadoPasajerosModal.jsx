import { buildPdfUrl } from '../../../utils/pdfUrlUtils';
import { useAuth } from '../../../context/AuthContext';
import { usePdfBlobUrl } from '../../../hooks/usePdfBlobUrl';

const BASE_URL = window.location.origin;

export const ListadoPasajerosModal = ({ isOpen, onClose, viajeId }) => {
  const { user } = useAuth();
  const nombreUsuario = user?.nombre_usuario || user?.nombre || user?.username || '';
  const idUsuario = user?.id_usuario ? `&id_usuario=${user.id_usuario}` : '';
  const sourceUrl = isOpen
    ? BASE_URL + buildPdfUrl(`/php/imprimirPasajeros.php?inline=1&id_viaje=${viajeId}&usuario=${encodeURIComponent(nombreUsuario)}${idUsuario}`)
    : null;
  const { url, loading, error, retry } = usePdfBlobUrl(sourceUrl);

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 1050,
        background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center'
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'white', borderRadius: 8, width: 700, height: 600,
          display: 'flex', flexDirection: 'column',
          boxShadow: '0 8px 30px rgba(0,0,0,0.3)'
        }}
      >
        <div style={{
          padding: '14px 18px', borderBottom: '1px solid #e0e0e0',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          background: '#0a365d', color: 'white', borderRadius: '8px 8px 0 0'
        }}>
          <div style={{ fontWeight: 'bold', fontSize: 15 }}>
            <i className="fas fa-list" style={{ marginRight: 8 }}></i>
            LISTADO PASAJEROS — Viaje #{viajeId}
          </div>
          <button
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: 'white', fontSize: 20, cursor: 'pointer', padding: '0 4px' }}
          >
            &times;
          </button>
        </div>
        {loading && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', fontSize: 13 }}>
            <i className="fas fa-spinner fa-spin" style={{ marginRight: 8 }}></i>
            Generando listado...
          </div>
        )}
        {error && !loading && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24, textAlign: 'center' }}>
            <i className="fas fa-file-pdf" style={{ fontSize: 24, color: '#ef4444' }}></i>
            <div>
              <div style={{ fontWeight: 700, color: '#1e293b', fontSize: 14 }}>No se pudo cargar el documento</div>
              <div style={{ color: '#64748b', fontSize: 12, marginTop: 4 }}>{error}</div>
            </div>
            <button
              type="button"
              onClick={retry}
              style={{ padding: '6px 12px', border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff', color: '#334155', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
            >
              Reintentar
            </button>
          </div>
        )}
        {url && !error && (
          <iframe
            src={url}
            title="Listado Pasajeros"
            style={{ flex: 1, border: 'none', width: '100%' }}
          />
        )}
      </div>
    </div>
  );
};
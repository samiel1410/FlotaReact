import React, { useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import ReporteModal from './components/ReporteModal';
import { ReporteFacturacionGeneralModal } from '../Facturas/components/ReporteFacturacionGeneralModal';
import { useAuth } from '../../hooks/useAuth';
import { REPORTE_CENTRO_POR_ID, REPORTES_CATALOGO } from '../../config/reportesCatalogo';

const PRESENTACION_REPORTES = {
  facturas_boleto: { color: 'text-indigo-600', bg: 'bg-indigo-100' },
  boletos_oficina: { color: 'text-emerald-600', bg: 'bg-emerald-100' },
  guias_asociados: { color: 'text-emerald-600', bg: 'bg-emerald-100' },
  guias: { color: 'text-red-600', bg: 'bg-red-100' },
  facturas: { color: 'text-red-600', bg: 'bg-red-100' },
  comprobantes: { color: 'text-red-600', bg: 'bg-red-100' },
  guias_despacho: { color: 'text-red-600', bg: 'bg-red-100' },
  guias_entregadas: { color: 'text-red-600', bg: 'bg-red-100' },
  guias_por_forma_pago: { color: 'text-red-600', bg: 'bg-red-100' },
  egresos_ingresos: { color: 'text-red-600', bg: 'bg-red-100' },
  cierre_viajes: { color: 'text-red-600', bg: 'bg-red-100' },
};

const REPORTES_CONFIG = Object.fromEntries(
  ['excel', 'pdf'].map((formato) => [
    formato,
    REPORTES_CATALOGO
      .filter((reporte) => reporte.grupo === 'centro' && reporte.formatos.includes(formato))
      .map((reporte) => ({
        id: reporte.id,
        title: reporte.label,
        icon: reporte.icon,
        ...PRESENTACION_REPORTES[reporte.id],
        tipo: reporte.tipo,
        type: formato,
        permission: reporte.permission,
      })),
  ])
);

export const ReportesPage = () => {
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('excel');
  const [modalReporte, setModalReporte] = useState(null);
  const [modalFacturasBoleto, setModalFacturasBoleto] = useState(false);
  const requestedReportId = searchParams.get('reporte');
  const requestedReport = REPORTE_CENTRO_POR_ID[requestedReportId];
  const requestedReportAllowed = requestedReport && hasPermission(requestedReport.permission);
  const reportesCentroPermitidos = useMemo(
    () => REPORTES_CATALOGO.filter(
      (reporte) => reporte.grupo === 'centro' && hasPermission(reporte.permission)
    ),
    [hasPermission]
  );
  const cerrarReporte = () => {
    setModalReporte(null);
    if (searchParams.has('reporte')) setSearchParams({}, { replace: true });
  };

  const cerrarFacturasBoleto = () => {
    setModalFacturasBoleto(false);
    if (searchParams.has('reporte')) setSearchParams({}, { replace: true });
  };

  if (reportesCentroPermitidos.length === 0) {
    return <Navigate to="/inicio" replace />;
  }

  if (requestedReportId && !requestedReportAllowed) {
    return <Navigate to="/inicio" replace />;
  }

  const activeTabVisible = requestedReport
    ? (requestedReport.formatos.includes('excel') ? 'excel' : 'pdf')
    : activeTab;
  const reporteSolicitado = requestedReport?.id === 'facturas_boleto'
    ? null
    : requestedReport && REPORTES_CONFIG[requestedReport.formatos[0]]
      .find((item) => item.id === requestedReport.id);
  const modalReporteVisible = modalReporte || reporteSolicitado;
  const modalFacturasBoletoVisible = modalFacturasBoleto || requestedReport?.id === 'facturas_boleto';
  const reportesVisibles = REPORTES_CONFIG[activeTabVisible].filter(
    (reporte) => hasPermission(reporte.permission)
  );

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto min-h-screen space-y-6">
      
      {/* Cabecera del Módulo */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 bg-indigo-100 text-indigo-600 rounded-xl flex items-center justify-center text-xl shadow-sm">
              <i className="fas fa-chart-pie"></i>
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-800 tracking-tight">Centro de Reportes</h1>
              <p className="text-sm font-medium text-slate-500 mt-0.5">
                Generación y exportación de información del sistema
              </p>
            </div>
          </div>

          <div>
            {hasPermission('reportes.facturas_boleto') && (
              <button
                onClick={() => setModalFacturasBoleto(true)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-sm"
                title="Reporte general agrupado por socios en PDF y Excel"
              >
                <i className="fas fa-file-invoice-dollar text-sm"></i>
                Facturas Boleto
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Contenedor Principal */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        
        {/* Navegación de Pestañas */}
        <div className="border-b border-slate-200 bg-slate-50/50 px-6 pt-4">
          <nav className="flex space-x-8" aria-label="Tabs">
            <button
              onClick={() => setActiveTab('excel')}
              className={`py-4 px-1 inline-flex items-center gap-2 border-b-2 font-bold text-sm transition-colors ${
                activeTabVisible === 'excel'
                  ? 'border-emerald-500 text-emerald-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
              }`}
            >
              <i className="fas fa-file-excel text-lg"></i>
              Reportes en Excel
            </button>
            <button
              onClick={() => setActiveTab('pdf')}
              className={`py-4 px-1 inline-flex items-center gap-2 border-b-2 font-bold text-sm transition-colors ${
                activeTabVisible === 'pdf'
                  ? 'border-red-500 text-red-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
              }`}
            >
              <i className="fas fa-file-pdf text-lg"></i>
              Documentos PDF
            </button>
          </nav>
        </div>

        {/* Área de Tarjetas de Reportes */}
        <div className="p-6 bg-slate-50/30">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {reportesVisibles.map((reporte) => (
              <button
                key={reporte.id}
                onClick={() => {
                  if (reporte.id === 'facturas_boleto') {
                    setModalFacturasBoleto(true);
                  } else {
                    setModalReporte(reporte);
                  }
                }}
                className="group relative flex flex-col items-center justify-center p-6 bg-white border border-slate-200 rounded-xl hover:border-indigo-300 hover:shadow-md transition-all duration-200 ease-in-out text-center"
              >
                <div className={`w-14 h-14 ${reporte.bg} ${reporte.color} rounded-full flex items-center justify-center text-2xl mb-4 group-hover:scale-110 transition-transform duration-200`}>
                  <i className={reporte.icon}></i>
                </div>
                <h3 className="text-sm font-bold text-slate-700 group-hover:text-indigo-600 transition-colors">
                  {reporte.title}
                </h3>
                <span className="text-xs font-semibold mt-1 px-2 py-0.5 rounded-full text-red-600 bg-red-50">
                  <i className="fas fa-sliders-h mr-1"></i>
                  Filtros
                </span>
                <div className="absolute inset-0 bg-indigo-50/0 group-hover:bg-indigo-50/50 rounded-xl pointer-events-none transition-colors duration-200"></div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Modal Genérico */}
      {modalReporteVisible && (
        <ReporteModal reporte={modalReporteVisible} onClose={cerrarReporte} />
      )}

      {/* Modal Facturas Boleto (Agrupado por Socios / Secuencias en PDF y Excel) */}
      <ReporteFacturacionGeneralModal
        isOpen={modalFacturasBoletoVisible}
        onClose={cerrarFacturasBoleto}
      />
    </div>
  );
};
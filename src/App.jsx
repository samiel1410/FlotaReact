import { lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppMain } from './components/layout/AppMain';
import { PageSkeleton } from './components/common/skeletons/PageSkeletons';
import { useAuth } from './hooks/useAuth';
import { useIdle } from './hooks/useIdle';
import { useSocket } from './hooks/useSocket';
import { DynamicPage } from './pages/Common/DynamicPage';
import { ToastContainer } from './components/common/Toast';
import { NovedadesSistemaModal } from './components/NovedadesSistemaModal';
import './App.css';

// Lazy loading de páginas para mejorar rendimiento
const LoginPage = lazy(() => import('./pages/Login/LoginPage').then(m => ({ default: m.LoginPage })));
const InicioPage = lazy(() => import('./pages/Inicio/InicioPage').then(m => ({ default: m.InicioPage })));
const GuiasPage = lazy(() => import('./pages/Guias/GuiasPage').then(m => ({ default: m.GuiasPage })));
const NuevaGuiaPage = lazy(() => import('./pages/Guias/NuevaGuiaPage').then(m => ({ default: m.NuevaGuiaPage })));

const GuiasNotaVentaPage = lazy(() => import('./pages/Guias/GuiasNotaVentaPage').then(m => ({ default: m.GuiasNotaVentaPage })));
const NuevaGuiaNotaVentaPage = lazy(() => import('./pages/Guias/NuevaGuiaNotaVentaPage').then(m => ({ default: m.NuevaGuiaNotaVentaPage })));
const BoleteriaPage = lazy(() => import('./pages/Boleteria/BoleteriaPage').then(m => ({ default: m.BoleteriaPage })));
const NuevoBoletoPage = lazy(() => import('./pages/Boleteria/NuevoBoletoPage').then(m => ({ default: m.NuevoBoletoPage })));
const ReagendamientosPage = lazy(() => import('./pages/Boleteria/ReagendamientosPage').then(m => ({ default: m.ReagendamientosPage })));
const RecaudadoPage = lazy(() => import('./pages/Recaudado/RecaudadoPage').then(m => ({ default: m.RecaudadoPage })));
const AsientosPage = lazy(() => import('./pages/Asientos/AsientosPage').then(m => ({ default: m.AsientosPage })));
const MonitoreoPage = lazy(() => import('./pages/Monitoreo/MonitoreoPage').then(m => ({ default: m.MonitoreoPage })));
const BusesPage = lazy(() => import('./pages/Buses/BusesPage').then(m => ({ default: m.BusesPage })));
const VehiculosPage = lazy(() => import('./pages/Vehiculos/VehiculosPage').then(m => ({ default: m.VehiculosPage })));
const EstadisticasPage = lazy(() => import('./pages/Estadisticas/EstadisticasPage').then(m => ({ default: m.EstadisticasPage })));
const ConfigRutasPage = lazy(() => import('./pages/ConfigRutas/ConfigRutasPage').then(m => ({ default: m.ConfigRutasPage })));
const ImpresorasPage = lazy(() => import('./pages/Impresoras/ImpresorasPage').then(m => ({ default: m.ImpresorasPage })));
const DespachoGuiasPage = lazy(() => import('./pages/DespachoGuias/DespachoGuiasPage').then(m => ({ default: m.DespachoGuiasPage })));
const DespachoGuiasNotaVentaPage = lazy(() => import('./pages/DespachoGuiasNotaVenta/DespachoGuiasNotaVentaPage').then(m => ({ default: m.DespachoGuiasNotaVentaPage })));
const DespachoPage = lazy(() => import('./pages/Despacho/DespachoPage').then(m => ({ default: m.DespachoPage })));
const SeguimientoPage = lazy(() => import('./pages/Seguimiento/SeguimientoPage').then(m => ({ default: m.SeguimientoPage })));
const CobrosPage = lazy(() => import('./pages/Cobros/CobrosPage').then(m => ({ default: m.CobrosPage })));
const PromesasPagoPage = lazy(() => import('./pages/PromesasPago/PromesasPagoPage').then(m => ({ default: m.PromesasPagoPage })));
const FacturacionPage = lazy(() => import('./pages/Facturacion/FacturacionPage').then(m => ({ default: m.FacturacionPage })));
const CajasComprobantesPage = lazy(() => import('./pages/CajasComprobantes/CajasComprobantesPage').then(m => ({ default: m.CajasComprobantesPage })));
const AnulacionesPage = lazy(() => import('./pages/Anulaciones/AnulacionesPage').then(m => ({ default: m.AnulacionesPage })));
const VerificacionesPage = lazy(() => import('./pages/Verificaciones/VerificacionesPage').then(m => ({ default: m.VerificacionesPage })));
const AnulacionBoleteriaPage = lazy(() => import('./pages/AnulacionBoleteria/AnulacionBoleteriaPage').then(m => ({ default: m.AnulacionBoleteriaPage })));
const BuserosPageCustom = lazy(() => import('./pages/Buseros/BuserosPage').then(m => ({ default: m.BuserosPage })));
const BuscarGuiaOficinaPage = lazy(() => import('./pages/Guias/BuscarGuiaOficinaPage').then(m => ({ default: m.BuscarGuiaOficinaPage })));
const ReportesPage = lazy(() => import('./pages/Reportes/ReportesPage').then(m => ({ default: m.ReportesPage })));
const AuditoriaPage = lazy(() => import('./pages/Auditoria/AuditoriaPage').then(m => ({ default: m.AuditoriaPage })));
const ConfiguracionPage = lazy(() => import('./pages/Configuracion/ConfiguracionPage').then(m => ({ default: m.ConfiguracionPage })));
const ConfiguracionRetencionesPage = lazy(() => import('./pages/ConfiguracionRetenciones/ConfiguracionRetencionesPage').then(m => ({ default: m.ConfiguracionRetencionesPage })));
const CreacionViajesPage = lazy(() => import('./pages/Viajes/CreacionViajesPage').then(m => ({ default: m.CreacionViajesPage })));
const DespachoViajesPage = lazy(() => import('./pages/Viajes/DespachoViajesPage').then(m => ({ default: m.DespachoViajesPage })));
const DespachosOficinaPage = lazy(() => import('./pages/Viajes/DespachosOficinaPage').then(m => ({ default: m.DespachosOficinaPage })));
const ListaViajes = lazy(() => import('./pages/Viajes/ListaViajes').then(m => ({ default: m.ListaViajes })));
const PlanificacionViajesPage = lazy(() => import('./pages/Viajes/PlanificacionViajesPage').then(m => ({ default: m.PlanificacionViajesPage })));
const CobrosRealizadosPage = lazy(() => import('./pages/Guias/CobrosRealizadosPage').then(m => ({ default: m.CobrosRealizadosPage })));
const EditarGuiaPage = lazy(() => import('./pages/Guias/EditarGuiaPage').then(m => ({ default: m.EditarGuiaPage })));
const EditarNotaVentaPage = lazy(() => import('./pages/Guias/EditarNotaVentaPage').then(m => ({ default: m.EditarNotaVentaPage })));
const EntregasPage = lazy(() => import('./pages/Entregas/EntregasPage').then(m => ({ default: m.EntregasPage })));
const CajaNotaVentaPage = lazy(() => import('./pages/Guias/CajaNotaVentaPage').then(m => ({ default: m.CajaNotaVentaPage })));

const RolesPage = lazy(() => import('./pages/Roles/RolesPage').then(m => ({ default: m.RolesPage })));
const ProfilePage = lazy(() => import('./pages/Profile/ProfilePage').then(m => ({ default: m.ProfilePage })));
const PermisosRolPage = lazy(() => import('./pages/Roles/PermisosRolPage').then(m => ({ default: m.PermisosRolPage })));
const CarteraSocioPage = lazy(() => import('./pages/CarteraSocio/CarteraSocioPage').then(m => ({ default: m.CarteraSocioPage })));
const MultasPage = lazy(() => import('./pages/Multas/MultasPage').then(m => ({ default: m.MultasPage })));
const CreditosAdminPage = lazy(() => import('./pages/CreditosAdmin/CreditosAdminPage').then(m => ({ default: m.CreditosAdminPage })));
const BonosPage = lazy(() => import('./pages/Bonos/BonosPage').then(m => ({ default: m.BonosPage })));
const CuotaAdminPage = lazy(() => import('./pages/CuotaAdmin/CuotaAdminPage').then(m => ({ default: m.CuotaAdminPage })));
const RankingVentasPage = lazy(() => import('./pages/RankingVentas/RankingVentasPage').then(m => ({ default: m.RankingVentasPage })));
const CierreCobrosPage = lazy(() => import('./pages/CierreCobros/CierreCobrosPage').then(m => ({ default: m.CierreCobrosPage })));
const FacturasPage = lazy(() => import('./pages/Facturas/FacturasPage').then(m => ({ default: m.FacturasPage })));
const CierreViajesPage = lazy(() => import('./pages/ReportesBoleteria/CierreViajesPage').then(m => ({ default: m.CierreViajesPage })));
const NotificacionesPage = lazy(() => import('./pages/Notificaciones/NotificacionesPage').then(m => ({ default: m.NotificacionesPage })));
const ConfiguracionOperativaPage = lazy(() => import('./pages/ConfiguracionOperativa/ConfiguracionOperativaPage').then(m => ({ default: m.ConfiguracionOperativaPage })));
const ConveniosPagoPage = lazy(() => import('./pages/ConveniosPago/ConveniosPagoPage').then(m => ({ default: m.ConveniosPagoPage })));
const CarteraChequesPage = lazy(() => import('./pages/CarteraCheques/CarteraChequesPage').then(m => ({ default: m.CarteraChequesPage })));
const RedespachoPage = lazy(() => import('./pages/Redespacho/RedespachoPage').then(m => ({ default: m.RedespachoPage })));
const TableroTurnosPage = lazy(() => import('./pages/TableroTurnos/TableroTurnosPage').then(m => ({ default: m.TableroTurnosPage })));
const ReporteViajesDespachadosPage = lazy(() => import('./pages/ReporteViajesDespachados/ReporteViajesDespachadosPage').then(m => ({ default: m.ReporteViajesDespachadosPage })));
const SaldosFavorPage = lazy(() => import('./pages/SaldosFavor/SaldosFavorPage').then(m => ({ default: m.SaldosFavorPage })));
const ResumenCajaPage = lazy(() => import('./pages/ResumenCaja/ResumenCajaPage').then(m => ({ default: m.ResumenCajaPage })));
const DestinoPage = lazy(() => import('./pages/Destino/DestinoPage'));

// Componente Wrapper para rutas protegidas
const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();
  useIdle(); // Monitor de inactividad para todas las rutas protegidas (incluye pantallas completas)
  
  if (loading) {
    return <div className="loading-screen">Cargando...</div>;
  }
  
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return children;
};

// Layout Principal protegido que inicializará Hooks globales
const ProtectedLayout = () => {
  useSocket(); // Conexión a Socket.IO
  
  return (
    <>
      <AppMain />
      <NovedadesSistemaModal />
    </>
  );
};

// Página de suplantación (Login As)
const LoginAsPage = lazy(() => import('./pages/Login/LoginAsPage').then(m => ({ default: m.LoginAsPage })));

// Loading fallback para Suspense: esqueleto del layout, no spinner genérico
const LoadingFallback = () => (
  <div className="min-h-screen bg-slate-50">
    <PageSkeleton cards={4} rows={10} />
  </div>
);

function App() {
  return (
    <HashRouter>
      <ToastContainer />
      <Suspense fallback={<LoadingFallback />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/login-as" element={<LoginAsPage />} />
        
        {/* Rutas protegidas */}
        <Route 
          path="/" 
          element={
            <ProtectedRoute>
              <ProtectedLayout />
            </ProtectedRoute>
          } 
        >
          {/* Default redirect to /inicio */}
          <Route index element={<Navigate to="/inicio" replace />} />
          <Route path="inicio" element={<InicioPage />} />
          
          {/* Módulos Principales (Componentes Específicos) */}
          <Route path="guias" element={<GuiasPage />} />
          <Route path="notas-venta" element={<GuiasNotaVentaPage />} />
<Route path="guias/buscar-oficina" element={<BuscarGuiaOficinaPage />} />
          <Route path="boleteria" element={<BoleteriaPage />} />
          <Route path="boleteria/reagendados" element={<ReagendamientosPage />} />
          <Route path="facturas" element={<FacturasPage />} />
          <Route path="recaudado" element={<RecaudadoPage />} />
          <Route path="asientos" element={<AsientosPage />} />
          <Route path="caja" element={<DynamicPage key="caja" configKey="caja" />} />
          <Route path="monitoreo" element={<MonitoreoPage />} />
          <Route path="alimentos" element={<DynamicPage key="alimentos" configKey="alimentos" />} />
          <Route path="creacion-viajes" element={<CreacionViajesPage />} />
          <Route path="despacho-viajes" element={<DespachoViajesPage />} />
          <Route path="despachos-oficina" element={<DespachosOficinaPage />} />
          <Route path="viajes" element={<ListaViajes />} />
          <Route path="planificacion-viajes" element={<PlanificacionViajesPage />} />
          <Route path="cierre-viajes" element={<CierreViajesPage />} />

          {/* Administración (Páginas Dinámicas vía pagesConfig) — key fuerza remount al navegar */}
          <Route path="buses" element={<BusesPage />} />
          <Route path="vehiculos" element={<VehiculosPage />} />
          <Route path="agencias" element={<DynamicPage key="sucursales" configKey="sucursales" />} />
          <Route path="perfil" element={<ProfilePage />} />
          <Route path="roles" element={<RolesPage />} />
          <Route path="roles/permisos/:id" element={<PermisosRolPage />} />
          <Route path="usuarios" element={<DynamicPage key="usuarios" configKey="usuarios" />} />
          <Route path="ciudades" element={<DynamicPage key="ciudades" configKey="ciudades" />} />
          <Route path="convenios" element={<DynamicPage key="convenios" configKey="convenios" />} />
          <Route path="auditoria-rutas" element={<DynamicPage key="auditoria-rutas" configKey="auditoria-rutas" />} />
          <Route path="tipo-envios" element={<DynamicPage key="tipo-envios" configKey="tipo-envios" />} />
          <Route path="forma-pago" element={<DynamicPage key="forma-pago" configKey="forma-pago" />} />
          <Route path="socios" element={<DynamicPage key="socios" configKey="socios" />} />
          <Route path="rutas" element={<DynamicPage key="rutas" configKey="rutas" />} />
          <Route path="bancos" element={<DynamicPage key="bancos" configKey="bancos" />} />
          <Route path="destino" element={<DestinoPage />} />
          <Route path="destinos" element={<DestinoPage />} />
          <Route path="provincia" element={<DynamicPage key="provincias" configKey="provincias" />} />
          <Route path="lugares" element={<DynamicPage key="lugares" configKey="lugares" />} />
          <Route path="inventario" element={<DynamicPage key="inventario" configKey="inventario" />} />
          <Route path="sub-rutas" element={<DynamicPage key="sub-rutas" configKey="sub-rutas" />} />
          <Route path="clientes" element={<DynamicPage key="clientes" configKey="clientes" />} />
          <Route path="buseros" element={<BuserosPageCustom />} />
          
          {/* Operaciones & Reportes (Dinámicas o Específicas) — key fuerza remount al navegar */}
          <Route path="estadisticas" element={<EstadisticasPage />} />
          <Route path="ranking-ventas" element={<Navigate to="/ranking-ventas/boleteria" replace />} />
          <Route path="ranking-ventas/:seccion" element={<RankingVentasPage />} />
          <Route path="reportes" element={<ReportesPage />} />
          <Route path="auditoria" element={<AuditoriaPage />} />
          <Route path="configuracion" element={<ConfiguracionPage />} />
          <Route path="configuracion-operativa" element={<ConfiguracionOperativaPage />} />
          <Route path="convenios-pago" element={<ConveniosPagoPage />} />
          <Route path="cartera-cheques" element={<CarteraChequesPage />} />
          <Route path="saldos-favor" element={<SaldosFavorPage />} />
          <Route path="resumen-caja-medios" element={<ResumenCajaPage />} />
          <Route path="redespacho" element={<RedespachoPage />} />
          <Route path="tablero-turnos" element={<TableroTurnosPage />} />
          <Route path="reportes-viajes-despachados" element={<ReporteViajesDespachadosPage />} />
          <Route path="aprobaciones" element={<DynamicPage key="aprobaciones" configKey="aprobaciones" />} />
          <Route path="notificaciones" element={<NotificacionesPage />} />

          <Route path="cobros" element={<CobrosPage />} />
          <Route path="promesas-pago" element={<PromesasPagoPage />} />
          <Route path="cartera-socio" element={<CarteraSocioPage />} />
          <Route path="multas" element={<MultasPage />} />
          <Route path="creditos-admin" element={<CreditosAdminPage />} />
          <Route path="bonos" element={<BonosPage />} />
          <Route path="cuota-admin" element={<CuotaAdminPage />} />
          <Route path="cierre-cobros" element={<CierreCobrosPage />} />
          <Route path="anulaciones" element={<AnulacionesPage />} />
          <Route path="guias-companias" element={<DynamicPage key="guias-companias" configKey="guias-companias" />} />
          <Route path="entregas" element={<EntregasPage />} />
          <Route path="tipo-cobros" element={<DynamicPage key="tipo-cobros" configKey="tipo-cobros" />} />
          <Route path="configuracion-retenciones" element={<ConfiguracionRetencionesPage />} />
          <Route path="pasajeros" element={<DynamicPage key="pasajeros" configKey="pasajeros" />} />
          <Route path="reservaciones" element={<DynamicPage key="reservaciones" configKey="reservaciones" />} />
          <Route path="cajas-comprobantes" element={<CajasComprobantesPage />} />
          <Route path="comprobantes" element={<DynamicPage key="comprobantes" configKey="comprobantes" />} />
          

          {/* Rutas con Componentes Específicos — key fuerza remount al navegar */}
          <Route path="config-rutas" element={<ConfigRutasPage />} />
          <Route path="impresoras" element={<ImpresorasPage />} />
          <Route path="despacho-guias" element={<DespachoGuiasPage />} />
          <Route path="despachos-notas-venta" element={<DespachoGuiasNotaVentaPage />} />
          <Route path="despacho" element={<DespachoPage />} />
          <Route path="seguimiento" element={<SeguimientoPage />} />
          <Route path="seguimiento-notas-venta" element={<SeguimientoPage isNotaVenta={true} />} />
          <Route path="entregas-notas-venta" element={<EntregasPage isNotaVenta={true} />} />
          <Route path="cajas-notas-venta" element={<CajaNotaVentaPage />} />
          <Route path="caja-cobros" element={<DynamicPage key="caja-cobros" configKey="caja-cobros" />} />
          <Route path="facturacion" element={<FacturacionPage />} />
          <Route path="caja-boleteria" element={<DynamicPage key="caja-boleteria" configKey="caja-boleteria" />} />
          <Route path="despacho-viaje" element={<DynamicPage key="despacho-viaje" configKey="despacho-viaje" />} />
          <Route path="reportes-boleteria" element={<DynamicPage key="reportes-boleteria" configKey="reportes-boleteria" />} />
          <Route path="verificaciones" element={<VerificacionesPage />} />
          <Route path="anulaciones-boleteria" element={<AnulacionBoleteriaPage />} />
          <Route path="anulacion-boleteria" element={<AnulacionBoleteriaPage />} />

          {/* Fallback 404 */}
          <Route path="*" element={<div style={{padding: '20px'}}><h2>Página no encontrada</h2></div>} />
        </Route>

        {/* Pantallas completas sin Layout Principal */}
        <Route path="/guias/nueva" element={<ProtectedRoute><NuevaGuiaPage /></ProtectedRoute>} />
        <Route path="/notas-venta/nueva" element={<ProtectedRoute><NuevaGuiaNotaVentaPage /></ProtectedRoute>} />
        <Route path="/boleteria/nuevo" element={<ProtectedRoute><NuevoBoletoPage /></ProtectedRoute>} />
        <Route path="/guias/editar/:id" element={<ProtectedRoute><EditarGuiaPage /></ProtectedRoute>} />
        <Route path="/notas-venta/editar/:id" element={<ProtectedRoute><EditarNotaVentaPage /></ProtectedRoute>} />
        <Route path="/guias/cobros/:id" element={<ProtectedRoute><CobrosRealizadosPage /></ProtectedRoute>} />

      </Routes>
      </Suspense>
    </HashRouter>
  );
}

export default App;

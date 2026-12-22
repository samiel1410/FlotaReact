import React from 'react';

export const BoletoTopBar = ({
  onOpenCambiarBus,
  onOpenCambiarAgencia,
  onOpenListadoPasajeros,
  idViaje,
  currentAgencia,
  tiempoRestante,
  horaViaje,
  horaLimiteVenta
}) => {
  return (
    <>
      {/* TOP TOOLBAR */}
      <div style={{ display: 'flex', gap: 5, marginBottom: 5 }}>
        <button
          onClick={onOpenCambiarBus}
          disabled={!idViaje}
          style={{
            flex: 1, background: idViaje ? '#0a365d' : '#94a3b8', color: 'white', fontWeight: 'bold',
            border: 'none', borderRadius: 4, padding: '4px 8px', cursor: idViaje ? 'pointer' : 'not-allowed',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, fontSize: 13,
            opacity: idViaje ? 1 : 0.7
          }}
          title={!idViaje ? 'Seleccione un viaje primero' : ''}
        >
          <i className="fas fa-bus"></i> Cambiar Bus
        </button>
        <button
          onClick={onOpenCambiarAgencia}
          style={{
            flex: 1, background: '#0a365d', color: 'white', fontWeight: 'bold',
            border: 'none', borderRadius: 4, padding: '4px 8px', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, fontSize: 13
          }}
        >
          <i className="fas fa-building"></i> Cambio Agencia
        </button>
        <button
          onClick={onOpenListadoPasajeros}
          disabled={!idViaje}
          style={{
            flex: 1, background: !idViaje ? '#94a3b8' : '#0a365d', color: 'white', fontWeight: 'bold',
            border: 'none', borderRadius: 4, padding: '4px 8px', cursor: !idViaje ? 'not-allowed' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, fontSize: 13,
            opacity: !idViaje ? 0.7 : 1
          }}
          title={!idViaje ? 'Seleccione un viaje primero' : ''}
        >
          <i className="fas fa-list"></i> Listado Pasajeros
        </button>
      </div>

      {/* INDICADOR DE AGENCIA ACTUAL + TIMER VIAJE */}
      <div style={{
        background: '#e0f2fe', borderRadius: 4, padding: '6px 10px',
        border: '1px solid #bae6fd', marginBottom: 5,
        display: 'flex', alignItems: 'center', gap: 6, color: '#0369a1', fontWeight: 600, fontSize: 11
      }}>
        <i className="fas fa-map-marker-alt"></i>
        <span style={{ flex: 1 }}>Agencia actual: {currentAgencia}</span>

        {/* TIMER */}
        {idViaje && tiempoRestante && (() => {
          const tInfo = typeof tiempoRestante === 'number' 
            ? {
                horas: Math.floor(Math.abs(tiempoRestante) / 3600),
                minutos: Math.floor((Math.abs(tiempoRestante) % 3600) / 60),
                segundos: Math.abs(tiempoRestante) % 60,
                totalSeg: Math.abs(tiempoRestante),
                pasado: tiempoRestante < 0,
                enGracia: false,
                graciaRestante: 0
              }
            : {
                horas: tiempoRestante.horas ?? 0,
                minutos: tiempoRestante.minutos ?? 0,
                segundos: tiempoRestante.segundos ?? 0,
                totalSeg: tiempoRestante.totalSeg ?? 0,
                pasado: !!tiempoRestante.pasado,
                enGracia: !!tiempoRestante.enGracia,
                graciaRestante: tiempoRestante.graciaRestante ?? 0
              };

          // Dentro de la tolerancia: se puede seguir vendiendo tras la salida.
          const gMin = Math.floor(tInfo.graciaRestante / 60);
          const gSeg = tInfo.graciaRestante % 60;
          const color = tInfo.enGracia ? '#b45309' : tInfo.pasado ? '#dc2626' : tInfo.totalSeg < 600 ? '#d97706' : '#16a34a';
          const bg = tInfo.enGracia ? '#fffbeb' : tInfo.pasado ? '#fef2f2' : tInfo.totalSeg < 600 ? '#fffbeb' : '#f0fdf4';
          const border = tInfo.enGracia ? '#fcd34d' : tInfo.pasado ? '#fca5a5' : tInfo.totalSeg < 600 ? '#fcd34d' : '#86efac';

          return (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 6,
              background: bg, border: `1px solid ${border}`,
              borderRadius: 4, padding: '3px 8px',
            }}>
              <i
                className={`fas ${tInfo.enGracia ? 'fa-hourglass-half' : tInfo.pasado ? 'fa-flag-checkered' : 'fa-clock'}`}
                style={{ fontSize: 11, color }}
              />
              <div style={{ lineHeight: 1.2 }}>
                <div style={{ fontSize: 7, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                  {tInfo.enGracia ? 'Gracia de venta' : tInfo.pasado ? 'En curso' : 'Para despacho'}
                </div>
                <div style={{
                  fontSize: 13, fontWeight: 900, fontFamily: 'monospace',
                  color,
                }}>
                  {tInfo.enGracia
                    ? `${String(gMin).padStart(2, '0')}:${String(gSeg).padStart(2, '0')}`
                    : `${tInfo.pasado ? '-' : ''}${String(tInfo.horas).padStart(2, '0')}:${String(tInfo.minutos).padStart(2, '0')}:${String(tInfo.segundos).padStart(2, '0')}`}
                </div>
              </div>
              <div style={{ borderLeft: '1px solid #cbd5e1', paddingLeft: 6, lineHeight: 1.2 }}>
                <div style={{ fontSize: 7, color: '#94a3b8', fontWeight: 600 }}>
                  {horaLimiteVenta ? 'VENTA HASTA' : 'SALIDA'}
                </div>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#334155', fontFamily: 'monospace' }}>
                  {horaLimiteVenta || horaViaje?.substring(0, 5) || '--:--'}
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </>
  );
};

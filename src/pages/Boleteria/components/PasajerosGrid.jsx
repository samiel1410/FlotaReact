import { useEffect, useRef } from 'react';
import { clienteApi } from '../../../config/axios';
import { sanitizarIdentificacion } from '../../../utils/identificacionUtils';
import toast from 'react-hot-toast';

const TARIFAS = [
  { value: 'Normal', text: 'Normal' },
  { value: '50% 3ra Edad', text: '50% 3ra Edad' },
  { value: '50% Menor', text: '50% Menor' },
  { value: '50% Discap.', text: '50% Discap.' },
  { value: '50% Estudiante', text: '50% Estudiante' },
  { value: 'Gratis Cortesía', text: 'Gratis Cortesía' },
];

export const PasajerosGrid = ({ pasajeros, onChange, destinosViaje, onTotalesChange }) => {

  const handleInputChange = (asiento, campo, valor) => {
    const nuevos = pasajeros.map(p => {
      if (p.asiento === asiento) {
        const updated = { ...p, [campo]: valor };
        
        // Si cambia destino, usar el valor del nuevo destino
        if (campo === 'id_destino') {
          const destino = destinosViaje?.find(d => String(d.id_sub_rutas) === String(valor));
          const nuevoPrecioBase = destino ? parseFloat(destino.valor_sub_rutas || 0) : (parseFloat(p.valor || 0) + parseFloat(p.descuento || 0));
          const pActualizado = recalcularValor(updated, nuevoPrecioBase);
          recalcularTotal([...pasajeros.map(pp => pp.asiento === asiento ? pActualizado : pp)]);
          return pActualizado;
        }

        // Si cambia tarifa, recalcular valor con el precio base actual
        if (campo === 'tarifa') {
          const destino = destinosViaje?.find(d => String(d.id_sub_rutas) === String(p.id_destino));
          const precioBase = destino ? parseFloat(destino.valor_sub_rutas || 0) : (parseFloat(p.valor || 0) + parseFloat(p.descuento || 0));
          const pActualizado = recalcularValor(updated, precioBase);
          // Propagar cambio de total
          recalcularTotal([...pasajeros.map(pp => pp.asiento === asiento ? pActualizado : pp)]);
          return pActualizado;
        }
        return updated;
      }
      return p;
    });
    onChange(nuevos);
  };

  const recalcularValor = (pasajero, precio) => {
    const p = precio || 0;
    let valorFinal;
    let descuento;

    switch (pasajero.tarifa) {
      case 'Normal':
        valorFinal = p;
        descuento = 0;
        break;
      case '50% 3ra Edad':
      case '50% Menor':
      case '50% Discap.':
      case '50% Estudiante':
        valorFinal = p / 2;
        descuento = p / 2;
        break;
      case 'Gratis Cortesía':
        valorFinal = 0;
        descuento = p;
        break;
      default:
        valorFinal = p;
        descuento = 0;
    }

    // Al recalcular desde el destino/tarifa el valor deja de ser manual.
    return { ...pasajero, valor: valorFinal, descuento, precioManual: false };
  };

  /** Precio de catálogo del destino del pasajero (base para su descuento). */
  const precioBasePasajero = (pasajero) => {
    const destino = destinosViaje?.find(
      d => String(d.id_sub_rutas) === String(pasajero.id_destino)
    );
    if (destino) return parseFloat(destino.valor_sub_rutas || 0);
    return parseFloat(pasajero.valor || 0) + parseFloat(pasajero.descuento || 0);
  };

  // El valor es editable por pasajero: solo se modifica la fila afectada.
  // Se guarda como texto mientras escribe para no perder "12." o "12,5".
  const handleValorChange = (asiento, texto) => {
    let limpio = String(texto ?? '').replace(',', '.').replace(/[^0-9.]/g, '');
    const primerPunto = limpio.indexOf('.');
    if (primerPunto !== -1) {
      limpio = limpio.slice(0, primerPunto + 1) + limpio.slice(primerPunto + 1).replace(/\./g, '');
    }
    const nuevos = pasajeros.map(p =>
      p.asiento === asiento ? { ...p, valor: limpio, precioManual: true } : p
    );
    recalcularTotal(nuevos);
    onChange(nuevos);
  };

  const handleValorBlur = (asiento) => {
    const nuevos = pasajeros.map(p => {
      if (p.asiento !== asiento) return p;
      const base = precioBasePasajero(p);
      const automatico = recalcularValor(p, base);
      const valor = parseFloat(p.valor);
      // Sin número válido (o igual al de catálogo) se restaura el automático.
      if (!Number.isFinite(valor) || Math.abs(valor - automatico.valor) < 1e-9) {
        return automatico;
      }
      const descuento = Math.max(0, Math.round((base - valor) * 100) / 100);
      return { ...p, valor, descuento, precioManual: true };
    });
    recalcularTotal(nuevos);
    onChange(nuevos);
  };

  const recalcularTotal = (lista) => {
    const total = lista.reduce((sum, p) => sum + parseFloat(p.valor || 0), 0);
    if (onTotalesChange) onTotalesChange(total);
  };

  const handleEliminar = (asiento) => {
    const nuevos = pasajeros.filter(p => p.asiento !== asiento);
    onChange(nuevos);
    recalcularTotal(nuevos);
  };

  const ultimaBusquedaRef = useRef({});

  const buscarClientePorCI = async (asiento, cedula) => {
    const documento = String(cedula ?? '').trim().toUpperCase();
    // Cédula/RUC (10/13 dígitos) o pasaporte / identificación del exterior
    // (5 a 20 letras o números): antes solo se buscaba con 10+ dígitos.
    if (!/^[A-Z0-9]{5,20}$/.test(documento)) return;
    // Evitar búsqueda duplicada para el mismo asiento/misma cédula (solo si ya fue exitosa)
    const key = `${asiento}-${documento}`;
    if (ultimaBusquedaRef.current[key]) return;

    const toastId = toast.loading(`Buscando cliente para asiento ${asiento}...`);
    const aplicarClienteEncontrado = (c) => {
      const nuevos = pasajeros.map(p => {
        if (p.asiento === asiento) {
          return { ...p, cedula: c.identificacion_cliente, nombres: c.nombre_cliente };
        }
        return p;
      });
      onChange(nuevos);
      // Marcar como exitosa para evitar re-búsquedas innecesarias
      ultimaBusquedaRef.current[key] = true;
    };

    try {
      const res = await clienteApi.get('/cliente/clientebusquedaIdentificacion', {
        params: { identificacion_busqueda: documento }
      });
      if (res.data?.success && res.data?.total > 0) {
        const c = res.data.data[0];
        aplicarClienteEncontrado(c);
        toast.success(`Cliente encontrado: ${c.nombre_cliente}`, { id: toastId });
        return;
      }
      toast.error('Cliente no encontrado con esa identificación', { id: toastId });
    } catch (err) {
      console.error('[buscarClientePorCI] Error:', err);
      toast.error(err.mensajeUsuario || 'No se pudo buscar el cliente - servidor no disponible', { id: toastId });
    }
  };

  const handleBuscarCliente = (asiento, cedula) => {
    buscarClientePorCI(asiento, cedula);
  };

  // Recalcular total cuando cambian los pasajeros (nuevo asiento, eliminar, etc.)
  useEffect(() => {
    if (pasajeros.length > 0) {
      recalcularTotal(pasajeros);
    } else {
      if (onTotalesChange) onTotalesChange(0);
    }
  }, [pasajeros]); // eslint-disable-line react-hooks/exhaustive-deps



  return (
    <div className="table-responsive" style={{ width: '100%' }}>
      <table className="guias-table" style={{ border: '1px solid #cbd5e1', fontSize: '12px', width: '100%', tableLayout: 'auto' }}>
        <thead>
          <tr>
            <th style={{ width: '12%', minWidth: '90px' }}>Destino</th>
            <th style={{ width: '7%', minWidth: '50px' }}>Asiento</th>
            <th style={{ width: '15%', minWidth: '100px' }}>Cédula / RUC</th>
            <th style={{ width: '22%', minWidth: '120px' }}>Pasajero</th>
            <th style={{ width: '10%', minWidth: '70px' }} className="text-right">Valor</th>
            <th style={{ width: '10%', minWidth: '70px' }} className="text-right">Dcto</th>
            <th style={{ width: '14%', minWidth: '100px' }}>Tarifa</th>
            <th style={{ width: '5%', minWidth: '30px' }}></th>
          </tr>
        </thead>
        <tbody>
          {pasajeros.length === 0 ? (
            <tr>
              <td colSpan="8" className="text-center" style={{ padding: '30px', color: '#94a3b8' }}>
                <i className="fas fa-hand-pointer" style={{ fontSize: '24px', marginBottom: '10px', display: 'block' }}></i>
                Seleccione asientos en el visualizador del bus.
              </td>
            </tr>
          ) : (
            pasajeros.map(p => (
              <tr key={p.asiento}>
                <td className="text-center">
                  <select
                    value={p.id_destino || ''}
                    onChange={e => handleInputChange(p.asiento, 'id_destino', e.target.value)}
                    style={{ width: '100%', padding: '4px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '11px' }}
                  >
                    <option value="">-</option>
                    {destinosViaje && destinosViaje.map(d => (
                      <option key={d.id_sub_rutas} value={d.id_sub_rutas}>{d.nombre_sub_rutas}</option>
                    ))}
                  </select>
                </td>
                <td className="text-center font-mono font-bold" style={{ color: '#3b82f6' }}>
                  {p.asiento}
                </td>
                <td>
                  <input
                    type="text"
                    value={p.cedula || ''}
                    onChange={e => handleInputChange(
                      p.asiento,
                      'cedula',
                      sanitizarIdentificacion(e.target.value).slice(0, 20)
                    )}
                    onKeyDown={e => e.key === 'Enter' && handleBuscarCliente(p.asiento, p.cedula)}
                    onBlur={e => {
                      const val = e.target.value.trim().toUpperCase();
                      // Al salir del campo solo se busca cuando el documento ya
                      // está completo: cédula (10), RUC (13) o pasaporte con
                      // letras (5 a 20). Evita buscar mientras se escribe.
                      if (/^[A-Z0-9]{5,20}$/.test(val)
                        && (/[A-Z]/.test(val) || val.length === 10 || val.length === 13)) {
                        handleBuscarCliente(p.asiento, val);
                      }
                    }}
                    maxLength={20}
                    placeholder="C.I. / Pasaporte"
                    title="Cédula (10 dígitos), RUC (13 dígitos) o pasaporte / identificación del exterior (5 a 20 letras o números)"
                    style={{ width: '100%', padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '11px' }}
                  />
                </td>
                <td>
                  <input
                    type="text"
                    value={p.nombres || ''}
                    onChange={e => handleInputChange(p.asiento, 'nombres', e.target.value)}
                    placeholder="Nombre completo"
                    style={{ width: '100%', padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '11px' }}
                  />
                </td>
                <td className="text-right" style={{ width: '10%', minWidth: '70px' }}>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={p.valor ?? ''}
                    onChange={e => handleValorChange(p.asiento, e.target.value)}
                    onBlur={() => handleValorBlur(p.asiento)}
                    title="Valor del boleto para este pasajero"
                    style={{
                      width: '100%',
                      padding: '4px 6px',
                      border: '1px solid #cbd5e1',
                      borderRadius: '4px',
                      fontSize: '11px',
                      textAlign: 'right',
                      fontWeight: 600,
                      color: '#059669',
                      fontFamily: 'monospace'
                    }}
                  />
                </td>
                <td className="text-right font-mono" style={{ fontWeight: 600, color: '#dc2626' }}>
                  {parseFloat(p.descuento || 0) > 0 ? `-$${parseFloat(p.descuento).toFixed(2)}` : '-'}
                </td>
                <td>
                  <select
                    value={p.tarifa || 'Normal'}
                    onChange={e => handleInputChange(p.asiento, 'tarifa', e.target.value)}
                    style={{ width: '100%', padding: '4px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '11px' }}
                  >
                    {TARIFAS.map(t => (
                      <option key={t.value} value={t.value}>{t.text}</option>
                    ))}
                  </select>
                </td>
                <td className="text-center">
                  <button
                    onClick={() => handleEliminar(p.asiento)}
                    style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '2px' }}
                    title="Eliminar"
                  >
                    <i className="fas fa-minus-circle"></i>
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
};

import { useState, useEffect, useRef } from 'react';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';
import Swal from 'sweetalert2';
import {
  TEMPLATE_STORAGE_KEY,
  TEMPLATE_MIGRATION_KEY,
  normalizarConfigAsientos,
  configsAsientosIguales,
  normalizarPlantilla,
  detallePlantilla,
  etiquetaPlantilla,
  buscarPlantillaPorNombre,
  buscarPlantillaSimilar,
  resolverPlantillaParaMapa,
} from '../utils/mapaAsientosUtils';

const CELL_TYPES = {
  asiento: { label: 'Asiento', color: '#5fa2dd' },
  pasillo: { label: 'Pasillo', color: '#f0f0f0' },
  bano: { label: 'Baño', color: '#ffc107', icon: 'WC' },
  escalera: { label: 'Escalera', color: '#17a2b8', icon: 'ESC' },
  puerta: { label: 'Puerta', color: '#6c757d', icon: 'PTR' },
  chofer: { label: 'Chofer', color: '#343a40' },
};

const MapaAsientosModal = ({ bus, isOpen, onClose, onSaved, onRefresh }) => {
  const [mapaData, setMapaData] = useState({ gridWidth: 12, gridHeight: 12, pisos: [{}] });
  const [currentPiso, setCurrentPiso] = useState(0);
  const [numPisos, setNumPisos] = useState(1);
  const [drawMode, setDrawMode] = useState('asiento');
  const [gridWidth, setGridWidth] = useState(12);
  const [gridHeight, setGridHeight] = useState(12);
  const [templates, setTemplates] = useState([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const canvasRef = useRef(null);
  const mapaRef = useRef(mapaData);
  const drawModeRef = useRef(drawMode);

  useEffect(() => { mapaRef.current = mapaData; }, [mapaData]);
  useEffect(() => { drawModeRef.current = drawMode; }, [drawMode]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setReady(false);

    let configBus = null;
    if (bus?.mapa_asientos) {
      try {
        const parsed = typeof bus.mapa_asientos === 'string' ? JSON.parse(bus.mapa_asientos) : bus.mapa_asientos;
        if (parsed?.pisos) {
          const nuevo = JSON.parse(JSON.stringify(parsed));
          nuevo.pisos = nuevo.pisos.map((piso) => {
            const normalizado = {};
            for (const [key, val] of Object.entries(piso)) {
              const match = key.match(/^(?:cell|mc)_(\d+)_(\d+)_(\d+)$/);
              if (match) {
                const newKey = `mc_${match[1]}_${match[2]}_${match[3]}`;
                normalizado[newKey] = val;
              } else {
                normalizado[key] = val;
              }
            }
            return normalizado;
          });
          mapaRef.current = nuevo;
          setMapaData(nuevo);
          setNumPisos(parsed.pisos.length || 1);
          setGridWidth(parsed.gridWidth || 12);
          setGridHeight(parsed.gridHeight || 12);
          setCurrentPiso(0);
          configBus = normalizarConfigAsientos(nuevo);
        }
      } catch { }
    }
    if (!configBus) {
      const mapaVacio = { gridWidth: 12, gridHeight: 12, pisos: [{}] };
      mapaRef.current = mapaVacio;
      setMapaData(mapaVacio);
      setNumPisos(1);
      setGridWidth(12);
      setGridHeight(12);
      setCurrentPiso(0);
    }

    const plantillaIdBus = bus?.id_fkplantilla_asientos ? Number(bus.id_fkplantilla_asientos) : null;
    setSelectedTemplateId(plantillaIdBus);

    // Copia local inmediata para evitar el parpadeo mientras responde el servidor
    try {
      const stored = localStorage.getItem(TEMPLATE_STORAGE_KEY);
      if (stored) setTemplates((JSON.parse(stored) || []).map(normalizarPlantilla).filter(Boolean));
    } catch { }

    const cargarPlantillas = async () => {
      let plantillasServidor = [];
      let servidorOk = false;
      try {
        const res = await api.get('/buses/plantillasAsientos');
        if (res.data?.success && Array.isArray(res.data.data)) {
          plantillasServidor = res.data.data.map(normalizarPlantilla).filter(Boolean);
          servidorOk = true;
        }
      } catch (err) {
        console.error('Error cargando plantillas de asientos:', err);
      }

      let plantillasLocales = [];
      try {
        const stored = localStorage.getItem(TEMPLATE_STORAGE_KEY);
        if (stored) plantillasLocales = (JSON.parse(stored) || []).map(normalizarPlantilla).filter(Boolean);
      } catch { }

      let migracionMarcada = false;
      try { migracionMarcada = localStorage.getItem(TEMPLATE_MIGRATION_KEY) === '1'; } catch { }

      // Sólo se migra la copia local la primera vez que el servidor no tiene
      // plantillas. Así no se re-crean plantillas viejas en cada navegador ni
      // al renombrar o eliminar una plantilla ya compartida.
      if (servidorOk && !migracionMarcada) {
        let migracionCompleta = true;
        if (plantillasServidor.length === 0 && plantillasLocales.length > 0) {
          let migradas = false;
          for (const local of plantillasLocales) {
            const nombreLocal = String(local.nombre || '').trim();
            if (!nombreLocal) continue;
            try {
              const r = await api.post('/buses/guardarPlantillaAsientos', { nombre: nombreLocal, config: local.config });
              if (r.data?.success) migradas = true;
              else migracionCompleta = false;
            } catch (err) {
              migracionCompleta = false;
              console.error('Error migrando plantilla local:', err);
            }
          }
          if (migradas) {
            try {
              const res = await api.get('/buses/plantillasAsientos');
              if (res.data?.success && Array.isArray(res.data.data)) {
                plantillasServidor = res.data.data.map(normalizarPlantilla).filter(Boolean);
              }
            } catch { }
          }
        }
        if (migracionCompleta) {
          try { localStorage.setItem(TEMPLATE_MIGRATION_KEY, '1'); } catch { }
        }
      }

      if (cancelled) return;

      const listaFinal = servidorOk ? plantillasServidor : plantillasLocales;
      setTemplates(listaFinal);
      try { localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(listaFinal)); } catch { }

      if (plantillaIdBus) {
        const idValido = configBus
          ? resolverPlantillaParaMapa(configBus, plantillaIdBus, listaFinal)
          : null;
        setSelectedTemplateId(idValido);
      } else if (configBus) {
        const coincidencia = listaFinal.find(t => configsAsientosIguales(t.config, configBus));
        setSelectedTemplateId(coincidencia ? coincidencia.id : null);
      }

      setReady(true);
    };

    cargarPlantillas();
    return () => { cancelled = true; };
  }, [isOpen, bus]);

  useEffect(() => {
    if (!isOpen || !ready) return;
    const timer = setTimeout(() => dibujarPiso(), 100);
    return () => clearTimeout(timer);
  }, [isOpen, ready, currentPiso, gridWidth, gridHeight, mapaData]);

  function dibujarPiso() {
    const container = canvasRef.current;
    if (!container) return;
    const cellSize = Math.min(40, Math.floor((container.clientWidth - 40) / gridWidth));
    const piso = currentPiso;
    const data = mapaRef.current;

    let html = '<div style="text-align:center;padding-top:10px;">';
    html += '<div style="background:#343a40;color:white;padding:8px 16px;margin-bottom:10px;border-radius:5px;display:inline-block;font-size:12px;font-weight:700;">FRENTE DEL BUS (CABINA)</div>';
    html += '<table style="margin:0 auto;border-collapse:collapse;border:3px solid #333;background:white;box-shadow:0 4px 8px rgba(0,0,0,0.15);">';

    for (let row = 0; row < gridHeight; row++) {
      html += '<tr>';
      for (let col = 0; col < gridWidth; col++) {
        const cellId = `mc_${piso + 1}_${row}_${col}`;
        const cellData = data.pisos[piso]?.[cellId] || null;
        let bgColor = '#ffffff', content = '';
        if (cellData) {
          if (cellData.tipo === 'asiento') {
            bgColor = '#5fa2dd';
            content = `<span style="color:white;font-weight:bold;font-size:11px;">${cellData.numero || ''}</span>`;
          } else if (cellData.tipo === 'pasillo') {
            bgColor = '#f0f0f0';
          } else if (cellData.tipo === 'bano') {
            bgColor = '#ffc107'; content = 'WC';
          } else if (cellData.tipo === 'escalera') {
            bgColor = '#17a2b8'; content = 'ESC';
          } else if (cellData.tipo === 'puerta') {
            bgColor = '#6c757d'; content = 'PTR';
          } else if (cellData.tipo === 'chofer') {
            bgColor = '#343a40';
          }
        }
        html += `<td id="${cellId}" class="map-cell" style="width:${cellSize}px;height:${cellSize}px;background:${bgColor};border:1px solid #dee2e6;cursor:pointer;text-align:center;vertical-align:middle;font-size:10px;font-weight:700;color:${cellData?.tipo === 'asiento' ? 'white' : (cellData?.tipo === 'chofer' ? 'white' : '#333')};">${content}</td>`;
      }
      html += '</tr>';
    }
    html += '</table>';
    html += '<div style="background:#e9ecef;padding:8px 16px;margin-top:10px;border-radius:5px;display:inline-block;font-size:12px;font-weight:700;">PARTE POSTERIOR</div></div>';
    container.innerHTML = html;

    for (let row = 0; row < gridHeight; row++) {
      for (let col = 0; col < gridWidth; col++) {
        const cellId = `mc_${piso + 1}_${row}_${col}`;
        const cell = document.getElementById(cellId);
        if (cell) {
          cell.onclick = () => handleCellClick(piso, row, col);
        }
      }
    }
  }

  function handleCellClick(piso, row, col) {
    const cellId = `mc_${piso + 1}_${row}_${col}`;
    const cell = document.getElementById(cellId);
    if (!cell) return;
    const mode = drawModeRef.current;
    const currentData = mapaRef.current;

    if (mode === 'borrar') {
      updateCell(piso, cellId, null);
      cell.style.background = '#ffffff'; cell.innerHTML = ''; cell.style.color = '#333';
      return;
    }
    if (mode === 'asiento') {
      const existing = currentData.pisos[piso]?.[cellId] || null;
      const defaultVal = existing?.tipo === 'asiento' ? existing.numero : '';
      const numero = prompt('Número de asiento:', defaultVal);
      if (numero !== null && numero !== '') {
        let duplicate = false;
        for (let p = 0; p < numPisos; p++) {
          const pd = currentData.pisos[p];
          if (!pd) continue;
          for (const [key, val] of Object.entries(pd)) {
            if (key === cellId && p === piso) continue;
            if (val.tipo === 'asiento' && val.numero === numero) { duplicate = true; break; }
          }
          if (duplicate) break;
        }
        if (duplicate) { toast.error(`El número de asiento ${numero} ya existe.`); return; }
        updateCell(piso, cellId, { tipo: 'asiento', numero });
        cell.style.background = '#5fa2dd';
        cell.innerHTML = `<span style="color:white;font-weight:bold;font-size:11px;">${numero}</span>`;
      }
      return;
    }
    if (mode === 'pasillo') {
      updateCell(piso, cellId, { tipo: 'pasillo' });
      cell.style.background = '#f0f0f0'; cell.innerHTML = ''; cell.style.color = '#333';
      return;
    }
    const typeInfo = CELL_TYPES[mode];
    if (typeInfo) {
      updateCell(piso, cellId, { tipo: mode });
      cell.style.background = typeInfo.color;
      cell.innerHTML = typeInfo.icon || '';
      cell.style.color = '#333';
    }
  }

  function updateCell(piso, cellId, data) {
    const nuevo = JSON.parse(JSON.stringify(mapaRef.current));
    if (!nuevo.pisos[piso]) nuevo.pisos[piso] = {};
    if (data === null) {
      delete nuevo.pisos[piso][cellId];
    } else {
      nuevo.pisos[piso][cellId] = data;
    }
    mapaRef.current = nuevo;
    setMapaData(nuevo);
  }

  function aplicarCuadricula() {
    setMapaData(prev => {
      const nuevo = JSON.parse(JSON.stringify(prev));
      nuevo.gridWidth = gridWidth;
      nuevo.gridHeight = gridHeight;
      while (nuevo.pisos.length < numPisos) nuevo.pisos.push({});
      while (nuevo.pisos.length > numPisos) nuevo.pisos.pop();
      return nuevo;
    });
    if (currentPiso >= numPisos) setCurrentPiso(numPisos - 1);
  }

  async function limpiarMapa() {
    const confirmLimpiar = await Swal.fire({ title: '¿Limpiar mapa?', text: '¿Limpiar todo el mapa?', icon: 'warning', showCancelButton: true, confirmButtonText: 'Sí, limpiar', cancelButtonText: 'Cancelar' });
    if (!confirmLimpiar.isConfirmed) return;
    setMapaData(prev => {
      const nuevo = JSON.parse(JSON.stringify(prev));
      for (let p = 0; p < nuevo.pisos.length; p++) nuevo.pisos[p] = {};
      return nuevo;
    });
  }

  function autoNumerar() {
    let numero = 1;
    setMapaData(prev => {
      const nuevo = JSON.parse(JSON.stringify(prev));
      for (let p = 0; p < nuevo.pisos.length; p++) {
        for (let row = 0; row < gridHeight; row++) {
          for (let col = 0; col < gridWidth; col++) {
            const cellId = `mc_${p + 1}_${row}_${col}`;
            if (nuevo.pisos[p]?.[cellId]?.tipo === 'asiento') {
              nuevo.pisos[p][cellId].numero = String(numero++);
              const cell = document.getElementById(cellId);
              if (cell) cell.innerHTML = `<span style="color:white;font-weight:bold;font-size:11px;">${numero - 1}</span>`;
            }
          }
        }
      }
      return nuevo;
    });
    toast.success('Asientos numerados');
  }

  function configuracionActual() {
    const totalPisos = Math.max(1, parseInt(numPisos, 10) || 1);
    return normalizarConfigAsientos({
      gridWidth,
      gridHeight,
      pisos: Array.from({ length: totalPisos }, (_, i) => ({ ...(mapaData.pisos[i] || {}) })),
    });
  }

  async function guardarPlantilla() {
    const plantillaActual = selectedTemplateId !== null && selectedTemplateId !== undefined
      ? templates.find(t => String(t.id) === String(selectedTemplateId))
      : null;
    const { value: nombreIngresado } = await Swal.fire({
      title: 'Nombre de la plantilla',
      input: 'text',
      inputLabel: 'Nombre de la plantilla:',
      inputValue: plantillaActual?.nombre || '',
      showCancelButton: true,
      confirmButtonText: 'Guardar',
      cancelButtonText: 'Cancelar',
      inputValidator: (value) => { if (!value || !value.trim()) return 'Debe ingresar un nombre'; }
    });
    const nombre = String(nombreIngresado || '').trim().replace(/\s+/g, ' ');
    if (!nombre) return;

    let plantillaObjetivo = buscarPlantillaPorNombre(nombre, templates);
    if (plantillaObjetivo) {
      const confirmReplace = await Swal.fire({
        title: '¿Reemplazar?',
        text: `Ya existe una plantilla con el nombre "${plantillaObjetivo.nombre}". ¿Actualizarla y aplicar los cambios a todos los buses que la usan?`,
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Sí, reemplazar',
        cancelButtonText: 'Cancelar'
      });
      if (!confirmReplace.isConfirmed) return;
    } else {
      const similar = buscarPlantillaSimilar(nombre, templates);
      if (similar) {
        const decision = await Swal.fire({
          title: '¿Reemplazar plantilla parecida?',
          text: `Ya existe una plantilla con un nombre muy parecido: "${similar.nombre}" (${detallePlantilla(similar)}). ¿Deseas reemplazarla en lugar de crear una plantilla nueva?`,
          icon: 'question',
          showCancelButton: true,
          showDenyButton: true,
          confirmButtonText: 'Sí, reemplazar',
          denyButtonText: 'Crear nueva',
          cancelButtonText: 'Cancelar'
        });
        if (decision.isDismissed) return;
        if (decision.isConfirmed) plantillaObjetivo = similar;
        else if (decision.isDenied) plantillaObjetivo = null;
      }
    }

    const config = configuracionActual();
    if (!config) {
      toast.error('La configuración del mapa no es válida');
      return;
    }

    try {
      const res = await api.post('/buses/guardarPlantillaAsientos', {
        id_plantilla_asientos: plantillaObjetivo?.id,
        nombre,
        config,
      });
      if (!res.data?.success) {
        toast.error(res.data?.mensaje || 'Error al guardar la plantilla');
        return;
      }

      let listaActualizada = templates;
      try {
        const listaRes = await api.get('/buses/plantillasAsientos');
        if (listaRes.data?.success && Array.isArray(listaRes.data.data)) {
          listaActualizada = listaRes.data.data.map(normalizarPlantilla).filter(Boolean);
        }
      } catch { }
      if (listaActualizada === templates && res.data.data) {
        const guardada = normalizarPlantilla(res.data.data);
        if (guardada) {
          const idx = templates.findIndex(t => String(t.id) === String(guardada.id));
          listaActualizada = idx >= 0
            ? templates.map((t, i) => (i === idx ? guardada : t))
            : [...templates, guardada];
        }
      }
      setTemplates(listaActualizada);
      try { localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(listaActualizada)); } catch { }

      const idGuardada = res.data.id_plantilla_asientos ?? res.data.data?.id_plantilla_asientos ?? plantillaObjetivo?.id;
      if (idGuardada !== undefined && idGuardada !== null) {
        setSelectedTemplateId(idGuardada);
      }

      const actualizados = Number(res.data.buses_actualizados) || 0;
      if (res.data.tipo === 'actualizada') {
        toast.success(actualizados > 0 ? `Plantilla actualizada en ${actualizados} bus(es)` : 'Plantilla actualizada');
      } else {
        toast.success(actualizados > 0 ? `Plantilla guardada y vinculada a ${actualizados} bus(es)` : 'Plantilla guardada');
      }
      onRefresh?.();
    } catch (err) {
      console.error('Error guardando plantilla:', err);
      toast.error('Error al guardar la plantilla: ' + (err.response?.data?.mensaje || err.message));
    }
  }

  function cargarPlantilla(config) {
    const normalizada = normalizarConfigAsientos(config);
    if (!normalizada) {
      toast.error('La plantilla no tiene una configuración válida');
      return;
    }
    setGridWidth(normalizada.gridWidth);
    setGridHeight(normalizada.gridHeight);
    setNumPisos(normalizada.pisos.length || 1);
    setMapaData({ gridWidth: normalizada.gridWidth, gridHeight: normalizada.gridHeight, pisos: normalizada.pisos.map(p => ({ ...p })) });
    setCurrentPiso(0);
    toast.success('Plantilla cargada');
  }

  function handleTemplateChange(e) {
    const value = e.target.value;
    if (value === '') {
      setSelectedTemplateId(null);
      return;
    }
    const plantilla = templates.find(t => String(t.id) === value);
    if (!plantilla) return;
    setSelectedTemplateId(plantilla.id);
    cargarPlantilla(plantilla.config);
  }

  function aplicarPlantillaSeleccionada() {
    if (selectedTemplateId === null || selectedTemplateId === undefined) {
      toast.error('Seleccione una plantilla');
      return;
    }
    const plantilla = templates.find(t => String(t.id) === String(selectedTemplateId));
    if (!plantilla) {
      toast.error('La plantilla seleccionada no está disponible');
      return;
    }
    cargarPlantilla(plantilla.config);
  }

  async function guardarMapa() {
    // Validar que el bus tenga conductor y auxiliar asignados
    if (!bus.id_fkpersonal_buses || bus.id_fkpersonal_buses === '' || bus.id_fkpersonal_buses === '0') {
      toast.error('El bus no tiene conductor asignado. Primero asígnelo en la edición del bus.');
      return;
    }
    if (!bus.id_fkauxiliar_buses || bus.id_fkauxiliar_buses === '' || bus.id_fkauxiliar_buses === '0') {
      toast.error('El bus no tiene auxiliar asignado. Primero asígnelo en la edición del bus.');
      return;
    }

    const configMapa = configuracionActual();
    if (!configMapa) {
      toast.error('La configuración del mapa no es válida');
      return;
    }
    const idPlantilla = resolverPlantillaParaMapa(configMapa, selectedTemplateId, templates);

    setSaving(true);
    try {
      const payload = {
        ...bus,
        pisos_buses: configMapa.pisos.length,
        estado_buses: bus.estado_buses ? '1' : '0',
        id_fkplantilla_asientos: idPlantilla,
        mapa_asientos: JSON.stringify(configMapa),
      };
      await api.post('/buses/insertarActualizarBus', payload);
      toast.success(selectedTemplateId !== null && selectedTemplateId !== undefined && idPlantilla === null
        ? 'Mapa guardado como mapa propio (la plantilla fue modificada)'
        : 'Mapa de asientos guardado');
      onSaved?.(payload.mapa_asientos);
      onClose();
    } catch (err) {
      toast.error('Error al guardar: ' + (err.response?.data?.mensaje || err.message));
    } finally {
      setSaving(false);
    }
  }

  const drawModes = [
    { id: 'asiento', label: 'Asiento', color: 'bg-blue-400' },
    { id: 'pasillo', label: 'Pasillo', color: 'bg-gray-200' },
    { id: 'bano', label: 'Baño', color: 'bg-amber-400' },
    { id: 'escalera', label: 'Escalera', color: 'bg-cyan-400' },
    { id: 'puerta', label: 'Puerta', color: 'bg-gray-500' },
    { id: 'borrar', label: 'Borrar', color: 'bg-red-400' },
  ];

  const plantillaSeleccionada = selectedTemplateId !== null && selectedTemplateId !== undefined
    ? templates.find(t => String(t.id) === String(selectedTemplateId)) || null
    : null;
  const configVisible = configuracionActual();
  const plantillaDesactualizada = !!plantillaSeleccionada
    && !!configVisible
    && !configsAsientosIguales(plantillaSeleccionada.config, configVisible);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={onClose}></div>
      <div className="relative w-[95vw] max-w-[1200px] h-[90vh] bg-white rounded-xl shadow-2xl flex flex-col overflow-hidden">
        <div className="bg-slate-800 px-6 py-4 flex items-center justify-between shrink-0">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <i className="fas fa-chair text-blue-400"></i>
            Configurador Visual de Mapa de Asientos
            <span className="ml-3 text-sm font-normal text-slate-400">Bus: {bus?.disco_buses || ''} | {bus?.placa_buses || ''}</span>
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
            <i className="fas fa-times text-lg"></i>
          </button>
        </div>

        <div className="flex flex-1 overflow-hidden">
          <div className="w-[270px] shrink-0 border-r border-slate-200 p-4 overflow-y-auto space-y-4 bg-slate-50">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Plantillas</label>
              <div className="flex gap-1">
                <select className="flex-1 min-w-0 h-8 text-xs border border-slate-300 rounded px-2"
                  value={selectedTemplateId !== null && selectedTemplateId !== undefined ? String(selectedTemplateId) : ''}
                  onChange={handleTemplateChange}>
                  <option value="">Seleccionar...</option>
                  {selectedTemplateId !== null && selectedTemplateId !== undefined && !templates.some(t => String(t.id) === String(selectedTemplateId)) && (
                    <option value={String(selectedTemplateId)}>{bus?.plantilla_asientos_nombre || `Plantilla #${selectedTemplateId}`}</option>
                  )}
                  {templates.map(t => <option key={t.id} value={String(t.id)}>{etiquetaPlantilla(t)}</option>)}
                </select>
                <button type="button" onClick={aplicarPlantillaSeleccionada}
                  disabled={selectedTemplateId === null || selectedTemplateId === undefined}
                  title="Volver a aplicar la plantilla seleccionada"
                  className="h-8 px-2 text-xs font-bold bg-indigo-500 hover:bg-indigo-600 disabled:bg-slate-300 disabled:cursor-not-allowed text-white rounded">
                  <i className="fas fa-sync"></i>
                </button>
              </div>
              {plantillaDesactualizada && (
                <p className="mt-1 text-[10px] leading-tight text-amber-600">
                  El mapa actual no coincide con la plantilla seleccionada. Si guarda la configuración, el bus quedará con este mapa propio.
                </p>
              )}
              <button onClick={guardarPlantilla} className="mt-1 w-full h-7 text-xs font-bold bg-cyan-500 hover:bg-cyan-600 text-white rounded">
                <i className="fas fa-bookmark mr-1"></i> Guardar Plantilla
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Pisos</label>
              <input type="number" min={1} max={3} value={numPisos}
                onChange={e => setNumPisos(parseInt(e.target.value) || 1)}
                className="w-full h-8 text-xs border border-slate-300 rounded px-2" />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Modo</label>
              <div className="space-y-1">
                {drawModes.map(m => (
                  <button key={m.id} onClick={() => setDrawMode(m.id)}
                    className={`w-full h-8 text-xs font-bold rounded flex items-center gap-2 px-3 ${drawMode === m.id ? 'ring-2 ring-indigo-400 ring-offset-1 ' + m.color + ' text-white' : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'}`}>
                    <span className={`w-3 h-3 rounded ${m.color}`}></span> {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Tamaño Cuadrícula</label>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="text-[10px] text-slate-400">Ancho</label>
                  <input type="number" min={5} max={20} value={gridWidth}
                    onChange={e => setGridWidth(parseInt(e.target.value) || 12)}
                    className="w-full h-8 text-xs border border-slate-300 rounded px-2" />
                </div>
                <div className="flex-1">
                  <label className="text-[10px] text-slate-400">Alto</label>
                  <input type="number" min={5} max={20} value={gridHeight}
                    onChange={e => setGridHeight(parseInt(e.target.value) || 12)}
                    className="w-full h-8 text-xs border border-slate-300 rounded px-2" />
                </div>
              </div>
              <button onClick={aplicarCuadricula} className="mt-1 w-full h-7 text-xs font-bold bg-blue-500 hover:bg-blue-600 text-white rounded">
                <i className="fas fa-sync mr-1"></i> Aplicar Cuadrícula
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Acciones</label>
              <button onClick={limpiarMapa} className="w-full h-8 text-xs font-bold bg-red-500 hover:bg-red-600 text-white rounded mb-1">
                <i className="fas fa-trash mr-1"></i> Limpiar Todo
              </button>
              <button onClick={autoNumerar} className="w-full h-8 text-xs font-bold bg-emerald-500 hover:bg-emerald-600 text-white rounded">
                <i className="fas fa-sort-numeric-down mr-1"></i> Auto-numerar
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Leyenda</label>
              <div className="space-y-1 text-xs">
                {Object.entries(CELL_TYPES).map(([key, val]) => (
                  <div key={key} className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded" style={{ background: val.color }}></span>
                    <span className="text-slate-600">{val.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex border-b border-slate-200 bg-slate-100 shrink-0">
              {Array.from({ length: numPisos }, (_, i) => (
                <button key={i} onClick={() => setCurrentPiso(i)}
                  className={`px-5 py-2.5 text-xs font-bold border-b-2 transition-colors ${currentPiso === i ? 'border-blue-500 text-blue-600 bg-white' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
                  <i className="fas fa-layer-group mr-1.5"></i> Piso {i + 1}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-auto p-4 bg-white">
              <div ref={canvasRef} className="min-h-[300px]"></div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 shrink-0 bg-slate-50">
          <button onClick={onClose} className="px-5 py-2 border border-slate-300 text-slate-600 rounded-lg hover:bg-slate-100 text-sm font-bold">
            <i className="fas fa-times mr-2"></i>Cancelar
          </button>
          <button onClick={guardarMapa} disabled={saving} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white rounded-lg text-sm font-bold shadow-sm flex items-center gap-2">
            {saving ? <><i className="fas fa-spinner fa-spin"></i>Guardando...</> : <><i className="fas fa-save"></i>Guardar Configuración</>}
          </button>
        </div>
      </div>
    </div>
  );
};

export default MapaAsientosModal;

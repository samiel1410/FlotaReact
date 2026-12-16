import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizarConfigAsientos,
  configsAsientosIguales,
  contarAsientosConfig,
  etiquetaPlantilla,
  buscarPlantillaPorNombre,
  buscarPlantillaSimilar,
  resolverPlantillaParaMapa,
} from '../src/pages/Buses/utils/mapaAsientosUtils.js';

const crearConfig = ({ gridWidth = 12, gridHeight = 7, asientos = 39 } = {}) => {
  const piso = {};
  for (let i = 1; i <= asientos; i++) {
    piso[`mc_1_${Math.floor((i - 1) / 4)}_${(i - 1) % 4}`] = { tipo: 'asiento', numero: String(i) };
  }
  return { gridWidth, gridHeight, pisos: [piso] };
};

test('la configuración conserva el alto 7 de la cuadrícula y normaliza claves cell_', () => {
  const config = normalizarConfigAsientos({
    gridWidth: 12,
    gridHeight: 7,
    pisos: [{ cell_1_2_3: { numero: '1', tipo: 'asiento' } }],
  });
  assert.equal(config.gridWidth, 12);
  assert.equal(config.gridHeight, 7);
  assert.deepEqual(config.pisos[0], { mc_1_2_3: { numero: '1', tipo: 'asiento' } });
});

test('dos mapas 12×7 y 12×12 con los mismos asientos no son iguales', () => {
  const horizontal = crearConfig({ gridHeight: 7 });
  const vertical = crearConfig({ gridHeight: 12 });
  assert.equal(configsAsientosIguales(horizontal, crearConfig({ gridHeight: 7 })), true);
  assert.equal(configsAsientosIguales(horizontal, vertical), false);
});

test('un bus modificado a 12×7 no queda vinculado a una plantilla 12×12', () => {
  const plantillaVieja = { id: 11, nombre: '39AsintosHo', config: crearConfig({ gridHeight: 12 }) };
  const mapaBus = crearConfig({ gridHeight: 7 });
  assert.equal(resolverPlantillaParaMapa(mapaBus, plantillaVieja.id, [plantillaVieja]), null);
});

test('un bus que coincide con la plantilla 12×7 sí conserva el vínculo', () => {
  const plantillaNueva = { id: 16, nombre: '39AsientosHo', config: crearConfig({ gridHeight: 7 }) };
  const mapaBus = crearConfig({ gridHeight: 7 });
  assert.equal(resolverPlantillaParaMapa(mapaBus, plantillaNueva.id, [plantillaNueva]), 16);
  assert.equal(resolverPlantillaParaMapa(mapaBus, null, [plantillaNueva]), null);
  assert.equal(resolverPlantillaParaMapa(mapaBus, 99, [plantillaNueva]), null);
});

test('la búsqueda exacta ignora mayúsculas, espacios y acentos', () => {
  const plantillas = [{ id: 16, nombre: '39AsientosHo', config: crearConfig() }];
  assert.equal(buscarPlantillaPorNombre(' 39 asientos ho ', plantillas)?.id, 16);
});

test('detecta nombres casi idénticos para ofrecer reemplazar en vez de duplicar', () => {
  const plantillas = [
    { id: 11, nombre: '39AsintosHo', config: crearConfig({ gridHeight: 12 }) },
    { id: 12, nombre: '40AsientoHo', config: crearConfig({ gridHeight: 12, asientos: 40 }) },
    { id: 5, nombre: '39Asientos', config: crearConfig({ gridHeight: 12 }) },
    { id: 9, nombre: '38AsientosHo', config: crearConfig({ gridHeight: 7, asientos: 38 }) },
  ];
  assert.equal(buscarPlantillaSimilar('39AsientosHo', plantillas)?.id, 11);
  assert.equal(buscarPlantillaSimilar('40AsientosHo', plantillas)?.id, 12);
  assert.equal(buscarPlantillaSimilar('39AsientosHo', [plantillas[2]]), null);
  assert.equal(buscarPlantillaSimilar('39AsientosHo', [plantillas[3]]), null);
  assert.equal(buscarPlantillaSimilar('39AsintosHo', [plantillas[0]]), null);
});

test('la etiqueta muestra cantidad de asientos y tamaño de cuadrícula', () => {
  const plantilla = { id: 16, nombre: '39AsientosHo', config: crearConfig({ gridHeight: 7 }) };
  assert.equal(contarAsientosConfig(plantilla.config), 39);
  assert.equal(etiquetaPlantilla(plantilla), '39AsientosHo (39 asientos · 12×7)');
});

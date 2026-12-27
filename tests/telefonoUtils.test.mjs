import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarTelefono } from '../src/utils/telefonoUtils.js';

test('normalizarTelefono devuelve vacío para teléfonos de relleno', () => {
  for (const relleno of ['0', '00', '0000000000', '0999999999', '9999999999', '099999999', '0900000000', 'null', 'undefined', 'N/A', '', null, undefined]) {
    assert.equal(normalizarTelefono(relleno), '', `debería descartar ${JSON.stringify(relleno)}`);
  }
});

test('normalizarTelefono conserva un celular real solo con dígitos', () => {
  assert.equal(normalizarTelefono('0987242968'), '0987242968');
  assert.equal(normalizarTelefono('098-724-2968'), '0987242968');
  assert.equal(normalizarTelefono(' 0987242968 '), '0987242968');
  assert.equal(normalizarTelefono(987242968), '987242968');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { claveCajaBono, normalizarCajasBono } from '../src/utils/cajasBonoUtils.js';

test('bonos: la UI solo muestra una caja de Boletería y una de Encomiendas', () => {
  const cajas = [
    { modulo: 'CAJA_BOLETERIA', id_caja: 12, label: 'Caja Boletería #12' },
    { modulo: 'CAJA_BOLETERIA', id_caja: 15, label: 'Caja Boletería #15' },
    { modulo: 'CAJA_NOTA_VENTA', id_caja: 3, label: 'Caja Notas de Venta #3' },
    { modulo: 'CAJA_ENCOMIENDAS', id_caja: 8, label: 'Caja Encomiendas #8' },
  ];
  const resultado = normalizarCajasBono(cajas);
  assert.deepEqual(resultado.map((c) => c.label), ['Caja Boletería #12', 'Caja Encomiendas #8']);
});

test('bonos: si la oficina solo tiene Boletería abierta se queda con esa caja', () => {
  const resultado = normalizarCajasBono([
    { modulo: 'CAJA_BOLETERIA', id_caja: 4, label: 'Caja Boletería #4' },
    { modulo: 'CAJA_NOTA_VENTA', id_caja: 7, label: 'Caja Notas de Venta #7' },
  ]);
  assert.deepEqual(resultado.map((c) => c.label), ['Caja Boletería #4']);
  assert.equal(normalizarCajasBono(undefined).length, 0);
});

test('bonos: la clave distingue cajas con el mismo id en tablas distintas', () => {
  const boleteria = { modulo: 'CAJA_BOLETERIA', id_caja: 1 };
  const encomiendas = { modulo: 'CAJA_ENCOMIENDAS', id_caja: 1 };
  assert.notEqual(claveCajaBono(boleteria), claveCajaBono(encomiendas));
});

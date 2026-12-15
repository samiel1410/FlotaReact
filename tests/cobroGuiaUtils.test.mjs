import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluarCobroGuia,
  redondearCentavos,
  TOLERANCIA_COBRO_GUIA,
} from '../src/utils/cobroGuiaUtils.js';

test('una factura de 19.00 pagada con 18.999999999999996 figura como cobrada', () => {
  assert.deepEqual(evaluarCobroGuia('19.00', 18.999999999999996), {
    cobrada: true,
    saldoPendiente: 0,
  });
});

test('el total y la suma con el mismo valor double se consideran pagados', () => {
  assert.equal(evaluarCobroGuia(18.999999999999996, 18.999999999999996).cobrada, true);
});

test('un pago parcial real sigue teniendo saldo pendiente redondeado a centavos', () => {
  assert.deepEqual(evaluarCobroGuia('19.00', 18.99), {
    cobrada: false,
    saldoPendiente: 0.01,
  });
});

test('una guía sin pagos mantiene el total como saldo pendiente', () => {
  assert.deepEqual(evaluarCobroGuia(19, 0), {
    cobrada: false,
    saldoPendiente: 19,
  });
});

test('una guía sin valor no tiene nada por cobrar', () => {
  assert.deepEqual(evaluarCobroGuia(0, 0), {
    cobrada: true,
    saldoPendiente: 0,
  });
});

test('la tolerancia es de un milésimo de dólar', () => {
  assert.equal(evaluarCobroGuia(10, 10 - TOLERANCIA_COBRO_GUIA).cobrada, true);
  assert.equal(evaluarCobroGuia(10, 10 - TOLERANCIA_COBRO_GUIA - 0.0001).cobrada, false);
});

test('redondearCentavos elimina residuos de punto flotante', () => {
  assert.equal(redondearCentavos(18.999999999999996), 19);
  assert.equal(redondearCentavos('19.00'), 19);
  assert.equal(redondearCentavos(1.005), 1.01);
});

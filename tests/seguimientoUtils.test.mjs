import test from 'node:test';
import assert from 'node:assert/strict';
import {
  esEstadoEntregado,
  esEstadoIngresoOficina,
  esSuperAdminUsuario,
  puedeDarDeBajaIngresoOficina,
} from '../src/pages/Seguimiento/seguimientoUtils.js';

const superAdmin = { rol_usuario: 5 };
const oficinista = { rol_usuario: 1 };
const registroIngreso = { estado_seguimiento: 2 };

test('solo reconoce como Super Administrador al rol 5 o is_super_admin', () => {
  assert.equal(esSuperAdminUsuario(superAdmin), true);
  assert.equal(esSuperAdminUsuario({ rol: '5' }), true);
  assert.equal(esSuperAdminUsuario({ is_super_admin: true }), true);
  assert.equal(esSuperAdminUsuario(oficinista), false);
  assert.equal(esSuperAdminUsuario(null), false);
});

test('el Super Administrador puede dar de baja un ingreso a oficina no entregado', () => {
  assert.equal(
    puedeDarDeBajaIngresoOficina({ user: superAdmin, record: registroIngreso }),
    true
  );
});

test('un usuario que no es Super Administrador no puede dar de baja el ingreso a oficina', () => {
  assert.equal(
    puedeDarDeBajaIngresoOficina({ user: oficinista, record: registroIngreso }),
    false
  );
});

test('no se da de baja un ingreso si la guía ya fue entregada o está anulada', () => {
  assert.equal(
    puedeDarDeBajaIngresoOficina({ user: superAdmin, record: registroIngreso, guiaEntregada: true }),
    false
  );
  assert.equal(
    puedeDarDeBajaIngresoOficina({ user: superAdmin, record: registroIngreso, guiaAnulada: true }),
    false
  );
});

test('la baja de ingreso a oficina no aplica a notas de venta ni a otros estados', () => {
  assert.equal(
    puedeDarDeBajaIngresoOficina({ user: superAdmin, record: registroIngreso, isNotaVenta: true }),
    false
  );
  assert.equal(
    puedeDarDeBajaIngresoOficina({ user: superAdmin, record: { estado_seguimiento: 3 } }),
    false
  );
});

test('los estados de entrega e ingreso a oficina se identifican sin ambigüedad', () => {
  assert.equal(esEstadoEntregado('3'), true);
  assert.equal(esEstadoEntregado('10'), true);
  assert.equal(esEstadoEntregado('2'), false);
  assert.equal(esEstadoIngresoOficina('2'), true);
  assert.equal(esEstadoIngresoOficina('3'), false);
});

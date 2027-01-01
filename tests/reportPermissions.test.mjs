import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PERMISSIONS,
  aplicarAlias,
  construirPayloadPermisos,
  normalizarPermisos,
} from '../src/config/permisos.js';
import { REPORTES_CATALOGO } from '../src/config/reportesCatalogo.js';

test('each report has a unique, configurable permission', () => {
  const permissions = REPORTES_CATALOGO.map((report) => report.permission);
  assert.equal(new Set(permissions).size, permissions.length);
  assert.ok(REPORTES_CATALOGO.every((report) => report.to && report.formatos.length > 0));
  assert.ok(REPORTES_CATALOGO.every((report) =>
    report.permission.split('.')[0] === 'reportes' &&
    Object.hasOwn(ALL_PERMISSIONS.reportes.permisos, report.permission.split('.')[1])
  ));
});

test('legacy general report access stays available until specific report settings exist', () => {
  const legacy = normalizarPermisos({ reportes: { reportes: true } });

  assert.ok(REPORTES_CATALOGO
    .filter((report) => report.grupo === 'centro')
    .every((report) => legacy.reportes[report.permission.split('.')[1]] === true));
  assert.equal(legacy.reportes.viajes_despachados, false);
});

test('an explicit report denial takes precedence over legacy permissions', () => {
  const permissions = aplicarAlias({
    reportes: { reportes: true, guias: false },
    dashboard: { ranking_ventas: true },
    viajes: { cierre_viajes: true },
  });

  assert.equal(permissions.reportes.guias, false);
  assert.equal(permissions.reportes.ranking_boleteria, true);
  assert.equal(permissions.reportes.ranking_encomiendas, true);
  assert.equal(permissions.reportes.ranking_buses, true);
  assert.equal(permissions.reportes.cierre_viajes_boleteria, true);
});

test('changing the socio report permission does not change access to the socios module', () => {
  const original = { buseros: { gestion_buseros: true } };
  const permissions = normalizarPermisos(original);
  permissions.reportes.ventas_descuentos_socio = false;

  const saved = construirPayloadPermisos(original, permissions);
  assert.equal(saved.reportes.ventas_descuentos_socio, false);
  assert.equal(saved.buseros.gestion_buseros, true);
});

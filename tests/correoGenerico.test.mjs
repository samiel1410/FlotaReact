import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CORREO_GENERICO_DEFAULTS,
  esCorreoGenerico,
  generarCorreoGenerico,
  normalizarConfigCorreoGenerico,
} from '../src/utils/correoGenerico.js';

test('genera el correo con el prefijo y dominio por defecto', () => {
  assert.equal(
    generarCorreoGenerico({ identificacion: '1712345678' }),
    `cliente1712345678@${CORREO_GENERICO_DEFAULTS.dominio}`
  );
});

test('normaliza pasaportes alfanuméricos y usa la configuración personalizada', () => {
  assert.equal(
    generarCorreoGenerico({ identificacion: 'ab-1234 X', prefijo: 'Usuario', dominio: '@MiEmpresa.com.ec' }),
    'usuarioab1234x@miempresa.com.ec'
  );
});

test('no genera correo sin identificación ni con dominio inválido', () => {
  assert.equal(generarCorreoGenerico({ identificacion: '' }), '');
  assert.equal(generarCorreoGenerico({ identificacion: '1712345678', dominio: 'sin-punto' }), '');
  assert.equal(generarCorreoGenerico({ identificacion: '1712345678', dominio: 'dominio..com' }), '');
});

test('reconoce los correos generados y no confunde correos reales', () => {
  const cfg = { correo_generico_prefijo: 'cliente', correo_generico_dominio: 'flotapelileo.com.ec' };
  assert.equal(esCorreoGenerico('cliente1712345678@flotapelileo.com.ec', cfg), true);
  assert.equal(esCorreoGenerico('maria@gmail.com', cfg), false);
  assert.equal(esCorreoGenerico('cliente1712345678@otrodominio.com', cfg), false);
  assert.equal(esCorreoGenerico('cliente@flotapelileo.com.ec', cfg), false);
});

test('normaliza la configuración con valores seguros por defecto', () => {
  assert.deepEqual(normalizarConfigCorreoGenerico({}), {
    habilitado: false,
    prefijo: 'cliente',
    dominio: 'flotapelileo.com.ec',
  });
  assert.deepEqual(normalizarConfigCorreoGenerico({
    correo_generico_habilitado: 1,
    correo_generico_prefijo: 'CLIENTE.',
    correo_generico_dominio: 'flota.gob.ec',
  }), {
    habilitado: true,
    prefijo: 'cliente',
    dominio: 'flota.gob.ec',
  });
});

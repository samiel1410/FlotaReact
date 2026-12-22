import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validarCorreo,
  describirCorreo,
  clasificarCorreosGuia,
} from '../src/utils/emailValidation.js';

test('rechaza los placeholders legacy de boletería y clientes', () => {
  for (const correo of [
    'sn@gmail.com',
    'SN@GMAIL.COM',
    'sncliente@flotapelileo.com.ec',
    'sncliente@flotapelileo.com',
    'sncliente@pelileo.com',
    'sn@hotmail.com',
    'sn@mail.com',
    'sncliente@gmail.com',
    'sincorreo@gmail.com',
  ]) {
    const resultado = validarCorreo(correo);
    assert.equal(resultado.valido, false, correo);
    assert.equal(resultado.codigo, 'CORREO_PLACEHOLDER', correo);
  }
});

test('rechaza los correos genéricos generados por el sistema', () => {
  for (const correo of [
    'cliente1500906761@flotapelileo.com.ec',
    'clienteyd2940898@flotapelileo.com.ec',
    'cliente999@flotapelileo.com',
  ]) {
    const resultado = validarCorreo(correo);
    assert.equal(resultado.valido, false, correo);
    assert.equal(resultado.codigo, 'CORREO_GENERICO', correo);
  }
});

test('rechaza correos escritos con el teclado que pasan la sintaxis', () => {
  for (const correo of [
    'dsfds@gmail.com',
    'safds@gmail.com',
    'sm@gmail.com',
    'am@gmail.com',
    'aa@gmail.com',
    'joisedfgdfg@gmail.com',
    'sss@gmail.com',
  ]) {
    const resultado = validarCorreo(correo);
    assert.equal(resultado.valido, false, correo);
    assert.equal(resultado.codigo, 'CORREO_SOSPECHOSO', correo);
  }
});

test('no bloquea correos reales de clientes ni dominios corporativos', () => {
  for (const correo of [
    'persona@gmail.com',
    'melanie_3@hotmail.es',
    'vallejo1may@gmail.com',
    'mdcrys@gmail.com',
    'jccm00@gmail.com',
    'juan.perez+tag@empresa.com.ec',
    'sneider@gmail.com',
    'cliente123@otrodominio.com.ec',
    'flor.wer@gmail.com',
  ]) {
    const resultado = validarCorreo(correo);
    assert.equal(resultado.valido, true, `${correo}: ${resultado.codigo}`);
  }
});

test('mantiene la deteccion de dominios mal escritos y sugerencias', () => {
  const resultado = validarCorreo('edgar2023arreaga@gamail.com');
  assert.equal(resultado.valido, false);
  assert.equal(resultado.codigo, 'POSIBLE_ERROR_DOMINIO');
  assert.equal(resultado.sugerencia, 'edgar2023arreaga@gmail.com');
  assert.match(describirCorreo(resultado), /edgar2023arreaga@gmail\.com/);
});

test('las guías marcan como inválidos los placeholders', () => {
  const clasificacion = clasificarCorreosGuia({
    correo_cliente_emisor: 'sn@gmail.com',
    correo_cliente_receptor: 'persona@gmail.com',
  });
  assert.equal(clasificacion.alerta, true);
  assert.equal(clasificacion.correosInvalidos.length, 1);
  assert.equal(clasificacion.correosInvalidos[0].rol, 'REMITENTE');
});

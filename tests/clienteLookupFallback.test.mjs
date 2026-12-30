import test from 'node:test';
import assert from 'node:assert/strict';
import { obtenerConRespaldoPrincipal } from '../src/services/clienteLookupFallback.js';

test('usa la base principal si el directorio central falla y allí existe el cliente', async () => {
  const cliente = {
    identificacion_cliente: '1712345678',
    nombre_cliente: 'CLIENTE LOCAL',
  };
  const errorCentral = new Error('API central no disponible');

  const respuesta = await obtenerConRespaldoPrincipal(
    async () => {
      throw errorCentral;
    },
    async () => cliente,
  );

  assert.deepEqual(respuesta, {
    success: true,
    total: 1,
    data: [cliente],
    fuente: 'base-principal',
  });
});

test('conserva el error central si el cliente tampoco existe en la base principal', async () => {
  const errorCentral = new Error('API central no disponible');

  await assert.rejects(
    obtenerConRespaldoPrincipal(
      async () => {
        throw errorCentral;
      },
      async () => null,
    ),
    (error) => error === errorCentral,
  );
});

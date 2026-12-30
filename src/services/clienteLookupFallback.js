export const obtenerConRespaldoPrincipal = async (consultarCentral, buscarPrincipal) => {
  try {
    return await consultarCentral();
  } catch (error) {
    const cliente = await buscarPrincipal();
    if (!cliente) throw error;

    console.warn('[clientes] API central no disponible; se usa la base principal.');
    return { success: true, total: 1, data: [cliente], fuente: 'base-principal' };
  }
};

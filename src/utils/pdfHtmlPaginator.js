/**
 * Divide el HTML de un reporte en páginas independientes para convertirlo a PDF
 * en el navegador con html2canvas + jsPDF.
 *
 * html2canvas falla (genera un PDF en blanco) cuando el contenedor supera el
 * tamaño máximo de canvas del navegador. En lugar de rasterizar todo el reporte
 * de una vez, se separan las filas de las tablas en bloques que caben en una
 * página A4 y luego se dibuja cada página por separado.
 */

const DIMENSIONES = {
  portrait: { ancho: 794, alto: 794 * (297 / 210) },
  landscape: { ancho: 1120, alto: 1120 * (210 / 297) },
};

const esElemento = (nodo) => nodo && nodo.nodeType === 1;

const serializarNodos = (nodos) => {
  const contenedor = document.createElement('div');
  nodos.forEach((nodo) => contenedor.appendChild(nodo.cloneNode(true)));
  return contenedor.innerHTML;
};

const crearPaginaHtml = (headHtml, nodos) => (
  `<!DOCTYPE html><html><head><meta charset="UTF-8">${headHtml}</head><body>${serializarNodos(nodos)}</body></html>`
);

const dividirTabla = (tabla, medir, maxAlto, crearNodo = null) => {
  const tbody = Array.from(tabla.children).find((hijo) => hijo.tagName === 'TBODY');
  if (!tbody) return null;
  const filas = Array.from(tbody.children).filter((hijo) => hijo.tagName === 'TR');
  if (filas.length === 0) return null;

  const crearTablaConFilas = (filasSeleccionadas) => {
    const tablaClon = tabla.cloneNode(false);
    Array.from(tabla.children).forEach((hijo) => {
      if (hijo.tagName !== 'TBODY') tablaClon.appendChild(hijo.cloneNode(true));
    });
    const tbodyClon = tbody.cloneNode(false);
    filasSeleccionadas.forEach((fila) => tbodyClon.appendChild(fila.cloneNode(true)));
    tablaClon.appendChild(tbodyClon);
    return crearNodo ? crearNodo(tablaClon) : tablaClon;
  };

  const fragmentos = [];
  let inicio = 0;
  while (inicio < filas.length) {
    const restantes = filas.length - inicio;
    let cantidad = Math.min(restantes, Math.max(1, Math.floor(maxAlto / 24)));

    // Ajusta la cantidad de filas hasta que el bloque quepa en una página.
    let alto = medir([crearTablaConFilas(filas.slice(inicio, inicio + cantidad))]);
    if (alto <= maxAlto) {
      while (cantidad < restantes) {
        const siguiente = medir([crearTablaConFilas(filas.slice(inicio, inicio + cantidad + 1))]);
        if (siguiente > maxAlto) break;
        cantidad += 1;
      }
    } else {
      while (cantidad > 1) {
        cantidad -= 1;
        alto = medir([crearTablaConFilas(filas.slice(inicio, inicio + cantidad))]);
        if (alto <= maxAlto) break;
      }
    }

    fragmentos.push(crearTablaConFilas(filas.slice(inicio, inicio + cantidad)));
    inicio += cantidad;
  }
  return fragmentos;
};

const buscarTablasSuperiores = (elemento) => (
  Array.from(elemento.querySelectorAll('table')).filter((tabla) => {
    const contenedor = tabla.parentElement;
    return !(contenedor && contenedor.closest('table'));
  })
);

export function paginarHtmlEnPaginas(html, orientation = 'portrait') {
  const htmlTexto = String(html || '');
  if (typeof DOMParser === 'undefined' || !htmlTexto.trim()) return [htmlTexto];

  const medidas = orientation === 'landscape' ? DIMENSIONES.landscape : DIMENSIONES.portrait;
  const maxAlto = Math.floor(medidas.alto) - 4;

  const documento = new DOMParser().parseFromString(htmlTexto, 'text/html');
  // Los botones/avisos de la vista previa no deben salir en el PDF.
  Array.from(documento.querySelectorAll('.no-print')).forEach((nodo) => nodo.remove());
  const headHtml = documento.head ? documento.head.innerHTML : '';
  const nodosBody = Array.from(documento.body ? documento.body.childNodes : []).filter((nodo) => (
    esElemento(nodo) || (nodo.nodeType === 3 && nodo.textContent.trim())
  ));

  const medidor = document.createElement('div');
  medidor.style.cssText = `position:fixed;left:-9999px;top:0;width:${medidas.ancho}px;background:#ffffff;visibility:hidden;pointer-events:none;z-index:-1000;`;
  document.body.appendChild(medidor);

  const medir = (nodos) => {
    medidor.innerHTML = crearPaginaHtml(headHtml, nodos);
    return medidor.scrollHeight;
  };

  try {
    const unidades = [];
    nodosBody.forEach((nodo) => {
      if (!esElemento(nodo)) {
        unidades.push([nodo.cloneNode(true)]);
        return;
      }

      if (nodo.tagName === 'TABLE') {
        const fragmentos = dividirTabla(nodo, medir, maxAlto);
        if (fragmentos && fragmentos.length > 0) {
          fragmentos.forEach((fragmento) => unidades.push([fragmento]));
          return;
        }
        unidades.push([nodo.cloneNode(true)]);
        return;
      }

      if (medir([nodo.cloneNode(true)]) <= maxAlto) {
        unidades.push([nodo.cloneNode(true)]);
        return;
      }

      const tablas = buscarTablasSuperiores(nodo);
      if (tablas.length === 1) {
        const tabla = tablas[0];
        const fragmentos = dividirTabla(tabla, medir, maxAlto, (tablaFragmento) => {
          const bloqueClon = nodo.cloneNode(true);
          const tablaClon = buscarTablasSuperiores(bloqueClon)[0];
          if (tablaClon) tablaClon.replaceWith(tablaFragmento);
          return bloqueClon;
        });
        if (fragmentos && fragmentos.length > 0) {
          fragmentos.forEach((fragmento) => unidades.push([fragmento]));
          return;
        }
      }

      unidades.push([nodo.cloneNode(true)]);
    });

    const paginas = [];
    let paginaActual = [];
    unidades.forEach((unidad) => {
      if (paginaActual.length === 0) {
        paginaActual = unidad.slice();
        return;
      }
      const candidata = paginaActual.concat(unidad);
      if (medir(candidata) > maxAlto) {
        paginas.push(paginaActual);
        paginaActual = unidad.slice();
      } else {
        paginaActual = candidata;
      }
    });
    if (paginaActual.length > 0) paginas.push(paginaActual);

    return paginas.map((nodos) => crearPaginaHtml(headHtml, nodos));
  } finally {
    medidor.remove();
  }
}

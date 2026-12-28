import { useCallback, useEffect, useState } from 'react';

const getAuthToken = () => {
  try {
    return sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token') || '';
  } catch {
    return '';
  }
};

const isSameOriginUrl = (url) => {
  try {
    return new URL(url, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
};

const extraerMensajeError = async (res) => {
  const fallback = `No se pudo generar el documento (HTTP ${res.status})`;
  try {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      return data.mensaje || data.message || data.error || fallback;
    }
    const text = (await res.text()).trim();
    if (text && !text.startsWith('<')) return text.slice(0, 200);
  } catch {
    // La respuesta de error no era JSON ni texto legible.
  }
  return fallback;
};

/**
 * Descarga un documento PDF protegido enviando el JWT en Authorization y lo
 * expone como blob URL para un iframe. Así los modales no dependen solo de la
 * cookie de sesión PHP (que puede perderse por el GC de PHP/Plesk).
 * Las URLs blob/data y las de otro origen se devuelven tal cual.
 */
export const usePdfBlobUrl = (sourceUrl) => {
  const [resultado, setResultado] = useState({ key: null, url: null, error: null });
  const [retryCount, setRetryCount] = useState(0);

  const esUrlDirecta = !sourceUrl || /^(blob:|data:|about:)/i.test(sourceUrl) || !isSameOriginUrl(sourceUrl);
  const key = `${retryCount}::${sourceUrl || ''}`;
  const loading = !esUrlDirecta && resultado.key !== key;
  const url = esUrlDirecta ? (sourceUrl || null) : (resultado.key === key ? resultado.url : null);
  const error = esUrlDirecta ? null : (resultado.key === key ? resultado.error : null);

  useEffect(() => {
    if (esUrlDirecta) return undefined;

    const controller = new AbortController();
    let objectUrl = null;
    let cancelled = false;

    const cargar = async () => {
      try {
        const token = getAuthToken();
        const headers = { Accept: 'application/pdf, application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;

        const res = await fetch(sourceUrl, {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers,
          signal: controller.signal,
        });

        if (!res.ok) throw new Error(await extraerMensajeError(res));

        const blob = await res.blob();
        const tipo = (blob.type || '').toLowerCase();
        const esPdf = tipo.includes('pdf') || (await blob.slice(0, 5).text()) === '%PDF-';
        if (!esPdf) {
          let mensaje = 'El servidor no devolvió un documento PDF';
          try {
            const data = JSON.parse(await blob.text());
            mensaje = data.mensaje || data.message || data.error || mensaje;
          } catch {
            // La respuesta no era JSON.
          }
          throw new Error(mensaje);
        }

        objectUrl = URL.createObjectURL(
          tipo.includes('pdf') ? blob : new Blob([blob], { type: 'application/pdf' })
        );
        if (!cancelled) setResultado({ key, url: objectUrl, error: null });
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
          objectUrl = null;
        }
        setResultado({
          key,
          url: null,
          error: err?.message || 'No se pudo cargar el documento',
        });
      }
    };

    cargar();

    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [esUrlDirecta, key, sourceUrl]);

  const retry = useCallback(() => setRetryCount((n) => n + 1), []);
  return { url, loading, error, retry };
};

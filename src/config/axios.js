import axios from 'axios';
import { CONFIG } from './env';

// Crear una instancia principal para las llamadas al backend (rutas protegidas)
export const api = axios.create({
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// El formato form-urlencoded solo aplana valores primitivos. Si el payload
// trae arreglos u objetos anidados (cuotas, ids de buses, lotes) hay que
// enviarlo como JSON o se serializa como "[object Object]".
const tieneValoresComplejos = (data) => Object.values(data).some(
  (valor) => Array.isArray(valor)
    || (valor !== null && typeof valor === 'object' && !(valor instanceof Date))
);

const puedeIrComoFormulario = (config) => (
  config.method === 'post'
  && !config.jsonBody
  && config.data
  && typeof config.data === 'object'
  && !(config.data instanceof FormData)
  && !(config.data instanceof URLSearchParams)
  && !tieneValoresComplejos(config.data)
);

// Interceptor de Request: Agrega dinámicamente la baseURL y el Token
api.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const backendUrl = CONFIG.API_URL; // Dinámico
    
    // Si la llamada no es absoluta (no empieza con http), añadir el baseURL
    if (backendUrl && !config.url.startsWith('http')) {
        config.baseURL = backendUrl;
    }

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
      try {
        const now = String(Date.now());
        localStorage.setItem('last_activity_time', now);
        sessionStorage.setItem('last_activity_time', now);
      } catch (e) {}
    }

    // ExtJS classic style: POST requests send data as form-urlencoded
    if (puedeIrComoFormulario(config)) {
      config.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      const params = new URLSearchParams();
      for (const key in config.data) {
        if (config.data[key] !== undefined && config.data[key] !== null) {
          params.append(key, config.data[key]);
        }
      }
      config.data = params;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// ===========================
// Gestión Global de Errores
// ===========================

// Evento personalizado para mostrar notificaciones toast desde cualquier parte
export const errorEventBus = new EventTarget();

// Función auxiliar para despachar errores como eventos globales
function dispatchError(error) {
  const errorInfo = extractErrorInfo(error);
  errorEventBus.dispatchEvent(new CustomEvent('api-error', { detail: errorInfo }));
  return errorInfo;
}

// Extraer información útil del error de Axios
function extractErrorInfo(error) {
  const response = error.response;
  const config = error.config;

  // Error de timeout
  if (error.code === 'ECONNABORTED') {
    return {
      type: 'timeout',
      status: 0,
      message: 'La solicitud ha excedido el tiempo de espera. Verifique su conexión.',
      url: config?.url,
      method: config?.method?.toUpperCase(),
    };
  }

  // Error de red (no hubo respuesta del servidor)
  if (!response) {
    if (error.message === 'Network Error') {
      return {
        type: 'network',
        status: 0,
        message: 'Error de conexión. Verifique que el servidor esté disponible.',
        url: config?.url,
        method: config?.method?.toUpperCase(),
      };
    }
    return {
      type: 'unknown',
      status: 0,
      message: error.message || 'Error desconocido de red',
      url: config?.url,
      method: config?.method?.toUpperCase(),
    };
  }

  // Errores HTTP con respuesta del servidor
  const status = response.status;
  const serverMessage = response.data?.message || response.data?.error || response.data?.detalle;

  const errorMap = {
    400: { type: 'bad_request', message: serverMessage || 'Solicitud incorrecta. Verifique los datos ingresados.' },
    401: { type: 'unauthorized', message: 'Sesión expirada. Ingrese nuevamente al sistema.' },
    403: { type: 'forbidden', message: 'No tiene permisos para realizar esta acción.' },
    404: { type: 'not_found', message: serverMessage || 'Recurso no encontrado.' },
    409: { type: 'conflict', message: serverMessage || 'Conflicto con el estado actual del recurso.' },
    422: { type: 'validation', message: serverMessage || 'Error de validación en los datos enviados.' },
    429: { type: 'rate_limit', message: 'Demasiadas solicitudes. Espere un momento e intente nuevamente.' },
    500: { type: 'server', message: serverMessage || 'Error interno del servidor. Contacte al administrador.' },
    502: { type: 'bad_gateway', message: 'El servidor no está disponible temporalmente.' },
    503: { type: 'service_unavailable', message: 'Servicio no disponible. Intente más tarde.' },
  };

  const errorDef = errorMap[status] || {
    type: 'http_error',
    message: serverMessage || `Error HTTP ${status}`,
  };

  return {
    ...errorDef,
    status,
    url: config?.url,
    method: config?.method?.toUpperCase(),
    serverData: response.data,
  };
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const errorInfo = dispatchError(error);

    // Manejo especial para 401 o 403 con token expirado/inválido: cerrar sesión y redirigir
    const isTokenAuthError = errorInfo.status === 401 || (
      errorInfo.status === 403 && (
        String(error.response?.data?.mensaje || error.response?.data?.message || '').toLowerCase().includes('token') ||
        String(error.response?.data?.mensaje || error.response?.data?.message || '').toLowerCase().includes('expirado')
      )
    );

    if (isTokenAuthError) {
      console.error('[Auth] Sesión expirada o token inválido. Redirigiendo al login...');
      if (window.__socket) {
        try {
          window.__socket.disconnect();
          window.__socket = null;
        } catch (e) {}
      }
      try {
        sessionStorage.clear();
      } catch (e) {}
      [
        'auth_token',
        'refresh_token',
        'backend_url',
        'user_data',
        'user',
        'usuario',
        'db_name',
        'db_host',
        'db_user',
        'db_pass',
        'php_url',
        'empresa_data',
        'id_caja_global',
        'sistema_modo',
        'last_activity_time'
      ].forEach(k => {
        try { localStorage.removeItem(k); } catch (e) {}
      });

      try {
        Object.keys(localStorage)
          .filter(k => k.startsWith('login_as_') || k.startsWith('auth_') || k.startsWith('tenant_'))
          .forEach(k => localStorage.removeItem(k));
      } catch (e) {}

      try {
        const cookiesToClear = ['connect.sid', 'PHPSESSID', 'id_usuario', 'nombre_usuario', 'rol_usuario'];
        cookiesToClear.forEach(c => {
          document.cookie = `${c}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
        });
      } catch (e) {}

      const basePath = window.location.pathname.endsWith('/') ? window.location.pathname : window.location.pathname + '/';
      window.location.href = `${window.location.origin}${basePath}#/login`;
      window.location.reload();
    }

    // Log en consola para desarrollo (solo errores no manejados)
    if (errorInfo.status >= 500) {
      console.error(`[API Error] ${errorInfo.method} ${errorInfo.url} → ${errorInfo.status}:`, errorInfo.message);
    }

    return Promise.reject(error);
  }
);

// ─── DEDUPE DE GETs EN VUELO ─────────────────────────────────────────────────
// Varios componentes pueden pedir el mismo recurso al montar (p. ej. catálogos
// compartidos). Se comparte la misma promesa mientras la petición está en curso,
// sin cachear la respuesta: el siguiente ciclo vuelve a consultar el servidor.
// Las peticiones con AbortSignal (useListado) no se deduplican para no romper
// la cancelación.
const inFlightGets = new Map();

const stableParamsKey = (params) => {
  if (!params || typeof params !== 'object') return '';
  const normalize = (value) => {
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === 'object') {
      return Object.keys(value).sort().reduce((acc, k) => {
        acc[k] = normalize(value[k]);
        return acc;
      }, {});
    }
    return value;
  };
  try {
    return JSON.stringify(normalize(params));
  } catch {
    return String(params);
  }
};

const originalGet = api.get.bind(api);
api.get = (url, config = {}) => {
  if (!config || config.signal) return originalGet(url, config);

  const key = `${CONFIG.API_URL || ''}|${url}|${stableParamsKey(config.params)}`;
  const pending = inFlightGets.get(key);
  if (pending) return pending;

  const request = originalGet(url, config).finally(() => {
    inFlightGets.delete(key);
  });
  inFlightGets.set(key, request);
  return request;
};

// Instancia separada para auth, ya que va a otro servidor
export const authApi = axios.create({
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Auth URL
authApi.interceptors.request.use(config => {
  config.baseURL = CONFIG.AUTH_API_URL;
  return config;
});

// Instancia para búsqueda de clientes. Ya NO llama directo a clientesfp: pasa por el
// intermediario interno del backend (/clientes-externos) para no salir a la red externa.
export const clienteApi = axios.create({
  // La primera consulta de una cédula/RUC nueva tarda varios segundos porque el
  // servicio de clientes consulta al proveedor externo y luego lo cachea.
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

clienteApi.interceptors.request.use(config => {
  if (!config.url.startsWith('http')) {
    config.baseURL = `${CONFIG.API_URL || ''}/clientes-externos`;
  }
  const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Mensaje listo para mostrar cuando el directorio de clientes no responde:
// el proxy del backend devuelve 502 con `mensaje` cuando clientesfp está caído.
clienteApi.interceptors.response.use(
  (response) => response,
  (error) => {
    const data = error.response?.data;
    error.mensajeUsuario =
      data?.mensaje ||
      data?.message ||
      (error.code === 'ECONNABORTED'
        ? 'El directorio de clientes tardó demasiado en responder. Intente nuevamente.'
        : 'No se pudo contactar el directorio de clientes. Intente nuevamente en unos minutos.');
    return Promise.reject(error);
  }
);

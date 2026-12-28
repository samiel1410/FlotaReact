<?php
/**
 * Autenticación de la capa PHP legacy.
 *
 * Fuentes de identidad aceptadas (en este orden):
 *  1. Servicio-a-servicio: X-Internal-Key (INTERNAL_SYNC_KEY) + X-Tenant-Id.
 *  2. JWT Bearer (HS256) emitido por AuthService, con claim tenant_id.
 *  3. Sesión PHP establecida por login.php tras validar dicho JWT (cookie HttpOnly).
 *
 * El tenant SIEMPRE proviene del contexto autenticado; nunca de parámetros
 * de la petición (tenantId, db_name, cookies, etc.).
 */

if (!defined('PHP_AUTH_LOADED')) {
    define('PHP_AUTH_LOADED', true);

    /** Lee configuración desde variables de entorno o de un .env fuera del webroot. */
    function php_config($name, $default = null)
    {
        static $cache = [];
        if (array_key_exists($name, $cache)) return $cache[$name];

        $value = getenv($name);
        if ($value === false && isset($_SERVER[$name])) $value = $_SERVER[$name];
        if ($value === false && isset($_ENV[$name])) $value = $_ENV[$name];
        if ($value !== false && $value !== null && trim((string)$value) !== '') {
            return $cache[$name] = trim((string)$value);
        }

        // Archivo de secretos explícito (recomendado en producción):
        //   PHP_ENV_FILE=/ruta/fuera/del/webroot/php-secrets.env
        $files = [];
        $explicit = getenv('PHP_ENV_FILE');
        if (!$explicit) $explicit = getenv('PHP_SECRETS_FILE');
        if ($explicit) {
            $files[] = $explicit;
        }
        // Rutas automáticas fuera de los webroots de los dominios. En Plesk
        // el código puede estar en <vhost>/<dominio>/php o en
        // <vhost>/<dominio>/dist/php; se cubren ambos niveles.
        $bases = [dirname(__DIR__, 2)];
        $otraBase = dirname(__DIR__, 3);
        if ($otraBase && $otraBase !== $bases[0]) $bases[] = $otraBase;
        foreach ($bases as $base) {
            $files[] = $base . '/php-secrets.env';
        }
        // Compatibilidad con el despliegue existente (BackDescomprimido/.env hermano).
        foreach ($bases as $base) {
            $files[] = $base . '/BackDescomprimido/.env';
            $files[] = $base . '/Back/.env';
        }

        foreach ($files as $file) {
            if (!$file || !is_file($file) || !is_readable($file)) continue;
            $lines = @file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
            if (!$lines) continue;
            foreach ($lines as $line) {
                $line = trim($line);
                if ($line === '' || $line[0] === '#') continue;
                $pos = strpos($line, '=');
                if ($pos === false) continue;
                $k = trim(substr($line, 0, $pos));
                if ($k !== $name) continue;
                $v = trim(trim(substr($line, $pos + 1)), "\"'");
                if ($v !== '') return $cache[$name] = $v;
            }
        }

        return $cache[$name] = $default;
    }

    function php_base64url_decode($data)
    {
        $remainder = strlen($data) % 4;
        if ($remainder) $data .= str_repeat('=', 4 - $remainder);
        return base64_decode(strtr($data, '-_', '+/'), true);
    }

    /** Verifica un JWT HS256 (algoritmo fijo, firma en tiempo constante, exp/nbf). */
    function php_jwt_verify($token, $secret)
    {
        if (!is_string($token) || !$secret) return null;
        $parts = explode('.', $token);
        if (count($parts) !== 3) return null;
        list($h64, $p64, $s64) = $parts;
        $headerJson = php_base64url_decode($h64);
        $payloadJson = php_base64url_decode($p64);
        $signature = php_base64url_decode($s64);
        if ($headerJson === false || $payloadJson === false || $signature === false) return null;
        $header = json_decode($headerJson, true);
        $payload = json_decode($payloadJson, true);
        if (!is_array($header) || !is_array($payload)) return null;
        if (($header['alg'] ?? '') !== 'HS256') return null;
        $expected = hash_hmac('sha256', $h64 . '.' . $p64, $secret, true);
        if (!hash_equals($expected, $signature)) return null;
        $now = time();
        if (!isset($payload['exp']) || !is_numeric($payload['exp']) || $now >= (int)$payload['exp']) return null;
        if (isset($payload['nbf']) && is_numeric($payload['nbf']) && $now + 60 < (int)$payload['nbf']) return null;
        return $payload;
    }

    function php_bearer_token()
    {
        $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
        if (!$header && function_exists('apache_request_headers')) {
            $headers = apache_request_headers();
            if (is_array($headers)) {
                foreach ($headers as $k => $v) {
                    if (strcasecmp($k, 'Authorization') === 0) { $header = $v; break; }
                }
            }
        }
        if (preg_match('/^\s*Bearer\s+([A-Za-z0-9\-_\.]+)\s*$/i', (string)$header, $m)) return $m[1];
        return null;
    }

    function php_request_is_https()
    {
        return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    }

    /** Cookie HttpOnly con el JWT vigente: respaldo de la sesión PHP para PDFs. */
    function php_auth_cookie_name()
    {
        return 'flota_php_auth';
    }

    function php_set_auth_cookie($token, $exp)
    {
        if (headers_sent()) return;
        setcookie(php_auth_cookie_name(), (string)$token, [
            'expires' => (int)$exp,
            'path' => '/',
            'secure' => php_request_is_https(),
            'httponly' => true,
            'samesite' => 'Lax'
        ]);
    }

    function php_clear_auth_cookie()
    {
        if (headers_sent()) return;
        setcookie(php_auth_cookie_name(), '', [
            'expires' => time() - 42000,
            'path' => '/',
            'secure' => php_request_is_https(),
            'httponly' => true,
            'samesite' => 'Lax'
        ]);
    }

    function php_auth_session_from_payload($payload)
    {
        return [
            'tenant_id' => (int)$payload['tenant_id'],
            'user_id' => isset($payload['id_usuario_original'])
                ? (int)$payload['id_usuario_original']
                : (isset($payload['id']) ? (int)$payload['id'] : null),
            'rol' => $payload['rol_usuario'] ?? null,
            'exp' => (int)$payload['exp'],
            'username' => isset($payload['username']) ? (string)$payload['username'] : null
        ];
    }

    function php_session_start_secure()
    {
        if (session_status() === PHP_SESSION_ACTIVE) return;
        $https = php_request_is_https();
        // Alineado con la vigencia del JWT (24h): antes eran 8h y el GC de PHP/Plesk
        // podía borrar la sesión mientras la app seguía autenticada.
        $lifetime = 86400;
        ini_set('session.use_strict_mode', '1');
        ini_set('session.use_only_cookies', '1');
        ini_set('session.gc_maxlifetime', (string)$lifetime);
        session_set_cookie_params([
            'lifetime' => $lifetime,
            'path' => '/',
            'secure' => $https,
            'httponly' => true,
            'samesite' => 'Lax'
        ]);
        session_start();
    }

    function php_json_error($status, $message)
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['success' => false, 'mensaje' => $message]);
        exit;
    }

    function php_set_runtime_tenant($ctx)
    {
        // Cachés legacy de logos/logs leen estas claves de $_SESSION. Se fijan con
        // el tenant autenticado, nunca con parámetros del request.
        $_SESSION['tenantId'] = (string)$ctx['tenant_id'];
        if (!empty($ctx['user_id'])) $_SESSION['id_usuario'] = $ctx['user_id'];
    }

    /** Devuelve el contexto autenticado (o responde 401/403 y termina). */
    function php_require_auth()
    {
        if (!empty($GLOBALS['__php_auth_ctx'])) return $GLOBALS['__php_auth_ctx'];

        // 1) Llamada interna servicio-a-servicio
        $internalKey = $_SERVER['HTTP_X_INTERNAL_KEY'] ?? '';
        $expectedInternal = php_config('INTERNAL_SYNC_KEY');
        if ($internalKey !== '') {
            if (!$expectedInternal || !hash_equals((string)$expectedInternal, (string)$internalKey)) {
                php_json_error(403, 'Credencial interna inválida');
            }
            $tenantId = (int)($_SERVER['HTTP_X_TENANT_ID'] ?? 0);
            if ($tenantId <= 0) php_json_error(400, 'X-Tenant-Id requerido');
            $ctx = [
                'tenant_id' => $tenantId,
                'user_id' => isset($_SERVER['HTTP_X_USER_ID']) ? (int)$_SERVER['HTTP_X_USER_ID'] : null,
                'rol' => null,
                'via' => 'internal'
            ];
            php_set_runtime_tenant($ctx);
            return $GLOBALS['__php_auth_ctx'] = $ctx;
        }

        $secret = php_config('JWT_SECRET');
        if (!$secret) {
            error_log('[php-auth] JWT_SECRET no configurado');
            php_json_error(503, 'Servicio no configurado');
        }

        // 2) Bearer JWT (usuario o servicio emisor de tokens)
        $bearer = php_bearer_token();
        if ($bearer !== null) {
            $payload = php_jwt_verify($bearer, $secret);
            if (!$payload || empty($payload['tenant_id'])) php_json_error(401, 'Token inválido o expirado');
            $ctx = [
                'tenant_id' => (int)$payload['tenant_id'],
                'user_id' => isset($payload['id_usuario_original'])
                    ? (int)$payload['id_usuario_original']
                    : (isset($payload['id']) ? (int)$payload['id'] : null),
                'rol' => $payload['rol_usuario'] ?? null,
                'via' => 'jwt'
            ];
            php_set_runtime_tenant($ctx);
            return $GLOBALS['__php_auth_ctx'] = $ctx;
        }

        // 3) Sesión PHP (cookie HttpOnly establecida por login.php)
        php_session_start_secure();
        $auth = $_SESSION['auth'] ?? null;
        if (!is_array($auth) || empty($auth['tenant_id']) || empty($auth['exp']) || time() >= (int)$auth['exp']) {
            // 3b) Respaldo sin estado: login.php también deja el JWT en una cookie
            // HttpOnly. Si PHP/Plesk elimina el archivo de sesión (GC), la sesión se
            // reconstruye desde esa cookie mientras el token siga vigente.
            $authCookie = $_COOKIE[php_auth_cookie_name()] ?? null;
            $payloadCookie = is_string($authCookie) && $authCookie !== ''
                ? php_jwt_verify($authCookie, $secret)
                : null;
            if ($payloadCookie && !empty($payloadCookie['tenant_id']) && !empty($payloadCookie['exp'])) {
                $auth = php_auth_session_from_payload($payloadCookie);
                $_SESSION['auth'] = $auth;
            }
        }
        if (!is_array($auth) || empty($auth['tenant_id']) || empty($auth['exp']) || time() >= (int)$auth['exp']) {
            php_json_error(401, 'No autenticado');
        }
        $ctx = [
            'tenant_id' => (int)$auth['tenant_id'],
            'user_id' => $auth['user_id'] ?? null,
            'rol' => $auth['rol'] ?? null,
            'via' => 'session'
        ];
        php_set_runtime_tenant($ctx);
        return $GLOBALS['__php_auth_ctx'] = $ctx;
    }

    /** Credenciales MySQL del tenant, resueltas en el servidor (AuthService interno). */
    function php_tenant_credentials($tenantId)
    {
        static $cache = [];
        $tenantId = (int)$tenantId;
        if ($tenantId <= 0) return null;
        if (isset($cache[$tenantId])) return $cache[$tenantId];

        $base = rtrim((string)php_config('AUTH_SERVICE_URL', 'https://usuarioeasys.easysplus.com'), '/');
        $key = (string)php_config('INTERNAL_SYNC_KEY');
        if (!$base || !$key) {
            error_log('[php-auth] AUTH_SERVICE_URL o INTERNAL_SYNC_KEY no configurados');
            return null;
        }
        $url = $base . '/internal/tenant-db/' . $tenantId;
        $ca = php_config('PHP_CA_BUNDLE');

        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            $opts = [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 5,
                CURLOPT_CONNECTTIMEOUT => 3,
                CURLOPT_HTTPHEADER => ['Accept: application/json', 'X-Internal-Key: ' . $key],
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_SSL_VERIFYHOST => 2,
                CURLOPT_FOLLOWLOCATION => false
            ];
            if ($ca) $opts[CURLOPT_CAINFO] = $ca;
            curl_setopt_array($ch, $opts);
            $body = curl_exec($ch);
            $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $err = curl_error($ch);
            curl_close($ch);
            if ($body === false || $status !== 200) {
                error_log("[php-auth] No se pudieron obtener credenciales del tenant {$tenantId}: HTTP {$status} {$err}");
                return null;
            }
        } else {
            $ssl = ['verify_peer' => true, 'verify_peer_name' => true];
            if ($ca) $ssl['cafile'] = $ca;
            $ctx = stream_context_create([
                'http' => ['timeout' => 5, 'header' => "Accept: application/json\r\nX-Internal-Key: {$key}\r\n"],
                'ssl' => $ssl
            ]);
            $body = @file_get_contents($url, false, $ctx);
            if ($body === false) {
                error_log("[php-auth] No se pudieron obtener credenciales del tenant {$tenantId}");
                return null;
            }
        }

        $data = json_decode($body, true);
        if (!is_array($data) || empty($data['success']) || empty($data['tenant'])) return null;
        $t = $data['tenant'];
        $creds = [
            'host' => (string)($t['db_host'] ?? ''),
            'name' => (string)($t['db_name'] ?? ''),
            'user' => (string)($t['db_user'] ?? ''),
            'pass' => (string)($t['db_pass'] ?? '')
        ];
        if ($creds['name'] === '' || $creds['user'] === '') return null;
        $cache[$tenantId] = $creds;
        $_SESSION['db_name'] = $creds['name'];
        return $creds;
    }

    /** Vincula parámetros a un prepared statement mysqli (por referencia). */
    function php_stmt_bind($stmt, $types, $params)
    {
        $refs = [];
        $refs[] = &$types;
        foreach ($params as $k => $v) {
            $refs[] = &$params[$k];
        }
        call_user_func_array([$stmt, 'bind_param'], $refs);
    }
}

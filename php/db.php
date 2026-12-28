<?php
/**
 * Conexión a la BD del tenant autenticado (capa PHP legacy).
 * - No muestra errores internos al cliente.
 * - No acepta tenant ni credenciales desde la petición.
 * - Las credenciales se resuelven en el servidor vía AuthService (X-Internal-Key).
 */
require_once __DIR__ . '/auth.php';

ini_set('display_errors', 0);
ini_set('display_startup_errors', 0);
error_reporting(E_ALL);

date_default_timezone_set('America/Guayaquil');

// Toda petición que incluya db.php debe estar autenticada (sesión, JWT o servicio).
$__phpAuthCtx = php_require_auth();
$__phpTenantCreds = php_tenant_credentials($__phpAuthCtx['tenant_id']);
if (!$__phpTenantCreds) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['success' => false, 'mensaje' => 'No se pudo resolver la conexión de la empresa']);
    exit;
}

// Compatibilidad con cachés legacy que leen $_SESSION / parámetros del request.
// Se fijan con el tenant autenticado para que el cliente no pueda manipularlos.
$_SESSION['tenantId'] = (string)$__phpAuthCtx['tenant_id'];
$_SESSION['db_name'] = $__phpTenantCreds['name'];
foreach (['tenantId', 'tenant_id', 'db_name', 'db_host', 'db_user', 'db_pass'] as $__k) {
    $__autenticado = ($__k === 'tenantId' || $__k === 'tenant_id')
        ? (string)$__phpAuthCtx['tenant_id']
        : (($__k === 'db_name') ? $__phpTenantCreds['name'] : '');
    if (isset($_GET[$__k])) $_GET[$__k] = $__autenticado;
    if (isset($_POST[$__k])) unset($_POST[$__k]);
    if (isset($_COOKIE[$__k])) unset($_COOKIE[$__k]);
}

/**
 * Descifra valores con el formato de AuthService (solo compatibilidad legacy,
 * p. ej. password_p12). Si la clave no está configurada o el formato no coincide,
 * devuelve el valor original.
 */
function decrypt_db_data($data) {
    if (!$data) return $data;
    try {
        $key = php_config('DB_ENCRYPTION_KEY');
        if (!$key) return $data;
        $cleanData = trim((string)$data);
        if (strpos($cleanData, ':') !== false) {
            list($iv_hex, $encrypted_hex) = explode(':', $cleanData, 2);
            if (ctype_xdigit($iv_hex) && ctype_xdigit($encrypted_hex)) {
                $iv = hex2bin($iv_hex);
                $encrypted = hex2bin($encrypted_hex);
                $decrypted = openssl_decrypt($encrypted, 'aes-256-cbc', $key, OPENSSL_RAW_DATA, $iv);
                if ($decrypted !== false && $decrypted !== '') return trim($decrypted);
            }
        }
        $base64Candidate = str_replace(' ', '+', $cleanData);
        $decoded = base64_decode($base64Candidate, true);
        if ($decoded !== false && strlen($decoded) > 16) {
            $iv = substr($decoded, 0, 16);
            $encrypted = substr($decoded, 16);
            $decrypted = openssl_decrypt($encrypted, 'aes-256-cbc', $key, OPENSSL_RAW_DATA, $iv);
            if ($decrypted !== false && $decrypted !== '') return trim($decrypted);
        }
        return $cleanData;
    } catch (Exception $e) {
        return $data;
    }
}

function conexion()
{
    global $__phpTenantCreds;
    if (function_exists('mysqli_report')) {
        mysqli_report(MYSQLI_REPORT_OFF);
    }
    if (!$__phpTenantCreds) return false;

    try {
        $conn = @mysqli_connect(
            $__phpTenantCreds['host'],
            $__phpTenantCreds['user'],
            $__phpTenantCreds['pass'],
            $__phpTenantCreds['name']
        );
    } catch (Throwable $e) {
        $conn = false;
    }

    if (!$conn) {
        error_log('[php-db] Error de conexión MySQL (' . mysqli_connect_errno() . '): ' . mysqli_connect_error());
        http_response_code(503);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['success' => false, 'mensaje' => 'No se pudo establecer conexión con la base de datos']);
        exit;
    }

    mysqli_set_charset($conn, 'utf8');
    return $conn;
}

/**
 * Recalcula el dígito verificador Modulo 11 para la clave de acceso del SRI
 */
function calcularModulo11($cadena) {
    $pivote = 2;
    $longitud = strlen($cadena);
    $cantidadTotal = 0;
    
    for ($i = $longitud - 1; $i >= 0; $i--) {
        $cantidadTotal += (int)$cadena[$i] * $pivote;
        $pivote = ($pivote === 7) ? 2 : $pivote + 1;
    }

    $modulo = $cantidadTotal % 11;
    $digitoVerificador = 11 - $modulo;

    if ($digitoVerificador === 11) {
        $digitoVerificador = 0;
    } elseif ($digitoVerificador === 10) {
        $digitoVerificador = 1;
    }

    return $digitoVerificador;
}

/**
 * Indica si el comprobante ya fue autorizado por el SRI.
 * Un comprobante autorizado no puede cambiar de clave: el SRI conserva la clave
 * con la que autorizó y, si se reescribe, el documento deja de ser verificable.
 */
function documentoYaAutorizado($conn, $tabla, $columnaId, $idDocumento) {
    if (!$conn) {
        return false;
    }
    $condiciones = [
        'factura' => "estado_factura = 4 OR UPPER(COALESCE(estado_sri, '')) IN ('AUTORIZADO', 'AUTORIZADA')",
        'boletos' => "UPPER(COALESCE(estado_autorizacion, '')) IN ('AUTORIZADO', 'AUTORIZADA')",
    ];
    if (!isset($condiciones[$tabla])) {
        return false;
    }
    $sql = "SELECT 1 FROM {$tabla} WHERE {$columnaId} = ? AND ({$condiciones[$tabla]}) LIMIT 1";
    try {
        $stmt = $conn->prepare($sql);
        if (!$stmt) {
            return false;
        }
        $stmt->bind_param('i', $idDocumento);
        $stmt->execute();
        $stmt->store_result();
        $autorizado = $stmt->num_rows > 0;
        $stmt->close();
        return $autorizado;
    } catch (Throwable $e) {
        return false;
    }
}

/**
 * Regenera y actualiza la Clave de Acceso SRI para asegurar que tenga la fecha de HOY
 */
function asegurarClaveAccesoHoy($claveOriginal, $tabla, $columnaClave, $columnaId, $idDocumento, $conn = null) {
    $hoyFormato = date('dmY'); // 8 dígitos: ddmmyyyy
    $fechaAccesoOriginal = strlen($claveOriginal) === 49 ? substr($claveOriginal, 0, 8) : '';

    if (strlen($claveOriginal) === 49 && $fechaAccesoOriginal === $hoyFormato) {
        return $claveOriginal; // Ya tiene la fecha de hoy → no modificar
    }

    if (documentoYaAutorizado($conn, $tabla, $columnaId, $idDocumento)) {
        return $claveOriginal; // Autorizado: la clave es inmutable
    }

    if (strlen($claveOriginal) >= 48) {
        // Extraer la parte media: tipo_comprobante(2) + ruc(13) + ambiente(1) + estab(3) + ptoEmi(3) + secuencial(9) = 31 chars
        $parteMedia = substr($claveOriginal, 8, 31); // posiciones 8 a 38 inclusive

        // SIEMPRE generar un código numérico aleatorio nuevo para evitar colisiones
        $nuevoCodigoNum = str_pad((string)rand(10000000, 99999999), 8, '0', STR_PAD_LEFT);

        // Base de 48: fecha(8) + parteMedia(31) + codigoNumerico(8) + tipoEmision(1) = 48
        $nuevaSinDigito = $hoyFormato . $parteMedia . $nuevoCodigoNum . '1';

        if (strlen($nuevaSinDigito) !== 48) {
            $nuevaSinDigito = str_pad(substr($nuevaSinDigito, 0, 48), 48, '0');
        }

        $digitoVerificador = calcularModulo11($nuevaSinDigito);
        $nuevaClave = $nuevaSinDigito . $digitoVerificador;

        if ($conn) {
            $sql = "UPDATE {$tabla} SET {$columnaClave} = ? WHERE {$columnaId} = ?";
            $stmt = $conn->prepare($sql);
            if ($stmt) {
                $stmt->bind_param('si', $nuevaClave, $idDocumento);
                $stmt->execute();
                $stmt->close();
            }
        }
        return $nuevaClave;
    }

    return $claveOriginal;
}
?>
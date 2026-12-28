<?php
/**
 * Firma y envía un comprobante al SRI sin exponer la contraseña del .p12.
 * Requiere sesión/JWT autenticado (db.php). Lee password_p12 de la BD del
 * tenant y llama al firmador en el servidor.
 */
require_once __DIR__ . '/db.php';

header('Content-Type: application/json; charset=utf-8');

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'mensaje' => 'Método no permitido']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
$xml = is_array($input) ? ($input['xml'] ?? '') : '';
$ruc = is_array($input) ? trim((string)($input['ruc'] ?? '')) : '';

if (!is_string($xml) || trim($xml) === '' || strlen($xml) > 5 * 1024 * 1024) {
    http_response_code(400);
    echo json_encode(['success' => false, 'mensaje' => 'XML inválido']);
    exit;
}

try {
    $conn = conexion();
    $stmt = $conn->prepare('SELECT ruc_empresa, password_p12 FROM empresa LIMIT 1');
    if (!$stmt) throw new Exception('No se pudo consultar la configuración de la empresa');
    $stmt->execute();
    $res = $stmt->get_result();
    $emp = $res ? $res->fetch_assoc() : null;
    $stmt->close();

    if (!$emp || empty($emp['password_p12'])) {
        http_response_code(400);
        echo json_encode(['success' => false, 'mensaje' => 'La clave de firma no está configurada']);
        exit;
    }
    if ($ruc === '') $ruc = (string)($emp['ruc_empresa'] ?? '');

    $firmaUrl = rtrim((string)php_config('API_FIRMA', 'https://firmar.easysplus.com'), '/') . '/firmar-enviar';
    $payload = json_encode(['xml' => $xml, 'ruc' => $ruc, 'clave' => $emp['password_p12']]);

    $ch = curl_init($firmaUrl);
    $opts = [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 45,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_FOLLOWLOCATION => false
    ];
    $ca = php_config('PHP_CA_BUNDLE');
    if ($ca) $opts[CURLOPT_CAINFO] = $ca;
    curl_setopt_array($ch, $opts);
    $body = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);

    if ($body === false) {
        error_log('[firmarEnviar] Error contactando firmador: ' . $err);
        http_response_code(502);
        echo json_encode(['success' => false, 'mensaje' => 'No se pudo contactar el servicio de firma']);
        exit;
    }

    if ($status >= 200 && $status < 300) {
        echo $body;
    } else {
        http_response_code($status >= 400 ? $status : 502);
        $decoded = json_decode($body, true);
        echo json_encode(is_array($decoded) ? $decoded : ['success' => false, 'mensaje' => 'Error del servicio de firma']);
    }
} catch (Throwable $e) {
    error_log('[firmarEnviar] ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'mensaje' => 'Error interno al firmar el comprobante']);
}

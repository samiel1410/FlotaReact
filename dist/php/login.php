<?php
/**
 * Puente de sesión PHP: recibe ÚNICAMENTE el JWT emitido por AuthService,
 * lo valida y crea la sesión PHP (cookie HttpOnly). Ya no acepta ni almacena
 * credenciales de base de datos.
 */
require_once __DIR__ . '/auth.php';

header('Content-Type: application/json; charset=utf-8');

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Método no permitido']);
    exit;
}

$secret = php_config('JWT_SECRET');
if (!$secret) {
    error_log('[login.php] JWT_SECRET no configurado');
    http_response_code(503);
    echo json_encode(['success' => false, 'error' => 'Servicio no configurado']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
$token = is_array($input) ? ($input['token'] ?? null) : null;

if (!is_string($token) || $token === '') {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Token requerido']);
    exit;
}

$payload = php_jwt_verify($token, $secret);
if (!$payload || empty($payload['tenant_id']) || empty($payload['exp'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'error' => 'Token inválido o expirado']);
    exit;
}

php_session_start_secure();
session_regenerate_id(true);
$_SESSION['auth'] = [
    'tenant_id' => (int)$payload['tenant_id'],
    'user_id' => isset($payload['id_usuario_original'])
        ? (int)$payload['id_usuario_original']
        : (isset($payload['id']) ? (int)$payload['id'] : null),
    'rol' => $payload['rol_usuario'] ?? null,
    'exp' => (int)$payload['exp'],
    'username' => isset($payload['username']) ? (string)$payload['username'] : null
];
$_SESSION['tenantId'] = (string)$payload['tenant_id'];
$_SESSION['id_usuario'] = $_SESSION['auth']['user_id'];

echo json_encode(['success' => true]);
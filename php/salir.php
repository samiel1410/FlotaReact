<?php
require_once __DIR__ . '/auth.php';

php_session_start_secure();
$_SESSION = [];
if (ini_get('session.use_cookies')) {
    $params = session_get_cookie_params();
    setcookie(
        session_name(),
        '',
        time() - 42000,
        $params['path'] ?: '/',
        $params['domain'] ?: '',
        !empty($params['secure']),
        !empty($params['httponly'])
    );
}
session_destroy();
php_clear_auth_cookie();

header('Content-Type: application/json; charset=utf-8');
echo json_encode(['success' => true, 'message' => 'Sesión cerrada correctamente']);

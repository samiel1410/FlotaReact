<?php
require_once("../php/armarXmlNotaCredito.php");
$ver = new metodoXmlNotaCredito();
$id_boleto = (int)($_GET['id_boleto'] ?? 0);
if ($id_boleto <= 0) { http_response_code(400); echo json_encode(['success' => false, 'message' => 'id_boleto inválido']); exit; }
$motivo = isset($_GET['motivo']) ? $_GET['motivo'] : 'ANULACION DE TICKET';

$var = $ver->armarXmlNotaCredito($id_boleto, $motivo);

header('Content-Type: application/json');
if ($var['success']) {
    echo json_encode([
        'success' => true,
        'xml' => $var['comprobante'],
        'clave_acceso' => $var['clave_acceso']
    ]);
} else {
    echo json_encode([
        'success' => false,
        'message' => $var['error']
    ]);
}
?>
<?php
require_once("../db.php");

header('Content-Type: application/json; charset=utf-8');

try {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'mensaje' => 'Método no permitido']);
        exit;
    }

    $sucursal = trim((string)($_POST['sucursal'] ?? ''));
    $oficinista = trim((string)($_POST['oficinista'] ?? ''));
    $fecha_inicio = trim((string)($_POST['fecha_inicio'] ?? ''));
    $fecha_fin = trim((string)($_POST['fecha_fin'] ?? ''));
    $estado = trim((string)($_POST['estado'] ?? ''));

    $fechaValida = function ($f) {
        $d = DateTime::createFromFormat('Y-m-d', $f);
        return $d && $d->format('Y-m-d') === $f;
    };

    if ($sucursal === '' || !$fechaValida($fecha_inicio) || !$fechaValida($fecha_fin)) {
        throw new Exception('Parámetros requeridos faltantes o inválidos.');
    }

    $conn = conexion();

    $sql = "SELECT 
                b.id_boleto,
                DATE_FORMAT(b.fecha_boleto, '%Y-%m-%d %H:%i') as fecha_boleto,
                u.nombre_usuario as oficinista,
                s.nombre_sucursal,
                bd.identificacion_boleto_detalle,
                bd.nombre_cliente_boleto_detalle,
                bd.asiento_boleto_detalle,
                COALESCE(NULLIF(TRIM(sr.nombre_sub_rutas), ''), NULLIF(TRIM(d.lugar_destino), '')) as lugar_destino,
                bd.total_boleto_detalle,
                CASE 
                    WHEN bd.estado_boleto_detalle = 0 THEN 'Activo'
                    ELSE 'Anulado'
                END as estado,
                r.nombre_rutas as ruta
            FROM boletos b
            INNER JOIN boleto_detalle bd ON b.id_boleto = bd.id_fkboleto_boleto_detalle
            INNER JOIN usuario u ON b.id_fkusuario_boleto = u.id_usuario
            INNER JOIN sucursal2 s ON u.id_fksucursal_usuario = s.suc_codigo_sucursal
            LEFT JOIN destino d ON bd.id_destino_boleto = d.id_destino
            LEFT JOIN sub_rutas sr ON bd.id_destino_boleto = sr.id_sub_rutas
            INNER JOIN viajes v ON b.id_fkviaje_boleto = v.id_viajes
            INNER JOIN rutas r ON v.id_fkruta_viajes = r.id_rutas
            WHERE s.suc_codigo_sucursal = ?
            AND DATE(b.fecha_boleto) BETWEEN ? AND ?";

    $tipos = 'sss';
    $params = [$sucursal, $fecha_inicio, $fecha_fin];

    if ($oficinista !== '') {
        $sql .= " AND u.id_usuario = ?";
        $tipos .= 'i';
        $params[] = (int)$oficinista;
    }

    if ($estado !== '') {
        $sql .= " AND bd.estado_boleto_detalle = ?";
        $tipos .= 's';
        $params[] = $estado;
    }

    $sql .= " ORDER BY b.fecha_boleto DESC, b.id_boleto ASC";

    $stmt = $conn->prepare($sql);
    if (!$stmt) {
        throw new Exception('Error interno al preparar la consulta');
    }
    php_stmt_bind($stmt, $tipos, $params);
    $stmt->execute();
    $result = $stmt->get_result();

    $datos = [];
    $total_recaudado = 0;
    $boletos_activos = 0;
    $boletos_anulados = 0;

    while ($row = $result->fetch_assoc()) {
        $datos[] = $row;
        if ($row['estado'] == 'Activo') {
            $total_recaudado += $row['total_boleto_detalle'];
            $boletos_activos++;
        } else {
            $boletos_anulados++;
        }
    }
    $stmt->close();

    $infoStmt = $conn->prepare("SELECT nombre_sucursal FROM sucursal2 WHERE suc_codigo_sucursal = ?");
    if (!$infoStmt) throw new Exception('Error interno al consultar la sucursal');
    $tipoInfo = 's';
    $paramInfo = [$sucursal];
    php_stmt_bind($infoStmt, $tipoInfo, $paramInfo);
    $infoStmt->execute();
    $infoRow = $infoStmt->get_result()->fetch_assoc();
    $infoStmt->close();
    $info_sucursal = $infoRow ?: ['nombre_sucursal' => ''];

    $oficinista_nombre = 'Todos';
    if ($oficinista !== '') {
        $ofiStmt = $conn->prepare("SELECT nombre_usuario FROM usuario WHERE id_usuario = ?");
        if ($ofiStmt) {
            $tipoOfi = 'i';
            $idOfi = (int)$oficinista;
            $paramOfi = [$idOfi];
            php_stmt_bind($ofiStmt, $tipoOfi, $paramOfi);
            $ofiStmt->execute();
            $ofi_data = $ofiStmt->get_result()->fetch_assoc();
            $ofiStmt->close();
            $oficinista_nombre = $ofi_data['nombre_usuario'] ?? 'Desconocido';
        }
    }

    $response = [
        'success' => true,
        'datos' => $datos,
        'resumen' => [
            'nombre_sucursal' => $info_sucursal['nombre_sucursal'],
            'nombre_oficinista' => $oficinista_nombre,
            'total_boletos' => count($datos),
            'boletos_activos' => $boletos_activos,
            'boletos_anulados' => $boletos_anulados,
            'total_recaudado' => $total_recaudado
        ]
    ];

    echo json_encode($response);

} catch (Exception $e) {
    error_log('[obtenerDatosBoleteriaOficina] ' . $e->getMessage());
    echo json_encode([
        'success' => false,
        'mensaje' => 'Error al obtener datos'
    ]);
}

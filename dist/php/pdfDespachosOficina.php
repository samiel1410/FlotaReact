<?php
/**
 * Reporte imprimible de los despachos de la oficina.
 *
 * Filtros (query string):
 *   fecha_inicio / fecha_fin  YYYY-MM-DD (por defecto hoy)
 *   id_sucursal               oficina / agencia (id_sucursal o suc_codigo_sucursal)
 *   id_bus                    bus específico
 *   q                         texto (ruta, bus, usuario) o número de viaje/despacho
 *   solo_propios=1&id_usuario=#   limita a los despachos del usuario (perfiles sin alcance global)
 *
 * Muestra las mismas columnas del listado en pantalla, con los tipos de cobro
 * acumulados por concepto (primero la cuota administrativa y después los
 * tipos de cobro).
 */

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit();
}

ob_start();
require_once 'library/tcpdf.php';
require_once 'db.php';
require_once 'pdf_utils.php';

date_default_timezone_set('America/Guayaquil');

if (!class_exists('ReporteDespachosOficinaPdf')) {
    class ReporteDespachosOficinaPdf extends TCPDF
    {
        public function Footer()
        {
            $this->SetY(-12);
            $this->SetFont('helvetica', 'I', 6.5);
            $this->SetTextColor(148, 163, 184);
            $this->Cell(0, 4, 'Reporte generado por el sistema  |  Pagina ' . $this->getAliasNumPage() . ' de ' . $this->getAliasNbPages(), 0, 0, 'C');
        }
    }
}

/** Recorta el texto para que quepa en el ancho (mm) a la fuente indicada. */
function despachosRecortar($texto, $anchoMm, $tamanoPt = 6.5)
{
    $porCaracter = max(0.9, $tamanoPt * 0.19);
    $maximo = max(3, (int)floor($anchoMm / $porCaracter) - 1);
    return mb_strimwidth(trim((string)$texto), 0, $maximo, '..', 'UTF-8');
}

if (!function_exists('despachosNormalizarConcepto')) {
    /** "AGUAS (35 asientos)" → "AGUAS"; la cuota administrativa se agrupa aparte. */
    function despachosNormalizarConcepto($concepto)
    {
        $nombre = preg_replace('/\s*\(\s*\d+\s+asientos?\s*\)\s*$/i', '', (string)$concepto);
        $nombre = strtoupper(trim(preg_replace('/\s+/', ' ', $nombre)));
        if ($nombre === '') {
            return 'RETENCION';
        }
        if (strpos($nombre, 'ADMINISTRATIVA') !== false) {
            return 'CUOTA ADMINISTRATIVA';
        }
        return $nombre;
    }
}

try {
    $conn = conexion();
    mysqli_query($conn, "SET SESSION sql_mode = ''");

    $esFecha = function ($valor) {
        return (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$valor);
    };

    $fecha_inicio = $esFecha($_GET['fecha_inicio'] ?? '') ? $_GET['fecha_inicio'] : date('Y-m-d');
    $fecha_fin = $esFecha($_GET['fecha_fin'] ?? '') ? $_GET['fecha_fin'] : $fecha_inicio;
    if ($fecha_inicio > $fecha_fin) {
        $tmp = $fecha_inicio;
        $fecha_inicio = $fecha_fin;
        $fecha_fin = $tmp;
    }
    $id_sucursal = (int)($_GET['id_sucursal'] ?? 0);
    $id_bus = (int)($_GET['id_bus'] ?? 0);
    $q = trim((string)($_GET['q'] ?? ''));
    $soloPropios = (int)($_GET['solo_propios'] ?? 0) === 1;
    $id_usuario = (int)($_GET['id_usuario'] ?? 0);

    // ─── Empresa y oficina ────────────────────────────────────────────
    $empresa = ['razon_social_empresa' => 'SISTEMA FLOTA', 'ruc_empresa' => '', 'direccion_empresa' => '', 'telefono_empresa' => ''];
    $resEmpresa = @mysqli_query($conn, 'SELECT razon_social_empresa, ruc_empresa, direccion_empresa, telefono_empresa FROM empresa LIMIT 1');
    if ($resEmpresa && ($filaEmpresa = mysqli_fetch_assoc($resEmpresa))) {
        $empresa = array_merge($empresa, array_filter($filaEmpresa, function ($v) { return $v !== null; }));
    }

    $oficinaNombre = 'Todas las oficinas';
    if ($id_sucursal > 0) {
        $resOfi = @mysqli_query($conn, "SELECT nombre_sucursal FROM sucursal2
                                         WHERE id_sucursal = $id_sucursal OR suc_codigo_sucursal = '$id_sucursal' LIMIT 1");
        if ($resOfi && ($filaOfi = mysqli_fetch_assoc($resOfi))) {
            $oficinaNombre = $filaOfi['nombre_sucursal'];
        } else {
            $oficinaNombre = 'Oficina ' . $id_sucursal;
        }
    }

    // ─── Filtros ──────────────────────────────────────────────────────
    $idNumerico = preg_match('/^\d{1,9}$/', preg_replace('/^(?:viaje|despacho|nro\.?|numero|n°|#)\s*/i', '', $q)) ? (int)preg_replace('/\D/', '', $q) : 0;

    $where = '1=1 AND dv.id_fkruta_despacho_viaje = v.id_fkruta_viajes'
        . ' AND DATE(dv.fecha_creacion_despacho_viaje) >= DATE(v.fecha_cierre) - INTERVAL 1 DAY';

    if (!$idNumerico) {
        $where .= " AND DATE(v.fecha_cierre) BETWEEN '$fecha_inicio' AND '$fecha_fin'";
    }
    if ($soloPropios) {
        if ($id_usuario <= 0) {
            throw new Exception('No se pudo determinar el usuario para filtrar sus despachos.');
        }
        $where .= " AND dv.id_fkusuario_aprueba = $id_usuario";
    } elseif ($id_sucursal > 0) {
        $where .= " AND (s.id_sucursal = $id_sucursal OR s.suc_codigo_sucursal = '$id_sucursal')";
    }
    if ($id_bus > 0) {
        $where .= " AND dv.id_fkbus_despacho_viaje = $id_bus";
    }
    if ($idNumerico > 0) {
        $where .= " AND (v.id_viajes = $idNumerico OR dv.id_despacho_viaje = $idNumerico)";
    } elseif ($q !== '') {
        $like = "'%" . mysqli_real_escape_string($conn, $q) . "%'";
        $where .= " AND (r.nombre_rutas LIKE $like OR b.disco_buses LIKE $like OR b.placa_buses LIKE $like
                        OR u.username_usuario LIKE $like
                        OR CONCAT(IFNULL(u.nombre_usuario,''), ' ', IFNULL(u.apellido_usuario,'')) LIKE $like)";
    }

    $baseFrom = "
        FROM despacho_viaje dv
        JOIN viajes v ON v.id_viajes = dv.id_fkviaje_despacho_viaje
        LEFT JOIN rutas r ON r.id_rutas = v.id_fkruta_viajes
        LEFT JOIN buses b ON b.id_buses = dv.id_fkbus_despacho_viaje
        LEFT JOIN usuario u ON u.id_usuario = dv.id_fkusuario_aprueba
        LEFT JOIN sucursal2 s ON (s.id_sucursal = u.id_fksucursal_usuario OR s.suc_codigo_sucursal = u.id_fksucursal_usuario)
        LEFT JOIN (SELECT drd.id_despacho_viaje, SUM(drd.monto_aplicado) AS retenido
                     FROM despacho_retencion_detalle drd GROUP BY drd.id_despacho_viaje) rt
               ON rt.id_despacho_viaje = dv.id_despacho_viaje
        LEFT JOIN (SELECT dvr.id_fkdespacho_viaje, SUM(dvr.total_cobrado_despacho_viaje_retenciones) AS retenido
                     FROM despacho_viaje_reteciones dvr GROUP BY dvr.id_fkdespacho_viaje) lg
               ON lg.id_fkdespacho_viaje = dv.id_despacho_viaje
        WHERE $where";

    $corteOficina = "
        (SELECT MAX(pv.fecha_creacion_despacho_viaje)
           FROM despacho_viaje pv
           JOIN usuario pu ON pu.id_usuario = pv.id_fkusuario_aprueba
           JOIN sucursal2 ps ON (ps.id_sucursal = pu.id_fksucursal_usuario
                              OR ps.suc_codigo_sucursal = pu.id_fksucursal_usuario)
          WHERE pv.id_fkviaje_despacho_viaje = dv.id_fkviaje_despacho_viaje
            AND pv.id_despacho_viaje <> dv.id_despacho_viaje
            AND pv.id_fkruta_despacho_viaje = v.id_fkruta_viajes
            AND DATE(pv.fecha_creacion_despacho_viaje) >= DATE(v.fecha_cierre) - INTERVAL 1 DAY
            AND ps.id_sucursal = s.id_sucursal
            AND (pv.fecha_creacion_despacho_viaje < dv.fecha_creacion_despacho_viaje
              OR (pv.fecha_creacion_despacho_viaje = dv.fecha_creacion_despacho_viaje
                  AND pv.id_despacho_viaje < dv.id_despacho_viaje)))";

    $ventanaCorte = "
           AND (bo.fecha_creacion_boleto IS NULL OR bo.fecha_creacion_boleto <= dv.fecha_creacion_despacho_viaje)
           AND ($corteOficina IS NULL
                OR (bo.fecha_creacion_boleto IS NOT NULL AND bo.fecha_creacion_boleto > $corteOficina))";

    $selectFields = "
        SELECT dv.id_despacho_viaje,
               dv.id_fkviaje_despacho_viaje AS id_viaje,
               DATE_FORMAT(v.fecha_cierre, '%Y-%m-%d') AS fecha_viaje,
               TIME_FORMAT(v.hora_origen_salida, '%H:%i') AS hora_viaje,
               DATE_FORMAT(dv.fecha_salida_despacho_viaje, '%Y-%m-%d') AS fecha_despacho,
               TIME_FORMAT(dv.hora_salida_despacho_viaje, '%H:%i') AS hora_despacho,
               dv.entrega_despacho_viaje,
               b.disco_buses, b.placa_buses,
               r.nombre_rutas,
               TRIM(CONCAT(IFNULL(u.nombre_usuario,''), ' ', IFNULL(u.apellido_usuario,''))) AS usuario_despacho,
               s.nombre_sucursal AS oficina_nombre,
               (SELECT COUNT(bd.id_boleto_detalle)
                  FROM boletos bo
                  JOIN boleto_detalle bd ON bd.id_fkboleto_boleto_detalle = bo.id_boleto
                  LEFT JOIN usuario u2 ON u2.id_usuario = bo.id_fkusuario_boleto
                 WHERE bo.id_fkviaje_boleto = dv.id_fkviaje_despacho_viaje
                   AND (bo.estado_boleto IS NULL OR bo.estado_boleto <> 3)
                   AND s.id_sucursal IS NOT NULL
                   AND COALESCE(NULLIF(bo.id_sucursal_venta,0), NULLIF(bo.id_fksucursal_boleto,0), u2.id_fksucursal_usuario, 0) IN (s.id_sucursal, s.suc_codigo_sucursal)
                   $ventanaCorte
               ) AS pasajeros,
               (SELECT IFNULL(SUM(bd.total_boleto_detalle),0)
                  FROM boletos bo
                  JOIN boleto_detalle bd ON bd.id_fkboleto_boleto_detalle = bo.id_boleto
                  LEFT JOIN usuario u2 ON u2.id_usuario = bo.id_fkusuario_boleto
                 WHERE bo.id_fkviaje_boleto = dv.id_fkviaje_despacho_viaje
                   AND (bo.estado_boleto IS NULL OR bo.estado_boleto <> 3)
                   AND s.id_sucursal IS NOT NULL
                   AND COALESCE(NULLIF(bo.id_sucursal_venta,0), NULLIF(bo.id_fksucursal_boleto,0), u2.id_fksucursal_usuario, 0) IN (s.id_sucursal, s.suc_codigo_sucursal)
                   $ventanaCorte
               ) AS total_vendido,
               CASE WHEN COALESCE(rt.retenido, 0) > 0 THEN rt.retenido ELSE COALESCE(lg.retenido, 0) END AS total_retenido
        $baseFrom";

    $res = mysqli_query($conn, "$selectFields ORDER BY dv.id_despacho_viaje DESC LIMIT 400");
    if (!$res) {
        throw new Exception('No se pudieron consultar los despachos: ' . mysqli_error($conn));
    }

    $despachos = [];
    while ($fila = mysqli_fetch_assoc($res)) {
        $despachos[] = $fila;
    }

    // ─── Tipos de cobro acumulados (cabeceras) ────────────────────────
    $conceptosAcumulados = [];
    $resConceptos = mysqli_query($conn, "
        SELECT drd.concepto, SUM(drd.monto_aplicado) AS monto, MIN(drd.orden_aplicado) AS orden,
               MIN(CASE WHEN UPPER(drd.concepto) LIKE '%ADMINISTRATIVA%' THEN 0 ELSE 1 END) AS grupo
          FROM despacho_retencion_detalle drd
          JOIN despacho_viaje dv ON dv.id_despacho_viaje = drd.id_despacho_viaje
          JOIN viajes v ON v.id_viajes = dv.id_fkviaje_despacho_viaje
          LEFT JOIN rutas r ON r.id_rutas = v.id_fkruta_viajes
          LEFT JOIN buses b ON b.id_buses = dv.id_fkbus_despacho_viaje
          LEFT JOIN usuario u ON u.id_usuario = dv.id_fkusuario_aprueba
          LEFT JOIN sucursal2 s ON (s.id_sucursal = u.id_fksucursal_usuario OR s.suc_codigo_sucursal = u.id_fksucursal_usuario)
         WHERE $where
         GROUP BY drd.concepto");
    if ($resConceptos) {
        while ($fila = mysqli_fetch_assoc($resConceptos)) {
            $nombre = despachosNormalizarConcepto($fila['concepto']);
            if (!isset($conceptosAcumulados[$nombre])) {
                $conceptosAcumulados[$nombre] = ['concepto' => $nombre, 'monto' => 0, 'orden' => 9999, 'grupo' => 1];
            }
            $conceptosAcumulados[$nombre]['monto'] += (float)$fila['monto'];
            $conceptosAcumulados[$nombre]['orden'] = min($conceptosAcumulados[$nombre]['orden'], (int)$fila['orden']);
            $conceptosAcumulados[$nombre]['grupo'] = min($conceptosAcumulados[$nombre]['grupo'], (int)$fila['grupo'] === 0 ? 0 : 1);
        }
    }

    $conceptos = array_values(array_filter($conceptosAcumulados, function ($c) {
        return abs($c['monto']) > 0.0049;
    }));
    usort($conceptos, function ($a, $b) {
        if ($a['grupo'] !== $b['grupo']) {
            return $a['grupo'] <=> $b['grupo'];
        }
        if ($a['orden'] !== $b['orden']) {
            return $a['orden'] <=> $b['orden'];
        }
        return $b['monto'] <=> $a['monto'];
    });
    // El PDF no admite columnas infinitas: se muestran los 6 mayores y el
    // resto se resume en "OTROS COBROS".
    if (count($conceptos) > 6) {
        $resto = array_slice($conceptos, 6);
        $otros = ['concepto' => 'OTROS COBROS', 'monto' => 0, 'orden' => 9999, 'grupo' => 1, 'resumen' => true];
        foreach ($resto as $c) {
            $otros['monto'] += $c['monto'];
        }
        $conceptos = array_merge(array_slice($conceptos, 0, 6), [$otros]);
    }

    // ─── Tipos de cobro por despacho ──────────────────────────────────
    $conceptosPorDespacho = [];
    if (!empty($despachos)) {
        $ids = array_map(function ($d) { return (int)$d['id_despacho_viaje']; }, $despachos);
        $resDetalle = mysqli_query($conn, "
            SELECT id_despacho_viaje, concepto, SUM(monto_aplicado) AS monto
              FROM despacho_retencion_detalle
             WHERE id_despacho_viaje IN (" . implode(',', $ids) . ")
             GROUP BY id_despacho_viaje, concepto");
        if ($resDetalle) {
            while ($fila = mysqli_fetch_assoc($resDetalle)) {
                $nombre = despachosNormalizarConcepto($fila['concepto']);
                $id = (int)$fila['id_despacho_viaje'];
                if (!isset($conceptosPorDespacho[$id])) {
                    $conceptosPorDespacho[$id] = [];
                }
                if (!isset($conceptosPorDespacho[$id][$nombre])) {
                    $conceptosPorDespacho[$id][$nombre] = 0.0;
                }
                $conceptosPorDespacho[$id][$nombre] += (float)$fila['monto'];
            }
        }
    }

    $totales = ['despachos' => count($despachos), 'pasajeros' => 0, 'vendido' => 0.0, 'retenido' => 0.0, 'entrega' => 0.0];
    foreach ($despachos as $d) {
        $totales['pasajeros'] += (int)$d['pasajeros'];
        $totales['vendido'] += (float)$d['total_vendido'];
        $totales['retenido'] += (float)$d['total_retenido'];
        $totales['entrega'] += (float)$d['entrega_despacho_viaje'];
    }

    // ─── PDF (horizontal) ─────────────────────────────────────────────
    $pdf = new ReporteDespachosOficinaPdf('L', 'mm', 'A4', true, 'UTF-8', false);
    $pdf->SetCreator($empresa['razon_social_empresa'] ?? 'Sistema');
    $pdf->SetTitle('Despachos de la oficina');
    $pdf->SetMargins(10, 10, 10);
    $pdf->SetAutoPageBreak(true, 16);
    $pdf->setImageScale(1.25);
    $pdf->AddPage();

    $rutaLogo = function_exists('logoEmpresaParaPdf') ? logoEmpresaParaPdf($conn, 'despachos_oficina') : null;
    $yLogo = 10;
    $xEmpresa = 10;
    if ($rutaLogo && function_exists('imprimirLogoTcpdfA4')) {
        $logo = imprimirLogoTcpdfA4($pdf, $rutaLogo, 10, 9, 26, 16);
        if (!empty($logo['h'])) {
            $yLogo = 9 + $logo['h'] + 1;
            $xEmpresa = 40;
        }
    }

    $pdf->SetXY($xEmpresa, 9);
    $pdf->SetFont('helvetica', 'B', 11);
    $pdf->SetTextColor(15, 23, 42);
    $pdf->Cell(0, 5, $empresa['razon_social_empresa'] ?? '', 0, 1, 'L');
    $pdf->SetX($xEmpresa);
    $pdf->SetFont('helvetica', '', 7.5);
    $detalleEmpresa = [];
    if (!empty($empresa['ruc_empresa'])) $detalleEmpresa[] = 'RUC: ' . $empresa['ruc_empresa'];
    if (!empty($empresa['direccion_empresa'])) $detalleEmpresa[] = $empresa['direccion_empresa'];
    if (!empty($empresa['telefono_empresa'])) $detalleEmpresa[] = 'Tel: ' . $empresa['telefono_empresa'];
    if (!empty($detalleEmpresa)) {
        $pdf->Cell(0, 4, implode('  |  ', $detalleEmpresa), 0, 1, 'L');
    }

    $pdf->SetY(max($yLogo, $pdf->GetY()) + 1);
    $pdf->SetDrawColor(37, 99, 235);
    $pdf->SetLineWidth(0.6);
    $pdf->Line(10, $pdf->GetY(), 287, $pdf->GetY());
    $pdf->Ln(3);

    $pdf->SetFont('helvetica', 'B', 10.5);
    $pdf->SetTextColor(15, 23, 42);
    $pdf->Cell(0, 5, 'DESPACHOS DE LA OFICINA', 0, 1, 'C');
    $pdf->SetFont('helvetica', 'B', 8.5);
    $pdf->SetTextColor(37, 99, 235);
    $pdf->Cell(0, 4.5, 'Oficina / Agencia: ' . $oficinaNombre, 0, 1, 'C');

    $pdf->SetFont('helvetica', '', 7);
    $pdf->SetTextColor(71, 85, 105);
    $rango = ($fecha_inicio === $fecha_fin)
        ? 'Fecha: ' . date('d/m/Y', strtotime($fecha_inicio))
        : 'Fechas: ' . date('d/m/Y', strtotime($fecha_inicio)) . ' al ' . date('d/m/Y', strtotime($fecha_fin));
    $extras = [];
    if ($q !== '') $extras[] = 'Búsqueda: ' . $q;
    if ($soloPropios) $extras[] = 'Solo mis despachos';
    $pdf->Cell(0, 4, $rango . (empty($extras) ? '' : '   |   ' . implode('   |   ', $extras)) . '   |   Emitido: ' . date('d/m/Y H:i'), 0, 1, 'C');
    $pdf->Ln(2);

    // ─── Anchos de columna ────────────────────────────────────────────
    // Horizontal A4: 277 mm útiles (297 - 20 de márgenes)
    $anchosFijos = [
        'num' => 7,
        'fecha' => 18,
        'viaje' => 12,
        'ruta' => 40,
        'bus' => 18,
        'usuario' => 30,
        'oficina' => 22,
        'pas' => 8,
        'vendido' => 17,
        'retenido' => 17,
        'entrega' => 17,
    ];
    $sumaFija = array_sum($anchosFijos);
    $disponibleConceptos = 277 - $sumaFija;
    $anchoConcepto = count($conceptos) > 0
        ? max(13.0, min(24.0, $disponibleConceptos / count($conceptos)))
        : 0;

    $dibujarCabecera = function () use ($pdf, $anchosFijos, $conceptos, $anchoConcepto) {
        $pdf->SetFillColor(37, 99, 235);
        $pdf->SetTextColor(255, 255, 255);
        $pdf->SetFont('helvetica', 'B', 6);

        $pdf->Cell($anchosFijos['num'], 9, '#', 0, 0, 'C', true);
        $pdf->Cell($anchosFijos['fecha'], 9, 'Fecha', 0, 0, 'C', true);
        $pdf->Cell($anchosFijos['viaje'], 9, 'Viaje', 0, 0, 'C', true);
        $pdf->Cell($anchosFijos['ruta'], 9, 'Ruta', 0, 0, 'L', true);
        $pdf->Cell($anchosFijos['bus'], 9, 'Bus', 0, 0, 'C', true);
        $pdf->Cell($anchosFijos['usuario'], 9, 'Despachó', 0, 0, 'L', true);
        $pdf->Cell($anchosFijos['oficina'], 9, 'Oficina', 0, 0, 'L', true);
        $pdf->Cell($anchosFijos['pas'], 9, 'Pax', 0, 0, 'C', true);
        $pdf->Cell($anchosFijos['vendido'], 9, 'Vendido ', 0, 0, 'R', true);

        // Un espacio al final separa visualmente las columnas de conceptos
        foreach ($conceptos as $c) {
            $texto = despachosRecortar($c['concepto'], $anchoConcepto - 1.5, 6);
            $pdf->Cell($anchoConcepto, 9, $texto . ' ', 0, 0, 'R', true);
        }

        $pdf->Cell($anchosFijos['retenido'], 9, 'Retenido', 0, 0, 'R', true);
        $pdf->Cell($anchosFijos['entrega'], 9, 'Entrega', 0, 0, 'R', true);
        $pdf->Ln();

        $pdf->SetTextColor(15, 23, 42);
        $pdf->SetFont('helvetica', '', 6.5);
    };

    $dibujarCabecera();

    $pdf->SetFillColor(248, 250, 252);
    $num = 0;
    foreach ($despachos as $d) {
        $num++;
        if ($pdf->GetY() > 190) {
            $pdf->AddPage();
            $dibujarCabecera();
            $pdf->SetFillColor(248, 250, 252);
        }

        $fondo = ($num % 2 === 0);
        $alto = 5.0;
        $ruta = $d['nombre_rutas'] ?: '-';
        $bus = trim(($d['disco_buses'] ?: '') . ($d['placa_buses'] ? ' (' . $d['placa_buses'] . ')' : ''));

        $pdf->Cell($anchosFijos['num'], $alto, (string)$num, 0, 0, 'C', $fondo);
        $fechaMostrar = $d['fecha_despacho'] ? date('d/m/y', strtotime($d['fecha_despacho'])) : '-';
        $horaMostrar = $d['hora_despacho'] ?: ($d['hora_viaje'] ?: '');
        $pdf->Cell($anchosFijos['fecha'], $alto, trim($fechaMostrar . ' ' . $horaMostrar), 0, 0, 'C', $fondo);
        $pdf->Cell($anchosFijos['viaje'], $alto, '#' . $d['id_viaje'], 0, 0, 'C', $fondo);
        $pdf->Cell($anchosFijos['ruta'], $alto, despachosRecortar($ruta, $anchosFijos['ruta']), 0, 0, 'L', $fondo);
        $pdf->Cell($anchosFijos['bus'], $alto, despachosRecortar($bus, $anchosFijos['bus']), 0, 0, 'C', $fondo);
        $pdf->Cell($anchosFijos['usuario'], $alto, despachosRecortar($d['usuario_despacho'], $anchosFijos['usuario']), 0, 0, 'L', $fondo);
        $pdf->Cell($anchosFijos['oficina'], $alto, despachosRecortar($d['oficina_nombre'], $anchosFijos['oficina']), 0, 0, 'L', $fondo);
        $pdf->Cell($anchosFijos['pas'], $alto, (string)(int)$d['pasajeros'], 0, 0, 'C', $fondo);
        $pdf->Cell($anchosFijos['vendido'], $alto, number_format((float)$d['total_vendido'], 2), 0, 0, 'R', $fondo);

        $montos = $conceptosPorDespacho[(int)$d['id_despacho_viaje']] ?? [];
        $resumenOtros = 0.0;
        foreach ($conceptos as $indice => $c) {
            if (!empty($c['resumen'])) {
                // "OTROS COBROS" suma los conceptos que no tienen columna propia
                $sumaConocidos = 0.0;
                foreach ($conceptos as $otro) {
                    if (!empty($otro['resumen'])) continue;
                    $sumaConocidos += (float)($montos[$otro['concepto']] ?? 0);
                }
                $sumaTotal = 0.0;
                foreach ($montos as $valor) {
                    $sumaTotal += (float)$valor;
                }
                $resumenOtros = max(0.0, $sumaTotal - $sumaConocidos);
                $pdf->Cell($anchoConcepto, $alto, $resumenOtros > 0 ? number_format($resumenOtros, 2) : '0.00', 0, 0, 'R', $fondo);
                continue;
            }
            $valor = (float)($montos[$c['concepto']] ?? 0);
            $pdf->Cell($anchoConcepto, $alto, $valor > 0 ? number_format($valor, 2) : '0.00', 0, 0, 'R', $fondo);
        }

        $pdf->Cell($anchosFijos['retenido'], $alto, number_format((float)$d['total_retenido'], 2), 0, 0, 'R', $fondo);
        $pdf->Cell($anchosFijos['entrega'], $alto, number_format((float)$d['entrega_despacho_viaje'], 2), 0, 0, 'R', $fondo);
        $pdf->Ln();
    }

    if (empty($despachos)) {
        $pdf->SetFont('helvetica', 'I', 8);
        $pdf->Cell(0, 8, 'No se encontraron despachos con los filtros seleccionados.', 0, 1, 'C');
    } else {
        // ─── Totales ──────────────────────────────────────────────────
        $pdf->SetDrawColor(203, 213, 225);
        $pdf->SetLineWidth(0.3);
        $pdf->Line(10, $pdf->GetY() + 1, 287, $pdf->GetY() + 1);
        $pdf->Ln(2);
        $pdf->SetFont('helvetica', 'B', 7);

        $anchoTexto = $anchosFijos['num'] + $anchosFijos['fecha'] + $anchosFijos['viaje'] + $anchosFijos['ruta']
            + $anchosFijos['bus'] + $anchosFijos['usuario'] + $anchosFijos['oficina'];
        $pdf->Cell($anchoTexto, 6, 'TOTALES (' . $totales['despachos'] . ' despacho/s)', 0, 0, 'R');
        $pdf->Cell($anchosFijos['pas'], 6, (string)$totales['pasajeros'], 0, 0, 'C');
        $pdf->Cell($anchosFijos['vendido'], 6, number_format($totales['vendido'], 2), 0, 0, 'R');
        foreach ($conceptos as $c) {
            $pdf->Cell($anchoConcepto, 6, number_format((float)$c['monto'], 2), 0, 0, 'R');
        }
        $pdf->Cell($anchosFijos['retenido'], 6, number_format($totales['retenido'], 2), 0, 0, 'R');
        $pdf->Cell($anchosFijos['entrega'], 6, number_format($totales['entrega'], 2), 0, 0, 'R');
        $pdf->Ln();
    }

    ob_end_clean();
    $pdf->Output('despachos_oficina_' . date('Ymd_His') . '.pdf', 'I');
} catch (Throwable $e) {
    if (ob_get_level() > 0) {
        ob_end_clean();
    }
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'No se pudo generar el reporte de despachos: ' . $e->getMessage();
}

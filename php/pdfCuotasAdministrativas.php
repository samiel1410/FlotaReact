<?php
/**
 * Reporte de cuotas administrativas por oficina / agencia / sucursal.
 *
 * Filtros (query string):
 *   id_sucursal          oficina (id_sucursal o suc_codigo_sucursal)
 *   fecha_desde          YYYY-MM-DD
 *   fecha_hasta          YYYY-MM-DD
 *   estado               pendiente | pagado | anulado
 *   id_concepto_cuota    categoría (concepto) de la cuota
 *
 * Replica el criterio del listado del sistema (`/deuda/listar` con
 * id_tipo_deuda = 3): cuotas emitidas como deuda (tipo 3) + cuotas emitidas
 * como cobro con concepto administrativo, excluyendo los conceptos que son
 * propios de un despacho.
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

if (!function_exists('cuotasFiltroSql')) {
    /** Devuelve true si la tabla/columna existe (para instalaciones sin migrar). */
    function cuotasExisteColumna($conn, $tabla, $columna)
    {
        static $cache = [];
        $clave = $tabla . '.' . $columna;
        if (array_key_exists($clave, $cache)) {
            return $cache[$clave];
        }
        $tablaEsc = mysqli_real_escape_string($conn, $tabla);
        $columnaEsc = mysqli_real_escape_string($conn, $columna);
        $sql = "SELECT COLUMN_NAME FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '$tablaEsc' AND COLUMN_NAME = '$columnaEsc' LIMIT 1";
        $res = @mysqli_query($conn, $sql);
        $cache[$clave] = $res ? (mysqli_num_rows($res) > 0) : false;
        return $cache[$clave];
    }

    function cuotasExisteTabla($conn, $tabla)
    {
        static $cache = [];
        if (array_key_exists($tabla, $cache)) {
            return $cache[$tabla];
        }
        $tablaEsc = mysqli_real_escape_string($conn, $tabla);
        $sql = "SELECT TABLE_NAME FROM information_schema.TABLES
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '$tablaEsc' LIMIT 1";
        $res = @mysqli_query($conn, $sql);
        $cache[$tabla] = $res ? (mysqli_num_rows($res) > 0) : false;
        return $cache[$tabla];
    }
}

if (!function_exists('cuotasCodigosOficina')) {
    /** Códigos con los que puede estar guardada una oficina (id y código). */
    function cuotasCodigosOficina($conn, $idSucursal)
    {
        $codigos = [(string)$idSucursal];
        $idEsc = (int)$idSucursal;
        $res = @mysqli_query($conn, "SELECT id_sucursal, suc_codigo_sucursal FROM sucursal2
                                      WHERE id_sucursal = $idEsc OR suc_codigo_sucursal = '$idEsc' LIMIT 1");
        if ($res && ($fila = mysqli_fetch_assoc($res))) {
            $codigos[] = (string)$fila['id_sucursal'];
            $codigos[] = (string)$fila['suc_codigo_sucursal'];
        }
        return array_values(array_unique(array_filter($codigos, function ($c) { return $c !== ''; })));
    }
}

if (!function_exists('cuotasFecha')) {
    function cuotasFecha($valor)
    {
        if (!$valor || $valor === '0000-00-00' || $valor === '0000-00-00 00:00:00') {
            return '-';
        }
        $ts = strtotime($valor);
        return $ts ? date('d/m/Y', $ts) : '-';
    }
}

if (!class_exists('ReporteCuotasAdminPdf')) {
    /** PDF del reporte: el pie de página se dibuja sin provocar saltos. */
    class ReporteCuotasAdminPdf extends TCPDF
    {
        public function Footer()
        {
            $this->SetY(-14);
            $this->SetFont('helvetica', 'I', 6.5);
            $this->SetTextColor(148, 163, 184);
            $this->Cell(0, 4, 'Reporte generado por el sistema  |  Pagina ' . $this->getAliasNumPage() . ' de ' . $this->getAliasNbPages(), 0, 0, 'C');
        }
    }
}

try {
    $conn = conexion();
    mysqli_query($conn, "SET SESSION sql_mode = ''");

    $id_sucursal = (int)($_GET['id_sucursal'] ?? 0);
    $fecha_desde = trim((string)($_GET['fecha_desde'] ?? ''));
    $fecha_hasta = trim((string)($_GET['fecha_hasta'] ?? ''));
    $estado = trim((string)($_GET['estado'] ?? ''));
    $id_concepto_cuota = (int)($_GET['id_concepto_cuota'] ?? 0);

    $esFecha = function ($valor) {
        return (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', $valor);
    };
    if (!$esFecha($fecha_desde)) $fecha_desde = '';
    if (!$esFecha($fecha_hasta)) $fecha_hasta = '';
    if ($fecha_desde && !$fecha_hasta) $fecha_hasta = $fecha_desde;
    if ($fecha_hasta && !$fecha_desde) $fecha_desde = $fecha_hasta;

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

    $tieneCategoria = cuotasExisteColumna($conn, 'deudas', 'id_concepto_cuota') && cuotasExisteTabla($conn, 'concepto_cuota_administrativa');
    $tieneOficinaDeuda = cuotasExisteColumna($conn, 'deudas', 'id_fksucursal_deuda');
    $colOficinaDeuda = $tieneOficinaDeuda
        ? 'COALESCE(NULLIF(d.id_fksucursal_deuda, 0), uc.id_fksucursal_usuario)'
        : 'uc.id_fksucursal_usuario';

    // ─── Filtros comunes ──────────────────────────────────────────────
    $whereDeuda = 'WHERE (d.concepto NOT LIKE "%DESPACHO%" AND IFNULL(d.observacion, "") NOT LIKE "%despacho%")';
    $whereCobro = 'WHERE (tc.nombre_tipo_cobros = "CUOTA ADMINISTRATIVA" OR tc.nombre_tipo_cobros LIKE "%ADMINISTRATIVA%")
                     AND tc.nombre_tipo_cobros NOT LIKE "%DESPACHO%"
                     AND IFNULL(c.observacion_cobros, "") NOT LIKE "%despacho%"';
    $cobroPagado = "(c.estado_cobros = 1 OR IFNULL(c.observacion_cobros, '') LIKE '%Pagado por retenciones%')";

    if ($estado === 'pendiente' || $estado === 'pagado' || $estado === 'anulado') {
        $whereDeuda .= " AND d.estado = '" . mysqli_real_escape_string($conn, $estado) . "'";
        if ($estado === 'pagado') {
            $whereCobro .= " AND $cobroPagado";
        } elseif ($estado === 'anulado') {
            $whereCobro .= ' AND (c.estado_cobros = 2 OR c.observacion_cobros LIKE "%ANULADO%")';
        } else {
            $whereCobro .= " AND c.estado_cobros = 0 AND IFNULL(c.observacion_cobros, \"\") NOT LIKE \"%ANULADO%\" AND NOT $cobroPagado";
        }
    }
    if ($estado !== 'anulado') {
        $whereDeuda .= " AND NOT (d.estado = 'anulado' AND IFNULL(d.observacion, '') LIKE '%ELIMINADO POR SUPERADMIN%')";
        $whereCobro .= " AND NOT (c.estado_cobros = 2 AND IFNULL(c.motivo_anulacion_cobros, '') LIKE 'ELIMINADO POR SUPERADMIN%')";
    }
    if ($fecha_desde && $fecha_hasta) {
        $whereDeuda .= " AND DATE(d.fecha_creacion) BETWEEN '$fecha_desde' AND '$fecha_hasta'";
        $whereCobro .= " AND ((DATE(c.fecha_creacion_cobros) BETWEEN '$fecha_desde' AND '$fecha_hasta')
                          OR (c.fecha_cobros IS NOT NULL AND c.fecha_cobros > '1970-01-01'
                              AND c.fecha_cobros BETWEEN '$fecha_desde' AND '$fecha_hasta'))";
    }
    if ($id_sucursal > 0) {
        $codigos = cuotasCodigosOficina($conn, $id_sucursal);
        $lista = implode(',', array_map(function ($c) use ($conn) {
            return "'" . mysqli_real_escape_string($conn, $c) . "'";
        }, $codigos));
        $whereDeuda .= " AND $colOficinaDeuda IN ($lista)";
        $whereCobro .= " AND c.id_fksucursal_cobros IN ($lista)";
    }

    $filtroCategoria = '';
    if ($id_concepto_cuota > 0 && $tieneCategoria) {
        $filtroCategoria = " WHERE categoria_id = $id_concepto_cuota ";
    }

    // ─── Consulta (deudas tipo 3 + cobros administrativos) ────────────
    $selectCategoria = $tieneCategoria ? 'd.id_concepto_cuota AS categoria_id, cca.nombre_concepto AS categoria' : 'NULL AS categoria_id, NULL AS categoria';
    $joinCategoria = $tieneCategoria ? ' LEFT JOIN concepto_cuota_administrativa cca ON cca.id_concepto_cuota = d.id_concepto_cuota ' : '';

    $union = "
        SELECT d.id_deuda AS id_registro,
               d.fecha_creacion AS fecha,
               COALESCE(NULLIF(TRIM(CONCAT(p.per_nombres_persona, ' ', p.per_apellidos_personal)), ''), 'Socio sin asignar') AS socio,
               b.disco_buses AS bus,
               d.concepto AS concepto,
               $selectCategoria,
               d.valor_original AS emitido,
               d.valor_pagado AS pagado,
               d.saldo_pendiente AS pendiente,
               d.estado AS estado
        FROM deudas d
        LEFT JOIN buses b ON b.id_buses = d.id_bus
        LEFT JOIN personal p ON p.id_personal = d.id_socio
        LEFT JOIN usuario uc ON uc.id_usuario = d.id_usuario_crea
        $joinCategoria
        $whereDeuda

        UNION ALL

        SELECT c.id_cobros AS id_registro,
               IF(c.fecha_cobros IS NOT NULL AND c.fecha_cobros > '1970-01-01', c.fecha_cobros, c.fecha_creacion_cobros) AS fecha,
               COALESCE(NULLIF(TRIM(CONCAT(p.per_nombres_persona, ' ', p.per_apellidos_personal)), ''), 'Socio sin asignar') AS socio,
               b.disco_buses AS bus,
               COALESCE(tc.nombre_tipo_cobros, 'Cuota administrativa') AS concepto,
               NULL AS categoria_id,
               NULL AS categoria,
               c.monto_cobros AS emitido,
               IF($cobroPagado, c.monto_cobros, 0) AS pagado,
               CASE
                   WHEN c.estado_cobros = 2 OR c.observacion_cobros LIKE '%ANULADO%' THEN 0
                   WHEN $cobroPagado THEN 0
                   ELSE c.monto_cobros
               END AS pendiente,
               CASE
                   WHEN c.estado_cobros = 2 OR c.observacion_cobros LIKE '%ANULADO%' THEN 'anulado'
                   WHEN $cobroPagado THEN 'pagado'
                   ELSE 'pendiente'
               END AS estado
        FROM cobros c
        LEFT JOIN tipo_cobros tc ON c.tipo_cobro = tc.id_tipo_cobros
        LEFT JOIN buses b ON c.id_fkbus_cobros = b.id_buses
        LEFT JOIN personal p ON p.id_personal = COALESCE(b.id_fksocio_buses, b.id_fkpersonal_buses)
        $whereCobro
    ";

    $sql = "SELECT * FROM ($union) AS cuotas $filtroCategoria ORDER BY fecha ASC, id_registro ASC";
    $res = mysqli_query($conn, $sql);
    if (!$res) {
        throw new Exception('No se pudieron consultar las cuotas: ' . mysqli_error($conn));
    }

    $filas = [];
    $totEmitido = 0.0;
    $totPagado = 0.0;
    $totPendiente = 0.0;
    while ($fila = mysqli_fetch_assoc($res)) {
        if ($fila['estado'] !== 'anulado') {
            $totEmitido += (float)$fila['emitido'];
            $totPagado += (float)$fila['pagado'];
            $totPendiente += (float)$fila['pendiente'];
        }
        $filas[] = $fila;
    }

    // Nombre del concepto filtrado (para el encabezado)
    $conceptoNombre = '';
    if ($id_concepto_cuota > 0 && $tieneCategoria) {
        $resCon = @mysqli_query($conn, "SELECT nombre_concepto FROM concepto_cuota_administrativa WHERE id_concepto_cuota = $id_concepto_cuota LIMIT 1");
        if ($resCon && ($filaCon = mysqli_fetch_assoc($resCon))) {
            $conceptoNombre = $filaCon['nombre_concepto'];
        }
    }

    // ─── PDF ──────────────────────────────────────────────────────────
    $pdf = new ReporteCuotasAdminPdf('P', 'mm', 'A4', true, 'UTF-8', false);
    $pdf->SetCreator($empresa['razon_social_empresa'] ?? 'Sistema');
    $pdf->SetAuthor($empresa['razon_social_empresa'] ?? 'Sistema');
    $pdf->SetTitle('Cuotas administrativas por oficina');
    $pdf->SetMargins(12, 12, 12);
    $pdf->SetAutoPageBreak(true, 18);
    $pdf->setImageScale(1.25);
    $pdf->AddPage();

    $rutaLogo = function_exists('logoEmpresaParaPdf') ? logoEmpresaParaPdf($conn, 'cuotas_admin') : null;
    $y = 12;
    $xEmpresa = 12;
    if ($rutaLogo && function_exists('imprimirLogoTcpdfA4')) {
        $logo = imprimirLogoTcpdfA4($pdf, $rutaLogo, 12, 11, 30, 18);
        if (!empty($logo['h'])) {
            $y = 11 + $logo['h'] + 2;
            $xEmpresa = 48;
        }
    }

    $pdf->SetXY($xEmpresa, 12);
    $pdf->SetFont('helvetica', 'B', 12);
    $pdf->Cell(0, 5, $empresa['razon_social_empresa'] ?? '', 0, 1, 'L');
    $pdf->SetX($xEmpresa);
    $pdf->SetFont('helvetica', '', 8);
    if (!empty($empresa['ruc_empresa'])) {
        $pdf->Cell(0, 4, 'RUC: ' . $empresa['ruc_empresa'], 0, 1, 'L');
        $pdf->SetX($xEmpresa);
    }
    if (!empty($empresa['direccion_empresa'])) {
        $pdf->Cell(0, 4, $empresa['direccion_empresa'], 0, 1, 'L');
        $pdf->SetX($xEmpresa);
    }
    if (!empty($empresa['telefono_empresa'])) {
        $pdf->Cell(0, 4, 'Tel: ' . $empresa['telefono_empresa'], 0, 1, 'L');
    }

    $yTitulo = max($y, $pdf->GetY() + 1);
    $pdf->SetY($yTitulo);
    $pdf->SetDrawColor(37, 99, 235);
    $pdf->SetLineWidth(0.6);
    $pdf->Line(12, $pdf->GetY() + 1, 198, $pdf->GetY() + 1);
    $pdf->Ln(3);

    $pdf->SetFont('helvetica', 'B', 11);
    $pdf->SetTextColor(30, 41, 59);
    $pdf->Cell(0, 6, 'REPORTE DE CUOTAS ADMINISTRATIVAS', 0, 1, 'C');
    $pdf->SetFont('helvetica', 'B', 9);
    $pdf->SetTextColor(37, 99, 235);
    $pdf->Cell(0, 5, 'Oficina / Agencia: ' . $oficinaNombre, 0, 1, 'C');
    $pdf->SetTextColor(71, 85, 105);
    $pdf->SetFont('helvetica', '', 7.5);

    $partesFiltro = [];
    $partesFiltro[] = ($fecha_desde && $fecha_hasta)
        ? 'Periodo: ' . date('d/m/Y', strtotime($fecha_desde)) . ' al ' . date('d/m/Y', strtotime($fecha_hasta))
        : 'Periodo: todos los registros';
    $partesFiltro[] = 'Estado: ' . ($estado !== '' ? strtoupper($estado) : 'TODOS');
    if ($conceptoNombre !== '') {
        $partesFiltro[] = 'Concepto: ' . $conceptoNombre;
    }
    $pdf->Cell(0, 4, implode('   |   ', $partesFiltro), 0, 1, 'C');
    $pdf->Cell(0, 4, 'Emitido: ' . date('d/m/Y H:i'), 0, 1, 'C');
    $pdf->Ln(2);

    // ─── Cabecera de la tabla ─────────────────────────────────────────
    // 186 mm disponibles (A4 210 - márgenes de 12)
    $anchos = [8, 16, 40, 15, 32, 20, 20, 20, 15];
    $titulos = ['#', 'Fecha', 'Socio', 'Bus', 'Concepto', 'Emitido', 'Pagado', 'Pendiente', 'Estado'];
    $alineacion = ['C', 'C', 'L', 'C', 'L', 'R', 'R', 'R', 'C'];

    $dibujarCabecera = function () use ($pdf, $anchos, $titulos, $alineacion) {
        $pdf->SetFillColor(37, 99, 235);
        $pdf->SetTextColor(255, 255, 255);
        $pdf->SetFont('helvetica', 'B', 7.5);
        foreach ($titulos as $i => $titulo) {
            $pdf->Cell($anchos[$i], 6, $titulo, 0, 0, $alineacion[$i], true);
        }
        $pdf->Ln();
        $pdf->SetTextColor(30, 41, 59);
    };

    $dibujarCabecera();

    $pdf->SetFont('helvetica', '', 7.5);
    $pdf->SetFillColor(248, 250, 252);
    $num = 0;
    foreach ($filas as $fila) {
        $num++;
        if ($pdf->GetY() > 262) {
            $pdf->AddPage();
            $dibujarCabecera();
            $pdf->SetFont('helvetica', '', 7.5);
        }

        $fondo = ($num % 2 === 0);
        $conceptoTexto = $fila['categoria'] ? $fila['categoria'] : $fila['concepto'];
        $altoFila = 5.2;

        $pdf->Cell($anchos[0], $altoFila, (string)$num, 0, 0, 'C', $fondo);
        $pdf->Cell($anchos[1], $altoFila, cuotasFecha($fila['fecha']), 0, 0, 'C', $fondo);
        $pdf->Cell($anchos[2], $altoFila, mb_strimwidth((string)$fila['socio'], 0, 34, '...', 'UTF-8'), 0, 0, 'L', $fondo);
        $pdf->Cell($anchos[3], $altoFila, mb_strimwidth((string)$fila['bus'], 0, 12, '...', 'UTF-8'), 0, 0, 'C', $fondo);
        $pdf->Cell($anchos[4], $altoFila, mb_strimwidth((string)$conceptoTexto, 0, 26, '...', 'UTF-8'), 0, 0, 'L', $fondo);
        $pdf->Cell($anchos[5], $altoFila, number_format((float)$fila['emitido'], 2), 0, 0, 'R', $fondo);
        $pdf->Cell($anchos[6], $altoFila, number_format((float)$fila['pagado'], 2), 0, 0, 'R', $fondo);
        $pdf->Cell($anchos[7], $altoFila, number_format((float)$fila['pendiente'], 2), 0, 0, 'R', $fondo);
        $pdf->Cell($anchos[8], $altoFila, strtoupper((string)$fila['estado']), 0, 0, 'C', $fondo);
        $pdf->Ln();
    }

    if (empty($filas)) {
        $pdf->SetFont('helvetica', 'I', 8);
        $pdf->Cell(0, 8, 'No se encontraron cuotas con los filtros seleccionados.', 0, 1, 'C');
    }

    // ─── Totales ──────────────────────────────────────────────────────
    if (!empty($filas)) {
        $pdf->SetDrawColor(203, 213, 225);
        $pdf->SetLineWidth(0.3);
        $pdf->Line(12, $pdf->GetY() + 1, 198, $pdf->GetY() + 1);
        $pdf->Ln(2);
        $pdf->SetFont('helvetica', 'B', 8);
        $pdf->Cell(array_sum(array_slice($anchos, 0, 5)), 6, 'TOTALES (' . count($filas) . ' registro/s)', 0, 0, 'R');
        $pdf->Cell($anchos[5], 6, number_format($totEmitido, 2), 0, 0, 'R');
        $pdf->Cell($anchos[6], 6, number_format($totPagado, 2), 0, 0, 'R');
        $pdf->Cell($anchos[7], 6, number_format($totPendiente, 2), 0, 0, 'R');
        $pdf->Cell($anchos[8], 6, '', 0, 0, 'C');
        $pdf->Ln();
    }

    ob_end_clean();
    $pdf->Output('cuotas_administrativas_' . date('Ymd_His') . '.pdf', 'I');
} catch (Throwable $e) {
    if (ob_get_level() > 0) {
        ob_end_clean();
    }
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'No se pudo generar el reporte de cuotas administrativas: ' . $e->getMessage();
}

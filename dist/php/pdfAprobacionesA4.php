<?php
/**
 * Reporte A4 (horizontal) de Aprobaciones de Caja.
 *
 * Lista los movimientos de `caja_detalle` (altas y solicitudes de anulación)
 * con su estado de aprobación. Replica los filtros del listado
 * `GET /caja/listadodetallecajaAprobacion`:
 *
 *   estado    PENDIENTE (por defecto) | APROBADO (EMITIDA/ANULADA) |
 *             NO_APROBADO (CANCELADO) | TODOS
 *   usuario   id de usuario o texto del nombre/apellido
 *   fecha     YYYY-MM-DD (fecha del movimiento)
 *
 * Otros parámetros:
 *   usuario_impresion  Nombre que se muestra en el pie de página.
 *   tenantId           Lo usa db.php para resolver la base del tenant.
 *
 * Se muestra embebido (inline) para verse dentro del iframe del frontend.
 */

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit();
}

ob_start();
require_once 'library/tcpdf.php';
require_once 'db.php';
require_once 'pdf_utils.php';
require_once 'branding.php';

date_default_timezone_set('America/Guayaquil');

if (!function_exists('aprobEsc')) {
    function aprobEsc($valor)
    {
        return htmlspecialchars((string)$valor, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }
}

if (!function_exists('aprobResolverEstado')) {
    /**
     * Traduce el parámetro `estado` del filtro a los estados de la BD.
     * Mismo mapeo que la clase listadodetallecajaAprobacionClase del backend.
     */
    function aprobResolverEstado($raw)
    {
        $clave = preg_replace('/[\s-]+/', '_', trim((string)$raw));
        $clave = strtoupper($clave === '' ? 'PENDIENTE' : $clave);

        $mapa = [
            'PENDIENTE' => [['PENDIENTE'], 'Pendientes'],
            'APROBADO' => [['EMITIDA', 'ANULADA'], 'Aprobados (EMITIDA / ANULADA)'],
            'APROBADA' => [['EMITIDA', 'ANULADA'], 'Aprobados (EMITIDA / ANULADA)'],
            'APROBADOS' => [['EMITIDA', 'ANULADA'], 'Aprobados (EMITIDA / ANULADA)'],
            'APROBADAS' => [['EMITIDA', 'ANULADA'], 'Aprobados (EMITIDA / ANULADA)'],
            'NO_APROBADO' => [['CANCELADO'], 'No aprobados (CANCELADO)'],
            'NO_APROBADA' => [['CANCELADO'], 'No aprobados (CANCELADO)'],
            'NO_APROBADOS' => [['CANCELADO'], 'No aprobados (CANCELADO)'],
            'NO_APROBADAS' => [['CANCELADO'], 'No aprobados (CANCELADO)'],
            'RECHAZADO' => [['CANCELADO'], 'No aprobados (CANCELADO)'],
            'RECHAZADA' => [['CANCELADO'], 'No aprobados (CANCELADO)'],
            'RECHAZADOS' => [['CANCELADO'], 'No aprobados (CANCELADO)'],
            'RECHAZADAS' => [['CANCELADO'], 'No aprobados (CANCELADO)'],
            'CANCELADO' => [['CANCELADO'], 'No aprobados (CANCELADO)'],
            'CANCELADA' => [['CANCELADO'], 'No aprobados (CANCELADO)'],
            'CANCELADOS' => [['CANCELADO'], 'No aprobados (CANCELADO)'],
            'CANCELADAS' => [['CANCELADO'], 'No aprobados (CANCELADO)'],
            'EMITIDA' => [['EMITIDA'], 'Aprobados (solo EMITIDA)'],
            'EMITIDAS' => [['EMITIDA'], 'Aprobados (solo EMITIDA)'],
            'ANULADA' => [['ANULADA'], 'Anuladas (ANULADA)'],
            'ANULADAS' => [['ANULADA'], 'Anuladas (ANULADA)'],
            'TODOS' => [[], 'Todos los estados'],
            'TODAS' => [[], 'Todos los estados'],
            'TODO' => [[], 'Todos los estados'],
        ];

        if (isset($mapa[$clave])) {
            return ['estados' => $mapa[$clave][0], 'label' => $mapa[$clave][1], 'clave' => $clave];
        }
        return ['estados' => ['PENDIENTE'], 'label' => 'Pendientes', 'clave' => 'PENDIENTE'];
    }
}

if (!function_exists('aprobEtiquetaEstado')) {
    /** Etiqueta legible y clase de color para el estado de una fila. */
    function aprobEtiquetaEstado($estado)
    {
        switch ($estado) {
            case 'PENDIENTE':
                return ['PENDIENTE', 'ambar'];
            case 'EMITIDA':
                return ['APROBADO', 'verde'];
            case 'ANULADA':
                return ['ANULADA', 'teal'];
            case 'CANCELADO':
                return ['NO APROBADO', 'rojo'];
            default:
                return [$estado !== '' ? $estado : '-', 'gris'];
        }
    }
}

if (!class_exists('ReporteAprobacionesCajaPdf')) {
    class ReporteAprobacionesCajaPdf extends TCPDF
    {
        public $usuarioImpresion = '';
        public $fechaGeneracion = '';

        public function Footer()
        {
            $this->SetY(-10);
            $this->SetFont('helvetica', '', 6.3);
            $this->SetTextColor(100, 116, 139);
            $this->SetX($this->lMargin);
            $izquierda = 'Impreso por: ' . $this->usuarioImpresion . '  |  ' . brand_name() . ' - ' . brand_tagline();
            $derecha = 'Generado: ' . $this->fechaGeneracion . '  |  Pag. ' . $this->getAliasNumPage() . ' de ' . $this->getAliasNbPages();
            $this->Cell(165, 4, $izquierda, 0, 0, 'L');
            $this->Cell(116, 4, $derecha, 0, 0, 'R');
        }
    }
}

try {
    $conn = conexion();
    mysqli_query($conn, "SET SESSION sql_mode = ''");

    // ─── PARÁMETROS ──────────────────────────────────────────────────────────
    $estadoFiltro = aprobResolverEstado($_GET['estado'] ?? '');
    $usuario = trim((string)($_GET['usuario'] ?? ''));

    $fecha = trim((string)($_GET['fecha'] ?? ''));
    $tsFecha = $fecha !== '' ? strtotime($fecha) : false;
    if ($fecha !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $fecha)) {
        $fecha = '';
        $tsFecha = false;
    }
    $fechaLabel = $tsFecha ? date('d/m/Y', $tsFecha) : 'Todas';

    $usuario_impresion = trim(strip_tags((string)($_GET['usuario_impresion'] ?? '')));
    if (function_exists('mb_substr')) {
        $usuario_impresion = mb_substr($usuario_impresion, 0, 90, 'UTF-8');
    } else {
        $usuario_impresion = substr($usuario_impresion, 0, 90);
    }
    if ($usuario_impresion === '' && !empty($_SESSION['id_usuario'])) {
        $idUsu = (int)$_SESSION['id_usuario'];
        if ($idUsu > 0) {
            $resUsu = @mysqli_query($conn, "SELECT CONCAT(COALESCE(nombre_usuario,''), ' ', COALESCE(apellido_usuario,'')) AS nombre FROM usuario WHERE id_usuario = $idUsu LIMIT 1");
            if ($resUsu && ($filaUsu = mysqli_fetch_assoc($resUsu))) {
                $usuario_impresion = trim((string)$filaUsu['nombre']);
            }
        }
    }
    if ($usuario_impresion === '') {
        $usuario_impresion = 'Sistema';
    }

    // ─── EMPRESA ─────────────────────────────────────────────────────────────
    $empresa = [];
    $resEmp = @mysqli_query($conn, "SELECT nombre_comercial_empresa, razon_social_empresa, ruc_empresa, direccion_empresa, telefono_empresa FROM empresa LIMIT 1");
    if ($resEmp) {
        $empresa = mysqli_fetch_assoc($resEmp) ?: [];
    }
    $empresaNombre = trim((string)($empresa['nombre_comercial_empresa'] ?? ''));
    if ($empresaNombre === '') {
        $empresaNombre = trim((string)($empresa['razon_social_empresa'] ?? ''));
    }
    if ($empresaNombre === '') {
        $empresaNombre = brand_name();
    }
    $rucEmpresa = trim((string)($empresa['ruc_empresa'] ?? ''));
    $contactoEmpresa = [];
    if (!empty($empresa['direccion_empresa'])) {
        $contactoEmpresa[] = trim((string)$empresa['direccion_empresa']);
    }
    if (!empty($empresa['telefono_empresa'])) {
        $contactoEmpresa[] = 'Tel: ' . trim((string)$empresa['telefono_empresa']);
    }

    // ─── CONSULTA (mismos filtros que el listado) ────────────────────────────
    $sql = "SELECT
                cd.id_caja_detalle,
                cd.numero_detalle_caja,
                cd.fecha_caja_detalle,
                CONCAT(COALESCE(u.nombre_usuario, ''), ' ', COALESCE(u.apellido_usuario, '')) AS usuario,
                s.nombre_sucursal,
                cd.estado_caja_detalle,
                cd.tipo_caja_detalle,
                cd.numero_documento_caja_detalle,
                cd.nombre_socio_caja_detalle,
                cd.monto_caja_detalle,
                cd.observacion_caja_detalle,
                cd.motivo_anulacion_detalle_caja,
                cd.fecha_anulacion_detalle_caja,
                cd.motivo_cancelacion_detalle_caja,
                CONCAT(COALESCE(uc.nombre_usuario, ''), ' ', COALESCE(uc.apellido_usuario, '')) AS usuario_cancelacion
            FROM caja_detalle cd
            INNER JOIN caja c ON c.id_caja = cd.id_fkcaja
            INNER JOIN sucursal2 s ON s.suc_codigo_sucursal = c.id_fksucursal_caja
            INNER JOIN usuario u ON u.id_usuario = c.id_fkusuario_caja
            LEFT JOIN usuario uc ON uc.id_usuario = cd.id_fkusuario_cancelacion
            WHERE 1=1";

    $tipos = '';
    $params = [];

    if ($fecha !== '') {
        $sql .= " AND DATE(cd.fecha_caja_detalle) = ? ";
        $tipos .= 's';
        $params[] = $fecha;
    }
    if ($usuario !== '') {
        $nombreUsuarioSql = "CONCAT(COALESCE(u.nombre_usuario, ''), ' ', COALESCE(u.apellido_usuario, ''))";
        if (preg_match('/^\d+$/', $usuario)) {
            $sql .= " AND (c.id_fkusuario_caja = ? OR $nombreUsuarioSql LIKE ?) ";
            $tipos .= 'ss';
            $params[] = (int)$usuario;
            $params[] = '%' . $usuario . '%';
        } else {
            $sql .= " AND $nombreUsuarioSql LIKE ? ";
            $tipos .= 's';
            $params[] = '%' . $usuario . '%';
        }
    }
    if (!empty($estadoFiltro['estados'])) {
        $marcadores = implode(', ', array_fill(0, count($estadoFiltro['estados']), '?'));
        $sql .= " AND UPPER(TRIM(COALESCE(cd.estado_caja_detalle, ''))) IN ($marcadores) ";
        $tipos .= str_repeat('s', count($estadoFiltro['estados']));
        foreach ($estadoFiltro['estados'] as $estadoSql) {
            $params[] = $estadoSql;
        }
    }

    $MAX_FILAS = 5000;
    $sql .= " ORDER BY cd.id_caja_detalle DESC LIMIT " . ($MAX_FILAS + 1);

    $stmt = $conn->prepare($sql);
    if (!$stmt) {
        throw new Exception('No se pudo preparar la consulta: ' . mysqli_error($conn));
    }
    if ($tipos !== '') {
        $stmt->bind_param($tipos, ...$params);
    }
    $stmt->execute();
    $res = $stmt->get_result();

    // ─── DATOS Y RESUMEN ─────────────────────────────────────────────────────
    $filas = [];
    $resumen = [
        'pendientes' => 0,
        'aprobados' => 0,
        'no_aprobados' => 0,
        'monto_pendiente' => 0.0,
        'monto_aprobado' => 0.0,
        'monto_no_aprobado' => 0.0,
        'ingresos' => 0.0,
        'egresos' => 0.0,
    ];
    $hayMas = false;

    while ($fila = $res->fetch_assoc()) {
        if (count($filas) >= $MAX_FILAS) {
            $hayMas = true;
            break;
        }
        $estadoFila = strtoupper(trim((string)($fila['estado_caja_detalle'] ?? '')));
        $tipoFila = strtoupper(trim((string)($fila['tipo_caja_detalle'] ?? '')));
        $montoFila = (float)($fila['monto_caja_detalle'] ?? 0);

        if ($estadoFila === 'PENDIENTE') {
            $resumen['pendientes']++;
            $resumen['monto_pendiente'] += $montoFila;
        } elseif (in_array($estadoFila, ['EMITIDA', 'ANULADA'], true)) {
            $resumen['aprobados']++;
            $resumen['monto_aprobado'] += $montoFila;
        } elseif ($estadoFila === 'CANCELADO') {
            $resumen['no_aprobados']++;
            $resumen['monto_no_aprobado'] += $montoFila;
        }

        if ($tipoFila === 'INGRESO') {
            $resumen['ingresos'] += $montoFila;
        } elseif ($tipoFila === 'EGRESO') {
            $resumen['egresos'] += $montoFila;
        }

        $filas[] = $fila;
    }
    $resumen['neto'] = $resumen['ingresos'] - $resumen['egresos'];
    $stmt->close();

    $dinero = function ($valor) {
        return '$' . number_format((float)$valor, 2);
    };

    // ─── HTML DEL REPORTE ────────────────────────────────────────────────────
    $html = '<html><head><meta charset="utf-8"><style>
        body { color:#1e293b; font-family: helvetica, sans-serif; font-size:7pt; }
        table { border-collapse: collapse; }
        .empresa { font-size: 11.5pt; font-weight: bold; color:#0f172a; }
        .empresa-sub { font-size: 6.8pt; color:#64748b; }
        .band { background-color:#0f172a; color:#ffffff; font-size:10pt; font-weight:bold; text-align:center; padding:5px 2px; }
        .band-sub { color:#334155; font-size:7.4pt; font-weight:bold; text-align:center; padding-top:3px; }
        .filtros { width:100%; margin-top:5px; }
        .filtros td { border:1px solid #cbd5e1; background-color:#f8fafc; padding:3px 4px; font-size:6.9pt; color:#334155; }
        .lbl { color:#64748b; font-size:5.7pt; font-weight:bold; }
        .kpis { width:100%; margin-top:5px; }
        .kpis td { border:1px solid #cbd5e1; background-color:#f8fafc; padding:3px 2px; text-align:center; }
        .kpi-t { font-size:5.5pt; color:#64748b; font-weight:bold; }
        .kpi-n { font-size:9pt; font-weight:bold; color:#0f172a; }
        .kpi-s { font-size:5.8pt; color:#64748b; }
        .nota { margin-top:4px; font-size:6.6pt; color:#92400e; text-align:right; }
        .data { width:100%; margin-top:4px; }
        .data th { background-color:#1e3a8a; color:#ffffff; font-size:5.9pt; font-weight:bold; text-align:center; border:1px solid #1e40af; padding:3px 2px; }
        .data td { font-size:6pt; border:1px solid #cbd5e1; padding:2.4px 2px; vertical-align:top; color:#1e293b; }
        .c { text-align:center; }
        .r { text-align:right; }
        .b { font-weight:bold; }
        .verde { color:#047857; font-weight:bold; }
        .rojo { color:#be123c; font-weight:bold; }
        .ambar { color:#b45309; font-weight:bold; }
        .teal { color:#0f766e; font-weight:bold; }
        .gris { color:#64748b; }
        .vacio { text-align:center; color:#94a3b8; padding:14px; font-size:7.5pt; }
    </style></head><body>';

    // Cabecera: empresa / generación
    $html .= '<table cellpadding="0" cellspacing="0" style="width:100%;"><tr>';
    $html .= '<td width="68%" style="vertical-align:middle;">';
    $html .= '<div class="empresa">' . aprobEsc($empresaNombre) . '</div>';
    if ($rucEmpresa !== '' || !empty($contactoEmpresa)) {
        $lineaEmpresa = [];
        if ($rucEmpresa !== '') {
            $lineaEmpresa[] = 'RUC: ' . aprobEsc($rucEmpresa);
        }
        if (!empty($contactoEmpresa)) {
            $lineaEmpresa[] = aprobEsc(implode(' · ', $contactoEmpresa));
        }
        $html .= '<div class="empresa-sub">' . implode(' &nbsp;·&nbsp; ', $lineaEmpresa) . '</div>';
    }
    $html .= '</td>';
    $html .= '<td width="32%" style="text-align:right;vertical-align:middle;">';
    $html .= '<div class="empresa-sub">Generado: <b>' . aprobEsc(date('d/m/Y H:i')) . '</b></div>';
    $html .= '<div class="empresa-sub">Impreso por: <b>' . aprobEsc($usuario_impresion) . '</b></div>';
    $html .= '</td></tr></table>';

    $html .= '<div class="band" style="margin-top:5px;">REPORTE DE APROBACIONES DE CAJA</div>';
    $html .= '<div class="band-sub">Formato A4 &nbsp;·&nbsp; Aprobado = EMITIDA / ANULADA &nbsp;·&nbsp; No aprobado = CANCELADO</div>';

    // Filtros aplicados
    $html .= '<table class="filtros" cellpadding="3" cellspacing="0"><tr>';
    $html .= '<td width="31%"><div class="lbl">ESTADO</div><b>' . aprobEsc($estadoFiltro['label']) . '</b></td>';
    $html .= '<td width="25%"><div class="lbl">USUARIO</div><b>' . aprobEsc($usuario !== '' ? $usuario : 'Todos') . '</b></td>';
    $html .= '<td width="22%"><div class="lbl">FECHA DEL MOVIMIENTO</div><b>' . aprobEsc($fechaLabel) . '</b></td>';
    $html .= '<td width="22%"><div class="lbl">REGISTROS</div><b>' . count($filas) . ($hayMas ? ' (máximo ' . $MAX_FILAS . ')' : '') . '</b></td>';
    $html .= '</tr></table>';

    // Indicadores del resultado filtrado
    $netoClase = $resumen['neto'] < 0 ? 'rojo' : 'verde';
    $html .= '<table class="kpis" cellpadding="2" cellspacing="0"><tr>';
    $html .= '<td width="14%"><div class="kpi-t">REGISTROS</div><div class="kpi-n">' . count($filas) . '</div><div class="kpi-s">en el reporte</div></td>';
    $html .= '<td width="14%"><div class="kpi-t">INGRESOS</div><div class="kpi-n" style="color:#047857;">' . aprobEsc($dinero($resumen['ingresos'])) . '</div><div class="kpi-s">todos los estados</div></td>';
    $html .= '<td width="14%"><div class="kpi-t">EGRESOS</div><div class="kpi-n" style="color:#be123c;">' . aprobEsc($dinero($resumen['egresos'])) . '</div><div class="kpi-s">todos los estados</div></td>';
    $html .= '<td width="14%"><div class="kpi-t">NETO</div><div class="kpi-n ' . $netoClase . '">' . aprobEsc($dinero($resumen['neto'])) . '</div><div class="kpi-s">ingresos - egresos</div></td>';
    $html .= '<td width="14.6%"><div class="kpi-t">PENDIENTES</div><div class="kpi-n" style="color:#b45309;">' . $resumen['pendientes'] . '</div><div class="kpi-s">' . aprobEsc($dinero($resumen['monto_pendiente'])) . '</div></td>';
    $html .= '<td width="14.6%"><div class="kpi-t">APROBADOS</div><div class="kpi-n" style="color:#047857;">' . $resumen['aprobados'] . '</div><div class="kpi-s">' . aprobEsc($dinero($resumen['monto_aprobado'])) . '</div></td>';
    $html .= '<td width="14.6%"><div class="kpi-t">NO APROBADOS</div><div class="kpi-n" style="color:#be123c;">' . $resumen['no_aprobados'] . '</div><div class="kpi-s">' . aprobEsc($dinero($resumen['monto_no_aprobado'])) . '</div></td>';
    $html .= '</tr></table>';

    if ($hayMas) {
        $html .= '<div class="nota">Se muestran los primeros ' . $MAX_FILAS . ' registros. Refine los filtros (fecha o usuario) para un reporte más corto.</div>';
    }

    // Tabla de datos
    $html .= '<table class="data" cellpadding="2" cellspacing="0">';
    $html .= '<thead><tr>';
    $html .= '<th width="3.5%">#</th>';
    $html .= '<th width="6%">Fecha</th>';
    $html .= '<th width="5.5%">Tipo</th>';
    $html .= '<th width="6.5%">Solicitud</th>';
    $html .= '<th width="7.5%">Estado</th>';
    $html .= '<th width="11%">Usuario</th>';
    $html .= '<th width="10%">Sucursal</th>';
    $html .= '<th width="11%">Socio</th>';
    $html .= '<th width="7.5%">Documento</th>';
    $html .= '<th width="12%">Observación</th>';
    $html .= '<th width="11.5%">Motivo / Rechazo</th>';
    $html .= '<th width="8%">Monto</th>';
    $html .= '</tr></thead><tbody>';

    if (empty($filas)) {
        $html .= '<tr><td colspan="12" class="vacio">No se encontraron registros para los filtros seleccionados.</td></tr>';
    } else {
        foreach ($filas as $indice => $fila) {
            $estadoFila = strtoupper(trim((string)($fila['estado_caja_detalle'] ?? '')));
            [$estadoTexto, $estadoClase] = aprobEtiquetaEstado($estadoFila);

            $tipoFila = strtoupper(trim((string)($fila['tipo_caja_detalle'] ?? '')));
            $tipoClase = $tipoFila === 'INGRESO' ? 'verde' : ($tipoFila === 'EGRESO' ? 'rojo' : 'gris');

            $motivoAnulacion = trim((string)($fila['motivo_anulacion_detalle_caja'] ?? ''));
            $motivoCancelacion = trim((string)($fila['motivo_cancelacion_detalle_caja'] ?? ''));
            $solicitud = $motivoAnulacion !== '' ? 'ANULACIÓN' : 'ALTA';
            $solicitudClase = $solicitud === 'ANULACIÓN' ? 'rojo' : 'gris';

            $fechaFila = '-';
            $fechaValor = trim((string)($fila['fecha_caja_detalle'] ?? ''));
            if ($fechaValor !== '' && strpos($fechaValor, '0000-00-00') !== 0) {
                $ts = strtotime($fechaValor);
                if ($ts) {
                    $fechaFila = date('d/m/Y', $ts);
                }
            }

            $motivosHtml = [];
            if ($motivoAnulacion !== '') {
                $motivosHtml[] = '<b>Anulación:</b> ' . aprobEsc($motivoAnulacion);
            }
            if ($motivoCancelacion !== '') {
                $por = trim((string)($fila['usuario_cancelacion'] ?? ''));
                $motivosHtml[] = '<b>Rechazo:</b> ' . aprobEsc($motivoCancelacion)
                    . ($por !== '' ? ' <span class="gris">(por ' . aprobEsc($por) . ')</span>' : '');
            }
            $motivoHtml = !empty($motivosHtml) ? implode('<br/>', $motivosHtml) : '<span class="gris">-</span>';

            $usuarioFila = trim((string)($fila['usuario'] ?? ''));
            $sucursalFila = trim((string)($fila['nombre_sucursal'] ?? ''));
            $socioFila = trim((string)($fila['nombre_socio_caja_detalle'] ?? ''));
            $documentoFila = trim((string)($fila['numero_documento_caja_detalle'] ?? ''));
            $observacionFila = trim((string)($fila['observacion_caja_detalle'] ?? ''));
            $montoFila = (float)($fila['monto_caja_detalle'] ?? 0);

            $bg = ($indice % 2 === 1) ? ' bgcolor="#f8fafc"' : '';

            $html .= '<tr style="page-break-inside: avoid;">';
            $html .= '<td class="c"' . $bg . '>' . aprobEsc(trim((string)($fila['numero_detalle_caja'] ?? '')) ?: '-') . '</td>';
            $html .= '<td class="c"' . $bg . '>' . aprobEsc($fechaFila) . '</td>';
            $html .= '<td class="c"' . $bg . '><span class="' . $tipoClase . '">' . aprobEsc($tipoFila !== '' ? $tipoFila : '-') . '</span></td>';
            $html .= '<td class="c"' . $bg . '><span class="' . $solicitudClase . '">' . aprobEsc($solicitud) . '</span></td>';
            $html .= '<td class="c"' . $bg . '><span class="' . $estadoClase . '">' . aprobEsc($estadoTexto) . '</span></td>';
            $html .= '<td' . $bg . '>' . aprobEsc($usuarioFila !== '' ? $usuarioFila : '-') . '</td>';
            $html .= '<td' . $bg . '>' . aprobEsc($sucursalFila !== '' ? $sucursalFila : '-') . '</td>';
            $html .= '<td' . $bg . '>' . aprobEsc($socioFila !== '' ? $socioFila : '-') . '</td>';
            $html .= '<td class="c"' . $bg . '>' . aprobEsc($documentoFila !== '' ? $documentoFila : '-') . '</td>';
            $html .= '<td' . $bg . '>' . aprobEsc($observacionFila !== '' ? $observacionFila : '-') . '</td>';
            $html .= '<td' . $bg . '>' . $motivoHtml . '</td>';
            $html .= '<td class="r b"' . $bg . '>' . aprobEsc($dinero($montoFila)) . '</td>';
            $html .= '</tr>';
        }
    }
    $html .= '</tbody></table></body></html>';

    // ─── GENERAR PDF A4 HORIZONTAL ───────────────────────────────────────────
    $pdf = new ReporteAprobacionesCajaPdf('L', 'mm', 'A4', true, 'UTF-8', false);
    $pdf->usuarioImpresion = $usuario_impresion;
    $pdf->fechaGeneracion = date('d/m/Y H:i');
    $pdf->SetCreator(brand_name());
    $pdf->SetAuthor($empresaNombre);
    $pdf->SetTitle('Reporte de Aprobaciones de Caja');
    $pdf->SetSubject('Aprobaciones de caja ' . $estadoFiltro['label']);
    $pdf->setPrintHeader(false);
    $pdf->setPrintFooter(true);
    $pdf->setFooterMargin(10);
    $pdf->SetMargins(8, 7, 8);
    $pdf->SetAutoPageBreak(true, 14);
    $pdf->SetFont('helvetica', '', 7);
    $pdf->AddPage();
    $pdf->writeHTML($html, true, false, true, false, '');

    if (ob_get_level() > 0) {
        ob_end_clean();
    }
    $pdf->Output('aprobaciones_caja_' . date('Ymd_His') . '.pdf', 'I');
} catch (Throwable $e) {
    if (ob_get_level() > 0) {
        ob_end_clean();
    }
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'No se pudo generar el reporte de aprobaciones: ' . $e->getMessage();
}

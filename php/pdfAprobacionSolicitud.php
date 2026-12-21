<?php
/**
 * PDF individual de una solicitud de aprobación de caja (un registro de caja_detalle).
 *
 * Parámetros (GET):
 *   id_caja_detalle   Obligatorio. Id del movimiento/solicitud.
 *   formato           `pos` (ticket térmico según ancho configurado, 80mm por defecto)
 *                     o `a4` (hoja A4 vertical, por defecto).
 *   usuario_impresion Nombre que se muestra en el pie.
 *   tenantId          Lo usa db.php para resolver la base del tenant.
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

if (!function_exists('aprobSolEsc')) {
    function aprobSolEsc($valor)
    {
        return htmlspecialchars((string)$valor, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }
}

if (!function_exists('aprobSolFechaHora')) {
    function aprobSolFechaHora($valor, $formato = 'd/m/Y H:i')
    {
        $texto = trim((string)$valor);
        if ($texto === '' || strpos($texto, '0000-00-00') === 0) {
            return '-';
        }
        $ts = strtotime($texto);
        return $ts ? date($formato, $ts) : '-';
    }
}

if (!function_exists('aprobSolEstado')) {
    /** Devuelve etiqueta, color RGB, hex y fondo suave para el estado. */
    function aprobSolEstado($estado)
    {
        switch ($estado) {
            case 'PENDIENTE':
                return ['texto' => 'PENDIENTE', 'rgb' => [180, 83, 9], 'hex' => '#b45309', 'bg' => '#fffbeb'];
            case 'EMITIDA':
                return ['texto' => 'APROBADO', 'rgb' => [4, 120, 87], 'hex' => '#047857', 'bg' => '#ecfdf5'];
            case 'ANULADA':
                return ['texto' => 'ANULADA', 'rgb' => [15, 118, 110], 'hex' => '#0f766e', 'bg' => '#f0fdfa'];
            case 'CANCELADO':
                return ['texto' => 'NO APROBADO', 'rgb' => [190, 18, 60], 'hex' => '#be123c', 'bg' => '#fff1f2'];
            default:
                $texto = $estado !== '' ? $estado : '-';
                return ['texto' => $texto, 'rgb' => [30, 41, 59], 'hex' => '#1e293b', 'bg' => '#f8fafc'];
        }
    }
}

if (!function_exists('aprobSolDescripcionEstado')) {
    function aprobSolDescripcionEstado($estado, $esAnulacion)
    {
        switch ($estado) {
            case 'PENDIENTE':
                return $esAnulacion
                    ? 'Solicitud de anulación pendiente de aprobación.'
                    : 'Movimiento pendiente de aprobación.';
            case 'EMITIDA':
                return $esAnulacion
                    ? 'Solicitud de anulación rechazada; el movimiento continúa aprobado.'
                    : 'Movimiento aprobado.';
            case 'ANULADA':
                return 'Solicitud de anulación aprobada; el movimiento quedó anulado.';
            case 'CANCELADO':
                return 'Solicitud rechazada; el movimiento no fue aprobado.';
            default:
                return '';
        }
    }
}

if (!function_exists('aprobSolNombreImpresion')) {
    function aprobSolNombreImpresion($conn)
    {
        $nombre = trim(strip_tags((string)($_GET['usuario_impresion'] ?? '')));
        if (function_exists('mb_substr')) {
            $nombre = mb_substr($nombre, 0, 90, 'UTF-8');
        } else {
            $nombre = substr($nombre, 0, 90);
        }
        if ($nombre === '' && !empty($_SESSION['id_usuario'])) {
            $idUsu = (int)$_SESSION['id_usuario'];
            if ($idUsu > 0) {
                $res = @mysqli_query($conn, "SELECT CONCAT(COALESCE(nombre_usuario,''), ' ', COALESCE(apellido_usuario,'')) AS nombre FROM usuario WHERE id_usuario = $idUsu LIMIT 1");
                if ($res && ($fila = mysqli_fetch_assoc($res))) {
                    $nombre = trim((string)$fila['nombre']);
                }
            }
        }
        return $nombre !== '' ? $nombre : 'Sistema';
    }
}

if (!class_exists('SolicitudAprobacionCajaPdf')) {
    class SolicitudAprobacionCajaPdf extends TCPDF
    {
        public $usuarioImpresion = '';
        public $fechaGeneracion = '';

        public function Footer()
        {
            $this->SetY(-10);
            $this->SetFont('helvetica', '', 6.5);
            $this->SetTextColor(100, 116, 139);
            $this->SetX($this->lMargin);
            $izquierda = 'Impreso por: ' . $this->usuarioImpresion . '  |  ' . brand_name() . ' - ' . brand_tagline();
            $derecha = 'Generado: ' . $this->fechaGeneracion . '  |  Pag. ' . $this->getAliasNumPage() . ' de ' . $this->getAliasNbPages();
            $this->Cell(115, 4, $izquierda, 0, 0, 'L');
            $this->Cell(71, 4, $derecha, 0, 0, 'R');
        }
    }
}

try {
    $idSolicitud = (int)($_GET['id_caja_detalle'] ?? 0);
    if ($idSolicitud <= 0) {
        throw new Exception('ID de solicitud inválido o no proporcionado.', 400);
    }

    $formatoRaw = strtolower(trim((string)($_GET['formato'] ?? 'a4')));
    $formato = in_array($formatoRaw, ['pos', '80mm', '80', 'ticket'], true) ? 'pos' : 'a4';

    $conn = conexion();
    mysqli_query($conn, "SET SESSION sql_mode = ''");

    $usuario_impresion = aprobSolNombreImpresion($conn);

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

    // ─── SOLICITUD ───────────────────────────────────────────────────────────
    $sql = "SELECT
                cd.id_caja_detalle,
                cd.numero_detalle_caja,
                cd.fecha_caja_detalle,
                cd.tipo_caja_detalle,
                cd.monto_caja_detalle,
                cd.observacion_caja_detalle,
                cd.estado_caja_detalle,
                cd.nombre_socio_caja_detalle,
                cd.numero_documento_caja_detalle,
                cd.motivo_anulacion_detalle_caja,
                cd.fecha_anulacion_detalle_caja,
                cd.motivo_cancelacion_detalle_caja,
                cd.id_fkusuario_cancelacion,
                cd.id_fkusuario_anulacion_detalle_caja,
                c.id_caja,
                c.fecha_caja,
                c.estado_caja,
                CONCAT(COALESCE(u.nombre_usuario, ''), ' ', COALESCE(u.apellido_usuario, '')) AS usuario,
                s.nombre_sucursal,
                CONCAT(COALESCE(uc.nombre_usuario, ''), ' ', COALESCE(uc.apellido_usuario, '')) AS usuario_cancelacion,
                CONCAT(COALESCE(ua.nombre_usuario, ''), ' ', COALESCE(ua.apellido_usuario, '')) AS usuario_anulacion
            FROM caja_detalle cd
            INNER JOIN caja c ON c.id_caja = cd.id_fkcaja
            INNER JOIN sucursal2 s ON s.suc_codigo_sucursal = c.id_fksucursal_caja
            INNER JOIN usuario u ON u.id_usuario = c.id_fkusuario_caja
            LEFT JOIN usuario uc ON uc.id_usuario = cd.id_fkusuario_cancelacion
            LEFT JOIN usuario ua ON ua.id_usuario = cd.id_fkusuario_anulacion_detalle_caja
            WHERE cd.id_caja_detalle = $idSolicitud
            LIMIT 1";
    $res = mysqli_query($conn, $sql);
    $solicitud = $res ? mysqli_fetch_assoc($res) : null;
    if (!$solicitud) {
        throw new Exception('No se encontró la solicitud #' . $idSolicitud . '.', 404);
    }

    // ─── VALORES DERIVADOS ───────────────────────────────────────────────────
    $estadoRaw = strtoupper(trim((string)($solicitud['estado_caja_detalle'] ?? '')));
    $estadoInfo = aprobSolEstado($estadoRaw);
    $tipo = strtoupper(trim((string)($solicitud['tipo_caja_detalle'] ?? '')));
    $motivoAnulacion = trim((string)($solicitud['motivo_anulacion_detalle_caja'] ?? ''));
    $motivoCancelacion = trim((string)($solicitud['motivo_cancelacion_detalle_caja'] ?? ''));
    $esAnulacion = $motivoAnulacion !== '';
    $solicitudTipo = $esAnulacion ? 'ANULACIÓN' : 'ALTA';
    $descripcionEstado = aprobSolDescripcionEstado($estadoRaw, $esAnulacion);

    $numeroDetalle = trim((string)($solicitud['numero_detalle_caja'] ?? ''));
    $numero = $numeroDetalle !== '' && $numeroDetalle !== '0' ? $numeroDetalle : (string)$idSolicitud;
    $idCaja = (string)($solicitud['id_caja'] ?? '');
    $nombreSucursal = trim((string)($solicitud['nombre_sucursal'] ?? ''));
    $usuarioRegistro = trim((string)($solicitud['usuario'] ?? ''));
    $usuarioCancelacion = trim((string)($solicitud['usuario_cancelacion'] ?? ''));
    $usuarioAnulacion = trim((string)($solicitud['usuario_anulacion'] ?? ''));
    $socio = trim((string)($solicitud['nombre_socio_caja_detalle'] ?? ''));
    $documento = trim((string)($solicitud['numero_documento_caja_detalle'] ?? ''));
    $observacion = trim((string)($solicitud['observacion_caja_detalle'] ?? ''));
    $monto = (float)($solicitud['monto_caja_detalle'] ?? 0);
    $montoTexto = '$' . number_format($monto, 2);

    $fechaMov = aprobSolFechaHora($solicitud['fecha_caja_detalle'] ?? '');
    $fechaAnulacion = aprobSolFechaHora($solicitud['fecha_anulacion_detalle_caja'] ?? '');
    $fechaAperturaCaja = aprobSolFechaHora($solicitud['fecha_caja'] ?? '');

    // ═════════════════════════════════════════════════════════════════════════
    // FORMATO POS (TICKET TÉRMICO, 80 MM POR DEFECTO)
    // ═════════════════════════════════════════════════════════════════════════
    if ($formato === 'pos') {
        $anchoPapel = function_exists('obtenerAnchoFormatoImpresion')
            ? obtenerAnchoFormatoImpresion($conn, 80)
            : 80;
        $metricas = function_exists('obtenerMetricasImpresion')
            ? obtenerMetricasImpresion($anchoPapel, 80)
            : ['margen_mm' => 3, 'ancho_util_mm' => $anchoPapel - 6, 'font_tcpdf_base' => 9.0, 'font_tcpdf_bold' => 11.5, 'font_tcpdf_sub' => 8.0];
        $margen = $metricas['margen_mm'];
        $anchoUtil = $metricas['ancho_util_mm'];
        $fBase = $metricas['font_tcpdf_base'];
        $fBold = $metricas['font_tcpdf_bold'];
        $fSub = $metricas['font_tcpdf_sub'];

        $dibujarPos = function (TCPDF $pdf) use (
            $anchoUtil, $margen, $fBase, $fBold, $fSub,
            $empresaNombre, $rucEmpresa, $contactoEmpresa,
            $numero, $estadoInfo, $estadoRaw, $descripcionEstado, $esAnulacion, $tipo, $solicitudTipo,
            $fechaMov, $fechaAnulacion, $nombreSucursal, $idCaja, $usuarioRegistro,
            $socio, $documento, $observacion,
            $motivoAnulacion, $motivoCancelacion, $usuarioCancelacion, $usuarioAnulacion,
            $montoTexto, $usuario_impresion
        ) {
            $hLn = round($fBase * 0.42, 1);
            $hTit = round($fBold * 0.45, 1);
            $hSub = round($fSub * 0.45, 1);
            $hRow = round($fBase * 0.46, 1);

            $pdf->SetTextColor(0, 0, 0);
            $pdf->SetY(4);

            // Empresa
            $pdf->SetFont('helvetica', 'B', $fBold);
            $pdf->MultiCell($anchoUtil, $hTit, function_exists('mb_strtoupper') ? mb_strtoupper($empresaNombre, 'UTF-8') : strtoupper($empresaNombre), 0, 'C', false, 1);
            if ($rucEmpresa !== '') {
                $pdf->SetFont('helvetica', '', $fSub);
                $pdf->Cell($anchoUtil, $hSub, 'RUC: ' . $rucEmpresa, 0, 1, 'C');
            }
            if (!empty($contactoEmpresa)) {
                $pdf->SetFont('helvetica', '', $fSub);
                $pdf->MultiCell($anchoUtil, $hSub, implode(' · ', $contactoEmpresa), 0, 'C', false, 1);
            }

            // Separador
            $pdf->SetLineWidth(0.3);
            $pdf->SetDrawColor(0, 0, 0);
            $ySep = $pdf->GetY() + 0.6;
            $pdf->Line($margen, $ySep, $margen + $anchoUtil, $ySep);
            $pdf->SetY($ySep + 1.8);

            // Título
            $pdf->SetFont('helvetica', 'B', $fBold);
            $pdf->MultiCell($anchoUtil, $hTit, 'SOLICITUD DE APROBACIÓN', 0, 'C', false, 1);
            $pdf->SetFont('helvetica', 'B', $fBase);
            $pdf->Cell($anchoUtil, $hLn, 'N° ' . $numero, 0, 1, 'C');

            // Estado
            $pdf->SetTextColor($estadoInfo['rgb'][0], $estadoInfo['rgb'][1], $estadoInfo['rgb'][2]);
            $pdf->SetFont('helvetica', 'B', $fBold);
            $pdf->Cell($anchoUtil, $hTit, '*** ' . $estadoInfo['texto'] . ' ***', 0, 1, 'C');
            $pdf->SetTextColor(0, 0, 0);
            if ($descripcionEstado !== '') {
                $pdf->SetFont('helvetica', '', $fSub);
                $pdf->MultiCell($anchoUtil, $hSub, $descripcionEstado, 0, 'C', false, 1);
            }
            $pdf->Ln(0.6);
            $ySep = $pdf->GetY();
            $pdf->Line($margen, $ySep, $margen + $anchoUtil, $ySep);
            $pdf->SetY($ySep + 1.6);

            // Detalle clave-valor
            $filas = [
                ['Fecha:', $fechaMov],
                ['Tipo:', $tipo !== '' ? $tipo : '-'],
                ['Solicitud:', $solicitudTipo],
                ['Sucursal:', $nombreSucursal !== '' ? $nombreSucursal : '-'],
                ['Caja:', $idCaja !== '' ? '#' . $idCaja : '-'],
                ['Registrado por:', $usuarioRegistro !== '' ? $usuarioRegistro : '-'],
                ['Socio:', $socio !== '' ? $socio : '-'],
                ['Documento:', $documento !== '' ? $documento : '-'],
                ['Observación:', $observacion !== '' ? $observacion : '-'],
            ];
            if ($motivoAnulacion !== '') {
                $texto = $motivoAnulacion;
                if ($usuarioAnulacion !== '') {
                    $texto .= ' (solicitado por ' . $usuarioAnulacion . ')';
                }
                $filas[] = ['Anulación:', $texto];
            }
            if ($fechaAnulacion !== '-') {
                $filas[] = ['F. anulación:', $fechaAnulacion];
            }
            if ($motivoCancelacion !== '') {
                $texto = $motivoCancelacion;
                if ($usuarioCancelacion !== '') {
                    $texto .= ' (rechazado por ' . $usuarioCancelacion . ')';
                }
                $filas[] = ['Rechazo:', $texto];
            }

            $wK = round($anchoUtil * 0.42, 1);
            $wV = $anchoUtil - $wK;
            foreach ($filas as $fila) {
                $pdf->SetFont('helvetica', 'B', $fBase);
                $pdf->Cell($wK, $hRow, $fila[0], 0, 0, 'L');
                $xVal = $margen + $wK;
                $yVal = $pdf->GetY();
                $pdf->SetFont('helvetica', '', $fBase);
                $pdf->SetXY($xVal, $yVal);
                $pdf->MultiCell($wV, $hRow, $fila[1], 0, 'L', false, 1);
                $pdf->SetX($margen);
            }

            // Monto
            $pdf->Ln(1.2);
            $yLine = $pdf->GetY();
            $pdf->SetLineWidth(0.2);
            $pdf->Line($margen, $yLine, $margen + $anchoUtil, $yLine);
            $pdf->SetY($yLine + 1.4);
            $pdf->SetFont('helvetica', 'B', $fBold);
            $pdf->Cell($wK, $hTit, 'MONTO:', 0, 0, 'L');
            $pdf->SetFont('helvetica', 'B', $fBold + 2);
            $pdf->Cell($wV, $hTit, $montoTexto, 0, 1, 'R');

            // Pie
            $pdf->Ln(2.4);
            $yLine = $pdf->GetY();
            $pdf->Line($margen, $yLine, $margen + $anchoUtil, $yLine);
            $pdf->SetY($yLine + 1.2);
            $pdf->SetFont('helvetica', '', $fSub);
            $pdf->MultiCell($anchoUtil, $hSub, 'Impreso por: ' . $usuario_impresion, 0, 'C', false, 1);
            $pdf->MultiCell($anchoUtil, $hSub, 'Generado: ' . date('d/m/Y H:i:s'), 0, 'C', false, 1);
            $pdf->MultiCell($anchoUtil, $hSub, brand_name() . ' - ' . brand_tagline(), 0, 'C', false, 1);
        };

        // Primera pasada: medir alto real del contenido para ajustar el papel.
        $medir = new TCPDF('P', 'mm', array($anchoPapel, 1500), true, 'UTF-8', false);
        $medir->SetCreator(brand_name());
        $medir->setPrintHeader(false);
        $medir->setPrintFooter(false);
        $medir->SetAutoPageBreak(false, 0);
        $medir->SetMargins($margen, 4, $margen);
        $medir->AddPage();
        $dibujarPos($medir);
        $altoFinal = max(60, (int)ceil($medir->GetY() + 4));
        unset($medir);

        // Segunda pasada: PDF definitivo con el alto justo.
        $pdf = new TCPDF('P', 'mm', array($anchoPapel, $altoFinal), true, 'UTF-8', false);
        $pdf->SetCreator(brand_name());
        $pdf->SetAuthor($empresaNombre);
        $pdf->SetTitle('Solicitud de Aprobación N° ' . $numero);
        $pdf->SetSubject('Solicitud de caja ' . $solicitudTipo . ' - ' . $estadoInfo['texto']);
        $pdf->setPrintHeader(false);
        $pdf->setPrintFooter(false);
        $pdf->SetAutoPageBreak(false, 0);
        $pdf->SetMargins($margen, 4, $margen);
        $pdf->AddPage();
        $dibujarPos($pdf);

        if (ob_get_level() > 0) {
            ob_end_clean();
        }
        $pdf->Output('solicitud_aprobacion_' . preg_replace('/[^A-Za-z0-9_-]/', '_', $numero) . '_pos.pdf', 'I');
        exit;
    }

    // ═════════════════════════════════════════════════════════════════════════
    // FORMATO A4 VERTICAL
    // ═════════════════════════════════════════════════════════════════════════
    $estadoHex = $estadoInfo['hex'];
    $estadoBg = $estadoInfo['bg'];
    $tipoClase = $tipo === 'INGRESO' ? 'verde' : ($tipo === 'EGRESO' ? 'rojo' : 'gris');
    $solicitudClase = $esAnulacion ? 'rojo' : 'gris';

    $motivoAnulacionTexto = $motivoAnulacion;
    if ($motivoAnulacionTexto !== '' && $usuarioAnulacion !== '') {
        $motivoAnulacionTexto .= ' (solicitado por ' . $usuarioAnulacion . ')';
    }
    $motivoCancelacionTexto = $motivoCancelacion;
    if ($motivoCancelacionTexto !== '' && $usuarioCancelacion !== '') {
        $motivoCancelacionTexto .= ' (rechazado por ' . $usuarioCancelacion . ')';
    }

    $html = '<html><head><meta charset="utf-8"><style>
        body { color:#1e293b; font-family: helvetica, sans-serif; font-size:8pt; }
        table { border-collapse: collapse; }
        .empresa { font-size: 14pt; font-weight: bold; color:#0f172a; }
        .empresa-sub { font-size: 7.6pt; color:#64748b; }
        .band { background-color:#0f172a; color:#ffffff; font-size:12.5pt; font-weight:bold; text-align:center; padding:7px 2px; }
        .band-sub { color:#334155; font-size:9.2pt; font-weight:bold; text-align:center; padding-top:5px; }
        .estado-box td { border:1px solid #cbd5e1; padding:9px 10px; vertical-align:middle; }
        .lbl { color:#64748b; font-size:6.6pt; font-weight:bold; }
        .estado-txt { font-size:17pt; font-weight:bold; }
        .estado-desc { font-size:7.8pt; color:#475569; padding-top:3px; }
        .monto-txt { font-size:18pt; font-weight:bold; color:#0f172a; }
        .seccion { background-color:#e2e8f0; color:#0f172a; font-size:8.2pt; font-weight:bold; padding:5px 7px; margin-top:12px; }
        .datos td { border:1px solid #cbd5e1; padding:6px 7px; vertical-align:top; }
        .dato-lbl { color:#64748b; font-size:6.6pt; font-weight:bold; }
        .dato-val { color:#0f172a; font-size:9.2pt; font-weight:bold; padding-top:2px; }
        .texto { font-size:9.2pt; color:#1e293b; line-height:1.4; }
        .verde { color:#047857; font-weight:bold; }
        .rojo { color:#be123c; font-weight:bold; }
        .ambar { color:#b45309; font-weight:bold; }
        .gris { color:#64748b; }
        .firma td { text-align:center; vertical-align:top; font-size:7.8pt; color:#475569; }
    </style></head><body>';

    // Cabecera
    $html .= '<table cellpadding="0" cellspacing="0" style="width:100%;"><tr>';
    $html .= '<td width="68%" style="vertical-align:middle;">';
    $html .= '<div class="empresa">' . aprobSolEsc($empresaNombre) . '</div>';
    if ($rucEmpresa !== '' || !empty($contactoEmpresa)) {
        $linea = [];
        if ($rucEmpresa !== '') {
            $linea[] = 'RUC: ' . aprobSolEsc($rucEmpresa);
        }
        if (!empty($contactoEmpresa)) {
            $linea[] = aprobSolEsc(implode(' · ', $contactoEmpresa));
        }
        $html .= '<div class="empresa-sub">' . implode(' &nbsp;·&nbsp; ', $linea) . '</div>';
    }
    $html .= '</td>';
    $html .= '<td width="32%" style="text-align:right;vertical-align:middle;">';
    $html .= '<div class="empresa-sub">Generado: <b>' . aprobSolEsc(date('d/m/Y H:i')) . '</b></div>';
    $html .= '<div class="empresa-sub">Impreso por: <b>' . aprobSolEsc($usuario_impresion) . '</b></div>';
    $html .= '</td></tr></table>';

    $html .= '<div class="band" style="margin-top:6px;">SOLICITUD DE APROBACIÓN DE CAJA</div>';
    $html .= '<div class="band-sub">N° ' . aprobSolEsc($numero) . ' &nbsp;·&nbsp; ' . aprobSolEsc($solicitudTipo) . ' &nbsp;·&nbsp; ' . aprobSolEsc($tipo !== '' ? $tipo : '-') . '</div>';

    // Estado y monto
    $html .= '<table class="estado-box" cellpadding="0" cellspacing="0" style="width:100%; margin-top:8px;"><tr>';
    $html .= '<td width="66%" style="background-color:' . $estadoBg . ';">';
    $html .= '<div class="lbl">ESTADO DE LA SOLICITUD</div>';
    $html .= '<div class="estado-txt" style="color:' . $estadoHex . ';">' . aprobSolEsc($estadoInfo['texto']) . '</div>';
    if ($descripcionEstado !== '') {
        $html .= '<div class="estado-desc">' . aprobSolEsc($descripcionEstado) . '</div>';
    }
    $html .= '</td>';
    $html .= '<td width="34%" style="background-color:#f8fafc; text-align:right;">';
    $html .= '<div class="lbl">MONTO DEL MOVIMIENTO</div>';
    $html .= '<div class="monto-txt">' . aprobSolEsc($montoTexto) . '</div>';
    $html .= '<div class="estado-desc">' . aprobSolEsc($tipo !== '' ? $tipo : '-') . '</div>';
    $html .= '</td>';
    $html .= '</tr></table>';

    // Datos
    $dato = function ($etiqueta, $valor) {
        return '<td><div class="dato-lbl">' . aprobSolEsc($etiqueta) . '</div><div class="dato-val">' . $valor . '</div></td>';
    };

    $html .= '<div class="seccion">DATOS DE LA SOLICITUD</div>';
    $html .= '<table class="datos" cellpadding="5" cellspacing="0" style="width:100%;"><tr>';
    $html .= $dato('N° DETALLE / ID', aprobSolEsc($numero . ' / #' . $idSolicitud));
    $html .= $dato('FECHA DEL MOVIMIENTO', aprobSolEsc($fechaMov));
    $html .= $dato('TIPO', '<span class="' . $tipoClase . '">' . aprobSolEsc($tipo !== '' ? $tipo : '-') . '</span>');
    $html .= '</tr><tr>';
    $html .= $dato('SOLICITUD', '<span class="' . $solicitudClase . '">' . aprobSolEsc($solicitudTipo) . '</span>');
    $html .= $dato('SUCURSAL', aprobSolEsc($nombreSucursal !== '' ? $nombreSucursal : '-'));
    $html .= $dato('CAJA', aprobSolEsc($idCaja !== '' ? '#' . $idCaja : '-'));
    $html .= '</tr><tr>';
    $html .= $dato('REGISTRADO POR', aprobSolEsc($usuarioRegistro !== '' ? $usuarioRegistro : '-'));
    $html .= $dato('APERTURA DE CAJA', aprobSolEsc($fechaAperturaCaja));
    $html .= $dato('ESTADO EN SISTEMA', aprobSolEsc($estadoRaw !== '' ? $estadoRaw : '-'));
    $html .= '</tr><tr>';
    $html .= $dato('SOCIO', aprobSolEsc($socio !== '' ? $socio : '-'));
    $html .= $dato('DOCUMENTO', aprobSolEsc($documento !== '' ? $documento : '-'));
    $html .= $dato('FECHA DE ANULACIÓN', aprobSolEsc($fechaAnulacion));
    $html .= '</tr></table>';

    // Observación
    $html .= '<div class="seccion">OBSERVACIÓN</div>';
    $html .= '<table class="datos" cellpadding="6" cellspacing="0" style="width:100%;"><tr><td class="texto">'
        . nl2br(aprobSolEsc($observacion !== '' ? $observacion : '-'))
        . '</td></tr></table>';

    // Motivos
    if ($motivoAnulacion !== '' || $motivoCancelacion !== '') {
        $anchoMotivo = ($motivoAnulacion !== '' && $motivoCancelacion !== '') ? '50%' : '100%';
        $html .= '<div class="seccion">MOTIVOS REGISTRADOS</div>';
        $html .= '<table class="datos" cellpadding="6" cellspacing="0" style="width:100%;"><tr>';
        if ($motivoAnulacion !== '') {
            $html .= '<td width="' . $anchoMotivo . '"><div class="dato-lbl">MOTIVO DE ANULACIÓN</div><div class="texto">' . nl2br(aprobSolEsc($motivoAnulacionTexto)) . '</div></td>';
        }
        if ($motivoCancelacion !== '') {
            $html .= '<td width="' . $anchoMotivo . '"><div class="dato-lbl">MOTIVO DE RECHAZO</div><div class="texto">' . nl2br(aprobSolEsc($motivoCancelacionTexto)) . '</div></td>';
        }
        $html .= '</tr></table>';
    }

    // Firmas (línea superior dibujada con el borde inferior de una fila de tabla)
    $html .= '<table class="firma" cellpadding="0" cellspacing="0" style="width:100%; margin-top:46px;"><tr>';
    $html .= '<td width="32%" style="border-bottom:0.8px solid #64748b;">&nbsp;</td>';
    $html .= '<td width="2%">&nbsp;</td>';
    $html .= '<td width="32%" style="border-bottom:0.8px solid #64748b;">&nbsp;</td>';
    $html .= '<td width="2%">&nbsp;</td>';
    $html .= '<td width="32%" style="border-bottom:0.8px solid #64748b;">&nbsp;</td>';
    $html .= '</tr><tr>';
    $html .= '<td style="padding-top:5px;">Registrado por:<br/><b>' . aprobSolEsc($usuarioRegistro !== '' ? $usuarioRegistro : '-') . '</b></td>';
    $html .= '<td></td>';
    $html .= '<td style="padding-top:5px;">Aprobado por:<br/>&nbsp;</td>';
    $html .= '<td></td>';
    $html .= '<td style="padding-top:5px;">Recibido por:<br/><b>' . aprobSolEsc($socio !== '' ? $socio : '&nbsp;') . '</b></td>';
    $html .= '</tr></table>';

    $html .= '</body></html>';

    $pdf = new SolicitudAprobacionCajaPdf('P', 'mm', 'A4', true, 'UTF-8', false);
    $pdf->usuarioImpresion = $usuario_impresion;
    $pdf->fechaGeneracion = date('d/m/Y H:i');
    $pdf->SetCreator(brand_name());
    $pdf->SetAuthor($empresaNombre);
    $pdf->SetTitle('Solicitud de Aprobación N° ' . $numero);
    $pdf->SetSubject('Solicitud de caja ' . $solicitudTipo . ' - ' . $estadoInfo['texto']);
    $pdf->setPrintHeader(false);
    $pdf->setPrintFooter(true);
    $pdf->setFooterMargin(10);
    $pdf->SetMargins(12, 10, 12);
    $pdf->SetAutoPageBreak(true, 14);
    $pdf->SetFont('helvetica', '', 8);
    $pdf->AddPage();
    $pdf->writeHTML($html, true, false, true, false, '');

    if (ob_get_level() > 0) {
        ob_end_clean();
    }
    $pdf->Output('solicitud_aprobacion_' . preg_replace('/[^A-Za-z0-9_-]/', '_', $numero) . '_a4.pdf', 'I');
} catch (Throwable $e) {
    if (ob_get_level() > 0) {
        ob_end_clean();
    }
    $codigo = (int)$e->getCode();
    if (!in_array($codigo, [400, 404], true)) {
        $codigo = 500;
    }
    http_response_code($codigo);
    header('Content-Type: text/plain; charset=utf-8');
    echo ($codigo === 404 ? '' : 'No se pudo generar la solicitud: ') . $e->getMessage();
}

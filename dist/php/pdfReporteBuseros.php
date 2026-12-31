<?php
require_once 'library/tcpdf.php';
require_once "db.php";
require_once "pdf_utils.php";

$brandingFile = __DIR__ . '/branding.php';
if (is_file($brandingFile)) {
    require_once $brandingFile;
}
if (!function_exists('brand_name')) {
    function brand_name(): string { return 'Easysplus'; }
}
if (!function_exists('brand_tagline')) {
    function brand_tagline(): string { return 'Sistema de facturación electrónica'; }
}
date_default_timezone_set('America/Guayaquil');

try {
    $conn = conexion();
    mysqli_query($conn, "SET SESSION sql_mode = ''");

    // El socio del bus vive en bus_socios (N:N) desde la migración; se consulta
    // solo si existe para no romper instalaciones antiguas.
    $tieneBusSocios = false;
    $rsTablaSocios = @mysqli_query($conn, "SHOW TABLES LIKE 'bus_socios'");
    if ($rsTablaSocios && mysqli_num_rows($rsTablaSocios) > 0) {
        $tieneBusSocios = true;
    }

    // Parámetros de filtro
    $per_codigo  = trim($_GET['per_codigo'] ?? '');
    $bus_codigo  = trim($_GET['bus_codigo'] ?? '');
    $ruta_codigo = trim($_GET['ruta_codigo'] ?? '');
    $per_nombre  = trim($_GET['per_nombre'] ?? '');
    $bus_placa   = trim($_GET['bus_placa'] ?? '');
    $ruta_nombre = trim($_GET['ruta_nombre'] ?? '');
    $fecha       = trim($_GET['fecha'] ?? '');
    $mes         = trim($_GET['mes'] ?? '0');
    $anio        = trim($_GET['anio'] ?? '0');
    $format      = strtolower(trim($_GET['format'] ?? 'a4')); // 'a4' o '80mm'

    // ─── EMPRESA ─────────────────────────────────────────────────────────────
    $rsEmp = mysqli_query($conn, "SELECT id_empresa, ruc_empresa, razon_social_empresa, direccion_empresa, telefono_empresa, correo_empresa, nombre_comercial_empresa FROM empresa LIMIT 1");
    $emp = $rsEmp ? mysqli_fetch_array($rsEmp) : [];
    $razon_social = $emp['nombre_comercial_empresa'] ?? $emp['razon_social_empresa'] ?? '';
    $ruc_empresa   = $emp['ruc_empresa'] ?? '';
    $direccion     = $emp['direccion_empresa'] ?? '';

    // ─── AGENCIA / SUCURSAL ──────────────────────────────────────────────────
    $nombre_sucursal = $_SESSION['nombre_sucursal'] ?? $_SESSION['sucursal'] ?? '';
    if (!$nombre_sucursal && isset($_SESSION['id_fksucursal'])) {
        $idSuc = intval($_SESSION['id_fksucursal']);
        $rsSuc = mysqli_query($conn, "SELECT nombre_sucursal FROM sucursal2 WHERE id_sucursal = $idSuc OR suc_codigo_sucursal = '$idSuc' LIMIT 1");
        if ($rsSuc && $rowSuc = mysqli_fetch_assoc($rsSuc)) {
            $nombre_sucursal = $rowSuc['nombre_sucursal'];
        }
    }

    // Usuario para pie de firma/impresión
    $usuario_impresion = $_SESSION['nombre_usuario'] ?? $_SESSION['username'] ?? $_SESSION['usuario'] ?? 'SYSDBA';

    // ─── SOCIO DEL BUS ────────────────────────────────────────────────────────
    // El socio NO es el chofer del viaje: se toma de bus_socios (un socio activo
    // por bus para no duplicar viajes) y, si no existe, de buses.id_fksocio_buses.
    $socioNombreExpr = "TRIM(CONCAT(COALESCE(soc.per_apellidos_personal, ''), ' ', COALESCE(soc.per_nombres_persona, '')))";
    if ($tieneBusSocios) {
        $joinSocioBus = "
          LEFT JOIN (
            SELECT bsx.id_bus, MIN(bsx.id_socio) AS id_socio
              FROM bus_socios bsx
             WHERE bsx.activo = 1
             GROUP BY bsx.id_bus
          ) bs ON bs.id_bus = bu.id_buses
          LEFT JOIN personal soc ON soc.id_personal = COALESCE(bs.id_socio, bu.id_fksocio_buses)
        ";
        $socioIdExpr = "COALESCE(bs.id_socio, bu.id_fksocio_buses)";
    } else {
        $joinSocioBus = "
          LEFT JOIN personal soc ON soc.id_personal = bu.id_fksocio_buses
        ";
        $socioIdExpr = "bu.id_fksocio_buses";
    }

    // ─── CONSTRUIR WHERE ──────────────────────────────────────────────────────
    $where = " WHERE 1=1 ";
    if (!empty($per_codigo) && $per_codigo !== "0") {
        $val = intval($per_codigo);
        $where .= " AND ($socioIdExpr = $val OR v.id_fkchofer_viajes = $val) ";
    }
    if (!empty($bus_codigo) && $bus_codigo !== "0") {
        $val = mysqli_real_escape_string($conn, $bus_codigo);
        $where .= " AND (v.id_fkbus_viajes = '$val' OR bu.codigo_buses = '$val' OR bu.disco_buses = '$val') ";
    }
    if (!empty($ruta_codigo) && $ruta_codigo !== "0") {
        $val = intval($ruta_codigo);
        $where .= " AND v.id_fkruta_viajes = $val ";
    }
    if (!empty($per_nombre)) {
        $val = mysqli_real_escape_string($conn, $per_nombre);
        $where .= " AND $socioNombreExpr LIKE '%$val%' ";
    }
    if (!empty($bus_placa)) {
        $val = mysqli_real_escape_string($conn, $bus_placa);
        $where .= " AND (bu.disco_buses LIKE '%$val%' OR bu.placa_buses LIKE '%$val%') ";
    }
    if (!empty($ruta_nombre)) {
        $val = mysqli_real_escape_string($conn, $ruta_nombre);
        $where .= " AND r.nombre_rutas LIKE '%$val%' ";
    }
    if (!empty($fecha) && $fecha !== "null") {
        $val = mysqli_real_escape_string($conn, $fecha);
        // Rango sobre el índice de fecha_cierre (LIKE '%...%' no usa índice).
        $dia = substr($val, 0, 10);
        $dtDia = DateTime::createFromFormat('!Y-m-d', $dia);
        if ($dtDia && $dtDia->format('Y-m-d') === $dia) {
            $desdeDia = $dtDia->format('Y-m-d 00:00:00');
            $hastaDia = (clone $dtDia)->modify('+1 day')->format('Y-m-d 00:00:00');
            $where .= " AND v.fecha_cierre >= '$desdeDia' AND v.fecha_cierre < '$hastaDia' ";
        } else {
            $where .= " AND v.fecha_cierre LIKE '$val%' ";
        }
    } else {
        $mesInt = intval($mes);
        $anioInt = intval($anio);
        if ($mesInt >= 1 && $mesInt <= 12 && $anioInt > 0) {
            // Rango de mes completo: usa el índice (fecha_cierre, estado_viajes).
            $inicioMes = sprintf('%04d-%02d-01 00:00:00', $anioInt, $mesInt);
            $finMes = date('Y-m-d H:i:s', strtotime($inicioMes . ' +1 month'));
            $where .= " AND v.fecha_cierre >= '$inicioMes' AND v.fecha_cierre < '$finMes' ";
        } else {
            if ($mesInt >= 1 && $mesInt <= 12) {
                $where .= " AND MONTH(v.fecha_cierre) = $mesInt ";
            }
            if ($anioInt > 0) {
                $inicioAnio = sprintf('%04d-01-01 00:00:00', $anioInt);
                $finAnio = sprintf('%04d-01-01 00:00:00', $anioInt + 1);
                $where .= " AND v.fecha_cierre >= '$inicioAnio' AND v.fecha_cierre < '$finAnio' ";
            }
        }
    }

    // ─── CONSULTA SQL (POR ETAPAS, SOLO SOBRE LOS VIAJES DEL REPORTE) ────────
    // 1) Viajes que cumplen los filtros (el rango de fecha usa el índice de
    //    fecha_cierre; antes MONTH()/YEAR() impedían usarlo).
    // 2) Boletos, retenciones y bonos se agregan por separado y solo para los
    //    ids de esos viajes, en bloques de 800 (antes se agrupaba toda la base
    //    en subconsultas).
    // 3) Los descuentos NO se leen de `cobros`: la cuota administrativa, las
    //    multas y los refrigerios (AGUAS por asiento) se registran al despachar
    //    en `despacho_retencion_detalle` (con `despacho_retencion_log` +
    //    `despacho_viaje_reteciones` como respaldo de despachos antiguos).
    //    `cobros.tipo_cobro` solo guarda las tarifas automáticas (cuota de
    //    accidentes, consorcios): usarlo por id mostraba la cuota de accidentes
    //    de $1 como cuota administrativa y el consorcio de $1 como refrigerio.
    // ─── CLASIFICACIÓN DE DESCUENTOS ─────────────────────────────────────────
    // - Cuota administrativa, multas y refrigerios son conceptos de deuda /
    //   cálculo por asiento: se identifican por su ID fijo de `tipo_deudas`.
    // - Los COBROS no se agrupan en categorías inventadas: cada tipo del
    //   catálogo `tipo_cobros` es una COLUMNA propia del reporte (se lee más
    //   abajo). Si se crea o renombra un tipo de cobro, la columna aparece o
    //   cambia de nombre sola. En SQL cada cobro es 'cobro:<id_tipo_cobros>'.
    //
    // tipo_deudas (origen DEUDA / SISTEMA):
    //   1 = MULTA               -> MULTAS
    //   3 = CUOTA_ADMIN         -> CUOTA ADM
    //   6 = AGUAS (por asiento) -> REFRIG.
    //   2 = CREDITO_ADMIN, 4 = FONDO_ACCIDENTES, 5 = OFICINA_TUMURAHUA
    //   y tipos nuevos -> OTROS
    //   Cualquier concepto por asiento (origen SISTEMA con id_tipo_deuda)
    //   también es REFRIG. aunque se cree con otro tipo/nombre.
    //
    // tipo_cobros (origen COBRO):
    //   Cada id sale en la columna de su tipo en el catálogo.
    //   Los IDs históricos 2, 3 y 7 (cuota de accidentes de $2 anterior al
    //   catálogo actual) se muestran en la columna del tipo 9 (CUOTA ACCIDENTE,
    //   también de $2); si el tipo 9 no existe en el catálogo, van a OTROS.
    $idsDeudaMulta       = '1';  // tipo_deudas.id_tipo_deuda
    $idsDeudaCuotaAdmin  = '3';
    $idsDeudaRefrigerio  = '6';
    $idsCobroLegacyAccid = '2,3,7';  // tipo_cobros.id_tipo_cobros históricos
    $idCobroAccidente2   = '9';      // tipo_cobros vigente de la cuota de $2

    $clasificarDetalle = "
      CASE
        WHEN drd.origen = 'COBRO' AND drd.id_tipo_cobros IN ($idsCobroLegacyAccid) THEN 'cobro:$idCobroAccidente2'
        WHEN drd.origen = 'COBRO' AND drd.id_tipo_cobros IS NOT NULL THEN CONCAT('cobro:', drd.id_tipo_cobros)
        WHEN drd.id_tipo_deuda IN ($idsDeudaMulta) THEN 'multas'
        WHEN drd.id_tipo_deuda IN ($idsDeudaCuotaAdmin) THEN 'cuota_admin'
        WHEN drd.id_tipo_deuda IN ($idsDeudaRefrigerio)
          OR (drd.origen = 'SISTEMA' AND drd.id_tipo_deuda IS NOT NULL) THEN 'refrigerio'
        ELSE 'otros'
      END
    ";
    $clasificarLog = "
      CASE
        WHEN COALESCE(drl.id_tipo_deuda, d.id_tipo_deuda) IN ($idsDeudaMulta) THEN 'multas'
        WHEN COALESCE(drl.id_tipo_deuda, d.id_tipo_deuda) IN ($idsDeudaCuotaAdmin) THEN 'cuota_admin'
        WHEN COALESCE(drl.id_tipo_deuda, d.id_tipo_deuda) IN ($idsDeudaRefrigerio) THEN 'refrigerio'
        ELSE 'otros'
      END
    ";
    $clasificarCobro = "
      CASE
        WHEN c.tipo_cobro IN ($idsCobroLegacyAccid) THEN 'cobro:$idCobroAccidente2'
        WHEN c.tipo_cobro IS NOT NULL THEN CONCAT('cobro:', c.tipo_cobro)
        ELSE 'otros'
      END
    ";

    // 1) Viajes que cumplen los filtros (el rango de fecha usa el índice).
    $sqlViajes = "
      SELECT
        v.id_viajes AS viaje,
        r.nombre_rutas AS ruta,
        $socioNombreExpr AS socio,
        v.fecha_cierre,
        IFNULL(TIME_FORMAT(v.hora_origen_salida, '%H:%i'), '') AS hora_salida,
        COALESCE(bu.disco_buses, '-') AS bus_disco,
        v.id_fkbus_viajes AS bus_id,
        $socioIdExpr AS socio_id
      FROM viajes v
        LEFT JOIN rutas r ON v.id_fkruta_viajes = r.id_rutas
        LEFT JOIN buses bu ON v.id_fkbus_viajes = bu.id_buses
        $joinSocioBus
      $where
      ORDER BY socio ASC, bus_disco ASC, v.fecha_cierre ASC
    ";
    $rsViajes = mysqli_query($conn, $sqlViajes) or die(mysqli_error($conn));
    $viajesBase = [];
    while ($filaViaje = mysqli_fetch_assoc($rsViajes)) {
        $viajesBase[] = $filaViaje;
    }
    mysqli_free_result($rsViajes);

    $ventasPorViaje = [];
    $retencionesPorViaje = [];
    $bonosPorViaje = [];

    // Catálogo de tipos de cobro: cada tipo configurado es una columna del
    // reporte (nombre tomado de `tipo_cobros`, sin listas fijas de nombres).
    $tiposCobroCatalogo = [];
    $rsTiposCobro = @mysqli_query($conn, "SELECT id_tipo_cobros, nombre_tipo_cobros
                                            FROM tipo_cobros
                                           ORDER BY prioridad_cobros_tipo ASC, id_tipo_cobros ASC");
    if ($rsTiposCobro) {
        while ($filaTipo = mysqli_fetch_assoc($rsTiposCobro)) {
            $idTipo = (int)$filaTipo['id_tipo_cobros'];
            $nombreTipo = trim((string)($filaTipo['nombre_tipo_cobros'] ?? ''));
            $tiposCobroCatalogo[$idTipo] = $nombreTipo !== '' ? $nombreTipo : ('COBRO #' . $idTipo);
        }
        mysqli_free_result($rsTiposCobro);
    }

    if (!empty($viajesBase)) {
        $idsViajes = array_values(array_unique(array_map(static function ($v) {
            return (int)$v['viaje'];
        }, $viajesBase)));

        // 2) Boletos y 3) retenciones: se agregan por bloques de ids para que
        //    cada consulta use los índices por viaje/despacho y no recorra toda
        //    la base (con "Todos" se procesa en bloques de 800 viajes).
        foreach (array_chunk($idsViajes, 800) as $bloqueIds) {
            $idList = implode(',', $bloqueIds);

            $rsBol = mysqli_query($conn, "
              SELECT b.id_fkviaje_boleto AS vid,
                     SUM(b.total_boleto) AS venta,
                     COUNT(*) AS facturas
                FROM boletos b
               WHERE b.id_fkviaje_boleto IN ($idList)
                 AND (b.estado_boleto IS NULL OR b.estado_boleto != 3)
               GROUP BY b.id_fkviaje_boleto
            ") or die(mysqli_error($conn));
            while ($rb = mysqli_fetch_assoc($rsBol)) {
                $ventasPorViaje[(int)$rb['vid']] = [
                    'venta' => (float)$rb['venta'],
                    'facturas' => (int)$rb['facturas'],
                ];
            }
            mysqli_free_result($rsBol);

            $rsRet = mysqli_query($conn, "
              SELECT r.vid, r.cat, SUM(r.monto) AS monto
                FROM (
                  SELECT dv.id_fkviaje_despacho_viaje AS vid, drd.monto_aplicado AS monto, $clasificarDetalle AS cat
                    FROM despacho_viaje dv
                    JOIN despacho_retencion_detalle drd ON drd.id_despacho_viaje = dv.id_despacho_viaje
                   WHERE dv.id_fkviaje_despacho_viaje IN ($idList)
                  UNION ALL
                  SELECT dv.id_fkviaje_despacho_viaje AS vid, drl.monto_aplicado AS monto, $clasificarLog AS cat
                    FROM despacho_viaje dv
                    JOIN despacho_retencion_log drl ON drl.id_despacho_viaje = dv.id_despacho_viaje
                    LEFT JOIN deudas d ON d.id_deuda = drl.id_deuda
                   WHERE dv.id_fkviaje_despacho_viaje IN ($idList)
                     AND NOT EXISTS (SELECT 1 FROM despacho_retencion_detalle dd WHERE dd.id_despacho_viaje = dv.id_despacho_viaje)
                  UNION ALL
                  SELECT dv.id_fkviaje_despacho_viaje AS vid, dvr.total_cobrado_despacho_viaje_retenciones AS monto, $clasificarCobro AS cat
                    FROM despacho_viaje dv
                    JOIN despacho_viaje_reteciones dvr ON dvr.id_fkdespacho_viaje = dv.id_despacho_viaje
                    LEFT JOIN cobros c ON c.id_cobros = dvr.id_fkcobro_despacho_viaje_reteciones
                   WHERE dv.id_fkviaje_despacho_viaje IN ($idList)
                     AND NOT EXISTS (SELECT 1 FROM despacho_retencion_detalle dd WHERE dd.id_despacho_viaje = dv.id_despacho_viaje)
                ) r
               GROUP BY r.vid, r.cat
            ") or die(mysqli_error($conn));
            while ($rr = mysqli_fetch_assoc($rsRet)) {
                $vidRet = (int)$rr['vid'];
                $catRet = (string)$rr['cat'];
                if (!isset($retencionesPorViaje[$vidRet])) {
                    $retencionesPorViaje[$vidRet] = ['cats' => [], 'total' => 0.0];
                }
                $montoRet = (float)$rr['monto'];
                $retencionesPorViaje[$vidRet]['cats'][$catRet] = ($retencionesPorViaje[$vidRet]['cats'][$catRet] ?? 0.0) + $montoRet;
                $retencionesPorViaje[$vidRet]['total'] += $montoRet;
            }
            mysqli_free_result($rsRet);
        }

        // 4) Bonos activos: solo los del día, bus o socio de los viajes listados.
        $fechasBono = [];
        $busesBono = [];
        $sociosBono = [];
        foreach ($viajesBase as $vb) {
            $dia = substr((string)$vb['fecha_cierre'], 0, 10);
            if ($dia !== '' && $dia !== '0000-00-00') $fechasBono[$dia] = true;
            if (!empty($vb['bus_id'])) $busesBono[(int)$vb['bus_id']] = true;
            if (!empty($vb['socio_id'])) $sociosBono[(int)$vb['socio_id']] = true;
        }
        $reglasBonos = [];
        if (!empty($fechasBono) && (!empty($busesBono) || !empty($sociosBono))) {
            $listaFechas = implode(',', array_map(static function ($d) use ($conn) {
                return "'" . mysqli_real_escape_string($conn, $d) . "'";
            }, array_keys($fechasBono)));
            $condBonos = [];
            if (!empty($busesBono)) $condBonos[] = 'bnx.id_bus IN (' . implode(',', array_keys($busesBono)) . ')';
            if (!empty($sociosBono)) $condBonos[] = 'bnx.id_socio IN (' . implode(',', array_keys($sociosBono)) . ')';
            $rsBonos = mysqli_query($conn, "
              SELECT bnx.id_bus, bnx.id_socio, bnx.fecha, SUM(bnx.valor) AS total
                FROM bonos bnx
               WHERE bnx.estado = 'activo'
                 AND bnx.fecha IN ($listaFechas)
                 AND (" . implode(' OR ', $condBonos) . ")
               GROUP BY bnx.id_bus, bnx.id_socio, bnx.fecha
            ") or die(mysqli_error($conn));
            while ($rbn = mysqli_fetch_assoc($rsBonos)) {
                $reglasBonos[] = $rbn;
            }
            mysqli_free_result($rsBonos);
        }
        foreach ($viajesBase as $vb) {
            $vid = (int)$vb['viaje'];
            $dia = substr((string)$vb['fecha_cierre'], 0, 10);
            $totalBono = 0.0;
            foreach ($reglasBonos as $rb) {
                if ((string)$rb['fecha'] !== $dia) continue;
                $porBus = !empty($vb['bus_id']) && (int)$rb['id_bus'] === (int)$vb['bus_id'];
                $porSocio = !empty($vb['socio_id']) && (int)$rb['id_socio'] === (int)$vb['socio_id'];
                if ($porBus || $porSocio) $totalBono += (float)$rb['total'];
            }
            if ($totalBono != 0.0) $bonosPorViaje[$vid] = $totalBono;
        }
    }


    // Nombres de meses
    $nombreMeses = [
        '1' => 'Enero', '2' => 'Febrero', '3' => 'Marzo', '4' => 'Abril',
        '5' => 'Mayo', '6' => 'Junio', '7' => 'Julio', '8' => 'Agosto',
        '9' => 'Septiembre', '10' => 'Octubre', '11' => 'Noviembre', '12' => 'Diciembre'
    ];

    function fmtFechaEs($fechaStr) {
        if (!$fechaStr || $fechaStr === '0000-00-00') return '-';
        $time = strtotime($fechaStr);
        $mesesShort = ['jan'=>'ene','feb'=>'feb','mar'=>'mar','apr'=>'abr','may'=>'may','jun'=>'jun','jul'=>'jul','aug'=>'ago','sep'=>'sep','oct'=>'oct','nov'=>'nov','dec'=>'dic'];
        $m = strtolower(date('M', $time));
        $mesEs = $mesesShort[$m] ?? $m;
        return date('d', $time) . '-' . $mesEs . '-' . date('y', $time);
    }

    function fmtMoney($num) {
        if (floatval($num) == 0) return '0,00';
        return number_format(floatval($num), 2, ',', '.');
    }

    // Organizar datos por Socio
    $sociosGrouped = [];
    $totalGeneralFacturas   = 0;
    $totalGeneralVenta      = 0.0;
    $totalGeneralCuotaAdmin = 0.0;
    $totalGeneralMultas     = 0.0;
    $totalGeneralRefrigerio = 0.0;
    $totalGeneralCobrosTipo = [];
    foreach ($tiposCobroCatalogo as $idTipo => $nombreTipo) {
        $totalGeneralCobrosTipo[$idTipo] = 0.0;
    }
    $totalGeneralOtrosDesc  = 0.0;
    $totalGeneralRetenido   = 0.0;
    $totalGeneralBonos      = 0.0;
    $totalGeneralNeto       = 0.0;
    $totalFilasViajes       = 0;

    foreach ($viajesBase as $row) {
        $vid = (int)$row['viaje'];
        $filaVenta = $ventasPorViaje[$vid] ?? null;
        $filaRet = $retencionesPorViaje[$vid] ?? null;
        $retCats = $filaRet['cats'] ?? [];
        $facturasCount    = $filaVenta ? (int)$filaVenta['facturas'] : 0;
        $ventaAmount      = $filaVenta ? (float)$filaVenta['venta'] : 0.0;
        $cuotaAdmin       = (float)($retCats['cuota_admin'] ?? 0.0);
        $multasAmount     = (float)($retCats['multas'] ?? 0.0);
        $refrigerioAmount = (float)($retCats['refrigerio'] ?? 0.0);
        $otrosDescAmount  = (float)($retCats['otros'] ?? 0.0);
        // Un monto por cada tipo del catálogo `tipo_cobros`. Los cobros de
        // tipos que ya no están en el catálogo (históricos) se suman en OTROS.
        $cobrosPorTipo = [];
        foreach ($tiposCobroCatalogo as $idTipo => $nombreTipo) {
            $cobrosPorTipo[$idTipo] = (float)($retCats['cobro:' . $idTipo] ?? 0.0);
        }
        foreach ($retCats as $catRet => $montoCat) {
            if (strpos((string)$catRet, 'cobro:') === 0) {
                $idCat = (int)substr((string)$catRet, 6);
                if (!isset($tiposCobroCatalogo[$idCat])) {
                    $otrosDescAmount += (float)$montoCat;
                }
            }
        }
        $retenidoAmount   = $filaRet ? (float)$filaRet['total'] : 0.0;
        $bonosAmount      = $bonosPorViaje[$vid] ?? 0.0;
        if ($facturasCount <= 0 && $retenidoAmount <= 0 && $bonosAmount <= 0) {
            continue;
        }
        $netoAmount = $ventaAmount - $retenidoAmount + $bonosAmount;

        $socioName = !empty($row['socio']) ? strtoupper($row['socio']) : 'SIN SOCIO ASIGNADO';
        $disco = $row['bus_disco'];
        $key = $socioName . '___' . $disco;

        if (!isset($sociosGrouped[$key])) {
            $sociosGrouped[$key] = [
                'socio' => $socioName,
                'disco' => $disco,
                'viajes' => [],
                'total_facturas'   => 0,
                'total_venta'      => 0.0,
                'total_cuota_admin'=> 0.0,
                'total_multas'     => 0.0,
                'total_refrigerio' => 0.0,
                'total_otros_desc' => 0.0,
                'total_retenido'   => 0.0,
                'total_bonos'      => 0.0,
                'total_neto'       => 0.0,
            ];
        }

        $sociosGrouped[$key]['viajes'][] = [
            'viaje' => $row['viaje'],
            'ruta' => $row['ruta'] ?? 'SIN RUTA',
            'fecha' => fmtFechaEs($row['fecha_cierre']),
            'fecha_raw' => $row['fecha_cierre'],
            'hora' => !empty($row['hora_salida']) ? $row['hora_salida'] : '00:00',
            'disco' => $disco,
            'facturas' => $facturasCount,
            'venta' => $ventaAmount,
            'cuota_admin' => $cuotaAdmin,
            'multas' => $multasAmount,
            'refrigerio' => $refrigerioAmount,
            'cobros_por_tipo' => $cobrosPorTipo,
            'otros_desc' => $otrosDescAmount,
            'retenido' => $retenidoAmount,
            'bonos' => $bonosAmount,
            'neto' => $netoAmount,
        ];

        $sociosGrouped[$key]['total_facturas']   += $facturasCount;
        $sociosGrouped[$key]['total_venta']      += $ventaAmount;
        $sociosGrouped[$key]['total_cuota_admin']+= $cuotaAdmin;
        $sociosGrouped[$key]['total_multas']     += $multasAmount;
        $sociosGrouped[$key]['total_refrigerio'] += $refrigerioAmount;
        $sociosGrouped[$key]['total_otros_desc'] += $otrosDescAmount;
        $sociosGrouped[$key]['total_retenido']   += $retenidoAmount;
        $sociosGrouped[$key]['total_bonos']      += $bonosAmount;
        $sociosGrouped[$key]['total_neto']       += $netoAmount;

        $totalGeneralFacturas   += $facturasCount;
        $totalGeneralVenta      += $ventaAmount;
        $totalGeneralCuotaAdmin += $cuotaAdmin;
        $totalGeneralMultas     += $multasAmount;
        $totalGeneralRefrigerio += $refrigerioAmount;
        foreach ($cobrosPorTipo as $idTipo => $montoCobro) {
            $totalGeneralCobrosTipo[$idTipo] += $montoCobro;
        }
        $totalGeneralOtrosDesc  += $otrosDescAmount;
        $totalGeneralRetenido   += $retenidoAmount;
        $totalGeneralBonos      += $bonosAmount;
        $totalGeneralNeto       += $netoAmount;
        $totalFilasViajes++;
    }

    $mesLabel = ($mes !== '0' && isset($nombreMeses[$mes])) ? $nombreMeses[$mes] : ($mes !== '0' ? $mes : 'Todos');
    $anioLabel = ($anio !== '0') ? $anio : 'Todos';

    // Obtener nombre del socio para el encabezado
    $nombreSocioReporte = '';
    if (!empty($sociosGrouped)) {
        $primerItem = reset($sociosGrouped);
        $nombreSocioReporte = $primerItem['socio'] ?? '';
    }
    if (empty($nombreSocioReporte) && !empty($per_nombre)) {
        $nombreSocioReporte = strtoupper($per_nombre);
    }
    if (empty($nombreSocioReporte)) {
        $nombreSocioReporte = 'TODOS';
    }

    // ─────────────────────────────────────────────────────────────────────────
    // FORMATO 80MM (TICKET TÉRMICO)
    // ─────────────────────────────────────────────────────────────────────────
    if ($format === '80mm' || $format === '80' || $format === 'ticket') {
        
        $diasEs = ['DOMINGO','LUNES','MARTES','MIÉRCOLES','JUEVES','VIERNES','SÁBADO'];
        $mesesEs = ['','JAN','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC'];
        $now = time();
        $diaNom = $diasEs[date('w', $now)];
        $diaNum = date('d', $now);
        $mesNom = $mesesEs[intval(date('m', $now))];
        $anioNum = date('Y', $now);
        $fechaConsultaStr = "$diaNom, $diaNum $mesNom $anioNum";
        $horaConsultaStr = date('H:i', $now);

        $html80 = '<html><head><style>
            body { font-family: helvetica, sans-serif; font-size: 7.5pt; color: #000000; margin: 0; padding: 0; }
            .box-title { border: 1.5px solid #000000; padding: 3px 2px; text-align: center; font-weight: bold; font-size: 8pt; line-height: 1.1; }
            .company-info { text-align: center; font-size: 7.5pt; line-height: 1.25; }
            .line-dashed { border-bottom: 1px dashed #000000; margin: 3px 0; }
            .line-solid { border-bottom: 1px solid #000000; margin: 3px 0; }
            
            .table-head { width: 100%; border-top: 1px solid #000000; border-bottom: 1px solid #000000; font-size: 7pt; font-weight: bold; }
            .table-head td { padding: 3px 0px; }
            
            .table-data { width: 100%; font-size: 7pt; font-family: courier, monospace; border-collapse: collapse; }
            .table-data td { padding: 1.5px 0px; vertical-align: top; }
            
            .text-center { text-align: center; }
            .text-right { text-align: right; }
            .text-left { text-align: left; }
            .bold { font-weight: bold; }
        </style></head><body>';

        // Header: recuadro REPORTE VENTAS DIARIAS AGENCIA
        $html80 .= '<table style="width:100%; border-collapse:collapse;">
            <tr>
                <td style="width:38%; text-align:left; vertical-align:middle;">
                    ' . ($razon_social ? '<b style="font-size:10pt;">' . htmlspecialchars($razon_social) . '</b>' : '') . '
                </td>
                <td style="width:62%; vertical-align:middle;">
                    <div class="box-title">REPORTE VENTAS<br/>POR SOCIO</div>
                </td>
            </tr>
        </table>';

        $html80 .= '<div class="line-dashed"></div>';

        // Info Empresa dinámicos de BD
        $html80 .= '<div class="company-info">';
        if (!empty($razon_social)) {
            $html80 .= '<b>' . htmlspecialchars(strtoupper($razon_social)) . '</b><br/>';
        }
        if (!empty($ruc_empresa)) {
            $html80 .= 'RUC <b>' . htmlspecialchars($ruc_empresa) . '</b><br/>';
        }
        if (!empty($direccion)) {
            $html80 .= htmlspecialchars($direccion) . '<br/>';
        }
        if (!empty($nombre_sucursal)) {
            $html80 .= 'Agencia ' . htmlspecialchars($nombre_sucursal) . '<br/>';
        }
        $html80 .= '</div>';

        // Información de Socio y Consulta
        $html80 .= '<table style="width:100%; font-size:7.5pt; line-height:1.3; margin-top:2px;">
            <tr>
                <td>Socio: <b>' . htmlspecialchars($nombreSocioReporte) . '</b></td>
            </tr>
            <tr>
                <td>F. Consulta: <b>' . $fechaConsultaStr . '</b></td>
            </tr>
            <tr>
                <td>Hora Consulta: <b>' . $horaConsultaStr . '</b></td>
            </tr>
        </table><br/>';

        // Encabezado de Columnas 80mm
        $html80 .= '<table class="table-head">
            <tr>
                <td style="width:16%;"># Viaje</td>
                <td style="width:18%;">F. Viaje</td>
                <td style="width:12%;">Hora</td>
                <td style="width:10%; text-align:center;">Disco</td>
                <td style="width:8%; text-align:right;">Cant</td>
                <td style="width:18%; text-align:right;">Venta</td>
                <td style="width:18%; text-align:right;">Neto</td>
            </tr>
        </table>';

        // Datos por Viaje
        if (empty($sociosGrouped)) {
            $html80 .= '<div style="text-align:center; padding:12px; font-size:7pt; color:#666;">Sin datos para mostrar</div>';
        } else {
            $html80 .= '<div style="font-size:7pt; font-weight:bold; margin-top:4px; margin-bottom:2px; color:#333;">
                &nbsp;&nbsp;DETALLE DE BOLETOS Y VIAJES
            </div>';

            $html80 .= '<table class="table-data">';
            foreach ($sociosGrouped as $sg) {
                foreach ($sg['viajes'] as $v) {
                    $fViaje = !empty($v['fecha_raw']) ? date('j/n/Y', strtotime($v['fecha_raw'])) : $v['fecha'];
                    $html80 .= '<tr>
                        <td style="width:16%;">' . htmlspecialchars($v['viaje']) . '</td>
                        <td style="width:18%;">' . htmlspecialchars($fViaje) . '</td>
                        <td style="width:12%;">' . htmlspecialchars($v['hora']) . '</td>
                        <td style="width:10%; text-align:center;">' . htmlspecialchars($v['disco']) . '</td>
                        <td style="width:8%; text-align:right;">' . $v['facturas'] . '</td>
                        <td style="width:18%; text-align:right;">' . fmtMoney($v['venta']) . '</td>
                        <td style="width:18%; text-align:right;">' . fmtMoney($v['neto']) . '</td>
                    </tr>';
                }
            }
            $html80 .= '</table>';

            // Total General
            $html80 .= '<div style="border-bottom:1px solid #000; margin-top:4px;"></div>';
            $html80 .= '<div style="text-align:right; font-size:10pt; font-weight:bold; font-family:courier, monospace; margin-top:5px; margin-bottom:8px;">
                TOTAL NETO: ' . fmtMoney($totalGeneralNeto) . '
            </div>';
        }

        // Pie de ticket
        $html80 .= '<div style="font-size:7pt; line-height:1.3; border-top:1px dashed #000; padding-top:4px; text-align:center;">
            Impreso por ' . htmlspecialchars($usuario_impresion) . ' | ' . date('j/n/Y H:i:s') . '<br/>
            <b>' . htmlspecialchars(brand_name()) . '</b> - ' . htmlspecialchars(brand_tagline()) . '
        </div></body></html>';

        // ─── PDF TCPDF 80MM (CÁLCULO DINÁMICO DE ALTURA) ─────────────────────
        $calculatedHeight = max(180, 110 + ($totalFilasViajes * 6) + (count($sociosGrouped) * 18));
        $pdf = new TCPDF('P', 'mm', array(80, $calculatedHeight), true, 'UTF-8', false);
        $pdf->SetCreator('SistemaFlota');
        $pdf->SetTitle('Reporte_Ventas_Buseros_80mm');
        $pdf->setPrintHeader(false);
        $pdf->setPrintFooter(false);
        $pdf->SetMargins(2.5, 3, 2.5);
        $pdf->SetAutoPageBreak(true, 4);
        $pdf->SetFont('helvetica', '', 7.5);
        $pdf->AddPage();
        $pdf->writeHTML($html80, true, false, true, false, '');

        $pdf->Output('Reporte_Ventas_Buseros_80mm.pdf', 'I');
        exit;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // FORMATO ESTÁNDAR A4 HORIZONTAL (LANDSCAPE)
    // ─────────────────────────────────────────────────────────────────────────
    $html = '<html><head><style>
        body { font-family: helvetica, sans-serif; font-size: 7.5pt; color: #1e293b; }
        .header-table { width: 100%; border-collapse: collapse; margin-bottom: 5px; }
        .title { font-size: 13pt; font-weight: bold; color: #1e3a8a; }
        .subtitle { font-size: 8.5pt; color: #64748b; font-weight: bold; }
        
        .filter-box { width: 100%; border: 1px solid #cbd5e1; background-color: #f8fafc; margin-bottom: 6px; }
        .filter-box td { font-size: 7.5pt; padding: 2px 4px; }
        
        .data-table { width: 100%; border-collapse: collapse; margin-top: 3px; }
        .data-table th { background-color: #2563eb; color: #ffffff; font-weight: bold; text-align: center; border: 1px solid #1d4ed8; padding: 3px 1px; font-size: 6.5pt; }
        .data-table td { border: 1px solid #cbd5e1; padding: 2.5px 1px; font-size: 6.5pt; vertical-align: middle; text-align: center; }
        
        .disco-cell { font-weight: bold; text-align: center; vertical-align: middle; color: #1e3a8a; }
        
        .total-general-row td { background-color: #0f172a; color: #ffffff; font-weight: bold; font-size: 7pt; border: 1px solid #0f172a; padding: 3px 1px; text-align: center; }
        
        .text-center { text-align: center; }
        .text-right { text-align: right; }
        .text-left { text-align: left; }
        .font-mono { font-family: courier, monospace; }
    </style></head><body>';

    // El encabezado (logo de la cooperativa, título centrado y logo de Easysplus)
    // se dibuja con TCPDF antes de escribir el HTML para alinear los logos con
    // el título sin que la tabla los desplace.

    // Cuadro de Información del Socio y Filtros (Exactamente 100% en cada fila)
    $html .= '<table cellpadding="3" cellspacing="0" class="filter-box">
        <tr>
            <td width="10%" style="color:#64748b; font-weight:bold;">SOCIO:</td>
            <td width="46%" style="font-size:8.5pt; color:#0f172a;"><b>' . htmlspecialchars($nombreSocioReporte) . '</b></td>
            <td width="8%" style="color:#64748b; font-weight:bold;">AÑO:</td>
            <td width="14%"><b>' . htmlspecialchars($anioLabel) . '</b></td>
            <td width="8%" style="color:#64748b; font-weight:bold;">MES:</td>
            <td width="14%"><b>' . htmlspecialchars($mesLabel) . '</b></td>
        </tr>
        <tr>
            <td width="10%" style="color:#64748b; font-weight:bold;">BUS / PLACA:</td>
            <td width="46%"><b>' . htmlspecialchars($bus_placa ?: 'Todos') . '</b></td>
            <td width="8%" style="color:#64748b; font-weight:bold;">FECHA:</td>
            <td width="36%"><b>' . htmlspecialchars((!empty($fecha) && $fecha !== 'null') ? $fecha : 'Todas') . '</b></td>
        </tr>
    </table>';

    // Tabla de Datos: columnas fijas + una columna por cada tipo de cobro del
    // catálogo `tipo_cobros` (los nombres salen de la tabla, no del código).
    $anchoTablaMm = 285.0; // A4 horizontal (297 mm) - márgenes (6 + 6 mm)
    $anchosFijosMm = [
        'disco' => 8.5,
        'viaje' => 11.0,
        'ruta' => 34.0,
        'fecha' => 18.0,
        'cant' => 8.0,
        'venta' => 16.0,
        'cuota_admin' => 17.0,
        'multas' => 14.0,
        'refrigerio' => 14.0,
        'otros' => 14.0,
        'retenido' => 18.0,
        'bonos' => 14.0,
        'total_neto' => 19.0,
    ];
    $tiposCobroColumnas = $tiposCobroCatalogo;
    $nTiposCobro = count($tiposCobroColumnas);
    if ($nTiposCobro === 0) {
        // Sin tipos de cobro en el catálogo, las columnas fijas ocupan todo el ancho.
        $factorSinCobros = $anchoTablaMm / array_sum($anchosFijosMm);
        foreach ($anchosFijosMm as $claveAncho => $mmAncho) {
            $anchosFijosMm[$claveAncho] = $mmAncho * $factorSinCobros;
        }
    }
    $pctAncho = static function ($mm) use ($anchoTablaMm) {
        return number_format(($mm / $anchoTablaMm) * 100, 3, '.', '') . '%';
    };
    $anchoCobroMm = $nTiposCobro > 0
        ? max(0.0, ($anchoTablaMm - array_sum($anchosFijosMm)) / $nTiposCobro)
        : 0.0;
    $anchoCobroPct = $pctAncho($anchoCobroMm);
    $columnasTotales = 13 + $nTiposCobro; // 9 fijas + N tipos de cobro + 4 finales

    $html .= '<table cellpadding="2" cellspacing="0" class="data-table">
        <thead>
            <tr>
                <th width="' . $pctAncho($anchosFijosMm['disco']) . '">DISCO</th>
                <th width="' . $pctAncho($anchosFijosMm['viaje']) . '">VIAJE</th>
                <th width="' . $pctAncho($anchosFijosMm['ruta']) . '">RUTA</th>
                <th width="' . $pctAncho($anchosFijosMm['fecha']) . '">FECHA Y HORA</th>
                <th width="' . $pctAncho($anchosFijosMm['cant']) . '">CANT</th>
                <th width="' . $pctAncho($anchosFijosMm['venta']) . '">VENTA</th>
                <th width="' . $pctAncho($anchosFijosMm['cuota_admin']) . '">CUOTA ADM</th>
                <th width="' . $pctAncho($anchosFijosMm['multas']) . '">MULTAS</th>
                <th width="' . $pctAncho($anchosFijosMm['refrigerio']) . '">REFRIG.</th>';
    foreach ($tiposCobroColumnas as $nombreTipoCobro) {
        $html .= '<th width="' . $anchoCobroPct . '" style="font-size:5.8pt;">' . htmlspecialchars(mb_strtoupper($nombreTipoCobro, 'UTF-8')) . '</th>';
    }
    $html .= '
                <th width="' . $pctAncho($anchosFijosMm['otros']) . '">OTROS</th>
                <th width="' . $pctAncho($anchosFijosMm['retenido']) . '">RETENIDO</th>
                <th width="' . $pctAncho($anchosFijosMm['bonos']) . '">BONOS</th>
                <th width="' . $pctAncho($anchosFijosMm['total_neto']) . '">TOTAL NETO</th>
            </tr>
        </thead>
        <tbody>';

    if (empty($sociosGrouped)) {
        $html .= '<tr><td colspan="' . $columnasTotales . '" class="text-center" style="padding: 15px; color: #94a3b8;">No se encontraron registros para la búsqueda.</td></tr>';
    } else {
        foreach ($sociosGrouped as $sg) {
            foreach ($sg['viajes'] as $v) {
                $html .= '<tr>
                    <td width="' . $pctAncho($anchosFijosMm['disco']) . '" class="text-center font-mono disco-cell">' . htmlspecialchars($v['disco']) . '</td>
                    <td width="' . $pctAncho($anchosFijosMm['viaje']) . '" class="text-center font-mono">#' . htmlspecialchars($v['viaje']) . '</td>
                    <td width="' . $pctAncho($anchosFijosMm['ruta']) . '" class="text-center">' . htmlspecialchars($v['ruta']) . '</td>
                    <td width="' . $pctAncho($anchosFijosMm['fecha']) . '" class="text-center" style="font-size:6pt; color:#475569;">' . htmlspecialchars($v['fecha']) . '<br/>' . htmlspecialchars($v['hora']) . '</td>
                    <td width="' . $pctAncho($anchosFijosMm['cant']) . '" class="text-center font-mono">' . $v['facturas'] . '</td>
                    <td width="' . $pctAncho($anchosFijosMm['venta']) . '" class="text-center font-mono">' . fmtMoney($v['venta']) . '</td>
                    <td width="' . $pctAncho($anchosFijosMm['cuota_admin']) . '" class="text-center font-mono">' . fmtMoney($v['cuota_admin']) . '</td>
                    <td width="' . $pctAncho($anchosFijosMm['multas']) . '" class="text-center font-mono">' . fmtMoney($v['multas']) . '</td>
                    <td width="' . $pctAncho($anchosFijosMm['refrigerio']) . '" class="text-center font-mono">' . fmtMoney($v['refrigerio']) . '</td>';
                foreach ($tiposCobroColumnas as $idTipoCobro => $nombreTipoCobro) {
                    $html .= '<td width="' . $anchoCobroPct . '" class="text-center font-mono">' . fmtMoney($v['cobros_por_tipo'][$idTipoCobro] ?? 0) . '</td>';
                }
                $html .= '
                    <td width="' . $pctAncho($anchosFijosMm['otros']) . '" class="text-center font-mono">' . fmtMoney($v['otros_desc']) . '</td>
                    <td width="' . $pctAncho($anchosFijosMm['retenido']) . '" class="text-center font-mono" style="font-weight:bold; color:#dc2626;">' . fmtMoney($v['retenido']) . '</td>
                    <td width="' . $pctAncho($anchosFijosMm['bonos']) . '" class="text-center font-mono">' . fmtMoney($v['bonos']) . '</td>
                    <td width="' . $pctAncho($anchosFijosMm['total_neto']) . '" class="text-center font-mono" style="font-weight:bold; color:#15803d;">' . fmtMoney($v['neto']) . '</td>
                </tr>';
            }
        }

        // Fila de Total General
        $anchoEtiquetaTotal = $anchosFijosMm['disco'] + $anchosFijosMm['viaje'] + $anchosFijosMm['ruta'] + $anchosFijosMm['fecha'];
        $html .= '<tr class="total-general-row">
            <td width="' . $pctAncho($anchoEtiquetaTotal) . '" class="text-center">TOTAL GENERAL:</td>
            <td width="' . $pctAncho($anchosFijosMm['cant']) . '" class="text-center font-mono">' . number_format($totalGeneralFacturas) . '</td>
            <td width="' . $pctAncho($anchosFijosMm['venta']) . '" class="text-center font-mono">' . fmtMoney($totalGeneralVenta) . '</td>
            <td width="' . $pctAncho($anchosFijosMm['cuota_admin']) . '" class="text-center font-mono">' . fmtMoney($totalGeneralCuotaAdmin) . '</td>
            <td width="' . $pctAncho($anchosFijosMm['multas']) . '" class="text-center font-mono">' . fmtMoney($totalGeneralMultas) . '</td>
            <td width="' . $pctAncho($anchosFijosMm['refrigerio']) . '" class="text-center font-mono">' . fmtMoney($totalGeneralRefrigerio) . '</td>';
        foreach ($tiposCobroColumnas as $idTipoCobro => $nombreTipoCobro) {
            $html .= '<td width="' . $anchoCobroPct . '" class="text-center font-mono">' . fmtMoney($totalGeneralCobrosTipo[$idTipoCobro] ?? 0) . '</td>';
        }
        $html .= '
            <td width="' . $pctAncho($anchosFijosMm['otros']) . '" class="text-center font-mono">' . fmtMoney($totalGeneralOtrosDesc) . '</td>
            <td width="' . $pctAncho($anchosFijosMm['retenido']) . '" class="text-center font-mono" style="font-weight:bold;">' . fmtMoney($totalGeneralRetenido) . '</td>
            <td width="' . $pctAncho($anchosFijosMm['bonos']) . '" class="text-center font-mono">' . fmtMoney($totalGeneralBonos) . '</td>
            <td width="' . $pctAncho($anchosFijosMm['total_neto']) . '" class="text-center font-mono" style="font-weight:bold;">' . fmtMoney($totalGeneralNeto) . '</td>
        </tr>';
    }

    $html .= '</tbody></table></body></html>';

    // ─── CLASE PERSONALIZADA PARA PIE DE PÁGINA NATIVO ─────────────────────────
    if (!class_exists('ReporteBuserosPDF')) {
        class ReporteBuserosPDF extends TCPDF {
            public $usuario_impresion = '';

            public function Footer() {
                $this->SetY(-8);
                $fechaImpresionStr = date('d/m/Y H:i:s');
                $html_footer = '<table cellpadding="0" cellspacing="0" style="width:100%; border-top:1px solid #cbd5e1; padding-top:2px; font-size:7pt; color:#475569;">
                  <tr>
                    <td width="35%" style="text-align:left;">
                      Impreso por: <b>' . htmlspecialchars($this->usuario_impresion) . '</b>
                    </td>
                    <td width="35%" style="text-align:center;">
                      <b>' . htmlspecialchars(brand_name()) . '</b> - ' . htmlspecialchars(brand_tagline()) . '
                    </td>
                    <td width="30%" style="text-align:right;">
                      F. Impresión: <b>' . $fechaImpresionStr . '</b> &nbsp;|&nbsp; Pág. ' . $this->getAliasNumPage() . '/' . $this->getAliasNbPages() . '
                    </td>
                  </tr>
                </table>';
                $this->writeHTML($html_footer, true, false, false, false, '');
            }
        }
    }

    // ─── CREAR PDF CON TCPDF (A4 HORIZONTAL / LANDSCAPE) ───────────────────────
    $pdf = new ReporteBuserosPDF('L', 'mm', 'A4', true, 'UTF-8', false);
    $pdf->usuario_impresion = $usuario_impresion;
    $pdf->SetCreator('SistemaFlota');
    $pdf->SetAuthor($razon_social ?: 'SistemaFlota');
    $pdf->SetTitle('Reporte_Ventas_Buseros_Landscape');
    $pdf->setPrintHeader(false);
    $pdf->setPrintFooter(true);
    $pdf->setFooterMargin(8);
    $pdf->SetMargins(6, 6, 6);
    $pdf->SetAutoPageBreak(true, 12);
    $pdf->SetFont('helvetica', '', 7.5);
    $pdf->AddPage();
    $pdf->setImageScale(1.25);

    // ─── ENCABEZADO: LOGO COOPERATIVA (IZQ.) + TÍTULO CENTRADO + LOGO EASYSPLUS (DER.)
    $rutaLogoEmpresa = function_exists('logoEmpresaParaPdf') ? logoEmpresaParaPdf($conn, 'reporte_buseros') : null;
    $logoIzquierdo = ['w' => 0, 'h' => 0];
    if ($rutaLogoEmpresa && function_exists('imprimirLogoTcpdfA4')) {
        $logoIzquierdo = imprimirLogoTcpdfA4($pdf, $rutaLogoEmpresa, 8.0, 7.0, 24.0, 18.0);
    }

    $logoDerecho = ['w' => 0, 'h' => 0];
    $rutaLogoMarca = null;
    if (function_exists('brand_logo_paths')) {
        foreach (brand_logo_paths() as $candidato) {
            if (@is_file($candidato) && @is_readable($candidato)) {
                $rutaLogoMarca = $candidato;
                break;
            }
        }
    }
    if ($rutaLogoMarca && function_exists('esImagenValidaParaTcpdf') && esImagenValidaParaTcpdf($rutaLogoMarca)) {
        $infoMarca = @getimagesize($rutaLogoMarca);
        if ($infoMarca && !empty($infoMarca[0]) && !empty($infoMarca[1])) {
            $anchoMarca = 20.0;
            $altoMarca = ($infoMarca[1] / $infoMarca[0]) * $anchoMarca;
            if ($altoMarca > 18.0) {
                $altoMarca = 18.0;
                $anchoMarca = ($infoMarca[0] / $infoMarca[1]) * $altoMarca;
            }
            $xMarca = $pdf->getPageWidth() - 6.0 - $anchoMarca;
            $pdf->Image($rutaLogoMarca, $xMarca, 7.0, $anchoMarca, $altoMarca, '', '', 'T', false, 300, '');
            $logoDerecho = ['w' => $anchoMarca, 'h' => $altoMarca];
        }
    }

    $altoLogos = max((float)$logoIzquierdo['h'], (float)$logoDerecho['h']);
    $altoTitulo = 11.0;
    $yTitulo = 7.0 + ($altoLogos > $altoTitulo ? ($altoLogos - $altoTitulo) / 2.0 : 0.0);
    $pdf->SetXY(6.0, $yTitulo);
    $pdf->SetFont('helvetica', 'B', 13);
    $pdf->SetTextColor(30, 58, 138);
    $pdf->Cell(0, 6.5, $razon_social, 0, 1, 'C');
    $pdf->SetX(6.0);
    $pdf->SetFont('helvetica', 'B', 8.5);
    $pdf->SetTextColor(100, 116, 139);
    $pdf->Cell(0, 4.5, 'REPORTE DETALLADO DE VENTAS Y DESCUENTOS POR SOCIO', 0, 1, 'C');
    $pdf->SetY(max(7.0 + $altoLogos, $yTitulo + $altoTitulo) + 2.0);

    $pdf->writeHTML($html, true, false, true, false, '');

    $pdf->Output('Reporte_Ventas_Buseros.pdf', 'I');

} catch (Throwable $e) {
    echo '<html><body><h3>Error al generar PDF: ' . htmlspecialchars($e->getMessage()) . '</h3></body></html>';
}

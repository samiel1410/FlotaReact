<?php
/**
 * Tipos de cobro (conceptos retenidos) de una caja de boletería.
 *
 * Al cerrar la caja de boletería el sistema retiene al oficinista los cobros
 * aplicados en los despachos de sus viajes: cuota administrativa, accidentes,
 * consorcio, unión de tungurahua, multas, deudas del socio, cobros del bus...
 * El PDF solo mostraba el total retenido, así que aquí se arma el desglose por
 * concepto para imprimirlo.
 *
 * Fuentes, en el mismo orden de preferencia que usa el desglose del sistema:
 *   1. despacho_retencion_detalle  (detalle por concepto del motor)
 *   2. despacho_viaje_reteciones   (cobros del bus vía tipo_cobros)
 *   3. despacho_retencion_log      (deudas del socio y retención porcentual)
 *
 * Si un despacho tiene filas en (1) se usan solo esas; si no, se suman (2) y (3).
 * Todas las funciones degradan sin excepción: si una tabla no existe o la
 * consulta falla, devuelven una lista vacía y el PDF sigue saliendo.
 */

if (!function_exists('tiposCobroTablaExiste')) {
    /**
     * ¿Existe la tabla? Algunos inquilinos vienen de versiones sin
     * despacho_retencion_detalle, por eso no se puede asumir.
     */
    function tiposCobroTablaExiste($conn, string $tabla): bool
    {
        static $cache = [];
        $tabla = preg_replace('/[^a-zA-Z0-9_]/', '', $tabla);
        if (array_key_exists($tabla, $cache)) {
            return $cache[$tabla];
        }

        $existe = false;
        $res = @mysqli_query($conn, "SHOW TABLES LIKE '$tabla'");
        if ($res) {
            $existe = mysqli_num_rows($res) > 0;
            mysqli_free_result($res);
        }

        return $cache[$tabla] = $existe;
    }
}

if (!function_exists('tiposCobroDespachosCaja')) {
    /**
     * Despachos que pertenecen a la caja: los aprobados por su oficinista
     * dentro del período apertura -> cierre y de viajes con boletos vendidos
     * en ESTA caja (misma regla que saldoCajaBoleteria).
     *
     * @return int[]
     */
    function tiposCobroDespachosCaja($conn, int $idCaja, ?array $caja = null): array
    {
        if ($idCaja <= 0) {
            return [];
        }

        if ($caja === null) {
            $caja = [];
            $res = @mysqli_query($conn, "SELECT id_fkusuario_caja, fecha_caja, estado_caja, fecha_hora_cierre
                                           FROM caja_boleteria
                                          WHERE id_caja_boleteria = $idCaja LIMIT 1");
            if ($res) {
                $caja = mysqli_fetch_assoc($res) ?: [];
                mysqli_free_result($res);
            }
        }

        $idUsuario = (int)($caja['id_fkusuario_caja'] ?? 0);
        if ($idUsuario <= 0 || empty($caja['fecha_caja'])) {
            return [];
        }

        $desde = date('Y-m-d H:i:s', strtotime($caja['fecha_caja']));
        $hasta = null;
        if (($caja['estado_caja'] ?? '') === 'CERRADA') {
            $tsCierre = (!empty($caja['fecha_hora_cierre']) && $caja['fecha_hora_cierre'] !== '0000-00-00 00:00:00')
                ? strtotime($caja['fecha_hora_cierre'])
                : false;
            $hasta = $tsCierre
                ? date('Y-m-d H:i:s', $tsCierre)
                : date('Y-m-d 23:59:59', strtotime($caja['fecha_caja']));
        }

        $sql = "SELECT dv.id_despacho_viaje
                  FROM despacho_viaje dv
                 WHERE dv.id_fkusuario_aprueba = $idUsuario
                   AND dv.fecha_creacion_despacho_viaje >= '$desde'";
        if ($hasta !== null) {
            $sql .= " AND dv.fecha_creacion_despacho_viaje <= '$hasta'";
        }
        $sql .= " AND EXISTS (SELECT 1 FROM boletos bc
                               WHERE bc.id_fkviaje_boleto = dv.id_fkviaje_despacho_viaje
                                 AND bc.id_fkcaja_boleto = $idCaja
                                 AND bc.estado_boleto != 3)";

        $ids = [];
        $res = @mysqli_query($conn, $sql);
        if ($res) {
            while ($fila = mysqli_fetch_assoc($res)) {
                $ids[] = (int)$fila['id_despacho_viaje'];
            }
            mysqli_free_result($res);
        }

        return $ids;
    }
}

if (!function_exists('tiposCobroPorDespachos')) {
    /**
     * Desglose de tipos de cobro de los despachos indicados.
     *
     * @param int[] $idsDespacho
     * @return array<int, array{concepto: string, monto: float, despachos: int}>
     */
    function tiposCobroPorDespachos($conn, array $idsDespacho): array
    {
        $ids = array_values(array_unique(array_filter(array_map('intval', $idsDespacho), function ($id) {
            return $id > 0;
        })));
        if (empty($ids)) {
            return [];
        }

        $listaIds = implode(',', $ids);
        $hayDetalle = tiposCobroTablaExiste($conn, 'despacho_retencion_detalle');
        $hayCobros  = tiposCobroTablaExiste($conn, 'despacho_viaje_reteciones');
        $hayLog     = tiposCobroTablaExiste($conn, 'despacho_retencion_log');

        // Solo se completa con las fuentes alternativas cuando el despacho no
        // tiene detalle; así no se duplica un mismo cobro.
        $sinDetalle = function (string $columnaDespacho) use ($hayDetalle): string {
            if (!$hayDetalle) {
                return '';
            }
            return " AND NOT EXISTS (SELECT 1 FROM despacho_retencion_detalle dd
                                      WHERE dd.id_despacho_viaje = $columnaDespacho)";
        };

        $partes = [];

        // Cada fuente se agrupa en una subconsulta para que el GROUP BY use
        // columnas reales: así la consulta también corre con ONLY_FULL_GROUP_BY.
        if ($hayDetalle) {
            $partes[] = "
                SELECT id_despacho_viaje, concepto, SUM(monto) AS monto
                  FROM (
                        SELECT drd.id_despacho_viaje,
                               COALESCE(NULLIF(TRIM(drd.concepto), ''), 'Retención') AS concepto,
                               drd.monto_aplicado AS monto
                          FROM despacho_retencion_detalle drd
                         WHERE drd.id_despacho_viaje IN ($listaIds)
                       ) p
                 GROUP BY id_despacho_viaje, concepto";
        }

        if ($hayCobros) {
            $partes[] = "
                SELECT id_despacho_viaje, concepto, SUM(monto) AS monto
                  FROM (
                        SELECT dvr.id_fkdespacho_viaje AS id_despacho_viaje,
                               COALESCE(NULLIF(TRIM(tc.nombre_tipo_cobros), ''), 'Cobro del bus') AS concepto,
                               dvr.total_cobrado_despacho_viaje_retenciones AS monto
                          FROM despacho_viaje_reteciones dvr
                          LEFT JOIN cobros c ON c.id_cobros = dvr.id_fkcobro_despacho_viaje_reteciones
                          LEFT JOIN tipo_cobros tc ON tc.id_tipo_cobros = c.tipo_cobro
                         WHERE dvr.id_fkdespacho_viaje IN ($listaIds)"
                         . $sinDetalle('dvr.id_fkdespacho_viaje') . "
                       ) p
                 GROUP BY id_despacho_viaje, concepto";
        }

        if ($hayLog) {
            $partes[] = "
                SELECT id_despacho_viaje, concepto, SUM(monto) AS monto
                  FROM (
                        SELECT drl.id_despacho_viaje,
                               COALESCE(NULLIF(TRIM(d.concepto), ''),
                                        NULLIF(TRIM(td.nombre), ''),
                                        'Retención') AS concepto,
                               drl.monto_aplicado AS monto
                          FROM despacho_retencion_log drl
                          LEFT JOIN deudas d ON d.id_deuda = drl.id_deuda
                          LEFT JOIN tipo_deudas td ON td.id_tipo_deuda = COALESCE(drl.id_tipo_deuda, d.id_tipo_deuda)
                         WHERE drl.id_despacho_viaje IN ($listaIds)"
                         . $sinDetalle('drl.id_despacho_viaje') . "
                       ) p
                 GROUP BY id_despacho_viaje, concepto";
        }

        if (empty($partes)) {
            return [];
        }

        $sql = "SELECT concepto,
                       SUM(monto) AS monto,
                       COUNT(DISTINCT id_despacho_viaje) AS despachos
                  FROM (" . implode("\nUNION ALL\n", $partes) . ") t
                 WHERE monto > 0.0049
                 GROUP BY concepto
                 ORDER BY monto DESC, concepto ASC";

        $resultado = [];
        $res = @mysqli_query($conn, $sql);
        if (!$res) {
            error_log('[tiposCobro] No se pudo obtener el desglose de tipos de cobro: ' . mysqli_error($conn));
            return [];
        }

        while ($fila = mysqli_fetch_assoc($res)) {
            $resultado[] = [
                'concepto'  => (string)$fila['concepto'],
                'monto'     => round((float)$fila['monto'], 2),
                'despachos' => (int)$fila['despachos'],
            ];
        }
        mysqli_free_result($res);

        return $resultado;
    }
}

if (!function_exists('tiposCobroCajaBoleteria')) {
    /**
     * Desglose de tipos de cobro de una caja de boletería completa.
     *
     * @return array<int, array{concepto: string, monto: float, despachos: int}>
     */
    function tiposCobroCajaBoleteria($conn, int $idCaja, ?array $caja = null): array
    {
        return tiposCobroPorDespachos($conn, tiposCobroDespachosCaja($conn, $idCaja, $caja));
    }
}

if (!function_exists('tiposCobroTotal')) {
    function tiposCobroTotal(array $tipos): float
    {
        $total = 0.0;
        foreach ($tipos as $tipo) {
            $total += (float)($tipo['monto'] ?? 0);
        }
        return round($total, 2);
    }
}

if (!function_exists('tiposCobroRenderTabla')) {
    /**
     * Imprime el desglose con TCPDF. Sirve para A4 y para el ticket térmico
     * (ahí se usa con fuente pequeña y sin la columna de despachos).
     *
     * Opciones:
     *   titulo        Texto de la cabecera.
     *   subtitulo     Línea opcional debajo del título.
     *   fuente        Tamaño base de letra (se reduce 0.5 en filas).
     *   conDespachos  Mostrar la columna "Desp.".
     *   alto          Alto de fila.
     *   mostrarTotal  Imprimir la fila de total.
     *   totalEtiqueta Texto de la fila de total.
     *   sinDatos      Texto cuando no hay cobros.
     */
    function tiposCobroRenderTabla($pdf, array $tipos, float $anchoUtil, array $opciones = []): void
    {
        $titulo        = $opciones['titulo'] ?? 'TIPOS DE COBRO';
        $subtitulo     = $opciones['subtitulo'] ?? '';
        $fuente        = (float)($opciones['fuente'] ?? 7.5);
        $conDespachos  = (bool)($opciones['conDespachos'] ?? true);
        $alto          = (float)($opciones['alto'] ?? 3.8);
        $mostrarTotal  = (bool)($opciones['mostrarTotal'] ?? true);
        $totalEtiqueta = $opciones['totalEtiqueta'] ?? 'TOTAL TIPOS DE COBRO:';
        $sinDatos      = $opciones['sinDatos'] ?? 'Sin tipos de cobro retenidos en el período';

        if ($subtitulo !== '') {
            $pdf->SetFont('helvetica', '', max(6.5, $fuente - 1));
            $pdf->Cell($anchoUtil, $alto, $subtitulo, 0, 1, 'L');
        }

        if ($conDespachos) {
            $wConcepto = round($anchoUtil * 0.62, 2);
            $wDesp     = round($anchoUtil * 0.14, 2);
            $wMonto    = $anchoUtil - $wConcepto - $wDesp;
        } else {
            $wConcepto = round($anchoUtil * 0.66, 2);
            $wDesp     = 0.0;
            $wMonto    = $anchoUtil - $wConcepto;
        }

        $pdf->SetFont('helvetica', 'B', $fuente);
        $pdf->SetFillColor(241, 245, 249);
        $pdf->Cell($wConcepto, $alto + 1.4, ' ' . $titulo, 1, 0, 'L', true);
        if ($conDespachos) {
            $pdf->Cell($wDesp, $alto + 1.4, 'DESP.', 1, 0, 'C', true);
        }
        $pdf->Cell($wMonto, $alto + 1.4, 'MONTO', 1, 1, 'R', true);

        $pdf->SetFont('helvetica', '', max(6, $fuente - 0.5));

        // Cell de TCPDF no recorta: si el concepto es más ancho que la celda
        // se monta sobre el monto. Se recorta por ancho real, no por caracteres.
        $recortar = function (string $texto, float $maxAncho) use ($pdf): string {
            if ($maxAncho <= 1 || $pdf->GetStringWidth($texto) <= $maxAncho) {
                return $texto;
            }
            $sufijo = '...';
            $recorte = $texto;
            while ($recorte !== '') {
                $recorte = function_exists('mb_substr')
                    ? mb_substr($recorte, 0, -1, 'UTF-8')
                    : substr($recorte, 0, -1);
                if ($pdf->GetStringWidth($recorte . $sufijo) <= $maxAncho) {
                    return $recorte . $sufijo;
                }
            }
            return '';
        };

        if (empty($tipos)) {
            $pdf->Cell($anchoUtil, $alto, $sinDatos, 1, 1, 'C');
        } else {
            foreach ($tipos as $tipo) {
                $concepto = trim((string)($tipo['concepto'] ?? ''));
                if ($concepto === '') {
                    $concepto = 'Retención';
                }
                $concepto = $recortar($concepto, $wConcepto - 2);

                $pdf->Cell($wConcepto, $alto, ' ' . $concepto, 1, 0, 'L');
                if ($conDespachos) {
                    $pdf->Cell($wDesp, $alto, (string)(int)($tipo['despachos'] ?? 0), 1, 0, 'C');
                }
                $pdf->Cell($wMonto, $alto, '$ ' . number_format((float)($tipo['monto'] ?? 0), 2) . ' ', 1, 1, 'R');
            }
        }

        if ($mostrarTotal && !empty($tipos)) {
            $pdf->SetFont('helvetica', 'B', max(6, $fuente - 0.3));
            $etiquetaTotal = $recortar($totalEtiqueta, $wConcepto - 2);
            $pdf->Cell($wConcepto, $alto + 1, ' ' . $etiquetaTotal, 1, 0, 'L', true);
            if ($conDespachos) {
                $pdf->Cell($wDesp, $alto + 1, '', 1, 0, 'C', true);
            }
            $pdf->Cell($wMonto, $alto + 1, '$ ' . number_format(tiposCobroTotal($tipos), 2) . ' ', 1, 1, 'R', true);
        }
    }
}

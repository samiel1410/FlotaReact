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

if (!function_exists('tiposCobroNormalizarUnidad')) {
    /**
     * Normaliza el disco del bus para mostrarlo siempre como U30, U27...
     * Acepta valores numéricos y también datos viejos que ya traigan la U.
     */
    function tiposCobroNormalizarUnidad($unidad): string
    {
        $unidad = trim((string)$unidad);
        if ($unidad === '') {
            return '';
        }
        return trim((string)preg_replace('/^u\s*/i', '', $unidad));
    }
}

if (!function_exists('tiposCobroUnidadesTexto')) {
    /**
     * Texto de unidades del bus para el concepto: "U30" o "U16, U27".
     *
     * @param array<int, string|int> $unidades
     */
    function tiposCobroUnidadesTexto(array $unidades): string
    {
        $limpias = [];
        foreach ($unidades as $unidad) {
            $unidad = tiposCobroNormalizarUnidad($unidad);
            if ($unidad !== '') {
                $limpias[$unidad] = true;
            }
        }

        $limpias = array_keys($limpias);
        natsort($limpias);

        return implode(', ', array_map(function ($unidad) {
            return 'U' . $unidad;
        }, $limpias));
    }
}

if (!function_exists('tiposCobroAgruparDetalle')) {
    /**
     * Agrupa por concepto las filas (despacho, concepto, monto) y conserva
     * las unidades de bus de cada despacho.
     *
     * @param array<int, array{id_despacho_viaje: int|string, concepto: string, monto: float|string}> $filas
     * @param array<int, string|int> $unidadPorDespacho
     * @return array<int, array{concepto: string, monto: float, despachos: int, unidades: string[]}>
     */
    function tiposCobroAgruparDetalle(array $filas, array $unidadPorDespacho = []): array
    {
        $grupos = [];

        foreach ($filas as $fila) {
            $monto = (float)($fila['monto'] ?? 0);
            if ($monto <= 0.0049) {
                continue;
            }

            $concepto = trim((string)($fila['concepto'] ?? ''));
            if ($concepto === '') {
                $concepto = 'Retención';
            }

            $idDespacho = (int)($fila['id_despacho_viaje'] ?? 0);
            $unidad = tiposCobroNormalizarUnidad($fila['unidad'] ?? ($unidadPorDespacho[$idDespacho] ?? ''));

            // "AGUAS (13 asientos)" puede repetirse en dos buses distintos con
            // 13 asientos cada uno ($3.90 + $3.90). Si se agrupara solo por
            // texto, parecería un único cobro de $7.80 para 13 asientos; por
            // eso los conceptos por asiento se agrupan también por unidad.
            $porAsiento = stripos($concepto, 'asiento') !== false;
            $clave = $porAsiento ? ($concepto . '|' . $unidad) : $concepto;

            if (!isset($grupos[$clave])) {
                $grupos[$clave] = [
                    'concepto'  => $concepto,
                    'monto'     => 0.0,
                    'despachos' => [],
                    'unidades'  => [],
                ];
            }

            $grupos[$clave]['monto'] += $monto;
            if ($idDespacho > 0) {
                $grupos[$clave]['despachos'][$idDespacho] = true;
            }
            if ($unidad !== '') {
                $grupos[$clave]['unidades'][$unidad] = true;
            }
        }

        $resultado = [];
        foreach ($grupos as $grupo) {
            $unidades = array_keys($grupo['unidades']);
            natsort($unidades);
            $resultado[] = [
                'concepto'  => $grupo['concepto'],
                'monto'     => round($grupo['monto'], 2),
                'despachos' => count($grupo['despachos']),
                'unidades'  => array_map('strval', array_values($unidades)),
            ];
        }

        usort($resultado, function ($a, $b) {
            if (abs($b['monto'] - $a['monto']) > 0.00001) {
                return $b['monto'] <=> $a['monto'];
            }
            $porConcepto = strcmp($a['concepto'], $b['concepto']);
            if ($porConcepto !== 0) {
                return $porConcepto;
            }
            return strcmp(implode(',', $a['unidades'] ?? []), implode(',', $b['unidades'] ?? []));
        });

        return $resultado;
    }
}

if (!function_exists('tiposCobroFilasPorDespachos')) {
    /**
     * Filas individuales de retención por despacho (sin agrupar).
     *
     * Usa la misma prioridad de fuentes que el desglose histórico: si el
     * despacho tiene filas en despacho_retencion_detalle se usan solo esas;
     * si no, se suman despacho_viaje_reteciones y despacho_retencion_log.
     *
     * @param int[] $idsDespacho
     * @return array<int, array{id_despacho_viaje: int, concepto: string, monto: float, unidad: string, orden: int}>
     */
    function tiposCobroFilasPorDespachos($conn, array $idsDespacho): array
    {
        $ids = array_values(array_unique(array_filter(array_map('intval', $idsDespacho), function ($id) {
            return $id > 0;
        })));
        if (empty($ids)) {
            return [];
        }

        $listaIds = implode(',', $ids);

        // Unidad (disco) del bus de cada despacho: misma relación que usa el
        // bloque DESPACHOS del reporte (dv.id_fkbus_despacho_viaje -> buses).
        $unidadPorDespacho = [];
        $resUnidades = @mysqli_query(
            $conn,
            "SELECT dv.id_despacho_viaje, b.disco_buses
               FROM despacho_viaje dv
               LEFT JOIN buses b ON b.id_buses = dv.id_fkbus_despacho_viaje
              WHERE dv.id_despacho_viaje IN ($listaIds)"
        );
        if ($resUnidades) {
            while ($filaUnidad = mysqli_fetch_assoc($resUnidades)) {
                $unidadPorDespacho[(int)$filaUnidad['id_despacho_viaje']] = $filaUnidad['disco_buses'] ?? '';
            }
            mysqli_free_result($resUnidades);
        }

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
                SELECT id_despacho_viaje, concepto, SUM(monto) AS monto, MIN(orden) AS orden
                  FROM (
                        SELECT drd.id_despacho_viaje,
                               COALESCE(NULLIF(TRIM(drd.concepto), ''), 'Retención') AS concepto,
                               drd.monto_aplicado AS monto,
                               COALESCE(drd.orden_aplicado, 999) AS orden
                          FROM despacho_retencion_detalle drd
                         WHERE drd.id_despacho_viaje IN ($listaIds)
                       ) p
                 GROUP BY id_despacho_viaje, concepto";
        }

        if ($hayCobros) {
            $partes[] = "
                SELECT id_despacho_viaje, concepto, SUM(monto) AS monto, 999 AS orden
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
                SELECT id_despacho_viaje, concepto, SUM(monto) AS monto, 999 AS orden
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

        $sql = "SELECT id_despacho_viaje, concepto, monto, orden
                  FROM (" . implode("\nUNION ALL\n", $partes) . ") t
                 WHERE monto > 0.0049
                 ORDER BY id_despacho_viaje DESC, orden ASC, concepto ASC";

        $filas = [];
        $res = @mysqli_query($conn, $sql);
        if (!$res) {
            error_log('[tiposCobro] No se pudo obtener el desglose de tipos de cobro: ' . mysqli_error($conn));
            return [];
        }

        while ($fila = mysqli_fetch_assoc($res)) {
            $idDespacho = (int)$fila['id_despacho_viaje'];
            $filas[] = [
                'id_despacho_viaje' => $idDespacho,
                'concepto'          => (string)$fila['concepto'],
                'monto'             => (float)$fila['monto'],
                'unidad'            => $unidadPorDespacho[$idDespacho] ?? '',
                'orden'             => (int)($fila['orden'] ?? 999),
            ];
        }
        mysqli_free_result($res);

        return $filas;
    }
}

if (!function_exists('tiposCobroDetallePorDespacho')) {
    /**
     * Agrupa las filas por despacho para mostrar qué compone el retenido de
     * cada uno: [id_despacho => [['concepto'=>..., 'monto'=>..., 'unidad'=>...], ...]].
     *
     * @return array<int, array<int, array{concepto: string, monto: float, unidad: string}>>
     */
    function tiposCobroDetallePorDespacho(array $filas, array $unidadPorDespacho = []): array
    {
        $porDespacho = [];

        foreach ($filas as $fila) {
            $monto = (float)($fila['monto'] ?? 0);
            if ($monto <= 0.0049) {
                continue;
            }

            $idDespacho = (int)($fila['id_despacho_viaje'] ?? 0);
            if ($idDespacho <= 0) {
                continue;
            }

            $concepto = trim((string)($fila['concepto'] ?? ''));
            if ($concepto === '') {
                $concepto = 'Retención';
            }

            $unidad = tiposCobroNormalizarUnidad($fila['unidad'] ?? ($unidadPorDespacho[$idDespacho] ?? ''));
            $clave = $concepto . '|' . $unidad;
            $orden = (int)($fila['orden'] ?? 999);

            if (!isset($porDespacho[$idDespacho][$clave])) {
                $porDespacho[$idDespacho][$clave] = [
                    'concepto' => $concepto,
                    'monto'    => 0.0,
                    'unidad'   => $unidad,
                    'orden'    => $orden,
                ];
            }

            $porDespacho[$idDespacho][$clave]['monto'] += $monto;
            if ($orden < $porDespacho[$idDespacho][$clave]['orden']) {
                $porDespacho[$idDespacho][$clave]['orden'] = $orden;
            }
        }

        $resultado = [];
        foreach ($porDespacho as $idDespacho => $grupos) {
            $lista = array_values($grupos);
            usort($lista, function ($a, $b) {
                if ($a['orden'] !== $b['orden']) {
                    return $a['orden'] <=> $b['orden'];
                }
                return strcmp($a['concepto'] . '|' . $a['unidad'], $b['concepto'] . '|' . $b['unidad']);
            });

            $resultado[(int)$idDespacho] = array_map(function ($grupo) {
                return [
                    'concepto' => $grupo['concepto'],
                    'monto'    => round($grupo['monto'], 2),
                    'unidad'   => $grupo['unidad'],
                ];
            }, $lista);
        }

        return $resultado;
    }
}

if (!function_exists('tiposCobroPorDespachos')) {
    /**
     * Desglose de tipos de cobro de los despachos indicados.
     *
     * @param int[] $idsDespacho
     * @return array<int, array{concepto: string, monto: float, despachos: int, unidades: string[]}>
     */
    function tiposCobroPorDespachos($conn, array $idsDespacho): array
    {
        return tiposCobroAgruparDetalle(tiposCobroFilasPorDespachos($conn, $idsDespacho));
    }
}

if (!function_exists('tiposCobroCajaBoleteria')) {
    /**
     * Desglose de tipos de cobro de una caja de boletería completa.
     *
     * @return array<int, array{concepto: string, monto: float, despachos: int, unidades: string[]}>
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

                $unidades = $tipo['unidades'] ?? [];
                if (is_string($unidades)) {
                    $unidades = [$unidades];
                }
                $textoUnidades = is_array($unidades) ? tiposCobroUnidadesTexto($unidades) : '';
                if ($textoUnidades === '' && !empty($tipo['unidad'])) {
                    $textoUnidades = tiposCobroUnidadesTexto([$tipo['unidad']]);
                }
                $sufijoUnidades = $textoUnidades !== '' ? ' ' . $textoUnidades : '';
                $textoFila = $concepto . $sufijoUnidades;

                // Si el concepto con sus unidades no cabe en una línea se
                // envuelve en varias; así se ve el tipo de cobro completo y
                // también todas las unidades del bus.
                $textoConEspacio = ' ' . $textoFila;
                $lineas = max(1, (int)$pdf->getNumLines($textoConEspacio, $wConcepto));
                if ($lineas === 1) {
                    $pdf->Cell($wConcepto, $alto, $textoConEspacio, 1, 0, 'L');
                    if ($conDespachos) {
                        $pdf->Cell($wDesp, $alto, (string)(int)($tipo['despachos'] ?? 0), 1, 0, 'C');
                    }
                    $pdf->Cell($wMonto, $alto, '$ ' . number_format((float)($tipo['monto'] ?? 0), 2) . ' ', 1, 1, 'R');
                } else {
                    $altoFila = $alto * $lineas;
                    $x = $pdf->GetX();
                    $y = $pdf->GetY();

                    $pdf->setLastH($alto);
                    $pdf->MultiCell($wConcepto, $alto, $textoConEspacio, 1, 'L', false, 0, $x, $y, false, 0, false, false, 0, 'T', false);
                    $pdf->SetXY($x + $wConcepto, $y);
                    if ($conDespachos) {
                        $pdf->Cell($wDesp, $altoFila, (string)(int)($tipo['despachos'] ?? 0), 1, 0, 'C', false, '', 0, false, 'T', 'M');
                    }
                    $pdf->Cell($wMonto, $altoFila, '$ ' . number_format((float)($tipo['monto'] ?? 0), 2) . ' ', 1, 1, 'R', false, '', 0, false, 'T', 'M');
                }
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

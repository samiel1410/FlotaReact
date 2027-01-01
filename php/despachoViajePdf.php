<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit();
}

ob_start();
require_once('library/tcpdf.php');
require_once("db.php");
require_once("pdf_utils.php");

date_default_timezone_set('America/Guayaquil');

try {
    $t0 = microtime(true);
    $id_despacho_param = intval($_GET['id_despacho'] ?? $_GET['id_despacho_viaje'] ?? 0);
    $id_viajes_param = intval($_GET['id_viajes'] ?? $_GET['id_viaje'] ?? 0);
    $usuario_param = trim($_GET['usuario'] ?? '');
    $id_sucursal_param = intval($_GET['id_sucursal'] ?? 0);
    // Id del usuario en sesión: identifica sin ambigüedad el despacho del turno
    // cuando el mismo viaje tiene despachos de varias oficinas/oficinistas.
    $id_usuario_param = intval($_GET['id_usuario'] ?? 0);

    if ($id_despacho_param <= 0 && $id_viajes_param <= 0) {
        throw new Exception("Parámetros de viaje o despacho no válidos");
    }

    // Conexión MySQLi
    $conn = conexion();
    if ($conn->connect_error) {
        throw new Exception("Error de conexión: " . $conn->connect_error);
    }
    mysqli_query($conn, "SET SESSION sql_mode = ''");

    // ─── CACHÉ NIVEL 1: EMPRESA ────────────────────────────────────────
    $vals_empresa = null;

    
        $query_empresa = "SELECT razon_social_empresa, nombre_comercial_empresa, ruc_empresa, direccion_empresa FROM empresa LIMIT 1";
        $result_empresa = $conn->query($query_empresa);
        $vals_empresa = $result_empresa ? $result_empresa->fetch_assoc() : [];
        if (!$vals_empresa) {
            $vals_empresa = [
                'razon_social_empresa' => 'SISTEMA FLOTA',
                'ruc_empresa' => '',
                'direccion_empresa' => ''
            ];
        }

        

    $razon_social = !empty($vals_empresa['razon_social_empresa']) ? $vals_empresa['razon_social_empresa'] : (!empty($vals_empresa['nombre_comercial_empresa']) ? $vals_empresa['nombre_comercial_empresa'] : 'SISTEMA FLOTA');
    $ruc_empresa = $vals_empresa['ruc_empresa'] ?? '';
    $direccion_empresa = $vals_empresa['direccion_empresa'] ?? '';

    // 1. Identificar el despacho y viaje correspondiente
    if ($id_despacho_param > 0) {
        $query_despacho = "SELECT 
            dv.id_despacho_viaje,
            dv.tarifa_despacho_viaje,
            dv.fecha_salida_despacho_viaje,
            dv.hora_salida_despacho_viaje,
            dv.fecha_creacion_despacho_viaje,
            dv.motivo_despacho_viaje,
            dv.id_fkusuario_aprueba,
            dv.id_fkviaje_despacho_viaje,
            u.id_usuario,
            u.nombre_usuario,
            u.apellido_usuario,
            u.username_usuario,
            u.id_fksucursal_usuario,
            s.nombre_sucursal,
            s.porcentaje_retencion,
            s.id_sucursal AS id_sucursal_despacho_resuelta,
            s.suc_codigo_sucursal AS codigo_sucursal_despacho,
            v.id_viajes,
            v.fecha_cierre as fecha_viaje,
            v.hora_origen_salida,
            v.dia_viajes,
            v.hora_salida_estimado,
            v.chofer_viajes,
            v.cedula_viajes,
            r.nombre_rutas,
            r.tiempos_paradas_rutas,
            r.id_fkdestino_rutas,
            (SELECT sr.nombre_sub_rutas FROM sub_rutas sr
              WHERE sr.id_fkruta_sub_rutas = v.id_fkruta_viajes
                AND sr.estado_sub_rutas = 1
              ORDER BY sr.orden_sub_rutas DESC LIMIT 1) AS destino_sub_ruta,
            b.disco_buses,
            b.placa_buses,
            CONCAT(IFNULL(chofer.per_nombres_persona, ''), ' ', IFNULL(chofer.per_apellidos_personal, '')) as nombre_completo_chofer,
            chofer.per_cedula_personal as cedula_chofer
          FROM despacho_viaje dv
          JOIN viajes v ON dv.id_fkviaje_despacho_viaje = v.id_viajes
          LEFT JOIN rutas r ON v.id_fkruta_viajes = r.id_rutas
          LEFT JOIN buses b ON v.id_fkbus_viajes = b.id_buses
          LEFT JOIN personal chofer ON chofer.id_personal = CASE 
              WHEN IFNULL(v.id_fkchofer_viajes, 0) > 0 THEN v.id_fkchofer_viajes 
              ELSE b.id_fkpersonal_buses 
          END
          LEFT JOIN usuario u ON dv.id_fkusuario_aprueba = u.id_usuario
          LEFT JOIN sucursal2 s ON (s.id_sucursal = u.id_fksucursal_usuario OR s.suc_codigo_sucursal = u.id_fksucursal_usuario)
          WHERE dv.id_despacho_viaje = ?
          LIMIT 1";

        $stmt = $conn->prepare($query_despacho);
        $stmt->bind_param("i", $id_despacho_param);
    } else {
        $query_despacho = "SELECT 
            dv.id_despacho_viaje,
            dv.tarifa_despacho_viaje,
            dv.fecha_salida_despacho_viaje,
            dv.hora_salida_despacho_viaje,
            dv.fecha_creacion_despacho_viaje,
            dv.motivo_despacho_viaje,
            dv.id_fkusuario_aprueba,
            dv.id_fkviaje_despacho_viaje,
            u.id_usuario,
            u.nombre_usuario,
            u.apellido_usuario,
            u.username_usuario,
            u.id_fksucursal_usuario,
            s.nombre_sucursal,
            s.porcentaje_retencion,
            s.id_sucursal AS id_sucursal_despacho_resuelta,
            s.suc_codigo_sucursal AS codigo_sucursal_despacho,
            v.id_viajes,
            v.fecha_cierre as fecha_viaje,
            v.hora_origen_salida,
            v.dia_viajes,
            v.hora_salida_estimado,
            v.chofer_viajes,
            v.cedula_viajes,
            r.nombre_rutas,
            r.tiempos_paradas_rutas,
            r.id_fkdestino_rutas,
            (SELECT sr.nombre_sub_rutas FROM sub_rutas sr
              WHERE sr.id_fkruta_sub_rutas = v.id_fkruta_viajes
                AND sr.estado_sub_rutas = 1
              ORDER BY sr.orden_sub_rutas DESC LIMIT 1) AS destino_sub_ruta,
            b.disco_buses,
            b.placa_buses,
            CONCAT(IFNULL(chofer.per_nombres_persona, ''), ' ', IFNULL(chofer.per_apellidos_personal, '')) as nombre_completo_chofer,
            chofer.per_cedula_personal as cedula_chofer
          FROM viajes v
          LEFT JOIN rutas r ON v.id_fkruta_viajes = r.id_rutas
          LEFT JOIN buses b ON v.id_fkbus_viajes = b.id_buses
          LEFT JOIN personal chofer ON chofer.id_personal = CASE 
              WHEN IFNULL(v.id_fkchofer_viajes, 0) > 0 THEN v.id_fkchofer_viajes 
              ELSE b.id_fkpersonal_buses 
          END
          LEFT JOIN despacho_viaje dv ON v.id_viajes = dv.id_fkviaje_despacho_viaje
          LEFT JOIN usuario u ON dv.id_fkusuario_aprueba = u.id_usuario
          LEFT JOIN sucursal2 s ON (s.id_sucursal = u.id_fksucursal_usuario OR s.suc_codigo_sucursal = u.id_fksucursal_usuario)
          WHERE v.id_viajes = ?
          ORDER BY dv.id_despacho_viaje DESC";

        $stmt = $conn->prepare($query_despacho);
        $stmt->bind_param("i", $id_viajes_param);
    }

    $stmt->execute();
    $res_despacho = $stmt->get_result();
    $despachosCandidatos = $res_despacho->fetch_all(MYSQLI_ASSOC);
    $stmt->close();

    if (count($despachosCandidatos) === 0) {
        throw new Exception("Viaje o Despacho no encontrado");
    }

    if ($id_despacho_param > 0) {
        $despacho = $despachosCandidatos[0];
    } else {
        // Reimpresión por viaje: elegir el despacho de MI oficina (o el mío).
        // Antes se tomaba el último despacho del viaje aunque fuera de otra
        // oficina; al reimprimir desde otra sucursal la hoja mostraba pasajeros
        // y valores que no coincidían con su lista de pasajeros.
        $refsSucursal = [];
        // Resuelve el valor recibido (id o código) a ambos para comparar contra
        // id_sucursal, suc_codigo_sucursal y la sucursal del usuario del despacho.
        $resolverSucursal = static function ($valor) use ($conn, &$refsSucursal) {
            $valor = trim((string)$valor);
            if ($valor === '') return;
            $refsSucursal[] = $valor;
            try {
                $valorInt = intval($valor);
                $stmtSuc = $conn->prepare("SELECT id_sucursal, suc_codigo_sucursal FROM sucursal2 WHERE id_sucursal = ? OR suc_codigo_sucursal = ? LIMIT 1");
                $stmtSuc->bind_param("is", $valorInt, $valor);
                $stmtSuc->execute();
                $rowSuc = $stmtSuc->get_result()->fetch_assoc();
                $stmtSuc->close();
                if ($rowSuc) {
                    $refsSucursal[] = (string)$rowSuc['id_sucursal'];
                    $refsSucursal[] = (string)$rowSuc['suc_codigo_sucursal'];
                }
            } catch (Throwable $eSuc) {
                // Sin resolución: se compara solo con el valor recibido.
            }
        };

        $normalizar = static function ($texto) {
            $texto = mb_strtolower(trim((string)$texto), 'UTF-8');
            return preg_replace('/\s+/u', ' ', $texto);
        };
        $usuarioNorm = $normalizar($usuario_param);

        if ($id_sucursal_param > 0) {
            $resolverSucursal($id_sucursal_param);
        } elseif ($usuarioNorm !== '') {
            // Sin id_sucursal, la oficina se deduce del usuario que reimprime:
            // el despacho puede haberlo hecho otro turno de la misma oficina.
            try {
                $resUsuarios = $conn->query("SELECT id_fksucursal_usuario, username_usuario, nombre_usuario, apellido_usuario FROM usuario");
                while ($resUsuarios && ($uRow = $resUsuarios->fetch_assoc())) {
                    $candidatosUsuario = [
                        $normalizar($uRow['username_usuario'] ?? ''),
                        $normalizar($uRow['nombre_usuario'] ?? ''),
                        $normalizar(trim(($uRow['nombre_usuario'] ?? '') . ' ' . ($uRow['apellido_usuario'] ?? ''))),
                    ];
                    if (in_array($usuarioNorm, $candidatosUsuario, true)) {
                        $resolverSucursal($uRow['id_fksucursal_usuario']);
                        break;
                    }
                }
            } catch (Throwable $eUsu) {
                // Sin resolución: se elige el despacho más reciente del viaje.
            }
        }
        $refsSucursal = array_values(array_unique(array_filter($refsSucursal, static fn($v) => $v !== '')));

        $coincideUsuario = static function ($d) use ($usuarioNorm, $normalizar) {
            if ($usuarioNorm === '') return false;
            $candidatos = [
                $normalizar($d['username_usuario'] ?? ''),
                $normalizar($d['nombre_usuario'] ?? ''),
                $normalizar(trim(($d['nombre_usuario'] ?? '') . ' ' . ($d['apellido_usuario'] ?? ''))),
            ];
            return in_array($usuarioNorm, $candidatos, true);
        };
        $coincideSucursal = static function ($d) use ($refsSucursal) {
            if (count($refsSucursal) === 0) return false;
            $valores = [
                (string)($d['id_sucursal_despacho_resuelta'] ?? ''),
                (string)($d['codigo_sucursal_despacho'] ?? ''),
                (string)($d['id_fksucursal_usuario'] ?? ''),
            ];
            foreach ($valores as $v) {
                if ($v !== '' && in_array($v, $refsSucursal, true)) return true;
            }
            return false;
        };

        $coincideIdUsuario = static function ($d) use ($id_usuario_param) {
            return $id_usuario_param > 0 && intval($d['id_fkusuario_aprueba'] ?? 0) === $id_usuario_param;
        };

        $despacho = null;
        $criterios = [
            // 1) El despacho del usuario en sesión (id explícito).
            static fn($d) => $coincideIdUsuario($d),
            // 2) El despacho del usuario en sesión dentro de la oficina pedida.
            static fn($d) => $coincideUsuario($d) && $coincideSucursal($d),
            // 3) El despacho del usuario en sesión, aunque la oficina no se resuelva.
            static fn($d) => $coincideUsuario($d),
            // 4) El último despacho de la oficina pedida.
            static fn($d) => $coincideSucursal($d),
            // 5) El más reciente del viaje.
            static fn($d) => true,
        ];
        foreach ($criterios as $criterio) {
            foreach ($despachosCandidatos as $candidato) {
                if ($criterio($candidato)) {
                    $despacho = $candidato;
                    break 2;
                }
            }
        }
        if (!$despacho) {
            $despacho = $despachosCandidatos[0];
        }
    }

    $id_despacho_viaje = intval($despacho['id_viajes']);
    $id_despacho_num = !empty($despacho['id_despacho_viaje']) ? intval($despacho['id_despacho_viaje']) : $id_despacho_viaje;
    $id_usuario_aprueba = intval($despacho['id_fkusuario_aprueba'] ?? 0);
    // La sucursal puede venir como id interno o como código: se resuelve a ambos
    // para que el filtro de boletos coincida con el de la lista de pasajeros.
    $id_sucursal_despacho = intval($despacho['id_sucursal_despacho_resuelta'] ?? 0)
        ?: intval($despacho['id_fksucursal_usuario'] ?? $id_sucursal_param);
    $codigo_sucursal_despacho = trim((string)($despacho['codigo_sucursal_despacho'] ?? ''));

    // ─── DESTINO DEL VIAJE ───────────────────────────────────────────────────
    // El destino es el cantón final configurado en la ruta. Se resuelve contra
    // los catálogos de cantones (el vigente vive en el AuthService) y, si no
    // existe, contra el nombre de la ruta. No se usa la primera sub_ruta porque
    // es la parada más cercana al origen: en la ruta Tena - Quito imprimía
    // "COSANGA" en lugar de "QUITO".
    $extraerDestino = static function ($texto) {
        $texto = trim((string)$texto);
        if ($texto === '') {
            return '';
        }
        $partes = preg_split('/\s*[-\x{2013}\x{2014}]\s*/u', $texto);
        $ultimo = trim((string)end($partes));
        return $ultimo !== '' ? $ultimo : $texto;
    };

    $destino_viaje = '';
    $id_destino_ruta = intval($despacho['id_fkdestino_rutas'] ?? 0);
    if ($id_destino_ruta > 0) {
        // La tabla `canton` de esta base quedó vacía al migrar los catálogos al
        // AuthService; se prueba aquí por compatibilidad y luego en las bases
        // de autenticación configuradas (o la estándar del AuthService).
        $tablasCantones = ['canton'];
        $basesAuth = [
            getenv('AUTH_PROD_DB_NAME'),
            getenv('AUTH_REMOTE_DB_NAME'),
            getenv('AUTH_DB_NAME'),
            'admin_authuser',
        ];
        foreach (array_unique(array_filter($basesAuth)) as $baseAuth) {
            $baseAuth = preg_match('/^[A-Za-z0-9_]+$/', $baseAuth) ? $baseAuth : null;
            if ($baseAuth) {
                $tablasCantones[] = $baseAuth . '.cantones';
            }
        }
        $tablasCantones[] = 'cantones';

        foreach (array_unique($tablasCantones) as $tablaCantones) {
            try {
                $stmt_destino = @$conn->prepare("SELECT nombre_canton FROM {$tablaCantones} WHERE id_canton = ? LIMIT 1");
                if (!$stmt_destino) {
                    continue;
                }
                $stmt_destino->bind_param("i", $id_destino_ruta);
                $stmt_destino->execute();
                $row_destino = $stmt_destino->get_result()->fetch_assoc();
                $stmt_destino->close();
                if (!empty($row_destino['nombre_canton'])) {
                    $destino_viaje = trim((string)$row_destino['nombre_canton']);
                    break;
                }
            } catch (Throwable $e) {
                continue;
            }
        }
    }
    if ($destino_viaje === '') {
        $destino_viaje = $extraerDestino($despacho['nombre_rutas'] ?? '');
    }
    if ($destino_viaje === '') {
        $destino_viaje = $extraerDestino($despacho['destino_sub_ruta'] ?? '');
    }
    if ($destino_viaje === '') {
        $destino_viaje = 'N/A';
    }

    // ─── HORA DE LA PARADA EN LA OFICINA ─────────────────────────────────────
    // La hora que se imprime es la de la parada de la oficina que despacha, no
    // la de salida del origen: un despacho de Naranjito (origen + 50 min) debe
    // mostrar la hora en que el bus pasa por Naranjito.
    // La configuración de tiempos de la ruta manda sobre el itinerario guardado:
    // el itinerario es una foto que queda vieja cuando se corrigen los tiempos
    // (el Terminal Sur de Ambato-Tena seguía imprimiendo las 09:30 aunque la
    // ruta ya decía 10:00).
    $hora_parada_oficina = '';
    $dias_offset_parada = 0;
    // ¿La oficina tiene una hora propia distinta a la salida del origen? Solo
    // entonces la hoja marca "PARADA": una oficina de la misma ciudad que sale
    // a la misma hora que el origen no debe imprimir una parada ficticia.
    $tieneHoraPropia = false;
    $hora_base_parada = (string)($despacho['hora_origen_salida'] ?? '');
    $min_origen_it = 0;
    if ($hora_base_parada !== '') {
        $partes_origen = array_pad(array_map('intval', explode(':', $hora_base_parada)), 3, 0);
        $min_origen_it = ($partes_origen[0] * 60) + $partes_origen[1];
    }

    if ($id_sucursal_despacho > 0 && !empty($despacho['tiempos_paradas_rutas'])) {
        $paradas_ruta = json_decode((string)$despacho['tiempos_paradas_rutas'], true);
        $minutos_parada = null;
        if (is_array($paradas_ruta)) {
            foreach ($paradas_ruta as $parada) {
                if (intval($parada['id_sucursal'] ?? 0) === $id_sucursal_despacho) {
                    $minutos_parada = intval($parada['minutos_desde_origen'] ?? 0);
                    break;
                }
            }
        }
        if ($minutos_parada !== null && $hora_base_parada !== '') {
            $partes_hora = array_pad(array_map('intval', explode(':', $hora_base_parada)), 3, 0);
            $minutos_totales = ($partes_hora[0] * 60) + $partes_hora[1] + $minutos_parada;
            if ($minutos_totales >= 1440) {
                $dias_offset_parada = 1;
            }
            $hora_parada_oficina = sprintf(
                '%02d:%02d:%02d',
                intdiv($minutos_totales, 60) % 24,
                $minutos_totales % 60,
                $partes_hora[2]
            );
            $tieneHoraPropia = $minutos_parada > 0;
        }
    }

    if ($hora_parada_oficina === '' && $id_sucursal_despacho > 0) {
        try {
            $stmt_parada = $conn->prepare(
                "SELECT vi.hora_salida
                   FROM viajes_itinerario vi
                  WHERE vi.id_fkviaje = ?
                    AND vi.id_fksucursal = ?
                  ORDER BY vi.orden ASC
                  LIMIT 1"
            );
            $stmt_parada->bind_param("ii", $id_despacho_viaje, $id_sucursal_despacho);
            $stmt_parada->execute();
            $row_parada = $stmt_parada->get_result()->fetch_assoc();
            $stmt_parada->close();
            if (!empty($row_parada['hora_salida']) && $row_parada['hora_salida'] !== '00:00:00') {
                $hora_parada_oficina = (string)$row_parada['hora_salida'];
                // Viajes que cruzan medianoche: la parada cae al día siguiente.
                $min_parada_it = (int)substr($hora_parada_oficina, 0, 2) * 60 + (int)substr($hora_parada_oficina, 3, 2);
                if ($min_parada_it < $min_origen_it) {
                    $dias_offset_parada = 1;
                }
                $tieneHoraPropia = substr($hora_parada_oficina, 0, 5) !== substr($hora_base_parada, 0, 5);
            }
        } catch (Throwable $eParada) {
            $hora_parada_oficina = '';
        }
    }

    if ($hora_parada_oficina === '') {
        // Se ignora "00:00:00" (valor por defecto de viajes sin hora cargada)
        // para no imprimir una salida a medianoche cuando sí hay hora de origen.
        $hora_fallback = [
            $despacho['hora_origen_salida'] ?? '',
            $despacho['hora_salida_estimado'] ?? '',
            $despacho['hora_salida_despacho_viaje'] ?? '',
        ];
        foreach ($hora_fallback as $hora_candidata) {
            $hora_candidata = trim((string)$hora_candidata);
            if ($hora_candidata !== '' && $hora_candidata !== '00:00:00') {
                $hora_parada_oficina = $hora_candidata;
                break;
            }
        }
    }

    // ─── CORTE TEMPORAL DEL DESPACHO ─────────────────────────────────────────
    // La hoja de despacho debe reflejar EXACTAMENTE lo que existía cuando se
    // despachó. Si después alguien vende más boletos para el viaje, una
    // reimpresión no debe mostrar más pasajeros ni otro "RECIBE": eso permitía
    // que el oficinista aparentara haber entregado más dinero al socio.
    $sello_despacho = '';
    if (!empty($despacho['fecha_creacion_despacho_viaje'])) {
        $ts_sello = strtotime($despacho['fecha_creacion_despacho_viaje']);
        if ($ts_sello !== false) {
            $sello_despacho = date('Y-m-d H:i:s', $ts_sello);
        }
    }
    if ($sello_despacho === '') {
        $fecha_sello = $despacho['fecha_salida_despacho_viaje'] ?? '';
        $hora_sello = $despacho['hora_salida_despacho_viaje'] ?? '';
        if (!empty($fecha_sello)) {
            $sello_despacho = date('Y-m-d', strtotime($fecha_sello)) . ' ' . (!empty($hora_sello) ? $hora_sello : '23:59:59');
        }
    }
    if ($sello_despacho === '') {
        // Sin sello conocido: no se limita (compatibilidad con datos antiguos)
        $sello_despacho = '9999-12-31 23:59:59';
    }

    // ─── CORTE DEL TURNO ANTERIOR ────────────────────────────────────────────
    // El despacho es por turno: si la oficina ya despachó este viaje antes, esta
    // hoja solo debe incluir la venta posterior a ese corte. Sin el límite
    // inferior, la segunda hoja reimprime los pasajeros/dinero ya entregados y
    // el "RECIBE" se duplica.
    $sello_anterior = '';
    $id_despacho_anterior = 0;
    if ($id_despacho_num > 0) {
        try {
            $query_prev = "SELECT dv_p.id_despacho_viaje,
                                  dv_p.fecha_creacion_despacho_viaje AS sello_anterior
                             FROM despacho_viaje dv_p
                             JOIN usuario u_p ON u_p.id_usuario = dv_p.id_fkusuario_aprueba
                             LEFT JOIN sucursal2 s_p ON (s_p.id_sucursal = u_p.id_fksucursal_usuario OR s_p.suc_codigo_sucursal = u_p.id_fksucursal_usuario)
                            WHERE dv_p.id_fkviaje_despacho_viaje = ?
                              AND dv_p.id_despacho_viaje <> ?
                              AND dv_p.fecha_creacion_despacho_viaje < ?
                              AND (
                                   (? = 0 AND ? = '')
                                   OR s_p.id_sucursal = ?
                                   OR s_p.suc_codigo_sucursal = ?
                              )
                            ORDER BY dv_p.fecha_creacion_despacho_viaje DESC, dv_p.id_despacho_viaje DESC
                            LIMIT 1";
            $stmt_prev = $conn->prepare($query_prev);
            $stmt_prev->bind_param(
                "iisisis",
                $id_despacho_viaje,
                $id_despacho_num,
                $sello_despacho,
                $id_sucursal_despacho, $codigo_sucursal_despacho,
                $id_sucursal_despacho, $codigo_sucursal_despacho
            );
            $stmt_prev->execute();
            $row_prev = $stmt_prev->get_result()->fetch_assoc();
            $stmt_prev->close();
            $sello_anterior = !empty($row_prev['sello_anterior']) ? (string)$row_prev['sello_anterior'] : '';
            $id_despacho_anterior = intval($row_prev['id_despacho_viaje'] ?? 0);
        } catch (Throwable $ePrev) {
            $sello_anterior = '';
            $id_despacho_anterior = 0;
        }
    }

    $nombre_chofer = trim($despacho['nombre_completo_chofer'] ?? '');
    if (empty($nombre_chofer) && !empty($despacho['chofer_viajes'])) {
        $nombre_chofer = trim($despacho['chofer_viajes']);
    }
    if (empty($nombre_chofer)) {
        $nombre_chofer = 'N/A';
    }

    // 2. Consulta de boletos correspondientes a ESTE despacho.
    // La sucursal del boleto se resuelve igual que en la lista de pasajeros
    // (y que en el motor de retenciones): id_sucursal_venta -> id_fksucursal_boleto
    // -> sucursal del usuario que vendio, cruzando por id o por codigo.
    // Antes se comparaba solo id_fksucursal_boleto/id_sucursal_venta contra el id
    // del usuario, lo que dejaba fuera boletos de la misma oficina y descuadraba
    // el total contra la lista de pasajeros.
    // La venta se toma de la CABECERA del boleto (boletos.total_boleto), igual
    // que el sistema y la lista de pasajeros: sumar boleto_detalle daba centavos
    // de más por redondeo (ej. boleto de 4 asientos: 39.38 cabecera vs 39.39
    // detalle) y la hoja no cuadraba con el resto de reportes.
    // Los pasajeros se siguen contando por línea de detalle.
    $query_totales = "SELECT 
        IFNULL(SUM(t.total_boleto), 0) AS total_boletos,
        IFNULL(SUM(t.lineas), 0) AS cantidad_boletos
      FROM (
        SELECT b.id_boleto, b.total_boleto, COUNT(bd.id_boleto_detalle) AS lineas
          FROM boletos b
          JOIN boleto_detalle bd ON b.id_boleto = bd.id_fkboleto_boleto_detalle
          LEFT JOIN usuario u ON b.id_fkusuario_boleto = u.id_usuario
         WHERE b.id_fkviaje_boleto = ?
           AND (b.estado_boleto IS NULL OR b.estado_boleto != 3)
           AND (b.fecha_creacion_boleto IS NULL OR b.fecha_creacion_boleto <= ?)
           AND (? = '' OR (b.fecha_creacion_boleto IS NOT NULL AND b.fecha_creacion_boleto > ?))
           AND (
               (? = 0 AND ? = '')
               OR EXISTS (
                   SELECT 1 FROM sucursal2 s_bol
                   WHERE (
                           s_bol.id_sucursal = COALESCE(NULLIF(b.id_sucursal_venta, 0), NULLIF(b.id_fksucursal_boleto, 0), NULLIF(u.id_fksucursal_usuario, 0))
                           OR s_bol.suc_codigo_sucursal = COALESCE(NULLIF(b.id_sucursal_venta, 0), NULLIF(b.id_fksucursal_boleto, 0), NULLIF(u.id_fksucursal_usuario, 0))
                         )
                     AND (s_bol.id_sucursal = ? OR s_bol.suc_codigo_sucursal = ?)
               )
           )
         GROUP BY b.id_boleto, b.total_boleto
      ) t";

    $stmt_tot = $conn->prepare($query_totales);
    $stmt_tot->bind_param("isssisss",
        $id_despacho_viaje,
        $sello_despacho,
        $sello_anterior, $sello_anterior,
        $id_sucursal_despacho, $codigo_sucursal_despacho,
        $id_sucursal_despacho, $codigo_sucursal_despacho
    );
    $stmt_tot->execute();
    $res_tot = $stmt_tot->get_result();
    $totales_boletos = $res_tot->fetch_assoc();
    $stmt_tot->close();

    $total_boletos = floatval($totales_boletos['total_boletos'] ?? 0);

    // Venta ACUMULADA de la oficina en el viaje (todos sus turnos/despachos).
    // La hoja de cada turno liquida solo lo nuevo, pero la lista de pasajeros
    // muestra el total de la oficina; sin este dato las dos impresiones no
    // cuadran (ej. viaje 551: despacho #166 $5.63 vs lista Naranjito $59.99).
    $cantidad_acumulada = 0;
    $total_acumulado = 0.0;
    $cantidad_entregada_antes = 0;
    $total_entregado_antes = 0.0;
    if ($id_despacho_anterior > 0) {
        $query_acumulado = "SELECT
            COUNT(bd.id_boleto_detalle) AS cantidad,
            IFNULL(SUM(bd.total_boleto_detalle), 0) AS total,
            IFNULL(SUM(CASE WHEN b.fecha_creacion_boleto IS NOT NULL AND b.fecha_creacion_boleto <= ? THEN 1 ELSE 0 END), 0) AS cantidad_antes,
            IFNULL(SUM(CASE WHEN b.fecha_creacion_boleto IS NOT NULL AND b.fecha_creacion_boleto <= ? THEN bd.total_boleto_detalle ELSE 0 END), 0) AS total_antes
          FROM boletos b
          JOIN boleto_detalle bd ON b.id_boleto = bd.id_fkboleto_boleto_detalle
          LEFT JOIN usuario u ON b.id_fkusuario_boleto = u.id_usuario
         WHERE b.id_fkviaje_boleto = ?
           AND (b.estado_boleto IS NULL OR b.estado_boleto != 3)
           AND (b.fecha_creacion_boleto IS NULL OR b.fecha_creacion_boleto <= ?)
           AND (
               (? = 0 AND ? = '')
               OR EXISTS (
                   SELECT 1 FROM sucursal2 s_bol
                   WHERE (
                           s_bol.id_sucursal = COALESCE(NULLIF(b.id_sucursal_venta, 0), NULLIF(b.id_fksucursal_boleto, 0), NULLIF(u.id_fksucursal_usuario, 0))
                           OR s_bol.suc_codigo_sucursal = COALESCE(NULLIF(b.id_sucursal_venta, 0), NULLIF(b.id_fksucursal_boleto, 0), NULLIF(u.id_fksucursal_usuario, 0))
                         )
                     AND (s_bol.id_sucursal = ? OR s_bol.suc_codigo_sucursal = ?)
               )
           )";

        $stmt_acum = $conn->prepare($query_acumulado);
        $stmt_acum->bind_param("ssisisis",
            $sello_anterior, $sello_anterior,
            $id_despacho_viaje,
            $sello_despacho,
            $id_sucursal_despacho, $codigo_sucursal_despacho,
            $id_sucursal_despacho, $codigo_sucursal_despacho
        );
        $stmt_acum->execute();
        $row_acum = $stmt_acum->get_result()->fetch_assoc();
        $stmt_acum->close();

        $cantidad_acumulada = intval($row_acum['cantidad'] ?? 0);
        $total_acumulado = floatval($row_acum['total'] ?? 0);
        $cantidad_entregada_antes = intval($row_acum['cantidad_antes'] ?? 0);
        $total_entregado_antes = floatval($row_acum['total_antes'] ?? 0);
    }

    // 3. Consulta de cobros/retenciones
    $totalRetenciones = 0;
    $cobros = [];
    $ajustesDespacho = [];

    $id_desp_val = !empty($despacho['id_despacho_viaje']) ? intval($despacho['id_despacho_viaje']) : 0;
    $id_viaje_val = intval($despacho['id_viajes'] ?? $id_despacho_viaje);

    if ($id_desp_val > 0) {
        $query_log = "SELECT 
            drl.monto_aplicado as monto_cobros,
            CASE WHEN drl.tipo = 'remanente' THEN 'Saldo a favor (Retener todo)' ELSE COALESCE(d.concepto, td.nombre, drl.tipo, 'RETENCIÓN DESPACHO') END as tipo_cobro
          FROM despacho_retencion_log drl
          LEFT JOIN deudas d ON drl.id_deuda = d.id_deuda
          LEFT JOIN tipo_deudas td ON COALESCE(drl.id_tipo_deuda, d.id_tipo_deuda) = td.id_tipo_deuda
          WHERE drl.id_despacho_viaje = ?";

        $stmt_log = $conn->prepare($query_log);
        $stmt_log->bind_param("i", $id_desp_val);
        $stmt_log->execute();
        $cobros_log = $stmt_log->get_result()->fetch_all(MYSQLI_ASSOC);
        $stmt_log->close();

        $query_cobros = "SELECT 
            dvr.total_cobrado_despacho_viaje_retenciones as monto_cobros,
            tc.nombre_tipo_cobros as tipo_cobro
          FROM despacho_viaje_reteciones dvr
          JOIN cobros c ON dvr.id_fkcobro_despacho_viaje_reteciones = c.id_cobros
          JOIN tipo_cobros tc ON c.tipo_cobro = tc.id_tipo_cobros
          WHERE dvr.id_fkdespacho_viaje = ?";

        $stmt_cobros = $conn->prepare($query_cobros);
        $stmt_cobros->bind_param("i", $id_desp_val);
        $stmt_cobros->execute();
        $cobros_bus = $stmt_cobros->get_result()->fetch_all(MYSQLI_ASSOC);
        $stmt_cobros->close();

        $cobros = array_merge($cobros_log, $cobros_bus);

        // Ajustes autorizados del despacho: devolución de retención y egresos.
        // La tabla puede no existir en inquilinos sin la migración: se omite.
        $ajustesDespacho = [];
        try {
            $stmt_ajustes = $conn->prepare(
                "SELECT tipo, monto, motivo, nombre_usuario_autoriza
                   FROM despacho_viaje_ajuste
                  WHERE id_despacho_viaje = ?
                  ORDER BY id_despacho_viaje_ajuste ASC"
            );
            if ($stmt_ajustes) {
                $stmt_ajustes->bind_param("i", $id_desp_val);
                $stmt_ajustes->execute();
                $ajustesDespacho = $stmt_ajustes->get_result()->fetch_all(MYSQLI_ASSOC);
                $stmt_ajustes->close();
            }
        } catch (Throwable $eAjustes) {
            $ajustesDespacho = [];
        }
    }

    $tarifaDespacho = floatval($despacho['tarifa_despacho_viaje'] ?? 0);
    $porcentajeRetencion = floatval($despacho['porcentaje_retencion'] ?? 0);
    $nombreSucursal = $despacho['nombre_sucursal'] ?? 'Oficina';

    $totalCobrosDespacho = 0;
    foreach ($cobros as $cobro) {
        $totalCobrosDespacho += floatval($cobro['monto_cobros']);
    }

    if (count($cobros) > 0) {
        $totalRetenciones = $totalCobrosDespacho;
    } else {
        $totalRetenciones = $tarifaDespacho;
    }

    $totalDevolucion = 0;
    $totalEgresos = 0;
    foreach ($ajustesDespacho as $ajuste) {
        $tipoAjuste = strtoupper((string)($ajuste['tipo'] ?? ''));
        if ($tipoAjuste === 'DEVOLUCION') {
            $totalDevolucion += floatval($ajuste['monto'] ?? 0);
        } elseif ($tipoAjuste === 'EGRESO') {
            $totalEgresos += floatval($ajuste['monto'] ?? 0);
        }
    }

    // Neto que recibe el conductor: venta - retención + devoluciones - egresos.
    $total_entrega = max(0, $total_boletos - $totalRetenciones + $totalDevolucion - $totalEgresos);

    $raw_fecha = !empty($despacho['fecha_viaje']) ? $despacho['fecha_viaje'] : (!empty($despacho['dia_viajes']) ? $despacho['dia_viajes'] : $despacho['fecha_salida_despacho_viaje']);
    $fecha_salida = $raw_fecha ? date('d/m/Y', strtotime($raw_fecha . ' +' . intval($dias_offset_parada) . ' days')) : date('d/m/Y');

    $hora_salida = $hora_parada_oficina !== '' ? $hora_parada_oficina : (
        !empty($despacho['hora_origen_salida'])
            ? $despacho['hora_origen_salida']
            : (!empty($despacho['hora_salida_estimado'])
                ? $despacho['hora_salida_estimado']
                : (!empty($despacho['hora_salida_despacho_viaje']) ? $despacho['hora_salida_despacho_viaje'] : ''))
    );

    // Fecha y hora REALES del despacho. Se graban una sola vez al crear el
    // despacho (despacho_viaje.fecha_creacion_despacho_viaje) y no se modifican
    // al reprogramar el viaje, así que sirven como sello inmutable para saber a
    // qué hora se despachó realmente la unidad.
    $fecha_despacho_real = '';
    if (!empty($despacho['fecha_creacion_despacho_viaje'])) {
        $ts_despacho = strtotime($despacho['fecha_creacion_despacho_viaje']);
        if ($ts_despacho !== false) {
            $fecha_despacho_real = date('d/m/Y H:i:s', $ts_despacho);
        }
    }
    if ($fecha_despacho_real === '') {
        $fecha_sello = $despacho['fecha_salida_despacho_viaje'] ?? '';
        $hora_sello = $despacho['hora_salida_despacho_viaje'] ?? '';
        if (!empty($fecha_sello)) {
            $fecha_despacho_real = date('d/m/Y', strtotime($fecha_sello)) . (!empty($hora_sello) ? ' ' . $hora_sello : '');
        }
    }

    $nombre_oficinista = trim(($despacho['nombre_usuario'] ?? '') . ' ' . ($despacho['apellido_usuario'] ?? ''));
    if (empty($nombre_oficinista)) {
        $nombre_oficinista = !empty($despacho['username_usuario']) ? $despacho['username_usuario'] : ($usuario_param ?: 'DESPACHO AUTOMÁTICO');
    }

    // 4. Ventas por punto (mismo criterio de sucursal que el total)
    $query_origen = "SELECT 
        IFNULL(NULLIF(TRIM(b.nombre_origen), ''),
          IFNULL((SELECT s.nombre_sucursal FROM sucursal2 s
                  WHERE s.id_sucursal = COALESCE(NULLIF(b.id_sucursal_venta, 0), NULLIF(b.id_fksucursal_boleto, 0), NULLIF(u.id_fksucursal_usuario, 0))
                     OR s.suc_codigo_sucursal = COALESCE(NULLIF(b.id_sucursal_venta, 0), NULLIF(b.id_fksucursal_boleto, 0), NULLIF(u.id_fksucursal_usuario, 0))
                  LIMIT 1), 'ORIGEN PRINCIPAL')) as origen, 
        COUNT(bd.id_boleto_detalle) as cantidad, 
        SUM(bd.total_boleto_detalle) as total
      FROM boletos b
      JOIN boleto_detalle bd ON b.id_boleto = bd.id_fkboleto_boleto_detalle
      LEFT JOIN usuario u ON b.id_fkusuario_boleto = u.id_usuario
      WHERE b.id_fkviaje_boleto = ? 
        AND (b.estado_boleto IS NULL OR b.estado_boleto != 3)
        AND (
            (? = 0 AND ? = '')
            OR EXISTS (
                SELECT 1 FROM sucursal2 s_bol
                WHERE (
                        s_bol.id_sucursal = COALESCE(NULLIF(b.id_sucursal_venta, 0), NULLIF(b.id_fksucursal_boleto, 0), NULLIF(u.id_fksucursal_usuario, 0))
                        OR s_bol.suc_codigo_sucursal = COALESCE(NULLIF(b.id_sucursal_venta, 0), NULLIF(b.id_fksucursal_boleto, 0), NULLIF(u.id_fksucursal_usuario, 0))
                      )
                  AND (s_bol.id_sucursal = ? OR s_bol.suc_codigo_sucursal = ?)
            )
        )
        AND (b.fecha_creacion_boleto IS NULL OR b.fecha_creacion_boleto <= ?)
        AND (? = '' OR (b.fecha_creacion_boleto IS NOT NULL AND b.fecha_creacion_boleto > ?))
      GROUP BY origen
      ORDER BY origen ASC";

    $stmt_origen = $conn->prepare($query_origen);
    $stmt_origen->bind_param("iisissss", 
        $id_despacho_viaje, 
        $id_sucursal_despacho, $codigo_sucursal_despacho,
        $id_sucursal_despacho, $codigo_sucursal_despacho,
        $sello_despacho,
        $sello_anterior, $sello_anterior
    );
    $stmt_origen->execute();
    $result_origen = $stmt_origen->get_result();
    $ventasPuntos = [];
    while ($row_origen = $result_origen->fetch_assoc()) {
        $ventasPuntos[] = $row_origen;
    }
    $stmt_origen->close();

    // 4.b Ventas por oficinista (vendedor de cada boleto)
    // El despacho es de la oficina, pero los boletos de este turno pueden ser
    // de varios oficinistas de la misma sucursal. Se imprime el subtotal de
    // cada uno antes del total general para que sepan cuánto debe entregar
    // cada persona, igual que el subtotal por vendedor de la lista de pasajeros.
    // Se agrupa por boleto y se suma su CABECERA (boletos.total_boleto) con el
    // mismo filtro del total, para que la suma de subtotales coincida
    // exactamente con (+) VENTA BOLETOS.
    $query_oficinista = "SELECT
        t.id_usuario,
        t.oficinista,
        IFNULL(SUM(t.total_boleto), 0) AS subtotal,
        IFNULL(SUM(t.lineas), 0) AS cantidad
      FROM (
        SELECT b.id_boleto,
               b.total_boleto,
               COALESCE(b.id_fkusuario_boleto, 0) AS id_usuario,
               COALESCE(
                   NULLIF(TRIM(CONCAT_WS(' ', NULLIF(TRIM(u.nombre_usuario), ''), NULLIF(TRIM(u.apellido_usuario), ''))), ''),
                   NULLIF(TRIM(u.username_usuario), ''),
                   'SIN USUARIO'
               ) AS oficinista,
               COUNT(bd.id_boleto_detalle) AS lineas
          FROM boletos b
          JOIN boleto_detalle bd ON b.id_boleto = bd.id_fkboleto_boleto_detalle
          LEFT JOIN usuario u ON b.id_fkusuario_boleto = u.id_usuario
         WHERE b.id_fkviaje_boleto = ?
           AND (b.estado_boleto IS NULL OR b.estado_boleto != 3)
           AND (b.fecha_creacion_boleto IS NULL OR b.fecha_creacion_boleto <= ?)
           AND (? = '' OR (b.fecha_creacion_boleto IS NOT NULL AND b.fecha_creacion_boleto > ?))
           AND (
               (? = 0 AND ? = '')
               OR EXISTS (
                   SELECT 1 FROM sucursal2 s_bol
                   WHERE (
                           s_bol.id_sucursal = COALESCE(NULLIF(b.id_sucursal_venta, 0), NULLIF(b.id_fksucursal_boleto, 0), NULLIF(u.id_fksucursal_usuario, 0))
                           OR s_bol.suc_codigo_sucursal = COALESCE(NULLIF(b.id_sucursal_venta, 0), NULLIF(b.id_fksucursal_boleto, 0), NULLIF(u.id_fksucursal_usuario, 0))
                         )
                     AND (s_bol.id_sucursal = ? OR s_bol.suc_codigo_sucursal = ?)
               )
           )
         GROUP BY b.id_boleto, b.total_boleto, b.id_fkusuario_boleto, oficinista
      ) t
      GROUP BY t.id_usuario, t.oficinista
      ORDER BY t.oficinista ASC, t.id_usuario ASC";

    $stmt_oficinista = $conn->prepare($query_oficinista);
    $stmt_oficinista->bind_param("isssisss",
        $id_despacho_viaje,
        $sello_despacho,
        $sello_anterior, $sello_anterior,
        $id_sucursal_despacho, $codigo_sucursal_despacho,
        $id_sucursal_despacho, $codigo_sucursal_despacho
    );
    $stmt_oficinista->execute();
    $result_oficinista = $stmt_oficinista->get_result();
    $ventasOficinistas = [];
    while ($row_oficinista = $result_oficinista->fetch_assoc()) {
        $cantidadOficinista = intval($row_oficinista['cantidad'] ?? 0);
        $subtotalOficinista = floatval($row_oficinista['subtotal'] ?? 0);
        if ($cantidadOficinista <= 0 && abs($subtotalOficinista) < 0.005) {
            continue;
        }
        $ventasOficinistas[] = [
            'id_usuario' => intval($row_oficinista['id_usuario'] ?? 0),
            'oficinista' => trim((string)($row_oficinista['oficinista'] ?? '')) ?: 'SIN USUARIO',
            'cantidad' => $cantidadOficinista,
            'subtotal' => $subtotalOficinista,
        ];
    }
    $stmt_oficinista->close();
    $conn->close();

    // ─── CONFIGURACIÓN TCPDF NATIVA (80mm) ──────────────────────────────────
    $anchoPapel = 80;
    $margen = 4;
    $anchoUtil = $anchoPapel - ($margen * 2); // 72mm

    $numFilasTotal = count($ventasPuntos) + count($ventasOficinistas) + count($cobros) + count($ajustesDespacho);
    $altoEstimado = max(220, 160 + ($numFilasTotal * 5.5));

    $pdf = new TCPDF('P', 'mm', array($anchoPapel, $altoEstimado), true, 'UTF-8', false);
    $pdf->setFontSubsetting(false);
    $pdf->SetCreator('SistemaFlota');
    $pdf->SetAuthor('Sistema Flota');
    $pdf->SetTitle('Despacho #' . $id_despacho_num);
    $pdf->setPrintHeader(false);
    $pdf->setPrintFooter(false);
    $pdf->SetMargins($margen, 4, $margen);
    $pdf->SetAutoPageBreak(true, 4);
    $pdf->AddPage();

    // ─── 1. CABECERA EMPRESA ─────────────────────────────────────────────────
    // MultiCell: la razón social se parte en dos líneas en vez de recortarse
    // fuera del papel de 80 mm.
    $pdf->SetFont('helvetica', 'B', 9.8);
    $pdf->MultiCell($anchoUtil, 4.2, strtoupper($razon_social), 0, 'C', false, 1);

    if (!empty($ruc_empresa)) {
        $pdf->SetFont('helvetica', 'B', 7.6);
        $pdf->Cell($anchoUtil, 3.6, 'RUC: ' . $ruc_empresa, 0, 1, 'C');
    }

    // Oficina que despacha (en lugar de la dirección de la empresa)
    $nombreOficinaDespacho = trim($despacho['nombre_sucursal'] ?? '');
    if (!empty($nombreOficinaDespacho)) {
        $pdf->SetFont('helvetica', 'B', 8.6);
        $pdf->MultiCell($anchoUtil, 4, strtoupper($nombreOficinaDespacho), 0, 'C', false, 1);
    }

    $pdf->SetFont('helvetica', 'B', 10);
    $pdf->Cell($anchoUtil, 5, 'DESPACHO N° ' . $id_despacho_num, 0, 1, 'C');

    $pdf->SetLineWidth(0.3);
    $pdf->Line($margen, $pdf->GetY() + 0.5, $margen + $anchoUtil, $pdf->GetY() + 0.5);
    $pdf->Ln(1.5);

    // ─── 2. DATOS DEL VIAJE ──────────────────────────────────────────────────
    $wKey = 21;
    $wVal = $anchoUtil - $wKey;
    $hRow = 3.9;

    // Cuando el bus sale de otra oficina (p. ej. Ambato Sur) y solo pasa por la
    // que despacha, la hoja debe decir en qué punto se embarca: sin esto, un
    // despacho de Ingahurco parecía del Terminal Sur porque la RUTA lleva el
    // nombre del origen. La hora de SALIDA ya es la de esta parada.
    $primeraParadaRuta = null;
    if (!empty($despacho['tiempos_paradas_rutas'])) {
        $paradasCfg = json_decode((string)$despacho['tiempos_paradas_rutas'], true);
        if (is_array($paradasCfg)) {
            usort($paradasCfg, static fn($a, $b) => intval($a['orden'] ?? 0) <=> intval($b['orden'] ?? 0));
            foreach ($paradasCfg as $paradaCfg) {
                $idParadaCfg = intval($paradaCfg['id_sucursal'] ?? 0);
                if ($idParadaCfg > 0) {
                    $primeraParadaRuta = $idParadaCfg;
                    break;
                }
            }
        }
    }
    $esParadaOficina = $primeraParadaRuta > 0
        && $id_sucursal_despacho > 0
        && $id_sucursal_despacho !== $primeraParadaRuta
        && $tieneHoraPropia;

    // Todo el bloque va en negrita para que la letra salga más gruesa en la
    // impresora térmica; el destino y la hora de salida llevan un punto más.
    $infoRows = [
        ['N° VIAJE:', (string)$id_despacho_viaje, 7.9],
        ['DESTINO:', strtoupper($destino_viaje), 8.6],
        ['RUTA:', (string)($despacho['nombre_rutas'] ?? ''), 7.9],
    ];
    if ($esParadaOficina && !empty($despacho['nombre_sucursal'])) {
        $infoRows[] = ['PARADA:', strtoupper((string)$despacho['nombre_sucursal']), 7.9];
    }
    $infoRows = array_merge($infoRows, [
        ['SALIDA:', $fecha_salida . ' ' . $hora_salida, 8.3],
        ['DESPACHADO:', $fecha_despacho_real !== '' ? $fecha_despacho_real : 'NO REGISTRADO', 7.9],
        ['DISCO:', (string)($despacho['disco_buses'] ?? ''), 7.9],
        ['PLACA:', (string)($despacho['placa_buses'] ?? ''), 7.9],
        ['CHOFER:', strtoupper($nombre_chofer), 7.9],
    ]);

    foreach ($infoRows as $ir) {
        $yFila = $pdf->GetY();
        $pdf->SetFont('helvetica', 'B', 7.6);
        $pdf->Cell($wKey, $hRow, $ir[0], 0, 0, 'L');
        $pdf->SetXY($margen + $wKey, $yFila);
        $pdf->SetFont('helvetica', 'B', $ir[2]);
        $pdf->MultiCell($wVal, $hRow, $ir[1], 0, 'L', false, 1);
    }

    $pdf->Ln(1);
    $pdf->SetLineStyle(['dash' => 2]);
    $pdf->Line($margen, $pdf->GetY(), $margen + $anchoUtil, $pdf->GetY());
    $pdf->SetLineStyle(['dash' => 0]);
    $pdf->Ln(1.5);

    // OFICINISTA
    $yOficinista = $pdf->GetY();
    $pdf->SetFont('helvetica', 'B', 7.6);
    $pdf->Cell(21, $hRow, 'OFICINISTA:', 0, 0, 'L');
    $pdf->SetXY($margen + 21, $yOficinista);
    $pdf->SetFont('helvetica', 'B', 7.6);
    $pdf->MultiCell($anchoUtil - 21, $hRow, strtoupper($nombre_oficinista), 0, 'L', false, 1);

    // Recorta un texto con "..." si no entra en el ancho disponible, para que
    // los conceptos largos no se monten sobre la columna de valores en 80 mm.
    $recortar = static function ($pdf, $texto, $ancho, $estilo = 'B', $size = 7.2) {
        $texto = trim((string)$texto);
        if ($texto === '') {
            return '';
        }
        if ($pdf->GetStringWidth($texto, 'helvetica', $estilo, $size) <= $ancho) {
            return $texto;
        }
        while ($texto !== '' && $pdf->GetStringWidth($texto . '...', 'helvetica', $estilo, $size) > $ancho) {
            $texto = mb_substr($texto, 0, mb_strlen($texto, 'UTF-8') - 1, 'UTF-8');
        }
        return rtrim($texto) . '...';
    };

    // ─── 3. VENTAS POR PUNTO ─────────────────────────────────────────────────
    if (count($ventasPuntos) > 0) {
        $pdf->Ln(1);
        $pdf->SetFont('helvetica', 'B', 7.8);
        $pdf->Cell($anchoUtil, 4, 'VENTAS POR PUNTO:', 'B', 1, 'L');

        $wPunto = 38;
        $wCant = 14;
        $wTot = 20;

        $pdf->SetFont('helvetica', 'B', 7.2);
        $pdf->Cell($wPunto, 3.8, 'Punto', 0, 0, 'L');
        $pdf->Cell($wCant, 3.8, 'Cant.', 0, 0, 'C');
        $pdf->Cell($wTot, 3.8, 'Total', 0, 1, 'R');

        $pdf->SetFont('helvetica', 'B', 7.2);
        foreach ($ventasPuntos as $vp) {
            $punto = $recortar($pdf, strtoupper($vp['origen']), $wPunto - 1);
            $pdf->Cell($wPunto, 3.7, $punto, 0, 0, 'L');
            $pdf->Cell($wCant, 3.7, (string)$vp['cantidad'], 0, 0, 'C');
            $pdf->Cell($wTot, 3.7, '$' . number_format($vp['total'], 2), 0, 1, 'R');
        }
    }

    // ─── 4. DETALLE DE COBROS / RETENCIONES ───────────────────────────────────
    $pdf->Ln(1);
    $pdf->SetFont('helvetica', 'B', 7.5);
    $pdf->Cell($anchoUtil, 4, 'DETALLE DE COBROS:', 0, 1, 'L');

    $wConc = 48;
    $wValC = 24;

    $pdf->SetFont('helvetica', 'B', 7.2);
    $pdf->Cell($wConc, 3.8, 'Concepto', 'B', 0, 'L');
    $pdf->Cell($wValC, 3.8, 'Valor', 'B', 1, 'R');

    $pdf->SetFont('helvetica', 'B', 7.2);
    if (count($cobros) === 0 && $tarifaDespacho > 0) {
        $label = 'RETENCIÓN ' . strtoupper($nombreSucursal);
        if ($porcentajeRetencion > 0) {
            $label .= ' (' . $porcentajeRetencion . '%)';
        }
        $pdf->Cell($wConc, 3.7, $recortar($pdf, $label, $wConc - 1), 0, 0, 'L');
        $pdf->Cell($wValC, 3.7, '$' . number_format($tarifaDespacho, 2), 0, 1, 'R');
    }

    foreach ($cobros as $cobro) {
        $concepto = $recortar($pdf, (string)$cobro['tipo_cobro'], $wConc - 1);
        $pdf->Cell($wConc, 3.7, $concepto, 0, 0, 'L');
        $pdf->Cell($wValC, 3.7, '$' . number_format($cobro['monto_cobros'], 2), 0, 1, 'R');
    }

    $pdf->SetFont('helvetica', 'B', 7.8);
    $pdf->Cell($wConc, 4, 'TOTAL RETENCIONES:', 'T', 0, 'L');
    $pdf->Cell($wValC, 4, '$' . number_format($totalRetenciones, 2), 'T', 1, 'R');

    // ─── 4.b AJUSTES AUTORIZADOS (devolución / egresos) ─────────────────────
    if (count($ajustesDespacho) > 0) {
        $pdf->Ln(1);
        $pdf->SetFont('helvetica', 'B', 7.5);
        $pdf->Cell($anchoUtil, 4, 'DEVOLUCIÓN / EGRESOS:', 0, 1, 'L');

        foreach ($ajustesDespacho as $ajuste) {
            $esDevolucion = strtoupper((string)($ajuste['tipo'] ?? '')) === 'DEVOLUCION';
            $montoAjuste = floatval($ajuste['monto'] ?? 0);

            $pdf->SetFont('helvetica', 'B', 7.2);
            $pdf->Cell($wConc, 3.7, $esDevolucion ? 'DEVOLUCIÓN RETENCIÓN' : 'EGRESO', 0, 0, 'L');
            $pdf->Cell(
                $wValC,
                3.7,
                ($esDevolucion ? '' : '-') . '$' . number_format($montoAjuste, 2),
                0,
                1,
                'R'
            );

            $detalleAjuste = 'Motivo: ' . trim((string)($ajuste['motivo'] ?? ''));
            if ($esDevolucion) {
                $autorizaAjuste = trim((string)($ajuste['nombre_usuario_autoriza'] ?? ''));
                $detalleAjuste .= ' · Autoriza: ' . ($autorizaAjuste !== '' ? $autorizaAjuste : 'N/D');
            }
            $pdf->SetFont('helvetica', '', 6.8);
            $pdf->MultiCell($anchoUtil, 3.2, $detalleAjuste, 0, 'L', false, 1);
        }
    }

    // ─── 5. RESUMEN FINANCIERO ───────────────────────────────────────────────
    $pdf->Ln(1);
    $wResKey = 48;
    $wResVal = 24;

    // Desglose por oficinista justo antes del total general: cada uno ve
    // cuántos boletos/pasajes vendió y cuánto le corresponde entregar.
    if (count($ventasOficinistas) > 0) {
        $pdf->SetFont('helvetica', 'B', 7.8);
        $pdf->Cell($anchoUtil, 3.9, 'VENTAS POR OFICINISTA:', 0, 1, 'L');

        $wOfi = 38;
        $wOfiCant = 14;
        $wOfiTot = 20;

        $pdf->SetFont('helvetica', 'B', 7.2);
        $pdf->Cell($wOfi, 3.6, 'Oficinista', 0, 0, 'L');
        $pdf->Cell($wOfiCant, 3.6, 'Cant.', 0, 0, 'C');
        $pdf->Cell($wOfiTot, 3.6, 'Total', 0, 1, 'R');

        $pdf->SetFont('helvetica', 'B', 7.2);
        foreach ($ventasOficinistas as $vo) {
            $nombreOficinista = $recortar($pdf, strtoupper($vo['oficinista']), $wOfi - 1);
            $pdf->Cell($wOfi, 3.7, $nombreOficinista, 0, 0, 'L');
            $pdf->Cell($wOfiCant, 3.7, (string)$vo['cantidad'], 0, 0, 'C');
            $pdf->Cell($wOfiTot, 3.7, '$' . number_format($vo['subtotal'], 2), 0, 1, 'R');
        }
        $pdf->Ln(0.8);
    }

    $pdf->SetFont('helvetica', 'B', 7.8);
    $pdf->Cell($wResKey, 3.9, '(+) VENTA BOLETOS:', 0, 0, 'L');
    $pdf->Cell($wResVal, 3.9, '$' . number_format($total_boletos, 2), 0, 1, 'R');

    // Cuadre con la lista de pasajeros: la lista imprime TODA la venta de la
    // oficina en el viaje, mientras esta hoja liquida solo el turno actual.
    if ($id_despacho_anterior > 0) {
        $pdf->SetFont('helvetica', 'B', 6.8);
        $pdf->Cell($wResKey, 3.4, $recortar($pdf, 'Acumulado oficina:', $wResKey - 1, 'B', 6.8), 0, 0, 'L');
        $pdf->Cell($wResVal, 3.4, '$' . number_format($total_acumulado, 2) . ' (' . $cantidad_acumulada . ' pas.)', 0, 1, 'R');
        $pdf->Cell($wResKey, 3.4, $recortar($pdf, 'Entregado antes (#' . $id_despacho_anterior . '):', $wResKey - 1, 'B', 6.8), 0, 0, 'L');
        $pdf->Cell($wResVal, 3.4, '$' . number_format($total_entregado_antes, 2) . ' (' . $cantidad_entregada_antes . ' pas.)', 0, 1, 'R');
        $pdf->SetFont('helvetica', 'B', 7.8);
    }

    $pdf->Cell($wResKey, 3.9, '(-) RETENCIONES:', 0, 0, 'L');
    $pdf->Cell($wResVal, 3.9, '$' . number_format($totalRetenciones, 2), 0, 1, 'R');

    if ($totalDevolucion > 0.009) {
        $pdf->Cell($wResKey, 3.9, '(+) DEVOLUCIÓN RET.:', 0, 0, 'L');
        $pdf->Cell($wResVal, 3.9, '$' . number_format($totalDevolucion, 2), 0, 1, 'R');
    }

    if ($totalEgresos > 0.009) {
        $pdf->Cell($wResKey, 3.9, '(-) EGRESOS:', 0, 0, 'L');
        $pdf->Cell($wResVal, 3.9, '$' . number_format($totalEgresos, 2), 0, 1, 'R');
    }

    // ─── 6. TOTAL A RECIBIR (Cuadro Destacado) ────────────────────────────────
    $pdf->Ln(1.5);
    $yBox = $pdf->GetY();
    $pdf->SetLineStyle(['dash' => 2]);
    $pdf->Rect($margen, $yBox, $anchoUtil, 9, 'D');
    $pdf->SetLineStyle(['dash' => 0]);

    $pdf->SetFont('helvetica', 'B', 11);
    $pdf->SetXY($margen, $yBox + 1.8);
    $pdf->Cell($anchoUtil, 6, 'RECIBE: $' . number_format($total_entrega, 2), 0, 1, 'C');

    // ─── 7. PIE DE PÁGINA ────────────────────────────────────────────────────
    $pdf->Ln(3);
    $pdf->SetFont('helvetica', 'B', 6.8);
    $pdf->Cell($anchoUtil, 3.2, 'F. Impresión: ' . date('d/m/Y H:i:s'), 0, 1, 'C');
    $pdf->Cell($anchoUtil, 3.2, 'N° Viaje: ' . $id_despacho_viaje, 0, 1, 'C');
    $pdf->MultiCell($anchoUtil, 3.2, 'Despachado por: ' . strtoupper($nombre_oficinista), 0, 'C', false, 1);

    // ─── SALIDA DIRECTA DEL PDF (SIN CACHÉ) ───────────────────────────────────
    $fileName = 'despacho_pos_' . $id_despacho_num . '.pdf';
    if (ob_get_length()) {
        ob_clean();
    }
    header('Cache-Control: no-cache, no-store, must-revalidate');
    header('Pragma: no-cache');
    header('Expires: 0');
    $pdf->Output($fileName, 'I');
    exit();

} catch (Throwable $e) {
    if (ob_get_length()) {
        ob_clean();
    }
    http_response_code(500);
    header('Content-Type: application/json');
    echo json_encode([
        "error" => $e->getMessage(),
        "success" => false
    ]);
    exit();
}
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MODOS_RETENCION,
  construirEstadoModos,
  cambiarModoGeneral,
  cambiarModoRuta,
  cambiarModoFrecuencia,
  establecerExcepcionModo,
  quitarExcepcionModo,
  listarExcepcionesModos,
  construirPayloadModos,
  todasLasFrecuenciasDeRutas,
  alternarHoraRuta,
  alternarRutaCompleta,
  rutaEstaCompleta,
  construirItemConcepto,
  claveRuta,
  claveFrecuencia,
  parsearPorcentaje,
  parsearMonto,
  filtrarTiposCobro,
  listarExcepcionesRuta,
  aplicarConfiguracionRuta,
  estadoConceptoEnRuta,
  listarTiposCobroEnRuta,
  actualizarConceptoEnRuta,
  construirItemTiposCobroRuta,
} from '../src/utils/retencionesConfigUtils.js';

const rutasBase = [
  {
    id_ruta: 15,
    nombre_ruta: 'Tena - Ambato',
    frecuencias: [
      { hora: '07:00', activo: true },
      { hora: '12:30', activo: true },
      { hora: '20:00', activo: true },
    ],
  },
  {
    id_ruta: 4,
    nombre_ruta: 'Tena - Baeza - Quito',
    frecuencias: [{ hora: '08:00', activo: true }],
  },
  {
    id_ruta: 99,
    nombre_ruta: 'Ruta sin horario',
    frecuencias: [],
  },
];

test('carga los modos explícitos y descarta los que ya heredan lo mismo', () => {
  const estado = construirEstadoModos({
    modoGeneral: 'AGENCIA',
    rutas: [
      {
        id_ruta: 15,
        configurada_ruta: false,
        modo_ruta: 'NORMAL',
        frecuencias: [
          { hora: '07:00', configurada: true, modo: 'NORMAL' },
          { hora: '12:30', configurada: true, modo: 'AGENCIA' },
          { hora: '20:00', configurada: false, modo: 'NORMAL' },
        ],
      },
      {
        id_ruta: 4,
        configurada_ruta: true,
        modo_ruta: 'NORMAL',
        frecuencias: [],
      },
    ],
  });

  assert.equal(estado.modoGeneral, 'AGENCIA');
  assert.equal(estado.porRuta.get(4), 'NORMAL');
  assert.equal(estado.porRuta.has(15), false);
  assert.equal(estado.porFrecuencia.get(claveFrecuencia(15, '07:00')), 'NORMAL');
  assert.equal(estado.porFrecuencia.has(claveFrecuencia(15, '12:30')), false);
  assert.equal(estado.porFrecuencia.has(claveFrecuencia(15, '20:00')), false);
});

test('el payload guarda una ruta Normal que sobreescribe la agencia y una hora Normal', () => {
  const estado = {
    modoGeneral: MODOS_RETENCION.AGENCIA,
    porRuta: new Map([[4, 'NORMAL'], [15, 'AGENCIA']]),
    porFrecuencia: new Map([[claveFrecuencia(15, '20:00'), 'NORMAL']]),
  };
  const payload = construirPayloadModos(estado);
  assert.equal(payload.modo_general, 'AGENCIA');
  assert.deepEqual(payload.items, [
    { id_ruta: 4, hora: '', modo: 'NORMAL' },
    { id_ruta: 15, hora: '20:00', modo: 'NORMAL' },
  ]);
});

test('cambiar el modo de la ruta limpia las horas que pasan a heredar', () => {
  const estado = {
    modoGeneral: 'NORMAL',
    porRuta: new Map(),
    porFrecuencia: new Map([
      [claveFrecuencia(15, '07:00'), 'AGENCIA'],
      [claveFrecuencia(15, '20:00'), 'NORMAL'],
    ]),
  };
  const siguiente = cambiarModoRuta(estado, 15, 'AGENCIA');
  assert.equal(siguiente.porRuta.get(15), 'AGENCIA');
  assert.equal(siguiente.porFrecuencia.has(claveFrecuencia(15, '07:00')), false);
  assert.equal(siguiente.porFrecuencia.get(claveFrecuencia(15, '20:00')), 'NORMAL');

  const vuelta = cambiarModoRuta(siguiente, 15, 'NORMAL');
  assert.equal(vuelta.porRuta.has(15), false);
  assert.equal(vuelta.porFrecuencia.has(claveFrecuencia(15, '20:00')), false);
});

test('elegir en una hora el mismo modo de la ruta la deja heredando', () => {
  const estado = {
    modoGeneral: 'NORMAL',
    porRuta: new Map(),
    porFrecuencia: new Map(),
  };
  const conExcepcion = cambiarModoFrecuencia(estado, 15, '20:00', 'AGENCIA');
  assert.equal(conExcepcion.porFrecuencia.get(claveFrecuencia(15, '20:00')), 'AGENCIA');

  const heredando = cambiarModoFrecuencia(conExcepcion, 15, '20:00', 'NORMAL');
  assert.equal(heredando.porFrecuencia.has(claveFrecuencia(15, '20:00')), false);
});

test('cambiar la general conserva las excepciones de ruta y hora que siguen siendo distintas', () => {
  const estado = {
    modoGeneral: 'NORMAL',
    porRuta: new Map([[4, 'AGENCIA']]),
    porFrecuencia: new Map([[claveFrecuencia(15, '20:00'), 'SIN_RETENCION']]),
  };
  const agencia = cambiarModoGeneral(estado, 'AGENCIA');
  assert.equal(agencia.porRuta.has(4), false);
  assert.equal(agencia.porFrecuencia.get(claveFrecuencia(15, '20:00')), 'SIN_RETENCION');

  const conRutaNormal = {
    modoGeneral: 'AGENCIA',
    porRuta: new Map([[4, 'NORMAL']]),
    porFrecuencia: new Map(),
  };
  const normal = cambiarModoGeneral(conRutaNormal, 'NORMAL');
  assert.equal(normal.porRuta.has(4), false);
});

test('todas las frecuencias incluye horas y rutas sin horario; se puede excluir una hora', () => {
  assert.deepEqual(todasLasFrecuenciasDeRutas(rutasBase), [
    '15:07:00',
    '15:12:30',
    '15:20:00',
    '4:08:00',
    '99:',
  ]);
  assert.deepEqual(todasLasFrecuenciasDeRutas(rutasBase, '15:20:00'), [
    '15:07:00',
    '15:12:30',
    '4:08:00',
    '99:',
  ]);
});

test('desmarcar una hora de toda la ruta deja las demás horas', () => {
  const seleccion = new Set([claveRuta(15)]);
  assert.equal(rutaEstaCompleta(seleccion, 15), true);

  const resultado = alternarHoraRuta(seleccion, 15, '20:00', rutasBase[0].frecuencias);
  assert.deepEqual([...resultado].sort(), ['15:07:00', '15:12:30']);
  assert.equal(resultado.has(claveRuta(15)), false);

  const dosHoras = new Set(['15:07:00', '15:12:30', '15:20:00']);
  assert.equal(rutaEstaCompleta(dosHoras, 15), false);
  const desmarcada = alternarHoraRuta(dosHoras, 15, '20:00', rutasBase[0].frecuencias);
  assert.deepEqual([...desmarcada].sort(), ['15:07:00', '15:12:30']);
});

test('marcar toda la ruta reemplaza sus horas individuales y se puede quitar', () => {
  const horas = new Set(['15:07:00', '15:12:30']);
  const completa = alternarRutaCompleta(horas, 15, rutasBase[0].frecuencias);
  assert.deepEqual([...completa], [claveRuta(15)]);

  const vacia = alternarRutaCompleta(completa, 15, rutasBase[0].frecuencias);
  assert.equal(vacia.size, 0);
});

test('el item de concepto expresa «todas» y frecuencias específicas con monto', () => {
  assert.deepEqual(
    construirItemConcepto({ origen: 'COBRO', idTipoCobros: 1, modo: 'TODAS' }),
    {
      ok: true,
      item: { origen: 'COBRO', id_tipo_cobros: 1, id_tipo_deuda: 0, todas: true, frecuencias: [] },
    }
  );

  const conMonto = construirItemConcepto({
    origen: 'COBRO',
    idTipoCobros: 1,
    modo: 'ESPECIFICA',
    seleccion: new Set(['15:20:00', '15:07:00']),
    montos: new Map([['15:20:00', '2,50']]),
  });
  assert.equal(conMonto.ok, true);
  assert.equal(conMonto.item.todas, false);
  assert.deepEqual(conMonto.item.frecuencias, [
    { id_ruta: 15, hora: '07:00', monto: null },
    { id_ruta: 15, hora: '20:00', monto: 2.5 },
  ]);

  const vacio = construirItemConcepto({ origen: 'DEUDA', idTipoDeuda: 3, modo: 'ESPECIFICA' });
  assert.equal(vacio.ok, false);

  const montoMalo = construirItemConcepto({
    origen: 'COBRO',
    idTipoCobros: 1,
    modo: 'ESPECIFICA',
    seleccion: new Set(['15:20:00']),
    montos: new Map([['15:20:00', '-1']]),
  });
  assert.equal(montoMalo.ok, false);
});

test('agregar, listar y quitar excepciones de modo', () => {
  let estado = { modoGeneral: 'NORMAL', porRuta: new Map(), porFrecuencia: new Map() };

  estado = establecerExcepcionModo(estado, { idRuta: 15, hora: '', modo: 'AGENCIA' });
  estado = establecerExcepcionModo(estado, { idRuta: 15, hora: '20:00', modo: 'NORMAL' });
  estado = establecerExcepcionModo(estado, { idRuta: 4, hora: '', modo: 'SIN_RETENCION_TOTAL' });

  const lista = listarExcepcionesModos(estado, rutasBase);
  assert.deepEqual(
    lista.map((x) => [x.rutaNombre, x.detalle, x.modo]),
    [
      ['Tena - Ambato', 'Toda la ruta', 'AGENCIA'],
      ['Tena - Ambato', 'Hora 20:00', 'NORMAL'],
      ['Tena - Baeza - Quito', 'Toda la ruta', 'SIN_RETENCION_TOTAL'],
    ]
  );

  estado = quitarExcepcionModo(estado, 15, '');
  assert.equal(estado.porRuta.has(15), false);
  assert.equal(estado.porFrecuencia.has('15:20:00'), false);

  estado = quitarExcepcionModo(estado, 4, '');
  assert.equal(listarExcepcionesModos(estado, rutasBase).length, 0);
});

test('una excepción con el mismo modo que ya aplica no queda guardada', () => {
  const estado = {
    modoGeneral: 'NORMAL',
    porRuta: new Map(),
    porFrecuencia: new Map(),
  };
  const igual = establecerExcepcionModo(estado, { idRuta: 15, hora: '', modo: 'NORMAL' });
  assert.equal(igual.porRuta.has(15), false);
  assert.equal(listarExcepcionesModos(igual, rutasBase).length, 0);
});

test('porcentajes y montos se validan y redondean a dos decimales', () => {
  assert.equal(parsearPorcentaje('50'), 50);
  assert.equal(parsearPorcentaje('12,345'), 12.35);
  assert.ok(Number.isNaN(parsearPorcentaje('101')));
  assert.equal(parsearPorcentaje(''), null);
  assert.equal(parsearMonto('2.5'), 2.5);
  assert.ok(Number.isNaN(parsearMonto('-0.5')));
});

test('la lista de cobros y cuotas solo incluye tipos de cobro, no deudas', () => {
  const conceptos = [
    { key: 'COBRO:1', origen: 'COBRO', nombre: 'AGUAS' },
    { key: 'DEUDA:3', origen: 'DEUDA', nombre: 'MULTA' },
    null,
    { key: 'SIN_ORIGEN', nombre: 'Otro' },
  ];

  assert.deepEqual(
    filtrarTiposCobro(conceptos).map((c) => c.key),
    ['COBRO:1']
  );
  assert.deepEqual(filtrarTiposCobro(undefined), []);
});

test('configura una ruta completa o solo algunas horas con su modo de retención', () => {
  const base = construirEstadoModos({ modoGeneral: 'NORMAL', rutas: [] });

  let estado = aplicarConfiguracionRuta(base, {
    idRuta: 15,
    alcance: 'TODAS',
    modo: 'AGENCIA',
  });
  assert.equal(estado.porRuta.get(15), 'AGENCIA');
  assert.deepEqual(construirPayloadModos(estado), {
    modo_general: 'NORMAL',
    items: [{ id_ruta: 15, hora: '', modo: 'AGENCIA' }],
  });

  estado = aplicarConfiguracionRuta(estado, {
    idRuta: 15,
    alcance: 'HORAS',
    modo: 'SIN_RETENCION_TOTAL',
    horas: ['20:00', '07:00'],
    modoResto: '',
  });
  assert.equal(estado.porRuta.has(15), false);
  assert.equal(estado.porFrecuencia.get('15:07:00'), 'SIN_RETENCION_TOTAL');
  assert.equal(estado.porFrecuencia.get('15:20:00'), 'SIN_RETENCION_TOTAL');
  assert.deepEqual(listarExcepcionesRuta(estado, 15), {
    modoRuta: '',
    horas: [
      { hora: '07:00', modo: 'SIN_RETENCION_TOTAL' },
      { hora: '20:00', modo: 'SIN_RETENCION_TOTAL' },
    ],
  });

  estado = aplicarConfiguracionRuta(estado, {
    idRuta: 15,
    alcance: 'HORAS',
    modo: 'NORMAL',
    horas: ['20:00'],
    modoResto: 'SIN_RETENCION_TOTAL',
  });
  assert.equal(estado.porRuta.get(15), 'SIN_RETENCION_TOTAL');
  assert.equal(estado.porFrecuencia.get('15:20:00'), 'NORMAL');
  assert.equal(estado.porFrecuencia.has('15:07:00'), false);
  assert.deepEqual(construirPayloadModos(estado).items, [
    { id_ruta: 15, hora: '', modo: 'SIN_RETENCION_TOTAL' },
    { id_ruta: 15, hora: '20:00', modo: 'NORMAL' },
  ]);

  estado = aplicarConfiguracionRuta(estado, {
    idRuta: 15,
    alcance: 'TODAS',
    modo: 'NORMAL',
  });
  assert.deepEqual(listarExcepcionesRuta(estado, 15), { modoRuta: '', horas: [] });
  assert.equal(construirPayloadModos(estado).items.length, 0);
});

test('tipos de cobro por ruta: toda la ruta o solo algunas horas', () => {
  const rutas = [
    {
      id_ruta: 15,
      nombre_ruta: 'Tena - Ambato',
      frecuencias: [{ hora: '07:00' }, { hora: '20:00' }],
    },
    {
      id_ruta: 4,
      nombre_ruta: 'Tena - Quito',
      frecuencias: [{ hora: '08:00' }],
    },
  ];
  const conceptos = [
    {
      key: 'COBRO:1',
      origen: 'COBRO',
      id_tipo_cobros: 1,
      nombre: 'CUOTA ACCIDENTES',
      monto: 1,
      aplica_sucursal: true,
      activo_global: true,
      todas: true,
      frecuencias: [],
    },
    {
      key: 'DEUDA:2',
      origen: 'DEUDA',
      id_tipo_deuda: 2,
      nombre: 'MULTA',
      aplica_sucursal: true,
      activo_global: true,
      todas: true,
      frecuencias: [],
    },
    {
      key: 'COBRO:3',
      origen: 'COBRO',
      id_tipo_cobros: 3,
      nombre: 'SEGURO',
      monto: 2,
      aplica_sucursal: true,
      activo_global: true,
      todas: false,
      frecuencias: [
        { id_ruta: 15, hora: '', monto: 1.5 },
        { id_ruta: 4, hora: '08:00', monto: null },
      ],
    },
  ];

  assert.deepEqual(estadoConceptoEnRuta(conceptos[0], 15), { activo: true, alcance: 'TODA', horas: [] });
  assert.deepEqual(estadoConceptoEnRuta(conceptos[2], 15), { activo: true, alcance: 'TODA', horas: [] });
  assert.deepEqual(estadoConceptoEnRuta(conceptos[2], 4), { activo: true, alcance: 'HORAS', horas: ['08:00'] });

  assert.deepEqual(
    listarTiposCobroEnRuta(conceptos, 15).map((t) => [t.key, t.alcance]),
    [['COBRO:1', 'TODA'], ['COBRO:3', 'TODA']]
  );

  const cobroInactivoEnAgencia = { ...conceptos[0], key: 'COBRO:9', nombre: 'OTRO COBRO', aplica_sucursal: false };
  assert.deepEqual(
    listarTiposCobroEnRuta([...conceptos, cobroInactivoEnAgencia], 15).map((t) => t.key),
    ['COBRO:1', 'COBRO:3', 'COBRO:9']
  );

  let resultado = construirItemTiposCobroRuta(
    conceptos[0],
    { idRuta: 15, activo: true, alcance: 'HORAS', horas: ['07:00'] },
    rutas
  );
  assert.equal(resultado.ok, true);
  assert.equal(resultado.item.todas, false);
  assert.deepEqual(resultado.item.frecuencias, [
    { id_ruta: 4, hora: '', monto: null },
    { id_ruta: 15, hora: '07:00', monto: null },
  ]);

  resultado = construirItemTiposCobroRuta(
    conceptos[2],
    { idRuta: 15, activo: true, alcance: 'HORAS', horas: ['20:00'] },
    rutas
  );
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.item.frecuencias, [
    { id_ruta: 4, hora: '08:00', monto: null },
    { id_ruta: 15, hora: '20:00', monto: 1.5 },
  ]);

  const soloRuta = { ...conceptos[2], frecuencias: [{ id_ruta: 15, hora: '', monto: null }] };
  assert.equal(actualizarConceptoEnRuta(soloRuta, { idRuta: 15, activo: false }, rutas).seleccion.size, 0);
  assert.equal(construirItemTiposCobroRuta(soloRuta, { idRuta: 15, activo: false }, rutas).ok, false);

  const todas = construirItemTiposCobroRuta(
    conceptos[0],
    { idRuta: 15, activo: true, alcance: 'TODA' },
    rutas
  );
  assert.equal(todas.ok, true);
  assert.equal(todas.item.todas, true);
  assert.deepEqual(todas.item.frecuencias, []);

  const conMontoPropio = {
    ...conceptos[0],
    todas: false,
    frecuencias: [
      { id_ruta: 15, hora: '', monto: 1.5 },
      { id_ruta: 4, hora: '', monto: null },
    ],
  };
  const conservaMonto = construirItemTiposCobroRuta(
    conMontoPropio,
    { idRuta: 15, activo: true, alcance: 'TODA' },
    rutas
  );
  assert.equal(conservaMonto.ok, true);
  assert.equal(conservaMonto.item.todas, false);
  assert.deepEqual(conservaMonto.item.frecuencias, [
    { id_ruta: 4, hora: '', monto: null },
    { id_ruta: 15, hora: '', monto: 1.5 },
  ]);
});

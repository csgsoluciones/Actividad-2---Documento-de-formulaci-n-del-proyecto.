/* ============================================================
   Diebold Inspector · PWA
   Prototipo funcional de informes de mantención
   ============================================================ */
(() => {
  'use strict';

  /* ------------------------------ Helpers ------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const pad2 = (n) => String(n).padStart(2, '0');
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // Evita que una operación de red o de IndexedDB deje la interfaz bloqueada.
  const withTimeout = (promise, ms, fallback = null) => Promise.race([
    Promise.resolve(promise).catch(() => fallback),
    new Promise((resolve) => setTimeout(() => resolve(fallback), ms))
  ]);

  const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const isoUtc = (d = new Date()) => d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const daysAgo = (n) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - n);
    return isoDate(d);
  };
  const daysAgoIso = (n, hour = 14) => {
    const d = new Date();
    d.setHours(hour, 32, 0, 0);
    d.setDate(d.getDate() - n);
    return d.toISOString();
  };
  const fmtDate = (iso) => {
    if (!iso) return '—';
    const d = new Date(String(iso).length <= 10 ? iso + 'T12:00:00' : iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  // Las órdenes muestran inicio y cierre del servicio. El cierre puede venir en
  // el resumen de la orden o dentro del detalle del informe.
  const orderStartDate = (order) => (order && (order.fecha || (order.report && order.report.form && order.report.form.fecha))) || '';
  const orderEndDate = (order) => (order && (order.fechaCierre || (order.report && order.report.form && order.report.form.fechaCierre))) || '';
  const fmtDateTime = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('es-CL', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  };
  const fmtCLP = new Intl.NumberFormat('es-CL', {
    style: 'currency', currency: 'CLP', maximumFractionDigits: 0
  });
  const fmtCompact = (value) => {
    if (!value) return '$0';
    if (value >= 1e6) return '$' + (value / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 }) + 'M';
    if (value >= 1e3) return '$' + Math.round(value / 1e3).toLocaleString('es-CL') + 'K';
    return fmtCLP.format(value);
  };
  const formatBytes = (bytes) => {
    if (!bytes) return '0 KB';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1).replace('.', ',') + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
  };
  const relativeTime = (ts) => {
    if (!ts) return '—';
    const diff = Math.max(0, Date.now() - new Date(ts).getTime());
    const min = Math.floor(diff / 60000);
    if (min < 1) return 'hace un momento';
    if (min < 60) return `hace ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `hace ${h} h`;
    const d = Math.floor(h / 24);
    if (d < 30) return `hace ${d} d`;
    return fmtDate(new Date(ts).toISOString().slice(0, 10));
  };
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
  const debounce = (fn, wait = 300) => {
    let timer;
    return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), wait); };
  };
  const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
  const readJSON = (key, fallback = null) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  };
  const writeJSON = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { return false; }
  };
  const clone = (value) => JSON.parse(JSON.stringify(value));

  const toast = (type, title, message = '') => {
    const host = $('#toasts');
    if (!host) return;
    const icon = type === 'success' ? 'i-check' : type === 'error' ? 'i-alert' : 'i-info';
    const el = document.createElement('div');
    el.className = `toast toast--${type}`;
    el.innerHTML = `
      <span class="toast__icon"><svg class="icon"><use href="#${icon}"/></svg></span>
      <div><strong>${escapeHTML(title)}</strong>${message ? `<span>${escapeHTML(message)}</span>` : ''}</div>`;
    host.appendChild(el);
    setTimeout(() => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 240);
    }, 4600);
  };

  const shake = (el) => {
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  };

  const demoHash = (seed) => {
    let h1 = 0x811c9dc5, h2 = 0x1000193;
    const str = String(seed);
    for (let i = 0; i < str.length; i++) {
      h1 = (h1 ^ str.charCodeAt(i)) * 0x01000193 >>> 0;
      h2 = (h2 + str.charCodeAt(i) * 131) >>> 0;
    }
    let out = '';
    for (let i = 0; i < 8; i++) {
      h1 = (h1 * 1664525 + 1013904223) >>> 0;
      h2 = (h2 * 22695477 + 1) >>> 0;
      out += h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
    }
    return out.slice(0, 64);
  };

  const demoSignature = (name = 'Cliente') => {
    const paths = [
      'M6 52c14-4 15-26 26-24s7 28 19 25 11-30 24-27 9 30 22 24 14-22 28-17 12 17 25 12',
      'M8 49c12-1 16-22 27-20s8 25 21 22 10-26 22-23 10 24 23 20 15-18 27-14 11 11 22 8',
      'M5 50c10 1 14-24 26-22s9 27 22 24 9-27 22-24 10 26 23 21 12-21 26-17'
    ];
    const path = paths[Math.abs(String(name).split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % paths.length];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="70" viewBox="0 0 320 70"><rect width="320" height="70" fill="none"/><path d="${path}" fill="none" stroke="#0a2540" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };

  /* ------------------------------ Constants ------------------------------ */
  const STORE = {
    draft: 'diebold.draft.v1',
    drafts: 'diebold.drafts.v1',
    orders: 'diebold.orders.v1',
    email: 'diebold.remember.email',
    lastSync: 'diebold.lastSync.v1',
    seeded: 'diebold.vault.seeded.v1',
    fallbackVault: 'diebold.vault.fallback.v1',
    pendingReports: 'diebold.pending.reports.v1',
    folioMax: 'diebold.folio.max'
  };

  const DEMO = {
    email: 'tecnico@diebold.cl',
    password: 'Diebold2026',
    otp: '482913'
  };
  const FIELD_LOCK_PIN = '1234';

  const TITLES = {
    login: 'Acceso al sistema',
    pauta: 'Informe Técnico Digital de Mantención: Sistema de Detección de Incendios y Audioevacuación',
    firma: 'Firma digital y validación OTP',
    offline: 'Modo sin conexión',
    dashboard: 'Dashboard administrativo'
  };

  const DEFAULT_REPORT_EMAIL = 'guillermo.carrillo@dieboldsec.com';

  /* ------------------------------ EmailJS (envío con adjunto) ------------------------------ */
  // Para enviar el PDF automáticamente (sin abrir cliente de correo), configura una
  // cuenta gratuita en https://www.emailjs.com y completa estos valores.
  // Mientras estén vacíos, la app usa el respaldo mailto: (abre el cliente de correo).
  const EMAILJS_SERVICE_ID = 'service_x721jau';
  const EMAILJS_TEMPLATE_ID = 'template_hjnji6b';
  const EMAILJS_PUBLIC_KEY = 'wB18PCC1cM8wuESQQ';

  const MATRIX_ROWS = [
    { id: 'pulsadores', label: 'Puls. Manuales' },
    { id: 'ionicos', label: 'Det. Iónicos' },
    { id: 'fotoelectricos', label: 'Det. Fotoeléctricos' },
    { id: 'ductos', label: 'Det. en ductos' },
    { id: 'temperaturas', label: 'Det. de Temperatura' },
    { id: 'monitoreo', label: 'Mod. de Monitoreo' },
    { id: 'convencionales', label: 'Det. convencional' },
    { id: 'campanas', label: 'Campanas' },
    { id: 'sirenas', label: 'Sirenas' },
    { id: 'estroboscopicas', label: 'L. Estroboscópicas' },
    { id: 'parlantes', label: 'Parlantes', states: ['remodel', 'noaccess', 'notest'] },
    {
      id: 'pruebasAudio',
      label: 'Pruebas de audio',
      select: true,
      countable: false,
      options: [
        { value: '', label: 'Seleccionar' },
        { value: 'audioOk', label: 'Sí, 100% operativo' },
        { value: 'audioObs', label: 'Sí, con observaciones' },
        { value: 'sinFacilidadesAudio', label: 'Sin facilidades para realizar pruebas' }
      ]
    }
  ];
  const DEFAULT_FLOORS = ['Piso 1', 'Piso 2', 'Piso 3', 'Piso 4', 'Piso 5', 'Piso 6'];

  // Lista de clientes con sus datos de pauta (secciones 1 y 2) para "Cargar información".
  const CLIENTS_INFO = [
    {
      id: 'edificio-las-artes', name: 'Edificio Las Artes Torre 6 y 8',
      data: {
        cliente: 'Edificio Las Artes Torre 6 y 8', fecha: '', fechaCierre: '', periodicidad: 'Mensual',
        tecnico: 'Lubian Carmona', descripcion: 'Panel Notifier',
        impresora: 'N/A', hwMmb: 'V4.00', swMmb: 'V6.00', batCantidad: '4',
        batModelo: '12V 18Ah', batFecha: daysAgo(60), loops: '2', audio: '2',
        telefonos: 'x', panelMontado: 'SI', luces: 'SI', ascensores: 'SI',
        aire: 'SI', presurizador: 'SI', puertas: 'SI', operatividad: 'Operativo'
      }
    }
  ];

  const DEMO_COUNTS = {
    pulsadores: [2, 2, 2, 2, 2, 2],
    ionicos: [0, 1, 0, 0, 1, 0],
    fotoelectricos: [4, 4, 3, 4, 2, 4],
    ductos: [0, 1, 0, 0, 1, 0],
    temperaturas: [0, 0, 1, 0, 0, 1],
    monitoreo: [1, 1, 0, 1, 1, 0],
    convencionales: [3, 3, 3, 2, 3, 3],
    campanas: [0, 0, 0, 1, 0, 0],
    sirenas: [2, 2, 2, 2, 2, 2],
    estroboscopicas: [2, 2, 2, 2, 2, 2],
    parlantes: [3, 3, 3, 3, 3, 0]
  };
  const DEMO_STATES = {
    'fotoelectricos-2': 'remodel',
    'sirenas-4': 'remodel',
    'parlantes-5': 'notest',
    'pruebasAudio-0': 'audioSi',
    'pruebasAudio-5': 'sinFacilidadesAudio',
    'ionicos-0': 'noaccess'
  };

  const BASE_FORM = {
    cliente: '', fecha: '', fechaCierre: '', periodicidad: '', tecnico: 'Lubian Carmona',
    descripcion: '', impresora: '', hwMmb: '', swMmb: '', batCantidad: '',
    batModelo: '', batFecha: '', loops: '', audio: '', telefonos: '',
    panelMontado: '', luces: '', ascensores: '', aire: '', presurizador: '',
    puertas: '', operatividad: '', observaciones: '', audioObs: '', numeroInforme: '',
    signerName: '', signerRole: ''
  };

  const PRICE_BY_PERIOD = { Mensual: 180000, Trimestral: 290000, Semestral: 480000, Anual: 720000 };

  const STATUS_META = {
    firmado: { label: 'Firmado', cls: 'firmado' },
    cola: { label: 'En cola', cls: 'cola' },
    observado: { label: 'Observado', cls: 'observado' },
    borrador: { label: 'Borrador', cls: 'borrador' }
  };

  /* ------------------------------ State ------------------------------ */
  const state = {
    user: null,
    screen: 'login',
    form: { ...BASE_FORM },
    matrix: { floors: [...DEFAULT_FLOORS], cells: {} },
    orders: [],
    queue: [],
    signature: null,
    otpVerified: false,
    otpEnabled: false,
    formLocked: false,
    cloudEnabled: false,
    offlineOverride: false,
    gps: { lat: -33.4489, lng: -70.6693, acc: 12, label: 'Santiago, CL', simulated: true },
    hash: '',
    signedAt: null,
    reportSigned: false,
    lastSaved: null,
    lastAutoObs: '',
    activeDraftId: null,
    vaultMode: 'IndexedDB',
    vaultReady: false,
    currentReportHTML: '',
    currentReportFolio: '',
    filters: { status: 'all', search: '', period: '30' },
    attempts: 0,
    otpSeconds: 30
  };

  const isOffline = () => state.offlineOverride || navigator.onLine === false;

  /* ------------------------------ Matrix data ------------------------------ */
  const MATRIX_STATES = {
    remodel: { label: 'En remodelación', short: 'REM', cls: 'is-remodel' },
    noaccess: { label: 'Sin facilidades de ingreso', short: 'S/I', cls: 'is-noaccess' },
    notest: {
      label: 'Sin facilidades para realizar la prueba',
      chip: 'Sin prueba',
      short: 'S/P',
      cls: 'is-notest'
    },
    audioOk: { label: 'Sí, 100% operativo', short: 'OK', cls: 'is-audio-ok' },
    audioObs: { label: 'Sí, con observaciones', short: 'OBS', cls: 'is-audio-obs' },
    sinFacilidadesAudio: {
      label: 'Sin facilidades para realizar pruebas',
      short: 'S/A',
      cls: 'is-sin-facilidades-audio'
    }
  };

  // Cada piso de la matriz se compone de dos sectores evaluables:
  // el piso propiamente tal y su área común.
  const MATRIX_SECTORS = [
    { key: 'floor', label: 'Piso', abbr: 'PISO' },
    { key: 'common', label: 'Área común', abbr: 'A. COMÚN' }
  ];

  // Estados disponibles por disciplina. La mayoría solo permite remodelación
  // y sin ingreso; Parlantes agrega la imposibilidad de realizar la prueba.
  const stateKeysForRow = (row) => row.states || ['remodel', 'noaccess'];

  // Estado de piso/área común controlado por la fila "Puls. Manuales".
  const floorControlState = (floor, sectorKey) => {
    const control = (state.matrix.cells.pulsadores || [])[floor];
    const sector = sectorOf(control, sectorKey);
    return (sector && (sector.state === 'remodel' || sector.state === 'noaccess'))
      ? sector.state
      : '';
  };

  const hasAudioObservation = () => {
    const row = state.matrix.cells.pruebasAudio;
    return Array.isArray(row) && row.some((cell) =>
      cell && (cell.state === 'audioObs' || (cell.common && cell.common.state === 'audioObs'))
    );
  };

  const buildAutoObs = () => {
    const lines = [];
    const floors = state.matrix.floors || [];
    MATRIX_SECTORS.forEach((sector) => {
      floors.forEach((floor, index) => {
        const st = floorControlState(index, sector.key);
        if (st === 'remodel') lines.push(`${floor} (${sector.abbr}): en remodelación.`);
        else if (st === 'noaccess') lines.push(`${floor} (${sector.abbr}): sin facilidades de ingreso.`);
      });
    });
    return lines.join('\\n');
  };

  const syncAutoObs = () => {
    const newAuto = buildAutoObs();
    const current = String(state.form.observaciones || '');
    const oldAuto = String(state.lastAutoObs || '');
    let userText = current;
    if (oldAuto && current.startsWith(oldAuto)) {
      userText = current.slice(oldAuto.length).replace(/^\\n+/, '');
    } else if (oldAuto && current.includes(oldAuto)) {
      userText = current.replace(oldAuto, '').trim();
    }
    userText = userText.trim();
    let combined = '';
    if (!newAuto && !userText) combined = '';
    else if (!newAuto) combined = userText;
    else if (!userText) combined = newAuto;
    else if (userText.includes(newAuto.trim())) combined = userText;
    else if (newAuto.includes(userText)) combined = newAuto;
    else combined = newAuto + '\\n' + userText;

    state.form.observaciones = combined;
    state.lastAutoObs = newAuto;
    const ta = $('#f-observaciones');
    if (ta) ta.value = combined;
    updateObsCount();
  };

  const emptySector = () => ({ count: 0, state: '' });

  const normalizeSector = (raw) => {
    const src = raw && typeof raw === 'object' ? raw : {};
    const state = MATRIX_STATES[src.state] ? src.state : '';
    const count = state ? 0 : Math.max(0, Math.min(999, Math.floor(Number(src.count) || 0)));
    return { count, state };
  };

  const emptyCell = () => ({ count: 0, state: '', common: emptySector() });

  const normalizeCell = (raw) => {
    if (raw && typeof raw === 'object') {
      const floor = normalizeSector(raw);
      return { count: floor.count, state: floor.state, common: normalizeSector(raw.common) };
    }
    // Compatibilidad con borradores de versiones anteriores.
    if (raw === 'na') return { count: 0, state: 'noaccess', common: emptySector() };
    if (raw === 'ok' || raw === 'fail') return { count: 1, state: '', common: emptySector() };
    return emptyCell();
  };

  const sectorOf = (cell, sector) => {
    if (!cell) return emptySector();
    return sector === 'common' ? (cell.common || emptySector()) : cell;
  };

  const emptyCells = (floors) => {
    const cells = {};
    MATRIX_ROWS.forEach((row) => { cells[row.id] = Array.from({ length: floors.length }, emptyCell); });
    return cells;
  };

  const normalizeMatrix = (matrix) => {
    const floors = Array.isArray(matrix && matrix.floors) && matrix.floors.length >= 1
      ? matrix.floors.slice(0, 24).map((f, index) => String(f || '').trim() || `Piso ${index + 1}`)
      : [...DEFAULT_FLOORS];
    const source = (matrix && matrix.cells) || {};
    const cells = {};
    MATRIX_ROWS.forEach((row) => {
      const src = Array.isArray(source[row.id]) ? source[row.id] : [];
      cells[row.id] = Array.from({ length: floors.length }, (_, i) => normalizeCell(src[i]));
    });
    return { floors, cells };
  };

  const isCellFilled = (cell) => Boolean(cell &&
    (cell.state || cell.count > 0 || (cell.common && (cell.common.state || cell.common.count > 0))));

  const buildDemoMatrix = (floors, extraStates = {}) => {
    const cells = emptyCells(floors);
    MATRIX_ROWS.forEach((row) => {
      const counts = DEMO_COUNTS[row.id] || [0];
      floors.forEach((_, index) => {
        const key = `${row.id}-${index}`;
        const state = extraStates[key] || DEMO_STATES[key] || '';
        const count = counts[index % counts.length] || 0;
        cells[row.id][index] = {
          ...(state ? { count: 0, state } : { count, state: '' }),
          common: { count: Math.max(0, Math.round(count / 2)), state: '' }
        };
      });
    });
    return normalizeMatrix({ floors, cells });
  };

  state.matrix = normalizeMatrix(state.matrix);

  /* ------------------------------ Orders seed ------------------------------ */
  const seedOrders = () => ([
    { folio: '015523', cliente: 'Edificio Corporativo Andes', tecnico: 'Lubian Carmona', fecha: daysAgo(0), estado: 'borrador', facturacion: 'No aplica', monto: 0, periodicity: 'Semestral' },
    { folio: '015522', cliente: 'Mall Plaza Norte', tecnico: 'J. Fuentes', fecha: daysAgo(1), estado: 'firmado', facturacion: 'Pendiente', monto: 620000, periodicity: 'Semestral', signer: 'Rodrigo Salinas', role: 'Administrador', hash: demoHash('015522'), firmadoEn: daysAgoIso(1), ip: '190.44.12.87', gps: { lat: -33.4122, lng: -70.5776, acc: 9, label: 'Santiago, CL' } },
    { folio: '015521', cliente: 'Clínica Santa María', tecnico: 'M. Díaz', fecha: daysAgo(1), estado: 'cola', facturacion: 'Pendiente', monto: 390000, periodicity: 'Trimestral', signer: 'Paula Contreras', role: 'Jefa de Operaciones', hash: demoHash('015521'), firmadoEn: daysAgoIso(1, 17), ip: '190.44.12.64', gps: { lat: -33.4311, lng: -70.6334, acc: 14, label: 'Providencia, CL' } },
    { folio: '015520', cliente: 'Torre Alameda', tecnico: 'Lubian Carmona', fecha: daysAgo(3), estado: 'firmado', facturacion: 'Facturado', monto: 540000, periodicity: 'Semestral', signer: 'Fernando Rivas', role: 'Gerente de Edificio', hash: demoHash('015520'), firmadoEn: daysAgoIso(3), ip: '190.44.11.201' },
    { folio: '015519', cliente: 'Parque Arauco', tecnico: 'A. Silva', fecha: daysAgo(5), estado: 'firmado', facturacion: 'Facturado', monto: 710000, periodicity: 'Semestral', signer: 'Carolina Muñoz', role: 'Facilities Manager', hash: demoHash('015519'), firmadoEn: daysAgoIso(5), ip: '190.44.12.33' },
    { folio: '015518', cliente: 'Hotel Bahía', tecnico: 'J. Fuentes', fecha: daysAgo(7), estado: 'observado', facturacion: 'Pendiente', monto: 295000, periodicity: 'Trimestral', signer: 'Andrés Pizarro', role: 'Administrador', hash: demoHash('015518'), firmadoEn: daysAgoIso(7), ip: '190.44.10.98' },
    { folio: '015517', cliente: 'Banco Estado', tecnico: 'M. Díaz', fecha: daysAgo(12), estado: 'firmado', facturacion: 'Facturado', monto: 455000, periodicity: 'Semestral', signer: 'Marcela Soto', role: 'Encargada de Sucursal', hash: demoHash('015517'), firmadoEn: daysAgoIso(12), ip: '190.44.12.19' },
    { folio: '015516', cliente: 'Universidad Central', tecnico: 'A. Silva', fecha: daysAgo(18), estado: 'firmado', facturacion: 'Pendiente', monto: 380000, periodicity: 'Semestral', signer: 'Jorge Valdés', role: 'Director de Infraestructura', hash: demoHash('015516'), firmadoEn: daysAgoIso(18), ip: '190.44.11.77' },
    { folio: '015515', cliente: 'Costanera Center', tecnico: 'Lubian Carmona', fecha: daysAgo(24), estado: 'firmado', facturacion: 'Facturado', monto: 820000, periodicity: 'Mensual', signer: 'Isabel Fuentes', role: 'Property Manager', hash: demoHash('015515'), firmadoEn: daysAgoIso(24), ip: '190.44.12.55' },
    { folio: '015514', cliente: 'Aeropuerto SCL', tecnico: 'J. Fuentes', fecha: daysAgo(31), estado: 'firmado', facturacion: 'Facturado', monto: 1250000, periodicity: 'Mensual', signer: 'Patricio Lagos', role: 'Jefe de Mantención', hash: demoHash('015514'), firmadoEn: daysAgoIso(31), ip: '190.44.12.90' },
    { folio: '015513', cliente: 'Municipalidad de Ñuñoa', tecnico: 'M. Díaz', fecha: daysAgo(41), estado: 'firmado', facturacion: 'Pendiente', monto: 410000, periodicity: 'Semestral', signer: 'Verónica Rojas', role: 'Administradora Municipal', hash: demoHash('015513'), firmadoEn: daysAgoIso(41), ip: '190.44.11.140' },
    { folio: '015512', cliente: 'Edificio Apoquindo 3000', tecnico: 'A. Silva', fecha: daysAgo(48), estado: 'firmado', facturacion: 'Facturado', monto: 360000, periodicity: 'Semestral', signer: 'Luis Herrera', role: 'Administrador', hash: demoHash('015512'), firmadoEn: daysAgoIso(48), ip: '190.44.12.11' },
    { folio: '015511', cliente: 'Data Center Quilicura', tecnico: 'Lubian Carmona', fecha: daysAgo(62), estado: 'firmado', facturacion: 'Facturado', monto: 980000, periodicity: 'Trimestral', signer: 'Andrea Vidal', role: 'Data Center Manager', hash: demoHash('015511'), firmadoEn: daysAgoIso(62), ip: '190.44.12.77' },
    { folio: '015510', cliente: 'Colegio San Ignacio', tecnico: 'J. Fuentes', fecha: daysAgo(75), estado: 'observado', facturacion: 'Pendiente', monto: 330000, periodicity: 'Semestral', signer: 'Mónica Vega', role: 'Rectora', hash: demoHash('015510'), firmadoEn: daysAgoIso(75), ip: '190.44.10.31' },
    { folio: '015509', cliente: 'Centro Médico Las Condes', tecnico: 'M. Díaz', fecha: daysAgo(95), estado: 'firmado', facturacion: 'Facturado', monto: 475000, periodicity: 'Semestral', signer: 'Roberto Espinoza', role: 'Director Médico', hash: demoHash('015509'), firmadoEn: daysAgoIso(95), ip: '190.44.12.44' },
    { folio: '015508', cliente: 'Bodegas Renca', tecnico: 'A. Silva', fecha: daysAgo(120), estado: 'firmado', facturacion: 'Facturado', monto: 520000, periodicity: 'Trimestral', signer: 'Claudio Pérez', role: 'Jefe de Logística', hash: demoHash('015508'), firmadoEn: daysAgoIso(120), ip: '190.44.11.90' },
    { folio: '015507', cliente: 'Estadio Nacional', tecnico: 'Lubian Carmona', fecha: daysAgo(150), estado: 'firmado', facturacion: 'Facturado', monto: 890000, periodicity: 'Semestral', signer: 'Camila Torres', role: 'Administradora', hash: demoHash('015507'), firmadoEn: daysAgoIso(150), ip: '190.44.12.23' }
  ]);

  const saveOrders = () => {
    if (writeJSON(STORE.orders, state.orders)) return true;
    // Cuota de localStorage llena: se conserva el detalle de los informes más
    // recientes y el resto se vuelve a cargar desde la nube al abrirlo.
    const slim = state.orders.map((order, index) => (index < 5 ? order : { ...order, report: null, signature: null }));
    return writeJSON(STORE.orders, slim);
  };

  /* Informes que no pudieron subirse a Firestore: se reintentan al volver la red. */
  const reportCloudPayload = (order) => ({
    folio: order.folio,
    form: (order.report && order.report.form) || order.form || {},
    matrix: (order.report && order.report.matrix) || order.matrix || { floors: [], cells: {} },
    signature: order.signature || null,
    hash: order.hash || '',
    utc: order.firmadoEn || order.utc || new Date().toISOString(),
    gps: order.gps || null,
    tecnico: order.tecnico || (order.report && order.report.form && order.report.form.tecnico) || '',
    estado: order.estado || 'firmado',
    monto: Number(order.monto) || 0
  });

  const readPendingReports = () => {
    const list = readJSON(STORE.pendingReports, []);
    return Array.isArray(list) ? list : [];
  };

  const queuePendingReport = (payload) => {
    if (!payload || !payload.folio) return;
    const list = readPendingReports().filter((item) => item && item.folio !== payload.folio);
    writeJSON(STORE.pendingReports, [payload, ...list].slice(0, 30));
  };

  const removePendingReport = (folio) => {
    const list = readPendingReports().filter((item) => item && item.folio !== folio);
    writeJSON(STORE.pendingReports, list);
  };

  const rememberFolio = (folio) => {
    const value = Number(String(folio || '').replace(/\D/g, ''));
    if (!Number.isFinite(value) || value <= 0) return;
    const seen = Number(localStorage.getItem(STORE.folioMax) || 0);
    const counter = Number(localStorage.getItem('diebold.folio.counter') || 0);
    if (value > seen) localStorage.setItem(STORE.folioMax, String(value));
    if (value > counter) localStorage.setItem('diebold.folio.counter', String(value));
  };

  const flushPendingReports = async () => {
    if (isOffline() || !state.cloudEnabled || !window.DieboldFirebase || !window.DieboldFirebase.ready()) return 0;
    const list = readPendingReports();
    if (!list.length) return 0;
    const remaining = [];
    let sent = 0;
    for (const payload of list) {
      const ok = await withTimeout(
        window.DieboldFirebase.saveReport(payload).then(() => true).catch(() => false),
        5000,
        false
      );
      if (ok) {
        sent += 1;
        rememberFolio(payload.folio);
      } else remaining.push(payload);
    }
    writeJSON(STORE.pendingReports, remaining);
    return sent;
  };

  const updateSyncBadge = () => {
    const badge = $('#syncPendingBadge');
    if (!badge) return;
    const count = readPendingReports().length;
    badge.hidden = count === 0;
    badge.textContent = String(count);
    const button = $('#btnSyncOrders');
    if (button) button.title = count
      ? `${count} informe${count === 1 ? '' : 's'} pendiente${count === 1 ? '' : 's'} de subir`
      : 'Todo sincronizado con la nube';
  };

  const flushWithFeedback = async () => {
    if (isOffline()) return 0;
    const sent = await flushPendingReports();
    updateSyncBadge();
    if (sent) {
      toast('success', 'Informes sincronizados', `${sent} informe${sent === 1 ? '' : 's'} enviado${sent === 1 ? '' : 's'} a la nube.`);
      if (state.screen === 'dashboard') refreshOrdersFromCloud();
      if (state.screen === 'offline') renderQueue();
    }
    return sent;
  };

  const syncReportInBackground = (cloudPayload, folio) => {
    if (isOffline() || !state.cloudEnabled || !window.DieboldFirebase || !window.DieboldFirebase.ready()) {
      queuePendingReport(cloudPayload);
      return;
    }
    let late = false;
    const watchdog = setTimeout(() => {
      late = true;
      queuePendingReport(cloudPayload);
      toast('info', 'Guardado local', 'El informe se sincronizará cuando la conexión lo permita.');
    }, 8000);
    window.DieboldFirebase.saveReport(cloudPayload).then(() => {
      clearTimeout(watchdog);
      removePendingReport(folio);
      if (!late) toast('success', 'Sincronizado', 'El informe se guardó en la nube.');
    }).catch((error) => {
      clearTimeout(watchdog);
      console.error('Cloud save error:', error);
      queuePendingReport(cloudPayload);
      toast('info', 'Guardado local', 'El informe se sincronizará cuando vuelva la conexión.');
    });
  };

  const initOrders = () => {
    const saved = readJSON(STORE.orders);
    state.orders = Array.isArray(saved) && saved.length ? saved : seedOrders();
    if (!Array.isArray(saved) || !saved.length) saveOrders();
  };

  const getOrder = (folio) => state.orders.find((order) => order.folio === folio);

  /* ------------------------------ Router ------------------------------ */
  const navButtons = () => $$('.nav__item, .bottom-nav__item');

  const closeSidebar = () => {
    const sidebar = $('#sidebar');
    const overlay = $('#sidebarOverlay');
    const menuBtn = $('#menuBtn');
    if (!sidebar) return;
    sidebar.classList.remove('is-open');
    if (overlay) overlay.hidden = true;
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
  };

  const openSidebar = () => {
    const sidebar = $('#sidebar');
    const overlay = $('#sidebarOverlay');
    const menuBtn = $('#menuBtn');
    sidebar.classList.add('is-open');
    overlay.hidden = false;
    menuBtn.setAttribute('aria-expanded', 'true');
  };

  const go = (screen, options = {}) => {
    if (!TITLES[screen]) screen = 'login';
    if (!state.user && screen !== 'login') {
      screen = 'login';
      if (!options.silent) toast('info', 'Acceso restringido', 'Inicie sesión para continuar con la inspección.');
    }
    if (state.user && screen === 'login' && !options.allowLogin) {
      toast('info', 'Sesión activa', 'Ya se encuentra autenticado como ' + state.user.email + '.');
      return;
    }

    state.screen = screen;
    $$('.screen').forEach((section) => section.classList.toggle('is-active', section.dataset.screen === screen));
    navButtons().forEach((btn) => {
      const active = btn.dataset.screen === screen;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    const title = TITLES[screen];
    $('#pageTitle').textContent = title;
    document.title = `${title} · Diebold Inspector`;

    if (!options.fromHash) {
      try { history.pushState({ screen }, '', '#' + screen); } catch { /* noop */ }
    }

    if (screen === 'dashboard') {
      renderDashboard();
      refreshOrdersFromCloud();
    }
    if (screen === 'offline') { renderQueue(); updateVaultStats(); }
    if (screen === 'firma') {
      // Se actualiza de forma síncrona para que el resumen no dependa del
      // ciclo de animación (importante en pestañas en segundo plano).
      updateFirmaSummary();
      updateHashUI();
      setOtpEnabled(state.otpEnabled);
      requestAnimationFrame(() => { fitCanvas(); });
    }
    if (screen === 'pauta') {
      if (state.user) state.form.tecnico = state.user.name;
      updateSaveStamp();
      updateMatrixSummary();
      setFormLocked(state.formLocked);
    }

    window.scrollTo(0, 0);
    closeSidebar();
  };

  /* ------------------------------ User / login ------------------------------ */
  const renderUser = () => {
    if (!state.user) return;
    const initials = state.user.name.split(' ').map((part) => part[0]).slice(0, 2).join('');
    $('#sideAvatar').textContent = initials;
    $('#topAvatar').textContent = initials;
    $('#sideUserName').textContent = state.user.name;
    $('#sideUserMail').textContent = state.user.email;
    $('#topAvatar').title = `${state.user.name} — ${state.user.role}`;
  };

  const applyRoleVisibility = () => {
    const isAdmin = !!(state.user && isAdminUser(state.user.email));
    $$('[data-admin-only]').forEach((el) => {
      el.hidden = !isAdmin;
    });
  };

  const setLoginFieldError = (name, invalid, message) => {
    const wrap = $(`#loginForm [data-field="${name}"]`);
    if (!wrap) return;
    wrap.classList.toggle('is-invalid', invalid);
    const error = wrap.querySelector('.field__error');
    if (error) {
      if (message) error.textContent = message;
      error.hidden = !invalid;
    }
    const input = wrap.querySelector('input');
    if (input) input.setAttribute('aria-invalid', invalid ? 'true' : 'false');
  };

  const setLoginLoading = (loading) => {
    const btn = $('#loginSubmit');
    if (!btn) return;
    btn.disabled = loading;
    btn.innerHTML = loading
      ? '<svg class="icon" style="animation:spin 1s linear infinite"><use href="#i-refresh"/></svg><span>Verificando credenciales…</span>'
      : '<span>Iniciar sesión</span><svg class="icon"><use href="#i-arrow-right"/></svg>';
  };

  const isAdminUser = (email) => /guillermo\.carrillo/i.test(String(email || ''));

  const resolveRole = (email) => isAdminUser(email) ? 'Administrador' : 'Técnico certificado';

  const loginSuccess = (user) => {
    const resolved = user || { email: DEMO.email, name: 'Lubian Carmona', role: resolveRole(DEMO.email) };
    if (!resolved.role) resolved.role = resolveRole(resolved.email);
    state.user = resolved;
    // Restaura el borrador más reciente si existe; si no, carga el primer cliente.
    const savedDraft = readDrafts()[0] || readJSON(STORE.draft);
    if (savedDraft && savedDraft.form) {
      state.form = { ...BASE_FORM, ...savedDraft.form, tecnico: resolved.name };
      if (savedDraft.matrix) state.matrix = normalizeMatrix(savedDraft.matrix);
      state.activeDraftId = savedDraft.id || null;
      state.lastSaved = savedDraft.updatedAt || null;
      toast('info', 'Borrador restaurado', 'Continúas donde lo dejaste.');
    } else {
      state.form = { ...BASE_FORM, tecnico: resolved.name };
      if (CLIENTS_INFO.length) {
        const c = CLIENTS_INFO[0];
        state.form = { ...state.form, ...c.data, tecnico: resolved.name };
      }
      const floors = [...DEFAULT_FLOORS];
      state.matrix = { floors, cells: emptyCells(floors) };
      state.activeDraftId = null;
      state.lastSaved = null;
    }
    state.formLocked = false;
    state.lastAutoObs = buildAutoObs();
    renderUser();
    applyRoleVisibility();
    setFormLocked(false);
    document.body.classList.remove('is-guest');
    $('#loginError').hidden = true;
    $('#loginForm').reset();
    $('#loginEmail').value = state.user.email;
    $('#loginPassword').value = '';
    try { history.replaceState({ screen: 'pauta' }, '', '#pauta'); } catch { /* noop */ }
    go('pauta', { fromHash: true });
  };

  const handleLogin = (event) => {
    event.preventDefault();
    const emailEl = $('#loginEmail');
    const passwordEl = $('#loginPassword');
    const email = (emailEl.value || '').trim();
    const password = passwordEl.value || '';

    if (state.cloudEnabled) {
      (async () => {
        setLoginLoading(true);
        try {
          const credential = await window.DieboldFirebase.signIn(email, password);
          const firebaseUser = credential.user;
          loginSuccess({
            email: firebaseUser.email,
            name: firebaseUser.displayName || firebaseUser.email,
            role: 'Técnico certificado'
          });
        } catch (error) {
          setLoginLoading(false);
          console.error('Firebase login error:', error);
          const alert = $('#loginError');
          const text = $('#loginErrorText');
          const code = (error && error.code) || '';
          const messages = {
            'auth/invalid-email': 'El correo ingresado no tiene un formato válido.',
            'auth/user-not-found': 'No existe una cuenta con ese correo en Firebase.',
            'auth/wrong-password': 'La contraseña no es correcta para ese correo.',
            'auth/invalid-credential': 'Correo o contraseña incorrectos.',
            'auth/invalid-login-credentials': 'Correo o contraseña incorrectos.',
            'auth/user-disabled': 'La cuenta está deshabilitada en Firebase.',
            'auth/too-many-requests': 'Demasiados intentos. Espere unos minutos o restablezca la contraseña.',
            'auth/network-request-failed': 'Sin conexión a internet o Firebase no responde.',
            'auth/operation-not-allowed': 'El acceso con correo y contraseña no está habilitado en Firebase.',
            'auth/api-key-not-valid': 'La configuración de Firebase no es válida para este dominio.'
          };
          if (alert) alert.hidden = false;
          if (text) {
            text.textContent = messages[code] || `No fue posible iniciar sesión${code ? ` (${code})` : ' con Firebase'}.`;
          }
          state.attempts += 1;
          shake(alert);
        }
      })();
      return;
    }

    // Modo demo local
    const valid = email === DEMO.email && password === DEMO.password;
    if (!valid) {
      state.attempts += 1;
      const alert = $('#loginError');
      const text = $('#loginErrorText');
      if (alert) alert.hidden = false;
      if (text) text.textContent = state.attempts >= 3
        ? 'Demasiados intentos. Revise las credenciales demo.'
        : 'Verifique su correo y contraseña.';
      shake(alert);
      setLoginLoading(false);
      return;
    }
    setLoginLoading(true);
    setTimeout(() => {
      setLoginLoading(false);
      loginSuccess();
    }, 650);
  };

  const bindLogin = () => {
    $('#loginForm').addEventListener('submit', handleLogin);

    $('#togglePassword').addEventListener('click', () => {
      const input = $('#loginPassword');
      const btn = $('#togglePassword');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(show));
      btn.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
      btn.innerHTML = `<svg class="icon"><use href="#${show ? 'i-eye-off' : 'i-eye'}"/></svg>`;
      input.focus();
    });

    $('#demoFill')?.addEventListener('click', () => {
      $('#loginEmail').value = DEMO.email;
      $('#loginPassword').value = DEMO.password;
      setLoginFieldError('email', false);
      setLoginFieldError('password', false);
      $('#loginError').hidden = true;
      $('#loginForm').requestSubmit();
    });

    $('#forgotLink').addEventListener('click', () => {
      toast('info', 'Recuperación de acceso', 'Solicite el restablecimiento a soporte@diebold.cl o al +56 996309726.');
    });

    ['loginEmail', 'loginPassword'].forEach((id) => {
      $('#' + id).addEventListener('input', () => {
        const name = id === 'loginEmail' ? 'email' : 'password';
        setLoginFieldError(name, false);
      });
    });
  };

  const bindUser = () => {
    $('#btnLogout').addEventListener('click', () => {
      if (state.cloudEnabled && window.DieboldFirebase) {
        window.DieboldFirebase.signOut().catch(() => { });
      }
      state.user = null;
      state.otpVerified = false;
      applyRoleVisibility();
      document.body.classList.add('is-guest');
      closeSidebar();
      $('#loginPassword').value = '';
      $('#loginError').hidden = true;
      go('login', { allowLogin: true });
      toast('info', 'Sesión cerrada', 'Sus borradores permanecen cifrados en este dispositivo.');
    });

    $('#menuBtn').addEventListener('click', openSidebar);
    $('#closeSidebar').addEventListener('click', closeSidebar);
    $('#sidebarOverlay').addEventListener('click', closeSidebar);

    navButtons().forEach((btn) => btn.addEventListener('click', () => go(btn.dataset.screen)));
    $$('[data-goto]').forEach((btn) => btn.addEventListener('click', () => go(btn.dataset.goto)));

    window.addEventListener('popstate', (event) => {
      const target = (event.state && event.state.screen) || location.hash.replace('#', '') || 'login';
      go(target, { fromHash: true, silent: true });
    });
  };

  /* ------------------------------ Draft & pauta ------------------------------ */
  const readDrafts = () => {
    const list = readJSON(STORE.drafts);
    return Array.isArray(list) ? list.filter((draft) => draft && draft.id) : [];
  };

  const writeDrafts = (list) => {
    const sorted = [...list]
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 30);
    return writeJSON(STORE.drafts, sorted);
  };

  const draftLabel = (draft) => (draft.form && draft.form.cliente) || draft.cliente || 'Informe sin cliente';

  const draftMeta = (draft) => {
    const parts = [];
    const tecnico = (draft.form && draft.form.tecnico) || draft.tecnico;
    const fecha = (draft.form && draft.form.fecha) || draft.fecha;
    if (tecnico) parts.push(tecnico);
    if (fecha) parts.push(fecha);
    if (draft.folio) parts.push(`Folio ${draft.folio}`);
    return parts.join(' · ');
  };

  const saveDraft = (notify = false) => {
    const now = Date.now();
    if (!state.activeDraftId) state.activeDraftId = `draft-${now.toString(36)}`;
    const payload = {
      id: state.activeDraftId,
      cliente: state.form.cliente || '',
      tecnico: state.form.tecnico || '',
      fecha: state.form.fecha || '',
      folio: state.currentReportFolio || '',
      updatedAt: now,
      form: clone(state.form),
      matrix: clone(state.matrix)
    };
    const ok = writeDrafts([payload, ...readDrafts().filter((draft) => draft.id !== payload.id)]);
    const legacyOk = writeJSON(STORE.draft, payload);
    if (!ok && !legacyOk) {
      toast('error', 'No fue posible guardar', 'El almacenamiento local está lleno.');
      return;
    }
    state.lastSaved = now;
    updateSaveStamp();
    if (notify) toast('success', 'Borrador guardado', 'Puede reabrirlo desde “Ver informes guardados”.');
  };

  const scheduleSave = debounce(() => saveDraft(false), 550);

  const applyDraft = (draft) => {
    if (!draft) return false;
    if (draft.form && typeof draft.form === 'object') state.form = { ...BASE_FORM, ...draft.form };
    if (draft.matrix) state.matrix = normalizeMatrix(draft.matrix);
    state.activeDraftId = draft.id || null;
    state.lastSaved = draft.updatedAt || null;
    state.formLocked = false;
    return true;
  };

  const restoreDraft = () => {
    const drafts = readDrafts();
    const legacy = readJSON(STORE.draft);
    if (legacy && legacy.form) {
      const legacyId = legacy.id || `draft-${(legacy.updatedAt || Date.now()).toString(36)}`;
      if (!drafts.some((draft) => draft.id === legacyId)) {
        const migrated = { ...legacy, id: legacyId };
        writeDrafts([migrated, ...drafts]);
        drafts.push(migrated);
      }
    }
    const saved = drafts.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null;
    if (!saved) return;
    applyDraft(saved);
    toast('info', 'Borrador restaurado', 'Continúas donde lo dejaste.');
  };

  const openDraftById = (id) => {
    const draft = readDrafts().find((item) => item.id === id);
    if (!draft) return;
    applyDraft(draft);
    if (state.user) state.form.tecnico = state.user.name;
    closeModal($('#draftsModal'));
    renderPautaForm();
    renderMatrix();
    setFormLocked(false);
    updateSaveStamp();
    updateFirmaSummary();
    go('pauta');
    toast('success', 'Informe abierto', `Continúe el llenado de ${draftLabel(draft)}.`);
  };

  const deleteDraft = (id) => {
    writeDrafts(readDrafts().filter((draft) => draft.id !== id));
    if (state.activeDraftId === id) state.activeDraftId = null;
    try {
      const legacy = readJSON(STORE.draft);
      if (legacy && legacy.id === id) localStorage.removeItem(STORE.draft);
    } catch { /* noop */ }
    openDraftsPicker();
    toast('info', 'Borrador eliminado', 'El informe guardado fue eliminado.');
  };

  const openDraftsPicker = () => {
    const list = $('#draftsList');
    if (!list) return;
    const drafts = readDrafts();
    if (!drafts.length) {
      list.innerHTML = '<div class="drafts-empty">Aún no hay informes guardados. Use “Guardar borrador” para guardar el avance y reabrirlo más tarde.</div>';
    } else {
      list.innerHTML = drafts.map((draft) => `
        <div class="draft-item${draft.id === state.activeDraftId ? ' is-active' : ''}">
          <div class="draft-item__body">
            <div class="draft-item__name">${escapeHTML(draftLabel(draft))}</div>
            <div class="draft-item__meta">${escapeHTML(draftMeta(draft))}</div>
            <div class="draft-item__time">Guardado ${escapeHTML(relativeTime(draft.updatedAt || Date.now()))}</div>
          </div>
          <div class="draft-item__actions">
            <button class="btn btn--primary btn--sm" type="button" data-draft-open="${draft.id}">Abrir</button>
            <button class="icon-btn" type="button" data-draft-delete="${draft.id}" aria-label="Eliminar borrador">
              <svg class="icon"><use href="#i-trash"/></svg>
            </button>
          </div>
        </div>
      `).join('');
    }
    list.querySelectorAll('[data-draft-open]').forEach((btn) => {
      btn.addEventListener('click', () => openDraftById(btn.dataset.draftOpen));
    });
    list.querySelectorAll('[data-draft-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!window.confirm('¿Eliminar este informe guardado?')) return;
        deleteDraft(btn.dataset.draftDelete);
      });
    });
    openModal($('#draftsModal'));
  };

  const updateSaveStamp = () => {
    const el = $('#saveStamp');
    if (!el) return;
    const label = el.querySelector('span');
    if (!label) return;
    if (state.reportSigned) {
      label.textContent = 'Informe firmado · sellado con PKI';
      el.classList.remove('is-error');
    } else if (state.lastSaved) {
      label.textContent = `Borrador local cifrado · guardado ${relativeTime(state.lastSaved)}`;
      el.classList.remove('is-error');
    } else {
      const hasContent = Object.keys(state.form || {}).some((key) =>
        key !== 'tecnico' && String(state.form[key] ?? '').trim() !== ''
      ) || (state.matrix && (state.matrix.floors || []).some((_, i) =>
        (state.matrix.cells || {})[Object.keys(state.matrix.cells || {})[0]]?.[i]?.count > 0
      ));
      label.textContent = hasContent
        ? 'Borrador local cifrado · sin guardar'
        : 'Borrador local cifrado · listo para completar';
    }
  };

  const updateObsCount = () => {
    const counter = $('#obsCount');
    if (counter) counter.textContent = `${(state.form.observaciones || '').length} / 800`;
  };

  const updateAudioObsState = () => {
    const input = $('#f-audioObs');
    if (!input) return;
    // Ambas observaciones siempre disponibles para que el técnico escriba.
    input.disabled = false;
    const wrap = $('[data-field="audioObs"]');
    if (wrap) wrap.classList.remove('is-disabled');
    const counter = $('#audioObsCount');
    if (counter) counter.textContent = `${(state.form.audioObs || '').length} / 400`;
  };

  const renderPautaForm = () => {
    const form = $('#pautaForm');
    if (!form) return;
    $$('[name]', form).forEach((input) => {
      const value = state.form[input.name] ?? '';
      if (input.type === 'radio') input.checked = String(value) === input.value;
      else input.value = value;
    });
    const fecha = $('#f-fecha');
    if (fecha) fecha.max = isoDate();
    const fechaCierre = $('#f-fechaCierre');
    if (fechaCierre) {
      fechaCierre.max = isoDate();
      fechaCierre.min = state.form.fecha || '';
    }
    updateObsCount();
    updateAudioObsState();
    updateSaveStamp();
  };

  const setFieldError = (name, invalid, message) => {
    const wraps = $$(`[data-field="${name}"]`);
    wraps.forEach((wrap) => {
      if (wrap.closest('#loginForm')) return;
      wrap.classList.toggle('is-invalid', invalid);
      const error = wrap.querySelector('.field__error');
      if (error) {
        if (invalid && message) error.textContent = message;
        error.hidden = !invalid;
      }
      const input = wrap.querySelector('input, select, textarea');
      if (input) input.setAttribute('aria-invalid', invalid ? 'true' : 'false');
    });
  };

  const clearFieldError = (name) => {
    const wrap = $(`[data-field="${name}"]`);
    if (!wrap) return;
    wrap.classList.remove('is-invalid');
    const error = wrap.querySelector('.field__error');
    if (error) error.hidden = true;
    const input = wrap.querySelector('input, select, textarea');
    if (input) input.setAttribute('aria-invalid', 'false');
  };

  const handlePautaChange = (event) => {
    const target = event.target;
    if (!target || !target.name) return;
    if (target.type === 'radio') {
      if (!target.checked) return;
      state.form[target.name] = target.value;
    } else {
      state.form[target.name] = target.value;
    }
    clearFieldError(target.name);
    if (target.name === 'observaciones') updateObsCount();
    if (target.name === 'audioObs') {
      const counter = $('#audioObsCount');
      if (counter) counter.textContent = `${(state.form.audioObs || '').length} / 400`;
    }
    if (target.name === 'cliente' || target.name === 'fecha' || target.name === 'fechaCierre') {
      if (target.name === 'fecha') {
        const cierre = $('#f-fechaCierre');
        if (cierre) cierre.min = target.value || '';
      }
      // Validación cruzada de fechas (se muestra siempre).
      const f = String(state.form.fecha ?? '').trim();
      const c = String(state.form.fechaCierre ?? '').trim();
      if (f && c && c < f) {
        setFieldError('fechaCierre', true, 'La fecha de cierre no puede ser anterior a la fecha de inicio.');
      } else if (c) {
        setFieldError('fechaCierre', false, '');
      }
      if (!$('#pautaAlert').hidden) validatePauta(false);
    }
    scheduleSave();
  };

  const requiredPautaFields = [
    { name: 'cliente', label: 'Cliente / Edificio', message: 'Ingrese el cliente o edificio.' },
    { name: 'fecha', label: 'Fecha de inicio', message: 'Seleccione la fecha de inicio del servicio.' },
    { name: 'fechaCierre', label: 'Fecha de cierre', message: 'Seleccione la fecha de cierre del servicio.' },
    { name: 'periodicidad', label: 'Periodicidad', message: 'Seleccione la periodicidad.' },
    { name: 'descripcion', label: 'Descripción / Marca y modelo', message: 'Indique la marca y modelo del panel.' },
    { name: 'hwMmb', label: 'Versión de hardware MMB', message: 'Ingrese la versión de hardware MMB.' },
    { name: 'swMmb', label: 'Versión de software MMB', message: 'Ingrese la versión de software MMB.' },
    { name: 'panelMontado', label: 'El panel se encuentra bien montado', message: 'Seleccione una opción.' },
    { name: 'luces', label: 'Operatividad de luces', message: 'Seleccione una opción.' },
    { name: 'operatividad', label: 'Operatividad general', message: 'Seleccione la operatividad general.' }
  ];

  const validatePauta = (showUI = true) => {
    const missing = [];
    requiredPautaFields.forEach((field) => {
      const value = String(state.form[field.name] ?? '').trim();
      const invalid = !value;
      if (invalid) missing.push(field.label);
      if (showUI) setFieldError(field.name, invalid, field.message);
    });

    // La fecha de cierre no puede ser anterior a la fecha de inicio.
    const fecha = String(state.form.fecha ?? '').trim();
    const fechaCierre = String(state.form.fechaCierre ?? '').trim();
    const fechasInvalidas = Boolean(fecha && fechaCierre && fechaCierre < fecha);
    if (fechasInvalidas) {
      missing.push('Fecha de cierre');
      if (showUI) setFieldError('fechaCierre', true, 'La fecha de cierre no puede ser anterior a la fecha de inicio.');
    } else if (showUI && fechaCierre) {
      setFieldError('fechaCierre', false, '');
    }

    const ok = missing.length === 0;

    if (showUI) {
      const alert = $('#pautaAlert');
      const text = $('#pautaAlertText');
      if (!ok) {
        alert.hidden = false;
        const parts = [missing.slice(0, 3).join(', ') + (missing.length > 3 ? ` y ${missing.length - 3} más` : '')];
        text.textContent = `Complete ${missing.length} campo${missing.length === 1 ? '' : 's'}: ${parts.join(' · ')}.`;

        const firstWrap = requiredPautaFields
          .map((field) => ({ field, wrap: $(`[data-field="${field.name}"]`) }))
          .find(({ field, wrap }) => wrap && !String(state.form[field.name] ?? '').trim());
        if (firstWrap) {
          const control = firstWrap.wrap.querySelector('input:not([type="radio"]), select, textarea')
            || firstWrap.wrap.querySelector('input');
          if (control) {
            firstWrap.wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
            setTimeout(() => control.focus({ preventScroll: true }), 250);
          }
        }
        shake(alert);
      } else {
        alert.hidden = true;
      }
    }

    return { ok, missing };
  };

  const matrixTotals = () => {
    let floorDevices = 0, commonDevices = 0, remodel = 0, noaccess = 0, notest = 0;
    MATRIX_ROWS.forEach((row) => {
      if (row.countable === false) return;
      (state.matrix.cells[row.id] || []).forEach((cell, index) => {
        if (!cell) return;
        [
          { key: 'floor', sector: cell },
          { key: 'common', sector: cell.common || emptySector() }
        ].forEach(({ key, sector }) => {
          // Si el piso/área hereda un estado de "Puls. Manuales" (remodel/noaccess),
          // se muestra como identificación y NO se cuentan sus dispositivos.
          const inherited = (row.id !== 'pulsadores' && !row.select)
            ? floorControlState(index, key)
            : '';
          const stateValue = inherited || sector.state;
          if (stateValue === 'remodel') remodel += 1;
          else if (stateValue === 'noaccess') noaccess += 1;
          else if (stateValue === 'notest') notest += 1;
          else if (key === 'floor') floorDevices += sector.count || 0;
          else commonDevices += sector.count || 0;
        });
      });
    });
    return { devices: floorDevices + commonDevices, floorDevices, commonDevices, remodel, noaccess, notest };
  };

  const updateMatrixSummary = () => {
    if (!MATRIX_ROWS.length) return;
    const floors = state.matrix.floors;
    const { devices, commonDevices, remodel, noaccess, notest } = matrixTotals();
    const summary = $('#matrixSummary');
    if (summary) {
      summary.textContent = `${devices} dispositivo${devices === 1 ? '' : 's'} registrado${devices === 1 ? '' : 's'} · ${commonDevices} en áreas comunes · ${remodel} en remodelación · ${noaccess} sin facilidades de ingreso · ${notest} sin facilidades de prueba`;
    }
    const floorsCount = $('#floorsCount');
    if (floorsCount) floorsCount.textContent = `${floors.length} piso${floors.length === 1 ? '' : 's'}`;
  };

  const setFormLocked = (locked, options = {}) => {
    state.formLocked = locked;
    const form = $('#pautaForm');
    if (!form) return;
    $$('input, select, textarea', form).forEach((el) => {
      if (el.id === 'f-tecnico' || el.id === 'f-observaciones' || el.id === 'f-fecha' || el.id === 'f-fechaCierre') el.disabled = false;
      else el.disabled = locked;
    });
    $$('.segmented input', form).forEach((el) => { el.disabled = locked; });
    const label = $('#lockLabel');
    const btn = $('#btnToggleLock');
    if (label) label.textContent = locked ? 'Modificar datos del cliente' : 'Bloquear datos del cliente';
    if (btn) btn.classList.toggle('is-locked', locked);
    // Solo avisa cuando el usuario cambia el bloqueo manualmente, no en cada
    // inicio de sesión o navegación (evita las notificaciones invasivas).
    if (options.notify) {
      toast('info', locked ? 'Campos bloqueados' : 'Campos desbloqueados', locked
        ? 'Para editar, use el botón y la contraseña de 4 dígitos.'
        : 'Puede modificar los campos protegidos.');
    }
  };

  const toggleProtectedFields = () => {
    const pin = window.prompt('Ingrese la contraseña de 4 dígitos para editar los campos protegidos:');
    if (pin === null) return;
    if (pin !== FIELD_LOCK_PIN) {
      toast('error', 'Contraseña incorrecta', 'No se pudo modificar los campos protegidos.');
      return;
    }
    setFormLocked(!state.formLocked, { notify: true });
  };

  // Menús de estado abiertos (solo UI, no se persisten).
  const openStateMenus = new Set();
  const menuKey = (row, index, sector) => `${row}:${index}:${sector}`;

  const renderSectorCell = (row, index, sectorKey, cell) => {
    const floorName = state.matrix.floors[index];
    const sectorInfo = MATRIX_SECTORS.find((item) => item.key === sectorKey);
    const scope = sectorKey === 'common' ? `${floorName} · Área común` : floorName;
    const value = sectorOf(cell, sectorKey);

    // Si el piso (o área común) se marcó como "En remodelación" o
    // "Sin facilidades de ingreso" desde la fila "Puls. Manuales", todos los
    // dispositivos de ese piso/área heredan esa identificación y dejan de
    // ser editables individualmente.
    const inherited = (row.id !== 'pulsadores' && !row.select)
      ? floorControlState(index, sectorKey)
      : '';
    if (inherited) {
      const inheritedMeta = MATRIX_STATES[inherited];
      return `<td class="mx-td">
        <div class="mx-cell ${inheritedMeta.cls} is-inherited" data-row="${row.id}" data-floor="${index}" data-sector="${sectorKey}"
          role="group" aria-label="${escapeHTML(row.label)}, ${escapeHTML(scope)}: ${escapeHTML(inheritedMeta.label)} (heredado de Puls. Manuales)">
          <div class="mx-chip ${inheritedMeta.cls}" title="${escapeHTML(inheritedMeta.label)}">
            <button type="button" class="mx-chip__label" data-act="open"
              aria-label="${escapeHTML(row.label)}, ${escapeHTML(scope)}: ${escapeHTML(inheritedMeta.label)}. Heredado de Puls. Manuales.">${escapeHTML(inheritedMeta.chip || inheritedMeta.label)}</button>
            <button type="button" class="mx-chip__clear" data-act="clear" aria-label="Quitar identificación heredada de ${escapeHTML(row.label)}, ${escapeHTML(scope)}">
              <svg class="icon"><use href="#i-x"/></svg>
            </button>
          </div>
        </div>
      </td>`;
    }

    if (row.select) {
      const selected = row.options.some((option) => option.value === value.state) ? value.state : '';
      const optionsHtml = row.options.map((option) =>
        `<option value="${escapeHTML(option.value)}" ${selected === option.value ? 'selected' : ''}>${escapeHTML(option.label)}</option>`
      ).join('');
      const statusText = (row.options.find((option) => option.value === selected) || row.options[0]).label;
      return `<td class="mx-td">
        <div class="mx-cell ${selected ? 'has-selection' : 'is-zero'}" data-row="${row.id}" data-floor="${index}" data-sector="${sectorKey}"
          role="group" aria-label="${escapeHTML(row.label)}, ${escapeHTML(scope)}: ${escapeHTML(statusText)}">
          <select class="mx-select ${selected ? MATRIX_STATES[selected].cls : ''}" data-row="${row.id}" data-floor="${index}" data-sector="${sectorKey}"
            aria-label="${escapeHTML(row.label)}, ${escapeHTML(scope)}">${optionsHtml}</select>
        </div>
      </td>`;
    }

    const stateMeta = MATRIX_STATES[value.state];
    const isOpen = openStateMenus.has(menuKey(row.id, index, sectorKey));
    const cellClass = stateMeta ? stateMeta.cls : (value.count > 0 ? 'has-count' : 'is-zero');

    const stepper = `<div class="mx-stepper ${value.count ? 'has-value' : ''}">
      <button type="button" class="mx-step" data-act="dec"
        aria-label="Restar o marcar estado en ${escapeHTML(row.label)}, ${escapeHTML(scope)}"
        aria-expanded="${isOpen}">−</button>
      <output class="mx-count" aria-live="polite">${value.count}</output>
      <button type="button" class="mx-step" data-act="inc"
        aria-label="Sumar dispositivo en ${escapeHTML(row.label)}, ${escapeHTML(scope)}">+</button>
    </div>`;

    const chip = stateMeta
      ? `<div class="mx-chip ${stateMeta.cls}" title="${escapeHTML(stateMeta.label)}">
           <button type="button" class="mx-chip__label" data-act="open"
             aria-label="${escapeHTML(row.label)}, ${escapeHTML(scope)}: ${escapeHTML(stateMeta.label)}. Clic para cambiar el estado.">${escapeHTML(stateMeta.chip || stateMeta.label)}</button>
           <button type="button" class="mx-chip__clear" data-act="clear" aria-label="Quitar estado de ${escapeHTML(row.label)}, ${escapeHTML(scope)}">
             <svg class="icon"><use href="#i-x"/></svg>
           </button>
         </div>`
      : '';

    const menu = isOpen
      ? `<div class="mx-menu" role="group" aria-label="Estado de ${escapeHTML(scope)}">
           <div class="mx-menu__head">
             <span>${escapeHTML(sectorInfo.label)} · ${escapeHTML(floorName)}</span>
             <button type="button" class="mx-menu__close" data-act="close" aria-label="Cerrar opciones">
               <svg class="icon"><use href="#i-x"/></svg>
             </button>
           </div>
           ${stateKeysForRow(row).map((key) => {
        const meta = MATRIX_STATES[key];
        return `<button type="button"
               class="mx-opt ${value.state === key ? 'is-active' : ''}" data-state="${key}"
               data-row="${row.id}" data-floor="${index}" data-sector="${sectorKey}"
               aria-pressed="${value.state === key}">${escapeHTML(meta.label)}</button>`;
      }).join('')}
         </div>`
      : '';

    const statusText = stateMeta
      ? stateMeta.label
      : `${value.count} dispositivo${value.count === 1 ? '' : 's'}`;

    return `<td class="mx-td">
      <div class="mx-cell ${cellClass}" data-row="${row.id}" data-floor="${index}" data-sector="${sectorKey}"
        role="group" aria-label="${escapeHTML(row.label)}, ${escapeHTML(scope)}: ${escapeHTML(statusText)}">
        ${stepper}
        ${chip}
        ${menu}
      </div>
    </td>`;
  };

  const renderMatrix = () => {
    const head = $('#matrixHead');
    const body = $('#matrixBody');
    const foot = $('#matrixFoot');
    if (!head || !body || !foot) return;
    const floors = state.matrix.floors;

    head.innerHTML = `<tr class="matrix__floors">
      <th class="matrix__corner" scope="col" rowspan="2"><span><strong>DISP.</strong><small>SECTOR</small></span></th>
      ${floors.map((floor, index) => `<th scope="colgroup" colspan="${MATRIX_SECTORS.length}" class="matrix__floor">
        <input class="matrix-floor-input" type="text" value="${escapeHTML(floor)}" data-floor-index="${index}"
          aria-label="Nombre del piso ${index + 1}" maxlength="24" />
      </th>`).join('')}
    </tr>
    <tr class="matrix__sectors">
      ${floors.map(() => MATRIX_SECTORS.map((sector) => `<th scope="col" class="matrix__sector">${sector.abbr}</th>`).join('')).join('')}
    </tr>`;

    body.innerHTML = MATRIX_ROWS.map((row) => {
      const cells = state.matrix.cells[row.id] || [];
      return `<tr data-row="${row.id}">
        <th scope="row" title="${escapeHTML(row.label)}">${escapeHTML(row.label)}</th>
        ${cells.map((cell, index) =>
        MATRIX_SECTORS.map((sector) => renderSectorCell(row, index, sector.key, cell)).join('')
      ).join('')}
      </tr>`;
    }).join('');

    const totals = floors.map((_, index) => {
      let floorTotal = 0, commonTotal = 0;
      MATRIX_ROWS.forEach((row) => {
        const cell = (state.matrix.cells[row.id] || [])[index];
        if (!cell) return;
        floorTotal += cell.count || 0;
        commonTotal += (cell.common && cell.common.count) || 0;
      });
      return { floorTotal, commonTotal };
    });
    foot.innerHTML = `<tr><th scope="row">Total dispositivos</th>${totals.map((total) =>
      `<td class="${total.floorTotal ? 'is-full' : ''}">${total.floorTotal}</td>` +
      `<td class="${total.commonTotal ? 'is-full' : ''}">${total.commonTotal}</td>`).join('')}</tr>`;

    updateMatrixSummary();
  };

  const handleMatrixClick = (event) => {
    const cellEl = event.target.closest('.mx-cell');
    if (!cellEl) return;
    const { row, floor, sector: sectorKey } = cellEl.dataset;
    const index = Number(floor);
    const cell = (state.matrix.cells[row] || [])[index];
    if (!cell) return;

    // Las celdas heredadas de "Puls. Manuales" solo permiten quitar la
    // identificación del piso/área completa.
    const inherited = (row !== 'pulsadores') && floorControlState(index, sectorKey);
    if (inherited) {
      if (action === 'clear') {
        const controlCell = (state.matrix.cells.pulsadores || [])[index];
        const controlSector = sectorOf(controlCell, sectorKey);
        if (controlSector) {
          controlSector.state = '';
          controlSector.count = 0;
        }
        openStateMenus.delete(menuKey('pulsadores', index, sectorKey));
        renderMatrix();
        updateAudioObsState();
        scheduleSave();
        const fresh = $(`#matrixBody .mx-cell[data-row="pulsadores"][data-floor="${index}"][data-sector="${sectorKey}"] [data-act="dec"]`);
        if (fresh) fresh.focus({ preventScroll: true });
      }
      return;
    }

    const sector = sectorOf(cell, sectorKey);
    const key = menuKey(row, index, sectorKey);
    const action = (event.target.closest('[data-act]') || {}).dataset?.act;
    let focusAct = '';

    if (action === 'inc') {
      sector.state = '';
      sector.count = Math.min(999, sector.count + 1);
      openStateMenus.delete(key);
      focusAct = 'inc';
    } else if (action === 'dec' || action === 'open') {
      // Con el contador en 0 (o con un estado activo) el botón − despliega
      // las opciones "En remodelación" y "Sin facilidades de ingreso".
      if (action === 'dec' && sector.count > 0) {
        sector.count -= 1;
        sector.state = '';
        openStateMenus.delete(key);
        focusAct = 'dec';
      } else if (openStateMenus.has(key)) {
        openStateMenus.delete(key);
        focusAct = sector.state ? 'open' : 'dec';
      } else {
        openStateMenus.add(key);
        focusAct = 'opt';
      }
    } else if (action === 'clear') {
      sector.state = '';
      sector.count = 0;
      openStateMenus.delete(key);
      focusAct = 'dec';
    } else if (action === 'close') {
      openStateMenus.delete(key);
      focusAct = sector.state ? 'open' : 'dec';
    } else {
      const option = event.target.closest('.mx-opt');
      if (!option) return;
      const value = option.dataset.state;
      sector.state = sector.state === value ? '' : value;
      if (sector.state) sector.count = 0;
      openStateMenus.delete(key);
      focusAct = sector.state ? 'open' : 'dec';
    }

    renderMatrix();
    const cellAfter = $(`#matrixBody .mx-cell[data-row="${row}"][data-floor="${index}"][data-sector="${sectorKey}"]`);
    const target = cellAfter
      ? (focusAct === 'opt' ? cellAfter.querySelector('.mx-opt') : cellAfter.querySelector(`[data-act="${focusAct}"]`))
      : null;
    if (target) target.focus({ preventScroll: true });
    scheduleSave();
    syncAutoObs();
  };

  const handleMatrixChange = (event) => {
    const select = event.target.closest('.mx-select');
    if (!select) return;
    const rowId = select.dataset.row;
    const index = Number(select.dataset.floor);
    const sectorKey = select.dataset.sector;
    const cell = (state.matrix.cells[rowId] || [])[index];
    if (!cell) return;
    const sector = sectorOf(cell, sectorKey);
    sector.state = select.value;
    sector.count = 0;
    renderMatrix();
    updateAudioObsState();
    const fresh = $(`#matrixBody .mx-select[data-row="${rowId}"][data-floor="${index}"][data-sector="${sectorKey}"]`);
    if (fresh) fresh.focus({ preventScroll: true });
    scheduleSave();
  };

  const handleFloorNameInput = (event) => {
    const input = event.target.closest('.matrix-floor-input');
    if (!input) return;
    const index = Number(input.dataset.floorIndex);
    if (!Number.isInteger(index) || !state.matrix.floors[index]) return;
    state.matrix.floors[index] = input.value;
  };

  const handleFloorNameChange = (event) => {
    const input = event.target.closest('.matrix-floor-input');
    if (!input) return;
    const index = Number(input.dataset.floorIndex);
    if (!Number.isInteger(index) || !state.matrix.floors[index]) return;
    const value = input.value.trim() || `Piso ${index + 1}`;
    state.matrix.floors[index] = value;
    input.value = value;
    scheduleSave();
    syncAutoObs();
    toast('info', 'Piso actualizado', `La columna ahora se llama “${value}”.`);
  };

  const addFloor = () => {
    if (state.matrix.floors.length >= 24) {
      toast('info', 'Límite alcanzado', 'La matriz admite hasta 24 pisos.');
      return;
    }
    const nextNumber = state.matrix.floors.length + 1;
    state.matrix.floors.push(`Piso ${nextNumber}`);
    MATRIX_ROWS.forEach((row) => state.matrix.cells[row.id].push(emptyCell()));
    renderMatrix();
    scheduleSave();
    syncAutoObs();
    toast('success', 'Piso agregado', `Columna Piso ${nextNumber} disponible en la matriz.`);
  };

  const removeFloor = () => {
    if (state.matrix.floors.length <= 1) {
      toast('info', 'Mínimo de pisos', 'La matriz debe conservar al menos 1 piso.');
      return;
    }
    const removed = state.matrix.floors.pop();
    MATRIX_ROWS.forEach((row) => state.matrix.cells[row.id].pop());
    renderMatrix();
    scheduleSave();
    syncAutoObs();
    toast('info', 'Piso eliminado', `Se quitó la columna ${removed} y sus evaluaciones.`);
  };

  const loadClientInfo = (client) => {
    if (!client || !client.data) return;
    state.form = { ...BASE_FORM, ...state.form, ...client.data, tecnico: state.user ? state.user.name : (client.data.tecnico || 'Lubian Carmona') };
    renderPautaForm();
    const alert = $('#pautaAlert');
    if (alert) alert.hidden = true;
    requiredPautaFields.forEach((field) => clearFieldError(field.name));
    toast('success', 'Información cargada', `Se cargaron los datos de ${client.name}.`);
    closeModal($('#clientsModal'));
  };

  const openClientPicker = () => {
    const list = $('#clientsList');
    if (!list) return;
    list.innerHTML = CLIENTS_INFO.map((client) => `
      <div class="client-item">
        <div>
          <div class="client-item__name">${escapeHTML(client.name)}</div>
          <div class="client-item__meta">${escapeHTML(client.data.descripcion || '')}</div>
        </div>
        <button class="btn btn--primary btn--sm" type="button" data-client="${client.id}">Cargar</button>
      </div>
    `).join('');
    list.querySelectorAll('[data-client]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const client = CLIENTS_INFO.find((c) => c.id === btn.dataset.client);
        loadClientInfo(client);
      });
    });
    openModal($('#clientsModal'));
  };

  const fillDemoPauta = () => {
    const today = isoDate();
    state.form = {
      ...state.form,
      cliente: 'Edificio Corporativo Andes',
      fecha: today,
      fechaCierre: today,
      periodicidad: 'Semestral',
      tecnico: 'Lubian Carmona',
      descripcion: 'Notifier NFS-3030 — panel direccionable de 3 lazos',
      impresora: 'Keltron 90',
      hwMmb: 'V4.02',
      swMmb: 'V6.10',
      batCantidad: '2',
      batModelo: '12V 18Ah',
      batFecha: daysAgo(300),
      loops: '3',
      audio: '2',
      telefonos: '1',
      panelMontado: 'SI',
      luces: 'SI',
      ascensores: 'SI',
      aire: 'SI',
      presurizador: 'N/A',
      puertas: 'SI',
      operatividad: 'Operativo con observaciones',
      observaciones: 'Pisos 1 y 6 sin facilidades de ingreso y pisos 3 y 5 en remodelación; no fue posible inspeccionar esos sectores. Se recomienda reprogramar la visita. Baterías con 10 meses de uso, sin observaciones.'
    };

    state.matrix = buildDemoMatrix(state.matrix.floors);

    renderPautaForm();
    renderMatrix();
    const alert = $('#pautaAlert');
    if (alert) alert.hidden = true;
    requiredPautaFields.forEach((field) => clearFieldError(field.name));
    saveDraft(false);
    updateFirmaSummary();
    setFormLocked(true);
    toast('success', 'Datos de ejemplo cargados', 'Puede revisar la matriz y continuar con la firma.');
  };

  const bindPauta = () => {
    const form = $('#pautaForm');
    form.addEventListener('input', handlePautaChange);
    form.addEventListener('change', handlePautaChange);

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const result = validatePauta(true);
      if (!result.ok) {
        toast('error', 'Revise el formulario', 'Faltan campos obligatorios para guardar la pauta.');
        return;
      }
      saveDraft(false);
      setFormLocked(true);
      go('firma');
      toast('success', 'Pauta validada', 'Continúe con la firma del cliente y el código OTP.');
    });

    $('#matrixBody').addEventListener('click', handleMatrixClick);
    $('#matrixBody').addEventListener('change', handleMatrixChange);
    $('#matrixHead').addEventListener('input', handleFloorNameInput);
    $('#matrixHead').addEventListener('change', handleFloorNameChange);

    $('#btnAddFloor').addEventListener('click', addFloor);
    $('#btnRemoveFloor').addEventListener('click', removeFloor);
    $('#btnDraft')?.addEventListener('click', () => {
      saveDraft(true);
      updateFirmaSummary();
    });
    $('#btnPautaDemo')?.addEventListener('click', openClientPicker);

    $$('[data-action="save-draft"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        saveDraft(true);
        updateSaveStamp();
        updateFirmaSummary();
      });
    });

    $$('[data-action="show-drafts"]').forEach((btn) => {
      btn.addEventListener('click', openDraftsPicker);
    });

    $('#btnNewReport')?.addEventListener('click', () => {
      const hasContent = Object.keys(state.form || {}).some((key) =>
        key !== 'tecnico' && String(state.form[key] ?? '').trim() !== ''
      );
      if (hasContent && !window.confirm('¿Iniciar un informe nuevo? El borrador actual queda guardado en “Ver informes guardados”.')) return;
      if (hasContent) saveDraft(false);
      state.activeDraftId = null;
      try { localStorage.removeItem(STORE.draft); } catch { /* noop */ }
      state.form = { ...BASE_FORM, tecnico: state.user ? state.user.name : 'Lubian Carmona' };
      if (CLIENTS_INFO.length) {
        const c = CLIENTS_INFO[0];
        state.form = { ...state.form, ...c.data, tecnico: state.user ? state.user.name : (c.data.tecnico || 'Lubian Carmona') };
      }
      const floors = [...DEFAULT_FLOORS];
      state.matrix = { floors, cells: emptyCells(floors) };
      state.formLocked = false;
      state.lastSaved = null;
      state.lastAutoObs = buildAutoObs();
      renderPautaForm();
      renderMatrix();
      setFormLocked(false);
      updateSaveStamp();
      updateFirmaSummary();
      toast('success', 'Nuevo informe', 'Se inició un informe en blanco con los datos del cliente.');
    });

    $('#f-signerName').addEventListener('input', (event) => {
      state.form.signerName = event.target.value;
      clearFieldError('signerName');
      scheduleSave();
    });
    $('#f-signerRole').addEventListener('input', (event) => {
      state.form.signerRole = event.target.value;
      scheduleSave();
    });

    $$('[data-dismiss]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = $('#' + btn.dataset.dismiss);
        if (target) target.hidden = true;
      });
    });
  };

  /* ------------------------------ Signature ------------------------------ */
  let strokes = [];
  let currentStroke = null;
  let drawing = false;
  let canvasCtx = null;
  let canvasDpr = 1;

  const getCanvas = () => $('#signCanvas');
  const getPad = () => $('#signaturePad');

  const fitCanvas = () => {
    const canvas = getCanvas();
    const pad = getPad();
    if (!canvas || !pad) return;
    const rect = pad.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    canvasDpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * canvasDpr);
    canvas.height = Math.round(rect.height * canvasDpr);
    canvasCtx = canvas.getContext('2d');
    canvasCtx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
    canvasCtx.lineWidth = 2.3;
    canvasCtx.lineCap = 'round';
    canvasCtx.lineJoin = 'round';
    canvasCtx.strokeStyle = '#0a2540';
    redrawStrokes();
  };

  const clearCanvasPixels = () => {
    const canvas = getCanvas();
    if (!canvas || !canvasCtx) return;
    canvasCtx.save();
    canvasCtx.setTransform(1, 0, 0, 1, 0, 0);
    canvasCtx.clearRect(0, 0, canvas.width, canvas.height);
    canvasCtx.restore();
  };

  const drawStroke = (stroke) => {
    if (!canvasCtx || !stroke || !stroke.length) return;
    if (stroke.length === 1) {
      canvasCtx.beginPath();
      canvasCtx.arc(stroke[0].x, stroke[0].y, 1.4, 0, Math.PI * 2);
      canvasCtx.fillStyle = '#0a2540';
      canvasCtx.fill();
      return;
    }
    canvasCtx.beginPath();
    canvasCtx.moveTo(stroke[0].x, stroke[0].y);
    for (let i = 1; i < stroke.length - 1; i++) {
      const mid = { x: (stroke[i].x + stroke[i + 1].x) / 2, y: (stroke[i].y + stroke[i + 1].y) / 2 };
      canvasCtx.quadraticCurveTo(stroke[i].x, stroke[i].y, mid.x, mid.y);
    }
    const last = stroke[stroke.length - 1];
    canvasCtx.lineTo(last.x, last.y);
    canvasCtx.stroke();
  };

  const redrawStrokes = () => {
    clearCanvasPixels();
    strokes.forEach(drawStroke);
  };

  const canvasPoint = (event) => {
    const canvas = getCanvas();
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const updateSignatureUI = () => {
    const hasInk = strokes.length > 0;
    const pad = getPad();
    const status = $('#signStatus');
    const info = $('#signStrokeInfo');
    const undo = $('#btnUndoSign');
    const clear = $('#btnClearSign');
    const error = $('#signError');

    if (pad) {
      pad.classList.toggle('is-signed', hasInk);
      if (hasInk) pad.classList.remove('is-invalid');
    }
    if (status) {
      status.textContent = hasInk ? 'Firmada' : 'Sin firma';
      status.classList.toggle('pill--ok', hasInk);
      status.classList.toggle('pill--ghost', !hasInk);
    }
    if (info) info.textContent = `${strokes.length} trazo${strokes.length === 1 ? '' : 's'}`;
    if (undo) undo.disabled = !hasInk;
    if (clear) clear.disabled = !hasInk;
    if (hasInk && error) error.hidden = true;

    const canvas = getCanvas();
    if (hasInk && canvas && canvas.width > 0) {
      try { state.signature = canvas.toDataURL('image/png'); } catch { state.signature = null; }
    } else {
      state.signature = null;
    }
    updateFirmaSummary();
  };

  const endStroke = (event) => {
    if (!drawing) return;
    drawing = false;
    currentStroke = null;
    const canvas = getCanvas();
    if (canvas && event && canvas.hasPointerCapture && canvas.hasPointerCapture(event.pointerId)) {
      try { canvas.releasePointerCapture(event.pointerId); } catch { /* noop */ }
    }
    updateSignatureUI();
  };

  const bindSignature = () => {
    const canvas = getCanvas();
    if (!canvas) return;

    canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      fitCanvas();
      drawing = true;
      currentStroke = [canvasPoint(event)];
      strokes.push(currentStroke);
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(event.pointerId); } catch { /* noop */ }
      }
      redrawStrokes();
      getPad().classList.add('is-signed');
      getPad().classList.remove('is-invalid');
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!drawing || !currentStroke) return;
      event.preventDefault();
      const point = canvasPoint(event);
      const last = currentStroke[currentStroke.length - 1];
      if (Math.hypot(point.x - last.x, point.y - last.y) < 1.2) return;
      currentStroke.push(point);
      redrawStrokes();
    });

    canvas.addEventListener('pointerup', endStroke);
    canvas.addEventListener('pointercancel', endStroke);
    canvas.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse' && drawing) endStroke(event);
    });

    $('#btnUndoSign').addEventListener('click', () => {
      if (!strokes.length) return;
      strokes.pop();
      redrawStrokes();
      updateSignatureUI();
    });

    $('#btnClearSign').addEventListener('click', () => {
      strokes = [];
      clearCanvasPixels();
      updateSignatureUI();
      toast('info', 'Firma eliminada', 'Puede firmar nuevamente en el recuadro.');
    });

    window.addEventListener('resize', debounce(() => {
      if (state.screen === 'firma') fitCanvas();
      fitReportPreview();
    }, 180));

    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(debounce(() => {
        if (state.screen === 'firma') fitCanvas();
      }, 150));
      observer.observe(getPad());
    }
  };

  const showSignError = (show = true) => {
    const error = $('#signError');
    if (error) error.hidden = !show;
    const pad = getPad();
    if (pad) pad.classList.toggle('is-invalid', show);
    if (show) {
      pad.scrollIntoView({ behavior: 'smooth', block: 'center' });
      shake(pad);
    }
  };

  /* ------------------------------ OTP ------------------------------ */
  const otpInputs = () => $$('#otpInputs .otp-input');
  const getOtp = () => otpInputs().map((input) => input.value).join('');

  const updateOtpTimer = () => {
    const timer = $('#otpTimer');
    const resend = $('#btnResendOtp');
    if (!timer || !resend) return;
    if (state.otpSeconds > 0) {
      timer.textContent = `Puede reenviar en 00:${pad2(state.otpSeconds)}`;
      resend.disabled = true;
    } else {
      timer.textContent = '¿No recibió el código?';
      resend.disabled = false;
    }
  };

  const startOtpTimer = () => {
    state.otpSeconds = 30;
    updateOtpTimer();
    if (window.__otpTimer) clearInterval(window.__otpTimer);
    window.__otpTimer = setInterval(() => {
      if (state.otpSeconds <= 0) {
        clearInterval(window.__otpTimer);
        window.__otpTimer = null;
        updateOtpTimer();
        return;
      }
      state.otpSeconds -= 1;
      if (state.otpSeconds === 0) {
        clearInterval(window.__otpTimer);
        window.__otpTimer = null;
      }
      updateOtpTimer();
    }, 1000);
  };

  const showOtpError = (message = 'Código incorrecto. Intente nuevamente.') => {
    const error = $('#otpError');
    if (!error) return;
    error.innerHTML = `<svg class="icon"><use href="#i-alert"/></svg> ${escapeHTML(message)}`;
    error.hidden = false;
    shake($('#otpInputs'));
  };

  const setOtpVerified = (verified) => {
    state.otpVerified = verified;
    const inputs = otpInputs();
    const pill = $('#otpState');
    const button = $('#btnVerifyOtp');
    const group = $('#otpInputs');
    inputs.forEach((input) => {
      input.readOnly = verified;
      if (verified) input.classList.add('is-verified');
      else input.classList.remove('is-verified');
    });
    if (group) group.classList.toggle('is-verified', verified);
    if (pill) {
      pill.textContent = verified ? 'Validado' : 'Por validar';
      pill.classList.toggle('pill--ok', verified);
      pill.classList.toggle('pill--ghost', !verified);
    }
    if (button) {
      button.disabled = verified;
      button.classList.toggle('is-verified', verified);
      button.innerHTML = verified
        ? '<svg class="icon"><use href="#i-check"/></svg> Código validado'
        : '<svg class="icon"><use href="#i-shield"/></svg> Validar código';
    }
    if (verified) {
      const error = $('#otpError');
      if (error) error.hidden = true;
      toast('success', 'Identidad verificada', 'Código OTP validado correctamente.');
      updateFirmaSummary();
    }
  };

  const resetOtp = (silent = false) => {
    setOtpVerified(false);
    otpInputs().forEach((input) => { input.value = ''; });
    const error = $('#otpError');
    if (error) error.hidden = true;
    startOtpTimer();
    if (!silent) toast('info', 'Código reenviado', 'Se envió un nuevo OTP al +56 9 8421 7735.');
    const first = otpInputs()[0];
    if (first) first.focus();
  };

  const verifyOtp = () => {
    const code = getOtp();
    if (code.length < 6) {
      showOtpError('Ingrese los 6 dígitos del código.');
      return;
    }
    if (code === DEMO.otp) {
      setOtpVerified(true);
      if (window.__otpTimer) clearInterval(window.__otpTimer);
      const timer = $('#otpTimer');
      if (timer) timer.textContent = 'Código verificado';
      const resend = $('#btnResendOtp');
      if (resend) resend.disabled = false;
    } else {
      showOtpError();
      otpInputs().forEach((input) => { input.value = ''; });
      const first = otpInputs()[0];
      if (first) first.focus();
    }
  };

  const setOtpEnabled = (enabled) => {
    state.otpEnabled = enabled;
    const inputs = otpInputs();
    inputs.forEach((input) => { input.disabled = !enabled; });
    const verify = document.getElementById('btnVerifyOtp');
    if (verify) verify.disabled = !enabled;

    const resend = document.getElementById('btnResendOtp');
    if (resend && !enabled) resend.disabled = true;
    const box = document.getElementById('otpInputs');
    if (box) box.classList.toggle('is-disabled', !enabled);
    const btn = document.getElementById('btnToggleOtp');
    if (btn) {
      const label = btn.querySelector('span');
      if (label) label.textContent = enabled ? 'Deshabilitar OTP' : 'Habilitar OTP';
    }
    if (enabled) {
      resetOtp(true);
    } else {
      state.otpVerified = false;
      const timer = $('#otpTimer');
      if (timer) timer.textContent = 'Verificación OTP deshabilitada';
      const statePill = $('#otpState');
      if (statePill) {
        statePill.textContent = 'Deshabilitado';
        statePill.classList.remove('pill--ok');
        statePill.classList.add('pill--ghost');
      }
    }
  };

  const toggleOtpVerification = () => {
    if (state.otpEnabled) {
      const pin = window.prompt('Ingrese la contraseña de 4 dígitos para deshabilitar la verificación OTP:');
      if (pin === null) return;
      if (pin !== FIELD_LOCK_PIN) {
        toast('error', 'Contraseña incorrecta', 'No se pudo modificar la verificación OTP.');
        return;
      }
      setOtpEnabled(false);
      toast('info', 'OTP deshabilitado', 'La firma se podrá finalizar sin código OTP.');
    } else {
      const pin = window.prompt('Ingrese la contraseña de 4 dígitos para habilitar la verificación OTP:');
      if (pin === null) return;
      if (pin !== FIELD_LOCK_PIN) {
        toast('error', 'Contraseña incorrecta', 'No se pudo modificar la verificación OTP.');
        return;
      }
      setOtpEnabled(true);
      toast('success', 'OTP habilitado', 'La verificación por código está disponible.');
    }
  };

  const bindOtp = () => {
    const inputs = otpInputs();
    inputs.forEach((input, index) => {
      input.addEventListener('input', () => {
        const digits = input.value.replace(/\D/g, '');
        if (digits.length > 1) {
          digits.split('').forEach((digit, offset) => {
            const target = inputs[index + offset];
            if (target) target.value = digit;
          });
          const next = inputs[Math.min(index + digits.length, inputs.length - 1)];
          if (next) next.focus();
        } else {
          input.value = digits;
          if (digits && index < inputs.length - 1) inputs[index + 1].focus();
        }
        const error = $('#otpError');
        if (error) error.hidden = true;
        if (state.otpVerified) resetOtp(true);
        if (getOtp().length === 6) {
          setTimeout(() => {
            const active = document.activeElement;
            if (active && active.classList.contains('otp-input')) active.blur();
          }, 60);
        }
      });

      input.addEventListener('keydown', (event) => {
        if (event.key === 'Backspace' && !input.value && index > 0) {
          inputs[index - 1].focus();
        }
        if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); inputs[index - 1].focus(); }
        if (event.key === 'ArrowRight' && index < inputs.length - 1) { event.preventDefault(); inputs[index + 1].focus(); }
      });
    });

    $('#otpInputs').addEventListener('paste', (event) => {
      const text = (event.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').slice(0, 6);
      if (!text) return;
      event.preventDefault();
      inputs.forEach((input) => { input.value = ''; });
      text.split('').forEach((digit, index) => { if (inputs[index]) inputs[index].value = digit; });
      const next = inputs[Math.min(text.length, inputs.length - 1)];
      if (next) next.focus();
    });

    $('#btnVerifyOtp').addEventListener('click', verifyOtp);
    $('#btnResendOtp').addEventListener('click', () => resetOtp(false));
    $('#btnToggleOtp')?.addEventListener('click', toggleOtpVerification);
  };

  /* ------------------------------ Metadata / hash ------------------------------ */
  const updateClock = () => {
    const el = $('#metaUtc');
    if (!el) return;
    if (state.signedAt) {
      el.textContent = isoUtc(new Date(state.signedAt));
      return;
    }
    el.textContent = isoUtc(new Date());
  };

  const renderGps = () => {
    const gps = state.gps;
    const value = $('#metaGps');
    const note = $('#metaGpsNote');
    if (value) value.textContent = `${gps.lat.toFixed(4)}, ${gps.lng.toFixed(4)}`;
    if (note) note.textContent = `${gps.label} · precisión ±${gps.acc} m${gps.simulated ? ' · simulado' : ''}`;
  };

  const renderDevice = () => {
    const el = $('#metaDevice');
    if (!el) return;
    const ua = navigator.userAgent;
    let label = 'Navegador corporativo';
    if (/iPhone|iPad|iPod/i.test(ua)) label = 'iOS · Safari';
    else if (/Android/i.test(ua)) label = 'Android · Chrome';
    else if (/Macintosh|Mac OS X/i.test(ua)) label = 'macOS · Navegador';
    else if (/Windows/i.test(ua)) label = 'Windows · Navegador';
    el.textContent = label;
  };

  const requestGps = () => {
    if (!navigator.geolocation) {
      toast('error', 'GPS no disponible', 'El navegador no expone geolocalización. Se mantiene la ubicación simulada.');
      return;
    }
    const button = $('#btnGps');
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<svg class="icon" style="animation:spin 1s linear infinite"><use href="#i-refresh"/></svg> Obteniendo…';
    navigator.geolocation.getCurrentPosition(
      (position) => {
        state.gps = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          acc: Math.max(3, Math.round(position.coords.accuracy || 10)),
          label: 'Ubicación verificada',
          simulated: false
        };
        renderGps();
        button.disabled = false;
        button.innerHTML = original;
        toast('success', 'Ubicación actualizada', 'Coordenadas GPS incorporadas a los metadatos de firma.');
      },
      () => {
        button.disabled = false;
        button.innerHTML = original;
        toast('info', 'Ubicación simulada', 'No fue posible acceder al GPS. Se conserva la ubicación de Santiago.');
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 0 }
    );
  };

  const updateHashUI = () => {
    const code = $('#metaHash');
    const pill = $('#hashState');
    if (code) code.textContent = state.hash || 'Se calculará al finalizar el informe';
    if (pill) {
      pill.textContent = state.hash ? 'Verificado' : 'Pendiente';
      pill.classList.toggle('pill--ok', Boolean(state.hash));
      pill.classList.toggle('pill--ghost', !state.hash);
    }
  };

  const updateFirmaSummary = () => {
    const floors = state.matrix.floors;
    const { devices, commonDevices, remodel, noaccess, notest } = matrixTotals();
    let evaluatedFloors = 0;
    floors.forEach((_, index) => {
      const hasValue = MATRIX_ROWS.some((row) => isCellFilled((state.matrix.cells[row.id] || [])[index]));
      if (hasValue) evaluatedFloors += 1;
    });

    const set = (id, value) => { const el = $('#' + id); if (el) el.textContent = value; };
    set('sumCliente', state.form.cliente || 'Sin completar');
    set('sumPisos', String(evaluatedFloors));
    set('sumDispositivos', String(devices));
    set('sumCommon', String(commonDevices));
    set('sumRemodel', String(remodel));
    set('sumNoAccess', String(noaccess));
    set('sumNotest', String(notest));

    const estado = $('#sumEstado');
    if (estado) {
      const signed = state.reportSigned;
      estado.textContent = signed ? 'Firmado' : 'Borrador';
      estado.classList.toggle('pill--ok', signed);
      estado.classList.toggle('pill--draft', !signed);
    }
    const draft = $('#draftState');
    if (draft) {
      draft.innerHTML = state.reportSigned
        ? '<span class="pill__dot"></span> Firmado'
        : '<span class="pill__dot"></span> Borrador';
      draft.classList.toggle('pill--ok', state.reportSigned);
      draft.classList.toggle('pill--draft', !state.reportSigned);
    }
  };

  /* ------------------------------ Finalize ------------------------------ */
  const sha256 = async (text) => {
    try {
      const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(buffer)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
    } catch {
      return demoHash(text);
    }
  };

  const allocateNextFolio = async () => {
    // Prototipo: contador local. En producción se reemplaza por una
    // transacción en Firestore/Realtime Database para garantizar folios
    // consecutivos entre todos los dispositivos.
    const storageKey = 'diebold.folio.counter';
    const fromOrders = (state.orders || []).reduce((max, order) => {
      const value = Number(String(order.folio || '').replace(/\\D/g, ''));
      return Number.isFinite(value) ? Math.max(max, value) : max;
    }, 0);
    const stored = Number(localStorage.getItem(storageKey) || 0);
    const next = Math.max(fromOrders, stored) + 1;
    localStorage.setItem(storageKey, String(next));
    rememberFolio(next);
    return String(next).padStart(6, '0');
  };

  const finalizeReport = async () => {
    if (state.reportSigned) {
      toast('info', 'Informe ya firmado', 'El folio 015523 ya fue sellado en esta sesión.');
      return;
    }

    const alert = $('#firmaAlert');
    const alertText = $('#firmaAlertText');
    if (alert) alert.hidden = true;
    showSignError(false);
    clearFieldError('signerName');
    const otpError = $('#otpError');
    if (otpError) otpError.hidden = true;

    const problems = [];
    const hasSignature = strokes.length > 0;
    if (!hasSignature) {
      showSignError(true);
      problems.push('Firma del cliente');
    }
    if (!String(state.form.signerName || '').trim()) {
      setFieldError('signerName', true, 'Ingrese el nombre de quien firma.');
      problems.push('Nombre del firmante');
    }
    if (state.otpEnabled && !state.otpVerified) {
      showOtpError('Valide el código OTP de 6 dígitos.');
      problems.push('Código OTP');
    }
    const pauta = validatePauta(false);
    if (!pauta.ok) {
      problems.push('Pauta incompleta');
    }

    if (problems.length) {
      if (alert) {
        alert.hidden = false;
        alertText.textContent = `Complete lo siguiente: ${problems.join(', ')}.`;
        shake(alert);
      }
      toast('error', 'Cierre incompleto', 'Revise la firma, el OTP y los campos obligatorios de la pauta.');
      if (!hasSignature) return;
      if (!state.form.signerName) { $('#f-signerName').focus(); return; }
      if (state.otpEnabled && !state.otpVerified) { otpInputs()[0].focus(); return; }
      toast('info', 'Pauta pendiente', 'Vuelva a la pauta para completar los campos marcados en rojo.');
      return;
    }

    const button = $('#btnFinalize');
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<svg class="icon" style="animation:spin 1s linear infinite"><use href="#i-refresh"/></svg> Sellando informe…';

    await sleep(700);

    const now = new Date();
    const utc = now.toISOString();
    const signature = strokes.length > 0 ? (state.signature || getCanvas().toDataURL('image/png')) : null;
    const localMaxFolio = (state.orders || []).reduce((max, order) => {
      const value = Number(String(order.folio || '').replace(/\D/g, ''));
      return Number.isFinite(value) ? Math.max(max, value) : max;
    }, 0);
    const cloudFolio = (!isOffline() && state.cloudEnabled && window.DieboldFirebase && window.DieboldFirebase.ready)
      ? await Promise.race([
        window.DieboldFirebase.allocateNextFolio(Math.max(localMaxFolio, 15523)).catch(() => null),
        new Promise((resolve) => setTimeout(() => resolve(null), 4000))
      ])
      : null;
    const folio = cloudFolio || await allocateNextFolio();
    rememberFolio(folio);
    state.form.numeroInforme = folio;
    const payload = {
      folio,
      form: state.form,
      matrix: state.matrix,
      signature,
      otp: state.otpEnabled ? 'verified' : 'disabled',
      gps: state.gps,
      timestamp: utc,
      tecnico: state.user.email
    };
    const hash = await sha256(JSON.stringify(payload));

    state.signature = signature;
    state.hash = hash;
    state.signedAt = utc;
    state.reportSigned = true;

    const monto = PRICE_BY_PERIOD[state.form.periodicidad] || 480000;
    const orderRecord = {
      folio,
      cliente: state.form.cliente || 'Sin cliente',
      tecnico: state.form.tecnico || state.user.name || 'Lubian Carmona',
      fecha: state.form.fecha || isoDate(),
      fechaCierre: state.form.fechaCierre || '',
      estado: 'firmado',
      facturacion: 'Pendiente',
      monto,
      periodicity: state.form.periodicidad || 'Semestral',
      signer: state.form.signerName || '',
      role: state.form.signerRole || '',
      hash,
      firmadoEn: utc,
      ip: ($('#metaIp') || {}).textContent || '190.44.12.87',
      gps: { ...state.gps },
      signature,
      report: { form: clone(state.form), matrix: clone(state.matrix) }
    };
    state.currentReportFolio = folio;
    state.currentReportHTML = renderReportDocument(buildReportModel(orderRecord), folio);
    state.orders = [orderRecord, ...(state.orders || []).filter((order) => order.folio !== folio)];
    saveOrders();
    saveDraft(false);
    // El informe firmado deja de ser un borrador abierto.
    if (state.activeDraftId) {
      writeDrafts(readDrafts().filter((draft) => draft.id !== state.activeDraftId));
      state.activeDraftId = null;
    }
    try { localStorage.removeItem(STORE.draft); } catch { /* noop */ }

    updateHashUI();
    updateClock();
    updateFirmaSummary();
    updateSaveStamp();
    $('#metaHash').textContent = hash;
    $('#hashState').textContent = 'Verificado';

    try {
      await withTimeout(enqueueVault({
        folio,
        tipo: 'Cierre de informe firmado',
        cliente: state.form.cliente,
        payload: {
          folio,
          hash,
          cliente: state.form.cliente,
          firmadoEn: utc,
          otp: state.otpEnabled ? 'verified' : 'disabled',
          gps: state.gps
        }
      }, { status: 'pending' }), 3000, null);
    } catch { /* la cola no bloquea el cierre */ }

    const successFolio = $('#successFolio');
    if (successFolio) successFolio.textContent = `Folio N.° ${folio}`;
    $('#successClient').textContent = state.form.cliente || 'Sin cliente';
    $('#successSigner').textContent = state.form.signerName || '—';
    $('#successHash').textContent = `${hash.slice(0, 16)}…${hash.slice(-8)}`;
    $('#successHash').title = hash;
    $('#successUtc').textContent = isoUtc(now);

    button.disabled = true;
    button.innerHTML = '<svg class="icon"><use href="#i-check"/></svg> Informe firmado';
    button.classList.add('is-signed');

    openModal($('#successModal'));
    toast('success', 'Informe firmado', `El folio ${folio} quedó sellado.`);

    // La nube se sincroniza en segundo plano: el cierre nunca queda esperando red.
    syncReportInBackground(reportCloudPayload(orderRecord), folio);
  };

  const blobToBase64 = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });


  const uploadPdfToStorage = async (blob, filename) => {
    const storage = window.DieboldFirebase && typeof window.DieboldFirebase.storage === 'function'
      ? window.DieboldFirebase.storage() : null;
    if (!storage) throw new Error('Firebase Storage no disponible');
    const ref = storage.ref(`reports/${filename}`);
    await ref.put(blob, { contentType: 'application/pdf' });
    return await ref.getDownloadURL();
  };

  const sendReportByEmail = async () => {
    const folio = state.currentReportFolio || state.form.numeroInforme || 'informe';
    const cliente = state.form.cliente || 'Sin cliente';
    const fecha = state.form.fecha ? fmtDate(state.form.fecha) : '—';
    const fechaCierre = state.form.fechaCierre ? fmtDate(state.form.fechaCierre) : '—';
    const tecnico = state.form.tecnico || 'Lubian Carmona';
    const subject = `Informe técnico N.° ${folio} - ${cliente}`;
    const baseBody = [
      `Informe técnico de mantención N.° ${folio}`,
      `Cliente / Edificio: ${cliente}`,
      `Fecha de inicio: ${fecha}`,
      `Fecha de cierre: ${fechaCierre}`,
      `Técnico: ${tecnico}`,
      '',
      `Hash SHA-256: ${state.hash || 'Pendiente'}`,
      `Sello UTC: ${state.signedAt ? isoUtc(new Date(state.signedAt)) : 'Pendiente'}`,
    ];

    const result = await buildReportPdf();
    if (!result) {
      toast('error', 'Sin documento', 'Abra la vista previa del informe primero.');
      return;
    }

    if (EMAILJS_SERVICE_ID && EMAILJS_TEMPLATE_ID && EMAILJS_PUBLIC_KEY) {
      try {
        let emailBody = baseBody.slice();
        let storageUrl = null;
        try {
          storageUrl = await uploadPdfToStorage(result.blob, result.filename);
          emailBody = emailBody.concat('', `Descargar PDF: ${storageUrl}`);
        } catch (storageError) {
          console.warn('Storage no disponible:', storageError);
          emailBody = emailBody.concat('', 'El PDF del informe está disponible para descarga en la aplicación Diebold Inspector.');
        }

        const response = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            service_id: EMAILJS_SERVICE_ID,
            template_id: EMAILJS_TEMPLATE_ID,
            user_id: EMAILJS_PUBLIC_KEY,
            template_params: {
              to_email: DEFAULT_REPORT_EMAIL,
              subject,
              message: emailBody.join('\n'),
              folio,
              cliente
            }
          })
        });
        if (!response.ok) throw new Error('EmailJS respondió ' + response.status);
        if (storageUrl) {
          toast('success', 'Correo enviado', `Enlace del PDF enviado a ${DEFAULT_REPORT_EMAIL}.`);
        } else {
          toast('success', 'Correo enviado', `El informe se envió a ${DEFAULT_REPORT_EMAIL}.`);
        }
        return;
      } catch (error) {
        console.error('EmailJS error:', error);
        toast('error', 'No se pudo enviar', String(error && error.message ? error.message : error).slice(0, 120));
      }
    }

    const mailto = `mailto:${DEFAULT_REPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(baseBody.join('\n'))}`;
    window.location.href = mailto;
    toast('info', 'Correo preparado', `Se abrió tu cliente de correo con destino a ${DEFAULT_REPORT_EMAIL}. Adjunta el PDF descargado.`);
  };

  const bindFirma = () => {
    $('#btnGps').addEventListener('click', requestGps);
    $('#btnFinalize').addEventListener('click', finalizeReport);
    $('#successSendEmail')?.addEventListener('click', sendReportByEmail);
    $('#successViewPdf')?.addEventListener('click', () => openReport(state.currentReportFolio || state.form.numeroInforme || 'informe'));
    $('#f-signerName').addEventListener('input', () => {
      if ($('#firmaAlert') && !$('#firmaAlert').hidden) $('#firmaAlert').hidden = true;
    });

    ['signerName', 'signerRole'].forEach((id) => {
      const input = $('#f-' + id);
      if (input) input.addEventListener('input', () => { state.form[id] = input.value; });
    });
  };

  /* ------------------------------ Vault / IndexedDB ------------------------------ */
  let vaultDb = null;
  let vaultAvailable = false;
  let cryptoKeyPromise = null;
  let subtleOK = false;
  try {
    subtleOK = Boolean(window.crypto && window.crypto.subtle) && window.isSecureContext !== false;
  } catch { subtleOK = false; }

  const b64encode = (bytes) => {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  };

  const openVault = () => {
    if (vaultDb) return Promise.resolve(vaultDb);
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { reject(new Error('IndexedDB no disponible')); return; }
      let request;
      try {
        request = indexedDB.open('diebold_vault', 1);
      } catch (error) { reject(error); return; }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('sync_queue')) {
          db.createObjectStore('sync_queue', { keyPath: 'id' });
        }
      };
      request.onsuccess = () => { vaultDb = request.result; vaultAvailable = true; resolve(vaultDb); };
      request.onerror = () => reject(request.error || new Error('No fue posible abrir IndexedDB'));
      request.onblocked = () => reject(new Error('IndexedDB bloqueada'));
    });
  };

  const vaultAll = async () => {
    try {
      const db = await openVault();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('sync_queue', 'readonly');
        const req = tx.objectStore('sync_queue').getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      vaultAvailable = false;
      return readJSON(STORE.fallbackVault, []);
    }
  };

  const vaultPut = async (record) => {
    try {
      const db = await openVault();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('sync_queue', 'readwrite');
        tx.objectStore('sync_queue').put(record);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      vaultAvailable = true;
    } catch {
      vaultAvailable = false;
      const list = readJSON(STORE.fallbackVault, []);
      const index = list.findIndex((item) => item.id === record.id);
      if (index >= 0) list[index] = record;
      else list.push(record);
      writeJSON(STORE.fallbackVault, list);
    }
  };

  const vaultDelete = async (id) => {
    try {
      const db = await openVault();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('sync_queue', 'readwrite');
        tx.objectStore('sync_queue').delete(id);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      const list = readJSON(STORE.fallbackVault, []).filter((item) => item.id !== id);
      writeJSON(STORE.fallbackVault, list);
    }
  };

  const getCryptoKey = () => {
    if (!subtleOK) return null;
    if (cryptoKeyPromise) return cryptoKeyPromise;
    cryptoKeyPromise = (async () => {
      const encoder = new TextEncoder();
      const base = await crypto.subtle.importKey(
        'raw', encoder.encode('diebold-inspector-demo-2026'), 'PBKDF2', false, ['deriveKey']
      );
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: encoder.encode('diebold-salt-v1'), iterations: 250000, hash: 'SHA-256' },
        base,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
    })();
    return cryptoKeyPromise;
  };

  const sealPayload = async (payload) => {
    const json = JSON.stringify(payload);
    if (subtleOK) {
      try {
        const key = await getCryptoKey();
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(json));
        const bytes = new Uint8Array(cipher);
        return { iv: b64encode(iv), ct: b64encode(bytes), size: bytes.byteLength, simulated: false };
      } catch { /* fallback below */ }
    }
    const bytes = new TextEncoder().encode(json);
    return { iv: '', ct: b64encode(bytes), size: bytes.byteLength, simulated: true };
  };

  const enqueueVault = async (data, options = {}) => {
    const sealed = await sealPayload(data.payload || data);
    const record = {
      id: options.id || uid(),
      folio: data.folio || '—',
      tipo: data.tipo || 'Cierre de informe',
      cliente: data.cliente || 'Sin cliente',
      createdAt: options.createdAt || new Date().toISOString(),
      size: sealed.size,
      status: options.status || 'pending',
      attempts: options.attempts || 0,
      iv: sealed.iv,
      ciphertext: sealed.ct,
      simulated: sealed.simulated,
      syncedAt: null
    };
    await vaultPut(record);
    state.queue = [record, ...state.queue.filter((item) => item.id !== record.id)];
    renderQueue();
    updateVaultStats();
    return record;
  };

  const seedVault = async () => {
    await enqueueVault({
      folio: '015518',
      tipo: 'Cierre con observaciones',
      cliente: 'Hotel Bahía',
      payload: {
        folio: '015518', hash: demoHash('015518'), cliente: 'Hotel Bahía',
        firmadoEn: daysAgoIso(7), otp: 'verified', gps: { lat: -33.435, lng: -70.62, acc: 11 }
      }
    }, { status: 'error', attempts: 2, createdAt: new Date(Date.now() - 30 * 3600 * 1000).toISOString() });

    await enqueueVault({
      folio: '015521',
      tipo: 'Mantención preventiva',
      cliente: 'Clínica Santa María',
      payload: {
        folio: '015521', hash: demoHash('015521'), cliente: 'Clínica Santa María',
        firmadoEn: daysAgoIso(1, 17), otp: 'verified', gps: { lat: -33.4311, lng: -70.6334, acc: 14 }
      }
    }, { status: 'pending', createdAt: new Date(Date.now() - 20 * 3600 * 1000).toISOString() });
  };

  const initVault = async () => {
    try {
      state.queue = await vaultAll();
      if (!state.queue.length && !readJSON(STORE.seeded, false)) {
        await seedVault();
        writeJSON(STORE.seeded, true);
      }
      state.vaultMode = vaultAvailable ? 'IndexedDB' : 'localStorage';
    } catch {
      state.queue = [];
      state.vaultMode = 'memoria';
    }
    state.vaultReady = true;
    const pill = $('#vaultMode');
    if (pill) {
      pill.textContent = state.vaultMode;
      pill.classList.toggle('pill--warn', state.vaultMode !== 'IndexedDB');
      pill.classList.toggle('pill--ok', state.vaultMode === 'IndexedDB');
      pill.title = subtleOK ? 'Cifrado AES-256-GCM con WebCrypto' : 'Cifrado simulado: el entorno no expone WebCrypto';
    }
    renderQueue();
    updateVaultStats();
  };

  /* ------------------------------ Offline UI ------------------------------ */
  const syncMeta = {
    pending: { label: 'Pendiente', cls: 'pending', icon: 'i-clock' },
    syncing: { label: 'Sincronizando', cls: 'syncing', icon: 'i-sync' },
    synced: { label: 'Sincronizado', cls: 'synced', icon: 'i-check' },
    error: { label: 'Error de envío', cls: 'error', icon: 'i-alert' }
  };

  const renderQueue = () => {
    const body = $('#queueBody');
    if (!body) return;
    const queue = [...state.queue].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const offline = isOffline();
    const pendingList = readPendingReports();

    // Informes reales firmados sin conexión: se listan arriba hasta que suban.
    const reportRows = pendingList.map((payload) => {
      const form = (payload && payload.form) || {};
      return `<tr>
        <td><span class="mono">${escapeHTML(payload.folio || '—')}</span></td>
        <td>
          <div class="client-cell">
            <strong>Informe firmado</strong>
            <span>${escapeHTML(form.cliente || 'Pendiente de subir a la nube')}</span>
          </div>
        </td>
        <td>${payload.utc ? fmtDateTime(payload.utc) : '—'}</td>
        <td>—</td>
        <td><span class="sync-status sync-status--pending"><svg class="icon"><use href="#i-cloud"/></svg> Por subir</span></td>
        <td class="ta-r">0</td>
        <td class="ta-r"><span class="sync-status sync-status--pending">Automático</span></td>
      </tr>`;
    }).join('');

    body.innerHTML = reportRows + queue.map((item) => {
      const meta = syncMeta[item.status] || syncMeta.pending;
      const busy = item.status === 'syncing' || item.status === 'synced';
      return `<tr>
        <td><span class="mono">${escapeHTML(item.folio)}</span></td>
        <td>
          <div class="client-cell">
            <strong>${escapeHTML(item.tipo)}</strong>
            <span>${escapeHTML(item.cliente)}</span>
          </div>
        </td>
        <td>${fmtDateTime(item.createdAt)}</td>
        <td>${formatBytes(item.size)}</td>
        <td><span class="sync-status sync-status--${meta.cls}"><svg class="icon"><use href="#${meta.icon}"/></svg> ${meta.label}</span></td>
        <td class="ta-r">${item.attempts || 0}</td>
        <td class="ta-r">
          <div class="mini-actions">
            <button class="mini-action" type="button" data-queue-action="retry" data-id="${item.id}" title="Reintentar envío" aria-label="Reintentar envío de ${escapeHTML(item.folio)}" ${offline || busy ? 'disabled' : ''}>
              <svg class="icon"><use href="#i-refresh"/></svg>
            </button>
            <button class="mini-action" type="button" data-queue-action="delete" data-id="${item.id}" title="Eliminar de la cola" aria-label="Eliminar ${escapeHTML(item.folio)} de la cola" ${item.status === 'syncing' ? 'disabled' : ''}>
              <svg class="icon"><use href="#i-trash"/></svg>
            </button>
          </div>
        </td>
      </tr>`;
    }).join('');

    const empty = $('#queueEmpty');
    if (empty) empty.hidden = (queue.length + pendingList.length) > 0;
    const pending = state.queue.filter((item) => item.status === 'pending' || item.status === 'error').length;
    // Informes reales sellados sin conexión que esperan subir a la nube.
    const pendingReports = pendingList.length;
    const totalPending = pending + pendingReports;
    const set = (id, value) => { const el = $('#' + id); if (el) el.textContent = value; };
    set('queuePending', String(totalPending));
    set('queueTotal', `${state.queue.length} operaciones en total`);
    set('statPending', String(totalPending));

    const lastSync = readJSON(STORE.lastSync, null);
    set('statLastSync', lastSync ? relativeTime(lastSync) : '—');
    set('queueLastSync', `Última sincronización: ${lastSync ? fmtDateTime(lastSync) : '—'}`);

    const syncBtn = $('#btnSync');
    if (syncBtn) {
      syncBtn.disabled = offline || !totalPending;
      syncBtn.title = offline ? 'Recupere la conexión para sincronizar' : '';
    }
  };

  const updateVaultStats = () => {
    const totalBytes = state.queue.reduce((sum, item) => sum + (Number(item.size) || 0), 0);
    const pending = state.queue.filter((item) => item.status === 'pending' || item.status === 'error').length;
    const set = (id, value) => { const el = $('#' + id); if (el) el.textContent = value; };

    set('statQueueSize', formatBytes(totalBytes));
    set('statPending', String(pending));
    const vaultSize = $('#vaultSize');
    if (vaultSize) vaultSize.innerHTML = `${formatBytes(totalBytes)} <small>de 50 MB</small>`;
    set('vaultRecords', `${state.queue.length} registro${state.queue.length === 1 ? '' : 's'} cifrado${state.queue.length === 1 ? '' : 's'}`);
    const bar = $('#vaultBar');
    if (bar) bar.style.width = `${Math.max(4, Math.min(100, (totalBytes / (50 * 1024 * 1024)) * 100))}%`;

    const latest = [...state.queue].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
    const cipher = $('#cipherPreview');
    if (cipher) {
      cipher.textContent = latest
        ? `${latest.ciphertext.slice(0, 88)}…${latest.iv ? `\nIV ${latest.iv.slice(0, 12)}… · AES-256-GCM` : '\nCifrado simulado · entorno sin WebCrypto'}`
        : 'a9F2… (sin registros)';
    }

    const mode = $('#vaultMode');
    if (mode && state.vaultReady) {
      mode.textContent = state.vaultMode;
      mode.title = subtleOK ? 'Cifrado AES-256-GCM con WebCrypto' : 'Cifrado simulado: el entorno no expone WebCrypto';
    }
    renderQueue();
  };

  const updateNetworkUI = () => {
    const offline = isOffline();
    const chip = $('#netChip');
    const chipLabel = $('#netChipLabel');
    if (chip) {
      chip.classList.toggle('is-offline', offline);
      chip.classList.toggle('is-online', !offline);
      chip.title = offline ? 'Sin conexión — modo local activo' : 'Conexión estable';
    }
    if (chipLabel) chipLabel.textContent = offline ? 'Sin conexión' : 'En línea';

    const banner = $('#offlineBanner');
    if (banner) banner.hidden = !offline;

    const force = $('#forceOffline');
    if (force) force.checked = state.offlineOverride;

    const icon = $('#networkIcon');
    if (icon) {
      icon.classList.toggle('is-offline', offline);
      icon.innerHTML = `<svg class="icon"><use href="#${offline ? 'i-wifi-off' : 'i-cloud'}"/></svg>`;
    }
    const title = $('#networkTitle');
    if (title) title.textContent = offline ? 'Trabajando sin conexión' : 'Conexión estable';
    const copy = $('#networkCopy');
    if (copy) {
      copy.textContent = offline
        ? 'Las nuevas capturas se cifran y almacenan localmente. La cola se enviará al recuperar señal.'
        : 'El dispositivo tiene acceso a la red corporativa. La cola se sincroniza automáticamente.';
    }
    const pill = $('#offlineStatePill');
    if (pill) {
      pill.className = `pill ${offline ? 'pill--warn' : 'pill--ok'}`;
      pill.innerHTML = `<span class="pill__dot"></span> ${offline ? 'Sin conexión' : 'En línea'}`;
    }

    const signalBars = $('.signal-bars');
    if (signalBars) signalBars.classList.toggle('is-online', !offline);
    const signalTitle = $('#signalTitle');
    if (signalTitle) signalTitle.textContent = offline ? 'Sin cobertura en subterráneo' : 'Señal disponible';
    const signalCopy = $('#signalCopy');
    if (signalCopy) signalCopy.textContent = offline ? 'Cola local activa · reintento automático' : 'Sincronización en tiempo real';
    const signalPill = $('#signalPill');
    if (signalPill) {
      signalPill.textContent = offline ? 'Sótano -3 · sin red' : 'Sótano -3 · en línea';
    }

    const syncBtn = $('#btnSync');
    if (syncBtn) {
      const queued = state.queue.filter((item) => item.status === 'pending' || item.status === 'error').length;
      syncBtn.disabled = offline || !(queued + readPendingReports().length);
      syncBtn.title = offline ? 'Recupere la conexión para sincronizar' : '';
    }
    if (state.vaultReady) renderQueue();
  };

  const syncQueue = async () => {
    if (isOffline()) {
      toast('error', 'Sin conexión', 'Active la red o desactive el simulador para sincronizar.');
      return;
    }
    const targets = state.queue.filter((item) => item.status === 'pending' || item.status === 'error');
    const pendingReports = readPendingReports().length;
    if (!targets.length && !pendingReports) {
      toast('info', 'Cola al día', 'No hay operaciones pendientes de sincronización.');
      return;
    }
    const button = $('#btnSync');
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<svg class="icon" style="animation:spin 1s linear infinite"><use href="#i-refresh"/></svg> Sincronizando…';

    let done = 0;
    for (const item of targets) {
      if (isOffline()) break;
      item.status = 'syncing';
      await vaultPut(item);
      renderQueue();
      await sleep(820);
      if (isOffline()) {
        item.status = 'pending';
        await vaultPut(item);
        renderQueue();
        break;
      }
      item.status = 'synced';
      item.attempts = (item.attempts || 0) + 1;
      item.syncedAt = new Date().toISOString();
      await vaultPut(item);
      done += 1;
      renderQueue();
    }

    // Sube también los informes reales que quedaron sellados sin conexión.
    const sentReports = await flushPendingReports();
    updateSyncBadge();

    if (done || sentReports) {
      writeJSON(STORE.lastSync, new Date().toISOString());
      const parts = [];
      if (done) parts.push(`${done} operación${done === 1 ? '' : 'es'} al ERP de Diebold`);
      if (sentReports) parts.push(`${sentReports} informe${sentReports === 1 ? '' : 's'} a la nube`);
      toast('success', 'Sincronización completada', `${parts.join(' · ')}.`);
      if (sentReports && state.screen === 'dashboard') refreshOrdersFromCloud();
    }
    if (isOffline()) {
      toast('info', 'Sincronización pausada', 'La conexión se interrumpió. El avance quedó guardado.');
    }
    button.disabled = false;
    button.innerHTML = original;
    renderQueue();
    updateNetworkUI();
    updateVaultStats();
  };

  const retryQueueItem = async (id) => {
    if (isOffline()) { toast('error', 'Sin conexión', 'No es posible reintentar sin red.'); return; }
    const item = state.queue.find((entry) => entry.id === id);
    if (!item) return;
    item.status = 'syncing';
    item.attempts = (item.attempts || 0) + 1;
    await vaultPut(item);
    renderQueue();
    await sleep(900);
    item.status = 'synced';
    item.syncedAt = new Date().toISOString();
    await vaultPut(item);
    writeJSON(STORE.lastSync, new Date().toISOString());
    renderQueue();
    updateVaultStats();
    toast('success', 'Operación sincronizada', `Folio ${item.folio} enviado correctamente.`);
  };

  const deleteQueueItem = (id) => {
    const item = state.queue.find((entry) => entry.id === id);
    if (!item) return;
    askConfirm({
      title: '¿Eliminar de la cola?',
      copy: `La operación del folio ${item.folio} se eliminará del dispositivo y no se enviará al ERP.`,
      okLabel: 'Eliminar',
      danger: true,
      onOk: async () => {
        await vaultDelete(id);
        state.queue = state.queue.filter((entry) => entry.id !== id);
        renderQueue();
        updateVaultStats();
        toast('info', 'Operación eliminada', 'El registro cifrado fue borrado del dispositivo.');
      }
    });
  };

  const clearSynced = () => {
    const synced = state.queue.filter((item) => item.status === 'synced');
    if (!synced.length) {
      toast('info', 'Sin registros enviados', 'No hay operaciones sincronizadas para limpiar.');
      return;
    }
    askConfirm({
      title: '¿Limpiar operaciones enviadas?',
      copy: `Se eliminarán ${synced.length} registros ya confirmados por el servidor.`,
      okLabel: 'Limpiar',
      danger: false,
      onOk: async () => {
        for (const item of synced) await vaultDelete(item.id);
        state.queue = state.queue.filter((item) => item.status !== 'synced');
        renderQueue();
        updateVaultStats();
        toast('success', 'Bóveda depurada', `${synced.length} registro${synced.length === 1 ? '' : 's'} eliminado${synced.length === 1 ? '' : 's'}.`);
      }
    });
  };

  const addQueueTest = async () => {
    const folio = '015524';
    await enqueueVault({
      folio,
      tipo: 'Prueba de sincronización',
      cliente: 'Edificio Corporativo Andes',
      payload: {
        folio,
        hash: demoHash(folio + Date.now()),
        cliente: 'Edificio Corporativo Andes',
        firmadoEn: new Date().toISOString(),
        otp: 'verified',
        gps: state.gps
      }
    }, { status: 'pending' });
    toast('success', 'Operación agregada', `Folio ${folio} cifrado y en cola de envío.`);
  };

  const bindOffline = () => {
    $('#forceOffline').addEventListener('change', (event) => {
      state.offlineOverride = event.target.checked;
      updateNetworkUI();
      toast(
        state.offlineOverride ? 'info' : 'success',
        state.offlineOverride ? 'Modo sin conexión activado' : 'Conexión restablecida',
        state.offlineOverride
          ? 'Las capturas se almacenarán cifradas localmente.'
          : 'Puede sincronizar la cola cuando lo desee.'
      );
      if (!state.offlineOverride) flushPendingReports();
    });

    $('#retryOnline').addEventListener('click', () => {
      if (state.offlineOverride) {
        state.offlineOverride = false;
        updateNetworkUI();
        toast('success', 'Red restablecida', 'La cola de sincronización está disponible.');
        return;
      }
      if (navigator.onLine === false) {
        toast('error', 'Aún sin cobertura', 'Verifique la red o desactive el simulador de modo offline.');
        return;
      }
      updateNetworkUI();
      toast('success', 'En línea', 'La conexión está operativa.');
    });

    window.addEventListener('online', () => {
      updateNetworkUI();
      if (!state.offlineOverride) toast('success', 'Conexión recuperada', 'La cola puede sincronizarse nuevamente.');
      flushWithFeedback();
    });
    // iOS/Safari no siempre dispara "online" al volver de segundo plano:
    // se reintenta al recuperar foco y mientras haya informes pendientes.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') flushWithFeedback();
    });
    window.addEventListener('focus', () => flushWithFeedback());
    setInterval(() => {
      if (document.visibilityState === 'visible' && readPendingReports().length) flushWithFeedback();
    }, 60000);
    window.addEventListener('offline', () => {
      updateNetworkUI();
      toast('info', 'Sin conexión', 'Se activó el almacenamiento local cifrado.');
    });

    $('#netChip').addEventListener('click', () => {
      if (state.user) go('offline');
    });

    $('#btnSync').addEventListener('click', syncQueue);
    $('#btnAddQueue').addEventListener('click', addQueueTest);
    $('#btnClearSynced').addEventListener('click', clearSynced);

    $('#queueBody').addEventListener('click', (event) => {
      const button = event.target.closest('[data-queue-action]');
      if (!button) return;
      const { queueAction, id } = button.dataset;
      if (queueAction === 'retry') retryQueueItem(id);
      if (queueAction === 'delete') deleteQueueItem(id);
    });
  };

  /* ------------------------------ Dashboard ------------------------------ */
  const getPeriodOrders = () => {
    const period = state.filters.period;
    if (period === 'all') return [...state.orders];
    const days = Number(period) || 30;
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - (days - 1));
    return state.orders.filter((order) => {
      const date = new Date((orderEndDate(order) || orderStartDate(order)) + 'T12:00:00');
      return !Number.isNaN(date.getTime()) && date >= cutoff;
    });
  };

  const getFilteredOrders = () => {
    const { status, search } = state.filters;
    const term = search.trim().toLowerCase();
    return getPeriodOrders()
      .filter((order) => {
        if (status !== 'all' && orderEstado(order) !== status) return false;
        if (term) {
          const haystack = `${order.folio} ${order.cliente} ${order.tecnico}`.toLowerCase();
          if (!haystack.includes(term)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aDate = orderEndDate(a) || orderStartDate(a);
        const bDate = orderEndDate(b) || orderStartDate(b);
        if (aDate === bDate) return b.folio.localeCompare(a.folio);
        return new Date(bDate) - new Date(aDate);
      });
  };

  // Un informe sellado sin señal queda "En cola" hasta que la nube lo confirme.
  const isPendingFolio = (folio) => Boolean(folio)
    && readPendingReports().some((item) => item && item.folio === folio);

  const orderEstado = (order) => {
    if (!order) return 'borrador';
    if (order.estado === 'observado') return 'observado';
    if (isPendingFolio(order.folio)) return 'cola';
    return order.estado || 'borrador';
  };

  const statusPill = (estado) => {
    const meta = STATUS_META[estado] || STATUS_META.borrador;
    return `<span class="status status--${meta.cls}">${meta.label}</span>`;
  };

  const renderChart = () => {
    const host = $('#ordersChart');
    if (!host) return;
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        key: `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`,
        label: date.toLocaleDateString('es-CL', { month: 'short' }).replace('.', ''),
        signed: 0,
        pending: 0
      });
    }
    state.orders.forEach((order) => {
      const date = new Date((orderEndDate(order) || orderStartDate(order)) + 'T12:00:00');
      if (Number.isNaN(date.getTime())) return;
      const key = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
      const bucket = months.find((month) => month.key === key);
      if (!bucket) return;
      if (order.estado === 'cola' || order.estado === 'borrador') bucket.pending += 1;
      else bucket.signed += 1;
    });

    const max = Math.max(...months.map((month) => month.signed + month.pending), 1);
    host.innerHTML = months.map((month) => {
      const signedHeight = month.signed ? Math.max(5, Math.round((month.signed / max) * 132)) : 2;
      const pendingHeight = month.pending ? Math.max(5, Math.round((month.pending / max) * 132)) : 2;
      return `<div class="chart__col">
        <div class="chart__bars">
          <span class="chart__bar chart__bar--signed" style="height:${signedHeight}px" title="${month.signed} firmadas"></span>
          <span class="chart__bar chart__bar--pending" style="height:${pendingHeight}px" title="${month.pending} pendientes"></span>
        </div>
        <span class="chart__label">${month.label}</span>
      </div>`;
    }).join('');
  };

  const refreshOrdersFromCloud = async () => {
    if (!(state.cloudEnabled && window.DieboldFirebase && window.DieboldFirebase.ready())) return;
    try {
      await withTimeout(flushPendingReports(), 7000, 0);
      const cloudOrders = await withTimeout(window.DieboldFirebase.fetchOrders(), 9000, null);
      if (!Array.isArray(cloudOrders)) return;
      cloudOrders.forEach((order) => {
        if (order && order.folio) rememberFolio(order.folio);
      });
      const byFolio = new Map((state.orders || []).map((order) => [order.folio, order]));
      const cloudFolios = new Set(cloudOrders.map((order) => order && order.folio).filter(Boolean));
      cloudOrders.forEach((order) => {
        if (order && order.folio) byFolio.set(order.folio, { ...byFolio.get(order.folio), ...order });
      });
      // Informes firmados que quedaron solo en este dispositivo se recuperan en la nube.
      const localOnly = (state.orders || []).filter((order) => order && order.folio && order.hash
        && order.report && order.report.form && !cloudFolios.has(order.folio));
      for (const order of localOnly) {
        const payload = reportCloudPayload(order);
        const ok = await withTimeout(
          window.DieboldFirebase.saveReport(payload).then(() => true).catch(() => false),
          5000,
          false
        );
        if (ok) removePendingReport(order.folio);
        else queuePendingReport(payload);
      }
      state.orders = Array.from(byFolio.values());
      saveOrders();
      renderDashboard();
    } catch (error) {
      console.warn('No se pudieron cargar las órdenes desde la nube:', error);
    }
  };

  const renderDashboard = () => {
    if (!$('#ordersBody')) return;
    updateSyncBadge();
    const periodOrders = getPeriodOrders();
    const signed = periodOrders.filter((order) => Boolean(order.hash) || order.estado === 'firmado');
    const total = periodOrders.length;

    const set = (id, value) => { const el = $('#' + id); if (el) el.textContent = value; };
    set('kpiTotal', String(total));
    set('kpiSigned', String(signed.length));
    set('kpiTotalSub', `${total} informe${total === 1 ? '' : 's'} en el período`);
    set('kpiSignedRate', total ? `${Math.round((signed.length / total) * 100)}% del total` : 'Sin registros');

    const counts = {
      all: periodOrders.length,
      firmado: periodOrders.filter((order) => orderEstado(order) === 'firmado').length,
      cola: periodOrders.filter((order) => orderEstado(order) === 'cola').length,
      observado: periodOrders.filter((order) => orderEstado(order) === 'observado').length
    };
    $$('.chip__count').forEach((badge) => {
      const key = badge.dataset.count;
      if (key in counts) badge.textContent = counts[key];
    });

    const filtered = getFilteredOrders();
    const body = $('#ordersBody');
    body.innerHTML = filtered.map((order) => `
      <tr>
        <td><button type="button" class="table-link" data-report="${order.folio}">${escapeHTML(order.folio)}</button></td>
        <td>
          <div class="client-cell">
            <strong>${escapeHTML(order.cliente || 'Sin cliente')}</strong>
            <span>${escapeHTML(order.periodicity || 'Detección de incendios')}</span>
          </div>
        </td>
        <td>${escapeHTML(order.tecnico || '—')}</td>
        <td>
          <div class="date-cell">
            <span>${fmtDate(orderStartDate(order))}</span>
            ${orderEndDate(order) ? `<span class="date-cell__end">→ ${fmtDate(orderEndDate(order))}</span>` : ''}
          </div>
        </td>
        <td>${statusPill(orderEstado(order))}</td>
        <td class="ta-r">
          <button type="button" class="row-action" data-report="${order.folio}">
            Ver <svg class="icon"><use href="#i-arrow-right"/></svg>
          </button>
        </td>
      </tr>`).join('');

    const empty = $('#ordersEmpty');
    if (empty) empty.hidden = filtered.length > 0;
    set('ordersCount', `${filtered.length} orden${filtered.length === 1 ? '' : 'es'} · ${state.filters.period === 'all' ? 'histórico completo' : 'últimos ' + state.filters.period + ' días'}`);

    renderChart();
  };

  const exportCsv = () => {
    const rows = getFilteredOrders();
    if (!rows.length) {
      toast('info', 'Sin datos para exportar', 'Ajuste los filtros del dashboard.');
      return;
    }
    const header = ['Folio', 'Cliente', 'Técnico', 'Fecha inicio', 'Fecha cierre', 'Estado', 'Hash'];
    const lines = [header, ...rows.map((order) => [
      order.folio,
      order.cliente || '',
      order.tecnico || '',
      orderStartDate(order),
      orderEndDate(order),
      (STATUS_META[orderEstado(order)] || STATUS_META.borrador).label,
      order.hash || ''
    ])];
    const csv = '\uFEFF' + lines.map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `diebold-ordenes-${isoDate()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 800);
    toast('success', 'Exportación generada', `${rows.length} órdenes exportadas a CSV.`);
  };

  const bindDashboard = () => {
    $('#periodFilter').addEventListener('change', (event) => {
      state.filters.period = event.target.value;
      renderDashboard();
    });

    $('#searchOrders').addEventListener('input', debounce((event) => {
      state.filters.search = event.target.value;
      renderDashboard();
    }, 180));

    $('#statusFilters').addEventListener('click', (event) => {
      const chip = event.target.closest('.chip');
      if (!chip) return;
      state.filters.status = chip.dataset.status;
      $$('#statusFilters .chip').forEach((item) => item.classList.toggle('is-active', item === chip));
      renderDashboard();
    });

    $('#ordersBody').addEventListener('click', (event) => {
      const trigger = event.target.closest('[data-report]');
      if (trigger) openReport(trigger.dataset.report);
    });

    $('#exportCsv').addEventListener('click', exportCsv);

    $('#btnSyncOrders')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      const original = button.innerHTML;
      button.disabled = true;
      button.innerHTML = '<svg class="icon" style="animation:spin 1s linear infinite"><use href="#i-refresh"/></svg> Sincronizando…';
      const before = readPendingReports().length;
      await refreshOrdersFromCloud();
      const after = readPendingReports().length;
      button.disabled = false;
      button.innerHTML = original;
      updateSyncBadge();
      const sent = Math.max(0, before - after);
      if (sent) {
        toast('success', 'Sincronización completada', `${sent} informe${sent === 1 ? '' : 's'} enviado${sent === 1 ? '' : 's'} a la nube.`);
      } else if (!before) {
        toast('info', 'Todo al día', 'No hay informes pendientes de subir.');
      } else {
        toast('error', 'No se pudo sincronizar', 'Revisa la conexión e inténtalo otra vez.');
      }
    });
  };

  /* ------------------------------ Report preview / PDF ------------------------------ */
  const demoFormFor = (order) => ({
    ...BASE_FORM,
    numeroInforme: order.folio || BASE_FORM.numeroInforme,
    cliente: order.cliente,
    fecha: order.fecha,
    periodicidad: order.periodicity || 'Semestral',
    tecnico: order.tecnico,
    descripcion: 'Notifier NFS-3030 — panel direccionable de 3 lazos',
    impresora: 'Keltron 90',
    hwMmb: 'V4.02',
    swMmb: 'V6.10',
    batCantidad: '2',
    batModelo: '12V 18Ah',
    batFecha: daysAgo(300),
    loops: '3',
    audio: '2',
    telefonos: '1',
    panelMontado: 'SI',
    luces: 'SI',
    ascensores: 'SI',
    aire: 'SI',
    presurizador: 'N/A',
    puertas: 'SI',
    operatividad: order.estado === 'observado' ? 'Operativo con observaciones' : 'Operativo',
    observaciones: order.estado === 'observado'
      ? 'Se detectan sectores no evaluables: piso 2 en remodelación y piso 4 sin facilidades de ingreso. Se recomienda reprogramar la inspección de esas áreas. Cliente informado.'
      : 'Mantención preventiva ejecutada sin observaciones. Baterías y lazos verificados.',
    signerName: order.signer || ''
  });

  const demoMatrixFor = (order) => {
    const extraStates = order.estado === 'observado'
      ? { 'fotoelectricos-1': 'remodel', 'sirenas-3': 'noaccess', 'pruebasAudio-2': 'remodel' }
      : {};
    return buildDemoMatrix([...DEFAULT_FLOORS], extraStates);
  };

  const buildReportModel = (order) => {
    if (order.report && order.report.form) {
      return {
        form: { ...BASE_FORM, ...order.report.form, numeroInforme: order.folio || order.report.form.numeroInforme || BASE_FORM.numeroInforme },
        matrix: normalizeMatrix(order.report.matrix),
        signature: order.signature || null,
        signer: order.signer || order.report.form.signerName || '',
        role: order.role || order.report.form.signerRole || '',
        hash: order.hash || '',
        utc: order.firmadoEn || '',
        gps: order.gps || state.gps,
        ip: order.ip || '190.44.12.87'
      };
    }
    if (order.folio === '015523' && order.estado === 'borrador') {
      return {
        form: { ...BASE_FORM, ...state.form, numeroInforme: '015523' },
        matrix: state.matrix,
        signature: null,
        signer: state.form.signerName || '',
        role: state.form.signerRole || '',
        hash: '',
        utc: '',
        gps: state.gps,
        ip: '190.44.12.87'
      };
    }
    const form = demoFormFor(order);
    return {
      form,
      matrix: demoMatrixFor(order),
      signature: null,
      signer: order.signer || '',
      role: order.role || '',
      hash: order.hash || '',
      utc: order.firmadoEn || '',
      gps: order.gps || state.gps,
      ip: order.ip || '190.44.12.87'
    };
  };

  const rpField = (label, value, span = 1) => {
    const spanClass = span > 1 ? ` span${span}` : '';
    return `<div class="rp-field${spanClass}"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value || '—')}</strong></div>`;
  };

  const buildReportHTML = (model, folio) => {
    const form = model.form;
    const matrix = model.matrix || { floors: [], cells: {} };
    const floors = matrix.floors || [];
    let floorDevices = 0, commonDevices = 0, remodel = 0, noaccess = 0, notest = 0;
    MATRIX_ROWS.forEach((row) => {
      (matrix.cells[row.id] || []).forEach((cell) => {
        if (!cell) return;
        [cell, cell.common || emptySector()].forEach((sector, index) => {
          if (sector.state === 'remodel') remodel += 1;
          else if (sector.state === 'noaccess') noaccess += 1;
          else if (sector.state === 'notest') notest += 1;
          else if (index === 0) floorDevices += sector.count || 0;
          else commonDevices += sector.count || 0;
        });
      });
    });
    const totalDevices = floorDevices + commonDevices;

    const matrixTable = (sectorKey) => {
      const head = `<tr><th>DISP.</th>${floors.map((floor) => `<th>${escapeHTML(floor)}</th>`).join('')}</tr>`;
      const rows = MATRIX_ROWS.map((row) => {
        const cellsHtml = floors.map((_, index) => {
          const cell = (matrix.cells[row.id] || [])[index] || emptyCell();
          const value = sectorOf(cell, sectorKey);
          let effectiveState = value.state;
          if (!effectiveState && row.id !== 'pulsadores') {
            const controlCell = (matrix.cells.pulsadores || [])[index] || emptyCell();
            const controlSector = sectorOf(controlCell, sectorKey);
            if (controlSector.state === 'remodel' || controlSector.state === 'noaccess') {
              effectiveState = controlSector.state;
            }
          }
          if (effectiveState) {
            return `<td class="${effectiveState}">${MATRIX_STATES[effectiveState].short}</td>`;
          }
          return `<td class="${value.count > 0 ? 'counted' : ''}">${value.count > 0 ? value.count : '—'}</td>`;
        }).join('');
        return `<tr><td>${escapeHTML(row.label)}</td>${cellsHtml}</tr>`;
      }).join('');
      return `<table class="rp-table"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
    };
    const signature = model.signature
      ? `<img src="${model.signature}" alt="Firma de ${escapeHTML(model.signer || 'cliente')}">`
      : '<span class="rp-no-sign">Pendiente de firma</span>';

    const seal = model.hash
      ? `<div class="rp-seal">
          <span class="rp-seal__icon" aria-hidden="true">✓</span>
          <div>
            <strong>Documento firmado electrónicamente</strong>
            <span>Ley N.º 19.799 · OTP validado · ${escapeHTML(model.utc ? fmtDateTime(model.utc) : '')}</span>
          </div>
          <code title="${escapeHTML(model.hash)}">${escapeHTML(model.hash.slice(0, 24))}…${escapeHTML(model.hash.slice(-10))}</code>
        </div>`
      : `<div class="rp-seal rp-seal--draft">
          <span class="rp-seal__icon" aria-hidden="true">!</span>
          <div>
            <strong>Documento en borrador</strong>
            <span>Sin firma electrónica · no válido como informe oficial</span>
          </div>
        </div>`;

    return `<div class="report-paper">
      <div class="rp-head">
        <div>
          <div class="rp-brand"><img class="rp-brand__logo" src="assets/icons/brand-logo.png" alt="Diebold Security" width="131" height="37"></div>
          <p class="rp-company">Proyectos y Soluciones Técnicas SpA.<br>Servicios Seguridad Electrónica.<br>Comercialización Equipos Computacionales y Vigilancia.<br>Bandera 620 · Oficina 508 · Santiago</p>
        </div>
        <div class="rp-title">
          <strong>INFORME TÉCNICO DE MANTENCIÓN</strong>
          <span>SISTEMA DE DETECCIÓN DE INCENDIOS Y AUDIOEVACUACIÓN</span>
          <span class="rp-folio">N.° ${escapeHTML(folio)}</span>
          <div style="margin-top:5px"><span class="paper-badge">PDF/A-3</span></div>
        </div>
      </div>

      <div class="rp-section">
        <div class="rp-section__title">1. Datos del cliente</div>
        <div class="rp-grid">
          ${rpField('Cliente / Edificio', form.cliente, 2)}
          ${rpField('Fecha de inicio', fmtDate(form.fecha))}
          ${rpField('Fecha de cierre', fmtDate(form.fechaCierre))}
          ${rpField('Periodicidad', form.periodicidad)}
        </div>
      </div>

      <div class="rp-section">
        <div class="rp-section__title">2. Datos generales del panel</div>
        <div class="rp-grid">
          ${rpField('Descripción / Marca y modelo', form.descripcion, 2)}
          ${rpField('Panel bien montado', form.panelMontado)}
          ${rpField('Marca y modelo de impresora', form.impresora)}
          ${rpField('Versión de hardware MMB', form.hwMmb)}
          ${rpField('Versión de software MMB', form.swMmb)}
          ${rpField('Operatividad de luces', form.luces)}
          ${rpField('Cantidad de bat. de resp.', form.batCantidad)}
          ${rpField('Modelo de baterías', form.batModelo)}
          ${rpField('Fecha de montaje de baterías', form.batFecha ? fmtDate(form.batFecha) : '')}
          ${rpField('N.° de lazos analógicos (LOOPS)', form.loops)}
          ${rpField('N.° de circuitos de audio', form.audio)}
          ${rpField('N.° de ctos. de teléfonos', form.telefonos)}
          ${rpField('Operatividad', form.operatividad)}
          ${rpField('Control ascensores', form.ascensores)}
          ${rpField('Aire acondicionado', form.aire)}
          ${rpField('Presurizador', form.presurizador)}
          ${rpField('Apertura ptas. CCAA', form.puertas)}
        </div>
      </div>

      <div class="rp-section">
        <div class="rp-section__title">3. Operatividad por pisos</div>
        <div class="rp-table-block">
          <div class="rp-table-title">Pisos</div>
          ${matrixTable('floor')}
        </div>
        <div class="rp-table-block">
          <div class="rp-table-title">Áreas comunes</div>
          ${matrixTable('common')}
        </div>
        <div class="rp-notes">
          <div class="rp-matrix-note">${totalDevices} dispositivo${totalDevices === 1 ? '' : 's'} registrado${totalDevices === 1 ? '' : 's'} (${floorDevices} en pisos · ${commonDevices} en áreas comunes) · ${remodel} en remodelación · ${noaccess} sin facilidades de ingreso · ${notest} sin facilidades de prueba</div>
          <div class="rp-matrix-note">REM = En remodelación · S/I = Sin facilidades de ingreso · S/P = Sin facilidades para realizar la prueba · S/A = Sin facilidades para realizar pruebas al sistema de audio · OK = 100% operativo · OBS = con observaciones</div>
        </div>
      </div>

      <div class="rp-section rp-section--obs">
        <div class="rp-section__title">4. Observaciones</div>
        <div class="rp-obs">${escapeHTML(form.observaciones || 'Sin observaciones registradas.')}</div>
        ${form.audioObs ? `<div class="rp-obs"><strong>Pruebas de audio:</strong> ${escapeHTML(form.audioObs)}</div>` : ''}
      </div>

      <div class="rp-signs">
        <div class="rp-sign">
          <div class="rp-sign__head">
            <span>Recepción cliente</span>
            <span class="rp-sign__status ${model.hash ? 'is-valid' : 'is-pending'}">${model.hash ? 'OTP validado' : 'Pendiente'}</span>
          </div>
          ${signature}
          <strong>${escapeHTML(model.signer || form.signerName || 'Pendiente')}</strong>
          <small>${escapeHTML(model.role || form.signerRole || 'Firmante')}</small>
          <small>${model.utc ? 'Firmado ' + fmtDateTime(model.utc) : 'Sin firma electrónica'}</small>
        </div>
        <div class="rp-sign">
          <div class="rp-sign__head">
            <span>Recepción Diebold</span>
            <span class="rp-sign__status ${model.hash ? 'is-valid' : 'is-pending'}">${model.hash ? 'Firma PKI' : 'Pendiente'}</span>
          </div>
          <strong>${escapeHTML(form.tecnico || 'Técnico Diebold')}</strong>
          <small>Técnico responsable · Diebold Security</small>
          <small>${model.hash ? 'Firma electrónica PKI · ' + fmtDateTime(model.utc) : 'Pendiente de cierre'}</small>
        </div>
      </div>

      ${seal}

      <div class="rp-foot">
        <span>ORIGINAL: CLIENTE</span>
        <span>Bandera 620 · Oficina 508, Santiago · +56 996309726</span>
        <span>Folio N.° ${escapeHTML(folio)}</span>
      </div>

      <div class="rp-credit">
        <span>Sistema digital realizado por</span>
        <a href="mailto:csgsoluciones@gmail.com">csgsoluciones@gmail.com</a>
        <small>Desarrollo de soluciones digitales · Automatización de informes</small>
      </div>
    </div>`;
  };

  /* ------------------------- Paginación fija en 2 hojas A4 -------------------------
     El informe se divide en dos páginas explícitas. Así la vista previa, la
     descarga, el envío y la impresión muestran exactamente el mismo documento
     de 2 hojas, sin recortes ni páginas en blanco. */
  const REPORT_PAGE_WIDTH = 794;   // A4 a 96 dpi
  const REPORT_PAGE_HEIGHT = 1120;
  const REPORT_PAGE_PADDING = 34;

  const paginateReportHTML = (html) => {
    if (!html || html.includes('class="rp-page"')) return html;
    const host = document.createElement('div');
    host.style.cssText = `position:fixed;left:-10000px;top:0;width:${REPORT_PAGE_WIDTH}px;visibility:hidden;pointer-events:none;`;
    host.innerHTML = html;
    document.body.appendChild(host);
    try {
      const paper = host.querySelector('.report-paper') || host.firstElementChild;
      if (!paper) return html;
      paper.classList.add('is-pdf');
      const nodes = Array.from(paper.children);
      const obs = paper.querySelector('.rp-section--obs');
      let splitIndex = obs ? nodes.indexOf(obs) : Math.ceil(nodes.length / 2);
      if (splitIndex <= 0 || splitIndex >= nodes.length) splitIndex = Math.ceil(nodes.length / 2);
      const firstNodes = nodes.slice(0, splitIndex);
      const secondNodes = nodes.slice(splitIndex);

      const makePage = (children) => {
        const page = document.createElement('section');
        page.className = 'rp-page';
        const inner = document.createElement('div');
        inner.className = 'rp-page__inner';
        children.forEach((node) => inner.appendChild(node.cloneNode(true)));
        page.appendChild(inner);
        return page;
      };
      const fitPage = (page) => {
        paper.appendChild(page);
        const inner = page.firstElementChild;
        // scrollHeight incluye el padding; la altura útil es la de la hoja.
        const natural = inner.scrollHeight;
        if (natural > REPORT_PAGE_HEIGHT) {
          const scale = Math.max(0.55, (REPORT_PAGE_HEIGHT - 2) / natural);
          inner.style.transformOrigin = 'top left';
          inner.style.transform = `scale(${scale})`;
          inner.style.width = `${(100 / scale).toFixed(3)}%`;
        }
        page.remove();
      };
      const page1 = makePage(firstNodes);
      const page2 = makePage(secondNodes);
      fitPage(page1);
      fitPage(page2);

      const output = document.createElement('div');
      output.className = 'report-paper is-pdf is-paged';
      output.appendChild(page1);
      output.appendChild(page2);
      return output.outerHTML;
    } catch (error) {
      console.error('No se pudo paginar el informe:', error);
      return html;
    } finally {
      host.remove();
    }
  };

  const renderReportDocument = (model, folio) => paginateReportHTML(buildReportHTML(model, folio));

  const fitReportPreview = () => {
    const body = $('#reportPreviewBody');
    if (!body) return;
    const paper = body.querySelector('.report-paper.is-paged');
    if (!paper) return;
    const available = body.clientWidth - 44;
    if (available <= 0) { paper.style.zoom = ''; return; }
    const scale = Math.min(1, available / REPORT_PAGE_WIDTH);
    paper.style.zoom = scale < 0.999 ? String(scale) : '';
  };

  const openReport = async (folio) => {
    let order = getOrder(folio);
    const canUseCloud = state.cloudEnabled && window.DieboldFirebase && window.DieboldFirebase.ready();
    if (!order && canUseCloud) {
      try {
        const remote = await window.DieboldFirebase.fetchReport(folio);
        if (remote) {
          order = {
            folio,
            ...remote,
            report: remote.form ? { form: remote.form, matrix: remote.matrix } : null
          };
          state.orders = [order, ...(state.orders || [])];
          saveOrders();
        }
      } catch (error) {
        console.warn('No se pudo recuperar la orden desde la nube:', error);
      }
    }
    if (!order) return;
    // Los informes descargados desde la nube no siempre traen el detalle en la
    // orden; se recupera desde la colección `reports` para no mostrar datos ajenos.
    if ((!order.report || !order.signature) && order.hash && canUseCloud) {
      try {
        const remote = await window.DieboldFirebase.fetchReport(folio);
        if (remote) {
          order = {
            ...order,
            ...remote,
            report: remote.report || (remote.form ? { form: remote.form, matrix: remote.matrix } : order.report),
            signature: remote.signature || order.signature,
            signer: remote.signer || remote.form?.signerName || order.signer,
            role: remote.role || remote.form?.signerRole || order.role,
            hash: remote.hash || order.hash,
            firmadoEn: remote.firmadoEn || remote.utc || order.firmadoEn,
            gps: remote.gps || order.gps
          };
          state.orders = state.orders.map((item) => (item.folio === order.folio ? { ...item, ...order } : item));
          saveOrders();
        }
      } catch (error) {
        console.warn('No se pudo recuperar el informe desde la nube:', error);
      }
    }
    const model = buildReportModel(order);
    state.currentReportHTML = renderReportDocument(model, order.folio);
    state.currentReportFolio = order.folio;
    $('#reportPreviewBody').innerHTML = state.currentReportHTML;
    $('#reportModalTitle').textContent = `Informe técnico N.° ${order.folio}`;
    fitReportPreview();

    const badge = $('#reportModal .modal__head-actions .pill');
    if (badge) {
      badge.className = `pill ${model.hash ? 'pill--ok' : 'pill--warn'}`;
      badge.innerHTML = model.hash
        ? '<svg class="icon"><use href="#i-shield"/></svg> Firma PKI válida'
        : '<svg class="icon"><use href="#i-alert"/></svg> Borrador sin firma';
    }
    const note = $('#reportModal .modal__foot-note');
    if (note) {
      note.innerHTML = model.hash
        ? '<svg class="icon"><use href="#i-file"/></svg> PDF/A-3 · Firmado con PKI · Ley N.º 19.799'
        : '<svg class="icon"><use href="#i-alert"/></svg> Borrador local · sin validez legal';
    }
    openModal($('#reportModal'));
  };

  const pdfFileName = (folio) =>
    `Diebold-Informe-${String(folio || 'informe').replace(/[^\w.-]+/g, '-')}.pdf`;

  const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const withPdfBusy = async (button, label, task) => {
    if (button && button.disabled) return;
    const original = button ? button.innerHTML : '';
    if (button) {
      button.disabled = true;
      button.innerHTML = `<svg class="icon" style="animation:spin 1s linear infinite"><use href="#i-refresh"/></svg> ${label}`;
    }
    try {
      await task();
    } catch (error) {
      console.error('PDF error:', error);
      toast('error', 'No se pudo generar el PDF', 'Intente nuevamente o use la opción Imprimir.');
    } finally {
      if (button) {
        button.disabled = false;
        button.innerHTML = original;
      }
    }
  };

  const buildReportPdf = async () => {
    if (!state.currentReportHTML) {
      toast('error', 'Sin documento', 'Abra la vista previa del informe primero.');
      return null;
    }
    if (!window.html2pdf) {
      toast('error', 'Generador no disponible', 'No se cargó el generador de PDF. Recargue la página e intente nuevamente.');
      return null;
    }
    const folio = state.currentReportFolio || state.form.numeroInforme || 'informe';
    const filename = pdfFileName(folio);
    const html = paginateReportHTML(state.currentReportHTML);
    const area = $('#printArea');
    // Se renderiza fuera del flujo y fuera de la vista: así el ancho del
    // documento no se altera (causa del desplazamiento a la izquierda en móvil)
    // y la captura no depende del scroll horizontal de la página.
    area.style.display = 'block';
    area.style.position = 'absolute';
    area.style.left = '0';
    area.style.top = '0';
    area.style.width = `${REPORT_PAGE_WIDTH}px`;
    area.style.zIndex = '-1';
    area.innerHTML = html;
    try {
      const element = area.querySelector('.report-paper') || area;
      element.classList.add('is-pdf', 'is-paged');
      const worker = window.html2pdf().set({
        margin: 0,
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          backgroundColor: '#ffffff',
          logging: false,
          scrollX: 0,
          scrollY: 0
        },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait', compress: true },
        pagebreak: { mode: ['css', 'legacy'] }
      }).from(element).toPdf();
      const blob = await worker.outputPdf('blob');
      if (!blob || !blob.size) throw new Error('PDF vacío');
      return { blob, filename, folio };
    } finally {
      area.innerHTML = '';
      area.style.display = 'none';
      area.style.width = '';
      area.style.position = '';
      area.style.left = '';
      area.style.top = '';
      area.style.zIndex = '';
    }
  };

  const downloadReportPdf = async (button) => {
    await withPdfBusy(button, 'Generando…', async () => {
      const result = await buildReportPdf();
      if (!result) return;
      downloadBlob(result.blob, result.filename);
      toast('success', 'PDF descargado', `${result.filename} quedó guardado en su dispositivo.`);
    });
  };

  const shareReportPdf = async (button) => {
    const shareFolio = state.currentReportFolio || state.form.numeroInforme || '';
    const shareClient = state.form.cliente || '';
    const shareText = `Informe técnico Diebold Security${shareClient ? ` · ${shareClient}` : ''}${shareFolio ? ` · N.° ${shareFolio}` : ''}. Adjunto el PDF.`;
    const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    let supportsFileShare = false;
    try {
      const probe = new File([new Blob([''], { type: 'application/pdf' })], 'informe.pdf', { type: 'application/pdf' });
      supportsFileShare = !!(navigator.share && navigator.canShare && navigator.canShare({ files: [probe] }));
    } catch { supportsFileShare = false; }
    const isWindows = /Windows/i.test(navigator.userAgent);
    const useNativeShare = !isWindows && supportsFileShare;
    // En Windows el menú de compartir no siempre abre WhatsApp. Descargamos el PDF
    // y abrimos WhatsApp directamente para que el técnico solo tenga que adjuntarlo.
    let waWindow = null;
    if (isWindows) {
      waWindow = window.open('about:blank', '_blank');
      if (waWindow) {
        try {
          waWindow.document.write('<!doctype html><meta charset="utf-8"><title>WhatsApp</title><p style="font-family:system-ui,sans-serif;padding:24px;color:#0f172a">Preparando el informe para WhatsApp…</p>');
        } catch { /* noop */ }
      }
    }
    await withPdfBusy(button, 'Preparando…', async () => {
      const result = await buildReportPdf();
      if (!result) {
        if (waWindow && !waWindow.closed) waWindow.close();
        return;
      }
      const file = new File([result.blob], result.filename, { type: 'application/pdf' });
      const shareData = {
        files: [file],
        title: `Informe técnico N.° ${result.folio}`,
        text: shareText
      };
      if (useNativeShare) {
        try {
          await navigator.share(shareData);
          return;
        } catch (error) {
          if (error && error.name === 'AbortError') {
            if (waWindow && !waWindow.closed) waWindow.close();
            return;
          }
        }
      }
      downloadBlob(result.blob, result.filename);
      if (isWindows) {
        if (!waWindow || waWindow.closed) {
          try { waWindow = window.open(waUrl, '_blank'); } catch { waWindow = null; }
        } else {
          waWindow.location.href = waUrl;
        }
        if (waWindow) {
          toast('success', 'WhatsApp abierto', `Adjunte el archivo ${result.filename} que se descargó.`);
        } else {
          toast('info', 'PDF descargado', `Abra WhatsApp y adjunte el archivo ${result.filename}.`);
        }
        return;
      }
      toast('info', 'PDF descargado', 'Este navegador no permite compartir archivos directamente. Adjunte el PDF desde WhatsApp o correo.');
    });
  };

  const printReport = () => {
    if (!state.currentReportHTML) {
      toast('error', 'Sin documento', 'Abra una vista previa antes de imprimir.');
      return;
    }
    const area = $('#printArea');
    area.style.width = `${REPORT_PAGE_WIDTH}px`;
    area.innerHTML = paginateReportHTML(state.currentReportHTML);
    toast('info', 'Preparando impresión', 'Elija “Guardar como PDF” si desea archivar el documento.');
    const previousTitle = document.title;
    document.title = pdfFileName(state.currentReportFolio || state.form.numeroInforme).replace(/\.pdf$/, '');
    setTimeout(() => {
      window.print();
      document.title = previousTitle;
      area.innerHTML = '';
      area.style.display = 'none';
      area.style.width = '';
    }, 150);
  };

  /* ------------------------------ Modals / confirm ------------------------------ */
  let confirmCallback = null;
  let lastFocusedElement = null;

  const openModal = (modal) => {
    if (!modal) return;
    lastFocusedElement = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('is-modal-open');
    requestAnimationFrame(() => {
      const focusable = modal.querySelector('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
      if (focusable) focusable.focus({ preventScroll: true });
    });
  };

  const closeModal = (modal) => {
    if (!modal) return;
    modal.hidden = true;
    if (!$$('.modal:not([hidden])').length) document.body.classList.remove('is-modal-open');
    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
      lastFocusedElement.focus({ preventScroll: true });
    }
  };

  const askConfirm = ({ title, copy, okLabel = 'Confirmar', danger = true, onOk }) => {
    $('#confirmTitle').textContent = title;
    $('#confirmCopy').textContent = copy;
    const ok = $('#confirmOk');
    ok.textContent = okLabel;
    ok.className = `btn ${danger ? 'btn--danger' : 'btn--primary'}`;
    confirmCallback = onOk;
    openModal($('#confirmModal'));
  };

  const bindModals = () => {
    $$('[data-close]').forEach((trigger) => {
      trigger.addEventListener('click', () => closeModal($('#' + trigger.dataset.close)));
    });

    $('#confirmCancel').addEventListener('click', () => {
      confirmCallback = null;
      closeModal($('#confirmModal'));
    });
    $('#confirmOk').addEventListener('click', async () => {
      const callback = confirmCallback;
      confirmCallback = null;
      closeModal($('#confirmModal'));
      if (typeof callback === 'function') await callback();
    });

    $('#btnPrintReport').addEventListener('click', printReport);
    $('#btnEmailReport')?.addEventListener('click', sendReportByEmail);
    $('#btnDownloadReport')?.addEventListener('click', (event) => downloadReportPdf(event.currentTarget));
    $('#btnShareReport')?.addEventListener('click', (event) => shareReportPdf(event.currentTarget));

    $('#successSharePdf')?.addEventListener('click', (event) => shareReportPdf(event.currentTarget));
    $('#successDownloadPdf')?.addEventListener('click', (event) => downloadReportPdf(event.currentTarget));
    $('#successPrintPdf')?.addEventListener('click', printReport);

    $('#successGoDashboard').addEventListener('click', () => {
      closeModal($('#successModal'));
      go('dashboard');
    });
    $('#successNewReport')?.addEventListener('click', () => {
      closeModal($('#successModal'));
      state.reportSigned = false;
      state.hash = '';
      state.signedAt = null;
      state.signature = null;
      state.currentReportHTML = '';
      state.currentReportFolio = '';
      const resolved = state.user || { name: 'Lubian Carmona' };
      state.form = { ...BASE_FORM, tecnico: resolved.name };
      const floors = [...DEFAULT_FLOORS];
      state.matrix = { floors, cells: emptyCells(floors) };
      state.formLocked = false;
      try { localStorage.removeItem(STORE.draft); } catch { /* noop */ }
      state.lastSaved = null;
      state.lastAutoObs = buildAutoObs();
      renderPautaForm();
      renderMatrix();
      setFormLocked(false);
      updateSaveStamp();
      go('pauta', { fromHash: true });
      toast('success', 'Nuevo informe', 'La pauta se reinició para un nuevo servicio.');
    });

    $('#successGoOffline').addEventListener('click', () => {
      closeModal($('#successModal'));
      go('offline');
    });

    document.addEventListener('keydown', (event) => {
      const open = $$('.modal:not([hidden])');
      if (!open.length) return;
      const modal = open[open.length - 1];
      if (event.key === 'Escape') {
        closeModal(modal);
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = $$('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', modal)
        .filter((el) => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  };

  /* ------------------------------ PWA install / SW ------------------------------ */
  let deferredPrompt = null;

  const bindPwa = () => {
    const installBtn = $('#installBtn');
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      deferredPrompt = event;
      if (installBtn) installBtn.hidden = false;
    });
    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredPrompt) {
          toast('info', 'Instalar Diebold Inspector', 'Use el menú del navegador → “Agregar a pantalla de inicio”.');
          return;
        }
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
        installBtn.hidden = true;
      });
    }
    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      if (installBtn) installBtn.hidden = true;
      toast('success', 'Aplicación instalada', 'Diebold Inspector ya está disponible en su dispositivo.');
    });
    if (window.matchMedia('(display-mode: standalone)').matches && installBtn) installBtn.hidden = true;
  };

  const registerServiceWorker = () => {
    if (!('serviceWorker' in navigator)) return;
    if (!location.protocol.startsWith('http')) return;
    navigator.serviceWorker.register('./sw.js').catch(() => { /* sin soporte */ });
  };

  /* ------------------------------ Init ------------------------------ */
  const init = () => {
    initOrders();
    const hadDraft = readDrafts().length > 0 || !!readJSON(STORE.draft);
    restoreDraft();
    if (!hadDraft && CLIENTS_INFO.length) {
      const c = CLIENTS_INFO[0];
      state.form = { ...state.form, ...c.data, tecnico: state.form.tecnico || 'Lubian Carmona' };
    }
    renderPautaForm();
    renderMatrix();
    state.lastAutoObs = buildAutoObs();
    renderGps();
    renderDevice();
    updateObsCount();
    updateFirmaSummary();
    updateHashUI();
    updateSaveStamp();
    updateNetworkUI();

    bindLogin();
    bindUser();
    bindPauta();
    bindSignature();
    bindOtp();
    bindFirma();
    bindOffline();
    bindDashboard();
    bindModals();
    bindPwa();

    state.cloudEnabled = Boolean(window.DieboldFirebase && window.DieboldFirebase.isConfigured && window.DieboldFirebase.isConfigured());
    if (state.cloudEnabled) {
      window.DieboldFirebase.onAuthStateChanged((user) => {
        if (user && !state.user) {
          state.user = { email: user.email, name: user.displayName || user.email, role: resolveRole(user.email) };
          const savedDraft = readJSON(STORE.draft);
          if (savedDraft && savedDraft.form) {
            state.form = { ...BASE_FORM, ...savedDraft.form, tecnico: state.user.name };
            if (savedDraft.matrix) state.matrix = normalizeMatrix(savedDraft.matrix);
            state.lastSaved = savedDraft.updatedAt || null;
          } else {
            state.form = { ...BASE_FORM, tecnico: state.user.name };
            if (CLIENTS_INFO.length) {
              const c = CLIENTS_INFO[0];
              state.form = { ...state.form, ...c.data, tecnico: state.user.name };
            }
            const floors = [...DEFAULT_FLOORS];
            state.matrix = { floors, cells: emptyCells(floors) };
            state.lastSaved = null;
          }
          state.formLocked = false;
          state.lastAutoObs = buildAutoObs();
          renderUser();
          applyRoleVisibility();
          setFormLocked(false);
          document.body.classList.remove('is-guest');
          if (state.screen === 'login') go('pauta', { fromHash: true, silent: true });
          // Aprende el último folio emitido para no repetirlo si luego se trabaja sin señal.
          if (!isOffline() && typeof window.DieboldFirebase.fetchFolioCounter === 'function') {
            withTimeout(window.DieboldFirebase.fetchFolioCounter(), 4000, null).then((value) => {
              if (Number.isFinite(value) && value > 0) rememberFolio(String(value).padStart(6, '0'));
            });
          }
        } else {
          state.user = null;
          document.body.classList.add('is-guest');
          if (state.screen !== 'login') go('login', { fromHash: true, silent: true });
        }
      });
    }

    const remembered = readJSON(STORE.email, null);
    if (remembered && $('#loginEmail')) $('#loginEmail').value = remembered;

    startOtpTimer();
    updateClock();
    setInterval(updateClock, 1000);

    go('login', { fromHash: true, silent: true });
    try { history.replaceState({ screen: 'login' }, '', '#login'); } catch { /* noop */ }

    initVault();
    registerServiceWorker();
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

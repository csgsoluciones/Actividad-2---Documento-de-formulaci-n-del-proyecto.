/* Diebold Inspector · Firebase service (compat SDK)
   Completa firebaseConfig con los datos de tu proyecto Firebase.
   Mientras esté con valores "YOUR_...", la app funciona en modo demo local. */
(function () {
  'use strict';

  const firebaseConfig = {
    apiKey: "AIzaSyC0DH5PIkawnk-vNq99EvWQGvwqv1lkEYs",
    authDomain: "diebold-inspector.firebaseapp.com",
    projectId: "diebold-inspector",
    storageBucket: "diebold-inspector.firebasestorage.app",
    messagingSenderId: "667972631596",
    appId: "1:667972631596:web:7bed69ba2d34ed29c82589"
  };

  const isConfigured = () =>
    typeof firebase !== 'undefined' &&
    firebaseConfig.apiKey &&
    !firebaseConfig.apiKey.startsWith('YOUR_') &&
    !firebaseConfig.projectId.startsWith('YOUR_');

  let app = null;
  let auth = null;
  let db = null;
  let storage = null;

  if (isConfigured()) {
    try {
      app = firebase.initializeApp(firebaseConfig);
      auth = firebase.auth();
      db = firebase.firestore();
      storage = firebase.storage();
      // Persistencia offline de Firestore (cuando el navegador lo soporta).
      db.enablePersistence({ synchronizeTabs: true }).catch(() => { });
    } catch (error) {
      console.error('Firebase init error:', error);
    }
  }

  const ready = () => Boolean(app && auth && db);

  const signIn = async (email, password) => {
    if (!ready()) throw new Error('Firebase no configurado');
    return auth.signInWithEmailAndPassword(email, password);
  };

  const signOut = async () => {
    if (!ready()) return;
    return auth.signOut();
  };

  const onAuthStateChanged = (callback) => {
    if (!ready() || typeof callback !== 'function') return () => { };
    return auth.onAuthStateChanged(callback);
  };

  const allocateNextFolio = async (minimum) => {
    if (!ready()) return null;
    const counterRef = db.collection('counters').doc('reports');
    return db.runTransaction(async (transaction) => {
      const snap = await transaction.get(counterRef);
      const base = Number.isFinite(Number(minimum)) ? Number(minimum) : 15523;
      const stored = snap.exists ? Number(snap.data().current || 0) : 0;
      const current = Math.max(stored, base);
      const next = current + 1;
      transaction.set(counterRef, { current: next }, { merge: true });
      return String(next).padStart(6, '0');
    });
  };

  const saveReport = async (report) => {
    if (!ready() || !report || !report.folio) return null;
    const form = report.form || {};
    const payload = {
      ...report,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    const orderDoc = {
      folio: report.folio,
      cliente: form.cliente || 'Sin cliente',
      tecnico: report.tecnico || form.tecnico || '',
      fecha: form.fecha || new Date().toISOString().slice(0, 10),
      fechaCierre: form.fechaCierre || '',
      estado: report.estado || 'firmado',
      facturacion: 'Pendiente',
      monto: Number(report.monto) || 0,
      periodicity: form.periodicidad || 'Semestral',
      hash: report.hash || '',
      firmadoEn: report.utc || '',
      signer: form.signerName || '',
      role: form.signerRole || '',
      signature: report.signature || null,
      gps: report.gps || null,
      // Copia del detalle para que el dashboard pueda abrir el informe completo.
      report: { form, matrix: report.matrix || { floors: [], cells: {} } }
    };
    const batch = db.batch();
    batch.set(db.collection('reports').doc(report.folio), payload, { merge: true });
    batch.set(db.collection('orders').doc(report.folio), orderDoc, { merge: true });
    await batch.commit();
    return report.folio;
  };

  const fetchOrders = async () => {
    if (!ready()) return [];
    const snapshot = await db.collection('orders').orderBy('fecha', 'desc').limit(100).get();
    return snapshot.docs.map((doc) => ({ folio: doc.id, ...doc.data() }));
  };

  const fetchReport = async (folio) => {
    if (!ready() || !folio) return null;
    const snapshot = await db.collection('reports').doc(String(folio)).get();
    return snapshot.exists ? { folio: snapshot.id, ...snapshot.data() } : null;
  };

  const fetchFolioCounter = async () => {
    if (!ready()) return null;
    const snapshot = await db.collection('counters').doc('reports').get();
    return snapshot.exists ? Number(snapshot.data().current || 0) : null;
  };

  window.DieboldFirebase = {
    isConfigured,
    ready,
    signIn,
    signOut,
    onAuthStateChanged,
    allocateNextFolio,
    saveReport,
    fetchOrders,
    fetchReport,
    fetchFolioCounter,
    storage: () => storage
  };
})();
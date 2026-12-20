    /* ===== Helpers de fecha local y escape HTML (parche) ===== */
    // Mes local "YYYY-MM". Evita el desfase de toISOString() (UTC) en Argentina (UTC-3).
    function localYM(d) {
      const x = d instanceof Date ? d : new Date(d);
      if (isNaN(x.getTime())) return '';
      return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0');
    }
    // Fecha local "YYYY-MM-DD" (para nombres de archivo y claves diarias).
    function localDateStamp(d) {
      const x = d ? new Date(d) : new Date();
      return localYM(x) + '-' + String(x.getDate()).padStart(2, '0');
    }
    // v28: fecha y hora para los nombres de archivo (AAAA-MM-DD_HH-MM): cada archivo con su nombre, ordenados solos.
    function fileStamp(d) {
      const x = d ? new Date(d) : new Date();
      return localDateStamp(x) + '_' + String(x.getHours()).padStart(2, '0') + '-' + String(x.getMinutes()).padStart(2, '0');
    }
    // Escapa texto para insertarlo en innerHTML o en atributos con comillas.
    function escapeHtml(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    const KEYS = {
      PRODUCTS: 'paso_pos_products_v1',
      FOLDERS: 'paso_pos_folders_v1',
      SALES: 'paso_pos_sales_v1',
      AUDIT: 'paso_pos_audit_v1',
      CUSTOMERS: 'paso_pos_customers_v1',
      REWARDS: 'paso_pos_rewards_v1',
      REDEMPTIONS: 'paso_pos_redemptions_v1',
      PROMOS: 'paso_pos_promos_v1',
      CONFIG: 'paso_pos_config_v1',
      LIVE_STATE: 'paso_pos_live_state_v1',
      LAST_SYNC: 'paso_pos_last_sync_v1',
      COMBOS: 'paso_pos_combos_v1',
      CASHOUTS: 'paso_pos_cashouts_v1',
      STOCK_MOVEMENTS: 'paso_pos_stock_movements_v1',
      DELETED_PRODUCTS: 'paso_pos_deleted_products_v1'
    };

    const DEFAULT_PRODUCTS = [
      { code: '7790001', name: 'Sándwich Miga Triple JyQ', supplier: 'Elaboración Propia', category: 'Sándwiches', price: 3200, stock: 25, minStock: 6, alertedLow: false },
      { code: '7790002', name: 'Sándwich Miga Especial Pollo', supplier: 'Elaboración Propia', category: 'Sándwiches', price: 3500, stock: 18, minStock: 5, alertedLow: false },
      { code: '7790895000997', name: 'Coca-Cola Lata 310ml', supplier: 'Coca-Cola', category: 'Bebidas', price: 1600, stock: 48, minStock: 12, alertedLow: false },
      { code: '7790895001000', name: 'Sprite Lata 310ml', supplier: 'Coca-Cola', category: 'Bebidas', price: 1600, stock: 36, minStock: 10, alertedLow: false },
      { code: '70847022019', name: 'Monster Energy 473ml', supplier: 'Coca-Cola', category: 'Energizantes', price: 2900, stock: 24, minStock: 6, alertedLow: false },
      { code: '7790003', name: 'Bandeja Fiambre Surtido 250g', supplier: 'Elaboración Propia', category: 'Fiambres', price: 4200, stock: 12, minStock: 4, alertedLow: false }
    ];

    const DEFAULT_FOLDERS = [
      { name: 'Coca-Cola', subfolders: ['Bebidas', 'Energizantes'] },
      { name: 'Elaboración Propia', subfolders: ['Sándwiches', 'Fiambres'] }
    ];

    const DEFAULT_REWARDS = [
      { id: 'rew_1', title: 'Coca-Cola o Sprite Lata 310ml', pointsCost: 150 },
      { id: 'rew_2', title: 'Sándwich de Miga Triple JyQ', pointsCost: 300 },
      { id: 'rew_3', title: 'Combo Sándwich + Lata a elección', pointsCost: 420 },
      { id: 'rew_4', title: '🪵 Tabla de Madera Artesanal (Carpintería Paso)', pointsCost: 1200 }
    ];

    const DEFAULT_PROMOS = [
      {
        type: 'text',
        tag: 'CLUB PASO · PUNTOS',
        title: 'SUMÁ PUNTOS CON TU DNI',
        desc: 'Pedí anotarte en caja y canjeá tus puntos por bebidas y sándwiches',
        price: '1 PTO CADA $100'
      },
      {
        type: 'text',
        tag: 'OFERTA DEL DÍA',
        title: 'SÁNDWICH DE MIGA + COCA LATA',
        desc: 'Elaboración fresca del día · Bebida bien helada',
        price: '$ 4.500'
      },
      {
        type: 'text',
        tag: 'ENERGÍA AL PASO',
        title: 'MONSTER ENERGY 473 ML',
        desc: 'Retirala directo de la exhibidora del mostrador',
        price: '$ 2.900'
      }
    ];

    const DEFAULT_CONFIG = {
      pinHash: '',
      entryCodeHash: '',
      mustChangePin: false,
      mustChangeEntry: false,
      mpQrImage: '',
      mpAlias: 'paso.minimarket.mp',
      firebaseUrl: '',
      firebaseSecret: '',
      fbApiKey: '',
      fbEmail: '',
      fbRefreshToken: '',
      tgBotToken: '',
      tgChatId: '',
      pesosPerPoint: 100,
      waBusinessPhone: '',
      waMinDelivery: 10000,
      birthdayMinMonthlySpend: 30000,
      chanceStepPesos: 10000,
      mpFnUrl: '',
      mpAutoEnabled: false
    };

    function stripAccents(str) {
      return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    }

    /* ---------- v27: memoria del equipo ----------
       Las claves grandes (ventas, socios, productos, movimientos, historial diario…) viven en
       IndexedDB (ver 00-arranque.js): se leen de una copia en memoria (al instante) y se guardan
       en segundo plano, en orden. Lo chico sigue en localStorage como siempre. */
    const PASO_KV = (typeof window !== 'undefined' && window.__pasoKV instanceof Map) ? window.__pasoKV : null;
    const PASO_IS_CLIENT_SCREEN = (() => { try { return new URLSearchParams(location.search).get('screen') === 'cliente'; } catch (e) { return false; } })();
    function storageIsBig(key) {
      return Boolean(PASO_KV) && typeof window.__pasoIsBigKey === 'function' && window.__pasoIsBigKey(String(key));
    }
    const kvPending = new Map();   // clave → texto (o null = borrar) que falta escribir en IndexedDB
    let kvFlushTimer = null, kvFlushing = false, kvLastError = '', kvLastOkAt = 0, kvWrites = 0;
    function kvScheduleFlush() {
      if (kvFlushTimer || kvFlushing) return;
      kvFlushTimer = setTimeout(kvFlush, 0);
    }
    function kvFlush() {
      kvFlushTimer = null;
      const db = window.__pasoIDB;
      if (!db || !kvPending.size || kvFlushing) return Promise.resolve(true);
      kvFlushing = true;
      const batch = Array.from(kvPending.entries());
      kvPending.clear();
      return new Promise(resolve => {
        let tx;
        try { tx = db.transaction('kv', 'readwrite'); } catch (e) {
          batch.forEach(([k, v]) => { if (!kvPending.has(k)) kvPending.set(k, v); });
          kvFlushing = false; kvLastError = String(e && e.message || e);
          setTimeout(kvScheduleFlush, 1000);
          resolve(false); return;
        }
        const st = tx.objectStore('kv');
        batch.forEach(([k, v]) => { if (v === null) st.delete(k); else st.put(v, k); });
        const done = ok => {
          kvFlushing = false;
          if (ok) { kvLastOkAt = Date.now(); kvWrites += batch.length; kvLastError = ''; }
          else {
            // No se pudo: se vuelve a intentar (sin pisar lo que llegó después).
            batch.forEach(([k, v]) => { if (!kvPending.has(k)) kvPending.set(k, v); });
            setTimeout(kvScheduleFlush, 1500);
          }
          if (kvPending.size) kvScheduleFlush();
          resolve(ok);
        };
        tx.oncomplete = () => done(true);
        tx.onerror = (ev) => {
          kvLastError = String((tx.error && (tx.error.name + ': ' + tx.error.message)) || 'error');
          if (typeof notifyStorageProblem === 'function' && tx.error && /quota/i.test(tx.error.name || '')) notifyStorageProblem('IndexedDB', tx.error);
          try { ev.preventDefault(); } catch (e) {}
        };
        tx.onabort = () => done(false);
      });
    }
    // Espera a que todo lo pendiente quede guardado (lo usan las pruebas y el cierre de la pestaña).
    async function kvWaitIdle(maxMs = 5000) {
      const t0 = Date.now();
      while ((kvPending.size || kvFlushing || kvFlushTimer) && Date.now() - t0 < maxMs) {
        if (!kvFlushing) await kvFlush(); else await new Promise(r => setTimeout(r, 15));
      }
      return !(kvPending.size || kvFlushing);
    }
    function kvSet(key, text) {
      PASO_KV.set(key, text);
      // La pantalla del cliente solo muestra: nunca escribe datos de la caja.
      if (PASO_IS_CLIENT_SCREEN) return;
      kvPending.set(key, text);
      kvScheduleFlush();
    }

    function loadData(key, fallback) {
      try {
        const raw = storageIsBig(key) ? PASO_KV.get(String(key)) : localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    }

    function saveData(key, value) {
      try {
        if (storageIsBig(key)) { kvSet(String(key), JSON.stringify(value)); return; }
        localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {
        if (typeof notifyStorageProblem === 'function') notifyStorageProblem(key, e);
      }
    }
    function removeData(key) {
      try {
        if (storageIsBig(key)) {
          PASO_KV.delete(String(key));
          if (!PASO_IS_CLIENT_SCREEN) { kvPending.set(String(key), null); kvScheduleFlush(); }
          return;
        }
        localStorage.removeItem(key);
      } catch (e) {}
    }
    // Todas las claves guardadas que empiezan con un prefijo (en las dos memorias).
    function storageKeysWithPrefix(prefix) {
      const out = new Set();
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(prefix)) out.add(k); } } catch (e) {}
      if (PASO_KV) PASO_KV.forEach((v, k) => { if (k.startsWith(prefix)) out.add(k); });
      return Array.from(out);
    }
    // Al cerrar o esconder la pestaña: se intenta guardar enseguida lo pendiente.
    try {
      window.addEventListener('pagehide', () => { try { if (kvPending.size && !kvFlushing) kvFlush(); } catch (e) {} });
      document.addEventListener('visibilitychange', () => { try { if (document.hidden && kvPending.size && !kvFlushing) kvFlush(); } catch (e) {} });
    } catch (e) {}

    let products = loadData(KEYS.PRODUCTS, DEFAULT_PRODUCTS).map(p => ({
      ...p,
      code: p.code,
      name: p.name,
      supplier: p.supplier || 'Sin Proveedor',
      category: p.category || 'General',
      price: Number(p.price || 0),
      stock: Number(p.stock || 0),
      minStock: p.minStock !== undefined ? Number(p.minStock) : 5,
      alertedLow: Boolean(p.alertedLow),
      expiryDate: p.expiryDate || '',
      timedDiscount: p.timedDiscount || null
    }));

    let combos = loadData(KEYS.COMBOS, []);
    let cashOutflows = loadData(KEYS.CASHOUTS, []);
    let stockMovements = loadData(KEYS.STOCK_MOVEMENTS, []);
    let deletedProductCodes = loadData(KEYS.DELETED_PRODUCTS, []);

    function getEffectiveProductPrice(p) {
      if (!p) return 0;
      if (p.timedDiscount && Number(p.timedDiscount.expiresAt || 0) > Date.now()) {
        return timedPriceNow(p);   // v33: el precio en promo sigue al precio de venta
      }
      return Number(p.price || 0);
    }

    /* ---------- v33: precio de los combos y de las promos por tiempo (un solo cálculo para toda la caja) ---------- */
    // Suma de los precios de lista de ahora (null si algún producto ya no está).
    function comboNormalNow(cb) {
      let sum = 0;
      for (const it of ((cb && cb.items) || [])) {
        const p = products.find(x => String(x.code) === String(it.code));
        if (!p) return null;
        sum += Number(p.price || 0) * Number(it.qty || 1);
      }
      return sum;
    }
    // EL precio del combo (un solo cálculo para la caja, la pantalla del cliente, la lista impresa y las promos).
    function comboPriceNow(cb) {
      const fixed = Number((cb && cb.comboPrice) || 0);
      const pct = Number(cb && cb.pct);
      if (!(pct > 0 && pct < 100)) return fixed;            // combo de antes de la v33, todavía con precio fijo
      const sum = comboNormalNow(cb);
      if (!(sum > 0)) return fixed;
      const raw = sum * (1 - pct / 100);
      let price = roundPrice(raw, 100);
      if (price >= sum) price = roundPrice(raw, 10);
      if (price >= sum) price = Math.round(raw);
      return price > 0 ? price : fixed;
    }
    // Los combos de la compra en curso quedan como estaban cuando arrancó esa compra (igual que el precio de cada
    // renglón, que se fija al escanear). Si en el medio llega un precio nuevo, un combo nuevo o se borra uno, el
    // total de ESA compra no cambia: lo que se le mostró al cliente es lo que se cobra y lo que se registra.
    let v33CartCombos = null, v33CartRef = null;
    function cartCombos() {
      let c = null;
      try { c = cart; } catch (e) {}
      if (!Array.isArray(c) || !c.length) { v33CartCombos = null; v33CartRef = null; return combos || []; }
      if (!v33CartCombos || v33CartRef !== c) {
        v33CartRef = c;
        v33CartCombos = (combos || []).filter(cb => cb && Array.isArray(cb.items) && cb.items.length)
          .map(cb => ({ id: cb.id, name: cb.name, items: cb.items.map(i => ({ ...i })), comboPrice: comboPriceNow(cb) }));
      }
      return v33CartCombos;
    }
    // Precio en promo: % sobre el precio de ahora, redondeado para arriba. A $100 por defecto; si ese redondeo se
    // come más de la cuarta parte del descuento (productos baratos), va a $10. Nunca queda igual al precio de siempre.
    function timedPriceFor(base, pct, step) {
      base = Number(base || 0); pct = Number(pct || 0);
      if (!(base > 0) || !(pct > 0 && pct < 100)) return base;
      const raw = base * (1 - pct / 100), disc = base - raw;
      let s = Number(step); if (!Number.isFinite(s) || s < 0) s = 100;
      let promo = s > 0 ? roundPrice(raw, s) : Math.round(raw);
      if (s > 10 && promo - raw > disc / 4) promo = roundPrice(raw, 10);
      if (promo <= 0 || promo >= base) promo = Math.round(raw);
      return promo;
    }
    function timedPriceNow(p) {
      const td = p && p.timedDiscount, base = Number((p && p.price) || 0);
      if (!td) return base;
      // Descuentos puestos antes de la v33 (sin "step"): siguen con el precio que tenían hasta que venzan.
      const promo = td.step === undefined ? Number(td.promoPrice || base) : timedPriceFor(base, td.percent, td.step);
      return promo > 0 && promo < base ? promo : base;
    }

    function sweepExpiredTimedDiscounts() {
      const now = Date.now();
      let changed = false;
      products.forEach(p => {
        if (p.timedDiscount && Number(p.timedDiscount.expiresAt || 0) <= now) {
          p.timedDiscount = null;
          changed = true;
        }
      });
      if (changed) {
        saveData(KEYS.PRODUCTS, products);
        renderQuickButtons();
        if (document.getElementById('adminModal')?.classList.contains('open')) {
          renderAdminProducts();
        }
      }
    }
    setInterval(sweepExpiredTimedDiscounts, 15000);

    let folders = loadData(KEYS.FOLDERS, DEFAULT_FOLDERS);

    function syncFoldersFromProducts() {
      let changed = false;
      products.forEach(p => {
        const supName = (p.supplier || 'Sin Proveedor').trim();
        const catName = (p.category || 'General').trim();
        let supObj = folders.find(f => f.name.toLowerCase() === supName.toLowerCase());
        if (!supObj) {
          supObj = { name: supName, subfolders: [] };
          folders.push(supObj);
          changed = true;
        }
        if (catName && catName !== 'General' && !supObj.subfolders.some(s => s.toLowerCase() === catName.toLowerCase())) {
          supObj.subfolders.push(catName);
          changed = true;
        } else if (catName === 'General' && supObj.subfolders.length === 0) {
          supObj.subfolders.push('General');
          changed = true;
        }
      });
      if (changed) saveData(KEYS.FOLDERS, folders);
    }
    syncFoldersFromProducts();

    const SHIFT_CUTOFF_KEY = 'paso_pos_shift_cutoff_v1';
    let sales = loadData(KEYS.SALES, []);
    let shiftCutoffId = Number(localStorage.getItem(SHIFT_CUTOFF_KEY) || 0);
    // v28: el turno actual arranca siempre después del cierre de turno más nuevo que tenga el equipo
    // (lo haya hecho la caja, Admin o el celu).
    function adoptCutoffFromCloses() {
      let max = 0;
      for (const s of sales) if (s && s.entryType === 'SHIFT_CLOSE' && Number(s.id || 0) > max) max = Number(s.id || 0);
      if (max > Number(shiftCutoffId || 0)) {
        shiftCutoffId = max;
        try { localStorage.setItem(SHIFT_CUTOFF_KEY, String(max)); } catch (e) {}
        return true;
      }
      return false;
    }
    try { adoptCutoffFromCloses(); } catch (e) {}
    let auditLogs = loadData(KEYS.AUDIT, []);
    let customers = loadData(KEYS.CUSTOMERS, []).map(c => ({
      ...c,
      points: Number(c.points || 0),
      chances: Number(c.chances || 0),
      visits: Number(c.visits || 0)
    }));
    let rewards = loadData(KEYS.REWARDS, DEFAULT_REWARDS);
    let redemptions = loadData(KEYS.REDEMPTIONS, []);
    let promos = loadData(KEYS.PROMOS, DEFAULT_PROMOS);
    // v23: animaciones pixel de la segunda pantalla (se sincronizan por la nube)
    const ANIMS_KEY = 'paso_pos_anims_v1';
    let pasoAnims = loadData(ANIMS_KEY, []);
    if (!Array.isArray(pasoAnims)) pasoAnims = [];
    let config = { ...DEFAULT_CONFIG, ...loadData(KEYS.CONFIG, {}) };
    let lastSyncedAt = Number(loadData(KEYS.LAST_SYNC, 0));

    // Registro de movimientos que se guarda en cada equipo (Seguridad muestra hasta 30 días).
    const AUDIT_KEEP = 2500;
    let cart = [];
    // Últimos productos pasados (para "Quitar último" con la tecla Supr).
    let lastScanStack = [];
    let selectedCustomerDni = null;
    let qrActive = false;
    let qrDisplayAmount = null;
    let activeFilter = { type: 'ALL', supplier: '', category: '' };
    let isAllProductsListCollapsed = false;
    let isSuppliersTreeCollapsed = false;
    let expandedSuppliers = new Set();
    let supplierSearchQuery = '';
    let supplierDropdownActiveIndex = -1;
    let selectedCodes = new Set();
    let mobileUnlocked = false;
    let mobOnlyLowStock = false;

    // IDs únicos entre dispositivos: timestamp + sufijo aleatorio.
    // Número único y siempre creciente en este equipo. Antes se podían repetir dos números
    // generados en el mismo milisegundo (por ejemplo, los productos de una misma venta).
    let lastGeneratedId = 0;
    function generateUniqueNumericId() {
      let id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
      if (id <= lastGeneratedId) id = lastGeneratedId + 1;
      lastGeneratedId = id;
      return id;
    }

    // Movimientos de inventario idempotentes: cada operación se aplica una sola vez en la nube.
    // v33: fixedId (opcional) = número fijo del movimiento, para lo que no se puede aplicar dos veces desde dos equipos.
    function recordStockMovement(code, delta, reason, fixedId) {
      const qty = Number(delta || 0);
      if (!code || !Number.isFinite(qty) || qty === 0) return;
      if (fixedId && stockMovements.some(m => m && String(m.id) === String(fixedId))) return;
      stockMovements.unshift({ id: fixedId || generateUniqueNumericId(), code: String(code), delta: qty, reason: String(reason || 'ajuste'), createdAt: Date.now() });
      if (stockMovements.length > 10000) stockMovements.length = 10000;
      saveStockMovementsSoon();
    }

    // Se guarda una sola vez por operación (una venta con varios productos no reescribe todo cada vez).
    let stockMovementsSaveTimer = null;
    function flushStockMovementsSave() {
      if (stockMovementsSaveTimer) { clearTimeout(stockMovementsSaveTimer); stockMovementsSaveTimer = null; }
      saveData(KEYS.STOCK_MOVEMENTS, stockMovements);
    }
    function saveStockMovementsSoon() {
      if (stockMovementsSaveTimer) return;
      stockMovementsSaveTimer = setTimeout(flushStockMovementsSave, 0);
    }
    window.addEventListener('pagehide', () => { if (stockMovementsSaveTimer) flushStockMovementsSave(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && stockMovementsSaveTimer) flushStockMovementsSave(); });

    // extra: datos de más para Seguridad (conteos, arqueos). Cada evento guarda el equipo y la hora con segundos.
    function recordAuditEvent(kind, detail, amount = 0, extra) {
      const now = new Date();
      let device = '';
      try { device = deviceLabel(); } catch (e) {}
      auditLogs.unshift({
        ...(extra && typeof extra === 'object' ? extra : {}),
        id: generateUniqueNumericId(),
        isoDate: now.toISOString(),
        dateStr: now.toLocaleDateString('es-AR'),
        timeStr: now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        kind,
        detail,
        amount: Number(amount || 0),
        device
      });
      auditLogs = auditLogs.slice(0, AUDIT_KEEP);
      saveData(KEYS.AUDIT, auditLogs);
    }

    function filterAuditLogsByPeriod(period) {
      const now = new Date();
      const todayStr = now.toLocaleDateString('es-AR');
      const daysMs = period === 'month' ? 30 * 86400000 : 7 * 86400000;
      const cutoff = now.getTime() - daysMs;

      return auditLogs.filter(a => {
        if (period === 'shift') return Number(a.id || 0) > shiftCutoffId;
        if (period === 'today') return a.dateStr === todayStr;
        if (period === 'week' || period === 'month') {
          if (a.isoDate) return new Date(a.isoDate).getTime() >= cutoff;
          return a.dateStr === todayStr;
        }
        return true;
      });
    }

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

    function loadData(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    }

    function saveData(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {
        if (typeof notifyStorageProblem === 'function') notifyStorageProblem(key, e);
      }
    }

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
        return Number(p.timedDiscount.promoPrice || p.price);
      }
      return Number(p.price || 0);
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
    function recordStockMovement(code, delta, reason) {
      const qty = Number(delta || 0);
      if (!code || !Number.isFinite(qty) || qty === 0) return;
      stockMovements.unshift({ id: generateUniqueNumericId(), code: String(code), delta: qty, reason: String(reason || 'ajuste'), createdAt: Date.now() });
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

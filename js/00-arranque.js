    /* =========================================================
       v27 · ARRANQUE Y MEMORIA GRANDE (IndexedDB)
       Antes de cargar la caja, trae a memoria los datos grandes (ventas, socios, stock,
       movimientos, historial diario…) que ahora se guardan en IndexedDB: una memoria del
       navegador mucho más grande que la de antes (localStorage, ~5 MB). Después carga el
       resto de los archivos en orden.
       - La primera vez pasa solos los datos que estaban en la memoria vieja.
       - Si el navegador no tiene IndexedDB (raro), sigue como antes con la memoria vieja.
       ========================================================= */
    (function () {
      const FILES = [
        '00-core.js', '00a-seguridad.js', '00b-historial-y-control.js', '00c-pedidos-tandas-etiquetas.js',
        '00d-club-registro.js', '00e-notas-ganadores-cumple.js', '00f-qr-real.js', '01-cloud-sync.js',
        '02-telegram-alertas.js', '04-fidelizacion-club.js', '05-pantalla-doble-sync.js', '06-caja.js',
        '07-cobro.js', '08-importador-stock.js', '09-promos-retiros-admin.js', '10-pin-etiquetas-catalogo.js',
        '11-clientes-premios.js', '12-proveedores.js', '13-reportes-cierre-rotacion.js', '14-vista-movil-dueno.js',
        '15-segunda-pantalla.js', '16-camara-movil.js', '17-ventanas-y-lector.js', '18-tarjeta-y-control.js',
        '19-club-mes.js', '20-espera-y-ultimo.js', '21-seguridad.js', '22-productos-celu.js',
        '23-admin-menu.js', '24-control-dia-y-barra.js', '25-personas.js', '26-v23-arreglos.js',
        '27-pixel-motor.js', '28-pantalla-cliente.js', '29-clientes-y-canjes.js', '30-resumen-negocio.js',
        '31-v24-compra.js', '32-v25-admin.js', '33-v26-caja.js', '34-v27-caja.js'
      ];
      const DB_NAME = 'paso_pos_db';
      const DB_VERSION = 1;
      // Claves grandes: viven en IndexedDB. Todo lo demás (configuración, promos, animaciones,
      // pantalla del cliente, marcas chicas) sigue en la memoria de siempre.
      const BIG_KEYS = [
        'paso_pos_sales_v1', 'paso_pos_audit_v1', 'paso_pos_customers_v1', 'paso_pos_redemptions_v1',
        'paso_pos_cashouts_v1', 'paso_pos_stock_movements_v1', 'paso_pos_products_v1', 'paso_pos_sync_v5',
        'paso_pos_daily_names_v1', 'paso_pos_orders_v1', 'paso_pos_batches_v1', 'paso_pos_winners_v1'
      ];
      const BIG_PREFIX = ['paso_pos_daily_v1:'];
      function isBig(k) { return BIG_KEYS.indexOf(k) >= 0 || BIG_PREFIX.some(p => String(k).indexOf(p) === 0); }
      window.__pasoIsBigKey = isBig;
      window.__pasoKV = null;        // Map clave → texto (JSON), o null si se usa la memoria vieja
      window.__pasoIDB = null;       // conexión abierta
      window.__pasoReady = false;
      window.__pasoBoot = { started: Date.now(), mode: '', migrated: 0, ms: 0, error: '' };

      // Los archivos se piden todos juntos (en paralelo) y se ejecutan en orden.
      function loadScripts() {
        if (typeof pasoHomeOk === 'function' && !pasoHomeOk()) return;
        let left = FILES.length;
        const done = () => {
          if (--left > 0) return;
          window.__pasoBoot.ms = Date.now() - window.__pasoBoot.started;
          window.__pasoReady = true;
          try { const h = document.getElementById('pasoBootHide'); if (h) h.remove(); } catch (e) {}
          try { window.dispatchEvent(new Event('paso-ready')); } catch (e) {}
        };
        FILES.forEach(f => {
          const s = document.createElement('script');
          s.src = 'js/' + f;
          s.async = false;
          s.onload = done;
          s.onerror = () => { console.error('Paso: no cargó ' + f); done(); };
          document.body.appendChild(s);
        });
      }
      // Mientras se abre la memoria, el navegador ya va bajando los archivos.
      try {
        FILES.forEach(f => {
          const l = document.createElement('link');
          l.rel = 'preload'; l.as = 'script'; l.href = 'js/' + f;
          document.head.appendChild(l);
        });
      } catch (e) {}

      function fallback(err) {
        window.__pasoKV = null;
        window.__pasoBoot.mode = 'localStorage';
        window.__pasoBoot.error = String((err && err.message) || err || '');
        loadScripts();
      }

      function openDb() {
        return new Promise((resolve, reject) => {
          let req;
          try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { reject(e); return; }
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
            if (!db.objectStoreNames.contains('arch')) db.createObjectStore('arch');
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
          req.onblocked = () => reject(new Error('IndexedDB bloqueada'));
        });
      }

      function readAll(db) {
        return new Promise((resolve, reject) => {
          const map = new Map();
          const tx = db.transaction('kv', 'readonly');
          const st = tx.objectStore('kv');
          const req = st.openCursor();
          req.onsuccess = () => {
            const cur = req.result;
            if (cur) { map.set(String(cur.key), String(cur.value)); cur.continue(); }
          };
          tx.oncomplete = () => resolve(map);
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error || new Error('lectura cancelada'));
        });
      }

      // La primera vez: los datos grandes que estaban en la memoria vieja pasan a IndexedDB.
      function migrate(db, map) {
        if (map.has('__migrated')) return Promise.resolve(map);
        const moved = [];
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && isBig(k)) moved.push(k);
          }
        } catch (e) {}
        return new Promise((resolve, reject) => {
          const tx = db.transaction('kv', 'readwrite');
          const st = tx.objectStore('kv');
          moved.forEach(k => {
            const v = localStorage.getItem(k);
            if (v != null && !map.has(k)) { st.put(v, k); map.set(k, v); }
          });
          const stamp = new Date().toISOString();
          st.put(stamp, '__migrated');
          map.set('__migrated', stamp);
          tx.oncomplete = () => {
            // Recién cuando quedó guardado se libera la memoria vieja.
            moved.forEach(k => { try { localStorage.removeItem(k); } catch (e) {} });
            window.__pasoBoot.migrated = moved.length;
            resolve(map);
          };
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error || new Error('migración cancelada'));
        });
      }

      async function boot() {
        if (typeof pasoHomeOk === 'function' && !pasoHomeOk()) return;
        if (!('indexedDB' in window) || !window.indexedDB) { fallback('sin IndexedDB'); return; }
        try {
          const db = await openDb();
          let map = await readAll(db);
          map = await migrate(db, map);
          db.onversionchange = () => { try { db.close(); } catch (e) {} };
          window.__pasoIDB = db;
          window.__pasoKV = map;
          window.__pasoBoot.mode = 'indexeddb';
          // Que Chrome no borre estos datos si le falta lugar en el disco.
          try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(v => { window.__pasoBoot.persisted = Boolean(v); }).catch(() => {}); } catch (e) {}
          loadScripts();
        } catch (e) {
          console.error('Paso: no se pudo abrir IndexedDB, se usa la memoria de siempre', e);
          fallback(e);
        }
      }
      boot();
    })();

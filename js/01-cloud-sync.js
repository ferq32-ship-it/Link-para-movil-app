    /* =========================================================
       CLOUD SYNC ENGINE v5 (FIREBASE REALTIME DATABASE)
       Sincronización incremental: cada venta, producto, cliente, etc. es un
       registro propio. Se sube y se baja solo lo que cambió.
       ========================================================= */
    const SYNC_ROOT = '/paso_pos_v5';
    // Arma la URL de Firebase. Con cuenta segura usa el token de sesión; si no, la clave antigua (si existe).
    function fbUrl(sub = '') {
      const base = (config.firebaseUrl || '').trim().replace(/\/+$/, '');
      if (!base || !pasoFbAllowed(base)) return null;
      let query = '';
      if (fbAuthConfigured()) {
        if (FB_AUTH.idToken) query = '?auth=' + encodeURIComponent(FB_AUTH.idToken);
      } else {
        // v30: la clave secreta vieja ya no se usa (era una llave maestra guardada en el navegador); solo queda para las pruebas locales.
        const secret = PASO_LOCAL_TEST ? (config.firebaseSecret || '').trim() : '';
        if (secret) query = '?auth=' + encodeURIComponent(secret);
      }
      return `${base}${SYNC_ROOT}${sub}.json` + query;
    }

    function getFirebaseEndpoint() { return fbUrl(''); }

    // Igual que la anterior, pero antes renueva el token de sesión si hace falta.
    async function getFirebaseEndpointAsync() {
      if (fbAuthConfigured()) {
        try { await fbEnsureToken(); } catch (e) { console.error('Login Firebase:', e); }
      }
      return fbUrl('');
    }

    function updateSyncBadges(status, text) {
      // Con la nube conectada se muestra la hora de la última revisión: si cambia, está sincronizando.
      if (status === 'online' && text.indexOf('Nube Conectada') >= 0) {
        text += ' · ' + new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
      }
      const pills = [document.getElementById('syncStatusPill'), document.getElementById('mobSyncBadge')];
      pills.forEach(el => {
        if (!el) return;
        el.className = 'sync-pill' + (status === 'online' ? ' online' : (status === 'offline' ? ' offline' : ''));
        el.textContent = text;
      });
    }

    let maintenanceResetInProgress = false;

    /* ---------- Estado de sincronización (guardado en este equipo) ---------- */
    const SYNC_STATE_KEY = 'paso_pos_sync_v5';
    const SYNC_LISTS = ['sales', 'cashOutflows', 'auditLogs', 'stockMovements', 'applied'];
    const syncState = (() => {
      const s = loadData(SYNC_STATE_KEY, null) || {};
      const sent = s.sent || {};
      return {
        cursors: s.cursors || {},
        snap: s.snap || {},
        stockBase: s.stockBase || {},
        metaSeen: Number(s.metaSeen || 0),
        resetSeen: s.resetSeen || '',
        winnersMigrated: Number(s.winnersMigrated || 0),
        cutoffSeen: Number(s.cutoffSeen || 0),
        stockMoved: Array.isArray(s.stockMoved) ? s.stockMoved : [],   // v33: códigos de producto cambiados, para avisarle a la nube
        stockFullAt: Number(s.stockFullAt || 0),
        appliedFloor: Number(s.appliedFloor || 0),
        animsSeen: Number(s.animsSeen || 0),
        animsFetchAt: Number(s.animsFetchAt || 0),
        sent: Object.fromEntries(SYNC_LISTS.map(k => [k, Array.isArray(sent[k]) ? sent[k] : []]))
      };
    })();
    // Cuántos ids se recuerdan por lista. Para el stock tiene que ser MÁS que los movimientos que se
    // guardan en el equipo (10.000): si no, al recargar, movimientos ya subidos parecerían nuevos.
    const SENT_CAP = { sales: 6000, cashOutflows: 6000, auditLogs: 6000, stockMovements: 15000, applied: 15000 };
    // Resguardo: ningún movimiento más viejo que el más viejo recordado como aplicado puede estar pendiente.
    if (!syncState.appliedFloor && syncState.sent.applied.length >= 6000) {
      syncState.appliedFloor = Math.min(...syncState.sent.applied.map(Number).filter(Number.isFinite));
    }
    const sentSets = Object.fromEntries(SYNC_LISTS.map(k => [k, new Set(syncState.sent[k])]));
    function persistSyncState() {
      SYNC_LISTS.forEach(k => {
        const all = Array.from(sentSets[k]);
        const cap = SENT_CAP[k] || 6000;
        if (k === 'applied' && all.length > cap) {
          const kept = all.slice(-cap);
          const floor = Math.min(...kept.map(Number).filter(Number.isFinite));
          if (Number.isFinite(floor)) syncState.appliedFloor = Math.max(Number(syncState.appliedFloor || 0), floor);
        }
        syncState.sent[k] = all.slice(-cap);
      });
      saveData(SYNC_STATE_KEY, syncState);
    }
    // Marca una venta (u otro registro) como modificada para que se vuelva a subir.
    function markSaleForResync(id) { sentSets.sales.delete(String(id)); }

    /* ---------- Utilidades ---------- */
    function fbKey(s) {
      return String(s).replace(/[%.$#\[\]\/]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')).replace(/[\u0000-\u001f\u007f]/g, '');
    }
    function fbUnkey(k) { return String(k).replace(/%([0-9A-F]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16))); }
    function isEmptyish(v) {
      return v === undefined || v === null || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && v !== null && Object.keys(v).length === 0);
    }
    function stableStr(v) {
      if (v === null || typeof v !== 'object') return JSON.stringify(v);
      if (Array.isArray(v)) return '[' + v.map(stableStr).join(',') + ']';
      return '{' + Object.keys(v).sort().filter(k => !isEmptyish(v[k])).map(k => JSON.stringify(k) + ':' + stableStr(v[k])).join(',') + '}';
    }
    function hashStr(s) {
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
      return (h >>> 0).toString(36) + s.length.toString(36);
    }
    function cloudClone(o) { return JSON.parse(JSON.stringify(o)); }
    function productCloudRec(p) { const c = cloudClone(p); delete c.stock; return c; }
    /* v33: los productos se sincronizan POR CAMPO. Antes se subía el producto entero y "lo de acá gana":
       una caja sin internet que tocaba un campo suyo (aviso de poco stock, etiqueta impresa) pisaba al
       volver el precio y el costo que el dueño había cambiado desde el celu. Ahora cada equipo recuerda
       la última copia sincronizada de cada producto (prodBase), sube solo los campos que cambió y, al
       bajar, toma de la nube los campos que acá no se tocaron. */
    const PROD_BASE_KEY = 'paso_pos_prodbase_v1';
    let prodBase = loadData(PROD_BASE_KEY, null) || {};
    if (!prodBase || typeof prodBase !== 'object' || Array.isArray(prodBase)) prodBase = {};
    let prodBaseDirty = false;
    function persistProdBase() { if (!prodBaseDirty) return; prodBaseDirty = false; saveData(PROD_BASE_KEY, prodBase); }
    function fieldNorm(v) { return isEmptyish(v) ? '' : stableStr(v); }
    function changedProductFields(rec, base) {
      const out = [];
      new Set([...Object.keys(rec || {}), ...Object.keys(base || {})]).forEach(f => { if (f !== '_u' && f !== 'deleted' && fieldNorm(rec[f]) !== fieldNorm(base[f])) out.push(f); });
      return out;
    }
    // Productos que ya estaban sincronizados antes de la v33: su copia base es la de ahora.
    function ensureProdBase() {
      const snap = snapOf('products');
      products.forEach(p => {
        if (!p) return;
        const key = fbKey(p.code);
        if (prodBase[key] || !snap[key] || snap[key] === 'del') return;
        const rec = productCloudRec(p);
        if (snap[key] === hashStr(stableStr(rec))) { prodBase[key] = rec; prodBaseDirty = true; }
      });
    }
    function httpError(r) { return new Error('HTTP ' + (r && r.status)); }
    async function runLimited(items, limit, fn) {
      const queue = items.slice();
      const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
        while (queue.length) { const it = queue.shift(); await fn(it); }
      });
      await Promise.all(workers);
    }

    // v25: ¿hay que bajar las animaciones? Solo si cambió su marca. Si la nube todavía no tiene
    // marca (equipos viejos), como mucho una vez cada 30 minutos.
    function animsNeedFetch(meta) {
      const at = Number((meta && meta.animsAt) || 0);
      if (at) return at > Number(syncState.animsSeen || 0);
      return Date.now() - Number(syncState.animsFetchAt || 0) > 30 * 60000;
    }
    async function fbJson(method, path, body, opts = {}) {
      const url = fbRawUrl(SYNC_ROOT + path, opts.query);
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (opts.etag) headers['X-Firebase-ETag'] = 'true';
      if (opts.ifMatch) headers['If-Match'] = opts.ifMatch;
      // Tiempo máximo de 15 s para el pedido y la lectura de la respuesta.
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      try {
        const res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, cache: 'no-store', signal: ctrl.signal });
        if (res.status === 401 || res.status === 403) fbInvalidateToken();
        let json = null;
        try { json = await res.json(); } catch (e) {}
        return { ok: res.ok, status: res.status, json, etag: res.headers.get('ETag') };
      } finally { clearTimeout(timer); }
    }

    /* ---------- Qué colecciones se sincronizan y cómo ---------- */
    const SYNC_DEFS = {
      products:    { list: () => products,                keyOf: p => fbKey(p.code), rec: productCloudRec },
      customers:   { list: () => customers,               keyOf: c => fbKey(c.dni),  rec: cloudClone },
      folders:     { list: () => folders,                 keyOf: f => fbKey(f.name), rec: cloudClone },
      rewards:     { list: () => rewards,                 keyOf: r => fbKey(r.id),   rec: cloudClone },
      redemptions: { list: () => redemptions,             keyOf: r => fbKey(r.id),   rec: cloudClone },
      orders:      { list: () => purchaseOrders,          keyOf: o => fbKey(o.id),   rec: cloudClone },
      batches:     { list: () => productBatches,          keyOf: b => fbKey(b.id),   rec: cloudClone },
      winners:     { list: () => clubWinnersArr,          keyOf: w => fbKey(w.id),   rec: cloudClone },
      notes:       { list: () => ownerNotes,              keyOf: n => fbKey(n.id),   rec: cloudClone },
      anims:       { list: () => pasoAnims,               keyOf: a => fbKey(a.id),   rec: cloudClone },
      // v33: los combos viajan a todos los equipos (antes quedaban solo en el equipo donde se armaban).
      combos:      { list: () => combos,                  keyOf: c => fbKey(c.id),   rec: cloudClone },
      shared:      { list: () => [buildSharedConfig()],   keyOf: () => 'cfg',        rec: cloudClone }
    };
    const MUTABLE_NAMES = Object.keys(SYNC_DEFS);
    const APPEND_NAMES = ['sales', 'cashOutflows', 'auditLogs', 'stockMovements'];
    const FIRST_LOAD_LIMIT = { sales: 500, cashOutflows: 500, auditLogs: 1500, stockMovements: 1000 };
    // Colecciones chicas que se bajan enteras (no necesitan índice en las reglas de Firebase).
    const FULL_FETCH = new Set(['winners', 'notes', 'anims', 'combos']);

    function snapOf(name) { return syncState.snap[name] || (syncState.snap[name] = {}); }
    function recHash(name, item) { return hashStr(stableStr(SYNC_DEFS[name].rec(item))); }
    function isDirty(name, item) {
      const key = SYNC_DEFS[name].keyOf(item);
      return snapOf(name)[key] !== recHash(name, item);
    }

    function hasMeaningfulLocalData() {
      const defCodes = new Set((typeof DEFAULT_PRODUCTS !== 'undefined' ? DEFAULT_PRODUCTS : []).map(d => String(d.code)));
      return sales.length > 0 || customers.length > 0 || purchaseOrders.length > 0 || productBatches.length > 0 || products.some(p => !defCodes.has(String(p.code)));
    }

    /* ---------- Stock: cada código se actualiza de forma atómica ---------- */
    function pendingStockByCode() {
      const m = {};
      stockMovements.forEach(mv => {
        if (!mv || mv.id == null || sentSets.applied.has(String(mv.id))) return;
        if (syncState.appliedFloor && Number(mv.id) < syncState.appliedFloor) return;   // ya aplicado hace tiempo
        (m[mv.code] || (m[mv.code] = [])).push(mv);
      });
      return m;
    }
    function sumDelta(list) { return (list || []).reduce((a, m) => a + Number(m.delta || 0), 0); }

    // Si el stock local cambió sin registrar un movimiento (ej. deshacer, restaurar), se registra el ajuste.
    function reconcileLocalStock() {
      const pend = pendingStockByCode();
      products.forEach(p => {
        const key = fbKey(p.code);
        const base = syncState.stockBase[key];
        if (base === undefined) return;
        const expected = Math.max(0, base + sumDelta(pend[p.code]));
        const diff = Number(p.stock || 0) - expected;
        if (Math.abs(diff) > 1e-9) recordStockMovement(p.code, diff, 'ajuste directo');
      });
    }

    async function applyPendingStock(batch) {
      const pend = pendingStockByCode();
      const uninit = products.filter(p => syncState.stockBase[fbKey(p.code)] === undefined);
      const codes = Array.from(new Set([...Object.keys(pend), ...uninit.map(p => String(p.code))]));
      if (!codes.length) return;
      // Alta masiva (primer uso): se baja el mapa de stock una sola vez.
      let cloudMap = null;
      if (uninit.length > 20) {
        const r = await fbJson('GET', '/stock');
        if (!r.ok) throw httpError(r);
        cloudMap = r.json || {};
      }
      const perCode = [];
      codes.forEach(code => {
        const key = fbKey(code);
        const p = products.find(x => String(x.code) === code);
        const list = (pend[code] || []).slice().reverse();
        const isUninit = syncState.stockBase[key] === undefined;
        if (cloudMap && isUninit) {
          const node = cloudMap[key];
          if (node === undefined || node === null) {
            const v0 = p ? Math.max(0, Number(p.stock || 0)) : Math.max(0, sumDelta(list));
            batch['stock/' + key] = { v: v0, a: list.map(m => String(m.id)).slice(-8) };
            syncState.stockBase[key] = v0;
            list.forEach(m => sentSets.applied.add(String(m.id)));
          } else { perCode.push({ code, key, p, list, isUninit }); }
        } else { perCode.push({ code, key, p, list, isUninit }); }
      });
      await runLimited(perCode, 6, async ({ code, key, p, list, isUninit }) => {
        // Ventas que entraron mientras se esperaba a la nube: no están en "list" y siguen pendientes.
        const listIds = new Set(list.map(m => String(m.id)));
        const lateDelta = () => sumDelta((pendingStockByCode()[code] || []).filter(m => !listIds.has(String(m.id))));
        for (let attempt = 0; attempt < 8; attempt++) {
          const r = await fbJson('GET', '/stock/' + key, undefined, { etag: true });
          if (!r.ok) throw httpError(r);
          // v33: a este producto le cambiaron el código desde otro equipo (la nube dice a cuál fue su stock).
          if (r.json && r.json.to !== undefined && r.json.to !== null && String(r.json.to) !== String(code)) {
            const known = snapOf('products')[key];
            if (!p || (known && known !== 'del')) {
              // Lo pendiente de acá (ventas hechas sin internet) pasa al código nuevo y se aplica en la próxima vuelta.
              const to = String(r.json.to);
              list.forEach(m => { m.code = to; });
              if (p) syncState.stockBase[key] = Math.max(0, Number(p.stock || 0));
              saveStockMovementsSoon();
              pushQueued = true;
              return;
            }
            // Es un producto NUEVO cargado con un código que había quedado libre: arranca su propia cuenta.
            const v0 = Math.max(0, Number(p.stock || 0) - lateDelta());
            const w = await fbJson('PUT', '/stock/' + key, { v: v0, a: list.map(m => String(m.id)).slice(-8) }, { ifMatch: r.etag });
            if (w.status === 412) continue;
            if (!w.ok) throw httpError(w);
            list.forEach(m => sentSets.applied.add(String(m.id)));
            syncState.stockBase[key] = v0;
            return;
          }
          if (r.json === null) {
            const v0 = p ? Math.max(0, Number(p.stock || 0) - lateDelta()) : Math.max(0, sumDelta(list));
            const w = await fbJson('PUT', '/stock/' + key, { v: v0, a: list.map(m => String(m.id)).slice(-8) }, { ifMatch: r.etag || 'null_etag' });
            if (w.status === 412) continue;
            if (!w.ok) throw httpError(w);
            list.forEach(m => sentSets.applied.add(String(m.id)));
            syncState.stockBase[key] = v0;
            return;
          }
          let v = Number(r.json.v || 0);
          const a = Array.isArray(r.json.a) ? r.json.a.map(String) : (r.json.a ? Object.values(r.json.a).map(String) : []);
          let changed = false;
          list.forEach(m => {
            const id = String(m.id);
            if (!a.includes(id)) { v = Math.max(0, v + Number(m.delta || 0)); a.push(id); changed = true; }
          });
          if (changed) {
            const w = await fbJson('PUT', '/stock/' + key, { v, a: a.slice(-8) }, { ifMatch: r.etag });
            if (w.status === 412) continue;
            if (!w.ok) throw httpError(w);
          }
          list.forEach(m => sentSets.applied.add(String(m.id)));
          syncState.stockBase[key] = v;
          if (isUninit && p) p.stock = Math.max(0, v + lateDelta());
          return;
        }
        throw new Error('Stock: demasiados cambios simultáneos');
      });
      // v33: códigos cambiados en este equipo: una vez que el código nuevo ya tiene su stock en la nube, se deja
      // anotado en el viejo a dónde fue.
      for (const mv of (Array.isArray(syncState.stockMoved) ? syncState.stockMoved.slice() : [])) {
        if (!mv || syncState.stockBase[fbKey(mv.to)] === undefined) continue;
        const w = await fbJson('PATCH', '/stock/' + fbKey(mv.from), { to: String(mv.to) });
        if (w.ok) syncState.stockMoved = syncState.stockMoved.filter(x => x !== mv);
      }
    }

    async function refreshStockFromCloud(codes) {
      const map = {};
      if (!codes) {
        const r = await fbJson('GET', '/stock');
        if (!r.ok) throw httpError(r);
        Object.entries(r.json || {}).forEach(([k, node]) => { map[k] = node; });
        syncState.stockFullAt = Date.now();
      } else {
        await runLimited(codes, 8, async code => {
          const key = fbKey(code);
          const r = await fbJson('GET', '/stock/' + key + '/v');
          if (r.ok && r.json !== null && Number.isFinite(Number(r.json))) map[key] = { v: Number(r.json) };
        });
      }
      const pend = pendingStockByCode();
      Object.entries(map).forEach(([key, node]) => {
        if (!node) return;
        const v = Number(node.v);
        if (!Number.isFinite(v)) return;
        const code = fbUnkey(key);
        syncState.stockBase[key] = v;
        const p = products.find(x => String(x.code) === code);
        if (p) p.stock = Math.max(0, v + sumDelta(pend[code]));
      });
    }

    /* ---------- SUBIR: solo lo que cambió ---------- */
    let badKeys = {};
    async function sendBatch(keys, batch) {
      const part = {}; keys.forEach(k => { part[k] = batch[k]; });
      const r = await fbJson('PATCH', '', part);
      if (r.ok) return;
      if (r.status === 400) {
        // Un registro inválido no debe frenar toda la sincronización: se aísla y se omite.
        if (keys.length > 1) {
          const mid = Math.ceil(keys.length / 2);
          await sendBatch(keys.slice(0, mid), batch);
          await sendBatch(keys.slice(mid), batch);
          return;
        }
        badKeys[keys[0]] = true;
        console.error('Registro rechazado por Firebase, se omite:', keys[0]);
        return;
      }
      throw httpError(r);
    }

    let pushInFlight = false, pushQueued = false, pushStartedAt = 0;
    // Candado: la subida y la bajada nunca corren a la vez. Si se cruzan, una puede pisar
    // la cuenta de stock de la otra. Cada pedido a la nube ya tiene un límite de 15 s, y el
    // candado se libera solo al minuto como resguardo extra.
    let syncChain = Promise.resolve();
    function withSyncLock(fn) {
      const run = syncChain.then(() => Promise.race([
        Promise.resolve().then(fn),
        new Promise(res => setTimeout(() => res('timeout'), 60000))
      ]));
      syncChain = run.catch(() => {});
      return run;
    }

    // Sube los cambios. Si no hay internet queda "pendiente" y se reintenta sola.
    async function pushToCloud(insideLock = false) {
      if (!(config.firebaseUrl || '').trim()) { updateSyncBadges('local', '💻 Modo Local'); return; }
      markPendingPush(true);
      if (pushInFlight && Date.now() - pushStartedAt < 60000) { pushQueued = true; return; }
      pushInFlight = true; pushStartedAt = Date.now();
      let ok = false;
      try {
        do {
          pushQueued = false;
          try { await flushDailyToCloud(); } catch (e) {}
          const r = await pushToCloudNow(insideLock);
          if (r === 'skip') { ok = false; break; }
          ok = (r === true);
        } while (pushQueued && ok);
        if (ok && !pushQueued) markPendingPush(false);
      } finally { pushInFlight = false; }
    }

    function pushToCloudNow(insideLock = false) {
      return insideLock ? pushToCloudNowInner() : withSyncLock(pushToCloudNowInner);
    }

    async function pushToCloudNowInner() {
      if (maintenanceResetInProgress) return 'skip';
      if (!(config.firebaseUrl || '').trim()) return 'skip';
      try {
        updateSyncBadges('online', '🔄 Sincronizando...');
        if (fbAuthConfigured()) await fbEnsureToken();
        const metaRes = await fbJson('GET', '/meta');
        if (!metaRes.ok) throw httpError(metaRes);
        const cloudEmpty = metaRes.json === null;
        // Otro equipo reinició los datos de prueba: este se limpia primero y no vuelve a subir lo viejo.
        if (metaRes.json && metaRes.json.resetAt && metaRes.json.resetAt !== syncState.resetSeen) {
          wipeLocalTransactional();
          syncState.resetSeen = metaRes.json.resetAt;
          try { localStorage.setItem(DAILY_RESET_SEEN_KEY, metaRes.json.resetAt); } catch (e) {}
          persistSyncState();
          try { refreshAllActiveViews(); } catch (e) {}
          setTimeout(() => { try { pullFromCloud(false); } catch (e) {} }, 0);
          updateSyncBadges('online', '☁️ Nube Conectada');
          return true;
        }
        if (cloudEmpty && !hasMeaningfulLocalData()) {
          updateSyncBadges('online', '☁️ Nube Conectada');
          return true;
        }
        const TS = { '.sv': 'timestamp' };
        const batch = {};
        reconcileLocalStock();
        await applyPendingStock(batch);
        const newSnap = {};
        const baseSent = {}, baseGone = [];
        ensureProdBase();
        for (const name of MUTABLE_NAMES) {
          const def = SYNC_DEFS[name];
          const snap = snapOf(name);
          const cur = {};
          const items = def.list().slice();
          for (let i = 0; i < items.length; i++) {
            const item = items[i];
            // Con catálogos grandes se cede el control cada tanto para que la caja no se trabe.
            if (i > 0 && i % 150 === 0) await new Promise(r => setTimeout(r, 0));
            if (!item) continue;
            const key = def.keyOf(item);
            if (!key || key === 'undefined' || key === 'null') continue;
            const rec = def.rec(item);
            const h = hashStr(stableStr(rec));
            cur[key] = h;
            if (snap[key] !== h) {
              const base = name === 'products' ? prodBase[key] : null;
              if (base && snap[key] !== 'del') {
                const fields = changedProductFields(rec, base);
                fields.forEach(f => { batch['products/' + key + '/' + f] = isEmptyish(rec[f]) ? null : rec[f]; });
                if (fields.length) batch['products/' + key + '/_u'] = TS;
              } else batch[name + '/' + key] = { ...rec, _u: TS };
              if (name === 'products') baseSent[key] = rec;
            }
          }
          Object.keys(snap).forEach(key => {
            if (key in cur) return;
            if (snap[key] !== 'del') batch[name + '/' + key] = { deleted: true, _u: TS };
            cur[key] = 'del';
            if (name === 'products') baseGone.push(key);
          });
          newSnap[name] = cur;
        }
        const collected = {};
        let heldMovements = false;
        APPEND_NAMES.forEach(name => {
          const list = name === 'sales' ? sales : (name === 'cashOutflows' ? cashOutflows : (name === 'auditLogs' ? auditLogs : stockMovements));
          const ids = [];
          list.forEach(x => {
            if (!x || x.id == null) return;
            const id = String(x.id);
            if (sentSets[name].has(id)) return;
            // Un movimiento de stock se sube recién cuando su descuento ya está aplicado en la nube.
            // Si se subiera antes (por ejemplo, una venta que entró mientras se subía otra cosa),
            // al bajarlo se daría por aplicado y ese descuento se perdería.
            if (name === 'stockMovements' && !sentSets.applied.has(id)) { heldMovements = true; return; }
            batch[name + '/' + fbKey(id)] = { ...cloudClone(x), _u: TS };
            ids.push(id);
          });
          collected[name] = ids;
        });
        // v28: el corte del turno se sube si la nube tiene uno más viejo (se anota el valor que se manda).
        const cutoffSending = shiftCutoffId > syncState.cutoffSeen ? shiftCutoffId : 0;
        if (cutoffSending) batch['meta/shiftCutoffId'] = cutoffSending;
        Object.keys(badKeys).forEach(k => { delete batch[k]; });
        const keys = Object.keys(batch);
        if (keys.length) {
          const all = Object.keys(batch);
          const CHUNK = 120;
          for (let i = 0; i < all.length; i += CHUNK) await sendBatch(all.slice(i, i + CHUNK), batch);
          const last = { 'meta/updatedAt': TS };
          // v25: las animaciones tienen su propia marca: los equipos las bajan solo cuando cambiaron.
          if (all.some(k => k.startsWith('anims/'))) last['meta/animsAt'] = TS;
          if (cloudEmpty) last['meta/schema'] = 5;
          const r = await fbJson('PATCH', '', last);
          if (!r.ok) throw httpError(r);
        }
        MUTABLE_NAMES.forEach(name => { syncState.snap[name] = newSnap[name]; });
        // Si la nube rechazó algo de un producto, su copia base no se toca (ese registro queda apartado, como siempre).
        const badProd = new Set(Object.keys(badKeys).filter(k => k.startsWith('products/')).map(k => k.split('/')[1]));
        Object.keys(baseSent).forEach(k => { if (!badProd.has(k)) { prodBase[k] = baseSent[k]; prodBaseDirty = true; } });
        baseGone.forEach(k => { if (prodBase[k]) { delete prodBase[k]; prodBaseDirty = true; } });
        persistProdBase();
        APPEND_NAMES.forEach(name => { collected[name].forEach(id => sentSets[name].add(id)); });
        if (cutoffSending) syncState.cutoffSeen = Math.max(syncState.cutoffSeen, cutoffSending);
        persistSyncState();
        if (heldMovements) pushQueued = true;   // quedan descuentos por aplicar: otra vuelta enseguida
        updateSyncBadges('online', '☁️ Nube Conectada');
        return true;
      } catch (e) {
        console.error('Error de sincronización PASO:', e);
        updateSyncBadges('offline', '⚠️ Sin conexión: se reintenta solo');
        return false;
      }
    }

    /* ---------- BAJAR: solo lo que cambió ---------- */
    function tombstoneProduct(code) {
      if (!deletedProductCodes.some(x => String(x && typeof x === 'object' ? x.code : x) === String(code))) {
        deletedProductCodes.push({ code: String(code), deletedAt: Date.now() });
      }
    }
    function normalizePulledProduct(rec, old) {
      const p = { ...rec }; delete p._u; delete p.deleted;
      p.code = String(p.code);
      p.name = p.name || 'Producto sin nombre';
      p.supplier = p.supplier || 'Sin Proveedor';
      p.category = p.category || 'General';
      p.price = Number(p.price || 0);
      p.stock = old ? Number(old.stock || 0) : 0;
      p.minStock = p.minStock !== undefined ? Number(p.minStock) : 5;
      p.alertedLow = Boolean(p.alertedLow);
      p.expiryDate = p.expiryDate || '';
      p.timedDiscount = p.timedDiscount || null;
      return p;
    }
    function stripMeta(rec) { const r = { ...rec }; delete r._u; delete r.deleted; return r; }
    function normalizeFolder(rec) {
      const f = stripMeta(rec);
      f.subfolders = Array.isArray(f.subfolders) ? f.subfolders : (f.subfolders ? Object.values(f.subfolders) : []);
      return f;
    }

    function applyMutable(name, data, ctx) {
      const def = SYNC_DEFS[name];
      const snap = snapOf(name);
      Object.entries(data).forEach(([key, rec]) => {
        if (!rec) return;
        ctx.maxU[name] = Math.max(ctx.maxU[name] || 0, Number(rec._u || 0));
        if (name === 'shared') { applyShared(rec, ctx); return; }
        // v33: un producto que en la nube quedó incompleto (sin código o sin nombre: por ejemplo, un campo suelto
        // que subió un equipo después de que alguien vació la nube) no se aplica; si acá está, se vuelve a subir entero.
        if (name === 'products' && !rec.deleted && (rec.code === undefined || rec.code === null || rec.name === undefined)) {
          if (products.some(p => p && fbKey(p.code) === key)) { delete prodBase[key]; prodBaseDirty = true; snap[key] = 'otra-vez'; setTimeout(() => { try { pushToCloud(); } catch (e) {} }, 0); }
          return;
        }
        const arr = def.list();
        const idOf = it => def.keyOf(it);
        const idx = arr.findIndex(it => it && idOf(it) === key);
        if (rec.deleted) {
          if (idx >= 0) {
            if (name === 'products') { tombstoneProduct(arr[idx].code); }
            arr.splice(idx, 1); ctx.changed[name] = true;
          }
          snap[key] = 'del';
          if (name === 'products' && prodBase[key]) { delete prodBase[key]; prodBaseDirty = true; }
          return;
        }
        if (idx >= 0 && !ctx.cloudWins && isDirty(name, arr[idx])) {
          // v33: en un producto, lo que cambió acá gana SOLO en los campos que cambió acá; el resto se toma de la nube.
          if (name !== 'products' || !prodBase[key]) return; // lo que cambió acá y aún no subió, gana
          const old = arr[idx];
          const cloudItem = normalizePulledProduct(rec, old);
          const cloudRec = productCloudRec(cloudItem);
          const localRec = productCloudRec(old), baseRec = prodBase[key];
          const merged = { ...cloudItem };
          changedProductFields(localRec, baseRec).forEach(f => { if (old[f] === undefined) delete merged[f]; else merged[f] = old[f]; });
          const before = recHash(name, old);
          arr[idx] = merged;
          prodBase[key] = cloudRec; prodBaseDirty = true;
          snap[key] = hashStr(stableStr(cloudRec));
          if (recHash(name, merged) !== before) { ctx.touched.add(String(merged.code)); ctx.changed[name] = true; }
          return;
        }
        let item;
        if (name === 'products') item = normalizePulledProduct(rec, idx >= 0 ? arr[idx] : null);
        else if (name === 'customers') { item = stripMeta(rec); item.points = Number(item.points || 0); item.chances = Number(item.chances || 0); item.visits = Number(item.visits || 0); }
        else if (name === 'folders') item = normalizeFolder(rec);
        else item = stripMeta(rec);
        const newHash = recHash(name, item);
        if (name === 'products') { prodBase[key] = productCloudRec(item); prodBaseDirty = true; }
        if (idx >= 0 && recHash(name, arr[idx]) === newHash) { snap[key] = newHash; return; }
        if (idx >= 0) arr[idx] = item; else arr.push(item);
        snap[key] = newHash;
        if (name === 'products') ctx.touched.add(String(item.code));
        ctx.changed[name] = true;
      });
    }

    function applyShared(rec, ctx) {
      const s = stripMeta(rec);
      if (isDirty('shared', buildSharedConfig()) && snapOf('shared').cfg !== undefined) return;
      if (typeof s.pinHash === 'string' && s.pinHash) { config.pinHash = s.pinHash; config.mustChangePin = Boolean(s.mustChangePin); }
      if (typeof s.entryCodeHash === 'string' && s.entryCodeHash) { config.entryCodeHash = s.entryCodeHash; config.mustChangeEntry = Boolean(s.mustChangeEntry); }
      if (s.mpAlias) config.mpAlias = s.mpAlias;
      if (s.pesosPerPoint) config.pesosPerPoint = Number(s.pesosPerPoint);
      if (s.waBusinessPhone !== undefined) config.waBusinessPhone = s.waBusinessPhone;
      if (s.waMinDelivery) config.waMinDelivery = Number(s.waMinDelivery);
      if (s.birthdayMinMonthlySpend !== undefined) config.birthdayMinMonthlySpend = Number(s.birthdayMinMonthlySpend);
      if (typeof s.supplierMsgTemplate === 'string' && s.supplierMsgTemplate) config.supplierMsgTemplate = s.supplierMsgTemplate;
      if (typeof s.clubWelcomeTemplate === 'string' && s.clubWelcomeTemplate) config.clubWelcomeTemplate = s.clubWelcomeTemplate;
      let legacyWinners = false;
      if (s.clubWinners && typeof s.clubWinners === 'object') {
        // Versión anterior: los ganadores venían dentro de la configuración. Se pasan a sus registros
        // propios una sola vez y la configuración se vuelve a subir sin esa lista.
        const legacy = Array.isArray(s.clubWinners) ? s.clubWinners.filter(Boolean) : Object.values(s.clubWinners).filter(Boolean);
        if (!syncState.winnersMigrated) { config.clubWinners = legacy; try { migrateLegacyWinners(); ctx.changed.winners = true; } catch (e) {} }
        syncState.winnersMigrated = 1;
        legacyWinners = true;
      }
      if (s.prizePlan && typeof s.prizePlan === 'object') config.prizePlan = { p1: s.prizePlan.p1 || '', p2: s.prizePlan.p2 || '', p3: s.prizePlan.p3 || '', fid: s.prizePlan.fid || '' };
      if (s.bdayGiftCap !== undefined) config.bdayGiftCap = Number(s.bdayGiftCap) || 0;
      if (s.bdayGiftFixed !== undefined) config.bdayGiftFixed = String(s.bdayGiftFixed || '');
      if (s.chanceStepPesos !== undefined) config.chanceStepPesos = Number(s.chanceStepPesos);
      if (s.chanceHintMax !== undefined) config.chanceHintMax = Number(s.chanceHintMax) || 0;
      if (s.sec && typeof s.sec === 'object') config.sec = { ...s.sec };
      if (s.people && typeof s.people === 'object') config.people = (Array.isArray(s.people) ? s.people : Object.values(s.people)).filter(x => x && x.id).map(x => ({ ...x }));
      else if (Number(s.peopleN) === 0 && s.peopleN !== undefined) config.people = [];
      if (s.legacyEntryOff !== undefined) config.legacyEntryOff = Boolean(s.legacyEntryOff);
      if (s.rewardPct !== undefined) config.rewardPct = Number(s.rewardPct) || 4;
      if (s.animOn !== undefined) config.animOn = s.animOn !== false;
      if (s.animShuffle !== undefined) config.animShuffle = Boolean(s.animShuffle);
      if (s.packHint !== undefined) config.packHint = Boolean(s.packHint);
      if (s.speedMeter !== undefined) config.speedMeter = Boolean(s.speedMeter);
      if (s.clubUrl !== undefined && /^https:\/\//.test(String(s.clubUrl) || 'https://')) config.clubUrl = String(s.clubUrl || '');
      saveData(KEYS.CONFIG, config);
      snapOf('shared').cfg = legacyWinners ? 'repush' : hashStr(stableStr(cloudClone(buildSharedConfig())));
      if (legacyWinners) setTimeout(() => { try { pushToCloud(); } catch (e) {} }, 0);
      ctx.changed.shared = true;
    }

    function applyAppend(name, data, ctx) {
      const get = () => (name === 'sales' ? sales : (name === 'cashOutflows' ? cashOutflows : (name === 'auditLogs' ? auditLogs : stockMovements)));
      const limit = { sales: 1500, cashOutflows: 1500, auditLogs: AUDIT_KEEP, stockMovements: 10000 }[name];
      const byId = new Map(get().map(x => [String(x.id), x]));
      Object.values(data).forEach(rec => {
        if (!rec) return;
        ctx.maxU[name] = Math.max(ctx.maxU[name] || 0, Number(rec._u || 0));
        const r = stripMeta(rec);
        if (r.id == null) return;
        // v27: la nube puede devolver las listas como {0:…,1:…}; se vuelven lista.
        if (r.items && !Array.isArray(r.items) && typeof r.items === 'object') r.items = Object.values(r.items);
        const id = String(r.id);
        if (name === 'stockMovements') {
          const mine = sentSets.stockMovements.has(id);
          sentSets.applied.add(id); sentSets.stockMovements.add(id);
          if (byId.has(id)) return;
          byId.set(id, r);
          if (!mine) ctx.touched.add(String(r.code));
        } else {
          const old = byId.get(id);
          // si acá hay una versión modificada que todavía no subió, esa gana
          if (old && !sentSets[name].has(id)) return;
          sentSets[name].add(id);
          if (old && stableStr(old) === stableStr(r)) return;
          byId.set(id, r);
        }
        ctx.changed[name] = true;
      });
      let merged = Array.from(byId.values()).sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
      if (name === 'sales') {
        // El detalle guarda las últimas ventas, pero los cierres de turno se conservan aparte (hasta 400, más de un año).
        const closes = merged.filter(s => s && s.entryType === 'SHIFT_CLOSE').slice(0, 400);
        const all = merged.filter(s => !s || s.entryType !== 'SHIFT_CLOSE');
        const rest = all.slice(0, limit);
        // v27: los tickets que salen de la lista no se pierden: pasan al archivo del equipo (memoria grande).
        if (all.length > limit) { try { if (typeof salesArchiveAdd === 'function') salesArchiveAdd(all.slice(limit)); } catch (e) {} }
        merged = rest.concat(closes).sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
      } else {
        merged = merged.slice(0, limit);
      }
      if (name === 'sales') sales = merged;
      else if (name === 'cashOutflows') cashOutflows = merged;
      else if (name === 'auditLogs') auditLogs = merged;
      else stockMovements = merged;
    }

    // Después de un reinicio de datos de prueba: se olvida lo que estaba registrado como subido/bajado.
    function resetSyncBookkeeping(stamp) {
      ['sales', 'cashOutflows', 'auditLogs', 'stockMovements'].forEach(n => { syncState.cursors[n] = 0; sentSets[n].clear(); });
      sentSets.applied.clear();
      syncState.appliedFloor = 0;
      ['customers', 'redemptions', 'orders', 'batches', 'winners', 'notes'].forEach(n => { syncState.cursors[n] = 0; syncState.snap[n] = {}; });
      syncState.cutoffSeen = 0;
      if (stamp) syncState.resetSeen = stamp;
      persistSyncState();
    }

    // Reinicio de datos de prueba hecho desde otro equipo: se limpia lo transaccional de este.
    function wipeLocalTransactional() {
      sales = []; cashOutflows = []; auditLogs = []; stockMovements = []; customers = []; redemptions = [];
      purchaseOrders.length = 0; productBatches.length = 0; saveData(ORDERS_KEY, purchaseOrders); saveData(BATCHES_KEY, productBatches);
      clubWinnersArr.length = 0; ownerNotes.length = 0; saveData(WINNERS_KEY, clubWinnersArr); saveData(NOTES_KEY, ownerNotes);
      config.clubWinners = []; config.prizePlan = {}; saveData(KEYS.CONFIG, config);
      [KEYS.SALES, KEYS.CASHOUTS, KEYS.AUDIT, KEYS.STOCK_MOVEMENTS, KEYS.CUSTOMERS, KEYS.REDEMPTIONS].forEach(k => saveData(k, []));
      try { if (typeof salesArchiveClear === 'function') salesArchiveClear(); } catch (e) {}
      try { if (typeof v29ResetExtras === 'function') v29ResetExtras(false); } catch (e) {}
      shiftCutoffId = 0; localStorage.setItem(SHIFT_CUTOFF_KEY, '0');
      try { clearLocalDaily(); } catch (e) {}
      resetSyncBookkeeping('');
    }

    // Los datos de ejemplo que trae la app de fábrica no deben subirse a una nube que ya tiene los reales.
    function pruneUnchangedDefaults(res, ctx) {
      const has = (n, key) => Object.prototype.hasOwnProperty.call(res[n] || {}, key);
      if (typeof DEFAULT_PRODUCTS !== 'undefined') {
        const defs = new Map(DEFAULT_PRODUCTS.map(d => [String(d.code), d]));
        for (let i = products.length - 1; i >= 0; i--) {
          const p = products[i], d = defs.get(String(p.code));
          if (d && !has('products', fbKey(p.code)) && p.name === d.name && Number(p.price) === Number(d.price)) { products.splice(i, 1); ctx.changed.products = true; }
        }
      }
      if (typeof DEFAULT_FOLDERS !== 'undefined') {
        const names = new Set(DEFAULT_FOLDERS.map(f => String(f.name)));
        for (let i = folders.length - 1; i >= 0; i--) {
          const f = folders[i];
          if (names.has(String(f.name)) && !f.whatsapp && !f.visitDays && !has('folders', fbKey(f.name))) { folders.splice(i, 1); ctx.changed.folders = true; }
        }
      }
      if (typeof DEFAULT_REWARDS !== 'undefined') {
        const defs = new Map(DEFAULT_REWARDS.map(d => [String(d.id), d]));
        for (let i = rewards.length - 1; i >= 0; i--) {
          const r = rewards[i], d = defs.get(String(r.id));
          if (d && !has('rewards', fbKey(r.id)) && r.title === d.title && Number(r.pointsCost) === Number(d.pointsCost)) { rewards.splice(i, 1); ctx.changed.rewards = true; }
        }
      }
    }

    let pullInFlight = false, pullStartedAt = 0;
    // Última bajada que terminó bien (el cierre del mes espera a tener los datos al día).
    let cloudPullOkAt = 0;
    // Como mucho una bajada esperando turno; si se pidió "Sincronizar Ahora", esa espera se marca como forzada.
    let pullWaiting = false, pullWaitingForce = false;
    function pullFromCloud(forceShowToast = false) {
      if (pullWaiting) { if (forceShowToast) pullWaitingForce = true; return Promise.resolve(); }
      pullWaiting = true; pullWaitingForce = Boolean(forceShowToast);
      return withSyncLock(() => {
        const force = pullWaitingForce;
        pullWaiting = false; pullWaitingForce = false;
        return pullFromCloudInner(force);
      });
    }

    async function pullFromCloudInner(forceShowToast = false) {
      if (maintenanceResetInProgress) return;
      if (pullInFlight && Date.now() - pullStartedAt < 45000) return;
      const base = (config.firebaseUrl || '').trim();
      if (base && !/^https?:\/\//i.test(base)) {
        updateSyncBadges('offline', '⚠️ URL sin https://');
        if (forceShowToast) showToast('La URL de Firebase debe empezar con https://', true);
        return;
      }
      if (!base) { updateSyncBadges('local', '💻 Modo Local'); return; }
      pullInFlight = true; pullStartedAt = Date.now();
      try { ensureProdBase(); } catch (e) {}
      try {
        if (fbAuthConfigured()) await fbEnsureToken();
        const mr = await fbJson('GET', '/meta');
        if (mr.status === 401 || mr.status === 403) throw new Error('Acceso rechazado por Firebase (HTTP ' + mr.status + ')');
        if (!mr.ok) throw httpError(mr);
        const meta = mr.json;
        if (meta === null) {
          // La nube está vacía: si este equipo tiene datos propios, los siembra.
          if (hasMeaningfulLocalData()) await pushToCloud(true);
          updateSyncBadges('online', '☁️ Nube Conectada');
          if (forceShowToast) showToast('☁️ Base en la nube inicializada');
          cloudPullOkAt = Date.now();
          return;
        }
        updateSyncBadges('online', '☁️ Nube Conectada');
        const firstLoad = !syncState.cursors.__loaded;
        const changedMeta = Number(meta.updatedAt || 0) > syncState.metaSeen;
        if (meta.resetAt && meta.resetAt !== syncState.resetSeen) {
          wipeLocalTransactional();
          syncState.resetSeen = meta.resetAt;
        }
        // v28: un solo turno para todos los equipos. "Visto" = lo que la nube tiene de verdad: si este
        // equipo cerró un turno y la nube todavía tiene el corte viejo, se vuelve a subir (antes, una bajada
        // entre el cierre y la subida hacía creer que ya estaba subido y el otro equipo no se enteraba).
        {
          const cloudCut = Number(meta.shiftCutoffId || 0);
          if (cloudCut > Number(shiftCutoffId || 0)) { shiftCutoffId = cloudCut; localStorage.setItem(SHIFT_CUTOFF_KEY, String(shiftCutoffId)); }
          syncState.cutoffSeen = cloudCut;
          if (Number(shiftCutoffId || 0) > cloudCut) setTimeout(() => { try { pushToCloud(); } catch (e) {} }, 0);
        }
        if (forceShowToast || changedMeta || firstLoad) syncDailyFromCloud(forceShowToast, meta.resetAt);
        if (!forceShowToast && !changedMeta && !firstLoad) {
          cloudPullOkAt = Date.now();
          // v28: nada nuevo en la nube = los datos de acá están al día: es el momento seguro para el cambio de mes.
          try { rolloverFromPull = true; rolloverAllChances(); } catch (e) {} finally { rolloverFromPull = false; }
          return;
        }

        const names = [...MUTABLE_NAMES, ...APPEND_NAMES];
        const results = await Promise.all(names.map(async name => {
          const cur = syncState.cursors[name] || 0;
          let query;
          if (name === 'anims' && !firstLoad && !forceShowToast && !animsNeedFetch(meta)) return [name, null];
          if (FULL_FETCH.has(name)) query = undefined;
          else if (cur > 0) query = 'orderBy=' + encodeURIComponent('"_u"') + '&startAt=' + cur;
          else if (FIRST_LOAD_LIMIT[name]) query = 'orderBy=' + encodeURIComponent('"_u"') + '&limitToLast=' + FIRST_LOAD_LIMIT[name];
          const r = await fbJson('GET', '/' + name, undefined, { query });
          if (!r.ok) throw httpError(r);
          return [name, r.json || {}];
        }));
        // Primera conexión de este equipo a una nube que ya tiene datos: manda la nube.
        let cloudWins = firstLoad;
        if (firstLoad && forceShowToast && hasMeaningfulLocalData()) {
          cloudWins = confirm('La nube ya tiene datos de Paso.\n\nAceptar = usar los datos de la nube en este equipo (recomendado).\nCancelar = subir a la nube los datos de este equipo.');
        }
        const ctx = { changed: {}, maxU: {}, touched: new Set(), cloudWins };
        results.forEach(([name, data]) => {
          if (data === null && name === 'anims') return;   // v25: sin cambios en las animaciones, no se bajaron
          if (MUTABLE_NAMES.includes(name)) applyMutable(name, data, ctx); else applyAppend(name, data, ctx);
        });
        // v28: doble seguro: el turno actual arranca después del cierre más nuevo que tenga este equipo.
        if (ctx.changed.sales) { try { adoptCutoffFromCloses(); } catch (e) {} }
        if (results.some(([n, d]) => n === 'anims' && d !== null)) { syncState.animsSeen = Number(meta.animsAt || 0); syncState.animsFetchAt = Date.now(); }
        if (cloudWins) pruneUnchangedDefaults(Object.fromEntries(results), ctx);
        if (ctx.changed.redemptions) redemptions = redemptions.sort((a, b) => Number(b.id || 0) - Number(a.id || 0)).slice(0, 500);
        const needFullStock = !syncState.stockFullAt || Date.now() - syncState.stockFullAt > 30 * 60000 || ctx.touched.size > 40 || firstLoad;
        if (needFullStock) await refreshStockFromCloud(null);
        else if (ctx.touched.size) await refreshStockFromCloud(Array.from(ctx.touched));
        Object.entries(ctx.maxU).forEach(([n, u]) => { if (u > (syncState.cursors[n] || 0)) syncState.cursors[n] = u; });
        syncState.cursors.__loaded = 1;
        syncState.metaSeen = Number(meta.updatedAt || 0);
        // guardar en este equipo lo que llegó
        const KEYMAP = { combos: KEYS.COMBOS, anims: ANIMS_KEY, winners: WINNERS_KEY, notes: NOTES_KEY, orders: ORDERS_KEY, batches: BATCHES_KEY, products: KEYS.PRODUCTS, customers: KEYS.CUSTOMERS, folders: KEYS.FOLDERS, rewards: KEYS.REWARDS, redemptions: KEYS.REDEMPTIONS, sales: KEYS.SALES, cashOutflows: KEYS.CASHOUTS, auditLogs: KEYS.AUDIT, stockMovements: KEYS.STOCK_MOVEMENTS };
        const VARS = { combos: () => combos, anims: () => pasoAnims, winners: () => clubWinnersArr, notes: () => ownerNotes, orders: () => purchaseOrders, batches: () => productBatches, products: () => products, customers: () => customers, folders: () => folders, rewards: () => rewards, redemptions: () => redemptions, sales: () => sales, cashOutflows: () => cashOutflows, auditLogs: () => auditLogs, stockMovements: () => stockMovements };
        Object.keys(ctx.changed).forEach(n => { if (KEYMAP[n]) saveData(KEYMAP[n], VARS[n]()); });
        if (ctx.touched.size || needFullStock) saveData(KEYS.PRODUCTS, products);
        persistSyncState();
        persistProdBase();
        cloudPullOkAt = Date.now();
        syncFoldersFromProducts();
        // v33: si llegaron combos nuevos o cambiados, la compra en curso se recalcula con ellos.
        if (ctx.changed.combos) { try { if (typeof renderCart === 'function') renderCart(); } catch (e) {} try { if (typeof renderSavedCombosList === 'function' && document.getElementById('savedCombosList')) renderSavedCombosList(); } catch (e) {} }
        refreshAllActiveViews();
        renderShiftCashOutList();
        // v28: el cambio de mes de los socios, recién con los datos al día.
        try { rolloverFromPull = true; rolloverAllChances(); } catch (e) {} finally { rolloverFromPull = false; }
        if (forceShowToast) showToast('✓ Sincronizado a las ' + new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) + (ctx.changed.sales || ctx.changed.products || ctx.changed.customers ? ' · llegaron datos nuevos' : ' · sin novedades'));
      } catch (e) {
        updateSyncBadges('offline', '⚠️ Sin conexión (Local OK)');
        if (forceShowToast) showToast(/Acceso rechazado/.test(String(e && e.message)) ? 'Firebase rechazó el acceso: revisá el email, la contraseña y las reglas de la base.' : 'No se pudo conectar a la nube (revisá internet o la URL)', true);
      } finally { pullInFlight = false; }
    }

    function manualSyncNow() {
      if (!(config.firebaseUrl || '').trim()) {
        updateSyncBadges('local', '💻 Modo Local');
        showToast('⚠️ No hay URL de Firebase configurada (estás en Modo Local)', true);
        return;
      }
      pullInFlight = false; // el usuario lo pidió: si había algo colgado, se descarta
      showToast('🔄 Sincronizando…');
      pullFromCloud(true);
    }

    // Redibuja las pantallas abiertas. Cada sección va por separado: si una falla, las demás se actualizan igual.
    function refreshAllActiveViews() {
      const safe = (name, fn) => { try { fn(); } catch (e) { console.error('Error al actualizar ' + name + ':', e); } };
      safe('botones rápidos', renderQuickButtons);
      safe('cliente seleccionado', renderSelectedCustomerUI);
      safe('stock bajo', renderLowStockIndicators);
      safe('notas y ganadores', () => { renderOwnerNotesEverywhere(); updateWinnersBadge(); if (document.getElementById('clubWinnersBox')) renderClubWinners(); });
      safe('club del mes', renderClubMonthUi);
      safe('seguridad', () => { renderSecTaskBanner(); checkSurpriseCount(); if (adminSectionOpen('tabSecurity')) renderSecurityModal(); if (adminSectionOpen('tabDaily')) renderDailyTab(); updateTopMore(); });
      safe('pedidos y etiquetas', () => { ['mobOrdersTracking', 'adminOrdersTracking'].forEach(renderOrdersTracking); updateCashierBadges(); renderReceiveOrdersIfOpen(); });
      const adminOpen = document.getElementById('adminModal')?.classList.contains('open');
      if (adminOpen) {
        const visible = id => { const el = document.getElementById(id); return el && el.style.display !== 'none' && el.offsetParent !== null; };
        safe('productos', renderFoldersAndProducts);
        safe('ventas', () => renderSales(activeSalesFilter || 'shift'));
        safe('resumen del negocio', () => renderBusinessSummary());
        safe('clientes', renderAdminCustomers);
        if (visible('tabRestock')) safe('reposición', renderRestockSuggestions);
      }
      if (mobileUnlocked) {
        safe('vista del dueño', renderMobileDashboard);
        safe('pedidos del celular', () => { if (typeof renderMobileOrders === 'function') renderMobileOrders(); });
      }
    }

    // Cada 5 s se fija si hubo cambios. Con la app en segundo plano (pantalla apagada o
    // pestaña oculta) no consulta, y al volver se pone al día al instante.
    setInterval(() => {
      if (document.hidden) return;
      if (getFirebaseEndpoint()) {
        pullFromCloud(false);
      }
    }, 5000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && getFirebaseEndpoint()) pullFromCloud(false);
    });
    // Los navegadores del celular frenan los temporizadores en segundo plano: se actualiza apenas se vuelve a la app o vuelve internet.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && getFirebaseEndpoint()) pullFromCloud(false);
    });
    window.addEventListener('online', () => { if (getFirebaseEndpoint()) pullFromCloud(false); });

    // v33: al arrancar se arma la copia base de los productos que ya estaban sincronizados (equipos que vienen de
    // la v32). Así, si este equipo queda sin internet antes de su primera subida, igual sube solo lo que cambió.
    try { ensureProdBase(); persistProdBase(); } catch (e) { console.error(e); }

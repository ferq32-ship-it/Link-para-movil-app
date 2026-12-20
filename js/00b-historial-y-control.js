    /* =========================================================
       HISTORIAL, PEDIDOS Y CONTROL
       - Historial diario permanente por producto (nunca se borra solo)
       - Frecuencia de visita de cada proveedor (para calcular pedidos)
       - Fondo de caja, anulación de ventas, avisos al dueño por Telegram
       - Reintento automático de subida cuando no hay internet
       ========================================================= */

    /* ---------- Aviso si la memoria del navegador se llena ---------- */
    let storageWarnedAt = 0;
    function notifyStorageProblem() {
      if (Date.now() - storageWarnedAt < 600000) return;
      storageWarnedAt = Date.now();
      try { showToast('⚠️ La memoria del navegador está llena: hay datos que no se están guardando en este equipo. Bajá una copia de seguridad.', true); } catch (e) {}
    }

    /* ---------- Avisos al dueño por Telegram ---------- */
    function notifyOwner(text) {
      try {
        if ((config.tgBotToken || '').trim() && (config.tgChatId || '').trim()) sendTelegramMessage(text);
      } catch (e) {}
    }

    /* ---------- Aviso al dueño si la app tiene un error ---------- */
    const ERR_ALERT_KEY = 'paso_pos_err_alert_v1';
    function reportAppError(message, source, line) {
      try {
        const text = String(message || '').slice(0, 220);
        if (!text) return;
        // Ruido conocido que no es un error de la app: extensiones, cortes de red, avisos del navegador.
        if (/ResizeObserver loop|^Script error\.?$|Failed to fetch|NetworkError|Load failed|AbortError/i.test(text)) return;
        if (source && !String(source).startsWith(location.origin)) return;
        let st = {};
        try { st = JSON.parse(localStorage.getItem(ERR_ALERT_KEY) || '{}') || {}; } catch (e) {}
        const now = Date.now(), key = text.slice(0, 80);
        st.keys = st.keys || {};
        if (st.last && now - st.last < 10 * 60000) return;                 // como mucho 1 aviso cada 10 minutos
        if (st.keys[key] && now - st.keys[key] < 6 * 3600000) return;      // el mismo error, 1 vez cada 6 horas
        st.last = now; st.keys[key] = now;
        try { localStorage.setItem(ERR_ALERT_KEY, JSON.stringify(st)); } catch (e) {}
        const where = document.getElementById('mobileOwnerView')?.style.display === 'flex' ? 'celular (vista del dueño)' : 'caja';
        const place = source ? '\n' + String(source).split('/').pop() + (line ? ':' + line : '') : '';
        notifyOwner('⚠️ Error en la app (' + where + ')\n' + text + place + '\n' + new Date().toLocaleString('es-AR'));
      } catch (e) {}
    }
    window.addEventListener('error', ev => reportAppError(ev.message, ev.filename, ev.lineno));
    window.addEventListener('unhandledrejection', ev => {
      const r = ev.reason;
      reportAppError('Promesa rechazada: ' + ((r && (r.message || r)) || ''), '', '');
    });

    /* ---------- Subida pendiente: se reintenta sola ---------- */
    const PENDING_PUSH_KEY = 'paso_pos_pending_push_v1';
    function markPendingPush(value) {
      try { if (value) localStorage.setItem(PENDING_PUSH_KEY, '1'); else localStorage.removeItem(PENDING_PUSH_KEY); } catch (e) {}
    }
    function hasPendingPush() {
      try { return localStorage.getItem(PENDING_PUSH_KEY) === '1'; } catch (e) { return false; }
    }
    function retryPendingPush() {
      if (hasPendingPush() && getFirebaseEndpoint() && navigator.onLine !== false) pushToCloud();
    }
    window.addEventListener('online', retryPendingPush);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) retryPendingPush(); });
    setInterval(retryPendingPush, 60000);
    setTimeout(retryPendingPush, 5000);

    /* ---------- Historial diario permanente ---------- */
    const DAILY_PREFIX = 'paso_pos_daily_v1:';
    const DAILY_NAMES_KEY = 'paso_pos_daily_names_v1';
    const DAILY_DIRTY_KEY = 'paso_pos_daily_dirty_v1';
    const DAILY_NAMES_DIRTY_KEY = 'paso_pos_daily_names_dirty_v1';
    const DAILY_FULL_AT_KEY = 'paso_pos_daily_full_at_v1';
    const DAILY_RESET_SEEN_KEY = 'paso_pos_daily_reset_seen_v1';
    const DAILY_CLOUD_PATH = '/paso_pos_daily_v1';

    let dailyStats = {};
    try {
      // v27: el historial diario puede estar en IndexedDB o en la memoria vieja.
      storageKeysWithPrefix(DAILY_PREFIX).forEach(k => {
        const v = loadData(k, null);
        if (v && typeof v === 'object') dailyStats[k.slice(DAILY_PREFIX.length)] = v;
      });
    } catch (e) {}
    let dailyNames = loadData(DAILY_NAMES_KEY, {});
    if (!dailyNames || typeof dailyNames !== 'object') dailyNames = {};

    // v23: en este equipo, los días de hace más de ~6 meses se guardan sin el detalle por producto
    // (solo totales). La nube conserva el detalle completo. Así la memoria del navegador no se llena.
    const DAILY_DETAIL_DAYS = 200;
    function dailyIsOld(day) { return day < localDateStamp(new Date(Date.now() - DAILY_DETAIL_DAYS * 86400000)); }
    function dailyCompact(day, v) {
      if (!v || !v.i || !dailyIsOld(day)) return v;
      const c = Object.assign({}, v); delete c.i; c.slim = 1; return c;
    }
    function saveDailyDay(day) {
      if (!dailyStats[day]) return;
      dailyStats[day] = dailyCompact(day, dailyStats[day]);
      saveData(DAILY_PREFIX + day, dailyStats[day]);
    }
    try { Object.keys(dailyStats).forEach(d => { if (dailyStats[d].i && dailyIsOld(d)) saveDailyDay(d); }); } catch (e) {}
    function markDailyDirty(day) {
      const d = loadData(DAILY_DIRTY_KEY, {}); d[day] = 1; saveData(DAILY_DIRTY_KEY, d);
    }
    function learnDailyName(code, name) {
      if (!code || !name || dailyNames[code] === name) return;
      dailyNames[code] = name;
      saveData(DAILY_NAMES_KEY, dailyNames);
      const nd = loadData(DAILY_NAMES_DIRTY_KEY, {}); nd[code] = name; saveData(DAILY_NAMES_DIRTY_KEY, nd);
    }

    // Resumen de un día calculado desde los tickets guardados en este equipo.
    function computeDayFromSales(day) {
      const out = { n: 0, tk: 0, tot: 0, cash: 0, qr: 0, u: Date.now(), i: {} };
      const learned = {};
      const [dy, dm, dd] = day.split('-').map(Number);
      const dStart = new Date(dy, dm - 1, dd).getTime(), dEnd = new Date(dy, dm - 1, dd + 1).getTime();
      const byCode = new Map(products.map(p => [String(p.code), p]));
      sales.forEach(s => {
        if (!s || s.entryType || !s.isoDate) return;   // cierres y regalos no son ventas
        const ts = Date.parse(s.isoDate);
        if (!(ts >= dStart && ts < dEnd)) return;
        out.n++;
        out.tk += s.voidOf ? -1 : 1;
        const total = Number(s.total || 0);
        out.tot += total;
        if (s.paymentMethod === 'Efectivo') out.cash += total;
        else if (s.paymentMethod === 'Mixto') { out.cash += Number(s.cashAmount || 0); out.qr += Number(s.qrAmount || 0); }
        else out.qr += total;
        (s.items || []).forEach(it => {
          const code = String(it.code || '');
          if (!code) return;
          const q = Number(it.qty || 0);
          const prod = byCode.get(code);
          const unitCost = Math.max(0, Number(prod && prod.purchaseCost || 0));
          const cur = out.i[code] || (out.i[code] = [0, 0, 0]);
          cur[0] += q;
          cur[1] += Number(it.price || 0) * q - Number(it.cd || 0);   // v33: neto del descuento del combo
          cur[2] += unitCost * q;
          out.dc = (out.dc || 0) + Number(it.cd || 0); out.dt = (out.dt || 0) + Number(it.td || 0);
          if (it.name) learned[code] = it.name;
        });
      });
      Object.keys(out.i).forEach(c => { out.i[c] = out.i[c].map(x => Math.round(x * 100) / 100); });
      if (out.dc) out.dc = Math.round(out.dc * 100) / 100; if (out.dt) out.dt = Math.round(out.dt * 100) / 100;
      out.tot = Math.round(out.tot * 100) / 100; out.cash = Math.round(out.cash * 100) / 100; out.qr = Math.round(out.qr * 100) / 100;
      return { stats: out, learned };
    }

    // Actualiza el resumen del día de una venta (o anulación) y lo deja pendiente de subir.
    function touchSaleDay(when) {
      const day = localDateStamp(when || new Date());
      const { stats, learned } = computeDayFromSales(day);
      Object.entries(learned).forEach(([c, n]) => learnDailyName(c, n));
      const cur = dailyStats[day];
      if (stats.n > 0 && (!cur || stats.n >= Number(cur.n || 0))) {
        if (cur && cur.z) { stats.z = cur.z; stats.zu = cur.zu; }   // conserva los productos que estuvieron sin stock
        dailyStats[day] = stats;
        saveDailyDay(day);
        markDailyDirty(day);
      }
      try { noteStockouts(); } catch (e) {}
    }

    // Anota en el día de hoy los productos que están sin stock (para que la reposición no cuente esos días).
    function noteStockouts() {
      const out = products.filter(p => p && Number(p.stock || 0) <= 0).map(p => String(p.code));
      if (!out.length) return;
      const day = localDateStamp();
      const st = dailyStats[day] || { n: 0, tk: 0, tot: 0, cash: 0, qr: 0, i: {}, u: Date.now() };
      const z = new Set(st.z || []);
      let added = false;
      out.forEach(c => { if (!z.has(c)) { z.add(c); added = true; } });
      if (!added) return;
      st.z = Array.from(z); st.zu = Date.now();
      dailyStats[day] = st;
      saveDailyDay(day);
      markDailyDirty(day);
    }
    setInterval(() => { try { noteStockouts(); } catch (e) {} }, 30 * 60000);
    setTimeout(() => { try { noteStockouts(); } catch (e) {} }, 5000);

    // Al abrir: arma el historial con las ventas que ya existían en este equipo.
    function ensureDailyBackfill() {
      const days = new Set();
      sales.forEach(s => { if (s && !s.entryType && s.isoDate) days.add(localDateStamp(s.isoDate)); });
      days.forEach(day => {
        const { stats, learned } = computeDayFromSales(day);
        const cur = dailyStats[day];
        if (stats.n > 0 && (!cur || stats.n > Number(cur.n || 0))) {
          Object.entries(learned).forEach(([c, n]) => learnDailyName(c, n));
          dailyStats[day] = stats;
          saveDailyDay(day);
          markDailyDirty(day);
        }
      });
    }

    function fbRawUrl(path, extraQuery) {
      const base = (config.firebaseUrl || '').trim().replace(/\/+$/, '');
      if (!base || !pasoFbAllowed(base)) return null;
      const q = [];
      if (fbAuthConfigured()) { if (FB_AUTH.idToken) q.push('auth=' + encodeURIComponent(FB_AUTH.idToken)); }
      else {
        const secret = PASO_LOCAL_TEST ? (config.firebaseSecret || '').trim() : '';   // v30: solo pruebas locales
        if (secret) q.push('auth=' + encodeURIComponent(secret));
      }
      if (extraQuery) q.push(extraQuery);
      return base + path + '.json' + (q.length ? '?' + q.join('&') : '');
    }

    // Sube a la nube solo los días que cambiaron (un registro por día).
    async function flushDailyToCloud() {
      if (!(config.firebaseUrl || '').trim()) return true;
      const dirty = loadData(DAILY_DIRTY_KEY, {});
      const days = Object.keys(dirty).sort().reverse();
      const namesDirty = loadData(DAILY_NAMES_DIRTY_KEY, {});
      if (!days.length && !Object.keys(namesDirty).length) return true;
      if (fbAuthConfigured()) { try { await fbEnsureToken(); } catch (e) { return false; } }
      for (const day of days) {
        try {
          const local = dailyStats[day];
          if (!local) { delete dirty[day]; saveData(DAILY_DIRTY_KEY, dirty); continue; }
          const r = await fetchT(fbRawUrl(DAILY_CLOUD_PATH + '/' + day), { cache: 'no-store' });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const remote = await r.json();
          let keep = (remote && (Number(remote.n || 0) > Number(local.n || 0) || (local.slim && remote.i && Number(remote.n || 0) >= Number(local.n || 0)))) ? remote : local;
          const zs = new Set([...((local && local.z) || []), ...((remote && remote.z) || [])]);
          if (zs.size) keep = Object.assign({}, keep, { z: Array.from(zs), zu: Math.max(Number(local.zu || 0), Number((remote && remote.zu) || 0)) });
          dailyStats[day] = keep; saveDailyDay(day);
          if (keep.slim && remote) { /* copia resumida: la nube ya tiene el detalle */ }
          else if (!remote || JSON.stringify(remote) !== JSON.stringify(keep)) {
            const w = await fetchT(fbRawUrl(DAILY_CLOUD_PATH + '/' + day), {
              method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(keep)
            });
            if (!w.ok) throw new Error('HTTP ' + w.status);
          }
          delete dirty[day];
          saveData(DAILY_DIRTY_KEY, dirty);
        } catch (e) { return false; }
      }
      if (Object.keys(namesDirty).length) {
        try {
          const w = await fetchT(fbRawUrl(DAILY_CLOUD_PATH + '/_names'), {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(namesDirty)
          });
          if (!w.ok) throw new Error('HTTP ' + w.status);
          saveData(DAILY_NAMES_DIRTY_KEY, {});
        } catch (e) { return false; }
      }
      return true;
    }

    // Baja de la nube los días nuevos (el celular guarda su propia copia).
    async function syncDailyFromCloud(force, resetStamp) {
      if (!(config.firebaseUrl || '').trim()) return;
      try {
        if (fbAuthConfigured()) await fbEnsureToken();
        let needFull = Boolean(force);
        if (resetStamp && resetStamp !== localStorage.getItem(DAILY_RESET_SEEN_KEY)) {
          // Se reinició la base (datos de prueba): se descarta el historial local.
          clearLocalDaily();
          try { localStorage.setItem(DAILY_RESET_SEEN_KEY, resetStamp); } catch (e) {}
          needFull = true;
        }
        const lastFull = Number(localStorage.getItem(DAILY_FULL_AT_KEY) || 0);
        if (Object.keys(dailyStats).length < 3 || Date.now() - lastFull > 7 * 86400000) needFull = true;
        let url;
        if (needFull) url = fbRawUrl(DAILY_CLOUD_PATH);
        else {
          const cutoff = localDateStamp(new Date(Date.now() - 2 * 86400000));
          url = fbRawUrl(DAILY_CLOUD_PATH, 'orderBy=' + encodeURIComponent('"$key"') + '&startAt=' + encodeURIComponent('"' + cutoff + '"'));
        }
        const r = await fetchT(url, { cache: 'no-store' });
        if (!r.ok) return;
        const data = await r.json();
        if (needFull) { try { localStorage.setItem(DAILY_FULL_AT_KEY, String(Date.now())); } catch (e) {} }
        if (!data) return;
        let changed = false;
        Object.entries(data).forEach(([k, v]) => {
          if (k === '_names' && v && typeof v === 'object') {
            Object.keys(v).forEach(c => { if (dailyNames[c] !== v[c]) { dailyNames[c] = v[c]; changed = true; } });
            return;
          }
          if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') return;
          const loc = dailyStats[k];
          const vn = Number(v.n || 0), ln = loc ? Number(loc.n || 0) : -1;
          if (!loc || vn > ln || (vn === ln && Number(v.zu || 0) > Number(loc.zu || 0))) {
            const zs = new Set([...(v.z || []), ...((loc && loc.z) || [])]);
            dailyStats[k] = zs.size ? Object.assign({}, v, { z: Array.from(zs), zu: Math.max(Number(v.zu || 0), Number((loc && loc.zu) || 0)) }) : v;
            saveDailyDay(k); changed = true;
          }
        });
        if (changed) {
          saveData(DAILY_NAMES_KEY, dailyNames);
          try { if (document.getElementById('adminModal')?.classList.contains('open')) renderBusinessSummary(activeBusinessSummaryDays); } catch (e) {}
          try { if (mobileUnlocked) refreshMobileActiveTab(); } catch (e) {}
        }
      } catch (e) { /* sin red: se reintenta en la próxima sincronización */ }
    }

    function clearLocalDaily() {
      storageKeysWithPrefix(DAILY_PREFIX).forEach(k => removeData(k));
      dailyStats = {}; dailyNames = {};
      [DAILY_NAMES_KEY, DAILY_DIRTY_KEY, DAILY_NAMES_DIRTY_KEY, DAILY_FULL_AT_KEY].forEach(k => { try { removeData(k); } catch (e) {} });
    }

    // Reinicio de datos de prueba: también borra el historial diario (local y nube).
    async function resetDailyHistory(resetStamp) {
      clearLocalDaily();
      try { if (resetStamp) localStorage.setItem(DAILY_RESET_SEEN_KEY, resetStamp); } catch (e) {}
      try {
        if ((config.firebaseUrl || '').trim()) {
          if (fbAuthConfigured()) await fbEnsureToken();
          await fetchT(fbRawUrl(DAILY_CLOUD_PATH), { method: 'DELETE' });
        }
      } catch (e) {}
    }

    // Suma las ventas de los últimos N días (incluido hoy) desde el historial diario.
    function aggregateSales(days) {
      const today = new Date();
      const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const map = Object.create(null);
      let firstDay = null, daysWithData = 0, todayHasData = false;
      for (let i = 0; i < days; i++) {
        const d = new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate() - i);
        const key = localDateStamp(d);
        let st = dailyStats[key];
        if (!st || !(Number(st.n || 0) > 0)) { const c = computeDayFromSales(key); st = c.stats.n > 0 ? c.stats : null; }
        if (!st) continue;
        daysWithData++;
        if (i === 0) todayHasData = true;
        if (!firstDay || key < firstDay) firstDay = key;
        Object.entries(st.i || {}).forEach(([code, v]) => {
          const prod = products.find(p => String(p.code) === code);
          const m = map[code] || (map[code] = { code, name: dailyNames[code] || (prod && prod.name) || code, qty: 0, revenue: 0, cost: 0 });
          m.qty += Number(v[0] || 0); m.revenue += Number(v[1] || 0); m.cost += Number(v[2] || 0);
        });
      }
      Object.keys(map).forEach(c => { if (map[c].qty <= 0) delete map[c]; });
      let span = days;
      if (firstDay) {
        const [y, mo, dd] = firstDay.split('-').map(Number);
        // Días desde el primer día con datos hasta ayer; hoy solo cuenta si ya tiene ventas.
        const sinceFirst = Math.round((midnight - new Date(y, mo - 1, dd)) / 86400000);
        span = Math.max(1, Math.min(days, todayHasData ? sinceFirst + 1 : sinceFirst));
      }
      return { map, span, firstDay, daysWithData };
    }

    // Promedio de ventas por día de cada producto para la reposición:
    // la última semana pesa el doble y no se cuentan los días en que el producto estuvo sin stock y sin ventas.
    function restockRates(days) {
      const today = new Date();
      const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const list = [];
      let oldest = -1;
      for (let i = 0; i < days; i++) {
        const key = localDateStamp(new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate() - i));
        let st = dailyStats[key];
        const z = (st && st.z) || [];
        if (!st || !(Number(st.n || 0) > 0)) { const c = computeDayFromSales(key); st = c.stats.n > 0 ? c.stats : null; }
        const has = Boolean(st && Number(st.n || 0) > 0);
        if (has) oldest = i;
        list.push({ i, items: (st && st.i) || {}, z: new Set(z), has });
      }
      const rates = Object.create(null);
      if (oldest < 0) return rates;
      // Hoy todavía no terminó: solo se usa si es el único día con datos.
      const useToday = oldest === 0;
      const sumW = Object.create(null), sumU = Object.create(null);
      const codes = products.map(p => String(p.code));
      list.forEach(({ i, items, z }) => {
        if (i > oldest || (i === 0 && !useToday)) return;
        const w = i <= 7 ? 2 : 1;
        codes.forEach(code => {
          const u = Math.max(0, Number((items[code] || [0])[0] || 0));
          // Un día en que el producto estuvo sin stock y no se vendió nada no cuenta (no hubo qué vender).
          // Si se vendió algo antes de agotarse, ese día sí cuenta.
          if (z.has(code) && u === 0) return;
          sumW[code] = (sumW[code] || 0) + w;
          sumU[code] = (sumU[code] || 0) + w * u;
        });
      });
      codes.forEach(c => { rates[c] = sumW[c] ? sumU[c] / sumW[c] : 0; });
      return rates;
    }

    // Totales de un período sacados del historial diario (que guarda todo, no solo las últimas ventas).
    function periodTotalsFromDaily(period) {
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      let keys = [];
      if (period === 'week' || period === 'month') {
        const first = period === 'week' ? new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6) : new Date(today.getFullYear(), today.getMonth(), 1);
        for (let d = new Date(first); d <= today; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) keys.push(localDateStamp(d));
      } else if (period === 'all') {
        keys = Object.keys(dailyStats);
        sales.forEach(s => { if (s && s.isoDate && !s.entryType) { const k = localDateStamp(s.isoDate); if (!keys.includes(k)) keys.push(k); } });
      } else return null;
      const out = { tot: 0, cash: 0, qr: 0, tk: 0, firstDay: null };
      keys.forEach(k => {
        let st = dailyStats[k];
        if (!st) { const c = computeDayFromSales(k); st = c.stats.n > 0 ? c.stats : null; }
        if (!st) return;
        out.tot += Number(st.tot || 0); out.cash += Number(st.cash || 0); out.qr += Number(st.qr || 0); out.tk += Number(st.tk || 0);
        if (!out.firstDay || k < out.firstDay) out.firstDay = k;
      });
      return out;
    }

    /* ---------- Frecuencia de visita de cada proveedor ---------- */
    function findSupplierFolder(name) {
      return folders.find(f => String(f.name || '').toLowerCase() === String(name || '').toLowerCase());
    }
    function getSupplierVisitDays(name) {
      const f = findSupplierFolder(name);
      const d = Number(f && f.visitDays);
      return d >= 1 && d <= 60 ? Math.floor(d) : 7;
    }
    function setSupplierVisitDays(name, days) {
      let f = findSupplierFolder(name);
      if (!f) { f = { name, subfolders: [] }; folders.push(f); }
      f.visitDays = Math.max(1, Math.min(60, Math.floor(Number(days) || 7)));
      saveData(KEYS.FOLDERS, folders);
      pushToCloud();
      try { renderRestockSuggestions(); } catch (e) {}
      try { renderMobileOrders(); } catch (e) {}
      showToast('✓ ' + name + ': visita cada ' + f.visitDays + ' días');
    }
    function onVisitDaysChange(sel) { setSupplierVisitDays(sel.dataset.supplier, sel.value); }
    function visitDaysSelectHtml(supplier) {
      const cur = getSupplierVisitDays(supplier);
      const opts = [1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 30];
      if (!opts.includes(cur)) { opts.push(cur); opts.sort((a, b) => a - b); }
      return `<label style="font-size:.76rem;color:#a1a1aa;">Viene cada <select class="input-ctrl" data-supplier="${escapeHtml(supplier)}" onchange="onVisitDaysChange(this)" style="width:auto;display:inline-block;padding:3px 6px;font-size:.78rem;">${opts.map(d => `<option value="${d}"${d === cur ? ' selected' : ''}>${d} ${d === 1 ? 'día' : 'días'}</option>`).join('')}</select></label>`;
    }

    /* ---------- Orden por ganancia en el resumen de negocio ---------- */
    let businessSortByProfit = false;
    function profitOf(x) { return x.cost > 0 ? x.revenue - x.cost : -1e12; }
    function toggleBusinessSort() {
      businessSortByProfit = !businessSortByProfit;
      document.getElementById('rotSortProfit')?.classList.toggle('btn-white', businessSortByProfit);
      renderBusinessSummary(activeBusinessSummaryDays);
    }

    /* ---------- Fondo de caja y cierre de turno ---------- */
    const SHIFT_FLOAT_KEY = 'paso_pos_shift_float_v1';
    function getShiftFloat() {
      const last = typeof latestShiftClose === 'function' ? latestShiftClose() : null;
      if (last && last.nextFloat !== undefined) return Math.max(0, Number(last.nextFloat) || 0);
      return Math.max(0, Number(localStorage.getItem(SHIFT_FLOAT_KEY) || 0) || 0);
    }
    function setShiftFloat(v) {
      try { localStorage.setItem(SHIFT_FLOAT_KEY, String(Math.max(0, Number(v) || 0))); } catch (e) {}
    }
    let currentShiftGrossCash = 0, currentShiftOutTotal = 0;
    function onShiftFloatChange() {
      const f = Math.max(0, Number(document.getElementById('shiftFloatInput')?.value || 0));
      currentShiftSystemCash = f + currentShiftGrossCash - currentShiftOutTotal;
      const ex = document.getElementById('shiftExpectedCashValue'); if (ex) ex.textContent = formatMoney(currentShiftSystemCash);
      const fl = document.getElementById('shiftFloatLineValue'); if (fl) fl.textContent = formatMoney(f);
      calcShiftDiff();
    }

    // Tareas automáticas al cerrar el turno: fondo, resumen del día, copia y aviso al dueño.
    function postShiftCloseTasks(closeEntry, info) {
      setShiftFloat(info.nextFloat);
      touchSaleDay(new Date());
      try { downloadFullBackupWithMark(); } catch (e) { console.error('Copia automática:', e); }
      const diff = Number(closeEntry.diff || 0);
      const lines = [
        `🧾 Cierre de turno — ${closeEntry.closedBy}`,
        `${closeEntry.dateStr} ${closeEntry.timeStr}`,
        '',
        `Ventas: ${info.count} · ${formatMoney(info.total)}`,
        `QR / transferencia: ${formatMoney(info.qr)}`,
        `Fondo inicial de caja: ${formatMoney(info.openingFloat)}`,
        `Retiros: -${formatMoney(closeEntry.totalOutflows || 0)}`,
        `Efectivo esperado: ${formatMoney(closeEntry.systemCash)}`,
        `Efectivo contado: ${formatMoney(closeEntry.countedCash)}`,
        diff === 0 ? '✅ Caja exacta' : `⚠️ ${diff > 0 ? 'Sobrante' : 'Faltante'}: ${formatMoney(Math.abs(diff))}`
      ];
      (closeEntry.outflows || []).forEach(o => lines.push(`• Retiro ${formatMoney(o.amount)} — ${o.reason} (por ${o.by})`));
      if (closeEntry.note) lines.push('', 'Nota: ' + closeEntry.note);
      lines.push('', `Queda de fondo para el próximo turno: ${formatMoney(info.nextFloat)}`);
      notifyOwner(lines.join('\n'));
    }

    /* ---------- Anular una venta (devuelve el stock y descuenta de las ventas) ---------- */
    function voidSale(id) {
      const orig = sales.find(s => s && String(s.id) === String(id) && !s.entryType);
      if (!orig || orig.voidedBy || orig.voidOf) { showToast('Esa venta ya no se puede anular', true); return; }
      const reasonRaw = prompt('Motivo de la anulación (obligatorio):');
      if (reasonRaw === null) return;
      const reason = String(reasonRaw).trim();
      if (!reason) { showToast('Escribí el motivo de la anulación', true); return; }
      if (!confirm('¿Anular la venta de ' + formatMoney(orig.total) + '? Se devuelve el stock y se descuenta de las ventas y del efectivo del turno.')) return;
      const now = new Date();
      const voidId = generateUniqueNumericId();
      const neg = {
        ...orig,
        id: voidId,
        isoDate: now.toISOString(),
        dateStr: now.toLocaleDateString('es-AR'),
        timeStr: now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        items: (orig.items || []).map(i => { const n = { ...i, qty: -Number(i.qty || 0) }; if (i.cd) n.cd = -Number(i.cd); if (i.td) n.td = -Number(i.td); return n; }),
        total: -Number(orig.total || 0),
        cashAmount: -Number(orig.cashAmount || 0),
        qrAmount: -Number(orig.qrAmount || 0),
        pointsEarned: -Number(orig.pointsEarned || 0),
        voidOf: orig.id,
        voidReason: reason
      };
      if (orig.comboSave) neg.comboSave = -Number(orig.comboSave);
      if (orig.timedSave) neg.timedSave = -Number(orig.timedSave);
      delete neg.voidedBy;
      orig.voidedBy = voidId;
      markSaleForResync(orig.id);
      sales.unshift(neg);
      (orig.items || []).forEach(it => {
        // v33: un canje devuelve el stock de su producto, y se devuelve lo que la venta descontó de verdad
        // (si se vendió más de lo que decía el stock, anular no inventa unidades).
        const prodCode = it.redeemPts && it.productCode ? it.productCode : it.code;
        const prod = products.find(p => String(p.code) === String(prodCode));
        const q = it.dq !== undefined ? Math.max(0, Number(it.dq || 0)) : Number(it.qty || 0);
        if (prod && q > 0) {
          prod.stock = Math.max(0, Number(prod.stock || 0)) + q;
          prod.updatedAt = Date.now();
          recordStockMovement(prod.code, q, 'anulación');
        }
      });
      if (orig.customerDni) {
        const c = customers.find(x => String(x.dni) === String(orig.customerDni));
        if (c) {
          c.points = Math.max(0, Number(c.points || 0) - Number(orig.pointsEarned || 0));
          c.visits = Math.max(0, Number(c.visits || 0) - 1);
          const step = Number(config.chanceStepPesos || 0);
          const ym = localYM(orig.isoDate);
          // Las chances se descuentan del mes de la venta (si ya pasó el cambio de mes, de las del mes anterior).
          if (step > 0) {
            let lost = Math.floor(Number(orig.total || 0) / step);
            rolloverCustomerChances(c);
            const cym = (typeof clubEffYm === 'function') ? clubEffYm(ym) : ym;   // v27: diciembre cuenta como el sorteo de enero
            // v28: venta del período actual: se descuenta de lo acumulado y, si no alcanza, de las chances.
            if (c.chancesYM === cym && typeof chanceCarryOf === 'function') {
              let acc = chanceCarryOf(c) - Number(orig.total || 0);
              lost = 0;
              while (acc < 0) { acc += step; lost++; }
              c.chanceAcc = { ym: cym, amt: Math.round(acc) };
            }
            if (c.chancesPrev && c.chancesPrev.ym === cym && c.chancesYM !== cym) c.chancesPrev.n = Math.max(0, Number(c.chancesPrev.n || 0) - lost);
            else if (c.chancesYM === cym) c.chances = Math.max(0, Number(c.chances || 0) - lost);
          }
          if (c.monthStats && c.monthStats[ym]) {
            c.monthStats[ym].total = Math.max(0, Number(c.monthStats[ym].total || 0) - Number(orig.total || 0));
            c.monthStats[ym].purchases = Math.max(0, Number(c.monthStats[ym].purchases || 0) - 1);
            c.monthStats[ym].points = Math.max(0, Number(c.monthStats[ym].points || 0) - Number(orig.pointsEarned || 0));
          }
          // Lo anulado tampoco cuenta para los productos que más compra.
          if (c.productStats && typeof c.productStats === 'object') {
            (orig.items || []).forEach(it => {
              const k = it.code || it.name;
              const ps = k && c.productStats[k];
              if (!ps) return;
              ps.qty = Math.max(0, Number(ps.qty || 0) - Number(it.qty || 0));
              ps.times = Math.max(0, Number(ps.times || 0) - 1);
              if (ps.qty <= 0) delete c.productStats[k];
            });
          }
          saveData(KEYS.CUSTOMERS, customers);
        }
      }
      consumeBatchesFromItems(orig.items, -1);
      saveData(KEYS.PRODUCTS, products);
      saveData(KEYS.SALES, sales);
      recordAuditEvent('VENTA_ANULADA', `${reason} (venta de ${formatMoney(orig.total)})`, Number(orig.total || 0));
      touchSaleDay(now);
      pushToCloud();
      try { renderSales(activeSalesFilter || 'shift'); } catch (e) {}
      try { refreshAllActiveViews(); } catch (e) {}
      notifyOwner(`↩️ Venta anulada: ${formatMoney(orig.total)}\nMotivo: ${reason}`);
      showToast('✓ Venta anulada y stock devuelto');
    }

    /* ---------- Celular: movimientos para revisar hoy ---------- */
    const REVIEW_KINDS = {
      QUITAR_PRODUCTO: 'Producto quitado del carrito',
      RESTA_CANTIDAD: 'Cantidad reducida en el carrito',
      COMPRA_CANCELADA: 'Compra cancelada',
      VENTA_ANULADA: 'Venta anulada',
      RETIRO_CAJA: 'Retiro de caja',
      QR_CONFIRMADO_A_MANO: 'QR confirmado a mano',
      TARJETA_CONFIRMADA_A_MANO: 'Tarjeta confirmada a mano',
      MP_PAGO_SIN_VENTA: 'Pago QR sin venta'
    };
    function renderMobileReview() {
      const host = document.getElementById('mobReviewBox');
      if (!host) return;
      let html = '';
      const toApprove = typeof ordersToApprove === 'function' ? ordersToApprove() : [];
      if (toApprove.length) {
        html += `<div class="mob-card" style="border-color:#166534;"><strong style="color:#34d399;">📦 ${toApprove.length} recepción${toApprove.length > 1 ? 'es' : ''} esperando tu OK</strong>
          <div style="font-size:0.78rem; color:#a1a1aa; margin:4px 0 8px;">${toApprove.map(o => escapeHtml(o.supplier)).join(', ')}</div>
          <button class="btn btn-green" style="width:100%;" onclick="document.querySelectorAll('.mob-nav-btn')[3].click()">Ver y aceptar</button></div>`;
      }
      const rev = typeof productsToReview === 'function' ? productsToReview() : [];
      if (rev.length) {
        html += `<div class="mob-card"><strong style="color:#fbbf24;">🆕 Cargados o unidos desde la caja (${rev.length})</strong>` + rev.slice(0, 8).map(p => `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:7px 0; border-top:1px solid #27272a;">
            <div style="min-width:0;"><div style="font-weight:600; font-size:0.88rem;">${escapeHtml(p.name)}</div><div style="font-size:0.72rem; color:#a1a1aa;">${escapeHtml(String(p.code))} · ${formatMoney(p.price)} · stock ${Number(p.stock || 0)}</div></div>
            <button class="btn btn-green" style="padding:5px 9px; font-size:0.76rem;" onclick="markProductReviewed('${escAttr(String(p.code))}')">OK</button>
          </div>`).join('') + '</div>';
      }
      const exp = typeof expiringSoonList === 'function' ? expiringSoonList() : [];
      if (exp.length) {
        html += `<div class="mob-card"><strong style="color:#f87171;">⏰ Por vencer (${exp.length})</strong>` + exp.slice(0, 8).map(e => `
          <div style="display:flex; justify-content:space-between; gap:8px; padding:6px 0; border-top:1px solid #27272a; font-size:0.84rem;">
            <span>${escapeHtml(e.name)}${e.kind === 'tanda' ? ' <span style="color:#a1a1aa;">(tanda ' + escapeHtml(fmtDM(e.batch.elab)) + ')</span>' : ''}</span>
            <span style="color:${e.daysLeft < 0 ? '#f87171' : '#fbbf24'}; white-space:nowrap;">${escapeHtml(whenText(e.daysLeft))} · ${e.remaining} u.</span>
          </div>`).join('') + '</div>';
      }
      // v23: los movimientos a revisar tienen su botón "✓ Revisado" (26-v23-arreglos.js).
      if (typeof reviewItemsHtml === 'function') html += reviewItemsHtml();
      host.innerHTML = html || '<div class="mob-card" style="color:#34d399; text-align:center;">✓ Sin novedades para revisar hoy.</div>';
    }

    /* ---------- Cierre actual: efectivo esperado en caja del turno abierto ---------- */
    function latestShiftClose() {
      let best = null;
      sales.forEach(s => { if (s && s.entryType === 'SHIFT_CLOSE' && (!best || Number(s.id || 0) > Number(best.id || 0))) best = s; });
      return best;
    }
    // Resumen del turno abierto, con las mismas cuentas que usa el cierre de turno.
    function computeOpenShift() {
      const rows = filterSalesByPeriod('shift').filter(s => s && !s.entryType);
      let cash = 0;
      rows.forEach(s => {
        if (s.paymentMethod === 'Efectivo') cash += Number(s.total || 0);
        else if (s.paymentMethod === 'Mixto') cash += Number(s.cashAmount || 0);
      });
      const outs = getShiftCashOutflows().reduce((a, o) => a + Number(o.amount || 0), 0);
      const fl = getShiftFloat();
      return { floatAmount: fl, cash, outflows: outs, expected: fl + cash - outs };
    }
    function updateOpenShiftCard() {
      const el = document.getElementById('statShiftCash');
      if (!el) return;
      const s = computeOpenShift();
      el.textContent = formatMoney(s.expected);
      const note = document.getElementById('statShiftCashNote');
      if (note) note.textContent = 'Efectivo esperado en caja' + (s.floatAmount || s.outflows ? ` (fondo ${formatMoney(s.floatAmount)} + ventas ${formatMoney(s.cash)} − retiros ${formatMoney(s.outflows)})` : '');
    }

    // Al abrir: arma el historial con lo que ya hay en este equipo.
    ensureDailyBackfill();

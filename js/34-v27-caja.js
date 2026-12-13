    /* =========================================================
       v27 · MEMORIA GRANDE, VENTA EN CURSO Y VELOCIDAD DE LA CAJA
       1) Archivo de ventas viejas en IndexedDB: los tickets que la caja deja de tener a mano
          (la lista de ventas guarda las últimas) no se pierden: quedan en el equipo, por mes,
          y entran en la copia de seguridad completa.
       2) Venta en curso: si se cierra la pestaña (o se corta la luz) con productos cargados,
          al volver a abrir la venta aparece en ⏸ Ventas en espera. Y antes de cerrar, Chrome avisa.
       3) Medidor de velocidad (Admin → Resumen del negocio): cuánto tarda cada venta, desde el
          primer producto hasta el cobro (armar + cobrar), por hora, por persona y por forma de pago.
          Se prende y se apaga; guarda solo dos números por venta.
       4) Memoria del equipo: el cartel de Admin muestra la memoria grande y la chica.
       ========================================================= */

    /* ---------- 1) Archivo de ventas viejas ---------- */
    const SALES_KEEP_DAYS = 75;   // sin nube, la caja tiene a mano los tickets de los últimos 75 días
    function archDb() { return (PASO_KV && window.__pasoIDB && !PASO_IS_CLIENT_SCREEN) ? window.__pasoIDB : null; }
    function archTx(mode, fn) {
      const db = archDb();
      if (!db) return Promise.resolve(null);
      return new Promise((resolve, reject) => {
        let out = null, tx;
        try { tx = db.transaction('arch', mode); } catch (e) { reject(e); return; }
        const st = tx.objectStore('arch');
        try { out = fn(st); } catch (e) { reject(e); return; }
        tx.oncomplete = () => resolve(out && typeof out === 'object' && 'value' in out ? out.value : out);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('archivo cancelado'));
      });
    }
    // Suma tickets al archivo del mes que corresponde, sin repetir (por número de venta).
    let archQueue = Promise.resolve();
    function salesArchiveAdd(list) {
      const items = (list || []).filter(s => s && s.id != null && s.isoDate);
      if (!items.length || !archDb()) return Promise.resolve(0);
      const byYm = {};
      items.forEach(s => { const ym = localYM(s.isoDate) || 'sin-fecha'; (byYm[ym] || (byYm[ym] = [])).push(s); });
      archQueue = archQueue.catch(() => {}).then(() => archTx('readwrite', st => {
        const res = { value: 0 };
        Object.entries(byYm).forEach(([ym, add]) => {
          const r = st.get(ym);
          r.onsuccess = () => {
            let cur = [];
            try { cur = r.result ? JSON.parse(r.result) : []; } catch (e) { cur = []; }
            const ids = new Set(cur.map(x => String(x.id)));
            add.forEach(s => { if (!ids.has(String(s.id))) { cur.push(s); ids.add(String(s.id)); res.value++; } });
            st.put(JSON.stringify(cur), ym);
          };
        });
        return res;
      }));
      return archQueue;
    }
    async function salesArchiveAll() {
      if (!archDb()) return [];
      const rows = await archTx('readonly', st => {
        const res = { value: [] };
        const r = st.openCursor();
        r.onsuccess = () => { const c = r.result; if (c) { try { res.value.push(...JSON.parse(c.value)); } catch (e) {} c.continue(); } };
        return res;
      });
      return Array.isArray(rows) ? rows : [];
    }
    async function salesArchiveMonths() {
      if (!archDb()) return {};
      return await archTx('readonly', st => {
        const res = { value: {} };
        const r = st.openCursor();
        r.onsuccess = () => { const c = r.result; if (c) { try { res.value[String(c.key)] = JSON.parse(c.value).length; } catch (e) {} c.continue(); } };
        return res;
      }) || {};
    }
    function salesArchiveClear() {
      if (!archDb()) return Promise.resolve(false);
      archQueue = archQueue.catch(() => {}).then(() => archTx('readwrite', st => { st.clear(); return { value: true }; }));
      return archQueue;
    }
    // Sin nube, la lista de ventas crecería sin fin: lo de más de 75 días pasa al archivo.
    // Con nube solo se archiva lo que ya está subido (y la lista ya se recorta al bajar de la nube).
    async function archiveOldSales() {
      if (!archDb() || maintenanceResetInProgress) return 0;
      const cutoff = Date.now() - SALES_KEEP_DAYS * 86400000;
      const cloud = Boolean((config.firebaseUrl || '').trim());
      const old = sales.filter(s => s && !s.entryType && s.isoDate && Date.parse(s.isoDate) < cutoff && (!cloud || sentSets.sales.has(String(s.id))));
      if (!old.length) return 0;
      await salesArchiveAdd(old);
      const ids = new Set(old.map(s => String(s.id)));
      sales = sales.filter(s => !(s && ids.has(String(s.id)) && !s.entryType));
      saveData(KEYS.SALES, sales);
      return old.length;
    }
    if (!PASO_IS_CLIENT_SCREEN) {
      setTimeout(() => { archiveOldSales().catch(e => console.error('Archivo de ventas:', e)); }, 20000);
      setInterval(() => { archiveOldSales().catch(e => console.error('Archivo de ventas:', e)); }, 6 * 3600000);
    }

    // La copia del botón "💾 Copia" de Admin incluye también los tickets archivados (para analizar los datos).
    // Las copias automáticas (cierre de turno, Respaldo) siguen livianas, como antes.
    if (typeof downloadFullBackup === 'function') {
      const _baseDownloadFullBackup27 = downloadFullBackup;
      downloadFullBackup = async function (mode) {
        if (mode !== 'completa') return _baseDownloadFullBackup27();
        let archived = [];
        try { archived = await salesArchiveAll(); } catch (e) { archived = []; }
        if (!archived.length) return _baseDownloadFullBackup27();
        const saved = sales;
        const have = new Set(saved.map(s => String(s && s.id)));
        const all = saved.concat(archived.filter(s => s && !have.has(String(s.id))))
          .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
        try { sales = all; return _baseDownloadFullBackup27(); } finally { sales = saved; }
      };
    }

    /* ---------- 2) Venta en curso: aviso al cerrar y recuperación ---------- */
    const WIP_KEY = 'paso_pos_cart_wip_v1';
    const WIP_TAB = String(Date.now()) + Math.random().toString(36).slice(2, 7);
    let wipAt = '';
    // Guarda la compra que se está armando (es chiquita). Si hay otra pestaña de caja abierta con
    // su propia compra, cada una marca la suya con un "latido" para que la otra no se la lleve.
    function saveCartWip(closing) {
      if (PASO_IS_CLIENT_SCREEN || window.__pasoBench) return;
      try {
        if (cart && cart.length) {
          if (!wipAt) wipAt = new Date().toISOString();
          localStorage.setItem(WIP_KEY, JSON.stringify({ at: wipAt, tab: WIP_TAB, hb: Date.now(), closed: Boolean(closing), cart, customerDni: selectedCustomerDni || '' }));
        } else {
          wipAt = '';
          const cur = JSON.parse(localStorage.getItem(WIP_KEY) || 'null');
          if (cur && (cur.tab === WIP_TAB || !cur.tab)) localStorage.removeItem(WIP_KEY);
        }
      } catch (e) {}
    }
    function recoverCartWip() {
      if (PASO_IS_CLIENT_SCREEN) return false;
      let w = null;
      try { w = JSON.parse(localStorage.getItem(WIP_KEY) || 'null'); } catch (e) { w = null; }
      if (!w || !Array.isArray(w.cart) || !w.cart.length) return false;
      if (w.tab === WIP_TAB) return false;
      if (!w.closed && Date.now() - Number(w.hb || 0) < 6000) return false;   // es de otra pestaña de caja que sigue abierta
      if (cart.length) return false;   // ya hay algo en la caja: no se toca
      try { localStorage.removeItem(WIP_KEY); } catch (e) {}
      const cust = w.customerDni ? customers.find(c => String(c.dni) === String(w.customerDni)) : null;
      const saved = cart;
      let total = 0;
      try { cart = w.cart; total = getCartTotal(); } catch (e) { total = 0; } finally { cart = saved; }
      heldSales.push({ id: String(Date.now()) + Math.floor(Math.random() * 1000), at: w.at || new Date().toISOString(), cart: w.cart, customerDni: cust ? cust.dni : '', customerName: cust ? cust.name : '', total, recovered: true });
      while (heldSales.length > HELD_MAX + 1) heldSales.shift();
      saveHeldSales();
      try { recordAuditEvent('VENTA_RECUPERADA', 'Venta sin terminar al cerrar la caja: ' + cartSummaryText(w.cart), total); } catch (e) {}
      showToast('⏸ Se recuperó una venta que quedó sin terminar (' + formatMoney(total) + '). Está en Ventas en espera.');
      return true;
    }
    if (!PASO_IS_CLIENT_SCREEN) {
      setInterval(() => { try { if (cart && cart.length) saveCartWip(); } catch (e) {} }, 2000);
      window.addEventListener('pagehide', () => { try { if (cart && cart.length) saveCartWip(true); } catch (e) {} });
      window.addEventListener('beforeunload', (e) => {
        try {
          if (cart && cart.length) { e.preventDefault(); e.returnValue = ''; return ''; }
        } catch (err) {}
      });
      setTimeout(() => { try { recoverCartWip(); } catch (e) { console.error('Venta en curso:', e); } }, 1200);
    }

    /* ---------- 3) Medidor de velocidad ---------- */
    let cartStartAt = 0, payStartAt = 0, paySig = '';
    const cartSig = () => cart.length + ':' + cart.reduce((t, i) => t + Number(i.qty || 0), 0);
    if (typeof renderCart === 'function') {
      const _baseRenderCart27 = renderCart;
      renderCart = function () {
        const r = _baseRenderCart27.apply(this, arguments);
        try {
          if (cart && cart.length) {
            if (!cartStartAt) cartStartAt = Date.now();
            if (payStartAt && cartSig() !== paySig) payStartAt = 0;   // volvió a cargar productos: sigue armando
          } else { cartStartAt = 0; payStartAt = 0; }
          saveCartWip();
        } catch (e) {}
        return r;
      };
    }
    ['openCashModal', 'triggerQrPayment', 'openMixedModal', 'triggerCardPayment'].forEach(name => {
      const base = window[name];
      if (typeof base !== 'function') return;
      const wrapped = function () {
        try { if (cart && cart.length && !payStartAt) { payStartAt = Date.now(); paySig = cartSig(); } } catch (e) {}
        return base.apply(this, arguments);
      };
      try { window[name] = wrapped; } catch (e) {}
    });
    // Dos números por venta: segundos armando la compra y segundos cobrando.
    function speedFieldsForSale() {
      if (!config.speedMeter || !cartStartAt) return {};
      const now = Date.now();
      const pay = payStartAt && payStartAt >= cartStartAt ? payStartAt : now;
      const r1 = x => Math.round(Math.max(0, x) / 100) / 10;
      return { spd: { a: r1(pay - cartStartAt), c: r1(now - pay) } };
    }
    function speedToggle(on) {
      config.speedMeter = Boolean(on);
      saveData(KEYS.CONFIG, config);
      try { pushToCloud(); } catch (e) {}
      showToast(on ? '⏱️ Medidor de velocidad prendido' : 'Medidor de velocidad apagado');
      try { renderBizV23(); } catch (e) {}
    }
    let speedDays = 1;
    function speedSetDays(n) { speedDays = n; try { renderBizV23(); } catch (e) {} }
    function speedPayLabel(s) {
      const m = String(s.paymentMethod || '');
      if (/mixto/i.test(m)) return 'Mixto';
      if (/tarjeta|point/i.test(m)) return 'Tarjeta';
      if (/qr|transfer/i.test(m)) return 'QR';
      if (/efectivo/i.test(m)) return 'Efectivo';
      return m || 'Otro';
    }
    function speedStats(days) {
      const from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - (days - 1));
      const list = sales.filter(s => s && !s.entryType && !s.voidOf && s.spd && s.isoDate && new Date(s.isoDate) >= from)
        .map(s => ({ s, a: Number(s.spd.a || 0), c: Number(s.spd.c || 0) }))
        .filter(x => x.a + x.c <= 900);   // más de 15 minutos: se olvidaron la compra abierta, no cuenta
      const avg = arr => arr.length ? arr.reduce((t, x) => t + x.a + x.c, 0) / arr.length : 0;
      const med = arr => { if (!arr.length) return 0; const v = arr.map(x => x.a + x.c).sort((p, q) => p - q); return v[Math.floor(v.length / 2)]; };
      const group = (keyFn) => {
        const g = {};
        list.forEach(x => { const k = keyFn(x); (g[k] || (g[k] = [])).push(x); });
        return Object.entries(g).map(([k, arr]) => ({ k, n: arr.length, avg: avg(arr), a: arr.reduce((t, x) => t + x.a, 0) / arr.length, c: arr.reduce((t, x) => t + x.c, 0) / arr.length }));
      };
      return {
        n: list.length, avg: avg(list), med: med(list),
        a: list.length ? list.reduce((t, x) => t + x.a, 0) / list.length : 0,
        c: list.length ? list.reduce((t, x) => t + x.c, 0) / list.length : 0,
        byHour: group(x => String(new Date(x.s.isoDate).getHours()).padStart(2, '0')).sort((p, q) => p.k.localeCompare(q.k)),
        byPerson: group(x => x.s.by || x.s.device || 'Sin nombre').sort((p, q) => q.n - p.n),
        byPay: group(x => speedPayLabel(x.s)).sort((p, q) => q.n - p.n)
      };
    }
    function speedFmt(sec) {
      sec = Math.round(Number(sec || 0));
      if (sec < 60) return sec + ' s';
      return Math.floor(sec / 60) + ' min ' + String(sec % 60).padStart(2, '0') + ' s';
    }
    function speedCardHtml() {
      const on = Boolean(config.speedMeter);
      let html = `<div class="bz-card" id="speedCard"><div class="bz-h">⏱️ Velocidad de la caja</div>
        <label class="anim-switch" style="margin:2px 0 8px;"><input type="checkbox" id="speedOn" ${on ? 'checked' : ''} onchange="speedToggle(this.checked)"/>
        <span>Medir cuánto tarda cada venta</span></label>
        <div class="pm-sub" style="margin-bottom:6px;">Desde el primer producto hasta que termina el cobro. La cajera no ve nada distinto. Prendelo un mes o dos y después apagalo.</div>`;
      const st = speedStats(speedDays);
      html += `<div style="display:flex; gap:6px; margin:6px 0 8px; flex-wrap:wrap;">${[[1, 'Hoy'], [7, '7 días'], [30, '30 días']].map(([d, l]) => `<button class="btn" type="button" style="padding:4px 10px; font-size:.78rem; ${speedDays === d ? 'background:#3f3f46;' : ''}" onclick="speedSetDays(${d})">${l}</button>`).join('')}</div>`;
      if (!st.n) {
        html += `<div class="pm-sub">${on ? 'Todavía no hay ventas medidas en este período.' : 'Está apagado. Al prenderlo, empieza a medir desde la próxima venta.'}</div></div>`;
        return html;
      }
      const row = (label, g) => `<div class="bz-top"><span>${escapeHtml(label)} <span class="pm-sub">(${g.n})</span></span><span><b>${speedFmt(g.avg)}</b> <span class="pm-sub">armar ${speedFmt(g.a)} · cobrar ${speedFmt(g.c)}</span></span></div>`;
      html += `<div style="display:flex; gap:14px; flex-wrap:wrap; margin-bottom:8px;">
          <div><div class="pm-sub">Promedio por venta</div><div style="font-size:1.6rem; font-weight:800;">${speedFmt(st.avg)}</div></div>
          <div><div class="pm-sub">La mitad tarda menos de</div><div style="font-size:1.6rem; font-weight:800;">${speedFmt(st.med)}</div></div>
          <div><div class="pm-sub">Armar / cobrar</div><div style="font-size:1.1rem; font-weight:700; margin-top:6px;">${speedFmt(st.a)} / ${speedFmt(st.c)}</div></div>
          <div><div class="pm-sub">Ventas medidas</div><div style="font-size:1.1rem; font-weight:700; margin-top:6px;">${st.n}</div></div>
        </div>`;
      html += `<details open><summary class="pm-sub" style="cursor:pointer; margin:4px 0;">Por forma de pago</summary>${st.byPay.map(g => row(g.k, g)).join('')}</details>`;
      html += `<details><summary class="pm-sub" style="cursor:pointer; margin:4px 0;">Por hora</summary>${st.byHour.map(g => row(g.k + ' h', g)).join('')}</details>`;
      html += `<details><summary class="pm-sub" style="cursor:pointer; margin:4px 0;">Por persona</summary>${st.byPerson.map(g => row(g.k, g)).join('')}</details>`;
      html += `<div class="pm-sub" style="margin-top:6px;">"Armar" es desde el primer producto hasta que se toca cobrar; "cobrar" es desde ahí hasta que la venta queda registrada (incluye esperar el QR o el posnet). No cuentan las compras que quedaron abiertas más de 15 minutos.</div></div>`;
      return html;
    }
    if (typeof bizHtml === 'function') {
      const _baseBizHtml27 = bizHtml;
      bizHtml = function () { let h = ''; try { h = _baseBizHtml27(); } catch (e) { console.error(e); } try { h += speedCardHtml(); } catch (e) { console.error(e); } return h; };
    }

    /* ---------- 4) Memoria del equipo ---------- */
    let memEstimate = null;
    function refreshMemEstimate() {
      try {
        if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => { memEstimate = e; }).catch(() => {});
      } catch (e) {}
    }
    refreshMemEstimate();
    setInterval(refreshMemEstimate, 5 * 60000);
    function memUsage() {
      const groups = { Ventas: 0, Stock: 0, Historial: 0, Socios: 0, Productos: 0, Animaciones: 0, Otros: 0 };
      const big = { total: 0 }, small = { total: 0 };
      const add = (k, n, bucket) => {
        bucket.total += n;
        const g = /sales|ventas/i.test(k) ? 'Ventas' : /stock_mov|movements/i.test(k) ? 'Stock' : /daily/i.test(k) ? 'Historial' : /customer|cliente/i.test(k) ? 'Socios' : /product/i.test(k) ? 'Productos' : /anim/i.test(k) ? 'Animaciones' : 'Otros';
        groups[g] += n;
      };
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) || ''; add(k, (localStorage.getItem(k) || '').length + k.length, small); } } catch (e) {}
      if (PASO_KV) PASO_KV.forEach((v, k) => { if (k !== '__migrated') add(k, String(v || '').length + k.length, big); });
      return { total: small.total + big.total, small: small.total, big: big.total, groups };
    }
    function memHtml() {
      const m = memUsage();
      const SMALL = 5 * 1024 * 1024;
      const pctS = Math.min(100, Math.round(m.small / SMALL * 100));
      const colS = pctS >= 85 ? '#ef4444' : pctS >= 70 ? '#f59e0b' : '#22c55e';
      const parts = Object.entries(m.groups).filter(([, n]) => n > 20 * 1024).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${fmtBytes(n)}`).join(' · ');
      if (!PASO_KV) {
        return `<div class="v25-meter"><div class="v25-meter-t">💾 Memoria de este equipo</div>
          <div class="v25-bar"><span style="width:${pctS}%; background:${colS};"></span></div>
          <div><b>${fmtBytes(m.small)}</b> de ~5 MB (${pctS} %)</div><div class="pm-sub">${parts || 'Casi vacía'}</div>
          <div class="cv-warn" style="margin-top:6px;">Este navegador no dejó usar la memoria grande (IndexedDB). Probá con Chrome actualizado.</div></div>`;
      }
      const quota = memEstimate && memEstimate.quota ? memEstimate.quota : 0;
      const used = memEstimate && memEstimate.usage ? memEstimate.usage : m.big;
      const pctB = quota ? Math.min(100, Math.round(used / quota * 100)) : 0;
      const colB = pctB >= 85 ? '#ef4444' : pctB >= 70 ? '#f59e0b' : '#22c55e';
      const persisted = window.__pasoBoot && window.__pasoBoot.persisted;
      return `<div class="v25-meter"><div class="v25-meter-t">💾 Memoria de este equipo</div>
        <div class="v25-bar"><span style="width:${Math.max(1, pctB)}%; background:${colB};"></span></div>
        <div>Memoria grande: <b>${fmtBytes(m.big)}</b> de datos${quota ? ` · lugar disponible: ${fmtBytes(quota)} (${pctB} % usado)` : ''}</div>
        <div class="pm-sub">${parts || 'Casi vacía'}</div>
        <div class="pm-sub">Memoria chica (configuración, promos y animaciones): ${fmtBytes(m.small)} de ~5 MB (${pctS} %)</div>
        ${pctS >= 85 ? '<div class="cv-warn" style="margin-top:6px;">La memoria chica se está llenando: revisá las animaciones y fotos de promos.</div>' : ''}
        <div class="pm-sub">${persisted ? '🔒 Chrome la tiene marcada para no borrarla.' : 'Cada equipo (PC o celu) tiene su propia memoria.'}</div></div>`;
    }

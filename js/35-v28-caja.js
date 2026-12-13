    /* =========================================================
       v28 · COPIAS EN UNA CARPETA, LISTA DE PRECIOS, VENTAS EN PAPEL Y "PROBAR ESTA PC"
       1) Copia automática a una carpeta elegida (por ejemplo una de Google Drive): en cada cierre de turno
          se guarda ahí sola, con fecha y hora. El acceso a la carpeta queda guardado (no se desvincula al recargar).
       2) 🖨️ Lista de precios para imprimir (por proveedor, con packs y la fecha) y aviso cuando quedó vieja.
       3) 📝 Ventas en papel (Admin): lo que se cobró a mano durante un corte se carga después.
       4) 🖥️ Probar esta PC (Admin): mide escanear, la animación y la memoria, y dice si va bien.
       ========================================================= */

    /* ---------- 1) Copia automática a una carpeta ---------- */
    const BK_DIR_KEY = 'backupDir';
    const BK_LAST_KEY = 'paso_pos_folder_backup_v1';   // { at, name, ok, err }
    let backupDirCache;   // undefined = sin leer; null = no hay carpeta
    let backupDirNeedsPermission = false;
    function filesDb() { return (window.__pasoIDB && !PASO_IS_CLIENT_SCREEN) ? window.__pasoIDB : null; }
    function filesTx(mode, fn) {
      const db = filesDb();
      if (!db || !db.objectStoreNames.contains('files')) return Promise.resolve(null);
      return new Promise((resolve, reject) => {
        let tx; try { tx = db.transaction('files', mode); } catch (e) { reject(e); return; }
        const res = fn(tx.objectStore('files')) || {};
        tx.oncomplete = () => resolve(res.value === undefined ? null : res.value);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('cancelado'));
      });
    }
    async function getBackupDir() {
      if (backupDirCache !== undefined) return backupDirCache;
      try {
        backupDirCache = await filesTx('readonly', st => { const out = { value: null }; const r = st.get(BK_DIR_KEY); r.onsuccess = () => { out.value = r.result || null; }; return out; });
      } catch (e) { backupDirCache = null; }
      return backupDirCache;
    }
    async function setBackupDir(handle) {
      await filesTx('readwrite', st => { if (handle) st.put(handle, BK_DIR_KEY); else st.delete(BK_DIR_KEY); return { value: true }; });
      backupDirCache = handle || null;
    }
    async function dirPermissionOk(h, ask) {
      try {
        if (!h.queryPermission) return true;
        let st = await h.queryPermission({ mode: 'readwrite' });
        if (st === 'granted') return true;
        if (ask && h.requestPermission) st = await h.requestPermission({ mode: 'readwrite' });
        return st === 'granted';
      } catch (e) { return false; }
    }
    function lastFolderBackup() { try { return JSON.parse(localStorage.getItem(BK_LAST_KEY) || 'null'); } catch (e) { return null; } }
    async function renderBackupFolderBox() {
      const el = document.getElementById('backupFolderStatus');
      if (!el) return;
      if (!window.showDirectoryPicker) {
        el.innerHTML = '<span class="pm-sub">Este navegador no deja elegir una carpeta (en el celular no se puede). Usá Chrome en la PC de la caja.</span>';
        return;
      }
      const h = await getBackupDir();
      const last = lastFolderBackup();
      if (!h) { el.innerHTML = '<span class="pm-sub">Todavía no elegiste una carpeta.</span>'; return; }
      const ok = await dirPermissionOk(h, false);
      backupDirNeedsPermission = !ok;
      el.innerHTML = `📁 <b>${escapeHtml(h.name || 'carpeta')}</b>` +
        (ok ? ' · <span style="color:#34d399;">lista</span>' : ' · <span style="color:#fbbf24;">Chrome pide permiso de nuevo: tocá "💾 Guardar copia ahora" y elegí "Permitir en cada visita".</span>') +
        (last && last.at ? `<div class="pm-sub">Última copia en la carpeta: ${escapeHtml(new Date(last.at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}${last.ok ? ' · ' + escapeHtml(last.name || '') : ' · <span style="color:#fca5a5;">no se pudo guardar</span>'}</div>` : '');
    }
    async function pickBackupFolder() {
      if (!window.showDirectoryPicker) { showToast('Este navegador no deja elegir una carpeta. Usá Chrome en la PC de la caja.', true); return; }
      try {
        const h = await window.showDirectoryPicker({ id: 'paso-copias', mode: 'readwrite' });
        await setBackupDir(h);
        await saveBackupToFolder(true);
      } catch (e) {
        if (!e || e.name !== 'AbortError') showToast('No se pudo usar esa carpeta', true);
      }
      renderBackupFolderBox();
    }
    // manual = lo tocó alguien (puede pedir permiso); en el cierre de turno no se le pregunta nada a la cajera.
    async function saveBackupToFolder(manual) {
      const h = await getBackupDir();
      if (!h) { if (manual) showToast('Primero tocá "📁 Elegir carpeta"', true); return false; }
      if (!(await dirPermissionOk(h, manual))) {
        backupDirNeedsPermission = true;
        if (manual) showToast('Chrome no dio permiso para guardar en la carpeta', true);
        renderBackupFolderBox();
        return false;
      }
      const name = 'Copia_Seguridad_Paso_' + fileStamp() + '.json';
      try {
        const fh = await h.getFileHandle(name, { create: true });
        const w = await fh.createWritable();
        await w.write(JSON.stringify(buildFullBackupObject(), null, 2));
        await w.close();
        try { localStorage.setItem(BK_LAST_KEY, JSON.stringify({ at: Date.now(), name, ok: true })); } catch (e) {}
        backupDirNeedsPermission = false;
        if (manual) showToast('✓ Copia guardada en la carpeta "' + (h.name || '') + '"');
        renderBackupFolderBox();
        return true;
      } catch (e) {
        try { localStorage.setItem(BK_LAST_KEY, JSON.stringify({ at: Date.now(), name, ok: false, err: String(e && e.message || e) })); } catch (e2) {}
        if (manual) showToast('No se pudo guardar en la carpeta', true);
        renderBackupFolderBox();
        return false;
      }
    }
    // En cada cierre de turno (y en "Respaldo"), además de Descargas, va a la carpeta.
    if (typeof downloadFullBackupWithMark === 'function') {
      const _baseDownloadWithMark28 = downloadFullBackupWithMark;
      downloadFullBackupWithMark = function () {
        const r = _baseDownloadWithMark28.apply(this, arguments);
        try { saveBackupToFolder(false); } catch (e) {}
        return r;
      };
    }

    /* ---------- 2) Lista de precios para imprimir ---------- */
    const PRICELIST_KEY = 'paso_pos_pricelist_v1';   // { at, p: { código: precio } } de la última impresión
    function priceListSnapshot() { try { return JSON.parse(localStorage.getItem(PRICELIST_KEY) || 'null'); } catch (e) { return null; } }
    function activeProducts() { return products.filter(p => p && !p.deleted && p.name); }
    function priceListChanges() {
      const snap = priceListSnapshot();
      if (!snap || !snap.p) return null;
      let n = 0;
      activeProducts().forEach(p => { if (snap.p[String(p.code)] !== Number(p.price || 0)) n++; });
      return { n, at: snap.at };
    }
    function renderPriceListWarn() {
      const el = document.getElementById('priceListWarn');
      if (!el) return;
      const ch = priceListChanges();
      if (!ch) { el.innerHTML = '<div class="pm-sub" style="margin:4px 0 8px;">🖨️ Imprimí la lista de precios y dejala en el cajón: si se corta la luz o la PC no anda, la cajera cobra con ella.</div>'; return; }
      const when = new Date(ch.at).toLocaleDateString('es-AR');
      el.innerHTML = ch.n > 0
        ? `<div class="cv-warn" style="margin:4px 0 8px;"><span>⚠️ Cambiaron ${ch.n} precio${ch.n === 1 ? '' : 's'} desde que imprimiste la lista (${escapeHtml(when)}). Imprimila de nuevo y cambiá la del cajón.</span><button class="btn btn-amber" type="button" onclick="printPriceList()">🖨️ Imprimir</button></div>`
        : `<div class="pm-sub" style="margin:4px 0 8px;">🖨️ La lista impresa (${escapeHtml(when)}) está al día.</div>`;
    }
    function priceListHtml() {
      const now = new Date();
      const stamp = now.toLocaleDateString('es-AR') + ' ' + now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
      const bySup = {};
      activeProducts().forEach(p => { const s = String(p.supplier || 'Sin proveedor').trim() || 'Sin proveedor'; (bySup[s] || (bySup[s] = [])).push(p); });
      const sups = Object.keys(bySup).sort((a, b) => a.localeCompare(b, 'es'));
      const money = n => '$ ' + Math.round(Number(n || 0)).toLocaleString('es-AR');
      let html = '';
      const packs = (Array.isArray(combos) ? combos : []).filter(c => c && c.name && Number(c.comboPrice) > 0);
      if (packs.length) {
        html += '<section><h2>Packs y promos</h2>' + packs.map(c => `<div class="row"><span>${escapeHtml(c.name)}<small>${escapeHtml((c.items || []).map(i => (Number(i.qty || 1) > 1 ? i.qty + ' × ' : '') + (i.name || i.code)).join(' + '))}</small></span><b>${money(c.comboPrice)}</b></div>`).join('') + '</section>';
      }
      sups.forEach(s => {
        const list = bySup[s].slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
        html += `<section><h2>${escapeHtml(s)}</h2>` + list.map(p => `<div class="row"><span>${escapeHtml(p.name)}</span><b>${money(p.price)}</b></div>`).join('') + '</section>';
      });
      return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Lista de precios — Paso</title><style>
        @page { size: A4; margin: 12mm 10mm; }
        body { font-family: Arial, Helvetica, sans-serif; color: #000; font-size: 11pt; margin: 0; }
        header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #000; margin-bottom: 6px; }
        header h1 { font-size: 15pt; margin: 0; } header div { font-size: 11pt; font-weight: bold; }
        .cols { column-count: 2; column-gap: 8mm; }
        section { break-inside: avoid-column; margin: 0 0 6px; }
        h2 { font-size: 11pt; background: #e5e5e5; padding: 2px 4px; margin: 0 0 2px; }
        .row { display: flex; justify-content: space-between; gap: 6px; border-bottom: 1px dotted #999; padding: 1px 2px; break-inside: avoid; }
        .row span { flex: 1; } .row small { display: block; font-size: 8.5pt; color: #444; }
        .row b { white-space: nowrap; }
        footer { margin-top: 6px; font-size: 9pt; color: #333; }
      </style></head><body>
        <header><h1>PASO — Lista de precios</h1><div>Precios al ${escapeHtml(stamp)}</div></header>
        <div class="cols">${html || '<p>No hay productos cargados.</p>'}</div>
        <footer>Para cobrar a mano si la caja no anda: sumá con calculadora y anotá en una hoja cada venta (productos, cantidad y total). Después se cargan en la caja.</footer>
        <script>window.onload=function(){window.print();setTimeout(function(){window.close();},600);};<\/script>
      </body></html>`;
    }
    function printPriceList() {
      const win = window.open('', 'PasoListaPrecios', 'width=820,height=900');
      if (!win) { showToast('Permití ventanas emergentes para imprimir la lista', true); return false; }
      win.document.write(priceListHtml());
      win.document.close();
      const p = {}; activeProducts().forEach(x => { p[String(x.code)] = Number(x.price || 0); });
      try { localStorage.setItem(PRICELIST_KEY, JSON.stringify({ at: Date.now(), p })); } catch (e) {}
      try { recordAuditEvent('LISTA_PRECIOS', 'Lista de precios impresa (' + Object.keys(p).length + ' productos)', 0); } catch (e) {}
      renderPriceListWarn();
      return true;
    }

    /* ---------- 3) Ventas en papel ---------- */
    let paperItems = [];
    function paperNowLocal() {
      const d = new Date(); d.setSeconds(0, 0);
      const z = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
    }
    function paperTotal() {
      const saved = cart;
      try { cart = paperItems.map(i => ({ code: i.code, name: i.name, price: i.price, qty: i.qty })); return getCartTotal(); }
      catch (e) { return paperItems.reduce((t, i) => t + i.price * i.qty, 0); }
      finally { cart = saved; }
    }
    function openPaperSales() {
      paperItems = [];
      openPasoModal('paperSalesModal', '📝 Ventas en papel', `
        <p class="pm-sub" style="margin-bottom:8px;">Lo que la cajera cobró a mano (corte de luz o PC sin andar). Cargá cada venta de la hoja: descuenta el stock y entra en el turno actual.</p>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
          <label style="flex:1; min-width:170px; font-size:0.8rem;">Día y hora (aproximada)<input class="input-ctrl" id="paperWhen" type="datetime-local" value="${paperNowLocal()}"/></label>
          <label style="flex:1; min-width:150px; font-size:0.8rem;">Cómo pagó<select class="input-ctrl" id="paperPay"><option value="Efectivo">Efectivo</option><option value="Transferencia / QR">QR fijo / transferencia</option></select></label>
        </div>
        <input class="input-ctrl" id="paperSearch" placeholder="Escaneá o escribí el producto" autocomplete="off" oninput="paperRenderSearch()" onkeydown="if(event.key==='Enter'){event.preventDefault(); paperAddFirst();}"/>
        <div id="paperResults" style="margin:6px 0;"></div>
        <div id="paperList"></div>
        <div id="paperFoot"></div>
        <div id="paperDone" class="pm-sub" style="margin-top:8px;"></div>`, 620);
      paperRender();
      setTimeout(() => { try { document.getElementById('paperSearch').focus(); } catch (e) {} }, 50);
    }
    function paperMatches(q) {
      q = stripAccents(String(q || '').trim().toLowerCase());
      if (!q) return [];
      const exact = activeProducts().filter(p => String(p.code) === q);
      if (exact.length) return exact;
      return activeProducts().filter(p => stripAccents(String(p.name).toLowerCase()).includes(q)).slice(0, 8);
    }
    function paperRenderSearch() {
      const box = document.getElementById('paperResults');
      if (!box) return;
      const m = paperMatches(document.getElementById('paperSearch').value);
      box.innerHTML = m.map(p => `<button class="btn" type="button" style="margin:2px; padding:5px 9px; font-size:0.8rem;" onclick="paperAdd('${escAttr(p.code)}')">${escapeHtml(p.name)} · ${formatMoney(p.price)}</button>`).join('');
    }
    function paperAddFirst() { const m = paperMatches(document.getElementById('paperSearch').value); if (m.length) paperAdd(m[0].code); }
    function paperAdd(code) {
      const p = products.find(x => String(x.code) === String(code));
      if (!p) return;
      const it = paperItems.find(i => i.code === p.code);
      if (it) it.qty++; else paperItems.push({ code: p.code, name: p.name, price: Number(p.price || 0), qty: 1 });
      const s = document.getElementById('paperSearch'); if (s) { s.value = ''; s.focus(); }
      const r = document.getElementById('paperResults'); if (r) r.innerHTML = '';
      paperRender();
    }
    function paperSetQty(code, v) {
      const it = paperItems.find(i => i.code === code); if (!it) return;
      const q = Math.round(Number(v) || 0);
      if (q <= 0) paperItems = paperItems.filter(i => i.code !== code); else it.qty = q;
      paperRender();
    }
    function paperRender() {
      const list = document.getElementById('paperList'), foot = document.getElementById('paperFoot');
      if (!list || !foot) return;
      list.innerHTML = paperItems.length ? paperItems.map(i => `<div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:6px 0; border-bottom:1px solid rgba(255,255,255,0.07);"><span>${escapeHtml(i.name)}</span><span style="display:flex; gap:6px; align-items:center;"><input class="input-ctrl" type="number" min="0" value="${i.qty}" style="width:64px; padding:4px 6px;" onchange="paperSetQty('${escAttr(i.code)}', this.value)"/> × ${formatMoney(i.price)}<button class="btn" type="button" style="padding:2px 8px;" onclick="paperSetQty('${escAttr(i.code)}', 0)">✕</button></span></div>`).join('') : '<div class="pm-sub">Todavía no cargaste productos de esta venta.</div>';
      const tot = paperTotal();
      foot.innerHTML = paperItems.length ? `<div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:8px;">
          <label style="font-size:0.8rem;">Total cobrado <input class="input-ctrl" id="paperTotalInput" type="number" min="0" value="${Math.round(tot)}" style="width:130px;"/></label>
          <span class="pm-sub">Con los precios de la caja: ${formatMoney(tot)}. Si en la hoja dice otro total, poné el de la hoja.</span>
          <button class="btn btn-green" type="button" style="flex:1; min-width:200px;" onclick="registerPaperSale()">✓ Registrar venta en papel</button></div>` : '';
    }
    let paperCount = 0, paperSum = 0;
    function registerPaperSale() {
      if (!paperItems.length) return;
      const whenRaw = document.getElementById('paperWhen')?.value;
      let when = whenRaw ? new Date(whenRaw) : new Date();
      if (isNaN(when.getTime()) || when.getTime() > Date.now() + 60000) when = new Date();
      const pay = document.getElementById('paperPay')?.value === 'Transferencia / QR' ? 'Transferencia / QR' : 'Efectivo';
      const calc = paperTotal();
      const totIn = Number(document.getElementById('paperTotalInput')?.value);
      const total = Number.isFinite(totIn) && totIn > 0 ? Math.round(totIn) : Math.round(calc);
      const items = paperItems.map(i => ({ code: i.code, name: i.name, price: i.price, qty: i.qty }));
      const rec = {
        id: generateUniqueNumericId(),
        isoDate: when.toISOString(),
        dateStr: when.toLocaleDateString('es-AR'),
        timeStr: when.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        items, total, paymentMethod: pay,
        cashAmount: pay === 'Efectivo' ? total : 0,
        qrAmount: pay === 'Efectivo' ? 0 : total,
        customerDni: '', customerName: '', pointsEarned: 0,
        paper: true, mpManual: pay !== 'Efectivo' ? true : undefined,
        device: deviceLabel(),
        by: 'Venta en papel' + ((typeof currentPersonName === 'function' && currentPersonName()) ? ' (cargó ' + currentPersonName() + ')' : '')
      };
      if (!rec.mpManual) delete rec.mpManual;
      items.forEach(it => {
        const p = products.find(x => String(x.code) === String(it.code));
        if (p) { p.stock = Math.max(0, Number(p.stock || 0) - Number(it.qty || 0)); p.updatedAt = Date.now(); recordStockMovement(p.code, -Number(it.qty || 0), 'venta en papel'); }
      });
      sales.unshift(rec);
      saveData(KEYS.PRODUCTS, products);
      saveData(KEYS.SALES, sales);
      try { touchSaleDay(when); } catch (e) {}
      try { consumeBatchesFromItems(items, 1); } catch (e) {}
      try { recordAuditEvent('VENTA_PAPEL', 'Venta en papel ' + rec.dateStr + ' ' + rec.timeStr.slice(0, 5) + ': ' + items.map(i => i.qty + 'x ' + i.name).join(', '), total); } catch (e) {}
      pushToCloud();
      try { renderLowStockIndicators(); } catch (e) {}
      try { if (typeof renderSales === 'function') renderSales(activeSalesFilter || 'shift'); } catch (e) {}
      paperCount++; paperSum += total;
      paperItems = [];
      paperRender();
      const done = document.getElementById('paperDone');
      if (done) done.innerHTML = `✓ Cargadas ${paperCount} venta${paperCount === 1 ? '' : 's'} en papel por ${formatMoney(paperSum)}. Seguí con la próxima de la hoja.`;
      showToast('✓ Venta en papel registrada (' + formatMoney(total) + ')');
    }

    /* ---------- 4) Probar esta PC ---------- */
    if (typeof broadcastState === 'function') {
      const _baseBroadcast28 = broadcastState;
      broadcastState = function () { if (window.__pasoBench) return; return _baseBroadcast28.apply(this, arguments); };
    }
    async function runPcTest() {
      if (cart.length) { showToast('Probalo con la caja vacía (sin una compra abierta)', true); return; }
      const body = openPasoModal('pcTestModal', '🖥️ Probar esta PC', '<div id="pcTestOut" style="font-size:0.95rem;">Midiendo… (unos segundos, no toques nada)</div>', 520);
      await new Promise(r => setTimeout(r, 80));
      const out = { scan: 0, frame: 0, cores: navigator.hardwareConcurrency || 0, ram: navigator.deviceMemory || 0, heap: 0 };
      // a) escanear: 12 productos cargados y dibujados en la caja, sin que se entere la pantalla del cliente
      const list = activeProducts().slice(0, 12);
      const savedCart = cart, savedStack = (typeof lastScanStack !== 'undefined') ? lastScanStack.slice() : [];
      window.__pasoBench = true;
      try {
        cart = [];
        const times = [];
        for (const p of list) { const t0 = performance.now(); cart.push({ code: p.code, name: p.name, price: Number(p.price || 0), qty: 1 }); renderCart(); times.push(performance.now() - t0); await new Promise(r => setTimeout(r, 0)); }
        times.sort((a, b) => a - b);
        out.scan = times.length ? times[Math.floor(times.length * 0.75)] : 0;
      } finally {
        cart = savedCart; try { lastScanStack = savedStack; } catch (e) {}
        renderCart();
        window.__pasoBench = false;
        try { broadcastState('CART_UPDATE'); } catch (e) {}
      }
      // b) animación: 60 cuadros de la animación más pesada, en un lienzo aparte
      try {
        const c = document.createElement('canvas'); c.width = 160; c.height = 90;
        const pl = new PixelPlayer(c);
        const specs = (typeof pasoAnims !== 'undefined' ? pasoAnims : []).map(r => { try { return animSpecOf(r); } catch (e) { return null; } }).filter(Boolean);
        const spec = specs.sort((a, b) => (b.capas || []).length - (a.capas || []).length)[0] || (typeof PASO_INCLUDED_ANIMS !== 'undefined' ? PASO_INCLUDED_ANIMS[0] : null);
        if (spec) {
          pl.setSpec(spec);
          const t0 = performance.now();
          for (let i = 0; i < 60; i++) pl.draw(i / 12);
          out.frame = (performance.now() - t0) / 60;
        }
      } catch (e) {}
      try { out.heap = performance.memory ? performance.memory.usedJSHeapSize : 0; } catch (e) {}
      const grade = (v, good, ok) => v <= good ? ['✅', 'Muy bien'] : (v <= ok ? ['🟡', 'Justo'] : ['🔴', 'Lento']);
      const gs = grade(out.scan, 25, 60), gf = grade(out.frame, 12, 30);
      const ramTxt = out.ram ? (out.ram <= 4 ? `🟡 ${out.ram} GB o menos (justo: dejá abiertas solo la caja y la pantalla del cliente)` : `✅ ${out.ram} GB o más`) : '—';
      const all = [gs[0], gf[0]];
      const verdict = all.includes('🔴') ? '🔴 Esta PC va a andar lenta con la caja y la segunda pantalla.' : (all.includes('🟡') ? '🟡 Anda, pero justa. Cerrá otros programas mientras se cobra.' : '✅ Esta PC va bien para la caja y la segunda pantalla.');
      const el = document.getElementById('pcTestOut');
      if (el) el.innerHTML = `<div style="font-size:1.1rem; font-weight:800; margin-bottom:10px;">${verdict}</div>
        <div style="display:flex; justify-content:space-between; gap:10px; padding:6px 0; border-bottom:1px solid rgba(255,255,255,0.07);"><span>Escanear un producto</span><span>${gs[0]} ${gs[1]} · ${Math.round(out.scan)} ms</span></div>
        <div style="display:flex; justify-content:space-between; gap:10px; padding:6px 0; border-bottom:1px solid rgba(255,255,255,0.07);"><span>Animación (cada cuadro)</span><span>${gf[0]} ${gf[1]} · ${out.frame.toFixed(1)} ms</span></div>
        <div style="display:flex; justify-content:space-between; gap:10px; padding:6px 0; border-bottom:1px solid rgba(255,255,255,0.07);"><span>Memoria RAM</span><span>${ramTxt}</span></div>
        <div style="display:flex; justify-content:space-between; gap:10px; padding:6px 0; border-bottom:1px solid rgba(255,255,255,0.07);"><span>Procesador</span><span>${out.cores ? out.cores + ' núcleos' : '—'}</span></div>
        <div class="pm-sub" style="margin-top:8px;">Para que la prueba sea real, hacela con la segunda pantalla abierta. Si una animación se traba, la caja la pasa sola a modo liviano: el cobro nunca se frena.</div>`;
      try { recordAuditEvent('PRUEBA_PC', `Escanear ${Math.round(out.scan)} ms · cuadro ${out.frame.toFixed(1)} ms · RAM ${out.ram || '?'} GB · ${out.cores || '?'} núcleos`, 0); } catch (e) {}
      return out;
    }

    /* ---------- Botones nuevos en Admin ---------- */
    // (el menú de Admin ya está armado cuando carga este archivo: se agregan los botones al menú)
    function addAdmTilesV28() {
      const grid = document.querySelector('#admMenu .adm-grid');
      if (!grid || grid.querySelector('[data-v28]')) return;
      [['📝', 'Ventas en papel', 'openPaperSales()'], ['🖥️', 'Probar esta PC', 'runPcTest()']].forEach(([ico, label, fn]) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'adm-tile'; b.dataset.v28 = '1'; b.setAttribute('onclick', fn);
        b.innerHTML = `<span class="adm-ico">${ico}</span><span>${label}</span>`;
        grid.appendChild(b);
      });
    }
    try { addAdmTilesV28(); } catch (e) {}
    if (typeof admShowMenu === 'function') {
      const _baseAdmShowMenu28 = admShowMenu;
      admShowMenu = function () { const r = _baseAdmShowMenu28.apply(this, arguments); try { addAdmTilesV28(); } catch (e) {} return r; };
    }
    if (typeof admOpen === 'function') {
      const _baseAdmOpen28 = admOpen;
      admOpen = function (tabId) {
        const r = _baseAdmOpen28.apply(this, arguments);
        try { if (tabId === 'tabProducts') renderPriceListWarn(); } catch (e) {}
        try { renderBackupFolderBox(); } catch (e) {}
        return r;
      };
    }
    if (!PASO_IS_CLIENT_SCREEN) setTimeout(() => { try { renderPriceListWarn(); renderBackupFolderBox(); } catch (e) {} }, 1500);

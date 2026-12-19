    /* =========================================================
       PRODUCTOS Y STOCK, PENSADO PARA EL CELULAR (v20)
       - Arriba: buscar o escanear, ＋ Nuevo, 💲 Precios, 📥 Cargar mercadería.
       - Filtros: Todos / Reponer / Por vencer y Proveedor › Carpeta.
       - Tarjetas con ＋ Stock y ✏️ Editar (el formulario se abre en una ventana).
       - 💲 Cambiar precios: venta, costo o los dos, con revisión y excepciones.
       - Abajo, plegado: Más herramientas.
       La tabla y la barra vieja quedan ocultas (sus funciones se siguen usando).
       ========================================================= */
    const PM_PAGE = 60;
    let pmShown = PM_PAGE;

    /* ---------- Escáner con la cámara (genérico) ---------- */
    let pmCamStream = null, pmCamTimer = null;
    function pmStopCamera() {
      if (pmCamTimer) { clearInterval(pmCamTimer); pmCamTimer = null; }
      if (pmCamStream) { try { pmCamStream.getTracks().forEach(t => t.stop()); } catch (e) {} pmCamStream = null; }
      document.getElementById('pmCamOverlay')?.remove();
    }
    async function pmScanCamera(onCode) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { showToast('Este navegador no permite abrir la cámara', true); return; }
      pmStopCamera();
      const ov = document.createElement('div');
      ov.id = 'pmCamOverlay';
      ov.style.cssText = 'position:fixed; inset:0; z-index:4000; background:rgba(0,0,0,0.92); display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; padding:16px;';
      ov.innerHTML = '<video id="pmCamVideo" autoplay muted playsinline style="width:100%; max-width:520px; border-radius:12px; background:#000;"></video><div id="pmCamStatus" style="color:#d4d4d8; font-size:0.9rem;">Abriendo cámara…</div><button class="btn btn-red" type="button" onclick="pmStopCamera()">✕ Cerrar</button>';
      document.body.appendChild(ov);
      const video = document.getElementById('pmCamVideo'), status = document.getElementById('pmCamStatus');
      try {
        pmCamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        video.srcObject = pmCamStream; await video.play();
        if (!('BarcodeDetector' in window)) { status.textContent = 'Este celular no lee códigos con la cámara: escribí el código.'; return; }
        const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e'] });
        status.textContent = 'Apuntá al código de barras…';
        pmCamTimer = setInterval(async () => {
          if (!pmCamStream || video.readyState < 2) return;
          try {
            const b = await det.detect(video);
            const raw = b && b[0] ? String(b[0].rawValue || '').trim() : '';
            if (raw) { playBeep(true); pmStopCamera(); onCode(raw); }
          } catch (e) {}
        }, 300);
      } catch (e) { status.textContent = 'No se pudo abrir la cámara. Revisá los permisos.'; }
    }
    function pmFindByCode(code) {
      const c = String(code || '').trim().toLowerCase();
      return c ? products.find(p => String(p.code).toLowerCase() === c) || null : null;
    }

    /* ---------- Buscar ---------- */
    function pmOnSearch() {
      const v = document.getElementById('pmSearch')?.value || '';
      const old = document.getElementById('adminProductSearch');
      if (old) old.value = v;
      pmShown = PM_PAGE;
      renderAdminProducts();
    }
    function pmSearchEnter() {
      const v = String(document.getElementById('pmSearch')?.value || '').trim();
      const p = pmFindByCode(v);
      if (p) pmOpenEdit(p.code);
    }
    function pmScanToSearch() {
      pmScanCamera(code => {
        const p = pmFindByCode(code);
        if (p) { pmOpenEdit(p.code); return; }
        if (confirm('El código ' + code + ' no está cargado. ¿Cargar un producto nuevo con ese código?')) pmOpenNew(code);
      });
    }

    /* ---------- Filtros ---------- */
    function pmSupplierNames() { return [...folders].map(f => f.name).sort((a, b) => a.localeCompare(b)); }
    function pmSubfoldersOf(sup) {
      const f = folders.find(x => x.name === sup);
      const set = new Set((f && f.subfolders) || []);
      products.forEach(p => { if (p.supplier === sup && p.category) set.add(p.category); });
      return [...set].sort((a, b) => a.localeCompare(b));
    }
    function pmSetSupplier(sup) { if (!sup) setFolderFilter('ALL'); else setFolderFilter('SUPPLIER', sup); }
    function pmSetCategory(cat) {
      const sup = activeFilter.supplier;
      if (!sup) return;
      if (!cat) setFolderFilter('SUPPLIER', sup); else setFolderFilter('SUPPLIER_CAT', sup, cat);
    }
    function renderPmFilters() {
      const box = document.getElementById('pmFilters');
      if (!box) return;
      const low = products.filter(p => Number(p.minStock || 0) > 0 && Number(p.stock) <= Number(p.minStock)).length;
      const exp = products.filter(p => { try { return isProductExpiringSoon(p); } catch (e) { return false; } }).length;
      const t = activeFilter.type;
      const chip = (label, on, fn, color) => `<button type="button" class="pm-chip${on ? ' on' : ''}" style="${color && !on ? 'color:' + color + ';' : ''}" onclick="${fn}">${label}</button>`;
      const sup = (t === 'SUPPLIER' || t === 'SUPPLIER_CAT') ? activeFilter.supplier : '';
      const cat = t === 'SUPPLIER_CAT' ? activeFilter.category : '';
      let html = `<div class="pm-chips">
          ${chip('Todos', t === 'ALL', "setFolderFilter('ALL')")}
          ${chip('⚠️ Reponer (' + low + ')', t === 'LOW_STOCK', "setFolderFilter('LOW_STOCK')", low ? '#fca5a5' : '')}
          ${chip('📅 Por vencer (' + exp + ')', t === 'EXPIRING', "setFolderFilter('EXPIRING')", exp ? '#38bdf8' : '')}
        </div>
        <div class="pm-selects">
          <label>Proveedor <select class="input-ctrl" onchange="pmSetSupplier(this.value)"><option value="">Todos</option>${pmSupplierNames().map(n => `<option value="${escapeHtml(n)}"${n === sup ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select></label>
          ${sup ? `<label>Carpeta <select class="input-ctrl" onchange="pmSetCategory(this.value)"><option value="">Toda la carpeta</option>${pmSubfoldersOf(sup).map(n => `<option value="${escapeHtml(n)}"${n === cat ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select></label>` : ''}
        </div>`;
      // Acciones de carpetas (crear, renombrar, quitar) y aumento rápido
      let acts = '';
      if (!sup) acts = `<button class="btn pm-small" type="button" onclick="promptNewSupplier()">➕ Proveedor</button>`;
      else if (!cat) acts = `<button class="btn btn-amber pm-small" type="button" onclick="pmOpenPrices('${escAttr(sup)}','')">💲 Aumentar ${escapeHtml(sup)}</button>
          <button class="btn pm-small" type="button" onclick="promptNewSubfolder('${escAttr(sup)}')">➕ Carpeta</button>
          <button class="btn pm-small" type="button" onclick="renameSupplier('${escAttr(sup)}')">✎</button>
          <button class="btn btn-red pm-small" type="button" onclick="deleteSupplier('${escAttr(sup)}')">🗑</button>`;
      else acts = `<button class="btn pm-small" type="button" onclick="renameSubfolder('${escAttr(sup)}','${escAttr(cat)}')">✎</button>
          <button class="btn btn-red pm-small" type="button" onclick="deleteSubfolder('${escAttr(sup)}','${escAttr(cat)}')">🗑</button>`;
      html += `<div class="pm-acts">${acts}</div>`;
      box.innerHTML = html;
    }

    /* ---------- Tarjetas ---------- */
    function renderPmCards() {
      const box = document.getElementById('pmCards');
      if (!box) return;
      const list = getFilteredProducts().slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
      if (!list.length) { box.innerHTML = '<div style="color:#71717a; padding:14px 4px;">No hay productos acá. Tocá ＋ Nuevo para cargar uno.</div>'; return; }
      const cards = list.slice(0, pmShown).map(p => {
        const low = Number(p.minStock || 0) > 0 && Number(p.stock) <= Number(p.minStock);
        return `<div class="pm-card">
          <div class="pm-card-main" onclick="pmOpenEdit('${escAttr(p.code)}')">
            <div class="pm-name">${escapeHtml(p.name)}</div>
            <div class="pm-sub">${escapeHtml(p.supplier || '')}${p.category ? ' › ' + escapeHtml(p.category) : ''} · ${escapeHtml(p.code)}</div>
            <div class="pm-line"><b>${formatMoney(p.price)}</b> · <span style="color:${low ? '#fca5a5' : '#d4d4d8'};">Stock ${Number(p.stock || 0)}${low ? ' ⚠️' : ''}</span>${Number(p.purchaseCost) > 0 ? ` <span class="pm-sub">· costo ${formatMoney(p.purchaseCost)}</span>` : ''}</div>
          </div>
          <div class="pm-card-btns">
            <button class="btn btn-green" type="button" onclick="pmOpenAddStock('${escAttr(p.code)}')">＋ Stock</button>
            <button class="btn" type="button" onclick="pmOpenEdit('${escAttr(p.code)}')">✏️ Editar</button>
          </div>
        </div>`;
      }).join('');
      const more = list.length > pmShown ? `<button class="btn" type="button" style="width:100%; margin-top:6px;" onclick="pmShown+=${PM_PAGE}; renderPmCards()">Mostrar más (${list.length - pmShown} más)</button>` : '';
      box.innerHTML = `<div class="pm-count">${list.length} ${list.length === 1 ? 'producto' : 'productos'}</div>` + cards + more;
    }
    // La lista vieja se sigue armando (oculta); además se arman los filtros y las tarjetas.
    if (typeof renderAdminProducts === 'function') {
      const renderAdminProductsBase = renderAdminProducts;
      renderAdminProducts = function () {
        try { renderAdminProductsBase.apply(this, arguments); } catch (e) { console.error(e); }
        try { renderPmFilters(); renderPmCards(); } catch (e) { console.error(e); }
      };
    }

    /* ---------- Ventana de editar / nuevo ---------- */
    function pmEditModalEl() {
      const m = document.getElementById('prodEditModal');
      if (m && m.parentElement !== document.body) document.body.appendChild(m);
      return m;
    }
    function pmOpenNew(code) {
      const m = pmEditModalEl();
      if (!m) return;
      ['prodCode', 'prodName', 'prodPrice', 'prodPurchaseCost', 'prodStock', 'prodExpiryDate'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
      const mn = document.getElementById('prodMinStock'); if (mn) mn.value = 5;
      try { syncProductFormDropdowns(); } catch (e) {}
      if (code) document.getElementById('prodCode').value = code;
      document.getElementById('prodEditTitle').textContent = '＋ Nuevo producto';
      document.getElementById('prodDeleteBtn').style.display = 'none';
      m.classList.add('open');
      setTimeout(() => document.getElementById(code ? 'prodName' : 'prodCode')?.focus(), 80);
    }
    function pmOpenEdit(code) {
      const m = pmEditModalEl();
      if (!m) return;
      editProduct(code);
      document.getElementById('prodEditTitle').textContent = '✏️ Editar producto';
      const del = document.getElementById('prodDeleteBtn');
      del.style.display = 'inline-flex';
      del.dataset.code = code;
      m.classList.add('open');
    }
    function pmCloseEdit() {
      try { stopAdminProdCamera(); } catch (e) {}
      document.getElementById('prodEditModal')?.classList.remove('open');
    }
    function pmDeleteFromEdit() {
      const code = document.getElementById('prodDeleteBtn')?.dataset.code;
      const p = code && pmFindByCode(code);
      if (!p) return;
      if (!confirm('¿Borrar "' + p.name + '"? Se puede deshacer con ↩ Deshacer (en Más herramientas).')) return;
      deleteProduct(p.code);
      pmCloseEdit();
    }
    // Al guardar bien, se cierra la ventana y se vuelve al mismo lugar de la lista.
    if (typeof saveProduct === 'function') {
      const saveProductBase = saveProduct;
      saveProduct = function (openLabel) {
        const before = document.getElementById('prodName')?.value || '';
        saveProductBase.apply(this, arguments);
        const after = document.getElementById('prodName')?.value || '';
        if (before && !after) pmCloseEdit();
        try { updateCashierBadges(); } catch (e) {}
      };
    }

    /* ---------- ＋ Stock ---------- */
    function pmOpenAddStock(code) {
      const p = pmFindByCode(code);
      if (!p) return;
      openPasoModal('pmStockModal', '＋ Stock', `
        <div style="font-weight:700; font-size:1.05rem;">${escapeHtml(p.name)}</div>
        <div style="color:#a1a1aa; font-size:0.85rem; margin-bottom:10px;">Hay ${Number(p.stock || 0)}</div>
        <label style="font-size:0.85rem;">¿Cuántas llegaron?</label>
        <input class="input-ctrl" id="pmStockQty" type="number" inputmode="numeric" min="1" style="font-size:1.3rem; text-align:center;" oninput="pmStockPreview('${escAttr(p.code)}')" onkeydown="if(event.key==='Enter') pmConfirmAddStock('${escAttr(p.code)}')"/>
        <div id="pmStockAfter" style="margin-top:6px; color:#34d399; font-weight:700; min-height:1.2em;"></div>
        <div style="display:flex; gap:8px; margin-top:10px;">
          <button class="btn btn-green" type="button" style="flex:1;" onclick="pmConfirmAddStock('${escAttr(p.code)}')">Sumar</button>
          <button class="btn" type="button" onclick="closePasoModal('pmStockModal')">Cancelar</button>
        </div>`, 380);
      setTimeout(() => document.getElementById('pmStockQty')?.focus(), 80);
    }
    function pmStockPreview(code) {
      const p = pmFindByCode(code); const q = Math.floor(Number(document.getElementById('pmStockQty')?.value || 0));
      const el = document.getElementById('pmStockAfter');
      if (el && p) el.textContent = q > 0 ? 'Queda en ' + (Number(p.stock || 0) + q) : '';
    }
    function pmConfirmAddStock(code) {
      const q = Math.floor(Number(document.getElementById('pmStockQty')?.value || 0));
      if (!(q > 0)) { showToast('Escribí cuántas unidades llegaron', true); return; }
      adjustStock(code, q);
      closePasoModal('pmStockModal');
      const p = pmFindByCode(code);
      showToast('✓ +' + q + ' ' + (p ? p.name + ' · ahora hay ' + p.stock : ''));
    }

    /* ---------- 📥 Cargar mercadería (en serie) ---------- */
    let pmLoadLog = [], pmLoadCurrent = null;
    function pmOpenLoad() {
      pmLoadLog = []; pmLoadCurrent = null;
      openPasoModal('pmLoadModal', '📥 Cargar mercadería', `
        <p style="font-size:0.84rem; color:#a1a1aa; margin-bottom:8px;">Escaneá o escribí el código (o parte del nombre), Enter, la cantidad, Enter… y así con el siguiente.</p>
        <div style="display:flex; gap:6px;">
          <input class="input-ctrl" id="pmLoadCode" placeholder="Código o nombre" onkeydown="if(event.key==='Enter') pmLoadFind()" style="flex:1;"/>
          <button class="btn btn-amber" type="button" onclick="pmScanCamera(c => { document.getElementById('pmLoadCode').value = c; pmLoadFind(); })">📷</button>
        </div>
        <div id="pmLoadPick" style="margin-top:8px;"></div>
        <div id="pmLoadLog" style="margin-top:12px;"></div>`, 480);
      setTimeout(() => document.getElementById('pmLoadCode')?.focus(), 80);
    }
    function pmLoadFind() {
      const q = String(document.getElementById('pmLoadCode')?.value || '').trim();
      const pick = document.getElementById('pmLoadPick');
      if (!q || !pick) return;
      let p = pmFindByCode(q);
      if (!p) {
        const s = stripAccents(q.toLowerCase());
        const found = products.filter(x => stripAccents(String(x.name).toLowerCase()).includes(s)).slice(0, 8);
        if (found.length === 1) p = found[0];
        else if (found.length > 1) { pick.innerHTML = found.map(x => `<button class="btn" type="button" style="display:block; width:100%; text-align:left; margin-bottom:4px;" onclick="pmLoadSelect('${escAttr(x.code)}')">${escapeHtml(x.name)} <span style="color:#a1a1aa;">· hay ${Number(x.stock || 0)}</span></button>`).join(''); return; }
      }
      if (!p) { pick.innerHTML = `<div style="color:#fca5a5;">No está cargado.</div><button class="btn btn-amber" type="button" style="margin-top:6px;" onclick="pmOpenNew('${escAttr(/^\d+$/.test(q) ? q : '')}')">＋ Cargarlo como producto nuevo</button>`; return; }
      pmLoadSelect(p.code);
    }
    function pmLoadSelect(code) {
      const p = pmFindByCode(code); const pick = document.getElementById('pmLoadPick');
      if (!p || !pick) return;
      pmLoadCurrent = p.code;
      pick.innerHTML = `<div style="background:#050505; border:1px solid #27272a; border-radius:10px; padding:10px;">
          <b>${escapeHtml(p.name)}</b> <span style="color:#a1a1aa;">· hay ${Number(p.stock || 0)}</span>
          <div style="display:flex; gap:6px; margin-top:6px;"><input class="input-ctrl" id="pmLoadQty" type="number" inputmode="numeric" min="1" placeholder="¿Cuántas llegaron?" onkeydown="if(event.key==='Enter') pmLoadAdd()" style="flex:1; font-size:1.1rem; text-align:center;"/>
          <button class="btn btn-green" type="button" onclick="pmLoadAdd()">Sumar</button></div></div>`;
      setTimeout(() => document.getElementById('pmLoadQty')?.focus(), 50);
    }
    function pmLoadAdd() {
      const q = Math.floor(Number(document.getElementById('pmLoadQty')?.value || 0));
      if (!pmLoadCurrent || !(q > 0)) { showToast('Escribí cuántas llegaron', true); return; }
      adjustStock(pmLoadCurrent, q);
      const p = pmFindByCode(pmLoadCurrent);
      pmLoadLog.unshift({ name: p ? p.name : pmLoadCurrent, q, now: p ? p.stock : '' });
      pmLoadCurrent = null;
      document.getElementById('pmLoadPick').innerHTML = '';
      document.getElementById('pmLoadCode').value = '';
      document.getElementById('pmLoadLog').innerHTML = '<div style="font-size:0.8rem; color:#a1a1aa; margin-bottom:4px;">Cargado ahora (' + pmLoadLog.length + '):</div>' + pmLoadLog.map(x => `<div style="font-size:0.86rem; padding:3px 0; border-bottom:1px solid #27272a;">✓ ${escapeHtml(x.name)} <b>+${x.q}</b> <span style="color:#a1a1aa;">(queda ${x.now})</span></div>`).join('');
      playBeep(true);
      setTimeout(() => document.getElementById('pmLoadCode')?.focus(), 50);
    }

    /* ---------- 💲 Cambiar precios ---------- */
    let pmPrice = { sup: '', cat: '', what: 'venta', pct: '', round: 10, off: new Set(), extra: new Set() };
    function pmOpenPrices(sup, cat) {
      const t = activeFilter.type;
      pmPrice = {
        sup: sup !== undefined ? sup : ((t === 'SUPPLIER' || t === 'SUPPLIER_CAT') ? activeFilter.supplier : ''),
        cat: cat !== undefined ? cat : (t === 'SUPPLIER_CAT' ? activeFilter.category : ''),
        what: 'venta', pct: '', round: 10, off: new Set(), extra: new Set()
      };
      openPasoModal('pmPriceModal', '💲 Cambiar precios', '<div id="pmPriceBody"></div>', 560);
      pmRenderPrices();
    }
    function pmPriceTargets() {
      return products.filter(p => {
        if (pmPrice.extra.has(p.code)) return true;
        if (!pmPrice.sup) return pmPrice.extra.size === 0;
        if (p.supplier !== pmPrice.sup) return false;
        return !pmPrice.cat || p.category === pmPrice.cat;
      }).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    }
    function pmNewValues(p) {
      const pct = Number(pmPrice.pct);
      const f = 1 + (pct || 0) / 100;
      const price = Number(p.price || 0), cost = Number(p.purchaseCost || 0);
      const newPrice = pmPrice.what === 'costo' || !pct ? price : roundPrice(price * f, pmPrice.round);
      const newCost = pmPrice.what === 'venta' || !pct ? cost : Math.round(cost * f * 100) / 100;
      return { price, cost, newPrice, newCost };
    }
    function pmMargin(price, cost) { return price > 0 && cost > 0 ? Math.round(((price - cost) / cost) * 100) : null; }   // v32: recargo sobre el costo
    function pmRenderPrices() {
      const body = document.getElementById('pmPriceBody');
      if (!body) return;
      const list = pmPriceTargets();
      const on = list.filter(p => !pmPrice.off.has(p.code));
      const seg = (val, label) => `<button type="button" class="pm-chip${pmPrice.what === val ? ' on' : ''}" onclick="pmPrice.what='${val}'; pmRenderPrices()">${label}</button>`;
      const rnd = (val, label) => `<button type="button" class="pm-chip${pmPrice.round === val ? ' on' : ''}" onclick="pmPrice.round=${val}; pmRenderPrices()">${label}</button>`;
      const scope = pmPrice.sup ? escapeHtml(pmPrice.sup) + (pmPrice.cat ? ' › ' + escapeHtml(pmPrice.cat) : ' (todas las carpetas)') : (pmPrice.extra.size ? (pmPrice.marked ? 'Productos marcados' : 'Productos sueltos') : 'TODOS los productos');
      const rows = list.map(p => {
        const v = pmNewValues(p); const off = pmPrice.off.has(p.code);
        let detail = '';
        if (pmPrice.what !== 'costo') detail += `venta ${formatMoney(v.price)} → <b>${formatMoney(v.newPrice)}</b>`;
        if (pmPrice.what !== 'venta') detail += `${detail ? '<br>' : ''}costo ${formatMoney(v.cost)} → <b>${formatMoney(v.newCost)}</b>`;
        if (pmPrice.what === 'costo') { const a = pmMargin(v.price, v.cost), b = pmMargin(v.price, v.newCost); if (a !== null && b !== null) detail += ` <span style="color:${b < a ? '#fca5a5' : '#a1a1aa'};">· recargo ${a}% → ${b}%</span>`; }
        return `<label class="pm-prow${off ? ' off' : ''}"><input type="checkbox" ${off ? '' : 'checked'} onchange="pmTogglePrice('${escAttr(p.code)}', this.checked)"/><div><div>${escapeHtml(p.name)}${off ? ' <span style="color:#a1a1aa;">(no cambia)</span>' : ''}</div><div class="pm-sub">${detail}</div></div></label>`;
      }).join('');
      body.innerHTML = `
        <div class="pm-sub" style="margin-bottom:4px;">Qué productos</div>
        <div class="pm-selects">
          <label>Proveedor <select class="input-ctrl" onchange="pmPrice.sup=this.value; pmPrice.cat=''; pmPrice.off.clear(); pmRenderPrices()"><option value="">${pmPrice.extra.size ? 'Ninguno (solo sueltos)' : 'Todos'}</option>${pmSupplierNames().map(n => `<option value="${escapeHtml(n)}"${n === pmPrice.sup ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select></label>
          ${pmPrice.sup ? `<label>Carpeta <select class="input-ctrl" onchange="pmPrice.cat=this.value; pmPrice.off.clear(); pmRenderPrices()"><option value="">Toda la carpeta</option>${pmSubfoldersOf(pmPrice.sup).map(n => `<option value="${escapeHtml(n)}"${n === pmPrice.cat ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select></label>` : ''}
        </div>
        <input class="input-ctrl" id="pmPriceAdd" placeholder="＋ Agregar un producto suelto (buscar)" oninput="pmPriceSearch()" style="margin-top:6px; padding:6px 8px;"/>
        <div id="pmPriceAddRes"></div>
        <div class="pm-sub" style="margin:10px 0 4px;">Qué cambiar</div>
        <div class="pm-chips">${seg('venta', 'Precio de venta')}${seg('costo', 'Costo de compra')}${seg('los2', 'Los dos')}</div>
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:8px;">
          <label style="font-size:0.9rem;">Cambio <input class="input-ctrl" id="pmPricePct" type="text" inputmode="decimal" autocomplete="off" value="${escapeHtml(String(pmPrice.pct))}" placeholder="8" style="width:80px; text-align:center; font-weight:700;" oninput="this.value=this.value.replace(/[^0-9.,-]/g,''); pmPrice.pct=this.value.replace(',','.'); pmRenderPricesKeepFocus()"/> %</label>
          ${pmPrice.what !== 'costo' ? `<span class="pm-sub">Redondeo</span>${rnd(10, '$10')}${rnd(50, '$50')}${rnd(100, '$100')}${rnd(0, 'Exacto')}` : ''}
        </div>
        <div class="pm-sub" style="margin:10px 0 4px;">${scope} · revisá y sacale el tilde a los que no cambian</div>
        <div style="max-height:46vh; overflow-y:auto; border:1px solid #27272a; border-radius:10px; padding:4px 8px;">${rows || '<div style="color:#71717a; padding:8px;">No hay productos.</div>'}</div>
        <button class="btn btn-amber" type="button" style="width:100%; margin-top:10px; font-size:1rem;" ${on.length && Number(pmPrice.pct) ? '' : 'disabled'} onclick="pmApplyPrices()">Aplicar a ${on.length} ${on.length === 1 ? 'producto' : 'productos'}</button>`;
    }
    function pmRenderPricesKeepFocus() {
      // v24: la casilla es de texto (las de número no dicen dónde está el cursor y lo mandaban al principio).
      const prev = document.getElementById('pmPricePct');
      const pos = prev ? (prev.selectionStart != null ? prev.selectionStart : String(prev.value).length) : null;
      pmRenderPrices();
      const el = document.getElementById('pmPricePct');
      if (el) { el.focus(); const p2 = pos == null ? el.value.length : Math.min(pos, el.value.length); try { el.setSelectionRange(p2, p2); } catch (e) {} }
    }
    function pmTogglePrice(code, checked) { if (checked) pmPrice.off.delete(code); else pmPrice.off.add(code); pmRenderPrices(); }
    function pmPriceSearch() {
      const q = stripAccents(String(document.getElementById('pmPriceAdd')?.value || '').toLowerCase().trim());
      const box = document.getElementById('pmPriceAddRes');
      if (!box) return;
      if (q.length < 2) { box.innerHTML = ''; return; }
      box.innerHTML = products.filter(p => stripAccents(String(p.name).toLowerCase()).includes(q) || String(p.code).includes(q)).slice(0, 6)
        .map(p => `<button class="btn" type="button" style="display:block; width:100%; text-align:left; margin-top:4px; font-size:0.82rem;" onclick="pmPrice.extra.add('${escAttr(p.code)}'); pmPrice.off.delete('${escAttr(p.code)}'); pmRenderPrices()">＋ ${escapeHtml(p.name)}</button>`).join('');
    }
    function pmApplyPrices() {
      const pct = Number(pmPrice.pct);
      const list = pmPriceTargets().filter(p => !pmPrice.off.has(p.code));
      if (!pct || !list.length) return;
      const what = pmPrice.what === 'venta' ? 'precio de venta' : (pmPrice.what === 'costo' ? 'costo de compra' : 'precio de venta y costo');
      if (!confirm(`¿Cambiar ${what} ${pct > 0 ? '+' : ''}${pct}% en ${list.length} productos?`)) return;
      // Deshacer: vuelve solo precio y costo de estos productos (no toca el stock).
      const before = {};
      list.forEach(p => { before[p.code] = { price: p.price, purchaseCost: p.purchaseCost, costHistory: Array.isArray(p.costHistory) ? p.costHistory.slice() : p.costHistory }; });
      catalogUndoStack.push({ label: `${what} ${pct > 0 ? '+' : ''}${pct}% en ${list.length} productos`, priceOnly: before });
      if (catalogUndoStack.length > MAX_UNDO_STEPS) catalogUndoStack.shift();
      updateUndoButtonUI();
      const nowIso = new Date().toISOString();
      list.forEach(p => {
        const v = pmNewValues(p);
        p.price = v.newPrice;
        if (v.newCost !== v.cost) {
          p.costHistory = Array.isArray(p.costHistory) ? p.costHistory.slice() : [];
          p.costHistory.push({ cost: v.newCost, date: nowIso, source: 'cambio de precios ' + pct + '%', previousCost: v.cost });
          p.purchaseCost = v.newCost;
        }
        p.updatedAt = Date.now();
      });
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      closePasoModal('pmPriceModal');
      renderFoldersAndProducts();
      try { updateCashierBadges(); } catch (e) {}
      showToast(`✓ ${what} ${pct > 0 ? '+' : ''}${pct}% en ${list.length} productos (se puede deshacer)`);
    }

    /* ---------- Deshacer visible en Más herramientas ---------- */
    if (typeof updateUndoButtonUI === 'function') {
      const updateUndoBase = updateUndoButtonUI;
      updateUndoButtonUI = function () {
        updateUndoBase.apply(this, arguments);
        const b = document.getElementById('pmUndoBtn');
        if (b) { const n = catalogUndoStack.length; b.disabled = n === 0; b.textContent = '↩ Deshacer' + (n ? ': ' + catalogUndoStack[n - 1].label : ''); }
      };
    }
    setTimeout(() => { try { pmEditModalEl(); updateUndoButtonUI(); } catch (e) {} }, 300);

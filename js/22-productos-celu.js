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
      else if (!cat) acts = `<button class="btn pm-small" type="button" onclick="promptNewSubfolder('${escAttr(sup)}')">➕ Carpeta</button>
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
      try { prodEditOpen = null; } catch (e) {}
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
      try { prodEditOpen = null; } catch (e) {}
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

    /* v33: se sacaron "📥 Cargar mercadería" (en serie) y "💲 Cambiar precios" por porcentaje.
       La mercadería entra por 📥 Agregar mercadería (la listita, 39) o por la recepción del pedido, y los
       precios se mueven por la lista del proveedor o por el recargo de la carpeta o de la marca. */
    function pmMargin(price, cost) { return price > 0 && cost > 0 ? Math.round(((price - cost) / cost) * 100) : null; }   // recargo sobre el costo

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

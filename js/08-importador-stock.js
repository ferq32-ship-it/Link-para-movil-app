    /* =========================================================
       CARGAR PRODUCTOS: ESCANEANDO UNO POR UNO O PEGANDO UNA PLANILLA
       (reemplaza al viejo "Ingreso Rápido Texto")
       ========================================================= */
    let loaderTab = 'scan';
    let loaderSessionCount = 0;
    let loaderParsed = null;

    function loaderNorm(s) {
      return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    }
    // Números como se escriben en Argentina: 1.250 · 1.250,50 · 1250,5 · $ 1250
    function parseArNumber(raw) {
      let s = String(raw == null ? '' : raw).trim().replace(/[$\s]/g, '');
      if (!s) return NaN;
      if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
      else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
      else s = s.replace(',', '.');
      const n = Number(s);
      return Number.isFinite(n) ? n : NaN;
    }
    function findProductByCodeCI(code) {
      const c = String(code || '').trim().toLowerCase();
      return c ? products.find(p => String(p.code).toLowerCase() === c) || null : null;
    }

    function openProductLoader(tab) {
      loaderTab = tab || loaderTab || 'scan';
      const tabsHtml = `<div style="display:flex; gap:8px; margin-bottom:12px;">
          <button class="btn ${loaderTab === 'scan' ? 'btn-white' : ''}" type="button" style="flex:1;" onclick="openProductLoader('scan')">📷 Escanear uno por uno</button>
          <button class="btn ${loaderTab === 'sheet' ? 'btn-white' : ''}" type="button" style="flex:1;" onclick="openProductLoader('sheet')">📋 Pegar planilla</button>
        </div>`;
      const html = tabsHtml + (loaderTab === 'scan' ? loaderScanHtml() : loaderSheetHtml());
      if (document.getElementById('loaderModal')) setPasoModalBody('loaderModal', html);
      else openPasoModal('loaderModal', '📋 Cargar productos', html, 640);
      if (loaderTab === 'scan') setTimeout(() => document.getElementById('ldCode')?.focus(), 60);
      else { loaderParsed = null; }
    }

    /* ---------- Modo carga con el lector ---------- */
    function loaderScanHtml() {
      const sup = Array.from(new Set(folders.map(f => f.name).concat(products.map(p => p.supplier)).filter(Boolean))).sort((a, b) => a.localeCompare(b));
      const cats = Array.from(new Set(products.map(p => p.category).filter(Boolean))).sort((a, b) => a.localeCompare(b));
      const f = (id, label, attrs) => `<label style="font-size:.76rem; color:#a1a1aa; display:block;">${label}<input class="input-ctrl" id="${id}" ${attrs || ''} style="margin-top:3px;"/></label>`;
      return `<p style="font-size:.84rem; color:#a1a1aa; margin-bottom:10px; line-height:1.45;">Escaneá el código. Si el producto ya existe, se cargan sus datos para actualizarlos. Completá y tocá <b>Guardar y siguiente</b>: el lector queda listo para el próximo.</p>
        ${f('ldCode', 'Código de barras', 'placeholder="Escaneá o escribí el código" onkeydown="if(event.key===\'Enter\'){event.preventDefault(); loaderLookup();}"')}
        <div id="ldStatus" style="font-size:.8rem; min-height:18px; margin:6px 0;"></div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <div style="grid-column:1 / -1;">${f('ldName', 'Nombre', 'placeholder="Ej: Coca-Cola 2,25 L"')}</div>
          ${f('ldSupplier', 'Proveedor', 'list="ldSupList" placeholder="Ej: Berrone"')}
          ${f('ldCategory', 'Categoría', 'list="ldCatList" placeholder="Ej: Gaseosas"')}
          ${f('ldPrice', 'Precio de venta $', 'type="number" min="0" step="any" inputmode="decimal"')}
          ${f('ldCost', 'Costo $ (opcional)', 'type="number" min="0" step="any" inputmode="decimal"')}
          ${f('ldStock', 'Stock (unidades)', 'type="number" min="0" step="1" inputmode="numeric"')}
          ${f('ldMin', 'Stock mínimo', 'type="number" min="0" step="1" inputmode="numeric" value="5" onkeydown="if(event.key===\'Enter\'){event.preventDefault(); loaderSave();}"')}
        </div>
        <datalist id="ldSupList">${sup.map(s => `<option value="${escapeHtml(s)}"></option>`).join('')}</datalist>
        <datalist id="ldCatList">${cats.map(s => `<option value="${escapeHtml(s)}"></option>`).join('')}</datalist>
        <button class="btn btn-green btn-lg" type="button" style="width:100%; margin-top:12px;" onclick="loaderSave()">✓ Guardar y siguiente</button>
        <div id="ldCounter" style="font-size:.78rem; color:#a1a1aa; margin-top:8px; text-align:center;">${loaderSessionCount ? 'Cargados en esta sesión: ' + loaderSessionCount : ''}</div>`;
    }
    function loaderSetFields(p) {
      const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v == null ? '' : v; };
      set('ldName', p ? p.name : '');
      set('ldSupplier', p ? p.supplier : '');
      set('ldCategory', p ? p.category : '');
      set('ldPrice', p ? p.price : '');
      set('ldCost', p && p.purchaseCost ? p.purchaseCost : '');
      set('ldStock', p ? p.stock : '');
      set('ldMin', p ? (p.minStock != null ? p.minStock : 5) : 5);
    }
    function loaderLookup() {
      const code = String(document.getElementById('ldCode')?.value || '').trim();
      const st = document.getElementById('ldStatus');
      if (!code) return;
      const p = findProductByCodeCI(code);
      loaderSetFields(p);
      if (st) st.innerHTML = p
        ? `<span style="color:#fbbf24;">Ya está cargado: <b>${escapeHtml(p.name)}</b>. Lo que cambies se actualiza.</span>`
        : '<span style="color:#34d399;">Producto nuevo: completá los datos.</span>';
      setTimeout(() => document.getElementById(p ? 'ldPrice' : 'ldName')?.focus(), 30);
    }
    function loaderSave() {
      const val = id => String(document.getElementById(id)?.value || '').trim();
      const code = val('ldCode');
      const name = val('ldName');
      const price = parseArNumber(val('ldPrice'));
      if (!code) { showToast('Escaneá o escribí el código', true); return; }
      if (!name || !(price > 0)) { showToast('Completá el nombre y un precio válido', true); return; }
      const res = upsertLoadedProduct({
        code, name, price,
        supplier: val('ldSupplier'), category: val('ldCategory'),
        cost: parseArNumber(val('ldCost')), stock: parseArNumber(val('ldStock')), min: parseArNumber(val('ldMin'))
      }, { replaceStock: true });
      syncFoldersFromProducts();
      saveData(KEYS.FOLDERS, folders);
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      loaderSessionCount++;
      showToast((res === 'new' ? '✓ Cargado: ' : '✓ Actualizado: ') + name);
      try { renderFoldersAndProducts(); } catch (e) {}
      try { renderLowStockIndicators(); } catch (e) {}
      const keepSup = val('ldSupplier'), keepCat = val('ldCategory');
      document.getElementById('ldCode').value = '';
      loaderSetFields(null);
      document.getElementById('ldSupplier').value = keepSup;   // suele seguir el mismo proveedor
      document.getElementById('ldCategory').value = keepCat;
      const st = document.getElementById('ldStatus'); if (st) st.innerHTML = '';
      const cnt = document.getElementById('ldCounter'); if (cnt) cnt.textContent = 'Cargados en esta sesión: ' + loaderSessionCount;
      setTimeout(() => document.getElementById('ldCode')?.focus(), 30);
    }

    // Crea o actualiza un producto. Devuelve 'new' o 'updated'.
    function upsertLoadedProduct(r, opts) {
      const existing = findProductByCodeCI(r.code);
      const num = (v, d) => (Number.isFinite(v) && v >= 0 ? v : d);
      if (existing) {
        if (r.name) existing.name = r.name;
        if (r.supplier) existing.supplier = r.supplier;
        if (r.category) existing.category = r.category;
        if (Number.isFinite(r.price) && r.price > 0) existing.price = r.price;
        if (Number.isFinite(r.cost) && r.cost >= 0) existing.purchaseCost = r.cost;
        if (Number.isFinite(r.min) && r.min >= 0) existing.minStock = Math.floor(r.min);
        if (opts && opts.replaceStock && Number.isFinite(r.stock) && r.stock >= 0) {
          const delta = Math.floor(r.stock) - Number(existing.stock || 0);
          if (delta !== 0) { existing.stock = Math.floor(r.stock); recordStockMovement(existing.code, delta, 'carga de stock'); }
        }
        existing.review = false;
        existing.updatedAt = Date.now();
        existing.alertedLow = Number(existing.minStock || 0) > 0 && Number(existing.stock || 0) <= Number(existing.minStock || 0);
        return 'updated';
      }
      const stock = Math.floor(num(r.stock, 0));
      const minStock = Math.floor(num(r.min, 5));
      const p = {
        code: String(r.code).trim(), name: r.name,
        supplier: r.supplier || 'Sin Proveedor', category: r.category || 'General',
        price: r.price, stock, minStock,
        alertedLow: minStock > 0 && stock <= minStock,
        labelPrice: r.price, updatedAt: Date.now()
      };
      if (Number.isFinite(r.cost) && r.cost > 0) p.purchaseCost = r.cost;
      products.push(p);
      deletedProductCodes = deletedProductCodes.filter(x => String(x && typeof x === 'object' ? x.code : x) !== String(p.code));
      saveData(KEYS.DELETED_PRODUCTS, deletedProductCodes);
      return 'new';
    }

    /* ---------- Planilla: copiar de Excel / Google Sheets y pegar ---------- */
    const LOADER_COLUMNS = [
      ['code', ['codigo', 'cod', 'codigo de barras', 'barras', 'ean', 'code']],
      ['name', ['nombre', 'producto', 'descripcion', 'articulo', 'detalle']],
      ['supplier', ['proveedor', 'marca proveedor', 'distribuidor']],
      ['category', ['categoria', 'rubro', 'subcategoria', 'tipo']],
      ['price', ['precio', 'precio venta', 'precio de venta', 'pvp', 'venta']],
      ['cost', ['costo', 'precio costo', 'precio de costo', 'compra', 'precio compra']],
      ['stock', ['stock', 'cantidad', 'unidades', 'existencia']],
      ['min', ['minimo', 'stock minimo', 'min', 'minimo stock']]
    ];
    function loaderSheetHtml() {
      return `<p style="font-size:.84rem; color:#a1a1aa; margin-bottom:8px; line-height:1.45;">Armá una planilla con estas columnas: <b>código, nombre, proveedor, categoría, precio, costo, stock, mínimo</b>. Seleccioná las filas (con los títulos), copiá y pegá acá. También podés elegir un archivo .csv.</p>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
          <button class="btn" type="button" onclick="downloadLoaderTemplate()">⬇️ Planilla modelo</button>
          <label class="btn" style="cursor:pointer;">📂 Elegir archivo .csv<input type="file" accept=".csv,.txt,text/csv" style="display:none;" onchange="loaderReadFile(event)"/></label>
        </div>
        <textarea class="input-ctrl" id="ldPaste" rows="7" placeholder="Pegá acá las filas copiadas de Excel o Google Sheets" oninput="loaderParsePaste()" style="font-family:monospace; font-size:.8rem;"></textarea>
        <label style="display:flex; gap:8px; align-items:center; font-size:.82rem; margin:8px 0;"><input type="checkbox" id="ldReplaceStock" checked/> En los productos que ya existen, reemplazar el stock por el de la planilla</label>
        <div id="ldPreview" style="font-size:.82rem;"></div>`;
    }
    function downloadLoaderTemplate() {
      const csv = '﻿codigo;nombre;proveedor;categoria;precio;costo;stock;minimo\n7790895000997;Coca-Cola 2,25 L;Coca-Cola;Gaseosas;3500;2300;24;6\n7792798007387;Quilmes Clásica 1 L;Quilmes;Cervezas;2800;1900;36;12\n';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = `Planilla_productos_Paso_${fileStamp()}.csv`;
      a.click();
    }
    function loaderReadFile(ev) {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const rd = new FileReader();
      rd.onload = e => { const ta = document.getElementById('ldPaste'); if (ta) { ta.value = String(e.target.result || ''); loaderParsePaste(); } };
      rd.readAsText(file);
    }
    function splitDelimited(text) {
      const firstLine = (text.split(/\r?\n/).find(l => l.trim()) || '');
      const delim = firstLine.includes('\t') ? '\t' : ((firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length && firstLine.includes(';') ? ';' : ',');
      const rows = []; let row = [], cur = '', q = false;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (q) {
          if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
          else cur += ch;
        } else if (ch === '"' && cur === '') q = true;
        else if (ch === delim) { row.push(cur); cur = ''; }
        else if (ch === '\n' || ch === '\r') {
          if (ch === '\r' && text[i + 1] === '\n') i++;
          row.push(cur); cur = ''; if (row.some(c => String(c).trim())) rows.push(row); row = [];
        } else cur += ch;
      }
      row.push(cur); if (row.some(c => String(c).trim())) rows.push(row);
      return rows.map(r => r.map(c => String(c).replace(/^﻿/, '').trim()));
    }
    function loaderParsePaste() {
      const box = document.getElementById('ldPreview');
      const raw = String(document.getElementById('ldPaste')?.value || '');
      if (!raw.trim()) { loaderParsed = null; if (box) box.innerHTML = ''; return; }
      const rows = splitDelimited(raw);
      // ¿La primera fila son títulos?
      const head = rows[0].map(loaderNorm);
      const map = {};
      LOADER_COLUMNS.forEach(([key, names]) => {
        const idx = head.findIndex(h => names.includes(h));
        if (idx >= 0) map[key] = idx;
      });
      const hasHeader = map.code !== undefined && (map.name !== undefined || map.price !== undefined);
      if (!hasHeader) LOADER_COLUMNS.forEach(([key], i) => { map[key] = i; });
      const body = hasHeader ? rows.slice(1) : rows;
      const items = [], errors = [];
      const seen = new Set();
      body.forEach((r, i) => {
        const line = i + (hasHeader ? 2 : 1);
        const get = k => (map[k] !== undefined ? String(r[map[k]] || '').trim() : '');
        const code = get('code');
        if (!code) { errors.push(`Fila ${line}: falta el código`); return; }
        if (/e\+?\d+$/i.test(code) && /\d[.,]\d/.test(code)) { errors.push(`Fila ${line}: el código "${code}" quedó en formato científico. En Excel poné la columna de códigos como Texto.`); return; }
        if (seen.has(code.toLowerCase())) { errors.push(`Fila ${line}: el código ${code} está repetido en la planilla`); return; }
        const existing = findProductByCodeCI(code);
        const name = get('name');
        const price = parseArNumber(get('price'));
        if (!existing && (!name || !(price > 0))) { errors.push(`Fila ${line} (${code}): falta el nombre o el precio`); return; }
        if (get('price') && !(price > 0)) { errors.push(`Fila ${line} (${code}): el precio "${get('price')}" no es válido`); return; }
        seen.add(code.toLowerCase());
        items.push({ code, name, supplier: get('supplier'), category: get('category'), price, cost: parseArNumber(get('cost')), stock: parseArNumber(get('stock')), min: parseArNumber(get('min')), isNew: !existing });
      });
      loaderParsed = { items, errors };
      const nNew = items.filter(x => x.isNew).length, nUpd = items.length - nNew;
      if (!box) return;
      box.innerHTML = `<div style="margin-bottom:6px;"><b style="color:#34d399;">${nNew} nuevos</b> · <b style="color:#fbbf24;">${nUpd} a actualizar</b>${errors.length ? ` · <b style="color:#fca5a5;">${errors.length} con problemas (no se cargan)</b>` : ''}${hasHeader ? '' : ' · <span style="color:#a1a1aa;">sin títulos: se tomó el orden de columnas de la planilla modelo</span>'}</div>
        ${errors.length ? `<div style="background:rgba(239,68,68,0.1); border:1px solid rgba(239,68,68,0.35); border-radius:8px; padding:6px 8px; margin-bottom:6px; max-height:110px; overflow:auto;">${errors.slice(0, 30).map(e => '<div>• ' + escapeHtml(e) + '</div>').join('')}</div>` : ''}
        ${items.length ? `<div style="max-height:180px; overflow:auto; border:1px solid #27272a; border-radius:8px;"><table style="width:100%; font-size:.76rem;"><tr style="color:#a1a1aa;"><td>Código</td><td>Nombre</td><td>Precio</td><td>Stock</td></tr>
          ${items.slice(0, 50).map(x => `<tr><td>${escapeHtml(x.code)}${x.isNew ? ' <span style="color:#34d399;">nuevo</span>' : ''}</td><td>${escapeHtml(x.name || '(igual)')}</td><td>${x.price > 0 ? formatMoney(x.price) : '—'}</td><td>${Number.isFinite(x.stock) ? x.stock : '—'}</td></tr>`).join('')}
        </table></div>
        <button class="btn btn-green btn-lg" type="button" style="width:100%; margin-top:10px;" onclick="loaderApplySheet()">✓ Cargar ${items.length} productos</button>` : ''}`;
    }
    function loaderApplySheet() {
      if (!loaderParsed || !loaderParsed.items.length) { showToast('No hay productos para cargar', true); return; }
      const replaceStock = Boolean(document.getElementById('ldReplaceStock')?.checked);
      let nNew = 0, nUpd = 0;
      loaderParsed.items.forEach(r => { (upsertLoadedProduct(r, { replaceStock }) === 'new') ? nNew++ : nUpd++; });
      syncFoldersFromProducts();
      saveData(KEYS.FOLDERS, folders);
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      try { renderFoldersAndProducts(); } catch (e) {}
      try { renderLowStockIndicators(); } catch (e) {}
      showToast(`✓ Planilla cargada: ${nNew} nuevos, ${nUpd} actualizados`);
      const ta = document.getElementById('ldPaste'); if (ta) ta.value = '';
      loaderParsed = null;
      const box = document.getElementById('ldPreview');
      if (box) box.innerHTML = `<div style="color:#34d399; font-weight:700;">✓ Listo: ${nNew} productos nuevos y ${nUpd} actualizados.</div>`;
    }

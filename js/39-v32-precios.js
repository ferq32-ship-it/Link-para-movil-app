    /* =========================================================
       v32 · LISTAS DE PROVEEDORES → CAJA → ETIQUETAS
       1) Recargo sobre el COSTO en toda la caja (costo $1.000 + 35 % = $1.350).
       2) Proveedor › Rubro › Marca. La marca entera se puede pasar a otro proveedor.
       3) Recargo por carpeta (rubro o marca) y recargo propio por producto ("gancho").
       4) Unidades por bulto en cada producto; la reposición sugiere bultos completos.
       5) 📄 Lista del proveedor: se pega la listita que arma Claude (lista de precios o factura),
          se revisa producto por producto y se aplica con el "dale" del dueño. Productos nuevos
          quedan "esperando código" hasta que se escanean y se unen.
       6) Comparar proveedores: cada producto guarda el último costo de cada proveedor.
       7) Aviso de costos viejos en Control del día (60 días, se puede cambiar).
       8) ⬇ Descargar lista completa (.xlsx).
       ========================================================= */

    const V32_STEP = 10;                 // redondeo para arriba del precio de venta
    const V32_STALE_DEFAULT = 60;        // días sin lista ni factura de un proveedor
    const V32_RED = 25, V32_YELLOW = 300 / 7;   // semáforo en recargo, igual que el de antes (20 % y 30 % sobre la venta)

    /* ---------- Ayudas ---------- */
    function v32Arr(x) { return Array.isArray(x) ? x.filter(Boolean) : (x && typeof x === 'object' ? Object.values(x).filter(Boolean) : []); }
    function v32Norm(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
    function v32Num(raw) {
      if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
      // Formato argentino: el punto separa miles y la coma es decimal ("1.234,567" = 1234,567; "775,667" = 775,667).
      let s = String(raw == null ? '' : raw).replace(/[%$\s]/g, '').trim();
      if (!s) return NaN;
      if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
      else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
      if (!/^-?\d*\.?\d+$/.test(s)) return NaN;
      const n = Number(s);
      return Number.isFinite(n) ? n : NaN;
    }
    function v32R4(n) { return Math.round(Number(n) * 10000) / 10000; }
    function v32Has(x) { return x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x)); }
    function v32R1(n) { return Math.round(Number(n) * 10) / 10; }
    function v32Pct(n) { const v = v32R1(n); return (Number.isInteger(v) ? String(v) : String(v).replace('.', ',')) + ' %'; }
    function v32Price(cost, pct) { return roundPrice(Number(cost) * (1 + Number(pct) / 100), V32_STEP); }
    function v32Markup(price, cost) { price = Number(price || 0); cost = Number(cost || 0); return price > 0 && cost > 0 ? (price - cost) / cost * 100 : null; }
    function v32Today() { return new Date().toISOString(); }
    function v32Find(code) { return products.find(p => String(p.code) === String(code)) || null; }
    function v32FindCI(code) { const c = String(code || '').trim().toLowerCase(); return c ? products.find(p => String(p.code).toLowerCase() === c) || null : null; }
    function v32Folder(sup) { return folders.find(f => f && f.name === sup) || null; }
    function v32EnsureFolder(sup, cat) {
      let f = v32Folder(sup);
      if (!f) { f = { name: sup, subfolders: [] }; folders.push(f); }
      f.subfolders = v32Arr(f.subfolders);
      if (cat && !f.subfolders.some(s => String(s).toLowerCase() === String(cat).toLowerCase())) f.subfolders.push(cat);
      return f;
    }

    /* ---------- Marcas (tercer nivel, dentro del rubro) ---------- */
    function v32BrandsOf(sup, cat) {
      const set = new Map();
      const f = v32Folder(sup);
      v32Arr(f && f.brands).forEach(b => { if (b.cat === cat && b.name) set.set(v32Norm(b.name), b.name); });
      products.forEach(p => { if (p.supplier === sup && p.category === cat && p.brand) set.set(v32Norm(p.brand), p.brand); });
      return Array.from(set.values()).sort((a, b) => a.localeCompare(b, 'es'));
    }
    function v32AddBrand(sup, cat, name) {
      const clean = String(name || '').trim();
      if (!clean) return '';
      const f = v32EnsureFolder(sup, cat);
      const list = v32Arr(f.brands);
      const ex = list.find(b => b.cat === cat && v32Norm(b.name) === v32Norm(clean));
      if (ex) return ex.name;
      list.push({ cat, name: clean });
      f.brands = list;
      return clean;
    }
    // Al ordenar carpetas desde los productos, también quedan anotadas sus marcas.
    if (typeof syncFoldersFromProducts === 'function') {
      const _v32SyncFolders = syncFoldersFromProducts;
      syncFoldersFromProducts = function () {
        const r = _v32SyncFolders.apply(this, arguments);
        let changed = false;
        products.forEach(p => {
          if (!p || !p.brand) return;
          const f = v32Folder(p.supplier || 'Sin Proveedor');
          if (!f) return;
          const list = v32Arr(f.brands);
          if (!list.some(b => b.cat === p.category && v32Norm(b.name) === v32Norm(p.brand))) { list.push({ cat: p.category, name: p.brand }); f.brands = list; changed = true; }
        });
        if (changed) saveData(KEYS.FOLDERS, folders);
        return r;
      };
    }
    // Lo que baja de la nube: listas que Firebase puede devolver como objeto.
    if (typeof normalizeFolder === 'function') {
      const _v32NormFolder = normalizeFolder;
      normalizeFolder = function (rec) {
        const f = _v32NormFolder.apply(this, arguments);
        if (f.brands !== undefined) f.brands = v32Arr(f.brands);
        if (f.markups !== undefined) f.markups = v32Arr(f.markups);
        return f;
      };
    }
    if (typeof normalizePulledProduct === 'function') {
      const _v32NormProd = normalizePulledProduct;
      normalizePulledProduct = function (rec, old) {
        const p = _v32NormProd.apply(this, arguments);
        if (p.offers !== undefined) p.offers = v32Arr(p.offers);
        if (p.supplierNames !== undefined) p.supplierNames = v32Arr(p.supplierNames);
        if (p.costHistory !== undefined && !Array.isArray(p.costHistory)) p.costHistory = v32Arr(p.costHistory);
        return p;
      };
    }

    /* ---------- Recargos: producto (gancho) › marca › rubro › el que ya tenía ---------- */
    function v32FolderMarkup(sup, cat, brand) {
      const f = v32Folder(sup);
      const e = v32Arr(f && f.markups).find(m => v32Norm(m.cat) === v32Norm(cat) && v32Norm(m.brand) === v32Norm(brand));
      return e && v32Has(e.pct) ? Number(e.pct) : null;
    }
    function v32SetFolderMarkup(sup, cat, brand, pct) {
      const f = v32EnsureFolder(sup, cat);
      const list = v32Arr(f.markups).filter(m => !(v32Norm(m.cat) === v32Norm(cat) && v32Norm(m.brand) === v32Norm(brand)));
      if (v32Has(pct)) list.push({ cat, brand: String(brand || ''), pct: v32R1(pct) });
      f.markups = list;
    }
    // Recargo que corresponde a una ubicación (sin mirar el producto).
    function v32PlaceMarkup(sup, cat, brand) {
      if (brand) { const b = v32FolderMarkup(sup, cat, brand); if (b !== null) return { pct: b, from: 'marca' }; }
      const c = v32FolderMarkup(sup, cat, '');
      return c !== null ? { pct: c, from: 'carpeta' } : null;
    }
    function v32MarkupOf(p, opts) {
      if (!p) return null;
      if (v32Has(p.markup)) return { pct: Number(p.markup), from: 'producto' };
      const pl = v32PlaceMarkup(p.supplier, p.category, p.brand);
      if (pl) return pl;
      if (v32Has(p.markupAuto)) return { pct: Number(p.markupAuto), from: 'auto' };
      if (opts && opts.noCurrent) return null;
      const m = v32Markup(p.price, p.purchaseCost);
      return m === null ? null : { pct: m, from: 'actual' };
    }
    // v32: cuando se cambia un precio a mano, se guarda como recargo propio (precio gancho) si no da costo × recargo,
    // así la próxima lista no lo pisa. Sin recargo de carpeta, queda como "el que tenía".
    function v32AfterManualPrice(p) {
      const cost = Number(p && p.purchaseCost || 0), price = Number(p && p.price || 0);
      if (!(cost > 0) || !(price > 0)) return false;
      const real = v32Markup(price, cost);
      if (real === null || real < 0) return false;
      const m = v32MarkupOf(p, { noCurrent: true });
      if (!m) { p.markupAuto = v32R4(real); return false; }
      if (Math.abs(price - v32Price(cost, m.pct)) <= V32_STEP) return false;
      p.markup = v32R4(real); delete p.markupAuto;
      return true;
    }
    const V32_FROM = { producto: 'propio', marca: 'de la marca', carpeta: 'de la carpeta', auto: 'el que tenía', actual: 'el que tenía' };

    /* ---------- Deshacer (vuelve precios, costos, recargos y saca los productos creados) ---------- */
    const V32_FIELDS = ['price', 'purchaseCost', 'costHistory', 'markup', 'markupAuto', 'packUnits', 'supplierNames', 'offers', 'costAt', 'costSrc', 'brand', 'supplier', 'category'];
    function v32Snapshot(label, codes, created) {
      const prods = {};
      codes.forEach(c => {
        const p = v32Find(c); if (!p) return;
        const o = {}; V32_FIELDS.forEach(k => { o[k] = p[k] === undefined ? undefined : JSON.parse(JSON.stringify(p[k])); });
        prods[String(c)] = o;
      });
      const fparts = folders.map(f => ({ name: f.name, subfolders: JSON.parse(JSON.stringify(v32Arr(f.subfolders))), brands: f.brands === undefined ? undefined : JSON.parse(JSON.stringify(v32Arr(f.brands))), markups: f.markups === undefined ? undefined : JSON.parse(JSON.stringify(v32Arr(f.markups))) }));
      catalogUndoStack.push({ label, v32: { prods, fparts, created: (created || []).map(String) } });
      if (catalogUndoStack.length > MAX_UNDO_STEPS) catalogUndoStack.shift();
      updateUndoButtonUI();
    }
    if (typeof undoCatalogAction === 'function') {
      const _v32Undo = undoCatalogAction;
      undoCatalogAction = function () {
        const last = catalogUndoStack[catalogUndoStack.length - 1];
        if (!last || !last.v32) return _v32Undo.apply(this, arguments);
        if (!confirm(`Estás por deshacer la última modificación: "${last.label}".\n\nAceptar para volver atrás o Cancelar para dejarlo como está.`)) return;
        catalogUndoStack.pop();
        const s = last.v32;
        // v33: lo que sumó 📥 Agregar mercadería se resta (sin bajar de 0: lo vendido mientras tanto no se devuelve).
        (s.stockAdds || []).forEach(a => {
          const p = v32Find(a.code); if (!p) return;
          const now = Number(p.stock || 0), back = Math.max(0, now - Number(a.qty || 0));
          if (back !== now) { p.stock = back; recordStockMovement(p.code, back - now, 'deshacer agregar mercadería'); }
        });
        // Los productos creados se sacan si no tienen stock ni ventas (si ya se unieron y se vendieron, quedan).
        const gone = [];
        const sold = new Set();
        try { sales.forEach(sa => (sa && sa.items || []).forEach(it => sold.add(String(it.code)))); } catch (e) {}
        s.created.forEach(c => {
          const p = v32Find(c);
          if (p && !(Number(p.stock) > 0) && !sold.has(String(c))) { products = products.filter(x => x !== p); gone.push(c); }
        });
        Object.entries(s.prods).forEach(([code, o]) => {
          const p = v32Find(code); if (!p) return;
          V32_FIELDS.forEach(k => { if (o[k] === undefined) delete p[k]; else p[k] = o[k]; });
          p.updatedAt = Date.now();
        });
        if (s.fparts) {
          const byName = new Map(s.fparts.map(f => [f.name, f]));
          folders = folders.filter(f => byName.has(f.name) || products.some(p => p.supplier === f.name));
          folders.forEach(f => {
            const o = byName.get(f.name); if (!o) return;
            f.subfolders = o.subfolders;
            if (o.brands === undefined) delete f.brands; else f.brands = o.brands;
            if (o.markups === undefined) delete f.markups; else f.markups = o.markups;
          });
        } else if (s.folders) folders = s.folders;
        if (gone.length) {
          gone.forEach(c => { deletedProductCodes.push({ code: String(c), deletedAt: Date.now() }); });
          saveData(KEYS.DELETED_PRODUCTS, deletedProductCodes);
        }
        saveData(KEYS.PRODUCTS, products); saveData(KEYS.FOLDERS, folders);
        pushToCloud();
        renderFoldersAndProducts();
        updateUndoButtonUI();
        try { updateCashierBadges(); } catch (e) {}
        showToast(`↩ Deshecho: ${last.label}`);
      };
    }

    /* ---------- Filtros: Proveedor › Rubro › Marca ---------- */
    if (typeof getFilteredProducts === 'function') {
      const _v32Filtered = getFilteredProducts;
      getFilteredProducts = function () {
        let list = _v32Filtered.apply(this, arguments);
        const b = activeFilter && activeFilter.type === 'SUPPLIER_CAT' ? activeFilter.brand : '';
        if (b === '__none') list = list.filter(p => !p.brand);
        else if (b) list = list.filter(p => v32Norm(p.brand) === v32Norm(b));
        return list;
      };
    }
    if (typeof pmSelFilterKey === 'function') {
      const _v32SelKey = pmSelFilterKey;
      pmSelFilterKey = function () { return _v32SelKey.apply(this, arguments) + '|' + ((activeFilter && activeFilter.brand) || ''); };
    }
    if (typeof pmOpenPrices === 'function') {
      const _v32OpenPrices = pmOpenPrices;
      pmOpenPrices = function (sup, cat) {
        const r = _v32OpenPrices.apply(this, arguments);
        const b = activeFilter && activeFilter.type === 'SUPPLIER_CAT' && pmPrice.sup === activeFilter.supplier && pmPrice.cat === activeFilter.category ? (activeFilter.brand || '') : '';
        if (b) { pmPrice.brand = b; pmRenderPrices(); }
        return r;
      };
    }
    if (typeof pmPriceTargets === 'function') {
      const _v32PriceTargets = pmPriceTargets;
      pmPriceTargets = function () {
        const list = _v32PriceTargets.apply(this, arguments);
        const b = pmPrice && pmPrice.brand;
        if (!b) return list;
        return list.filter(p => pmPrice.extra.has(p.code) || (b === '__none' ? !p.brand : v32Norm(p.brand) === v32Norm(b)));
      };
    }
    // 12) un precio cambiado a mano queda como recargo propio, para que la próxima lista no lo pise
    if (typeof pmApplyPrices === 'function') {
      const _v32ApplyPrices = pmApplyPrices;
      pmApplyPrices = function () {
        const before = new Map(products.map(p => [p.code, Number(p.price || 0)]));
        const r = _v32ApplyPrices.apply(this, arguments);
        let n = 0;
        products.forEach(p => { if (before.has(p.code) && before.get(p.code) !== Number(p.price || 0) && v32AfterManualPrice(p)) n++; });
        if (n) { saveData(KEYS.PRODUCTS, products); pushToCloud(); try { renderFoldersAndProducts(); } catch (e) {} }
        return r;
      };
    }
    if (typeof applySuggestedSalePrice === 'function') {
      const _v32ApplySug = applySuggestedSalePrice;
      applySuggestedSalePrice = function (code) {
        const p0 = v32Find(code), before = p0 ? Number(p0.price) : null;
        const r = _v32ApplySug.apply(this, arguments);
        const p = v32Find(code);
        if (p && before !== Number(p.price) && v32AfterManualPrice(p)) { saveData(KEYS.PRODUCTS, products); pushToCloud(); }
        return r;
      };
    }
    function v32SetBrand(b) {
      if (!activeFilter || activeFilter.type !== 'SUPPLIER_CAT') return;
      activeFilter.brand = b || '';
      renderFoldersAndProducts();
    }
    function v32ScopeMarkupTxt(sup, cat, brand) {
      const m = brand && brand !== '__none' ? v32FolderMarkup(sup, cat, brand) : v32FolderMarkup(sup, cat, '');
      return m === null ? 'sin recargo' : v32Pct(m);
    }
    if (typeof renderPmFilters === 'function') {
      const _v32RenderFilters = renderPmFilters;
      renderPmFilters = function () {
        const r = _v32RenderFilters.apply(this, arguments);
        try { v32DecorateFilters(); } catch (e) { console.error(e); }
        return r;
      };
    }
    function v32DecorateFilters() {
      const box = document.getElementById('pmFilters');
      if (!box || !activeFilter || activeFilter.type !== 'SUPPLIER_CAT') return;
      const sup = activeFilter.supplier, cat = activeFilter.category, brand = activeFilter.brand || '';
      const sel = box.querySelector('.pm-selects');
      const brands = v32BrandsOf(sup, cat);
      const hasNone = products.some(p => p.supplier === sup && p.category === cat && !p.brand);
      if (sel && (brands.length || hasNone)) {
        const lab = document.createElement('label');
        lab.innerHTML = `Marca <select class="input-ctrl" id="v32BrandSel"><option value="">Todas las marcas</option>${brands.map(n => `<option value="${escapeHtml(n)}"${v32Norm(n) === v32Norm(brand) ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('')}${hasNone && brands.length ? `<option value="__none"${brand === '__none' ? ' selected' : ''}>(sin marca)</option>` : ''}</select>`;
        lab.querySelector('select').addEventListener('change', e => v32SetBrand(e.target.value));
        sel.appendChild(lab);
      }
      const acts = box.querySelector('.pm-acts');
      if (!acts) return;
      const wrap = document.createElement('span');
      wrap.style.cssText = 'display:contents;';
      if (brand && brand !== '__none') {
        wrap.innerHTML = `<button class="btn btn-amber pm-small" type="button" data-v32="mk">💲 Recargo ${escapeHtml(brand)} (${v32ScopeMarkupTxt(sup, cat, brand)})</button>
          <button class="btn pm-small" type="button" data-v32="move">🚚 Pasar marca a otro proveedor</button>
          <button class="btn pm-small" type="button" data-v32="ren">✎ Marca</button>`;
      } else {
        wrap.innerHTML = `<button class="btn btn-amber pm-small" type="button" data-v32="mk">💲 Recargo carpeta (${v32ScopeMarkupTxt(sup, cat, '')})</button>
          <button class="btn pm-small" type="button" data-v32="newb">➕ Marca</button>`;
      }
      wrap.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
        const k = b.dataset.v32;
        if (k === 'mk') v32OpenMarkup(sup, cat, brand && brand !== '__none' ? brand : '');
        else if (k === 'move') v32OpenMoveBrand(sup, cat, brand);
        else if (k === 'ren') v32RenameBrand(sup, cat, brand);
        else if (k === 'newb') v32PromptNewBrand(sup, cat);
      }));
      acts.prepend(wrap);
    }
    function v32PromptNewBrand(sup, cat) {
      const n = prompt(`Nueva marca dentro de "${cat}" (${sup}). Ej: Lay's, Kento`);
      if (n === null) return;
      const clean = String(n).trim();
      if (!clean) return;
      if (v32BrandsOf(sup, cat).some(b => v32Norm(b) === v32Norm(clean))) { showToast('Esa marca ya existe en esta carpeta', true); return; }
      v32Snapshot(`crear marca "${clean}" en ${sup} › ${cat}`, [], []);
      v32AddBrand(sup, cat, clean);
      saveData(KEYS.FOLDERS, folders); pushToCloud();
      activeFilter.brand = clean;
      renderFoldersAndProducts();
      showToast(`✓ Marca "${clean}" creada. Para sumarle productos, editalos y elegí la marca.`);
    }
    function v32RenameBrand(sup, cat, oldB) {
      const n = prompt(`Renombrar la marca "${oldB}" a:`, oldB);
      if (n === null) return;
      const clean = String(n).trim();
      if (!clean || clean === oldB) return;
      v32Snapshot(`renombrar marca "${oldB}" a "${clean}"`, products.filter(p => p.supplier === sup && p.category === cat && v32Norm(p.brand) === v32Norm(oldB)).map(p => p.code), []);
      const f = v32EnsureFolder(sup, cat);
      f.brands = v32Arr(f.brands).filter(b => !(b.cat === cat && v32Norm(b.name) === v32Norm(oldB)));
      v32AddBrand(sup, cat, clean);
      f.markups = v32Arr(f.markups).map(m => (m.cat === cat && v32Norm(m.brand) === v32Norm(oldB)) ? { ...m, brand: clean } : m);
      products.forEach(p => { if (p.supplier === sup && p.category === cat && v32Norm(p.brand) === v32Norm(oldB)) { p.brand = clean; p.updatedAt = Date.now(); } });
      saveData(KEYS.FOLDERS, folders); saveData(KEYS.PRODUCTS, products); pushToCloud();
      activeFilter.brand = clean;
      renderFoldersAndProducts();
      showToast(`✓ Marca renombrada a "${clean}"`);
    }
    // Si se renombra un rubro, sus marcas y recargos lo siguen.
    if (typeof renameSubfolder === 'function') {
      const _v32RenameSub = renameSubfolder;
      renameSubfolder = function (supName, oldSub) {
        const f0 = v32Folder(supName);
        const subsBefore = new Set(v32Arr(f0 && f0.subfolders));
        const r = _v32RenameSub.apply(this, arguments);
        const f = v32Folder(supName);
        const added = v32Arr(f && f.subfolders).filter(s => !subsBefore.has(s));
        const newSub = added.length === 1 && !v32Arr(f && f.subfolders).includes(oldSub) ? added[0] : '';
        if (f && newSub && newSub !== oldSub) {
          f.brands = v32Arr(f.brands).map(b => b.cat === oldSub ? { ...b, cat: newSub } : b);
          f.markups = v32Arr(f.markups).map(m => m.cat === oldSub ? { ...m, cat: newSub } : m);
          saveData(KEYS.FOLDERS, folders); pushToCloud();
        }
        return r;
      };
    }

    if (typeof deleteSubfolder === 'function') {
      const _v32DelSub = deleteSubfolder;
      deleteSubfolder = function (supName, subName) {
        const r = _v32DelSub.apply(this, arguments);
        const f = v32Folder(supName);
        if (f && !v32Arr(f.subfolders).includes(subName)) {
          f.brands = v32Arr(f.brands).filter(b => v32Norm(b.cat) !== v32Norm(subName));
          f.markups = v32Arr(f.markups).filter(m => v32Norm(m.cat) !== v32Norm(subName));
          saveData(KEYS.FOLDERS, folders); pushToCloud();
        }
        return r;
      };
    }
    if (typeof renameSupplier === 'function') {
      const _v32RenSup = renameSupplier;
      renameSupplier = function (oldName) {
        const fo = v32Folder(oldName);
        const r = _v32RenSup.apply(this, arguments);
        const newName = fo ? fo.name : '';
        if (newName && newName !== oldName) {
          let ch = false;
          products.forEach(p => {
            ['supplierNames', 'offers'].forEach(k => { if (Array.isArray(p[k]) && p[k].some(x => x.sup === oldName)) { p[k] = p[k].map(x => x.sup === oldName ? { ...x, sup: newName } : x); ch = true; } });
          });
          if (ch) { saveData(KEYS.PRODUCTS, products); pushToCloud(); }
        }
        return r;
      };
    }

    /* ---------- Tarjetas: marca, recargo, bulto y "esperando código" ---------- */
    if (typeof renderPmCards === 'function') {
      const _v32RenderCards = renderPmCards;
      renderPmCards = function () {
        const r = _v32RenderCards.apply(this, arguments);
        try { v32DecorateCards(); } catch (e) { console.error(e); }
        return r;
      };
    }
    function v32DecorateCards() {
      const box = document.getElementById('pmCards');
      if (!box) return;
      const list = getFilteredProducts().slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
      box.querySelectorAll('.pm-card').forEach((card, i) => {
        const p = list[i];
        const main = card.querySelector('.pm-card-main');
        if (!p || !main || main.querySelector('.v32-extra')) return;
        const m = v32MarkupOf(p);
        const bits = [];
        if (p.brand) bits.push(escapeHtml(p.brand));
        if (m && Number(p.purchaseCost) > 0) bits.push('recargo ' + v32Pct(m.pct) + (m.from === 'producto' ? ' (propio)' : ''));
        if (Number(p.packUnits) > 1) bits.push('bulto ×' + Number(p.packUnits));
        const div = document.createElement('div');
        div.className = 'v32-extra pm-sub';
        div.innerHTML = (p.noBarcode ? '<span class="v32-wait">🔗 Esperando código de barras</span>' + (bits.length ? ' · ' : '') : '') + bits.join(' · ');
        if (div.innerHTML) main.appendChild(div);
      });
    }

    /* ---------- Ventana de producto: marca, bulto y recargo propio ---------- */
    function v32EnsureEditorFields() {
      if (document.getElementById('v32ProdBrand')) return;
      const anchor = document.getElementById('prodMinStock')?.closest('div');
      const grid = anchor && anchor.parentElement;
      if (!grid) return;
      const mk = (html) => { const d = document.createElement('div'); d.innerHTML = html; grid.appendChild(d); return d; };
      mk('<label style="font-size:0.73rem; color:#a1a1aa;">Marca</label><input class="input-ctrl" id="v32ProdBrand" list="v32BrandList" placeholder="Ej: Lay\'s" type="text"/><datalist id="v32BrandList"></datalist>');
      mk('<label style="font-size:0.73rem; color:#a1a1aa;">Unidades por bulto</label><input class="input-ctrl" id="v32ProdPack" inputmode="numeric" placeholder="Ej: 6" type="text"/>');
      mk('<label style="font-size:0.73rem; color:#34d399;">Recargo propio %</label><input class="input-ctrl" id="v32ProdMarkup" inputmode="decimal" placeholder="Vacío = el de la carpeta" type="text"/>');
      const help = document.createElement('div');
      help.id = 'v32ProdHelp';
      help.style.cssText = 'grid-column:1 / -1; font-size:0.78rem; color:#a1a1aa; min-height:1em;';
      grid.appendChild(help);
      // v33: al cambiar el costo (o el recargo propio) a mano, el precio se recalcula solo con el recargo que
      // corresponde, salvo que el dueño haya escrito un precio en esta ventana.
      document.getElementById('prodPrice')?.addEventListener('input', e => { if (e.isTrusted || e.v32User) v32PriceTouched = true; });
      ['prodPurchaseCost', 'v32ProdMarkup'].forEach(id => document.getElementById(id)?.addEventListener('input', v32AutoPrice));
      ['v32ProdMarkup', 'prodPurchaseCost', 'prodPrice', 'v32ProdBrand'].forEach(id => document.getElementById(id)?.addEventListener('input', v32EditorHelp));
      document.getElementById('prodSubfolderSelect')?.addEventListener('change', () => { v32FillBrandList(); v32EditorHelp(); });
      document.getElementById('prodSupplierSelect')?.addEventListener('change', () => { setTimeout(() => { v32FillBrandList(); v32EditorHelp(); }, 0); });
    }
    function v32FillBrandList() {
      const dl = document.getElementById('v32BrandList'); if (!dl) return;
      const sup = document.getElementById('prodSupplierSelect')?.value || '', cat = document.getElementById('prodSubfolderSelect')?.value || '';
      dl.innerHTML = v32BrandsOf(sup, cat).map(b => `<option value="${escapeHtml(b)}"></option>`).join('');
    }
    function v32EditorHelp() {
      const help = document.getElementById('v32ProdHelp'); if (!help) return;
      if (v32AutoNote && !v32PriceTouched) { help.innerHTML = v32AutoNote; return; }
      const cost = v32Num(document.getElementById('prodPurchaseCost')?.value);
      const own = v32Num(document.getElementById('v32ProdMarkup')?.value);
      const sup = document.getElementById('prodSupplierSelect')?.value || '', cat = document.getElementById('prodSubfolderSelect')?.value || '';
      const brand = String(document.getElementById('v32ProdBrand')?.value || '').trim();
      let m = Number.isFinite(own) ? { pct: own, from: 'producto' } : v32PlaceMarkup(sup, cat, brand);
      if (!m) {
        const cur = v32Markup(v32Num(document.getElementById('prodPrice')?.value), cost);
        help.innerHTML = cur === null ? 'Con costo y recargo, la caja calcula el precio sola.' : 'Recargo actual sobre el costo: <b>' + v32Pct(cur) + '</b> (esta carpeta no tiene recargo).';
        return;
      }
      if (!(cost > 0)) { help.innerHTML = 'Recargo ' + V32_FROM[m.from] + ': <b>' + v32Pct(m.pct) + '</b>. Cargá el costo para ver el precio.'; return; }
      const sug = v32Price(cost, m.pct);
      help.innerHTML = `Recargo ${V32_FROM[m.from]}: <b>${v32Pct(m.pct)}</b> → precio <b style="color:#fbbf24;">${formatMoney(sug)}</b> <button class="btn pm-small" type="button" id="v32UseSug">Usar este precio</button>`;
      document.getElementById('v32UseSug').addEventListener('click', () => { const el = document.getElementById('prodPrice'); if (el) { el.value = sug; const ev = new Event('input'); ev.v32User = true; el.dispatchEvent(ev); } });
    }
    let v32EditingCode = '';
    let v32PriceTouched = false, v32AutoNote = '';
    // Recargo que le corresponde al producto de la ventana: propio › marca › carpeta › el que tenía al abrir.
    function v32EditorMarkup() {
      const own = v32Num(document.getElementById('v32ProdMarkup')?.value);
      if (Number.isFinite(own) && own >= 0) return { pct: own, from: 'producto' };
      const sup = document.getElementById('prodSupplierSelect')?.value || '', cat = document.getElementById('prodSubfolderSelect')?.value || '';
      const brand = String(document.getElementById('v32ProdBrand')?.value || '').trim();
      const pl = v32PlaceMarkup(sup, cat, brand);
      if (pl) return pl;
      const p = v32EditingCode ? v32Find(v32EditingCode) : null;
      if (!p) return null;
      if (v32Has(p.markupAuto)) return { pct: Number(p.markupAuto), from: 'auto' };
      const m = v32Markup(p.price, p.purchaseCost);
      return m !== null && m >= 0 ? { pct: m, from: 'actual' } : null;
    }
    function v32AutoPrice() {
      v32AutoNote = '';
      if (v32PriceTouched) return;
      const cost = v32Num(document.getElementById('prodPurchaseCost')?.value);
      const el = document.getElementById('prodPrice');
      const m = v32EditorMarkup();
      if (!el || !m || !(cost > 0)) return;
      const np = v32Price(cost, m.pct);
      if (Number(el.value) === np) return;
      el.value = np;
      v32AutoNote = `Precio recalculado: costo ${formatMoney(cost)} + ${v32Pct(m.pct)} (recargo ${V32_FROM[m.from]}) = <b style="color:#fbbf24;">${formatMoney(np)}</b>. Si querés otro precio, escribilo.`;
    }
    function v32FillEditor(p) {
      v32EnsureEditorFields();
      v32EditingCode = p ? String(p.code) : '';
      v32PriceTouched = false; v32AutoNote = '';
      const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
      set('v32ProdBrand', p && p.brand ? p.brand : '');
      set('v32ProdPack', p && Number(p.packUnits) > 1 ? String(p.packUnits) : '');
      set('v32ProdMarkup', p && v32Has(p.markup) ? String(v32R1(p.markup)).replace('.', ',') : '');
      const code = document.getElementById('prodCode');
      const box = document.getElementById('v32LinkBox');
      if (box) box.remove();
      if (code) {
        code.readOnly = Boolean(p && p.noBarcode);
        if (p && p.noBarcode) {
          const b = document.createElement('div');
          b.id = 'v32LinkBox';
          b.style.cssText = 'grid-column:1 / -1; background:rgba(56,189,248,0.08); border:1px solid rgba(56,189,248,0.4); border-radius:10px; padding:8px 10px; font-size:0.82rem;';
          b.innerHTML = '🔗 <b>Esperando código de barras.</b> Cuando llegue, escanealo. <button class="btn btn-amber pm-small" type="button" id="v32LinkBtn">🔗 Unir código ahora</button>';
          code.closest('div[style*="grid"]')?.prepend(b);
          b.querySelector('#v32LinkBtn').addEventListener('click', () => v32OpenLinkFor(p.code));
        }
      }
      v32FillBrandList();
      v32EditorHelp();
    }
    if (typeof pmOpenEdit === 'function') {
      const _v32OpenEdit = pmOpenEdit;
      pmOpenEdit = function (code) { const r = _v32OpenEdit.apply(this, arguments); try { v32FillEditor(v32Find(code)); } catch (e) { console.error(e); } return r; };
    }
    if (typeof pmOpenNew === 'function') {
      const _v32OpenNew = pmOpenNew;
      pmOpenNew = function () { const r = _v32OpenNew.apply(this, arguments); try { v32FillEditor(null); } catch (e) { console.error(e); } return r; };
    }
    if (typeof saveProduct === 'function') {
      const _v32SaveProduct = saveProduct;
      saveProduct = function () {
        const codeTyped = String(document.getElementById('prodCode')?.value || '').trim();
        const nameTyped = String(document.getElementById('prodName')?.value || '').trim();
        const brand = String(document.getElementById('v32ProdBrand')?.value || '').trim();
        const packRaw = String(document.getElementById('v32ProdPack')?.value || '').trim();
        const mkRaw = String(document.getElementById('v32ProdMarkup')?.value || '').trim();
        const pack = Math.floor(v32Num(packRaw)), mk = v32Num(mkRaw);
        if (packRaw && !(pack >= 1)) { showToast('Unidades por bulto: poné un número (ej: 6) o dejalo vacío', true); return; }
        if (mkRaw && !(mk >= 0 && mk < 1000)) { showToast('Recargo propio: poné un número (ej: 30) o dejalo vacío', true); return; }
        // Un producto "esperando código" al que se le escribió o escaneó el código (📷) se une, no se duplica.
        const ep = v32EditingCode ? v32Find(v32EditingCode) : null;
        if (ep && ep.noBarcode && codeTyped && codeTyped.toLowerCase() !== String(ep.code).toLowerCase()) {
          if (!v32LinkBarcode(ep.code, codeTyped, 'dueño', true)) return;
          v32EditingCode = codeTyped;
          // v33: la ventana sigue editando el mismo producto, ya con su código. El stock va como diferencia contra lo
          // que mostraba al abrir, así que lo que sumó la unión (si se juntó con uno ya cargado) queda.
          try { const np = v32FindCI(codeTyped); if (prodEditOpen && np) prodEditOpen.code = String(np.code); } catch (e) {}
        }
        const prev = (codeTyped && v32FindCI(codeTyped)) || (v32EditingCode && v32Find(v32EditingCode)) || null;
        const prevPrice = prev ? Number(prev.price || 0) : null;
        const countBefore = products.length;
        const r = _v32SaveProduct.apply(this, arguments);
        const saved = !String(document.getElementById('prodName')?.value || '').trim() && nameTyped;
        if (!saved) return r;
        let p = codeTyped ? v32FindCI(codeTyped) : null;
        if (!p && products.length > countBefore) p = products[products.length - 1];
        if (!p || p.name !== nameTyped) return r;
        if (brand) p.brand = v32AddBrand(p.supplier, p.category, brand); else delete p.brand;
        if (pack > 1) p.packUnits = pack; else delete p.packUnits;
        let gancho = false;
        if (Number.isFinite(mk)) { p.markup = v32R1(mk); delete p.markupAuto; }
        else { delete p.markup; if (prevPrice === null || prevPrice !== Number(p.price || 0)) gancho = v32AfterManualPrice(p); }
        p.updatedAt = Date.now();
        if (gancho) setTimeout(() => showToast(`"${p.name}" quedó con recargo propio ${v32Pct(p.markup)} (precio gancho): la próxima lista mantiene ese recargo`), 1200);
        saveData(KEYS.PRODUCTS, products); saveData(KEYS.FOLDERS, folders);
        pushToCloud();
        renderFoldersAndProducts();
        v32EditingCode = '';
        return r;
      };
    }

    /* ---------- 💲 Recargo de una carpeta (rubro) o de una marca ---------- */
    let v32Mk = null;
    function v32MkTargets(sup, cat, brand) {
      return products.filter(p => p.supplier === sup && p.category === cat && (!brand || v32Norm(p.brand) === v32Norm(brand)))
        .sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
    }
    function v32OpenMarkup(sup, cat, brand) {
      const cur = v32FolderMarkup(sup, cat, brand);
      v32Mk = { sup, cat, brand: brand || '', pct: cur !== null ? String(cur).replace('.', ',') : '', on: {} };
      v32MkTargets(sup, cat, brand).forEach(p => {
        // Por defecto se recalculan los que siguen a esta carpeta. Los de precio gancho (recargo propio)
        // y, en el rubro, los que tienen recargo de su marca, quedan sin tilde.
        const own = v32Has(p.markup);
        const followsBrand = !brand && p.brand && v32FolderMarkup(sup, cat, p.brand) !== null;
        v32Mk.on[p.code] = !own && !followsBrand && Number(p.purchaseCost) > 0;
      });
      openPasoModal('v32MkModal', '💲 Recargo ' + (brand ? 'de ' + brand : 'de la carpeta ' + cat), '<div id="v32MkBody"></div>', 560);
      v32RenderMk();
      setTimeout(() => document.getElementById('v32MkPct')?.focus(), 80);
    }
    function v32RenderMk() {
      const body = document.getElementById('v32MkBody'); if (!body || !v32Mk) return;
      const { sup, cat, brand } = v32Mk;
      body.innerHTML = `<p class="pm-sub" style="margin-bottom:8px;">${escapeHtml(sup)} › ${escapeHtml(cat)}${brand ? ' › ' + escapeHtml(brand) : ''}. El recargo es sobre el costo: costo $1.000 con 35 % = $1.350. El precio se redondea para arriba a $10.</p>
        <div style="display:flex; gap:8px; align-items:center; margin-bottom:8px;"><label style="font-weight:700;">Recargo <input class="input-ctrl" id="v32MkPct" type="text" inputmode="decimal" autocomplete="off" value="${escapeHtml(v32Mk.pct)}" placeholder="35" style="width:90px; text-align:center; font-weight:700;"/> %</label></div>
        <div class="pm-sub" style="margin-bottom:4px;">Los tildados cambian de precio. Los que destildes quedan con el recargo que tienen hoy (como precio propio).</div>
        <div id="v32MkList" style="max-height:46vh; overflow-y:auto; border:1px solid #27272a; border-radius:10px; padding:4px 8px;"></div>
        <button class="btn btn-amber" type="button" id="v32MkApply" style="width:100%; margin-top:10px; font-size:1rem;"></button>`;
      const inp = document.getElementById('v32MkPct');
      const upd = () => { v32Mk.pct = inp.value; v32RenderMkList(); };
      inp.addEventListener('input', upd);
      document.getElementById('v32MkList').addEventListener('change', e => { const c = e.target; if (c.dataset && c.dataset.code !== undefined) { v32Mk.on[c.dataset.code] = c.checked; v32RenderMkList(); } });
      document.getElementById('v32MkApply').addEventListener('click', () => { v32Mk.pct = inp.value; v32ApplyMk(); });
      v32RenderMkList();
    }
    function v32RenderMkList() {
      const box = document.getElementById('v32MkList'), btn = document.getElementById('v32MkApply');
      if (!box || !btn || !v32Mk) return;
      const { sup, cat, brand } = v32Mk;
      const pct = v32Num(v32Mk.pct);
      const list = v32MkTargets(sup, cat, brand);
      const sc = box.scrollTop;
      box.innerHTML = list.map(p => {
        const cost = Number(p.purchaseCost || 0);
        const own = v32Has(p.markup);
        const followsBrand = !brand && p.brand && v32FolderMarkup(sup, cat, p.brand) !== null;
        if (!(cost > 0)) return `<div class="pm-prow off"><span></span><div><div>${escapeHtml(p.name)}</div><div class="pm-sub">sin costo cargado: no cambia</div></div></div>`;
        const on = Boolean(v32Mk.on[p.code]);
        const np = Number.isFinite(pct) ? v32Price(cost, pct) : Number(p.price || 0);
        let tag = '';
        if (own) tag = `<span class="v32-tag">precio gancho: recargo propio ${v32Pct(p.markup)}${on ? ' (se le saca)' : ''}</span>`;
        else if (followsBrand) tag = `<span class="v32-tag">sigue a su marca ${escapeHtml(p.brand)} (${v32Pct(v32FolderMarkup(sup, cat, p.brand))})</span>`;
        return `<label class="pm-prow${on ? '' : ' off'}"><input type="checkbox" data-code="${escapeHtml(String(p.code))}" ${on ? 'checked' : ''}/><div><div>${escapeHtml(p.name)} ${tag}</div>
          <div class="pm-sub">costo ${formatMoney(cost)} · venta ${formatMoney(p.price)}${on && Number.isFinite(pct) ? ` → <b style="color:#fbbf24;">${formatMoney(np)}</b>` : ''}</div></div></label>`;
      }).join('') || '<div class="pm-sub" style="padding:8px;">No hay productos en esta carpeta.</div>';
      box.scrollTop = sc;
      const n = list.filter(p => v32Mk.on[p.code] && Number(p.purchaseCost) > 0).length;
      btn.disabled = !(Number.isFinite(pct) && pct >= 0);
      btn.textContent = 'Guardar recargo' + (n ? ' y cambiar ' + n + ' ' + (n === 1 ? 'precio' : 'precios') : '');
    }
    function v32ApplyMk() {
      if (!v32Mk) return;
      const { sup, cat, brand } = v32Mk;
      const pct = v32Num(v32Mk.pct);
      if (!(pct >= 0 && pct < 1000)) { showToast('Poné un recargo válido (ej: 35)', true); return; }
      const list = v32MkTargets(sup, cat, brand).filter(p => v32Mk.on[p.code] && Number(p.purchaseCost) > 0);
      const off = v32MkTargets(sup, cat, brand).filter(p => !v32Mk.on[p.code] && !v32Has(p.markup) && Number(p.purchaseCost) > 0 && !(!brand && p.brand && v32FolderMarkup(sup, cat, p.brand) !== null));
      v32Snapshot(`recargo ${v32Pct(pct)} en ${brand || cat}`, list.concat(off).map(p => p.code), []);
      off.forEach(p => { const m = v32Markup(p.price, p.purchaseCost); if (m !== null && m >= 0) { p.markup = v32R4(m); delete p.markupAuto; p.updatedAt = Date.now(); } });
      v32SetFolderMarkup(sup, cat, brand, pct);
      list.forEach(p => {
        delete p.markup; delete p.markupAuto;
        p.price = v32Price(p.purchaseCost, pct);
        p.updatedAt = Date.now();
      });
      saveData(KEYS.PRODUCTS, products); saveData(KEYS.FOLDERS, folders);
      pushToCloud();
      recordAuditEvent('RECARGO_CARPETA', `${sup} › ${cat}${brand ? ' › ' + brand : ''}: ${v32Pct(pct)} (${list.length} precios)`);
      closePasoModal('v32MkModal');
      renderFoldersAndProducts();
      try { updateCashierBadges(); } catch (e) {}
      showToast(`✓ Recargo ${v32Pct(pct)} guardado${list.length ? ' · ' + list.length + ' precios nuevos (se puede deshacer)' : ''}`);
    }

    /* ---------- 🚚 Pasar una marca entera a otro proveedor ---------- */
    let v32Mv = null;
    function v32OpenMoveBrand(sup, cat, brand) {
      const others = folders.map(f => f.name).filter(n => n !== sup).sort((a, b) => a.localeCompare(b, 'es'));
      if (!others.length) { showToast('No hay otro proveedor cargado. Crealo primero (➕ Proveedor).', true); return; }
      v32Mv = { sup, cat, brand, to: others[0] };
      openPasoModal('v32MvModal', '🚚 Pasar ' + brand + ' a otro proveedor', '<div id="v32MvBody"></div>', 520);
      v32RenderMv();
    }
    function v32MovePlan(sup, cat, brand, to) {
      return products.filter(p => p.supplier === sup && p.category === cat && v32Norm(p.brand) === v32Norm(brand)).map(p => {
        const off = v32Arr(p.offers).find(o => o.sup === to && Number(o.unitCost) > 0);
        const newCost = off ? Number(off.unitCost) : Number(p.purchaseCost || 0);
        const m = v32MarkupOf(p);
        const newPrice = off && m && newCost > 0 ? v32Price(newCost, m.pct) : Number(p.price || 0);
        return { p, off, newCost, newPrice };
      });
    }
    function v32RenderMv() {
      const body = document.getElementById('v32MvBody'); if (!body || !v32Mv) return;
      const { sup, cat, brand, to } = v32Mv;
      const plan = v32MovePlan(sup, cat, brand, to);
      const others = folders.map(f => f.name).filter(n => n !== sup).sort((a, b) => a.localeCompare(b, 'es'));
      body.innerHTML = `<p class="pm-sub" style="margin-bottom:8px;">Los ${plan.length} productos de <b>${escapeHtml(brand)}</b> (${escapeHtml(sup)} › ${escapeHtml(cat)}) pasan, con su recargo, al proveedor que elijas. No se rehace nada.</p>
        <label>Pasar a <select class="input-ctrl" id="v32MvTo">${others.map(n => `<option value="${escapeHtml(n)}"${n === to ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select></label>
        <div style="max-height:40vh; overflow-y:auto; border:1px solid #27272a; border-radius:10px; padding:4px 8px; margin-top:8px;">${plan.map(x => `<div class="pm-prow"><span></span><div><div>${escapeHtml(x.p.name)}</div><div class="pm-sub">${x.off ? `costo ${formatMoney(x.p.purchaseCost)} → <b>${formatMoney(x.newCost)}</b> (lista de ${escapeHtml(to)}) · venta ${formatMoney(x.p.price)} → <b style="color:#fbbf24;">${formatMoney(x.newPrice)}</b>` : `sin precio de ${escapeHtml(to)} todavía: queda el costo de ${escapeHtml(sup)} (${formatMoney(x.p.purchaseCost)}) hasta que cargues su lista`}</div></div></div>`).join('')}</div>
        <button class="btn btn-amber" type="button" id="v32MvApply" style="width:100%; margin-top:10px;">Pasar ${escapeHtml(brand)} a ${escapeHtml(to)}</button>`;
      document.getElementById('v32MvTo').addEventListener('change', e => { v32Mv.to = e.target.value; v32RenderMv(); });
      document.getElementById('v32MvApply').addEventListener('click', () => {
        v32MoveBrand(sup, cat, brand, v32Mv.to, true);
        closePasoModal('v32MvModal');
      });
    }
    // Pasa la marca (productos, su recargo y su lugar en las carpetas). Usa el costo del otro proveedor si ya hay.
    function v32MoveBrand(sup, cat, brand, to, withUndo) {
      const plan = v32MovePlan(sup, cat, brand, to);
      if (withUndo) v32Snapshot(`pasar ${brand} de ${sup} a ${to}`, plan.map(x => x.p.code), []);
      const bm = v32FolderMarkup(sup, cat, brand);
      v32EnsureFolder(to, cat);
      v32AddBrand(to, cat, brand);
      if (bm !== null && v32FolderMarkup(to, cat, brand) === null) v32SetFolderMarkup(to, cat, brand, bm);
      const now = v32Today();
      plan.forEach(({ p, off, newCost, newPrice }) => {
        // El recargo que tenía por estar en esa carpeta queda guardado en el producto si en el nuevo lugar no hay.
        const m = v32MarkupOf(p);
        if (Number(p.purchaseCost) > 0) p.offers = v32UpsertBy(p.offers, x => x.sup, { sup, unitCost: Number(p.purchaseCost), date: p.costAt || now, src: p.costSrc || 'antes de la v32' });
        p.supplier = to;
        if (off && newCost > 0 && newCost !== Number(p.purchaseCost || 0)) {
          p.costHistory = v32Arr(p.costHistory); p.costHistory.push({ cost: newCost, date: now, source: 'pasado a ' + to, previousCost: Number(p.purchaseCost || 0) });
          p.purchaseCost = newCost;
        }
        if (off) { p.costAt = off.date || now; p.costSrc = off.src || 'lista'; } else { p.costSrc = 'proveedor anterior (' + sup + ')'; }
        if (m && m.pct >= 0 && !v32MarkupOf(p, { noCurrent: true }) && m.from !== 'producto') p.markupAuto = v32R4(m.pct);
        p.price = newPrice;
        p.updatedAt = Date.now();
      });
      const f = v32Folder(sup);
      if (f) {
        f.brands = v32Arr(f.brands).filter(b => !(b.cat === cat && v32Norm(b.name) === v32Norm(brand)));
        f.markups = v32Arr(f.markups).filter(m => !(m.cat === cat && v32Norm(m.brand) === v32Norm(brand)));
      }
      recordAuditEvent('MARCA_A_OTRO_PROVEEDOR', `${brand}: ${sup} → ${to} (${plan.length} productos)`);
      if (withUndo) {
        saveData(KEYS.PRODUCTS, products); saveData(KEYS.FOLDERS, folders);
        pushToCloud();
        if (activeFilter && activeFilter.type === 'SUPPLIER_CAT') activeFilter = { type: 'SUPPLIER_CAT', supplier: to, category: cat, brand };
        renderFoldersAndProducts();
        try { updateCashierBadges(); } catch (e) {}
        showToast(`✓ ${brand} pasó a ${to} (${plan.length} productos)`);
      }
      return plan.length;
    }

    /* ---------- 📄 Lista nueva del proveedor (lista de precios o factura) ---------- */
    const V32_COLS = [
      ['nombre', ['nombre', 'producto', 'nombre en la caja', 'nombre caja']],
      ['prov', ['nombre proveedor', 'nombre del proveedor', 'nombre en la lista', 'en la lista', 'como lo llama el proveedor', 'nombre lista', 'nombre factura']],
      ['rubro', ['rubro', 'carpeta', 'categoria', 'subcarpeta']],
      ['marca', ['marca']],
      ['bulto', ['bulto', 'unidades por bulto', 'u bulto', 'x bulto', 'unidades bulto']],
      ['costoBulto', ['costo bulto', 'costo del bulto', 'precio bulto', 'precio del bulto']],
      ['costo', ['costo unidad', 'costo por unidad', 'costo unitario', 'costo', 'precio unidad']],
      ['codigo', ['codigo', 'codigo de barras', 'cod', 'ean']],
      ['recargo', ['recargo', 'recargo %', 'margen']],
      // v33 · 📥 Agregar mercadería: cuántas unidades llegaron (o cuántos bultos).
      ['cantidad', ['cantidad', 'cant', 'unidades', 'cantidad unidades', 'unidades recibidas']],
      ['bultos', ['bultos', 'cantidad bultos', 'cant bultos', 'bultos recibidos']]
    ];
    function v32SplitLine(l, delim) {
      const out = []; let cur = '', q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (q) { if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
        else if (ch === '"' && !cur.trim()) { q = true; cur = ''; }
        else if (ch === delim) { out.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
      out.push(cur.trim());
      return out;
    }
    function v32Delim(l) { return l.includes('\t') ? '\t' : (l.includes(';') ? ';' : ','); }
    function v32ParseList(text) {
      const out = { sup: '', src: 'lista', fecha: '', rows: [], errors: [], hasQty: false };
      const lines = String(text || '').replace(/\r/g, '').split('\n');
      const nameCols = V32_COLS.find(c => c[0] === 'nombre')[1];
      let h = -1, delim = ';';
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i].trim();
        if (!l) continue;
        const mm = l.match(/^(proveedor|origen|fuente|fecha)\s*[:=]\s*(.+)$/i);
        if (mm) {
          const k = v32Norm(mm[1]), v = mm[2].trim();
          if (k === 'proveedor') out.sup = v;
          else if (k === 'fecha') out.fecha = v;
          else out.src = /factur|remito/i.test(v) ? (/remito/i.test(v) ? 'remito' : 'factura') : 'lista';
          continue;
        }
        if (/^paso[- ]?lista/i.test(l)) continue;
        const d = v32Delim(l);
        if (v32SplitLine(l, d).map(v32Norm).some(c => nameCols.includes(c))) { h = i; delim = d; break; }
      }
      if (h < 0) { out.errors.push('No encontré la fila de títulos (tiene que tener una columna "nombre").'); return out; }
      const head = v32SplitLine(lines[h].trim(), delim).map(v32Norm);
      const map = {};
      V32_COLS.forEach(([k, names]) => { const idx = head.findIndex(x => names.includes(x)); if (idx >= 0) map[k] = idx; });
      out.hasQty = map.cantidad !== undefined || map.bultos !== undefined;
      if (map.costo === undefined && map.costoBulto === undefined) { out.errors.push('Falta la columna del costo ("costo_unidad" o "costo_bulto").'); return out; }
      for (let i = h + 1; i < lines.length; i++) {
        const raw = lines[i].trim();
        if (!raw) continue;
        const cells = v32SplitLine(raw, delim);
        const get = k => map[k] !== undefined ? String(cells[map[k]] == null ? '' : cells[map[k]]).trim() : '';
        const nombre = get('nombre');
        const line = i + 1;   // renglón del texto pegado
        if (!nombre) { if (cells.some(c => c)) out.errors.push(`Renglón ${line}: falta el nombre`); continue; }
        const bRaw = get('bulto');
        const bulto = bRaw ? Math.floor(v32Num((bRaw.match(/\d+([.,]\d+)?/) || [''])[0])) : 1;
        if (!(bulto >= 1)) { out.errors.push(`Renglón ${line} (${nombre}): las unidades por bulto "${bRaw}" no son un número`); continue; }
        const cb = v32Num(get('costoBulto')), cu = v32Num(get('costo'));
        let cost = Number.isFinite(cu) && cu > 0 ? cu : (Number.isFinite(cb) && cb > 0 ? cb / bulto : NaN);
        if (!(cost > 0)) { out.errors.push(`Renglón ${line} (${nombre}): falta el costo o no es válido`); continue; }
        cost = Math.round(cost * 100) / 100;
        const rec = get('recargo') ? v32Num(get('recargo')) : NaN;
        // v33: cantidad en unidades, o en bultos (× unidades por bulto).
        const qU = get('cantidad'), qB = get('bultos');
        let qty = null;
        if (qU) qty = Math.floor(v32Num(qU)); else if (qB) qty = Math.floor(v32Num(qB)) * bulto;
        if (qty !== null && !(qty >= 0)) { out.errors.push(`Renglón ${line} (${nombre}): la cantidad "${qU || qB}" no es un número`); continue; }
        out.rows.push({ line, nombre, qty, prov: get('prov'), rubro: get('rubro'), marca: get('marca'), bulto, bultoGiven: Boolean(bRaw), costoBulto: Number.isFinite(cb) && cb > 0 ? cb : cost * bulto, cost, codigo: get('codigo').replace(/\s+/g, ''), recargo: Number.isFinite(rec) && rec >= 0 ? rec : null });
      }
      return out;
    }
    function v32NewCode() {
      let c;
      do { c = 'SC' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase(); } while (v32FindCI(c));
      return c;
    }
    // Índice para buscar rápido (listas largas en el celu).
    function v32Index(sup) {
      const byAlias = new Map(), byName = new Map();
      const push = (m, k, p) => { if (!m.has(k)) m.set(k, []); m.get(k).push(p); };
      products.forEach(p => {
        if (!p) return;
        v32Arr(p.supplierNames).forEach(x => { if (x.sup === sup) push(byAlias, v32Norm(x.name), p); });
        push(byName, v32Norm(p.name), p);
      });
      return { byAlias, byName };
    }
    // Si dos productos usan el mismo renglón del proveedor (Sprite y Fanta), se desempata por el nombre y por los ya usados.
    function v32MatchRow(r, sup, idx, used) {
      const free = p => p && !(used && used.has(String(p.code)));
      if (r.codigo) { const p = v32FindCI(r.codigo); if (p) return p; }
      idx = idx || v32Index(sup);
      const nk = v32Norm(r.nombre);
      const al = (idx.byAlias.get(v32Norm(r.prov || r.nombre)) || []).filter(free);
      if (al.length) return al.find(p => v32Norm(p.name) === nk) || al[0];
      const byN = (idx.byName.get(nk) || []).filter(free);
      return byN.find(p => p.supplier === sup) || byN[0] || null;
    }
    let v32L = null;
    // v33: mode 'stock' = 📥 Agregar mercadería (la misma listita con cantidades: suma stock, crea los nuevos y
    // actualiza costos). Sin mode = 📄 Lista de precios del proveedor (solo costos y precios, como en la v32).
    function v32OpenList(mode) {
      const m = mode === 'stock' ? 'stock' : 'list';
      v32L = { step: 'paste', text: '', mode: m };
      closePasoModal('v32ListModal');
      openPasoModal('v32ListModal', m === 'stock' ? '📥 Agregar mercadería' : '📄 Lista de precios del proveedor', '<div id="v32ListBody"></div>', 640);
      v32RenderList();
    }
    function v32StaleDays() { const d = Number(secCfg().staleCostDays); return Number.isFinite(d) && d > 0 ? Math.round(d) : V32_STALE_DEFAULT; }
    function v32SaveStaleDays(v) {
      const d = Math.floor(v32Num(v));
      if (!(d >= 7 && d <= 730)) { showToast('Poné entre 7 y 730 días', true); return false; }
      config.sec = { ...secCfg(), staleCostDays: d };
      saveData(KEYS.CONFIG, config);
      try { pushToCloud(); } catch (e) {}
      showToast('✓ Aviso de costos viejos: a los ' + d + ' días');
      return true;
    }
    function v32PctStr(n) { return v32Has(n) ? String(v32R1(n)).replace('.', ',') : ''; }
    // Rubro y marca escritos distinto (mayúsculas, acentos) se llevan al nombre que ya existe.
    function v32CanonPlace(sup, rubro, marca) {
      const f = v32Folder(sup);
      const subs = v32Arr(f && f.subfolders).concat(products.filter(p => p.supplier === sup).map(p => p.category));
      const cat = rubro ? (subs.find(x => v32Norm(x) === v32Norm(rubro)) || rubro) : '';
      const brand = marca ? (v32BrandsOf(sup, cat || 'General').find(x => v32Norm(x) === v32Norm(marca)) || marca) : '';
      return { cat, brand };
    }
    function v32PrepareRows(parsed, sup) {
      const used = new Map(), usedSet = new Set(), newKeys = new Map();
      const idx = v32Index(sup);
      return parsed.rows.map((r, i) => {
        const pl = v32CanonPlace(sup, r.rubro, r.marca);
        const row = { ...r, rubro: pl.cat, marca: pl.brand, i, name: r.nombre, on: true, move: false, pctTouched: false, err: '' };
        const p = v32MatchRow(r, sup, idx, usedSet);
        v32SetRowProduct(row, p, sup);
        if (p) {
          if (used.has(p.code)) { row.err = `se repite con el renglón ${used.get(p.code)} (${p.name})`; row.dupe = true; row.on = false; }
          else { used.set(p.code, r.line); usedSet.add(String(p.code)); }
        } else {
          const keys = [r.codigo ? 'c:' + r.codigo.toLowerCase() : '', 'n:' + v32Norm(r.nombre)].filter(Boolean);
          const hit = keys.find(k => newKeys.has(k));
          if (hit) { row.err = `se repite con el renglón ${newKeys.get(hit)} (producto nuevo)`; row.dupe = true; row.on = false; }
          else keys.forEach(k => newKeys.set(k, r.line));
        }
        return row;
      });
    }
    function v32SetRowProduct(row, p, sup) {
      row.pid = p ? String(p.code) : '';
      row.pctExact = null;
      if (!p) {
        row.kind = 'new';
        const pl = v32PlaceMarkup(sup, row.rubro || 'General', row.marca);
        row.from = pl ? pl.from : (v32Has(row.recargo) ? 'lista' : '');
        row.pct = pl ? v32PctStr(pl.pct) : v32PctStr(row.recargo);
        return;
      }
      row.kind = p.supplier === sup ? 'upd' : 'offer';
      const m = v32MarkupOf(p);
      row.from = m ? m.from : (v32Has(row.recargo) ? 'lista' : '');
      row.pct = m ? v32PctStr(m.pct) : v32PctStr(row.recargo);
      if (m && (m.from === 'actual' || m.from === 'auto')) row.pctExact = m.pct;   // se calcula con el exacto; se muestra redondeado
      row.on = true;
      row.move = false;
    }
    function v32RowCalc(row) {
      const p = row.pid ? v32Find(row.pid) : null;
      const shown = v32Num(row.pct);
      const pct = !row.pctTouched && row.pctExact !== null && row.pctExact !== undefined ? Number(row.pctExact) : shown;
      const oldCost = p ? Number(p.purchaseCost || 0) : 0, oldPrice = p ? Number(p.price || 0) : 0;
      let newPrice;
      if (!(Number.isFinite(pct) && pct >= 0)) newPrice = p ? oldPrice : 0;
      // Mismo costo y el recargo que ya tenía: el precio queda como está (no sube ni baja $10 por redondeo).
      else if (p && !row.pctTouched && (row.from === 'actual' || row.from === 'auto') && Math.abs(row.cost - oldCost) < 0.005) newPrice = oldPrice;
      else newPrice = v32Price(row.cost, pct);
      return { p, pct, newPrice, oldCost, oldPrice };
    }
    function v32BrandSuggestions() {
      if (!v32L || !v32L.rows) return [];
      const g = new Map();
      v32L.rows.forEach(r => {
        if (r.err || r.kind !== 'offer') return;
        const p = v32Find(r.pid);
        if (!p || !p.brand || !(Number(p.purchaseCost) > 0)) return;
        const key = p.supplier + '\u0001' + p.category + '\u0001' + v32Norm(p.brand);
        const x = g.get(key) || { key, from: p.supplier, cat: p.category, brand: p.brand, n: 0, sum: 0 };
        x.n++; x.sum += (r.cost - Number(p.purchaseCost)) / Number(p.purchaseCost) * 100;
        g.set(key, x);
      });
      return Array.from(g.values()).map(x => ({ ...x, avg: x.sum / x.n, total: products.filter(p => p.supplier === x.from && p.category === x.cat && v32Norm(p.brand) === v32Norm(x.brand)).length }))
        .sort((a, b) => a.avg - b.avg);
    }
    function v32RenderList() {
      const body = document.getElementById('v32ListBody'); if (!body || !v32L) return;
      if (v32L.step === 'paste') {
        const stockMode = v32L.mode === 'stock';
        body.innerHTML = `<p class="pm-sub" style="margin-bottom:8px; line-height:1.45;">${stockMode
            ? 'Pegá acá la listita que te armó Claude con lo que llegó (remito, factura o tu mensaje), <b>con las cantidades</b>. Lo que ya está en la caja suma stock; lo nuevo se crea con su código, su stock y su precio. Antes de cambiar nada, la caja te muestra producto por producto cómo queda.'
            : 'Pegá acá la listita que te armó Claude con la lista de precios del proveedor (botón "Copiar" del chat). Cambia costos y precios; <b>no toca el stock</b>. Antes de cambiar nada, la caja te muestra producto por producto cómo queda.'}</p>
          <textarea class="input-ctrl" id="v32ListText" rows="9" placeholder="${stockMode ? 'proveedor: Coca-Cola&#10;origen: remito&#10;nombre;nombre_proveedor;rubro;marca;bulto;costo_bulto;costo_unidad;codigo;recargo;cantidad&#10;Coca-Cola 2,25 L;Coca 2.25lt;Gaseosas;Coca-Cola;6;28654;;7790895000997;;24' : 'proveedor: Coca-Cola&#10;origen: lista&#10;nombre;nombre_proveedor;rubro;marca;bulto;costo_bulto;costo_unidad;codigo;recargo&#10;Coca-Cola 2,25 L;Coca 2.25lt;Gaseosas;Coca-Cola;6;28654;;;'}" style="width:100%; font-family:monospace; font-size:0.8rem;">${escapeHtml(v32L.text || '')}</textarea>
          <div style="display:flex; gap:8px; margin-top:8px; flex-wrap:wrap;">
            <button class="btn btn-amber" type="button" id="v32ListRead" style="flex:1;">Leer lista</button>
            <label class="btn" style="cursor:pointer;">📎 Archivo<input type="file" id="v32ListFile" accept=".txt,.csv,text/plain,text/csv" style="display:none;"/></label>
          </div>
          <details style="margin-top:14px;${stockMode ? ' display:none;' : ''}"><summary class="pm-sub" style="cursor:pointer;">⚙️ Aviso de costos viejos</summary>
            <div style="display:flex; gap:8px; align-items:center; margin-top:8px; flex-wrap:wrap;"><span class="pm-sub">Avisar en Control del día si un proveedor pasa</span><input class="input-ctrl" id="v32StaleDays" type="text" inputmode="numeric" value="${v32StaleDays()}" style="width:70px; text-align:center;"/><span class="pm-sub">días sin lista ni factura.</span><button class="btn pm-small" type="button" id="v32StaleSave">Guardar</button></div>
          </details>`;
        document.getElementById('v32ListRead').addEventListener('click', () => v32ReadList(document.getElementById('v32ListText').value));
        document.getElementById('v32ListFile').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = ev => { document.getElementById('v32ListText').value = String(ev.target.result || ''); }; rd.readAsText(f); });
        document.getElementById('v32StaleSave').addEventListener('click', () => v32SaveStaleDays(document.getElementById('v32StaleDays').value));
        return;
      }
      if (v32L.step === 'done') { body.innerHTML = v32L.doneHtml; document.getElementById('v32DoneClose')?.addEventListener('click', () => closePasoModal('v32ListModal')); return; }
      // Revisión
      const scrollEl = document.getElementById('v32ListRows');
      const scroll = scrollEl ? scrollEl.scrollTop : 0;
      const sup = v32L.sup;
      const rows = v32L.rows;
      const upd = rows.filter(r => !r.err && r.kind === 'upd');
      const changed = upd.filter(r => { const c = v32RowCalc(r); return Math.abs(r.cost - c.oldCost) > 0.004 || c.newPrice !== c.oldPrice; });
      const same = upd.filter(r => !changed.includes(r));
      const news = rows.filter(r => !r.err && r.kind === 'new');
      const offers = rows.filter(r => !r.err && r.kind === 'offer');
      const errs = rows.filter(r => r.err);
      const sugg = v32BrandSuggestions();
      const sec = (title, list, color) => list.length ? `<h4 style="margin:12px 0 6px; color:${color};">${title} (${list.length})</h4>` + list.map(v32RowHtml).join('') : '';
      const srcTxt = v32L.src === 'lista' ? 'lista de precios' : v32L.src;
      body.innerHTML = `
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:6px;">
          <label style="flex:1; min-width:200px;">Proveedor <input class="input-ctrl" id="v32ListSup" list="v32SupList" value="${escapeHtml(sup)}"/></label>
          <datalist id="v32SupList">${folders.map(f => `<option value="${escapeHtml(f.name)}"></option>`).join('')}</datalist>
          <span class="pm-sub">Origen: ${escapeHtml(srcTxt)}${v32L.fecha ? ' · ' + escapeHtml(v32L.fecha) : ''}</span>
        </div>
        ${v32L.mode === 'stock' ? v32PendingOrderWarn(sup) : ''}
        ${v32Folder(sup) ? '' : `<div class="v32-warn">⚠️ <b>${escapeHtml(sup)}</b> no es un proveedor de la caja: se va a crear nuevo. Si es uno que ya tenés escrito distinto, elegilo arriba.</div>`}
        ${v32L.parseErrors.length ? `<div class="v32-warn">${v32L.parseErrors.slice(0, 20).map(e => '• ' + escapeHtml(e)).join('<br>')}</div>` : ''}
        ${sugg.map((s, k) => `<div class="v32-sugg ${s.avg < 0 ? 'good' : ''}">${s.avg < 0
          ? `💡 <b>${escapeHtml(s.brand)}</b> está <b>${v32Pct(Math.abs(s.avg))} más barato</b> en ${escapeHtml(sup)} que en ${escapeHtml(s.from)} (${s.n} de ${s.total} productos de la marca).<label style="display:block; margin-top:6px;"><input type="checkbox" data-sugg="${k}" ${v32L.moveBrands[s.key] ? 'checked' : ''}/> Pasar toda la marca ${escapeHtml(s.brand)} a ${escapeHtml(sup)}</label>`
          : `ℹ️ <b>${escapeHtml(s.brand)}</b> está ${v32Pct(s.avg)} más caro en ${escapeHtml(sup)} que en ${escapeHtml(s.from)}. Queda anotado para comparar.`}</div>`).join('')}
        <div id="v32ListRows" style="max-height:52vh; overflow-y:auto; border:1px solid #27272a; border-radius:10px; padding:2px 8px;">
          ${sec('💲 Cambian de precio', changed, '#fbbf24')}
          ${sec('🆕 Productos nuevos', news, '#34d399')}
          ${sec('🔄 Hoy se los comprás a otro proveedor', offers, '#38bdf8')}
          ${errs.length ? `<h4 style="margin:12px 0 6px; color:#fca5a5;">⚠️ Con problemas, no se cargan (${errs.length})</h4>` + errs.map(r => `<div class="v32-row off" id="v32Row${r.i}"><b>${escapeHtml(r.nombre)}</b><div class="pm-sub">${escapeHtml(r.err)}</div>${r.dupe ? `<div><button class="btn pm-small" type="button" data-i="${r.i}" data-act="find">🔎 Es otro producto que ya tengo</button></div>${r.finding ? `<div class="v32-find"><input class="input-ctrl" type="text" data-i="${r.i}" data-f="find" placeholder="Buscá por nombre o código" value="${escapeHtml(r.findQ || '')}"/><div id="v32Find${r.i}"></div></div>` : ''}` : ''}</div>`).join('') : ''}
          ${same.length ? `<details style="margin:10px 0;"><summary class="pm-sub" style="cursor:pointer;">✓ ${same.length} ${v32L.mode === 'stock' ? 'con el mismo precio (suman stock)' : 'siguen igual (se anota que se revisaron hoy)'}</summary>${same.map(v32RowHtml).join('')}</details>` : ''}
        </div>
        <div id="v32ListSum" class="pm-sub" style="margin-top:8px;"></div>
        <div style="display:flex; gap:8px; margin-top:8px;">
          <button class="btn" type="button" id="v32ListBack">← Volver a pegar</button>
          <button class="btn btn-green" type="button" id="v32ListApply" style="flex:1; font-size:1rem;">✓ Dale, aplicar</button>
        </div>`;
      const box = document.getElementById('v32ListRows');
      box.scrollTop = scroll;
      v32ListSummary();
      document.getElementById('v32ListBack').addEventListener('click', () => { v32L.step = 'paste'; v32RenderList(); });
      document.getElementById('v32ListApply').addEventListener('click', v32ApplyList);
      document.getElementById('v32ListSup').addEventListener('change', e => { v32SetListSup(e.target.value); });
      body.querySelectorAll('input[data-sugg]').forEach(c => c.addEventListener('change', () => { const s = sugg[Number(c.dataset.sugg)]; v32L.moveBrands[s.key] = c.checked ? s : null; v32ListSummary(); }));
      box.addEventListener('change', v32ListEvent);
      box.addEventListener('click', v32ListClick);
      box.addEventListener('input', e => { if (e.target.dataset.f === 'find') v32ListFind(Number(e.target.dataset.i), e.target.value); });
    }
    function v32RowHtml(r) {
      const c = v32RowCalc(r);
      const i = r.i;
      const pctInput = `<label class="v32-pct">recargo <input class="input-ctrl" type="text" inputmode="decimal" data-i="${i}" data-f="pct" value="${escapeHtml(String(r.pct).replace('.', ','))}" placeholder="?"/> %</label>`;
      const fromTxt = r.pctTouched ? '<span class="v32-tag">propio</span>' : (r.from ? `<span class="pm-sub">${r.from === 'lista' ? 'de la lista' : V32_FROM[r.from]}</span>` : '');
      const priceTxt = Number.isFinite(c.pct) && c.pct >= 0
        ? (r.kind === 'new' ? `venta <b style="color:#fbbf24;">${formatMoney(c.newPrice)}</b>` : `venta ${formatMoney(c.oldPrice)} → <b style="color:#fbbf24;">${formatMoney(c.newPrice)}</b>`)
        : `<span style="color:#fca5a5;">poné el recargo para calcular el precio${r.kind === 'new' ? '' : ' (si no, el precio queda igual)'}</span>`;
      const bultoTxt = r.bulto > 1 ? `bulto ×${r.bulto} a ${formatMoney(r.costoBulto)} → ` : '';
      const provTxt = r.prov && v32Norm(r.prov) !== v32Norm(r.nombre) ? `<div class="pm-sub">En la ${v32L.src === 'lista' ? 'lista' : v32L.src}: "${escapeHtml(r.prov)}"</div>` : '';
      if (r.kind === 'new') {
        const place = `${escapeHtml(v32L.sup)} › ${escapeHtml(r.rubro || 'General')}${r.marca ? ' › ' + escapeHtml(r.marca) : ''}`;
        return `<div class="v32-row${r.on ? '' : ' off'}" id="v32Row${i}">
          <label class="v32-chk"><input type="checkbox" data-i="${i}" data-f="on" ${r.on ? 'checked' : ''}/> Agregar</label>
          <input class="input-ctrl v32-name" type="text" data-i="${i}" data-f="name" value="${escapeHtml(r.name)}"/>
          ${provTxt}<div class="pm-sub">${place}${r.codigo ? ' · código ' + escapeHtml(r.codigo) : ' · sin código de barras (se une al escanearlo)'}</div>
          <div class="pm-sub">${bultoTxt}costo <b>${formatMoney(r.cost)}</b> por unidad${v32QtyTxt(r, null)}</div>
          <div class="v32-line">${pctInput} ${fromTxt} · ${priceTxt}</div>
          <div><button class="btn pm-small" type="button" data-i="${i}" data-act="find">🔎 Es uno que ya tengo</button></div>
          ${r.finding ? `<div class="v32-find"><input class="input-ctrl" type="text" data-i="${i}" data-f="find" placeholder="Buscá por nombre o código" value="${escapeHtml(r.findQ || '')}"/><div id="v32Find${i}"></div></div>` : ''}
        </div>`;
      }
      const p = c.p;
      const qtyTxt = v32QtyTxt(r, p);
      const dCost = c.oldCost > 0 ? (r.cost - c.oldCost) / c.oldCost * 100 : null;
      const costTxt = `${bultoTxt}costo ${formatMoney(c.oldCost)} → <b>${formatMoney(r.cost)}</b>${dCost !== null && Math.abs(dCost) >= 0.05 ? ` <span style="color:${dCost > 0 ? '#fca5a5' : '#34d399'};">(${dCost > 0 ? '+' : '−'}${v32Pct(Math.abs(dCost))})</span>` : ''}${dCost !== null && Math.abs(dCost) > 50 ? ' <span class="v32-tag" style="color:#fca5a5; border-color:#fca5a5;">⚠️ cambia mucho: revisá</span>' : ''}`;
      if (r.kind === 'offer') {
        return `<div class="v32-row${r.move ? '' : ' off'}" id="v32Row${i}">
          <b>${escapeHtml(p.name)}</b>${provTxt}
          <div class="pm-sub">Hoy se lo comprás a <b>${escapeHtml(p.supplier)}</b> a ${formatMoney(c.oldCost)} · en ${escapeHtml(v32L.sup)}: <b>${formatMoney(r.cost)}</b>${dCost !== null ? ` <span style="color:${dCost > 0 ? '#fca5a5' : '#34d399'};">(${dCost > 0 ? '+' : '−'}${v32Pct(Math.abs(dCost))})</span>` : ''}</div>
          ${qtyTxt ? `<div class="pm-sub">${qtyTxt.replace(/^ · /, '')} (se suma aunque no lo pases de proveedor)</div>` : ''}
          <label class="v32-chk"><input type="checkbox" data-i="${i}" data-f="move" ${r.move ? 'checked' : ''}/> Pasar este producto a ${escapeHtml(v32L.sup)}</label>
          ${r.move ? `<div class="v32-line">${pctInput} ${fromTxt} · ${priceTxt}</div>` : ''}
        </div>`;
      }
      return `<div class="v32-row${r.on ? '' : ' off'}" id="v32Row${i}">
        <label class="v32-chk"><input type="checkbox" data-i="${i}" data-f="on" ${r.on ? 'checked' : ''}/> <b>${escapeHtml(p.name)}</b></label>${provTxt}
        <div class="pm-sub">${costTxt}${qtyTxt}</div>
        <div class="v32-line">${pctInput} ${fromTxt} · ${priceTxt}</div>
      </div>`;
    }
    // v33 · 📥 Agregar mercadería: texto "+24 al stock (hay 10 → 34)" de cada renglón.
    function v32QtyTxt(r, p) {
      if (!v32L || v32L.mode !== 'stock' || !(r.qty > 0)) return '';
      const packs = r.bulto > 1 && r.qty % r.bulto === 0 ? ` = ${r.qty / r.bulto} bulto${r.qty / r.bulto === 1 ? '' : 's'}` : '';
      return ` · <b style="color:#34d399;">📦 +${r.qty}${packs} al stock</b>` + (p ? ` <span style="color:#a1a1aa;">(hay ${Number(p.stock || 0)} → ${Math.max(0, Number(p.stock || 0)) + r.qty})</span>` : '');
    }
    // Pedidos de ese proveedor que todavía no se recibieron: esa mercadería entra por la recepción del pedido.
    function v32PendingOrders(sup) {
      try { return (purchaseOrders || []).filter(o => o && (o.status === 'sent' || o.status === 'received') && v32Norm(o.supplier) === v32Norm(sup)); } catch (e) { return []; }
    }
    function v32PendingOrderWarn(sup) {
      const n = v32PendingOrders(sup).length;
      return n ? `<div class="v32-warn" id="v32OrderWarn">⚠️ Hay <b>${n === 1 ? 'un pedido' : n + ' pedidos'} en camino de ${escapeHtml(sup)}</b>. Si esto es ese pedido, <b>recibilo desde el pedido</b> (Control del día → Pedidos), así la cajera lo cuenta y el stock no se suma dos veces. Usá Agregar mercadería solo para lo que llegó por fuera del pedido.</div>` : '';
    }
    function v32ListSummary() {
      const el = document.getElementById('v32ListSum'); if (!el || !v32L) return;
      const rows = v32L.rows.filter(r => !r.err);
      const nPrice = rows.filter(r => (r.kind === 'upd' && r.on) || (r.kind === 'offer' && r.move)).filter(r => { const c = v32RowCalc(r); return c.newPrice !== c.oldPrice; }).length;
      const nNew = rows.filter(r => r.kind === 'new' && r.on).length;
      const nMove = Object.values(v32L.moveBrands).filter(Boolean).length;
      const units = v32L.mode === 'stock' ? rows.filter(r => r.qty > 0 && !((r.kind === 'upd' || r.kind === 'new') && !r.on)).reduce((a, r) => a + r.qty, 0) : 0;
      el.innerHTML = `Al aplicar: ${v32L.mode === 'stock' ? `<b style="color:#34d399;">${units}</b> unidades al stock · ` : ''}<b>${nPrice}</b> precios nuevos (etiquetas para la cajera) · <b>${nNew}</b> productos nuevos${nMove ? ` · <b>${nMove}</b> ${nMove === 1 ? 'marca pasa' : 'marcas pasan'} a ${escapeHtml(v32L.sup)}` : ''}. Se puede deshacer.`;
    }
    function v32ListEvent(e) {
      const t = e.target, i = Number(t.dataset.i), f = t.dataset.f;
      const r = v32L && v32L.rows.find(x => x.i === i);
      if (!r || !f || f === 'find') return;
      if (f === 'on') r.on = t.checked;
      else if (f === 'move') r.move = t.checked;
      else if (f === 'name') { r.name = String(t.value || '').trim() || r.nombre; return; }
      else if (f === 'pct') { r.pct = t.value; r.pctTouched = true; }
      const el = document.getElementById('v32Row' + i);
      if (el && !r.err) { const tmp = document.createElement('div'); tmp.innerHTML = v32RowHtml(r).trim(); el.replaceWith(tmp.firstElementChild); }
      else v32RenderList();
      v32ListSummary();
    }
    function v32ListClick(e) {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      const i = Number(b.dataset.i), r = v32L.rows.find(x => x.i === i); if (!r) return;
      if (b.dataset.act === 'find') { r.finding = !r.finding; v32RenderList(); setTimeout(() => document.querySelector(`input[data-f="find"][data-i="${i}"]`)?.focus(), 30); }
      else if (b.dataset.act === 'pick') {
        const p = v32Find(b.dataset.code); if (!p) return;
        if (v32L.rows.some(x => x !== r && !x.err && x.pid === String(p.code))) { showToast('Ese producto ya está en otro renglón de esta lista', true); return; }
        r.finding = false;
        if (r.err) { r.err = ''; r.dupe = false; }
        v32SetRowProduct(r, p, v32L.sup);
        r.pctTouched = false;
        v32RenderList();
      }
    }
    function v32ListFind(i, q) {
      const r = v32L.rows.find(x => x.i === i); if (!r) return;
      r.findQ = q;
      const box = document.getElementById('v32Find' + i); if (!box) return;
      const s = v32Norm(q);
      if (s.length < 2) { box.innerHTML = ''; return; }
      box.innerHTML = products.filter(p => v32Norm(p.name).includes(s) || String(p.code).includes(q.trim())).slice(0, 6)
        .map(p => `<button class="btn" type="button" data-act="pick" data-i="${i}" data-code="${escapeHtml(String(p.code))}" style="display:block; width:100%; text-align:left; margin-top:4px; font-size:0.82rem;">${escapeHtml(p.name)} <span class="pm-sub">· ${escapeHtml(p.supplier || '')} · ${formatMoney(p.price)}</span></button>`).join('') || '<div class="pm-sub">No encontré nada.</div>';
    }
    function v32SetListSup(name) {
      const clean = String(name || '').trim();
      if (!clean) return;
      const ex = folders.find(f => v32Norm(f.name) === v32Norm(clean));
      v32L.sup = ex ? ex.name : clean;
      v32L.moveBrands = {};
      v32L.rows = v32PrepareRows({ rows: v32L.parsedRows }, v32L.sup);
      v32RenderList();
    }
    function v32ReadList(text) {
      v32L.text = text;
      const parsed = v32ParseList(text);
      if (!parsed.rows.length) { showToast(parsed.errors[0] || 'La lista está vacía', true); v32L.parseErrors = parsed.errors; return; }
      let sup = parsed.sup;
      if (!sup) {
        sup = prompt('¿De qué proveedor es esta lista? (escribí el nombre como está en la caja)', activeFilter && activeFilter.supplier ? activeFilter.supplier : '');
        if (!sup || !sup.trim()) return;
      }
      const ex = folders.find(f => v32Norm(f.name) === v32Norm(sup));
      const mode = v32L && v32L.mode === 'stock' ? 'stock' : 'list';
      if (mode === 'stock') {
        // Sin cantidad no hay nada que sumar: ese renglón no entra (se avisa).
        const noQty = parsed.rows.filter(r => !(r.qty > 0));
        noQty.forEach(r => parsed.errors.push(`Renglón ${r.line} (${r.nombre}): falta la cantidad que llegó`));
        parsed.rows = parsed.rows.filter(r => r.qty > 0);
        if (!parsed.rows.length) { showToast(parsed.hasQty ? 'Ningún renglón tiene cantidad' : 'Esta listita no trae la columna "cantidad". Para cambiar solo precios usá 📄 Lista de precios del proveedor.', true); return; }
      } else if (parsed.hasQty) parsed.errors.unshift('Esta listita trae cantidades: acá solo se actualizan costos y precios, el stock no se toca. Para sumar stock usá 📥 Agregar mercadería.');
      v32L = { step: 'review', mode, text, sup: ex ? ex.name : sup.trim(), src: parsed.src, fecha: parsed.fecha, parsedRows: parsed.rows, parseErrors: parsed.errors, moveBrands: {} };
      v32L.rows = v32PrepareRows(parsed, v32L.sup);
      v32RenderList();
    }
    function v32UpsertBy(list, keyFn, item) {
      const arr = v32Arr(list).filter(x => keyFn(x) !== keyFn(item));
      arr.push(item);
      return arr;
    }
    function v32ApplyList() {
      if (!v32L || v32L.step !== 'review') return;
      const sup = v32L.sup, src = v32L.src;
      const rows = v32L.rows.filter(r => !r.err);
      const bad = rows.filter(r => r.kind === 'new' && r.on && !(v32Num(r.pct) >= 0));
      if (bad.length) { showToast('Falta el recargo de ' + bad.length + ' producto' + (bad.length === 1 ? '' : 's') + ' nuevo' + (bad.length === 1 ? '' : 's') + ' (' + bad[0].name + ')', true); document.getElementById('v32Row' + bad[0].i)?.scrollIntoView({ block: 'center' }); return; }
      const badPct = rows.filter(r => r.pctTouched && String(r.pct).trim() && !(v32Num(r.pct) >= 0 && v32Num(r.pct) < 1000));
      if (badPct.length) { showToast('Hay un recargo que no es un número (' + (badPct[0].name || badPct[0].nombre) + ')', true); return; }
      const moves = Object.values(v32L.moveBrands).filter(Boolean);
      const touched = new Set(rows.filter(r => r.pid).map(r => r.pid));
      moves.forEach(s => products.filter(p => p.supplier === s.from && p.category === s.cat && v32Norm(p.brand) === v32Norm(s.brand)).forEach(p => touched.add(String(p.code))));
      if (!v32Folder(sup) && !confirm(`"${sup}" no es un proveedor de la caja. ¿Crearlo nuevo y aplicar la lista?`)) return;
      const stockMode = v32L.mode === 'stock';
      // v33: la misma listita pegada dos veces sumaría el stock dos veces: se pregunta.
      const sig = stockMode ? String(v32L.text || '').replace(/\s+/g, ' ').trim() : '';
      if (stockMode && sig) {
        let last = null; try { last = JSON.parse(localStorage.getItem('paso_pos_last_stock_list') || 'null'); } catch (e) {}
        if (last && last.sig === sig && Date.now() - Number(last.at || 0) < 36 * 3600000 && !confirm(`Esta misma listita ya se aplicó ${new Date(last.at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.\n\nSi la aplicás otra vez, el stock se suma de nuevo.\n\n¿Sumarla otra vez?`)) return;
      }
      if (stockMode && v32PendingOrders(sup).length && !confirm(`Hay un pedido en camino de ${sup}.\n\nSi esta mercadería es la de ese pedido, cancelá y recibila desde el pedido (si no, el stock se suma dos veces).\n\n¿Es mercadería que llegó POR FUERA del pedido y querés sumarla igual?`)) return;
      const newRows = rows.filter(r => r.kind === 'new' && r.on);
      const reserved = new Set();
      newRows.forEach(r => {
        let c = r.codigo && !v32FindCI(r.codigo) && !reserved.has(r.codigo.toLowerCase()) ? r.codigo : '';
        if (!c) { do { c = v32NewCode(); } while (reserved.has(c.toLowerCase())); }
        reserved.add(c.toLowerCase());
        r.newCode = c;
      });
      v32Snapshot(`${stockMode ? 'mercadería' : 'lista'} de ${sup} (${src})`, Array.from(touched), newRows.map(r => r.newCode));
      const undoEntry = catalogUndoStack[catalogUndoStack.length - 1];
      const stockAdds = [];
      let nUnits = 0;
      const now = v32Today();
      const srcLabel = src === 'lista' ? 'lista de ' + sup : src + ' de ' + sup;
      v32EnsureFolder(sup);
      let nPrices = 0, nSame = 0, nOffers = 0;
      const recordFrom = (p, r) => {
        p.supplierNames = v32UpsertBy(p.supplierNames, x => x.sup, { sup, name: r.prov || r.nombre });
        p.offers = v32UpsertBy(p.offers, x => x.sup, { sup, unitCost: r.cost, date: now, src });
      };
      // v33 · 📥 Agregar mercadería: lo que ya está en la caja SUMA stock (nunca se reemplaza).
      if (stockMode) rows.forEach(r => {
        if (r.kind === 'new' || !(r.qty > 0)) return;
        const p = v32Find(r.pid); if (!p) return;
        if (r.kind === 'upd' && !r.on) return;
        p.stock = Math.max(0, Number(p.stock || 0)) + r.qty;
        recordStockMovement(p.code, r.qty, 'agregar mercadería (' + srcLabel + ')');
        if (p.stock > Number(p.minStock || 0)) p.alertedLow = false;
        p.updatedAt = Date.now();
        stockAdds.push({ code: String(p.code), qty: r.qty }); nUnits += r.qty;
      });
      rows.forEach(r => {
        if (r.kind === 'new') return;
        const p = v32Find(r.pid); if (!p) return;
        if (r.kind === 'offer' && !r.move) { recordFrom(p, r); nOffers++; p.updatedAt = Date.now(); return; }
        if (r.kind === 'upd' && !r.on) return;
        const oldPrice = Number(p.price || 0), oldCost = Number(p.purchaseCost || 0);
        if (r.kind === 'offer' && r.move) {
          p.supplier = sup;
          v32EnsureFolder(sup, p.category);
          if (p.brand) v32AddBrand(sup, p.category, p.brand);
        }
        recordFrom(p, r);
        if (!p.brand && r.marca && p.supplier === sup) p.brand = v32AddBrand(sup, p.category, r.marca);   // la lista trae la marca que faltaba
        if (Math.abs(r.cost - oldCost) > 0.004) {
          p.costHistory = v32Arr(p.costHistory);
          p.costHistory.push({ cost: r.cost, date: now, source: srcLabel, previousCost: oldCost });
          p.purchaseCost = r.cost;
        }
        p.costAt = now; p.costSrc = src;
        if (r.bulto > 1) p.packUnits = r.bulto; else if (r.bultoGiven) delete p.packUnits;
        const c = v32RowCalc({ ...r, pid: p.code, cost: Number(p.purchaseCost) });
        c.oldCost = oldCost;
        const pct = c.pct;
        if (Number.isFinite(pct) && pct >= 0) {
          const place = v32PlaceMarkup(p.supplier, p.category, p.brand);
          if (r.pctTouched) {
            if (place && Math.abs(place.pct - pct) < 0.05) delete p.markup; else p.markup = v32R1(pct);
            delete p.markupAuto;
          } else if (!place && !v32Has(p.markup) && (r.from === 'actual' || r.from === 'lista')) p.markupAuto = v32R4(pct);
          // mismo cálculo que se mostró en la revisión
          p.price = (!r.pctTouched && (r.from === 'actual' || r.from === 'auto') && Math.abs(r.cost - oldCost) < 0.005) ? oldPrice : v32Price(p.purchaseCost, pct);
        }
        p.updatedAt = Date.now();
        if (Number(p.price) !== oldPrice) nPrices++; else nSame++;
      });
      newRows.forEach(r => {
        const cat = r.rubro || 'General';
        v32EnsureFolder(sup, cat);
        const brand = r.marca ? v32AddBrand(sup, cat, r.marca) : '';
        const pct = v32Num(r.pct);
        const price = v32Price(r.cost, pct);
        const noBarcode = r.newCode !== r.codigo;
        const p = {
          code: r.newCode, name: r.name || r.nombre, supplier: sup, category: cat, price, purchaseCost: r.cost,
          costHistory: [{ cost: r.cost, date: now, source: srcLabel, previousCost: 0 }],
          stock: stockMode && r.qty > 0 ? r.qty : 0, minStock: stockMode && !noBarcode ? 5 : 0, alertedLow: false, expiryDate: '', timedDiscount: null,
          supplierNames: [{ sup, name: r.prov || r.nombre }], offers: [{ sup, unitCost: r.cost, date: now, src }],
          costAt: now, costSrc: src, labelPrice: noBarcode ? price : 0, updatedAt: Date.now()
        };
        if (brand) p.brand = brand;
        if (r.bulto > 1) p.packUnits = r.bulto;
        const place = v32PlaceMarkup(sup, cat, brand);
        if (place) { if (Math.abs(place.pct - pct) >= 0.05) p.markup = v32R1(pct); }
        else p.markupAuto = v32R4(pct);
        if (noBarcode) p.noBarcode = true;
        products.push(p);
        if (p.stock > 0) { recordStockMovement(p.code, p.stock, 'agregar mercadería (' + srcLabel + ')'); stockAdds.push({ code: String(p.code), qty: p.stock }); nUnits += p.stock; }
        deletedProductCodes = deletedProductCodes.filter(x => String(x && typeof x === 'object' ? x.code : x) !== String(p.code));
      });
      let nMoved = 0;
      moves.forEach(s => { nMoved += v32MoveBrand(s.from, s.cat, s.brand, sup, false); });
      saveData(KEYS.DELETED_PRODUCTS, deletedProductCodes);
      syncFoldersFromProducts();
      saveData(KEYS.PRODUCTS, products); saveData(KEYS.FOLDERS, folders);
      pushToCloud();
      const nWait = newRows.filter(r => r.newCode !== r.codigo).length;
      if (undoEntry && undoEntry.v32 && stockAdds.length) undoEntry.v32.stockAdds = stockAdds;
      if (stockMode && sig) { try { localStorage.setItem('paso_pos_last_stock_list', JSON.stringify({ sig, at: Date.now() })); } catch (e) {} }
      recordAuditEvent(stockMode ? 'MERCADERIA_AGREGADA' : 'LISTA_PROVEEDOR', `${sup} (${src}): ${stockMode ? nUnits + ' unidades al stock en ' + stockAdds.length + ' productos, ' : ''}${nPrices} precios nuevos, ${newRows.length} productos nuevos${nMoved ? ', ' + nMoved + ' pasados de proveedor' : ''}`);
      renderFoldersAndProducts();
      try { updateCashierBadges(); } catch (e) {}
      const labels = (typeof pendingLabelProducts === 'function') ? pendingLabelProducts().length : nPrices;
      v32L.step = 'done';
      v32L.doneHtml = `<div style="text-align:center; font-size:2rem;">✅</div>
        <h3 style="text-align:center; margin:4px 0 12px;">${stockMode ? 'Mercadería de ' + escapeHtml(sup) + ' agregada' : 'Lista de ' + escapeHtml(sup) + ' aplicada'}</h3>
        <div class="mob-card" style="line-height:1.6;">
          ${stockMode ? `📦 <b>${nUnits}</b> unidades sumadas al stock en <b>${stockAdds.length}</b> productos<br>` : ''}
          💲 <b>${nPrices}</b> precios nuevos${nSame ? ` · ${nSame} siguieron igual` : ''}<br>
          🆕 <b>${newRows.length}</b> productos nuevos${nWait ? ` · <b>${nWait}</b> esperando código de barras` : ''}<br>
          ${nOffers ? `🔄 ${nOffers} precios de otro proveedor anotados para comparar<br>` : ''}
          ${nMoved ? `🚚 ${nMoved} productos pasaron a ${escapeHtml(sup)}<br>` : ''}
          🏷️ Etiquetas pendientes para la cajera: <b>${labels}</b>
        </div>
        ${nWait ? '<p class="pm-sub" style="margin-top:10px;">Cuando llegue la mercadería, escaneá cada producto nuevo en Productos y Stock (📷 o el buscador) y elegí cuál es: queda unido para siempre.</p>' : ''}
        <p class="pm-sub" style="margin-top:8px;">Si algo salió mal: Más herramientas → ↩ Deshacer. Y contale a Claude en el chat cómo salió, para la racha.</p>
        <button class="btn btn-green btn-lg" type="button" id="v32DoneClose" style="width:100%; margin-top:10px;">Listo</button>`;
      v32RenderList();
    }

    /* ---------- 🔗 Productos esperando código de barras ---------- */
    function v32Waiting() { return products.filter(p => p && p.noBarcode); }
    function v32Tomb(code) {
      deletedProductCodes = [...deletedProductCodes.filter(x => String(x && typeof x === 'object' ? x.code : x) !== String(code)), { code: String(code), deletedAt: Date.now() }];
    }
    function v32LinkBarcode(provCode, realCode, by, quiet) {
      const p = v32Find(provCode);
      const real = String(realCode || '').trim();
      if (!p || !p.noBarcode) { showToast('Ese producto ya tiene código', true); return false; }
      if (!real || /\s/.test(real)) { showToast('Código no válido', true); return false; }
      const old = String(p.code);
      const other = v32FindCI(real);
      if (other && other.noBarcode) { showToast(`El código ${real} no es válido`, true); return false; }
      if (other) {
        // El código ya se cargó por otro lado (carga rápida, planilla…): se pueden juntar en uno solo.
        if (by === 'cajera') { showToast(`El código ${real} ya está cargado como "${other.name}". Avisale al dueño.`, true); return false; }
        if (!confirm(`El código ${real} ya es de "${other.name}" (lo cargaron aparte).\n\n¿Juntarlos en uno solo? Queda "${p.name}" con ese código, el precio, el costo, el recargo y el proveedor de la lista, y el stock y las ventas que ya tenía. El repetido se borra.`)) return false;
        v32MergeInto(p, other);
      } else {
        p.code = real;
        delete p.noBarcode;
        p.labelPrice = 0;                       // aparece en 🏷️ Etiquetas nuevas, ya con su código de barras
        if (!(Number(p.minStock) > 0)) p.minStock = 5;
        p.linkedFrom = v32Arr(p.linkedFrom).concat([old]).slice(-5);
        p.updatedAt = Date.now();
        if (by === 'cajera') p.review = true;  // el dueño lo ve en Control del día → Para revisar hoy
      }
      const target = v32FindCI(real);
      v32Tomb(old);
      deletedProductCodes = deletedProductCodes.filter(x => String(x && typeof x === 'object' ? x.code : x) !== real);
      saveData(KEYS.DELETED_PRODUCTS, deletedProductCodes);
      // Combos y canjes que ya apuntaban al código provisorio siguen andando con el nuevo.
      try { let ch = false; combos.forEach(c => v32Arr(c && c.items).forEach(it => { if (String(it.code) === old) { it.code = target.code; ch = true; } })); if (ch) saveData(KEYS.COMBOS, combos); } catch (e) {}
      try { let ch = false; rewards.forEach(r => { if (r && String(r.productCode) === old) { r.productCode = target.code; ch = true; } }); if (ch) saveData(KEYS.REWARDS, rewards); } catch (e) {}
      try { selectedCodes.delete(old); } catch (e) {}
      try { pmSel.delete(old); } catch (e) {}
      // Las fotos completas de "Deshacer" todavía tienen el código viejo: no se pueden usar sin desarmar la unión.
      catalogUndoStack = catalogUndoStack.filter(x => x.v32 || x.priceOnly);
      updateUndoButtonUI();
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      recordAuditEvent('CODIGO_UNIDO', `${target.name} → ${real}${other ? ' (juntado con el que ya estaba)' : ''}${by === 'cajera' ? ' (desde la caja)' : ''}`);
      if (by === 'cajera') notifyOwner(`🔗 Código unido desde la caja\n${target.name}\nCódigo: ${real} · ${formatMoney(target.price)}\n\nRevisalo en Admin → Control del día (Para revisar hoy).`);
      if (!quiet) { try { renderFoldersAndProducts(); } catch (e) {} }
      try { updateCashierBadges(); } catch (e) {}
      showToast(`✓ "${target.name}" ya tiene su código`);
      return true;
    }
    // Junta el producto de la lista (p, sin código) con el que ya estaba cargado con ese código (other).
    function v32MergeInto(p, other) {
      const keepStock = other.stock, keepCode = other.code;
      ['name', 'supplier', 'category', 'price', 'purchaseCost', 'costAt', 'costSrc'].forEach(k => { if (p[k] !== undefined && p[k] !== '') other[k] = p[k]; });
      ['brand', 'packUnits', 'markup', 'markupAuto'].forEach(k => { if (p[k] !== undefined) other[k] = p[k]; });
      other.costHistory = v32Arr(other.costHistory).concat(v32Arr(p.costHistory));
      other.supplierNames = v32Arr(other.supplierNames).filter(x => !v32Arr(p.supplierNames).some(y => y.sup === x.sup)).concat(v32Arr(p.supplierNames));
      other.offers = v32Arr(other.offers).filter(x => !v32Arr(p.offers).some(y => y.sup === x.sup)).concat(v32Arr(p.offers));
      other.linkedFrom = v32Arr(other.linkedFrom).concat([String(p.code)]).slice(-5);
      // v33: el stock del que esperaba código se SUMA al del que ya estaba (antes se perdía).
      const extra = Math.max(0, Number(p.stock || 0));
      other.code = keepCode; other.stock = Math.max(0, Number(keepStock || 0)) + extra;
      if (extra > 0) recordStockMovement(other.code, extra, 'unión de código');
      if (!(Number(other.minStock) > 0)) other.minStock = 5;
      other.updatedAt = Date.now();
      products = products.filter(x => x !== p);
    }
    // Si otro equipo vuelve a subir un producto que ya se unió con su código, se descarta (y se vuelve a borrar en la nube).
    if (typeof applyMutable === 'function') {
      const _v32ApplyMutable = applyMutable;
      applyMutable = function (name, data, ctx) {
        const again = [];
        if (name === 'products' && data && typeof data === 'object') {
          const linked = new Set();
          products.forEach(p => v32Arr(p && p.linkedFrom).forEach(c => linked.add(fbKey(String(c)))));
          if (linked.size) Object.keys(data).forEach(k => { const rec = data[k]; if (rec && !rec.deleted && !rec.reusedCode && linked.has(k)) { data[k] = { deleted: true, _u: rec._u }; again.push(k); } });
        }
        const r = _v32ApplyMutable.apply(this, arguments);
        if (again.length) {
          const snap = snapOf('products');
          again.forEach(k => { snap[k] = 'otra-vez'; });
          setTimeout(() => { try { pushToCloud(); } catch (e) {} }, 0);
        }
        return r;
      };
    }
    // Ventana para elegir cuál de los que esperan código es el que se escaneó.
    // by = 'dueño' (Admin) o 'cajera' (caja, solo con el permiso prendido). onNew = cargarlo como producto nuevo.
    function v32OpenLinkPicker(code, by, onNew) {
      const real = String(code || '').trim();
      openPasoModal('v32LinkModal', '🔗 Producto no cargado', `
        <p style="font-size:0.9rem; margin-bottom:6px;">El código <b>${escapeHtml(real)}</b> no está en la caja.</p>
        <p class="pm-sub" style="margin-bottom:8px;">¿Es uno de los productos nuevos que esperan su código? Escribí parte del nombre que dice el paquete.</p>
        <input class="input-ctrl" id="v32LinkQ" placeholder="Ej: papa lay chimi" autocomplete="off" style="font-size:1.05rem;"/>
        <div id="v32LinkRes" style="margin-top:8px; max-height:44vh; overflow-y:auto;"></div>
        <div style="display:flex; gap:8px; margin-top:10px; flex-wrap:wrap;">
          ${onNew ? '<button class="btn" type="button" id="v32LinkNew" style="flex:1;">No está: cargarlo nuevo</button>' : ''}
          <button class="btn" type="button" id="v32LinkCancel">Cancelar</button>
        </div>`, 480);
      const res = document.getElementById('v32LinkRes');
      const draw = () => {
        const q = v32Norm(document.getElementById('v32LinkQ')?.value || '');
        const words = q.split(' ').filter(Boolean);
        const list = v32Waiting().filter(p => { const n = v32Norm(p.name + ' ' + (p.brand || '')); return words.every(w => n.includes(w) || n.split(' ').some(x => x.startsWith(w))); })
          .sort((a, b) => String(a.name).localeCompare(String(b.name), 'es')).slice(0, 12);
        res.innerHTML = list.length ? list.map(p => `<button class="btn" type="button" data-code="${escapeHtml(String(p.code))}" style="display:block; width:100%; text-align:left; margin-bottom:6px; padding:10px;"><b>${escapeHtml(p.name)}</b><div class="pm-sub">${escapeHtml(p.supplier)}${p.brand ? ' · ' + escapeHtml(p.brand) : ''} · <b style="color:#fbbf24;">${formatMoney(p.price)}</b></div></button>`).join('')
          : '<div class="pm-sub">No hay ninguno con ese nombre esperando código.</div>';
      };
      draw();
      document.getElementById('v32LinkQ').addEventListener('input', draw);
      res.addEventListener('click', e => {
        const b = e.target.closest('button[data-code]'); if (!b) return;
        const p = v32Find(b.dataset.code); if (!p) return;
        setPasoModalBody('v32LinkModal', `<p style="font-size:0.95rem; margin-bottom:6px;">¿Es este producto?</p>
          <div class="mob-card"><div style="font-size:1.1rem; font-weight:700;">${escapeHtml(p.name)}</div><div class="pm-sub">${escapeHtml(p.supplier)}${p.brand ? ' · ' + escapeHtml(p.brand) : ''}</div>
          <div style="font-size:1.4rem; font-weight:800; color:#fbbf24; margin-top:4px;">${formatMoney(p.price)}</div><div class="pm-sub">código ${escapeHtml(real)}</div></div>
          <p class="pm-sub" style="margin:8px 0;">Fijate que el nombre y el tamaño coincidan con el paquete.</p>
          <div style="display:flex; gap:8px;"><button class="btn btn-green btn-lg" type="button" id="v32LinkYes" style="flex:1;">Sí, es este</button><button class="btn" type="button" id="v32LinkNo">No, volver</button></div>`);
        document.getElementById('v32LinkYes').addEventListener('click', () => {
          if (v32LinkBarcode(p.code, real, by)) {
            closePasoModal('v32LinkModal');
            if (by === 'cajera') { try { addToCart(real); } catch (e) {} }
          }
        });
        document.getElementById('v32LinkNo').addEventListener('click', () => v32OpenLinkPicker(real, by, onNew));
      });
      document.getElementById('v32LinkNew')?.addEventListener('click', () => { closePasoModal('v32LinkModal'); onNew(real); });
      document.getElementById('v32LinkCancel').addEventListener('click', () => { closePasoModal('v32LinkModal'); try { if (by === 'cajera') focusScanner(); } catch (e) {} });
      setTimeout(() => document.getElementById('v32LinkQ')?.focus(), 80);
    }
    // Desde la ventana del producto: escribir o escanear el código.
    function v32OpenLinkFor(provCode) {
      const p = v32Find(provCode); if (!p) return;
      openPasoModal('v32LinkOneModal', '🔗 Unir código', `
        <div style="font-weight:700;">${escapeHtml(p.name)}</div><div class="pm-sub" style="margin-bottom:8px;">${formatMoney(p.price)}</div>
        <div style="display:flex; gap:6px;"><input class="input-ctrl" id="v32LinkOneCode" inputmode="numeric" placeholder="Escaneá o escribí el código" style="flex:1;"/>
        <button class="btn btn-amber" type="button" id="v32LinkOneCam">📷</button></div>
        <button class="btn btn-green" type="button" id="v32LinkOneOk" style="width:100%; margin-top:10px;">Unir</button>`, 420);
      const go = () => { if (v32LinkBarcode(p.code, document.getElementById('v32LinkOneCode').value, 'dueño')) { closePasoModal('v32LinkOneModal'); try { pmCloseEdit(); } catch (e) {} } };
      document.getElementById('v32LinkOneOk').addEventListener('click', go);
      document.getElementById('v32LinkOneCode').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      document.getElementById('v32LinkOneCam').addEventListener('click', () => pmScanCamera(c => { document.getElementById('v32LinkOneCode').value = c; go(); }));
      setTimeout(() => document.getElementById('v32LinkOneCode')?.focus(), 80);
    }
    // Admin: al escanear algo que no está, primero se ofrecen los que esperan código.
    function v32AdminUnknown(code, fallback) {
      if (v32Waiting().length) { v32OpenLinkPicker(code, 'dueño', c => pmOpenNew(c)); return; }
      fallback();
    }
    if (typeof pmScanToSearch === 'function') {
      pmScanToSearch = function () {
        pmScanCamera(code => {
          const p = pmFindByCode(code);
          if (p) { pmOpenEdit(p.code); return; }
          v32AdminUnknown(code, () => { if (confirm('El código ' + code + ' no está cargado. ¿Cargar un producto nuevo con ese código?')) pmOpenNew(code); });
        });
      };
    }
    if (typeof pmSearchEnter === 'function') {
      const _v32SearchEnter = pmSearchEnter;
      pmSearchEnter = function () {
        const v = String(document.getElementById('pmSearch')?.value || '').trim();
        if (/^\d{6,}$/.test(v) && !pmFindByCode(v) && v32Waiting().length) { v32OpenLinkPicker(v, 'dueño', c => pmOpenNew(c)); return; }
        return _v32SearchEnter.apply(this, arguments);
      };
    }
    if (typeof pmLoadFind === 'function') {
      const _v32LoadFind = pmLoadFind;
      pmLoadFind = function () {
        const q = String(document.getElementById('pmLoadCode')?.value || '').trim();
        if (/^\d{6,}$/.test(q) && !pmFindByCode(q) && v32Waiting().length) {
          v32OpenLinkPicker(q, 'dueño', c => pmOpenNew(c));
          return;
        }
        return _v32LoadFind.apply(this, arguments);
      };
    }
    // Caja: un producto que espera código no se puede vender todavía.
    if (typeof addToCart === 'function') {
      const _v32AddToCart = addToCart;
      addToCart = function (code) {
        const p = v32FindCI(String(code == null ? '' : code).trim());
        if (p && p.noBarcode) { playBeep(false); showToast(secCfg().cajeraUneCodigos ? `"${p.name}" todavía no tiene código. Escaneá el paquete para unirlo.` : `"${p.name}" todavía no tiene código de barras: no se puede cobrar. Avisale al dueño.`, true); return; }
        return _v32AddToCart.apply(this, arguments);
      };
    }
    // La cámara del celu en la caja suma al carrito por su cuenta: mismo control.
    if (typeof handleCameraBarcodeScan === 'function') {
      const _v32CamScan = handleCameraBarcodeScan;
      handleCameraBarcodeScan = function (raw) {
        const p = v32FindCI(String(raw == null ? '' : raw).trim());
        if (p && p.noBarcode) { playBeep(false); showToast(`"${p.name}" todavía no tiene código de barras: no se puede cobrar.`, true); return; }
        return _v32CamScan.apply(this, arguments);
      };
    }
    // Sin etiquetas con el código provisorio (SC…).
    if (typeof openLabelPrintModal === 'function') {
      const _v32LabelModal = openLabelPrintModal;
      openLabelPrintModal = function (code) {
        const p = v32Find(code);
        if (p && p.noBarcode) { showToast('Primero uní el código de barras (escaneando el paquete). Después sale la etiqueta.', true); return; }
        return _v32LabelModal.apply(this, arguments);
      };
    }
    // Cargar productos → Escanear uno por uno: si el código no está y hay productos esperando código, se ofrecen primero.
    if (typeof loaderLookup === 'function') {
      const _v32LoaderLookup = loaderLookup;
      loaderLookup = function () {
        const code = String(document.getElementById('ldCode')?.value || '').trim();
        if (code && !v32FindCI(code) && v32Waiting().length) {
          v32OpenLinkPicker(code, 'dueño', () => _v32LoaderLookup());
          return;
        }
        return _v32LoaderLookup.apply(this, arguments);
      };
    }
    // Ventas en papel: tampoco (primero se une el código, así la venta queda con el código de verdad).
    if (typeof paperAdd === 'function') {
      const _v32PaperAdd = paperAdd;
      paperAdd = function (code) {
        const p = v32Find(code);
        if (p && p.noBarcode) { showToast(`"${p.name}" todavía no tiene código: unilo primero (escaneando el paquete en Productos y Stock).`, true); return; }
        return _v32PaperAdd.apply(this, arguments);
      };
    }
    // Caja: si el dueño lo permitió, al escanear algo que no está se ofrecen primero los que esperan código.
    if (typeof openQuickNewBarcodeModal === 'function') {
      const _v32QuickNew = openQuickNewBarcodeModal;
      openQuickNewBarcodeModal = function (rawCode) {
        const clean = String(rawCode || '').trim();
        if (clean && secCfg().cajeraUneCodigos && v32Waiting().length) {
          v32OpenLinkPicker(clean, 'cajera', c => _v32QuickNew(c));
          return;
        }
        return _v32QuickNew.apply(this, arguments);
      };
    }
    // Las etiquetas de un producto sin código se imprimen recién cuando lo tiene.
    if (typeof pendingLabelProducts === 'function') {
      const _v32PendingLabels = pendingLabelProducts;
      pendingLabelProducts = function () { return _v32PendingLabels.apply(this, arguments).filter(p => !p.noBarcode); };
    }
    // Permiso para la cajera: Admin → Seguridad.
    if (typeof securityHtml === 'function') {
      const _v32SecHtml = securityHtml;
      securityHtml = function () {
        const on = Boolean(secCfg().cajeraUneCodigos);
        const n = v32Waiting().length;
        return _v32SecHtml.apply(this, arguments) + `<div class="mob-card" id="v32SecLink" style="margin-top:12px;">
          <strong>🔗 La cajera puede unir códigos</strong>
          <div class="pm-sub" style="margin:4px 0 8px; line-height:1.45;">Para cuando no estás: si llega mercadería nueva cargada desde una lista (sin código de barras), la cajera la escanea, busca el nombre y confirma. Lo que une te queda en Control del día → Para revisar hoy. ${n ? `Ahora hay <b>${n}</b> esperando código.` : 'Ahora no hay ninguno esperando código.'}</div>
          <label style="display:flex; gap:8px; align-items:center;"><input type="checkbox" id="v32SecLinkChk" ${on ? 'checked' : ''} onchange="v32SetCajeraLink(this.checked)" style="width:20px; height:20px;"/> ${on ? 'Prendido' : 'Apagado'}</label>
        </div>`;
      };
    }
    function v32SetCajeraLink(on) {
      config.sec = { ...secCfg(), cajeraUneCodigos: Boolean(on) };
      saveData(KEYS.CONFIG, config);
      recordAuditEvent('PERMISO_UNIR_CODIGOS', on ? 'La cajera puede unir códigos' : 'La cajera ya no puede unir códigos');
      try { pushToCloud(); } catch (e) {}
      showToast(on ? '✓ La cajera puede unir códigos' : 'Listo: solo vos unís los códigos');
      try { renderSecurityModal(); } catch (e) {}
    }

    /* ---------- Reposición en bultos completos ---------- */
    if (typeof buildRestockRecommendations === 'function') {
      const _v32BuildRestock = buildRestockRecommendations;
      buildRestockRecommendations = function () {
        const res = _v32BuildRestock.apply(this, arguments);
        (res.rows || []).forEach(r => {
          const p = v32Find(r.code);
          const pack = p ? Math.floor(Number(p.packUnits || 0)) : 0;
          if (pack > 1 && r.suggested > 0) {
            r.unitsAsked = r.suggested;
            r.suggested = Math.ceil(r.suggested / pack) * pack;
            r.pack = pack;
            r.basis = (r.basis || '') + ` · en bultos de ${pack}`;
          }
        });
        return res;
      };
    }
    function v32PackHint(inp) {
      const p = v32Find(inp.dataset.code);
      const pack = p ? Math.floor(Number(p.packUnits || 0)) : 0;
      let span = inp.parentElement && inp.parentElement.querySelector('.v32-bultos[data-code="' + CSS.escape(String(inp.dataset.code)) + '"]');
      if (!(pack > 1)) { if (span) span.remove(); return; }
      if (!span) { span = document.createElement('span'); span.className = 'v32-bultos pm-sub'; span.dataset.code = inp.dataset.code; inp.insertAdjacentElement('afterend', span); }
      const q = Math.max(0, Math.floor(Number(inp.value || 0)));
      const b = q / pack;
      span.textContent = q ? (Number.isInteger(b) ? `= ${b} ${b === 1 ? 'bulto' : 'bultos'} ×${pack}` : `≈ ${v32R1(b)} bultos ×${pack}`) : `bulto ×${pack}`;
    }
    function v32DecorateRestock(sel) {
      document.querySelectorAll(sel).forEach(inp => {
        v32PackHint(inp);
        if (!inp.dataset.v32) { inp.dataset.v32 = '1'; inp.addEventListener('input', () => v32PackHint(inp)); }
      });
    }
    if (typeof renderRestockSuggestions === 'function') {
      const _v32RenderRestock = renderRestockSuggestions;
      renderRestockSuggestions = function () { const r = _v32RenderRestock.apply(this, arguments); try { v32DecorateRestock('#restockSupplierGroups .restock-qty-input'); } catch (e) {} return r; };
    }
    if (typeof renderMobileOrders === 'function') {
      const _v32RenderMobOrders = renderMobileOrders;
      renderMobileOrders = function () { const r = _v32RenderMobOrders.apply(this, arguments); try { v32DecorateRestock('#mobOrdersList .mob-restock-qty'); } catch (e) {} return r; };
    }
    // En el mensaje al proveedor: "12 unidades (2 bultos)".
    function v32PackLine(line) {
      return String(line).replace(/^(•\s*)(.+): (\d+) unidades$/, (all, dot, name, n) => {
        const p = products.find(x => x.name === name && Number(x.packUnits) > 1);
        const q = Number(n);
        if (!p || q % Number(p.packUnits) !== 0) return all;
        const b = q / Number(p.packUnits);
        return `${dot}${name}: ${q} unidades (${b} ${b === 1 ? 'bulto' : 'bultos'})`;
      });
    }
    if (typeof supplierMessageFor === 'function') {
      const _v32SupMsg = supplierMessageFor;
      supplierMessageFor = function (lines) {
        let l = lines;
        if (Array.isArray(l)) l = l.map(v32PackLine);
        else if (typeof l === 'string') l = l.split('\n').map(v32PackLine).join('\n');
        return _v32SupMsg.call(this, l);
      };
    }

    /* ---------- 🕰️ Aviso de costos viejos (Control del día) ---------- */
    function v32LastCostAt(p) {
      let t = p.costAt ? Date.parse(p.costAt) : 0;
      v32Arr(p.costHistory).forEach(h => { const x = Date.parse(h && h.date); if (x > t) t = x; });
      if (!(t > 0)) t = Date.parse(secCfg().v32Since || '') || 0;   // costos cargados sin fecha: desde que se instaló la v32
      return Number.isFinite(t) ? t : 0;
    }
    // La primera vez que arranca la v32 se anota la fecha (sirve de punto de partida para los costos sin fecha).
    setTimeout(() => {
      try {
        if (!secCfg().v32Since) { config.sec = { ...secCfg(), v32Since: new Date().toISOString() }; saveData(KEYS.CONFIG, config); }
      } catch (e) {}
    }, 4000);
    function v32StaleSuppliers() {
      const days = v32StaleDays();
      const by = new Map();
      products.forEach(p => {
        if (!p || !(Number(p.purchaseCost) > 0)) return;
        const t = v32LastCostAt(p);
        if (!t) return;
        const s = p.supplier || 'Sin Proveedor';
        by.set(s, Math.max(by.get(s) || 0, t));
      });
      const now = Date.now();
      return Array.from(by.entries()).map(([sup, t]) => ({ sup, days: Math.floor((now - t) / 86400000) })).filter(x => x.days >= days).sort((a, b) => b.days - a.days);
    }
    function renderStaleCostsDaily() {
      const body = document.getElementById('dailyBody');
      if (!body) return;
      let host = document.getElementById('dailyStaleCosts');
      if (!host) {
        host = document.createElement('div'); host.id = 'dailyStaleCosts';
        const ref = document.getElementById('dailyReview');
        if (ref) ref.insertAdjacentElement('afterend', host); else body.appendChild(host);
      }
      const list = v32StaleSuppliers();
      const wait = v32Waiting();
      let html = '';
      if (list.length) {
        html += `<div class="mob-card" style="border-color:#a16207;"><strong style="color:#fbbf24;">🕰️ Costos viejos (${list.length})</strong>
          <div class="pm-sub" style="margin:4px 0 6px;">Hace ${v32StaleDays()} días o más que no se carga una lista ni una factura de:</div>
          ${list.map(x => `<div style="display:flex; justify-content:space-between; gap:8px; padding:5px 0; border-top:1px solid #27272a; font-size:0.86rem;"><span>${escapeHtml(x.sup)}</span><span style="color:#fbbf24;">hace ${x.days} días</span></div>`).join('')}
          <div class="pm-sub" style="margin-top:6px;">Pedile la lista nueva o mandale a Claude la foto de la última factura. Los días se cambian en Productos y Stock → 📄 Lista del proveedor → ⚙️.</div></div>`;
      }
      if (wait.length) {
        html += `<div class="mob-card" style="border-color:#0369a1;"><strong style="color:#38bdf8;">🔗 Esperando código de barras (${wait.length})</strong>
          <div class="pm-sub" style="margin-top:4px;">${wait.slice(0, 6).map(p => escapeHtml(p.name)).join(' · ')}${wait.length > 6 ? ' y ' + (wait.length - 6) + ' más' : ''}. Cuando lleguen, escanealos en Productos y Stock.</div></div>`;
      }
      host.innerHTML = html;
    }
    if (typeof renderDailyTab === 'function') {
      const _v32RenderDaily = renderDailyTab;
      renderDailyTab = function () { const r = _v32RenderDaily.apply(this, arguments); try { renderStaleCostsDaily(); } catch (e) { console.error(e); } return r; };
    }

    /* ---------- ⬇ Descargar lista completa (.xlsx) ---------- */
    function v32DownloadCatalog() {
      try {
        const fmtD = iso => { const t = Date.parse(iso); return t ? new Date(t).toLocaleDateString('es-AR') : ''; };
        const rows = products.slice().sort((a, b) => String(a.supplier).localeCompare(String(b.supplier), 'es') || String(a.category).localeCompare(String(b.category), 'es') || String(a.brand || '').localeCompare(String(b.brand || ''), 'es') || String(a.name).localeCompare(String(b.name), 'es')).map(p => {
          const m = v32MarkupOf(p);
          const cost = Number(p.purchaseCost || 0);
          const pack = Number(p.packUnits) > 1 ? Number(p.packUnits) : '';
          const sn = v32Arr(p.supplierNames).find(s => s.sup === p.supplier);
          const others = v32Arr(p.offers).filter(o => o.sup !== p.supplier).map(o => `${o.sup}: ${formatMoney(o.unitCost)} (${fmtD(o.date)})`).join(' · ');
          const waits = p.noBarcode ? 'sí (código provisorio)' : '';
          const lastT = v32LastCostAt(p);
          return [String(p.code), p.name, p.supplier || '', p.category || '', p.brand || '', Number(p.price || 0), cost || '',
            m && cost > 0 ? v32R1(m.pct) : '', m && cost > 0 ? ({ producto: 'propio (gancho)', marca: 'marca', carpeta: 'carpeta', auto: 'el que tenía', actual: 'el que tenía' }[m.from]) : '',
            pack, pack && cost ? Math.round(cost * pack * 100) / 100 : '', sn ? sn.name : '', lastT ? new Date(lastT).toLocaleDateString('es-AR') : '', p.costSrc || '', Number(p.stock || 0), others, waits];
        });
        const mk = [];
        folders.forEach(f => v32Arr(f.markups).forEach(m => mk.push([f.name, m.cat, m.brand || '(todo el rubro)', Number(m.pct)])));
        const blob = xlsxBuild([
          { name: 'Productos', cols: [18, 36, 18, 16, 14, 12, 12, 10, 14, 10, 12, 30, 14, 16, 8, 40, 18],
            header: ['Código de barras', 'Nombre', 'Proveedor', 'Rubro', 'Marca', 'Precio venta', 'Costo unidad', 'Recargo %', 'Recargo de', 'Unid. por bulto', 'Costo bulto', 'Nombre en la lista del proveedor', 'Último costo', 'Origen del costo', 'Stock', 'Otros proveedores', 'Esperando código'],
            rows, money: [5, 6, 10] },
          { name: 'Recargos por carpeta', cols: [22, 20, 20, 12], header: ['Proveedor', 'Rubro', 'Marca', 'Recargo %'], rows: mk }
        ]);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'Lista_completa_Paso_' + fileStamp() + '.xlsx';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        showToast('✓ Lista completa descargada (' + rows.length + ' productos)');
      } catch (e) { console.error(e); showToast('No se pudo armar la planilla', true); }
    }
    try { AUDIT_NAMES.LISTA_PROVEEDOR = 'Lista de proveedor aplicada'; AUDIT_NAMES.CODIGO_UNIDO = 'Código de barras unido'; AUDIT_NAMES.RECARGO_CARPETA = 'Recargo de carpeta'; AUDIT_NAMES.MARCA_A_OTRO_PROVEEDOR = 'Marca pasada a otro proveedor'; AUDIT_NAMES.PERMISO_UNIR_CODIGOS = 'Permiso para unir códigos'; } catch (e) {}

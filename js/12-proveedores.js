    /* =========================================================
       SUPPLIERS & SUBFOLDERS
       ========================================================= */
    function promptNewSupplier() {
      const name = prompt('Nombre del nuevo Proveedor (ej: Coca-Cola, Penti, Arcor):');
      if (!name || !name.trim()) return;
      const clean = name.trim();
      if (folders.some(f => f.name.toLowerCase() === clean.toLowerCase())) {
        showToast('Ese proveedor ya existe', true);
        return;
      }
      snapshotCatalogState(`crear proveedor "${clean}"`);
      folders.push({ name: clean, subfolders: ['General'] });
      saveData(KEYS.FOLDERS, folders);
      pushToCloud();
      activeFilter = { type: 'SUPPLIER', supplier: clean, category: '' };
      renderFoldersAndProducts();
      showToast(`✓ Proveedor "${clean}" creado`);
    }

    function promptNewSubfolder(supplierName) {
      const sub = prompt(`Nueva subcarpeta dentro de "${supplierName}" (ej: Bebidas, Snacks, Galletitas):`);
      if (!sub || !sub.trim()) return;
      const cleanSub = sub.trim();
      const supObj = folders.find(f => f.name === supplierName);
      if (!supObj) return;
      if (supObj.subfolders.some(s => s.toLowerCase() === cleanSub.toLowerCase())) {
        showToast('Esa subcarpeta ya existe en este proveedor', true);
        return;
      }
      snapshotCatalogState(`crear subcarpeta "${cleanSub}" en ${supplierName}`);
      supObj.subfolders.push(cleanSub);
      saveData(KEYS.FOLDERS, folders);
      pushToCloud();
      activeFilter = { type: 'SUPPLIER_CAT', supplier: supplierName, category: cleanSub };
      renderFoldersAndProducts();
      showToast(`✓ Subcarpeta "${cleanSub}" creada en ${supplierName}`);
    }

    function promptNewSubfolderFromForm() {
      const supName = document.getElementById('prodSupplierSelect').value;
      if (!supName) {
        showToast('Primero elegí o creá un proveedor', true);
        return;
      }
      promptNewSubfolder(supName);
    }

    function renameSupplier(oldName) {
      const next = prompt(`Renombrar proveedor "${oldName}" a:`, oldName);
      if (!next || !next.trim() || next.trim() === oldName) return;
      const clean = next.trim();
      if (folders.some(f => f.name.toLowerCase() === clean.toLowerCase())) {
        showToast('Ya existe otro proveedor con ese nombre', true);
        return;
      }
      snapshotCatalogState(`renombrar proveedor "${oldName}" a "${clean}"`);
      const supObj = folders.find(f => f.name === oldName);
      if (supObj) supObj.name = clean;
      products.forEach(p => {
        if (p.supplier === oldName) p.supplier = clean;
      });
      if (activeFilter.supplier === oldName) activeFilter.supplier = clean;

      saveData(KEYS.FOLDERS, folders);
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderFoldersAndProducts();
      showToast(`✓ Proveedor renombrado a "${clean}"`);
    }

    function deleteSupplier(supName) {
      const count = products.filter(p => p.supplier === supName).length;
      if (count > 0) {
        const ok = confirm(
          `El proveedor "${supName}" tiene ${count} producto(s).\n\n` +
          `• Aceptar: Borrar la carpeta del proveedor y mover sus productos a "Sin Proveedor".\n` +
          `• Cancelar: No hacer nada.`
        );
        if (!ok) return;
        products.forEach(p => {
          if (p.supplier === supName) p.supplier = 'Sin Proveedor';
        });
        syncFoldersFromProducts();
      } else {
        if (!confirm(`¿Eliminar el proveedor "${supName}"?`)) return;
      }

      snapshotCatalogState(`eliminar proveedor "${supName}"`);
      folders = folders.filter(f => f.name !== supName);
      if (activeFilter.supplier === supName) {
        activeFilter = { type: 'ALL', supplier: '', category: '' };
      }
      saveData(KEYS.FOLDERS, folders);
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderFoldersAndProducts();
      showToast(`Proveedor "${supName}" eliminado`);
    }

    function renameSubfolder(supName, oldSub) {
      const next = prompt(`Renombrar subcarpeta "${oldSub}" (en ${supName}) a:`, oldSub);
      if (!next || !next.trim() || next.trim() === oldSub) return;
      const clean = next.trim();
      const supObj = folders.find(f => f.name === supName);
      if (!supObj) return;
      if (supObj.subfolders.some(s => s.toLowerCase() === clean.toLowerCase())) {
        showToast('Ya existe una subcarpeta con ese nombre aquí', true);
        return;
      }
      snapshotCatalogState(`renombrar subcarpeta "${oldSub}" a "${clean}"`);
      supObj.subfolders = supObj.subfolders.map(s => (s === oldSub ? clean : s));
      products.forEach(p => {
        if (p.supplier === supName && p.category === oldSub) p.category = clean;
      });
      if (activeFilter.supplier === supName && activeFilter.category === oldSub) {
        activeFilter.category = clean;
      }
      saveData(KEYS.FOLDERS, folders);
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderFoldersAndProducts();
      showToast(`✓ Subcarpeta renombrada a "${clean}"`);
    }

    function deleteSubfolder(supName, subName) {
      const count = products.filter(p => p.supplier === supName && p.category === subName).length;
      if (count > 0) {
        const ok = confirm(
          `La subcarpeta "${subName}" tiene ${count} producto(s).\n\n` +
          `¿Eliminar la subcarpeta y dejar esos productos en "${supName} › General"?`
        );
        if (!ok) return;
        products.forEach(p => {
          if (p.supplier === supName && p.category === subName) p.category = 'General';
        });
      } else {
        if (!confirm(`¿Eliminar la subcarpeta "${subName}" de ${supName}?`)) return;
      }

      const supObj = folders.find(f => f.name === supName);
      snapshotCatalogState(`eliminar subcarpeta "${subName}" de ${supName}`);
      if (supObj) {
        supObj.subfolders = supObj.subfolders.filter(s => s !== subName);
        if (supObj.subfolders.length === 0) supObj.subfolders.push('General');
      }
      if (activeFilter.supplier === supName && activeFilter.category === subName) {
        activeFilter = { type: 'SUPPLIER', supplier: supName, category: '' };
      }
      saveData(KEYS.FOLDERS, folders);
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderFoldersAndProducts();
      showToast(`Subcarpeta "${subName}" eliminada`);
    }

    function getFilteredProducts() {
      const q = (document.getElementById('adminProductSearch')?.value || '').trim().toLowerCase();
      return products.filter(p => {
        if (activeFilter.type === 'LOW_STOCK' && !(Number(p.minStock || 0) > 0 && Number(p.stock) <= Number(p.minStock))) return false;
        if (activeFilter.type === 'EXPIRING' && !isProductExpiringSoon(p)) return false;
        if (activeFilter.type === 'SUPPLIER' && p.supplier !== activeFilter.supplier) return false;
        if (activeFilter.type === 'SUPPLIER_CAT' && (p.supplier !== activeFilter.supplier || p.category !== activeFilter.category)) return false;
        if (activeFilter.type === 'CATEGORY' && p.category !== activeFilter.category) return false;
        if (q && !stripAccents(p.name).includes(stripAccents(q)) && !stripAccents(p.code).includes(stripAccents(q))) return false;
        return true;
      });
    }

    function setFolderFilter(type, supplier = '', category = '') {
      activeFilter = { type, supplier, category };
      renderFoldersAndProducts();
    }

    function renderFoldersAndProducts() {
      renderLowStockIndicators();
      syncProductFormDropdowns();
      renderFoldersSidebar();
      renderAdminProducts();
    }

    function syncProductFormDropdowns() {
      const supSelect = document.getElementById('prodSupplierSelect');
      const subSelect = document.getElementById('prodSubfolderSelect');
      if (!supSelect || !subSelect) return;

      const prevSup = supSelect.value;
      const sortedFolders = [...folders].sort((a, b) => a.name.localeCompare(b.name));

      supSelect.innerHTML = sortedFolders.map(f => `<option value="${escapeHtml(f.name)}">${escapeHtml(f.name)}</option>`).join('');

      if ((activeFilter.type === 'SUPPLIER' || activeFilter.type === 'SUPPLIER_CAT') && activeFilter.supplier) {
        supSelect.value = activeFilter.supplier;
      } else if (prevSup && sortedFolders.some(f => f.name === prevSup)) {
        supSelect.value = prevSup;
      }

      populateSubfolderOptions();

      if (activeFilter.type === 'SUPPLIER_CAT' && activeFilter.category) {
        subSelect.value = activeFilter.category;
      }
    }

    function populateSubfolderOptions() {
      const supSelect = document.getElementById('prodSupplierSelect');
      const subSelect = document.getElementById('prodSubfolderSelect');
      if (!supSelect || !subSelect) return;

      const supObj = folders.find(f => f.name === supSelect.value);
      const subs = supObj && supObj.subfolders.length > 0 ? supObj.subfolders : ['General'];
      subSelect.innerHTML = subs.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    }

    function onSupplierSelectChange() {
      populateSubfolderOptions();
    }

    function toggleAllProductsListCollapse() {
      isAllProductsListCollapsed = !isAllProductsListCollapsed;
      renderFoldersSidebar();
      renderAdminProducts();
    }

    function toggleSuppliersTreeCollapse() {
      isSuppliersTreeCollapsed = !isSuppliersTreeCollapsed;
      renderFoldersSidebar();
    }

    function toggleSingleSupplierExpand(supName) {
      if (expandedSuppliers.has(supName)) {
        expandedSuppliers.delete(supName);
      } else {
        expandedSuppliers.add(supName);
      }
      renderFoldersSidebar();
    }

    function highlightSupplierDropdown() {
      const dd = document.getElementById('supplierSearchDropdown');
      if (!dd) return;
      const items = Array.from(dd.querySelectorAll('.search-item'));
      items.forEach((el, idx) => {
        if (idx === supplierDropdownActiveIndex) {
          el.style.background = '#27272a';
          el.scrollIntoView({ block: 'nearest' });
        } else {
          el.style.background = '';
        }
      });
    }

    function onSupplierSearchInput(val) {
      supplierSearchQuery = val;
      supplierDropdownActiveIndex = -1;
      const dd = document.getElementById('supplierSearchDropdown');
      if (!dd) return;
      const q = stripAccents(val.trim());
      if (!q) {
        dd.style.display = 'none';
        return;
      }
      const sortedFolders = [...folders].sort((a, b) => a.name.localeCompare(b.name));
      const matches = sortedFolders.filter(f => stripAccents(f.name).includes(q));
      if (matches.length === 0) {
        dd.innerHTML = `<div class="search-item" style="color:#71717a; cursor:default;">Sin proveedores que coincidan</div>`;
        dd.style.display = 'block';
        return;
      }
      dd.innerHTML = matches.map((f, idx) => {
        const cnt = products.filter(p => p.supplier === f.name).length;
        return `
          <div class="search-item" onmouseenter="supplierDropdownActiveIndex=${idx}; highlightSupplierDropdown();" onclick="pickSupplierFromSearch('${escAttr(f.name)}')">
            <strong>🚚 ${escapeHtmlLite(f.name)}</strong>
            <span class="badge badge-folder">${cnt}</span>
          </div>
        `;
      }).join('');
      dd.style.display = 'block';
    }

    function onSupplierSearchKeyDown(e) {
      const dd = document.getElementById('supplierSearchDropdown');
      const isOpen = dd && dd.style.display === 'block';
      const items = isOpen ? Array.from(dd.querySelectorAll('.search-item[onclick]')) : [];

      if (e.key === 'ArrowDown' && items.length > 0) {
        e.preventDefault();
        supplierDropdownActiveIndex = (supplierDropdownActiveIndex + 1) % items.length;
        highlightSupplierDropdown();
        return;
      }
      if (e.key === 'ArrowUp' && items.length > 0) {
        e.preventDefault();
        supplierDropdownActiveIndex = (supplierDropdownActiveIndex - 1 + items.length) % items.length;
        highlightSupplierDropdown();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (isOpen && supplierDropdownActiveIndex >= 0 && items[supplierDropdownActiveIndex]) {
          items[supplierDropdownActiveIndex].click();
          return;
        }
        const q = stripAccents((document.getElementById('supplierSearchInput')?.value || '').trim());
        if (!q) return;
        const sortedFolders = [...folders].sort((a, b) => a.name.localeCompare(b.name));
        const exact = sortedFolders.find(f => stripAccents(f.name) === q) || sortedFolders.find(f => stripAccents(f.name).includes(q));
        if (exact) {
          pickSupplierFromSearch(exact.name);
        }
      }
    }

    function pickSupplierFromSearch(supName) {
      supplierSearchQuery = supName;
      supplierDropdownActiveIndex = -1;
      isSuppliersTreeCollapsed = false;
      expandedSuppliers.add(supName);
      const dd = document.getElementById('supplierSearchDropdown');
      if (dd) dd.style.display = 'none';
      setFolderFilter('SUPPLIER', supName, '');
    }

    function clearSupplierSearch() {
      supplierSearchQuery = '';
      supplierDropdownActiveIndex = -1;
      const inp = document.getElementById('supplierSearchInput');
      if (inp) inp.value = '';
      const dd = document.getElementById('supplierSearchDropdown');
      if (dd) dd.style.display = 'none';
    }

    function renderFoldersSidebar() {
      const sidebar = document.getElementById('foldersSidebar');
      if (!sidebar) return;

      const lowsCount = getLowStockProducts().length;
      const categoriesCount = {};
      products.forEach(p => {
        const cat = p.category || 'General';
        categoriesCount[cat] = (categoriesCount[cat] || 0) + 1;
      });

      let html = `
        <div class="sidebar-top-actions" style="flex-direction:column; gap:6px;">
          <button class="btn btn-white" style="width:100%; padding:8px 10px; font-size:0.83rem;" onclick="promptNewSupplier()">
            ➕ Nuevo Proveedor
          </button>
          <div style="position:relative; width:100%;">
            <input
              type="text"
              id="supplierSearchInput"
              class="input-ctrl"
              style="padding:7px 28px 7px 10px; font-size:0.82rem;"
              placeholder="🔍 Buscar proveedor (ej: coca)..."
              value="${escapeHtml(supplierSearchQuery)}"
              autocomplete="off"
              oninput="onSupplierSearchInput(this.value)"
              onkeydown="onSupplierSearchKeyDown(event)"
            />
            ${supplierSearchQuery ? `<button type="button" onclick="clearSupplierSearch()" style="position:absolute; right:6px; top:50%; transform:translateY(-50%); background:none; border:none; color:#a1a1aa; cursor:pointer; font-size:0.85rem;" title="Limpiar búsqueda">✕</button>` : ''}
            <div class="search-results" id="supplierSearchDropdown"></div>
          </div>
        </div>

        <div class="folder-section-title">Vista General</div>
        <div class="folder-row ${activeFilter.type === 'ALL' ? 'active' : ''}">
          <button class="folder-main-btn" onclick="setFolderFilter('ALL')">
            <span class="folder-name-trunc">📁 Todos los productos</span>
            <span class="folder-count">${products.length}</span>
          </button>
          <div class="folder-mini-actions">
            <button type="button" class="mini-icon-btn" onclick="toggleAllProductsListCollapse()" title="${isAllProductsListCollapsed ? 'Mostrar lista de productos' : 'Ocultar lista para acortar pantalla'}">
              ${isAllProductsListCollapsed ? '▼' : '▲'}
            </button>
          </div>
        </div>

        <div class="folder-row ${activeFilter.type === 'LOW_STOCK' ? 'active' : ''}">
          <button class="folder-main-btn" onclick="setFolderFilter('LOW_STOCK')">
            <span class="folder-name-trunc" style="${activeFilter.type === 'LOW_STOCK' ? '' : 'color:#fca5a5;'}">⚠️ Stock Bajo / Reponer</span>
            <span class="folder-count">${lowsCount}</span>
          </button>
        </div>

        <div class="folder-row ${activeFilter.type === 'EXPIRING' ? 'active' : ''}">
          <button class="folder-main-btn" onclick="setFolderFilter('EXPIRING')">
            <span class="folder-name-trunc" style="${activeFilter.type === 'EXPIRING' ? '' : 'color:#38bdf8;'}">📅 Próximos a Vencer</span>
            <span class="folder-count">${getExpiringSoonProducts().length}</span>
          </button>
        </div>

        <div class="folder-section-title" style="cursor:pointer;" onclick="toggleSuppliersTreeCollapse()">
          <span>Proveedores y Subcarpetas (${folders.length})</span>
          <button type="button" class="mini-icon-btn" title="${isSuppliersTreeCollapsed ? 'Desplegar proveedores' : 'Ocultar proveedores'}">
            ${isSuppliersTreeCollapsed ? '▼' : '▲'}
          </button>
        </div>
      `;

      const sortedFolders = [...folders].sort((a, b) => a.name.localeCompare(b.name));

      if (!isSuppliersTreeCollapsed) {
        sortedFolders.forEach(supObj => {
          const sup = supObj.name;
          const supProdCount = products.filter(p => p.supplier === sup).length;
          const isSupActive = activeFilter.type === 'SUPPLIER' && activeFilter.supplier === sup;
          const isSupExpanded = expandedSuppliers.has(sup) || (activeFilter.supplier === sup);

          html += `
            <div class="folder-row ${isSupActive ? 'active' : ''}">
              <button type="button" class="mini-icon-btn" onclick="toggleSingleSupplierExpand('${escAttr(sup)}')" title="${isSupExpanded ? 'Ocultar subcarpetas' : 'Mostrar subcarpetas'}">
                ${isSupExpanded ? '▼' : '▶'}
              </button>
              <button class="folder-main-btn" onclick="setFolderFilter('SUPPLIER', '${escAttr(sup)}', '')">
                <span class="folder-name-trunc">🚚 ${escapeHtml(sup)}</span>
                <span class="folder-count">${supProdCount}</span>
              </button>
              <div class="folder-mini-actions">
                <button class="mini-icon-btn" onclick="promptNewSubfolder('${escAttr(sup)}')" title="Agregar subcarpeta">+</button>
                <button class="mini-icon-btn" onclick="renameSupplier('${escAttr(sup)}')" title="Renombrar proveedor">✎</button>
                <button class="mini-icon-btn del" onclick="deleteSupplier('${escAttr(sup)}')" title="Eliminar proveedor">🗑</button>
              </div>
            </div>
          `;

          if (isSupExpanded) {
            (supObj.subfolders || []).forEach(cat => {
              const subCount = products.filter(p => p.supplier === sup && p.category === cat).length;
              const isSubActive = activeFilter.type === 'SUPPLIER_CAT' && activeFilter.supplier === sup && activeFilter.category === cat;
              html += `
                <div class="folder-row folder-sub-row ${isSubActive ? 'active' : ''}">
                  <button class="folder-main-btn" onclick="setFolderFilter('SUPPLIER_CAT', '${escAttr(sup)}', '${escAttr(cat)}')">
                    <span class="folder-name-trunc">↳ 📂 ${escapeHtml(cat)}</span>
                    <span class="folder-count">${subCount}</span>
                  </button>
                  <div class="folder-mini-actions">
                    <button class="mini-icon-btn" onclick="renameSubfolder('${escAttr(sup)}', '${escAttr(cat)}')" title="Renombrar subcarpeta">✎</button>
                    <button class="mini-icon-btn del" onclick="deleteSubfolder('${escAttr(sup)}', '${escAttr(cat)}')" title="Eliminar subcarpeta">🗑</button>
                  </div>
                </div>
              `;
            });
          }
        });
      }

      html += `<div class="folder-section-title">Filtro rápido por Subcarpeta</div>`;
      Object.keys(categoriesCount).sort().forEach(cat => {
        const isCatActive = activeFilter.type === 'CATEGORY' && activeFilter.category === cat;
        html += `
          <div class="folder-row ${isCatActive ? 'active' : ''}">
            <button class="folder-main-btn" onclick="setFolderFilter('CATEGORY', '', '${escAttr(cat)}')">
              <span class="folder-name-trunc">🏷️ ${escapeHtml(cat)}</span>
              <span class="folder-count">${categoriesCount[cat]}</span>
            </button>
          </div>
        `;
      });

      sidebar.innerHTML = html;
    }

    function renderAdminProducts() {
      const tbody = document.getElementById('adminProductsBody');
      const labelEl = document.getElementById('currentFolderLabel');
      const hintEl = document.getElementById('currentFolderSubhint');
      const ctxBtns = document.getElementById('folderContextButtons');
      const visible = getFilteredProducts();

      ctxBtns.innerHTML = '';

      if (activeFilter.type === 'ALL') {
        labelEl.textContent = `📁 Todos los productos (${visible.length})`;
        hintEl.textContent = 'Mostrando el catálogo completo de Paso Bebidas y Mini Market.';
        ctxBtns.innerHTML = `<button class="btn" style="padding:6px 12px; font-size:0.82rem;" onclick="promptNewSupplier()">➕ Crear Proveedor</button>`;
      } else if (activeFilter.type === 'LOW_STOCK') {
        labelEl.textContent = `⚠️ Productos con Stock Bajo (${visible.length})`;
        hintEl.textContent = 'Artículos cuya cantidad actual igualó o bajó de su stock mínimo.';
      } else if (activeFilter.type === 'SUPPLIER') {
        labelEl.textContent = `🚚 Proveedor: ${activeFilter.supplier} (${visible.length})`;
        hintEl.textContent = `Los productos que cargues ahora se guardan directo dentro de "${activeFilter.supplier}".`;
        ctxBtns.innerHTML = `
          <button class="btn btn-white" style="padding:6px 12px; font-size:0.82rem;" onclick="promptNewSubfolder('${escAttr(activeFilter.supplier)}')">➕ Nueva Subcarpeta</button>
          <button class="btn" style="padding:6px 10px; font-size:0.82rem;" onclick="renameSupplier('${escAttr(activeFilter.supplier)}')">✎ Renombrar</button>
          <button class="btn btn-red" style="padding:6px 10px; font-size:0.82rem;" onclick="deleteSupplier('${escAttr(activeFilter.supplier)}')">🗑 Quitar Proveedor</button>
        `;
      } else if (activeFilter.type === 'SUPPLIER_CAT') {
        labelEl.textContent = `🚚 ${activeFilter.supplier} › 📂 ${activeFilter.category} (${visible.length})`;
        hintEl.textContent = `Carpeta activa lista para cargar productos o aplicar aumento masivo.`;
        ctxBtns.innerHTML = `
          <button class="btn" style="padding:6px 10px; font-size:0.82rem;" onclick="renameSubfolder('${escAttr(activeFilter.supplier)}', '${escAttr(activeFilter.category)}')">✎ Renombrar Subcarpeta</button>
          <button class="btn btn-red" style="padding:6px 10px; font-size:0.82rem;" onclick="deleteSubfolder('${escAttr(activeFilter.supplier)}', '${escAttr(activeFilter.category)}')">🗑 Quitar Subcarpeta</button>
        `;
      } else if (activeFilter.type === 'CATEGORY') {
        labelEl.textContent = `🏷️ Subcarpeta Global: ${activeFilter.category} (${visible.length})`;
        hintEl.textContent = `Mostrando todos los productos con etiqueta "${activeFilter.category}" de todos los proveedores.`;
      }

      tbody.innerHTML = '';
      if (activeFilter.type === 'ALL' && isAllProductsListCollapsed) {
        tbody.innerHTML = `
          <tr>
            <td colspan="8" style="text-align:center; padding:22px; color:#a1a1aa;">
              Lista oculta (${visible.length} productos). Tocá <strong>▼</strong> junto a "Todos los productos" para volver a desplegarla.
            </td>
          </tr>
        `;
      } else if (visible.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="8" style="text-align:center; padding:32px; color:#71717a;">
              No hay productos para mostrar en esta vista.
            </td>
          </tr>
        `;
      } else {
        visible.forEach(p => {
          const isLow = Number(p.minStock || 0) > 0 && Number(p.stock) <= Number(p.minStock);
          const isChecked = selectedCodes.has(p.code);
          const tr = document.createElement('tr');
          if (isChecked) tr.classList.add('row-selected');
          tr.innerHTML = `
            <td style="text-align:center;">
              <input type="checkbox" class="chk-box" ${isChecked ? 'checked' : ''} onchange="toggleSingleProduct('${escAttr(p.code)}', this.checked)" />
            </td>
            <td style="font-family:monospace; color:#a1a1aa; font-size:0.84rem;">${escapeHtml(p.code)}</td>
            <td style="font-weight:600;">${escapeHtml(p.name)}</td>
            <td>
              <span class="badge badge-folder">🚚 ${escapeHtml(p.supplier)}</span>
              <span class="badge badge-folder" style="margin-top:3px;">📂 ${escapeHtml(p.category)}</span>
            </td>
            <td style="font-weight:700;">
              ${(() => {
                const eff = getEffectiveProductPrice(p);
                if (eff < Number(p.price)) {
                  const minsLeft = Math.max(1, Math.round((Number(p.timedDiscount.expiresAt) - Date.now()) / 60000));
                  return `<span style="color:#38bdf8;">${formatMoney(eff)}</span><div style="font-size:0.71rem; color:#71717a; text-decoration:line-through;">${formatMoney(p.price)}</div><div style="font-size:0.7rem; color:#fbbf24;">⏰ -${p.timedDiscount.percent}% (${minsLeft}m)</div>`;
                }
                return formatMoney(p.price);
              })()}
              ${p.expiryDate ? `<div style="font-size:0.7rem; color:${isProductExpiringSoon(p) ? '#fca5a5' : '#71717a'}; margin-top:2px;">📅 Vto: ${p.expiryDate}</div>` : ''}
            </td>
            <td>
              <span class="badge ${isLow ? 'badge-low' : 'badge-cash'}">${p.stock} un.</span>
              <div style="font-size:0.72rem; color:#71717a; margin-top:2px;">Mín: ${p.minStock || 0}</div>
            </td>
            <td>
              <button class="btn" style="padding:4px 8px; font-size:0.8rem;" onclick="adjustStock('${escAttr(p.code)}', 1)">+1</button>
              <button class="btn" style="padding:4px 8px; font-size:0.8rem;" onclick="adjustStock('${escAttr(p.code)}', 10)">+10</button>
              <button class="btn" style="padding:4px 8px; font-size:0.8rem;" onclick="adjustStock('${escAttr(p.code)}', -1)">-1</button>
            </td>
            <td>
              <button class="btn" style="padding:5px 8px; font-size:0.82rem;" onclick="openLabelPrintModal('${escAttr(p.code)}')" title="Imprimir etiqueta 50x30 mm">🏷️</button>
              <button class="btn" style="padding:5px 9px; font-size:0.82rem;" onclick="editProduct('${escAttr(p.code)}')">Editar</button>
              <button class="btn btn-red" style="padding:5px 9px; font-size:0.82rem;" onclick="deleteProduct('${escAttr(p.code)}')">✕</button>
            </td>
          `;
          tbody.appendChild(tr);
        });
      }

      syncSelectionIndicators(visible);
    }

    function toggleSingleProduct(code, checked) {
      if (checked) selectedCodes.add(code);
      else selectedCodes.delete(code);
      renderAdminProducts();
    }

    function toggleAllVisible(checked) {
      const visible = getFilteredProducts();
      visible.forEach(p => {
        if (checked) selectedCodes.add(p.code);
        else selectedCodes.delete(p.code);
      });
      renderAdminProducts();
    }

    function syncSelectionIndicators(visibleList) {
      const countEl = document.getElementById('selectedCountText');
      if (countEl) {
        countEl.textContent = `${selectedCodes.size} ${selectedCodes.size === 1 ? 'producto tildado' : 'productos tildados'} en la lista`;
      }
      const master = document.getElementById('masterSelectCheckbox');
      if (master) {
        master.checked = visibleList.length > 0 && visibleList.every(p => selectedCodes.has(p.code));
      }
    }

    function setBulkRoundUpValue(step) {
      const sel = document.getElementById('bulkRoundSelect');
      if (sel) sel.value = String(step);
      [10, 50, 100, 0].forEach(v => {
        const b = document.getElementById(`btnRoundUp${v}`);
        if (!b) return;
        if (v === step) {
          b.style.borderColor = '#38bdf8';
          b.style.color = '#38bdf8';
          b.style.background = 'rgba(56, 189, 248, 0.14)';
        } else {
          b.style.borderColor = '';
          b.style.color = '';
          b.style.background = '';
        }
      });
    }

    function roundPrice(val, step) {
      if (!step || step <= 0) return Math.round(val);
      // v32: se redondea primero a centavos (1000 × 1,1 da 1100,0000000002 y subía a $1.110).
      const v = Math.round(Number(val) * 100) / 100;
      return Math.ceil(v / step - 1e-9) * step;
    }

    function applyBulkIncrease(mode) {
      const pct = Number(document.getElementById('bulkPercentInput').value);
      const roundStep = Number(document.getElementById('bulkRoundSelect').value || 0);

      if (!pct || isNaN(pct)) {
        showToast('Ingresá un porcentaje válido (ej: 10)', true);
        return;
      }

      if (mode === 'selected' && selectedCodes.size === 0) {
        showToast('Tildá al menos un producto o carpeta primero', true);
        return;
      }

      const targetCount = mode === 'all' ? products.length : selectedCodes.size;
      const label = mode === 'all' ? `TODOS los productos (${targetCount})` : `los ${targetCount} productos tildados`;

      if (!confirm(`¿Confirmás aplicar un ${pct > 0 ? '+' : ''}${pct}% sobre ${label}?`)) {
        return;
      }

      snapshotCatalogState(`aumento ${pct > 0 ? '+' : ''}${pct}% en ${label}`);
      const factor = 1 + (pct / 100);
      products.forEach(p => {
        if (mode === 'all' || selectedCodes.has(p.code)) {
          p.price = roundPrice(p.price * factor, roundStep);
        }
      });

      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderAdminProducts();
      renderQuickButtons();
      document.getElementById('bulkPercentInput').value = '';
      showToast(`✓ Precios actualizados (${pct > 0 ? '+' : ''}${pct}%) en ${targetCount} productos`);
    }

    function saveProduct(openLabel = false) {
      let code = document.getElementById('prodCode').value.trim();
      const name = document.getElementById('prodName').value.trim();
      const supplier = document.getElementById('prodSupplierSelect').value || 'Sin Proveedor';
      const category = document.getElementById('prodSubfolderSelect').value || 'General';
      let price = Number(document.getElementById('prodPrice').value);
      const purchaseCostRaw = document.getElementById('prodPurchaseCost')?.value;
      let purchaseCost = purchaseCostRaw === '' || purchaseCostRaw == null ? null : Math.max(0, Number(purchaseCostRaw));
      let stock = Number(document.getElementById('prodStock').value || 0);
      // v33: el producto que se abrió con ✏️ Editar y lo que mostraba la ventana en ese momento.
      const ed = prodEditOpen;
      const minStock = Number(document.getElementById('prodMinStock').value || 0);
      const expiryDate = (document.getElementById('prodExpiryDate')?.value || '').trim();

      if (!code && name) {
        // v33: el código automático nunca repite uno que ya existe (antes podía pisar otro producto).
        let n = 2001 + products.length;
        while (products.some(p => String(p.code) === String(n))) n++;
        code = String(n);
      }

      if (!code || !name || !price) {
        showToast('Completá nombre y precio (el código se genera solo si lo dejás vacío)', true);
        return;
      }

      let idx = products.findIndex(p => p.code.toLowerCase() === code.toLowerCase());
      // v33: corregirle el código a un producto lo cambia en ESE producto (antes quedaban dos, con el stock repetido).
      if (ed && code.toLowerCase() !== String(ed.code).toLowerCase()) {
        const src = products.find(p => String(p.code) === String(ed.code));
        if (src) {
          if (idx >= 0) { showToast(`El código ${code} ya es de "${products[idx].name}". No se cambió nada.`, true); return; }
          // Con la nube: hace falta estar al día (si otro equipo vendió este producto y todavía no llegó, se perdería).
          if ((config.firebaseUrl || '').trim() && !(Date.now() - Number(cloudPullOkAt || 0) < 20000)) {
            showToast('Para cambiar un código hace falta internet y estar sincronizado. Probá de nuevo en unos segundos.', true);
            try { pullFromCloud(false); } catch (e) {}
            return;
          }
          if (!confirm(`¿Cambiarle el código a "${src.name}"?\n\n${ed.code} → ${code}\n\nEs el mismo producto: conserva su stock, precio y costo.`)) return;
          renameProductCode(src, code);
          idx = products.indexOf(src);
        }
      }
      // v33: ＋ Nuevo con un código que ya está cargado no pisa ese producto: se abre para editarlo.
      if (!ed && idx >= 0) {
        const ex = products[idx];
        showToast(`El código ${code} ya está cargado como "${ex.name}". Se abre para editarlo.`, true);
        if (typeof pmOpenEdit === 'function') pmOpenEdit(ex.code); else editProduct(ex.code);
        return;
      }
      // v33: de un producto abierto con Editar se guarda SOLO lo que el dueño cambió. El stock va como
      // diferencia contra lo que mostraba la ventana (si mientras tanto la caja vendió, no se devuelve),
      // y el precio y el costo que no tocó quedan como estén ahora (por si otro equipo los cambió).
      if (ed && idx >= 0) {
        const cur = products[idx];
        stock = Math.max(0, Number(cur.stock || 0) + (stock - Number(ed.stock || 0)));
        if (price === Number(ed.price || 0)) price = Number(cur.price || 0);
        if (purchaseCost !== null && purchaseCost === Number(ed.cost || 0)) purchaseCost = Number(cur.purchaseCost || 0);
      }
      // v33: si este código antes era de otro producto (se lo corrigieron), cargar uno nuevo con él vale: se
      // borra del recuerdo del otro, así los demás equipos no lo descartan.
      let reusedCode = false;
      if (idx < 0) products.forEach(q => { if (q && Array.isArray(q.linkedFrom) && q.linkedFrom.some(c => String(c).toLowerCase() === code.toLowerCase())) { q.linkedFrom = q.linkedFrom.filter(c => String(c).toLowerCase() !== code.toLowerCase()); if (!q.linkedFrom.length) delete q.linkedFrom; q.updatedAt = Date.now(); reusedCode = true; } });
      snapshotCatalogState(idx >= 0 ? `editar producto "${name}"` : `cargar producto "${name}"`);
      const alertedLow = stock > minStock ? false : (idx >= 0 ? products[idx].alertedLow : false);
      const keepTimed = idx >= 0 ? products[idx].timedDiscount : null;
      if (idx >= 0) {
        const previous = products[idx];
        const oldCost = Number(previous.purchaseCost || 0);
        const nextCost = purchaseCost === null ? oldCost : purchaseCost;
        const previousMarginTarget = previous.previousMarginTarget != null ? Number(previous.previousMarginTarget) : (oldCost > 0 && Number(previous.price || 0) > 0 ? ((Number(previous.price) - oldCost) / Number(previous.price)) * 100 : null);
        const costHistory = Array.isArray(previous.costHistory) ? previous.costHistory.slice() : [];
        if (purchaseCost !== null && purchaseCost !== oldCost) costHistory.push({ cost: purchaseCost, date: new Date().toISOString(), source: 'edición de producto', previousCost: Number(previous.purchaseCost || 0) });
        const stockDelta = stock - Number(products[idx].stock || 0);
        if (stockDelta !== 0) recordStockMovement(code, stockDelta, 'edición de stock');
        products[idx] = { ...previous, review: false, code, name, supplier, category, price, purchaseCost: nextCost, previousMarginTarget, costHistory, stock, minStock, alertedLow, expiryDate, timedDiscount: keepTimed, updatedAt: Date.now() };
      } else {
        const costHistory = purchaseCost === null ? [] : [{ cost: purchaseCost, date: new Date().toISOString(), source: 'carga inicial', previousCost: 0 }];
        products.push({ code, name, supplier, category, price, purchaseCost: purchaseCost === null ? 0 : purchaseCost, previousMarginTarget: purchaseCost !== null && price > 0 ? ((price - purchaseCost) / price) * 100 : null, costHistory, stock, minStock, alertedLow, expiryDate, timedDiscount: null, updatedAt: Date.now() });
      }
      deletedProductCodes = deletedProductCodes.filter(x => String(x && typeof x === 'object' ? x.code : x) !== String(code));
      saveData(KEYS.DELETED_PRODUCTS, deletedProductCodes);
      if (reusedCode) { const np = products.find(x => String(x.code) === String(code)); if (np) np.reusedCode = 1; }   // los otros equipos no lo descartan

      syncFoldersFromProducts();
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderFoldersAndProducts();
      renderQuickButtons();
      prodEditOpen = null;
      document.getElementById('prodCode').value = '';
      document.getElementById('prodName').value = '';
      document.getElementById('prodPrice').value = '';
      if (document.getElementById('prodPurchaseCost')) document.getElementById('prodPurchaseCost').value = '';
      document.getElementById('prodStock').value = '';
      if (document.getElementById('prodExpiryDate')) document.getElementById('prodExpiryDate').value = '';
      if (typeof stopAdminProdCamera === 'function') stopAdminProdCamera();
      const isMob = window.matchMedia && window.matchMedia('(max-width: 960px)').matches;
      if (!isMob) {
        document.getElementById('prodCode')?.focus();
      }
      showToast(`✓ "${name}" guardado (${supplier} › ${category}) — campos listos para el próximo`);
      if (openLabel) {
        openLabelPrintModal(code);
      }
    }

    // v33: qué producto está abierto en ✏️ Editar y qué mostraba la ventana al abrir (null = producto nuevo).
    let prodEditOpen = null;
    // Cambia el código de un producto sin duplicarlo: lápida del código viejo y todo lo que lo nombraba pasa al nuevo.
    function renameProductCode(p, newCode) {
      const old = String(p.code), real = String(newCode).trim();
      p.code = real;
      p.labelPrice = 0;   // etiqueta pendiente con el código nuevo
      p.linkedFrom = (Array.isArray(p.linkedFrom) ? p.linkedFrom : []).concat([old]).slice(-5);
      p.updatedAt = Date.now();
      deletedProductCodes = [...deletedProductCodes.filter(x => { const c = String(x && typeof x === 'object' ? x.code : x); return c !== old && c !== real; }), { code: old, deletedAt: Date.now() }];
      saveData(KEYS.DELETED_PRODUCTS, deletedProductCodes);
      try { let ch = false; combos.forEach(c => (c && Array.isArray(c.items) ? c.items : []).forEach(it => { if (String(it.code) === old) { it.code = real; ch = true; } })); if (ch) saveData(KEYS.COMBOS, combos); } catch (e) {}
      try { let ch = false; rewards.forEach(r => { if (r && String(r.productCode) === old) { r.productCode = real; ch = true; } }); if (ch) saveData(KEYS.REWARDS, rewards); } catch (e) {}
      try { let ch = false; purchaseOrders.forEach(o => { if (!o || o.status === 'approved' || o.status === 'cancelled') return; (o.items || []).forEach(it => { if (String(it.code) === old) { it.code = real; ch = true; } }); }); if (ch && typeof saveOrders === 'function') saveOrders(); } catch (e) {}
      try { let ch = false; productBatches.forEach(b => { if (b && String(b.productCode) === old) { b.productCode = real; ch = true; } }); if (ch && typeof saveBatches === 'function') saveBatches(); } catch (e) {}
      try { selectedCodes.delete(old); } catch (e) {}
      try { if (typeof pmSel !== 'undefined') pmSel.delete(old); } catch (e) {}
      catalogUndoStack = [];   // los pasos de Deshacer guardados nombran el código viejo
      // La nube anota que el stock del código viejo ahora es del nuevo: una venta que otro equipo todavía no subió
      // (caja sin internet) se descuenta del código nuevo.
      try { syncState.stockMoved = (Array.isArray(syncState.stockMoved) ? syncState.stockMoved : []).filter(x => x && x.from !== old).concat([{ from: old, to: real }]); persistSyncState(); } catch (e) {}
      try { recordAuditEvent('CODIGO_CAMBIADO', `${p.name}: ${old} → ${real}`); } catch (e) {}
    }

    function editProduct(code) {
      const p = products.find(x => x.code === code);
      if (!p) return;
      prodEditOpen = { code: String(p.code), stock: Number(p.stock || 0), price: Number(p.price || 0), cost: Number(p.purchaseCost || 0) };
      document.getElementById('prodCode').value = p.code;
      document.getElementById('prodName').value = p.name;
      document.getElementById('prodSupplierSelect').value = p.supplier || '';
      populateSubfolderOptions();
      document.getElementById('prodSubfolderSelect').value = p.category || 'General';
      document.getElementById('prodPrice').value = p.price;
      if (document.getElementById('prodPurchaseCost')) document.getElementById('prodPurchaseCost').value = Number(p.purchaseCost || 0) || '';
      document.getElementById('prodStock').value = p.stock;
      document.getElementById('prodMinStock').value = p.minStock !== undefined ? p.minStock : 5;
      if (document.getElementById('prodExpiryDate')) document.getElementById('prodExpiryDate').value = p.expiryDate || '';
    }

    function adjustStock(code, delta) {
      const p = products.find(x => x.code === code);
      if (!p) return;
      snapshotCatalogState(`ajuste stock ${delta > 0 ? '+' + delta : delta} en "${p.name}"`);
      p.stock = Math.max(0, Number(p.stock) + delta);
      recordStockMovement(p.code, Number(delta), 'ajuste manual');
      if (p.stock > Number(p.minStock || 0)) {
        p.alertedLow = false;
      }
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderFoldersAndProducts();
      if (mobileUnlocked) renderMobileDashboard();
    }

    function deleteProduct(code) {
      const target = products.find(p => p.code === code);
      snapshotCatalogState(`eliminar producto "${target ? target.name : code}"`);
      products = products.filter(p => p.code !== code);
      deletedProductCodes = [...deletedProductCodes.filter(x => String(x && typeof x === 'object' ? x.code : x) !== String(code)), { code: String(code), deletedAt: Date.now() }];
      saveData(KEYS.DELETED_PRODUCTS, deletedProductCodes);
      selectedCodes.delete(code);
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderFoldersAndProducts();
      renderQuickButtons();
      showToast('Producto eliminado');
    }
    const MAX_UNDO_STEPS = 3;
    let catalogUndoStack = [];

    function updateUndoButtonUI() {
      const btn = document.getElementById('btnUndoCatalogStep');
      const cnt = document.getElementById('undoStackCount');
      const len = catalogUndoStack.length;
      if (cnt) cnt.textContent = String(len);
      if (btn) {
        btn.disabled = len === 0;
        btn.style.opacity = len === 0 ? '0.45' : '1';
        btn.title = len > 0
          ? `Deshacer: ${catalogUndoStack[len - 1].label} (${len}/3 disponibles)`
          : 'No hay cambios recientes para deshacer (hasta 3 pasos)';
      }
    }

    // v33: cada paso de Deshacer guarda SOLO lo que cambió esa acción. Antes guardaba y reponía todos los
    // productos enteros: deshacer devolvía el stock de todo lo vendido desde entonces y los precios viejos.
    function snapshotCatalogState(actionLabel) {
      const entry = {
        label: actionLabel || 'modificación',
        before: { products: JSON.parse(JSON.stringify(products)), folders: JSON.parse(JSON.stringify(folders)) },
        activeFilter: JSON.parse(JSON.stringify(activeFilter))
      };
      catalogUndoStack.push(entry);
      if (catalogUndoStack.length > MAX_UNDO_STEPS) {
        catalogUndoStack.shift();
      }
      updateUndoButtonUI();
      // La acción termina en este mismo turno: enseguida se compara y se guarda solo la diferencia.
      // (microtarea: corre apenas termina esta acción, antes de que pueda entrar una respuesta de la nube)
      queueMicrotask(() => { try { finishUndoEntry(entry); } catch (e) { console.error(e); } });
    }
    function finishUndoEntry(entry) {
      if (!entry || !entry.before) return;
      const b = entry.before; delete entry.before;
      const J = v => JSON.stringify(v === undefined ? null : v);
      const cur = new Map(products.filter(Boolean).map(p => [String(p.code), p]));
      const old = new Map(b.products.filter(Boolean).map(p => [String(p.code), p]));
      const diff = { changed: [], added: [], removed: [], folders: [] };
      old.forEach((o, code) => {
        const p = cur.get(code);
        if (!p) { diff.removed.push(o); return; }
        const fields = {};
        new Set([...Object.keys(o), ...Object.keys(p)]).forEach(k => {
          if (k === 'stock' || k === 'updatedAt') return;
          if (J(o[k]) !== J(p[k])) fields[k] = { has: o[k] !== undefined, v: o[k] };
        });
        const stockDelta = Number(p.stock || 0) - Number(o.stock || 0);
        if (Object.keys(fields).length || stockDelta) diff.changed.push({ code, fields, stockDelta });
      });
      cur.forEach((p, code) => { if (!old.has(code)) diff.added.push(code); });
      const fOld = new Map(b.folders.filter(Boolean).map(f => [String(f.name), f]));
      const fCur = new Map(folders.filter(Boolean).map(f => [String(f.name), f]));
      fOld.forEach((f, name) => { if (!fCur.has(name) || J(fCur.get(name)) !== J(f)) diff.folders.push({ name, before: f }); });
      fCur.forEach((f, name) => { if (!fOld.has(name)) diff.folders.push({ name, before: null }); });
      entry.diff = diff;
    }

    function undoCatalogAction() {
      if (catalogUndoStack.length === 0) {
        showToast('No hay más cambios para deshacer', true);
        return;
      }
      const lastSnap = catalogUndoStack[catalogUndoStack.length - 1];
      const ok = confirm(
        `Estás por deshacer la última modificación: "${lastSnap.label}".

` +
        `Aceptar para volver atrás o Cancelar para dejarlo como está.`
      );
      if (!ok) return;

      catalogUndoStack.pop();
      if (lastSnap.priceOnly) {
        // Cambio de precios: vuelve solo precio y costo (no toca el stock vendido mientras tanto).
        Object.entries(lastSnap.priceOnly).forEach(([code, v]) => {
          const p = products.find(x => String(x.code) === String(code));
          if (p) { p.price = v.price; p.purchaseCost = v.purchaseCost; p.costHistory = v.costHistory; p.updatedAt = Date.now(); }
        });
        saveData(KEYS.PRODUCTS, products);
        pushToCloud();
        renderFoldersAndProducts();
        updateUndoButtonUI();
        showToast(`↩ Deshecho: ${lastSnap.label}`);
        return;
      }
      finishUndoEntry(lastSnap);
      const d = lastSnap.diff || { changed: [], added: [], removed: [], folders: [] };
      d.changed.forEach(ch => {
        const p = products.find(x => String(x.code) === String(ch.code));
        if (!p) return;
        Object.entries(ch.fields).forEach(([k, o]) => { if (o.has) p[k] = o.v; else delete p[k]; });
        if (ch.stockDelta) {
          // El stock vuelve por la diferencia de esa acción: lo vendido mientras tanto no se devuelve.
          const now = Number(p.stock || 0), back = Math.max(0, now - ch.stockDelta);
          p.stock = back;
          recordStockMovement(p.code, back - now, 'deshacer');
        }
        p.updatedAt = Date.now();
      });
      if (d.added.length) {
        const gone = new Set(d.added.map(String));
        products = products.filter(p => !gone.has(String(p.code)));
        gone.forEach(c => { deletedProductCodes = [...deletedProductCodes.filter(x => String(x && typeof x === 'object' ? x.code : x) !== c), { code: c, deletedAt: Date.now() }]; });
      }
      d.removed.forEach(o => {
        if (products.some(p => String(p.code) === String(o.code))) return;
        products.push(JSON.parse(JSON.stringify(o)));
        deletedProductCodes = deletedProductCodes.filter(x => String(x && typeof x === 'object' ? x.code : x) !== String(o.code));
      });
      if (d.added.length || d.removed.length) saveData(KEYS.DELETED_PRODUCTS, deletedProductCodes);
      d.folders.forEach(fd => {
        const i = folders.findIndex(f => f && String(f.name) === fd.name);
        if (fd.before) { if (i >= 0) folders[i] = JSON.parse(JSON.stringify(fd.before)); else folders.push(JSON.parse(JSON.stringify(fd.before))); }
        else if (i >= 0 && !products.some(p => p.supplier === fd.name)) folders.splice(i, 1);
      });
      activeFilter = lastSnap.activeFilter || { type: 'ALL', supplier: '', category: '' };

      saveData(KEYS.PRODUCTS, products);
      saveData(KEYS.FOLDERS, folders);
      pushToCloud();
      renderFoldersAndProducts();
      renderQuickButtons();
      updateUndoButtonUI();
      showToast(`↩ Deshecho: ${lastSnap.label}`);
    }


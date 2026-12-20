    /* =========================================================
       CASHIER LOGIC
       ========================================================= */
    const barcodeInput = document.getElementById('barcodeInput');
    const searchDropdown = document.getElementById('searchDropdown');

    function focusScanner() {
      if (barcodeInput) barcodeInput.focus();
    }

    // Los botones rápidos de productos se quitaron de la caja (con el lector y el buscador alcanza).
    function renderQuickButtons() {}

    function openQuickNewBarcodeModal(rawCode) {
      const clean = String(rawCode || '').trim();
      if (!clean) return;
      document.getElementById('qnbCode').value = clean;
      document.getElementById('qnbName').value = '';
      document.getElementById('qnbPrice').value = '';
      document.getElementById('qnbStock').value = '10';
      document.getElementById('qnbMinStock').value = '5';

      const supSel = document.getElementById('qnbSupplier');
      const sortedFolders = [...folders].sort((a, b) => a.name.localeCompare(b.name));
      supSel.innerHTML = sortedFolders.map(f => `<option value="${escapeHtml(f.name)}">${escapeHtml(f.name)}</option>`).join('');
      populateQuickSubfolders();

      document.getElementById('quickNewBarcodeModal').classList.add('open');
      setTimeout(() => document.getElementById('qnbName').focus(), 80);
    }

    function populateQuickSubfolders() {
      const supSel = document.getElementById('qnbSupplier');
      const subSel = document.getElementById('qnbSubfolder');
      if (!supSel || !subSel) return;
      const supObj = folders.find(f => f.name === supSel.value);
      const subs = supObj && supObj.subfolders.length > 0 ? supObj.subfolders : ['General'];
      subSel.innerHTML = subs.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    }

    function saveQuickNewBarcode(openLabel = false) {
      const code = document.getElementById('qnbCode').value.trim();
      const name = document.getElementById('qnbName').value.trim();
      const supplier = document.getElementById('qnbSupplier').value || 'Sin Proveedor';
      const category = document.getElementById('qnbSubfolder').value || 'General';
      const price = Number(document.getElementById('qnbPrice').value);
      const stock = Number(document.getElementById('qnbStock').value || 0);
      const minStock = Number(document.getElementById('qnbMinStock').value || 5);

      if (!code || !name || !price || price <= 0) {
        showToast('Completá nombre y precio válido', true);
        return;
      }
      if (products.some(p => String(p.code).toLowerCase() === code.toLowerCase())) {
        showToast('Ese código ya existe en el catálogo. Buscalo o editá el producto existente.', true);
        return;
      }

      products.push({
        code,
        name,
        supplier,
        category,
        price,
        stock,
        minStock,
        alertedLow: minStock > 0 && stock <= minStock,
        review: true,
        labelPrice: price,
        updatedAt: Date.now()
      });
      notifyOwner(`🆕 Producto cargado desde la caja\n${name}\nCódigo: ${code}\nPrecio: ${formatMoney(price)} · Stock: ${stock}\n\nRevisalo en Admin → Control del día (Para revisar hoy).`);
      deletedProductCodes = deletedProductCodes.filter(x => String(x && typeof x === 'object' ? x.code : x) !== String(code));
      saveData(KEYS.DELETED_PRODUCTS, deletedProductCodes);
      syncFoldersFromProducts();
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderQuickButtons();
      renderLowStockIndicators();
      closeModal('quickNewBarcodeModal');
      addToCart(code);
      showToast(`✓ "${name}" cargado y sumado a la venta`);
      if (openLabel) {
        openLabelPrintModal(code);
      } else {
        focusScanner();
      }
    }

    function getScanMultiplier() {
      const el = document.getElementById('scanMultiplierInput');
      const v = Math.floor(Number(el?.value || 1));
      return v > 0 ? v : 1;
    }

    function normalizeScanMultiplier() {
      const el = document.getElementById('scanMultiplierInput');
      if (!el) return;
      const v = Math.floor(Number(el.value || 1));
      el.value = v > 0 ? String(v) : '1';
    }

    function resetMultiplierAndFocus() {
      const el = document.getElementById('scanMultiplierInput');
      if (el) el.value = '1';
      focusScanner();
    }

    function consumeScanMultiplier() {
      const mult = getScanMultiplier();
      const el = document.getElementById('scanMultiplierInput');
      if (el && mult > 1) {
        el.value = '1';
      }
      return mult;
    }

    function addToCart(code) {
      // Con un cobro QR en curso no se puede cambiar el carrito: el monto ya está en Mercado Pago.
      if ((typeof paymentInProgress === 'function' && paymentInProgress()) || (typeof activeMpOrder !== 'undefined' && (activeMpOrder || mpPending))) {
        showToast('Hay un cobro con QR o tarjeta en curso. Cancelalo antes de agregar productos.', true);
        return;
      }
      const cleanCode = String(code).trim();
      let prod = products.find(p => p.code.toLowerCase() === cleanCode.toLowerCase());
      let batch = null;
      if (!prod) {
        // ¿Es el código de una tanda (ej. sándwiches con vencimiento)?
        batch = findBatchByCode(cleanCode);
        if (batch) prod = products.find(p => String(p.code) === String(batch.productCode));
      }
      if (!prod) {
        playBeep(false);
        openQuickNewBarcodeModal(cleanCode);
        return;
      }
      if (batch) {
        const info = batchInfo(batch);
        if (info.expired) { playBeep(false); showBatchExpiredAlert(batch, prod); return; }
        if (info.daysLeft <= 1) showToast('⚠️ ' + prod.name + ': ' + (info.daysLeft === 0 ? 'vence HOY' : 'vence mañana'), true);
      }
      const addQty = consumeScanMultiplier();
      lastScanStack.push({ code: prod.code, qty: addQty, batchId: batch ? batch.id : null });
      if (lastScanStack.length > 200) lastScanStack.shift();
      const existing = cart.find(item => item.code === prod.code);
      if (existing) {
        existing.qty += addQty;
        if (batch) { existing.batches = existing.batches || {}; existing.batches[batch.id] = (existing.batches[batch.id] || 0) + addQty; }
      } else {
        const line = {
          code: prod.code,
          name: prod.name,
          price: getEffectiveProductPrice(prod),
          qty: addQty
        };
        if (batch) line.batches = { [batch.id]: addQty };
        cart.push(line);
      }
      qrActive = false;
      qrDisplayAmount = null;
      playBeep(true);
      renderCart();
      renderSelectedCustomerUI();
      broadcastState('CART_UPDATE');
      focusScanner();
    }

    function changeQty(code, delta) {
      const idx = cart.findIndex(i => i.code === code);
      if (idx === -1) return;
      if (delta < 0) {
        recordAuditEvent('RESTA_CANTIDAD', `${cart[idx].name} (1 unidad)`, cart[idx].price);
      }
      cart[idx].qty += delta;
      if (cart[idx].qty <= 0) {
        cart.splice(idx, 1);
      }
      qrActive = false;
      qrDisplayAmount = null;
      renderCart();
      renderSelectedCustomerUI();
      broadcastState('CART_UPDATE');
      focusScanner();
    }

    function removeItem(code) {
      const target = cart.find(i => i.code === code);
      if (target) {
        recordAuditEvent('QUITAR_PRODUCTO', `${target.qty}x ${target.name}`, target.price * target.qty);
      }
      cart = cart.filter(i => i.code !== code);
      qrActive = false;
      qrDisplayAmount = null;
      renderCart();
      renderSelectedCustomerUI();
      broadcastState('CART_UPDATE');
      showToast('Producto quitado');
      focusScanner();
    }

    function clearCart() {
      if (cart.length > 0) {
        const desc = cart.map(i => `${i.qty}x ${i.name}`).join(', ');
        recordAuditEvent('COMPRA_CANCELADA', desc, getCartTotal());
      }
      cart = [];
      lastScanStack = [];
      selectedCustomerDni = null;
      qrActive = false;
      qrDisplayAmount = null;
      renderCart();
      renderSelectedCustomerUI();
      broadcastState('CART_CLEAR');
      focusScanner();
    }

    function evaluateAppliedCombos(cartList) {
      const list = cartList || cart;
      const rem = {};
      list.forEach(it => { rem[it.code] = (rem[it.code] || 0) + Number(it.qty || 0); });
      const applied = [];
      let totalDiscount = 0;

      cartCombos().forEach(cb => {   // v33: los combos de la compra en curso, congelados
        if (!cb.items || cb.items.length === 0) return;
        let maxTimes = Infinity;
        let normalBundlePrice = 0;
        cb.items.forEach(req => {
          const avail = rem[req.code] || 0;
          const times = Math.floor(avail / Number(req.qty || 1));
          if (times < maxTimes) maxTimes = times;
          const cartItem = list.find(x => x.code === req.code);
          const prodObj = products.find(x => x.code === req.code);
          const unitP = cartItem ? Number(cartItem.price) : getEffectiveProductPrice(prodObj);
          normalBundlePrice += unitP * Number(req.qty || 1);
        });

        if (maxTimes > 0 && maxTimes < Infinity && normalBundlePrice > comboPriceNow(cb)) {
          cb.items.forEach(req => {
            rem[req.code] -= maxTimes * Number(req.qty || 1);
          });
          const saving = (normalBundlePrice - comboPriceNow(cb)) * maxTimes;
          totalDiscount += saving;
          applied.push({ name: cb.name, count: maxTimes, saving });
        }
      });

      return { applied, totalDiscount };
    }

    function getCartTotal() {
      const subtotal = cart.reduce((acc, item) => acc + item.price * item.qty, 0);
      const { totalDiscount } = evaluateAppliedCombos(cart);
      return Math.max(0, subtotal - totalDiscount);
    }

    function renderCart() {
      const tbody = document.getElementById('cartBody');
      const emptyEl = document.getElementById('cartEmpty');
      const clearBtn = document.getElementById('btnClearCart');
      if (!tbody) return;
      tbody.innerHTML = '';

      if (cart.length === 0) {
        emptyEl.style.display = 'block';
        clearBtn.style.display = 'none';
      } else {
        emptyEl.style.display = 'none';
        clearBtn.style.display = 'inline-flex';
      }
      try { updateHoldButtons(); } catch (e) {}

      let totalUnits = 0;
      cart.forEach(item => {
        totalUnits += item.qty;
        const tr = document.createElement('tr');
        const prodRef = products.find(p => p.code === item.code);
        const isTimedPromo = prodRef && prodRef.timedDiscount && Number(prodRef.timedDiscount.expiresAt || 0) > Date.now();
        const promoTagHtml = isTimedPromo
          ? ` <span class="badge badge-qr" style="font-size:0.68rem; margin-left:4px;">⏰ -${prodRef.timedDiscount.percent}%</span>`
          : '';
        tr.innerHTML = `
          <td style="color:#a1a1aa; font-family:monospace;">${escapeHtml(item.code)}</td>
          <td style="font-weight:600;">${escapeHtml(item.name)}${promoTagHtml}</td>
          <td>${formatMoney(item.price)}</td>
          <td>
            <div class="qty-control">
              <button class="qty-btn" onclick="changeQty('${escAttr(item.code)}', -1)">-</button>
              <span class="qty-val">${item.qty}</span>
              <button class="qty-btn" onclick="changeQty('${escAttr(item.code)}', 1)">+</button>
            </div>
          </td>
          <td style="font-weight:700;">${formatMoney(item.price * item.qty)}</td>
          <td style="text-align:center;">
            <button class="remove-btn" onclick="removeItem('${escAttr(item.code)}')" title="Quitar producto">✕</button>
          </td>
        `;
        tbody.appendChild(tr);
      });

      const { applied, totalDiscount } = evaluateAppliedCombos(cart);
      document.getElementById('cartTotalDisplay').textContent = formatMoney(getCartTotal());
      const comboNote = applied.length > 0
        ? ` · 🎁 Combo aplicado (-${formatMoney(totalDiscount)})`
        : '';
      document.getElementById('cartCountDisplay').textContent =
        totalUnits + (totalUnits === 1 ? ' artículo' : ' artículos') + comboNote;
    }

    let searchActiveIndex = -1;

    function highlightSearchItem(items) {
      items.forEach((el, idx) => {
        if (idx === searchActiveIndex) {
          el.style.background = '#27272a';
          el.scrollIntoView({ block: 'nearest' });
        } else {
          el.style.background = '';
        }
      });
    }

    if (barcodeInput) {
      barcodeInput.addEventListener('keydown', (e) => {
        const dropdownOpen = searchDropdown && searchDropdown.style.display === 'block';
        const optionEls = dropdownOpen ? Array.from(searchDropdown.querySelectorAll('.search-item')) : [];

        if (e.key === 'ArrowDown' && optionEls.length > 0) {
          e.preventDefault();
          searchActiveIndex = (searchActiveIndex + 1) % optionEls.length;
          highlightSearchItem(optionEls);
          return;
        }
        if (e.key === 'ArrowUp' && optionEls.length > 0) {
          e.preventDefault();
          searchActiveIndex = (searchActiveIndex - 1 + optionEls.length) % optionEls.length;
          highlightSearchItem(optionEls);
          return;
        }

        if (e.key === 'Enter') {
          e.preventDefault();
          const val = barcodeInput.value.trim();
          const normVal = stripAccents(val);
          if (dropdownOpen && searchActiveIndex >= 0 && optionEls[searchActiveIndex]) {
            optionEls[searchActiveIndex].click();
            return;
          }
          searchDropdown.style.display = 'none';
          searchActiveIndex = -1;
          if (!val) return;
          // Atajo: "6*" + escanear (o "6*" y Enter) agrega 6 unidades del próximo producto.
          const multMatch = val.match(/^(\d{1,3})\s*\*\s*(.*)$/);
          if (multMatch) {
            const multEl = document.getElementById('scanMultiplierInput');
            if (multEl) { multEl.value = String(Math.max(1, Math.min(999, Number(multMatch[1]) || 1))); normalizeScanMultiplier(); }
            const rest = multMatch[2].trim();
            barcodeInput.value = rest;
            if (!rest) { showToast('Próximo producto: x' + (multEl ? multEl.value : multMatch[1])); return; }
            barcodeInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            return;
          }
          const exact = products.find(p => p.code.toLowerCase() === val.toLowerCase());
          if (exact) {
            addToCart(exact.code);
          } else {
            const partial = products.find(p => stripAccents(p.name).includes(normVal) || stripAccents(p.code).includes(normVal));
            if (partial) addToCart(partial.code);
            else addToCart(val);
          }
          barcodeInput.value = '';
          focusScanner();
        }
      });

      barcodeInput.addEventListener('input', () => {
        const q = stripAccents(barcodeInput.value.trim());
        searchActiveIndex = -1;
        if (!q || /^\d+$/.test(q)) {
          searchDropdown.style.display = 'none';
          return;
        }
        const matches = products.filter(p =>
          stripAccents(p.name).includes(q) || stripAccents(p.code).includes(q)
        );
        if (matches.length === 0) {
          searchDropdown.style.display = 'none';
          return;
        }
        searchDropdown.innerHTML = '';
        matches.slice(0, 6).forEach((m, idx) => {
          const div = document.createElement('div');
          div.className = 'search-item';
          div.innerHTML = `
            <div>
              <strong>${escapeHtml(m.name)}</strong>
              <div style="font-size:0.78rem; color:#a1a1aa;">Cód: ${escapeHtml(m.code)}</div>
            </div>
            <strong>${formatMoney(m.price)}</strong>
          `;
          div.onmouseenter = () => {
            searchActiveIndex = idx;
            highlightSearchItem(Array.from(searchDropdown.querySelectorAll('.search-item')));
          };
          div.onclick = () => {
            addToCart(m.code);
            barcodeInput.value = '';
            searchDropdown.style.display = 'none';
            searchActiveIndex = -1;
            focusScanner();
          };
          searchDropdown.appendChild(div);
        });
        searchDropdown.style.display = 'block';
      });
    }

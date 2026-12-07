    /* =========================================================
       CAJA: VENTA EN ESPERA y QUITAR EL ÚLTIMO PRODUCTO (v18)
       ========================================================= */
    const HELD_KEY = 'paso_pos_held_v1';
    const HELD_MAX = 9;
    let heldSales = loadData(HELD_KEY, []);
    if (!Array.isArray(heldSales)) heldSales = [];
    function saveHeldSales() { saveData(HELD_KEY, heldSales); updateHoldButtons(); }

    function cartBusy() {
      return (typeof paymentInProgress === 'function' && paymentInProgress()) ||
        (typeof activeMpOrder !== 'undefined' && (activeMpOrder || mpPending));
    }
    function updateHoldButtons() {
      const has = cart.length > 0;
      const hold = document.getElementById('btnHoldSale');
      if (hold) hold.style.display = has ? 'inline-flex' : 'none';
      const undo = document.getElementById('btnUndoLast');
      if (undo) undo.style.display = has ? 'inline-flex' : 'none';
      const list = document.getElementById('btnHeldSales');
      if (list) list.style.display = heldSales.length ? 'inline-flex' : 'none';
      const n = document.getElementById('heldSalesCount');
      if (n) n.textContent = String(heldSales.length);
    }
    function cartSummaryText(list) {
      return (list || []).map(i => `${i.qty}x ${i.name}`).join(', ');
    }
    function cartTotalOf(list) {
      const saved = cart;
      try { cart = list; return getCartTotal(); } finally { cart = saved; }
    }
    function resetCartState() {
      cart = [];
      lastScanStack = [];
      selectedCustomerDni = null;
      qrActive = false;
      qrDisplayAmount = null;
      renderCart();
      renderSelectedCustomerUI();
      broadcastState('CART_CLEAR');
    }

    /* ---------- Venta en espera ---------- */
    function holdCurrentSale(silent) {
      if (!cart.length) return false;
      if (cartBusy()) { showToast('Hay un cobro con QR o tarjeta en curso. Cancelalo antes de dejar la venta en espera.', true); return false; }
      if (heldSales.length >= HELD_MAX) { showToast('Ya hay ' + HELD_MAX + ' ventas en espera. Retomá o descartá alguna.', true); return false; }
      const cust = getSelectedCustomer();
      const total = getCartTotal();
      heldSales.push({ id: String(Date.now()) + Math.floor(Math.random() * 1000), at: new Date().toISOString(), cart: JSON.parse(JSON.stringify(cart)), customerDni: cust ? cust.dni : '', customerName: cust ? cust.name : '', total });
      recordAuditEvent('VENTA_EN_ESPERA', cartSummaryText(cart), total);
      saveHeldSales();
      resetCartState();
      if (!silent) showToast('⏸ Venta guardada en espera (' + formatMoney(total) + '). Ya podés atender al siguiente.');
      focusScanner();
      return true;
    }
    function heldSaleWhen(h) {
      const d = new Date(h.at);
      const t = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
      return localDateStamp(d) === localDateStamp(new Date()) ? t : d.toLocaleDateString('es-AR') + ' ' + t;
    }
    function openHeldSalesModal() {
      if (!heldSales.length) { closePasoModal('heldSalesModal'); updateHoldButtons(); return; }
      const html = `<p style="font-size:.84rem;color:#a1a1aa;margin-bottom:10px;">Compras guardadas a un costado. <b>Retomar</b> la vuelve a poner en la caja tal cual estaba.</p>` +
        heldSales.slice().reverse().map(h => `
          <div style="border-top:1px solid #27272a; padding:10px 0;">
            <div style="display:flex; justify-content:space-between; gap:8px;">
              <strong>⏸ ${escapeHtml(heldSaleWhen(h))}${h.customerName ? ' · ' + escapeHtml(h.customerName) : ''}</strong>
              <strong style="color:#fbbf24;">${formatMoney(cartTotalOf(h.cart))}</strong>
            </div>
            <div style="font-size:.8rem; color:#d4d4d8; margin-top:3px; overflow-wrap:anywhere;">${escapeHtml(cartSummaryText(h.cart))}</div>
            <div style="display:flex; gap:8px; margin-top:8px;">
              <button class="btn btn-green" type="button" style="flex:1;" onclick="resumeHeldSale('${escAttr(h.id)}')">▶ Retomar</button>
              <button class="btn btn-red" type="button" onclick="discardHeldSale('${escAttr(h.id)}')">Descartar</button>
            </div>
          </div>`).join('');
      if (document.getElementById('heldSalesModal')) setPasoModalBody('heldSalesModal', html);
      else openPasoModal('heldSalesModal', '⏸ Ventas en espera', html, 480);
    }
    function resumeHeldSale(id) {
      const idx = heldSales.findIndex(h => h.id === String(id));
      if (idx < 0) return;
      if (cartBusy()) { showToast('Hay un cobro con QR o tarjeta en curso. Terminalo o cancelalo primero.', true); return; }
      const h = heldSales[idx];
      if (cart.length) {
        if (!confirm('La compra que estás armando queda en espera y se retoma la de las ' + heldSaleWhen(h) + '. ¿Seguir?')) return;
        heldSales.splice(idx, 1);
        if (!holdCurrentSale(true)) { heldSales.splice(idx, 0, h); return; }
      } else {
        heldSales.splice(idx, 1);
      }
      cart = (h.cart || []).map(i => ({ ...i }));
      lastScanStack = [];
      const cust = h.customerDni ? customers.find(c => String(c.dni) === String(h.customerDni)) : null;
      selectedCustomerDni = cust ? cust.dni : null;
      qrActive = false;
      qrDisplayAmount = null;
      saveHeldSales();
      renderCart();
      renderSelectedCustomerUI();
      broadcastState('CART_UPDATE');
      closePasoModal('heldSalesModal');
      showToast('▶ Venta retomada');
      focusScanner();
    }
    function discardHeldSale(id) {
      const idx = heldSales.findIndex(h => h.id === String(id));
      if (idx < 0) return;
      const h = heldSales[idx];
      if (!confirm('¿Descartar la venta en espera de ' + formatMoney(cartTotalOf(h.cart)) + '? No se cobra nada.')) return;
      heldSales.splice(idx, 1);
      recordAuditEvent('VENTA_EN_ESPERA_DESCARTADA', cartSummaryText(h.cart), cartTotalOf(h.cart));
      saveHeldSales();
      openHeldSalesModal();
    }
    // Al cerrar el turno, avisa si quedó alguna venta en espera.
    if (typeof openShiftCloseModal === 'function') {
      const openShiftCloseModalBase = openShiftCloseModal;
      openShiftCloseModal = function () {
        if (heldSales.length && !confirm('Hay ' + heldSales.length + (heldSales.length === 1 ? ' venta' : ' ventas') + ' en espera sin cobrar (botón ⏸ En espera).\n\n¿Cerrar el turno igual? Quedan guardadas para retomarlas después.')) return;
        return openShiftCloseModalBase.apply(this, arguments);
      };
    }

    /* ---------- Quitar el último producto ---------- */
    function undoLastScan() {
      if (!cart.length) return;
      if (cartBusy()) { showToast('Hay un cobro con QR o tarjeta en curso. Cancelalo antes de quitar productos.', true); return; }
      let entry = null, line = null;
      while (lastScanStack.length) {
        const e = lastScanStack.pop();
        const l = cart.find(i => i.code === e.code);
        if (l && l.qty > 0) { entry = e; line = l; break; }
      }
      if (!line) { line = cart[cart.length - 1]; entry = { code: line.code, qty: 1, batchId: null }; }
      const q = Math.max(1, Math.min(Number(entry.qty || 1), Number(line.qty || 0)));
      line.qty -= q;
      if (entry.batchId && line.batches && line.batches[entry.batchId]) {
        line.batches[entry.batchId] -= q;
        if (line.batches[entry.batchId] <= 0) delete line.batches[entry.batchId];
      }
      if (line.qty <= 0) cart = cart.filter(i => i !== line);
      recordAuditEvent('QUITAR_ULTIMO', `${q}x ${line.name}`, line.price * q);
      qrActive = false;
      qrDisplayAmount = null;
      renderCart();
      renderSelectedCustomerUI();
      broadcastState('CART_UPDATE');
      showToast('↶ Se quitó: ' + q + 'x ' + line.name);
      focusScanner();
    }
    // Tecla Supr: quita el último producto (si no se está escribiendo algo).
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Delete') return;
      if (document.body.classList.contains('customer-mode')) return;
      if (document.getElementById('mobileOwnerView')?.style.display === 'flex') return;
      if (Array.from(document.querySelectorAll('.modal-backdrop')).some(m => m.classList.contains('open'))) return;
      const t = e.target;
      const scan = document.getElementById('barcodeInput');
      const editable = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (editable && t !== scan) return;
      if (t === scan && scan.value.trim() !== '') return;
      if (!cart.length) return;
      e.preventDefault();
      undoLastScan();
    }, true);

    setTimeout(updateHoldButtons, 500);

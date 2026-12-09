    /* =========================================================
       PEDIDOS EN CAMINO, TANDAS CON VENCIMIENTO Y ETIQUETAS DE PRECIO
       - La cajera recibe la mercadería sin ver precios; el dueño aprueba
       - Productos por tanda (ej. sándwiches): código propio y vencimiento
       - Etiquetas para los productos cuyo precio cambió
       ========================================================= */

    /* ---------- Ventanas (se arman solas, sin tocar el HTML) ---------- */
    function openPasoModal(id, title, html, width) {
      closePasoModal(id);
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop open';
      wrap.id = id;
      wrap.dataset.dynamic = '1';
      const box = document.createElement('div');
      box.className = 'modal-box';
      box.style.cssText = 'max-width:' + (width || 560) + 'px; max-height:92vh; overflow-y:auto;';
      const head = document.createElement('div');
      head.className = 'modal-head';
      const h = document.createElement('h3');
      h.textContent = title;
      const x = document.createElement('button');
      x.className = 'btn'; x.type = 'button'; x.textContent = '✕';
      x.onclick = () => closePasoModal(id);
      head.appendChild(h); head.appendChild(x);
      const body = document.createElement('div');
      body.id = id + 'Body';
      body.innerHTML = html;
      box.appendChild(head); box.appendChild(body);
      wrap.appendChild(box);
      document.body.appendChild(wrap);
      return body;
    }
    function closePasoModal(id) { const el = document.getElementById(id); if (el) { el.remove(); if (typeof afterModalClosed === 'function') afterModalClosed(); } }
    function setPasoModalBody(id, html) { const b = document.getElementById(id + 'Body'); if (b) b.innerHTML = html; }

    /* ---------- Fechas ---------- */
    function isoToday() { return localDateStamp(); }
    function isoAddDays(iso, n) {
      const [y, m, d] = iso.split('-').map(Number);
      return localDateStamp(new Date(y, m - 1, d + n));
    }
    function isoDaysFromToday(iso) {
      const [y, m, d] = String(iso).split('-').map(Number);
      const t = new Date(); const t0 = new Date(t.getFullYear(), t.getMonth(), t.getDate());
      return Math.round((new Date(y, m - 1, d) - t0) / 86400000);
    }
    function fmtDM(iso) { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : ''; }

    /* =========================================================
       PEDIDOS EN CAMINO
       ========================================================= */
    const ORDERS_KEY = 'paso_pos_orders_v1';
    let purchaseOrders = loadData(ORDERS_KEY, []);
    if (!Array.isArray(purchaseOrders)) purchaseOrders = [];

    function saveOrders() { saveData(ORDERS_KEY, purchaseOrders); pushToCloud(); }

    // Cantidad ya pedida y todavía sin aprobar (no se vuelve a sugerir).
    function pendingOrderQty(code) {
      let q = 0;
      purchaseOrders.forEach(o => {
        if (!o || (o.status !== 'sent' && o.status !== 'received')) return;
        (o.items || []).forEach(it => { if (String(it.code) === String(code)) q += Number(it.qty || 0); });
      });
      return q;
    }

    // Se llama al mandar el pedido por WhatsApp.
    function registerOrderSent(supplier, rows) {
      const items = (rows || []).map(r => ({ code: String(r.code), name: String(r.name || r.code), qty: Math.max(0, Math.floor(Number(r.qty || 0))) })).filter(i => i.qty > 0);
      if (!items.length) return null;
      const now = new Date();
      const order = {
        id: generateUniqueNumericId(),
        supplier: String(supplier || 'Sin Proveedor'),
        status: 'sent',
        createdAt: now.toISOString(),
        dateStr: now.toLocaleDateString('es-AR'),
        deliveryDate: localDateStamp(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)),
        payCash: 0,
        items
      };
      purchaseOrders.unshift(order);
      saveOrders();
      renderOrdersEverywhere();
      showToast('📦 Pedido a ' + order.supplier + ' anotado como "en camino"');
      return order;
    }

    function ordersToReceive() { return purchaseOrders.filter(o => o && o.status === 'sent'); }
    // Pedidos que vienen hoy (o ya deberían haber llegado).
    function ordersDueToday() {
      const today = localDateStamp();
      return ordersToReceive().filter(o => !o.deliveryDate || o.deliveryDate <= today);
    }
    function deliveryLabel(o) {
      if (!o.deliveryDate) return '';
      const today = localDateStamp();
      if (o.deliveryDate === today) return 'hoy';
      if (o.deliveryDate < today) return 'tendría que haber venido el ' + o.deliveryDate.split('-').reverse().slice(0, 2).join('/');
      const d = new Date(o.deliveryDate + 'T12:00:00');
      return d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric' });
    }
    // Con el cierre a ciegas, a la cajera no se le muestra cuánto efectivo debería haber: solo si alcanza.
    function cashHintForCashier(amount) {
      const now = cashInDrawerNow();
      if (now === null) return '';
      if (typeof blindCloseOn === 'function' && blindCloseOn()) return now >= Number(amount || 0) ? '✓ En la caja alcanza' : '⚠️ En la caja no alcanza para todo';
      return 'En la caja hay ' + formatMoney(now);
    }
    function cashInDrawerNow() {
      try { return computeOpenShift().expected; } catch (e) { return null; }
    }
    function postponeDelivery(orderId) {
      const o = purchaseOrders.find(x => String(x.id) === String(orderId));
      if (!o || o.status !== 'sent') return;
      const t = new Date();
      o.deliveryDate = localDateStamp(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1));
      saveOrders(); renderOrdersEverywhere();
      showToast('📅 ' + o.supplier + ' pasa para mañana');
    }
    function ordersToApprove() { return purchaseOrders.filter(o => o && o.status === 'received'); }

    // La cajera ve el pedido recién el día que el proveedor confirmó que viene (y sigue si se atrasa).
    function updateOrdersBadge() {
      const btn = document.getElementById('ordersToReceiveBtn');
      if (!btn) return;
      const due = ordersDueToday();
      const n = due.length;
      btn.style.display = n > 0 ? '' : 'none';
      if (due.length === 1) {
        const o = due[0];
        btn.innerHTML = '🚚 Hoy viene ' + escapeHtml(o.supplier) + (Number(o.payCash) > 0 ? ' · darle ' + formatMoney(o.payCash) : '');
      } else if (due.length > 1) {
        btn.innerHTML = '🚚 Hoy vienen ' + due.length + ' proveedores';
      } else {
        btn.innerHTML = '📦 Pedidos por recibir (<span id="ordersToReceiveCount">' + n + '</span>)';
      }
      const c = document.getElementById('ordersToReceiveCount'); if (c) c.textContent = String(n);
    }

    /* ----- Cajera: recibir mercadería (sin precios) ----- */
    function openReceiveOrdersModal() {
      renderReceiveOrders();
    }
    function renderReceiveOrders() {
      const list = ordersDueToday();
      if (!list.length) {
        closePasoModal('receiveOrdersModal');
        updateOrdersBadge();
        return;
      }
      const cards = list.map(o => `
        <div style="background:#050505; border:1px solid #27272a; border-radius:12px; padding:12px; margin-bottom:12px;">
          <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:8px;">
            <strong style="color:#fbbf24; font-size:1.02rem;">🏭 ${escapeHtml(o.supplier)}</strong>
            <span style="font-size:0.78rem; color:#a1a1aa;">${o.deliveryDate ? 'Viene: ' + escapeHtml(deliveryLabel(o)) : 'Pedido del ' + escapeHtml(o.dateStr || '')}</span>
          </div>
          ${Number(o.payCash) > 0 ? `<div style="background:rgba(251,191,36,0.08); border:1px solid rgba(251,191,36,0.35); border-radius:10px; padding:8px 10px; margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; gap:8px; align-items:center;">
              <div><div style="font-size:0.8rem; color:#fbbf24; font-weight:700;">💵 Darle en efectivo</div><div style="font-size:0.72rem; color:#a1a1aa;">${cashHintForCashier(o.payCash)}</div></div>
              <input class="input-ctrl rcv-pay" type="number" min="0" step="100" inputmode="numeric" data-order="${escapeHtml(String(o.id))}" value="${Number(o.payCash)}" style="width:120px; text-align:right; font-weight:700;"/>
            </div>
            <div style="font-size:0.72rem; color:#a1a1aa; margin-top:4px;">Si no alcanza o necesitás dejar cambio, poné lo que le das. Se descuenta solo de la caja.</div>
          </div>` : `<div style="font-size:0.76rem; color:#a1a1aa; margin-bottom:6px;">💳 No hay que darle efectivo (se le paga por transferencia).</div>`}
          ${(o.items || []).map(it => `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 0; border-top:1px solid #27272a;">
              <div style="min-width:0;"><div style="font-weight:600;">${escapeHtml(it.name)}</div><div style="font-size:0.74rem; color:#a1a1aa;">Pedido: ${Number(it.qty)}</div></div>
              <input class="input-ctrl rcv-qty" type="number" min="0" step="1" inputmode="numeric" data-order="${escapeHtml(String(o.id))}" data-code="${escapeHtml(it.code)}" data-ordered="${Number(it.qty)}" value="${Number(it.qty)}" oninput="onReceiveInputChange('${escAttr(String(o.id))}')" style="width:84px; text-align:center; font-size:1.1rem;"/>
            </div>`).join('')}
          ${(!o.deliveryDate || o.deliveryDate <= localDateStamp()) ? `<button class="btn" type="button" onclick="postponeDelivery('${escAttr(String(o.id))}')" style="width:100%; margin-top:8px;">📅 No vino: viene mañana</button>` : ''}
          <button class="btn btn-green btn-lg" id="rcvBtn_${escAttr(String(o.id))}" onclick="submitReception('${escAttr(String(o.id))}')" style="width:100%; margin-top:10px;">✓ Llegó todo bien</button>
        </div>`).join('');
      const html = '<p style="font-size:0.84rem; color:#a1a1aa; margin-bottom:10px;">Contá lo que trae el proveedor. Si coincide, tocá "Llegó todo bien". Si hay diferencias, corregí las cantidades y enviá.</p>' + cards;
      if (document.getElementById('receiveOrdersModal')) setPasoModalBody('receiveOrdersModal', html);
      else openPasoModal('receiveOrdersModal', '📦 Pedidos por recibir', html, 560);
      updateOrdersBadge();
    }
    function receiveInputsFor(orderId) {
      return Array.from(document.querySelectorAll('.rcv-qty')).filter(i => i.dataset.order === String(orderId));
    }
    function onReceiveInputChange(orderId) {
      const diff = receiveInputsFor(orderId).some(i => Number(i.value || 0) !== Number(i.dataset.ordered));
      const btn = document.getElementById('rcvBtn_' + orderId);
      if (!btn) return;
      btn.textContent = diff ? '📨 Enviar con diferencias' : '✓ Llegó todo bien';
      btn.className = 'btn btn-lg ' + (diff ? 'btn-amber' : 'btn-green');
    }
    function submitReception(orderId) {
      const o = purchaseOrders.find(x => String(x.id) === String(orderId));
      if (!o || o.status !== 'sent') return;
      const inputs = receiveInputsFor(orderId);
      const diffs = [];
      o.items.forEach(it => {
        const inp = inputs.find(i => i.dataset.code === String(it.code));
        const got = inp ? Math.max(0, Math.floor(Number(inp.value || 0))) : Number(it.qty);
        it.receivedQty = got;
        if (got !== Number(it.qty)) diffs.push(`• ${it.name}: pedido ${it.qty}, llegó ${got}`);
      });
      // Plata entregada al proveedor: se descuenta sola de la caja como retiro.
      const payInp = document.querySelector('.rcv-pay[data-order="' + String(orderId) + '"]');
      const planned = Math.max(0, Number(o.payCash || 0));
      const paid = payInp ? Math.max(0, Math.round(Number(payInp.value || 0))) : 0;
      const cashNow = cashInDrawerNow();
      if (paid > 0 && cashNow !== null && paid > cashNow) {
        showToast((typeof blindCloseOn === 'function' && blindCloseOn() ? 'En la caja no alcanza' : 'En la caja hay ' + formatMoney(cashNow)) + ': no podés entregar ' + formatMoney(paid), true);
        return;
      }
      if (paid > 0) {
        const nowP = new Date();
        cashOutflows.unshift({
          id: generateUniqueNumericId(), isoDate: nowP.toISOString(), dateStr: nowP.toLocaleDateString('es-AR'),
          timeStr: nowP.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
          amount: paid, by: 'Caja (recepción)', reason: 'Pago a ' + o.supplier + ' (pedido)'
        });
        saveData(KEYS.CASHOUTS, cashOutflows);
        recordAuditEvent('RETIRO_CAJA', 'Pago a ' + o.supplier + ' (pedido)', paid);
        try { renderShiftCashOutList(); } catch (e) {}
      }
      o.paidCash = paid;
      o.payShort = Math.max(0, planned - paid);
      o.status = 'received';
      o.receivedAt = new Date().toISOString();
      saveOrders();
      if (paid > 0) diffs.push('💵 Se le pagó ' + formatMoney(paid) + ' en efectivo (descontado de la caja)');
      if (o.payShort > 0) diffs.push('⚠️ Faltó pagar ' + formatMoney(o.payShort));
      const onlyMoney = o.items.every(it => Number(it.receivedQty) === Number(it.qty));
      const msg = (diffs.length && !onlyMoney)
        ? `📦 Recepción de ${o.supplier}: hay diferencias\n${diffs.join('\n')}\n\nEntrá a la Vista Dueño → Pedidos para revisarla y aceptarla.`
        : `📦 Recepción de ${o.supplier}: llegó todo bien (${o.items.length} productos).` + (diffs.length ? '\n' + diffs.join('\n') : '') + `\n\nEntrá a la Vista Dueño → Pedidos para aceptarla y sumar el stock.`;
      notifyOwner(msg);
      showToast(diffs.length ? '📨 Recepción enviada con diferencias' : '✓ Recepción enviada');
      renderOrdersEverywhere();
    }

    /* ----- Dueño: pedidos en camino y recepciones por aprobar ----- */
    function ordersTrackingHtml(containerId) {
      const sent = purchaseOrders.filter(o => o && o.status === 'sent');
      const recv = ordersToApprove();
      if (!sent.length && !recv.length) return '';
      const cid = escAttr(containerId);
      let html = '';
      try { html += cashPlanHtml(); } catch (e) {}
      if (recv.length) {
        html += '<h4 style="margin:6px 0 8px; color:#34d399;">✅ Recibidos: falta tu OK (' + recv.length + ')</h4>';
        html += recv.map(o => `
          <div style="background:#050505; border:1px solid #166534; border-radius:12px; padding:12px; margin-bottom:10px;">
            <strong style="color:#fbbf24;">🏭 ${escapeHtml(o.supplier)}</strong>
            <div style="font-size:0.74rem; color:#a1a1aa; margin-bottom:6px;">Pedido del ${escapeHtml(o.dateStr || '')} · lo cargó la caja</div>
            ${Number(o.paidCash) > 0 ? `<div style="font-size:0.8rem; color:#d4d4d8; margin-bottom:4px;">💵 Se le pagó ${formatMoney(o.paidCash)} en efectivo (ya descontado de la caja)</div>` : ''}
            ${Number(o.payShort) > 0 ? `<div style="font-size:0.84rem; color:#fbbf24; font-weight:700; margin-bottom:6px;">⚠️ Faltó pagar ${formatMoney(o.payShort)}</div>` : ''}
            ${(o.items || []).map(it => {
              const diff = Number(it.receivedQty) !== Number(it.qty);
              return `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 0; border-top:1px solid #27272a;">
                <div style="min-width:0;"><div style="font-weight:600;">${escapeHtml(it.name)}</div><div style="font-size:0.74rem; color:${diff ? '#fca5a5' : '#a1a1aa'};">Pedido ${Number(it.qty)} · llegó ${Number(it.receivedQty)}${diff ? ' ⚠️' : ''}</div></div>
                <input class="input-ctrl ord-qty" type="number" min="0" step="1" inputmode="numeric" data-order="${escapeHtml(String(o.id))}" data-code="${escapeHtml(it.code)}" value="${Number(it.receivedQty)}" style="width:84px; text-align:center;"/>
              </div>`;
            }).join('')}
            <div style="display:flex; gap:8px; margin-top:10px;">
              <button class="btn" onclick="ownerReopenOrder('${escAttr(String(o.id))}')" style="flex:1;">↩ Volver a "en camino"</button>
              <button class="btn btn-green" onclick="ownerApproveOrder('${escAttr(String(o.id))}','${cid}')" style="flex:2;">✓ Aceptar y sumar al stock</button>
            </div>
          </div>`).join('');
      }
      if (sent.length) {
        html += '<h4 style="margin:10px 0 8px; color:#fbbf24;">🚚 En camino (' + sent.length + ')</h4>';
        html += sent.map(o => `
          <div style="background:#050505; border:1px solid #27272a; border-radius:12px; padding:12px; margin-bottom:10px;">
            <strong style="color:#fbbf24;">🏭 ${escapeHtml(o.supplier)}</strong>
            <div style="font-size:0.74rem; color:#a1a1aa; margin-bottom:6px;">Pedido del ${escapeHtml(o.dateStr || '')}${o.deliveryDate ? ' · viene ' + escapeHtml(deliveryLabel(o)) + (o.deliveryDate > localDateStamp() ? ' (la caja lo ve ese día)' : '') : ''} · si el proveedor tiene menos, corregí la cantidad</div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:6px;">
              <label style="font-size:0.72rem; color:#a1a1aa;">Viene el día
                <input class="input-ctrl ord-date" type="date" data-order="${escapeHtml(String(o.id))}" value="${escapeHtml(o.deliveryDate || '')}"/></label>
              <label style="font-size:0.72rem; color:#a1a1aa;">Darle en efectivo ($0 = transferencia)
                <input class="input-ctrl ord-pay" type="number" min="0" step="100" inputmode="numeric" data-order="${escapeHtml(String(o.id))}" value="${Number(o.payCash || 0)}"/></label>
            </div>
            ${(o.items || []).map(it => `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 0; border-top:1px solid #27272a;">
              <div style="font-weight:600; min-width:0;">${escapeHtml(it.name)}</div>
              <input class="input-ctrl ord-qty" type="number" min="0" step="1" inputmode="numeric" data-order="${escapeHtml(String(o.id))}" data-code="${escapeHtml(it.code)}" value="${Number(it.qty)}" style="width:84px; text-align:center;"/>
            </div>`).join('')}
            <div style="display:flex; gap:8px; margin-top:10px;">
              <button class="btn" onclick="ownerCancelOrder('${escAttr(String(o.id))}')" style="flex:1;">Cancelar pedido</button>
              <button class="btn btn-white" onclick="ownerSaveOrder('${escAttr(String(o.id))}','${cid}')" style="flex:1;">Guardar cambios</button>
            </div>
          </div>`).join('');
      }
      return html;
    }
    function renderOrdersTracking(containerId) {
      const el = document.getElementById(containerId);
      if (!el) return;
      el.innerHTML = ordersTrackingHtml(containerId);
    }
    function renderOrdersEverywhere() {
      ['mobOrdersTracking', 'adminOrdersTracking'].forEach(renderOrdersTracking);
      try { renderReceiveOrdersIfOpen(); } catch (e) {}
      updateOrdersBadge();
      try { renderRestockSuggestions(); } catch (e) {}
      try { if (document.getElementById('mobOrdersList')) renderMobileOrders(); } catch (e) {}
      try { renderMobileReview(); } catch (e) {}
    }
    function renderReceiveOrdersIfOpen() { if (document.getElementById('receiveOrdersModal')) renderReceiveOrders(); }
    function ordInputs(orderId, containerId) {
      const root = (containerId && document.getElementById(containerId)) || document;
      return Array.from(root.querySelectorAll('.ord-qty')).filter(i => i.dataset.order === String(orderId));
    }

    function ownerSaveOrder(orderId, containerId) {
      const o = purchaseOrders.find(x => String(x.id) === String(orderId));
      if (!o || o.status !== 'sent') return;
      const inputs = ordInputs(orderId, containerId);
      o.items = o.items.map(it => {
        const inp = inputs.find(i => i.dataset.code === String(it.code));
        return { ...it, qty: inp ? Math.max(0, Math.floor(Number(inp.value || 0))) : it.qty };
      }).filter(it => it.qty > 0);
      const root = (containerId && document.getElementById(containerId)) || document;
      const dInp = Array.from(root.querySelectorAll('.ord-date')).find(i => i.dataset.order === String(orderId));
      const pInp = Array.from(root.querySelectorAll('.ord-pay')).find(i => i.dataset.order === String(orderId));
      if (dInp && /^\d{4}-\d{2}-\d{2}$/.test(dInp.value)) o.deliveryDate = dInp.value;
      if (pInp) o.payCash = Math.max(0, Math.round(Number(pInp.value || 0)));
      if (!o.items.length) o.status = 'cancelled';
      saveOrders(); renderOrdersEverywhere();
      showToast(o.status === 'cancelled' ? 'Pedido cancelado (sin cantidades)' : '✓ Pedido actualizado');
    }
    function ownerCancelOrder(orderId) {
      const o = purchaseOrders.find(x => String(x.id) === String(orderId));
      if (!o || !confirm('¿Cancelar el pedido a ' + o.supplier + '? Los productos vuelven a aparecer en las sugerencias.')) return;
      o.status = 'cancelled'; saveOrders(); renderOrdersEverywhere();
    }
    function ownerReopenOrder(orderId) {
      const o = purchaseOrders.find(x => String(x.id) === String(orderId));
      if (!o || o.status !== 'received') return;
      o.status = 'sent'; (o.items || []).forEach(it => { delete it.receivedQty; });
      saveOrders(); renderOrdersEverywhere();
    }
    function ownerApproveOrder(orderId, containerId) {
      const o = purchaseOrders.find(x => String(x.id) === String(orderId));
      if (!o || o.status !== 'received') return;
      const inputs = ordInputs(orderId, containerId);
      let units = 0;
      o.items.forEach(it => {
        const inp = inputs.find(i => i.dataset.code === String(it.code));
        const q = Math.max(0, Math.floor(Number(inp ? inp.value : it.receivedQty) || 0));
        it.receivedQty = q;
        const p = products.find(x => String(x.code) === String(it.code));
        if (p && q > 0) {
          p.stock = Math.max(0, Number(p.stock || 0)) + q;
          p.updatedAt = Date.now();
          recordStockMovement(p.code, q, 'recepción de pedido');
          units += q;
        }
      });
      o.status = 'approved';
      o.approvedAt = new Date().toISOString();
      saveData(KEYS.PRODUCTS, products);
      saveOrders();
      try { refreshAllActiveViews(); } catch (e) {}
      renderOrdersEverywhere();
      showToast('✓ Recepción aceptada: ' + units + ' unidades sumadas al stock');
    }

    /* =========================================================
       TANDAS CON VENCIMIENTO (ej. sándwiches)
       ========================================================= */
    const BATCHES_KEY = 'paso_pos_batches_v1';
    let productBatches = loadData(BATCHES_KEY, []);
    if (!Array.isArray(productBatches)) productBatches = [];
    function saveBatches() { saveData(BATCHES_KEY, productBatches); pushToCloud(); }

    function findBatchByCode(code) {
      const c = String(code || '').trim().toLowerCase();
      if (!c) return null;
      return productBatches.find(b => b && String(b.code).toLowerCase() === c) || null;
    }
    function batchInfo(b) {
      const remaining = Math.max(0, Number(b.qty || 0) - Number(b.sold || 0));
      const daysLeft = isoDaysFromToday(b.expiry);
      return { remaining, daysLeft, expired: Boolean(b.discarded) || daysLeft < 0 };
    }
    function nextBatchCode(productCode, elabIso) {
      const ymd = elabIso.replace(/-/g, '').slice(2);
      let n = 1;
      while (productBatches.some(b => b && String(b.code) === `${productCode}-${ymd}-${n}`)) n++;
      return `${productCode}-${ymd}-${n}`;
    }
    function createBatch(productCode, qty, elabIso, days) {
      const p = products.find(x => String(x.code) === String(productCode));
      if (!p) return null;
      const q = Math.max(1, Math.floor(Number(qty) || 0));
      const d = Math.max(1, Math.floor(Number(days) || 7));
      const b = {
        id: generateUniqueNumericId(),
        code: nextBatchCode(p.code, elabIso),
        productCode: String(p.code),
        productName: p.name,
        qty: q, sold: 0,
        elab: elabIso,
        expiry: isoAddDays(elabIso, d),
        createdAt: new Date().toISOString()
      };
      productBatches.unshift(b);
      p.shelfLifeDays = d;
      p.stock = Math.max(0, Number(p.stock || 0)) + q;
      p.updatedAt = Date.now();
      recordStockMovement(p.code, q, 'tanda nueva');
      saveData(KEYS.PRODUCTS, products);
      saveBatches();
      return b;
    }
    // Descuenta (o devuelve) de cada tanda lo vendido por código de tanda.
    function consumeBatchesFromItems(items, sign) {
      let changed = false;
      (items || []).forEach(it => {
        if (!it || !it.batches) return;
        const entries = Object.entries(it.batches);
        let total = entries.reduce((a, [, q]) => a + Number(q || 0), 0);
        const lineQty = Math.abs(Number(it.qty || 0));
        let excess = Math.max(0, total - lineQty);
        entries.reverse().forEach(([bid, q]) => {
          let use = Number(q || 0);
          if (excess > 0) { const cut = Math.min(use, excess); use -= cut; excess -= cut; }
          const b = productBatches.find(x => String(x.id) === String(bid));
          if (b && use > 0) { b.sold = Math.max(0, Number(b.sold || 0) + sign * use); changed = true; }
        });
      });
      if (changed) saveBatches();
    }
    function discardBatch(batchId) {
      const b = productBatches.find(x => String(x.id) === String(batchId));
      if (!b || b.discarded) return;
      const info = batchInfo(b);
      if (!confirm('¿Dar de baja la tanda ' + b.code + '? Se descuentan ' + info.remaining + ' unidades del stock.')) return;
      const p = products.find(x => String(x.code) === String(b.productCode));
      if (p && info.remaining > 0) {
        p.stock = Math.max(0, Number(p.stock || 0) - info.remaining);
        p.updatedAt = Date.now();
        recordStockMovement(p.code, -info.remaining, 'baja por vencimiento');
        saveData(KEYS.PRODUCTS, products);
      }
      b.discarded = true;
      saveBatches();
      try { refreshAllActiveViews(); } catch (e) {}
      renderBatchManager();
    }

    function showBatchExpiredAlert(b, prod) {
      openPasoModal('batchExpiredModal', '⛔ Producto vencido: no vender',
        `<div style="text-align:center; padding:6px 4px;">
          <div style="font-size:2.4rem;">⛔</div>
          <h3 style="margin:6px 0;">${escapeHtml(prod ? prod.name : b.productName)}</h3>
          <p style="color:#fca5a5; font-weight:700;">${b.discarded ? 'Esta tanda fue dada de baja.' : 'Venció el ' + escapeHtml(fmtDM(b.expiry)) + '.'}</p>
          <p style="color:#a1a1aa; font-size:0.85rem; margin:8px 0 14px;">Sacalo de la góndola y avisale al dueño.</p>
          <button class="btn btn-white btn-lg" style="width:100%;" onclick="closePasoModal('batchExpiredModal'); focusScanner();">Entendido</button>
        </div>`, 420);
    }

    /* ----- Administración de tandas ----- */
    function openBatchManager() { renderBatchManager(true); }
    function renderBatchManager(forceOpen) {
      const active = productBatches.filter(b => b && !b.discarded && batchInfo(b).remaining > 0)
        .sort((a, b) => String(a.expiry).localeCompare(String(b.expiry)));
      const today = isoToday();
      const opts = products.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'))
        .map(p => `<option value="${escapeHtml(p.name)}">${escapeHtml(p.code)}</option>`).join('');
      const html = `
        <p style="font-size:0.84rem; color:#a1a1aa; margin-bottom:10px;">Cada vez que preparás una tanda, la cargás acá: se suma al stock y se imprimen las etiquetas con la elaboración, el vencimiento y un código propio de esa tanda.</p>
        <div style="background:#050505; border:1px solid #27272a; border-radius:12px; padding:12px; margin-bottom:12px;">
          <div class="form-group"><label>Producto (escribí el nombre o el código)</label>
            <input class="input-ctrl" id="btProduct" list="btProductList" autocomplete="off" placeholder="Ej: Sándwich Miga Triple"/>
            <datalist id="btProductList">${opts}</datalist></div>
          <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px;">
            <div class="form-group" style="margin-bottom:0;"><label>Unidades</label><input class="input-ctrl" id="btQty" type="number" min="1" value="20" oninput="btPreview()"/></div>
            <div class="form-group" style="margin-bottom:0;"><label>Elaboración</label><input class="input-ctrl" id="btElab" type="date" value="${today}" oninput="btPreview()"/></div>
            <div class="form-group" style="margin-bottom:0;"><label>Dura (días)</label><input class="input-ctrl" id="btDays" type="number" min="1" value="7" oninput="btPreview()"/></div>
          </div>
          <div id="btPreview" style="font-size:0.84rem; color:#fbbf24; margin:8px 0;"></div>
          <button class="btn btn-green btn-lg" style="width:100%;" onclick="btCreate()">🏷️ Crear tanda e imprimir etiquetas</button>
        </div>
        <h4 style="margin-bottom:8px;">Tandas con unidades sin vender (${active.length})</h4>
        ${active.length ? active.map(b => {
          const i = batchInfo(b);
          const color = i.expired ? '#f87171' : (i.daysLeft <= 1 ? '#fbbf24' : '#34d399');
          const state = i.expired ? 'VENCIDA' : (i.daysLeft === 0 ? 'vence HOY' : (i.daysLeft === 1 ? 'vence mañana' : 'vence en ' + i.daysLeft + ' días'));
          return `<div style="background:#050505; border:1px solid #27272a; border-radius:10px; padding:10px; margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; gap:8px;"><strong>${escapeHtml(b.productName)}</strong><span style="color:${color}; font-weight:700; font-size:0.82rem;">${state}</span></div>
            <div style="font-size:0.76rem; color:#a1a1aa; margin:3px 0 8px;">Código ${escapeHtml(b.code)} · elab. ${escapeHtml(fmtDM(b.elab))} · vence ${escapeHtml(fmtDM(b.expiry))} · quedan ${i.remaining} de ${Number(b.qty)}</div>
            <div style="display:flex; gap:8px;">
              <button class="btn" style="flex:1; padding:6px;" onclick="btReprint('${escAttr(String(b.id))}')">🖨️ Reimprimir</button>
              <button class="btn btn-red" style="flex:1; padding:6px;" onclick="discardBatch('${escAttr(String(b.id))}')">🗑️ Dar de baja</button>
            </div></div>`;
        }).join('') : '<div style="color:#71717a; font-size:0.85rem;">No hay tandas activas.</div>'}`;
      if (document.getElementById('batchManagerModal')) setPasoModalBody('batchManagerModal', html);
      else if (forceOpen) openPasoModal('batchManagerModal', '🥪 Tandas con vencimiento', html, 600);
      btPreview();
    }
    function btFindProduct() {
      const v = String((document.getElementById('btProduct') || {}).value || '').trim().toLowerCase();
      if (!v) return null;
      return products.find(p => String(p.code).toLowerCase() === v) || products.find(p => String(p.name).toLowerCase() === v) || null;
    }
    function btPreview() {
      const el = document.getElementById('btPreview'); if (!el) return;
      const p = btFindProduct();
      const daysInp = document.getElementById('btDays');
      if (p && p.shelfLifeDays && daysInp && !daysInp.dataset.touched && daysInp.dataset.lastProduct !== String(p.code)) {
        daysInp.value = p.shelfLifeDays; daysInp.dataset.lastProduct = String(p.code);
      }
      const elab = (document.getElementById('btElab') || {}).value || isoToday();
      const d = Math.max(1, Math.floor(Number((daysInp || {}).value) || 7));
      el.textContent = 'Vence el ' + fmtDM(isoAddDays(elab, d)) + (p ? '' : ' · elegí un producto');
    }
    function btCreate() {
      const p = btFindProduct();
      if (!p) { showToast('Elegí un producto de la lista', true); return; }
      const qty = Number(document.getElementById('btQty').value);
      if (!(qty >= 1)) { showToast('Poné cuántas unidades hay', true); return; }
      const b = createBatch(p.code, qty, document.getElementById('btElab').value || isoToday(), document.getElementById('btDays').value);
      if (!b) return;
      printBatchLabels(b, b.qty);
      try { refreshAllActiveViews(); } catch (e) {}
      renderBatchManager();
      showToast('✓ Tanda ' + b.code + ' creada: ' + b.qty + ' unidades sumadas al stock');
    }
    function btReprint(batchId) {
      const b = productBatches.find(x => String(x.id) === String(batchId));
      if (!b) return;
      const rem = batchInfo(b).remaining;
      const n = prompt('¿Cuántas etiquetas imprimir?', String(rem));
      if (n === null) return;
      printBatchLabels(b, Math.max(1, Math.min(300, Math.floor(Number(n) || rem))));
    }

    /* =========================================================
       ETIQUETAS (tamaño configurable) – precios nuevos y tandas
       ========================================================= */
    function getLabelSettings() {
      const clamp = (v, a, b, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
      return { w: clamp(config.labelW, 20, 150, 70), h: clamp(config.labelH, 15, 150, 50), rotate: config.labelRotate !== false };
    }
    function labelFitLines(ctx, text, maxW, maxLines, startPx, minPx, weight) {
      for (let px = startPx; px >= minPx; px -= 2) {
        ctx.font = `${weight} ${px}px sans-serif`;
        const words = String(text).split(/\s+/); const lines = []; let cur = '';
        for (const w of words) {
          const t = cur ? cur + ' ' + w : w;
          if (ctx.measureText(t).width <= maxW) cur = t; else { if (cur) lines.push(cur); cur = w; }
        }
        if (cur) lines.push(cur);
        if (lines.length <= maxLines && lines.every(l => ctx.measureText(l).width <= maxW)) return { px, lines };
      }
      ctx.font = `${weight} ${minPx}px sans-serif`;
      let t = String(text);
      while (t.length > 3 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
      return { px: minPx, lines: [t + '…'] };
    }
    function drawLabelCanvas(opts, st) {
      const S = 8; // 8 puntos por mm (impresoras de 203 dpi)
      const W = Math.round(st.w * S), H = Math.round(st.h * S);
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      if (opts.mode === 'price' && typeof drawShelfLabelV23 === 'function') { drawShelfLabelV23(ctx, W, H, opts); return c; }
      ctx.fillStyle = '#000'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      const pad = Math.round(H * 0.07);
      let y = pad;
      const nameBox = labelFitLines(ctx, opts.name || '', W - pad * 2, 2, Math.round(H * 0.17), Math.round(H * 0.09), 'bold');
      ctx.font = `bold ${nameBox.px}px sans-serif`;
      nameBox.lines.forEach(line => { y += nameBox.px; ctx.fillText(line, W / 2, y); y += Math.round(nameBox.px * 0.12); });
      if (opts.mode === 'price') {
        const priceTxt = formatMoney(opts.price);
        const avail = H - y - pad;
        const box = labelFitLines(ctx, priceTxt, W - pad * 2, 1, Math.round(avail * 0.95), 20, '900');
        ctx.font = `900 ${box.px}px sans-serif`;
        ctx.fillText(box.lines[0], W / 2, y + (avail + box.px * 0.78) / 2);
      } else {
        if (opts.price > 0) {
          const pb = labelFitLines(ctx, formatMoney(opts.price), W - pad * 2, 1, Math.round(H * 0.2), 18, '900');
          ctx.font = `900 ${pb.px}px sans-serif`; y += pb.px; ctx.fillText(pb.lines[0], W / 2, y); y += Math.round(pb.px * 0.15);
        }
        const dpx = Math.round(H * 0.095);
        ctx.font = `bold ${dpx}px sans-serif`;
        y += dpx + 4; ctx.fillText(`Elab: ${fmtDM(opts.elab)}   Vence: ${fmtDM(opts.expiry)}`, W / 2, y);
        const codeH = Math.round(H * 0.075);
        const barTop = y + 8, barH = H - barTop - codeH - pad;
        if (barH > 12) {
          const pattern = encodeCode128B(opts.code);
          let modules = 0; for (let i = 0; i < pattern.length; i++) modules += Number(pattern[i]);
          const modW = Math.max(1.5, Math.min(3, (W - pad * 4) / modules));
          let x = (W - modules * modW) / 2;
          for (let i = 0; i < pattern.length; i++) { const w = Number(pattern[i]) * modW; if (i % 2 === 0) ctx.fillRect(x, barTop, w, barH); x += w; }
          ctx.font = `bold ${codeH}px monospace`; ctx.fillText(String(opts.code), W / 2, H - pad);
        }
      }
      return c;
    }
    function labelDataUrl(opts, st) {
      const c = drawLabelCanvas(opts, st);
      if (!st.rotate) return c.toDataURL('image/png');
      const r = document.createElement('canvas'); r.width = c.height; r.height = c.width;
      const rc = r.getContext('2d'); rc.fillStyle = '#fff'; rc.fillRect(0, 0, r.width, r.height);
      rc.translate(r.width, 0); rc.rotate(Math.PI / 2); rc.drawImage(c, 0, 0);
      return r.toDataURL('image/png');
    }
    function printLabelImages(urls, st, title) {
      const pw = st.rotate ? st.h : st.w, ph = st.rotate ? st.w : st.h;
      const win = window.open('', 'PasoEtiquetas', 'width=520,height=520');
      if (!win) { showToast('Permití ventanas emergentes para imprimir las etiquetas', true); return false; }
      const pages = urls.map(u => `<div class="pg"><img src="${u}"/></div>`).join('');
      win.document.write(`<!DOCTYPE html><html><head><title>${escapeHtml(title || 'Etiquetas')}</title><style>
        @page { size: ${pw}mm ${ph}mm; margin: 0; }
        html, body { margin: 0; padding: 0; background: #fff; }
        .pg { width: ${pw}mm; height: ${ph}mm; page-break-after: always; overflow: hidden; }
        .pg img { width: ${pw}mm; height: ${ph}mm; display: block; }
      </style></head><body>${pages}<script>window.onload=function(){window.print();setTimeout(function(){window.close();},500);};<\/script></body></html>`);
      win.document.close();
      return true;
    }
    function printBatchLabels(b, copies) {
      const p = products.find(x => String(x.code) === String(b.productCode));
      const st = getLabelSettings();
      const url = labelDataUrl({ mode: 'batch', name: b.productName, price: p ? Number(p.price || 0) : 0, elab: b.elab, expiry: b.expiry, code: b.code }, st);
      printLabelImages(Array.from({ length: Math.max(1, copies) }, () => url), st, 'Etiquetas tanda ' + b.code);
    }

    /* ----- Etiquetas de precios nuevos (la cajera) ----- */
    function ensureLabelBaseline() {
      let changed = false;
      products.forEach(p => { if (p && p.labelPrice === undefined) { p.labelPrice = Number(p.price || 0); changed = true; } });
      if (changed) saveData(KEYS.PRODUCTS, products);
    }
    function pendingLabelProducts() {
      return products.filter(p => p && p.labelPrice !== undefined && Number(p.labelPrice) !== Number(p.price || 0));
    }
    function updateLabelsBadge() {
      const btn = document.getElementById('labelsPendingBtn');
      if (!btn) return;
      const n = pendingLabelProducts().length;
      btn.style.display = n > 0 ? '' : 'none';
      const c = document.getElementById('labelsPendingCount'); if (c) c.textContent = String(n);
    }
    function updateCashierBadges() { try { ensureLabelBaseline(); updateLabelsBadge(); updateOrdersBadge(); } catch (e) {} }

    let labelsAwaitingConfirm = null;
    function openPendingLabelsModal() { labelsAwaitingConfirm = null; renderPendingLabels(true); }
    function renderPendingLabels(forceOpen) {
      const list = pendingLabelProducts().sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
      const st = getLabelSettings();
      let html;
      if (labelsAwaitingConfirm) {
        html = `<div style="text-align:center; padding:8px;"><div style="font-size:2rem;">🖨️</div>
          <p style="margin:8px 0 14px;">¿Salieron bien las ${labelsAwaitingConfirm.length} etiquetas?</p>
          <button class="btn btn-green btn-lg" style="width:100%; margin-bottom:8px;" onclick="confirmLabelsPrinted()">✓ Sí, ya las pegué</button>
          <button class="btn" style="width:100%;" onclick="labelsAwaitingConfirm=null; renderPendingLabels()">No, volver a la lista</button></div>`;
      } else if (!list.length) {
        html = '<div style="text-align:center; color:#34d399; padding:16px;">✓ No hay etiquetas pendientes. Todos los precios están al día.</div>';
      } else {
        html = `<p style="font-size:0.84rem; color:#a1a1aa; margin-bottom:8px;">Estos productos cambiaron de precio. Imprimí las etiquetas y cambialas en la góndola.</p>
          <div style="max-height:46vh; overflow-y:auto; margin-bottom:10px;">${list.map(p => `
            <label style="display:flex; align-items:center; gap:10px; padding:8px 4px; border-top:1px solid #27272a;">
              <input type="checkbox" class="lbl-sel" data-code="${escapeHtml(String(p.code))}" checked onchange="refreshLabelPreview()" style="width:20px; height:20px;"/>
              <div style="flex:1; min-width:0;"><div style="font-weight:600;">${escapeHtml(p.name)}</div>
              <div style="font-size:0.78rem; color:#a1a1aa;">${formatMoney(p.labelPrice)} → <strong style="color:#fbbf24;">${formatMoney(p.price)}</strong></div></div>
            </label>`).join('')}</div>
          <div style="text-align:center; margin-bottom:10px;"><img id="lblPreviewImg" alt="Vista previa" style="max-width:100%; max-height:150px; border:1px solid #3f3f46; background:#fff;"/>
          <div style="font-size:0.72rem; color:#71717a;">Vista previa · ${st.w}×${st.h} mm${st.rotate ? ' (girada)' : ''}</div></div>
          <button class="btn btn-green btn-lg" style="width:100%;" onclick="printSelectedLabels()">🖨️ Imprimir etiquetas</button>`;
      }
      html += `<div style="margin-top:12px; text-align:right;"><button class="btn" style="font-size:0.76rem; padding:4px 10px;" onclick="requirePinThen(showLabelSettings)">⚙️ Tamaño de etiqueta</button></div>`;
      if (document.getElementById('pendingLabelsModal')) setPasoModalBody('pendingLabelsModal', html);
      else if (forceOpen) openPasoModal('pendingLabelsModal', '🏷️ Etiquetas nuevas', html, 520);
      refreshLabelPreview();
      updateLabelsBadge();
    }
    function selectedLabelCodes() { return Array.from(document.querySelectorAll('.lbl-sel')).filter(i => i.checked).map(i => i.dataset.code); }
    function refreshLabelPreview() {
      const img = document.getElementById('lblPreviewImg'); if (!img) return;
      const code = selectedLabelCodes()[0];
      const p = products.find(x => String(x.code) === String(code));
      if (!p) { img.removeAttribute('src'); return; }
      img.src = labelDataUrl({ mode: 'price', name: p.name, price: Number(p.price || 0), code: p.code }, getLabelSettings());
    }
    function printSelectedLabels() {
      const codes = selectedLabelCodes();
      if (!codes.length) { showToast('Elegí al menos un producto', true); return; }
      const st = getLabelSettings();
      const urls = codes.map(c => { const p = products.find(x => String(x.code) === String(c)); return p ? labelDataUrl({ mode: 'price', name: p.name, price: Number(p.price || 0), code: p.code }, st) : null; }).filter(Boolean);
      if (!printLabelImages(urls, st, 'Etiquetas de precio')) return;
      labelsAwaitingConfirm = codes;
      renderPendingLabels();
    }
    function confirmLabelsPrinted() {
      const codes = labelsAwaitingConfirm || [];
      codes.forEach(c => { const p = products.find(x => String(x.code) === String(c)); if (p) { p.labelPrice = Number(p.price || 0); p.updatedAt = Date.now(); } });
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      labelsAwaitingConfirm = null;
      updateLabelsBadge();
      renderPendingLabels();
      showToast('✓ Etiquetas marcadas como impresas');
    }
    function showLabelSettings() {
      const st = getLabelSettings();
      openPasoModal('labelSettingsModal', '⚙️ Tamaño de la etiqueta', `
        <p style="font-size:0.82rem; color:#a1a1aa; margin-bottom:10px;">Medidas del rollo de etiquetas, vistas con el texto de frente ("acostada"): ancho y alto.</p>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <div class="form-group"><label>Ancho (mm)</label><input class="input-ctrl" id="lsW" type="number" value="${st.w}"/></div>
          <div class="form-group"><label>Alto (mm)</label><input class="input-ctrl" id="lsH" type="number" value="${st.h}"/></div>
        </div>
        <label style="display:flex; align-items:center; gap:8px; margin:6px 0 12px; font-size:0.86rem;"><input type="checkbox" id="lsRot" ${st.rotate ? 'checked' : ''} style="width:18px;height:18px;"/> Girar 90° al imprimir (si la impresora imprime a lo ancho del rollo)</label>
        <button class="btn btn-green btn-lg" style="width:100%;" onclick="saveLabelSettings()">Guardar</button>`, 420);
    }
    function saveLabelSettings() {
      config.labelW = Number(document.getElementById('lsW').value) || 70;
      config.labelH = Number(document.getElementById('lsH').value) || 50;
      config.labelRotate = document.getElementById('lsRot').checked;
      saveData(KEYS.CONFIG, config);
      closePasoModal('labelSettingsModal');
      refreshLabelPreview();
      showToast('✓ Tamaño de etiqueta guardado');
    }

    /* =========================================================
       PRODUCTOS CARGADOS DESDE LA CAJA / VENCIMIENTOS (avisos)
       ========================================================= */
    function productsToReview() { return products.filter(p => p && p.review); }
    function markProductReviewed(code) {
      const p = products.find(x => String(x.code) === String(code)); if (!p) return;
      p.review = false; p.updatedAt = Date.now();
      saveData(KEYS.PRODUCTS, products); pushToCloud();
      try { renderMobileReview(); } catch (e) {}
      try { renderFoldersAndProducts(); } catch (e) {}
    }
    function expiringSoonList() {
      const out = [];
      productBatches.forEach(b => {
        if (!b || b.discarded) return;
        const i = batchInfo(b);
        if (i.remaining > 0 && i.daysLeft <= 2) out.push({ kind: 'tanda', name: b.productName, code: b.code, daysLeft: i.daysLeft, remaining: i.remaining, expiry: b.expiry, batch: b });
      });
      products.forEach(p => {
        if (!p || !p.expiryDate || Number(p.stock || 0) <= 0) return;
        const d = isoDaysFromToday(p.expiryDate);
        if (d <= 2) out.push({ kind: 'producto', name: p.name, code: p.code, daysLeft: d, remaining: Number(p.stock || 0), expiry: p.expiryDate });
      });
      return out.sort((a, b) => a.daysLeft - b.daysLeft);
    }
    function whenText(d) { return d < 0 ? 'VENCIDO hace ' + Math.abs(d) + (Math.abs(d) === 1 ? ' día' : ' días') : (d === 0 ? 'vence HOY' : (d === 1 ? 'vence mañana' : 'vence en ' + d + ' días')); }

    function runExpiryChecks() {
      try {
        const lines = [];
        let changed = false;
        productBatches.forEach(b => {
          if (!b || b.discarded) return;
          const i = batchInfo(b);
          if (i.remaining <= 0) return;
          const stage = i.daysLeft < 0 ? 'expired' : (i.daysLeft <= 1 ? 'near' : null);
          if (stage && b.alertStage !== stage) {
            lines.push(`• ${b.productName} (tanda ${fmtDM(b.elab)}): ${whenText(i.daysLeft)}, quedan ${i.remaining} sin vender`);
            b.alertStage = stage; changed = true;
          }
        });
        let seen = {};
        try { seen = JSON.parse(localStorage.getItem('paso_pos_exp_notified_v1') || '{}') || {}; } catch (e) {}
        products.forEach(p => {
          if (!p || !p.expiryDate || Number(p.stock || 0) <= 0) return;
          const d = isoDaysFromToday(p.expiryDate);
          const key = p.code + ':' + p.expiryDate + ':' + (d < 0 ? 'x' : 'n');
          if (d <= 1 && !seen[key]) { lines.push(`• ${p.name}: ${whenText(d)} (stock ${p.stock})`); seen[key] = 1; }
        });
        if (lines.length) {
          try { localStorage.setItem('paso_pos_exp_notified_v1', JSON.stringify(seen)); } catch (e) {}
          notifyOwner('⏰ Vencimientos\n' + lines.join('\n'));
        }
        if (changed) saveBatches();
        return lines;
      } catch (e) { console.error('Vencimientos:', e); }
    }

    // Arranque
    ensureLabelBaseline();
    setTimeout(() => { ['mobOrdersTracking', 'adminOrdersTracking'].forEach(renderOrdersTracking); updateCashierBadges(); }, 400);
    setTimeout(updateCashierBadges, 300);
    setInterval(updateCashierBadges, 2500);
    setTimeout(runExpiryChecks, 20000);
    setInterval(runExpiryChecks, 3600000);

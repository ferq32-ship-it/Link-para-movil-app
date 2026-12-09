    /* =========================================================
       COBRO CON TARJETA (POSNET POINT) Y CONTROL DE MERCADO PAGO (v17)
       - "Pagar con tarjeta" manda el monto al posnet; el cliente elige
         débito, crédito y cuotas ahí. La venta se registra sola al aprobarse.
       - Control: compara lo que entró en Mercado Pago con las ventas de la caja.
       ========================================================= */
    let cardActive = false;        // hay un cobro con tarjeta en pantalla
    let cardAmount = 0;
    let activeCardOrder = null;    // { id, amount }
    let cardPending = false;       // se está mandando al posnet
    let cardPollTimer = null;
    let cardSeq = 0;
    let cardBusy = false;
    let cardCancelling = false;

    // ¿Hay un cobro electrónico en curso? (no se puede cambiar el carrito)
    function paymentInProgress() {
      return Boolean(activeMpOrder || mpPending || activeCardOrder || cardPending);
    }

    function setCardStatus(text, cls = '') {
      const el = document.getElementById('cardStatusText');
      if (!el) return;
      el.className = 'mp-status' + (cls ? ' ' + cls : '');
      el.textContent = text;
    }

    function showCardRetry(show) {
      const b = document.getElementById('cardRetryBtn');
      if (b) b.style.display = show ? '' : 'none';
    }

    function stopCardPolling() {
      if (cardPollTimer) { clearInterval(cardPollTimer); cardPollTimer = null; }
      cardSeq++;
      activeCardOrder = null;
      cardPending = false;
    }

    function updateCardButton() {
      const b = document.getElementById('btnCardPay');
      if (b) b.style.display = config.pointEnabled ? '' : 'none';
    }

    async function startCardOrder(total) {
      stopCardPolling();
      const seq = cardSeq;
      cardPending = true;
      cardActive = true;
      cardAmount = total;
      showCardRetry(false);
      setCardStatus('Mandando el cobro al posnet...');
      broadcastState('CARD_SHOW');
      try {
        const r = await mpFn('crear', { amount: total, tipo: 'tarjeta', ref: 'PASO-T' + Date.now() });
        if (seq !== cardSeq || !cardActive) {
          mpFn('cancelar', { orderId: r.orderId, tipo: 'tarjeta' }).catch(() => {});
          return;
        }
        activeCardOrder = { id: r.orderId, amount: Number(r.amount) };
        cardPending = false;
        setCardStatus('💳 Listo: el cliente paga en el posnet. Se confirma solo.');
        if (r.previousPaid) warnPreviousPaid(r.previousPaid);
        cardPollTimer = setInterval(checkCardOrderOnce, 2500);
      } catch (e) {
        if (seq !== cardSeq) return;
        cardPending = false;
        setCardStatus('⚠️ ' + e.message, 'warn');
        showCardRetry(true);
      }
    }

    async function triggerCardPayment() {
      if (cart.length === 0) { showToast('Escaneá al menos un producto primero', true); return; }
      if (!config.pointEnabled) { showToast('El cobro con tarjeta no está activado en esta caja (Admin → Mercado Pago → Posnet).', true); return; }
      if (paymentInProgress()) { showToast('Ya hay un cobro en curso.', true); return; }
      const total = getCartTotal();
      document.getElementById('cardModalTotal').textContent = formatMoney(total);
      document.getElementById('cardModal').classList.add('open');
      startCardOrder(total);
    }

    function retryCardPayment() {
      if (!document.getElementById('cardModal').classList.contains('open')) return;
      startCardOrder(getCartTotal());
    }

    async function checkCardOrderOnce() {
      const ord = activeCardOrder;
      if (!ord || cardBusy || cardCancelling) return;
      cardBusy = true;
      try {
        const s = await mpFn('consultar', { orderId: ord.id }, 12000);
        if (activeCardOrder !== ord || cardCancelling) return;
        if (s.paid) onCardPaid(ord, s);
        else if (s.closed) {
          stopCardPolling();
          setCardStatus('⌛ El cobro se canceló o venció en el posnet.', 'err');
          showCardRetry(true);
        } else if (s.atTerminal) setCardStatus('💳 El cliente está pagando en el posnet...');
      } catch (e) {
        if (activeCardOrder === ord) setCardStatus('📶 Sin respuesta de Mercado Pago, reintentando...', 'warn');
      } finally {
        cardBusy = false;
      }
    }

    function onCardPaid(ord, s) {
      stopCardPolling();
      showToast('✓ Pago con tarjeta aprobado');
      finalizeSale('Tarjeta', { cashAmount: 0, qrAmount: ord.amount }, { mpOrderId: ord.id, mpPaymentId: s.paymentId || '' });
    }

    function closeCardModalNow() {
      stopCardPolling();
      cardActive = false;
      closeModal('cardModal');
      broadcastState('CART_UPDATE');
    }

    // Volver: cancela el cobro en el posnet. Si el cliente ya había pagado, registra la venta.
    async function cancelCardView() {
      if (cardCancelling) return;
      const ord = activeCardOrder;
      if (ord) {
        cardCancelling = true;
        if (cardPollTimer) { clearInterval(cardPollTimer); cardPollTimer = null; }
        setCardStatus('Cancelando el cobro en el posnet...');
        try {
          const s = await mpFn('cancelar', { orderId: ord.id, tipo: 'tarjeta' }, 10000);
          if (s.paid) { cardCancelling = false; showToast('El cliente ya había pagado: se registró la venta.'); onCardPaid(ord, s); return; }
          if (s.pendingCancel) showToast('Si el posnet todavía muestra el cobro, cancelalo también en el posnet.', true);
        } catch (e) {
          showToast('No se pudo cancelar en Mercado Pago. Cancelalo en el posnet.', true);
        }
        cardCancelling = false;
      }
      closeCardModalNow();
    }

    // El posnet aprobó pero la caja no se enteró (por ejemplo, sin internet).
    async function confirmCardManual() {
      if (cardCancelling) return;
      if (!confirm('Mercado Pago todavía no confirmó este pago.\n\n¿El posnet mostró el pago APROBADO? Si aceptás, la venta se registra igual y se le avisa al dueño.')) return;
      const ord = activeCardOrder;
      if (ord) {
        cardCancelling = true;
        if (cardPollTimer) { clearInterval(cardPollTimer); cardPollTimer = null; }
        try {
          const s = await mpFn('consultar', { orderId: ord.id }, 10000);
          if (s.paid) { cardCancelling = false; onCardPaid(ord, s); return; }
        } catch (e) {}
        cardCancelling = false;
      }
      const total = getCartTotal();
      stopCardPolling();
      recordAuditEvent('TARJETA_CONFIRMADA_A_MANO', 'Venta con tarjeta confirmada sin aviso de Mercado Pago', total);
      notifyOwner('⚠️ Venta con tarjeta confirmada a mano por ' + formatMoney(total) + ' (' + new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) + '). Revisá que haya entrado en Mercado Pago.');
      finalizeSale('Tarjeta', { cashAmount: 0, qrAmount: total }, { mpManual: true, mpOrderId: ord ? ord.id : '' });
    }

    /* ---------- Ajustes del posnet ---------- */
    async function pointSearch() {
      const box = document.getElementById('pointListBox');
      if (box) box.innerHTML = '<span style="color:#a1a1aa;">Buscando posnet en tu cuenta de Mercado Pago...</span>';
      try {
        const r = await mpFn('point_terminales');
        const list = r.terminals || [];
        if (!list.length) {
          box.innerHTML = '<span style="color:#fbbf24;">No aparece ningún Point en la cuenta. Revisá que el posnet esté prendido y con la sesión de la misma cuenta de Mercado Pago.</span>';
          return;
        }
        box.innerHTML = list.map(t => {
          const serial = String(t.id).split('__').pop();
          const sel = t.id === r.selected;
          return `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px; border:1px solid ${sel ? '#10b981' : '#27272a'}; border-radius:8px; margin-bottom:6px;">
            <div><strong>${escapeHtml(String(t.id).split('__')[0].replace('_', ' '))}</strong> · serie ${escapeHtml(serial)}
            <div style="font-size:0.74rem; color:#a1a1aa;">Modo: ${escapeHtml(t.mode || '—')}${sel ? ' · <span style="color:#10b981;">en uso</span>' : ''}</div></div>
            <button class="btn ${sel ? '' : 'btn-card'}" type="button" onclick="pointUse('${escAttr(String(t.id))}')">${sel ? 'Volver a conectar' : 'Usar este'}</button></div>`;
        }).join('') + '<div style="font-size:0.74rem; color:#a1a1aa;">El número de serie está en la etiqueta de atrás del posnet.</div>';
      } catch (e) {
        if (box) box.innerHTML = '<span style="color:#f87171;">✗ ' + escapeHtml(e.message) + '</span>';
      }
    }

    async function pointUse(id) {
      const box = document.getElementById('pointListBox');
      if (box) box.innerHTML = '<span style="color:#a1a1aa;">Conectando el posnet con la caja (modo integrado)...</span>';
      try {
        await mpFn('point_usar', { terminalId: id }, 30000);
        config.pointEnabled = true;
        saveData(KEYS.CONFIG, config);
        const chk = document.getElementById('pointEnabledInput');
        if (chk) chk.checked = true;
        updateCardButton();
        if (box) box.innerHTML = '<span style="color:#10b981;">✓ Posnet conectado. Si el posnet lo pide, reinicialo. Ya aparece el botón "Pagar con tarjeta".</span>';
      } catch (e) {
        if (box) box.innerHTML = '<span style="color:#f87171;">✗ ' + escapeHtml(e.message) + '</span>';
      }
    }

    function savePointConfig() {
      config.pointEnabled = Boolean(document.getElementById('pointEnabledInput')?.checked);
      saveData(KEYS.CONFIG, config);
      updateCardButton();
      showToast(config.pointEnabled ? '✓ "Pagar con tarjeta" activado en esta caja' : '"Pagar con tarjeta" desactivado en esta caja');
    }

    /* ---------- Control Mercado Pago contra la caja ---------- */
    function dayRange(which) {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (which === 'yesterday') {
        const s = new Date(start.getTime() - 86400000);
        return { from: s.getTime(), to: start.getTime() - 1, label: 'ayer' };
      }
      return { from: start.getTime(), to: now.getTime(), label: 'hoy' };
    }

    // Compara cobros de Mercado Pago con ventas. Devuelve listas para mostrar.
    function compareMpWithSales(orders, salesList, range) {
      const inRange = (s) => {
        const t = s && s.isoDate ? new Date(s.isoDate).getTime() : 0;
        return t >= range.from && t <= range.to;
      };
      const elec = salesList.filter(s => s && !s.entryType && !s.voidOf && inRange(s) &&
        (s.paymentMethod === 'Transferencia / QR' || s.paymentMethod === 'Tarjeta' || (s.paymentMethod === 'Mixto' && Number(s.qrAmount || 0) > 0)));
      const byOrder = new Map();
      elec.forEach(s => { if (s.mpOrderId) byOrder.set(String(s.mpOrderId), s); });
      const paid = orders.filter(o => o.paid);
      const ok = [], paidNoSale = [], paidButVoided = [];
      paid.forEach(o => {
        const s = byOrder.get(String(o.orderId));
        if (!s) {
          // ¿Venta anulada?
          const voided = salesList.find(x => x && x.mpOrderId && String(x.mpOrderId) === String(o.orderId) && x.voidedBy);
          if (voided) paidButVoided.push({ o, s: voided });
          else paidNoSale.push(o);
        } else ok.push({ o, s });
      });
      const paidIds = new Set(paid.map(o => String(o.orderId)));
      const saleNoMp = elec.filter(s => !s.voidedBy && (!s.mpOrderId || !paidIds.has(String(s.mpOrderId))));
      const sum = (arr, f) => arr.reduce((a, x) => a + Number(f(x) || 0), 0);
      return {
        ok, paidNoSale, paidButVoided, saleNoMp,
        totalMp: sum(paid, o => o.paidAmount || o.amount),
        totalOk: sum(ok, x => x.o.paidAmount || x.o.amount)
      };
    }

    async function runMpControl(which) {
      const box = document.getElementById('mobMpControl');
      if (!box) return;
      const range = dayRange(which);
      box.innerHTML = '<span style="color:#a1a1aa;">Consultando Mercado Pago...</span>';
      try {
        const r = await mpFn('control', { from: range.from, to: range.to }, 45000);
        const c = compareMpWithSales(r.orders || [], sales, range);
        const hora = (t) => new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
        const tipo = (k) => k === 'point' ? 'tarjeta' : 'QR';
        // Ventas sin cobro confirmado: las del QR fijo / confirmadas a mano van aparte, sin alarma.
        const manual = c.saleNoMp.filter(s => s.mpManual || !s.mpOrderId);
        const unconfirmed = c.saleNoMp.filter(s => !(s.mpManual || !s.mpOrderId));
        const noRecord = !(r.orders || []).length;
        let html = noRecord
          ? `<div style="font-size:0.9rem; margin-bottom:6px; color:#d4d4d8;">Mercado Pago no tiene registro de cobros de ${range.label === 'hoy' ? 'hoy' : 'ese día'}.</div>`
          : `<div style="font-size:0.86rem; margin-bottom:6px;">Entró por Mercado Pago ${range.label}: <strong>${formatMoney(c.totalMp)}</strong> · ${c.ok.length} cobro${c.ok.length === 1 ? '' : 's'} coinciden con ventas.</div>`;
        if (!noRecord && !c.paidNoSale.length && !unconfirmed.length && !c.paidButVoided.length) {
          html += '<div style="color:#34d399; font-weight:700;">✓ Todo coincide.</div>';
        }
        if (c.paidNoSale.length) {
          html += `<div style="color:#fbbf24; font-weight:700; margin-top:6px;">⚠️ Cobrado en Mercado Pago sin venta en la caja</div>` +
            c.paidNoSale.map(o => `<div style="font-size:0.8rem; padding:4px 0; border-top:1px solid #27272a;">${hora(o.at)} · ${tipo(o.kind)} · <strong>${formatMoney(o.paidAmount || o.amount)}</strong></div>`).join('');
        }
        if (c.paidButVoided.length) {
          html += `<div style="color:#fbbf24; font-weight:700; margin-top:6px;">↩ Venta anulada pero cobrada: devolvé la plata desde Mercado Pago</div>` +
            c.paidButVoided.map(x => `<div style="font-size:0.8rem; padding:4px 0; border-top:1px solid #27272a;">${hora(x.o.at)} · ${tipo(x.o.kind)} · <strong>${formatMoney(x.o.paidAmount || x.o.amount)}</strong></div>`).join('');
        }
        if (unconfirmed.length && !noRecord) {
          html += `<div style="color:#fbbf24; font-weight:700; margin-top:6px;">⚠️ Ventas con el QR de la caja que Mercado Pago no confirmó</div>` +
            unconfirmed.map(s => `<div style="font-size:0.8rem; padding:4px 0; border-top:1px solid #27272a;">${escapeHtml(s.timeStr || '')} · ${escapeHtml(s.paymentMethod)}${s.device ? ' · ' + escapeHtml(s.device) : ''} · <strong>${formatMoney(s.paymentMethod === 'Mixto' ? s.qrAmount : s.total)}</strong></div>`).join('');
        }
        const grey = noRecord ? c.saleNoMp : manual;
        if (grey.length) {
          html += `<details style="margin-top:8px; color:#a1a1aa;"><summary style="cursor:pointer; font-size:0.82rem;">QR fijo o confirmadas a mano (${grey.length}) · revisalas en la app de Mercado Pago</summary>` +
            grey.map(s => `<div style="font-size:0.78rem; padding:4px 0; border-top:1px solid #27272a; color:#a1a1aa;">${escapeHtml(s.timeStr || '')} · ${escapeHtml(s.paymentMethod)}${s.device ? ' · ' + escapeHtml(s.device) : ''} · ${formatMoney(s.paymentMethod === 'Mixto' ? s.qrAmount : s.total)}</div>`).join('') + '</details>';
        }
        box.innerHTML = html;
      } catch (e) {
        box.innerHTML = '<span style="color:#f87171;">✗ ' + escapeHtml(e.message) + '</span>';
      }
    }

    // Al cargar: mostrar u ocultar el botón de tarjeta según esta caja.
    try { updateCardButton(); } catch (e) {}

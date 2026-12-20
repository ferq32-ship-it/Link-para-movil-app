    /* =========================================================
       CHECKOUT: CASH, QR & MIXED PAYMENT
       ========================================================= */
    function openCashModal() {
      if (cart.length === 0) {
        showToast('Escaneá al menos un producto primero', true);
        return;
      }
      const total = getCartTotal();
      document.getElementById('cashModalTotal').textContent = formatMoney(total);
      document.getElementById('cashReceivedInput').value = '';
      document.getElementById('cashChangeDisplay').textContent = '$ 0';
      document.getElementById('cashModal').classList.add('open');
      setTimeout(() => document.getElementById('cashReceivedInput').focus(), 80);
    }

    function calcChange() {
      const total = getCartTotal();
      const rawPaid = document.getElementById('cashReceivedInput').value;
      if (rawPaid === '') {
        document.getElementById('cashChangeDisplay').textContent = '$ 0 (Justo)';
        return;
      }
      const paid = Number(rawPaid || 0);
      const change = Math.max(0, paid - total);
      document.getElementById('cashChangeDisplay').textContent = formatMoney(change);
    }

    function setCashTenderAmount(amount) {
      const inp = document.getElementById('cashReceivedInput');
      if (!inp) return;
      inp.value = String(amount);
      calcChange();
      inp.focus();
    }

    function setCashTenderExact() {
      const inp = document.getElementById('cashReceivedInput');
      if (!inp) return;
      inp.value = String(getCartTotal());
      calcChange();
      inp.focus();
    }

    /* ---------- Cobro con QR de Mercado Pago (función de Firebase) ----------
       La caja le pide a la función que arme el cobro con el monto exacto.
       Mercado Pago devuelve el QR, el cliente lo escanea y la caja se entera sola
       cuando el pago se acredita. Si la función no responde, se usa el QR fijo. */
    const MP_FN_DEFAULT_URL = 'https://us-central1-pasominimarket.cloudfunctions.net/mp';
    let mpPollTimer = null;
    let activeMpOrder = null;      // { id, amount, kind: 'qr' | 'mixed', cashAmount, ref }
    let activeMpQrPayload = null;  // texto del QR de Mercado Pago (para la segunda pantalla)
    let mpPending = false;         // se está generando el QR
    let mpSeq = 0;                 // para descartar respuestas viejas
    let mpBusy = false;
    let mpCancelling = false;

    // La versión vieja usaba un "puente local" que nunca se instaló: se apaga hasta preparar la función.
    if (config && Object.prototype.hasOwnProperty.call(config, 'mpAutoBridgeUrl')) {
      delete config.mpAutoBridgeUrl;
      config.mpAutoEnabled = false;
      saveData(KEYS.CONFIG, config);
    }

    function mpFnUrl() {
      let u = (config.mpFnUrl || '').trim();
      if (!/^https:\/\//i.test(u)) u = MP_FN_DEFAULT_URL;
      return u.replace(/\/+$/, '');
    }

    async function mpFn(accion, data = {}, ms = 20000) {
      let token = '';
      try { token = await fbEnsureToken(); } catch (e) {}
      if (!token) throw new Error('La caja no tiene la sesión segura de Firebase (Ajustes → Nube).');
      let res;
      try {
        res = await fetchT(mpFnUrl(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: JSON.stringify({ ...data, accion })
        }, ms);
      } catch (e) {
        throw new Error('Sin conexión con Mercado Pago.');
      }
      const out = await res.json().catch(() => null);
      if (!res.ok || !out || !out.ok) {
        const err = new Error((out && out.error) || ('Error ' + res.status));
        err.status = res.status;
        throw err;
      }
      return out;
    }

    function mpEls(kind) {
      return kind === 'mixed'
        ? { box: document.getElementById('mixedQrContainer'), status: document.getElementById('mixedMpStatus') }
        : { box: document.getElementById('cashierQrContainer'), status: document.getElementById('qrAutoStatusText') };
    }

    function setMpStatus(kind, text, cls = '') {
      const el = mpEls(kind).status;
      if (!el) return;
      el.className = 'mp-status' + (cls ? ' ' + cls : '');
      el.textContent = text;
    }

    function showMpRetry(kind, show) {
      const btn = document.getElementById(kind === 'mixed' ? 'mixedMpBtn' : 'qrRetryBtn');
      if (btn) btn.style.display = show ? '' : 'none';
    }

    function stopMpPolling() {
      if (mpPollTimer) {
        clearInterval(mpPollTimer);
        mpPollTimer = null;
      }
      mpSeq++;
      activeMpOrder = null;
      activeMpQrPayload = null;
      mpPending = false;
    }

    // Muestra el QR fijo del local (plan B): el cliente escribe el monto y la cajera confirma a mano.
    function showStaticQr(kind, text, cls) {
      activeMpQrPayload = null;
      mpPending = false;
      renderQrInto(mpEls(kind).box, null);
      setMpStatus(kind, text, cls);
      broadcastState('QR_SHOW');
    }

    async function startMpOrder(kind, qrAmount, cashAmount) {
      stopMpPolling();
      const seq = mpSeq;
      const { box } = mpEls(kind);
      mpPending = true;
      qrActive = true;
      qrDisplayAmount = qrAmount;
      showMpRetry(kind, false);
      renderQrInto(box, 'loading');
      setMpStatus(kind, 'Generando el cobro en Mercado Pago...');
      broadcastState('QR_SHOW');
      try {
        const r = await mpFn('crear', { amount: qrAmount, ref: 'PASO-' + Date.now() });
        if (seq !== mpSeq || !qrActive) {
          // La cajera cerró antes de que llegara el QR: se cancela para que no quede abierto.
          mpFn('cancelar', { orderId: r.orderId }).catch(() => {});
          return;
        }
        activeMpOrder = { id: r.orderId, amount: Number(r.amount), kind, cashAmount: Number(cashAmount || 0), ref: r.ref };
        activeMpQrPayload = r.qrData;
        mpPending = false;
        renderQrInto(box, r.qrData);
        setMpStatus(kind, '⏳ Esperando que el cliente pague... Se confirma solo.');
        broadcastState('QR_SHOW');
        if (r.previousPaid) warnPreviousPaid(r.previousPaid);
        mpPollTimer = setInterval(checkMpOrderOnce, 2500);
      } catch (e) {
        if (seq !== mpSeq) return;
        if (e && e.busy) {
          // Otro equipo tiene un QR esperando pago: no se pisa (si no, se le cancela el cobro).
          activeMpQrPayload = null; mpPending = false;
          renderQrInto(box, null);
          setMpStatus(kind, '⏳ ' + e.message, 'warn');
          showMpRetry(kind, true);
          broadcastState('QR_SHOW');
          return;
        }
        showStaticQr(kind, '⚠️ ' + e.message + ' Cobrá con el QR fijo y confirmá a mano.', 'warn');
        showMpRetry(kind, true);
      }
    }

    // Un QR anterior que se cerró sin venta se terminó pagando: hay que avisar.
    function warnPreviousPaid(prev) {
      const msg = '⚠️ Mercado Pago: se acreditó un cobro anterior de ' + formatMoney(prev.amount) + ' que no quedó registrado como venta. Revisalo.';
      showToast(msg, true);
      notifyOwner(msg);
      try { recordAuditEvent('MP_PAGO_SIN_VENTA', 'Cobro QR anterior acreditado sin venta', prev.amount); } catch (e) {}
    }

    async function checkMpOrderOnce() {
      const ord = activeMpOrder;
      if (!ord || mpBusy || mpCancelling) return;
      mpBusy = true;
      try {
        const s = await mpFn('consultar', { orderId: ord.id }, 12000);
        if (activeMpOrder !== ord || mpCancelling) return;
        if (s.paid) onMpPaid(ord, s);
        else if (s.closed) onMpClosed(ord);
        else setMpStatus(ord.kind, '⏳ Esperando que el cliente pague... Se confirma solo.');
      } catch (e) {
        if (activeMpOrder === ord) setMpStatus(ord.kind, '📶 Sin respuesta de Mercado Pago, reintentando...', 'warn');
      } finally {
        mpBusy = false;
      }
    }

    function onMpPaid(ord, s) {
      stopMpPolling();
      const paidAmt = Number(s.paidAmount || s.amount || ord.amount);
      const info = { mpOrderId: ord.id, mpPaymentId: s.paymentId || '' };
      showToast('✓ Pago acreditado en Mercado Pago');
      if (Math.abs(paidAmt - ord.amount) > 0.01) {
        notifyOwner('⚠️ Mercado Pago acreditó ' + formatMoney(paidAmt) + ' en un cobro de ' + formatMoney(ord.amount) + '. Revisalo.');
      }
      if (ord.kind === 'mixed') finalizeSale('Mixto', { cashAmount: ord.cashAmount, qrAmount: ord.amount }, info);
      else finalizeSale('Transferencia / QR', null, info);
    }

    function onMpClosed(ord) {
      stopMpPolling();
      const { box } = mpEls(ord.kind);
      box.innerHTML = '<div class="qr-missing">El QR venció o se canceló. Tocá para generar uno nuevo.</div>';
      setMpStatus(ord.kind, '⌛ El QR venció sin pago.', 'err');
      if (ord.kind === 'mixed') setMixedInputsLocked(false);
      showMpRetry(ord.kind, true);
      broadcastState('QR_SHOW');
    }

    // Cierra la ventana del QR. Si había un cobro abierto, lo cancela en Mercado Pago.
    // Si justo el cliente ya había pagado, registra la venta en vez de cerrar.
    async function closeMpView(kind) {
      if (mpCancelling) return;
      const ord = activeMpOrder;
      if (ord) {
        mpCancelling = true;
        if (mpPollTimer) { clearInterval(mpPollTimer); mpPollTimer = null; }
        setMpStatus(kind, 'Cancelando el cobro en Mercado Pago...');
        try {
          const s = await mpFn('cancelar', { orderId: ord.id }, 10000);
          if (s.paid) {
            mpCancelling = false;
            showToast('El cliente ya había pagado: se registró la venta.');
            onMpPaid(ord, s);
            return;
          }
        } catch (e) {
          showToast('No se pudo cancelar en Mercado Pago. El QR vence solo en 5 minutos.', true);
        }
        mpCancelling = false;
      }
      stopMpPolling();
      qrActive = false;
      qrDisplayAmount = null;
      if (kind === 'mixed') setMixedInputsLocked(false);
      closeModal(kind === 'mixed' ? 'mixedModal' : 'qrModal');
      broadcastState('CART_UPDATE');
      focusScanner();
    }

    async function triggerQrPayment() {
      if (cart.length === 0) {
        showToast('Escaneá al menos un producto primero', true);
        return;
      }
      if (typeof activeCardOrder !== 'undefined' && (activeCardOrder || cardPending)) { showToast('Hay un cobro con tarjeta en curso.', true); return; }
      stopMpPolling();
      const total = getCartTotal();
      qrActive = true;
      qrDisplayAmount = total;
      document.getElementById('qrModalTotal').textContent = formatMoney(total);
      document.getElementById('qrModal').classList.add('open');
      showMpRetry('qr', false);
      if (config.mpAutoEnabled) {
        startMpOrder('qr', total, 0);
      } else {
        showStaticQr('qr', 'Modo manual: el cliente escanea el QR fijo y escribe el monto. Verificá en Mercado Pago y confirmá.');
      }
    }

    function retryMpQr() {
      if (!qrActive && !document.getElementById('qrModal').classList.contains('open')) return;
      startMpOrder('qr', getCartTotal(), 0);
    }

    function cancelQrView() {
      closeMpView('qr');
    }

    // Confirmación a mano (cuando Mercado Pago no confirma solo, o en modo manual).
    async function confirmQrManual(kind) {
      if (mpCancelling) return;
      const auto = Boolean(config.mpAutoEnabled);
      if (auto && !confirm('Mercado Pago todavía no confirmó este pago.\n\n¿Ya viste la plata acreditada en Mercado Pago? Si aceptás, la venta se registra igual y se le avisa al dueño.')) return;
      const ord = activeMpOrder;
      if (ord) {
        mpCancelling = true;
        if (mpPollTimer) { clearInterval(mpPollTimer); mpPollTimer = null; }
        try {
          // Se cancela el QR para que no se pueda pagar dos veces. Si ya estaba pagado, mejor todavía.
          const s = await mpFn('cancelar', { orderId: ord.id }, 10000);
          if (s.paid) { mpCancelling = false; onMpPaid(ord, s); return; }
        } catch (e) {}
        mpCancelling = false;
      }
      stopMpPolling();
      const info = auto ? { mpManual: true } : null;
      if (kind === 'mixed') {
        confirmMixedSale(info);
      } else {
        const total = getCartTotal();
        if (auto) recordAuditEvent('QR_CONFIRMADO_A_MANO', 'Venta por QR confirmada sin aviso de Mercado Pago', total);
        if (auto) notifyOwner('⚠️ Venta por QR confirmada a mano por ' + formatMoney(total) + ' (' + new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) + '). Revisá que haya entrado en Mercado Pago.');
        finalizeSale('Transferencia / QR', null, info);
      }
    }

    function saveMpAutoConfig() {
      config.mpAutoEnabled = Boolean(document.getElementById('mpAutoEnabledInput')?.checked);
      const url = (document.getElementById('mpFnUrlInput')?.value || '').trim();
      config.mpFnUrl = /^https:\/\//i.test(url) ? url : '';
      saveData(KEYS.CONFIG, config);
      showToast(config.mpAutoEnabled ? '✓ Cobro automático con Mercado Pago activado' : 'Cobro automático desactivado (modo manual)');
      if (config.mpAutoEnabled && !fbAuthConfigured()) {
        showToast('Ojo: para el cobro automático la caja tiene que estar conectada con la cuenta segura (Ajustes → Nube).', true);
      }
    }

    function readMpAddressForm() {
      const g = (id) => (document.getElementById(id)?.value || '').trim();
      const coords = g('mpAddrCoords').replace(/[()]/g, '');
      const m = coords.match(/(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)/);
      return {
        name: 'Paso Bebidas y Mini Market',
        street: g('mpAddrStreet'),
        number: g('mpAddrNumber'),
        city: g('mpAddrCity'),
        state: g('mpAddrState'),
        lat: m ? Number(m[1].replace(',', '.')) : NaN,
        lng: m ? Number(m[2].replace(',', '.')) : NaN
      };
    }

    // Prueba la conexión y, si hace falta, crea la sucursal y la caja en Mercado Pago.
    async function mpCheckAndPrepare() {
      const out = document.getElementById('mpSetupResult');
      const say = (t, color) => { if (out) { out.textContent = t; out.style.color = color || '#a1a1aa'; } };
      say('Conectando con la función de Mercado Pago...');
      try {
        let st = await mpFn('estado');
        if (!st.ready) {
          const addr = readMpAddressForm();
          if (!addr.street || !addr.number || !addr.city || !addr.state || !isFinite(addr.lat) || !isFinite(addr.lng)) {
            say('✓ Conectado a la cuenta ' + (st.account && st.account.nickname || '') + '. Falta crear la sucursal y la caja: completá la dirección y las coordenadas y tocá de nuevo.', '#fbbf24');
            return;
          }
          say('Creando la sucursal y la caja en Mercado Pago...');
          st = await mpFn('preparar', addr, 30000);
        }
        config.mpSetupOk = true;
        if (st.qrImage) config.mpFixedQrUrl = st.qrImage;
        saveData(KEYS.CONFIG, config);
        say('✓ Todo listo. Cuenta: ' + (st.account && st.account.nickname || '') + ' · Sucursal ' + st.storeId + ' · Caja ' + st.posId + '. Ya podés activar el cobro automático.', '#10b981');
      } catch (e) {
        say('✗ ' + e.message, '#f87171');
      }
    }

    /* ---------- Cobro mixto (efectivo + QR) ---------- */
    function setMixedInputsLocked(lock) {
      ['mixCashInput', 'mixQrInput'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.disabled = Boolean(lock);
      });
    }

    function mixedIdleView() {
      const qrVal = Number(document.getElementById('mixQrInput').value || 0);
      const btn = document.getElementById('mixedMpBtn');
      if (config.mpAutoEnabled) {
        qrActive = false;
        qrDisplayAmount = null;
        document.getElementById('mixedQrContainer').innerHTML = '<div class="qr-missing">Poné cuánto paga en efectivo y tocá “Generar QR”.</div>';
        setMpStatus('mixed', '');
        if (btn) {
          btn.style.display = '';
          btn.textContent = '📱 Generar QR por ' + formatMoney(qrVal);
        }
      } else {
        qrActive = qrVal > 0;
        qrDisplayAmount = qrVal;
        renderQrInto(document.getElementById('mixedQrContainer'), null);
        setMpStatus('mixed', 'Modo manual: el cliente escanea el QR fijo y escribe ' + formatMoney(qrVal) + '.');
        if (btn) btn.style.display = 'none';
      }
      broadcastState(qrActive ? 'QR_SHOW' : 'CART_UPDATE');
    }

    function openMixedModal() {
      if (cart.length === 0) {
        showToast('Escaneá al menos un producto primero', true);
        return;
      }
      if (typeof activeCardOrder !== 'undefined' && (activeCardOrder || cardPending)) { showToast('Hay un cobro con tarjeta en curso.', true); return; }
      stopMpPolling();
      const total = getCartTotal();
      document.getElementById('mixedModalTotal').textContent = formatMoney(total);
      document.getElementById('mixCashInput').value = '';
      document.getElementById('mixQrInput').value = total;
      setMixedInputsLocked(false);
      document.getElementById('mixedModal').classList.add('open');
      mixedIdleView();
      setTimeout(() => document.getElementById('mixCashInput').focus(), 80);
    }

    function startMixedMp() {
      const total = getCartTotal();
      const cashVal = Number(document.getElementById('mixCashInput').value || 0);
      const qrVal = Number(document.getElementById('mixQrInput').value || 0);
      if (Math.abs((cashVal + qrVal) - total) > 0.01 || cashVal <= 0 || qrVal <= 0) {
        showToast('Poné la parte en efectivo (mayor a 0 y menor al total)', true);
        return;
      }
      setMixedInputsLocked(true);
      startMpOrder('mixed', qrVal, cashVal);
    }

    function onMixCashChange() {
      const total = getCartTotal();
      let cashVal = Number(document.getElementById('mixCashInput').value || 0);
      if (cashVal < 0) cashVal = 0;
      if (cashVal > total) cashVal = total;
      document.getElementById('mixQrInput').value = Math.max(0, total - cashVal);
      mixedIdleView();
    }

    function onMixQrChange() {
      const total = getCartTotal();
      let qrVal = Number(document.getElementById('mixQrInput').value || 0);
      if (qrVal < 0) qrVal = 0;
      if (qrVal > total) qrVal = total;
      document.getElementById('mixCashInput').value = Math.max(0, total - qrVal);
      mixedIdleView();
    }

    function cancelMixedView() {
      closeMpView('mixed');
    }

    function confirmMixedSale(info = null) {
      const total = getCartTotal();
      const cashVal = Number(document.getElementById('mixCashInput').value || 0);
      const qrVal = Number(document.getElementById('mixQrInput').value || 0);

      if (Math.abs((cashVal + qrVal) - total) > 0.01) {
        showToast('La suma de Efectivo + QR debe ser igual al total (' + formatMoney(total) + ')', true);
        return;
      }
      if (cashVal <= 0 || qrVal <= 0) {
        showToast('Para cobro mixto ambos montos deben ser mayores a 0', true);
        return;
      }
      if (info && info.mpManual) {
        recordAuditEvent('QR_CONFIRMADO_A_MANO', 'Cobro mixto confirmado sin aviso de Mercado Pago', qrVal);
        notifyOwner('⚠️ Cobro mixto confirmado a mano: QR ' + formatMoney(qrVal) + ' + efectivo ' + formatMoney(cashVal) + '. Revisá que haya entrado en Mercado Pago.');
      }
      setMixedInputsLocked(false);
      finalizeSale('Mixto', { cashAmount: cashVal, qrAmount: qrVal }, info);
    }

    // Nombre de este equipo (cada compu o celular tiene el suyo; no se comparte por la nube).
    function deviceLabel() {
      const n = String(config.deviceName || '').trim();
      if (n) return n.slice(0, 30);
      return (window.matchMedia && window.matchMedia('(max-width: 960px)').matches) ? 'Celular' : 'PC';
    }
    function saveDeviceName() {
      const v = String(document.getElementById('deviceNameInput')?.value || '').trim().slice(0, 30);
      config.deviceName = v;
      saveData(KEYS.CONFIG, config);
      showToast('✓ Este equipo se llama "' + deviceLabel() + '"');
    }

    // Evita registrar dos veces la misma venta (doble toque, o Mercado Pago y la cajera a la vez).
    let saleFinalizing = false;
    async function finalizeSale(paymentMethod, split = null, mpInfo = null) {
      if (saleFinalizing) return;
      saleFinalizing = true;
      try {
        await finalizeSaleInner(paymentMethod, split, mpInfo);
      } finally {
        saleFinalizing = false;
        stopMpPolling();
        if (typeof stopCardPolling === 'function') stopCardPolling();
        setMixedInputsLocked(false);
      }
    }
    async function finalizeSaleInner(paymentMethod, split = null, mpInfo = null) {
      if (cart.length === 0) return;

      const total = getCartTotal();
      const now = new Date();
      const soldCopy = cart.map(i => ({ ...i }));
      // v33: cuánto se descontó en cada renglón por combo (cd) y por descuento por tiempo (td), para los informes.
      try { v33AnnotateDiscounts(soldCopy); } catch (e) { console.error(e); }

      const cust = getSelectedCustomer();
      let earnedPoints = 0;
      let loyaltySummaryForScreen = null;

      if (cust) {
        earnedPoints = calculateEarnedPoints(total);
        const chanceStep = Number(config.chanceStepPesos || 0);
        rolloverCustomerChances(cust, localYM(now));
        // v28: las chances se acumulan entre compras dentro del período del sorteo ($9.000 + $3.000 = 1 chance
        // y quedan $2.000 a cuenta). Al cambiar de período lo acumulado vuelve a cero.
        const chanceCarryBefore = chanceCarryOf(cust, now);
        const chanceSum = chanceCarryBefore + Math.max(0, Number(total || 0));
        const earnedChances = chanceStep > 0 ? Math.floor(chanceSum / chanceStep) : 0;
        if (chanceStep > 0) cust.chanceAcc = { ym: clubCurYm(now), amt: Math.round(chanceSum - earnedChances * chanceStep) };
        cust.points = Number(cust.points || 0) + earnedPoints;
        cust.chances = Number(cust.chances || 0) + earnedChances;
        cust.visits = Number(cust.visits || 0) + 1;

        const ymKey = localYM(now);
        if (!cust.monthStats || typeof cust.monthStats !== 'object') {
          cust.monthStats = {};
        }
        if (!cust.monthStats[ymKey]) {
          cust.monthStats[ymKey] = { total: 0, purchases: 0 };
        }
        cust.monthStats[ymKey].total = Number(cust.monthStats[ymKey].total || 0) + Number(total || 0);
        cust.monthStats[ymKey].purchases = Number(cust.monthStats[ymKey].purchases || 0) + 1;
        cust.monthStats[ymKey].points = Number(cust.monthStats[ymKey].points || 0) + Number(earnedPoints || 0);
        // v27: se guardan los últimos 14 meses por socio (alcanza para el ranking y la ficha).
        try { const ks = Object.keys(cust.monthStats).sort(); if (ks.length > 14) ks.slice(0, ks.length - 14).forEach(k => { delete cust.monthStats[k]; }); } catch (e) {}

        if (!cust.productStats || typeof cust.productStats !== 'object') {
          cust.productStats = {};
        }
        soldCopy.forEach(it => {
          const pKey = it.code || it.name;
          if (!pKey) return;
          if (!cust.productStats[pKey]) {
            cust.productStats[pKey] = { name: it.name, qty: 0, times: 0 };
          }
          cust.productStats[pKey].qty = Number(cust.productStats[pKey].qty || 0) + Number(it.qty || 0);
          cust.productStats[pKey].times = Number(cust.productStats[pKey].times || 0) + 1;
        });
        // v27: cada socio guarda sus 20 productos más comprados (antes crecía sin tope).
        try {
          const ps = Object.entries(cust.productStats);
          if (ps.length > 20) {
            const keep = new Set(soldCopy.map(it => String(it.code || it.name)));
            ps.sort((a, b) => (Number(b[1].qty || 0) - Number(a[1].qty || 0)) || (Number(b[1].times || 0) - Number(a[1].times || 0)));
            const kept = ps.filter(([k], i) => i < 20 || keep.has(String(k)));
            cust.productStats = Object.fromEntries(kept.slice(0, 24));
          }
        } catch (e) {}

        saveData(KEYS.CUSTOMERS, customers);
        loyaltySummaryForScreen = {
          name: cust.name,
          firstName: cust.firstName || String(cust.name || '').trim().split(/\s+/)[0] || '',
          earnedPoints,
          newBalance: cust.points,
          earnedChances,
          chancesNow: (typeof chancesFor === 'function') ? chancesFor(cust, localYM(now)) : Number(cust.chances || 0)
        };
      }

      const saleRecord = {
        id: generateUniqueNumericId(),
        isoDate: now.toISOString(),
        dateStr: now.toLocaleDateString('es-AR'),
        timeStr: now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        items: soldCopy,
        total,
        paymentMethod,
        cashAmount: paymentMethod === 'Efectivo' ? total : (split ? split.cashAmount : 0),
        qrAmount: paymentMethod === 'Transferencia / QR' ? total : (split ? split.qrAmount : 0),
        customerDni: cust ? cust.dni : '',
        customerName: cust ? cust.name : '',
        pointsEarned: earnedPoints,
        device: deviceLabel(),
        by: (typeof currentPersonName === 'function') ? currentPersonName() : ''
      };
      try { const cs = soldCopy.reduce((a, it) => a + Number(it.cd || 0), 0), ts = soldCopy.reduce((a, it) => a + Number(it.td || 0), 0); if (cs > 0) saleRecord.comboSave = Math.round(cs * 100) / 100; if (ts > 0) saleRecord.timedSave = Math.round(ts * 100) / 100; } catch (e) {}
      if (mpInfo && mpInfo.mpOrderId) { saleRecord.mpOrderId = mpInfo.mpOrderId; saleRecord.mpPaymentId = mpInfo.mpPaymentId || ''; }
      if (mpInfo && mpInfo.mpManual) saleRecord.mpManual = true;
      // v27: medidor de velocidad (si está prendido): segundos armando y cobrando.
      try { if (typeof speedFieldsForSale === 'function') Object.assign(saleRecord, speedFieldsForSale()); } catch (e) {}

      cart.forEach(item => {
        const prod = products.find(p => p.code === item.code);
        if (prod) {
          // v33: se anota cuánto se descontó de verdad (el stock no baja de 0): la anulación devuelve eso.
          const had = Math.max(0, Number(prod.stock || 0)), q = Number(item.qty || 0);
          const sc = soldCopy.find(x => x.code === item.code);
          if (sc && q > had) sc.dq = had;
          prod.stock = Math.max(0, had - q);
          recordStockMovement(prod.code, -q, 'venta');
        }
      });

      sales.unshift(saleRecord);
      saveData(KEYS.PRODUCTS, products);
      saveData(KEYS.SALES, sales);
      touchSaleDay(now);
      consumeBatchesFromItems(soldCopy, 1);

      await checkAndNotifyLowStock(soldCopy);
      pushToCloud();

      cart = [];
      lastScanStack = [];
      selectedCustomerDni = null;
      qrActive = false;
      qrDisplayAmount = null;
      if (typeof cardActive !== 'undefined') cardActive = false;
      closeModal('cashModal');
      closeModal('qrModal');
      closeModal('mixedModal');
      if (document.getElementById('cardModal')) closeModal('cardModal');
      renderCart();
      renderSelectedCustomerUI();
      renderQuickButtons();
      renderLowStockIndicators();
      broadcastState('SALE_COMPLETED', { loyaltySummary: loyaltySummaryForScreen });

      try {
        document.activeElement?.blur();
        document.getElementById('barcodeInput')?.blur();
      } catch (e) {}
      const extraMsg = cust ? ` · +${earnedPoints} pts a ${cust.name}` : '';
      showToast(`✓ Venta registrada (${paymentMethod})${extraMsg}`);
      const isMob = window.matchMedia && window.matchMedia('(max-width: 960px)').matches;
      if (!isMob) {
        focusScanner();
      }
    }

    function closeModal(id) {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.remove('open');
      if (typeof afterModalClosed === 'function') afterModalClosed();
    }

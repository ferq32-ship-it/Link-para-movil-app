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

    let mpPollTimer = null;
    let activeMpExternalRef = null;
    let activeMpQrPayload = null;

    function stopMpPolling() {
      if (mpPollTimer) {
        clearInterval(mpPollTimer);
        mpPollTimer = null;
      }
      activeMpExternalRef = null;
      activeMpQrPayload = null;
    }

    async function triggerQrPayment() {
      if (cart.length === 0) {
        showToast('Escaneá al menos un producto primero', true);
        return;
      }
      stopMpPolling();
      const total = getCartTotal();
      qrActive = true;
      qrDisplayAmount = total;
      document.getElementById('qrModalTotal').textContent = formatMoney(total);

      const statusEl = document.getElementById('qrAutoStatusText');
      const bridgeBase = (config.mpAutoBridgeUrl || 'http://127.0.0.1:3080').trim().replace(/\/+$/, '');

      if (config.mpAutoEnabled && bridgeBase) {
        if (statusEl) {
          statusEl.style.color = '#38bdf8';
          statusEl.textContent = 'Generando cobro en Mercado Pago...';
        }
        const extRef = 'PASO_' + Date.now();
        try {
          const resp = await fetch(`${bridgeBase}/create-qr`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              amount: total,
              description: 'Compra Paso Bebidas y Mini Market',
              externalReference: extRef
            })
          });
          const data = await resp.json();
          if (data && data.ok && data.qrPayload) {
            activeMpExternalRef = extRef;
            activeMpQrPayload = data.qrPayload;
            renderQrInto(document.getElementById('cashierQrContainer'), data.qrPayload);
            if (statusEl) {
              statusEl.textContent = '⏳ Esperando acreditación automática en Mercado Pago...';
            }
            document.getElementById('qrModal').classList.add('open');
            broadcastState('QR_SHOW');
            startMpPaymentWatcher(bridgeBase, extRef);
            return;
          }
        } catch (err) {
          if (statusEl) {
            statusEl.style.color = '#fbbf24';
            statusEl.textContent = '⚠️ Puente no disponible: usá confirmación manual verificando el cobro.';
          }
        }
      } else if (statusEl) {
        statusEl.style.color = '#a1a1aa';
        statusEl.textContent = 'Modo manual: verificá en tu celular o Mercado Pago y confirmá.';
      }

      renderQrInto(
        document.getElementById('cashierQrContainer'),
        `${config.mpAlias}|TOTAL:${total}`
      );
      document.getElementById('qrModal').classList.add('open');
      broadcastState('QR_SHOW');
    }

    function startMpPaymentWatcher(bridgeBase, extRef) {
      mpPollTimer = setInterval(async () => {
        if (!qrActive || activeMpExternalRef !== extRef) {
          stopMpPolling();
          return;
        }
        try {
          const res = await fetch(`${bridgeBase}/check-payment?external_reference=${encodeURIComponent(extRef)}`);
          const data = await res.json();
          if (data && data.ok && data.status === 'approved') {
            stopMpPolling();
            showToast('✓ Pago acreditado automáticamente en Mercado Pago');
            finalizeSale('Transferencia / QR');
          }
        } catch (e) {}
      }, 2500);
    }

    function cancelQrView() {
      stopMpPolling();
      qrActive = false;
      qrDisplayAmount = null;
      closeModal('qrModal');
      broadcastState('CART_UPDATE');
      focusScanner();
    }

    function saveMpAutoConfig() {
      config.mpAutoEnabled = Boolean(document.getElementById('mpAutoEnabledInput')?.checked);
      config.mpAutoBridgeUrl = (document.getElementById('mpAutoBridgeUrlInput')?.value || 'http://127.0.0.1:3080').trim();
      saveData(KEYS.CONFIG, config);
      showToast('✓ Configuración de aprobación automática guardada');
    }

    function openMixedModal() {
      if (cart.length === 0) {
        showToast('Escaneá al menos un producto primero', true);
        return;
      }
      const total = getCartTotal();
      document.getElementById('mixedModalTotal').textContent = formatMoney(total);
      document.getElementById('mixCashInput').value = '';
      document.getElementById('mixQrInput').value = total;

      qrActive = true;
      qrDisplayAmount = total;
      renderQrInto(document.getElementById('mixedQrContainer'), `${config.mpAlias}|TOTAL:${total}`);
      document.getElementById('mixedModal').classList.add('open');
      broadcastState('QR_SHOW');
      setTimeout(() => document.getElementById('mixCashInput').focus(), 80);
    }

    function onMixCashChange() {
      const total = getCartTotal();
      let cashVal = Number(document.getElementById('mixCashInput').value || 0);
      if (cashVal < 0) cashVal = 0;
      if (cashVal > total) cashVal = total;
      const qrVal = Math.max(0, total - cashVal);
      document.getElementById('mixQrInput').value = qrVal;

      qrActive = qrVal > 0;
      qrDisplayAmount = qrVal;
      renderQrInto(document.getElementById('mixedQrContainer'), `${config.mpAlias}|TOTAL:${qrVal}`);
      broadcastState('QR_SHOW');
    }

    function onMixQrChange() {
      const total = getCartTotal();
      let qrVal = Number(document.getElementById('mixQrInput').value || 0);
      if (qrVal < 0) qrVal = 0;
      if (qrVal > total) qrVal = total;
      const cashVal = Math.max(0, total - qrVal);
      document.getElementById('mixCashInput').value = cashVal;

      qrActive = qrVal > 0;
      qrDisplayAmount = qrVal;
      renderQrInto(document.getElementById('mixedQrContainer'), `${config.mpAlias}|TOTAL:${qrVal}`);
      broadcastState('QR_SHOW');
    }

    function cancelMixedView() {
      qrActive = false;
      qrDisplayAmount = null;
      closeModal('mixedModal');
      broadcastState('CART_UPDATE');
      focusScanner();
    }

    function confirmMixedSale() {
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
      finalizeSale('Mixto', { cashAmount: cashVal, qrAmount: qrVal });
    }

    async function finalizeSale(paymentMethod, split = null) {
      if (cart.length === 0) return;

      const total = getCartTotal();
      const now = new Date();
      const soldCopy = cart.map(i => ({ ...i }));

      const cust = getSelectedCustomer();
      let earnedPoints = 0;
      let loyaltySummaryForScreen = null;

      if (cust) {
        earnedPoints = calculateEarnedPoints(total);
        const chanceStep = Number(config.chanceStepPesos || 0);
        const earnedChances = chanceStep > 0 ? Math.floor(Number(total || 0) / chanceStep) : 0;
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

        saveData(KEYS.CUSTOMERS, customers);
        loyaltySummaryForScreen = {
          name: cust.name,
          earnedPoints,
          newBalance: cust.points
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
        pointsEarned: earnedPoints
      };

      cart.forEach(item => {
        const prod = products.find(p => p.code === item.code);
        if (prod) {
          prod.stock = Math.max(0, Number(prod.stock) - item.qty);
          recordStockMovement(prod.code, -Number(item.qty || 0), 'venta');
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
      selectedCustomerDni = null;
      qrActive = false;
      qrDisplayAmount = null;
      closeModal('cashModal');
      closeModal('qrModal');
      closeModal('mixedModal');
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
      document.getElementById(id).classList.remove('open');
    }

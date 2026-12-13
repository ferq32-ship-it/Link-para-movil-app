    /* =========================================================
       MOBILE OWNER VIEW CONTROLLER
       ========================================================= */
    function switchToMobileOwnerMode() {
      applyRecoveryButtons();
      document.getElementById('cashierView').style.display = 'none';
      document.getElementById('customerView').style.display = 'none';
      document.getElementById('mobileOwnerView').style.display = 'flex';
      if (mobileUnlocked) {
        document.getElementById('mobLockBox').style.display = 'none';
        document.getElementById('mobUnlockedContent').style.display = 'block';
        renderMobileDashboard();
      } else {
        document.getElementById('mobLockBox').style.display = 'block';
        document.getElementById('mobUnlockedContent').style.display = 'none';
        setTimeout(() => document.getElementById('mobPinInput').focus(), 80);
      }
    }

    function exitMobileOwnerMode() {
      document.getElementById('mobileOwnerView').style.display = 'none';
      document.getElementById('cashierView').style.display = 'block';
      // Si se entró directo a la Vista Dueño, para usar la caja igual hay que poner el código de acceso.
      let ok = entrySessionUnlocked;
      try { ok = ok || sessionStorage.getItem(ENTRY_UNLOCKED_SESSION_KEY) === '1'; } catch (e) {}
      if (!ok) openEntryGateModal();
    }

    function finishMobileUnlock() {
      mobileUnlocked = true;
      document.getElementById('mobLockBox').style.display = 'none';
      document.getElementById('mobUnlockedContent').style.display = 'block';
      fillFirebaseAuthInputs({ url: 'mobFirebaseUrlInput', apiKey: 'mobFirebaseApiKeyInput', email: 'mobFirebaseEmailInput', pass: 'mobFirebasePasswordInput' });
      refreshMobTgStatus();
      renderMobileDashboard();
      pullFromCloud(false);
    }

    function verifyMobilePin() {
      const inp = document.getElementById('mobPinInput');
      const entered = String(inp.value || '').trim();
      if (!config.pinHash) {
        // Celular nuevo: se crea un PIN acá. Al conectar la nube se usará el de la PC.
        openSecretSetup('pin', { forced: true, onDone: finishMobileUnlock });
        return;
      }
      if (isSecretLocked('pin')) { inp.value = ''; return; }
      if (checkAdminPin(entered)) {
        if (config.mustChangePin) { openSecretSetup('pin', { forced: true, onDone: finishMobileUnlock }); inp.value = ''; return; }
        finishMobileUnlock();
        inp.value = '';
      } else {
        playBeep(false);
        showToast('PIN incorrecto', true);
        inp.value = '';
      }
    }

    // Cuando llegan datos nuevos de la nube, se redibuja la pestaña que el dueño está mirando.
    let mobRotationPeriod = 'today';
    function refreshMobileActiveTab() {
      const visible = Array.from(document.querySelectorAll('.mob-tab')).find(t => t.style.display !== 'none');
      if (!visible) return;
      try {
        const id = visible.id;
        if (id === 'mobTabHome') renderMobileDashboard();
        else if (id === 'mobTabRotation') renderMobileRotation(mobRotationPeriod);
        else if (id === 'mobTabStock') renderMobileStock();
        else if (id === 'mobTabOrders') {
          // no pisar las cantidades que está escribiendo en este momento
          if (!document.activeElement || !document.activeElement.closest || !document.activeElement.closest('#mobOrdersList')) renderMobileOrders();
        }
        else if (id === 'mobTabCloud') refreshMobTgStatus();
      } catch (e) { console.error('Actualizar pestaña del celular:', e); }
    }

    function switchMobileTab(tabId, btnEl) {
      document.querySelectorAll('.mob-tab').forEach(t => t.style.display = 'none');
      document.querySelectorAll('.mob-nav-btn').forEach(b => b.classList.remove('active'));
      document.getElementById(tabId).style.display = 'block';
      btnEl.classList.add('active');

      if (tabId === 'mobTabHome') renderMobileDashboard();
      if (tabId === 'mobTabRotation') renderMobileRotation('today');
      if (tabId === 'mobTabStock') renderMobileStock();
      if (tabId === 'mobTabOrders') renderMobileOrders();
      if (tabId === 'mobTabCloud') refreshMobTgStatus();
    }

    function renderMobileDashboard() {
      const lows = getLowStockProducts();
      const alertSec = document.getElementById('mobLowStockSection');
      const alertList = document.getElementById('mobLowStockList');
      document.getElementById('mobLowStockCount').textContent = lows.length;

      if (lows.length > 0) {
        alertSec.style.display = 'block';
        alertList.innerHTML = lows.map(p => `
          <div class="mob-alert-item">
            <div>
              <strong style="font-size:0.9rem;">${escapeHtml(p.name)}</strong>
              <div style="font-size:0.76rem; color:#fca5a5;">Quedan ${p.stock} un. (Mín: ${p.minStock}) · ${escapeHtml(p.supplier)}</div>
            </div>
            <button class="btn btn-green" style="padding:6px 10px; font-size:0.78rem;" onclick="adjustStock('${escAttr(p.code)}', 10)">+10</button>
          </div>
        `).join('');
      } else {
        alertSec.style.display = 'none';
      }

      const todaySales = filterSalesByPeriod('today').filter(s => s.entryType !== 'SHIFT_CLOSE');
      let sumTotal = 0, sumCash = 0, sumQr = 0;
      todaySales.forEach(s => {
        sumTotal += Number(s.total || 0);
        if (s.paymentMethod === 'Efectivo') sumCash += Number(s.total || 0);
        else if (s.paymentMethod === 'Mixto') {
          sumCash += Number(s.cashAmount || 0);
          sumQr += Number(s.qrAmount || 0);
        } else sumQr += Number(s.total || 0);
      });

      document.getElementById('mobStatTotal').textContent = formatMoney(sumTotal);
      document.getElementById('mobStatCount').textContent = todaySales.filter(s => !s.voidOf && !s.voidedBy).length;
      document.getElementById('mobStatCash').textContent = formatMoney(sumCash);
      document.getElementById('mobStatQr').textContent = formatMoney(sumQr);
      try { renderMobileReview(); } catch (e) {}
      document.getElementById('mobLastUpdate').textContent = 'Act: ' + new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      const recentEl = document.getElementById('mobRecentSalesList');
      if (todaySales.length === 0) {
        recentEl.innerHTML = `<div class="mob-card" style="text-align:center; color:#71717a;">Todavía no hay ventas hoy.</div>`;
      } else {
        recentEl.innerHTML = todaySales.slice(0, 15).map(s => {
          const itemsStr = (s.voidOf ? '↩ ANULACIÓN · ' : '') + (s.items || []).map(i => `${i.qty}x ${escapeHtml(i.name)}`).join(', ');
          const isCash = s.paymentMethod === 'Efectivo';
          const isMix = s.paymentMethod === 'Mixto';
          return `
            <div class="mob-card">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                <span style="font-size:0.8rem; color:#a1a1aa;">🕒 ${s.timeStr}${s.device ? ' · ' + escapeHtml(s.device) : ''}</span>
                <span class="badge ${isCash ? 'badge-cash' : (isMix ? 'badge-mix' : 'badge-qr')}">${s.paymentMethod}</span>
              </div>
              <div style="font-size:0.88rem; margin-bottom:6px;">${itemsStr}</div>
              <div style="text-align:right; font-weight:800; font-size:1.05rem;">${formatMoney(s.total)}</div>
            </div>
          `;
        }).join('');
      }
    }

    function renderMobileRotation(period) {
      mobRotationPeriod = period || 'today';
      ['mobRotToday', 'mobRotWeek', 'mobRotMonth'].forEach(id => document.getElementById(id).classList.remove('btn-white'));
      if (period === 'today') document.getElementById('mobRotToday').classList.add('btn-white');
      if (period === 'week') document.getElementById('mobRotWeek').classList.add('btn-white');
      if (period === 'month') document.getElementById('mobRotMonth').classList.add('btn-white');

      const { topSellers, zeroSellers } = computeRotationStats(period);
      const topEl = document.getElementById('mobTopSellersList');
      topEl.innerHTML = topSellers.length === 0
        ? `<div class="mob-card" style="color:#71717a; text-align:center;">Sin ventas en este período.</div>`
        : topSellers.map((it, idx) => `
          <div class="mob-card" style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <strong style="color:#fbbf24; margin-right:6px;">#${idx + 1}</strong>
              <strong>${escapeHtml(it.name)}</strong>
              <div style="font-size:0.78rem; color:#a1a1aa; margin-top:2px;">Recaudado: ${formatMoney(it.revenue)}${it.cost > 0 ? ' · Ganancia est.: ' + formatMoney(it.revenue - it.cost) : ''}</div>
            </div>
            <span class="badge badge-cash" style="font-size:0.85rem;">${it.qty} un.</span>
          </div>
        `).join('');

      const zeroEl = document.getElementById('mobZeroSellersList');
      zeroEl.innerHTML = zeroSellers.length === 0
        ? `<div class="mob-card" style="color:#34d399; text-align:center;">¡Todos los productos tuvieron ventas!</div>`
        : zeroSellers.map(p => `
          <div class="mob-card" style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <strong>${escapeHtml(p.name)}</strong>
              <div style="font-size:0.76rem; color:#a1a1aa;">${escapeHtml(p.supplier)} · Stock: ${p.stock} un.</div>
            </div>
            <strong>${formatMoney(p.price)}</strong>
          </div>
        `).join('');
    }

    function toggleMobOnlyLow() {
      mobOnlyLowStock = !mobOnlyLowStock;
      const btn = document.getElementById('mobFilterLowBtn');
      if (mobOnlyLowStock) btn.classList.add('btn-red');
      else btn.classList.remove('btn-red');
      renderMobileStock();
    }

    function renderMobileStock() {
      const q = (document.getElementById('mobStockSearch')?.value || '').trim().toLowerCase();
      const list = products.filter(p => {
        if (mobOnlyLowStock && !(Number(p.minStock || 0) > 0 && Number(p.stock) <= Number(p.minStock))) return false;
        if (q && !stripAccents(p.name).includes(stripAccents(q)) && !stripAccents(p.code).includes(stripAccents(q))) return false;
        return true;
      });

      const el = document.getElementById('mobStockList');
      el.innerHTML = list.map(p => {
        const isLow = Number(p.minStock || 0) > 0 && Number(p.stock) <= Number(p.minStock);
        return `
          <div class="mob-card">
            <div style="display:flex; justify-content:space-between; align-items:start; gap:8px;">
              <div>
                <strong>${escapeHtml(p.name)}</strong>
                <div style="font-size:0.76rem; color:#a1a1aa; margin-top:2px;">${escapeHtml(p.supplier)} › ${escapeHtml(p.category)}</div>
              </div>
              <strong style="font-size:1.05rem;">${formatMoney(p.price)}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px; padding-top:10px; border-top:1px solid #27272a;">
              <span class="badge ${isLow ? 'badge-low' : 'badge-cash'}">Stock: ${p.stock} (Mín: ${p.minStock || 0})</span>
              <div style="display:flex; gap:6px;">
                <button class="btn" style="padding:5px 10px;" onclick="adjustStock('${escAttr(p.code)}', -1)">-1</button>
                <button class="btn" style="padding:5px 10px;" onclick="adjustStock('${escAttr(p.code)}', 1)">+1</button>
                <button class="btn btn-green" style="padding:5px 10px;" onclick="adjustStock('${escAttr(p.code)}', 10)">+10</button>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

    async function saveCloudFromMobile() {
      const ok = await connectFirebaseFromInputs({ url: 'mobFirebaseUrlInput', apiKey: 'mobFirebaseApiKeyInput', email: 'mobFirebaseEmailInput', pass: 'mobFirebasePasswordInput' });
      if (!ok) return;
      pullFromCloud(true);
    }

    /* ---------- Telegram desde el celular (recuperar PIN y avisos) ---------- */
    function refreshMobTgStatus() {
      const st = document.getElementById('mobTgStatus');
      const chat = document.getElementById('mobTgChatIdInput');
      if (chat && !chat.value) chat.value = config.tgChatId || '';
      if (!st) return;
      st.textContent = (config.tgBotToken || '').trim() && (config.tgChatId || '').trim()
        ? (config.ownerPhone ? '✓ Telegram configurado en este celular: podés recuperar el PIN desde acá.' : '⚠️ Telegram está cargado pero este equipo no es el celular del dueño. Tocá "Guardar y enviar prueba" desde tu celular.')
        : '⚠️ Todavía no configuraste Telegram: sin esto no vas a poder recuperar el PIN desde el celular.';
    }

    async function saveTelegramFromMobile() {
      const tokenEl = document.getElementById('mobTgTokenInput');
      const chatEl = document.getElementById('mobTgChatIdInput');
      const token = String(tokenEl?.value || '').trim() || (config.tgBotToken || '').trim();
      const chat = String(chatEl?.value || '').trim();
      if (!token || !chat) { showToast('Completá el token del bot y tu Chat ID', true); return; }
      config.tgBotToken = token;
      config.tgChatId = chat;
      config.ownerPhone = true; // este equipo es el celular del dueño: puede recuperar el PIN
      saveData(KEYS.CONFIG, config);
      applyRecoveryButtons();
      if (tokenEl) tokenEl.value = '';
      refreshMobTgStatus();
      const ok = await sendTelegramMessage('✅ Prueba exitosa: el celular quedó conectado a tu Telegram.');
      showToast(ok ? '✓ Guardado. Te mandamos un mensaje de prueba.' : 'Se guardó, pero la prueba falló: revisá el token y el Chat ID.', !ok);
    }

    /* ---------- Pedidos a proveedores desde el celular ---------- */
    function renderMobileOrders() {
      const host = document.getElementById('mobOrdersList');
      if (!host) return;
      const sel = document.getElementById('mobRestockDays');
      const desk = document.getElementById('restockCoverageDays');
      if (sel && desk) desk.value = sel.value;
      const result = buildRestockRecommendations();
      const note = document.getElementById('mobOrdersNote');
      if (note) note.textContent = `Cantidad sugerida = ventas por día × días hasta que vuelva el proveedor (lo elegís en cada tarjeta) + 25% de margen, menos lo que ya tenés. Podés cambiar las cantidades antes de pedir.`;
      if (!result.rows.length) {
        host.innerHTML = '<div class="mob-card" style="text-align:center; color:#a1a1aa;">Por ahora no hay productos que necesiten reposición según las ventas.</div>';
        return;
      }
      const groups = new Map();
      result.rows.forEach(r => { if (!groups.has(r.supplier)) groups.set(r.supplier, []); groups.get(r.supplier).push(r); });
      host.innerHTML = Array.from(groups.entries()).map(([supplier, items]) => {
        const phone = getSupplierPhone(supplier);
        const units = items.reduce((a, x) => a + x.suggested, 0);
        return `
          <div class="mob-card" style="margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
              <strong style="color:#fbbf24; font-size:1rem;">🏭 ${escapeHtml(supplier)}</strong>
              <span class="badge badge-folder">${items.length} prod. · ${units} un.</span>
            </div>
            <div style="font-size:0.76rem; color:#a1a1aa; margin-bottom:8px;">${phone ? '📱 WhatsApp: +' + escapeHtml(phone) : 'Sin teléfono de WhatsApp cargado'}</div>
            <div style="margin-bottom:8px;">${visitDaysSelectHtml(supplier)}</div>
            ${items.map(r => `
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:7px 0; border-top:1px solid #27272a;">
                <div style="min-width:0;">
                  <div style="font-weight:600; font-size:0.9rem;">${escapeHtml(r.name)}</div>
                  <div style="font-size:0.72rem; color:#a1a1aa;">Stock ${r.stock} · vendió ${r.qty28} en ${result.historyDays} días · ~${r.perMonth}/mes${typeof trendChipHtml === 'function' ? trendChipHtml(r.trend) : ''}</div>
                </div>
                <input class="input-ctrl mob-restock-qty" data-code="${escapeHtml(r.code)}" data-supplier="${escapeHtml(supplier)}" inputmode="numeric" min="0" type="number" value="${r.suggested}" style="width:78px; text-align:center; flex:none;"/>
              </div>`).join('')}
            <div style="display:flex; gap:8px; margin-top:10px;">
              <button class="btn" data-supplier="${escapeHtml(supplier)}" onclick="mobConfigureSupplier(this)" style="flex:1;">📱 Teléfono</button>
              <button class="btn btn-green" data-supplier="${escapeHtml(supplier)}" onclick="mobSendRestock(this)" style="flex:2;">💬 Pedir por WhatsApp</button>
            </div>
          </div>`;
      }).join('');
    }

    function mobConfigureSupplier(btn) {
      configureSupplierWhatsApp(btn.dataset.supplier);
      renderMobileOrders();
    }

    function mobSendRestock(btn) {
      const supplier = btn.dataset.supplier;
      const orderRows = [];
      const recRows = buildRestockRecommendations().rows;
      const lines = Array.from(document.querySelectorAll('#mobOrdersList .mob-restock-qty'))
        .filter(inp => inp.dataset.supplier === supplier)
        .map(inp => {
          const row = recRows.find(r => r.code === inp.dataset.code && r.supplier === supplier);
          const qty = Math.max(0, Math.floor(Number(inp.value || 0)));
          if (row && qty > 0) orderRows.push({ code: row.code, name: row.name, qty });
          return row && qty > 0 ? `• ${row.name}: ${qty} unidades` : null;
        }).filter(Boolean);
      if (!lines.length) { showToast('No hay cantidades para pedir a este proveedor', true); return; }
      let phone = getSupplierPhone(supplier);
      if (!phone) {
        configureSupplierWhatsApp(supplier);
        phone = getSupplierPhone(supplier);
        renderMobileOrders();
        if (!phone) return;
      }
      const message = supplierMessageFor(lines);
      window.open(waLink(phone, message), '_blank');
      registerOrderSent(supplier, orderRows);
    }

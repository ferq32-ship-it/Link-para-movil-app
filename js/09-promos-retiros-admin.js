    /* =========================================================
       ADMIN PIN & PANEL
       ========================================================= */
    /* =========================================================
       V17 FEATURES: TIMED DISCOUNTS, COMBOS, EXPIRY, CASH OUTFLOWS & MONTHLY CUSTOMER RANKING
       ========================================================= */
    function isProductExpiringSoon(p) {
      if (!p || !p.expiryDate) return false;
      const expTs = new Date(p.expiryDate + 'T23:59:59').getTime();
      if (isNaN(expTs)) return false;
      const sevenDaysMs = 7 * 86400000;
      return expTs <= (Date.now() + sevenDaysMs);
    }

    function getExpiringSoonProducts() {
      return products.filter(isProductExpiringSoon);
    }

    function openTimedDiscountModal() {
      // v33: respeta los tildes de Productos y Stock (antes miraba los de la tabla vieja y tomaba todo el catálogo).
      const tg = timedTargets();
      const targetList = tg.list;
      const el = document.getElementById('tdTargetSummary');
      el.textContent = 'Alcance: ' + tg.label;
      el.style.cssText = 'font-weight:800; font-size:1rem; color:' + (tg.all ? '#fca5a5' : '#fbbf24') + ';';
      try { document.getElementById('tdRoundSelect').value = '100'; } catch (e) {}
      document.getElementById('tdPercentInput').value = '';
      renderActiveTimedDiscountsList();
      document.getElementById('timedDiscountModal').classList.add('open');
    }

    function applyTimedDiscount() {
      const pct = Number(document.getElementById('tdPercentInput').value);
      const hours = Number(document.getElementById('tdHoursInput').value);
      const roundStep = Number(document.getElementById('tdRoundSelect').value || 0);
      if (!pct || pct <= 0 || pct >= 100) {
        showToast('Ingresá un porcentaje de descuento válido (1 a 95%)', true);
        return;
      }
      if (!hours || hours <= 0) {
        showToast('Ingresá la duración en horas', true);
        return;
      }
      const tg = timedTargets();
      const targetList = tg.list;
      if (targetList.length === 0) {
        showToast('No hay productos seleccionados para aplicar el descuento', true);
        return;
      }
      // v33: si el descuento va a todo el catálogo o a muchos productos, se pregunta antes.
      if ((tg.all || targetList.length > 30) && !confirm(`Vas a poner ${pct} % de descuento por ${hours} h a ${targetList.length} productos (${tg.label}).\n\n¿Seguro?`)) return;

      const expiresAt = Date.now() + Math.round(hours * 3600000);
      const factor = 1 - (pct / 100);
      let tdSkipped = 0;
      targetList.forEach(p => {
        // v24: el redondeo nunca se come el descuento. Si al redondear para arriba queda igual
        // al precio de siempre (pasa en productos muy baratos), va el precio exacto con el %.
        // v33: se guarda el % y el redondeo; el precio en promo se calcula desde el precio actual (si el precio
        // cambia mientras dura el descuento, la promo lo sigue).
        const base = Number(p.price) || 0;
        const promoPrice = timedPriceFor(base, pct, roundStep);
        if (!(promoPrice > 0 && promoPrice < base)) { tdSkipped++; return; }
        p.timedDiscount = {
          percent: pct,
          step: roundStep,
          promoPrice,
          expiresAt
        };
      });

      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderAdminProducts();
      renderQuickButtons();
      renderActiveTimedDiscountsList();
      showToast(`✓ Descuento del ${pct}% activado por ${hours}h en ${targetList.length - tdSkipped} producto(s)` + (tdSkipped ? ` · ${tdSkipped} no cambian (el precio es muy bajo para ese %)` : ''), tdSkipped > 0);
    }

    function removeTimedDiscount(code) {
      const p = products.find(x => x.code === code);
      if (!p) return;
      p.timedDiscount = null;
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderAdminProducts();
      renderQuickButtons();
      renderActiveTimedDiscountsList();
    }

    function clearAllTimedDiscounts() {
      products.forEach(p => { p.timedDiscount = null; });
      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderAdminProducts();
      renderQuickButtons();
      renderActiveTimedDiscountsList();
      showToast('Todos los descuentos por tiempo fueron quitados');
    }

    function renderActiveTimedDiscountsList() {
      const wrap = document.getElementById('activeTimedDiscountsList');
      if (!wrap) return;
      const now = Date.now();
      const active = products.filter(p => p.timedDiscount && Number(p.timedDiscount.expiresAt || 0) > now);
      if (active.length === 0) {
        wrap.innerHTML = `<div style="color:#71717a; font-size:0.83rem; padding:10px; background:#050505; border-radius:8px;">No hay descuentos por tiempo activos en este momento.</div>`;
        return;
      }
      wrap.innerHTML = active.map(p => {
        const minsLeft = Math.max(1, Math.round((Number(p.timedDiscount.expiresAt) - now) / 60000));
        return `
          <div style="background:#050505; border:1px solid #27272a; border-radius:8px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div>
              <strong style="font-size:0.86rem;">${escapeHtml(p.name)}</strong>
              <div style="font-size:0.76rem; color:#38bdf8;">-${p.timedDiscount.percent}% · ${formatMoney(p.timedDiscount.promoPrice)} (antes ${formatMoney(p.price)}) · Quedan ${minsLeft} min</div>
            </div>
            <div style="display:flex; gap:6px; flex-shrink:0;">
              <button class="btn btn-amber" style="padding:4px 8px; font-size:0.75rem;" title="Pedir animación para estados" onclick="openPromoAnim('desc','${escAttr(p.code)}')">📣</button>
              <button class="btn btn-red" style="padding:4px 8px; font-size:0.75rem;" onclick="removeTimedDiscount('${escAttr(p.code)}')">Quitar</button>
            </div>
          </div>
        `;
      }).join('');
    }

    // COMBOS / PACKS (TYPEABLE SEARCH + NORMAL TOTAL + % DISCOUNT)
    let draftComboItems = [];

    function openCombosModal() {
      draftComboItems = [];
      document.getElementById('comboNameInput').value = '';
      document.getElementById('comboProductSearchInput').value = '';
      document.getElementById('comboSelectedCode').value = '';
      document.getElementById('comboProductDropdown').style.display = 'none';
      document.getElementById('comboDiscountPctInput').value = '';
      document.getElementById('comboPriceInput').value = '';
      document.getElementById('comboItemQtyInput').value = '1';
      renderDraftComboItems();
      renderSavedCombosList();
      document.getElementById('combosModal').classList.add('open');
      setTimeout(() => document.getElementById('comboNameInput')?.focus(), 80);
    }

    let comboSearchActiveIndex = -1;

    function highlightComboDropdownItems() {
      const dd = document.getElementById('comboProductDropdown');
      if (!dd) return;
      const items = Array.from(dd.querySelectorAll('.search-item'));
      items.forEach((el, idx) => {
        if (idx === comboSearchActiveIndex) {
          el.style.background = '#27272a';
          el.scrollIntoView({ block: 'nearest' });
        } else {
          el.style.background = '';
        }
      });
    }

    function onComboProductKeyDown(e) {
      const dd = document.getElementById('comboProductDropdown');
      const isOpen = dd && dd.style.display === 'block';
      const items = isOpen ? Array.from(dd.querySelectorAll('.search-item')) : [];

      if (e.key === 'ArrowDown' && items.length > 0) {
        e.preventDefault();
        comboSearchActiveIndex = (comboSearchActiveIndex + 1) % items.length;
        highlightComboDropdownItems();
        return;
      }
      if (e.key === 'ArrowUp' && items.length > 0) {
        e.preventDefault();
        comboSearchActiveIndex = (comboSearchActiveIndex - 1 + items.length) % items.length;
        highlightComboDropdownItems();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (isOpen && comboSearchActiveIndex >= 0 && items[comboSearchActiveIndex]) {
          items[comboSearchActiveIndex].click();
          comboSearchActiveIndex = -1;
          addDraftComboItem();
          return;
        }
        selectFirstComboSearchMatch();
      }
    }

    function onComboProductSearchInput() {
      const q = stripAccents((document.getElementById('comboProductSearchInput')?.value || '').trim());
      const dd = document.getElementById('comboProductDropdown');
      comboSearchActiveIndex = -1;
      document.getElementById('comboSelectedCode').value = '';
      if (!q) {
        dd.style.display = 'none';
        return;
      }
      const matches = products.filter(p =>
        stripAccents(p.name).includes(q) || stripAccents(p.code).includes(q)
      );
      if (matches.length === 0) {
        dd.style.display = 'none';
        return;
      }
      dd.innerHTML = matches.slice(0, 7).map((m, idx) => `
        <div class="search-item" onmouseenter="comboSearchActiveIndex=${idx}; highlightComboDropdownItems();" onclick="pickComboProduct('${escAttr(m.code)}')">
          <div>
            <strong>${escapeHtml(m.name)}</strong>
            <div style="font-size:0.75rem; color:#a1a1aa;">Cód: ${escapeHtml(m.code)}</div>
          </div>
          <strong>${formatMoney(getEffectiveProductPrice(m))}</strong>
        </div>
      `).join('');
      dd.style.display = 'block';
    }

    function pickComboProduct(code) {
      const p = products.find(x => x.code === code);
      if (!p) return;
      document.getElementById('comboSelectedCode').value = p.code;
      document.getElementById('comboProductSearchInput').value = `${p.name} (${formatMoney(getEffectiveProductPrice(p))})`;
      document.getElementById('comboProductDropdown').style.display = 'none';
    }

    function selectFirstComboSearchMatch() {
      const q = (document.getElementById('comboProductSearchInput')?.value || '').trim().toLowerCase();
      if (!q) return;
      const normQ = stripAccents(q);
      const exact = products.find(p => stripAccents(p.code) === normQ) ||
        products.find(p => stripAccents(p.name).includes(normQ));
      if (exact) {
        pickComboProduct(exact.code);
        addDraftComboItem();
      }
    }

    function getDraftComboNormalSum() {
      return draftComboItems.reduce((acc, it) => {
        const p = products.find(x => x.code === it.code);
        const unit = p ? getEffectiveProductPrice(p) : Number(it.unitPrice || 0);
        return acc + unit * Number(it.qty || 1);
      }, 0);
    }

    function onComboPctInput() {
      const normalSum = getDraftComboNormalSum();
      const pct = Number(document.getElementById('comboDiscountPctInput')?.value || 0);
      if (normalSum <= 0) return;
      if (pct > 0 && pct < 100) {
        const finalP = Math.round(normalSum * (1 - pct / 100));
        document.getElementById('comboPriceInput').value = String(finalP);
      } else if (pct === 0) {
        document.getElementById('comboPriceInput').value = String(normalSum);
      }
    }

    function onComboFinalPriceInput() {
      const normalSum = getDraftComboNormalSum();
      const finalP = Number(document.getElementById('comboPriceInput')?.value || 0);
      const pctEl = document.getElementById('comboDiscountPctInput');
      if (!pctEl || normalSum <= 0 || finalP <= 0) return;
      if (finalP < normalSum) {
        const pct = Math.round(((normalSum - finalP) / normalSum) * 1000) / 10;
        pctEl.value = String(pct);
      } else {
        pctEl.value = '0';
      }
    }

    function addDraftComboItem() {
      let code = document.getElementById('comboSelectedCode').value;
      if (!code) {
        const q = (document.getElementById('comboProductSearchInput')?.value || '').trim().toLowerCase();
        const found = products.find(p => p.code.toLowerCase() === q) ||
          products.find(p => p.name.toLowerCase().includes(q));
        if (found) code = found.code;
      }
      const qty = Math.max(1, Math.floor(Number(document.getElementById('comboItemQtyInput').value || 1)));
      const p = products.find(x => x.code === code);
      if (!p) {
        showToast('Escribí y elegí un producto válido de la lista', true);
        return;
      }
      const ex = draftComboItems.find(i => i.code === code);
      if (ex) ex.qty += qty;
      else draftComboItems.push({ code: p.code, name: p.name, qty, unitPrice: getEffectiveProductPrice(p) });

      document.getElementById('comboProductSearchInput').value = '';
      document.getElementById('comboSelectedCode').value = '';
      document.getElementById('comboProductDropdown').style.display = 'none';
      document.getElementById('comboItemQtyInput').value = '1';
      renderDraftComboItems();
      onComboPctInput();
      document.getElementById('comboProductSearchInput').focus();
    }

    function removeDraftComboItem(idx) {
      draftComboItems.splice(idx, 1);
      renderDraftComboItems();
      onComboPctInput();
    }

    function renderDraftComboItems() {
      const el = document.getElementById('comboDraftItemsList');
      const sumEl = document.getElementById('comboNormalTotalDisplay');
      const normalSum = getDraftComboNormalSum();
      if (sumEl) sumEl.textContent = formatMoney(normalSum);
      if (!el) return;
      if (draftComboItems.length === 0) {
        el.textContent = 'Todavía no agregaste productos a este combo.';
        return;
      }
      el.innerHTML = 'Incluye: ' + draftComboItems.map((i, idx) =>
        `<span style="display:inline-flex; align-items:center; gap:5px; background:#18181b; border:1px solid #3f3f46; padding:3px 8px; border-radius:7px; margin:2px 4px 2px 0;">
          <strong>${i.qty}x ${escapeHtml(i.name)}</strong>
          <button type="button" style="background:none; border:none; color:#fca5a5; cursor:pointer; font-weight:700;" onclick="removeDraftComboItem(${idx})">✕</button>
        </span>`
      ).join('');
    }

    function saveNewCombo() {
      const name = document.getElementById('comboNameInput').value.trim();
      const typedPrice = Number(document.getElementById('comboPriceInput').value);
      if (!name || !typedPrice || typedPrice <= 0 || draftComboItems.length === 0) {
        showToast('Completá nombre, precio final y al menos un producto', true);
        return;
      }
      // v33: el combo guarda el % de descuento y su precio sigue a los precios de los productos.
      const items = draftComboItems.map(x => ({ code: x.code, name: x.name, qty: x.qty }));
      const normal = comboNormalNow({ items });
      if (!(normal > 0)) { showToast('Algún producto del combo ya no está en la caja', true); return; }
      const typedPct = Number(document.getElementById('comboDiscountPctInput')?.value || 0);
      const pct = (comboLastTyped === 'pct' && typedPct > 0 && typedPct < 100) ? typedPct : (1 - typedPrice / normal) * 100;
      if (!(pct > 0 && pct < 100)) { showToast('El combo tiene que salir más barato que los productos sueltos (' + formatMoney(normal) + ')', true); return; }
      const comboPrice = comboPriceNow({ items, pct, comboPrice: typedPrice });
      combos.push({
        id: 'cmb_' + Date.now(),
        name,
        comboPrice,
        pct,
        items
      });
      saveData(KEYS.COMBOS, combos);
      try { pushToCloud(); } catch (e) {}
      draftComboItems = [];
      document.getElementById('comboNameInput').value = '';
      document.getElementById('comboDiscountPctInput').value = '';
      document.getElementById('comboPriceInput').value = '';
      renderDraftComboItems();
      renderSavedCombosList();
      renderCart();
      showToast(`✓ Combo "${name}" guardado y activo en caja` + (comboPrice !== typedPrice ? ` · queda en ${formatMoney(comboPrice)} (redondeo a $100)` : ''));
    }

    function deleteCombo(id) {
      combos = combos.filter(c => c.id !== id);
      saveData(KEYS.COMBOS, combos);
      try { pushToCloud(); } catch (e) {}
      renderSavedCombosList();
      renderCart();
    }

    function renderSavedCombosList() {
      const wrap = document.getElementById('savedCombosList');
      if (!wrap) return;
      if (combos.length === 0) {
        wrap.innerHTML = `<div style="color:#71717a; font-size:0.83rem; padding:10px; background:#050505; border-radius:8px;">No hay combos cargados todavía.</div>`;
        return;
      }
      wrap.innerHTML = combos.map(c => `
        <div style="background:#050505; border:1px solid #27272a; border-radius:8px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <div>
            <strong style="font-size:0.86rem; color:#c4b5fd;">${escapeHtml(c.name)} — ${formatMoney(comboPriceNow(c))}${Number(c.pct) > 0 ? ' <span style="color:#a1a1aa; font-weight:400;">(−' + (Math.round(Number(c.pct) * 10) / 10).toString().replace('.', ',') + ' %, sigue a los precios)</span>' : ''}</strong>
            <div style="font-size:0.76rem; color:#a1a1aa;">${c.items.map(i => `${i.qty}x ${escapeHtml(i.name)}`).join(' + ')}</div>
          </div>
          <div style="display:flex; gap:6px; flex-shrink:0;">
            <button class="btn btn-amber" style="padding:4px 8px; font-size:0.75rem;" title="Pedir animación para estados" onclick="openPromoAnim('combo','${escAttr(c.id)}')">📣</button>
            <button class="btn btn-red" style="padding:4px 8px; font-size:0.75rem;" onclick="deleteCombo('${escAttr(c.id)}')">✕</button>
          </div>
        </div>
      `).join('');
    }

    // CASH OUTFLOWS / RETIROS DE CAJA
    function openCashOutModal() {
      document.getElementById('cashOutAmountInput').value = '';
      document.getElementById('cashOutByInput').value = '';
      document.getElementById('cashOutReasonInput').value = '';
      renderShiftCashOutList();
      document.getElementById('cashOutModal').classList.add('open');
      setTimeout(() => document.getElementById('cashOutAmountInput').focus(), 80);
    }

    function saveCashOutflow() {
      const amount = Number(document.getElementById('cashOutAmountInput').value);
      const by = document.getElementById('cashOutByInput').value.trim();
      const reason = document.getElementById('cashOutReasonInput').value.trim();
      if (!amount || amount <= 0 || !by || !reason) {
        showToast('Completá el monto, quién retira y a quién le pagó', true);
        return;
      }
      const now = new Date();
      cashOutflows.unshift({
        id: generateUniqueNumericId(),
        isoDate: now.toISOString(),
        dateStr: now.toLocaleDateString('es-AR'),
        timeStr: now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
        amount,
        by,
        reason
      });
      saveData(KEYS.CASHOUTS, cashOutflows);
      recordAuditEvent('RETIRO_CAJA', `${reason} (por ${by})`, amount);
      notifyOwner(`💸 Retiro de caja: ${formatMoney(amount)}\nRetira: ${by}\nA quién / motivo: ${reason}`);
      pushToCloud();
      renderShiftCashOutList();
      document.getElementById('cashOutAmountInput').value = '';
      document.getElementById('cashOutReasonInput').value = '';
      showToast(`✓ Salida de ${formatMoney(amount)} registrada en el turno`);
    }

    function renderShiftCashOutList() {
      const wrap = document.getElementById('shiftCashOutList');
      if (!wrap) return;
      const list = getShiftCashOutflows();
      if (list.length === 0) {
        wrap.innerHTML = `<div style="color:#71717a; font-size:0.82rem; padding:8px; background:#050505; border-radius:8px;">Sin retiros ni gastos anotados en el turno actual.</div>`;
        return;
      }
      wrap.innerHTML = list.map(o => `
        <div style="background:#050505; border:1px solid #27272a; border-radius:8px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center;">
          <div>
            <strong style="font-size:0.84rem;">${escapeHtml(o.reason)}</strong>
            <div style="font-size:0.74rem; color:#a1a1aa;">${o.timeStr} · Por: ${escapeHtml(o.by)}</div>
          </div>
          <strong style="color:#fca5a5;">- ${formatMoney(o.amount)}</strong>
        </div>
      `).join('');
    }

    // Link para abrir WhatsApp con el mensaje listo. Se usa api.whatsapp.com porque
    // el link corto wa.me rompe algunos emojis (llegaban como "�").
    function waLink(phone, text) {
      const p = String(phone || '').replace(/\D/g, '');
      return 'https://api.whatsapp.com/send?' + (p ? 'phone=' + p + '&' : '') + 'text=' + encodeURIComponent(String(text || ''));
    }

    function formatWhatsappPhoneAr(rawPhone) {
      let digits = String(rawPhone || '').replace(/\D/g, '');
      if (!digits || digits.length < 8) return '';
      if (digits.startsWith('00')) digits = digits.slice(2);
      if (digits.startsWith('0')) digits = digits.slice(1);
      if (!digits.startsWith('54')) {
        if (digits.startsWith('9')) digits = '54' + digits;
        else digits = '549' + digits;
      } else if (digits.startsWith('54') && !digits.startsWith('549') && digits.length === 12) {
        digits = '549' + digits.slice(2);
      }
      return digits;
    }

    function openCustomerWhatsappDirect(dni, customMessage) {
      const cust = customers.find(x => String(x.dni) === String(dni));
      const waDigits = formatWhatsappPhoneAr(cust ? cust.phone : '');
      if (!waDigits) {
        showToast('Este cliente no tiene celular válido cargado', true);
        return;
      }
      const url = waLink(waDigits, customMessage);
      window.open(url, '_blank');
    }

    function sendWinnerWhatsapp(dni, periodLabel) {
      const cust = customers.find(x => String(x.dni) === String(dni));
      const firstName = (cust?.name || 'Cliente').split(' ')[0];
      const msg = `¡Hola ${firstName}! Te escribimos de Paso Minimarket: saliste ganador en el ranking ${periodLabel} de Club Paso. ¡Pasá por el local cuando quieras a retirar tu premio!`;
      openCustomerWhatsappDirect(dni, msg);
    }

    function getSeasonBirthdayGiftHint() {
      const month = new Date().getMonth() + 1; // 1..12 (Southern Hemisphere: Oct-Mar warm, Apr-Sep cool)
      if (month >= 10 || month <= 3) {
        return 'una bebida fresca / jugo de regalo';
      }
      return 'un chocolate de regalo';
    }

    function sendBirthdayWhatsapp(dni) {
      const cust = customers.find(x => String(x.dni) === String(dni));
      const firstName = (cust?.name || 'Cliente').split(' ')[0];
      const giftHint = getSeasonBirthdayGiftHint();
      const msg = `¡Feliz cumple, ${firstName}! Te saludamos desde Paso Minimarket y te esperamos por el local con ${giftHint} por tu día.`;
      openCustomerWhatsappDirect(dni, msg);
    }

    function formatMonthLabelEs(ym) {
      const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
      const parts = String(ym || '').split('-');
      if (parts.length !== 2) return ym;
      const mIdx = Number(parts[1]) - 1;
      const mName = months[mIdx] || parts[1];
      return `${mName} ${parts[0]}`;
    }

    function getCustomerStatsAndTop3(dni) {
      const custObj = customers.find(x => String(x.dni) === String(dni));
      const custSales = sales.filter(s => !s.entryType && String(s.customerDni) === String(dni));

      const monthTotals = {};
      const monthCounts = {};
      const itemMap = {};

      // 1) Read durable accumulated stats stored directly on the customer record (survives sales history trimming)
      if (custObj && custObj.monthStats && typeof custObj.monthStats === 'object') {
        Object.keys(custObj.monthStats).forEach(ym => {
          const ms = custObj.monthStats[ym] || {};
          monthTotals[ym] = Number(ms.total || 0);
          monthCounts[ym] = Number(ms.purchases || 0);
        });
      }
      if (custObj && custObj.productStats && typeof custObj.productStats === 'object') {
        Object.keys(custObj.productStats).forEach(pKey => {
          const ps = custObj.productStats[pKey] || {};
          itemMap[pKey] = {
            name: ps.name || pKey,
            qty: Number(ps.qty || 0),
            times: Number(ps.times || 0)
          };
        });
      }

      // 2) Also include any historical sales that weren't yet folded into monthStats/productStats
      const hasSavedMonthStats = Boolean(custObj && custObj.monthStats && Object.keys(custObj.monthStats).length > 0);
      if (!hasSavedMonthStats) {
        custSales.forEach(s => {
          if (s.isoDate) {
            const ym = localYM(s.isoDate);
            if (ym) {
              monthTotals[ym] = (monthTotals[ym] || 0) + Number(s.total || 0);
              monthCounts[ym] = (monthCounts[ym] || 0) + 1;
            }
          }
          (s.items || []).forEach(it => {
            const key = it.code || it.name;
            if (!itemMap[key]) {
              itemMap[key] = { name: it.name, qty: 0, times: 0 };
            }
            itemMap[key].qty += Number(it.qty || 0);
            itemMap[key].times += 1;
          });
        });
      }

      const totalSpent = Object.values(monthTotals).reduce((acc, v) => acc + Number(v || 0), 0);
      const monthlyBreakdown = Object.keys(monthTotals)
        .sort((a, b) => b.localeCompare(a))
        .map(ym => ({
          ym,
          label: formatMonthLabelEs(ym),
          total: monthTotals[ym],
          purchases: monthCounts[ym] || 0
        }));

      const activeMonths = monthlyBreakdown.length;
      const avgMonthlySpend = activeMonths > 0 ? Math.round(totalSpent / activeMonths) : 0;
      const nowYm = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
      const currentMonthSpend = monthTotals[nowYm] || 0;

      const top3 = Object.values(itemMap)
        .filter(x => Number(x.qty || 0) > 0)
        .sort((a, b) => b.qty - a.qty || b.times - a.times)
        .slice(0, 5);

      return {
        totalSpent,
        avgMonthlySpend,
        currentMonthSpend,
        activeMonths,
        monthlyBreakdown,
        top3
      };
    }

    function isBirthdayNear(ddmm, windowDays = 3) {
      const norm = normalizeBirthdayDDMM(ddmm);
      if (!norm) return { near: false, isToday: false, label: '' };
      const [dd, mm] = norm.split('/').map(Number);
      const now = new Date();
      const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      for (const yr of [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]) {
        const cand = new Date(yr, mm - 1, dd);
        const diffDays = Math.round((cand.getTime() - todayZero.getTime()) / 86400000);
        if (Math.abs(diffDays) <= windowDays) {
          const lbl = diffDays === 0 ? '¡Hoy!' : (diffDays > 0 ? `en ${diffDays}d` : `hace ${Math.abs(diffDays)}d`);
          return { near: true, isToday: diffDays === 0, label: lbl };
        }
      }
      return { near: false, isToday: false, label: '' };
    }

    function openCustomerProfileModal(dni) {
      const cust = customers.find(x => String(x.dni) === String(dni));
      if (!cust) return;
      const stats = getCustomerStatsAndTop3(cust.dni);
      const waDigits = formatWhatsappPhoneAr(cust.phone);
      const minBdaySpend = Number(config.birthdayMinMonthlySpend || 30000);
      const bdayCheck = isBirthdayNear(cust.birthday, 3);
      const qualifiesBirthday = bdayCheck.near && (stats.avgMonthlySpend >= minBdaySpend || stats.currentMonthSpend >= minBdaySpend);

      const top3Html = stats.top3.length === 0
        ? `<div style="color:#71717a; font-size:0.84rem;">Todavía no tiene compras registradas con su DNI.</div>`
        : stats.top3.map((item, idx) => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:7px 10px; background:#0a0a0c; border:1px solid #27272a; border-radius:8px; margin-bottom:6px;">
            <span><strong style="color:#fbbf24;">#${idx + 1}</strong> ${escapeHtml(item.name)}</span>
            <span class="badge badge-cash">${item.qty} un. (${item.times} ${item.times === 1 ? 'vez' : 'veces'})</span>
          </div>
        `).join('');

      let bdayActionHtml = '';
      let giftDoneHtml = '';
      if (Number(cust.bdayGiftYear || 0) === new Date().getFullYear() && cust.bdayGiftProduct) {
        giftDoneHtml = `<div style="margin-top:10px; padding:8px 10px; border-radius:10px; background:rgba(57,255,20,0.12); border:1px solid rgba(57,255,20,0.5); font-size:0.82rem;">🎁 Regalo de cumpleaños ${new Date().getFullYear()}: <strong>${escapeHtml(cust.bdayGiftProduct)}</strong></div>`;
      }
      if (cust.birthday) {
        if (qualifiesBirthday && waDigits) {
          bdayActionHtml = `
            <div style="margin-top:12px; padding:12px; border-radius:10px; background:rgba(56,189,248,0.12); border:1px solid rgba(56,189,248,0.45); display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
              <div>
                <strong style="color:#38bdf8; font-size:0.9rem;">🎂 Cumpleaños (${cust.birthday} · ${bdayCheck.label})</strong>
                <div style="font-size:0.78rem; color:#e4e4e7;">Cliente habitual · Obsequio sugerido: ${getSeasonBirthdayGiftHint()}</div>
              </div>
              <button class="btn btn-green" style="padding:8px 12px; font-size:0.84rem;" onclick="sendBirthdayWhatsapp('${escAttr(cust.dni)}')">
                💬 Saludar por Cumple
              </button>
            </div>
          `;
        } else if (bdayCheck.near && !waDigits) {
          bdayActionHtml = `
            <div style="margin-top:12px; padding:10px 12px; border-radius:10px; background:#161618; border:1px solid #27272a; font-size:0.8rem; color:#a1a1aa;">
              🎂 Cumpleaños cercano (${cust.birthday} · ${bdayCheck.label}), sin celular cargado para WhatsApp.
            </div>
          `;
        }
      }

      document.getElementById('customerProfileBody').innerHTML = `
        <div style="background:#050505; border:1px solid #27272a; border-radius:12px; padding:14px; margin-bottom:12px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
            <div>
              <h4 style="font-size:1.12rem; color:#ffffff;">${escapeHtml(cust.name)}</h4>
              <div style="font-size:0.82rem; color:#a1a1aa; margin-top:3px;">
                DNI: <strong style="color:#e4e4e7;">${escapeHtml(cust.dni)}</strong> ·
                Cel: <strong style="color:#e4e4e7;">${cust.phone || 'Sin teléfono'}</strong>
                ${cust.birthday ? ` · Cumple: <strong style="color:#38bdf8;">${cust.birthday}</strong>` : ''}
              </div>
            </div>
            <span class="badge badge-pts" style="font-size:0.92rem; padding:5px 10px;">${cust.points} pts</span>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; margin-top:12px; padding-top:12px; border-top:1px solid #27272a;">
            <div>
              <span style="font-size:0.72rem; color:#a1a1aa; display:block;">Promedio Mensual</span>
              <strong style="font-size:1.05rem; color:#34d399;">${formatMoney(stats.avgMonthlySpend)}</strong>
            </div>
            <div>
              <span style="font-size:0.72rem; color:#a1a1aa; display:block;">Consumo Este Mes</span>
              <strong style="font-size:1.05rem; color:#ffffff;">${formatMoney(stats.currentMonthSpend)}</strong>
            </div>
            <div>
              <span style="font-size:0.72rem; color:#a1a1aa; display:block;">Compras Totales</span>
              <strong style="font-size:1.05rem; color:#fbbf24;">${cust.visits || 0}</strong>
            </div>
          </div>
        </div>

        <div style="background:#050505; border:1px solid #27272a; border-radius:12px; padding:14px; margin-bottom:12px;">
          <strong style="font-size:0.88rem; color:#fbbf24; display:block; margin-bottom:8px;">🛒 Top 5 · Lo que más lleva este cliente</strong>
          ${top3Html}
        </div>

        <div style="background:#050505; border:1px solid #27272a; border-radius:12px; padding:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <strong style="font-size:0.88rem; color:#34d399;">📅 Historial de Consumo Mes a Mes</strong>
            <span style="font-size:0.74rem; color:#a1a1aa;">${stats.activeMonths} ${stats.activeMonths === 1 ? 'mes activo' : 'meses activos'}</span>
          </div>
          ${stats.monthlyBreakdown.length === 0
            ? `<div style="color:#71717a; font-size:0.83rem;">Sin consumo mensual registrado todavía.</div>`
            : `<div style="max-height:150px; overflow-y:auto; display:flex; flex-direction:column; gap:5px;">
                ${stats.monthlyBreakdown.map(m => `
                  <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px; background:#0a0a0c; border:1px solid #1f1f23; border-radius:8px; font-size:0.83rem;">
                    <span><strong style="color:#e4e4e7;">${m.label}</strong> <span style="color:#71717a; font-size:0.75rem;">(${m.purchases} ${m.purchases === 1 ? 'compra' : 'compras'})</span></span>
                    <strong style="color:#34d399;">${formatMoney(m.total)}</strong>
                  </div>
                `).join('')}
              </div>`
          }
        </div>
        ${bdayActionHtml}${giftDoneHtml}
      `;

      document.getElementById('customerProfileModal').classList.add('open');
    }

    function renderWeeklyPointsRanking() {
      const box = document.getElementById('weeklyTopCustomersBox');
      if (!box) return;
      const cutoff = Date.now() - 7 * 86400000;
      const map = {};

      sales.forEach(s => {
        if (s.entryType || s.voidedBy || s.voidOf) return;
        if (!s.customerDni || !s.isoDate) return;
        if (new Date(s.isoDate).getTime() < cutoff) return;
        const pts = Number(s.pointsEarned || 0);
        const spent = Number(s.total || 0);
        if (!map[s.customerDni]) {
          map[s.customerDni] = {
            dni: s.customerDni,
            name: s.customerName || 'Cliente',
            weekPoints: 0,
            spent: 0,
            purchases: 0
          };
        }
        map[s.customerDni].weekPoints += pts;
        map[s.customerDni].spent += spent;
        map[s.customerDni].purchases += 1;
      });

      const ranked = Object.values(map).filter(x => x.spent > 0).sort((a, b) => (b.spent - a.spent) || (b.purchases - a.purchases));
      if (ranked.length === 0) {
        box.innerHTML = `<span style="color:#71717a;">Todavía no hay compras con puntos en los últimos 7 días.</span>`;
        return;
      }

      box.innerHTML = ranked.slice(0, 3).map((c, idx) => {
        const medal = idx === 0 ? '🥇' : (idx === 1 ? '🥈' : '🥉');
        const custObj = customers.find(x => x.dni === c.dni);
        const hasWa = Boolean(formatWhatsappPhoneAr(custObj?.phone));
        const waBtn = hasWa
          ? `<button class="btn btn-green" style="padding:3px 8px; font-size:0.74rem;" onclick="sendWinnerWhatsapp('${escAttr(c.dni)}', 'semanal')" title="Avisar ganador por WhatsApp">💬</button>`
          : `<span style="font-size:0.72rem; color:#71717a;" title="Sin WhatsApp cargado">Sin WA</span>`;
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; padding:5px 0; border-bottom:1px solid rgba(255,255,255,0.06);">
            <span style="cursor:pointer;" onclick="openCustomerProfileModal('${escAttr(c.dni)}')" title="Ver ficha y consumo habitual">${medal} <strong>${escapeHtml(c.name)}</strong> <span style="color:#a1a1aa; font-size:0.76rem;">(${c.purchases} comp.)</span></span>
            <div style="display:flex; align-items:center; gap:6px;">
              <span class="badge badge-cash">${formatMoney(c.spent)}</span>
              ${waBtn}
            </div>
          </div>
        `;
      }).join('');
    }

    function getCurrentAndPrevYearMonth() {
      // v27: períodos del club (diciembre 2026 + enero 2027 son uno solo).
      if (typeof clubCurYm === 'function') { const currentYm = clubCurYm(); return { currentYm, prevYm: clubPrevYm(currentYm) }; }
      const now = new Date();
      const curY = now.getFullYear();
      const curM = now.getMonth(); // 0..11
      const currentYm = `${curY}-${String(curM + 1).padStart(2, '0')}`;
      const prevDate = new Date(curY, curM - 1, 1);
      const prevYm = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
      return { currentYm, prevYm };
    }

    // Puntos SUMADOS en el mes por cada socio (no es el saldo). Se arma con las ventas del mes (sin anuladas
    // ni regalos) y se completa con lo guardado en la ficha, por si este equipo no tiene todas las ventas.
    // Empate: gana el que hizo más compras; si sigue igual, el que llegó primero a esos puntos.
    function computeRankingForYearMonth(ymArg) {
      const rate = Number(config.pesosPerPoint || 100);
      // v27: el período del club puede tener dos meses (diciembre 2026 + enero 2027).
      const months = (typeof clubMonthsOf === 'function') ? clubMonthsOf(ymArg) : [ymArg];
      const map = {};
      const get = (dni, name) => map[dni] || (map[dni] = { dni, name: name || 'Cliente', sp: 0, sn: 0, reachedAt: 0 });
      sales.forEach(s => {
        if (!s || s.entryType || !s.customerDni || !s.isoDate || s.voidedBy || s.voidOf) return;
        if (months.indexOf(localYM(s.isoDate)) < 0) return;
        const e = get(String(s.customerDni), s.customerName);
        const p = Number(s.pointsEarned || 0);
        e.sp += p; e.sn += 1; e.st = Number(e.st || 0) + Number(s.total || 0);
        if (Number(s.total || 0) > 0) { const t = new Date(s.isoDate).getTime(); if (t > e.reachedAt) e.reachedAt = t; }
      });
      customers.forEach(c => {
        if (!c || !c.dni) return;
        let ms = null;
        if (c.monthStats) months.forEach(m => {
          const x = c.monthStats[m];
          if (!x) return;
          ms = ms || { points: 0, purchases: 0, total: 0 };
          ms.points += Number(x.points || 0); ms.purchases += Number(x.purchases || 0); ms.total += Number(x.total || 0);
        });
        const e = map[String(c.dni)];
        if (!ms && !e) return;
        const x = e || get(String(c.dni), c.name);
        x.name = c.name || x.name;
        x.ms = ms || null;
      });
      return Object.values(map).map(e => {
        const ms = e.ms || {};
        const msPts = Number(ms.points || 0), msN = Number(ms.purchases || 0), msTotal = Number(ms.total || 0);
        // v23 (pedido del dueño): gana el que más PLATA gastó en el mes, aunque canjee.
        // Los puntos del mes se muestran como plata gastada ÷ pesos por punto (así coinciden con el criterio).
        const spent = Math.max(Number(e.st || 0), msTotal);
        const pts = rate > 0 ? Math.floor(spent / rate) : Math.max(e.sp, msPts);
        return { dni: e.dni, name: e.name, spent, monthPoints: pts, purchases: Math.max(e.sn, msN), reachedAt: e.reachedAt || Infinity };
      }).filter(x => x.spent > 0)
        .sort((a, b) => (b.spent - a.spent) || (b.purchases - a.purchases) || (a.reachedAt - b.reachedAt));
    }

    function selectRankingMonthMode(mode) {
      const picker = document.getElementById('custMonthPicker');
      const { currentYm, prevYm } = getCurrentAndPrevYearMonth();
      if (picker) {
        picker.value = mode === 'prev' ? prevYm : currentYm;
      }
      const btnCur = document.getElementById('btnRankCurrentMonth');
      const btnPrev = document.getElementById('btnRankPrevMonth');
      if (btnCur && btnPrev) {
        if (mode === 'prev') {
          btnPrev.classList.add('btn-white');
          btnCur.classList.remove('btn-white');
        } else {
          btnCur.classList.add('btn-white');
          btnPrev.classList.remove('btn-white');
        }
      }
      renderMonthlyPointsRanking();
    }

    function openPrevMonthWinnersModal() {
      const { prevYm } = getCurrentAndPrevYearMonth();
      const titleEl = document.getElementById('prevMonthModalTitle');
      const bodyEl = document.getElementById('prevMonthWinnersBody');
      if (titleEl) {
        titleEl.textContent = `🏆 Ganadores Mes Anterior (${clubMonthLabel(prevYm)})`;
      }
      const ranked = computeRankingForYearMonth(prevYm);
      if (!bodyEl) return;

      if (ranked.length === 0) {
        bodyEl.innerHTML = `<div style="padding:16px; background:#050505; border:1px solid #27272a; border-radius:10px; color:#a1a1aa; text-align:center;">No hubo compras con puntos registradas en ${clubMonthLabel(prevYm)}.</div>`;
      } else {
        bodyEl.innerHTML = ranked.slice(0, 5).map((c, idx) => {
          const medal = idx === 0 ? '🥇 1.er Lugar' : (idx === 1 ? '🥈 2.do Lugar' : (idx === 2 ? '🥉 3.er Lugar' : `#${idx + 1}`));
          const custObj = customers.find(x => x.dni === c.dni);
          const hasWa = Boolean(formatWhatsappPhoneAr(custObj?.phone));
          const waBtn = hasWa
            ? `<button class="btn btn-green" style="padding:6px 10px; font-size:0.78rem;" onclick="sendWinnerWhatsapp('${escAttr(c.dni)}', 'del mes cerrado (${clubMonthLabel(prevYm)})')">💬 Avisar Premio</button>`
            : `<span style="font-size:0.75rem; color:#71717a;">Sin WA</span>`;
          return `
            <div style="background:#050505; border:1px solid #27272a; border-radius:10px; padding:10px 12px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
              <div>
                <div style="font-size:0.76rem; font-weight:800; color:#fbbf24;">${medal}</div>
                <strong style="font-size:0.95rem; color:#ffffff;">${escapeHtmlLite(c.name)}</strong>
                <div style="font-size:0.78rem; color:#a1a1aa;">DNI ${escapeHtmlLite(c.dni)} · ${c.purchases} ${c.purchases === 1 ? 'compra' : 'compras'}</div>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <span class="badge badge-cash" style="font-size:0.84rem;">${formatMoney(c.spent)}</span>
                ${waBtn}
              </div>
            </div>
          `;
        }).join('');
      }
      document.getElementById('prevMonthWinnersModal').classList.add('open');
    }

    // MONTHLY CUSTOMER POINTS RANKING ("Cliente con más puntos del mes")
    function renderMonthlyPointsRanking() {
      const picker = document.getElementById('custMonthPicker');
      const box = document.getElementById('monthlyTopCustomersBox');
      if (!picker || !box) return;
      const { currentYm, prevYm } = getCurrentAndPrevYearMonth();
      if (!picker.value) {
        picker.value = currentYm;
      }
      // Restrict selectable months strictly to current month or previous month
      const selectedYm = picker.value === prevYm ? prevYm : currentYm;
      picker.value = selectedYm;

      const ranked = computeRankingForYearMonth(selectedYm);
      const periodLabel = selectedYm === prevYm ? `mes anterior (${clubMonthLabel(prevYm)})` : clubMonthLabel(currentYm);
      const note = `<div style="font-size:0.74rem; color:#a1a1aa; margin-bottom:6px;">Cuenta lo que cada socio <b>gastó en ${escapeHtml(clubMonthLabel(selectedYm))}</b> (los canjes no restan). Empate: más compras; si sigue igual, el que llegó primero. Los montos se ven solo acá: al ganador se le avisan los puntos.</div>`;

      const listHtml = ranked.length === 0
        ? `<span style="color:#71717a;">Todavía no hay compras con puntos registradas en ${periodLabel}.</span>`
        : ranked.slice(0, 3).map((c, idx) => {
          const medal = idx === 0 ? '🥇' : (idx === 1 ? '🥈' : '🥉');
          const custObj = customers.find(x => x.dni === c.dni);
          const totalSaldo = custObj ? custObj.points : c.monthPoints;
          return `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; padding:5px 0; border-bottom:1px solid rgba(255,255,255,0.06);">
            <span style="cursor:pointer;" onclick="openCustomerProfileModal('${escAttr(c.dni)}')" title="Ver ficha y consumo habitual">${medal} <strong>${escapeHtml(c.name)}</strong> <span style="color:#a1a1aa; font-size:0.76rem;">(${c.purchases} comp.)</span></span>
            <span class="badge badge-cash">${formatMoney(c.spent)}</span>
          </div>`;
        }).join('');

      // Ganador del ranking del mes cerrado (se anota solo el día 1).
      const fw = clubWinnersList().find(w => w.kind === 'fidelidad' && w.ym === prevYm);
      let winnerHtml = '';
      if (fw) {
        const c = customers.find(x => String(x.dni) === String(fw.dni));
        const hasWa = Boolean(formatWhatsappPhoneAr(c && c.phone));
        const prize = winnerPrize(fw);
        winnerHtml = `<div style="margin-top:10px; padding:8px 10px; border-radius:10px; background:rgba(251,191,36,0.08); border:1px solid rgba(251,191,36,0.35); display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          <div style="flex:1; min-width:160px; font-size:0.82rem;">🏆 Ganador del ranking de ${escapeHtml(clubMonthLabel(prevYm))}: <strong>${escapeHtml(fw.name)}</strong>${prize ? ' · gana <b>' + escapeHtml(prize) + '</b>' : ' · <span style="color:#fca5a5;">sin premio cargado</span>'}</div>
          ${fw.delivered ? '<span style="color:#34d399; font-size:0.8rem;">✓ Entregado</span>' : `${hasWa ? `<button class="btn btn-green" type="button" style="padding:4px 9px; font-size:0.76rem;" onclick="notifyPrizeWinner('${escAttr(fw.id)}')">💬 ${fw.notifiedAt ? 'De nuevo' : 'Avisar'}</button>` : '<span style="font-size:0.72rem; color:#71717a;">Sin WA</span>'}
          <button class="btn btn-amber" type="button" style="padding:4px 9px; font-size:0.76rem;" onclick="toggleWinnerDelivered('${escAttr(fw.id)}', true); renderMonthlyPointsRanking();">🎁 Entregado</button>`}
        </div>`;
      }
      box.innerHTML = note + listHtml + winnerHtml;
      try { fillPrizePlanInputs(); } catch (e) {}
    }

    function renderUpcomingBirthdaysBox() {
      const listEl = document.getElementById('upcomingBirthdaysList');
      if (!listEl) return;
      const minBdaySpend = Number(config.birthdayMinMonthlySpend || 30000);
      const matches = [];

      customers.forEach(c => {
        if (!c.birthday) return;
        const bday = isBirthdayNear(c.birthday, 3);
        if (!bday.near) return;
        const stats = getCustomerStatsAndTop3(c.dni);
        if (stats.avgMonthlySpend < minBdaySpend && stats.currentMonthSpend < minBdaySpend) return;
        matches.push({ cust: c, bday, stats });
      });

      if (matches.length === 0) {
        listEl.innerHTML = `<span style="color:#71717a;">No hay cumpleaños cercanos de clientes habituales (mín. ${formatMoney(minBdaySpend)}/mes).</span>`;
        return;
      }

      listEl.innerHTML = matches.map(({ cust, bday, stats }) => {
        const hasWa = Boolean(formatWhatsappPhoneAr(cust.phone));
        const btnHtml = hasWa
          ? `<button class="btn btn-green" style="padding:3px 9px; font-size:0.75rem;" onclick="sendBirthdayWhatsapp('${escAttr(cust.dni)}')">💬 Saludar</button>`
          : `<span style="font-size:0.73rem; color:#71717a;">Sin WA</span>`;
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:4px 0; border-bottom:1px solid rgba(255,255,255,0.06);">
            <span style="cursor:pointer;" onclick="openCustomerProfileModal('${escAttr(cust.dni)}')">
              🎂 <strong>${escapeHtml(cust.name)}</strong> (${cust.birthday} · <strong style="color:#38bdf8;">${bday.label}</strong>) · Prom: ${formatMoney(stats.avgMonthlySpend)}/mes
            </span>
            ${btnHtml}
          </div>
        `;
      }).join('');
    }

    /* =========================================================
       v24 · LA COMPRA CON UN SOLO CÁLCULO (el de la caja)
       - cartView(): la caja arma los renglones (packs agrupados, descuentos por horario
         con antes/ahora/ahorro, canjes), el total y el ahorro. La pantalla del cliente
         NO hace cuentas: muestra lo que le manda la caja.
       - "Sumá y armá el pack" (con interruptor en Admin → Combos / Packs).
       - Vuelto en grande, QR del Club para los que no son socios, pantallita de promos,
         "PODÉS CANJEAR" con 3 + "y N más", y la lista completa cuando la cajera abre Canjear.
       ========================================================= */

    /* ---------- La compra, calculada una sola vez ---------- */
    function cartView(list) {
      list = list || cart || [];
      const rem = {};
      list.forEach(it => { rem[it.code] = (rem[it.code] || 0) + Number(it.qty || 0); });
      const nameOf = code => { const c = list.find(x => x.code === code); const p = products.find(x => x.code === code); return (c && c.name) || (p && p.name) || code; };
      // Packs: el mismo recorrido que evaluateAppliedCombos (así el total da igual, siempre).
      const packs = [];
      (combos || []).forEach(cb => {
        if (!cb.items || cb.items.length === 0) return;
        let maxTimes = Infinity, normal = 0;
        cb.items.forEach(req => {
          const avail = rem[req.code] || 0;
          const times = Math.floor(avail / Number(req.qty || 1));
          if (times < maxTimes) maxTimes = times;
          const ci = list.find(x => x.code === req.code);
          const po = products.find(x => x.code === req.code);
          normal += (ci ? Number(ci.price) : getEffectiveProductPrice(po)) * Number(req.qty || 1);
        });
        if (maxTimes > 0 && maxTimes < Infinity && normal > Number(cb.comboPrice)) {
          cb.items.forEach(req => { rem[req.code] -= maxTimes * Number(req.qty || 1); });
          packs.push({
            type: 'pack', id: String(cb.id || cb.name), name: cb.name || 'Pack', count: maxTimes,
            items: cb.items.map(req => ({ code: req.code, name: nameOf(req.code), qty: Number(req.qty || 1) * maxTimes, per: Number(req.qty || 1) })),
            codes: cb.items.map(req => req.code),
            unitPrice: Number(cb.comboPrice), before: normal * maxTimes, amount: Number(cb.comboPrice) * maxTimes,
            saving: (normal - Number(cb.comboPrice)) * maxTimes
          });
        }
      });
      // Renglones en el orden en que se escanearon (el pack aparece donde entró su primer producto)
      const rows = [], left = Object.assign({}, rem), emitted = new Set();
      list.forEach(it => {
        packs.forEach(pk => { if (!emitted.has(pk) && pk.codes.includes(it.code)) { emitted.add(pk); rows.push(pk); } });
        const q = Math.min(Number(it.qty || 0), Math.max(0, left[it.code] || 0));
        left[it.code] = (left[it.code] || 0) - q;
        if (q <= 0) return;
        const unit = Number(it.price || 0);
        const row = { type: 'item', code: it.code, name: it.name, qty: q, unit, amount: unit * q, before: 0, saving: 0, timed: null, redeemPts: Number(it.redeemPts || 0) };
        const p = products.find(x => x.code === it.code);
        if (!row.redeemPts && p && p.timedDiscount && Number(p.timedDiscount.expiresAt || 0) > Date.now() && Number(p.price) > unit) {
          row.timed = { pct: Number(p.timedDiscount.percent || 0), mins: Math.max(1, Math.round((Number(p.timedDiscount.expiresAt) - Date.now()) / 60000)) };
          row.before = Number(p.price) * q;
          row.saving = row.before - row.amount;
        }
        rows.push(row);
      });
      packs.forEach(pk => { if (!emitted.has(pk)) rows.push(pk); });
      const total = rows.reduce((a, r) => a + r.amount, 0);
      const saving = rows.reduce((a, r) => a + (r.saving || 0), 0);
      const units = list.reduce((a, it) => a + Number(it.qty || 0), 0);
      const redeemPts = list.reduce((a, it) => a + Number(it.redeemPts || 0) * Number(it.qty || 1), 0);
      const packHint = packHintFor(rem); if (packHint) packHint.again = packs.some(pk => pk.name === packHint.pack);
      return { rows, total: Math.max(0, total), saving, units, redeemPts, packHint };
    }

    // "Sumá y armá el pack": si al carrito le falta 1 unidad de 1 producto para completar un pack.
    function packHintFor(left) {
      if (config.packHint === false) return null;
      for (const cb of (combos || [])) {
        if (!cb.items || !cb.items.length || cb.items.length > 6) continue;
        let have = 0, missingUnits = 0, missing = null, normal = 0;
        cb.items.forEach(req => {
          const need = Number(req.qty || 1), got = Math.max(0, left[req.code] || 0);
          have += Math.min(need, got);
          if (got < need) { missingUnits += need - got; missing = req.code; }
          const p = products.find(x => x.code === req.code);
          normal += getEffectiveProductPrice(p) * need;
        });
        if (have > 0 && missingUnits === 1 && missing && normal > Number(cb.comboPrice)) {
          const p = products.find(x => x.code === missing);
          if (!p || (Number(p.stock) <= 0 && p.stock !== undefined && p.stock !== null && p.stock !== '')) continue;
          return { pack: cb.name || 'Pack', missing: p.name, price: Number(cb.comboPrice), saving: normal - Number(cb.comboPrice) };
        }
      }
      return null;
    }

    /* ---------- Caja: los renglones con packs, descuentos y canjes ---------- */
    function packQty(packId, delta) {
      const cb = (combos || []).find(c => String(c.id || c.name) === String(packId));
      if (!cb) return;
      cb.items.forEach(req => {
        const n = Number(req.qty || 1);
        for (let i = 0; i < n; i++) changeQty(req.code, delta > 0 ? 1 : -1);
      });
    }
    function packRemove(packId) {
      const v = cartView();
      const pk = v.rows.find(r => r.type === 'pack' && r.id === String(packId));
      if (!pk) return;
      for (let k = 0; k < pk.count; k++) packQty(packId, -1);
    }
    function packLabel(name) { const n = String(name || 'Pack'); return /^\s*(pack|combo)\b/i.test(n) ? n : 'PACK ' + n; }
    function moneyStrike(n) { return `<s class="v24-before">${formatMoney(n)}</s>`; }

    renderCart = function () {
      const tbody = document.getElementById('cartBody');
      const emptyEl = document.getElementById('cartEmpty');
      const clearBtn = document.getElementById('btnClearCart');
      if (!tbody) return;
      tbody.innerHTML = '';
      if (emptyEl) emptyEl.style.display = cart.length === 0 ? 'block' : 'none';
      if (clearBtn) clearBtn.style.display = cart.length === 0 ? 'none' : 'inline-flex';
      try { updateHoldButtons(); } catch (e) {}
      const v = cartView();
      const cust = getSelectedCustomer();
      const avail = (cust && typeof canjeAvail === 'function') ? canjeAvail(cust) : 0;
      v.rows.forEach(r => {
        const tr = document.createElement('tr');
        tr.dataset.code = r.type === 'pack' ? 'PACK:' + r.id : r.code;
        if (r.type === 'pack') {
          tr.className = 'cart-pack';
          tr.innerHTML = `
            <td style="color:#c4b5fd; font-size:1.2rem;">🎁</td>
            <td><div style="font-weight:800; color:#e9d5ff;">🎁 ${escapeHtml(packLabel(r.name))}${r.count > 1 ? ` <span class="v24-x">×${r.count}</span>` : ''}</div>
              <div class="v24-pack-items">${r.items.map(i => `${i.qty}x ${escapeHtml(i.name)}`).join(' · ')}</div>
              <div class="v24-save">antes ${moneyStrike(r.before)} · ahorra ${formatMoney(r.saving)}</div></td>
            <td>${formatMoney(r.unitPrice)}</td>
            <td><div class="qty-control">
              <button class="qty-btn" onclick="packQty('${escAttr(r.id)}', -1)">-</button>
              <span class="qty-val">${r.count}</span>
              <button class="qty-btn" onclick="packQty('${escAttr(r.id)}', 1)">+</button></div></td>
            <td style="font-weight:700;">${formatMoney(r.amount)}</td>
            <td style="text-align:center;"><button class="remove-btn" onclick="packRemove('${escAttr(r.id)}')" title="Quitar el pack">✕</button></td>`;
        } else {
          let extra = '';
          if (r.redeemPts) {
            tr.classList.add('cart-canje');
            extra = ` <span class="badge badge-pts" style="font-size:0.7rem;">🎁 CANJE −${r.redeemPts * r.qty} pts</span>`;
          } else if (cust && typeof rewards !== 'undefined') {
            const rw = (rewards || []).find(x => x.productCode && String(x.productCode) === String(r.code));
            if (rw && Number(rw.pointsCost) <= avail) extra = ` <button type="button" class="btn btn-amber cart-canje-btn" onclick="addCanjeToCart('${escAttr(rw.id)}','${escAttr(r.code)}')">🎁 Canjear (${Number(rw.pointsCost)} pts)</button>`;
          }
          const timedTag = r.timed ? ` <span class="badge badge-qr" style="font-size:0.68rem; margin-left:4px;">⏰ -${r.timed.pct}% · ${r.timed.mins} min</span>` : '';
          const timedSave = r.timed ? `<div class="v24-save">antes ${moneyStrike(r.before / r.qty)} · ahorra ${formatMoney(r.saving)}</div>` : '';
          tr.innerHTML = `
            <td style="color:#a1a1aa; font-family:monospace;">${escapeHtml(String(r.code).startsWith('CANJE:') ? '🎁' : r.code)}</td>
            <td><span style="font-weight:600;">${escapeHtml(r.name)}</span>${timedTag}${extra}${timedSave}</td>
            <td>${r.timed ? `${formatMoney(r.unit)}` : formatMoney(r.unit)}</td>
            <td><div class="qty-control">
              <button class="qty-btn" onclick="changeQty('${escAttr(r.code)}', -1)">-</button>
              <span class="qty-val">${r.qty}</span>
              <button class="qty-btn" onclick="changeQty('${escAttr(r.code)}', 1)">+</button></div></td>
            <td style="font-weight:700;">${formatMoney(r.amount)}</td>
            <td style="text-align:center;"><button class="remove-btn" onclick="removeItem('${escAttr(r.code)}')" title="Quitar producto">✕</button></td>`;
        }
        tbody.appendChild(tr);
      });
      if (v.packHint && cart.length) {
        const tr = document.createElement('tr');
        tr.className = 'cart-pack-hint';
        tr.innerHTML = `<td></td><td colspan="5">💡 Le falta ${escapeHtml(v.packHint.missing)} para el pack <b>${escapeHtml(v.packHint.pack)}</b> (${formatMoney(v.packHint.price)}). Si va a buscarlo, usá ⏸ Venta en espera.</td>`;
        tbody.appendChild(tr);
      }
      const totEl = document.getElementById('cartTotalDisplay');
      if (totEl) totEl.textContent = formatMoney(v.total);
      const cnt = document.getElementById('cartCountDisplay');
      if (cnt) cnt.textContent = v.units + (v.units === 1 ? ' artículo' : ' artículos') + (v.saving > 0 ? ` · 🎁 Ahorro en esta compra: ${formatMoney(v.saving)}` : '');
    };

    /* ---------- Lo que viaja a la pantalla del cliente ---------- */
    let v24LastCash = null, v24LastRedeem = 0;
    function v24CashNow() {
      const modal = document.getElementById('cashModal');
      if (!modal || !modal.classList.contains('open')) return null;
      const raw = document.getElementById('cashReceivedInput')?.value;
      if (raw === '' || raw == null) return null;
      const paid = Number(raw || 0), total = getCartTotal();
      if (!(paid > total)) return null;
      return { paid, change: paid - total };
    }
    const _baseCalcChange24 = calcChange;
    calcChange = function () {
      const r = _baseCalcChange24.apply(this, arguments);
      try { broadcastState('CART_UPDATE'); } catch (e) {}
      return r;
    };
    const _baseFinalize24 = finalizeSale;
    finalizeSale = function (method) {
      try { v24LastCash = method === 'Efectivo' ? v24CashNow() : null; } catch (e) { v24LastCash = null; }
      try { v24LastRedeem = cart.reduce((a, it) => a + Number(it.redeemPts || 0) * Number(it.qty || 1), 0); } catch (e) { v24LastRedeem = 0; }
      return _baseFinalize24.apply(this, arguments);
    };
    const _baseBroadcast24 = broadcastState;
    broadcastState = function (eventType = 'UPDATE', extra = {}) {
      const x = Object.assign({}, extra || {});
      try {
        if (eventType === 'SALE_COMPLETED') {
          if (v24LastCash) x.cash = v24LastCash;
          if (v24LastRedeem > 0) x.canjePts = v24LastRedeem;
          v24LastCash = null; v24LastRedeem = 0;
        } else {
          const v = cartView();
          const cust = getSelectedCustomer();
          if (cust) { v.pointsNow = Number(cust.points || 0); v.pointsLeft = Math.max(0, v.pointsNow - v.redeemPts); }
          if (cust && typeof cjWelcomeDni !== 'undefined' && cjWelcomeDni && String(cust.dni) === cjWelcomeDni) v.welcome = true;
          v.canjeOpen = !!document.getElementById('canjeModal');
          v.cash = v24CashNow();
          x.view = v;
        }
      } catch (e) { console.error('v24 view', e); }
      return _baseBroadcast24.call(this, eventType, x);
    };
    // La lista completa de canjes en la pantalla del cliente mientras la cajera tiene abierta la ventana.
    const _baseOpenRedeem24 = openRedeemModal;
    openRedeemModal = function () { const r = _baseOpenRedeem24.apply(this, arguments); try { broadcastState('CART_UPDATE'); } catch (e) {} return r; };
    const _baseClosePasoModal24 = closePasoModal;
    closePasoModal = function (id) {
      const was = id === 'canjeModal' && !!document.getElementById('canjeModal');
      const r = _baseClosePasoModal24.apply(this, arguments);
      if (was) { try { broadcastState('CART_UPDATE'); } catch (e) {} }
      return r;
    };
    // Al cerrar la ventana de efectivo sin cobrar, el vuelto se borra de la pantalla del cliente.
    const _baseCloseModal24 = closeModal;
    closeModal = function (id) {
      const r = _baseCloseModal24.apply(this, arguments);
      if (id === 'cashModal') { try { broadcastState('CART_UPDATE'); } catch (e) {} }
      return r;
    };

    /* ---------- Admin → Combos / Packs: interruptor "Sumá y armá el pack" ---------- */
    function packHintSwitchHtml() {
      return `<label class="anim-switch" id="packHintSwitch" style="margin:4px 0 12px;"><input type="checkbox" id="packHintOn" ${config.packHint === false ? '' : 'checked'} onchange="packHintToggle(this.checked)"/>
        <span><b>Sumá y armá el pack</b> · si al cliente le falta 1 producto para un pack, se le avisa en la pantalla (y a la cajera, en chiquito)</span></label>`;
    }
    function packHintToggle(on) {
      config.packHint = !!on;
      saveData(KEYS.CONFIG, config);
      try { pushToCloud(); } catch (e) {}
      showToast(on ? '✓ "Sumá y armá el pack" prendido' : '"Sumá y armá el pack" apagado');
      try { renderCart(); broadcastState('CART_UPDATE'); } catch (e) {}
    }
    const _baseOpenCombos24 = openCombosModal;
    openCombosModal = function () {
      const r = _baseOpenCombos24.apply(this, arguments);
      try {
        const old = document.getElementById('packHintSwitch'); if (old) old.remove();
        const name = document.getElementById('comboNameInput');
        const grp = name && (name.closest('.form-group') || name.parentElement);
        if (grp) grp.insertAdjacentHTML('beforebegin', packHintSwitchHtml());
      } catch (e) {}
      return r;
    };

    /* =========================================================
       PANTALLA DEL CLIENTE (solo muestra lo que manda la caja)
       ========================================================= */
    function custMoney24(n) { return '$' + Math.round(Number(n || 0)).toLocaleString('es-AR'); }
    function custRenderView(view) {
      const listEl = document.getElementById('custItemsList');
      if (!listEl || !view || !Array.isArray(view.rows)) return;
      listEl.innerHTML = view.rows.map(r => {
        if (r.type === 'pack') {
          return `<div class="cust-row cust-row-pack"><div class="cust-row-main">
              <div><span class="cust-row-qty">🎁</span> <span class="cust-row-name">${escapeHtml(packLabel(r.name))}${r.count > 1 ? ' ×' + r.count : ''}</span></div>
              <div class="cust-row-items">${r.items.map(i => (i.qty > 1 ? i.qty + 'x ' : '') + escapeHtml(i.name)).join(' · ')}</div>
              <div class="cust-row-before">antes <s>${custMoney24(r.before)}</s></div></div>
            <div class="cust-row-sub">${custMoney24(r.amount)}</div></div>`;
        }
        if (r.redeemPts) {
          return `<div class="cust-row cust-row-canje"><div><span class="cust-row-qty">${r.qty}x</span> <span class="cust-row-name">${escapeHtml(r.name)}</span></div>
            <div class="cust-row-sub">🎁 CANJE · −${r.redeemPts * r.qty} pts</div></div>`;
        }
        if (r.timed) {
          return `<div class="cust-row cust-row-timed"><div class="cust-row-main">
              <div><span class="cust-row-qty">${r.qty}x</span> <span class="cust-row-name">${escapeHtml(r.name)}</span> <span class="cust-row-pct">⏰ -${r.timed.pct}%</span></div>
              <div class="cust-row-before">antes <s>${custMoney24(r.before)}</s></div></div>
            <div class="cust-row-sub">${custMoney24(r.amount)}</div></div>`;
        }
        return `<div class="cust-row"><div><span class="cust-row-qty">${r.qty}x</span> <span class="cust-row-name">${escapeHtml(r.name)}</span></div>
          <div class="cust-row-sub">${custMoney24(r.amount)}</div></div>`;
      }).join('');
      const tv = document.getElementById('custTotalVal');
      if (tv) { tv.textContent = formatMoney(view.total); tv.dataset.v = String(view.total); }
      // v26: la lista nunca tapa el total; se ve lo último escaneado y arriba se avisa cuántos quedan arriba.
      requestAnimationFrame(() => {
        try {
          listEl.scrollTop = listEl.scrollHeight;
          const top = listEl.getBoundingClientRect().top;
          const hidden = Array.from(listEl.children).filter(r => r.getBoundingClientRect().top < top - 4).length;
          const more = document.getElementById('custMoreAbove');
          if (more) { more.textContent = hidden ? `▲ ${hidden} ${hidden === 1 ? 'producto' : 'productos'} más arriba` : ''; more.style.visibility = hidden ? 'visible' : 'hidden'; }
        } catch (e) {}
      });
      // v25: total grande en letra clara (para que se lea bien de lejos y sin confundir números).
      custEnsureExtras();
      const big = document.getElementById('custTotalBigVal');
      if (big) { big.textContent = custMoney24(view.total); custFitTotal(); }
    }

    function custEnsureExtras() {
      const sum = document.querySelector('#custCartStage .cust-summary-box');
      if (!sum || document.getElementById('custClubBox')) return;
      const html = `
        <div id="custClubBox" class="px-club" style="display:none;"><div id="custClubQr" class="px-club-qr" aria-label="QR del Club Paso"></div>
          <div><div class="px-club-t">¿Todavía no sos del Club Paso?</div><div>Escaneá y sumá puntos desde hoy</div></div></div>
        <div id="pxMiniWrap" class="px-mini" style="display:none;"><canvas id="pxMiniCanvas" width="160" height="90" aria-label="Promociones"></canvas></div>
        <div id="custPackHint" class="px-packhint" style="display:none;"></div>
        <div id="custSaveBox" class="px-save" style="display:none;"></div>
        <div id="custCashBox" class="px-cash" style="display:none;"></div>
        <div id="custTotalBig" class="px-total2"><canvas id="pxTotalLbl" width="29" height="7"></canvas><span id="custTotalBigVal"></span></div>`;
      const tot = document.getElementById('pxTotalCanvas');
      if (tot) tot.insertAdjacentHTML('beforebegin', html); else sum.insertAdjacentHTML('beforeend', html);
      try { pxText(document.getElementById('pxTotalLbl').getContext('2d'), 'TOTAL', 0, 0, '#bfe9ff', 1, false); } catch (e) {}
      // v26: a la izquierda va lo que se compra (lista arriba, ahorro/vuelto/total fijos abajo);
      // a la derecha el club y las promos.
      const items = document.querySelector('#custCartStage .cust-items-box');
      if (items && !document.getElementById('custLeftFoot')) {
        const listEl = document.getElementById('custItemsList');
        if (listEl && !document.getElementById('custMoreAbove')) listEl.insertAdjacentHTML('beforebegin', '<div id="custMoreAbove" class="px-more-above" style="visibility:hidden;"></div>');
        const foot = document.createElement('div'); foot.id = 'custLeftFoot'; foot.className = 'px-left-foot';
        ['custCashBox', 'custSaveBox', 'custTotalBig'].forEach(id => { const el = document.getElementById(id); if (el) foot.appendChild(el); });
        items.appendChild(foot);
        document.body.classList.add('v26');
      }
      const sumBox = document.querySelector('#custCartStage .cust-summary-box');
      const ph = document.getElementById('custPackHint'), mini = document.getElementById('pxMiniWrap');
      if (sumBox && ph && mini) { sumBox.appendChild(ph); sumBox.appendChild(mini); }
      custDrawClubQr();
      const listBox = document.getElementById('custItemsList');
      if (listBox && !document.getElementById('custCanjeFull')) listBox.insertAdjacentHTML('afterend', '<div id="custCanjeFull" class="px-canje-full" style="display:none;"></div>');
    }

    const CLUB_URL_DEFAULT = 'https://ferq32-ship-it.github.io/Club-Paso/';
    function clubUrl() { return String(config.clubUrl || CLUB_URL_DEFAULT).trim() || CLUB_URL_DEFAULT; }
    let custClubQrFor = '';
    function custDrawClubQr() {
      const box = document.getElementById('custClubQr'); if (!box) return;
      const url = clubUrl(); if (custClubQrFor === url && box.firstChild) return;
      box.innerHTML = '';
      try { const c = PasoQR.toCanvas(url, 260); c.style.width = '100%'; c.style.height = '100%'; box.appendChild(c); custClubQrFor = url; } catch (e) { console.error('QR club', e); }
    }
    function custFitTotal() {
      const wrap = document.getElementById('custTotalBig'), el = document.getElementById('custTotalBigVal');
      if (!wrap || !el) return;
      el.style.fontSize = '';
      const max = wrap.clientWidth - 110;
      let fs = parseFloat(getComputedStyle(el).fontSize) || 80, guard = 0;
      while (el.scrollWidth > max && fs > 24 && guard++ < 40) { fs -= 4; el.style.fontSize = fs + 'px'; }
    }
    window.addEventListener('resize', () => { try { custFitTotal(); } catch (e) {} });
    function custRenderExtras(state, view) {
      custEnsureExtras();
      const info = state.customerInfo;
      const paying = !!(state.qrActive || state.cardActive);
      if (info && view && view.welcome) { const h = document.getElementById('custSocioHint'); if (h) h.textContent = '🎉 ¡Bienvenido al Club Paso!'; }
      const show = (id, on) => { const el = document.getElementById(id); if (el) el.style.display = on ? '' : 'none'; return el; };
      // Ahorro total
      const save = show('custSaveBox', !!(view && view.saving > 0));
      if (save && view && view.saving > 0) save.innerHTML = `⭐ AHORRÁS <b>${custMoney24(view.saving)}</b>`;
      // Sumá y armá el pack
      const ph = show('custPackHint', !!(view && view.packHint && !paying));
      if (ph && view && view.packHint) ph.innerHTML = view.packHint.again
        ? `🎁 Sumá <b>1 ${escapeHtml(view.packHint.missing)}</b> y armás otro pack`
        : `🎁 Sumá <b>1 ${escapeHtml(view.packHint.missing)}</b> y te llevás el pack a <b>${custMoney24(view.packHint.price)}</b>`;
      // Vuelto en grande
      const cashOn = !!(view && view.cash && view.cash.change > 0);
      const cb = show('custCashBox', cashOn);
      if (cb && cashOn) cb.innerHTML = `<div>Pagás con ${custMoney24(view.cash.paid)}</div><div class="px-cash-big">TU VUELTO ${custMoney24(view.cash.change)}</div>`;
      // QR del Club para quien no es socio (nunca junto al QR de pago)
      show('custClubBox', !info && !paying && !cashOn);
      if (!info) custDrawClubQr();
      // Lista completa de canjes mientras la cajera tiene abierta la ventana
      const full = document.getElementById('custCanjeFull');
      const listEl = document.getElementById('custItemsList');
      const all = info && Array.isArray(info.canjeAll) ? info.canjeAll : [];
      const fullOn = !!(view && view.canjeOpen && info);
      if (full) {
        full.style.display = fullOn ? '' : 'none';
        if (fullOn) full.innerHTML = `<div class="px-canje-t">🎁 ELEGÍ TU CANJE · tenés ${Number(view.pointsLeft != null ? view.pointsLeft : info.points || 0).toLocaleString('es-AR')} pts</div>` +
          (all.length ? all.map(r => `<div class="px-canje-r"><span>${escapeHtml(r.title)}</span><b>${Number(r.pts).toLocaleString('es-AR')} pts</b></div>`).join('')
            : '<div class="px-canje-r"><span>Todavía no te alcanza para ningún canje</span></div>');
      }
      if (listEl) listEl.style.display = fullOn ? 'none' : '';
      // Pantallita de promos (si hay lugar)
      v24MiniPromo(!paying && !fullOn);
    }

    /* ---------- Pantallita de promos durante la compra ---------- */
    let miniPlayer = null, miniTimer = null, miniList = [], miniIdx = 0;
    function miniNext() {
      clearTimeout(miniTimer);
      if (!miniPlayer) return;
      if (!miniList.length || miniIdx >= miniList.length) { miniList = (typeof animPlaylist === 'function') ? animPlaylist() : []; miniIdx = 0; }
      const it = miniList[miniIdx++];
      if (!it) return;
      miniPlayer.setSpec(it.spec, { still: config.animOn === false });
      miniTimer = setTimeout(miniNext, Math.max(3, Math.min(60, Number(it.rec.secs || it.spec.segundos || 8))) * 1000);
    }
    function v24MiniPromo(want) {
      const wrap = document.getElementById('pxMiniWrap'), cv = document.getElementById('pxMiniCanvas');
      if (!wrap || !cv) return;
      if (!want) { wrap.style.display = 'none'; miniStop(); return; }
      wrap.style.display = '';
      const fit = () => {
        const w = wrap.clientWidth, h = wrap.clientHeight;
        const cw = Math.min(w, h * 16 / 9);
        if (cw < 140) { cv.style.display = 'none'; miniStop(); return; }
        cv.style.display = 'block'; cv.style.width = Math.floor(cw) + 'px';
        if (!miniPlayer) { miniPlayer = new PixelPlayer(cv); miniNext(); }
        miniPlayer.still = config.animOn === false;
        if (!miniPlayer.raf) miniPlayer.start();
      };
      requestAnimationFrame(fit);
    }
    function miniStop() { clearTimeout(miniTimer); if (miniPlayer) { miniPlayer.stop(); miniPlayer = null; } }
    if (typeof stopCartPlayers === 'function') {
      const _baseStopCart24 = stopCartPlayers;
      stopCartPlayers = function () { miniStop(); return _baseStopCart24.apply(this, arguments); };
    }

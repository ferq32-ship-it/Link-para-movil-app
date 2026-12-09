    /* =========================================================
       v23 · CLIENTES Y PUNTOS ORDENADO + CANJES DURANTE LA COMPRA + NOMBRE Y APELLIDO
       ========================================================= */

    /* ---------- Nombre y apellido por separado ---------- */
    function custFirst(c) { return String((c && (c.firstName || String(c.name || '').trim().split(/\s+/)[0])) || '').trim(); }
    function splitName(full) {
      const parts = String(full || '').trim().replace(/\s+/g, ' ').split(' ');
      return { first: parts[0] || '', last: parts.slice(1).join(' ') };
    }
    const _baseClubSignupToCustomer = clubSignupToCustomer;
    clubSignupToCustomer = function (rec) {
      const c = _baseClubSignupToCustomer(rec);
      if (!c) return c;
      const fn = clubCleanName(rec && rec.fn), ln = clubCleanName(rec && rec.ln);
      const sp = splitName(c.name);
      c.firstName = fn || sp.first;
      c.lastName = ln || sp.last;
      return c;
    };
    function addLastNameInput(firstId, lastId, placeholderFirst) {
      const first = document.getElementById(firstId);
      if (!first || document.getElementById(lastId)) return;
      first.placeholder = placeholderFirst || 'Nombre';
      const last = document.createElement('input');
      last.className = first.className; last.id = lastId; last.type = 'text'; last.placeholder = 'Apellido'; last.maxLength = 40;
      if (first.parentElement && first.parentElement.classList.contains('form-group')) {
        const lab = first.parentElement.querySelector('label'); if (lab) lab.textContent = 'Nombre *';
        const g = document.createElement('div'); g.className = 'form-group';
        g.innerHTML = '<label>Apellido *</label>';
        g.appendChild(last);
        first.parentElement.insertAdjacentElement('afterend', g);
      } else first.insertAdjacentElement('afterend', last);
    }
    function nameFromInputs(firstId, lastId) {
      const f = String(document.getElementById(firstId)?.value || '').trim().replace(/\s+/g, ' ');
      const l = String(document.getElementById(lastId)?.value || '').trim().replace(/\s+/g, ' ');
      return { f, l, full: (f + ' ' + l).trim() };
    }
    function applyNameParts(dni, f, l) {
      const c = customers.find(x => String(x.dni) === String(dni));
      if (!c) return;
      c.firstName = f; c.lastName = l;
      saveData(KEYS.CUSTOMERS, customers);
      try { pushToCloud(); } catch (e) {}
    }
    const _baseRegisterFromPos = registerNewCustomerFromPos;
    registerNewCustomerFromPos = function () {
      const n = nameFromInputs('regCustName', 'regCustLast');
      if (document.getElementById('regCustLast')) {
        if (!n.f) { showToast('Escribí el nombre', true); return; }
        if (!n.l) { showToast('Escribí el apellido', true); return; }
        document.getElementById('regCustName').value = n.full;
      }
      const dni = cleanDni(document.getElementById('regCustDni').value);
      const r = _baseRegisterFromPos.apply(this, arguments);
      if (document.getElementById('regCustLast')) { applyNameParts(dni, n.f, n.l); document.getElementById('regCustLast').value = ''; }
      return r;
    };
    const _baseOpenRegister = openRegisterCustomerModal;
    openRegisterCustomerModal = function (prefill = '') {
      const r = _baseOpenRegister(prefill);
      const last = document.getElementById('regCustLast');
      if (last) {
        last.value = '';
        const first = document.getElementById('regCustName');
        if (first && first.value && /\s/.test(first.value)) { const sp = splitName(first.value); first.value = sp.first; last.value = sp.last; }
      }
      return r;
    };
    const _baseSaveCustomerFromAdmin = saveCustomerFromAdmin;
    saveCustomerFromAdmin = function () {
      const n = nameFromInputs('admCustName', 'admCustLast');
      if (document.getElementById('admCustLast')) {
        if (!n.f || !n.l) { showToast('Completá nombre y apellido', true); return; }
        document.getElementById('admCustName').value = n.full;
      }
      const dni = cleanDni(document.getElementById('admCustDni').value);
      const r = _baseSaveCustomerFromAdmin.apply(this, arguments);
      if (document.getElementById('admCustLast')) { applyNameParts(dni, n.f, n.l); document.getElementById('admCustLast').value = ''; renderCustCards(); }
      return r;
    };

    /* =========================================================
       CANJES DURANTE LA COMPRA
       - El canje entra a la compra a $0 con "CANJE −450 pts" y se ve en la pantalla del cliente.
       - Los puntos se descuentan recién al cobrar. Si se cancela la compra, no pasa nada.
       - Desde la caja no se descuentan puntos "a mano".
       ========================================================= */
    function rewardById(id) { return (rewards || []).find(r => String(r.id) === String(id)); }
    function cartRedeemPts() { return cart.reduce((a, it) => a + Number(it.redeemPts || 0) * Number(it.qty || 1), 0); }
    function canjeAvail(cust) { return Math.max(0, Number((cust && cust.points) || 0) - cartRedeemPts()); }
    function canjesForScreen(cust) {
      const avail = canjeAvail(cust);
      const list = (rewards || []).filter(r => r && Number(r.pointsCost) > 0).sort((a, b) => Number(b.pointsCost) - Number(a.pointsCost));
      const all = list.filter(r => Number(r.pointsCost) <= avail).map(r => ({ title: r.title, pts: Number(r.pointsCost) }));
      const can = all.slice(0, 3);
      let next = null;
      if (!can.length) {
        const cheap = list.slice().sort((a, b) => Number(a.pointsCost) - Number(b.pointsCost))[0];
        if (cheap) next = { title: cheap.title, missing: Number(cheap.pointsCost) - avail };
      }
      return { canjes: can, canjeMore: Math.max(0, all.length - can.length), canjeAll: all.slice(0, 30), canjeAvail: avail, canjeNext: next };
    }
    function addCanjeToCart(rewardId, fromCode) {
      const cust = getSelectedCustomer();
      const r = rewardById(rewardId);
      if (!cust || !r) { showToast('Primero buscá al socio por DNI', true); return false; }
      if ((typeof paymentInProgress === 'function' && paymentInProgress()) || (typeof activeMpOrder !== 'undefined' && (activeMpOrder || mpPending))) { showToast('Hay un cobro en curso. Cancelalo antes de canjear.', true); return false; }
      const cost = Number(r.pointsCost || 0);
      if (canjeAvail(cust) < cost) { showToast(`No le alcanzan los puntos: tiene ${canjeAvail(cust)} y el premio cuesta ${cost}.`, true); return false; }
      if (fromCode) {
        const it = cart.find(x => x.code === fromCode && !x.redeemPts);
        if (it) { it.qty -= 1; if (it.qty <= 0) cart.splice(cart.indexOf(it), 1); }
      }
      const code = 'CANJE:' + r.id;
      const ex = cart.find(x => x.code === code);
      if (ex) ex.qty += 1;
      else cart.push({ code, name: r.title, price: 0, qty: 1, redeemPts: cost, rewardId: r.id, productCode: r.productCode || '' });
      renderCart();
      broadcastState('CART_UPDATE');
      playBeep(true);
      showToast(`🎁 Canje: ${r.title} (−${cost} pts)`);
      return true;
    }
    // Canjear desde el botón "🎁 Canjear" del socio: lista de lo que le alcanza.
    openRedeemModal = function () {
      const cust = getSelectedCustomer();
      if (!cust) return;
      const avail = canjeAvail(cust);
      const list = (rewards || []).filter(r => r && Number(r.pointsCost) > 0).sort((a, b) => Number(a.pointsCost) - Number(b.pointsCost));
      openPasoModal('canjeModal', '🎁 Canjear puntos', `
        <div style="margin-bottom:10px;"><b>${escapeHtml(custFirst(cust))}</b> · <span style="color:#fbbf24; font-weight:800;">${avail.toLocaleString('es-AR')} pts</span> disponibles</div>
        ${list.length ? list.map(r => {
          const ok = Number(r.pointsCost) <= avail;
          return `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:9px 0; border-top:1px solid #27272a;">
            <div><b>${escapeHtml(r.title)}</b><div style="font-size:0.8rem; color:#fbbf24;">${Number(r.pointsCost).toLocaleString('es-AR')} pts</div></div>
            <button class="btn ${ok ? 'btn-amber' : ''}" type="button" ${ok ? `onclick="if(addCanjeToCart('${escAttr(r.id)}')) closePasoModal('canjeModal')"` : 'disabled style="opacity:0.45;"'}>${ok ? 'Canjear' : 'Faltan pts'}</button>
          </div>`;
        }).join('') : '<div class="pm-sub">No hay premios cargados. El dueño los carga en Admin → Clientes y Puntos.</div>'}
        <p class="pm-sub" style="margin-top:10px;">El canje se suma a la compra a $0 y los puntos se descuentan al cobrar.</p>`, 440);
    };
    // Sin descuentos "a mano" desde la caja.
    redeemManualPoints = function () { showToast('Los puntos se canjean solo con un premio del catálogo.', true); };
    executeRedemption = function (pointsCost, title) {
      const r = (rewards || []).find(x => Number(x.pointsCost) === Number(pointsCost) && x.title === title);
      if (r) addCanjeToCart(r.id); else showToast('Los puntos se canjean solo con un premio del catálogo.', true);
    };

    // En la caja: renglón del canje marcado y botoncito "🎁 Canjear (450 pts)" en los productos que son premio.
    const _baseRenderCart29 = renderCart;
    renderCart = function () {
      const r = _baseRenderCart29.apply(this, arguments);
      try {
        const tbody = document.getElementById('cartBody');
        const cust = getSelectedCustomer();
        const avail = cust ? canjeAvail(cust) : 0;
        cart.forEach((it, i) => {
          const tr = tbody && tbody.children[i];
          if (!tr) return;
          const nameTd = tr.children[1];
          if (Number(it.redeemPts)) {
            tr.classList.add('cart-canje');
            if (nameTd) nameTd.insertAdjacentHTML('beforeend', ` <span class="badge badge-pts" style="font-size:0.7rem;">🎁 CANJE −${Number(it.redeemPts) * Number(it.qty || 1)} pts</span>`);
            return;
          }
          if (!cust) return;
          const rw = (rewards || []).find(x => x.productCode && String(x.productCode) === String(it.code));
          if (rw && Number(rw.pointsCost) <= avail && nameTd) {
            nameTd.insertAdjacentHTML('beforeend', ` <button type="button" class="btn btn-amber cart-canje-btn" onclick="addCanjeToCart('${escAttr(rw.id)}','${escAttr(it.code)}')">🎁 Canjear (${Number(rw.pointsCost)} pts)</button>`);
          }
        });
      } catch (e) {}
      return r;
    };
    const _baseChangeQty29 = changeQty;
    changeQty = function (code, delta) {
      if (String(code).startsWith('CANJE:') && Number(delta) > 0) {
        const it = cart.find(x => x.code === code);
        const cust = getSelectedCustomer();
        if (!it || !cust || canjeAvail(cust) < Number(it.redeemPts || 0)) { showToast('No le alcanzan los puntos para otro canje igual.', true); return; }
      }
      return _baseChangeQty29.apply(this, arguments);
    };

    // Al cobrar: se descuentan los puntos, baja el stock del producto premio y queda registrado.
    let pendingCanjeNames = null;
    const _baseFinalizeSale29 = finalizeSale;
    finalizeSale = async function (...args) {
      const canjes = cart.filter(it => Number(it.redeemPts));
      if (!canjes.length) return _baseFinalizeSale29.apply(this, args);
      const cust = getSelectedCustomer();
      if (!cust) { showToast('Hay un canje en la compra pero no hay socio: buscá al socio o quitá el canje.', true); return; }
      const need = cartRedeemPts();
      if (Number(cust.points || 0) < need) { showToast(`No le alcanzan los puntos para el canje (tiene ${cust.points}, necesita ${need}).`, true); return; }
      cust.points = Number(cust.points || 0) - need;
      const now = new Date();
      canjes.forEach(it => {
        for (let q = 0; q < Number(it.qty || 1); q++) {
          redemptions.unshift({ id: generateUniqueNumericId(), dateStr: now.toLocaleDateString('es-AR'), timeStr: now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }), dni: cust.dni, customerName: cust.name, rewardTitle: it.name, pointsUsed: Number(it.redeemPts), by: currentPersonName(), device: deviceLabel() });
        }
        if (it.productCode) {
          const prod = products.find(p => String(p.code) === String(it.productCode));
          if (prod) { prod.stock = Math.max(0, Number(prod.stock || 0) - Number(it.qty || 1)); recordStockMovement(prod.code, -Number(it.qty || 1), 'canje'); }
        }
        recordAuditEvent('CANJE_PUNTOS', `${cust.name}: ${it.qty > 1 ? it.qty + '× ' : ''}${it.name} (−${Number(it.redeemPts) * Number(it.qty || 1)} pts)`, 0, { dni: cust.dni });
      });
      saveData(KEYS.CUSTOMERS, customers);
      saveData(KEYS.REDEMPTIONS, redemptions);
      saveData(KEYS.PRODUCTS, products);
      pendingCanjeNames = canjes.map(it => it.name);
      try { return await _baseFinalizeSale29.apply(this, args); } finally { pendingCanjeNames = null; }
    };
    const _baseBroadcast29 = broadcastState;
    broadcastState = function (eventType = 'UPDATE', extra = {}) {
      if (eventType === 'SALE_COMPLETED' && pendingCanjeNames && pendingCanjeNames.length) extra = { ...(extra || {}), canjes: pendingCanjeNames.slice() };
      return _baseBroadcast29(eventType, extra);
    };

    /* =========================================================
       ADMIN → CLIENTES Y PUNTOS (orden aprobado por el dueño 8/12)
       1 buscador · 2 reglas · 3 premios por puntos · 4 ranking semanal · 5 ranking del mes
       6 cumpleaños · 7 sorteo y ganadores (abajo de todo). Si faltan premios del mes: cartel arriba.
       ========================================================= */
    function custV23Setup() {
      const tab = document.getElementById('tabCustomers');
      if (!tab || document.getElementById('custV23')) return;
      const box = document.createElement('div');
      box.id = 'custV23';
      box.innerHTML = `
        <div id="custPrizeAlert"></div>
        <section class="cv-sec">
          <input class="input-ctrl cv-search" id="cvSearch" placeholder="🔍 Buscar cliente por DNI o nombre" oninput="renderCustCards()" autocomplete="off"/>
          <div id="cvResults"></div>
          <button class="btn btn-green" type="button" style="width:100%; margin-top:8px;" onclick="toggleCustAddForm()">+ Anotar cliente nuevo</button>
          <div id="cvAddForm" style="display:none; margin-top:10px;"></div>
        </section>
        <section class="cv-sec" id="cvRules"><h4 class="cv-h">⚙️ Reglas del club</h4><div id="cvRulesBody"></div>
          <button class="btn btn-amber" type="button" style="width:100%; margin-top:10px;" onclick="saveClubRulesV23()">Guardar</button></section>
        <section class="cv-sec" id="cvRewards"><h4 class="cv-h">🎁 Premios por puntos</h4><div id="cvRewardsBody"></div></section>
        <section class="cv-sec" id="cvWeek"></section>
        <section class="cv-sec" id="cvMonth"></section>
        <section class="cv-sec" id="cvBday"></section>
        <section class="cv-sec" id="cvRaffle"><h4 class="cv-h">🎟️ Sorteo y ganadores del mes</h4></section>`;
      tab.insertBefore(box, tab.firstChild);
      const $ = id => document.getElementById(id);
      // Reglas: los mismos casilleros de siempre, en renglones
      const rules = [
        ['1 punto cada $', 'pesosPerPointInput'], ['1 chance cada $', 'chanceStepPesosInput'], ['Aviso "te faltan" si faltan hasta $', 'chanceHintMaxInput'],
        ['🎂 Mínimo de compras por mes para el regalo $', 'birthdayMinSpendInput'], ['🎂 Tope del regalo $', 'bdayGiftCapInput'], ['🎂 Regalo fijo (opcional)', 'bdayGiftFixedInput']
      ];
      $('cvRulesBody').innerHTML = rules.map(([lab, id]) => `<label class="cv-rule"><span>${lab}</span><span data-slot="${id}"></span></label>`).join('');
      rules.forEach(([, id]) => { const inp = $(id); const slot = document.querySelector(`[data-slot="${id}"]`); if (inp && slot) { inp.style.width = id === 'bdayGiftFixedInput' ? '180px' : '120px'; slot.appendChild(inp); } });
      // Alta de clientes: el formulario de siempre (con apellido aparte)
      const addRow = $('admCustDni') && $('admCustDni').parentElement;
      if (addRow) { $('cvAddForm').appendChild(addRow); addRow.classList.add('cv-addrow'); }
      // Rankings, cumpleaños y sorteo: las mismas cajas, en el orden nuevo
      const card = (id) => { const el = $(id); return el ? el.parentElement : null; };
      const wk = card('weeklyTopCustomersBox'), mo = card('monthlyTopCustomersBox');
      if (wk) $('cvWeek').appendChild(wk);
      if (mo) $('cvMonth').appendChild(mo);
      const bd = $('upcomingBirthdaysBox'); if (bd) $('cvBday').appendChild(bd);
      const raffle = $('monthlyRaffleResultsBox') && $('monthlyRaffleResultsBox').parentElement;
      if (raffle) $('cvRaffle').appendChild(raffle);
      // Lo viejo que queda (tabla, catálogo, últimos canjes) se esconde; los últimos canjes van plegados.
      const redBody = $('adminRedemptionsBody');
      const redCard = redBody && redBody.closest('div[style*="border-radius:12px"]');
      Array.from(tab.children).forEach(el => { if (el !== box) el.style.display = 'none'; });
      $('cvRewards').insertAdjacentHTML('beforeend', '<details id="cvLastCanjes" style="margin-top:10px;"><summary style="cursor:pointer; color:#a1a1aa; font-size:0.86rem;">Últimos canjeados</summary></details>');
      if (redCard) { $('cvLastCanjes').appendChild(redCard); redCard.style.display = ''; redCard.querySelector('h4')?.remove(); }
      addLastNameInput('admCustName', 'admCustLast', 'Nombre');
      renderCustCards(); renderRewardsV23();
    }
    function saveClubRulesV23() {
      try { savePointsRule(); } catch (e) {}
      try { saveBirthdayGiftConfig(); } catch (e) {}
      try { renderRewardsV23(); } catch (e) {}
    }
    function toggleCustAddForm() { const f = document.getElementById('cvAddForm'); if (f) f.style.display = f.style.display === 'none' ? '' : 'none'; }
    function renderCustCards() {
      const host = document.getElementById('cvResults');
      if (!host) return;
      const q = stripAccents(String(document.getElementById('cvSearch')?.value || '').trim());
      if (q.length < 2) { host.innerHTML = `<div class="pm-sub" style="padding:6px 2px;">${customers.length} socios. Escribí un DNI o un nombre para buscar.</div>`; return; }
      const found = customers.filter(c => c && (String(c.dni).includes(q) || stripAccents(String(c.name || '')).includes(q))).slice(0, 20);
      const ym = localYM(new Date());
      host.innerHTML = found.length ? found.map(c => {
        const ch = (typeof chancesFor === 'function') ? chancesFor(c, ym) : Number(c.chances || 0);
        return `<div class="cv-card">
          <div class="cv-name">${escapeHtml(c.name || '')}</div>
          <div class="pm-sub">DNI ${escapeHtml(String(c.dni))}${c.phone ? ' · ' + escapeHtml(String(c.phone)) : ''}</div>
          <div class="cv-stats"><b style="color:#fbbf24;">${Number(c.points || 0).toLocaleString('es-AR')} pts</b> · ${Number(c.visits || 0)} compras · 🎟️ ${ch} chance${ch === 1 ? '' : 's'}</div>
          <div class="cv-btns">
            <button class="btn" type="button" onclick="custAdjustPts('${escAttr(c.dni)}')">± Puntos</button>
            <button class="btn btn-amber" type="button" onclick="custCanjeFromAdmin('${escAttr(c.dni)}')">Canjear</button>
            <button class="btn" type="button" onclick="custEdit('${escAttr(c.dni)}')">Editar</button>
            <button class="btn btn-red" type="button" onclick="custDelete('${escAttr(c.dni)}')">Borrar</button>
          </div></div>`;
      }).join('') : '<div class="pm-sub" style="padding:6px 2px;">No encontré a nadie con eso.</div>';
    }
    function custAdjustPts(dni) {
      const c = customers.find(x => String(x.dni) === String(dni)); if (!c) return;
      openPasoModal('custPtsModal', '± Puntos de ' + custFirst(c), `
        <p class="pm-sub" style="margin-bottom:8px;">Tiene ${Number(c.points || 0)} pts. Escribí cuántos sumar (o con menos adelante, cuántos restar).</p>
        <input class="input-ctrl" id="custPtsDelta" type="number" placeholder="Ej: 50 o -50" style="margin-bottom:8px;"/>
        <input class="input-ctrl" id="custPtsWhy" placeholder="Motivo (ej: compensación)" style="margin-bottom:10px;"/>
        <button class="btn btn-green btn-lg" type="button" style="width:100%;" onclick="custAdjustPtsSave('${escAttr(dni)}')">Guardar</button>`, 400);
    }
    function custAdjustPtsSave(dni) {
      const d = Math.round(Number(document.getElementById('custPtsDelta')?.value || 0));
      if (!d) { showToast('Escribí un número', true); return; }
      const why = String(document.getElementById('custPtsWhy')?.value || '').trim() || 'ajuste manual';
      const c = customers.find(x => String(x.dni) === String(dni)); if (!c) return;
      c.points = Math.max(0, Number(c.points || 0) + d);
      saveData(KEYS.CUSTOMERS, customers);
      recordAuditEvent('AJUSTE_PUNTOS', `${c.name}: ${d > 0 ? '+' : ''}${d} pts (${why})`, 0, { dni: c.dni });
      try { pushToCloud(); } catch (e) {}
      closePasoModal('custPtsModal'); renderCustCards();
      showToast(`✓ ${custFirst(c)}: ${c.points} pts`);
    }
    function custCanjeFromAdmin(dni) {
      // Para canjear, el socio se carga en la caja y el canje va en la compra (así queda a la vista).
      try { closeModal('adminModal'); } catch (e) {}
      selectCustomerByDni(dni);
      setTimeout(openRedeemModal, 120);
    }
    function custEdit(dni) {
      const c = customers.find(x => String(x.dni) === String(dni)); if (!c) return;
      const sp = splitName(c.name);
      openPasoModal('custEditModal', 'Editar socio', `
        <div class="form-group"><label>Nombre</label><input class="input-ctrl" id="ceFirst" value="${escAttr(c.firstName || sp.first)}"/></div>
        <div class="form-group"><label>Apellido</label><input class="input-ctrl" id="ceLast" value="${escAttr(c.lastName || sp.last)}"/></div>
        <div class="form-group"><label>Teléfono</label><input class="input-ctrl" id="cePhone" value="${escAttr(c.phone || '')}"/></div>
        <div class="form-group"><label>Cumpleaños (DD/MM)</label><input class="input-ctrl" id="ceBday" maxlength="5" value="${escAttr(c.birthday || '')}"/></div>
        <button class="btn btn-green btn-lg" type="button" style="width:100%;" onclick="custEditSave('${escAttr(dni)}')">Guardar</button>`, 420);
    }
    function custEditSave(dni) {
      const c = customers.find(x => String(x.dni) === String(dni)); if (!c) return;
      const v = id => String(document.getElementById(id)?.value || '').trim().replace(/\s+/g, ' ');
      const f = v('ceFirst'), l = v('ceLast');
      if (!f) { showToast('Escribí el nombre', true); return; }
      const bd = v('ceBday'); const nb = bd ? normalizeBirthdayDDMM(bd) : '';
      if (bd && !nb) { showToast('Cumpleaños: usá DD/MM', true); return; }
      c.firstName = f; c.lastName = l; c.name = (f + ' ' + l).trim(); c.phone = v('cePhone'); c.birthday = nb;
      saveData(KEYS.CUSTOMERS, customers); try { pushToCloud(); } catch (e) {}
      closePasoModal('custEditModal'); renderCustCards();
      showToast('✓ Socio guardado');
    }
    function custDelete(dni) {
      const c = customers.find(x => String(x.dni) === String(dni)); if (!c) return;
      pasoConfirm({ title: `¿Borrar a ${c.name}?`, text: 'Se borra del Club con sus puntos y chances.', okText: 'Sí, borrar', cancelText: 'No', danger: true,
        onOk: () => { const prev = window.confirm; window.confirm = () => true; try { deleteCustomer(dni); } finally { window.confirm = prev; } renderCustCards(); } });
    }

    /* ---------- 🎁 Premios por puntos: "Crear canje" con cálculo automático ---------- */
    function rewardPct() { const p = Number(config.rewardPct || 4); return [1, 2, 3, 4, 5].includes(p) ? p : 4; }
    function pointsForCost(cost) {
      const per = Number(config.pesosPerPoint || 100);
      const pts = Number(cost || 0) / ((rewardPct() / 100) * per);
      return Math.max(10, Math.round(pts / 10) * 10);
    }
    function rewardIsStale(r) {
      if (!r || !r.productCode || !r.auto) return false;
      const p = products.find(x => String(x.code) === String(r.productCode));
      if (!p || !Number(p.purchaseCost)) return false;
      return pointsForCost(p.purchaseCost) !== Number(r.pointsCost);
    }
    function renderRewardsV23() {
      const host = document.getElementById('cvRewardsBody');
      if (!host) return;
      const list = (rewards || []).slice().sort((a, b) => Number(a.pointsCost) - Number(b.pointsCost));
      const stale = list.filter(rewardIsStale);
      host.innerHTML = `
        <label class="cv-rule"><span>Devolvés el</span><select class="input-ctrl" id="cvPct" style="width:110px;" onchange="setRewardPct(this.value)">${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${n === rewardPct() ? 'selected' : ''}>${n}%</option>`).join('')}</select><span>de lo que compran</span></label>
        <div class="pm-sub" style="margin:4px 0 10px;">Conviene usar premios de margen alto (por ejemplo, los sándwiches que hacen ustedes).</div>
        ${stale.length ? `<div class="cv-warn">${stale.length} premio${stale.length === 1 ? '' : 's'} con puntos desactualizados (cambió el costo o el %). <button class="btn btn-amber" type="button" onclick="recalcRewards()">Recalcular</button></div>` : ''}
        <button class="btn btn-green" type="button" style="width:100%; margin-bottom:10px;" onclick="openCreateCanje()">+ Crear canje</button>
        ${list.length ? list.map(r => `<div class="cv-rw"><span>${escapeHtml(r.title)}${rewardIsStale(r) ? ' <span style="color:#fbbf24;">⚠️</span>' : ''}</span><b>${Number(r.pointsCost).toLocaleString('es-AR')} pts</b><button class="btn btn-red" type="button" style="padding:3px 9px;" onclick="deleteRewardV23('${escAttr(r.id)}')" aria-label="Borrar">✕</button></div>`).join('') : '<div class="pm-sub">Todavía no hay premios.</div>'}`;
    }
    function setRewardPct(v) { config.rewardPct = Number(v) || 4; saveData(KEYS.CONFIG, config); try { pushToCloud(); } catch (e) {} renderRewardsV23(); }
    function recalcRewards() {
      (rewards || []).forEach(r => { if (rewardIsStale(r)) { const p = products.find(x => String(x.code) === String(r.productCode)); r.pointsCost = pointsForCost(p.purchaseCost); r.cost = Number(p.purchaseCost); } });
      saveData(KEYS.REWARDS, rewards); try { pushToCloud(); } catch (e) {}
      renderRewardsV23(); showToast('✓ Puntos de los premios actualizados');
    }
    function deleteRewardV23(id) {
      const r = rewardById(id); if (!r) return;
      pasoConfirm({ title: `¿Borrar el premio "${r.title}"?`, text: 'Deja de aparecer para canjear.', okText: 'Sí, borrar', cancelText: 'No', danger: true,
        onOk: () => { const i = rewards.findIndex(x => String(x.id) === String(id)); if (i >= 0) rewards.splice(i, 1); saveData(KEYS.REWARDS, rewards); try { pushToCloud(); } catch (e) {} renderRewardsV23(); } });
    }
    let createCanjeSel = null;
    function openCreateCanje() {
      createCanjeSel = null;
      openPasoModal('createCanjeModal', '🎁 Crear canje', `
        <input class="input-ctrl" id="ccSearch" placeholder="🔍 Buscá o escaneá el producto" oninput="ccSearch()" onkeydown="if(event.key==='Enter'){event.preventDefault(); ccSearch(true);}" autocomplete="off"/>
        <div id="ccResults" style="margin-top:6px;"></div>
        <div id="ccCalc"></div>`, 460);
      setTimeout(() => document.getElementById('ccSearch')?.focus(), 60);
    }
    function ccSearch(enter) {
      const q = stripAccents(String(document.getElementById('ccSearch')?.value || '').trim());
      const box = document.getElementById('ccResults'); if (!box) return;
      if (q.length < 2) { box.innerHTML = ''; return; }
      const found = products.filter(p => p && !p.deleted && (String(p.code).toLowerCase() === q || stripAccents(String(p.name || '')).includes(q) || String(p.code).includes(q))).slice(0, 8);
      if (enter && found.length) { ccPick(found[0].code); return; }
      box.innerHTML = found.map(p => `<div class="cv-rw" style="cursor:pointer;" onclick="ccPick('${escAttr(p.code)}')"><span>${escapeHtml(p.name)}</span><span class="pm-sub">${Number(p.purchaseCost) ? 'costo ' + formatMoney(p.purchaseCost) : 'sin costo'}</span></div>`).join('') || '<div class="pm-sub">No encontré ese producto.</div>';
    }
    function ccPick(code) {
      const p = products.find(x => String(x.code) === String(code)); if (!p) return;
      createCanjeSel = p.code;
      document.getElementById('ccResults').innerHTML = '';
      document.getElementById('ccSearch').value = p.name;
      ccRender();
    }
    function ccRender() {
      const p = products.find(x => String(x.code) === String(createCanjeSel)); const box = document.getElementById('ccCalc'); if (!p || !box) return;
      const cost = Number(p.purchaseCost || 0);
      const pts = cost ? pointsForCost(cost) : 0;
      const per = Number(config.pesosPerPoint || 100);
      box.innerHTML = `
        <div class="cv-card" style="margin-top:10px;">
          <div class="cv-name">${escapeHtml(p.name)}</div>
          <label class="cv-rule"><span>Costo tuyo $</span><input class="input-ctrl" id="ccCost" type="number" min="1" value="${cost || ''}" placeholder="cargalo" style="width:120px;" oninput="ccCostChanged()"/></label>
          <label class="cv-rule"><span>Puntos</span><input class="input-ctrl" id="ccPts" type="number" min="10" step="10" value="${pts || ''}" style="width:120px;" oninput="ccPtsChanged()"/></label>
          <div class="pm-sub" id="ccSpend">${pts ? `= que gaste ${formatMoney(pts * per)} (devolvés el ${rewardPct()}%)` : 'Cargá el costo para calcular los puntos.'}</div>
          <button class="btn btn-green btn-lg" type="button" style="width:100%; margin-top:10px;" onclick="ccSave()">Guardar</button>
        </div>`;
    }
    function ccCostChanged() {
      const c = Number(document.getElementById('ccCost')?.value || 0);
      const pts = c > 0 ? pointsForCost(c) : 0;
      const pi = document.getElementById('ccPts'); if (pi) pi.value = pts || '';
      ccPtsChanged();
    }
    function ccPtsChanged() {
      const pts = Number(document.getElementById('ccPts')?.value || 0);
      const el = document.getElementById('ccSpend');
      if (el) el.textContent = pts ? `= que gaste ${formatMoney(pts * Number(config.pesosPerPoint || 100))}` : 'Cargá el costo para calcular los puntos.';
    }
    function ccSave() {
      const p = products.find(x => String(x.code) === String(createCanjeSel)); if (!p) return;
      const cost = Number(document.getElementById('ccCost')?.value || 0);
      const pts = Math.round(Number(document.getElementById('ccPts')?.value || 0));
      if (!cost || cost <= 0) { showToast('Cargá el costo del producto', true); return; }
      if (!pts || pts <= 0) { showToast('Poné los puntos', true); return; }
      if (Number(p.purchaseCost || 0) !== cost) { p.purchaseCost = cost; p.updatedAt = Date.now(); saveData(KEYS.PRODUCTS, products); }
      const auto = pts === pointsForCost(cost);
      const ex = (rewards || []).find(r => String(r.productCode) === String(p.code));
      if (ex) { ex.title = p.name; ex.pointsCost = pts; ex.cost = cost; ex.auto = auto; }
      else rewards.push({ id: 'rew_' + Date.now(), title: p.name, pointsCost: pts, productCode: p.code, cost, auto });
      saveData(KEYS.REWARDS, rewards); try { pushToCloud(); } catch (e) {}
      closePasoModal('createCanjeModal'); renderRewardsV23();
      showToast(`✓ ${p.name}: ${pts} pts`);
    }

    // Se dibuja al abrir la sección y cuando llegan datos nuevos.
    if (typeof switchAdminTab === 'function') {
      const _baseSwitchAdminTab29 = switchAdminTab;
      switchAdminTab = function (tabId, btn) {
        const r = _baseSwitchAdminTab29(tabId, btn);
        if (tabId === 'tabCustomers') { try { custV23Setup(); renderCustCards(); renderRewardsV23(); renderCustPrizeAlert(); } catch (e) { console.error(e); } }
        return r;
      };
    }
    function setupNameInputs() { addLastNameInput('regCustName', 'regCustLast', 'Nombre'); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupNameInputs); else setupNameInputs();

    // Si faltan los premios del mes: cartel amarillo chico arriba de todo, con "Cargar" que baja al recuadro.
    function renderCustPrizeAlert() {
      const host = document.getElementById('custPrizeAlert');
      if (!host) return;
      const ym = localYM(new Date());
      let complete = true;
      try { complete = prizesComplete(ym); } catch (e) {}
      host.innerHTML = complete ? '' : `<div class="cv-warn"><span>⚠️ Faltan los premios de ${escapeHtml(String(formatMonthLabelEs(ym)).split(' ')[0].toLowerCase())}</span><button class="btn btn-amber" type="button" onclick="document.getElementById('cvRaffle').scrollIntoView({behavior:'smooth'}); setTimeout(()=>document.getElementById('prize1Input')?.focus(),400)">Cargar</button></div>`;
    }

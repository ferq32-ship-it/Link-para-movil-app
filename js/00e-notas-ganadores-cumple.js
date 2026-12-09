    /* =========================================================
       NOTAS DEL DUEÑO, EFECTIVO PARA PROVEEDORES,
       GANADORES PARA LA CAJA Y REGALOS DE CUMPLEAÑOS
       ========================================================= */

    /* ---------- Notas del dueño para la cajera ---------- */
    const NOTES_KEY = 'paso_pos_notes_v1';
    let ownerNotes = loadData(NOTES_KEY, []);
    if (!Array.isArray(ownerNotes)) ownerNotes = [];

    function saveOwnerNotes() {
      // Se guardan las últimas 30: las vistas más viejas se descartan.
      if (ownerNotes.length > 30) {
        const sorted = ownerNotes.slice().sort((a, b) => Number(b.id) - Number(a.id));
        const keep = new Set(sorted.filter(n => !n.seenAt).map(n => n.id));
        sorted.filter(n => n.seenAt).slice(0, Math.max(0, 30 - keep.size)).forEach(n => keep.add(n.id));
        ownerNotes = ownerNotes.filter(n => keep.has(n.id));
      }
      saveData(NOTES_KEY, ownerNotes);
      pushToCloud();
      renderOwnerNotesEverywhere();
    }
    function pendingOwnerNotes() {
      return ownerNotes.filter(n => n && !n.seenAt).sort((a, b) => Number(a.id) - Number(b.id));
    }
    function sendOwnerNote() {
      const inp = document.getElementById('mobNoteInput');
      const text = String(inp ? inp.value : '').replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!text) { showToast('Escribí la nota para la caja', true); return; }
      const now = new Date();
      ownerNotes.push({ id: String(generateUniqueNumericId()), text, at: now.toISOString(), seenAt: null });
      if (inp) inp.value = '';
      saveOwnerNotes();
      showToast('📝 Nota enviada a la caja');
    }
    function deleteOwnerNote(id) {
      ownerNotes = ownerNotes.filter(n => String(n.id) !== String(id));
      saveOwnerNotes();
    }
    function markOwnerNoteSeen(id) {
      const n = ownerNotes.find(x => String(x.id) === String(id));
      if (!n || n.seenAt) return;
      n.seenAt = new Date().toISOString();
      saveOwnerNotes();
      notifyOwner('✅ La caja vio tu nota:\n"' + n.text + '"');
    }
    function hhmm(iso) {
      try { return new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }); } catch (e) { return ''; }
    }
    function dayHhmm(iso) {
      try {
        const d = new Date(iso);
        const same = localDateStamp(d) === localDateStamp();
        return (same ? 'hoy ' : d.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' }) + ' ') + hhmm(iso);
      } catch (e) { return ''; }
    }
    function renderCashierNotesBanner() {
      const host = document.getElementById('ownerNotesBanner');
      if (!host) return;
      const list = pendingOwnerNotes();
      if (!list.length) { host.innerHTML = ''; host.style.display = 'none'; return; }
      host.style.display = 'block';
      host.innerHTML = list.map(n => `
        <div style="display:flex; gap:10px; align-items:center; background:rgba(56,189,248,0.12); border:1px solid rgba(56,189,248,0.55); border-radius:12px; padding:10px 12px; margin-bottom:8px;">
          <span style="font-size:1.3rem;">📝</span>
          <div style="flex:1; min-width:0;">
            <div style="font-size:0.72rem; color:#7dd3fc; font-weight:700; text-transform:uppercase; letter-spacing:0.04em;">Nota del dueño · ${escapeHtml(dayHhmm(n.at))}</div>
            <div style="font-size:0.98rem; font-weight:700; color:#fff; line-height:1.35; overflow-wrap:anywhere;">${escapeHtml(n.text)}</div>
          </div>
          <button class="btn btn-green" type="button" onclick="markOwnerNoteSeen('${escAttr(String(n.id))}')" style="white-space:nowrap;">✓ Visto</button>
        </div>`).join('');
    }
    function renderMobileNotes() {
      const host = document.getElementById('mobNotesList');
      if (!host) return;
      const list = ownerNotes.slice().sort((a, b) => Number(b.id) - Number(a.id)).slice(0, 8);
      host.innerHTML = list.length ? list.map(n => `
        <div style="display:flex; gap:8px; align-items:flex-start; padding:7px 0; border-top:1px solid #27272a;">
          <div style="flex:1; min-width:0;">
            <div style="font-size:0.86rem; overflow-wrap:anywhere;">${escapeHtml(n.text)}</div>
            <div style="font-size:0.72rem; color:${n.seenAt ? '#34d399' : '#fbbf24'};">${n.seenAt ? '✓ Vista ' + escapeHtml(dayHhmm(n.seenAt)) : '⏳ Sin ver · enviada ' + escapeHtml(dayHhmm(n.at))}</div>
          </div>
          <button class="btn" type="button" onclick="deleteOwnerNote('${escAttr(String(n.id))}')" style="padding:3px 9px; font-size:0.74rem;" title="Borrar">✕</button>
        </div>`).join('') : '<div style="font-size:0.78rem; color:#71717a;">Todavía no mandaste notas.</div>';
    }
    function renderOwnerNotesEverywhere() {
      try { renderCashierNotesBanner(); } catch (e) {}
      try { renderMobileNotes(); } catch (e) {}
    }

    /* ---------- Efectivo para los proveedores que llegan hoy y mañana ---------- */
    function joinNames(list) {
      const n = list.map(x => x.supplier);
      return n.length <= 1 ? (n[0] || '') : n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1];
    }
    function cashPlanHtml() {
      const today = localDateStamp();
      const t = new Date();
      const tomorrow = localDateStamp(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1));
      const sent = purchaseOrders.filter(o => o && o.status === 'sent');
      const dueToday = sent.filter(o => !o.deliveryDate || o.deliveryDate <= today);
      const dueTomorrow = sent.filter(o => o.deliveryDate === tomorrow);
      if (!dueToday.length && !dueTomorrow.length) return '';
      const sumCash = list => list.reduce((a, o) => a + Math.max(0, Number(o.payCash || 0)), 0);
      let html = '<div style="background:rgba(52,211,153,0.08); border:1px solid rgba(52,211,153,0.45); border-radius:12px; padding:10px 12px; margin-bottom:12px; font-size:0.86rem; line-height:1.45;">';
      if (dueToday.length) {
        const need = sumCash(dueToday);
        const verb = dueToday.length === 1 ? 'Hoy llega ' : 'Hoy llegan ';
        if (need > 0) {
          html += `<div><strong>💵 ${verb}${escapeHtml(joinNames(dueToday))}: necesitás ${formatMoney(need)} en efectivo</strong></div>`;
          const cash = cashInDrawerNow();
          if (cash !== null) {
            html += cash >= need
              ? `<div style="color:#34d399;">En la caja hay ${formatMoney(cash)} → ✓ alcanza con lo de la caja</div>`
              : `<div style="color:#fbbf24;">En la caja hay ${formatMoney(cash)} → <strong>faltan ${formatMoney(need - cash)}</strong></div>`;
          }
        } else {
          html += `<div><strong>🚚 ${verb}${escapeHtml(joinNames(dueToday))}</strong> <span style="color:#a1a1aa;">(se paga por transferencia)</span></div>`;
        }
      }
      if (dueTomorrow.length) {
        const parts = dueTomorrow.map(o => escapeHtml(o.supplier) + (Number(o.payCash) > 0 ? ' · ' + formatMoney(o.payCash) : ' (transferencia)'));
        html += `<div style="color:#d4d4d8; margin-top:${dueToday.length ? 4 : 0}px;">📅 Mañana: ${parts.join(' · ')}</div>`;
      }
      return html + '</div>';
    }

    /* ---------- Ganadores para la cajera (avisar y entregar) ---------- */
    function placeText(p) { return p === 1 ? 'el 1.º puesto' : (p === 2 ? 'el 2.º puesto' : 'el 3.º puesto'); }
    function winnerMonthLabel(w) { try { return formatMonthLabelEs(w.ym); } catch (e) { return ''; } }
    // Premio del ganador: el que quedó guardado en el sorteo, o si estaba vacío, el que está cargado hoy para ese puesto.
    function winnerPrize(w) {
      let prize = String(w.prize || '').trim();
      if (!prize && typeof prizePlan === 'function') {
        const plan = prizePlan(w.ym);
        prize = String((w.kind === 'fidelidad' ? plan.fid : plan['p' + (w.place || 1)]) || '').trim();
      }
      return prize;
    }
    function winnerMessage(w) {
      const c = customers.find(x => String(x.dni) === String(w.dni));
      const first = String((c && c.firstName) || (c && c.name) || w.name || '').trim().split(/\s+/)[0] || '';
      const prize = winnerPrize(w);
      if (w.kind === 'fidelidad') {
        // v23: sin montos; los puntos salen de la plata gastada ÷ pesos por punto (como el ranking).
        let pts = Number(w.points || 0);
        try { const r = computeRankingForYearMonth(w.ym).find(x => String(x.dni) === String(w.dni)); if (r) pts = r.monthPoints; } catch (e) {}
        const l = [`¡Felicitaciones ${first || ''}! 🏆 Sos el cliente del mes de ${String(winnerMonthLabel(w)).split(' ')[0]} en Paso: sumaste ${Number(pts).toLocaleString('es-AR')} puntos con tus compras. ¡Gracias por confiar en nosotros!`];
        if (prize) l.push('', 'Tu premio: *' + prize.toLocaleUpperCase('es-AR') + '*');
        l.push('', 'Pasá a retirarlo con tu DNI. ¡Te esperamos!', 'Paso — Bebidas y Mini Market');
        return l.join('\n');
      }
      const lines = [
        (first ? `Buen día ${first}, ¡felicidades! ` : 'Buen día, ¡felicidades! ') + '🎉',
        '',
        `Saliste en ${placeText(w.place)} del sorteo de ${winnerMonthLabel(w)} del Club Paso.`
      ];
      if (prize) lines.push('', 'Ganaste:', '*' + prize.toLocaleUpperCase('es-AR') + '*');
      lines.push('', 'Pasá por el local con tu DNI a retirar tu premio. ¡Te esperamos!', 'Paso — Bebidas y Mini Market');
      return lines.join('\n');
    }
    function pendingPrizeWinners() {
      return clubWinnersList().filter(w => w && !w.delivered).sort((a, b) => String(a.ym).localeCompare(String(b.ym)) || (a.kind === b.kind ? a.place - b.place : (a.kind === 'sorteo' ? -1 : 1)));
    }
    function updateWinnersBadge() {
      const btn = document.getElementById('winnersPendingBtn');
      if (!btn) return;
      const n = pendingPrizeWinners().length;
      btn.style.display = n ? '' : 'none';
      const c = document.getElementById('winnersPendingCount'); if (c) c.textContent = String(n);
    }
    function openWinnersModal() {
      const list = pendingPrizeWinners();
      if (!list.length) { closePasoModal('winnersModal'); updateWinnersBadge(); return; }
      const medal = w => w.kind === 'fidelidad' ? '🏆' : (w.place === 1 ? '🥇' : (w.place === 2 ? '🥈' : '🥉'));
      const html = `<p style="font-size:.84rem;color:#a1a1aa;margin-bottom:10px;line-height:1.45;">Avisales por WhatsApp (se abre con el mensaje listo). Cuando vengan, <b>pediles el DNI</b> y tocá <b>Entregado</b>.</p>` +
        list.map(w => {
          const c = customers.find(x => String(x.dni) === String(w.dni));
          const phone = c && c.phone ? c.phone : '';
          const what = w.kind === 'fidelidad' ? 'Ranking ' + winnerMonthLabel(w) : 'Sorteo ' + winnerMonthLabel(w) + ' · ' + w.place + '.º';
          return `<div style="border-top:1px solid #27272a; padding:10px 0;">
            <div style="display:flex; justify-content:space-between; gap:8px; align-items:flex-start;">
              <div style="min-width:0;"><strong>${medal(w)} ${escapeHtml(w.name)}</strong> <span style="font-size:.78rem;color:#a1a1aa;">DNI ${escapeHtml(w.dni)}</span>
                <div style="font-size:.8rem;color:#d4d4d8;">${escapeHtml(what)}${winnerPrize(w) ? ' · <b>' + escapeHtml(winnerPrize(w)) + '</b>' : ''}</div>
                <div style="font-size:.76rem;color:#a1a1aa;">${phone ? escapeHtml(phone) : 'Sin teléfono cargado'}${w.notifiedAt ? ' · <span style="color:#34d399;">✓ Avisado ' + escapeHtml(dayHhmm(w.notifiedAt)) + '</span>' : ''}</div>
              </div>
            </div>
            <div style="display:flex; gap:8px; margin-top:8px;">
              ${phone ? `<button class="btn ${w.notifiedAt ? '' : 'btn-green'}" type="button" style="flex:1;" onclick="notifyPrizeWinner('${escAttr(w.id)}')">💬 ${w.notifiedAt ? 'Avisar de nuevo' : 'Avisar'}</button>` : ''}
              <button class="btn btn-amber" type="button" style="flex:1;" onclick="deliverPrize('${escAttr(w.id)}')">🎁 Entregado</button>
            </div>
          </div>`;
        }).join('');
      if (document.getElementById('winnersModal')) setPasoModalBody('winnersModal', html);
      else openPasoModal('winnersModal', '🏆 Ganadores del Club Paso', html, 520);
    }
    function notifyPrizeWinner(id) {
      const w = clubWinnersList().find(x => x.id === String(id));
      if (!w) return;
      const c = customers.find(x => String(x.dni) === String(w.dni));
      const phone = formatWhatsappPhoneAr(c && c.phone);
      if (!phone) { showToast('El teléfono de ' + w.name + ' no parece válido', true); return; }
      if (!winnerPrize(w) && !confirm('Todavía no está cargado qué ganó (Admin → Clientes y Puntos → premios). ¿Mandar el mensaje igual, sin decir el premio?')) return;
      window.open(waLink(phone, winnerMessage(w)), '_blank');
      w.notifiedAt = new Date().toISOString();
      saveClubWinners();
      if (document.getElementById('winnersModal')?.classList.contains('open')) openWinnersModal();
    }
    function deliverPrize(id) {
      const w = clubWinnersList().find(x => x.id === String(id));
      if (!w) return;
      if (!confirm('¿Verificaste el DNI de ' + w.name + ' (DNI ' + w.dni + ')? Se marca el premio como entregado.')) return;
      w.delivered = true;
      w.deliveredAt = new Date().toISOString();
      w.deliveredBy = 'Caja';
      saveClubWinners();
      notifyOwner('🎁 Premio entregado en la caja\n' + w.name + ' (DNI ' + w.dni + ')' + (winnerPrize(w) ? '\n' + winnerPrize(w) : '') + '\n' + (w.kind === 'fidelidad' ? 'Ranking ' : 'Sorteo ') + winnerMonthLabel(w));
      showToast('✓ Premio entregado a ' + w.name);
      openWinnersModal();
      updateWinnersBadge();
    }

    /* ---------- Cumpleaños: top de productos y regalo ---------- */
    const BDAY_GIFT_CAP_DEFAULT = 5000;
    function bdayGiftCap() {
      const v = Number(config.bdayGiftCap);
      return Number.isFinite(v) && v > 0 ? v : BDAY_GIFT_CAP_DEFAULT;
    }
    function customerTopProducts(c, n) {
      const ps = (c && c.productStats && typeof c.productStats === 'object') ? c.productStats : {};
      return Object.entries(ps)
        .map(([code, s]) => ({ code: String(code), name: (s && s.name) || code, qty: Number(s && s.qty || 0), times: Number(s && s.times || 0) }))
        .filter(x => x.qty > 0)
        .sort((a, b) => b.qty - a.qty || b.times - a.times)
        .slice(0, n || 5);
    }
    function findProductLoose(ref) {
      const r = String(ref || '').trim().toLowerCase();
      if (!r) return null;
      return products.find(p => String(p.code).toLowerCase() === r) || products.find(p => String(p.name || '').toLowerCase() === r) || null;
    }
    function hasActiveBatches(code) {
      try { return productBatches.some(b => String(b.productCode) === String(code) && !b.discarded && Number(b.qty || 0) - Number(b.sold || 0) > 0); } catch (e) { return false; }
    }
    // Opciones de regalo: sus 2 productos más comprados que entren en el tope y tengan stock, más la opción fija.
    function birthdayGiftOptions(c) {
      const cap = bdayGiftCap();
      const out = [];
      customerTopProducts(c, 30).forEach(t => {
        if (out.length >= 2) return;
        const p = products.find(x => String(x.code) === t.code);
        if (!p || Number(p.stock || 0) <= 0 || Number(p.price || 0) > cap || hasActiveBatches(p.code)) return;
        out.push(p);
      });
      const fixed = findProductLoose(config.bdayGiftFixed);
      if (fixed && Number(fixed.stock || 0) > 0 && !out.some(p => p.code === fixed.code)) out.push(fixed);
      return out;
    }
    function isBirthdayToday(c) {
      try { return Boolean(c && c.birthday && isBirthdayNear(c.birthday, 0).isToday); } catch (e) { return false; }
    }
    function qualifiesForBirthdayGift(c) {
      if (!c || !isBirthdayToday(c)) return false;
      if (Number(c.bdayGiftYear || 0) === new Date().getFullYear()) return false;
      const min = Number(config.birthdayMinMonthlySpend || 30000);
      const st = getCustomerStatsAndTop3(c.dni);
      return st.avgMonthlySpend >= min || st.currentMonthSpend >= min;
    }
    let bdayOfferShownFor = '';
    function maybeOfferBirthdayGift(dni) {
      const c = customers.find(x => String(x.dni) === String(dni));
      if (!qualifiesForBirthdayGift(c)) return false;
      const opts = birthdayGiftOptions(c);
      if (!opts.length) return false;
      const first = String(c.name || '').trim().split(/\s+/)[0] || c.name;
      const html = `<div style="text-align:center;">
          <div style="font-size:2.4rem;">🎂</div>
          <div style="font-size:1.15rem; font-weight:800; margin:4px 0 2px;">¡Hoy es el cumpleaños de ${escapeHtml(first)}!</div>
          <div style="font-size:.86rem; color:#a1a1aa; margin-bottom:14px;">Tiene un regalo del local. Que elija uno:</div>
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${opts.map(p => `<button class="btn btn-green btn-lg" type="button" onclick="giveBirthdayGift('${escAttr(String(c.dni))}','${escAttr(String(p.code))}')">🎁 ${escapeHtml(p.name)}</button>`).join('')}
            <button class="btn" type="button" onclick="closePasoModal('bdayGiftModal'); focusScanner();">Ahora no</button>
          </div>
        </div>`;
      bdayOfferShownFor = String(c.dni);
      openPasoModal('bdayGiftModal', '🎂 Cumpleaños', html, 420);
      return true;
    }
    function giveBirthdayGift(dni, code) {
      const c = customers.find(x => String(x.dni) === String(dni));
      const p = products.find(x => String(x.code) === String(code));
      if (!c || !p) return;
      if (Number(c.bdayGiftYear || 0) === new Date().getFullYear()) { showToast('A ' + c.name + ' ya se le dio su regalo este año', true); closePasoModal('bdayGiftModal'); return; }
      if (Number(p.stock || 0) <= 0) { showToast('No hay stock de ' + p.name, true); return; }
      const now = new Date();
      p.stock = Math.max(0, Number(p.stock || 0) - 1);
      p.updatedAt = Date.now();
      recordStockMovement(p.code, -1, 'regalo de cumpleaños');
      sales.unshift({
        id: generateUniqueNumericId(),
        entryType: 'GIFT',
        isoDate: now.toISOString(),
        dateStr: now.toLocaleDateString('es-AR'),
        timeStr: now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        items: [{ code: p.code, name: p.name, price: 0, qty: 1, listPrice: Number(p.price || 0) }],
        total: 0, cashAmount: 0, qrAmount: 0,
        paymentMethod: 'Regalo',
        customerDni: c.dni, customerName: c.name,
        giftReason: 'cumpleaños'
      });
      c.bdayGiftYear = now.getFullYear();
      c.bdayGiftAt = now.toISOString();
      c.bdayGiftProduct = p.name;
      saveData(KEYS.PRODUCTS, products);
      saveData(KEYS.SALES, sales);
      saveData(KEYS.CUSTOMERS, customers);
      recordAuditEvent('REGALO_CUMPLE', `Se le regaló a ${c.name} ${p.name} por su cumpleaños`, 0);
      pushToCloud();
      closePasoModal('bdayGiftModal');
      notifyOwner(`🎁 Regalo de cumpleaños\nSe le regaló a ${c.name} (DNI ${c.dni}) ${p.name}.`);
      showToast('🎁 Regalo entregado: ' + p.name);
      try { renderLowStockIndicators(); } catch (e) {}
      try { if (typeof renderSales === 'function' && document.getElementById('adminModal')?.classList.contains('open')) renderSales(activeSalesFilter || 'shift'); } catch (e) {}
      try { focusScanner(); } catch (e) {}
    }
    // Aviso al dueño un día antes del cumpleaños de los socios que cumplen el consumo mínimo.
    function runBirthdayNotices() {
      if (!(config.tgBotToken || '').trim()) return 0;
      const t = new Date();
      const tomorrow = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
      const dd = String(tomorrow.getDate()).padStart(2, '0'), mm = String(tomorrow.getMonth() + 1).padStart(2, '0');
      const min = Number(config.birthdayMinMonthlySpend || 30000);
      const year = tomorrow.getFullYear();
      const list = [];
      customers.forEach(c => {
        if (!c || !c.birthday) return;
        const norm = normalizeBirthdayDDMM(c.birthday);
        if (norm !== dd + '/' + mm) return;
        if (Number(c.bdayNoticeYear || 0) === year) return;
        const st = getCustomerStatsAndTop3(c.dni);
        if (st.avgMonthlySpend < min && st.currentMonthSpend < min) return;
        c.bdayNoticeYear = year;
        list.push({ c, st });
      });
      if (!list.length) return 0;
      saveData(KEYS.CUSTOMERS, customers);
      pushToCloud();
      list.forEach(({ c, st }) => {
        const top = customerTopProducts(c, 2).map(x => x.name);
        const opts = birthdayGiftOptions(c).map(p => p.name);
        notifyOwner(`🎂 Mañana cumple ${c.name} (gasta ~${formatMoney(Math.max(st.avgMonthlySpend, st.currentMonthSpend))}/mes).` +
          (top.length ? `\nLo que más compra: ${top.join(', ')}.` : '') +
          (opts.length ? `\nEn la caja va a poder elegir: ${opts.join(', ')}.` : ''));
      });
      return list.length;
    }
    setTimeout(() => { try { runBirthdayNotices(); } catch (e) {} }, 15000);
    setInterval(() => { try { runBirthdayNotices(); } catch (e) {} }, 3600000);

    function saveBirthdayGiftConfig() {
      const cap = Number(document.getElementById('bdayGiftCapInput')?.value || 0);
      const fixedRef = String(document.getElementById('bdayGiftFixedInput')?.value || '').trim();
      if (fixedRef && !findProductLoose(fixedRef)) { showToast('No encontré el producto "' + fixedRef + '". Poné el código o el nombre exacto.', true); return; }
      config.bdayGiftCap = cap > 0 ? cap : BDAY_GIFT_CAP_DEFAULT;
      const fp = findProductLoose(fixedRef);
      config.bdayGiftFixed = fp ? String(fp.code) : '';
      saveData(KEYS.CONFIG, config);
      pushToCloud();
      fillBirthdayGiftInputs();
      showToast('✓ Regalo de cumpleaños: tope ' + formatMoney(config.bdayGiftCap) + (fp ? ' · opción fija: ' + fp.name : ''));
    }
    function fillBirthdayGiftInputs() {
      const a = document.getElementById('bdayGiftCapInput'); if (a) a.value = bdayGiftCap();
      const b = document.getElementById('bdayGiftFixedInput');
      if (b) { const p = findProductLoose(config.bdayGiftFixed); b.value = p ? p.name : ''; }
    }

    setInterval(() => { try { renderCashierNotesBanner(); updateWinnersBadge(); } catch (e) {} }, 3000);
    setTimeout(() => { try { renderOwnerNotesEverywhere(); updateWinnersBadge(); } catch (e) {} }, 1200);

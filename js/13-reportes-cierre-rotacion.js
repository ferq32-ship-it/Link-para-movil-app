    /* =========================================================
       SALES REPORT, SHIFT CLOSE, AUDIT & ROTATION
       ========================================================= */
    // "Último cierre": lo que se vendió entre el anteúltimo y el último cierre de turno (incluye ese cierre).
    function lastCloseRange() {
      const closes = sales.filter(s => s && s.entryType === 'SHIFT_CLOSE').map(s => Number(s.id || 0)).sort((a, b) => b - a);
      return { to: closes[0] || 0, from: closes[1] || 0 };
    }
    function inLastClose(s) {
      const r = lastCloseRange();
      const id = Number(s.id || 0);
      return r.to > 0 && id > r.from && id <= r.to;
    }
    function filterSalesByPeriod(period) {
      const now = new Date();
      const todayStr = now.toLocaleDateString('es-AR');
      const ymNow = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const cutoff7d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();

      return sales.filter(s => {
        if (s.entryType === 'GIFT') return false;   // los regalos no son ventas (se ven aparte en el historial)
        if (period === 'lastclose') return inLastClose(s);
        if (s.entryType === 'SHIFT_CLOSE') {
          if (period === 'shift') return false;
          if (period === 'today') return s.dateStr === todayStr;
          if (period === 'week') return new Date(s.isoDate).getTime() >= cutoff7d;
          if (period === 'month') return localYM(s.isoDate) === ymNow;
          return true;
        }
        if (period === 'shift') return Number(s.id || 0) > shiftCutoffId;
        if (period === 'today') return s.dateStr === todayStr;
        if (period === 'week') return new Date(s.isoDate).getTime() >= cutoff7d;
        if (period === 'month') return localYM(s.isoDate) === ymNow;
        return true;
      });
    }

    function getHistoryEntriesForPeriod(period) {
      const now = new Date();
      const todayStr = now.toLocaleDateString('es-AR');
      const daysMs = period === 'month' ? 30 * 86400000 : 7 * 86400000;
      const cutoff = now.getTime() - daysMs;

      return sales.filter(s => {
        if (period === 'lastclose') return inLastClose(s);
        if (period === 'shift') return Number(s.id || 0) > shiftCutoffId;
        if (period === 'today') return s.dateStr === todayStr;
        if (period === 'week' || period === 'month') return new Date(s.isoDate).getTime() >= cutoff;
        return true;
      });
    }

    let activeSalesFilter = 'shift';

    function renderSales(filter) {
      activeSalesFilter = filter || activeSalesFilter || 'shift';
      ['filterShift', 'filterToday', 'filterWeek', 'filterMonth', 'filterAll'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.remove('btn-white');
      });
      if (activeSalesFilter === 'shift') document.getElementById('filterShift')?.classList.add('btn-white');
      if (activeSalesFilter === 'today') document.getElementById('filterToday')?.classList.add('btn-white');
      if (activeSalesFilter === 'week') document.getElementById('filterWeek')?.classList.add('btn-white');
      if (activeSalesFilter === 'month') document.getElementById('filterMonth')?.classList.add('btn-white');
      if (activeSalesFilter === 'all') document.getElementById('filterAll')?.classList.add('btn-white');
      const periodSel = document.getElementById('salesPeriodSelect');
      if (periodSel && periodSel.value !== activeSalesFilter) periodSel.value = activeSalesFilter;

      const rawPeriodRows = filterSalesByPeriod(activeSalesFilter);
      const salesOnly = rawPeriodRows.filter(s => !s.entryType);
      const historyRows = activeSalesFilter === 'shift'
        ? getHistoryEntriesForPeriod('shift').filter(s => s.entryType !== 'SHIFT_CLOSE')
        : getHistoryEntriesForPeriod(activeSalesFilter);

      let sumTotal = 0, sumCash = 0, sumQr = 0;
      salesOnly.forEach(s => {
        sumTotal += Number(s.total || 0);
        if (s.paymentMethod === 'Efectivo') {
          sumCash += Number(s.total || 0);
        } else if (s.paymentMethod === 'Mixto') {
          sumCash += Number(s.cashAmount || 0);
          sumQr += Number(s.qrAmount || 0);
        } else {
          sumQr += Number(s.total || 0);
        }
      });

      const tbody = document.getElementById('adminSalesBody');
      tbody.innerHTML = '';

      historyRows.forEach(s => {
        const tr = document.createElement('tr');
        if (s.entryType === 'SHIFT_CLOSE') {
          tr.style.background = 'rgba(245, 158, 11, 0.14)';
          tr.style.borderLeft = '4px solid #f59e0b';
          const whoBadge = s.closedBy ? `<span class="badge badge-pts" style="margin-left:6px;">👤 ${escapeHtml(s.closedBy)}</span>` : '';
          const noteHtml = s.note ? `<div style="margin-top:4px; padding:4px 8px; background:rgba(255,255,255,0.06); border-radius:6px; color:#fde68a; font-size:0.83rem;">📝 <strong>Aclaración:</strong> ${escapeHtml(s.note)}</div>` : '';

          // Fallback for older SHIFT_CLOSE entries that didn't store outflows array: find cashOutflows belonging to that shift window
          let outsList = Array.isArray(s.outflows) ? s.outflows : null;
          if (!outsList) {
            const closeTs = Number(s.id || 0);
            const prevCloses = sales
              .filter(x => x.entryType === 'SHIFT_CLOSE' && Number(x.id || 0) < closeTs)
              .map(x => Number(x.id || 0));
            const prevCutoff = prevCloses.length > 0 ? Math.max(...prevCloses) : 0;
            outsList = cashOutflows.filter(o => {
              const oId = Number(o.id || 0);
              return oId > prevCutoff && oId <= closeTs;
            });
          }

          let outflowsHtml = '';
          if (outsList && outsList.length > 0) {
            const sumOuts = outsList.reduce((acc, o) => acc + Number(o.amount || 0), 0);
            const itemsLines = outsList.map(o =>
              `<div style="display:flex; justify-content:space-between; gap:10px; padding:2px 0; border-bottom:1px dashed rgba(239,68,68,0.25);">
                <span>• <strong>${escapeHtmlLite(o.reason)}</strong> <span style="color:#a1a1aa; font-size:0.76rem;">(${o.timeStr ? o.timeStr + ' · ' : ''}por ${escapeHtmlLite(o.by || '—')})</span></span>
                <strong style="color:#fca5a5; white-space:nowrap;">- ${formatMoney(o.amount)}</strong>
              </div>`
            ).join('');
            outflowsHtml = `
              <div style="margin-top:6px; padding:6px 9px; background:rgba(239,68,68,0.12); border:1px solid rgba(239,68,68,0.35); border-radius:7px; font-size:0.82rem;">
                <div style="color:#fca5a5; font-weight:700; margin-bottom:3px;">💸 Retiros / Gastos del turno (${outsList.length} · Total: - ${formatMoney(sumOuts)}):</div>
                ${itemsLines}
              </div>
            `;
          }

          tr.innerHTML = `
            <td>${s.dateStr}</td>
            <td style="font-variant-numeric:tabular-nums;">${s.timeStr}</td>
            <td>
              <strong style="color:#fbbf24;">🧾 CIERRE DE TURNO</strong>${whoBadge}
              <div style="font-size:0.84rem; margin-top:2px;">Sistema Ef.: ${formatMoney(s.systemCash)} · Contado: <strong>${formatMoney(s.countedCash)}</strong> · Dif.: <strong>${s.diffText}</strong></div>
              ${outflowsHtml}
              ${noteHtml}
            </td>
            <td>${s.closedBy ? `<strong style="color:#fde68a;">${escapeHtml(s.closedBy)}</strong>` : `<span style="color:#71717a;">—</span>`}</td>
            <td><span class="badge badge-pts">Cierre de Turno</span></td>
            <td style="font-weight:800; color:#fbbf24;">${formatMoney(s.countedCash)}</td>
          `;
          tbody.appendChild(tr);
          return;
        }

        if (s.entryType === 'GIFT') {
          // Regalo de cumpleaños: resaltado en verde flúor, a $0, no suma a las ventas ni a la caja.
          tr.style.background = 'rgba(57, 255, 20, 0.16)';
          tr.style.borderLeft = '4px solid #39ff14';
          const giftNames = (s.items || []).map(i => escapeHtml(i.name)).join(', ');
          tr.innerHTML = `
            <td>${s.dateStr}</td>
            <td style="font-variant-numeric:tabular-nums;">${s.timeStr}</td>
            <td><strong style="color:#39ff14;">🎁 REGALO DE CUMPLEAÑOS</strong><div style="font-size:0.86rem; margin-top:2px;">Se le regaló a ${escapeHtml(s.customerName || 'un socio')} ${giftNames} por su cumpleaños.</div></td>
            <td>${s.customerName ? `<span class="badge badge-pts">${escapeHtml(s.customerName)}</span>` : '—'}</td>
            <td><span class="badge" style="background:rgba(57,255,20,0.18); color:#39ff14; border:1px solid #39ff14;">Regalo</span></td>
            <td style="font-weight:800; color:#39ff14;">$ 0</td>
          `;
          tbody.appendChild(tr);
          return;
        }
        const itemsSummary = (s.items || []).map(i => `${i.qty}x ${escapeHtml(i.name)}`).join(', ');
        let badgeHtml = '';
        if (s.paymentMethod === 'Efectivo') {
          badgeHtml = `<span class="badge badge-cash">Efectivo</span>`;
        } else if (s.paymentMethod === 'Mixto') {
          badgeHtml = `<span class="badge badge-mix">Mixto (${formatMoney(s.cashAmount)} Ef. + ${formatMoney(s.qrAmount)} QR)</span>`;
        } else if (s.paymentMethod === 'Tarjeta') {
          badgeHtml = `<span class="badge badge-qr">💳 Tarjeta</span>`;
        } else {
          badgeHtml = `<span class="badge badge-qr">Transferencia / QR</span>`;
        }
        if (s.mpManual) badgeHtml += ` <span class="badge badge-low" title="Mercado Pago no lo confirmó: se confirmó a mano">a mano</span>`;

        const custCell = s.customerName
          ? `<span class="badge badge-pts">${escapeHtml(s.customerName)} (+${s.pointsEarned || 0} pts)</span>`
          : `<span style="color:#71717a;">—</span>`;

        tr.innerHTML = `
          <td>${s.dateStr}</td>
          <td style="font-variant-numeric:tabular-nums;">${s.timeStr}${s.device ? `<div style="font-size:0.7rem; color:#71717a;">${escapeHtml(s.device)}</div>` : ''}</td>
          <td>${s.voidOf ? '<span class="badge badge-low">↩ ANULACIÓN</span> ' : ''}${s.voidedBy ? '<span class="badge badge-low">ANULADA</span> ' : ''}${itemsSummary}${s.voidReason ? `<div style="font-size:0.78rem;color:#fca5a5;">Motivo: ${escapeHtml(s.voidReason)}</div>` : ''}${(!s.voidOf && !s.voidedBy) ? `<div style="margin-top:4px;"><button class="btn" style="padding:3px 8px;font-size:0.72rem;" onclick="voidSale('${escAttr(String(s.id))}')">↩ Anular venta</button></div>` : ''}</td>
          <td>${custCell}</td>
          <td>${badgeHtml}</td>
          <td style="font-weight:700;">${formatMoney(s.total)}</td>
        `;
        tbody.appendChild(tr);
      });

      let countShown = salesOnly.filter(s => !s.voidOf && !s.voidedBy).length;
      // Semana, mes y todo el historial: los totales salen del historial diario, que no se recorta.
      let periodNote = '';
      try {
        const agg = periodTotalsFromDaily(activeSalesFilter);
        if (agg) {
          sumTotal = agg.tot; sumCash = agg.cash; sumQr = agg.qr; countShown = agg.tk;
          const oldestLocal = salesOnly.reduce((m, s) => (s.isoDate && (!m || s.isoDate < m) ? s.isoDate : m), null);
          if (agg.firstDay && oldestLocal && localDateStamp(oldestLocal) > agg.firstDay) {
            periodNote = 'Los totales incluyen todo el período. La lista muestra el detalle desde el ' + new Date(oldestLocal).toLocaleDateString('es-AR') + ' (lo anterior queda resumido por día en el Resumen del negocio).';
          }
        }
      } catch (e) {}
      const noteEl = document.getElementById('salesPeriodNote');
      if (noteEl) { noteEl.textContent = periodNote; noteEl.style.display = periodNote ? 'block' : 'none'; }
      document.getElementById('statTotal').textContent = formatMoney(sumTotal);
      document.getElementById('statCash').textContent = formatMoney(sumCash);
      document.getElementById('statQr').textContent = formatMoney(sumQr);
      document.getElementById('statCount').textContent = countShown;
      try { updateOpenShiftCard(); } catch (e) {}

      const filteredAudits = filterAuditLogsByPeriod(activeSalesFilter);
      const auditBody = document.getElementById('adminAuditBody');
      if (auditBody) {
        auditBody.innerHTML = filteredAudits.length === 0
          ? `<tr><td colspan="4" style="text-align:center; color:#71717a; padding:16px;">Sin ítems quitados ni compras canceladas en este período.</td></tr>`
          : filteredAudits.slice(0, 40).map(a => `
            <tr>
              <td style="font-size:0.82rem; color:#a1a1aa;">${a.dateStr} ${a.timeStr}</td>
              <td><span class="badge badge-low">${escapeHtml(a.kind)}</span></td>
              <td>${escapeHtml(a.detail)}</td>
              <td style="font-weight:700;">${formatMoney(a.amount)}</td>
            </tr>
          `).join('');
      }
    }

    let currentShiftSystemCash = 0;
    let currentShiftSystemQr = 0;
    let currentShiftCount = 0;
    let currentShiftTotal = 0;

    function getShiftCashOutflows() {
      return cashOutflows.filter(c => Number(c.id || 0) > shiftCutoffId);
    }

    let shiftFullSummaryHtml = '';
    let shiftBlindRevealed = true;
    const BLIND_REVEAL_KEY = 'paso_blind_close_v1';
    function blindRevealSaved() {
      try {
        const r = JSON.parse(localStorage.getItem(BLIND_REVEAL_KEY) || 'null');
        return r && Number(r.cut) === Number(shiftCutoffId || 0) ? r : null;
      } catch (e) { return null; }
    }
    function setShiftCountLocked(lock) {
      ['shiftCountedCash', 'shiftFloatInput'].forEach(id => { const el = document.getElementById(id); if (el) { el.readOnly = !!lock; el.style.opacity = lock ? '0.75' : ''; } });
    }
    // Muestra el resultado del cierre a ciegas. Lo contado queda fijo (no se puede corregir mirando el esperado).
    function revealShiftResult(fromSaved) {
      const raw = String(document.getElementById('shiftCountedCash')?.value || '').trim();
      if (raw === '') { showToast('Primero escribí el efectivo que contaste en el cajón', true); document.getElementById('shiftCountedCash')?.focus(); return; }
      const counted = Number(raw) || 0;
      shiftBlindRevealed = true;
      setShiftCountLocked(true);
      document.getElementById('shiftSummaryBox').innerHTML = shiftFullSummaryHtml;
      onShiftFloatChange();
      if (!fromSaved) {
        try { localStorage.setItem(BLIND_REVEAL_KEY, JSON.stringify({ cut: Number(shiftCutoffId || 0), counted, at: Date.now() })); } catch (e) {}
        recordAuditEvent('CIERRE_CONTADO', 'Efectivo contado al cerrar (a ciegas)', counted, { expected: currentShiftSystemCash, counted, diff: counted - currentShiftSystemCash });
        try { pushToCloud(); } catch (e) {}
      }
    }

    function openShiftCloseModal() {
      const shiftSales = filterSalesByPeriod('shift');
      const shiftOuts = getShiftCashOutflows();
      const totalOutflows = shiftOuts.reduce((acc, o) => acc + Number(o.amount || 0), 0);

      let grossCash = 0, sysQr = 0, sysTotal = 0;
      shiftSales.forEach(s => {
        sysTotal += Number(s.total || 0);
        if (s.paymentMethod === 'Efectivo') grossCash += Number(s.total || 0);
        else if (s.paymentMethod === 'Mixto') {
          grossCash += Number(s.cashAmount || 0);
          sysQr += Number(s.qrAmount || 0);
        } else sysQr += Number(s.total || 0);
      });
      const openingFloat = getShiftFloat();
      currentShiftGrossCash = grossCash;
      currentShiftOutTotal = totalOutflows;
      const expectedCashInDrawer = openingFloat + grossCash - totalOutflows;
      currentShiftSystemCash = expectedCashInDrawer;
      currentShiftSystemQr = sysQr;
      currentShiftCount = shiftSales.filter(s => !s.voidOf && !s.voidedBy).length;
      currentShiftTotal = sysTotal;

      const modalOutsDetailHtml = shiftOuts.length > 0
        ? `<div style="margin:4px 0 6px; padding:6px 8px; background:rgba(239,68,68,0.1); border:1px solid rgba(239,68,68,0.3); border-radius:7px; font-size:0.8rem;">
            ${shiftOuts.map(o => `<div style="display:flex; justify-content:space-between; gap:8px; color:#fecaca;"><span>• ${escapeHtmlLite(o.reason)} (${escapeHtmlLite(o.by)})</span><strong>- ${formatMoney(o.amount)}</strong></div>`).join('')}
          </div>`
        : '';

      shiftFullSummaryHtml = `
        <div style="display:flex; justify-content:space-between; margin-bottom:5px;"><span>Ventas del turno actual (${currentShiftCount}):</span><strong>${formatMoney(sysTotal)}</strong></div>
        <div style="display:flex; justify-content:space-between; margin-bottom:5px; color:#a1a1aa;"><span>Fondo inicial de caja (cambio):</span><strong id="shiftFloatLineValue">${formatMoney(openingFloat)}</strong></div>
        <div style="display:flex; justify-content:space-between; margin-bottom:5px; color:#34d399;"><span>Efectivo cobrado en ventas:</span><strong>${formatMoney(grossCash)}</strong></div>
        <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#fca5a5;"><span>Retiros / Gastos anotados (${shiftOuts.length}):</span><strong>- ${formatMoney(totalOutflows)}</strong></div>
        ${modalOutsDetailHtml}
        <div style="display:flex; justify-content:space-between; margin-bottom:5px; padding-top:5px; border-top:1px solid #27272a; color:#fbbf24;"><span>Efectivo esperado en cajón:</span><strong id="shiftExpectedCashValue">${formatMoney(expectedCashInDrawer)}</strong></div>
        <div style="display:flex; justify-content:space-between; color:#38bdf8;"><span>QR / Transferencia según sistema:</span><strong>${formatMoney(sysQr)}</strong></div>
      `;
      document.getElementById('shiftClosedByInput').value = '';
      document.getElementById('shiftFloatInput').value = openingFloat || '';
      document.getElementById('shiftNextFloatInput').value = '';
      document.getElementById('shiftNoteInput').value = '';
      document.getElementById('shiftCountedCash').value = '';
      document.getElementById('shiftDiffResult').textContent = 'Ingresá el efectivo contado para ver la diferencia.';
      // Cierre a ciegas: primero se cuenta y recién después se ve cuánto debería haber.
      const blind = typeof blindCloseOn === 'function' && blindCloseOn();
      shiftBlindRevealed = !blind;
      setShiftCountLocked(false);
      if (blind) {
        document.getElementById('shiftSummaryBox').innerHTML = `
          <div style="display:flex; justify-content:space-between; margin-bottom:5px; color:#a1a1aa;"><span>Fondo inicial de caja (cambio):</span><strong id="shiftFloatLineValue">${formatMoney(openingFloat)}</strong></div>
          <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#fca5a5;"><span>Retiros / Gastos anotados (${shiftOuts.length}):</span><strong>- ${formatMoney(totalOutflows)}</strong></div>
          ${modalOutsDetailHtml}
          <div style="margin-top:6px; color:#fbbf24; font-size:0.84rem;">🔒 Contá todo el efectivo del cajón, escribilo abajo y tocá <b>Ver resultado</b>. Recién ahí la caja muestra si da justo.</div>`;
        const res = document.getElementById('shiftDiffResult');
        res.style.color = '#a1a1aa';
        res.innerHTML = '<button class="btn btn-amber" type="button" onclick="revealShiftResult()">🔓 Ver resultado</button>';
        const prev = blindRevealSaved();
        if (prev) { document.getElementById('shiftCountedCash').value = prev.counted; revealShiftResult(true); }
      } else {
        document.getElementById('shiftSummaryBox').innerHTML = shiftFullSummaryHtml;
      }
      document.getElementById('shiftCloseModal').classList.add('open');
      setTimeout(() => document.getElementById('shiftClosedByInput')?.focus(), 80);
    }

    function calcShiftDiff() {
      if (!shiftBlindRevealed) return;
      const counted = Number(document.getElementById('shiftCountedCash')?.value || 0);
      const diff = counted - currentShiftSystemCash;
      const resEl = document.getElementById('shiftDiffResult');
      if (diff === 0) {
        resEl.style.color = '#34d399';
        resEl.textContent = '✓ Efectivo exacto: coincide con el sistema.';
      } else if (diff > 0) {
        resEl.style.color = '#fbbf24';
        resEl.textContent = `Sobrante de caja: +${formatMoney(diff)}`;
      } else {
        resEl.style.color = '#fca5a5';
        resEl.textContent = `Faltante de caja: -${formatMoney(Math.abs(diff))}`;
      }
    }

    function confirmShiftClose() {
      const closedBy = (document.getElementById('shiftClosedByInput')?.value || '').trim();
      if (!closedBy) {
        showToast('Escribí el nombre de quién cierra el turno', true);
        document.getElementById('shiftClosedByInput')?.focus();
        return;
      }
      if (!shiftBlindRevealed) {
        if (String(document.getElementById('shiftCountedCash')?.value || '').trim() === '') { showToast('Escribí el efectivo que contaste en el cajón', true); return; }
        revealShiftResult();
        showToast('Mirá el resultado y tocá Confirmar de nuevo para cerrar el turno.');
        return;
      }
      const note = (document.getElementById('shiftNoteInput')?.value || '').trim();
      const openingFloat = Math.max(0, Number(document.getElementById('shiftFloatInput')?.value || 0));
      const nextFloatRaw = String(document.getElementById('shiftNextFloatInput')?.value ?? '').trim();
      const nextFloat = nextFloatRaw === '' ? openingFloat : Math.max(0, Number(nextFloatRaw) || 0);
      const counted = Number(document.getElementById('shiftCountedCash')?.value || 0);
      const diff = counted - currentShiftSystemCash;
      const diffText = diff === 0 ? '$ 0 (Exacto)' : (diff > 0 ? `+${formatMoney(diff)}` : `-${formatMoney(Math.abs(diff))}`);
      const now = new Date();
      const closeId = generateUniqueNumericId();

      const shiftOutsSnapshot = getShiftCashOutflows().map(o => ({
        id: o.id,
        timeStr: o.timeStr || '',
        reason: o.reason || '',
        by: o.by || '',
        amount: Number(o.amount || 0)
      }));
      const totalOutflowsSnapshot = shiftOutsSnapshot.reduce((acc, o) => acc + o.amount, 0);

      const closeEntry = {
        id: closeId,
        entryType: 'SHIFT_CLOSE',
        isoDate: now.toISOString(),
        dateStr: now.toLocaleDateString('es-AR'),
        timeStr: now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        closedBy,
        note,
        systemCash: currentShiftSystemCash,
        systemQr: currentShiftSystemQr,
        countedCash: counted,
        diff,
        diffText,
        outflows: shiftOutsSnapshot,
        totalOutflows: totalOutflowsSnapshot,
        total: counted,
        openingFloat,
        nextFloat
      };

      sales.unshift(closeEntry);
      shiftCutoffId = Math.max(Number(shiftCutoffId || 0), Number(closeId));
      localStorage.setItem(SHIFT_CUTOFF_KEY, String(shiftCutoffId));
      saveData(KEYS.SALES, sales);
      saveData(KEYS.CASHOUTS, cashOutflows);
      try { postShiftCloseTasks(closeEntry, { count: currentShiftCount, total: currentShiftTotal, qr: currentShiftSystemQr, openingFloat, nextFloat }); } catch (e) { console.error('Tareas de cierre:', e); }

      // Reiniciar inmediatamente los acumuladores del turno en la interfaz local.
      currentShiftSystemCash = 0;
      currentShiftSystemQr = 0;
      currentShiftCount = 0;
      currentShiftTotal = 0;
      renderShiftCashOutList();
      refreshAllActiveViews();
      if (document.getElementById('adminModal')?.classList.contains('open')) {
        renderSales(activeSalesFilter || 'shift');
      }
      closeModal('shiftCloseModal');
      showToast(`✓ Cierre de turno por ${closedBy} registrado · Turno actual en $ 0`);
      pushToCloud();
      focusScanner();
    }

    let currentRestockRows = [];

    function restockEscape(value) {
      return escapeHtml(value);
    }

    function buildRestockRecommendations() {
      const historyDays = Number(document.getElementById('restockCoverageDays')?.value || 30);
      const agg = aggregateSales(historyDays);
      const span = agg.span;
      const rates = restockRates(historyDays);
      const rows = products.map(p => {
        const a = agg.map[String(p.code)];
        const qty28 = a ? Math.max(0, a.qty) : 0;
        const avgDaily = Number(rates[String(p.code)] || 0);
        const stock = Math.max(0, Number(p.stock || 0));
        const minStock = Math.max(0, Number(p.minStock || 0));
        const supplier = p.supplier || 'Sin Proveedor';
        const visitDays = getSupplierVisitDays(supplier);
        const perMonth = Math.round(avgDaily * 30);
        // Lo que se vende hasta la próxima visita del proveedor + 25% de margen, menos lo que ya hay.
        // v29: el pedido sigue la tendencia de la semana (tope ±30%).
        const trend = (typeof restockTrend === 'function') ? restockTrend(String(p.code)) : null;
        const target = Math.ceil(avgDaily * visitDays * 1.25 * (trend ? trend.factor : 1));
        const inTransit = pendingOrderQty(String(p.code));
        let suggested = Math.max(0, target - stock - inTransit);
        let basis = `Se venden ~${perMonth} por mes · visita cada ${visitDays} días${inTransit ? ' · ' + inTransit + ' en camino' : ''}`;
        if (trend && trend.factor !== 1) basis += ' · ' + trend.why;
        if (qty28 === 0) {
          basis = `Sin ventas en ${historyDays} días`;
          suggested = 0;
        } else if (agg.daysWithData < 7) {
          basis = `Datos iniciales (${agg.daysWithData} días) · visita cada ${visitDays} días`;
        }
        return { code:String(p.code || ''), name:p.name || 'Producto sin nombre', supplier, stock, minStock, qty28, avgDaily, perMonth, visitDays, suggested, basis, price:Number(p.price || 0), trend };
      }).filter(r => r.suggested > 0)
        .sort((a,b) => a.supplier.localeCompare(b.supplier,'es') || b.suggested-a.suggested);
      return { rows, validSales: agg.daysWithData, coverage: 7, historyDays, span };
    }

    function renderRestockSuggestions() {
      const host = document.getElementById('restockSupplierGroups');
      if (!host) return;
      const result = buildRestockRecommendations();
      currentRestockRows = result.rows;
      const units = result.rows.reduce((sum,r) => sum + r.suggested, 0);
      const supplierCount = new Set(result.rows.map(r => r.supplier)).size;
      const estimatedCost = result.rows.reduce((sum,r) => sum + r.suggested * r.price, 0);
      document.getElementById('restockSummary').textContent = result.rows.length
        ? `${result.rows.length} ${result.rows.length === 1 ? 'producto' : 'productos'} · ${supplierCount} ${supplierCount === 1 ? 'proveedor' : 'proveedores'} · ${units} unidades · ${formatMoney(estimatedCost)} a precio de venta`
        : '';
      if (!result.rows.length) {
        host.innerHTML = `<div class="ranking-card" style="text-align:center;padding:18px;color:#a1a1aa;">Por ahora no hace falta pedir nada. Cuando se acumulen ventas, acá aparece qué pedirle a cada proveedor.</div>`;
      } else {
        const groups = new Map();
        result.rows.forEach(r => { if (!groups.has(r.supplier)) groups.set(r.supplier, []); groups.get(r.supplier).push(r); });
        // Primero los proveedores que vienen más seguido y, a igualdad, los que tienen más para pedir.
        const ordered = Array.from(groups.entries()).sort((x, y) => (getSupplierVisitDays(x[0]) - getSupplierVisitDays(y[0])) || (y[1].reduce((a, r) => a + r.suggested, 0) - x[1].reduce((a, r) => a + r.suggested, 0)));
        host.innerHTML = ordered.map(([supplier, items]) => {
          const supJs = restockEscape(supplier).replace(/\'/g, '&#39;');
          const hasWa = Boolean(getSupplierPhone(supplier));
          return `
          <section class="rs-card">
            <div class="rs-head"><h4>🏭 ${restockEscape(supplier)}</h4>${visitDaysSelectHtml(supplier)}</div>
            ${items.map(r => `<div class="rs-row"><div class="rs-info"><b>${restockEscape(r.name)}</b><div class="pm-sub">hay ${r.stock} · vendió ${r.qty28} en ${result.historyDays} días${typeof trendChipHtml === 'function' ? trendChipHtml(r.trend) : ''}</div></div>
              <label class="rs-qty">PEDIR <input class="input-ctrl restock-qty-input" data-code="${restockEscape(r.code)}" type="number" min="0" step="1" inputmode="numeric" value="${r.suggested}" aria-label="Cantidad a pedir de ${restockEscape(r.name)}"></label></div>`).join('')}
            <div class="rs-btns">
              <button class="btn btn-green" type="button" onclick="sendRestockWhatsApp('${supJs}')">💬 Enviar pedido</button>
              <button class="btn" type="button" title="${hasWa ? 'Cambiar el WhatsApp del proveedor' : 'Cargar el WhatsApp del proveedor'}" onclick="configureSupplierWhatsApp('${supJs}')">📱${hasWa ? '' : ' Cargar WhatsApp'}</button>
            </div>
          </section>`;
        }).join('');
      }
      document.getElementById('restockMethodNote').textContent = `Cálculo: unidades vendidas por día (promedio de los últimos ${result.historyDays} días; se usan ${result.span} días con datos) × días hasta la próxima visita de cada proveedor (por defecto 7) + 25% de margen, menos el stock actual. Sin ventas en ${result.historyDays} días no se recomienda comprar automáticamente. Se usaron ${result.validSales} días con ventas registradas. *El valor estimado usa el precio de venta, no el costo real del pedido.`;
    }

    function getRestockEditedRows() {
      const inputs = Array.from(document.querySelectorAll('#restockSupplierGroups .restock-qty-input'));
      return inputs.map(input => {
        const base = currentRestockRows.find(r => r.code === input.dataset.code);
        if (!base) return null;
        return { ...base, suggested: Math.max(0, Math.floor(Number(input.value || 0))) };
      }).filter(r => r && r.suggested > 0);
    }

    function getSupplierPhone(supplierName) {
      const supplier = folders.find(f => String(f.name || '').toLowerCase() === String(supplierName || '').toLowerCase());
      return supplier && supplier.whatsapp ? String(supplier.whatsapp) : '';
    }

    function configureSupplierWhatsApp(supplierName) {
      let supplier = folders.find(f => String(f.name || '').toLowerCase() === String(supplierName || '').toLowerCase());
      if (!supplier) {
        supplier = { name: supplierName, subfolders: [] };
        folders.push(supplier);
      }
      const current = supplier.whatsapp || '';
      const entered = prompt(`Teléfono de WhatsApp de ${supplierName}\nIngresalo con código de país y área, solo números (Argentina: 549 + característica + número).`, current);
      if (entered === null) return;
      const digits = entered.replace(/\D/g, '');
      if (digits && digits.length < 10) { showToast('Ingresá el teléfono completo con código de país y área', true); return; }
      supplier.whatsapp = digits;
      saveData(KEYS.FOLDERS, folders);
      pushToCloud();
      renderRestockSuggestions();
      try { renderMobileOrders(); } catch (e) {}
      showToast(digits ? '✓ Teléfono de WhatsApp guardado para ' + supplierName : 'Teléfono eliminado');
    }

    function sendRestockWhatsApp(supplierName) {
      const supplierRows = getRestockEditedRows().filter(r => r.supplier === supplierName);
      if (!supplierRows.length) { showToast('No hay productos con cantidad para pedir a este proveedor', true); return; }
      let phone = getSupplierPhone(supplierName);
      if (!phone) {
        configureSupplierWhatsApp(supplierName);
        phone = getSupplierPhone(supplierName);
        if (!phone) return;
      }
      const lines = supplierRows.map(r => `• ${r.name}: ${r.suggested} unidades`).join('\n');
      const message = supplierMessageFor(lines);
      const url = waLink(phone, message);
      window.open(url, '_blank');
      registerOrderSent(supplierName, supplierRows.map(r => ({ code: r.code, name: r.name, qty: r.suggested })));
    }


    function exportRestockCSV() {
      const rows = getRestockEditedRows();
      if (!rows.length) { showToast('No hay cantidades para exportar', true); return; }
      const csvRows = [['Proveedor','Codigo','Producto','Stock actual',`Vendidas últimos ${document.getElementById('restockCoverageDays').value} días`,'Cantidad a comprar']];
      rows.forEach(r => csvRows.push([r.supplier,r.code,r.name,r.stock,r.qty28,r.suggested]));
      const csv = csvRows.map(row => row.map(v => `"${String(v).replace(/"/g,'""')}"`).join(';')).join('\r\n');
      const blob = new Blob(['\uFEFF'+csv], {type:'text/csv;charset=utf-8;'});
      const url = URL.createObjectURL(blob); const a = document.createElement('a');
      a.href=url; a.download=`Reposicion_PASO_${fileStamp()}.csv`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
      showToast(`✓ Lista de reposición exportada (${rows.length} productos)`);
    }



    var activeBusinessSummaryDays;
    function renderBusinessSummary(days = activeBusinessSummaryDays || 7) {
      activeBusinessSummaryDays = [7,15,30].includes(Number(days)) ? Number(days) : 7;
      [7,15,30].forEach(d => { const b=document.getElementById(`rotFilter${d}`); if(b) b.classList.toggle('btn-white', d===activeBusinessSummaryDays); });
      const agg=aggregateSales(activeBusinessSummaryDays), map=agg.map;
      const top=Object.values(map).filter(x=>x.qty>0).sort(businessSortByProfit?((a,b)=>(profitOf(b)-profitOf(a))||(b.qty-a.qty)):((a,b)=>b.qty-a.qty)).slice(0,30);
      const sold=new Set(Object.keys(map).filter(k=>map[k].qty>0));
      const topBody=document.getElementById('businessTopBody'), zeroBody=document.getElementById('businessZeroBody');
      if(topBody) topBody.innerHTML=top.length?top.map((x,i)=>`<tr><td><b>${i+1}. ${restockEscape(x.name)}</b></td><td>${x.qty}</td><td>${formatMoney(x.revenue)}</td><td>${x.cost>0?formatMoney(x.revenue-x.cost):'—'}</td></tr>`).join(''):`<tr><td colspan="4" style="text-align:center;color:#a1a1aa;padding:14px;">Sin ventas en este período.</td></tr>`;
      const zero=products.filter(p=>!sold.has(String(p.code))).sort((a,b)=>Number(b.stock||0)-Number(a.stock||0));
      if(zeroBody) zeroBody.innerHTML=zero.length?zero.map(p=>`<tr><td><b>${restockEscape(p.name||'')}</b></td><td>${restockEscape(p.supplier||'Sin proveedor')}</td><td>${Number(p.stock||0)}</td></tr>`).join(''):`<tr><td colspan="3" style="text-align:center;color:#34d399;padding:14px;">Todos tuvieron movimiento.</td></tr>`;
      const note=document.getElementById('businessPeriodNote'); if(note) note.textContent=`Período: últimos ${activeBusinessSummaryDays} días. Se analizaron ${Object.keys(map).length} productos vendidos. El historial diario queda guardado de forma permanente; este filtro solo cambia la consulta. La ganancia estimada usa el costo de compra cargado en cada producto (— si no tiene costo).`;
      renderProfitability();
    }

    function renderProfitability() {
      const host=document.getElementById('profitabilityBody'); if(!host) return;
      let red=0,yellow=0,green=0,missing=0;
      const rows=products.map(p=>{
        const cost=Math.max(0,Number(p.purchaseCost||0)), price=Math.max(0,Number(p.price||0));
        const profit=price-cost, margin=price>0&&cost>0?profit/cost*100:null;   // v32: recargo sobre el costo
        let status='Sin costo', color='#a1a1aa', suggested=0;
        if(margin===null){missing++;}
        else if(Math.round(margin*1e6)/1e6<25){red++;status='Revisar urgente';color='#f87171';}
        else if(Math.round(margin*1e6)/1e6<=Math.round(3e8/7)/1e6){yellow++;status='Conviene revisar';color='#fbbf24';}
        else {green++;status='Correcto';color='#34d399';}
        // v32: sugerido = costo + el recargo que corresponde (producto, marca o carpeta); si no hay, el margen viejo guardado.
        const mk=(typeof v32MarkupOf==='function')?v32MarkupOf(p,{noCurrent:true}):null;
        const prior=Number(p.previousMarginTarget);
        if(cost>0 && mk) suggested=v32Price(cost,mk.pct);
        else if(cost>0 && p.previousMarginTarget!=null && prior>0 && prior<100) suggested=roundPrice(cost/(1-prior/100),10);
        return {p,cost,price,profit,margin,status,color,suggested};
      }).sort((a,b)=> (a.margin===null?1:0)-(b.margin===null?1:0) || (a.margin??999)-(b.margin??999));
      const summary=document.getElementById('profitabilitySummary'); if(summary) summary.textContent=`${red} críticos · ${yellow} revisar · ${missing} sin costo`;
      const alerts=document.getElementById('profitabilityAlerts'); if(alerts) alerts.innerHTML=[['🔴 Recargo bajo',red,'#7f1d1d'],['🟡 Para revisar',yellow,'#78350f'],['🟢 Correctos',green,'#064e3b'],['⚪ Sin costo',missing,'#27272a']].map(a=>`<div class="ranking-card" style="padding:10px;background:${a[2]};"><div style="font-size:.75rem;color:#e5e7eb;">${a[0]}</div><div style="font-size:1.35rem;font-weight:800;">${a[1]}</div></div>`).join('');
      host.innerHTML=rows.map(r=>`<tr><td><b>${restockEscape(r.p.name||'')}</b><div style="font-size:.7rem;color:#a1a1aa;">${restockEscape(r.p.code||'')}</div></td><td>${restockEscape(r.p.supplier||'Sin proveedor')}</td><td>${r.cost?formatMoney(r.cost):'No cargado'}</td><td>${formatMoney(r.price)}</td><td>${r.cost?formatMoney(r.profit):'—'}</td><td>${r.margin===null?'—':r.margin.toFixed(1)+'%'}</td><td style="font-weight:700;color:${r.color};">${r.status}</td><td>${r.suggested?`<b>${formatMoney(r.suggested)}</b><div><button data-code="${restockEscape(r.p.code)}" class="btn" style="font-size:.68rem;padding:4px 7px;margin-top:4px;" onclick="applySuggestedSalePrice(this.dataset.code,${r.suggested})">Aplicar</button></div>`:'—'}</td></tr>`).join('');
    }

    function applySuggestedSalePrice(code, value) {
      const p=products.find(x=>String(x.code)===String(code)); if(!p) return;
      if(!confirm(`¿Actualizar el precio de venta de ${p.name} a ${formatMoney(value)}?`)) return;
      snapshotCatalogState(`actualizar precio sugerido de ${p.name}`);
      p.price=Number(value); p.updatedAt=Date.now();
      saveData(KEYS.PRODUCTS,products); pushToCloud(); renderAdminProducts(); renderBusinessSummary(activeBusinessSummaryDays);
      showToast(`✓ Precio actualizado para ${p.name}`);
    }

    function computeRotationStats(period) {
      const nDays = period === 'today' ? 1 : (period === 'week' ? 7 : (period === 'month' ? new Date().getDate() : 0));
      if (nDays) {
        const agg = aggregateSales(nDays);
        const topSellers = Object.values(agg.map).filter(x => x.qty > 0).sort((a, b) => b.qty - a.qty);
        const zeroSellers = products.filter(p => !agg.map[String(p.code)]);
        return { topSellers, zeroSellers };
      }
      const periodSales = filterSalesByPeriod(period);
      const map = {};
      periodSales.forEach(s => {
        (s.items || []).forEach(it => {
          if (!map[it.code]) {
            map[it.code] = { code: it.code, name: it.name, qty: 0, revenue: 0 };
          }
          map[it.code].qty += Number(it.qty || 0);
          map[it.code].revenue += Number(it.price || 0) * Number(it.qty || 0);
        });
      });

      const topSellers = Object.values(map).sort((a, b) => b.qty - a.qty);
      const soldCodes = new Set(Object.keys(map));
      const zeroSellers = products.filter(p => !soldCodes.has(p.code));
      return { topSellers, zeroSellers };
    }


    function exportSalesCSV() {
      const rowsToExport = getHistoryEntriesForPeriod(activeSalesFilter || 'all');
      if (rowsToExport.length === 0) {
        showToast('No hay registros en este período para descargar', true);
        return;
      }
      const rows = [['Tipo', 'Fecha', 'Horario', 'Detalle / Aclaracion', 'Cliente / Responsable', 'DNI', 'Puntos Sumados', 'Medio de Pago', 'Efectivo', 'QR/Transferencia', 'Total', 'Equipo']];
      rowsToExport.forEach(s => {
        if (s.entryType === 'GIFT') {
          const det = 'REGALO DE CUMPLEAÑOS - ' + (s.items || []).map(i => i.name).join(', ');
          rows.push(['Regalo', s.dateStr || '', s.timeStr || '', `"${det.replace(/"/g, '""')}"`, `"${String(s.customerName || '').replace(/"/g, '""')}"`, s.customerDni || '', 0, 'Regalo', 0, 0, 0]);
          return;
        }
        if (s.entryType === 'SHIFT_CLOSE') {
          const outsTxt = Array.isArray(s.outflows) && s.outflows.length > 0
            ? ' | Retiros: ' + s.outflows.map(o => `${o.reason} (-$${o.amount})`).join(', ')
            : '';
          const detailClose = `CIERRE DE TURNO - Sistema Ef: $${s.systemCash || 0} | Contado: $${s.countedCash || 0} | Dif: ${s.diffText || ''}${outsTxt}${s.note ? ' | Nota: ' + s.note : ''}`;
          rows.push([
            'Cierre de Turno',
            s.dateStr || '',
            s.timeStr || '',
            `"${detailClose.replace(/"/g, '""')}"`,
            `"${(s.closedBy || '').replace(/"/g, '""')}"`,
            '',
            0,
            'Cierre de Turno',
            s.countedCash || 0,
            0,
            s.countedCash || 0
          ]);
          return;
        }
        const detail = (s.items || []).map(i => `${i.qty}x ${i.name} ($${i.price})`).join(' | ');
        const cashVal = s.paymentMethod === 'Efectivo' ? s.total : (s.cashAmount || 0);
        const qrVal = s.paymentMethod === 'Transferencia / QR' ? s.total : (s.qrAmount || 0);
        rows.push([
          'Venta',
          s.dateStr || '',
          s.timeStr || '',
          `"${detail.replace(/"/g, '""')}"`,
          `"${(s.customerName || '').replace(/"/g, '""')}"`,
          s.customerDni || '',
          s.pointsEarned || 0,
          s.paymentMethod || '',
          cashVal,
          qrVal,
          s.total || 0,
          `"${(String(s.device || '') + (s.mpManual ? ' (QR confirmado a mano)' : '')).replace(/"/g, '""')}"`
        ]);
      });
      const csv = rows.map(r => r.join(';')).join('\r\n');
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = `Ventas_Paso_${activeSalesFilter || 'historial'}_${fileStamp()}.csv`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 200);
      showToast('✓ Archivo Excel / CSV descargado');
    }

    function getSaleRecordTimestampMs(rec) {
      if (rec && rec.isoDate) {
        const t = new Date(rec.isoDate).getTime();
        if (!isNaN(t)) return t;
      }
      if (rec && rec.id && Number(rec.id) > 1000000000) {
        return Number(rec.id);
      }
      return Date.now();
    }

    function archiveOldSalesWithBackup() {
      const days = Math.max(1, Number(document.getElementById('archiveOlderThanDays')?.value || 60));
      const cutoffMs = Date.now() - days * 86400000;

      const oldRecords = sales.filter(s => getSaleRecordTimestampMs(s) < cutoffMs);
      const keptRecords = sales.filter(s => getSaleRecordTimestampMs(s) >= cutoffMs);

      if (oldRecords.length === 0) {
        showToast(`No hay ventas o cierres anteriores a ${days} días para archivar.`);
        return;
      }

      const ok = confirm(
        `Se encontraron ${oldRecords.length} registro(s) con más de ${days} días de antigüedad (quedarán ${keptRecords.length} en el historial activo).

` +
        `Primero se descargará una copia de seguridad (.json) completa y una planilla (.csv) de esos registros antiguos, y luego se limpiarán del historial activo.

` +
        `¿Querés continuar?`
      );
      if (!ok) return;

      const stamp = fileStamp();

      // 1) Download full JSON backup before trimming active sales
      const fullBackup = {
        app: 'PasoPOS_v23_PreArchive',
        exportedAt: new Date().toISOString(),
        archivedCutoffDays: days,
        folders,
        products,
        combos,
        stockMovements,
        deletedProductCodes,
        sales,
        cashOutflows,
        shiftCutoffId,
        auditLogs,
        customers,
        rewards,
        redemptions,
        promos,
        dailyStats,
        dailyNames,
        config: configForBackup()
      };
      const jsonBlob = new Blob([JSON.stringify(fullBackup, null, 2)], { type: 'application/json' });
      const jsonUrl = URL.createObjectURL(jsonBlob);
      const aJson = document.createElement('a');
      aJson.href = jsonUrl;
      aJson.download = `Respaldo_Antes_Archivar_${days}d_${stamp}.json`;
      document.body.appendChild(aJson);
      aJson.click();
      setTimeout(() => {
        document.body.removeChild(aJson);
        URL.revokeObjectURL(jsonUrl);
      }, 200);

      // 2) Download CSV of the archived records
      const csvRows = [['Tipo', 'Fecha', 'Horario', 'Detalle / Aclaracion', 'Cliente / Responsable', 'DNI', 'Puntos Sumados', 'Medio de Pago', 'Efectivo', 'QR/Transferencia', 'Total']];
      oldRecords.forEach(s => {
        if (s.entryType === 'SHIFT_CLOSE') {
          const outsTxt = Array.isArray(s.outflows) && s.outflows.length > 0
            ? ' | Retiros: ' + s.outflows.map(o => `${o.reason} (-$${o.amount})`).join(', ')
            : '';
          const detailClose = `CIERRE DE TURNO - Sistema Ef: $${s.systemCash || 0} | Contado: $${s.countedCash || 0} | Dif: ${s.diffText || ''}${outsTxt}${s.note ? ' | Nota: ' + s.note : ''}`;
          csvRows.push([
            'Cierre de Turno',
            s.dateStr || '',
            s.timeStr || '',
            `"${detailClose.replace(/"/g, '""')}"`,
            `"${(s.closedBy || '').replace(/"/g, '""')}"`,
            '',
            0,
            'Cierre de Turno',
            s.countedCash || 0,
            0,
            s.countedCash || 0
          ]);
          return;
        }
        const detail = (s.items || []).map(i => `${i.qty}x ${i.name} ($${i.price})`).join(' | ');
        const cashVal = s.paymentMethod === 'Efectivo' ? s.total : (s.cashAmount || 0);
        const qrVal = s.paymentMethod === 'Transferencia / QR' ? s.total : (s.qrAmount || 0);
        csvRows.push([
          'Venta',
          s.dateStr || '',
          s.timeStr || '',
          `"${detail.replace(/"/g, '""')}"`,
          `"${(s.customerName || '').replace(/"/g, '""')}"`,
          s.customerDni || '',
          s.pointsEarned || 0,
          s.paymentMethod || '',
          cashVal,
          qrVal,
          s.total || 0
        ]);
      });
      const csvStr = csvRows.map(r => r.join(';')).join('\r\n');
      const csvBlob = new Blob(['\uFEFF' + csvStr], { type: 'text/csv;charset=utf-8;' });
      const csvUrl = URL.createObjectURL(csvBlob);
      const aCsv = document.createElement('a');
      aCsv.href = csvUrl;
      aCsv.download = `Archivo_Ventas_Mas_${days}d_${stamp}.csv`;
      document.body.appendChild(aCsv);
      aCsv.click();
      setTimeout(() => {
        document.body.removeChild(aCsv);
        URL.revokeObjectURL(csvUrl);
      }, 250);

      // 3) Trim archived sales from active history while keeping customer monthStats/productStats intact
      sales = keptRecords;
      saveData(KEYS.SALES, sales);
      pushToCloud();
      renderSales(activeSalesFilter || 'shift');
      showToast(`✓ Respaldo descargado y ${oldRecords.length} registro(s) archivados`);
    }

    function renderAdminPromos() {
      const wrap = document.getElementById('promosListContainer');
      wrap.innerHTML = '';
      promos.forEach((pr, idx) => {
        const isFeatured = Boolean(pr.featured);
        const card = document.createElement('div');
        card.style.cssText = `background:#050505; border:1px solid ${isFeatured ? 'rgba(245,158,11,0.65)' : '#27272a'}; border-radius:10px; padding:14px; display:flex; flex-direction:column; justify-content:space-between; gap:10px;`;
        const featuredBadge = isFeatured ? `<span class="badge badge-pts" style="margin-left:4px;">⭐ DESTACADA</span>` : '';
        const bodyHtml = pr.type === 'media'
          ? `<div>
              <span class="badge badge-qr">${pr.mediaType.toUpperCase()}</span>${featuredBadge}
              <p style="margin-top:8px; font-weight:600; font-size:0.9rem;">${escapeHtml(pr.name)}</p>
            </div>`
          : `<div>
              <span class="badge badge-cash">${escapeHtml(pr.tag || 'PROMO')}</span>${featuredBadge}
              <h4 style="margin-top:8px;">${escapeHtml(pr.title)}</h4>
              <p style="font-size:0.82rem; color:#a1a1aa; margin-top:4px;">${escapeHtml(pr.desc)}</p>
              <strong style="display:block; margin-top:8px; font-size:1.1rem;">${pr.price}</strong>
            </div>`;

        card.innerHTML = `
          ${bodyHtml}
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:6px;">
            <button class="btn" style="padding:5px 9px; font-size:0.78rem;" onclick="movePromo(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} title="Subir orden">↑</button>
            <button class="btn" style="padding:5px 9px; font-size:0.78rem;" onclick="movePromo(${idx}, 1)" ${idx === promos.length - 1 ? 'disabled' : ''} title="Bajar orden">↓</button>
            ${pr.type !== 'media' ? `<button class="btn" style="padding:5px 9px; font-size:0.78rem;" onclick="editPromoCardText(${idx})" title="Editar etiqueta, título o precio">✎</button>` : ''}
            <button class="btn ${isFeatured ? 'btn-amber' : ''}" style="padding:5px 9px; font-size:0.78rem; flex:1;" onclick="togglePromoFeatured(${idx})" title="Mostrar con doble frecuencia en el monitor">
              ${isFeatured ? '⭐ Fijada' : '☆ Destacar'}
            </button>
            <button class="btn btn-red" style="padding:5px 9px; font-size:0.78rem;" onclick="deletePromo(${idx})">✕</button>
          </div>
        `;
        wrap.appendChild(card);
      });
    }

    function movePromo(idx, dir) {
      const target = idx + dir;
      if (target < 0 || target >= promos.length) return;
      const tmp = promos[idx];
      promos[idx] = promos[target];
      promos[target] = tmp;
      saveData(KEYS.PROMOS, promos);
      renderAdminPromos();
      broadcastState('PROMOS_UPDATE');
    }

    function togglePromoFeatured(idx) {
      if (!promos[idx]) return;
      promos[idx].featured = !promos[idx].featured;
      saveData(KEYS.PROMOS, promos);
      renderAdminPromos();
      broadcastState('PROMOS_UPDATE');
      showToast(promos[idx].featured ? '⭐ Promo destacada (saldrá más seguido)' : 'Promo en rotación normal');
    }

    function addTextPromo() {
      const tag = (document.getElementById('promoTagInput')?.value || '').trim() || 'PROMO';
      const title = document.getElementById('promoTitleInput').value.trim();
      const desc = document.getElementById('promoDescInput').value.trim();
      const price = document.getElementById('promoPriceInput').value.trim();
      const fontScale = Number(document.getElementById('promoFontScaleInput')?.value || 1);
      const textColor = document.getElementById('promoTextColorInput')?.value || '#ffffff';
      const bgColor = document.getElementById('promoBgColorInput')?.value || '#050505';
      const motion = document.getElementById('promoMotionInput')?.value || 'fade';
      if (!title) {
        showToast('Escribí un título para la promo', true);
        return;
      }
      promos.push({ type: 'text', tag, title, desc, price, fontScale, textColor, bgColor, motion });
      saveData(KEYS.PROMOS, promos);
      renderAdminPromos();
      broadcastState('PROMOS_UPDATE');
      document.getElementById('promoTitleInput').value = '';
      document.getElementById('promoDescInput').value = '';
      document.getElementById('promoPriceInput').value = '';
      showToast('Placa agregada a la segunda pantalla');
    }

    function editPromoCardText(idx) {
      const pr = promos[idx];
      if (!pr || pr.type === 'media') return;
      const newTag = prompt('Etiqueta superior (encabezado):', pr.tag || 'PROMO');
      if (newTag === null) return;
      const newTitle = prompt('Título de la promo:', pr.title || '');
      if (newTitle === null) return;
      const newDesc = prompt('Descripción:', pr.desc || '');
      if (newDesc === null) return;
      const newPrice = prompt('Precio o texto destacado:', pr.price || '');
      if (newPrice === null) return;

      pr.tag = newTag.trim() || 'PROMO';
      pr.title = newTitle.trim() || pr.title;
      pr.desc = newDesc.trim();
      pr.price = newPrice.trim();
      saveData(KEYS.PROMOS, promos);
      renderAdminPromos();
      broadcastState('PROMOS_UPDATE');
      showToast('✓ Placa actualizada');
    }

    function handlePromoMediaUpload(event) {
      const file = event.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function(e) {
        const isVideo = file.type.startsWith('video/');
        promos.push({
          type: 'media',
          mediaType: isVideo ? 'video' : 'image',
          name: file.name,
          dataUrl: e.target.result
        });
        saveData(KEYS.PROMOS, promos);
        renderAdminPromos();
        broadcastState('PROMOS_UPDATE');
        showToast('Archivo multimedia agregado');
      };
      reader.readAsDataURL(file);
    }

    function deletePromo(idx) {
      promos.splice(idx, 1);
      saveData(KEYS.PROMOS, promos);
      renderAdminPromos();
      broadcastState('PROMOS_UPDATE');
    }

    async function saveCloudConfig() {
      const ok = await connectFirebaseFromInputs({ url: 'firebaseUrlInput', apiKey: 'firebaseApiKeyInput', email: 'firebaseEmailInput', pass: 'firebasePasswordInput' });
      if (!ok) return;
      if (!config.firebaseUrl) {
        updateSyncBadges('local', '💻 Modo Local');
        showToast('⚠️ Escribí o pegá la URL de Firebase para conectar la nube', true);
        return;
      }
      pullFromCloud(true);
    }

    function saveTelegramConfig() {
      config.tgBotToken = document.getElementById('tgBotTokenInput').value.trim();
      config.tgChatId = document.getElementById('tgChatIdInput').value.trim();
      saveData(KEYS.CONFIG, config);
      pushToCloud();
      showToast('Configuración de Telegram guardada');
    }

    function handleQrImageUpload(event) {
      const file = event.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function(e) {
        config.mpQrImage = e.target.result;
        saveData(KEYS.CONFIG, config);
        broadcastState('CONFIG_UPDATE');
        showToast('Imagen QR de Mercado Pago guardada');
      };
      reader.readAsDataURL(file);
    }

    function saveMpConfig() {
      config.mpAlias = document.getElementById('mpAliasInput').value.trim();
      saveData(KEYS.CONFIG, config);
      pushToCloud();
      broadcastState('CONFIG_UPDATE');
      showToast('Configuración de Mercado Pago guardada');
    }

    function changeAdminPin() {
      openSecretSetup('pin', { forced: false });
    }

    // v28: el contenido de la copia se arma aparte (lo usa también la copia a la carpeta).
    function buildFullBackupObject() {
      return {
        app: 'PasoPOS_v18',
        exportedAt: new Date().toISOString(),
        folders,
        products,
        stockMovements,
        deletedProductCodes,
        sales,
        cashOutflows,
        purchaseOrders,
        productBatches,
        clubWinners: clubWinnersArr,
        ownerNotes,
        shiftCutoffId,
        auditLogs,
        customers,
        rewards,
        redemptions,
        promos,
        dailyStats,
        dailyNames,
        config: configForBackup()
      };
    }
    function downloadFullBackup() {
      const backupObj = buildFullBackupObject();
      const jsonStr = JSON.stringify(backupObj, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Copia_Seguridad_Paso_${fileStamp()}.json`;
      a.click();
      showToast('✓ Copia de seguridad descargada');
    }

    async function executeBusinessDataReset() {
      const pin = (document.getElementById('resetAdminPin')?.value || '').trim();
      const phrase = (document.getElementById('resetConfirmWord')?.value || '').trim();
      const status = document.getElementById('resetStatus');
      const setStatus = msg => { if (status) status.textContent = msg; };
      if (isSecretLocked('pin')) { setStatus('Demasiados intentos. Esperá un momento.'); return; }
      if (!checkAdminPin(pin)) { setStatus('PIN incorrecto. No se modificó ningún dato.'); showToast('PIN incorrecto', true); return; }
      if (phrase !== 'REINICIAR') { setStatus('Falta escribir REINICIAR para confirmar.'); return; }
      if (!confirm('ÚLTIMA CONFIRMACIÓN: se borrarán los registros de prueba de todos los equipos y de Firebase. Productos, stock, precios, costos, proveedores y configuración se conservan. ¿Continuar?')) return;
      if (!confirm('¿Estás seguro? Esta operación no se puede deshacer sin restaurar la copia de seguridad.')) return;

      const endpoint = await getFirebaseEndpointAsync();
      if ((config.firebaseUrl || '').trim() && !endpoint) { setStatus('La URL de Firebase no es válida. No se realizó el reinicio.'); return; }
      maintenanceResetInProgress = true;
      setStatus('Preparando reinicio seguro…');
      try {
        // Persist the catalog as it exists now, including cost and margin metadata.
        saveData(KEYS.PRODUCTS, products);
        saveData(KEYS.FOLDERS, folders);
        if (endpoint) {
          // 1) Primero se sube lo pendiente (catálogo y stock) para no perderlo.
          maintenanceResetInProgress = false;
          const okPush = await pushToCloudNow();
          maintenanceResetInProgress = true;
          if (okPush !== true) throw new Error('No se pudo subir lo pendiente antes del reinicio. Revisá la conexión.');
          // 2) Se borran ventas, retiros, auditoría, movimientos, clientes y canjes de la nube en una sola operación.
          window.__resetStamp = new Date().toISOString();
          const rr = await fbJson('PATCH', '', {
            sales: null, cashOutflows: null, auditLogs: null, stockMovements: null, customers: null, redemptions: null, orders: null, batches: null,
            winners: null, notes: null, asked: null,
            'meta/resetAt': window.__resetStamp, 'meta/shiftCutoffId': 0, 'meta/updatedAt': { '.sv': 'timestamp' }
          });
          if (!rr.ok) throw new Error('No se pudo guardar el reinicio en Firebase (HTTP ' + rr.status + ').');
        }

        // Buzón del QR: se vacía para que no vuelva a crear socios de prueba.
        if (endpoint) { try { await fetchT(fbRawUrl(CLUB_MAILBOX), { method: 'DELETE' }); } catch (e) {} }
        // Clear local historical/test data only after cloud write succeeds.
        await resetDailyHistory(window.__resetStamp || new Date().toISOString());
        clubWinnersArr.length = 0; ownerNotes.length = 0;
        saveData(WINNERS_KEY, clubWinnersArr); saveData(NOTES_KEY, ownerNotes);
        config.clubWinners = []; config.prizePlan = {};
        // Las etiquetas pendientes de prueba se dan por impresas.
        products.forEach(p => { if (p) p.labelPrice = Number(p.price || 0); });
        resetSyncBookkeeping(window.__resetStamp || '');
        sales = [];
        cashOutflows = [];
        stockMovements = [];
        deletedProductCodes = [];
        auditLogs = [];
        customers = [];
        redemptions = [];
        shiftCutoffId = 0;
        purchaseOrders.length = 0; productBatches.length = 0;
        saveData(ORDERS_KEY, purchaseOrders); saveData(BATCHES_KEY, productBatches);
        [KEYS.SALES, KEYS.CASHOUTS, KEYS.STOCK_MOVEMENTS, KEYS.DELETED_PRODUCTS,
          KEYS.AUDIT, KEYS.CUSTOMERS, KEYS.REDEMPTIONS].forEach(k => saveData(k, []));
        try { if (typeof salesArchiveClear === 'function') salesArchiveClear(); } catch (e) {}
        try { if (typeof v29ResetExtras === 'function') v29ResetExtras(Boolean(endpoint)); } catch (e) {}
        localStorage.setItem(SHIFT_CUTOFF_KEY, '0');
        saveData(KEYS.PRODUCTS, products);
        saveData(KEYS.FOLDERS, folders);
        saveData(KEYS.REWARDS, rewards);
        saveData(KEYS.PROMOS, promos);
        saveData(KEYS.CONFIG, config);
        saveData(KEYS.LAST_SYNC, lastSyncedAt);
        refreshAllActiveViews();
        renderShiftCashOutList();
        document.getElementById('resetAdminPin').value = '';
        document.getElementById('resetConfirmWord').value = '';
        setStatus('✅ Reinicio completado. La otra pantalla (caja o celular) se limpia sola en cuanto se conecta.');
        setTimeout(() => { try { pushToCloud(); } catch (e) {} }, 300);
        showToast('✓ Datos de prueba reiniciados');
      } catch (err) {
        console.error('Error en reinicio de datos PASO:', err);
        setStatus('❌ Reinicio no confirmado: ' + (err.message || 'error desconocido') + ' Revisá la conexión y volvé a intentarlo.');
        showToast('No se pudo completar el reinicio', true);
      } finally {
        maintenanceResetInProgress = false;
      }
    }

    function restoreFullBackup(event) {
      const file = event.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function(e) {
        try {
          const data = JSON.parse(e.target.result);
          if (!data || !Array.isArray(data.products)) {
            showToast('El archivo seleccionado no es una copia válida', true);
            return;
          }
          if (!confirm('¿Confirmás restaurar esta copia de seguridad? Se reemplazarán los datos actuales por los del respaldo.')) {
            return;
          }
          products = data.products.map(p => { const { image, ...cleanProduct } = p; return ({
            ...cleanProduct,
            minStock: p.minStock !== undefined ? Number(p.minStock) : 5,
            alertedLow: Boolean(p.alertedLow)
          }); });
          folders = Array.isArray(data.folders) ? data.folders : DEFAULT_FOLDERS;
          stockMovements = Array.isArray(data.stockMovements) ? data.stockMovements : [];
          deletedProductCodes = Array.isArray(data.deletedProductCodes) ? data.deletedProductCodes : [];
          sales = Array.isArray(data.sales) ? data.sales : [];
          // v27: una copia completa puede traer un año de ventas: la lista queda con las 1.500 más nuevas
          // (como con la nube) y el resto va al archivo del equipo.
          if (sales.length > 1500 && typeof salesArchiveAdd === 'function' && window.__pasoIDB) {
            const sorted = sales.slice().sort((a, b) => Number((b && b.id) || 0) - Number((a && a.id) || 0));
            const closes = sorted.filter(s => s && s.entryType === 'SHIFT_CLOSE').slice(0, 400);
            const rest = sorted.filter(s => !s || s.entryType !== 'SHIFT_CLOSE');
            try { salesArchiveAdd(rest.slice(1500)); } catch (e) {}
            sales = rest.slice(0, 1500).concat(closes).sort((a, b) => Number((b && b.id) || 0) - Number((a && a.id) || 0));
          }
          auditLogs = Array.isArray(data.auditLogs) ? data.auditLogs : [];
          customers = Array.isArray(data.customers) ? data.customers : [];
          rewards = Array.isArray(data.rewards) ? data.rewards : DEFAULT_REWARDS;
          redemptions = Array.isArray(data.redemptions) ? data.redemptions : [];
          promos = Array.isArray(data.promos) ? data.promos : DEFAULT_PROMOS;
          config = configFromBackup(data.config);
          if (Array.isArray(data.cashOutflows)) { cashOutflows = data.cashOutflows; saveData(KEYS.CASHOUTS, cashOutflows); }
          if (Array.isArray(data.purchaseOrders)) { purchaseOrders.length = 0; data.purchaseOrders.forEach(o => purchaseOrders.push(o)); saveData(ORDERS_KEY, purchaseOrders); }
          if (Array.isArray(data.productBatches)) { productBatches.length = 0; data.productBatches.forEach(b => productBatches.push(b)); saveData(BATCHES_KEY, productBatches); }
          if (Array.isArray(data.clubWinners)) { clubWinnersArr.length = 0; data.clubWinners.forEach(w => clubWinnersArr.push(w)); saveData(WINNERS_KEY, clubWinnersArr); }
          if (Array.isArray(data.ownerNotes)) { ownerNotes.length = 0; data.ownerNotes.forEach(n => ownerNotes.push(n)); saveData(NOTES_KEY, ownerNotes); }
          if (Number(data.shiftCutoffId) > Number(shiftCutoffId || 0)) { shiftCutoffId = Number(data.shiftCutoffId); localStorage.setItem(SHIFT_CUTOFF_KEY, String(shiftCutoffId)); }
          try { migrateLegacyWinners(); } catch (e) {}
          if (data.dailyStats && typeof data.dailyStats === 'object') {
            Object.entries(data.dailyStats).forEach(([k, v]) => {
              if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v) return;
              if (!dailyStats[k] || Number(v.n || 0) > Number(dailyStats[k].n || 0)) { dailyStats[k] = v; saveDailyDay(k); markDailyDirty(k); }
            });
            if (data.dailyNames && typeof data.dailyNames === 'object') { Object.assign(dailyNames, data.dailyNames); saveData(DAILY_NAMES_KEY, dailyNames); }
          }

          syncFoldersFromProducts();
          saveData(KEYS.FOLDERS, folders);
          saveData(KEYS.PRODUCTS, products);
          saveData(KEYS.STOCK_MOVEMENTS, stockMovements);
          saveData(KEYS.DELETED_PRODUCTS, deletedProductCodes);
          saveData(KEYS.SALES, sales);
          saveData(KEYS.AUDIT, auditLogs);
          saveData(KEYS.CUSTOMERS, customers);
          saveData(KEYS.REWARDS, rewards);
          saveData(KEYS.REDEMPTIONS, redemptions);
          saveData(KEYS.PROMOS, promos);
          saveData(KEYS.CONFIG, config);
          pushToCloud();

          renderFoldersAndProducts();
          renderSales('today');
          renderBusinessSummary();
          renderAdminCustomers();
          renderAdminPromos();
          renderQuickButtons();
          broadcastState('CONFIG_UPDATE');
          showToast('✓ Copia de seguridad restaurada correctamente');
        } catch (err) {
          showToast('Error al leer el archivo de respaldo', true);
        }
      };
      reader.readAsText(file);
    }

    let linkedDiskFileHandle = null;

    function updateLinkedDiskLabel() {
      const lbl = document.getElementById('linkedDiskFileLabel');
      if (!lbl) return;
      if (linkedDiskFileHandle && linkedDiskFileHandle.name) {
        lbl.innerHTML = `Vinculado a: <strong style="color:#34d399;">${escapeHtmlLite(linkedDiskFileHandle.name)}</strong>`;
      } else {
        lbl.textContent = 'Sin archivo vinculado en disco (opcional para guardar en una carpeta propia)';
      }
    }

    function escapeHtmlLite(str) {
      return escapeHtml(str);
    }

    async function linkDiskBackupFile() {
      if (!window.showSaveFilePicker) {
        showToast('Tu navegador no soporta vínculo directo a archivo; usá "Descargar Copia de Seguridad (.json)"', true);
        return;
      }
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: `Respaldo_Paso_Minimercado.json`,
          types: [{
            description: 'Archivo JSON de Respaldo Paso',
            accept: { 'application/json': ['.json'] }
          }]
        });
        linkedDiskFileHandle = handle;
        updateLinkedDiskLabel();
        await saveToLinkedDiskFile(true);
      } catch (err) {
        if (err && err.name !== 'AbortError') {
          showToast('No se pudo vincular el archivo en disco', true);
        }
      }
    }

    async function saveToLinkedDiskFile(showFeedback = false) {
      if (!linkedDiskFileHandle) {
        if (showFeedback) showToast('Primero tocá "Vincular Archivo en PC" para elegir dónde guardarlo', true);
        return false;
      }
      try {
        const backupObj = {
          app: 'PasoPOS_v22',
          exportedAt: new Date().toISOString(),
          folders,
          products,
          sales,
          auditLogs,
          customers,
          rewards,
          redemptions,
          promos,
          dailyStats,
        dailyNames,
        config: configForBackup()
        };
        const writable = await linkedDiskFileHandle.createWritable();
        await writable.write(JSON.stringify(backupObj, null, 2));
        await writable.close();
        if (showFeedback) showToast(`✓ Guardado en "${linkedDiskFileHandle.name}"`);
        return true;
      } catch (err) {
        if (showFeedback) showToast('Revisá el permiso del navegador para escribir en el archivo', true);
        return false;
      }
    }

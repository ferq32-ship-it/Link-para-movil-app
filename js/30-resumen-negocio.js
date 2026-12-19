    /* =========================================================
       v23 · RESUMEN DEL NEGOCIO (aprobado por el dueño 8/12)
       período [7 días][15 días][1 mes][6 meses] · números grandes · gráfico de ventas por día
       (6 meses: una barra por semana) · horas pico · más vendidos · costos achicados · sin ventas plegado.
       El gráfico sale del resumen diario guardado (dailyStats) y se dibuja solo al abrir la sección.
       ========================================================= */
    let bizDays = 7, bizSort = 'units', bizCostFilter = '';
    const BIZ_PERIODS = [[7, '7 días'], [15, '15 días'], [30, '1 mes'], [182, '6 meses']];
    function bizDayList(n, offset = 0) {
      const out = [];
      for (let i = n - 1 + offset; i >= offset; i--) out.push(daysAgoStamp(i));
      return out;
    }
    function bizAgg(days) {
      let tot = 0, tk = 0, cash = 0, qr = 0; const items = {};
      days.forEach(d => {
        const st = dailyStats[d]; if (!st) return;
        tot += Number(st.tot || 0); tk += Number(st.tk || 0); cash += Number(st.cash || 0); qr += Number(st.qr || 0);
        Object.entries(st.i || {}).forEach(([code, v]) => {
          if (String(code).startsWith('CANJE:')) return;
          const a = items[code] || (items[code] = [0, 0, 0]);
          a[0] += Number(v[0] || 0); a[1] += Number(v[1] || 0); a[2] += Number(v[2] || 0);
        });
      });
      return { tot, tk, cash, qr, items };
    }
    function bizMarginInfo(p) {
      const cost = Math.max(0, Number(p.purchaseCost || 0)), price = Math.max(0, Number(p.price || 0));
      // v32: recargo sobre el costo. Los cortes 25 % y 42,9 % equivalen a los de antes (20 % y 30 % sobre la venta).
      const margin = price > 0 && cost > 0 ? (price - cost) / cost * 100 : null;
      const mr = margin === null ? null : Math.round(margin * 1e6) / 1e6;   // sin errores de coma flotante justo en el límite
      const k = mr === null ? 'none' : (mr < 25 ? 'red' : (mr <= Math.round(3e8 / 7) / 1e6 ? 'yellow' : 'green'));
      return { cost, price, margin, k };
    }
    function bizHtml() {
      const days = bizDayList(bizDays), prev = bizDayList(bizDays, bizDays);
      const cur = bizAgg(days), old = bizAgg(prev);
      const pct = old.tot > 0 ? Math.round((cur.tot - old.tot) / old.tot * 100) : null;
      const avg = cur.tk > 0 ? cur.tot / cur.tk : 0;
      const cashPct = cur.tot > 0 ? Math.round(cur.cash / cur.tot * 100) : 0;
      const label = BIZ_PERIODS.find(x => x[0] === bizDays)[1];
      let html = `<div class="bz-periods">${BIZ_PERIODS.map(([n, l]) => `<button type="button" class="btn ${n === bizDays ? 'btn-white' : ''}" onclick="bizSetDays(${n})">${l}</button>`).join('')}</div>
        <div class="bz-big">
          <div class="bz-lbl">Vendido en ${label}</div>
          <div class="bz-num">${formatMoney(cur.tot)}</div>
          ${pct === null ? '<div class="pm-sub">Todavía no hay datos del período anterior para comparar.</div>' : `<div class="bz-cmp ${pct >= 0 ? 'up' : 'down'}">${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct)}% contra los ${label} anteriores</div>`}
          <div class="bz-row"><span>${cur.tk} tickets</span><span>promedio ${formatMoney(Math.round(avg))}</span></div>
          <div class="bz-row"><span>Efectivo ${cashPct}%</span><span>QR / tarjeta ${100 - cashPct}%</span></div>
        </div>`;
      // Gráfico (barras simples, sin librerías)
      let bars = [];
      if (bizDays > 31) {
        for (let w = Math.ceil(bizDays / 7) - 1; w >= 0; w--) {
          const wd = bizDayList(7, w * 7);
          bars.push({ v: bizAgg(wd).tot, lbl: wd[0].slice(8, 10) + '/' + wd[0].slice(5, 7) });
        }
      } else {
        const dn = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
        bars = days.map(d => { const [y, m, dd] = d.split('-').map(Number); return { v: Number((dailyStats[d] || {}).tot || 0), lbl: bizDays <= 15 ? dn[new Date(y, m - 1, dd).getDay()] : (dd === 1 || dd % 5 === 0 ? String(dd) : '') }; });
      }
      const max = Math.max(1, ...bars.map(b => b.v));
      html += `<div class="bz-card"><div class="bz-h">📊 Ventas por ${bizDays > 31 ? 'semana' : 'día'}</div>
        <div class="bz-chart" role="img" aria-label="Ventas por ${bizDays > 31 ? 'semana' : 'día'}">${bars.map(b => `<div class="bz-col" title="${escapeHtml(b.lbl)} · ${formatMoney(b.v)}"><div class="bz-bar" style="height:${Math.max(b.v > 0 ? 3 : 0, Math.round(b.v / max * 100))}%"></div><span>${escapeHtml(b.lbl)}</span></div>`).join('')}</div></div>`;
      // Horas pico y mejor día (con las ventas que tiene este equipo)
      const from = Date.now() - bizDays * 86400000;
      const hours = new Array(12).fill(0), wdays = new Array(7).fill(0); let hTot = 0;
      sales.forEach(s => {
        if (!s || s.entryType || s.voidOf || !s.isoDate) return;
        const t = new Date(s.isoDate); if (t.getTime() < from) return;
        const v = Number(s.total || 0); hours[Math.floor(t.getHours() / 2)] += v; wdays[t.getDay()] += v; hTot += v;
      });
      if (hTot > 0) {
        const top = hours.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v).slice(0, 3).filter(x => x.v > 0);
        const wdNames = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
        const best = wdays.indexOf(Math.max(...wdays));
        html += `<div class="bz-card"><div class="bz-h">🕐 Horas pico</div>${top.map(x => `<div class="bz-hour"><span>${String(x.i * 2).padStart(2, '0')}–${String(x.i * 2 + 2).padStart(2, '0')} h</span><div class="bz-hbar"><div style="width:${Math.round(x.v / top[0].v * 100)}%"></div></div><b>${Math.round(x.v / hTot * 100)}%</b></div>`).join('')}
          <div class="pm-sub" style="margin-top:6px;">Mejor día: <b>${wdNames[best]}</b></div></div>`;
      }
      // Más vendidos
      const list = Object.entries(cur.items).map(([code, v]) => {
        const p = products.find(x => String(x.code) === String(code));
        const name = (p && p.name) || (typeof dailyNameOf === 'function' ? dailyNameOf(code) : '') || code;
        const gain = Number(v[2] || 0) > 0 ? Number(v[1]) - Number(v[2]) : (p && Number(p.purchaseCost) > 0 ? Number(v[1]) - Number(p.purchaseCost) * Number(v[0]) : null);
        return { code, name, q: v[0], rev: v[1], gain };
      }).filter(x => x.q > 0).sort((a, b) => bizSort === 'gain' ? (Number(b.gain ?? -1e12) - Number(a.gain ?? -1e12)) : (b.q - a.q));
      const shown = window.__bizAllTop ? list : list.slice(0, 10);
      html += `<div class="bz-card"><div class="bz-h">🔥 Más vendidos</div>
        <div class="bz-periods" style="margin-bottom:6px;"><span class="pm-sub" style="align-self:center;">Ordenar:</span><button type="button" class="btn ${bizSort === 'units' ? 'btn-white' : ''}" onclick="bizSetSort('units')">Unidades</button><button type="button" class="btn ${bizSort === 'gain' ? 'btn-white' : ''}" onclick="bizSetSort('gain')">Ganancia</button></div>
        ${shown.length ? shown.map((x, i) => `<div class="bz-top"><div><b>${i + 1}. ${escapeHtml(x.name)}</b><div class="pm-sub">${formatMoney(x.rev)} · gan. ${x.gain === null ? '—' : formatMoney(x.gain)}</div></div><span>${x.q} u.</span></div>`).join('') : '<div class="pm-sub">Sin ventas en el período.</div>'}
        ${list.length > 10 ? `<button class="btn" type="button" style="width:100%; margin-top:6px;" onclick="window.__bizAllTop=!window.__bizAllTop; renderBizV23()">${window.__bizAllTop ? 'Ver solo los 10 primeros' : `Ver todos (${list.length})`}</button>` : ''}</div>`;
      // Costos y ganancia (fila de contadores que filtran)
      const infos = products.filter(p => p && !p.deleted).map(p => ({ p, ...bizMarginInfo(p) }));
      const cnt = k => infos.filter(x => x.k === k).length;
      const chips = [['red', '🔴', 'Recargo bajo'], ['yellow', '🟡', 'Para revisar'], ['green', '🟢', 'Correctos'], ['none', '⚪', 'Sin costo']];
      const fl = bizCostFilter ? infos.filter(x => x.k === bizCostFilter).sort((a, b) => (a.margin ?? 999) - (b.margin ?? 999)) : [];
      html += `<div class="bz-card"><div class="bz-h">💰 Costos y ganancia</div>
        <div class="bz-chips">${chips.map(([k, e, l]) => `<button type="button" class="btn bz-chip ${bizCostFilter === k ? 'btn-white' : ''}" onclick="bizSetCost('${k}')" title="${l}" aria-label="${l}: ${cnt(k)}">${e} ${cnt(k)}</button>`).join('')}</div>
        ${bizCostFilter ? `<div class="pm-sub" style="margin:6px 0;">${chips.find(c => c[0] === bizCostFilter)[2]}:</div>` + (fl.length ? fl.slice(0, window.__bizAllCost ? 999 : 8).map(x => `<div class="bz-top"><div><b>${escapeHtml(x.p.name)}</b><div class="pm-sub">${x.k === 'none' ? 'precio ' + formatMoney(x.price) : `costo ${formatMoney(x.cost)} · precio ${formatMoney(x.price)} · recargo ${x.margin.toFixed(0)}%`}</div></div>${x.k === 'none' ? `<button class="btn btn-amber" type="button" onclick="bizLoadCost('${escAttr(x.p.code)}')">Cargar costo</button>` : ''}</div>`).join('') + (fl.length > 8 && !window.__bizAllCost ? `<button class="btn" type="button" style="width:100%; margin-top:6px;" onclick="window.__bizAllCost=true; renderBizV23()">Ver los ${fl.length}</button>` : '') : '<div class="pm-sub">Ninguno.</div>') : '<div class="pm-sub" style="margin-top:6px;">Tocá un contador para ver esos productos.</div>'}
      </div>`;
      // Sin ventas en el período (plegado)
      const sold = new Set(Object.keys(cur.items));
      const zero = products.filter(p => p && !p.deleted && !sold.has(String(p.code))).sort((a, b) => Number(b.stock || 0) - Number(a.stock || 0));
      html += `<details class="bz-card"><summary class="bz-h" style="cursor:pointer;">🧊 Sin ventas en el período (${zero.length})</summary>${zero.slice(0, 60).map(p => `<div class="bz-top"><span>${escapeHtml(p.name)}</span><span class="pm-sub">stock ${Number(p.stock || 0)}</span></div>`).join('') || '<div class="pm-sub">Todos tuvieron movimiento.</div>'}</details>`;
      return html;
    }
    function renderBizV23() {
      const tab = document.getElementById('tabRotation');
      if (!tab) return;
      let host = document.getElementById('bizV23');
      if (!host) {
        host = document.createElement('div'); host.id = 'bizV23';
        Array.from(tab.children).forEach(ch => { ch.style.display = 'none'; });
        tab.insertBefore(host, tab.firstChild);
      }
      host.innerHTML = bizHtml();
    }
    function bizSetDays(n) { bizDays = n; window.__bizAllTop = false; renderBizV23(); }
    function bizSetSort(s) { bizSort = s; renderBizV23(); }
    function bizSetCost(k) { bizCostFilter = bizCostFilter === k ? '' : k; window.__bizAllCost = false; renderBizV23(); }
    function bizLoadCost(code) {
      const p = products.find(x => String(x.code) === String(code)); if (!p) return;
      openPasoModal('bizCostModal', 'Costo de ' + p.name, `
        <p class="pm-sub" style="margin-bottom:8px;">Precio de venta: ${formatMoney(p.price)}. ¿Cuánto te cuesta a vos?</p>
        <input class="input-ctrl" id="bizCostInput" type="number" min="1" inputmode="numeric" style="margin-bottom:10px;"/>
        <button class="btn btn-green btn-lg" type="button" style="width:100%;" onclick="bizSaveCost('${escAttr(code)}')">Guardar</button>`, 380);
      setTimeout(() => document.getElementById('bizCostInput')?.focus(), 60);
    }
    function bizSaveCost(code) {
      const v = Number(document.getElementById('bizCostInput')?.value || 0);
      if (!v || v <= 0) { showToast('Escribí el costo', true); return; }
      const p = products.find(x => String(x.code) === String(code)); if (!p) return;
      p.purchaseCost = v; p.updatedAt = Date.now();
      saveData(KEYS.PRODUCTS, products); try { pushToCloud(); } catch (e) {}
      closePasoModal('bizCostModal'); renderBizV23();
      showToast('✓ Costo guardado');
    }
    if (typeof switchAdminTab === 'function') {
      const _baseSwitchAdminTab30 = switchAdminTab;
      switchAdminTab = function (tabId, btn) {
        const r = _baseSwitchAdminTab30(tabId, btn);
        if (tabId === 'tabRotation') { try { renderBizV23(); } catch (e) { console.error(e); } }
        return r;
      };
    }

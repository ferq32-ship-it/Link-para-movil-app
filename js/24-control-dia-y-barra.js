    /* =========================================================
       v22: CONTROL DEL DÍA, SEGURIDAD COMO SECCIÓN, SIN VISTA DUEÑO,
       ARQUEO DISCRETO Y BARRA "☰ MÁS" EN EL CELULAR
       ========================================================= */

    /* ---------- Sin Vista Dueño: todo pasa por Admin ---------- */
    // Cualquier camino viejo a la Vista Dueño (link ?mode=movil, botones) abre Admin con el PIN.
    switchToMobileOwnerMode = function () {
      try { document.getElementById('mobileOwnerView').style.display = 'none'; document.getElementById('cashierView').style.display = 'block'; } catch (e) {}
      openPinModal();
    };
    // Entrar a Admin con el PIN del dueño también deja usar la caja en ese equipo (el PIN es más fuerte que el código).
    if (typeof openAdminPanel === 'function') {
      const openAdminPanelV22 = openAdminPanel;
      openAdminPanel = function () {
        try { entrySessionUnlocked = true; sessionStorage.setItem(ENTRY_UNLOCKED_SESSION_KEY, '1'); closeModal('entryGateModal'); } catch (e) {}
        return openAdminPanelV22.apply(this, arguments);
      };
    }

    /* ---------- Secciones nuevas: Seguridad y Control del día ---------- */
    function setupDailyAndSecurityTabs() {
      if (typeof admEnsureTab !== 'function') return;
      const sec = admEnsureTab('tabSecurity');
      if (!document.getElementById('securityBody')) sec.innerHTML = '<div id="securityBody"></div>';
      const daily = admEnsureTab('tabDaily');
      if (document.getElementById('dailyBody')) return;
      daily.innerHTML = `<div id="dailyBody">
          <div id="dailyPrizes"></div>
          <div id="dailyNotes"></div>
          <h4 class="daily-h">🔎 Para revisar hoy</h4><div id="dailyReview"></div>
          <h4 class="daily-h">🚚 Pedidos y recepciones</h4><div id="dailyOrdersTracking"></div>
          <h4 class="daily-h">💰 Control Mercado Pago</h4><div id="dailyMp"></div>
        </div>`;
      // Se mudan las partes de la vieja Vista Dueño (mismos elementos, así sus funciones siguen andando).
      const move = (node, to) => { if (node && to) to.appendChild(node); };
      const noteCard = document.getElementById('mobNoteInput')?.closest('.mob-card');
      move(document.getElementById('mobPrizesWarn'), document.getElementById('dailyPrizes'));
      move(noteCard, document.getElementById('dailyNotes'));
      move(document.getElementById('mobReviewBox'), document.getElementById('dailyReview'));
      const mpCard = document.getElementById('mobMpControl')?.closest('.mob-card');
      move(mpCard, document.getElementById('dailyMp'));
    }
    function renderDailyTab() {
      try { renderPrizesWarnings(); } catch (e) {}
      try { renderOwnerNotesEverywhere(); } catch (e) {}
      try { renderMobileReview(); } catch (e) {}
      try { renderOrdersTracking('dailyOrdersTracking'); } catch (e) {}
      const t = document.getElementById('dailyOrdersTracking');
      if (t && !t.innerHTML.trim()) t.innerHTML = '<div class="pm-sub" style="padding:4px 0;">No hay pedidos en camino ni recepciones por aprobar.</div>';
    }
    // Seguridad se dibuja dentro de su sección (antes era una ventana aparte).
    openSecurityModal = function () {
      const admin = document.getElementById('adminModal');
      if (!admin || !admin.classList.contains('open')) { openPinModal(); return; }
      admOpen('tabSecurity');
    };
    renderSecurityModal = function () {
      const body = document.getElementById('securityBody');
      if (!body) return;
      const q = document.getElementById('secSensSearch')?.value || '';
      body.innerHTML = securityHtml();
      if (q) { const inp = document.getElementById('secSensSearch'); if (inp) { inp.value = q; renderSensSearch(); } }
    };
    function adminSectionOpen(tabId) {
      const admin = document.getElementById('adminModal');
      return Boolean(admin && admin.classList.contains('open') && !admin.classList.contains('adm-menu') && document.getElementById(tabId)?.classList.contains('active'));
    }
    if (typeof switchAdminTab === 'function') {
      const switchAdminTabV22 = switchAdminTab;
      switchAdminTab = function (tabId) {
        setupDailyAndSecurityTabs();
        const r = switchAdminTabV22.apply(this, arguments);
        if (tabId === 'tabSecurity') renderSecurityModal();
        if (tabId === 'tabDaily') renderDailyTab();
        return r;
      };
    }

    /* ---------- Arqueo sorpresa discreto: botón arriba, sin ventana que salte ---------- */
    checkSurpriseCount = function () {
      const btn = document.getElementById('arqueoPendingBtn');
      if (!btn) return;
      const req = isCashierDevice() ? pendingSurpriseCount() : null;
      btn.style.display = req ? '' : 'none';
      btn.dataset.req = req ? req.reqId : '';
      if (!req && document.getElementById('surpriseCountModal')) closePasoModal('surpriseCountModal');
      updateTopMore();
    };
    function openSurpriseCountNow() {
      const req = pendingSurpriseCount();
      if (!req) { checkSurpriseCount(); return; }
      openPasoModal('surpriseCountModal', '💰 Arqueo pedido por el dueño', `
        <p style="font-size:0.92rem; color:#fff; margin-bottom:10px;">Contá todo el efectivo del cajón (billetes y monedas) y escribí el total.</p>
        <input class="input-ctrl" id="surpriseCountInput" type="number" min="0" inputmode="numeric" placeholder="Total contado $" style="font-size:1.2rem; text-align:center;" onkeydown="if(event.key==='Enter') saveSurpriseCount('${escAttr(req.reqId)}')"/>
        <div style="display:flex; gap:8px; margin-top:12px;">
          <button class="btn btn-green" type="button" style="flex:1;" onclick="saveSurpriseCount('${escAttr(req.reqId)}')">Enviar</button>
          <button class="btn" type="button" onclick="closePasoModal('surpriseCountModal')">Después</button>
        </div>`, 420);
      setTimeout(() => document.getElementById('surpriseCountInput')?.focus(), 80);
    }
    if (typeof saveSurpriseCount === 'function') {
      const saveSurpriseCountV22 = saveSurpriseCount;
      saveSurpriseCount = function () { const r = saveSurpriseCountV22.apply(this, arguments); checkSurpriseCount(); return r; };
    }

    /* ---------- Barra de arriba: en el celu, "☰ Más" ---------- */
    // Botones que van dentro de "☰ Más" en el celu; los que aparecen solos cuentan como pendientes.
    const TOP_PENDING_IDS = ['ordersToReceiveBtn', 'labelsPendingBtn', 'welcomePendingBtn', 'winnersPendingBtn', 'arqueoPendingBtn', 'buzonPendingBtn', 'btnHeldSales'];
    function topActionButtons() {
      const bar = document.querySelector('#cashierView .topbar-actions');
      if (!bar) return [];
      return Array.from(bar.children).filter(el => el.tagName === 'BUTTON' && !['topAdminBtn', 'topMoreBtn'].includes(el.id));
    }
    function isPendingVisible(el) { return el && el.style.display !== 'none'; }
    function updateTopMore() {
      const n = TOP_PENDING_IDS.map(id => document.getElementById(id)).filter(el => el && isPendingVisible(el) && el.closest('.topbar-actions')).length;
      const c = document.getElementById('topMoreCount');
      if (c) c.textContent = n ? ' · ' + n : '';
      const b = document.getElementById('topMoreBtn');
      if (b) b.classList.toggle('btn-amber', n > 0);
    }
    function toggleTopMore() {
      const old = document.getElementById('topMoreMenu');
      if (old) { old.remove(); return; }
      const list = topActionButtons().filter(el => isPendingVisible(el));
      const menu = document.createElement('div');
      menu.id = 'topMoreMenu';
      menu.innerHTML = list.map((el, i) => {
        const pending = TOP_PENDING_IDS.includes(el.id);
        return `<button type="button" class="top-more-item${pending ? ' pending' : ''}" data-i="${i}">${escapeHtml(el.textContent.replace(/\s+/g, ' ').trim())}${pending ? ' <span class="dot">●</span>' : ''}</button>`;
      }).join('') || '<div class="pm-sub" style="padding:10px;">Nada por ahora.</div>';
      menu.querySelectorAll('.top-more-item').forEach(b => b.addEventListener('click', () => { const el = list[Number(b.dataset.i)]; menu.remove(); if (el) el.click(); }));
      document.body.appendChild(menu);
      setTimeout(() => document.addEventListener('click', function off(ev) { if (!menu.contains(ev.target) && ev.target.id !== 'topMoreBtn') { menu.remove(); document.removeEventListener('click', off, true); } }, true), 0);
    }
    // Se actualiza el contador cuando aparecen o desaparecen botones.
    try {
      const bar = document.querySelector('#cashierView .topbar-actions');
      if (bar) new MutationObserver(() => updateTopMore()).observe(bar, { attributes: true, subtree: true, attributeFilter: ['style'] });
    } catch (e) {}
    // La venta en espera también es un pendiente: su botón se muestra en la barra del celu dentro de "☰ Más".
    setTimeout(() => {
      try {
        const held = document.getElementById('btnHeldSales');
        const bar = document.querySelector('#cashierView .topbar-actions');
        if (held && bar && window.matchMedia('(max-width: 760px)').matches) bar.insertBefore(held, document.getElementById('topAdminBtn'));
      } catch (e) {}
      setupDailyAndSecurityTabs(); checkSurpriseCount(); updateTopMore();
    }, 600);

    /* ---------- "Cargar productos" (lector y planilla) pasa a Más herramientas ---------- */
    try {
      const tools = document.querySelector('#pmTools > div');
      if (tools && !tools.querySelector('[data-loader]')) tools.insertAdjacentHTML('afterbegin', '<button class="btn btn-amber" data-loader="1" onclick="openProductLoader()" type="button">📋 Cargar productos (lector o planilla)</button>');
    } catch (e) {}

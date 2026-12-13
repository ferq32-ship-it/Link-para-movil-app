    /* =========================================================
       ADMIN COMO MENÚ (v21): al abrir, botones grandes; cada sección
       se abre a pantalla completa con "← Menú" y su título fijo arriba.
       ========================================================= */
    const ADM_TILES = [
      { tab: 'tabProducts', icon: '📦', label: 'Productos y Stock' },
      { tab: 'tabSales', icon: '📊', label: 'Ventas y Turnos' },
      { tab: 'tabRestock', icon: '🚚', label: 'Reposición' },
      { tab: 'tabCustomers', icon: '🎯', label: 'Clientes y Puntos' },
      { tab: 'tabRotation', icon: '📈', label: 'Resumen del negocio' },
      { tab: 'tabSecurity', icon: '🔒', label: 'Seguridad' },
      { tab: 'tabPromos', icon: '🎬', label: 'Promos 2da pantalla' },
      { tab: 'tabConfig', icon: '☁️', label: 'Nube, WhatsApp y PIN' },
      { tab: 'tabDaily', icon: '✅', label: 'Control del día' },
      { tab: 'tabMaintenance', icon: '🧹', label: 'Mantenimiento' }
    ];
    function admSetup() {
      const modal = document.getElementById('adminModal');
      if (!modal || document.getElementById('admMenu')) return;
      const box = modal.querySelector('.modal-box');
      const head = modal.querySelector('.modal-head');
      const btns = head && head.querySelector('div');
      // Los botones viejos de arriba pasan al menú (se sacan para no tenerlos repetidos).
      if (btns) btns.remove();
      const x = document.createElement('button');
      x.className = 'btn adm-x'; x.type = 'button'; x.textContent = '✕'; x.title = 'Cerrar Admin';
      x.onclick = () => closeModal('adminModal');
      head.appendChild(x);
      const bar = document.createElement('div');
      bar.id = 'admBar';
      bar.innerHTML = '<button class="btn" type="button" onclick="admShowMenu()">← Menú</button><strong id="admBarTitle"></strong>';
      head.insertAdjacentElement('afterend', bar);
      const menu = document.createElement('div');
      menu.id = 'admMenu';
      menu.innerHTML = '<div class="adm-grid">' + ADM_TILES.map(t => `<button type="button" class="adm-tile" onclick="${t.tab ? `admOpen('${t.tab}')` : t.fn}"><span class="adm-ico">${t.icon}</span><span>${t.label}</span></button>`).join('') + '</div>' +
        `<div class="adm-mini">
          <button class="btn btn-green" type="button" onclick="downloadFullBackup('completa')" title="Copia de todo, con las ventas archivadas">💾 Copia</button>
          <button class="btn" type="button" onclick="manualSyncNow()">🔄 Sincronizar</button>
        </div>`;
      bar.insertAdjacentElement('afterend', menu);
      admShowMenu();
    }
    function admScrollTop() {
      const m = document.getElementById('adminModal');
      [m, m && m.querySelector('.modal-box')].forEach(el => { if (el) try { el.scrollTop = 0; } catch (e) {} });
    }
    function admShowMenu() {
      const m = document.getElementById('adminModal');
      if (!m) return;
      m.classList.add('adm-menu');
      admScrollTop();
    }
    function admOpen(tabId) {
      const btn = document.querySelector(`#adminModal .tab-btn[onclick*="'${tabId}'"]`);
      switchAdminTab(tabId, btn);
    }
    // Secciones nuevas que no tienen pestaña vieja (Seguridad y Control del día).
    function admEnsureTab(tabId) {
      let el = document.getElementById(tabId);
      if (el) return el;
      const last = document.querySelector('#adminModal .tab-content:last-of-type') || document.querySelector('#adminModal .tab-content');
      el = document.createElement('div');
      el.className = 'tab-content'; el.id = tabId;
      last.parentElement.insertBefore(el, last.nextSibling);
      const tabs = document.querySelector('#adminModal .admin-tabs');
      if (tabs && !tabs.querySelector(`[onclick*="'${tabId}'"]`)) {
        const b = document.createElement('button');
        b.className = 'tab-btn'; b.setAttribute('onclick', `switchAdminTab('${tabId}', this)`);
        tabs.appendChild(b);
      }
      return el;
    }
    // Cualquier cambio de sección (desde el menú o desde otro lado) abre la sección a pantalla completa.
    if (typeof switchAdminTab === 'function') {
      const switchAdminTabBase = switchAdminTab;
      switchAdminTab = function (tabId, btnEl) {
        const btn = btnEl || document.querySelector(`#adminModal .tab-btn[onclick*="'${tabId}'"]`);
        if (btn) switchAdminTabBase.call(this, tabId, btn);
        const m = document.getElementById('adminModal');
        if (m) m.classList.remove('adm-menu');
        const t = ADM_TILES.find(x => x.tab === tabId);
        const title = document.getElementById('admBarTitle');
        if (title) title.textContent = t ? t.icon + ' ' + t.label : '';
        admScrollTop();
      };
    }
    // Al abrir Admin se ve el menú.
    if (typeof openAdminPanel === 'function') {
      const openAdminPanelBase = openAdminPanel;
      openAdminPanel = function () {
        const r = openAdminPanelBase.apply(this, arguments);
        try { admSetup(); admShowMenu(); } catch (e) { console.error(e); }
        return r;
      };
    }
    admSetup();

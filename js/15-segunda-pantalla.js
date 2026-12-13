    /* =========================================================
       SECOND SCREEN LAUNCHER & CUSTOMER DISPLAY CONTROLLER
       ========================================================= */
    // Abre la pantalla del cliente directo en el otro monitor, ocupándolo entero.
    // La primera vez Chrome pide permiso para "administrar ventanas en todas tus pantallas": hay que tocar Permitir.
    let secondScreenWin = null;
    async function openSecondScreen() {
      const url = window.location.href.split('?')[0] + '?screen=cliente';
      let target = null;
      try {
        if ('getScreenDetails' in window) {
          const sd = await window.getScreenDetails();
          target = (sd.screens || []).find(s => s !== sd.currentScreen && !s.isPrimary) || (sd.screens || []).find(s => s !== sd.currentScreen) || null;
        }
      } catch (e) { target = null; }
      const features = target
        ? `popup,left=${target.availLeft},top=${target.availTop},width=${target.availWidth},height=${target.availHeight}`
        : 'popup,width=1280,height=720';
      let w = null;
      try { w = window.open(url, 'PasoSegundaPantalla', features); } catch (e) { w = null; }
      if (!w) {
        showToast('Chrome no dejó abrir la ventana. Tocá de nuevo "Segunda Pantalla" (y si aparece el aviso de ventanas bloqueadas, elegí Permitir siempre).', true);
        return;
      }
      secondScreenWin = w;
      if (target) {
        try { w.moveTo(target.availLeft, target.availTop); w.resizeTo(target.availWidth, target.availHeight); } catch (e) {}
        showToast('✓ Pantalla del cliente abierta en el otro monitor. Tocala una vez para que quede en pantalla completa.');
      } else {
        showToast('Pantalla del cliente abierta: arrastrala al otro monitor y tocala una vez para pantalla completa.');
      }
      broadcastState('INIT');
    }

    function toggleFullScreen() {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    }

    // Pantalla del cliente: al primer toque (o tecla) entra en pantalla completa.
    // Si por algo se sale, el próximo toque la vuelve a poner.
    function setupCustomerFullscreen() {
      const enter = () => {
        if (document.fullscreenElement) return;
        try { document.documentElement.requestFullscreen().catch(() => {}); } catch (e) {}
      };
      document.addEventListener('pointerdown', (e) => { if (!(e.target && e.target.closest && e.target.closest('#btnFullscreen'))) enter(); }, true);
      document.addEventListener('keydown', (e) => { if (e.key !== 'Escape' && e.key !== 'F11') enter(); }, true);
      const hint = document.getElementById('custFullscreenHint');
      const upd = () => { if (hint) hint.style.display = document.fullscreenElement ? 'none' : 'block'; };
      document.addEventListener('fullscreenchange', upd);
      upd();
    }

    let promoIdx = 0;
    let promoInterval = null;
    let thanksTimeout = null;

    function initCustomerScreen() {
      document.body.classList.add('customer-mode');
      document.getElementById('cashierView').style.display = 'none';
      document.getElementById('mobileOwnerView').style.display = 'none';
      document.getElementById('customerView').style.display = 'flex';

      startPromoLoop();
      setupCustomerFullscreen();

      const initial = loadData(KEYS.LIVE_STATE, null);
      if (initial) applyCustomerState(initial);

      if (channel) {
        channel.onmessage = (ev) => applyCustomerState(ev.data);
      }
      window.addEventListener('storage', (ev) => {
        if (ev.key === KEYS.LIVE_STATE && ev.newValue) {
          applyCustomerState(JSON.parse(ev.newValue));
        }
        // La caja cambió la configuración o las promos: se leen de nuevo (ya no viajan en cada escaneo).
        if (ev.key === KEYS.CONFIG && ev.newValue) {
          try { config = { ...config, ...JSON.parse(ev.newValue) }; } catch (e) {}
        }
        if (ev.key === KEYS.PROMOS && ev.newValue) {
          try { const list = JSON.parse(ev.newValue); if (Array.isArray(list)) { promos = list; renderCurrentPromo(); } } catch (e) {}
        }
      });
    }

    function getWeightedPromoPlaylist() {
      if (!promos || promos.length === 0) return [];
      const playlist = [];
      promos.forEach(p => {
        playlist.push(p);
        if (p.featured) playlist.push(p);
      });
      return playlist;
    }

    function startPromoLoop() {
      renderCurrentPromo();
      clearInterval(promoInterval);
      promoInterval = setInterval(() => {
        const list = getWeightedPromoPlaylist();
        if (list.length > 0) {
          promoIdx = (promoIdx + 1) % list.length;
          renderCurrentPromo();
        }
      }, 6500);
    }

    function renderCurrentPromo() {
      const stage = document.getElementById('custPromoStage');
      const list = getWeightedPromoPlaylist();
      stage.classList.remove('promo-anim-fade', 'promo-anim-slide-up', 'promo-anim-slide-side', 'promo-anim-zoom');

      if (list.length === 0) {
        stage.style.background = '#050505';
        stage.style.color = '#ffffff';
        stage.innerHTML = `<h1 class="promo-headline">BIENVENIDOS A PASO</h1><p class="promo-desc">Bebidas y Mini Market</p>`;
        return;
      }
      const p = list[promoIdx % list.length];
      const motion = p.motion || 'fade';
      const motionClass = motion === 'slide-up' ? 'promo-anim-slide-up'
        : (motion === 'slide-side' ? 'promo-anim-slide-side'
        : (motion === 'zoom' ? 'promo-anim-zoom' : 'promo-anim-fade'));

      const bg = p.bgColor || '#050505';
      const fg = p.textColor || '#ffffff';
      const scale = Number(p.fontScale || 1);

      stage.style.background = bg;
      stage.style.color = fg;
      void stage.offsetWidth;
      stage.classList.add(motionClass);

      if (p.type === 'media') {
        if (p.mediaType === 'video') {
          stage.innerHTML = `<video class="promo-media" src="${p.dataUrl}" autoplay muted loop playsinline></video>`;
        } else {
          stage.innerHTML = `<img class="promo-media" src="${p.dataUrl}" alt="Promo" />`;
        }
      } else {
        const titlePx = (4.2 * scale).toFixed(2);
        const descPx = (1.65 * scale).toFixed(2);
        const pricePx = (4.6 * scale).toFixed(2);
        stage.innerHTML = `
          <div class="promo-tag" style="border-color:${fg}; color:${fg};">${p.tag || 'PROMO'}</div>
          <div class="promo-headline" style="color:${fg}; font-size:${titlePx}rem;">${escapeHtml(p.title)}</div>
          <div class="promo-desc" style="color:${fg}; opacity:0.88; font-size:${descPx}rem;">${p.desc || ''}</div>
          ${p.price ? `<div class="promo-price" style="color:${fg}; border-color:${fg}; font-size:${pricePx}rem;">${p.price}</div>` : ''}
        `;
      }
    }

    function applyCustomerState(state) {
      if (!state) return;
      if (state.config) config = state.config;
      if (state.promos) promos = state.promos;

      const promoStage = document.getElementById('custPromoStage');
      const cartStage = document.getElementById('custCartStage');
      const thanksStage = document.getElementById('custThanksStage');

      if (state.eventType === 'SALE_COMPLETED') {
        cartStage.classList.remove('active');
        promoStage.style.display = 'none';
        thanksStage.classList.add('active');

        const subEl = document.getElementById('custThanksSub');
        const ls = state.extra && state.extra.loyaltySummary;
        if (ls) {
          subEl.innerHTML = `🎯 ¡Hola <strong style="color:#fff;">${escapeHtml(ls.name)}</strong>! Sumaste <strong style="color:#fbbf24;">+${ls.earnedPoints} pts</strong> · Saldo total: <strong style="color:#fbbf24;">${ls.newBalance} pts</strong>`;
        } else {
          subEl.textContent = 'Paso — Bebidas y Mini Market';
        }

        clearTimeout(thanksTimeout);
        thanksTimeout = setTimeout(() => {
          thanksStage.classList.remove('active');
          promoStage.style.display = 'flex';
        }, 4000);
        return;
      }

      if (!state.cart || state.cart.length === 0) {
        thanksStage.classList.remove('active');
        cartStage.classList.remove('active');
        promoStage.style.display = 'flex';
        return;
      }

      thanksStage.classList.remove('active');
      promoStage.style.display = 'none';
      cartStage.classList.add('active');

      const listEl = document.getElementById('custItemsList');
      listEl.innerHTML = '';
      let total = 0;

      state.cart.forEach(item => {
        const sub = item.price * item.qty;
        total += sub;
        const row = document.createElement('div');
        row.className = 'cust-row';
        row.innerHTML = `
          <div>
            <span class="cust-row-qty">${item.qty}x</span>
            <span class="cust-row-name">${escapeHtml(item.name)}</span>
          </div>
          <div class="cust-row-sub">${formatMoney(sub)}</div>
        `;
        listEl.appendChild(row);
      });

      // v24: el total es el que calculó la caja (packs incluidos). La pantalla no hace cuentas propias.
      if (state.extra && state.extra.view && Number.isFinite(Number(state.extra.view.total))) total = Number(state.extra.view.total);
      document.getElementById('custTotalVal').textContent = formatMoney(total);

      const loyBadge = document.getElementById('custLoyaltyBadge');
      if (state.customerInfo) {
        loyBadge.textContent = `🎯 ${state.customerInfo.name} · Tenés ${state.customerInfo.points} pts (+${state.customerInfo.earnedNow} pts con esta compra)`;
        loyBadge.classList.add('visible');
      } else {
        loyBadge.classList.remove('visible');
      }
      // Renglón chico: "Te faltan $X para otra chance" (solo socios y solo si falta poco).
      const hint = document.getElementById('custChanceHint');
      if (hint) {
        const need = state.customerInfo ? Number(state.customerInfo.chanceNeed || 0) : 0;
        if (need > 0 && !state.qrActive && !state.cardActive) {
          hint.textContent = `🎟️ Te faltan ${formatMoney(need)} para sumar otra chance del sorteo`;
          hint.style.display = 'block';
        } else hint.style.display = 'none';
      }

      const cardBox = document.getElementById('custCardCard');
      if (cardBox) {
        // Se oculta y se muestra desde acá (no depende de la hoja de estilos).
        const showCard = !!state.cardActive && total > 0;
        cardBox.classList.toggle('visible', showCard);
        cardBox.style.display = showCard ? 'flex' : 'none';
      }
      const qrCard = document.getElementById('custQrCard');
      const qrAmtLabel = document.getElementById('custQrAmountLabel');
      if (state.qrActive) {
        const amt = (state.qrDisplayAmount !== null && state.qrDisplayAmount !== undefined) ? state.qrDisplayAmount : total;
        // El QR con el monto llega de Mercado Pago; mientras se genera, se avisa; si no hay, va el QR fijo.
        const qrContent = state.mpQrPayload ? state.mpQrPayload : (state.mpPending ? 'loading' : null);
        const qrBox = document.getElementById('custQrContainer');
        const qrKey = String(qrContent) + '|' + String((config.mpQrImage || '').length) + '|' + (config.mpAlias || '');
        if (qrBox.dataset.qrShown !== qrKey) {
          renderQrInto(qrBox, qrContent);
          qrBox.dataset.qrShown = qrKey;
        }
        qrCard.classList.add('visible');
        if (amt < total) {
          qrAmtLabel.textContent = `Pago mixto · Transferir por QR: ${formatMoney(amt)}`;
          qrAmtLabel.style.display = 'block';
        } else {
          qrAmtLabel.style.display = 'none';
        }
      } else {
        qrCard.classList.remove('visible');
        qrAmtLabel.style.display = 'none';
        document.getElementById('custQrContainer').dataset.qrShown = '';
      }
    }

    function updateClocks() {
      const now = new Date();
      const t = now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const c1 = document.getElementById('cashierClock');
      const c2 = document.getElementById('custClock');
      if (c1) c1.textContent = t;
      if (c2) c2.textContent = t;
    }
    setInterval(updateClocks, 1000);
    updateClocks();

    const BACKUP_DATE_KEY = 'paso_pos_last_backup_date_v1';
    let eodReminderDismissed = false;

    function downloadFullBackupWithMark() {
      downloadFullBackup();
      const todayStr = new Date().toLocaleDateString('es-AR');
      localStorage.setItem(BACKUP_DATE_KEY, todayStr);
      const banner = document.getElementById('eodBackupBanner');
      if (banner) banner.style.display = 'none';
    }

    function dismissEodBackupBanner() {
      eodReminderDismissed = true;
      const banner = document.getElementById('eodBackupBanner');
      if (banner) banner.style.display = 'none';
    }

    function checkEndOfDayBackupReminder() {
      if (eodReminderDismissed) return;
      if (document.body.classList.contains('customer-mode')) return;   // v28: nunca en la pantalla del cliente
      const now = new Date();
      const hour = now.getHours();
      const todayStr = now.toLocaleDateString('es-AR');
      const lastBackupDate = localStorage.getItem(BACKUP_DATE_KEY) || '';
      const todaySalesCount = filterSalesByPeriod('today').length;
      const banner = document.getElementById('eodBackupBanner');
      if (!banner) return;

      if (hour >= 20 && todaySalesCount > 0 && lastBackupDate !== todayStr) {
        banner.style.display = 'flex';
      } else {
        banner.style.display = 'none';
      }
    }
    setInterval(checkEndOfDayBackupReminder, 60000);

    // Keyboard shortcuts for cashier speed (F2 Cash, F4 QR, F8 Mixed, Esc close modals)
    document.addEventListener('keydown', (e) => {
      if (document.body.classList.contains('customer-mode')) return;
      if (document.getElementById('mobileOwnerView')?.style.display === 'flex') return;

      const anyModalOpen = Array.from(document.querySelectorAll('.modal-backdrop')).some(m => m.classList.contains('open'));

      // Esc lo maneja js/17-ventanas-y-lector.js (cierra la ventana de más arriba).

      if (anyModalOpen) return;

      if (e.key === 'F2') {
        e.preventDefault();
        openCashModal();
      } else if (e.key === 'F4') {
        e.preventDefault();
        triggerQrPayment();
      } else if (e.key === 'F8') {
        e.preventDefault();
        openMixedModal();
      } else if (e.key === 'F6' && config.pointEnabled) {
        e.preventDefault();
        triggerCardPayment();
      }
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('screen') === 'cliente') {
      initCustomerScreen();
    } else {
      renderQuickButtons();
      renderCart();
      renderSelectedCustomerUI();
      renderLowStockIndicators();
      checkEndOfDayBackupReminder();
      broadcastState('INIT');
      if (getFirebaseEndpoint()) pullFromCloud(false);
      let wasUnlocked = false;
      try { wasUnlocked = sessionStorage.getItem(ENTRY_UNLOCKED_SESSION_KEY) === '1'; } catch (e) {}
      if (params.get('mode') === 'movil') {
        // Link directo a la Vista Dueño (pide el PIN de administrador).
        switchToMobileOwnerMode();
      } else if (!wasUnlocked && !entrySessionUnlocked) {
        openEntryGateModal();
      }
    }

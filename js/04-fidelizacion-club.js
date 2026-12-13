    /* =========================================================
       LOYALTY / CUSTOMER POINTS SYSTEM (CLUB PASO)
       ========================================================= */
    function cleanDni(raw) {
      return String(raw || '').replace(/\D/g, '');
    }

    function calculateEarnedPoints(totalPesos) {
      const rate = Number(config.pesosPerPoint || 100);
      if (rate <= 0) return 0;
      return Math.floor(Number(totalPesos || 0) / rate);
    }

    // Cuánto le falta a esta compra para sumar otra chance (0 = no mostrar el aviso).
    // Solo si falta poco: hasta el monto de "Mostrar aviso si faltan menos de $…" (por defecto $2.000).
    // v28: lo acumulado de compras anteriores (dentro del período del sorteo) que todavía no llegó a una chance.
    function chanceCarryOf(cust, when) {
      if (!cust || !cust.chanceAcc) return 0;
      const cur = (typeof clubCurYm === 'function') ? clubCurYm(when ? new Date(when) : new Date()) : localYM(new Date());
      const ym = (typeof clubEffYm === 'function') ? clubEffYm(cust.chanceAcc.ym) : cust.chanceAcc.ym;
      return ym === cur ? Math.max(0, Number(cust.chanceAcc.amt || 0)) : 0;
    }
    function chanceNeedFor(totalNow, cust) {
      const step = Number(config.chanceStepPesos || 0);
      const max = config.chanceHintMax === undefined ? 2000 : Number(config.chanceHintMax || 0);
      const t = Number(totalNow || 0) + chanceCarryOf(cust);   // v28: cuenta lo acumulado
      if (step <= 0 || max <= 0 || Number(totalNow || 0) <= 0) return 0;
      const need = step - (t % step);
      return need > 0 && need <= max ? Math.ceil(need) : 0;
    }

    function getSelectedCustomer() {
      if (!selectedCustomerDni) return null;
      return customers.find(c => c.dni === selectedCustomerDni) || null;
    }

    function selectCustomerByDni(dni) {
      const cust = customers.find(c => c.dni === dni);
      if (!cust) return;
      selectedCustomerDni = cust.dni;
      document.getElementById('customerDniInput').value = '';
      document.getElementById('customerDropdown').style.display = 'none';
      renderSelectedCustomerUI();
      broadcastState('CART_UPDATE');
      focusScanner();
      // Si hoy es su cumpleaños y cumple el consumo mínimo, se le ofrece el regalo del local.
      try { maybeOfferBirthdayGift(cust.dni); } catch (e) {}
    }

    function clearSelectedCustomer() {
      selectedCustomerDni = null;
      renderSelectedCustomerUI();
      broadcastState('CART_UPDATE');
      focusScanner();
    }

    function renderSelectedCustomerUI() {
      const searchRow = document.getElementById('loyaltySearchRow');
      const pill = document.getElementById('activeCustomerPill');
      if (!searchRow || !pill) return;

      const cust = getSelectedCustomer();
      if (!cust) {
        searchRow.style.display = 'flex';
        pill.classList.remove('visible');
        return;
      }

      searchRow.style.display = 'none';
      pill.classList.add('visible');
      const earnedNow = calculateEarnedPoints(getCartTotal());
      document.getElementById('activeCustName').textContent = `👤 ${cust.name}`;
      document.getElementById('activeCustPointsInfo').textContent =
        `DNI ${cust.dni} · Tiene ${cust.points} pts` + (earnedNow > 0 ? ` (+${earnedNow} pts hoy)` : '');
      const hintEl = document.getElementById('activeCustRewardHint');
      if (hintEl) {
        const affordable = (rewards || []).filter(r => Number(cust.points) >= Number(r.pointsCost)).sort((a, b) => b.pointsCost - a.pointsCost);
        hintEl.textContent = affordable.length > 0
          ? `✓ Puede canjear: ${affordable[0].title}`
          : '';
      }
    }

    let custSearchActiveIndex = -1;

    function highlightCustDropdownItems() {
      const dd = document.getElementById('customerDropdown');
      if (!dd) return;
      const items = Array.from(dd.querySelectorAll('.search-item'));
      items.forEach((el, idx) => {
        if (idx === custSearchActiveIndex) {
          el.style.background = '#27272a';
          el.scrollIntoView({ block: 'nearest' });
        } else {
          el.style.background = idx === items.length - 1 && el.dataset.isAdd === '1' ? '#1c1910' : '';
        }
      });
    }

    function onCustomerSearchKeyDown(e) {
      const dd = document.getElementById('customerDropdown');
      const isOpen = dd && dd.style.display === 'block';
      const items = isOpen ? Array.from(dd.querySelectorAll('.search-item')) : [];

      if (e.key === 'ArrowDown' && items.length > 0) {
        e.preventDefault();
        custSearchActiveIndex = (custSearchActiveIndex + 1) % items.length;
        highlightCustDropdownItems();
        return;
      }
      if (e.key === 'ArrowUp' && items.length > 0) {
        e.preventDefault();
        custSearchActiveIndex = (custSearchActiveIndex - 1 + items.length) % items.length;
        highlightCustDropdownItems();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (isOpen && custSearchActiveIndex >= 0 && items[custSearchActiveIndex]) {
          items[custSearchActiveIndex].click();
          custSearchActiveIndex = -1;
          return;
        }
        findCustomerByInput();
      }
    }

    function onCustomerSearchInput() {
      const rawVal = document.getElementById('customerDniInput').value.trim();
      const q = stripAccents(rawVal);
      const dd = document.getElementById('customerDropdown');
      custSearchActiveIndex = -1;
      if (!q) {
        dd.style.display = 'none';
        return;
      }
      const cleanQ = cleanDni(q);
      const matches = customers.filter(c =>
        stripAccents(c.name).includes(q) || (cleanQ && c.dni.includes(cleanQ))
      );

      dd.innerHTML = '';
      matches.slice(0, 5).forEach((c, idx) => {
        const div = document.createElement('div');
        div.className = 'search-item';
        div.innerHTML = `
          <div>
            <strong>${escapeHtml(c.name)}</strong>
            <div style="font-size:0.76rem; color:#a1a1aa;">DNI: ${escapeHtml(c.dni)}</div>
          </div>
          <span class="badge badge-pts">${c.points} pts</span>
        `;
        div.onmouseenter = () => {
          custSearchActiveIndex = idx;
          highlightCustDropdownItems();
        };
        div.onclick = () => {
          custSearchActiveIndex = -1;
          selectCustomerByDni(c.dni);
        };
        dd.appendChild(div);
      });

      const addDiv = document.createElement('div');
      addDiv.className = 'search-item';
      addDiv.dataset.isAdd = '1';
      addDiv.style.background = '#1c1910';
      addDiv.innerHTML = `
        <span style="color:#fbbf24; font-weight:700;">➕ Anotar nuevo cliente con "${rawVal}"</span>
      `;
      addDiv.onmouseenter = () => {
        custSearchActiveIndex = matches.slice(0, 5).length;
        highlightCustDropdownItems();
      };
      addDiv.onclick = () => {
        custSearchActiveIndex = -1;
        openRegisterCustomerModal(rawVal);
      };
      dd.appendChild(addDiv);
      dd.style.display = 'block';
    }

    function findCustomerByInput() {
      const raw = document.getElementById('customerDniInput').value.trim();
      const dd = document.getElementById('customerDropdown');
      dd.style.display = 'none';
      if (!raw) return;

      const dniOnly = cleanDni(raw);
      const exactDni = dniOnly ? customers.find(c => c.dni === dniOnly) : null;
      if (exactDni) {
        selectCustomerByDni(exactDni.dni);
        showToast(`🎯 Cliente cargado: ${exactDni.name} (${exactDni.points} pts)`);
        return;
      }
      const byName = customers.find(c => c.name.toLowerCase().includes(raw.toLowerCase()));
      if (byName) {
        selectCustomerByDni(byName.dni);
        showToast(`🎯 Cliente cargado: ${byName.name} (${byName.points} pts)`);
        return;
      }

      openRegisterCustomerModal(raw);
    }

    (function initPosBirthdayDays() {
      const sel = document.getElementById('regCustBdayDay');
      if (!sel) return;
      for (let d = 1; d <= 31; d++) {
        const opt = document.createElement('option');
        opt.value = String(d).padStart(2, '0');
        opt.textContent = String(d);
        sel.appendChild(opt);
      }
    })();

    function normalizeBirthdayDDMM(raw) {
      const clean = String(raw || '').trim();
      const m = clean.match(/^(\d{1,2})[\/\-\.](\d{1,2})$/);
      if (!m) return '';
      const d = Number(m[1]);
      const mo = Number(m[2]);
      if (d < 1 || d > 31 || mo < 1 || mo > 12) return '';
      return `${String(d).padStart(2, '0')}/${String(mo).padStart(2, '0')}`;
    }

    function openRegisterCustomerModal(prefill = '') {
      document.getElementById('customerDropdown').style.display = 'none';
      const digits = cleanDni(prefill);
      document.getElementById('regCustDni').value = digits;
      document.getElementById('regCustName').value = digits ? '' : prefill;
      document.getElementById('regCustPhone').value = '';
      if (document.getElementById('regCustBdayDay')) document.getElementById('regCustBdayDay').value = '';
      if (document.getElementById('regCustBdayMonth')) document.getElementById('regCustBdayMonth').value = '';
      document.getElementById('registerCustomerModal').classList.add('open');
      setTimeout(() => {
        if (!digits) document.getElementById('regCustDni').focus();
        else document.getElementById('regCustName').focus();
      }, 80);
    }

    function registerNewCustomerFromPos() {
      const dni = cleanDni(document.getElementById('regCustDni').value);
      const name = document.getElementById('regCustName').value.trim();
      const phone = document.getElementById('regCustPhone').value.trim();
      const bDay = document.getElementById('regCustBdayDay')?.value || '';
      const bMonth = document.getElementById('regCustBdayMonth')?.value || '';
      const birthday = (bDay && bMonth) ? `${bDay}/${bMonth}` : '';

      if (!dni || dni.length < 6) {
        showToast('Ingresá un DNI válido (solo números)', true);
        return;
      }
      if (!name) {
        showToast('Ingresá el nombre del cliente', true);
        return;
      }

      const existing = customers.find(c => c.dni === dni);
      if (existing) {
        existing.name = name;
        if (phone) existing.phone = phone;
        if (birthday) existing.birthday = birthday;
        saveData(KEYS.CUSTOMERS, customers);
        pushToCloud();
        closeModal('registerCustomerModal');
        selectCustomerByDni(existing.dni);
        showToast(`Cliente ya registrado: ${existing.name} (${existing.points} pts)`);
        return;
      }

      const newCust = {
        dni,
        name,
        phone,
        birthday,
        points: 0,
        visits: 0,
        chances: 1,
        freeChanceYM: localYM(new Date()),
        chancesYM: localYM(new Date()),
        createdAt: new Date().toISOString()
      };
      customers.unshift(newCust);
      saveData(KEYS.CUSTOMERS, customers);
      pushToCloud();
      closeModal('registerCustomerModal');
      selectCustomerByDni(dni);
      showToast(`✓ Cliente ${name} anotado en Club Paso`);
    }

    function openRedeemModal() {
      const cust = getSelectedCustomer();
      if (!cust) return;
      document.getElementById('redeemCustName').textContent = cust.name;
      document.getElementById('redeemCustDni').textContent = 'DNI: ' + cust.dni;
      document.getElementById('redeemCustPts').textContent = cust.points + ' pts disponibles';
      document.getElementById('manualRedeemPtsInput').value = '';
      document.getElementById('manualRedeemNoteInput').value = '';

      const listEl = document.getElementById('redeemRewardsList');
      if (rewards.length === 0) {
        listEl.innerHTML = `<div style="color:#71717a; font-size:0.85rem;">No hay premios cargados en el catálogo.</div>`;
      } else {
        listEl.innerHTML = rewards.map(r => {
          const canAfford = cust.points >= Number(r.pointsCost);
          return `
            <div style="background:#050505; border:1px solid #27272a; border-radius:10px; padding:10px 12px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <div>
                <strong style="font-size:0.9rem;">${escapeHtml(r.title)}</strong>
                <div style="font-size:0.78rem; color:#fbbf24;">Costo: ${r.pointsCost} puntos</div>
              </div>
              <button
                class="btn ${canAfford ? 'btn-amber' : ''}"
                style="padding:6px 12px; font-size:0.8rem; ${canAfford ? '' : 'opacity:0.45; cursor:not-allowed;'}"
                ${canAfford ? `onclick="executeRedemption(${Number(r.pointsCost)}, '${escAttr(r.title)}')"` : 'disabled'}
              >
                ${canAfford ? 'Canjear' : 'Faltan pts'}
              </button>
            </div>
          `;
        }).join('');
      }

      document.getElementById('redeemModal').classList.add('open');
    }

    function redeemManualPoints() {
      const pts = Number(document.getElementById('manualRedeemPtsInput').value || 0);
      const note = document.getElementById('manualRedeemNoteInput').value.trim() || 'Canje manual';
      if (!pts || pts <= 0) {
        showToast('Ingresá una cantidad válida de puntos', true);
        return;
      }
      executeRedemption(pts, note);
    }

    function executeRedemption(pointsCost, rewardTitle) {
      const cust = getSelectedCustomer();
      if (!cust) return;
      if (cust.points < pointsCost) {
        showToast('El cliente no tiene puntos suficientes', true);
        return;
      }
      if (!confirm(`¿Confirmás canjear ${pointsCost} pts de ${cust.name} por "${rewardTitle}"?`)) {
        return;
      }

      cust.points -= pointsCost;
      const now = new Date();
      redemptions.unshift({
        id: generateUniqueNumericId(),
        dateStr: now.toLocaleDateString('es-AR'),
        timeStr: now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
        dni: cust.dni,
        customerName: cust.name,
        rewardTitle,
        pointsUsed: pointsCost
      });

      saveData(KEYS.CUSTOMERS, customers);
      saveData(KEYS.REDEMPTIONS, redemptions);
      pushToCloud();
      closeModal('redeemModal');
      renderSelectedCustomerUI();
      broadcastState('CART_UPDATE');
      playBeep(true);
      showToast(`🎁 Premio canjeado (-${pointsCost} pts). Saldo: ${cust.points} pts`);
    }

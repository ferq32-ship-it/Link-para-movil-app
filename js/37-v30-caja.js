    /* =========================================================
       v30 · SEGURIDAD (auditoría del 15/12)
       1) Cambio de celular pedido por el QR: queda pendiente hasta que la caja lo confirma
       2) Registros del QR frenados por el tope de la hora: el dueño decide si cargarlos o borrarlos
       (El escape de textos, el tope de registros y la CSP están en 05, 00d y 00-candado.)
       ========================================================= */
    const V30_CUSTOMER = /[?&]screen=cliente/.test(location.search);

    /* ---------- 1) Celular nuevo pendiente ---------- */
    function pendingPhoneCustomers() {
      return customers.filter(c => c && c.pendingPhone && !c.deleted);
    }
    function v30FmtPhone(p) {
      const d = String(p || '').replace(/\D/g, '');
      return d.length > 6 ? d.slice(0, d.length - 6) + '-' + d.slice(-6) : d;
    }
    function confirmPendingPhone(dni) {
      const c = customers.find(x => String(x.dni) === String(dni));
      if (!c || !c.pendingPhone) return;
      const before = c.phone || '—';
      c.phone = String(c.pendingPhone);
      delete c.pendingPhone; delete c.pendingPhoneAt;
      c.updatedViaQrAt = new Date().toISOString();
      saveData(KEYS.CUSTOMERS, customers);
      try { recordAuditEvent('CELULAR_CONFIRMADO', `${c.name}: ${before} → ${c.phone}`, 0, { dni: c.dni }); } catch (e) {}
      try { pushToCloud(); } catch (e) {}
      showToast('✓ Celular actualizado');
      v30RefreshPhoneViews();
    }
    function rejectPendingPhone(dni) {
      const c = customers.find(x => String(x.dni) === String(dni));
      if (!c || !c.pendingPhone) return;
      const tried = c.pendingPhone;
      delete c.pendingPhone; delete c.pendingPhoneAt;
      saveData(KEYS.CUSTOMERS, customers);
      try { recordAuditEvent('CELULAR_RECHAZADO', `${c.name}: no se cambió a ${tried}`, 0, { dni: c.dni }); } catch (e) {}
      try { pushToCloud(); } catch (e) {}
      showToast('Listo: se dejó el celular de antes');
      v30RefreshPhoneViews();
    }
    function v30RefreshPhoneViews() {
      try { renderSelectedCustomerUI(); } catch (e) {}
      try { renderV30Alerts(); } catch (e) {}
    }
    // En la caja: al elegir al socio, si pidió cambiar el celular, se le pregunta.
    if (!V30_CUSTOMER && typeof renderSelectedCustomerUI === 'function') {
      const _baseSelCust30 = renderSelectedCustomerUI;
      renderSelectedCustomerUI = function () {
        const r = _baseSelCust30.apply(this, arguments);
        try {
          const pill = document.getElementById('activeCustomerPill');
          let bar = document.getElementById('pendPhoneBar');
          const cust = (typeof getSelectedCustomer === 'function') ? getSelectedCustomer() : null;
          if (!cust || !cust.pendingPhone || !pill) { if (bar) bar.remove(); return r; }
          if (!bar) { bar = document.createElement('div'); bar.id = 'pendPhoneBar'; bar.className = 'v30-pend'; pill.appendChild(bar); }
          bar.innerHTML = `<div>📱 Pidió cambiar su celular a <b>${escapeHtml(v30FmtPhone(cust.pendingPhone))}</b>. Preguntale si es su número nuevo.</div>
            <div class="v30-pend-btns"><button class="btn btn-green" type="button" onclick="confirmPendingPhone('${escAttr(cust.dni)}')">Sí, confirmar</button>
            <button class="btn" type="button" onclick="rejectPendingPhone('${escAttr(cust.dni)}')">No es suyo</button></div>`;
        } catch (e) { console.error(e); }
        return r;
      };
    }

    /* ---------- Avisos arriba de Clientes y Puntos (Admin) ---------- */
    function renderQrHeldBox() { renderV30Alerts(); }
    function renderV30Alerts() {
      const box = document.getElementById('custV23');
      if (!box) return;
      let host = document.getElementById('cvV30Alerts');
      if (!host) { host = document.createElement('div'); host.id = 'cvV30Alerts'; box.insertAdjacentElement('afterbegin', host); }
      let h = '';
      const held = (typeof clubSignupsHeld !== 'undefined') ? Number(clubSignupsHeld || 0) : 0;
      if (held > 0) {
        h += `<section class="cv-sec v30-warn"><h4 class="cv-h">⚠️ Registros del QR esperando</h4>
          <div class="pm-sub" style="margin-bottom:8px;">Llegaron muchos registros juntos (más de ${CLUB_QR_MAX_PER_HOUR} en una hora) y la caja dejó ${held} sin cargar, por si son falsos. Si sabés que son reales (por ejemplo, un evento), cargalos; si no, borralos.</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-green" type="button" onclick="qrHeldLoadMore()">Cargar ${CLUB_QR_MAX_PER_HOUR} más</button>
            <button class="btn btn-red" type="button" onclick="qrHeldDeleteAll()">Borrar los que esperan</button>
          </div></section>`;
      }
      const pend = pendingPhoneCustomers();
      if (pend.length) {
        h += `<section class="cv-sec v30-warn"><h4 class="cv-h">📱 Cambios de celular para confirmar</h4>
          <div class="pm-sub" style="margin-bottom:6px;">Se pidieron desde el QR del club. Confirmalos solo si sabés que el número es del socio (si viene a la caja, se le pregunta ahí).</div>
          ${pend.map(c => `<div class="cv-rw"><span>${escapeHtml(c.name)} <span class="pm-sub">· ${escapeHtml(v30FmtPhone(c.phone))} → <b>${escapeHtml(v30FmtPhone(c.pendingPhone))}</b></span></span>
            <span style="display:flex; gap:6px;"><button class="btn btn-green" type="button" onclick="confirmPendingPhone('${escAttr(c.dni)}')">Confirmar</button><button class="btn" type="button" onclick="rejectPendingPhone('${escAttr(c.dni)}')">Rechazar</button></span></div>`).join('')}
        </section>`;
      }
      host.innerHTML = h;
    }
    function qrHeldLoadMore() {
      clubSignupsExtra += CLUB_QR_MAX_PER_HOUR;
      clubSignupsPausedUntil = 0;
      showToast('Cargando registros…');
      processClubSignups(true).then(n => { showToast(`✓ ${n || 0} socios cargados`); renderV30Alerts(); try { renderCustCards(); } catch (e) {} });
    }
    function qrHeldDeleteAll() {
      pasoConfirm({
        title: '¿Borrar los registros que esperan?', danger: true, okText: 'Sí, borrar',
        text: 'Se borran los registros del QR que todavía no se cargaron. Los socios que ya están en la lista no se tocan.',
        onOk: async () => {
          try {
            if (typeof fbAuthConfigured === 'function' && fbAuthConfigured()) await fbEnsureToken();
            const r = await fetchT(fbRawUrl(CLUB_MAILBOX), { method: 'DELETE' });
            if (r.ok) { clubSignupsHeld = 0; clubSignupsPausedUntil = 0; showToast('✓ Registros borrados'); }
            else showToast('No se pudieron borrar. Revisá la conexión.', true);
          } catch (e) { showToast('No se pudieron borrar. Revisá la conexión.', true); }
          renderV30Alerts();
        }
      });
    }
    if (typeof renderRewardsV23 === 'function') {
      const _baseRenderRewards30 = renderRewardsV23;
      renderRewardsV23 = function () {
        const r = _baseRenderRewards30.apply(this, arguments);
        try { renderV30Alerts(); } catch (e) { console.error(e); }
        return r;
      };
    }

    /* ---------- Limpieza: la clave secreta vieja de Firebase se borra de este equipo ---------- */
    try {
      if (!PASO_LOCAL_TEST && (config.firebaseSecret || '').trim()) {
        config.firebaseSecret = '';
        saveData(KEYS.CONFIG, config);
      }
    } catch (e) {}

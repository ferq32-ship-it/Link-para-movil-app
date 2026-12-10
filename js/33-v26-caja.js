    /* =========================================================
       v26 · CAJA
       - Sin el cartel de Chrome "¿Guardar la contraseña?": las casillas de código/PIN/clave
         dejan de ser "contraseña" para el navegador (se siguen viendo con puntitos).
       - Anotarse en el Club durante la compra: con una compra abierta sin socio, la caja revisa
         el buzón del club cada 4 s; si alguien se anotó recién, la cajera lo suma con un toque.
       ========================================================= */

    /* ---------- Casillas de clave sin el cartel de Chrome ---------- */
    function pasoUnPassword(root) {
      (root || document).querySelectorAll('input[type="password"]').forEach(inp => {
        inp.type = 'text';
        inp.classList.add('paso-mask');
        inp.setAttribute('autocomplete', 'off');
        inp.setAttribute('autocorrect', 'off');
        inp.setAttribute('autocapitalize', 'off');
        inp.setAttribute('spellcheck', 'false');
        inp.setAttribute('data-lpignore', 'true');
        inp.setAttribute('data-1p-ignore', 'true');
        if (!inp.name) inp.name = 'c' + Math.random().toString(36).slice(2, 8);
      });
    }
    pasoUnPassword(document);
    try {
      new MutationObserver(muts => {
        for (const m of muts) {
          if (m.type === 'attributes' && m.target && m.target.type === 'password') { pasoUnPassword(m.target.parentNode || document); continue; }
          m.addedNodes && m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches && n.matches('input[type="password"]')) pasoUnPassword(n.parentNode); else if (n.querySelector && n.querySelector('input[type="password"]')) pasoUnPassword(n); } });
        }
      }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['type'] });
    } catch (e) {}

    /* ---------- Anotarse en el Club durante la compra ---------- */
    let cjCartStart = 0, cjLastPoll = 0, cjShown = '';
    const cjDismissed = new Set();
    var cjWelcomeDni = '';
    function cjCandidate() {
      return customers.find(c => c && c.consentAt && !cjDismissed.has(String(c.dni)) && Date.parse(c.createdAt || 0) >= cjCartStart - 3000) || null;
    }
    function cjHide() { const b = document.getElementById('clubJoinBanner'); if (b) b.remove(); cjShown = ''; }
    function cjShow(c) {
      if (cjShown === String(c.dni) && document.getElementById('clubJoinBanner')) return;
      cjHide();
      const box = document.querySelector('.loyalty-box .loyalty-head');
      if (!box) return;
      cjShown = String(c.dni);
      box.insertAdjacentHTML('afterend', `<div id="clubJoinBanner" class="club-join-banner">
        <div>🎉 Se anotó <b>${escapeHtml(c.name || '')}</b> · DNI ${escapeHtml(String(c.dni))}</div>
        <div class="club-join-btns">
          <button class="btn btn-green" type="button" onclick="cjAccept('${escAttr(String(c.dni))}')">➕ Sumar a esta compra</button>
          <button class="btn" type="button" onclick="cjReject('${escAttr(String(c.dni))}')">No es este cliente</button>
        </div></div>`);
      try { playBeep(true); } catch (e) {}
    }
    function cjAccept(dni) {
      cjDismissed.add(String(dni)); cjWelcomeDni = String(dni);
      cjHide();
      selectCustomerByDni(String(dni));
      showToast('✓ Socio nuevo sumado a la compra');
    }
    function cjReject(dni) { cjDismissed.add(String(dni)); cjHide(); try { focusScanner(); } catch (e) {} }
    setInterval(() => {
      try {
        if (!cart.length) { cjCartStart = 0; cjHide(); if (!selectedCustomerDni) cjWelcomeDni = ''; return; }
        if (!cjCartStart) cjCartStart = Date.now();
        if (selectedCustomerDni) { cjHide(); return; }
        if (Date.now() - cjLastPoll >= 4000 && typeof processClubSignups === 'function') { cjLastPoll = Date.now(); processClubSignups(); }
        const c = cjCandidate();
        if (c) cjShow(c); else cjHide();
      } catch (e) {}
    }, 1000);

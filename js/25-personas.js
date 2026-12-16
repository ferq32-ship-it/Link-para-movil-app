    /* =========================================================
       v23 · SEGURIDAD PARTE 2: PERSONAS CON CÓDIGO PROPIO
       - Cada persona (dueño, socio, cajera) entra con SU código, en cualquier equipo.
       - Quién entró queda en cada venta y en cada movimiento del registro.
       - El dueño o el socio (con el PIN de Admin) manejan la lista desde Admin → Seguridad.
       - Cada cambio de código le llega al dueño por Telegram (lo manda el equipo que tiene el bot).
       - También trae la ventana propia "¿Estás seguro?" que usan otras partes (pasoConfirm).
       ========================================================= */

    const PERSON_SESSION_KEY = 'paso_pos_person_v1';
    const PERSON_ROLES = { dueno: 'Dueño', socio: 'Socio', cajera: 'Cajera/o' };
    let currentPerson = null;
    try { currentPerson = JSON.parse(sessionStorage.getItem(PERSON_SESSION_KEY) || 'null'); } catch (e) { currentPerson = null; }

    function peopleList() { return Array.isArray(config.people) ? config.people.filter(p => p && p.id) : []; }
    function personFirstName(name) { return String(name || '').trim().split(/\s+/)[0] || ''; }
    function currentPersonName() { return currentPerson && currentPerson.name ? String(currentPerson.name) : ''; }
    function setCurrentPerson(p) {
      currentPerson = p ? { id: p.id, name: p.name, role: p.role } : null;
      try {
        if (currentPerson) sessionStorage.setItem(PERSON_SESSION_KEY, JSON.stringify(currentPerson));
        else sessionStorage.removeItem(PERSON_SESSION_KEY);
      } catch (e) {}
      updatePersonBadge();
    }
    function legacyEntryActive() { return !!config.entryCodeHash && !config.legacyEntryOff; }

    /* ---------- Ventana propia "¿Estás seguro?" (no la del navegador) ---------- */
    // opts: { title, text, okText, cancelText, danger, onOk }
    function pasoConfirm(opts) {
      const id = 'pasoConfirmModal';
      const body = openPasoModal(id, opts.title || '¿Estás seguro?', '', 400);
      const p = document.createElement('p');
      p.style.cssText = 'margin:0 0 14px; color:#d4d4d8; line-height:1.45; font-size:0.92rem;';
      p.textContent = opts.text || '';
      const row = document.createElement('div');
      row.style.cssText = 'display:flex; gap:8px;';
      const no = document.createElement('button');
      no.type = 'button'; no.className = 'btn btn-lg'; no.style.flex = '1';
      no.textContent = opts.cancelText || 'No';
      no.onclick = () => closePasoModal(id);
      const ok = document.createElement('button');
      ok.type = 'button'; ok.className = 'btn btn-lg ' + (opts.danger ? 'btn-red' : 'btn-green'); ok.style.flex = '1';
      ok.id = 'pasoConfirmOk';
      ok.textContent = opts.okText || 'Sí';
      ok.onclick = () => { closePasoModal(id); try { opts.onOk && opts.onOk(); } catch (e) { console.error(e); } };
      row.appendChild(no); row.appendChild(ok);
      body.appendChild(p); body.appendChild(row);
      setTimeout(() => ok.focus(), 60);
    }

    /* ---------- Entrada: busca a la persona por su código ---------- */
    function findPersonByCode(code) {
      const c = String(code || '').trim();
      if (!c) return null;
      return peopleList().find(p => p.codeHash && verifySecretHash(c, p.codeHash)) || null;
    }

    checkEntryCode = function (entered) {
      const scope = 'entry';
      if (isSecretLocked(scope)) return false;
      const code = String(entered || '').trim();
      const person = findPersonByCode(code);
      if (person) { registerSecretSuccess(scope); setCurrentPerson(person); return true; }
      const ok = legacyEntryActive() && verifySecretHash(code, config.entryCodeHash);
      if (ok) { registerSecretSuccess(scope); setCurrentPerson(null); return true; }
      registerSecretFailure(scope);
      return false;
    };

    verifyEntryAccessCode = function () {
      const inp = document.getElementById('entryCodeInput');
      const entered = String(inp?.value || '').trim();
      if (isSecretLocked('entry')) { if (inp) inp.value = ''; return; }
      if (entered && checkEntryCode(entered)) {
        const p = currentPerson ? peopleList().find(x => x.id === currentPerson.id) : null;
        if (p && p.mustChange) {
          openPersonCodeSetup(p, { forced: true, onDone: () => { unlockEntrySession(); greetPerson(); } });
          return;
        }
        if (!p && config.mustChangeEntry) {
          openSecretSetup('entry', { forced: true, onDone: unlockEntrySession });
          return;
        }
        unlockEntrySession();
        greetPerson();
      } else {
        playBeep(false);
        showToast('Código de acceso incorrecto', true);
        if (inp) { inp.value = ''; inp.focus(); }
      }
    };
    function greetPerson() {
      const n = personFirstName(currentPersonName());
      if (n) setTimeout(() => showToast('✓ Hola ' + n), 50);
    }

    const _baseOpenEntryGate = openEntryGateModal;
    openEntryGateModal = function () {
      if (params.get('screen') === 'cliente') return;
      if (!config.entryCodeHash && peopleList().length) {
        // Hay personas cargadas: no hace falta crear el código general.
        applyRecoveryButtons();
        const inp = document.getElementById('entryCodeInput');
        if (inp) inp.value = '';
        document.getElementById('entryGateModal')?.classList.add('open');
        setTimeout(() => document.getElementById('entryCodeInput')?.focus(), 80);
        return;
      }
      _baseOpenEntryGate();
    };

    const _baseLockEntry = lockEntryScreenNow;
    lockEntryScreenNow = function () { setCurrentPerson(null); _baseLockEntry(); };

    // Recuperar por Telegram (solo el dueño): si hay un dueño en la lista, el código nuevo es el suyo.
    const _baseOpenSecretSetup = openSecretSetup;
    openSecretSetup = function (kind, opts = {}) {
      const owner = peopleList().find(p => p.role === 'dueno');
      if (kind === 'entry' && owner && opts.forced && opts.fromRecovery) {
        openPersonCodeSetup(owner, { forced: true, onDone: () => { setCurrentPerson(owner); if (typeof opts.onDone === 'function') opts.onDone(); } });
        return;
      }
      _baseOpenSecretSetup(kind, opts);
    };
    recoverEntryCodeViaTelegram = function () {
      const owner = peopleList().find(p => p.role === 'dueno');
      if (!owner) { startTelegramRecovery('entry', unlockEntrySession); return; }
      // startTelegramRecovery termina llamando a openSecretSetup('entry', {forced, onDone}); lo marcamos.
      const prev = openSecretSetup;
      openSecretSetup = function (kind, opts = {}) { openSecretSetup = prev; return prev(kind, { ...opts, fromRecovery: kind === 'entry' }); };
      startTelegramRecovery('entry', () => { unlockEntrySession(); greetPerson(); });
    };

    /* ---------- Quién hizo cada cosa ---------- */
    const _baseRecordAudit = recordAuditEvent;
    recordAuditEvent = function (kind, detail, amount = 0, extra) {
      const who = currentPersonName();
      return _baseRecordAudit(kind, detail, amount, who ? { ...(extra && typeof extra === 'object' ? extra : {}), person: who } : extra);
    };

    function updatePersonBadge() {
      const el = document.getElementById('personBadge');
      if (!el) return;
      const n = personFirstName(currentPersonName());
      el.textContent = n ? '👤 ' + n : '';
      el.style.display = n ? '' : 'none';
    }

    /* ---------- Crear / cambiar el código de una persona ---------- */
    function codeUsedByOther(code, exceptId) {
      const c = String(code || '').trim();
      if (peopleList().some(p => p.id !== exceptId && p.codeHash && verifySecretHash(c, p.codeHash))) return true;
      if (legacyEntryActive() && verifySecretHash(c, config.entryCodeHash)) return true;
      return false;
    }
    function savePeopleAndSync() {
      saveData(KEYS.CONFIG, config);
      try { pushToCloud(); } catch (e) {}
      try { renderSecurityModal(); } catch (e) {}
    }
    function openPersonCodeSetup(person, opts = {}) {
      openSecretModal({
        title: opts.forced ? `🔐 ${personFirstName(person.name)}, creá tu código` : `🔐 Código de ${person.name}`,
        text: opts.forced ? 'Elegí tu propio código de entrada (6 a 12 números). Es personal: no se lo pases a nadie.' : 'Código nuevo de entrada (6 a 12 números).',
        fields: [{ label: 'Código nuevo', inputmode: 'numeric' }, { label: 'Repetilo', inputmode: 'numeric' }],
        okText: 'Guardar',
        cancelable: !opts.forced,
        onOk: (vals) => {
          const a = String(vals[0] || '').trim(), b = String(vals[1] || '').trim();
          const problem = validateNewSecret(a, 'entry');
          if (problem) return problem;
          if (a !== b) return 'No coinciden. Escribilo de nuevo.';
          if (codeUsedByOther(a, person.id)) return 'Ese código ya lo usa otra persona. Elegí otro.';
          const p = peopleList().find(x => x.id === person.id);
          if (!p) return 'Esa persona ya no está en la lista.';
          p.codeHash = hashSecret(a);
          p.mustChange = false;
          p.updated = Date.now();
          savePeopleAndSync();
          if (!opts.silentLog) logPersonChange(opts.forced ? `${p.name} creó su código nuevo` : `Se cambió el código de ${p.name}`);
          showToast('✓ Código guardado');
          if (typeof opts.onDone === 'function') setTimeout(opts.onDone, 0);
          return '';
        }
      });
    }

    // La cajera (o cualquiera) cambia su propio código desde la pantalla de entrada.
    function changeMyEntryCode() {
      if (!peopleList().length) { showToast('Todavía no hay personas cargadas. El dueño las carga en Admin → Seguridad.', true); return; }
      openSecretModal({
        title: '🔑 Cambiar mi código',
        text: 'Escribí tu código actual.',
        fields: [{ label: 'Mi código actual', inputmode: 'numeric' }],
        okText: 'Seguir',
        cancelable: true,
        onOk: (vals) => {
          if (isSecretLocked('entry')) return 'Bloqueado temporalmente.';
          const p = findPersonByCode(vals[0]);
          if (!p) { registerSecretFailure('entry'); return 'Código incorrecto.'; }
          registerSecretSuccess('entry');
          setTimeout(() => openPersonCodeSetup(p, { onDone: () => {} }), 0);
          return '';
        }
      });
    }

    /* ---------- Registro + aviso por Telegram de cada cambio ---------- */
    function logPersonChange(text) {
      recordAuditEvent('PERSONA_CAMBIO', text, 0, { tgPending: 1 });
      try { pushToCloud(); } catch (e) {}
      relayPersonChangesToTelegram();
    }
    const TG_SENT_KEY = 'paso_pos_tg_people_sent_v1';
    let tgRelayBusy = false;
    async function relayPersonChangesToTelegram() {
      if (tgRelayBusy) return;
      if (!(config.tgBotToken && config.tgChatId)) return;
      let sent = {};
      try { sent = JSON.parse(localStorage.getItem(TG_SENT_KEY) || '{}') || {}; } catch (e) { sent = {}; }
      if (!sent._since) { sent._since = Date.now() - 3 * 86400000; }
      const pend = auditLogs.filter(a => a && a.kind === 'PERSONA_CAMBIO' && !sent[a.id] && new Date(a.isoDate).getTime() >= sent._since).reverse();
      if (!pend.length) { try { localStorage.setItem(TG_SENT_KEY, JSON.stringify(sent)); } catch (e) {} return; }
      tgRelayBusy = true;
      try {
        for (const a of pend.slice(0, 10)) {
          const ok = await sendTelegramMessage(`🔐 Paso · Códigos de entrada\n\n${a.detail}\n${a.dateStr} ${a.timeStr} · ${a.device || ''}${a.person ? ' · lo hizo ' + a.person : ''}`);
          if (!ok) break;
          sent[a.id] = 1;
        }
        const keep = { _since: sent._since };
        auditLogs.filter(a => a && a.kind === 'PERSONA_CAMBIO').slice(0, 200).forEach(a => { if (sent[a.id]) keep[a.id] = 1; });
        localStorage.setItem(TG_SENT_KEY, JSON.stringify(keep));
      } catch (e) {} finally { tgRelayBusy = false; }
    }
    setInterval(() => { try { relayPersonChangesToTelegram(); } catch (e) {} }, 60000);
    setTimeout(() => { try { relayPersonChangesToTelegram(); } catch (e) {} }, 8000);

    /* ---------- Admin → Seguridad: 👥 Personas ---------- */
    function personasHtml() {
      const list = peopleList();
      const card = 'background:#050505; border:1px solid #27272a; border-radius:12px; padding:10px 12px; margin-bottom:8px;';
      const rows = list.map(p => `
        <div style="${card}" data-person="${escapeHtml(p.id)}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <div style="min-width:0;"><b style="font-size:0.98rem;">${escapeHtml(p.name)}</b> <span style="color:#a1a1aa; font-size:0.82rem;">· ${escapeHtml(PERSON_ROLES[p.role] || 'Cajera/o')}</span>
              ${p.mustChange ? '<div style="color:#fbbf24; font-size:0.78rem;">Tiene un código provisorio: lo cambia la próxima vez que entra.</div>' : ''}</div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="btn" type="button" style="padding:6px 10px; font-size:0.8rem;" onclick="peopleChangeCode('${escAttr(p.id)}')">Cambiar código</button>
              <button class="btn btn-amber" type="button" style="padding:6px 10px; font-size:0.8rem;" onclick="peopleReset('${escAttr(p.id)}')">Resetear</button>
              <button class="btn btn-red" type="button" style="padding:6px 10px; font-size:0.8rem;" onclick="peopleDelete('${escAttr(p.id)}')">Borrar</button>
            </div>
          </div>
        </div>`).join('');
      const legacy = config.entryCodeHash ? `
        <div style="${card} border-style:dashed;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <div><b>Código general</b> <span style="color:#a1a1aa; font-size:0.82rem;">(el de antes, sin nombre)</span>
              <div style="font-size:0.8rem; color:${legacyEntryActive() ? '#fbbf24' : '#71717a'};">${legacyEntryActive() ? 'Activo: el que entra con este código queda sin nombre.' : 'Apagado: ya no deja entrar.'}</div></div>
            ${list.length ? `<button class="btn" type="button" style="padding:6px 10px; font-size:0.8rem;" onclick="peopleToggleLegacy()">${legacyEntryActive() ? 'Apagar' : 'Volver a prender'}</button>` : ''}
          </div>
        </div>` : '';
      return `
        <div class="adm-sec" style="margin-bottom:14px;">
          <div style="font-weight:800; font-size:1.02rem; margin-bottom:4px;">👥 Personas</div>
          <div style="color:#a1a1aa; font-size:0.82rem; margin-bottom:10px; line-height:1.45;">Cada uno entra con su propio código, en cualquier equipo, y queda anotado en cada venta y movimiento. El PIN de Admin es uno solo.</div>
          ${rows || '<div style="color:#71717a; font-size:0.86rem; margin-bottom:8px;">Todavía no cargaste a nadie.</div>'}
          ${legacy}
          <button class="btn btn-green" type="button" style="width:100%;" onclick="peopleAdd()">+ Agregar persona</button>
        </div>`;
    }
    const _baseSecurityHtml = securityHtml;
    securityHtml = function () { return personasHtml() + _baseSecurityHtml(); };

    function peopleAdd() {
      const body = openPasoModal('personAddModal', '👥 Agregar persona', `
        <label style="display:block; font-size:0.8rem; color:#a1a1aa; margin-bottom:4px;">Nombre</label>
        <input class="input-ctrl" id="personAddName" maxlength="40" placeholder="Ej: Sofía" style="margin-bottom:10px;"/>
        <label style="display:block; font-size:0.8rem; color:#a1a1aa; margin-bottom:4px;">Qué es</label>
        <select class="input-ctrl" id="personAddRole" style="margin-bottom:10px;">
          <option value="cajera">Cajera/o</option><option value="socio">Socio</option><option value="dueno">Dueño</option>
        </select>
        <label style="display:block; font-size:0.8rem; color:#a1a1aa; margin-bottom:4px;">Código de entrada (6 a 12 números)</label>
        <input class="input-ctrl paso-mask" id="personAddCode" type="text" inputmode="numeric" autocomplete="off" style="margin-bottom:10px; letter-spacing:0.2em; text-align:center;"/>
        <label style="display:block; font-size:0.8rem; color:#a1a1aa; margin-bottom:4px;">Repetilo</label>
        <input class="input-ctrl paso-mask" id="personAddCode2" type="text" inputmode="numeric" autocomplete="off" style="margin-bottom:6px; letter-spacing:0.2em; text-align:center;"/>
        <label style="display:flex; gap:8px; align-items:center; font-size:0.84rem; margin:6px 0 10px;"><input type="checkbox" id="personAddTemp" checked/> Que lo cambie la primera vez que entra</label>
        <div id="personAddErr" style="color:#f87171; font-size:0.82rem; min-height:18px; margin-bottom:6px;"></div>
        <button class="btn btn-green btn-lg" type="button" style="width:100%;" onclick="peopleAddSave()">Guardar</button>`, 420);
      setTimeout(() => document.getElementById('personAddName')?.focus(), 60);
      return body;
    }
    function peopleAddSave() {
      const err = (t) => { const e = document.getElementById('personAddErr'); if (e) e.textContent = t; };
      const name = String(document.getElementById('personAddName')?.value || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      const role = String(document.getElementById('personAddRole')?.value || 'cajera');
      const a = String(document.getElementById('personAddCode')?.value || '').trim();
      const b = String(document.getElementById('personAddCode2')?.value || '').trim();
      if (!name) return err('Escribí el nombre.');
      if (peopleList().some(p => String(p.name).toLowerCase() === name.toLowerCase())) return err('Ya hay alguien con ese nombre. Agregale la inicial del apellido.');
      const problem = validateNewSecret(a, 'entry');
      if (problem) return err(problem);
      if (a !== b) return err('Los códigos no coinciden.');
      if (codeUsedByOther(a, '')) return err('Ese código ya lo usa otra persona (o es el código general). Elegí otro.');
      if (!Array.isArray(config.people)) config.people = [];
      config.people.push({ id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, role: PERSON_ROLES[role] ? role : 'cajera', codeHash: hashSecret(a), mustChange: !!document.getElementById('personAddTemp')?.checked, created: Date.now(), updated: Date.now() });
      savePeopleAndSync();
      logPersonChange(`Se agregó a ${name} (${PERSON_ROLES[role] || 'Cajera/o'})`);
      closePasoModal('personAddModal');
      showToast(`✓ ${name} agregado`);
    }
    function peopleChangeCode(id) {
      const p = peopleList().find(x => x.id === id);
      if (p) openPersonCodeSetup(p, {});
    }
    function peopleReset(id) {
      const p = peopleList().find(x => x.id === id);
      if (!p) return;
      pasoConfirm({
        title: `¿Resetear el código de ${p.name}?`,
        text: 'Se le pone un código provisorio que te muestro una sola vez. La próxima vez que entre, tiene que elegir uno nuevo.',
        okText: 'Sí, resetear', cancelText: 'No',
        onOk: () => {
          let temp = '';
          for (let i = 0; i < 20; i++) {
            const buf = new Uint32Array(1);
            try { crypto.getRandomValues(buf); } catch (e) { buf[0] = Math.floor(Math.random() * 4294967296); }
            temp = String(100000 + (buf[0] % 900000));
            if (!validateNewSecret(temp, 'entry') && !codeUsedByOther(temp, p.id)) break;
          }
          const q = peopleList().find(x => x.id === id);
          if (!q) return;
          q.codeHash = hashSecret(temp);
          q.mustChange = true;
          q.updated = Date.now();
          savePeopleAndSync();
          logPersonChange(`Se reseteó el código de ${q.name}`);
          openPasoModal('personTempModal', `Código provisorio de ${q.name}`, `
            <p style="margin:0 0 10px; color:#d4d4d8; font-size:0.9rem;">Dáselo a ${escapeHtml(personFirstName(q.name))}. Sirve para entrar una vez y elegir el suyo.</p>
            <div id="personTempCode" style="font-size:2.4rem; font-weight:900; letter-spacing:0.25em; text-align:center; background:#050505; border:1px solid #27272a; border-radius:12px; padding:14px 0; margin-bottom:12px;">${temp}</div>
            <button class="btn btn-white btn-lg" type="button" style="width:100%;" onclick="closePasoModal('personTempModal')">Listo, ya lo anoté</button>`, 380);
        }
      });
    }
    function peopleDelete(id) {
      const p = peopleList().find(x => x.id === id);
      if (!p) return;
      const owners = peopleList().filter(x => x.role === 'dueno');
      const lastOwner = p.role === 'dueno' && owners.length === 1;
      pasoConfirm({
        title: `¿Borrar a ${p.name}?`,
        text: (lastOwner ? 'Es el único dueño de la lista: sin él, la recuperación por Telegram vuelve al código general. ' : '') + 'Su código deja de andar en todos los equipos apenas se sincronizan.',
        okText: 'Sí, borrar', cancelText: 'No', danger: true,
        onOk: () => {
          config.people = peopleList().filter(x => x.id !== id);
          if (!config.people.length) config.legacyEntryOff = false;
          savePeopleAndSync();
          logPersonChange(`Se borró a ${p.name}`);
          showToast(`✓ ${p.name} borrado`);
        }
      });
    }
    function peopleToggleLegacy() {
      const turningOff = legacyEntryActive();
      pasoConfirm({
        title: turningOff ? '¿Apagar el código general?' : '¿Volver a prender el código general?',
        text: turningOff ? 'Desde ahora solo se entra con el código de cada persona. Antes, fijate que todos tengan el suyo.' : 'Se va a poder entrar otra vez con el código general, sin nombre.',
        okText: turningOff ? 'Sí, apagar' : 'Sí, prender', cancelText: 'No',
        onOk: () => {
          config.legacyEntryOff = turningOff;
          savePeopleAndSync();
          logPersonChange(turningOff ? 'Se apagó el código general' : 'Se volvió a prender el código general');
        }
      });
    }

    /* ---------- Si me borraron o me cambiaron el código, la sesión se cierra ---------- */
    function checkCurrentPersonStillValid() {
      if (!currentPerson || params.get('screen') === 'cliente') return;
      const p = peopleList().find(x => x.id === currentPerson.id);
      if (!p) { setCurrentPerson(null); try { lockEntryScreenNow(); } catch (e) {} showToast('Tu usuario se borró: entrá con tu código nuevo.', true); }
    }
    setInterval(() => { try { checkCurrentPersonStillValid(); } catch (e) {} }, 30000);

    /* ---------- Botón "Cambiar mi código" en la pantalla de entrada + nombre arriba ---------- */
    function setupPeopleUi() {
      const recBox = document.getElementById('entryRecoverBtn')?.parentElement;
      if (recBox && !document.getElementById('entryChangeMineBtn')) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'btn'; b.id = 'entryChangeMineBtn';
        b.style.cssText = 'width:100%; font-size:0.82rem; margin-top:6px;';
        b.textContent = '🔑 Cambiar mi código';
        b.onclick = changeMyEntryCode;
        recBox.appendChild(b);
      }
      const bar = document.getElementById('topMoreBtn')?.parentElement;
      if (bar && !document.getElementById('personBadge')) {
        const s = document.createElement('span');
        s.id = 'personBadge';
        s.style.cssText = 'display:none; font-size:0.82rem; color:#a1a1aa; padding:0 6px; white-space:nowrap; align-self:center;';
        bar.insertBefore(s, bar.firstChild);
      }
      updatePersonBadge();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupPeopleUi); else setupPeopleUi();

    // El cierre de turno ya trae el nombre de quien entró.
    if (typeof openShiftCloseModal === 'function') {
      const _baseOpenShiftClose = openShiftCloseModal;
      openShiftCloseModal = function (...args) {
        const r = _baseOpenShiftClose.apply(this, args);
        const i = document.getElementById('shiftClosedByInput'); if (i && !i.value && currentPersonName()) i.value = currentPersonName();
        return r;
      };
    }

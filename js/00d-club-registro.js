    /* =========================================================
       REGISTRO AL CLUB PASO POR QR
       La página pública (la del QR) solo deja el registro en un buzón de Firebase.
       Acá la app (con la sesión del dueño) lo levanta, lo pasa a la lista de clientes
       y vacía el buzón. Nunca se pisan los datos de un cliente que ya existe.
       ========================================================= */
    const CLUB_MAILBOX = '/club_signups';

    /* ---------- Mensajes editables (proveedores y bienvenida del club) ---------- */
    const DEFAULT_SUPPLIER_MSG = 'Hola, ¿cómo estás? Te paso la lista para el siguiente pedido:\n\n{lista}\n\nMuchas gracias, saludos.';
    const DEFAULT_WELCOME_MSG = '¡Hola {nombre}! 👋 Gracias por sumarte al Club Paso. Guardá este número como *Paso Minimarket* para ver nuestras novedades y promociones en los estados de WhatsApp. ¡Te esperamos!';

    function supplierMessageFor(lines) {
      const list = Array.isArray(lines) ? lines.join('\n') : String(lines || '');
      const tpl = String(config.supplierMsgTemplate || DEFAULT_SUPPLIER_MSG);
      return tpl.includes('{lista}') ? tpl.split('{lista}').join(list) : tpl.trim() + '\n\n' + list;
    }
    function welcomeMessageFor(c) {
      const first = String((c && c.name) || '').trim().split(/\s+/)[0] || '';
      return String(config.clubWelcomeTemplate || DEFAULT_WELCOME_MSG).split('{nombre}').join(first);
    }
    function fillMessageTemplateInputs() {
      const s = document.getElementById('supplierMsgInput'); if (s) s.value = config.supplierMsgTemplate || DEFAULT_SUPPLIER_MSG;
      const w = document.getElementById('clubWelcomeInput'); if (w) w.value = config.clubWelcomeTemplate || DEFAULT_WELCOME_MSG;
    }
    function saveMessageTemplates() {
      const s = String(document.getElementById('supplierMsgInput')?.value || '').trim();
      const w = String(document.getElementById('clubWelcomeInput')?.value || '').trim();
      config.supplierMsgTemplate = s || DEFAULT_SUPPLIER_MSG;
      config.clubWelcomeTemplate = w || DEFAULT_WELCOME_MSG;
      saveData(KEYS.CONFIG, config);
      pushToCloud();
      fillMessageTemplateInputs();
      showToast('✓ Mensajes guardados' + (config.supplierMsgTemplate.includes('{lista}') ? '' : ' (la lista se agrega al final, porque no escribiste {lista})'));
    }

    /* ---------- Bienvenidas pendientes (las manda la cajera desde la compu) ---------- */
    function pendingWelcomes() {
      return customers.filter(c => c && c.welcomePending === true && c.phone);
    }
    function updateWelcomeBadge() {
      const btn = document.getElementById('welcomePendingBtn');
      if (!btn) return;
      const n = pendingWelcomes().length;
      btn.style.display = n ? '' : 'none';
      const cnt = document.getElementById('welcomePendingCount'); if (cnt) cnt.textContent = String(n);
    }
    function openWelcomeModal() {
      const list = pendingWelcomes();
      const html = list.length ? `
        <p style="font-size:.85rem;color:#a1a1aa;margin-bottom:12px;line-height:1.45;">Clientes que se anotaron al club y pidieron recibir novedades. Tocá <b>Enviar</b>: se abre WhatsApp Web con el mensaje listo, y ahí tocás enviar. Usá el WhatsApp del número del negocio.</p>
        ${list.map(c => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 0;border-top:1px solid #27272a;">
          <div style="min-width:0;"><strong>${escapeHtml(c.name)}</strong><div style="font-size:.8rem;color:#a1a1aa;">${escapeHtml(c.phone)}</div></div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            <button class="btn btn-green" type="button" onclick="sendWelcome('${escAttr(String(c.dni))}')">💬 Enviar</button>
            <button class="btn" type="button" onclick="skipWelcome('${escAttr(String(c.dni))}')" title="No mandar">Omitir</button>
          </div></div>`).join('')}` : '<p style="color:#34d399;">✓ No hay bienvenidas pendientes.</p>';
      openPasoModal('welcomeModal', '💬 Bienvenidas al Club Paso', html, 520);
    }
    function markWelcome(dni, sent) {
      const c = customers.find(x => String(x.dni) === String(dni));
      if (!c) return;
      c.welcomePending = false;
      if (sent) c.welcomeSentAt = new Date().toISOString(); else c.welcomeSkippedAt = new Date().toISOString();
      saveData(KEYS.CUSTOMERS, customers);
      pushToCloud();
      updateWelcomeBadge();
      if (pendingWelcomes().length) openWelcomeModal(); else closePasoModal('welcomeModal');
    }
    function sendWelcome(dni) {
      const c = customers.find(x => String(x.dni) === String(dni));
      if (!c) return;
      const phone = formatWhatsappPhoneAr(c.phone);
      if (!phone) { showToast('El teléfono de ' + c.name + ' no parece válido', true); return; }
      window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(welcomeMessageFor(c)), '_blank');
      markWelcome(dni, true);
    }
    function skipWelcome(dni) { markWelcome(dni, false); }
    setInterval(updateWelcomeBadge, 3000);
    setTimeout(updateWelcomeBadge, 1500);
    let clubSignupsBusy = false;

    function clubCleanName(s) {
      return String(s == null ? '' : s).replace(/[<>"`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
    }

    // Para comparar nombres: sin mayúsculas, tildes ni espacios de más.
    function clubNameKey(s) {
      return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zñ0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function clubSignupToCustomer(rec) {
      if (!rec || typeof rec !== 'object') return null;
      const dni = String(rec.dni == null ? '' : rec.dni);
      const phone = String(rec.phone == null ? '' : rec.phone);
      const name = clubCleanName(rec.name);
      if (!/^\d{6,9}$/.test(dni) || !/^\d{8,15}$/.test(phone) || name.length < 3 || rec.consent !== true) return null;
      const bd = String(rec.bd || ''), bm = String(rec.bm || '');
      const okBd = /^\d{2}$/.test(bd) && Number(bd) >= 1 && Number(bd) <= 31;
      const okBm = /^\d{2}$/.test(bm) && Number(bm) >= 1 && Number(bm) <= 12;
      return {
        dni, name, phone,
        birthday: (okBd && okBm) ? bd + '/' + bm : '',
        points: 0,
        visits: 0,
        registeredViaQr: true,
        promoOptIn: rec.promo === true,
        welcomePending: rec.promo === true,
        chances: 1,
        freeChanceYM: localYM(new Date()),
        consentAt: new Date(Number(rec.createdAt) > 0 ? Number(rec.createdAt) : Date.now()).toISOString(),
        createdAt: new Date().toISOString()
      };
    }

    async function processClubSignups() {
      if (clubSignupsBusy) return 0;
      if (!(config.firebaseUrl || '').trim() || navigator.onLine === false || document.hidden) return 0;
      // Sin sesión del dueño no se puede leer el buzón (y está bien que sea así).
      if (!fbAuthConfigured() && !(config.firebaseSecret || '').trim()) return 0;
      clubSignupsBusy = true;
      try {
        if (fbAuthConfigured()) await fbEnsureToken();
        const sh = await fetch(fbRawUrl(CLUB_MAILBOX, 'shallow=true'), { cache: 'no-store' });
        if (!sh.ok) return 0;
        const shallow = (await sh.json()) || {};
        if (!Object.keys(shallow).length) return 0;
        const res = await fetch(fbRawUrl(CLUB_MAILBOX, 'orderBy=' + encodeURIComponent('"$key"') + '&limitToFirst=40'), { cache: 'no-store' });
        if (!res.ok) return 0;
        const data = (await res.json()) || {};
        const keys = Object.keys(data);
        const added = [], updated = [], rejected = [];
        keys.forEach(k => {
          const cust = clubSignupToCustomer(data[k]);
          if (!cust) return;                                   // registro inválido: se descarta
          const existing = customers.find(c => String(c.dni) === cust.dni);
          if (existing) {
            // Ya es socio: solo se actualizan teléfono y cumpleaños, y solo si el nombre coincide.
            // El nombre nunca se cambia desde el QR.
            if (clubNameKey(existing.name) !== clubNameKey(cust.name)) { rejected.push({ dni: cust.dni, tried: cust.name }); return; }
            const changes = [];
            if (cust.phone && cust.phone !== String(existing.phone || '')) { changes.push('teléfono ' + (existing.phone || '—') + ' → ' + cust.phone); existing.phone = cust.phone; }
            if (cust.birthday && cust.birthday !== String(existing.birthday || '')) { changes.push('cumpleaños ' + (existing.birthday || '—') + ' → ' + cust.birthday); existing.birthday = cust.birthday; }
            if (cust.promoOptIn && !existing.promoOptIn) { existing.promoOptIn = true; changes.push('ahora acepta promociones'); }
            if (changes.length) { existing.updatedViaQrAt = new Date().toISOString(); updated.push({ c: existing, changes }); }
            return;
          }
          customers.unshift(cust);
          added.push(cust);
        });
        // Primero se guarda acá y recién después se vacía el buzón: si algo falla, se reintenta sin perder a nadie.
        if (added.length || updated.length) {
          saveData(KEYS.CUSTOMERS, customers);
          pushToCloud();
        }
        for (const k of keys) {
          try { await fetch(fbRawUrl(CLUB_MAILBOX + '/' + encodeURIComponent(k)), { method: 'DELETE' }); } catch (e) {}
        }
        if (updated.length) {
          try { refreshAllActiveViews(); } catch (e) {}
          notifyOwner('📱 Datos actualizados por el QR del Club Paso\n' + updated.map(u => '• ' + u.c.name + ' (DNI ' + u.c.dni + '): ' + u.changes.join('; ')).join('\n'));
        }
        if (rejected.length) {
          notifyOwner('⚠️ Club Paso: alguien quiso cambiar datos con un nombre que no coincide. No se cambió nada.\n' +
            rejected.map(r => '• DNI ' + r.dni + ' · escribió "' + r.tried + '"').join('\n'));
        }
        if (added.length) {
          try { refreshAllActiveViews(); } catch (e) {}
          showToast('🆕 ' + added.length + (added.length === 1 ? ' cliente nuevo' : ' clientes nuevos') + ' del Club Paso (por QR)');
          notifyOwner('🆕 ' + (added.length === 1 ? 'Nuevo cliente' : added.length + ' clientes nuevos') + ' del Club Paso (QR)\n' +
            added.map(c => '• ' + c.name + ' · DNI ' + c.dni + ' · ' + c.phone + (c.promoOptIn ? ' · acepta promos' : '')).join('\n') +
            (added.some(c => c.promoOptIn) ? '\n\n💬 La bienvenida por WhatsApp queda lista para mandar desde la caja.' : ''));
        }
        return added.length;
      } catch (e) {
        return 0;
      } finally {
        clubSignupsBusy = false;
      }
    }

    setTimeout(processClubSignups, 8000);
    setInterval(processClubSignups, 20000);

    /* ---------- Ganadores del Club (sorteo y premio de fidelidad) ---------- */
    // Cada ganador es un registro propio en la nube, así la caja y el dueño pueden tocarlos a la vez sin pisarse.
    const WINNERS_KEY = 'paso_pos_winners_v1';
    let clubWinnersArr = loadData(WINNERS_KEY, []);
    if (!Array.isArray(clubWinnersArr)) clubWinnersArr = [];
    // Pasa los ganadores guardados en versiones anteriores (dentro de la configuración) a sus registros propios.
    function migrateLegacyWinners() {
      const legacy = Array.isArray(config.clubWinners) ? config.clubWinners : [];
      if (!legacy.length) return;
      const ids = new Set(clubWinnersArr.map(w => String(w.id)));
      legacy.forEach(w => { if (w && w.id && !ids.has(String(w.id))) { clubWinnersArr.push({ ...w, id: String(w.id) }); ids.add(String(w.id)); } });
      config.clubWinners = [];
      saveData(KEYS.CONFIG, config);
      saveData(WINNERS_KEY, clubWinnersArr);
    }
    migrateLegacyWinners();
    function clubWinnersList() { return clubWinnersArr.filter(w => w && w.kind !== 'pool'); }
    function saveClubWinners() {
      saveData(WINNERS_KEY, clubWinnersArr); pushToCloud();
      try { renderClubWinners(); } catch (e) {}
      try { updateWinnersBadge(); } catch (e) {}
    }
    function prevYmOf(ym) { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 2, 1); return localYM(d); }
    // Mes del sorteo: si se sortea en los primeros 10 días, cuenta como el mes anterior (el de las chances).
    function raffleTargetYm(d) {
      const now = d || new Date();
      return now.getDate() <= 10 ? localYM(new Date(now.getFullYear(), now.getMonth() - 1, 1)) : localYM(now);
    }
    // Premios cargados antes del sorteo (se asignan solos a cada ganador).
    function prizePlan() { const p = config.prizePlan && typeof config.prizePlan === 'object' ? config.prizePlan : {}; return { p1: p.p1 || '', p2: p.p2 || '', p3: p.p3 || '', fid: p.fid || '' }; }
    function savePrizePlan() {
      const v = id => String(document.getElementById(id)?.value || '').trim().slice(0, 120);
      config.prizePlan = { p1: v('prize1Input'), p2: v('prize2Input'), p3: v('prize3Input'), fid: v('prizeFidInput') };
      saveData(KEYS.CONFIG, config); pushToCloud();
      showToast('✓ Premios del mes guardados');
    }
    function fillPrizePlanInputs() {
      const p = prizePlan();
      [['prize1Input', p.p1], ['prize2Input', p.p2], ['prize3Input', p.p3], ['prizeFidInput', p.fid]].forEach(([id, val]) => { const el = document.getElementById(id); if (el) el.value = val; });
    }
    // Participantes del sorteo. La primera vez se guarda una foto de las chances; si se rehace, se usa esa foto.
    // Devuelve null si el dueño cancela.
    function getRafflePoolForDraw() {
      const ym = raffleTargetYm();
      const prev = clubWinnersArr.filter(w => w && w.kind === 'sorteo' && w.ym === ym);
      const snap = clubWinnersArr.find(w => w && w.kind === 'pool' && w.ym === ym);
      if (prev.length) {
        if (prev.some(w => w.delivered)) { showToast('Ya se entregó un premio del sorteo de ' + formatMonthLabelEs(ym) + ': no se puede rehacer', true); return null; }
        if (!confirm('Ya hay ganadores del sorteo de ' + formatMonthLabelEs(ym) + '. ¿Rehacer el sorteo? Se reemplazan los ganadores y se usan las mismas chances del primer sorteo.')) return null;
      }
      let pool;
      if (prev.length && snap && Array.isArray(snap.pool)) {
        pool = snap.pool.map(x => ({ cust: customers.find(c => String(c.dni) === String(x.dni)) || { dni: x.dni, name: x.name }, chances: Number(x.chances || 0) })).filter(x => x.chances > 0);
      } else {
        pool = customers.map(c => ({ cust: c, chances: Math.max(0, Number(c.chances || 0)) })).filter(x => x.chances > 0);
        if (pool.length) {
          clubWinnersArr = clubWinnersArr.filter(w => !(w && w.kind === 'pool' && w.ym === ym));
          clubWinnersArr.push({ id: 'pool-' + ym, kind: 'pool', ym, at: new Date().toISOString(), pool: pool.map(x => ({ dni: String(x.cust.dni), name: String(x.cust.name || ''), chances: x.chances })) });
          // Se guardan solo las 3 últimas fotos.
          const pools = clubWinnersArr.filter(w => w.kind === 'pool').sort((a, b) => String(b.ym).localeCompare(String(a.ym)));
          const keep = new Set(pools.slice(0, 3).map(w => w.id));
          clubWinnersArr = clubWinnersArr.filter(w => w.kind !== 'pool' || keep.has(w.id));
          saveData(WINNERS_KEY, clubWinnersArr);
        }
      }
      return { ym, pool };
    }
    function recordRaffleWinners(winners, ymArg) {
      const now = new Date();
      const ym = ymArg || raffleTargetYm(now);
      const plan = prizePlan();
      // Si se rehace el sorteo del mismo mes, se reemplazan los ganadores anteriores.
      clubWinnersArr = clubWinnersArr.filter(w => !(w && w.kind === 'sorteo' && w.ym === ym));
      (winners || []).forEach((w, idx) => {
        const c = w.cust || w;
        if (!c || !c.dni) return;
        clubWinnersArr.push({ id: String(generateUniqueNumericId()) + idx, kind: 'sorteo', ym, place: idx + 1, dni: String(c.dni), name: String(c.name || 'Cliente'),
          label: 'Sorteo de ' + formatMonthLabelEs(ym) + ' (' + now.toLocaleDateString('es-AR') + ')', prize: plan['p' + (idx + 1)] || '', delivered: false, at: now.toISOString() });
      });
      saveClubWinners();
    }
    // Premio de fidelidad: el socio con más puntos del mes anterior, sin repetir al ganador del mes previo.
    function pickLoyaltyWinner() {
      const list = clubWinnersList();
      const { prevYm } = getCurrentAndPrevYearMonth();
      if (list.some(w => w.kind === 'fidelidad' && w.ym === prevYm)) { showToast('Ya elegiste el ganador de fidelidad de ' + formatMonthLabelEs(prevYm), true); return; }
      const before = list.find(w => w.kind === 'fidelidad' && w.ym === prevYmOf(prevYm));
      const ranked = computeRankingForYearMonth(prevYm);
      const pick = ranked.find(r => !before || String(r.dni) !== String(before.dni));
      if (!pick) { showToast('No hay socios con puntos en ' + formatMonthLabelEs(prevYm), true); return; }
      clubWinnersArr.push({ id: String(generateUniqueNumericId()), kind: 'fidelidad', ym: prevYm, place: 1, dni: String(pick.dni), name: pick.name,
        label: 'Fidelidad ' + formatMonthLabelEs(prevYm) + ' · ' + pick.monthPoints + ' pts', prize: prizePlan().fid || '', delivered: false, at: new Date().toISOString() });
      saveClubWinners();
      showToast('🏆 Ganador de fidelidad: ' + pick.name + (before && ranked[0] && String(ranked[0].dni) === String(before.dni) ? ' (el 1.º ya ganó el mes pasado)' : ''));
    }
    function setWinnerPrize(id, text) {
      const w = clubWinnersArr.find(x => x.id === String(id)); if (!w) return;
      w.prize = String(text || '').slice(0, 120); saveClubWinners();
    }
    function toggleWinnerDelivered(id, on) {
      const w = clubWinnersArr.find(x => x.id === String(id)); if (!w) return;
      w.delivered = Boolean(on); w.deliveredAt = on ? new Date().toISOString() : null; if (on) w.deliveredBy = 'Dueño'; saveClubWinners();
    }
    function removeClubWinner(id) {
      if (!confirm('¿Quitar este ganador del registro?')) return;
      clubWinnersArr = clubWinnersArr.filter(x => x.id !== String(id)); saveClubWinners();
    }
    function renderClubWinners() {
      const box = document.getElementById('clubWinnersBox');
      if (!box) return;
      const list = clubWinnersList().sort((a, b) => String(b.ym).localeCompare(String(a.ym)) || (a.kind === b.kind ? a.place - b.place : (a.kind === 'sorteo' ? -1 : 1))).slice(0, 40);
      const medal = p => p === 1 ? '🥇' : (p === 2 ? '🥈' : '🥉');
      box.innerHTML = list.length ? list.map(w => `
        <div style="display:flex; gap:8px; align-items:center; padding:7px 0; border-bottom:1px solid rgba(255,255,255,0.06); flex-wrap:wrap;">
          <span style="font-size:1.1rem;">${w.kind === 'fidelidad' ? '🏆' : medal(w.place)}</span>
          <div style="flex:1; min-width:150px;"><strong>${escapeHtml(w.name)}</strong><div style="font-size:0.74rem; color:#a1a1aa;">${escapeHtml(w.label || '')}${w.kind === 'sorteo' ? ' · ' + w.place + '.º puesto' : ''}${w.notifiedAt && !w.delivered ? ' · <span style="color:#34d399;">✓ avisado</span>' : ''}${w.delivered && w.deliveredBy ? ' · entregó: ' + escapeHtml(w.deliveredBy) : ''}</div></div>
          <input class="input-ctrl" style="flex:1; min-width:140px; padding:6px 8px; font-size:0.8rem;" placeholder="Premio (ej. tabla de asado)" value="${escapeHtml(w.prize || '')}" onchange="setWinnerPrize('${escAttr(w.id)}', this.value)"/>
          <label style="font-size:0.78rem; display:flex; align-items:center; gap:4px; white-space:nowrap;"><input type="checkbox" ${w.delivered ? 'checked' : ''} onchange="toggleWinnerDelivered('${escAttr(w.id)}', this.checked)"/> Entregado</label>
          <button class="btn" style="padding:3px 8px; font-size:0.72rem;" onclick="removeClubWinner('${escAttr(w.id)}')" title="Quitar">✕</button>
        </div>`).join('') : '<span style="color:#71717a; font-size:0.84rem;">Todavía no hay ganadores anotados. Se anotan solos al hacer el sorteo, o con el botón de fidelidad.</span>';
    }

    /* ---------- Chance gratis del mes ---------- */
    // Se suma al reiniciar las chances después del sorteo. Si para el día 10 no se reinició, la caja la suma igual.
    function grantMonthlyFreeChances(force) {
      const now = new Date();
      if (!force && (now.getDate() < 10 || config.ownerPhone)) return 0;
      const ym = localYM(now);
      let n = 0;
      customers.forEach(c => { if (c && c.freeChanceYM !== ym) { c.chances = Number(c.chances || 0) + 1; c.freeChanceYM = ym; n++; } });
      if (n) { saveData(KEYS.CUSTOMERS, customers); pushToCloud(); }
      return n;
    }
    setInterval(() => { try { grantMonthlyFreeChances(false); } catch (e) {} }, 3600000);
    setTimeout(() => { try { grantMonthlyFreeChances(false); } catch (e) {} }, 9000);

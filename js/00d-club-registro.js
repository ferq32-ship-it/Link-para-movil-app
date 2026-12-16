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
      window.open(waLink(phone, welcomeMessageFor(c)), '_blank');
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
        chancesYM: localYM(new Date()),
        consentAt: new Date(Number(rec.createdAt) > 0 ? Number(rec.createdAt) : Date.now()).toISOString(),
        createdAt: new Date().toISOString()
      };
    }

    // v30: tope de socios nuevos por QR en una hora (si llega una avalancha, se frena y se avisa al dueño).
    const CLUB_QR_MAX_PER_HOUR = 40;
    let clubSignupsPausedUntil = 0, clubSignupsExtra = 0, clubSignupsHeld = 0, clubSignupsWarnedAt = 0;
    function clubQrAddedLastHour() {
      const since = Date.now() - 3600000;
      return customers.filter(c => c && c.registeredViaQr && Date.parse(c.createdAt || 0) >= since).length;
    }

    async function processClubSignups(force) {
      if (clubSignupsBusy) return 0;
      if (!force && Date.now() < clubSignupsPausedUntil) return 0;
      if (!(config.firebaseUrl || '').trim() || navigator.onLine === false || document.hidden) return 0;
      // Sin sesión del dueño no se puede leer el buzón (y está bien que sea así).
      if (!fbAuthConfigured() && !(PASO_LOCAL_TEST && (config.firebaseSecret || '').trim())) return 0;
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
        const added = [], updated = [], rejected = [], held = new Set();
        let room = Math.max(0, CLUB_QR_MAX_PER_HOUR + clubSignupsExtra - clubQrAddedLastHour());
        keys.forEach(k => {
          const cust = clubSignupToCustomer(data[k]);
          if (!cust) return;                                   // registro inválido: se descarta
          const existing = customers.find(c => String(c.dni) === cust.dni);
          if (!existing && room <= 0) { held.add(k); return; } // se pasó el tope: queda esperando en el buzón
          if (existing) {
            // Ya es socio: solo se actualizan teléfono y cumpleaños, y solo si el nombre coincide.
            // El nombre nunca se cambia desde el QR.
            if (clubNameKey(existing.name) !== clubNameKey(cust.name)) { rejected.push({ dni: cust.dni, tried: cust.name }); return; }
            const changes = [];
            // v30: el celular nuevo queda pendiente hasta que la caja lo confirme con el socio adelante.
            if (cust.phone && cust.phone !== String(existing.phone || '') && cust.phone !== String(existing.pendingPhone || '')) {
              changes.push('pidió cambiar el teléfono ' + (existing.phone || '—') + ' → ' + cust.phone + ' (falta confirmarlo en la caja)');
              existing.pendingPhone = cust.phone; existing.pendingPhoneAt = new Date().toISOString();
            }
            if (cust.birthday && cust.birthday !== String(existing.birthday || '')) { changes.push('cumpleaños ' + (existing.birthday || '—') + ' → ' + cust.birthday); existing.birthday = cust.birthday; }
            if (cust.promoOptIn && !existing.promoOptIn) { existing.promoOptIn = true; changes.push('ahora acepta promociones'); }
            if (changes.length) { existing.updatedViaQrAt = new Date().toISOString(); updated.push({ c: existing, changes }); }
            return;
          }
          customers.unshift(cust);
          added.push(cust);
          room--;
        });
        // Primero se guarda acá y recién después se vacía el buzón: si algo falla, se reintenta sin perder a nadie.
        if (added.length || updated.length) {
          saveData(KEYS.CUSTOMERS, customers);
          pushToCloud();
        }
        for (const k of keys) {
          if (held.has(k)) continue;
          try { await fetch(fbRawUrl(CLUB_MAILBOX + '/' + encodeURIComponent(k)), { method: 'DELETE' }); } catch (e) {}
        }
        clubSignupsHeld = held.size ? Math.max(0, Object.keys(shallow).length - (keys.length - held.size)) : 0;
        if (held.size) {
          clubSignupsPausedUntil = Date.now() + 5 * 60000;
          if (Date.now() - clubSignupsWarnedAt > 6 * 3600000) {
            clubSignupsWarnedAt = Date.now();
            notifyOwner('⚠️ Club Paso: llegaron muchos registros por QR en poco tiempo (más de ' + CLUB_QR_MAX_PER_HOUR + ' en una hora). La caja los dejó esperando, sin cargarlos.\nRevisalos en Admin → Clientes y Puntos: podés cargarlos igual o borrarlos.');
          }
          try { if (typeof renderQrHeldBox === 'function') renderQrHeldBox(); } catch (e) {}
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
    // Solo ganadores (sorteo y ranking). En la misma lista se guardan también la foto de chances ('pool'),
    // los premios de cada mes ('prizes'), el cierre del mes ('close') y avisos ya enviados ('flag').
    function clubWinnersList() { return clubWinnersArr.filter(w => w && (w.kind === 'sorteo' || w.kind === 'fidelidad')); }
    function saveClubWinners() {
      saveData(WINNERS_KEY, clubWinnersArr); pushToCloud();
      try { renderClubWinners(); } catch (e) {}
      try { updateWinnersBadge(); } catch (e) {}
      try { renderClubMonthUi(); } catch (e) {}
    }
    function prevYmOf(ym) { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 2, 1); return localYM(d); }
    /* v27 · Diciembre 2026 y enero 2027 son UN SOLO sorteo (decidido por el dueño 12/12):
       no hay sorteo el 1/1/2027; las chances de diciembre siguen sumando en enero (más la chance gratis
       de enero); el ranking del socio del mes cuenta diciembre + enero; se sortea el 1/2/2027.
       Desde febrero, mes por mes como siempre. Un "período del club" se nombra por su último mes. */
    const CLUB_MERGE_FROM = '2026-12', CLUB_MERGE_INTO = '2027-01';
    function clubEffYm(ym) { return ym === CLUB_MERGE_FROM ? CLUB_MERGE_INTO : ym; }
    function clubStartYm(ym) { return clubEffYm(ym) === CLUB_MERGE_INTO ? CLUB_MERGE_FROM : ym; }
    function clubMonthsOf(ym) { return clubEffYm(ym) === CLUB_MERGE_INTO ? [CLUB_MERGE_FROM, CLUB_MERGE_INTO] : [ym]; }
    function clubCurYm(d) { return clubEffYm(localYM(d || new Date())); }
    function clubPrevYm(ym) { return clubEffYm(prevYmOf(clubStartYm(clubEffYm(ym)))); }
    function clubMonthLabel(ym) {
      const e = clubEffYm(ym);
      if (e === CLUB_MERGE_INTO) return 'Diciembre 2026 y Enero 2027';
      return typeof formatMonthLabelEs === 'function' ? formatMonthLabelEs(e) : e;
    }
    function clubMonthWord(ym) {
      const e = clubEffYm(ym);
      if (e === CLUB_MERGE_INTO) return 'diciembre y enero';
      return String(clubMonthLabel(e)).split(' ')[0].toLowerCase();
    }
    // Día del sorteo: el 1 del mes siguiente al último mes del período.
    function clubDrawLabel(ym) {
      const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
      const [y, m] = clubEffYm(ym).split('-').map(Number);
      return '1 de ' + MESES[m % 12];
    }
    // Mes del sorteo: en los primeros 10 días cuenta como el mes anterior (el que cerró), salvo antes del
    // primer mes con cierre automático (diciembre 2026), que no tiene mes anterior.
    function raffleTargetYm(d) {
      const now = d || new Date();
      const cur = clubEffYm(localYM(now));
      const prev = clubEffYm(localYM(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
      const first = typeof AUTO_CLOSE_FIRST_YM === 'string' ? AUTO_CLOSE_FIRST_YM : CLUB_MERGE_INTO;
      return now.getDate() <= 10 && prev >= first && prev !== cur ? prev : cur;
    }
    // Premios de cada mes (un registro por mes: cargar los nuevos no cambia los de meses anteriores).
    function prizesRecord(ym) {
      const find = k => clubWinnersArr.find(w => w && w.kind === 'prizes' && w.ym === k) || null;
      const e = clubEffYm(ym);
      // Si se habían cargado como "diciembre", sirven para el sorteo de diciembre + enero.
      return find(e) || (e === CLUB_MERGE_INTO ? find(CLUB_MERGE_FROM) : null);
    }
    function prizePlan(ym) {
      const key = clubEffYm(ym || clubCurYm());
      const r = prizesRecord(key);
      if (r) return { p1: r.p1 || '', p2: r.p2 || '', p3: r.p3 || '', fid: r.fid || '' };
      return { p1: '', p2: '', p3: '', fid: '' };
    }
    function prizesComplete(ym) { const p = prizePlan(ym); return Boolean(p.p1 && p.p2 && p.p3 && p.fid); }
    // Premios cargados en versiones anteriores (uno solo para todos los meses): pasan al mes actual.
    function migrateLegacyPrizePlan() {
      const p = config.prizePlan && typeof config.prizePlan === 'object' ? config.prizePlan : null;
      if (!p || !(p.p1 || p.p2 || p.p3 || p.fid)) return;
      if (clubWinnersArr.some(w => w && w.kind === 'prizes')) return;
      const ym = clubCurYm();
      clubWinnersArr.push({ id: 'prizes-' + ym, kind: 'prizes', ym, p1: p.p1 || '', p2: p.p2 || '', p3: p.p3 || '', fid: p.fid || '', at: new Date().toISOString() });
      saveData(WINNERS_KEY, clubWinnersArr);
    }
    function setPrizePlan(ymArg, plan) {
      const clean = v => String(v || '').trim().slice(0, 120);
      const ym = clubEffYm(ymArg);
      let r = clubWinnersArr.find(w => w && w.kind === 'prizes' && w.ym === ym) || null;
      if (!r) { r = { id: 'prizes-' + ym, kind: 'prizes', ym }; clubWinnersArr.push(r); }
      r.p1 = clean(plan.p1); r.p2 = clean(plan.p2); r.p3 = clean(plan.p3); r.fid = clean(plan.fid);
      r.at = new Date().toISOString();
      saveClubWinners();
    }
    function savePrizePlan() {
      const v = id => String(document.getElementById(id)?.value || '').trim();
      const ym = clubCurYm();
      ['prize1Input', 'prize2Input', 'prize3Input', 'prizeFidInput'].forEach(id => { const el = document.getElementById(id); if (el) el.dataset.saved = el.value.trim(); });
      setPrizePlan(ym, { p1: v('prize1Input'), p2: v('prize2Input'), p3: v('prize3Input'), fid: v('prizeFidInput') });
      try { renderPrizesWarnings(); } catch (e) {}
      showToast('✓ Premios de ' + clubMonthLabel(ym) + ' guardados');
    }
    function fillPrizePlanInputs() {
      const p = prizePlan(clubCurYm());
      // No pisa lo que se está escribiendo: solo actualiza un casillero si no lo tocaron desde la última vez.
      [['prize1Input', p.p1], ['prize2Input', p.p2], ['prize3Input', p.p3], ['prizeFidInput', p.fid]].forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (!el || document.activeElement === el) return;
        if (el.dataset.saved === undefined || el.value === el.dataset.saved) el.value = val;
        el.dataset.saved = val;
      });
      const lbl = document.getElementById('prizesMonthLabel'); if (lbl) lbl.textContent = clubMonthLabel(clubCurYm());
      const lbl2 = document.getElementById('prizeFidMonthLabel'); if (lbl2) lbl2.textContent = clubMonthLabel(clubCurYm());
      try { renderPrizesWarnings(); } catch (e) {}
    }
    // Participantes del sorteo de un mes. La primera vez se guarda una foto de las chances de ese mes;
    // si se rehace, se usa esa foto (así nadie gana o pierde chances entre un sorteo y otro).
    function rafflePoolFor(ymArg) {
      const ym = clubEffYm(ymArg);
      const snap = clubWinnersArr.find(w => w && w.kind === 'pool' && w.ym === ym);
      if (snap && Array.isArray(snap.pool)) {
        return snap.pool.map(x => ({ cust: customers.find(c => String(c.dni) === String(x.dni)) || { dni: x.dni, name: x.name }, chances: Number(x.chances || 0) })).filter(x => x.chances > 0);
      }
      const pool = customers.map(c => ({ cust: c, chances: chancesFor(c, ym) })).filter(x => x.chances > 0);
      if (pool.length) {
        clubWinnersArr = clubWinnersArr.filter(w => !(w && w.kind === 'pool' && w.ym === ym));
        clubWinnersArr.push({ id: 'pool-' + ym, kind: 'pool', ym, at: new Date().toISOString(), pool: pool.map(x => ({ dni: String(x.cust.dni), name: String(x.cust.name || ''), chances: x.chances })) });
        // Se guardan solo las 3 últimas fotos.
        const pools = clubWinnersArr.filter(w => w.kind === 'pool').sort((a, b) => String(b.ym).localeCompare(String(a.ym)));
        const keep = new Set(pools.slice(0, 3).map(w => w.id));
        clubWinnersArr = clubWinnersArr.filter(w => w.kind !== 'pool' || keep.has(w.id));
        saveData(WINNERS_KEY, clubWinnersArr);
      }
      return pool;
    }
    function raffleWinnersOf(ymArg) { const ym = clubEffYm(ymArg); return clubWinnersList().filter(w => w.kind === 'sorteo' && w.ym === ym).sort((a, b) => a.place - b.place); }
    // Sorteo ponderado: cada chance es un boleto. Saca hasta 3 ganadores distintos.
    function drawRaffleWinners(pool) {
      const totalChancesAll = pool.reduce((acc, x) => acc + x.chances, 0);
      const remaining = [...pool];
      const winners = [];
      while (winners.length < 3 && remaining.length > 0) {
        const totalRem = remaining.reduce((acc, x) => acc + x.chances, 0);
        let r = Math.random() * totalRem;
        let pickedIdx = remaining.length - 1;
        for (let i = 0; i < remaining.length; i++) { r -= remaining[i].chances; if (r <= 0) { pickedIdx = i; break; } }
        const chosen = remaining[pickedIdx];
        const pctShare = totalChancesAll > 0 ? ((chosen.chances / totalChancesAll) * 100).toFixed(1) : '0.0';
        winners.push({ ...chosen, pctShare });
        remaining.splice(pickedIdx, 1);
      }
      return winners;
    }
    // Ganadores ya sorteados, con el formato de la animación y del video.
    function raffleWinnersForShow(ym) {
      const pool = rafflePoolFor(ym);
      const total = pool.reduce((a, x) => a + x.chances, 0);
      return raffleWinnersOf(ym).map(w => {
        const inPool = pool.find(x => String(x.cust.dni) === String(w.dni));
        const ch = Number(w.chances || (inPool ? inPool.chances : 0));
        return { cust: customers.find(c => String(c.dni) === String(w.dni)) || { dni: w.dni, name: w.name }, chances: ch, pctShare: w.pct || (total > 0 ? ((ch / total) * 100).toFixed(1) : '0.0') };
      });
    }
    // Compatibilidad: el botón "Sortear" de Admin usa esto (pregunta antes de rehacer).
    function getRafflePoolForDraw() {
      const ym = raffleTargetYm();
      const prev = raffleWinnersOf(ym);
      if (prev.length) {
        if (prev.some(w => w.delivered)) { showToast('Ya se entregó un premio del sorteo de ' + clubMonthLabel(ym) + ': no se puede rehacer', true); return null; }
        if (!confirm('Ya hay ganadores del sorteo de ' + clubMonthLabel(ym) + '. ¿Rehacer el sorteo? Se reemplazan los ganadores y se usan las mismas chances del primer sorteo.')) return null;
      }
      return { ym, pool: rafflePoolFor(ym) };
    }
    function recordRaffleWinners(winners, ymArg) {
      const now = new Date();
      const ym = clubEffYm(ymArg || raffleTargetYm(now));
      const plan = prizePlan(ym);
      // Si se rehace el sorteo del mismo mes, se reemplazan los ganadores anteriores (mismo registro por puesto).
      clubWinnersArr = clubWinnersArr.filter(w => !(w && w.kind === 'sorteo' && w.ym === ym));
      (winners || []).forEach((w, idx) => {
        const c = w.cust || w;
        if (!c || !c.dni) return;
        clubWinnersArr.push({ id: 'sorteo-' + ym + '-' + (idx + 1), kind: 'sorteo', ym, place: idx + 1, dni: String(c.dni), name: String(c.name || 'Cliente'),
          label: 'Sorteo de ' + clubMonthLabel(ym) + ' (' + now.toLocaleDateString('es-AR') + ')', prize: plan['p' + (idx + 1)] || '',
          chances: Number(w.chances || 0), pct: String(w.pctShare || ''), delivered: false, at: now.toISOString() });
      });
      saveClubWinners();
    }
    // Ganador del ranking (fidelidad): el 1.º del ranking del mes. Uno solo por mes, aunque haya varios equipos.
    function recordLoyaltyWinner(ymArg) {
      const ym = clubEffYm(ymArg);
      const existing = clubWinnersList().find(w => w.kind === 'fidelidad' && w.ym === ym);
      if (existing) return existing;
      const ranked = computeRankingForYearMonth(ym);
      const pick = ranked[0];
      if (!pick) return null;
      const w = { id: 'fid-' + ym, kind: 'fidelidad', ym, place: 1, dni: String(pick.dni), name: pick.name,
        label: 'Ranking de ' + clubMonthLabel(ym) + ' · ' + pick.monthPoints + ' pts', points: pick.monthPoints,
        prize: prizePlan(ym).fid || '', delivered: false, at: new Date().toISOString() };
      clubWinnersArr.push(w);
      saveClubWinners();
      return w;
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
    function winnerRowHtml(w) {
      const medal = p => p === 1 ? '🥇' : (p === 2 ? '🥈' : '🥉');
      const c = customers.find(x => String(x.dni) === String(w.dni));
      const hasWa = Boolean(formatWhatsappPhoneAr(c && c.phone));
      return `
        <div style="display:flex; gap:8px; align-items:center; padding:7px 0; border-bottom:1px solid rgba(255,255,255,0.06); flex-wrap:wrap;">
          <span style="font-size:1.1rem;">${w.kind === 'fidelidad' ? '🏆' : medal(w.place)}</span>
          <div style="flex:1; min-width:150px;"><strong>${escapeHtml(w.name)}</strong><div style="font-size:0.74rem; color:#a1a1aa;">${escapeHtml(w.label || '')}${w.kind === 'sorteo' ? ' · ' + w.place + '.º puesto' : ''}${w.notifiedAt && !w.delivered ? ' · <span style="color:#34d399;">✓ avisado</span>' : ''}${w.delivered ? ' · entregado ' + escapeHtml(w.deliveredAt ? new Date(w.deliveredAt).toLocaleDateString('es-AR') : '') + (w.deliveredBy ? ' (' + escapeHtml(w.deliveredBy) + ')' : '') : ''}</div></div>
          <input class="input-ctrl" style="flex:1; min-width:140px; padding:6px 8px; font-size:0.8rem;" placeholder="Premio (ej. tabla de asado)" value="${escapeHtml(w.prize || '')}" onchange="setWinnerPrize('${escAttr(w.id)}', this.value)"/>
          ${!w.delivered && hasWa ? `<button class="btn btn-green" style="padding:4px 9px; font-size:0.76rem;" type="button" onclick="notifyPrizeWinner('${escAttr(w.id)}')">💬 ${w.notifiedAt ? 'De nuevo' : 'Avisar'}</button>` : ''}
          <label style="font-size:0.78rem; display:flex; align-items:center; gap:4px; white-space:nowrap;"><input type="checkbox" ${w.delivered ? 'checked' : ''} onchange="toggleWinnerDelivered('${escAttr(w.id)}', this.checked)"/> Entregado</label>
          <button class="btn" style="padding:3px 8px; font-size:0.72rem;" onclick="removeClubWinner('${escAttr(w.id)}')" title="Quitar">✕</button>
        </div>`;
    }
    // Arriba solo los que falta entregar; los entregados quedan guardados en un historial plegado.
    function renderClubWinners() {
      const box = document.getElementById('clubWinnersBox');
      if (!box) return;
      const order = (a, b) => String(b.ym).localeCompare(String(a.ym)) || (a.kind === b.kind ? a.place - b.place : (a.kind === 'sorteo' ? -1 : 1));
      const all = clubWinnersList().sort(order);
      const pending = all.filter(w => !w.delivered);
      const done = all.filter(w => w.delivered).slice(0, 40);
      const pendHtml = pending.length ? pending.map(winnerRowHtml).join('') : '<span style="color:#71717a; font-size:0.84rem;">No hay premios por entregar. Los ganadores se anotan solos cuando cierra el mes (el día 1).</span>';
      const doneHtml = done.length ? `<details style="margin-top:10px;"><summary style="cursor:pointer; font-size:0.8rem; color:#a1a1aa;">Ya entregados (${done.length})</summary>${done.map(winnerRowHtml).join('')}</details>` : '';
      box.innerHTML = pendHtml + doneHtml;
    }

    /* ---------- Chances de cada mes ---------- */
    // Las chances de cada socio son del mes en que se sumaron (chancesYM). Al empezar un mes nuevo, las del mes
    // anterior pasan a chancesPrev (para el sorteo de ese mes) y el socio arranca con 1 chance gratis.
    // Lo hace cualquier equipo, en cualquier orden: el resultado es siempre el mismo.
    function rolloverCustomerChances(c, ymNow) {
      if (!c) return false;
      const cal = ymNow || localYM(new Date());
      const ym = clubEffYm(cal);
      if (!c.chancesYM) { c.chancesYM = ym; if (!c.freeChanceYM) c.freeChanceYM = cal; return true; }
      let changed = false;
      // v27: diciembre 2026 se junta con enero 2027 (las chances siguen, no se reinician).
      if (c.chancesYM === CLUB_MERGE_FROM && ym >= CLUB_MERGE_INTO) { c.chancesYM = CLUB_MERGE_INTO; changed = true; }
      // En enero llega la chance gratis de enero, sumada a las de diciembre.
      if (c.chancesYM === CLUB_MERGE_INTO && cal >= CLUB_MERGE_INTO && String(c.freeChanceYM || '') < CLUB_MERGE_INTO) {
        c.chances = Math.max(0, Number(c.chances || 0)) + 1;
        c.freeChanceYM = CLUB_MERGE_INTO;
        changed = true;
      }
      if (c.chancesYM >= ym) return changed;
      c.chancesPrev = { ym: c.chancesYM, n: Math.max(0, Number(c.chances || 0)) };
      c.chances = 1;
      c.freeChanceYM = cal;
      c.chancesYM = ym;
      return true;
    }
    // v28: con la nube, el cambio de mes de todos los socios se hace SOLO justo después de bajar los datos
    // (al final de cada bajada). Antes lo hacía cualquier equipo a cualquier hora, y un celu que se abría
    // con datos viejos podía pisar en la nube los puntos y chances de una venta hecha en la PC.
    let rolloverFromPull = false;
    function rolloverAllChances() {
      if ((config.firebaseUrl || '').trim() && !rolloverFromPull) return 0;
      const ym = localYM(new Date());
      let n = 0;
      customers.forEach(c => { if (rolloverCustomerChances(c, ym)) n++; });
      if (n) { saveData(KEYS.CUSTOMERS, customers); pushToCloud(); }
      return n;
    }
    // Chances de un socio para el sorteo de un mes.
    function chancesFor(c, ymArg) {
      if (!c) return 0;
      const ym = clubEffYm(ymArg);
      const cy = clubEffYm(c.chancesYM || clubCurYm());
      if (cy === ym) return Math.max(0, Number(c.chances || 0));
      if (c.chancesPrev && clubEffYm(c.chancesPrev.ym) === ym) return Math.max(0, Number(c.chancesPrev.n || 0));
      return 0;
    }
    // Nombre anterior: ahora la chance gratis la da el cambio de mes.
    function grantMonthlyFreeChances() { return rolloverAllChances(); }
    setInterval(() => { try { rolloverAllChances(); } catch (e) {} }, 3600000);
    setTimeout(() => { try { migrateLegacyPrizePlan(); rolloverAllChances(); } catch (e) {} }, 9000);

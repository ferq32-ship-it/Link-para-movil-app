    /* =========================================================
       CLUB PASO — CIERRE AUTOMÁTICO DEL MES (v18)
       - El día 1 (o el primer día que se abra una caja), la primera caja hace sola:
         sorteo de chances (1.º, 2.º y 3.º) y ganador del ranking de puntos del mes cerrado.
         Se hace UNA sola vez aunque haya varios equipos: antes se "reserva" en la nube.
       - Aviso a la cajera, aviso al dueño por Telegram.
       - Aviso para cargar los premios del mes nuevo + texto para historias.
       - Resumen para la página del QR del club (consultar mis chances).
       ========================================================= */
    const AUTO_CLOSE_FIRST_YM = '2027-01';          // primer mes que se cierra solo (v27: diciembre se junta con enero, se sortea el 1/2/2027)
    const CLOSE_SEEN_KEY = 'paso_close_seen_v1';     // cartel de la cajera ya visto (por equipo)
    const PAGE_LOADED_AT = Date.now();
    let monthCloseBusy = false;

    function closeRecordOf(ym) { return clubWinnersArr.find(w => w && w.kind === 'close' && w.ym === ym) || null; }
    function nextYmOf(ym) { const [y, m] = ym.split('-').map(Number); return localYM(new Date(y, m, 1)); }
    function cloudOn() { return Boolean((config.firebaseUrl || '').trim()); }

    /* ---------- Reserva en la nube (para que lo haga un solo equipo) ---------- */
    async function acquireCloudLock(name) {
      try {
        if (typeof fbAuthConfigured === 'function' && fbAuthConfigured()) await fbEnsureToken();
        const path = '/locks/' + name;
        const r = await fbJson('GET', path, undefined, { etag: true });
        if (!r.ok) return false;
        if (r.json && r.json.done) return false;
        // Otro equipo lo está haciendo (si se colgó, a los 15 minutos se puede retomar).
        if (r.json && Date.now() - Number(r.json.at || 0) < 15 * 60000) return false;
        const w = await fbJson('PUT', path, { at: Date.now(), by: deviceLabel() }, { ifMatch: r.etag || 'null_etag' });
        return w.ok;
      } catch (e) { return false; }
    }
    async function finishCloudLock(name, extra) {
      try { await fbJson('PUT', '/locks/' + name, { at: Date.now(), by: deviceLabel(), done: true, ...(extra || {}) }); } catch (e) {}
    }

    /* ---------- Cierre del mes ---------- */
    function closeMonthNow(ym) {
      try { rolloverAllChances(); } catch (e) {}
      let raffle = raffleWinnersOf(ym);
      let poolSize = 0;
      if (!raffle.length) {
        const pool = rafflePoolFor(ym);
        poolSize = pool.length;
        if (pool.length) {
          recordRaffleWinners(drawRaffleWinners(pool), ym);
          raffle = raffleWinnersOf(ym);
        }
      }
      const fid = recordLoyaltyWinner(ym);
      clubWinnersArr.push({ id: 'close-' + ym, kind: 'close', ym, at: new Date().toISOString(), by: deviceLabel(), raffle: raffle.length, fid: fid ? fid.dni : '' });
      saveClubWinners();
      try { pushToCloudNow(); } catch (e) { try { pushToCloud(); } catch (e2) {} }

      const medal = p => p === 1 ? '🥇' : (p === 2 ? '🥈' : '🥉');
      const plan = prizePlan(ym);
      const lines = ['🎉 Cierre del mes del Club Paso — ' + clubMonthLabel(ym), ''];
      lines.push('🎟️ Sorteo de chances:');
      if (raffle.length) raffle.forEach(w => lines.push(medal(w.place) + ' ' + w.name + ' (DNI ' + w.dni + ')' + (w.chances ? ' · ' + w.chances + ' chances' : '') + (winnerPrize(w) ? ' · ' + winnerPrize(w) : '')));
      else lines.push('Nadie tenía chances' + (poolSize === 0 ? '' : '') + '.');
      lines.push('', '🏆 Ranking de puntos:');
      if (fid) lines.push(fid.name + ' (DNI ' + fid.dni + ') · ' + (fid.points || 0) + ' pts' + (winnerPrize(fid) ? ' · ' + winnerPrize(fid) : ''));
      else lines.push('Nadie sumó puntos en el mes.');
      if ((raffle.length || fid) && !(plan.p1 && plan.p2 && plan.p3 && plan.fid)) lines.push('', '⚠️ Faltaban premios de ' + clubMonthLabel(ym) + ': cargalos en la lista de ganadores (Admin → Clientes y Puntos).');
      if (raffle.length || fid) lines.push('', 'La cajera los ve en el botón 🏆 Ganadores para avisarles y entregar el premio.');
      const nextYm = nextYmOf(ym);
      if (!prizesComplete(nextYm)) lines.push('', '📌 Cargá los premios de ' + clubMonthLabel(nextYm) + ' (Admin → Clientes y Puntos, o en Admin → Control del día).');
      notifyOwner(lines.join('\n'));
      try { renderClubMonthUi(); } catch (e) {}
      return { raffle, fid };
    }

    async function runMonthCloseAutomation() {
      if (monthCloseBusy) return;
      if (config.autoMonthClose === false) return;
      const curYm = localYM(new Date());
      const ym = prevYmOf(curYm);
      if (ym < AUTO_CLOSE_FIRST_YM) return;
      if (closeRecordOf(ym)) return;
      // Con la nube: primero tener los datos al día (ventas y chances de los otros equipos).
      if (cloudOn() && !(cloudPullOkAt > PAGE_LOADED_AT)) return;
      monthCloseBusy = true;
      try {
        if (cloudOn()) {
          const got = await acquireCloudLock('close-' + ym);
          if (!got) return;
          try { await pullFromCloud(false); } catch (e) {}
          if (closeRecordOf(ym)) { await finishCloudLock('close-' + ym); return; }
        }
        closeMonthNow(ym);
        if (cloudOn()) await finishCloudLock('close-' + ym);
      } catch (e) {
        console.error('Cierre del mes:', e);
      } finally {
        monthCloseBusy = false;
      }
    }

    /* ---------- Premios del mes: aviso, Telegram del día 3, texto para historias ---------- */
    function storiesText(ym) {
      const p = prizePlan(ym);
      const merged = clubEffYm(ym) === CLUB_MERGE_INTO;
      const lines = ['🎉 Premios del Club Paso — ' + clubMonthLabel(ym), ''];
      lines.push('🎟️ Sorteo de chances (el ' + clubDrawLabel(ym) + '):');
      lines.push('🥇 1.º: ' + (p.p1 || '…'));
      lines.push('🥈 2.º: ' + (p.p2 || '…'));
      lines.push('🥉 3.º: ' + (p.p3 || '…'));
      lines.push('', (merged ? '🏆 Socio con más puntos de diciembre y enero: ' : '🏆 Socio con más puntos del mes: ') + (p.fid || '…'));
      lines.push('', '¡Ya podés empezar a sumar chances para el premio! Cada socio tiene 1 chance gratis por mes y suma más con sus compras.');
      if (merged) lines.push('Las chances de diciembre y enero suman para un solo sorteo, el 1 de febrero.');
      lines.push('Anotate gratis en el local con tu DNI.');
      lines.push('', 'Sin obligación de compra. Consulte en los locales de venta.');
      lines.push('Paso — Bebidas y Mini Market');
      return lines.join('\n');
    }
    function copyStoriesText(ymArg) {
      const ym = clubEffYm(ymArg || clubCurYm());
      if (!prizesComplete(ym) && !confirm('Faltan premios de ' + clubMonthLabel(ym) + '. ¿Copiar el texto igual?')) return;
      const txt = storiesText(ym);
      const done = () => showToast('📋 Texto copiado: pegalo en la historia');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done).catch(() => prompt('Copiá el texto:', txt));
      else prompt('Copiá el texto:', txt);
    }
    function missingPrizesText(ym) {
      const p = prizePlan(ym);
      const miss = [];
      if (!p.p1) miss.push('1.º'); if (!p.p2) miss.push('2.º'); if (!p.p3) miss.push('3.º'); if (!p.fid) miss.push('ranking');
      return miss.join(', ');
    }
    function renderPrizesWarnings() {
      const ym = clubCurYm();
      const complete = prizesComplete(ym);
      const admin = document.getElementById('prizesWarnBox');
      if (admin) {
        admin.style.display = complete ? 'none' : 'block';
        admin.innerHTML = complete ? '' : `<div style="background:rgba(239,68,68,0.12); border:1px solid rgba(239,68,68,0.55); border-radius:10px; padding:9px 12px; margin-bottom:10px; font-size:0.84rem; color:#fecaca;">📌 <b>Cargá los premios de ${escapeHtml(clubMonthLabel(ym))}</b> (falta: ${escapeHtml(missingPrizesText(ym))}). Los del sorteo van acá abajo y el del ranking en el recuadro del ranking.</div>`;
      }
      const mob = document.getElementById('mobPrizesWarn');
      if (mob && !mob.contains(document.activeElement)) {
        const p = prizePlan(ym);
        mob.innerHTML = complete
          ? `<div class="mob-card" style="margin-bottom:12px; display:flex; justify-content:space-between; align-items:center; gap:8px;"><span style="font-size:0.84rem;">🎁 Premios de ${escapeHtml(clubMonthLabel(ym))} cargados</span><button class="btn" type="button" style="padding:6px 10px; font-size:0.78rem;" onclick="copyStoriesText()">📋 Texto historias</button></div>`
          : `<div class="mob-card" style="margin-bottom:12px; border-color:rgba(239,68,68,0.6);">
              <strong style="font-size:0.9rem; color:#fecaca;">📌 Cargá los premios de ${escapeHtml(clubMonthLabel(ym))}</strong>
              <div style="display:grid; gap:6px; margin-top:8px;">
                <input class="input-ctrl" id="mobPrize1" placeholder="Sorteo 1.º puesto" value="${escapeHtml(p.p1)}"/>
                <input class="input-ctrl" id="mobPrize2" placeholder="Sorteo 2.º puesto" value="${escapeHtml(p.p2)}"/>
                <input class="input-ctrl" id="mobPrize3" placeholder="Sorteo 3.º puesto" value="${escapeHtml(p.p3)}"/>
                <input class="input-ctrl" id="mobPrizeFid" placeholder="1.º del ranking de puntos" value="${escapeHtml(p.fid)}"/>
              </div>
              <div style="display:flex; gap:8px; margin-top:8px;">
                <button class="btn btn-green" type="button" style="flex:1;" onclick="saveMobilePrizes()">Guardar premios</button>
                <button class="btn" type="button" onclick="copyStoriesText()">📋 Texto historias</button>
              </div>
            </div>`;
      }
    }
    function saveMobilePrizes() {
      const v = id => String(document.getElementById(id)?.value || '').trim();
      const ym = clubCurYm();
      try { document.activeElement && document.activeElement.blur(); } catch (e) {}
      setPrizePlan(ym, { p1: v('mobPrize1'), p2: v('mobPrize2'), p3: v('mobPrize3'), fid: v('mobPrizeFid') });
      renderPrizesWarnings();
      showToast('✓ Premios de ' + clubMonthLabel(ym) + ' guardados');
    }
    // Día 3 o después con premios sin cargar: un Telegram al dueño (una vez por mes).
    function checkPrizesReminder() {
      const now = new Date();
      const ym = clubCurYm(now);
      if (ym < AUTO_CLOSE_FIRST_YM || now.getDate() < 3) return;
      if (prizesComplete(ym)) return;
      const key = 'paso_prizes_tg_' + ym;
      try { if (localStorage.getItem(key)) return; } catch (e) {}
      if (cloudOn()) {
        if (!(cloudPullOkAt > PAGE_LOADED_AT)) return;
        if (prizesReminderBusy) return;
        prizesReminderBusy = true;
        acquireCloudLock('prizes-' + ym).then(async got => {
          try { localStorage.setItem(key, '1'); } catch (e) {}
          if (!got || prizesComplete(ym)) return;
          await finishCloudLock('prizes-' + ym);
          sendPrizesReminder(ym);
        }).finally(() => { prizesReminderBusy = false; });
        return;
      }
      try { localStorage.setItem(key, '1'); } catch (e) {}
      sendPrizesReminder(ym);
    }
    let prizesReminderBusy = false;
    function sendPrizesReminder(ym) {
      notifyOwner('📌 Faltan los premios de ' + clubMonthLabel(ym) + ' del Club Paso (' + missingPrizesText(ym) + ').\nCargalos en Admin → Clientes y Puntos o en Admin → Control del día, y copiá el texto para las historias.');
    }

    /* ---------- Cartel para la cajera ---------- */
    function renderClubCloseBanner() {
      const host = document.getElementById('clubCloseBanner');
      if (!host) return;
      const ym = prevYmOf(localYM(new Date()));
      let seen = '';
      try { seen = localStorage.getItem(CLOSE_SEEN_KEY) || ''; } catch (e) {}
      const pend = clubWinnersList().filter(w => w.ym === ym && !w.delivered);
      if (!closeRecordOf(ym) || !pend.length || seen === ym) { host.style.display = 'none'; host.innerHTML = ''; return; }
      host.style.display = 'block';
      host.innerHTML = `
        <div style="display:flex; gap:10px; align-items:center; background:rgba(251,191,36,0.12); border:1px solid rgba(251,191,36,0.6); border-radius:12px; padding:10px 12px; margin-bottom:8px;">
          <span style="font-size:1.3rem;">🏆</span>
          <div style="flex:1; min-width:0; font-size:0.98rem; font-weight:700; color:#fff;">Ya están los ganadores del sorteo de ${escapeHtml(clubMonthLabel(ym))}. Avisales y, cuando vengan con el DNI, entregá el premio.</div>
          <button class="btn btn-amber" type="button" onclick="dismissClubCloseBanner(); openWinnersModal();" style="white-space:nowrap;">Ver ganadores</button>
          <button class="btn" type="button" onclick="dismissClubCloseBanner()" style="white-space:nowrap;">✓ Visto</button>
        </div>`;
    }
    function dismissClubCloseBanner() {
      try { localStorage.setItem(CLOSE_SEEN_KEY, prevYmOf(localYM(new Date()))); } catch (e) {}
      renderClubCloseBanner();
    }

    /* ---------- Resumen para la página del QR del club ---------- */
    // Se guarda en la nube (solo lo puede leer la función "club", nunca el público directamente).
    let clubPublicHash = '', clubPublicAt = 0;
    function shortPublicName(name) {
      const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
      if (!parts.length) return 'Socio';
      const first = parts[0].charAt(0).toLocaleUpperCase('es-AR') + parts[0].slice(1).toLocaleLowerCase('es-AR');
      return parts.length > 1 ? first + ' ' + parts[parts.length - 1].charAt(0).toLocaleUpperCase('es-AR') + '.' : first;
    }
    function buildClubPublic() {
      const ym = localYM(new Date());          // mes del calendario (la función "club" lo compara con la fecha)
      const club = clubEffYm(ym);              // período del sorteo (diciembre 2026 → diciembre + enero)
      const ranked = computeRankingForYearMonth(club);
      const rank = {};
      ranked.forEach((r, i) => { rank[fbKey(String(r.dni))] = [i + 1, r.monthPoints]; });
      return {
        v: 1, ym, club,
        label: clubMonthWord(club), draw: clubDrawLabel(club),
        prizes: prizePlan(club),
        top: ranked.slice(0, 5).map(r => ({ n: shortPublicName(r.name), p: r.monthPoints })),
        rank,
        members: ranked.length,
        chanceStep: Number(config.chanceStepPesos || 0),
        pesosPerPoint: Number(config.pesosPerPoint || 100)
      };
    }
    async function publishClubPublic(force) {
      if (!cloudOn() || document.hidden) return;
      try {
        const data = buildClubPublic();
        const h = hashStr(stableStr(data));
        if (!force && h === clubPublicHash && Date.now() - clubPublicAt < 30 * 60000) return;
        if (typeof fbAuthConfigured === 'function' && fbAuthConfigured()) await fbEnsureToken();
        const r = await fbJson('PUT', '/clubPublic', { ...data, updatedAt: Date.now() });
        if (r.ok) { clubPublicHash = h; clubPublicAt = Date.now(); }
      } catch (e) {}
    }

    /* ---------- Todo junto ---------- */
    function renderClubMonthUi() {
      try { renderClubCloseBanner(); } catch (e) {}
      try { renderPrizesWarnings(); } catch (e) {}
    }
    function clubMonthTick() {
      try { rolloverAllChances(); } catch (e) {}
      runMonthCloseAutomation().finally(() => {
        try { checkPrizesReminder(); } catch (e) {}
        try { renderClubMonthUi(); } catch (e) {}
      });
    }
    setTimeout(clubMonthTick, 15000);
    setInterval(clubMonthTick, 60000);
    setTimeout(() => publishClubPublic(false), 25000);
    setInterval(() => publishClubPublic(false), 3 * 60000);
    setTimeout(renderClubMonthUi, 1500);

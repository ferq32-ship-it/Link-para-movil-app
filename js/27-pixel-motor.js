    /* =========================================================
       v23 · MOTOR DE ANIMACIONES PIXEL (segunda pantalla)
       - Lienzo de 160×90 cuadraditos, agrandado sin suavizar.
       - Letra de 5×7, 12 cuadros por segundo, se pausa si la pantalla no se ve.
       - Las animaciones son DATOS (no código): ver ANIMACIONES-FORMATO.md.
       ========================================================= */
    const PX_W = 160, PX_H = 90;
    const PX_FONT = {
      A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
      E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
      I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
      M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], 'Ñ': [14, 0, 17, 25, 21, 19, 17], O: [14, 17, 17, 17, 17, 17, 14],
      P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30],
      T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10],
      X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
      0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [31, 2, 4, 2, 1, 17, 14],
      4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8],
      8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
      '$': [4, 15, 20, 14, 5, 30, 4], '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8], '+': [0, 4, 4, 31, 4, 4, 0],
      '-': [0, 0, 0, 31, 0, 0, 0], '!': [4, 4, 4, 4, 4, 0, 4], '¡': [4, 0, 4, 4, 4, 4, 4], '?': [14, 17, 1, 2, 4, 0, 4],
      '¿': [4, 0, 4, 8, 16, 17, 14], '=': [0, 0, 31, 0, 31, 0, 0], ':': [0, 12, 12, 0, 12, 12, 0], '/': [1, 1, 2, 4, 8, 16, 16],
      '%': [24, 25, 2, 4, 8, 19, 3], '·': [0, 0, 0, 4, 0, 0, 0], "'": [4, 4, 8, 0, 0, 0, 0], '(': [2, 4, 8, 8, 8, 4, 2],
      ')': [8, 4, 2, 2, 2, 4, 8], '*': [0, 4, 21, 14, 21, 4, 0], ' ': [0, 0, 0, 0, 0, 0, 0]
    };
    // Mayúsculas y sin tildes (la Ñ queda): "José" → "JOSE", "Ñato" → "ÑATO".
    function pxNormalize(str) {
      return String(str == null ? '' : str).toUpperCase().replace(/Ñ/g, '\u0001').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\u0001/g, 'Ñ');
    }
    function pxTextWidth(str, k) { k = k || 1; const s = pxNormalize(str); return s.length ? s.length * 6 * k - k : 0; }
    function pxDraw(ctx) {
      return function (x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
    }
    function pxText(ctx, str, x, y, color, k, center, shadow) {
      k = Math.max(1, Math.round(k || 1));
      const s = pxNormalize(str);
      if (center) x = Math.round(x - pxTextWidth(s, k) / 2);
      if (shadow) { const o = Math.max(1, Math.round(k / 2)); pxText(ctx, s, x + o, y + o, shadow, k, false, null); }
      const P = pxDraw(ctx);
      for (let i = 0; i < s.length; i++) {
        const gl = PX_FONT[s[i]] || PX_FONT[' '];
        for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (gl[r] & (16 >> b)) P(x + (i * 6 + b) * k, y + r * k, k, k, color);
      }
    }
    function pxCoin(P, x, y, f) {
      const w = [6, 4, 2, 4][((f % 4) + 4) % 4];
      const ox = x + (6 - w) / 2;
      P(ox, y + 1, w, 4, '#f5b800');
      if (w > 2) { P(ox + 1, y, w - 2, 1, '#f5b800'); P(ox + 1, y + 5, w - 2, 1, '#b07a00'); P(ox + 1, y + 1, 1, 2, '#fff3a0'); }
    }
    function pxRand(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

    /* ---------- Capas ---------- */
    function pxLayerVisible(L, t) {
      if (!Array.isArray(L.visible) && L.desde === undefined) return true;
      const cyc = Number(L.ciclo || 0);
      const tc = cyc > 0 ? t % cyc : t;
      const from = Array.isArray(L.visible) ? Number(L.visible[0] || 0) : Number(L.desde || 0);
      const to = Array.isArray(L.visible) ? Number(L.visible[1] ?? 1e9) : Number(L.hasta ?? 1e9);
      return tc >= from && tc < to;
    }
    function pxInitLayer(L, rnd) {
      const st = {};
      const n = Math.max(0, Math.min(200, Number(L.cantidad || 0)));
      if (L.tipo === 'estrellas') st.items = Array.from({ length: n || 40 }, () => ({ x: rnd() * PX_W, y: rnd() * PX_H, v: 0.3 + rnd() * 1.2 }));
      if (L.tipo === 'confeti') st.items = Array.from({ length: n || 45 }, () => ({ x: rnd() * PX_W, y: rnd() * PX_H, v: 0.4 + rnd() * 0.9, c: Math.floor(rnd() * 99) }));
      if (L.tipo === 'monedas') st.items = Array.from({ length: n || 6 }, () => ({ x: rnd() * PX_W, y: -rnd() * PX_H, v: 0.8 + rnd() * 0.8, p: Math.floor(rnd() * 4) }));
      if (L.tipo === 'burbujas') st.items = Array.from({ length: n || 3 }, (_, i) => ({ off: i * 7 }));
      return st;
    }
    function pxDrawLayer(ctx, L, st, t, frame) {
      if (!L || !pxLayerVisible(L, t)) return;
      const P = pxDraw(ctx);
      const sp = Number(L.velocidad || 1);
      switch (L.tipo) {
        case 'rect': P(Number(L.x || 0), Number(L.y || 0), Number(L.w || 1), Number(L.h || 1), L.color || '#ffffff'); break;
        case 'lineas': { const step = Math.max(2, Number(L.cada || 6)); for (let y = 0; y < PX_H; y += step) P(0, y, PX_W, 1, L.color || '#222244'); break; }
        case 'estrellas': {
          const cols = Array.isArray(L.colores) && L.colores.length ? L.colores : ['#ffffff', '#5a5a9a'];
          st.items.forEach(s => { s.x -= s.v * sp; if (s.x < 0) { s.x = PX_W; s.y = (s.y * 7 + 13) % PX_H; } P(s.x, s.y, 1, 1, s.v > 1 ? cols[0] : cols[1] || cols[0]); });
          break;
        }
        case 'confeti': {
          const cols = Array.isArray(L.colores) && L.colores.length ? L.colores : ['#ffd23f', '#ff5d8f', '#4ee6c0', '#8f7bff', '#ffffff'];
          st.items.forEach(c => { c.y += c.v * sp; if (c.y > PX_H) { c.y = -2; c.x = (c.x * 13 + 29) % PX_W; } P(c.x, c.y, 1, (Math.floor(frame + c.x) % 2) + 1, cols[c.c % cols.length]); });
          break;
        }
        case 'monedas': {
          const zx = Array.isArray(L.zonaX) ? L.zonaX : [0, PX_W - 6];
          st.items.forEach(c => { c.y += c.v * sp; if (c.y > PX_H + 2) { c.y = -8; c.x = zx[0] + ((c.x * 17 + 31) % Math.max(1, zx[1] - zx[0])); } if (c.x >= zx[0] && c.x <= zx[1]) pxCoin(P, c.x, c.y, frame + c.p); });
          break;
        }
        case 'burbujas': {
          const h = Number(L.alto || 22);
          st.items.forEach(b => { const by = (t * 20 * sp + b.off) % h; P(Number(L.x || 0) + (b.off % 3) * 2, Number(L.y || 0) - by, 1, 1, L.color || '#bfe8ff'); });
          break;
        }
        case 'texto': {
          let txt = L.texto || '', color = L.color || '#ffffff';
          if (Array.isArray(L.alternar) && L.alternar.length) {
            const it = L.alternar[Math.floor(t / Number(L.alternarCada || 2.5)) % L.alternar.length] || {};
            if (it.texto !== undefined) txt = it.texto;
            if (it.color) color = it.color;
          }
          if (Array.isArray(L.parpadeo) && L.parpadeo.length) color = L.parpadeo[Math.floor(t / Number(L.cada || 0.5)) % L.parpadeo.length];
          if (L.escribir) {
            const cyc = Number(L.ciclo || 0);
            const tc = (cyc > 0 ? t % cyc : t) - Number(L.desde || 0);
            txt = pxNormalize(txt).slice(0, Math.max(0, Math.floor(tc * Number(L.letras || 9))));
          }
          let y = Number(L.y || 0);
          if (L.subir) { const cyc = Number(L.ciclo || 0); const tc = cyc > 0 ? t % cyc : t; y -= Math.min(1, Math.max(0, (tc - Number(L.desde || 0)) / Number(L.subir.segundos || 1))) * Number(L.subir.px || 12); }
          const k = Math.max(1, Math.min(6, Math.round(Number(L.escala || 1))));
          pxText(ctx, txt, Number(L.x ?? 80), y, color, k, L.centrado !== false, L.sombra || null);
          break;
        }
        case 'dibujo': {
          const frames = Array.isArray(L.cuadros) && L.cuadros.length ? L.cuadros : [L.filas || []];
          const rows = frames[Math.floor(t / Number(L.cadaCuadro || 0.2)) % frames.length] || [];
          const pal = L.paleta || {};
          const k = Math.max(1, Math.min(6, Math.round(Number(L.escala || 1))));
          let x = Number(L.x || 0), y = Number(L.y || 0);
          if (L.rebote) y -= Math.abs(Math.sin(t * Number(L.rebote.velocidad || 3) + Number(L.rebote.fase || 0))) * Number(L.rebote.alto || 8);
          if (L.mover) {
            const w = (rows[0] || '').length * k;
            x += Number(L.mover.vx || 0) * t; y += Number(L.mover.vy || 0) * t;
            if (L.mover.vuelta !== false) { const span = PX_W + w; x = ((x + w) % span + span) % span - w; }
          }
          for (let r = 0; r < rows.length; r++) {
            const line = String(rows[r]);
            for (let c = 0; c < line.length; c++) { const ch = line[c]; if (ch !== ' ' && pal[ch]) P(x + c * k, y + r * k, k, k, pal[ch]); }
          }
          break;
        }
        case 'ticket': {
          const cx = Number(L.x ?? 80), cy = Number(L.y ?? 40), sc = Math.cos(t * Number(L.giro || 1.6));
          const w = Math.max(2, Math.round(Math.abs(sc) * Number(L.ancho || 44))), h = Number(L.alto || 24), x = cx - w / 2, y = cy - h / 2;
          const gold = L.color || '#f5c542', dark = L.borde || '#8a5a00', bg = L.agujero || '#24103d';
          P(x, y, w, h, dark); P(x + 1, y + 1, w - 2, h - 2, sc > 0 ? gold : '#d9a520');
          if (w > 12) { P(x, cy - 2, 2, 4, bg); P(x + w - 2, cy - 2, 2, 4, bg); for (let i = x + 4; i < x + w - 4; i += 3) { P(i, y + 3, 1, 1, '#b07a00'); P(i, y + h - 4, 1, 1, '#b07a00'); } }
          if (w > 34) pxText(ctx, sc > 0 ? (L.texto || 'PASO') : (L.dorso || '1'), cx, cy - 3, '#5a3a00', 1, true);
          const sx = ((t * 40) % 80) - 20;
          for (let i = 0; i < h - 2; i++) { const xx = x + sx + i * 0.4; if (xx > x + 1 && xx < x + w - 2) P(xx, y + 1 + i, 1, 1, '#fffbe0'); }
          break;
        }
        case 'barra': {
          const x = Number(L.x || 30), y = Number(L.y || 44), w = Number(L.w || 100), h = Number(L.h || 10);
          const cyc = Number(L.ciclo || 4), fill = Math.min(1, ((t % cyc) / cyc) * 1.3);
          P(x, y, w, h, L.borde || '#02130f'); P(x + 1, y + 1, w - 2, h - 2, L.fondo || '#0f3d31');
          P(x + 1, y + 1, Math.round((w - 2) * fill), h - 2, L.color || '#4ee6c0');
          const segs = Number(L.segmentos || 10); for (let i = 0; i < segs; i++) P(x + 1 + i * ((w - 2) / segs), y + 1, 1, h - 2, L.corte || '#06261f');
          if (fill >= 1 && L.texto) pxText(ctx, L.texto, x + w / 2, y + h + 4 - ((t % cyc) / cyc - 0.77) * 30, Math.floor(t * 6) % 2 ? '#ffd23f' : '#ffffff', 1, true);
          break;
        }
        default: break;
      }
    }

    /* ---------- Reproductor ---------- */
    function PixelPlayer(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.spec = null; this.state = []; this.t0 = 0; this.last = 0; this.raf = 0; this.still = false; this.frame = 0;
    }
    PixelPlayer.prototype.setSpec = function (spec, opts = {}) {
      this.spec = spec || null;
      const rnd = pxRand(Date.now() & 0xffff);
      this.state = (spec && Array.isArray(spec.capas) ? spec.capas : []).map(L => pxInitLayer(L, rnd));
      this.t0 = performance.now(); this.frame = 0;
      this.still = !!opts.still;
      this.draw(opts.still ? 1.2 : 0);
    };
    PixelPlayer.prototype.draw = function (t) {
      const ctx = this.ctx, spec = this.spec;
      ctx.clearRect(0, 0, PX_W, PX_H);
      ctx.fillStyle = (spec && spec.fondo) || '#0b0b24'; ctx.fillRect(0, 0, PX_W, PX_H);
      if (!spec) return;
      (spec.capas || []).forEach((L, i) => { try { pxDrawLayer(ctx, L, this.state[i] || {}, t, this.frame); } catch (e) {} });
      this.frame++;
    };
    PixelPlayer.prototype.start = function () {
      if (this.raf) return;
      const loop = (now) => {
        this.raf = requestAnimationFrame(loop);
        if (this.still || document.hidden) return;
        const fps = Math.max(4, Math.min(15, Number((this.spec && this.spec.fps) || 12)));
        if (now - this.last < 1000 / fps - 2) return;
        this.last = now;
        this.draw((now - this.t0) / 1000);
      };
      this.raf = requestAnimationFrame(loop);
    };
    PixelPlayer.prototype.stop = function () { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; };

    /* ---------- Las 3 animaciones incluidas (aprobadas por el dueño 8/12) ---------- */
    const PX_CAN = [' kkkkkk ', 'kssssssk', 'krrrrrrk', 'krrrrrrk', 'krwwrrrk', 'krrwwrrk', 'krrrwwrk', 'krrrrrrk', 'krrrrrrk', 'krrrrrrk', 'krrrrrrk', 'kssssssk', ' kkkkkk '];
    const PX_SAN = ['      bb      ', '     bccb     ', '    bccccb    ', '   bccccccb   ', '  bggggggggb  ', ' bppppppppppb ', 'byyyyyyyyyyyyb', 'bccccccccccccb', 'bbbbbbbbbbbbbb'];
    const PASO_INCLUDED_ANIMS = [
      { id: 'incl-combo', nombre: 'Combo del día', segundos: 8, fondo: '#0b0b24', capas: [
        { tipo: 'estrellas', cantidad: 40 },
        { tipo: 'texto', texto: 'OFERTA DEL DIA', x: 80, y: 5, parpadeo: ['#ffd23f', '#ffffff'], cada: 0.5, sombra: '#7a2a00' },
        { tipo: 'dibujo', filas: PX_SAN, paleta: { b: '#8a6a3a', c: '#f3e2b8', g: '#5cc24a', p: '#f29aa0', y: '#f5d142' }, x: 30, y: 40, rebote: { alto: 9, velocidad: 3, fase: 1.4 } },
        { tipo: 'texto', texto: '+', x: 64, y: 42, color: '#ffffff' },
        { tipo: 'dibujo', filas: PX_CAN, paleta: { k: '#3a0a0a', s: '#cfcfcf', r: '#e02020', w: '#ffffff' }, x: 74, y: 36, rebote: { alto: 9, velocidad: 3 } },
        { tipo: 'burbujas', x: 78, y: 34, cantidad: 3 },
        { tipo: 'texto', texto: 'SANDWICH + COCA', x: 80, y: 56, color: '#4ee6c0' },
        { tipo: 'monedas', cantidad: 6, zonaX: [100, 152] },
        { tipo: 'texto', texto: '$4.500', x: 118, y: 66, color: '#ffd23f', escala: 2, sombra: '#7a2a00' }
      ] },
      { id: 'incl-ticket', nombre: 'Ticket dorado del Club', segundos: 8, fondo: '#24103d', capas: [
        { tipo: 'confeti', cantidad: 45 },
        { tipo: 'texto', texto: 'TICKET DORADO', x: 80, y: 5, color: '#ffd23f', sombra: '#7a4a00' },
        { tipo: 'ticket', x: 80, y: 40, texto: 'PASO', dorso: '1' },
        { tipo: 'texto', alternar: [{ texto: 'CADA $10.000', color: '#ffffff' }, { texto: 'SORTEO DEL MES', color: '#ffffff' }], alternarCada: 2.5, x: 80, y: 62 },
        { tipo: 'texto', alternar: [{ texto: '= 1 CHANCE', color: '#4ee6c0' }, { texto: '1, 2 Y 3 PREMIO', color: '#ff5d8f' }], alternarCada: 2.5, x: 80, y: 72 }
      ] },
      { id: 'incl-puntos', nombre: 'Sumá puntos con tu DNI', segundos: 8, fondo: '#06261f', capas: [
        { tipo: 'lineas', color: '#0a3328', cada: 6 },
        { tipo: 'texto', texto: 'CLUB PASO', x: 80, y: 5, color: '#4ee6c0', sombra: '#02130f' },
        { tipo: 'texto', texto: 'SUMA PUNTOS', x: 80, y: 17, color: '#ffffff' },
        { tipo: 'texto', texto: 'CON TU DNI', x: 80, y: 27, color: '#ffffff' },
        { tipo: 'barra', x: 30, y: 44, w: 100, h: 10, ciclo: 4, texto: '+1 PTO' },
        { tipo: 'texto', texto: '1 PTO CADA $100', x: 80, y: 76, color: '#ffd23f', sombra: '#4a3a00' }
      ] }
    ];

    /* =========================================================
       v23 · MOTOR DE ANIMACIONES PIXEL (segunda pantalla) · v25: vueltas sincronizadas, partículas por segundo, precios nítidos y brillo · v26: PASO nítido, sin luces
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
    // v28: con "detalle fino" el lienzo tiene el doble de cuadraditos (320×180) y se dibuja en escala 2:
    // las coordenadas siguen siendo las de 160×90 y se redondean a los cuadraditos finos.
    function pxDraw(ctx) {
      const S = ctx.__pxScale || 1;
      if (S === 1) return function (x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
      return function (x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x * S) / S, Math.round(y * S) / S, w, h); };
    }
    function pxSpecDetail(spec) {
      if (!spec) return 1;
      if (Number(spec.detalle) === 2) return 2;
      return (Array.isArray(spec.capas) ? spec.capas : []).some(L => L && L.tipo === 'dibujo' && Number(L.detalle) === 2) ? 2 : 1;
    }
    // v28: cada cuadro de un dibujo se pinta una sola vez en un lienzo aparte y después solo se copia
    // (mucho más liviano en una PC chica; se ve igual).
    function pxSpriteFor(st, rows, pal, k, det, S, idx) {
      const cache = st.sprites || (st.sprites = {});
      const key = idx + ':' + k + ':' + det + ':' + S;
      if (cache[key]) return cache[key];
      let cols = 0; for (const r of rows) cols = Math.max(cols, String(r).length);
      const cell = (k / det) * S;   // tamaño del cuadradito en píxeles reales
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(cols * cell)); cv.height = Math.max(1, Math.round(rows.length * cell));
      const g = cv.getContext('2d');
      for (let r = 0; r < rows.length; r++) {
        const line = String(rows[r]);
        for (let c = 0; c < line.length; c++) { const ch = line[c]; if (ch !== ' ' && pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(Math.round(c * cell), Math.round(r * cell), Math.round((c + 1) * cell) - Math.round(c * cell), Math.round((r + 1) * cell) - Math.round(r * cell)); } }
      }
      cache[key] = { cv, w: cols * k / det, h: rows.length * k / det };
      return cache[key];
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
    const PX_NUM = { H: 42, g: {"0":[36,42,"000000000.0001f8000.001fff000.007fffe00.01fffff00.03fffff80.07fffffc0.0ffffffe0.1fffffff0.1fffffff8.3fffffff8.3fffffffc.7fff1fffc.7ffe0fffc.7ffc07ffe.fffc07ffe.fffc03ffe.fffc03ffe.fff803fff.fff803fff.fff803fff.fff803fff.fff803fff.fff803fff.fff803fff.fff803fff.fffc03ffe.fffc03ffe.fffc07ffe.7ffc07ffe.7ffe07ffc.7fff0fffc.3fffffffc.3fffffff8.1fffffff8.1fffffff0.0ffffffe0.07fffffc0.03fffff80.01fffff00.00ffffe00.001fff800"],"1":[21,42,"000000.000000.fffff8.fffff8.fffff8.fffff8.fffff8.fffff8.fffff8.fffff8.fffff8.fffff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8.01fff8"],"2":[34,42,"000000000.0003e0000.007fff000.03ffffc00.07fffff00.1ffffff80.3ffffffc0.7ffffffe0.7ffffffe0.ffffffff0.ffffffff0.7fffffff0.1ff83fff8.07e01fff8.01c01fff8.00001fff8.00001fff0.00003fff0.00003fff0.00007ffe0.0000fffe0.0001fffc0.0003fffc0.0007fff80.000ffff00.001fffe00.007fffc00.00ffff800.01ffff000.03fffe000.07fff8000.0fffffff8.1fffffffc.3fffffffc.3fffffffc.3fffffffc.3fffffffc.3fffffffc.3fffffffc.3fffffffc.3fffffffc.3fffffffc"],"3":[34,42,"000000000.000000000.3fffffff0.3fffffff0.3fffffff0.3fffffff0.3fffffff0.3fffffff0.3fffffff0.3fffffff0.3ffffffe0.3ffffffc0.0001fff80.0001fff00.0003ffe00.0007ffc00.000fff800.001fff000.003fffc00.003ffff00.003ffffc0.003ffffe0.003fffff0.003fffff0.003fffff8.003fffff8.003fffff8.00001fffc.00000fffc.00000fffc.0c000fff8.1fc03fff8.1fffffff8.3fffffff8.3fffffff0.7fffffff0.7ffffffe0.fffffffc0.fffffff80.fffffff00.3fffffe00.07ffff000"],"4":[39,42,"0000000000.0000000000.00007ffe00.0000fffc00.0001fff800.0001fff800.0003fff000.0007ffe000.0007ffe000.000fffc000.001fff8000.001fff8000.003fff0000.007ffe0000.007ffe0000.00fffc0000.01fff80000.03fff80000.03fff00000.07ffe7ffc0.0fffe7ffc0.0fffc7ffc0.1fff87ffc0.3fff87ffc0.3fff07ffc0.7ffffffffe.fffffffffe.fffffffffe.fffffffffe.fffffffffe.fffffffffe.fffffffffe.fffffffffe.fffffffffe.fffffffffe.000007ffc0.000007ffc0.000007ffc0.000007ffc0.000007ffc0.000007ffc0.000007ffc0"],"5":[33,42,"000000000.000000000.0ffffffe0.0ffffffe0.0ffffffe0.0ffffffe0.0ffffffe0.0ffffffe0.0ffffffe0.1ffffffe0.1ffffffe0.1ffffffe0.1ffe00000.1ffe00000.1ffe00000.1ffe00000.1ffff0000.1fffff800.1fffffe00.1ffffff80.1ffffffc0.3ffffffe0.3fffffff0.3fffffff0.3fffffff0.3fffffff8.0001ffff8.00001fff8.00000fff8.00000fff8.1c001fff8.1fc03fff8.3fffffff8.3fffffff0.7fffffff0.7ffffffe0.7ffffffe0.fffffffc0.fffffff80.fffffff00.3fffffc00.07ffff000"],"6":[35,42,"000000000.00001fc00.0003fffc0.001fffff8.007fffffc.00ffffffc.03ffffff8.07ffffff8.07ffffff0.0fffffff0.1ffffffe0.3ffffffe0.3fffc01c0.7fff00000.7ffe00000.7ffe00000.fffc3f000.fffdffe00.fffffff80.fffffffe0.ffffffff0.ffffffff0.ffffffff8.ffffffffc.ffffffffc.ffffffffc.fffe07ffe.fffc07ffe.fffc03ffe.fffc03ffe.7ffc03ffe.7ffc03ffe.7ffe07ffe.3fff9fffc.3fffffffc.1fffffff8.0fffffff8.0fffffff0.03fffffe0.01fffffc0.00fffff00.001fffc00"],"7":[34,42,"000000000.000000000.ffffffffc.ffffffffc.ffffffffc.ffffffffc.ffffffffc.ffffffffc.ffffffffc.ffffffffc.ffffffffc.ffffffffc.ffffffff8.ffe01fff8.ffe03fff8.ffe03fff0.ffe07fff0.ffe07ffe0.0000fffe0.0000fffe0.0000fffc0.0001fffc0.0001fff80.0003fff80.0003fff00.0007fff00.0007fff00.0007ffe00.000fffe00.000fffc00.001fffc00.001fffc00.003fff800.003fff800.003fff000.007fff000.007ffe000.00fffe000.00fffe000.01fffc000.01fffc000.01fff8000"],"8":[36,42,"000000000.0003fe000.003fffc00.00fffff00.03fffffc0.07fffffe0.0fffffff0.1fffffff8.1fffffffc.3fffffffc.3fff9fffe.3fff07ffe.3ffe07ffe.3ffe07ffe.3ffe07ffe.3fff07ffc.1fff0fffc.1fffffffc.0fffffff8.0fffffff0.07fffffe0.07fffffe0.0fffffff8.1fffffffc.3fffffffe.3fffffffe.7fff07fff.7ffe03fff.7ffc03fff.fffc01fff.fffc01fff.7ffc03fff.7ffe03fff.7fff8ffff.7fffffffe.3fffffffe.3fffffffc.1fffffff8.0fffffff0.07fffffe0.01fffffc0.003fffe00"],"9":[35,42,"000000000.0007e0000.007ffe000.01ffffc00.07ffffe00.0ffffff80.1ffffffc0.3ffffffe0.7ffffffe0.7fffffff0.ffffffff8.fffc0fff8.fff80fffc.fff807ffc.fff807ffc.fff807ffe.fff80fffe.fffc0fffe.ffff3fffe.ffffffffe.7fffffffe.7fffffffe.3fffffffe.1fffffffe.0fffffffe.07ffffffe.01fff7ffc.003f87ffc.00000fffc.00001fffc.00003fff8.06007fff8.0fffffff0.0fffffff0.1ffffffe0.1ffffffc0.3ffffff80.3ffffff00.7fffffe00.7fffffc00.3fffff000.0ffff8000"],"$":[36,42,"0003fc000.0003fe000.003ffff80.00ffffff0.03ffffffc.07ffffffc.0fffffff8.1fffffff8.3fffffff8.3fffffff0.7fffffff0.7ffffffe0.7ffe007e0.7ffc001c0.fffc00000.fffe00000.ffffc0000.7ffffe000.7fffffc00.7ffffff80.3ffffffe0.1fffffff0.1fffffff8.07ffffffc.03ffffffe.007fffffe.000fffffe.00007ffff.00000ffff.080003fff.1e0003fff.1fc003ffe.3ffe0fffe.3fffffffe.3fffffffe.7fffffffc.7fffffff8.ffffffff0.ffffffff0.7ffffffc0.1ffffff00.03ffffc00"],".":[15,42,"0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0fe0.1ff8.3ffc.7ffc.7ffe.fffe.fffe.fffe.fffe.fffe.7ffc.3ffc.3ff8.0ff0"],",":[15,52,"0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0000.0fe0.1ff8.3ffc.7ffc.7ffe.fffe.fffe.fffe.fffe.fffe.7ffe.3ffc.3ffc.0ffc.0ff8.1ff8.1ff0.1ff0.3fe0.3fe0.3fc0.7fc0.7f80.0000"],"+":[29,42,"00000000.00000000.00000000.00000000.00000000.00000000.00000000.00000000.007ff000.007ff000.007ff000.007ff000.007ff000.007ff000.007ff000.007ff000.007ff000.fffffff8.fffffff8.fffffff8.fffffff8.fffffff8.fffffff8.fffffff8.fffffff8.fffffff8.fffffff8.007ff000.007ff000.007ff000.007ff000.007ff000.007ff000.007ff000.007ff000.007ff000.00000000.00000000.00000000.00000000.00000000.00000000"],"-":[17,42,"00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.ffff8.ffff8.ffff8.ffff8.ffff8.ffff8.ffff8.ffff8.ffff8.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000.00000"],"%":[50,42,"0000000000000.0020000000000.03fe00003fe00.0fff80007fe00.1fffc000ffc00.3fffe001ff800.7ffff001ff800.7ffff003ff000.7f8ff007fe000.ff8ff807fe000.ff07f80ffc000.ff07f81ff8000.ff07f81ff0000.ff07f83ff0000.ff07f87fe0000.ff07f87fc0000.ff8ff8ffc0000.7ffff1ff80000.7ffff1ff00000.3fffe3ff00000.1fffc7fe07e00.0fff87fc1ff80.07ff0ffc7ffc0.00f81ff8ffff0.00001ff1ffff0.00003ff1ffff8.00007fe3ffff8.00007fc3fc7fc.0000ffc7fc3fc.0001ff87f83fc.0003ff07f83fc.0003ff07f83fc.0007fe07f83fc.000ffc07f83fc.000ff807fc3fc.001ff803fc7fc.003ff003ffff8.003fe001ffff8.007fe001ffff0.00ffc000ffff0.00ff80007ffc0.01ff80001ff80"],"x":[37,42,"0000000000.0000000000.0000000000.0000000000.0000000000.0000000000.0000000000.0000000000.0000000000.0000000000.0000000000.fffe01fff0.7fff03fff0.3fff07ffe0.3fff87ffc0.1fffcfff80.0fffdfff80.07ffffff00.07fffffe00.03fffffc00.01fffffc00.01fffff800.00fffff000.007fffe000.003fffe000.003fffc000.001fffc000.001fffe000.003fffe000.007ffff000.00fffff800.01fffffc00.01fffffc00.03fffffe00.07ffffff00.0fffffff80.0fff9fff80.1fff8fffc0.3fff0fffe0.7ffe07ffe0.7ffe07fff0.fffc03fff8"],"X":[44,42,"00000000000.00000000000.ffff000fffe.7fff000fffc.3fff801fff8.3fffc03fff8.1fffc03fff0.0fffe07ffe0.07fff0fffc0.07fff0fffc0.03fff9fff80.01fffffff00.01fffffff00.00ffffffe00.007fffffc00.007fffff800.003fffff800.001fffff000.000ffffe000.000ffffe000.0007fffc000.0003fff8000.0007fffc000.0007fffe000.000ffffe000.001fffff000.001fffff800.003fffffc00.007fffffc00.00ffffffe00.00fffffff00.01fffffff00.03fffbfff80.03fff1fffc0.07fff0fffe0.0fffe0fffe0.1fffc07fff0.1fffc03fff8.3fff803fff8.7fff801fffc.7fff001fffe.fffe000ffff"],"P":[38,42,"0000000000.0000000000.ffffff8000.fffffff000.fffffffc00.ffffffff00.ffffffff80.ffffffffc0.ffffffffe0.fffffffff0.fffffffff0.fffffffff0.fffffffff8.fffc03fff8.fffc01fff8.fffc00fff8.fffc00fffc.fffc00fffc.fffc00fffc.fffc01fff8.fffc01fff8.fffc0ffff8.fffffffff8.fffffffff0.fffffffff0.ffffffffe0.ffffffffc0.ffffffff80.ffffffff00.fffffffc00.fffffff800.ffffffc000.fffc000000.fffc000000.fffc000000.fffc000000.fffc000000.fffc000000.fffc000000.fffc000000.fffc000000.fffc000000"],"A":[48,42,"000000000000.000000000000.00007ffe0000.00007ffe0000.0000ffff0000.0000ffff0000.0001ffff8000.0001ffff8000.0003ffff8000.0003ffffc000.0003ffffc000.0007ffffe000.0007ffffe000.000ffffff000.000ffffff000.001ffffff800.001ffefff800.001ffe7ff800.003ffe7ffc00.003ffc7ffc00.007ffc3ffe00.007ffc3ffe00.00fff81fff00.00fff81fff00.01fff01fff00.01ffffffff80.01ffffffff80.03ffffffffc0.03ffffffffc0.07ffffffffe0.07ffffffffe0.0ffffffffff0.0ffffffffff0.0ffffffffff0.1ffffffffff8.1fff0000fff8.3fff0000fffc.3ffe0000fffc.7ffe00007ffe.7ffe00007ffe.7ffc00007ffe.fffc00003fff"],"S":[36,42,"000000000.0001fe000.003ffff80.00ffffff0.03ffffffc.07ffffffc.0fffffff8.1fffffff8.3fffffff8.3fffffff0.7fffffff0.7ffffffe0.7ffe007e0.7ffc001c0.fffc00000.fffe00000.ffffc0000.7ffffe000.7fffffc00.7ffffff80.3ffffffe0.1fffffff0.1fffffff8.07ffffffc.03ffffffe.007fffffe.000fffffe.00007ffff.00000ffff.080003fff.1e0003fff.1fc003ffe.3ffe0fffe.3fffffffe.3fffffffe.7fffffffc.7fffffff8.ffffffff0.ffffffff0.7ffffffc0.1ffffff00.03ffffc00"],"O":[45,42,"000000000000.00001f800000.0003fffc0000.001fffff8000.007fffffe000.00fffffff000.01fffffffc00.03fffffffe00.07ffffffff00.0fffffffff80.1fffffffff80.1fffffffffc0.3ffff07fffc0.7fff801fffe0.7fff000fffe0.7ffe0007fff0.fffe0003fff0.fffc0003fff0.fffc0003fff0.fffc0001fff8.fff80001fff8.fff80001fff8.fff80001fff8.fff80001fff8.fffc0001fff8.fffc0001fff0.fffc0003fff0.fffe0003fff0.7ffe0007fff0.7fff000fffe0.7fff801fffe0.3ffff07fffc0.3fffffffffc0.1fffffffff80.0fffffffff80.07ffffffff00.03fffffffe00.01fffffffc00.00fffffff000.007fffffe000.001fffff8000.0007fffe0000"]} };
    // v25: números "nítidos" para precios: cifras dibujadas con más detalle (más cuadraditos por número).
    const PX_NUM_CACHE = {};
    function pxNumGlyph(ch, h) {
      const g = PX_NUM.g[ch]; if (!g) return null;
      const key = ch + '|' + h; if (PX_NUM_CACHE[key]) return PX_NUM_CACHE[key];
      const [w, rowsN, hex] = g; const rows = hex.split('.');
      const bit = (x, y) => { const r = rows[y]; if (!r) return 0; const v = parseInt(r[x >> 2] || '0', 16); return (v >> (3 - (x & 3))) & 1; };
      const s = h / PX_NUM.H, tw = Math.max(1, Math.round(w * s)), th = Math.max(1, Math.round(rowsN * s));
      const out = [];
      for (let y = 0; y < th; y++) {
        const row = [];
        for (let x = 0; x < tw; x++) {
          const x0 = Math.floor(x / s), x1 = Math.max(x0 + 1, Math.floor((x + 1) / s)), y0 = Math.floor(y / s), y1 = Math.max(y0 + 1, Math.floor((y + 1) / s));
          let on = 0, n = 0; for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { on += bit(xx, yy); n++; }
          row.push(on / n >= 0.45 ? 1 : 0);
        }
        out.push(row);
      }
      return (PX_NUM_CACHE[key] = { w: tw, rows: out });
    }
    // Qué letras van "nítidas": números y signos de precio siempre; P, A, S, O solo dentro de la palabra PASO.
    function pxNumMask(s) {
      const m = Array.from(s, ch => /[0-9$.,+\-%xX]/.test(ch));
      let i = s.indexOf('PASO');
      while (i >= 0) { for (let k = 0; k < 4; k++) m[i + k] = true; i = s.indexOf('PASO', i + 4); }
      return m;
    }
    function pxNumWidth(str, k) {
      const s = pxNormalize(str), h = 7 * k, gap = Math.max(1, Math.round(k / 2)); let w = 0;
      const mask = pxNumMask(s);
      for (let i = 0; i < s.length; i++) { const g = mask[i] ? pxNumGlyph(s[i], h) : null; w += (g ? g.w : 5 * k) + gap; }
      return Math.max(0, w - gap);
    }
    // Texto con las cifras nítidas y las letras con la letra pixel de siempre.
    function pxTextNum(ctx, str, x, y, color, k, center, shadow) {
      k = Math.max(1, Math.round(k || 1));
      const s = pxNormalize(str), h = 7 * k, gap = Math.max(1, Math.round(k / 2));
      if (center) x = Math.round(x - pxNumWidth(s, k) / 2);
      const P = pxDraw(ctx);
      const mask = pxNumMask(s);
      const paint = (ox, oy, col) => {
        let cx = x + ox;
        for (let ci = 0; ci < s.length; ci++) {
          const ch = s[ci];
          const g = mask[ci] ? pxNumGlyph(ch, h) : null;
          if (g) {
            for (let r = 0; r < g.rows.length; r++) { const row = g.rows[r]; for (let c = 0; c < row.length; c++) if (row[c]) P(cx + c, y + oy + r, 1, 1, col); }
            if (ch === '$') { const bw = Math.max(1, Math.round(k / 2)), bx = cx + Math.floor((g.w - bw) / 2), ext = Math.max(1, Math.round(k * 0.6)); P(bx, y + oy - ext, bw, ext, col); P(bx, y + oy + h, bw, ext, col); }
            cx += g.w + gap;
          }
          else { const gl = PX_FONT[ch] || PX_FONT[' ']; for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (gl[r] & (16 >> b)) P(cx + b * k, y + oy + r * k, k, k, col); cx += 5 * k + gap; }
        }
      };
      if (shadow) { const o = Math.max(1, Math.round(k / 2)); paint(o, o, shadow); }
      paint(0, 0, color);
    }
    function pxIsPrice(txt) { return /\$\s*\d/.test(String(txt || '')); }
    function pxHasPaso(txt) { return pxNormalize(txt).indexOf('PASO') >= 0; }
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
    // Tiempo "de la capa": con ciclo, cuenta desde que empieza cada vuelta (y desde que la capa aparece).
    function pxLocalTime(L, t) {
      const cyc = Number(L.ciclo || 0);
      if (!(cyc > 0)) return t;
      const from = Array.isArray(L.visible) ? Number(L.visible[0] || 0) : Number(L.desde || 0);
      return Math.max(0, (t % cyc) - from);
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
      // v25: las partículas avanzan por segundo (antes por cuadro): igual en una PC lenta que en una rápida.
      const dt = Math.max(0, Math.min(0.5, t - (st.lastT == null ? t : st.lastT))); st.lastT = t;
      const sp = Number(L.velocidad || 1) * dt * 12;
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
          st.items.forEach(b => { const by = (t * 20 * Number(L.velocidad || 1) + b.off) % h; P(Number(L.x || 0) + (b.off % 3) * 2, Number(L.y || 0) - by, 1, 1, L.color || '#bfe8ff'); });
          break;
        }
        case 'texto': {
          let txt = L.texto || '', color = L.color || '#ffffff';
          if (Array.isArray(L.alternar) && L.alternar.length) {
            const it = L.alternar[Math.floor(pxLocalTime(L, t) / Number(L.alternarCada || 2.5)) % L.alternar.length] || {};
            if (it.texto !== undefined) txt = it.texto;
            if (it.color) color = it.color;
          }
          if (Array.isArray(L.parpadeo) && L.parpadeo.length) color = L.parpadeo[Math.floor(pxLocalTime(L, t) / Number(L.cada || 0.5)) % L.parpadeo.length];
          if (L.escribir) {
            const cyc = Number(L.ciclo || 0);
            const tc = (cyc > 0 ? t % cyc : t) - Number(L.desde || 0);
            txt = pxNormalize(txt).slice(0, Math.max(0, Math.floor(tc * Number(L.letras || 9))));
          }
          let y = Number(L.y || 0);
          if (L.subir) { const cyc = Number(L.ciclo || 0); const tc = cyc > 0 ? t % cyc : t; y -= Math.min(1, Math.max(0, (tc - Number(L.desde || 0)) / Number(L.subir.segundos || 1))) * Number(L.subir.px || 12); }
          const k = Math.max(1, Math.min(6, Math.round(Number(L.escala || 1))));
          const nit = k >= 2 && (L.nitido === true || (L.nitido !== false && (pxIsPrice(txt) || pxHasPaso(txt))));
          if (nit) pxTextNum(ctx, txt, Number(L.x ?? 80), y, color, k, L.centrado !== false, L.sombra || null);
          else pxText(ctx, txt, Number(L.x ?? 80), y, color, k, L.centrado !== false, L.sombra || null);
          break;
        }
        case 'dibujo': {
          const frames = Array.isArray(L.cuadros) && L.cuadros.length ? L.cuadros : [L.filas || []];
          // v25: con "ciclo", cada vuelta arranca igual (cuadro 0 cuando la capa aparece).
          const tl = pxLocalTime(L, t);
          const rows = frames[Math.floor(tl / Number(L.cadaCuadro || 0.2)) % frames.length] || [];
          const pal = L.paleta || {};
          const k = Math.max(1, Math.min(6, Math.round(Number(L.escala || 1))));
          const S = ctx.__pxScale || 1;
          const det = Number(L.detalle) === 2 && S >= 2 ? 2 : 1;   // v28: "detalle": 2 = cuadraditos finos (menos pixelado)
          let x = Number(L.x || 0), y = Number(L.y || 0);
          if (L.rebote) y -= Math.abs(Math.sin(tl * Number(L.rebote.velocidad || 3) + Number(L.rebote.fase || 0))) * Number(L.rebote.alto || 8);
          if (L.mover) {
            const w = (rows[0] || '').length * k / det;
            x += Number(L.mover.vx || 0) * tl; y += Number(L.mover.vy || 0) * tl;
            if (L.mover.vuelta !== false) { const span = PX_W + w; x = ((x + w) % span + span) % span - w; }
          }
          const fi = frames.indexOf(rows);
          const sp = pxSpriteFor(st, rows, pal, k, det, S, fi < 0 ? 0 : fi);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(sp.cv, Math.round(x * S) / S, Math.round(y * S) / S, sp.w, sp.h);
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
        case 'brillo': {
          // destello dorado tipo dibujito: estrellita de 4 puntas que crece, titila y se va.
          const cada = Math.max(0.8, Number(L.cada || 3)), dur = Math.min(cada, Number(L.dura || 0.8));
          const ph = ((t + Number(L.fase || 0)) % cada) / dur;
          if (ph >= 1) break;
          const sz = Math.round(Math.sin(Math.PI * ph) * Number(L.tam || 4));
          const bx = Math.round(Number(L.x ?? PX_W - 10)), by = Math.round(Number(L.y ?? 9));
          const col = L.color || '#fff3a0', mid = L.color2 || '#ffd23f';
          for (let i = 1; i <= sz; i++) { const c = i < sz ? mid : col; P(bx + i, by, 1, 1, c); P(bx - i, by, 1, 1, c); P(bx, by + i, 1, 1, c); P(bx, by - i, 1, 1, c); }
          if (sz >= 3) { P(bx + 1, by + 1, 1, 1, mid); P(bx - 1, by - 1, 1, 1, mid); P(bx + 1, by - 1, 1, 1, mid); P(bx - 1, by + 1, 1, 1, mid); }
          if (sz > 0) P(bx, by, 1, 1, '#ffffff');
          break;
        }
        default: break;
      }
    }

    /* ---------- v25: animaciones compactas (cada fila de dibujo distinta se guarda una sola vez) ---------- */
    function pxPackSpec(spec) {
      if (!spec || !Array.isArray(spec.capas)) return spec;
      const dic = [], idx = new Map();
      const id = (r) => { r = String(r); if (!idx.has(r)) { idx.set(r, dic.length); dic.push(r); } return idx.get(r); };
      const capas = spec.capas.map(L => {
        const o = Object.assign({}, L);
        if (Array.isArray(L.filas)) { o.filasN = L.filas.map(id); delete o.filas; }
        if (Array.isArray(L.cuadros)) { o.cuadrosN = L.cuadros.map(fr => (fr || []).map(id)); delete o.cuadros; }
        return o;
      });
      return Object.assign({}, spec, { capas, dic: dic.map(pxRle) });
    }
    // Filas repetitivas ("          bb      ") → "~ a.bb~ 6." (tramos de 4 o más iguales).
    function pxRle(r) {
      let out = '', i = 0;
      while (i < r.length) {
        const c = r[i]; let n = 1; while (i + n < r.length && r[i + n] === c) n++;
        if (n >= 4) out += '~' + c + n.toString(36) + '.';
        else for (let k = 0; k < n; k++) out += c === '~' ? '~~' : c;
        i += n;
      }
      return out;
    }
    function pxUnrle(r) {
      r = String(r || ''); if (r.indexOf('~') < 0) return r;
      let out = '', i = 0;
      while (i < r.length) {
        const c = r[i];
        if (c !== '~') { out += c; i++; continue; }
        if (r[i + 1] === '~') { out += '~'; i += 2; continue; }
        const ch = r[i + 1], dot = r.indexOf('.', i + 2);
        const n = parseInt(r.slice(i + 2, dot), 36) || 0;
        out += ch.repeat(Math.min(n, 400)); i = dot + 1;
      }
      return out;
    }
    function pxUnpackSpec(spec) {
      if (!spec || !Array.isArray(spec.dic) || !Array.isArray(spec.capas)) return spec;
      const dic = spec.dic.map(pxUnrle), row = i => dic[i] || '';
      const capas = spec.capas.map(L => {
        const o = Object.assign({}, L);
        if (Array.isArray(L.filasN)) { o.filas = L.filasN.map(row); delete o.filasN; }
        if (Array.isArray(L.cuadrosN)) { o.cuadros = L.cuadrosN.map(fr => (fr || []).map(row)); delete o.cuadrosN; }
        return o;
      });
      const out = Object.assign({}, spec, { capas }); delete out.dic;
      return out;
    }

    /* ---------- Reproductor ---------- */
    function PixelPlayer(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.spec = null; this.state = []; this.t0 = 0; this.last = 0; this.raf = 0; this.still = false; this.frame = 0;
    }
    PixelPlayer.prototype.setSpec = function (spec, opts = {}) {
      this.spec = spec || null;
      // v28: si la animación trae figuras con detalle fino, el lienzo pasa a 320×180 (se ve del mismo tamaño).
      const S = pxSpecDetail(spec);
      const cv = this.canvas;
      if (cv && cv.width % PX_W === 0 && cv.height % PX_H === 0 && cv.width / PX_W !== S) {
        if (S > 1 && !cv.style.width) {
          try { if (getComputedStyle(cv).width === cv.width + 'px') { cv.style.width = cv.width + 'px'; cv.dataset.pxAutoW = '1'; } } catch (e) {}
        }
        cv.width = PX_W * S; cv.height = PX_H * S;
        if (S === 1 && cv.dataset.pxAutoW) { cv.style.width = ''; delete cv.dataset.pxAutoW; }
      }
      this.ctx = cv ? cv.getContext('2d') : this.ctx;
      if (this.ctx) { this.ctx.setTransform(S, 0, 0, S, 0, 0); this.ctx.__pxScale = S; this.ctx.imageSmoothingEnabled = false; }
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
        let fps = Math.max(4, Math.min(15, Number((this.spec && this.spec.fps) || 12)));
        // v28: modo liviano automático: si la PC no da abasto, menos cuadros por segundo (la caja nunca se frena).
        if (this.lite) fps = Math.min(fps, this.lite);
        if (now - this.last < 1000 / fps - 2) return;
        this.last = now;
        const d0 = performance.now();
        this.draw((now - this.t0) / 1000);
        const d = performance.now() - d0;
        this.ema = this.ema == null ? d : this.ema * 0.9 + d * 0.1;
        if (this.ema > 45) this.lite = 4; else if (this.ema > 22 && !this.lite) this.lite = 8;
        window.__pxLastFrameMs = this.ema;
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

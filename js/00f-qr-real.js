    /* =========================================================
       GENERADOR DE QR REAL (sin internet, sin librerías)
       Arma el código QR que lee la app de Mercado Pago a partir del
       texto que devuelve Mercado Pago (qr_data). Modo bytes, corrección M.
       ========================================================= */
    const PasoQR = (() => {
      const ECC = {
        L: { bits: 1, perBlock: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
             blocks: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25] },
        M: { bits: 0, perBlock: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
             blocks: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49] }
      };

      function rawModules(ver) {
        let r = (16 * ver + 128) * ver + 64;
        if (ver >= 2) {
          const na = Math.floor(ver / 7) + 2;
          r -= (25 * na - 10) * na - 55;
          if (ver >= 7) r -= 36;
        }
        return r;
      }
      function dataCodewords(ver, ecl) {
        return Math.floor(rawModules(ver) / 8) - ECC[ecl].perBlock[ver] * ECC[ecl].blocks[ver];
      }
      function alignPositions(ver) {
        if (ver === 1) return [];
        const size = ver * 4 + 17;
        const na = Math.floor(ver / 7) + 2;
        const step = Math.floor((ver * 8 + na * 3 + 5) / (na * 4 - 4)) * 2;
        const res = [6];
        for (let pos = size - 7; res.length < na; pos -= step) res.splice(1, 0, pos);
        return res;
      }

      // Aritmética de Reed-Solomon sobre GF(256)
      function gfMul(x, y) {
        let z = 0;
        for (let i = 7; i >= 0; i--) {
          z = (z << 1) ^ ((z >>> 7) * 0x11D);
          z ^= ((y >>> i) & 1) * x;
        }
        return z & 0xFF;
      }
      function rsDivisor(degree) {
        const res = [];
        for (let i = 0; i < degree - 1; i++) res.push(0);
        res.push(1);
        let root = 1;
        for (let i = 0; i < degree; i++) {
          for (let j = 0; j < res.length; j++) {
            res[j] = gfMul(res[j], root);
            if (j + 1 < res.length) res[j] ^= res[j + 1];
          }
          root = gfMul(root, 0x02);
        }
        return res;
      }
      function rsRemainder(data, divisor) {
        const res = divisor.map(() => 0);
        for (const b of data) {
          const factor = b ^ res.shift();
          res.push(0);
          divisor.forEach((coef, i) => { res[i] ^= gfMul(coef, factor); });
        }
        return res;
      }

      function utf8Bytes(text) {
        if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(text));
        return Array.from(unescape(encodeURIComponent(text))).map(c => c.charCodeAt(0));
      }

      function encode(text, ecl = 'M') {
        const bytes = utf8Bytes(String(text));
        let ver = 1;
        for (; ver <= 40; ver++) {
          const ccBits = ver < 10 ? 8 : 16;
          if (4 + ccBits + bytes.length * 8 <= dataCodewords(ver, ecl) * 8) break;
        }
        if (ver > 40) throw new Error('Texto demasiado largo para un QR');
        const size = ver * 4 + 17;
        const capBits = dataCodewords(ver, ecl) * 8;

        // Bits de datos
        const bits = [];
        const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
        put(0x4, 4);
        put(bytes.length, ver < 10 ? 8 : 16);
        bytes.forEach(b => put(b, 8));
        put(0, Math.min(4, capBits - bits.length));
        put(0, (8 - bits.length % 8) % 8);
        for (let pad = 0xEC; bits.length < capBits; pad ^= 0xEC ^ 0x11) put(pad, 8);
        const data = [];
        for (let i = 0; i < bits.length; i += 8) {
          let v = 0;
          for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
          data.push(v);
        }

        // Bloques con corrección de errores, intercalados
        const nBlocks = ECC[ecl].blocks[ver];
        const eccLen = ECC[ecl].perBlock[ver];
        const rawCw = Math.floor(rawModules(ver) / 8);
        const nShort = nBlocks - rawCw % nBlocks;
        const shortLen = Math.floor(rawCw / nBlocks);
        const div = rsDivisor(eccLen);
        const blocks = [];
        for (let i = 0, k = 0; i < nBlocks; i++) {
          const dat = data.slice(k, k + shortLen - eccLen + (i < nShort ? 0 : 1));
          k += dat.length;
          const ecc = rsRemainder(dat, div);
          if (i < nShort) dat.push(0);
          blocks.push(dat.concat(ecc));
        }
        const codewords = [];
        for (let i = 0; i < blocks[0].length; i++) {
          blocks.forEach((blk, j) => {
            if (i !== shortLen - eccLen || j >= nShort) codewords.push(blk[i]);
          });
        }

        // Matriz
        const mod = Array.from({ length: size }, () => new Array(size).fill(false));
        const fn = Array.from({ length: size }, () => new Array(size).fill(false));
        const setF = (x, y, dark) => { mod[y][x] = dark; fn[y][x] = true; };

        for (let i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
        const finder = (cx, cy) => {
          for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
            const x = cx + dx, y = cy + dy;
            if (x < 0 || y < 0 || x >= size || y >= size) continue;
            const d = Math.max(Math.abs(dx), Math.abs(dy));
            setF(x, y, d !== 2 && d !== 4);
          }
        };
        finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
        const al = alignPositions(ver);
        const last = al.length - 1;
        al.forEach((ay, i) => al.forEach((ax, j) => {
          if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
            setF(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }));

        const drawFormat = (mask) => {
          const d = (ECC[ecl].bits << 3) | mask;
          let rem = d;
          for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
          const fb = ((d << 10) | rem) ^ 0x5412;
          const bit = (i) => ((fb >>> i) & 1) !== 0;
          for (let i = 0; i <= 5; i++) setF(8, i, bit(i));
          setF(8, 7, bit(6)); setF(8, 8, bit(7)); setF(7, 8, bit(8));
          for (let i = 9; i < 15; i++) setF(14 - i, 8, bit(i));
          for (let i = 0; i < 8; i++) setF(size - 1 - i, 8, bit(i));
          for (let i = 8; i < 15; i++) setF(8, size - 15 + i, bit(i));
          setF(8, size - 8, true);
        };
        drawFormat(0);
        if (ver >= 7) {
          let rem = ver;
          for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
          const vb = (ver << 12) | rem;
          for (let i = 0; i < 18; i++) {
            const dark = ((vb >>> i) & 1) !== 0;
            const a = size - 11 + i % 3, b = Math.floor(i / 3);
            setF(a, b, dark); setF(b, a, dark);
          }
        }

        // Datos en zigzag
        let bi = 0;
        for (let right = size - 1; right >= 1; right -= 2) {
          if (right === 6) right = 5;
          for (let vert = 0; vert < size; vert++) {
            for (let j = 0; j < 2; j++) {
              const x = right - j;
              const upward = ((right + 1) & 2) === 0;
              const y = upward ? size - 1 - vert : vert;
              if (!fn[y][x] && bi < codewords.length * 8) {
                mod[y][x] = ((codewords[bi >>> 3] >>> (7 - (bi & 7))) & 1) !== 0;
                bi++;
              }
            }
          }
        }

        const maskFn = [
          (x, y) => (x + y) % 2 === 0,
          (x, y) => y % 2 === 0,
          (x, y) => x % 3 === 0,
          (x, y) => (x + y) % 3 === 0,
          (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
          (x, y) => x * y % 2 + x * y % 3 === 0,
          (x, y) => (x * y % 2 + x * y % 3) % 2 === 0,
          (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0
        ];
        const applyMask = (m) => {
          for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            if (!fn[y][x] && maskFn[m](x, y)) mod[y][x] = !mod[y][x];
          }
        };
        const penalty = () => {
          let p = 0;
          const line = (get) => {
            for (let a = 0; a < size; a++) {
              let run = 1;
              for (let b = 1; b <= size; b++) {
                if (b < size && get(a, b) === get(a, b - 1)) run++;
                else { if (run >= 5) p += 3 + run - 5; run = 1; }
              }
              for (let b = 0; b + 10 < size; b++) {
                let s = '';
                for (let k = 0; k < 11; k++) s += get(a, b + k) ? '1' : '0';
                if (s === '10111010000' || s === '00001011101') p += 40;
              }
            }
          };
          line((a, b) => mod[a][b]);
          line((a, b) => mod[b][a]);
          let dark = 0;
          for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            if (mod[y][x]) dark++;
            if (x < size - 1 && y < size - 1) {
              const c = mod[y][x];
              if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) p += 3;
            }
          }
          const total = size * size;
          p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
          return p;
        };
        let best = 0, bestP = Infinity;
        for (let m = 0; m < 8; m++) {
          applyMask(m); drawFormat(m);
          const pen = penalty();
          if (pen < bestP) { bestP = pen; best = m; }
          applyMask(m);
        }
        applyMask(best); drawFormat(best);
        return { size, version: ver, modules: mod };
      }

      // Dibuja el QR en un canvas, con margen blanco de 4 cuadritos.
      function toCanvas(text, pixels = 300) {
        const qr = encode(text);
        const n = qr.size + 8;
        const scale = Math.max(2, Math.floor(pixels / n));
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = n * scale;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#000000';
        for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) {
          if (qr.modules[y][x]) ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
        }
        canvas.style.imageRendering = 'pixelated';
        canvas.setAttribute('data-qr-version', String(qr.version));
        return canvas;
      }

      return { encode, toCanvas };
    })();

/**
 * Código QR hecho a mano (nivel M, versiones 1–10, modo byte), sin dependencias.
 * Es la misma codificación que usa Bunker Diario para subir fotos desde el móvil; `tests/mobile.mjs`
 * comprueba que las dos dan exactamente la misma matriz.
 */
const EC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
// [bloques del grupo 1, datos por bloque, bloques del grupo 2, datos por bloque]
const BLOCKS = [[], [1, 16, 0, 0], [1, 28, 0, 0], [1, 44, 0, 0], [2, 32, 0, 0], [2, 43, 0, 0],
  [4, 27, 0, 0], [4, 31, 0, 0], [2, 38, 2, 39], [3, 36, 2, 37], [4, 43, 1, 44]];
const ALIGNMENT = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

function mult(x: number, y: number) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >> 7) * 0x11d);
    z ^= ((y >> i) & 1) * x;
  }
  return z;
}

function divisor(degree: number) {
  const r = new Array<number>(degree).fill(0);
  r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = mult(r[j], root);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    root = mult(root, 0x02);
  }
  return r;
}

function remainder(data: number[], div: number[]) {
  const r = new Array<number>(div.length).fill(0);
  for (const b of data) {
    const factor = b ^ r[0];
    r.shift(); r.push(0);
    for (let i = 0; i < r.length; i++) r[i] ^= mult(div[i], factor);
  }
  return r;
}

/** Matriz [fila][columna]; true = módulo oscuro. Lanza si el texto no cabe en la versión 10. */
export function encodeQR(text: string): boolean[][] {
  const data = Array.from(new TextEncoder().encode(text));
  let v = 1, capacity = 0;
  for (; v <= 10; v++) {
    capacity = BLOCKS[v][0] * BLOCKS[v][1] + BLOCKS[v][2] * BLOCKS[v][3];
    if (4 + (v < 10 ? 8 : 16) + data.length * 8 <= capacity * 8) break;
  }
  if (v > 10) throw new Error('Texto demasiado largo para el QR');

  const bits: boolean[] = [];
  const put = (val: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push(((val >> i) & 1) !== 0); };
  put(4, 4);
  put(data.length, v < 10 ? 8 : 16);
  for (const b of data) put(b, 8);
  put(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(false);
  const cw = new Array<number>(capacity).fill(0);
  bits.forEach((bit, i) => { if (bit) cw[i >> 3] |= 0x80 >> (i & 7); });
  for (let i = bits.length / 8, k = 0; i < capacity; i++, k++) cw[i] = k % 2 === 0 ? 0xec : 0x11;

  const ec = EC_PER_BLOCK[v], div = divisor(ec);
  const blocks: number[][] = [], ecBlocks: number[][] = [];
  let pos = 0;
  for (let g = 0; g < 2; g++)
    for (let b = 0; b < BLOCKS[v][g * 2]; b++) {
      const n = BLOCKS[v][g * 2 + 1];
      const d = cw.slice(pos, pos + n);
      pos += n;
      blocks.push(d);
      ecBlocks.push(remainder(d, div));
    }
  const final: number[] = [];
  const maxD = Math.max(...blocks.map(x => x.length));
  for (let i = 0; i < maxD; i++) for (const d of blocks) if (i < d.length) final.push(d[i]);
  for (let i = 0; i < ec; i++) for (const e of ecBlocks) final.push(e[i]);

  const size = 17 + 4 * v;
  const m = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (x: number, y: number, val: boolean) => { m[y][x] = val; fixed[y][x] = true; };

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, dist !== 2 && dist !== 4);
      }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const al = ALIGNMENT[v];
  for (let i = 0; i < al.length; i++)
    for (let j = 0; j < al.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  format(size, 0, set);
  if (v >= 7) {
    let rem = v;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
    const bv = (v << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = ((bv >> i) & 1) !== 0;
      const a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(a, b, bit); set(b, a, bit);
    }
  }

  let bi = 0;
  const totalBits = final.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++)
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const up = ((right + 1) & 2) === 0;
        const y = up ? size - 1 - vert : vert;
        if (!fixed[y][x] && bi < totalBits) {
          m[y][x] = ((final[bi >> 3] >> (7 - (bi & 7))) & 1) !== 0;
          bi++;
        }
      }
  }

  let best = 0, lowest = Infinity;
  for (let k = 0; k < 8; k++) {
    mask(m, fixed, size, k);
    format(size, k, set);
    const p = penalty(m, size);
    if (p < lowest) { lowest = p; best = k; }
    mask(m, fixed, size, k);
  }
  mask(m, fixed, size, best);
  format(size, best, set);
  return m;
}

function format(size: number, maskId: number, set: (x: number, y: number, v: boolean) => void) {
  const data = maskId; // nivel M = 00
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
  const bits = ((data << 10) | rem) ^ 0x5412;
  const b = (i: number) => ((bits >> i) & 1) !== 0;
  for (let i = 0; i <= 5; i++) set(8, i, b(i));
  set(8, 7, b(6)); set(8, 8, b(7)); set(7, 8, b(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, b(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, b(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, b(i));
  set(8, size - 8, true);
}

function mask(m: boolean[][], fixed: boolean[][], size: number, k: number) {
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (fixed[y][x]) continue;
      let inv: boolean;
      switch (k) {
        case 0: inv = (x + y) % 2 === 0; break;
        case 1: inv = y % 2 === 0; break;
        case 2: inv = x % 3 === 0; break;
        case 3: inv = (x + y) % 3 === 0; break;
        case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
        case 5: inv = ((x * y) % 2) + ((x * y) % 3) === 0; break;
        case 6: inv = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
        default: inv = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; break;
      }
      if (inv) m[y][x] = !m[y][x];
    }
}

function penalty(m: boolean[][], size: number) {
  let p = 0, dark = 0;
  for (let y = 0; y < size; y++) {
    let run = 1;
    for (let x = 1; x < size; x++) {
      if (m[y][x] === m[y][x - 1]) { run++; if (run === 5) p += 3; else if (run > 5) p++; }
      else run = 1;
    }
  }
  for (let x = 0; x < size; x++) {
    let run = 1;
    for (let y = 1; y < size; y++) {
      if (m[y][x] === m[y - 1][x]) { run++; if (run === 5) p += 3; else if (run > 5) p++; }
      else run = 1;
    }
  }
  for (let y = 0; y < size - 1; y++)
    for (let x = 0; x < size - 1; x++) {
      const c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
    }
  for (const row of m) for (const c of row) if (c) dark++;
  const total = size * size;
  const k2 = Math.trunc((Math.abs(dark * 20 - total * 10) + total - 1) / total) - 1;
  return p + k2 * 10;
}

/** SVG path ("M x y h1 v1 h-1 z" por módulo) con 4 módulos de margen; viewBox 0 0 n n. */
export function qrPath(m: boolean[][]) {
  let d = '';
  m.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  return { d, size: m.length + 8 };
}

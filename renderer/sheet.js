'use strict';
/**
 * Transforma uma folha de sprites em desenhos separados: remove o fundo liso e acha cada
 * desenho pela forma, sem depender de uma grade exata (as IAs raramente acertam a grade).
 * Trabalha só com { data, width, height } (RGBA), para poder ser testado com `npm test`.
 */
const petSheet = (() => {
  const SOLID = 40; // alfa a partir do qual um ponto conta como desenho

  const dist = (p, i, c) => Math.max(Math.abs(p[i] - c[0]), Math.abs(p[i + 1] - c[1]), Math.abs(p[i + 2] - c[2]));

  /** Cor do fundo: null se já é transparente; undefined se não há um fundo liso. */
  function findBackground({ data: p, width: w, height: h }) {
    const border = [];
    const stepX = Math.max(1, Math.floor(w / 200));
    const stepY = Math.max(1, Math.floor(h / 200));
    for (let x = 0; x < w; x += stepX) border.push(x * 4, ((h - 1) * w + x) * 4);
    for (let y = 0; y < h; y += stepY) border.push(y * w * 4, (y * w + w - 1) * 4);
    if (border.filter((i) => p[i + 3] < SOLID).length > border.length / 2) return null;
    const median = (ch) => border.map((i) => p[i + ch]).sort((a, b) => a - b)[border.length >> 1];
    const ref = [median(0), median(1), median(2)];
    return border.filter((i) => dist(p, i, ref) <= 40).length >= border.length * 0.85 ? ref : undefined;
  }

  /** Quanto um ponto "puxa" para a cor de recorte (verde, magenta ou azul); null se o fundo não é uma delas. */
  function chromaKey([r, g, b]) {
    const keys = [
      (x, y, z) => y - Math.max(x, z),
      (x, y, z) => Math.min(x, z) - y,
      (x, y, z) => z - Math.max(x, y),
    ];
    return keys.find((k) => k(r, g, b) > 100) || null;
  }

  /** Apaga o fundo (altera a imagem). Devolve false se não achou um fundo liso. */
  function removeBackground(img) {
    const bg = findBackground(img);
    if (bg === null) return true;
    if (bg === undefined) return false;
    const { data: p, width: w, height: h } = img;
    const key = chromaKey(bg);
    const gone = new Uint8Array(w * h);
    if (key) {
      // cor de recorte: some em todo lugar, inclusive entre as pernas
      for (let n = 0; n < gone.length; n++) if (dist(p, n * 4, bg) <= 90 && key(p[n * 4], p[n * 4 + 1], p[n * 4 + 2]) > 40) gone[n] = 1;
    } else {
      // cor comum (ex.: branco): some só a partir das bordas, para não furar o desenho
      const stack = [];
      const visit = (x, y) => {
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const n = y * w + x;
        if (gone[n] || dist(p, n * 4, bg) > 36) return;
        gone[n] = 1;
        stack.push(n);
      };
      for (let x = 0; x < w; x++) visit(x, 0), visit(x, h - 1);
      for (let y = 0; y < h; y++) visit(0, y), visit(w - 1, y);
      while (stack.length) {
        const n = stack.pop();
        const x = n % w;
        const y = (n - x) / w;
        visit(x + 1, y), visit(x - 1, y), visit(x, y + 1), visit(x, y - 1);
      }
    }
    if (key) cleanEdges(img, gone, bg, key);
    for (let n = 0; n < gone.length; n++) if (gone[n]) p[n * 4 + 3] = 0;
    return true;
  }

  /**
   * O contorno do desenho vem misturado com a cor de recorte. Compara cada ponto da borda com a
   * cor do desenho logo ao lado para saber quanto é fundo, e tira essa parte.
   */
  function cleanEdges({ data: p, width: w, height: h }, gone, bg, key) {
    const src = p.slice();
    for (let n = 0; n < gone.length; n++) {
      if (gone[n]) continue;
      const x = n % w;
      const y = (n - x) / w;
      let edge = false;
      let best = n; // vizinho mais diferente do fundo = cor do desenho sem mistura
      for (let ny = Math.max(0, y - 2); ny <= Math.min(h - 1, y + 2); ny++) {
        for (let nx = Math.max(0, x - 2); nx <= Math.min(w - 1, x + 2); nx++) {
          const m = ny * w + nx;
          if (gone[m]) edge = true;
          else if (dist(src, m * 4, bg) > dist(src, best * 4, bg)) best = m;
        }
      }
      if (!edge) continue;
      const i = n * 4;
      let dot = 0;
      let len = 0;
      for (let c = 0; c < 3; c++) {
        const f = src[best * 4 + c] - bg[c];
        dot += (src[i + c] - bg[c]) * f;
        len += f * f;
      }
      let a = Math.min(1, Math.max(0.05, dot / len));
      if (key(src[i], src[i + 1], src[i + 2]) > key(src[best * 4], src[best * 4 + 1], src[best * 4 + 2]) + 8) {
        for (let c = 0; c < 3; c++) p[i + c] = src[best * 4 + c];
      } else a = 1;
      // traço fino (bigode): até o ponto mais limpo ainda tem um pouco do fundo
      const left = Math.max(0, key(p[i], p[i + 1], p[i + 2]) / key(...bg));
      if (left > 0 && left < 0.95) {
        for (let c = 0; c < 3; c++) p[i + c] = (p[i + c] - bg[c] * left) / (1 - left); // o array limita a 0..255
        a *= 1 - left;
      }
      p[i + 3] = src[i + 3] * a;
    }
  }

  /** Manchas de pontos ligados entre si. labels[n] = índice da mancha + 1. */
  function findBlobs({ data: p, width: w, height: h }) {
    const labels = new Int32Array(w * h);
    const blobs = [];
    for (let s = 0; s < labels.length; s++) {
      if (labels[s] || p[s * 4 + 3] < SOLID) continue;
      const b = { id: blobs.length + 1, area: 0, x0: w, y0: h, x1: 0, y1: 0 };
      blobs.push(b);
      labels[s] = b.id;
      const stack = [s];
      while (stack.length) {
        const n = stack.pop();
        const x = n % w;
        const y = (n - x) / w;
        b.area++;
        if (x < b.x0) b.x0 = x;
        if (x > b.x1) b.x1 = x;
        if (y < b.y0) b.y0 = y;
        if (y > b.y1) b.y1 = y;
        for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++) {
          for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
            const m = ny * w + nx;
            if (!labels[m] && p[m * 4 + 3] >= SOLID) {
              labels[m] = b.id;
              stack.push(m);
            }
          }
        }
      }
    }
    return { labels, blobs };
  }

  const cx = (b) => (b.x0 + b.x1) / 2;
  const cy = (b) => (b.y0 + b.y1) / 2;
  const gap = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));

  /** Ordem de leitura: linha por linha, da esquerda para a direita. */
  function readingOrder(list) {
    const heights = list.map((b) => b.y1 - b.y0).sort((a, b) => a - b);
    const tall = heights[heights.length >> 1];
    const rows = [];
    for (const b of [...list].sort((a, c) => cy(a) - cy(c))) {
      const row = rows[rows.length - 1];
      if (row && cy(b) - row.reduce((s, r) => s + cy(r), 0) / row.length < tall * 0.5) row.push(b);
      else rows.push([b]);
    }
    return rows.flatMap((r) => r.sort((a, c) => cx(a) - cx(c)));
  }

  /** Copia para uma imagem nova os pontos cujo dono é `owner`, já sem as sobras em volta. */
  function extract(img, ownerOf, owner) {
    const { data: p, width: w, height: h } = img;
    let [x0, y0, x1, y1] = [w, h, -1, -1];
    for (let n = 0; n < w * h; n++) {
      if (p[n * 4 + 3] < SOLID || ownerOf(n) !== owner) continue;
      const x = n % w;
      const y = (n - x) / w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (x1 < 0) return null;
    const width = x1 - x0 + 1;
    const height = y1 - y0 + 1;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const n = (y + y0) * w + x + x0;
        const o = ownerOf(n);
        // pontos quase transparentes não têm dono: são a borda suave do desenho
        if (o === owner || !o) data.set(p.subarray(n * 4, n * 4 + 4), (y * width + x) * 4);
      }
    }
    return { data, width, height };
  }

  /**
   * Separa os desenhos de uma folha já sem fundo, em ordem de leitura.
   * cols x rows é a grade esperada, usada só quando há desenhos encostados um no outro numa
   * folha completa (um arquivo também pode trazer só uma linha, ou uma pose).
   */
  function split(img, cols, rows) {
    const { width: w, height: h } = img;
    const { labels, blobs } = findBlobs(img);
    if (!blobs.length) return [];
    const bySize = blobs.map((b) => b.area).sort((a, b) => b - a);
    const typical = bySize[Math.min(bySize.length, cols * rows) >> 1];
    const main = blobs.filter((b) => b.area >= Math.max(typical, bySize[0] * 0.1) * 0.25);
    const cellW = w / cols;
    const cellH = h / rows;
    const glued = main.some((b) => b.x1 - b.x0 > cellW * 1.5 || b.y1 - b.y0 > cellH * 1.5);
    const owner = new Int32Array(blobs.length + 1);

    if (glued && main.length >= (cols * rows) / 2 && main.length < cols * rows) {
      const cellAt = (x, y) => Math.min(rows - 1, Math.floor(y / cellH)) * cols + Math.min(cols - 1, Math.floor(x / cellW)) + 1;
      for (const b of blobs) owner[b.id] = b.x1 - b.x0 > cellW * 1.5 || b.y1 - b.y0 > cellH * 1.5 ? -1 : cellAt(cx(b), cy(b));
      const ownerOf = (n) => {
        const o = owner[labels[n]];
        return o === -1 ? cellAt(n % w, Math.floor(n / w)) : o;
      };
      const all = [];
      for (let c = 1; c <= cols * rows; c++) all.push(extract(img, ownerOf, c));
      return all;
    }

    const ordered = readingOrder(main);
    ordered.forEach((b, i) => (owner[b.id] = i + 1));
    const speck = typical * 0.0005;
    for (const b of blobs) {
      if (owner[b.id]) continue;
      // pedaço solto (bigode, rabo, chapéu): fica com o desenho mais próximo; sujeira é ignorada
      const near = ordered.reduce((a, c) => (gap(b, c) < gap(b, a) ? c : a));
      owner[b.id] = b.area > speck && gap(b, near) < cellW * 0.25 ? owner[near.id] : -1;
    }
    const ownerOf = (n) => owner[labels[n]];
    return ordered.map((_, i) => extract(img, ownerOf, i + 1));
  }

  /** A imagem inteira como um desenho só, sem as sobras em volta. */
  const trim = (img) => extract(img, () => 1, 1);

  /** Área ocupada, para igualar o tamanho de desenhos vindos de arquivos diferentes. */
  function area({ data: p }) {
    let n = 0;
    for (let i = 3; i < p.length; i += 4) if (p[i] >= SOLID) n++;
    return n;
  }

  return { removeBackground, split, trim, area };
})();
if (typeof module !== 'undefined') module.exports = petSheet;

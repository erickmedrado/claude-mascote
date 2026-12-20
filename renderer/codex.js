'use strict';
/**
 * Folha de pet do Codex: 8 colunas de quadros de 192x208, uma animação por linha.
 * São 9 linhas, ou 11 quando o pet também olha em 16 direções.
 */
const petCodex = (() => {
  const COLS = 8;
  const CELL_W = 192;
  const CELL_H = 208;
  const ROW = { idle: 0, runRight: 1, runLeft: 2, wave: 3, jump: 4, sad: 5, wait: 6, work: 7, look: 9 };
  const IDLE_SECS = [0.28, 0.11, 0.11, 0.14, 0.14, 0.32]; // uma respirada com piscada
  const IDLE_EVERY = 4.5; // e de quanto em quanto tempo ela acontece

  /** Quantas linhas a folha tem (9 ou 11), ou 0 se não é uma folha do Codex. */
  function detect(width, height) {
    if (width < COLS * 32) return 0;
    return [9, 11].find((rows) => Math.abs(width / height / ((COLS * CELL_W) / (rows * CELL_H)) - 1) < 0.004) || 0;
  }

  /** Recorta os quadros (um canvas cada). Linhas podem ter menos de 8; o resto da linha é vazio. */
  function slice(img) {
    const rows = detect(img.width, img.height);
    if (!rows) throw new Error('Não é uma folha do Codex.');
    const w = img.width / COLS;
    const h = img.height / rows;
    const cells = [];
    let top = h; // ponto mais alto de todos os quadros
    let idle = null;
    for (let r = 0; r < rows; r++) {
      cells.push([]);
      for (let c = 0; c < COLS; c++) {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(w);
        canvas.height = Math.round(h);
        const g = canvas.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, c * w, r * h, w, h, 0, 0, canvas.width, canvas.height);
        const box = bounds(g.getImageData(0, 0, canvas.width, canvas.height));
        if (!box) break;
        idle = idle || box;
        top = Math.min(top, box.y0);
        cells[r].push({ img: canvas, bottom: box.y1 + 1 });
      }
    }
    if (!cells[0].length) throw new Error('A primeira linha da folha, com o pet parado, está vazia.');
    return { cells, idle, top, counts: cells.map((r) => r.length) };
  }

  function bounds({ data: p, width: w, height: h }) {
    let [x0, y0, x1, y1] = [w, h, -1, -1];
    for (let n = 0; n < w * h; n++) {
      if (p[n * 4 + 3] < 40) continue;
      const x = n % w;
      const y = (n - x) / w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    return x1 < 0 ? null : { x0, y0, x1, y1 };
  }

  /** Unidades do desenho por ponto da folha: parado, ocupa o espaço do mascote original. */
  function scale({ idle, top }, layout) {
    const high = layout.feet.y - layout.body.y;
    const floor = idle.y1 + 1;
    return Math.min(layout.body.w / (idle.x1 - idle.x0 + 1), high / (floor - idle.y0), (high * 1.24) / (floor - top));
  }

  /** Direção (0 a 15, de cima em sentido horário) de um vetor na tela. */
  const direction = (x, y) => (Math.round((Math.atan2(x, -y) / (Math.PI * 2)) * 16) + 16) % 16;

  /** Quadro [linha, coluna] de uma animação no instante t (segundos). */
  function frame(counts, state, t, dir = 0) {
    t = Math.max(0, t); // o fim da comemoração chega como -1
    const has = (r) => (counts[r] || 0) > 0;
    const loop = (r, fps) => (has(r) ? [r, Math.floor(t * fps) % counts[r]] : [0, 0]);
    const at = (r, c) => (has(r) ? [r, Math.min(c, counts[r] - 1)] : [0, 0]);
    switch (state) {
      case 'work': return loop(ROW.work, 7);
      case 'wave': return loop(ROW.wave, 6);
      case 'runRight': return loop(ROW.runRight, 10);
      case 'runLeft': return loop(ROW.runLeft, 10);
      case 'jump': return at(ROW.jump, Math.floor(((t % 0.55) / 0.55) * counts[ROW.jump]));
      case 'held': return at(ROW.jump, Math.floor(t * 2) % 2 ? 3 : 1); // pernas soltas
      case 'sleep': return at(ROW.sad, Math.floor(t * 0.6) % 2 ? 4 : 3); // encolhido, de olhos fechados
      case 'fidget': return at(ROW.wait, Math.floor(t * counts[ROW.wait]));
      case 'look': return at(ROW.look + (dir >> 3), dir & 7);
      default: {
        let s = t % IDLE_EVERY;
        const i = IDLE_SECS.findIndex((d) => (s < d ? true : ((s -= d), false)));
        return at(ROW.idle, Math.max(0, i));
      }
    }
  }

  const canLook = (counts) => counts[ROW.look] === COLS && counts[ROW.look + 1] === COLS;

  return { detect, slice, scale, direction, frame, canLook };
})();
if (typeof module !== 'undefined') module.exports = petCodex;

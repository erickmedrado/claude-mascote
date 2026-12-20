'use strict';
/**
 * Folha de sprites completa, no formato dos pets do Codex: 8 colunas de quadros de 192x208, uma animação por linha.
 * São 9 linhas, ou 11 quando o pet também olha em 16 direções.
 */
const petCodex = (() => {
  const COLS = 8;
  const CELL_W = 192;
  const CELL_H = 208;
  const ROW = { idle: 0, runRight: 1, runLeft: 2, wave: 3, jump: 4, sad: 5, wait: 6, work: 7, think: 8, look: 9 };
  const SOLID = 40; // alfa a partir do qual um ponto conta como desenho
  const IDLE_SECS = [0.28, 0.11, 0.11, 0.14, 0.14, 0.32]; // uma respirada com piscada
  const IDLE_EVERY = 4.5; // e de quanto em quanto tempo ela acontece

  /** Quantas linhas a folha tem (9 ou 11), ou 0 se a imagem não tem essas proporções. */
  function detect(width, height) {
    if (width < COLS * 32) return 0;
    return [9, 11].find((rows) => Math.abs(width / height / ((COLS * CELL_W) / (rows * CELL_H)) - 1) < 0.004) || 0;
  }

  /** Se os desenhos respeitam a grade: proporções certas e nada em cima das divisas. */
  function onGrid({ data: p, width: w, height: h }) {
    const rows = detect(w, h);
    if (!rows || w % COLS || h % rows) return false;
    const cw = w / COLS;
    const ch = h / rows;
    let crossing = 0;
    for (let n = 0; n < w * h; n++) {
      if (p[n * 4 + 3] < SOLID) continue;
      const x = (n % w) % cw;
      const y = Math.floor(n / w) % ch;
      if (x === 0 || y === 0 || x === cw - 1 || y === ch - 1) crossing++;
    }
    return crossing < w * 0.01;
  }

  /**
   * Onde pôr cada desenho solto (linhas vindas de petSheet.split) para formar uma folha exata:
   * mesmo tamanho para todos, centralizados e com os pés na mesma altura. No pulo, a altura de
   * cada quadro é mantida.
   */
  function arrange(found) {
    if (found.length !== 9 && found.length !== 11) {
      const n = found.length;
      throw new Error(`Achei ${n} ${n === 1 ? 'linha' : 'linhas'} de desenhos, e a folha completa tem 11 (ou 9, sem o olhar). Use a folha de exemplo como modelo.`);
    }
    const rows = found.map((row) => row.slice(0, COLS));
    const floorOf = (row) => Math.max(...row.map((s) => s.y + s.height));
    const high = (row, r) => (r === ROW.jump ? floorOf(row) - Math.min(...row.map((s) => s.y)) : Math.max(...row.map((s) => s.height)));
    const k = Math.min((CELL_W - 8) / Math.max(...rows.flat().map((s) => s.width)), (CELL_H - 8) / Math.max(...rows.map(high)));
    const items = rows.flatMap((row, r) =>
      row.map((sprite, c) => {
        const w = sprite.width * k;
        const h = sprite.height * k;
        const lift = r === ROW.jump ? (floorOf(row) - sprite.y - sprite.height) * k : 0;
        const x = Math.min(CELL_W - 4 - w, Math.max(4, CELL_W / 2 - sprite.mid * k));
        return { sprite, x: c * CELL_W + x, y: (r + 1) * CELL_H - 4 - lift - h, w, h };
      })
    );
    return { width: COLS * CELL_W, height: rows.length * CELL_H, items };
  }

  /** Recorta os quadros (um canvas cada). Linhas podem ter menos de 8; o resto da linha é vazio. */
  function slice(img) {
    const rows = detect(img.width, img.height);
    if (!rows) throw new Error('Não é uma folha de sprites completa.');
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
    const floor = idle.y1 + 1;
    const jumps = cells[ROW.jump].some((c) => floor - c.bottom > h * 0.06); // o pulo já vem desenhado?
    return { cells, idle, floor, top, jumps, counts: cells.map((r) => r.length) };
  }

  function bounds({ data: p, width: w, height: h }) {
    let [x0, y0, x1, y1] = [w, h, -1, -1];
    for (let n = 0; n < w * h; n++) {
      if (p[n * 4 + 3] < SOLID) continue;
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
  function scale({ idle, floor, top }, layout) {
    const high = layout.feet.y - layout.body.y;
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
      case 'work': {
        // mexe as patas por umas voltas, para e analisa, e recomeça
        const busy = ((counts[ROW.work] || 1) * 4) / 7;
        const s = t % (busy + (counts[ROW.think] || 0) / 5);
        return s < busy ? loop(ROW.work, 7) : at(ROW.think, Math.floor((s - busy) * 5));
      }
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

  /** Gira de uma direção até a outra pelo caminho mais curto, no máximo `step` de cada vez. */
  function turn(from, to, step) {
    const diff = ((to - from + 24) % 16) - 8;
    return (from + Math.max(-step, Math.min(step, diff)) + 16) % 16;
  }

  return { detect, onGrid, arrange, slice, scale, direction, turn, frame, canLook };
})();
if (typeof module !== 'undefined') module.exports = petCodex;

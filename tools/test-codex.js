'use strict';
const assert = require('assert');
const codex = require('../renderer/codex');

// só aceita as proporções da folha do Codex
assert.strictEqual(codex.detect(1536, 1872), 9);
assert.strictEqual(codex.detect(1536, 2288), 11);
assert.strictEqual(codex.detect(768, 1144), 11);
for (const [w, h] of [[1536, 1024], [1024, 1024], [1024, 1536], [1205, 1305]]) assert.strictEqual(codex.detect(w, h), 0);

// 16 direções, de cima em sentido horário
assert.deepStrictEqual([[0, -9], [9, 0], [0, 9], [-9, 0], [9, -9], [-1, -99]].map(([x, y]) => codex.direction(x, y)), [0, 4, 8, 12, 2, 0]);

// todo quadro pedido existe na folha, em qualquer instante
const full = [7, 8, 8, 4, 5, 8, 6, 6, 6, 8, 8];
const poor = [1, 0, 0, 1, 2, 2, 0, 0, 0];
for (const counts of [full, poor]) {
  for (const state of ['idle', 'work', 'wave', 'jump', 'runRight', 'runLeft', 'held', 'sleep', 'fidget', 'look']) {
    for (let t = -1; t < 12; t += 0.037) {
      const [r, c] = codex.frame(counts, state, t, Math.max(0, Math.floor(t)));
      assert.ok(c >= 0 && c < counts[r], `${state} em ${t}: ${r},${c}`);
    }
  }
}
assert.deepStrictEqual(codex.frame(full, 'look', 0, 12), [10, 4]);
assert.deepStrictEqual(codex.frame(full, 'idle', 3), [0, 0]);
// o olhar gira pelo caminho mais curto, sem passar do alvo
assert.deepStrictEqual([codex.turn(15, 1, 1), codex.turn(1, 15, 1), codex.turn(4, 5, 3), codex.turn(6, 6, 1)], [0, 0, 5, 6]);

// trabalhando, usa as duas linhas (mexendo as patas e analisando)
const used = new Set();
for (let t = 0; t < 6; t += 0.05) used.add(codex.frame(full, 'work', t)[0]);
assert.deepStrictEqual([...used], [7, 8]);

// folha fora da grade: mesmo tamanho, centralizada, pés alinhados e altura do pulo mantida
const sprite = (x, y, width, height) => ({ x, y, width, height, mid: width / 2 });
const loose = full.map((n, r) => Array.from({ length: n }, (_, c) => sprite(c * 120 + (c % 3) * 4, r * 140 + (c % 2) * 3 - (r === 4 && c === 2 ? 30 : 0), 60, 100)));
const { width, height, items } = codex.arrange(loose);
assert.deepStrictEqual([width, height, items.length], [1536, 2288, 74]);
items.forEach(({ x, y, w, h }) => {
  assert.ok(Math.abs(((x + w / 2) % 192) - 96) < 0.01);
  assert.ok(y % 208 >= 3.9 && (y + h) % 208 <= 204.01);
});
const feet = (r) => items.filter((i) => Math.floor(i.y / 208) === r).map((i) => Math.round(208 * (r + 1) - i.y - i.h));
assert.deepStrictEqual(feet(0), [4, 4, 4, 4, 4, 4, 4]);
assert.ok(feet(4)[2] > 40);
assert.throws(() => codex.arrange(loose.slice(0, 3)), /Achei 3 linhas/);

// na grade só quando nada cruza as divisas
const blank = { width: 1536, height: 2288, data: new Uint8ClampedArray(1536 * 2288 * 4) };
assert.ok(codex.onGrid(blank));
for (let x = 0; x < 1536; x++) blank.data[(208 * 1536 + x) * 4 + 3] = 255;
assert.ok(!codex.onGrid(blank));
assert.ok(!codex.onGrid({ width: 1024, height: 1536, data: [] }));

assert.deepStrictEqual([codex.canLook(full), codex.canLook(poor)], [true, false]);

console.log('codex.js: todos os testes passaram');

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
assert.deepStrictEqual([codex.canLook(full), codex.canLook(poor)], [true, false]);

console.log('codex.js: todos os testes passaram');

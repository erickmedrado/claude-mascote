'use strict';
const assert = require('assert');
const sheet = require('../renderer/sheet');

function paper(width, height, [r, g, b, a = 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([r, g, b, a], i);
  return { data, width, height };
}
function rect(img, x0, y0, w, h, [r, g, b]) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) img.data.set([r, g, b, 255], (y * img.width + x) * 4);
}
const at = (img, x, y) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];
const GREEN = [4, 250, 8];
const color = (i) => [200, i * 15, 60];

// 12 desenhos fora da grade exata, com furo entre as pernas, pedaço solto e sujeira
let img = paper(600, 450, GREEN);
for (let i = 0; i < 12; i++) {
  const x = (i % 4) * 150 + 30 + ((i * 7) % 25);
  const y = Math.floor(i / 4) * 150 + 25 + ((i * 11) % 20);
  rect(img, x, y, 80, 90 + (i % 3) * 5, color(i));
  rect(img, x + 30, y + 60, 20, 20, GREEN);
  rect(img, x + 35, y - 10, 10, 5, color(i));
}
rect(img, 3, 3, 1, 1, [0, 0, 0]);
assert.strictEqual(sheet.removeBackground(img), true);
let rows = sheet.split(img, 4, 3);
assert.deepStrictEqual(rows.map((r) => r.length), [4, 4, 4]);
let poses = rows.flat();
assert.deepStrictEqual([poses[0].x, poses[0].y, poses[0].mid], [30, 15, 39.5]);
poses.forEach((p, i) => {
  assert.deepStrictEqual([p.width, p.height], [80, 100 + (i % 3) * 5], 'pose ' + i); // inclui o pedaço solto
  assert.deepStrictEqual(at(p, 5, 50), [...color(i), 255], 'pose ' + i);
  assert.strictEqual(at(p, 40, 80)[3], 0, 'o furo fica transparente');
});

// borda misturada com o verde: fica semitransparente e sem verde
img = paper(60, 60, [0, 255, 0]);
rect(img, 20, 20, 20, 20, [100, 128, 0]); // metade laranja (200,0,0), metade verde
rect(img, 21, 21, 18, 18, [200, 0, 0]);
sheet.removeBackground(img);
const edge = at(img, 20, 30);
assert.ok(edge[3] > 100 && edge[3] < 230 && edge[1] < 90, 'sobrou verde: ' + edge);

// desenhos encostados: corta pela grade
img = paper(400, 300, [0, 0, 0, 0]);
for (let i = 0; i < 12; i++) rect(img, (i % 4) * 100 + 10, Math.floor(i / 4) * 100 + 10, 80, 80, color(i));
rect(img, 80, 50, 40, 5, [0, 0, 0]);
rows = sheet.split(img, 4, 3);
assert.deepStrictEqual(rows.map((r) => r.length), [4, 4, 4]);
poses = rows.flat();
assert.deepStrictEqual([poses[0].width, poses[1].width, poses[5].width], [90, 90, 80]);

// uma folha só com uma linha de 4 poses
img = paper(400, 100, [0, 0, 0, 0]);
for (let i = 0; i < 4; i++) rect(img, i * 100 + 10, 5, 80, 90, color(i));
assert.deepStrictEqual(sheet.split(img, 4, 3).map((r) => r.map((p) => p.width)), [[80, 80, 80, 80]]);

// fundo branco: não fura o branco de dentro
img = paper(50, 50, [255, 255, 255]);
rect(img, 10, 10, 30, 30, [40, 40, 40]);
rect(img, 20, 20, 5, 5, [255, 255, 255]);
sheet.removeBackground(img);
assert.strictEqual(at(img, 22, 22)[3], 255);
assert.strictEqual(at(img, 2, 2)[3], 0);

// fundo que não é liso e folha vazia
img = paper(40, 40, [0, 0, 0]);
for (let i = 0; i < 40; i++) rect(img, i, 0, 1, 40, [i * 6, 255 - i * 6, 0]);
assert.strictEqual(sheet.removeBackground(img), false);
assert.deepStrictEqual(sheet.split(paper(40, 40, [0, 0, 0, 0]), 4, 3), []);

console.log('sheet.js: todos os testes passaram');

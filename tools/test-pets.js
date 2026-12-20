'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// por padrão, tudo fica fora da pasta do projeto (que vai para o GitHub)
delete process.env.CLAUDE_PET_HOME;
const pets = require('../pets');
const { resolve, buildPrompt } = require('../renderer/poses');
const root = path.resolve(__dirname, '..');
assert.strictEqual(pets.home(), path.join(os.homedir(), '.claude-pet'));
assert.ok(path.relative(root, pets.petsDir()).startsWith('..') || path.isAbsolute(path.relative(root, pets.petsDir())));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-pet-'));
process.env.CLAUDE_PET_HOME = tmp;
assert.deepStrictEqual(pets.listPets(), []);

// cor
const blue = pets.savePet({ name: '  Pingo \n Azul ', kind: 'color', color: '#3B82F6' });
assert.deepStrictEqual([blue.name, blue.kind, blue.color], ['Pingo Azul', 'color', '#3b82f6']);

// imagem
const png = fs.readFileSync(path.join(root, 'assets', 'leg1.png'));
const image = 'data:image/png;base64,' + png.toString('base64');
const photo = pets.savePet({ name: 'Foto', kind: 'sprites', poses: { idle: image, run1: image, outra: image } });
assert.deepStrictEqual(photo.poses, { idle: image, run1: image });
assert.deepStrictEqual(pets.listPets().map((p) => p.name), ['Foto', 'Pingo Azul']);

// alterar mantém o id
assert.strictEqual(pets.savePet({ ...blue, name: 'Bolha' }).id, blue.id);
assert.strictEqual(pets.listPets().length, 2);

// pose retirada some do disco
assert.deepStrictEqual(Object.keys(pets.savePet({ ...photo, poses: { idle: image } }).poses), ['idle']);
assert.ok(!fs.existsSync(path.join(pets.petDir(photo.id), 'run1.png')));

// folha do Codex: guardada inteira, no lugar das poses
assert.deepStrictEqual(pets.savePet({ ...photo, kind: 'sheet', sheet: image }), { id: photo.id, name: 'Foto', kind: 'sheet', sheet: image });
assert.deepStrictEqual(fs.readdirSync(pets.petDir(photo.id)).sort(), ['folha.png', 'mascote.json']);
assert.throws(() => pets.savePet({ name: 'x', kind: 'sheet' }), /folha/);

// mascote da versão antiga, com uma imagem só: vira a pose "Parado"
const old = path.join(pets.petsDir(), 'pet-antigo');
fs.mkdirSync(old);
fs.writeFileSync(path.join(old, 'mascote.json'), '{"name":"Antigo","kind":"image"}');
fs.writeFileSync(path.join(old, 'imagem.png'), png);
assert.deepStrictEqual(pets.getPet('pet-antigo'), { id: 'pet-antigo', name: 'Antigo', kind: 'sprites', poses: { idle: image } });
assert.strictEqual(pets.savePet(pets.getPet('pet-antigo')).poses.idle, image);
fs.rmSync(old, { recursive: true });

// pose que falta usa a mais parecida
assert.strictEqual(resolve({ idle: 1, blink: 1 }, 'sleep'), 'blink');
assert.strictEqual(resolve({ idle: 1, run1: 1 }, 'run3'), 'run1');
assert.strictEqual(resolve({ idle: 1 }, 'work2'), 'idle');
assert.match(buildPrompt('um gato laranja'), /PERSONAGEM: um gato laranja\.[\s\S]*\n12\. pendurado/);

// entradas inválidas
assert.throws(() => pets.savePet({ name: ' ', kind: 'color', color: '#ffffff' }), /nome/);
assert.throws(() => pets.savePet({ name: 'x', kind: 'color', color: 'red' }), /cor/);
assert.throws(() => pets.savePet({ name: 'x', kind: 'sprites', poses: {} }), /Parado/);
assert.throws(() => pets.savePet({ name: 'x', kind: 'sprites', poses: { idle: 'data:image/png;base64,AAAA' } }), /Parado/);
assert.throws(() => pets.savePet({ id: '../fora', name: 'x', kind: 'color', color: '#ffffff' }), /inválido/);
assert.strictEqual(pets.getPet('../fora'), null);

// pasta corrompida é ignorada
fs.writeFileSync(path.join(pets.petDir(blue.id), 'mascote.json'), '{');
assert.deepStrictEqual(pets.listPets().map((p) => p.name), ['Foto']);

fs.rmSync(tmp, { recursive: true });
console.log('pets.js: todos os testes passaram');

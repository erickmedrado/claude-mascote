'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// por padrão, tudo fica fora da pasta do projeto (que vai para o GitHub)
delete process.env.CLAUDE_PET_HOME;
const pets = require('../pets');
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
const photo = pets.savePet({ name: 'Foto', kind: 'image', image });
assert.strictEqual(photo.image, image);
assert.deepStrictEqual(pets.listPets().map((p) => p.name), ['Foto', 'Pingo Azul']);

// alterar mantém o id
assert.strictEqual(pets.savePet({ ...blue, name: 'Bolha' }).id, blue.id);
assert.strictEqual(pets.listPets().length, 2);

// entradas inválidas
assert.throws(() => pets.savePet({ name: ' ', kind: 'color', color: '#ffffff' }), /nome/);
assert.throws(() => pets.savePet({ name: 'x', kind: 'color', color: 'red' }), /cor/);
assert.throws(() => pets.savePet({ name: 'x', kind: 'image', image: null }), /imagem/);
assert.throws(() => pets.savePet({ name: 'x', kind: 'image', image: 'data:image/png;base64,AAAA' }), /imagem/);
assert.throws(() => pets.savePet({ id: '../fora', name: 'x', kind: 'color', color: '#ffffff' }), /inválido/);
assert.strictEqual(pets.getPet('../fora'), null);

// pasta corrompida é ignorada
fs.writeFileSync(path.join(pets.petDir(blue.id), 'mascote.json'), '{');
assert.deepStrictEqual(pets.listPets().map((p) => p.name), ['Foto']);

fs.rmSync(tmp, { recursive: true });
console.log('pets.js: todos os testes passaram');

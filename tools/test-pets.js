'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// por padrão, tudo fica fora da pasta do projeto (que vai para o GitHub)
delete process.env.CLAUDE_PET_HOME;
const pets = require('../pets');
const petPrompt = require('../renderer/prompt');
const root = path.resolve(__dirname, '..');
assert.strictEqual(pets.home(), path.join(os.homedir(), '.claude-pet'));
assert.ok(path.relative(root, pets.petsDir()).startsWith('..') || path.isAbsolute(path.relative(root, pets.petsDir())));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-pet-'));
process.env.CLAUDE_PET_HOME = tmp;
assert.deepStrictEqual(pets.listPets(), []);

// cor
const blue = pets.savePet({ name: '  Pingo \n Azul ', kind: 'color', color: '#3B82F6' });
assert.deepStrictEqual([blue.name, blue.kind, blue.color], ['Pingo Azul', 'color', '#3b82f6']);

// folha de sprites
const png = fs.readFileSync(path.join(root, 'assets', 'leg1.png'));
const image = 'data:image/png;base64,' + png.toString('base64');
const photo = pets.savePet({ name: 'Foto', kind: 'sheet', sheet: image });
assert.deepStrictEqual(photo, { id: photo.id, name: 'Foto', kind: 'sheet', sheet: image });
assert.deepStrictEqual(pets.listPets().map((p) => p.name), ['Foto', 'Pingo Azul']);

// alterar mantém o id
assert.strictEqual(pets.savePet({ ...blue, name: 'Bolha' }).id, blue.id);
assert.strictEqual(pets.listPets().length, 2);

// formatos antigos continuam na lista, sem folha, e são trocados ao salvar a folha completa
for (const [kind, file] of [['image', 'imagem.png'], ['sprites', 'idle.png']]) {
  const old = path.join(pets.petsDir(), 'pet-antigo');
  fs.mkdirSync(old);
  fs.writeFileSync(path.join(old, 'mascote.json'), JSON.stringify({ name: 'Antigo', kind }));
  fs.writeFileSync(path.join(old, file), png);
  assert.deepStrictEqual(pets.getPet('pet-antigo'), { id: 'pet-antigo', name: 'Antigo', kind: 'sheet', sheet: null });
  assert.throws(() => pets.savePet(pets.getPet('pet-antigo')), /folha/);
  assert.ok(fs.existsSync(path.join(old, file)), 'nada some antes de a folha nova chegar');
  pets.savePet({ ...pets.getPet('pet-antigo'), sheet: image });
  assert.deepStrictEqual(fs.readdirSync(old).sort(), ['folha.png', 'mascote.json']);
  fs.rmSync(old, { recursive: true });
}

// o prompt leva a descrição
assert.match(petPrompt(' um gato\n laranja '), /PERSONAGEM: um gato laranja\./);

// entradas inválidas
assert.throws(() => pets.savePet({ name: ' ', kind: 'color', color: '#ffffff' }), /nome/);
assert.throws(() => pets.savePet({ name: 'x', kind: 'color', color: 'red' }), /cor/);
assert.throws(() => pets.savePet({ name: 'x', kind: 'sheet' }), /folha/);
assert.throws(() => pets.savePet({ name: 'x', kind: 'sheet', sheet: 'data:image/png;base64,AAAA' }), /folha/);
assert.throws(() => pets.savePet({ name: 'x', kind: 'sprites', poses: { idle: image } }), /inválido/);
assert.throws(() => pets.savePet({ id: '../fora', name: 'x', kind: 'color', color: '#ffffff' }), /inválido/);
assert.strictEqual(pets.getPet('../fora'), null);

// pasta corrompida é ignorada
fs.writeFileSync(path.join(pets.petDir(blue.id), 'mascote.json'), '{');
assert.deepStrictEqual(pets.listPets().map((p) => p.name), ['Foto']);

fs.rmSync(tmp, { recursive: true });
console.log('pets.js: todos os testes passaram');

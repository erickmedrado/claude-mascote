'use strict';
/**
 * Mascotes personalizados e configurações, guardados só neste computador.
 * Ficam em ~/.claude-pet, fora da pasta do projeto, para nunca irem parar no Git.
 * Módulo puro (sem Electron) para poder ser testado com `npm test`.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_PNG = 8 * 1024 * 1024;
const PNG_URL = 'data:image/png;base64,';
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const home = () => process.env.CLAUDE_PET_HOME || path.join(os.homedir(), '.claude-pet');
const petsDir = () => path.join(home(), 'mascotes');
const settingsFile = () => path.join(home(), 'settings.json');

function petDir(id) {
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id)) throw new Error('Mascote inválido.');
  return path.join(petsDir(), id);
}

/** Lê um mascote; null se não existir ou estiver corrompido. */
function getPet(id) {
  try {
    const dir = petDir(id);
    const { name, kind, color } = JSON.parse(fs.readFileSync(path.join(dir, 'mascote.json'), 'utf8'));
    if (kind === 'color') return { id, name, kind, color };
    if (kind === 'image') return { id, name, kind, image: PNG_URL + fs.readFileSync(path.join(dir, 'imagem.png')).toString('base64') };
  } catch (_) {
    /* pasta apagada ou editada à mão */
  }
  return null;
}

function listPets() {
  let ids = [];
  try {
    ids = fs.readdirSync(petsDir());
  } catch (_) {
    /* nenhum mascote criado ainda */
  }
  return ids
    .map(getPet)
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/** Cria (sem id) ou altera (com id) um mascote e devolve como ficou. */
function savePet({ id, name, kind, color, image } = {}) {
  name = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 30) : '';
  if (!name) throw new Error('Dê um nome ao mascote.');
  const meta = { name, kind };
  let png = null;
  if (kind === 'color') {
    if (!/^#[0-9a-f]{6}$/i.test(color || '')) throw new Error('Escolha uma cor.');
    meta.color = color.toLowerCase();
  } else if (kind === 'image') {
    if (typeof image !== 'string' || !image.startsWith(PNG_URL)) throw new Error('Escolha uma imagem.');
    png = Buffer.from(image.slice(PNG_URL.length), 'base64');
    if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('Não consegui ler essa imagem.');
    if (png.length > MAX_PNG) throw new Error('A imagem é grande demais.');
  } else throw new Error('Tipo de mascote inválido.');

  id = id || `pet-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const dir = petDir(id);
  fs.mkdirSync(dir, { recursive: true });
  if (png) fs.writeFileSync(path.join(dir, 'imagem.png'), png);
  fs.writeFileSync(path.join(dir, 'mascote.json'), JSON.stringify(meta, null, 2));
  return getPet(id);
}

module.exports = { home, petsDir, petDir, settingsFile, getPet, listPets, savePet };

'use strict';
/**
 * Mascotes personalizados e configurações, guardados só neste computador.
 * Ficam em ~/.claude-pet, fora da pasta do projeto, para nunca irem parar no Git.
 * Módulo puro (sem Electron) para poder ser testado com `npm test`.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_SHEET = 24 * 1024 * 1024;
const SHEET_FILE = 'folha.png'; // folha de sprites completa
// versões antigas guardavam uma imagem só, ou uma imagem por pose
const OLD_FILES = ['imagem', 'idle', 'blink', 'look', 'sleep', 'work1', 'work2', 'attention', 'happy', 'run1', 'run2', 'run3', 'held'].map((n) => n + '.png');
const PNG_URL = 'data:image/png;base64,';
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const home = () => process.env.CLAUDE_PET_HOME || path.join(os.homedir(), '.claude-pet');
const petsDir = () => path.join(home(), 'mascotes');
const settingsFile = () => path.join(home(), 'settings.json');

function petDir(id) {
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id)) throw new Error('Mascote inválido.');
  return path.join(petsDir(), id);
}

const toUrl = (file) => PNG_URL + fs.readFileSync(file).toString('base64');
function fromUrl(url) {
  const png = typeof url === 'string' && url.startsWith(PNG_URL) ? Buffer.from(url.slice(PNG_URL.length), 'base64') : null;
  if (!png || !png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('Envie a folha de sprites completa.');
  if (png.length > MAX_SHEET) throw new Error('A folha de sprites é grande demais.');
  return png;
}

/** Lê um mascote; null se não existir ou estiver corrompido. */
function getPet(id) {
  try {
    const dir = petDir(id);
    const { name, kind, color } = JSON.parse(fs.readFileSync(path.join(dir, 'mascote.json'), 'utf8'));
    if (kind === 'color') return { id, name, kind, color };
    if (kind === 'sheet') return { id, name, kind, sheet: toUrl(path.join(dir, SHEET_FILE)) };
    // formato antigo: continua na lista, mostrando o original, até a pessoa enviar a folha completa
    if (kind === 'sprites' || kind === 'image') return { id, name, kind: 'sheet', sheet: null };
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
function savePet({ id, name, kind, color, sheet } = {}) {
  name = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 30) : '';
  if (!name) throw new Error('Dê um nome ao mascote.');
  const meta = { name, kind };
  const files = {};
  if (kind === 'color') {
    if (!/^#[0-9a-f]{6}$/i.test(color || '')) throw new Error('Escolha uma cor.');
    meta.color = color.toLowerCase();
  } else if (kind === 'sheet') {
    files[SHEET_FILE] = fromUrl(sheet);
  } else throw new Error('Tipo de mascote inválido.');

  id = id || `pet-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const dir = petDir(id);
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, png] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), png);
  fs.writeFileSync(path.join(dir, 'mascote.json'), JSON.stringify(meta, null, 2));
  // arquivos que deixaram de ser usados
  for (const file of [...OLD_FILES, SHEET_FILE]) if (!files[file]) fs.rmSync(path.join(dir, file), { force: true });
  return getPet(id);
}

module.exports = { home, petsDir, petDir, settingsFile, getPet, listPets, savePet };

'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const MARKER = 'claude-hook.js';
// evento -> matcher (null = sem matcher)
const EVENTS = {
  SessionStart: null,
  UserPromptSubmit: null,
  PreToolUse: '*',
  PostToolUse: '*',
  Notification: null,
  Stop: null,
  SessionEnd: null,
};

function settingsPath() {
  const argIdx = process.argv.indexOf('--file');
  if (argIdx > -1 && process.argv[argIdx + 1]) return path.resolve(process.argv[argIdx + 1]);
  const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return path.join(dir, 'settings.json');
}

function hookCommand() {
  // barras normais funcionam tanto no cmd quanto no Git Bash (que o Claude Code usa no Windows)
  const script = path.resolve(__dirname, '..', 'hooks', MARKER).replace(/\\/g, '/');
  return `node "${script}"`;
}

function readSettings(file) {
  if (!fs.existsSync(file)) return {};
  const text = fs.readFileSync(file, 'utf8');
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`Não consegui ler ${file} (JSON inválido). Corrija o arquivo e rode de novo. ${e.message}`);
  }
}

function backup(file) {
  if (!fs.existsSync(file)) return null;
  const bak = `${file}.bak-mascote-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  fs.copyFileSync(file, bak);
  return bak;
}

function stripOurs(settings) {
  let removed = 0;
  const hooks = settings.hooks;
  if (!hooks || typeof hooks !== 'object') return removed;
  for (const ev of Object.keys(hooks)) {
    if (!Array.isArray(hooks[ev])) continue;
    hooks[ev] = hooks[ev]
      .map((group) => {
        if (!group || !Array.isArray(group.hooks)) return group;
        const keep = group.hooks.filter((h) => !(h && typeof h.command === 'string' && h.command.includes(MARKER)));
        removed += group.hooks.length - keep.length;
        return { ...group, hooks: keep };
      })
      .filter((group) => !group || !Array.isArray(group.hooks) || group.hooks.length > 0);
    if (hooks[ev].length === 0) delete hooks[ev];
  }
  if (Object.keys(hooks).length === 0) delete settings.hooks;
  return removed;
}

function write(file, settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings, null, 2) + '\n');
}

module.exports = { EVENTS, MARKER, settingsPath, hookCommand, readSettings, backup, stripOurs, write };

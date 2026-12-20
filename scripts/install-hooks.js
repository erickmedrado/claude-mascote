#!/usr/bin/env node
'use strict';
const c = require('./hooks-common');

const file = c.settingsPath();
const settings = c.readSettings(file);
const bak = c.backup(file);
c.stripOurs(settings); // idempotente: remove versões antigas dos nossos hooks antes de adicionar

settings.hooks = settings.hooks || {};
const command = c.hookCommand();
for (const [event, matcher] of Object.entries(c.EVENTS)) {
  const group = { hooks: [{ type: 'command', command }] };
  if (matcher) group.matcher = matcher;
  settings.hooks[event] = [...(settings.hooks[event] || []), group];
}
c.write(file, settings);

console.log('Hooks do Claude Mascote instalados em:', file);
if (bak) console.log('Backup do arquivo anterior:', bak);
console.log('Eventos:', Object.keys(c.EVENTS).join(', '));
console.log('Reinicie as sessões abertas do Claude Code para os hooks valerem nelas.');

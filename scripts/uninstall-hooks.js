#!/usr/bin/env node
'use strict';
const c = require('./hooks-common');

const file = c.settingsPath();
const settings = c.readSettings(file);
const bak = c.backup(file);
const n = c.stripOurs(settings);
c.write(file, settings);
console.log(n ? `Removidos ${n} hook(s) do Claude Pet de ${file}` : 'Nenhum hook do Claude Pet encontrado.');
if (bak) console.log('Backup:', bak);

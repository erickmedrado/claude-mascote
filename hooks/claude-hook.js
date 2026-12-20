#!/usr/bin/env node
'use strict';
/**
 * Hook do Claude Code -> Claude Mascote.
 * Lê o JSON do evento no stdin e repassa ao mascote em http://127.0.0.1:PORTA/event.
 * Nunca imprime nada e sempre sai com código 0, para jamais atrapalhar o Claude Code
 * (se o mascote não estiver aberto, simplesmente não acontece nada).
 */
const http = require('http');

const PORT = Number(process.env.MASCOTE_PORT) || 47615;
let sent = false;
let raw = '';

function done() {
  process.exit(0);
}

function send() {
  if (sent) return;
  sent = true;
  let ev = {};
  try {
    ev = JSON.parse(raw || '{}');
  } catch (_) {
    /* stdin vazio ou inválido */
  }
  const body = JSON.stringify({
    event: ev.hook_event_name || process.argv[2] || '',
    session_id: ev.session_id,
    cwd: ev.cwd,
    notification_type: ev.notification_type,
    message: typeof ev.message === 'string' ? ev.message.slice(0, 300) : undefined,
    tool_name: ev.tool_name,
  });
  const req = http.request(
    {
      host: '127.0.0.1',
      port: PORT,
      path: '/event',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: 700,
    },
    (res) => {
      res.resume();
      res.on('end', done);
    }
  );
  req.on('timeout', () => req.destroy());
  req.on('error', done);
  req.on('close', done);
  req.end(body);
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => {
  if (raw.length < 200000) raw += c;
});
process.stdin.on('end', send);
process.stdin.on('error', send);
setTimeout(send, 500).unref?.();
setTimeout(done, 1500);

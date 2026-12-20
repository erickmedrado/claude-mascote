'use strict';
const assert = require('assert');
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const hook = path.join(__dirname, '..', 'hooks', 'claude-hook.js');
const PORT = 47999;

function runHook(input, env = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p = spawn(process.execPath, [hook], { env: { ...process.env, MASCOTE_PORT: String(PORT), ...env } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ code, out, ms: Date.now() - t0 }));
    p.stdin.end(input);
  });
}

(async () => {
  // 1) sem mascote aberto: sai rápido, em silêncio, código 0
  let r = await runHook(JSON.stringify({ hook_event_name: 'Stop', session_id: 's1' }));
  assert.strictEqual(r.code, 0);
  assert.strictEqual(r.out, '');
  assert.ok(r.ms < 1500, 'demorou ' + r.ms);

  // 2) com servidor: payload chega certo
  const got = [];
  const server = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      got.push({ url: req.url, ct: req.headers['content-type'], body: JSON.parse(b) });
      res.end('{"ok":true}');
    });
  });
  await new Promise((res) => server.listen(PORT, '127.0.0.1', res));
  r = await runHook(
    JSON.stringify({ hook_event_name: 'Notification', session_id: 's2', cwd: 'C:\\x\\proj', notification_type: 'permission_prompt', message: 'precisa de permissão', prompt: 'segredo' })
  );
  assert.strictEqual(r.code, 0);
  assert.strictEqual(r.out, '');
  assert.strictEqual(got.length, 1);
  assert.strictEqual(got[0].url, '/event');
  assert.strictEqual(got[0].ct, 'application/json');
  assert.deepStrictEqual(got[0].body.event, 'Notification');
  assert.strictEqual(got[0].body.cwd, 'C:\\x\\proj');
  assert.strictEqual(got[0].body.notification_type, 'permission_prompt');
  assert.ok(!('prompt' in got[0].body), 'não deve repassar o texto do prompt do usuário');

  // 2b) avisa se o Claude terminou com uma pergunta, sem repassar o texto
  const asks = async (ev) => {
    await runHook(JSON.stringify({ session_id: 's3', ...ev }));
    const { body } = got[got.length - 1];
    assert.ok(!JSON.stringify(body).includes('segredo'), 'não deve repassar o texto da resposta');
    return body.asks_user;
  };
  const stop = (text) => asks({ hook_event_name: 'Stop', last_assistant_message: text });
  assert.strictEqual(await stop('Pronto, segredo.\n\n**Quer que eu publique?**'), true);
  assert.strictEqual(await stop('Qual prefere?\n\n- Azul\n- Verde'), true);
  assert.strictEqual(await stop('Por que falhava? Faltava um arquivo.\n\nJá corrigi, segredo.'), false);
  assert.strictEqual(await stop('Veja https://exemplo.com/?a=1 e `x ? 1 : 2`'), false);
  assert.strictEqual(await stop(undefined), false);
  const wrap = (input) => asks({ hook_event_name: 'PreToolUse', tool_name: 'mcp__ccd_turn__wrap_up', tool_input: input });
  assert.strictEqual(await wrap({ ask: 'Publico segredo?', recap: 'ok' }), true);
  assert.strictEqual(await wrap({ recap: 'ok' }), false);
  assert.strictEqual(await asks({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'segredo' } }), undefined);

  // 3) stdin inválido não quebra
  r = await runHook('isso não é json');
  assert.strictEqual(r.code, 0);
  server.close();

  // 4) instalar/desinstalar hooks é idempotente e preserva o resto do settings.json
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mascote-')), 'settings.json');
  fs.writeFileSync(
    tmp,
    JSON.stringify({ model: 'x', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo meu-hook' }] }] } })
  );
  const run = (name) => spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', name), '--file', tmp], { encoding: 'utf8' });
  assert.strictEqual(run('install-hooks.js').status, 0);
  assert.strictEqual(run('install-hooks.js').status, 0); // 2ª vez não duplica
  let s = JSON.parse(fs.readFileSync(tmp, 'utf8'));
  assert.strictEqual(s.model, 'x');
  assert.strictEqual(s.hooks.Stop.length, 2);
  assert.strictEqual(s.hooks.Stop[0].hooks[0].command, 'echo meu-hook');
  assert.ok(s.hooks.Stop[1].hooks[0].command.includes('claude-hook.js'));
  assert.ok(!s.hooks.Stop[1].hooks[0].command.includes('\\'), 'comando deve usar barras normais');
  assert.strictEqual(s.hooks.PreToolUse[0].matcher, '*');
  assert.strictEqual(run('uninstall-hooks.js').status, 0);
  s = JSON.parse(fs.readFileSync(tmp, 'utf8'));
  assert.strictEqual(s.hooks.Stop.length, 1);
  assert.strictEqual(s.hooks.PreToolUse, undefined);
  console.log('hook + instalação: todos os testes passaram');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

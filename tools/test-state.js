'use strict';
const assert = require('assert');
const { Tracker, SAY } = require('../state');

let now = 1000000;
const mk = (o = {}) => new Tracker({ now: () => now, ...o });
const snap = (t) => t.snapshot();

// trabalhando -> terminei
let t = mk();
t.handle({ event: 'UserPromptSubmit', session_id: 'a', cwd: 'C:\\p\\site' });
assert.strictEqual(snap(t).mode, 'working');
t.handle({ event: 'Stop', session_id: 'a', cwd: 'C:\\p\\site' });
let s = snap(t);
assert.strictEqual(s.mode, 'idle');
assert.deepStrictEqual([s.bubble.kind, s.bubble.text], ['done', SAY.done]);
now += 7000; // balão expira
t.tick();
assert.strictEqual(snap(t).bubble, null);

// pedido de autorização: fica "sticky" até a ferramenta rodar
t = mk();
t.handle({ event: 'UserPromptSubmit', session_id: 'a', cwd: '/x/app' });
t.handle({ event: 'PreToolUse', session_id: 'a' });
t.handle({ event: 'Notification', session_id: 'a', notification_type: 'permission_prompt' });
s = snap(t);
assert.strictEqual(s.mode, 'attention');
assert.strictEqual(s.bubble.sticky, true);
assert.strictEqual(s.bubble.text, SAY.permission);
const id1 = s.bubble.id;
t.handle({ event: 'PreToolUse', session_id: 'a' }); // não limpa a atenção
assert.strictEqual(snap(t).bubble.id, id1);
t.handle({ event: 'PostToolUse', session_id: 'a' });
assert.strictEqual(snap(t).mode, 'working');
assert.strictEqual(snap(t).bubble, null);

// terminou com uma pergunta: chama a atenção e fica até a resposta
t = mk();
t.handle({ event: 'UserPromptSubmit', session_id: 'a' });
t.handle({ event: 'Stop', session_id: 'a', asks_user: true });
s = snap(t);
assert.deepStrictEqual([s.mode, s.bubble.text, s.bubble.sticky], ['attention', SAY.question, true]);
t.handle({ event: 'Notification', session_id: 'a', notification_type: 'idle_prompt' });
assert.strictEqual(snap(t).bubble.id, s.bubble.id); // o aviso de espera não apaga a pergunta
t.handle({ event: 'UserPromptSubmit', session_id: 'a' });
assert.deepStrictEqual([snap(t).mode, snap(t).bubble], ['working', null]);

// pergunta na caixa "próximo passo" do app: só avisa quando o turno termina
t.handle({ event: 'PreToolUse', session_id: 'a', tool_name: 'mcp__ccd_turn__wrap_up', asks_user: true });
t.handle({ event: 'PostToolUse', session_id: 'a' });
assert.strictEqual(snap(t).mode, 'working');
t.handle({ event: 'Stop', session_id: 'a', asks_user: false });
assert.strictEqual(snap(t).bubble.text, SAY.question);
t.handle({ event: 'UserPromptSubmit', session_id: 'a' }); // e não vaza para o turno seguinte
t.handle({ event: 'Stop', session_id: 'a', asks_user: false });
assert.strictEqual(snap(t).bubble.text, SAY.done);

// pergunta com opções (AskUserQuestion): é pergunta, não pedido de autorização
t = mk();
t.handle({ event: 'PreToolUse', session_id: 'a', tool_name: 'AskUserQuestion' });
t.handle({ event: 'Notification', session_id: 'a', notification_type: 'permission_prompt' });
assert.strictEqual(snap(t).bubble.text, SAY.question);
t.handle({ event: 'PostToolUse', session_id: 'a' });
assert.strictEqual(snap(t).mode, 'working');

// várias sessões: atenção tem prioridade e mostra contagem
t = mk();
t.handle({ event: 'UserPromptSubmit', session_id: 'a', cwd: '/x/um' });
t.handle({ event: 'UserPromptSubmit', session_id: 'b', cwd: '/x/dois' });
t.handle({ event: 'Notification', session_id: 'a', notification_type: 'permission_prompt' });
t.handle({ event: 'Notification', session_id: 'b', notification_type: 'permission_prompt' });
assert.match(snap(t).bubble.text, /\(\+1\)$/);
t.handle({ event: 'Stop', session_id: 'a' });
assert.strictEqual(snap(t).mode, 'attention'); // b ainda pede autorização

// tipo inferido pela mensagem + idle_prompt
t = mk();
t.handle({ event: 'Notification', session_id: 'a', cwd: '/x/p', message: 'Claude needs your permission to use Bash' });
assert.strictEqual(snap(t).mode, 'attention');
t = mk();
t.handle({ event: 'Notification', session_id: 'a', cwd: '/x/p', notification_type: 'idle_prompt' });
assert.strictEqual(snap(t).mode, 'idle');
assert.strictEqual(snap(t).bubble.text, SAY.idle);

// timeout de "trabalhando" (ex.: usuário apertou Esc e não houve Stop)
t = mk({ workingTimeout: 1000 });
t.handle({ event: 'UserPromptSubmit', session_id: 'a' });
now += 1500;
t.tick();
assert.strictEqual(snap(t).mode, 'idle');

// clique no mascote reconhece a atenção
t = mk();
t.handle({ event: 'Notification', session_id: 'a', notification_type: 'permission_prompt' });
t.dismiss();
assert.strictEqual(snap(t).mode, 'idle');
assert.strictEqual(snap(t).bubble, null);

// entradas inválidas não quebram
t = mk();
t.handle(null);
t.handle({ event: 'Nada' });
t.handle({ event: 'Custom', text: 'oi', kind: 'info' });
assert.strictEqual(snap(t).bubble.text, 'oi');

console.log('state.js: todos os testes passaram');

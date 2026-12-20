'use strict';
/**
 * Agrega os eventos dos hooks do Claude Code (várias sessões) em um estado único
 * para o mascote: modo (idle | working | attention) + balão de texto.
 * Módulo puro (sem Electron) para poder ser testado com `npm test`.
 */
const { EventEmitter } = require('events');

const MAX_PROJECT_LEN = 22;

function projectName(cwd) {
  if (!cwd || typeof cwd !== 'string') return 'Claude';
  const parts = cwd.split(/[\\/]/).filter(Boolean);
  let name = parts[parts.length - 1] || 'Claude';
  if (name.length > MAX_PROJECT_LEN) name = name.slice(0, MAX_PROJECT_LEN - 1) + '…';
  return name;
}

function cleanText(s, max = 90) {
  if (typeof s !== 'string') return '';
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function inferNotificationType(ev) {
  const t = ev.notification_type;
  if (t) return t;
  const m = (ev.message || '').toLowerCase();
  if (m.includes('permission')) return 'permission_prompt';
  if (m.includes('waiting for your input') || m.includes('idle')) return 'idle_prompt';
  return 'other';
}

class Tracker extends EventEmitter {
  constructor(opts = {}) {
    super();
    this.now = opts.now || Date.now;
    this.workingTimeout = opts.workingTimeout ?? 120000; // sem eventos por 2 min => não está mais trabalhando
    this.doneTtl = opts.doneTtl ?? 6000;
    this.infoTtl = opts.infoTtl ?? 9000;
    this.maxSessions = opts.maxSessions ?? 50;
    this.sessions = new Map();
    this.transient = null;
    this._seq = 0;
    this._last = '';
  }

  _session(id, cwd) {
    const key = id || 'default';
    let s = this.sessions.get(key);
    if (!s) {
      if (this.sessions.size >= this.maxSessions) {
        const oldest = [...this.sessions.entries()].sort((a, b) => a[1].last - b[1].last)[0];
        if (oldest) this.sessions.delete(oldest[0]);
      }
      s = { id: key, cwd: '', state: 'idle', attention: null, attentionId: null, last: this.now() };
      this.sessions.set(key, s);
    }
    if (cwd) s.cwd = cwd;
    s.last = this.now();
    return s;
  }

  _setTransient(text, kind, ttl) {
    this.transient = { id: `t${++this._seq}`, text, kind, until: this.now() + ttl };
  }

  handle(ev) {
    if (!ev || typeof ev !== 'object') return;
    const name = ev.event || ev.hook_event_name;
    const sid = typeof ev.session_id === 'string' ? ev.session_id.slice(0, 80) : 'default';
    const cwd = typeof ev.cwd === 'string' ? ev.cwd.slice(0, 400) : '';

    switch (name) {
      case 'SessionStart': {
        const s = this._session(sid, cwd);
        s.state = 'idle';
        s.attention = null;
        break;
      }
      case 'UserPromptSubmit': {
        const s = this._session(sid, cwd);
        s.state = 'working';
        s.attention = null;
        break;
      }
      case 'PreToolUse': {
        const s = this._session(sid, cwd);
        if (!s.attention) s.state = 'working';
        break;
      }
      case 'PostToolUse': {
        const s = this._session(sid, cwd);
        s.state = 'working';
        s.attention = null; // a ferramenta rodou => a autorização foi dada
        break;
      }
      case 'Notification': {
        const type = inferNotificationType(ev);
        const s = this._session(sid, cwd);
        const proj = projectName(s.cwd);
        if (type === 'permission_prompt') {
          s.attention = 'permission';
          s.attentionId = `a${++this._seq}`;
          s.state = 'waiting';
        } else if (type === 'elicitation_dialog') {
          s.attention = 'question';
          s.attentionId = `a${++this._seq}`;
          s.state = 'waiting';
        } else if (type === 'idle_prompt') {
          s.state = 'idle';
          s.attention = null;
          this._setTransient(`${proj}: tô esperando você`, 'info', this.infoTtl);
        } else if (type !== 'auth_success') {
          const msg = cleanText(ev.message);
          if (msg) this._setTransient(`${proj}: ${msg}`, 'info', this.infoTtl);
        }
        break;
      }
      case 'Stop': {
        const s = this._session(sid, cwd);
        s.state = 'idle';
        s.attention = null;
        this._setTransient(`${projectName(s.cwd)}: terminei!`, 'done', this.doneTtl);
        break;
      }
      case 'SessionEnd': {
        this.sessions.delete(sid);
        break;
      }
      case 'Custom': {
        const text = cleanText(ev.text, 120);
        if (text) {
          const kind = ['done', 'info', 'attention'].includes(ev.kind) ? ev.kind : 'info';
          this._setTransient(text, kind, Math.min(Math.max(Number(ev.ttl) || this.infoTtl, 1000), 60000));
        }
        break;
      }
      default:
        return;
    }
    this._emit();
  }

  /** Usuário clicou no mascote: some o balão e "reconhece" os pedidos de atenção. */
  dismiss() {
    this.transient = null;
    for (const s of this.sessions.values()) {
      if (s.attention) {
        s.attention = null;
        s.state = 'idle';
      }
    }
    this._emit();
  }

  tick() {
    const now = this.now();
    for (const s of this.sessions.values()) {
      if (s.state === 'working' && now - s.last > this.workingTimeout) s.state = 'idle';
    }
    this._emit();
  }

  snapshot() {
    const now = this.now();
    const all = [...this.sessions.values()];
    const attn = all.filter((s) => s.attention).sort((a, b) => b.last - a.last);
    const working = all.some((s) => s.state === 'working' && now - s.last <= this.workingTimeout);
    let mode = 'idle';
    if (attn.length) mode = 'attention';
    else if (working) mode = 'working';

    let bubble = null;
    if (attn.length) {
      const first = attn[0];
      const proj = projectName(first.cwd);
      const base = first.attention === 'question' ? `${proj}: tenho uma pergunta pra você` : `${proj}: preciso da sua autorização`;
      bubble = {
        id: first.attentionId,
        text: attn.length > 1 ? `${base} (+${attn.length - 1})` : base,
        kind: 'attention',
        sticky: true,
      };
    } else if (this.transient && now < this.transient.until) {
      const t = this.transient;
      bubble = { id: t.id, text: t.text, kind: t.kind, sticky: false };
    }
    return { mode, bubble, sessions: all.length };
  }

  _emit() {
    const snap = this.snapshot();
    const json = JSON.stringify(snap);
    if (json !== this._last) {
      this._last = json;
      this.emit('change', snap);
    }
  }
}

module.exports = { Tracker, projectName };

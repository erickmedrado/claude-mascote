'use strict';
/**
 * Motor de animação do mascote.
 * O sprite é montado em tempo real a partir de camadas (corpo sem olhos + 4 pernas) e
 * os olhos são desenhados por código (quadradinhos 3x3), então dá para piscar, olhar em
 * volta, ficar feliz (^ ^) etc. sem precisar de dezenas de frames prontos.
 * Todas as coordenadas abaixo estão no sistema do sprite original (1205x1305).
 */
(async () => {
  const api = window.mascotApi;
  const TEST = new URLSearchParams(location.search).has('test');

  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
  const TAU = Math.PI * 2;

  const init = await api.init();
  let cfg = init.config;
  const layout = init.layout;
  const FEET = layout.feet; // ponto de apoio (pés)
  const EYE = layout.eye;
  const U = EYE.unit; // 1 "pixel" do sprite
  const TOP_Y = 56; // topo da área de desenho (unidades), deixa espaço para pulos
  const SLEEP_AFTER = 5 * 60; // segundos parado até dormir
  const ORANGE = '#fd7123';
  const INK = '#1b1b1b';

  const canvas = document.getElementById('mascot');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const bubbleEl = document.getElementById('bubble');
  const bubbleText = document.getElementById('bubble-text');
  const bubbleIcon = document.getElementById('bubble-icon');

  // ---------- imagens ----------
  const parts = await petSprite.loadParts(); // peças originais
  let raw = parts; // peças do mascote em uso (com a cor dele)
  let sprites = null; // mascote feito de sprites: pose -> { img, w, h } em unidades do desenho
  let codex = null; // mascote de uma folha do Codex: { cells, counts, idle, unit }
  let accent = ORANGE;
  let eyeColor = petSprite.eyeColor();
  async function loadPet(pet) {
    const colored = pet && pet.kind === 'color';
    const nextSprites = pet && pet.kind === 'sprites' ? await loadSprites(pet.poses) : null;
    let nextCodex = null;
    if (pet && pet.kind === 'sheet') {
      nextCodex = petCodex.slice(await petSprite.loadImage(pet.sheet));
      nextCodex.unit = petCodex.scale(nextCodex, layout);
    }
    raw = colored ? Object.fromEntries(Object.entries(parts).map(([n, im]) => [n, petSprite.recolor(im, pet.color)])) : parts;
    sprites = nextSprites;
    codex = nextCodex;
    accent = colored ? pet.color : ORANGE;
    eyeColor = petSprite.eyeColor(colored && pet.color);
  }
  async function loadSprites(poses) {
    const list = await Promise.all(Object.entries(poses).map(async ([id, src]) => [id, await petSprite.loadImage(src)]));
    const k = petSprite.spriteScale(Object.fromEntries(list), layout);
    return Object.fromEntries(list.map(([id, img]) => [id, { img, w: img.width * k, h: img.height * k }]));
  }
  await loadPet(cfg.pet).catch(() => {}); // imagem ilegível: fica o original

  // reduz em etapas (metade a cada vez) para manter a borda do pixel-art limpa
  function shrink(img, tw, th) {
    let cur = img;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    while (w / 2 >= tw && h / 2 >= th) {
      w = Math.round(w / 2);
      h = Math.round(h / 2);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(cur, 0, 0, w, h);
      cur = c;
    }
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(tw));
    out.height = Math.max(1, Math.round(th));
    const g = out.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, out.width, out.height);
    return out;
  }

  let dpr = window.devicePixelRatio || 1;
  let d = 1; // pixels de tela por unidade do sprite
  let bmp = {};
  function rebuild() {
    dpr = window.devicePixelRatio || 1;
    d = cfg.k * dpr;
    canvas.style.width = cfg.canvasW + 'px';
    canvas.style.height = cfg.canvasH + 'px';
    canvas.width = Math.round(cfg.canvasW * dpr);
    canvas.height = Math.round(cfg.canvasH * dpr);
    const b = layout.body;
    bmp = {};
    for (const [id, s] of Object.entries(sprites || {})) bmp[id] = shrink(s.img, s.w * d, s.h * d);
    if (codex) bmp.cells = codex.cells.map((row) => row.map(({ img }) => shrink(img, img.width * codex.unit * d, img.height * codex.unit * d)));
    bmp.body = shrink(raw.body, b.w * d, b.h * d);
    layout.legs.forEach((l, i) => {
      bmp['leg' + (i + 1)] = shrink(raw['leg' + (i + 1)], l.w * d, l.h * d);
    });
    // o balão fica logo acima da cabeça
    bubbleEl.style.bottom = Math.round(cfg.canvasH - (256 - TOP_Y - 120) * cfg.k) + 'px';
  }
  rebuild();

  // ---------- estado ----------
  const S = {
    t: 0,
    mode: 'idle',
    lastActive: 0,
    hover: false,
    cursor: null, // {x,y} em px CSS, relativo à janela
    cursorAt: -99,
    gaze: { x: 0, y: 0, tx: 0, ty: 0 },
    nextLook: rnd(1.5, 4),
    lookUntil: 0,
    blink: { next: rnd(1.5, 4), t: -1, dbl: false },
    fidget: { next: rnd(7, 14), kind: null, t: 0, dur: 1 },
    hop: { t: -1, dur: 0.5, h: 50 },
    celebrate: -1, // tempo decorrido da comemoração (-1 = inativa)
    poke: -1,
    wake: -1,
    drag: { active: false, vx: 0, vy: 0, tvx: 0, tvy: 0, lastMove: 0, dir: 0, phase: 0, mode: 'held' },
    bubbleId: null,
    bubbleKind: null,
    bubbleHideAt: 0,
  };

  // ---------- poses ----------
  function newPose() {
    return {
      bob: 0, // deslocamento vertical (unidades)
      hop: 0, // altura do pulo
      sx: 1,
      sy: 1,
      lean: 0,
      eye: { dx: 0, dy: 0, open: 1, kind: 'normal' }, // normal | wide | happy | closed
      legs: [0, 1, 2, 3].map(() => ({ lift: 0, swing: 0, rot: 0, stretch: 0 })),
      icon: null, // 'dots' | 'alert' | 'zzz'
      sprite: 'idle', // pose mostrada quando o mascote é feito de sprites
      flip: false, // os sprites olham para a direita; true = esquerda
    };
  }

  function blinkOpenness(dt) {
    const b = S.blink;
    if (b.t >= 0) {
      b.t += dt;
      const close = 0.07;
      const hold = 0.05;
      const open = 0.1;
      if (b.t < close) return 1 - b.t / close;
      if (b.t < close + hold) return 0;
      if (b.t < close + hold + open) return (b.t - close - hold) / open;
      b.t = -1;
      if (b.dbl) {
        b.dbl = false;
        b.next = 0.12;
      } else b.next = rnd(2, 6);
    } else {
      b.next -= dt;
      if (b.next <= 0) {
        b.t = 0;
        b.dbl = Math.random() < 0.2;
      }
    }
    return 1;
  }

  const LOOKS = [
    [-100, 0], [100, 0], [0, -80], [-90, 120], [95, 130], [0, 260], [-60, -40], [70, -50], [-100, 230], [100, 220],
  ];

  function updateGaze(dt, allowCursor) {
    const g = S.gaze;
    if (allowCursor && S.cursor && S.t - S.cursorAt < 2.5 && d > 0) {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + (600 - 600) * cfg.k + rect.width / 2;
      const cy = rect.top + (456 - TOP_Y) * cfg.k;
      g.tx = clamp(((S.cursor.x - cx) / cfg.k) * 0.28, -105, 105);
      g.ty = clamp(((S.cursor.y - cy) / cfg.k) * 0.3, -90, 260);
    } else if (S.t >= S.nextLook) {
      if (S.lookUntil === 0) {
        const [lx, ly] = LOOKS[Math.floor(Math.random() * LOOKS.length)];
        g.tx = lx;
        g.ty = ly;
        S.lookUntil = S.t + rnd(0.8, 2.2);
      } else if (S.t >= S.lookUntil) {
        g.tx = 0;
        g.ty = 0;
        S.lookUntil = 0;
        S.nextLook = S.t + rnd(2.5, 7);
      }
    }
    g.x = damp(g.x, g.tx, 14, dt);
    g.y = damp(g.y, g.ty, 14, dt);
  }

  function startHop(h = 50, dur = 0.5) {
    S.hop = { t: 0, dur, h };
  }
  function hopHeight(dt) {
    const hp = S.hop;
    if (hp.t < 0) return { y: 0, air: 0, land: 0 };
    hp.t += dt;
    if (hp.t >= hp.dur) {
      hp.t = -1;
      return { y: 0, air: 0, land: 0 };
    }
    const v = hp.t / hp.dur;
    const y = hp.h * 4 * v * (1 - v);
    // esticada no ar, achatada ao pousar
    const land = v > 0.85 ? Math.sin(((v - 0.85) / 0.15) * Math.PI) : 0;
    return { y, air: Math.sin(v * Math.PI), land };
  }

  function buildPose(dt) {
    const P = newPose();
    const t = S.t;
    const idleish = S.mode === 'idle';
    const dr = S.drag;

    // ---- arrastando ----
    if (dr.active) {
      P.sprite = 'held';
      const fast = Math.abs(dr.vx);
      const horiz = fast > 90 && fast > Math.abs(dr.vy) * 0.9;
      if (horiz) {
        const dir = dr.vx > 0 ? 1 : -1;
        const f = clamp(fast / 650, 0.35, 1.2);
        dr.phase += dt * (8 + fast / 70);
        const ph = dr.phase;
        P.lean = dir * (0.07 + 0.06 * f);
        P.bob = -Math.abs(Math.sin(ph)) * 24 * f;
        P.sy = 1 + 0.025 * Math.cos(ph * 2);
        P.eye.dx = dir * 100;
        P.eye.dy = -10;
        // trote: pernas em diagonal (1 e 4 contra 2 e 3)
        const pairs = [0, Math.PI, Math.PI, 0];
        P.legs.forEach((lg, i) => {
          const s = Math.sin(ph + pairs[i]);
          lg.lift = Math.max(0, s);
          lg.swing = dir * Math.cos(ph + pairs[i]) * 24 * f;
          lg.rot = -dir * Math.cos(ph + pairs[i]) * 0.14 * f;
        });
        P.sprite = ['run1', 'run2', 'run3', 'run2'][Math.floor((ph / TAU) * 4) % 4];
        P.flip = dir < 0;
        dr.mode = 'run';
        dr.dir = dir;
      } else if (Math.abs(dr.vy) > 140) {
        // arrastando para cima/baixo: pernas balançando no ar
        dr.phase += dt * 11;
        P.eye.dy = dr.vy > 0 ? 190 : -70;
        P.sy = 1 + clamp(Math.abs(dr.vy) / 3000, 0, 0.06);
        P.legs.forEach((lg, i) => {
          lg.rot = 0.45 * Math.sin(dr.phase + i * 1.3);
          lg.stretch = 0.1;
        });
        dr.mode = 'dangle';
      } else {
        // segurando parado: pernas penduradas, olhando para baixo
        dr.phase += dt * 3;
        P.eye.dy = 150;
        P.sy = 1.03;
        P.legs.forEach((lg, i) => {
          lg.rot = 0.18 * Math.sin(dr.phase + i * 1.7);
          lg.stretch = 0.12;
        });
        P.bob = Math.sin(t * 2) * 3;
        dr.mode = 'held';
      }
      P.eye.open = blinkOpenness(dt);
      return P;
    }

    // ---- comemorando (terminou a tarefa) ----
    if (S.celebrate >= 0) {
      S.celebrate += dt;
      const T = S.celebrate;
      P.eye.kind = 'happy';
      P.sprite = 'happy';
      const hopT = T % 0.55;
      if (T < 1.65) {
        const v = hopT / 0.55;
        P.hop = 62 * 4 * v * (1 - v);
        const air = Math.sin(v * Math.PI);
        P.sy = 1 + 0.1 * air - 0.12 * (v > 0.85 ? Math.sin(((v - 0.85) / 0.15) * Math.PI) : 0);
        P.sx = 1 - 0.05 * air + 0.08 * (v > 0.85 ? Math.sin(((v - 0.85) / 0.15) * Math.PI) : 0);
        P.legs.forEach((lg, i) => {
          lg.rot = (i < 2 ? 1 : -1) * 0.25 * air;
          lg.stretch = 0.12 * air;
        });
      } else {
        S.celebrate = -1;
      }
      return P;
    }

    // ---- precisa de atenção ----
    if (S.mode === 'attention') {
      const period = 1.15;
      const u = (t % period) / period;
      P.eye.kind = 'wide';
      P.sprite = 'attention';
      P.icon = S.bubbleId ? null : 'alert';
      if (u < 0.5) {
        const v = u / 0.5;
        P.hop = 70 * 4 * v * (1 - v);
        const air = Math.sin(v * Math.PI);
        P.sy = 1 + 0.08 * air;
        P.sx = 1 - 0.04 * air;
        P.legs.forEach((lg) => (lg.stretch = 0.12 * air));
      } else {
        const l = u < 0.62 ? Math.sin(((u - 0.5) / 0.12) * Math.PI) : 0;
        P.sy = 1 - 0.1 * l;
        P.sx = 1 + 0.07 * l;
      }
      P.eye.dx = Math.sin(t * 3) * 25;
      return P;
    }

    // ---- trabalhando ----
    if (S.mode === 'working') {
      const ph = t * TAU * 2.2;
      P.icon = 'dots';
      P.sprite = Math.sin(ph) >= 0 ? 'work1' : 'work2';
      P.bob = -Math.abs(Math.sin(ph)) * 9;
      P.lean = 0.025 * Math.sin(ph);
      const pairs = [0, Math.PI, Math.PI, 0];
      P.legs.forEach((lg, i) => (lg.lift = Math.max(0, Math.sin(ph + pairs[i]))));
      // olhos "lendo": varrem da esquerda para a direita e descem aos poucos
      P.eye.dx = Math.sin(t * 1.7) * 90;
      P.eye.dy = 70 + Math.sin(t * 0.7 + 1) * 55;
      P.eye.open = blinkOpenness(dt);
      return P;
    }

    // ---- dormindo ----
    const sleeping = idleish && S.t - S.lastActive > SLEEP_AFTER && S.wake < 0;
    if (sleeping) {
      P.eye.kind = 'closed';
      P.sprite = 'sleep';
      P.bob = Math.sin(t * 1.1) * 7;
      P.sy = 0.95 + 0.03 * Math.sin(t * 1.1);
      P.sx = 1.02;
      P.icon = 'zzz';
      return P;
    }

    // ---- parado (vivo) ----
    P.bob = Math.sin(t * 2.0) * 5;
    P.sy = 1 + 0.012 * Math.sin(t * 2.0 + 0.6);
    P.sx = 1 - 0.006 * Math.sin(t * 2.0 + 0.6);

    updateGaze(dt, true);
    P.eye.dx = S.gaze.x;
    P.eye.dy = S.gaze.y;
    P.eye.open = blinkOpenness(dt);
    if (sprites && sprites.look && Math.abs(S.gaze.x) > 45) {
      P.sprite = 'look';
      P.flip = S.gaze.x < 0;
    }

    // pequenas manias (balançar as pernas, espreguiçar, pulinho)
    const f = S.fidget;
    if (f.kind) {
      f.t += dt;
      const u = clamp(f.t / f.dur, 0, 1);
      if (f.kind === 'wiggle') {
        const w = Math.sin(u * Math.PI) * Math.sin(u * Math.PI * 5);
        P.legs[0].rot = 0.32 * w;
        P.legs[1].rot = 0.18 * w;
        P.legs[2].rot = -0.18 * w;
        P.legs[3].rot = -0.32 * w;
      } else if (f.kind === 'stretch') {
        const s = Math.sin(u * Math.PI);
        P.sy *= 1 + 0.09 * s;
        P.sx *= 1 - 0.05 * s;
        P.eye.dy = -60 * s;
      } else if (f.kind === 'squash') {
        const s = Math.sin(u * Math.PI);
        P.sy *= 1 - 0.1 * s;
        P.sx *= 1 + 0.06 * s;
      }
      if (u >= 1) {
        f.kind = null;
        f.next = rnd(8, 18);
      }
    } else {
      f.next -= dt;
      if (f.next <= 0) {
        const r = Math.random();
        if (r < 0.4) Object.assign(f, { kind: 'wiggle', t: 0, dur: 1.5 });
        else if (r < 0.65) Object.assign(f, { kind: 'stretch', t: 0, dur: 1.1 });
        else if (r < 0.85) Object.assign(f, { kind: 'squash', t: 0, dur: 0.9 });
        else {
          startHop(40, 0.45);
          f.next = rnd(8, 18);
        }
      }
    }
    return P;
  }

  /** Escolhe o quadro da folha do Codex e tira os movimentos que os próprios quadros já fazem. */
  function poseFromCodex(P) {
    const dr = S.drag;
    let state = 'idle';
    let t = S.t;
    let dir = 0;
    if (P.sprite.startsWith('run')) {
      state = P.flip ? 'runLeft' : 'runRight';
      t = (dr.phase / TAU) * 0.4; // 4 quadros por passada
      P.bob = 0;
      P.lean *= 0.3;
    } else if (P.sprite === 'held') state = 'held';
    else if (P.sprite === 'happy') {
      state = 'jump';
      t = S.celebrate;
      P.hop = 0;
      P.sx = P.sy = 1;
    } else if (P.sprite === 'attention') state = 'wave';
    else if (P.sprite.startsWith('work')) {
      state = 'work';
      P.bob = 0;
      P.lean = 0;
    } else if (P.sprite === 'sleep') state = 'sleep';
    else {
      const look = petCodex.canLook(codex.counts) ? lookVector() : null;
      if (look) {
        state = 'look';
        dir = petCodex.direction(look.x, look.y);
      } else if (S.fidget.kind === 'wiggle') {
        state = 'fidget';
        t = S.fidget.t / S.fidget.dur;
      }
    }
    P.cell = petCodex.frame(codex.counts, state, t, dir);
  }

  /** Para onde olhar: o cursor, se ele mexeu há pouco; senão, as olhadas em volta. null = para a frente. */
  function lookVector() {
    if (S.cursor && S.t - S.cursorAt < 2.5) {
      const r = canvas.getBoundingClientRect();
      const x = S.cursor.x - (r.left + r.width / 2);
      const y = S.cursor.y - (r.top + (456 - TOP_Y) * cfg.k);
      return Math.hypot(x, y) > 170 * cfg.k ? { x, y } : null;
    }
    const x = S.gaze.x / 105;
    const y = S.gaze.y / (S.gaze.y > 0 ? 260 : 90);
    return Math.hypot(x, y) > 0.4 ? { x, y } : null;
  }

  function applyOverlays(P, dt) {
    // pulo avulso (susto, clique, aviso) soma ao pulo da pose
    const h = hopHeight(dt);
    P.hop += h.y;
    if (h.air) {
      P.sy *= 1 + 0.08 * h.air;
      P.sx *= 1 - 0.04 * h.air;
    }
    if (h.land) {
      P.sy *= 1 - 0.1 * h.land;
      P.sx *= 1 + 0.07 * h.land;
    }
    // clique ("ai!"): achata e fecha os olhos rapidinho
    if (S.poke >= 0) {
      S.poke += dt;
      const u = S.poke / 0.35;
      if (u >= 1) S.poke = -1;
      else {
        const s = Math.sin(u * Math.PI);
        P.sy *= 1 - 0.14 * s;
        P.sx *= 1 + 0.08 * s;
        P.eye.open = Math.min(P.eye.open, 1 - s);
      }
    }
    // acordando: olhos arregalados por um instante
    if (S.wake >= 0) {
      S.wake += dt;
      if (S.wake > 0.9) S.wake = -1;
      else P.eye.kind = P.eye.kind === 'closed' ? 'wide' : P.eye.kind;
    }
  }

  // ---------- desenho ----------
  function drawEyes(P) {
    const e = P.eye;
    const eyeW = EYE.w;
    const cy = EYE.cy + clamp(e.dy, -95, 335);
    const dx = clamp(e.dx, -105, 105);
    ctx.fillStyle = eyeColor;
    for (const base of [EYE.cxLeft, EYE.cxRight]) {
      const cx = base + dx;
      if (e.kind === 'happy') {
        // "^" em 3x2 pixels (um pouco maiores que os olhos normais, para ficar bem visível)
        const B = U * 1.45;
        ctx.fillRect(cx - B / 2, cy - B * 1.0, B, B);
        ctx.fillRect(cx - B * 1.5, cy - B * 0.1, B, B);
        ctx.fillRect(cx + B / 2, cy - B * 0.1, B, B);
      } else if (e.kind === 'closed') {
        ctx.fillRect(cx - eyeW / 2, cy - U * 0.15, eyeW, U * 0.45);
      } else {
        const tall = e.kind === 'wide' ? eyeW * 1.35 : eyeW;
        const h = Math.max(U * 0.3, tall * clamp(e.open, 0, 1));
        ctx.fillRect(cx - eyeW / 2, cy - h / 2 - (e.kind === 'wide' ? U * 0.2 : 0), eyeW, h);
      }
    }
  }

  function drawIcon(P) {
    if (!P.icon) return;
    const t = S.t;
    ctx.save();
    if (P.icon === 'dots') {
      for (let i = 0; i < 3; i++) {
        const y = 150 - Math.max(0, Math.sin(t * 6 - i * 0.8)) * 38;
        const x = 840 + i * 62;
        ctx.fillStyle = INK;
        ctx.fillRect(x - 4, y - 4, 42, 42);
        ctx.fillStyle = accent;
        ctx.fillRect(x + 3, y + 3, 28, 28);
      }
    } else if (P.icon === 'alert') {
      const y = 120 - Math.abs(Math.sin(t * 5)) * 24;
      const x = 985;
      ctx.fillStyle = INK;
      ctx.fillRect(x - 10, y - 10, 58, 118);
      ctx.fillRect(x - 10, y + 112, 58, 48);
      ctx.fillStyle = '#e64a00';
      ctx.fillRect(x, y, 38, 98);
      ctx.fillRect(x, y + 122, 38, 28);
    } else if (P.icon === 'zzz') {
      ctx.font = 'bold 120px "Courier New", monospace';
      ctx.textBaseline = 'alphabetic';
      for (let i = 0; i < 3; i++) {
        const u = ((t * 0.35 + i / 3) % 1);
        ctx.globalAlpha = Math.sin(u * Math.PI);
        ctx.fillStyle = INK;
        ctx.fillText('z', 860 + u * 90 + i * 8, 330 - u * 220);
      }
    }
    ctx.restore();
  }

  function draw(P) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const ax = canvas.width / 2 - 600 * d; // 600 = centro do sprite
    ctx.setTransform(d, 0, 0, d, ax, -TOP_Y * d);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.save();
    // pivô nos pés
    ctx.translate(FEET.x, FEET.y);
    ctx.rotate(sprites && !sprites.run1 ? P.lean * 2.5 : P.lean); // sem pose de corrida, balança mais
    ctx.translate(0, -P.hop + P.bob);
    ctx.scale(P.sx, P.sy);
    ctx.translate(-FEET.x, -FEET.y);

    if (codex) {
      const [row, col] = P.cell;
      const { img, bottom } = codex.cells[row][col];
      const u = codex.unit;
      // segurado no ar, o quadro de pulo não deve subir
      const floor = P.sprite === 'held' ? bottom : codex.idle.y1 + 1;
      ctx.drawImage(bmp.cells[row][col], FEET.x - (img.width * u) / 2, FEET.y - floor * u, img.width * u, img.height * u);
      ctx.restore();
      drawIcon(P);
      return;
    }

    if (sprites) {
      const standing = P.sprite === 'idle' || P.sprite === 'look';
      const id = petPoses.resolve(sprites, standing && P.eye.open < 0.5 && sprites.blink ? 'blink' : P.sprite);
      const s = sprites[id];
      ctx.translate(FEET.x, FEET.y);
      if (P.flip) ctx.scale(-1, 1);
      ctx.drawImage(bmp[id], -s.w / 2, -s.h, s.w, s.h);
      ctx.restore();
      drawIcon(P);
      return;
    }

    // pernas (atrás do corpo)
    layout.legs.forEach((l, i) => {
      const lg = P.legs[i];
      const px = l.x + l.w / 2;
      const py = l.pivotY;
      ctx.save();
      ctx.translate(px + lg.swing, py);
      ctx.rotate(lg.rot);
      ctx.scale(1, 1 - 0.5 * lg.lift + lg.stretch);
      ctx.translate(-px, -py);
      ctx.drawImage(bmp['leg' + (i + 1)], l.x, l.y, l.w, l.h);
      ctx.restore();
    });

    const b = layout.body;
    ctx.drawImage(bmp.body, b.x, b.y, b.w, b.h);
    drawEyes(P);
    ctx.restore();

    drawIcon(P);
  }

  // ---------- loop ----------
  let pose = newPose();
  function step(dt) {
    S.t += dt;
    // velocidade do arraste: suaviza e zera se o mouse parou
    const dr = S.drag;
    if (dr.active) {
      if (S.t - dr.lastMove > 0.09) {
        dr.tvx = 0;
        dr.tvy = 0;
      }
      dr.vx = damp(dr.vx, dr.tvx, 16, dt);
      dr.vy = damp(dr.vy, dr.tvy, 16, dt);
    }
    if (S.mode !== 'idle' || dr.active || S.hover) S.lastActive = S.t;
    if (S.bubbleHideAt && S.t > S.bubbleHideAt) hideBubble();
    pose = buildPose(dt);
    if (codex) poseFromCodex(pose);
    applyOverlays(pose, dt);
    draw(pose);
  }

  let lastTs = 0;
  function frame(ts) {
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    step(dt);
    requestAnimationFrame(frame);
  }
  if (!TEST) requestAnimationFrame(frame);

  // ---------- balão ----------
  const ICONS = { done: '✔', attention: '!', info: '' };
  function showBubble(b) {
    bubbleText.textContent = b.text;
    bubbleIcon.textContent = ICONS[b.kind] || '';
    bubbleIcon.style.display = ICONS[b.kind] ? 'inline' : 'none';
    bubbleEl.className = b.kind;
    S.bubbleHideAt = b.sticky ? 0 : S.t + 8;
  }
  function hideBubble() {
    bubbleEl.classList.add('hidden');
    S.bubbleHideAt = 0;
    S.bubbleId = null;
  }

  function applyStatus(st) {
    const prevMode = S.mode;
    S.mode = st.mode || 'idle';
    if (S.mode !== 'idle' && prevMode === 'idle' && S.t - S.lastActive > SLEEP_AFTER) S.wake = 0;
    const b = st.bubble;
    if (b) {
      if (b.id !== S.bubbleId) {
        S.bubbleId = b.id;
        S.bubbleKind = b.kind;
        showBubble(b);
        if (b.kind === 'done') S.celebrate = 0;
        else if (b.kind === 'info') startHop(45, 0.45);
        else if (b.kind === 'attention') S.lastActive = S.t;
      }
    } else if (S.bubbleId) {
      hideBubble();
    }
  }
  api.onCursor((p) => {
    S.cursor = p;
    S.cursorAt = S.t;
  });
  api.onStatus(applyStatus);
  api.onConfig(async (c) => {
    cfg = c;
    await loadPet(c.pet).catch(() => {});
    if (cfg === c) rebuild();
  });
  applyStatus(init.status);

  // ---------- mouse: click-through, arraste, clique ----------
  let ignoring = true;
  function setIgnore(v) {
    if (v !== ignoring) {
      ignoring = v;
      api.setIgnore(v);
    }
  }
  function opaqueAt(x, y) {
    // balão
    if (!bubbleEl.classList.contains('hidden')) {
      const r = bubbleEl.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return 'bubble';
    }
    const r = canvas.getBoundingClientRect();
    const px = Math.floor((x - r.left) * dpr);
    const py = Math.floor((y - r.top) * dpr);
    if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) return null;
    try {
      return ctx.getImageData(px, py, 1, 1).data[3] > 24 ? 'mascot' : null;
    } catch (_) {
      return null;
    }
  }

  let press = null;
  window.addEventListener('pointermove', (e) => {
    S.cursor = { x: e.clientX, y: e.clientY };
    S.cursorAt = S.t;
    if (press && press.dragging) {
      const now = performance.now();
      const dt = (now - press.last.t) / 1000;
      if (dt > 0.004) {
        const vx = (e.screenX - press.last.x) / dt;
        const vy = (e.screenY - press.last.y) / dt;
        S.drag.tvx = vx;
        S.drag.tvy = vy;
        S.drag.lastMove = S.t;
        press.last = { x: e.screenX, y: e.screenY, t: now };
      }
      return;
    }
    if (press) {
      if (Math.hypot(e.screenX - press.start.x, e.screenY - press.start.y) > 4) {
        press.dragging = true;
        S.drag = { ...S.drag, active: true, vx: 0, vy: 0, tvx: 0, tvy: 0, lastMove: S.t, phase: 0 };
        canvas.classList.add('dragging');
        api.dragStart(press.grab);
        press.last = { x: e.screenX, y: e.screenY, t: performance.now() };
      }
      return;
    }
    const hit = opaqueAt(e.clientX, e.clientY);
    S.hover = hit === 'mascot';
    setIgnore(!hit);
  });
  document.documentElement.addEventListener('mouseleave', () => {
    S.cursor = null;
    S.hover = false;
  });
  window.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const hit = opaqueAt(e.clientX, e.clientY);
    if (!hit) return;
    if (hit === 'bubble') {
      api.poke();
      return;
    }
    press = { start: { x: e.screenX, y: e.screenY }, grab: { x: e.clientX, y: e.clientY }, t: performance.now(), dragging: false, last: null };
    canvas.setPointerCapture(e.pointerId);
    if (S.t - S.lastActive > SLEEP_AFTER) S.wake = 0;
    S.lastActive = S.t;
  });
  function release(e) {
    if (!press) return;
    const p = press;
    press = null;
    canvas.classList.remove('dragging');
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch (_) {}
    if (p.dragging) {
      S.drag.active = false;
      api.dragEnd();
      startHop(22, 0.3); // pulinho ao ser solto
    } else {
      S.poke = 0;
      startHop(30, 0.35);
      api.poke();
    }
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (opaqueAt(e.clientX, e.clientY)) api.contextMenu();
  });
  window.addEventListener('resize', () => {
    if ((window.devicePixelRatio || 1) !== dpr) rebuild();
  });

  // ---------- gancho para testes (renderer ?test) ----------
  window.mascotDebug = {
    advance(sec, fps = 60) {
      const n = Math.round(sec * fps);
      for (let i = 0; i < n; i++) step(1 / fps);
    },
    setStatus: applyStatus,
    setDrag(vx, vy) {
      S.drag.active = true;
      S.drag.vx = S.drag.tvx = vx;
      S.drag.vy = S.drag.tvy = vy;
      S.drag.lastMove = S.t + 999;
    },
    endDrag() {
      S.drag.active = false;
    },
    setCursor(x, y) {
      S.cursor = { x, y };
      S.cursorAt = S.t;
    },
    sleep() {
      S.lastActive = S.t - SLEEP_AFTER - 1;
    },
    state: S,
  };
  if (TEST) step(0.001);
})();

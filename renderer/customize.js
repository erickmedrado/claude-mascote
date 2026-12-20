'use strict';
(async () => {
  const api = window.petsApi;
  const $ = (id) => document.getElementById(id);
  const COLORS = ['#3b82f6', '#22c55e', '#a855f7', '#ec4899', '#ef4444', '#facc15', '#14b8a6', '#9ca3af', '#2b2b33'];
  const MAX_SHEET = 2048; // maior lado da folha ao recortar
  const MAX_CODEX = 4096; // a folha do Codex não é reduzida, para os quadros não saírem do lugar
  const MAX_POSE = 512; // maior lado de uma pose salva
  const { POSES, COLS, ROWS } = petPoses;

  let state = await api.list();
  const layout = state.layout;
  const parts = await petSprite.loadParts();
  let draft = null; // mascote em edição; null = original
  let frames = {}; // poses do mascote em edição, já carregadas: id -> imagem
  let codex = null; // folha do Codex do mascote em edição, já recortada em quadros
  let clickedPose = null; // pose que está sendo trocada

  // ---------- desenho ----------
  const loadFrames = async (poses) =>
    Object.fromEntries(await Promise.all(Object.entries(poses || {}).map(async ([id, src]) => [id, await petSprite.loadImage(src)])));

  function clear(canvas) {
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.imageSmoothingQuality = 'high';
    return g;
  }
  /** Imagem inteira, centralizada e encostada embaixo. */
  function drawFit(canvas, img) {
    const g = clear(canvas);
    const k = Math.min(canvas.width / img.width, canvas.height / img.height);
    g.drawImage(img, (canvas.width - img.width * k) / 2, canvas.height - img.height * k, img.width * k, img.height * k);
  }
  /** Mascote original, com a cor trocada se `color` vier preenchida. */
  function drawColored(canvas, color) {
    const g = clear(canvas);
    const b = layout.body;
    const k = Math.min(canvas.width / b.w, canvas.height / (layout.feet.y - b.y));
    g.setTransform(k, 0, 0, k, (canvas.width - b.w * k) / 2 - b.x * k, canvas.height - layout.feet.y * k);
    const part = (n) => (color ? petSprite.recolor(parts[n], color) : parts[n]);
    layout.legs.forEach((l, i) => g.drawImage(part('leg' + (i + 1)), l.x, l.y, l.w, l.h));
    g.drawImage(part('body'), b.x, b.y, b.w, b.h);
    const e = layout.eye;
    g.fillStyle = petSprite.eyeColor(color);
    for (const cx of [e.cxLeft, e.cxRight]) g.fillRect(cx - e.w / 2, e.cy - e.h / 2, e.w, e.h);
  }

  // prévia dos sprites: passa por todas as situações, uma de cada vez
  const SCENES = [
    { label: 'Parado', codex: 'idle', secs: 2.4, at: (t) => (t > 0.8 && t < 1 ? 'blink' : t > 1.4 ? 'look' : 'idle') },
    { label: 'Trabalhando', codex: 'work', secs: 2, at: (t) => (Math.floor(t * 4.4) % 2 ? 'work2' : 'work1') },
    { label: 'Chamando você', codex: 'wave', secs: 2, at: () => 'attention', hop: 1.7 },
    { label: 'Terminou', codex: 'jump', secs: 1.65, at: () => 'happy', hop: 1.8 },
    { label: 'Correndo', codex: 'runRight', secs: 2.2, at: (t) => ['run1', 'run2', 'run3', 'run2'][Math.floor(t * 9) % 4] },
    { label: 'Pendurado', codex: 'held', secs: 1.4, at: () => 'held' },
    { label: 'Dormindo', codex: 'sleep', secs: 1.8, at: () => 'sleep' },
  ];
  const LOOK_SCENE = { label: 'Olhando em volta', codex: 'look', secs: 2.4 };
  function playPreview(ms) {
    requestAnimationFrame(playPreview);
    if (!draft || draft.kind !== 'sprites' || !(codex || frames.idle)) return;
    const scenes = codex && petCodex.canLook(codex.counts) ? [SCENES[0], LOOK_SCENE, ...SCENES.slice(1)] : SCENES;
    let t = (ms / 1000) % scenes.reduce((s, c) => s + c.secs, 0);
    const scene = scenes.find((c) => (t < c.secs ? true : ((t -= c.secs), false))) || scenes[0];
    if ($('preview-label').textContent !== scene.label) $('preview-label').textContent = scene.label;
    if (codex) return drawCodex($('preview'), petCodex.frame(codex.counts, scene.codex, t, Math.floor((t / scene.secs) * 16)));
    const canvas = $('preview');
    const g = clear(canvas);
    const k = (petSprite.spriteScale(frames, layout) * canvas.height) / 1000;
    const img = frames[petPoses.resolve(frames, scene.at(t))];
    const hop = scene.hop ? Math.abs(Math.sin(t * scene.hop * Math.PI)) * 24 : 0;
    g.drawImage(img, (canvas.width - img.width * k) / 2, canvas.height - img.height * k - hop, img.width * k, img.height * k);
  }

  function drawCodex(canvas, [row, col]) {
    const g = clear(canvas);
    const { img } = codex.cells[row][col];
    const k = (petCodex.scale(codex, layout) * canvas.height) / 1000;
    const floor = codex.idle.y1 + 1;
    g.drawImage(img, (canvas.width - img.width * k) / 2, canvas.height - floor * k, img.width * k, img.height * k);
  }

  function renderPreview() {
    const sprites = draft && draft.kind === 'sprites';
    if (sprites && (codex || frames.idle)) return; // a animação cuida
    $('preview-label').textContent = sprites ? 'Envie os sprites para ver a animação' : '';
    if (sprites) clear($('preview'));
    else drawColored($('preview'), draft && draft.color);
  }

  function renderPoses() {
    $('poses').hidden = $('poses-hint').hidden = !!codex; // a folha do Codex já vem completa
    $('poses').replaceChildren(
      ...POSES.map((pose, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = frames[pose.id] ? 'pose' : 'pose missing';
        b.setAttribute('aria-label', `${pose.label}: ${frames[pose.id] ? 'trocar' : 'enviar'} pose`);
        const c = document.createElement('canvas');
        c.width = 176;
        c.height = 132;
        if (frames[pose.id]) drawFit(c, frames[pose.id]);
        b.append(c, `${i + 1}. ${pose.label}`);
        b.onclick = () => {
          clickedPose = pose.id;
          $('pose-file').value = '';
          $('pose-file').click();
        };
        return b;
      })
    );
  }

  // ---------- sprites enviados ----------
  function newCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    return [c, g];
  }
  function toPixels(img, max) {
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const [c, g] = newCanvas(img.width * k, img.height * k);
    g.drawImage(img, 0, 0, c.width, c.height);
    return g.getImageData(0, 0, c.width, c.height);
  }
  function toPng(pixels, k) {
    const [full, g] = newCanvas(pixels.width, pixels.height);
    g.putImageData(new ImageData(pixels.data, pixels.width, pixels.height), 0, 0);
    const [c, out] = newCanvas(pixels.width * k, pixels.height * k);
    out.drawImage(full, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }
  async function openFile(file, use) {
    const url = URL.createObjectURL(file);
    try {
      return use(await petSprite.loadImage(url));
    } catch (_) {
      throw new Error(`Não consegui abrir "${file.name}". Use PNG, WebP ou JPG.`);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const readFile = (file, max = MAX_SHEET) => openFile(file, (img) => toPixels(img, max));
  const isCodexSheet = (file) => openFile(file, (img) => petCodex.detect(img.width, img.height) > 0);
  function cutBackground(pixels, file) {
    if (!petSheet.removeBackground(pixels)) {
      throw new Error(`O fundo de "${file.name}" não é liso. Peça um fundo de uma cor só, sem cenário nem xadrez.`);
    }
  }
  const meanArea = (list) => list.reduce((s, p) => s + petSheet.area(p), 0) / list.length;

  async function setPoses(target, poses) {
    const loaded = await loadFrames(poses);
    if (draft !== target) return; // abriram outro mascote enquanto recortava
    draft.poses = poses;
    draft.sheet = null;
    frames = loaded;
    codex = null;
    renderForm();
  }

  /** Folha de pet do Codex: guardada inteira, com todos os quadros. */
  async function setCodexSheet(target, file) {
    const pixels = await readFile(file, MAX_CODEX);
    cutBackground(pixels, file);
    const sheet = toPng(pixels, 1);
    const sliced = petCodex.slice(await petSprite.loadImage(sheet));
    if (draft !== target) return '';
    draft.sheet = sheet;
    codex = sliced;
    renderForm();
    const total = sliced.counts.reduce((a, b) => a + b, 0);
    return `Folha do Codex reconhecida: ${total} quadros${petCodex.canLook(sliced.counts) ? ', com o olhar em 16 direções' : ''}.`;
  }

  /** Uma folha com várias poses, ou vários arquivos em ordem de nome. */
  async function addSheets(target, fileList) {
    const files = [...fileList].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
    if (files.length === 1 && (await isCodexSheet(files[0]))) return setCodexSheet(target, files[0]);
    const found = [];
    let firstArea = 0;
    for (const file of files) {
      const pixels = await readFile(file);
      cutBackground(pixels, file);
      const list = petSheet.split(pixels, COLS, ROWS);
      const real = list.filter(Boolean);
      if (!real.length) throw new Error(`Não achei nenhum desenho em "${file.name}".`);
      // arquivos com resoluções diferentes: iguala o tamanho do personagem pelo primeiro
      firstArea = firstArea || meanArea(real);
      const k = Math.sqrt(firstArea / meanArea(real));
      for (const p of list) found.push(p && { pixels: p, k });
    }
    const used = found.slice(0, POSES.length);
    const biggest = Math.max(...used.filter(Boolean).map((f) => Math.max(f.pixels.width, f.pixels.height) * f.k));
    const shrink = Math.min(1, MAX_POSE / biggest);
    const poses = used.length > 1 ? {} : { ...target.poses }; // uma pose só não apaga as outras
    used.forEach((f, i) => {
      if (f) poses[POSES[i].id] = toPng(f.pixels, f.k * shrink);
    });
    await setPoses(target, poses);
    const n = found.filter(Boolean).length;
    if (n === POSES.length) return 'As 12 poses foram recortadas. Confira se cada uma está no lugar certo.';
    if (n > POSES.length) return `Achei ${n} desenhos e usei os 12 primeiros. Confira se cada um está no lugar certo.`;
    return `Achei ${n} de 12 poses. Confira abaixo e complete as que faltam, se quiser.`;
  }

  async function replacePose(target, id, file) {
    const pixels = await readFile(file);
    cutBackground(pixels, file);
    const pose = petSheet.trim(pixels);
    if (!pose) throw new Error(`Não achei nenhum desenho em "${file.name}".`);
    let k = Math.min(1, MAX_POSE / Math.max(pose.width, pose.height));
    const others = Object.keys(frames).filter((o) => o !== id);
    const ref = frames[others.includes('idle') ? 'idle' : others[0]];
    if (ref) k = Math.sqrt(petSheet.area(toPixels(ref, Infinity)) / petSheet.area(pose)); // mesmo tamanho das outras
    await setPoses(target, { ...target.poses, [id]: toPng(pose, k) });
    return '';
  }

  async function upload(work) {
    const target = draft;
    $('error').textContent = '';
    $('notice').textContent = 'Recortando…';
    await new Promise((r) => setTimeout(r, 30)); // deixa o aviso aparecer antes do trabalho pesado
    let notice = '';
    try {
      notice = await work(target);
    } catch (err) {
      if (draft === target) showError(err.message);
    }
    if (draft === target) $('notice').textContent = notice;
  }

  // ---------- tela ----------
  function showError(text) {
    $('error').textContent = text;
    $('error').scrollIntoView({ block: 'nearest' });
  }

  function renderList() {
    const box = $('pets');
    box.replaceChildren(
      ...[null, ...state.pets].map((pet) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'pet';
        b.setAttribute('aria-pressed', String((pet ? pet.id : null) === state.current));
        const c = document.createElement('canvas');
        c.width = 88;
        c.height = 66;
        if (pet && pet.kind === 'sprites') petSprite.loadImage(pet.poses.idle).then((img) => drawFit(c, img), () => {});
        else if (pet && pet.kind === 'sheet') drawSheetThumb(c, pet.sheet).catch(() => {});
        else drawColored(c, pet && pet.color);
        const name = document.createElement('span');
        name.textContent = pet ? pet.name : 'Original';
        b.append(c, name);
        b.onclick = async () => {
          update(await api.use(pet ? pet.id : null));
        };
        return b;
      })
    );
  }

  async function drawSheetThumb(canvas, sheet) {
    const { cells, idle } = petCodex.slice(await petSprite.loadImage(sheet));
    const w = idle.x1 - idle.x0 + 1;
    const h = idle.y1 - idle.y0 + 1;
    const [c, g] = newCanvas(w, h);
    g.drawImage(cells[0][0].img, -idle.x0, -idle.y0);
    drawFit(canvas, c);
  }

  function renderForm() {
    $('form').hidden = !draft;
    $('original-note').hidden = !!draft;
    $('error').textContent = '';
    if (draft) {
      const isSprites = draft.kind === 'sprites';
      $('name').value = draft.name;
      document.querySelector(`input[name="kind"][value="${draft.kind}"]`).checked = true;
      $('color-box').hidden = isSprites;
      $('sprites-box').hidden = !isSprites;
      if (isSprites) renderPoses();
      $('color').value = draft.color;
      for (const s of $('swatches').children) s.setAttribute('aria-pressed', String(s.dataset.color === draft.color));
      $('remove').hidden = !draft.id;
    }
    renderPreview();
  }

  async function edit(pet) {
    // para quem edita, a folha do Codex também é "usar meus sprites"
    const next = pet && { color: COLORS[0], poses: {}, sheet: null, ...pet, kind: pet.kind === 'color' ? 'color' : 'sprites' };
    draft = next;
    frames = {};
    codex = null;
    $('file').value = '';
    $('description').value = '';
    $('notice').textContent = '';
    renderForm();
    if (!pet || next.kind === 'color') return;
    const loaded = await loadFrames(pet.poses).catch(() => ({}));
    const sliced = pet.sheet ? await petSprite.loadImage(pet.sheet).then(petCodex.slice).catch(() => null) : null;
    if (draft !== next) return; // já abriram outro
    frames = loaded;
    codex = sliced;
    renderForm();
  }

  function update(next) {
    if (next.error) {
      showError(next.error);
      return;
    }
    state = next;
    renderList();
    edit(state.pets.find((p) => p.id === state.current) || null);
  }

  for (const color of COLORS) {
    const s = document.createElement('button');
    s.type = 'button';
    s.className = 'swatch';
    s.dataset.color = color;
    s.style.backgroundColor = color;
    s.setAttribute('aria-label', 'Cor ' + color);
    s.onclick = () => {
      draft.color = color;
      renderForm();
    };
    $('swatches').append(s);
  }
  $('name').oninput = () => (draft.name = $('name').value);
  $('color').oninput = () => {
    draft.color = $('color').value;
    renderForm();
  };
  for (const r of document.querySelectorAll('input[name="kind"]')) {
    r.onchange = () => {
      draft.kind = r.value;
      renderForm();
    };
  }
  $('file').onchange = () => {
    const files = [...$('file').files];
    $('file').value = ''; // permite escolher o mesmo arquivo de novo
    if (files.length) upload((target) => addSheets(target, files));
  };
  $('pose-file').onchange = () => {
    const file = $('pose-file').files[0];
    const id = clickedPose;
    if (file) upload((target) => replacePose(target, id, file));
  };
  let copied = 0;
  $('copy').onclick = async () => {
    await api.copyText(petPoses.buildPrompt($('description').value));
    $('copy').textContent = 'Prompt copiado!';
    clearTimeout(copied);
    copied = setTimeout(() => ($('copy').textContent = 'Copiar prompt para o ChatGPT'), 2500);
  };
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    $('drop').classList.toggle('over', $('drop').contains(e.target));
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    $('drop').classList.remove('over');
    const files = [...e.dataTransfer.files];
    if (files.length && draft && draft.kind === 'sprites') upload((target) => addSheets(target, files));
  });
  $('new').onclick = () => {
    for (const b of $('pets').children) b.setAttribute('aria-pressed', 'false');
    edit({ name: '', kind: 'color' });
    $('name').focus();
  };
  $('folder').onclick = () => api.openFolder();
  $('remove').onclick = async () => update(await api.remove(draft.id));
  $('form').onsubmit = async (e) => {
    e.preventDefault();
    const { id, name, color, poses, sheet } = draft;
    const kind = draft.kind === 'sprites' && sheet ? 'sheet' : draft.kind;
    update(await api.save({ id, name, kind, color, poses, sheet }));
  };

  update(state);
  requestAnimationFrame(playPreview);
})();

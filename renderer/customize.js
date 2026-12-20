'use strict';
(async () => {
  const api = window.petsApi;
  const $ = (id) => document.getElementById(id);
  const COLORS = ['#3b82f6', '#22c55e', '#a855f7', '#ec4899', '#ef4444', '#facc15', '#14b8a6', '#9ca3af', '#2b2b33'];
  const MAX_SIDE = 4096; // maior lado da folha enviada

  let state = await api.list();
  const layout = state.layout;
  const parts = await petSprite.loadParts();
  let draft = null; // mascote em edição; null = original
  let frames = null; // folha do mascote em edição, já recortada em quadros

  // ---------- desenho ----------
  const cutFrames = async (sheet) => petCodex.slice(await petSprite.loadImage(sheet));

  function clear(canvas) {
    const g = canvas.getContext('2d', { willReadFrequently: true }); // não some se o processo de vídeo reiniciar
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

  // prévia da folha: passa por todas as animações, uma de cada vez
  const SCENES = [
    { label: 'Parado', anim: 'idle', secs: 2.4 },
    { label: 'Seguindo o cursor', anim: 'look', secs: 2.4 },
    { label: 'Trabalhando', anim: 'work', secs: 4.6 },
    { label: 'Chamando você', anim: 'wave', secs: 2 },
    { label: 'Terminou', anim: 'jump', secs: 1.65 },
    { label: 'Correndo', anim: 'runRight', secs: 1.6 },
    { label: 'Correndo', anim: 'runLeft', secs: 1.6 },
    { label: 'Pendurado', anim: 'held', secs: 1.4 },
    { label: 'Dormindo', anim: 'sleep', secs: 1.8 },
  ];
  function playPreview(ms) {
    requestAnimationFrame(playPreview);
    if (!draft || draft.kind !== 'sheet' || !frames) return;
    const scenes = SCENES.filter((c) => c.anim !== 'look' || petCodex.canLook(frames.counts));
    let t = (ms / 1000) % scenes.reduce((s, c) => s + c.secs, 0);
    const scene = scenes.find((c) => (t < c.secs ? true : ((t -= c.secs), false))) || scenes[0];
    if ($('preview-label').textContent !== scene.label) $('preview-label').textContent = scene.label;
    const [row, col] = petCodex.frame(frames.counts, scene.anim, t, Math.floor((t / scene.secs) * 16));
    const { img } = frames.cells[row][col];
    const canvas = $('preview');
    const k = (petCodex.scale(frames, layout) * canvas.height) / 1000;
    clear(canvas).drawImage(img, (canvas.width - img.width * k) / 2, canvas.height - frames.floor * k, img.width * k, img.height * k);
  }

  function renderPreview() {
    const isSheet = draft && draft.kind === 'sheet';
    if (isSheet && frames) return; // a animação cuida
    $('preview-label').textContent = isSheet ? 'Envie a folha de sprites para ver a animação' : '';
    if (isSheet) clear($('preview'));
    else drawColored($('preview'), draft && draft.color);
  }

  // ---------- folha enviada ----------
  function newCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    return [c, g];
  }
  function toCanvas({ data, width, height }) {
    const [c, g] = newCanvas(width, height);
    g.putImageData(new ImageData(data, width, height), 0, 0);
    return c;
  }
  async function readFile(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await petSprite.loadImage(url);
      const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
      const [c, g] = newCanvas(img.width * k, img.height * k);
      g.drawImage(img, 0, 0, c.width, c.height);
      return g.getImageData(0, 0, c.width, c.height);
    } catch (_) {
      throw new Error(`Não consegui abrir "${file.name}". Use PNG, WebP ou JPG.`);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /** Tira o fundo e, se os desenhos não estiverem certinhos na grade, realinha todos. */
  async function addSheet(target, files) {
    if (files.length > 1) throw new Error('Envie uma imagem só, com a folha completa.');
    const pixels = await readFile(files[0]);
    if (!petSheet.removeBackground(pixels)) throw new Error('O fundo da folha não é liso. Peça um fundo de uma cor só, sem cenário nem xadrez.');
    let canvas;
    if (petCodex.onGrid(pixels)) canvas = toCanvas(pixels);
    else {
      const { width, height, items } = petCodex.arrange(petSheet.split(pixels, 8, pixels.height / pixels.width > 1.35 ? 11 : 9));
      const [c, g] = newCanvas(width, height);
      for (const { sprite, x, y, w, h } of items) g.drawImage(toCanvas(sprite), x, y, w, h);
      canvas = c;
    }
    const sheet = canvas.toDataURL('image/png');
    const cut = await cutFrames(sheet);
    if (draft !== target) return ''; // abriram outro mascote enquanto recortava
    draft.sheet = sheet;
    frames = cut;
    renderForm();
    const total = cut.counts.reduce((a, b) => a + b, 0);
    return petCodex.canLook(cut.counts)
      ? `Folha pronta: ${total} quadros, com o olhar seguindo o cursor.`
      : `Folha pronta: ${total} quadros. Sem as 2 últimas linhas completas (8 quadros cada), ele não segue o cursor.`;
  }

  async function upload(files) {
    const target = draft;
    $('error').textContent = '';
    $('notice').textContent = 'Preparando a folha…';
    await new Promise((r) => setTimeout(r, 30)); // deixa o aviso aparecer antes do trabalho pesado
    let notice = '';
    try {
      notice = await addSheet(target, files);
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
        if (pet && pet.sheet) drawSheetThumb(c, pet.sheet).catch(() => {});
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
    const { cells, idle } = await cutFrames(sheet);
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
      const isSheet = draft.kind === 'sheet';
      $('name').value = draft.name;
      document.querySelector(`input[name="kind"][value="${draft.kind}"]`).checked = true;
      $('color-box').hidden = isSheet;
      $('sheet-box').hidden = !isSheet;
      $('color').value = draft.color;
      for (const s of $('swatches').children) s.setAttribute('aria-pressed', String(s.dataset.color === draft.color));
      $('remove').hidden = !draft.id;
    }
    renderPreview();
  }

  async function edit(pet) {
    const next = pet && { color: COLORS[0], sheet: null, ...pet };
    draft = next;
    frames = null;
    $('file').value = '';
    $('description').value = '';
    $('notice').textContent = pet && pet.id && pet.kind === 'sheet' && !pet.sheet ? 'Este mascote é do formato antigo, com poucas poses. Envie a folha completa e salve.' : '';
    renderForm();
    if (!pet || !pet.sheet) return;
    const cut = await cutFrames(pet.sheet).catch(() => null);
    if (draft !== next) return; // já abriram outro
    frames = cut;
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
    if (files.length) upload(files);
  };
  let copied = 0;
  $('copy').onclick = async () => {
    await api.copyText(petPrompt($('description').value));
    $('copy').textContent = 'Prompt copiado!';
    clearTimeout(copied);
    copied = setTimeout(() => ($('copy').textContent = 'Copiar prompt'), 2500);
  };
  $('example').onclick = async () => {
    const { error } = await api.saveExample();
    if (error) return showError(error);
    $('example').textContent = 'Salva em Downloads!';
    setTimeout(() => ($('example').textContent = 'Salvar folha de exemplo'), 2500);
  };
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    $('drop').classList.toggle('over', $('drop').contains(e.target));
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    $('drop').classList.remove('over');
    const files = [...e.dataTransfer.files];
    if (files.length && draft && draft.kind === 'sheet') upload(files);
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
    const { id, name, kind, color, sheet } = draft;
    update(await api.save({ id, name, kind, color, sheet }));
  };

  update(state);
  requestAnimationFrame(playPreview);
})();

'use strict';
(async () => {
  const api = window.petsApi;
  const $ = (id) => document.getElementById(id);
  const COLORS = ['#3b82f6', '#22c55e', '#a855f7', '#ec4899', '#ef4444', '#facc15', '#14b8a6', '#9ca3af', '#2b2b33'];
  const MAX_SIDE = 1024;

  let state = await api.list();
  const layout = state.layout;
  const parts = await petSprite.loadParts();
  let draft = null; // mascote em edição; null = original
  let picked = null; // imagem recém-escolhida, antes de remover o fundo

  // ---------- desenho ----------
  let drawing = 0;
  async function draw(canvas, pet) {
    const token = String(++drawing);
    canvas.dataset.token = token;
    const img = pet && pet.kind === 'image' ? pet.image && (await petSprite.loadImage(pet.image)) : null;
    if (canvas.dataset.token !== token) return; // já pediram outro desenho
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.imageSmoothingQuality = 'high';
    const b = layout.body;
    const boxH = layout.feet.y - b.y;
    if (pet && pet.kind === 'image') {
      if (!img) return;
      const k = Math.min(canvas.width / img.width, canvas.height / img.height);
      g.drawImage(img, (canvas.width - img.width * k) / 2, canvas.height - img.height * k, img.width * k, img.height * k);
      return;
    }
    const k = Math.min(canvas.width / b.w, canvas.height / boxH);
    g.setTransform(k, 0, 0, k, (canvas.width - b.w * k) / 2 - b.x * k, canvas.height - layout.feet.y * k);
    const part = (n) => (pet ? petSprite.recolor(parts[n], pet.color) : parts[n]);
    layout.legs.forEach((l, i) => g.drawImage(part('leg' + (i + 1)), l.x, l.y, l.w, l.h));
    g.drawImage(part('body'), b.x, b.y, b.w, b.h);
    const e = layout.eye;
    g.fillStyle = petSprite.eyeColor(pet && pet.color);
    for (const cx of [e.cxLeft, e.cxRight]) g.fillRect(cx - e.w / 2, e.cy - e.h / 2, e.w, e.h);
  }

  // ---------- imagem escolhida ----------
  function toCanvas(img) {
    const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k));
    c.height = Math.max(1, Math.round(img.height * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  const pixels = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height);
  const near = (p, i, ref, tol) => Math.max(Math.abs(p[i] - ref[0]), Math.abs(p[i + 1] - ref[1]), Math.abs(p[i + 2] - ref[2])) <= tol;

  /** Cor do fundo, se os quatro cantos forem opacos e parecidos; senão, null. */
  function flatBackground(c) {
    const { data: p, width: w, height: h } = pixels(c);
    const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((i) => i * 4);
    const ref = [...p.slice(0, 3)];
    return corners.every((i) => p[i + 3] > 250 && near(p, i, ref, 24)) ? ref : null;
  }

  /** Apaga o fundo a partir das bordas, sem tocar na mesma cor dentro do desenho. */
  function cutBackground(c, ref) {
    const data = pixels(c);
    const { data: p, width: w, height: h } = data;
    const seen = new Uint8Array(w * h);
    const stack = [];
    const visit = (x, y) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const n = y * w + x;
      if (seen[n] || !near(p, n * 4, ref, 36)) return;
      seen[n] = 1;
      p[n * 4 + 3] = 0;
      stack.push(n);
    };
    for (let x = 0; x < w; x++) visit(x, 0), visit(x, h - 1);
    for (let y = 0; y < h; y++) visit(0, y), visit(w - 1, y);
    while (stack.length) {
      const n = stack.pop();
      const x = n % w;
      const y = (n - x) / w;
      visit(x + 1, y), visit(x - 1, y), visit(x, y + 1), visit(x, y - 1);
    }
    const out = toCanvas(c);
    out.getContext('2d').putImageData(data, 0, 0);
    return out;
  }

  /** Corta as sobras transparentes, para os pés encostarem no chão. */
  function trim(c) {
    const { data: p, width: w, height: h } = pixels(c);
    let [x0, y0, x1, y1] = [w, h, -1, -1];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (p[(y * w + x) * 4 + 3] < 16) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
    if (x1 < 0) throw new Error('A imagem ficou vazia. Tente sem remover o fundo.');
    const out = document.createElement('canvas');
    out.width = x1 - x0 + 1;
    out.height = y1 - y0 + 1;
    out.getContext('2d').drawImage(c, -x0, -y0);
    return out;
  }

  function applyPicked() {
    draft.image = null;
    try {
      const cut = $('cut').checked && picked.background;
      draft.image = trim(cut ? cutBackground(picked.canvas, picked.background) : picked.canvas).toDataURL('image/png');
      $('error').textContent = '';
    } catch (err) {
      $('error').textContent = err.message;
    }
    return draw($('preview'), draft);
  }

  async function pickFile(file) {
    if (!file || !draft) return;
    const url = URL.createObjectURL(file);
    try {
      const canvas = toCanvas(await petSprite.loadImage(url));
      picked = { canvas, background: flatBackground(canvas) };
      $('cut').disabled = !picked.background;
      $('cut').checked = !!picked.background;
      $('drop-text').textContent = file.name;
      await applyPicked();
    } catch (_) {
      $('error').textContent = 'Não consegui abrir esse arquivo. Use PNG, WebP, JPG ou GIF.';
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // ---------- tela ----------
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
        draw(c, pet).catch(() => {});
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

  function renderForm() {
    $('form').hidden = !draft;
    $('original-note').hidden = !!draft;
    $('error').textContent = '';
    if (draft) {
      const isImage = draft.kind === 'image';
      $('name').value = draft.name;
      document.querySelector(`input[name="kind"][value="${draft.kind}"]`).checked = true;
      $('color-box').hidden = isImage;
      $('image-box').hidden = !isImage;
      $('color').value = draft.color;
      for (const s of $('swatches').children) s.setAttribute('aria-pressed', String(s.dataset.color === draft.color));
      $('remove').hidden = !draft.id;
    }
    draw($('preview'), draft).catch(() => {});
  }

  function edit(pet) {
    draft = pet && { color: COLORS[0], image: null, ...pet };
    picked = null;
    $('file').value = '';
    $('cut').checked = false;
    $('cut').disabled = true;
    $('drop-text').textContent =
      pet && pet.image ? 'Arraste outra imagem para cá ou clique para trocar' : 'Arraste uma imagem para cá ou clique para escolher';
    renderForm();
  }

  function update(next) {
    if (next.error) {
      $('error').textContent = next.error;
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
  $('file').onchange = () => pickFile($('file').files[0]);
  $('cut').onchange = applyPicked;
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    $('drop').classList.toggle('over', $('drop').contains(e.target));
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    $('drop').classList.remove('over');
    if (draft && draft.kind === 'image') pickFile(e.dataTransfer.files[0]);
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
    update(await api.save(draft));
  };

  update(state);
})();

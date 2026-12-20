'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, dialog, shell, clipboard } = require('electron');
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { Tracker, SAY } = require('./state');
const pets = require('./pets');

const PORT = Number(process.env.MASCOTE_PORT) || 47615;
const SPRITE_W = 120; // largura do corpo (px CSS) no tamanho "Médio"
const BODY_UNITS = 1107; // largura do corpo no sprite original (layout.json)
const CANVAS_UNITS_H = 1112; // altura da área de desenho, em unidades do sprite
const WIN_W = 300;
const BUBBLE_AREA = 150;
// sem aspas: o Electron já as coloca ao gravar a linha de comando no Windows
const LOGIN_ARGS = [app.getAppPath()];
const SIZES = { Pequeno: 0.8, Médio: 1, Grande: 1.4 };

const layout = JSON.parse(fs.readFileSync(path.join(__dirname, 'assets', 'layout.json'), 'utf8'));

let win = null;
let tray = null;
let customWin = null;
let lookAround = false; // o mascote em uso veio de uma folha de sprites
let settings = { x: null, y: null, scale: 1, notifications: true, alwaysOnTop: true, hidden: false, pet: null };
let dragging = null;
let dragTimer = null;
let saveTimer = null;

const tracker = new Tracker();

// ---------- configurações ----------
function loadSettings() {
  // o segundo é de quando o projeto se chamava Claude Mascote
  const files = [pets.settingsFile(), path.join(app.getPath('appData'), 'claude-mascote', 'settings.json')];
  for (const file of files) {
    try {
      settings = { ...settings, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
      return;
    } catch (_) {
      /* primeira execução */
    }
  }
}
function writeSettings() {
  clearTimeout(saveTimer);
  try {
    fs.mkdirSync(pets.home(), { recursive: true });
    fs.writeFileSync(pets.settingsFile(), JSON.stringify(settings, null, 2));
  } catch (_) {}
}
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeSettings, 300);
}

function geometry() {
  const k = (SPRITE_W * settings.scale) / BODY_UNITS;
  const canvasH = Math.ceil(CANVAS_UNITS_H * k);
  const canvasW = Math.ceil(BODY_UNITS * k * 1.35);
  return { k, canvasW, canvasH, winW: WIN_W, winH: BUBBLE_AREA + canvasH, bubbleArea: BUBBLE_AREA };
}

function config() {
  const pet = settings.pet && pets.getPet(settings.pet);
  lookAround = !!pet && pet.kind === 'sheet';
  return { scale: settings.scale, notifications: settings.notifications, pet, ...geometry() };
}

function defaultPosition(g) {
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - g.winW - 30, y: wa.y + wa.height - g.winH - 10 };
}

function visibleOnSomeDisplay(x, y, w, h) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  return screen.getAllDisplays().some((d) => {
    const b = d.workArea;
    return cx >= b.x && cx <= b.x + b.width && cy >= b.y && cy <= b.y + b.height;
  });
}

// ---------- janela ----------
function createWindow() {
  const g = geometry();
  let { x, y } = settings;
  if (x == null || y == null || !visibleOnSomeDisplay(x, y, g.winW, g.winH)) ({ x, y } = defaultPosition(g));

  win = new BrowserWindow({
    x,
    y,
    width: g.winW,
    height: g.winH,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: settings.alwaysOnTop,
    focusable: process.env.MASCOTE_FOCUSABLE === '1',
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (settings.alwaysOnTop) win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    if (!settings.hidden) win.showInactive();
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // se a página do mascote travar e fechar, abre de novo
  win.webContents.on('render-process-gone', (_e, d) => {
    if (d.reason !== 'clean-exit') setTimeout(() => win && win.reload(), 1000);
  });
  if (process.env.MASCOTE_DEBUG) {
    win.webContents.on('console-message', (e) => console.log('[renderer]', e.message));
    win.webContents.on('render-process-gone', (_e, d) => console.log('[renderer] gone', d.reason));
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('closed', () => (win = null));
}

function applyScale(scale) {
  settings.scale = scale;
  if (!win) return saveSettings();
  const old = win.getBounds();
  const g = geometry();
  // mantém o centro-inferior da janela no mesmo lugar
  const x = Math.round(old.x + old.width / 2 - g.winW / 2);
  const y = Math.round(old.y + old.height - g.winH);
  win.setBounds({ x, y, width: g.winW, height: g.winH });
  settings.x = x;
  settings.y = y;
  saveSettings();
  win.webContents.send('config', config());
}

function selectPet(id) {
  settings.pet = id && pets.getPet(id) ? id : null;
  saveSettings();
  if (win) win.webContents.send('config', config());
}

// ---------- janela de personalização ----------
function openCustomize() {
  if (customWin) return customWin.focus();
  customWin = new BrowserWindow({
    width: 860,
    height: 780,
    minWidth: 700,
    minHeight: 560,
    title: 'Personalizar mascote',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: '#fff5e6',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload-customize.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  customWin.removeMenu();
  customWin.loadFile(path.join(__dirname, 'renderer', 'customize.html'));
  customWin.once('ready-to-show', () => customWin.show());
  customWin.webContents.on('will-navigate', (e) => e.preventDefault()); // imagem solta fora da área
  customWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  customWin.on('closed', () => (customWin = null));
}

const petsState = () => ({ pets: pets.listPets(), current: settings.pet, layout });
ipcMain.handle('pets-list', petsState);
ipcMain.handle('pets-use', (_e, id) => {
  selectPet(id);
  return petsState();
});
ipcMain.handle('pets-save', (_e, pet) => {
  try {
    const saved = pets.savePet(pet);
    selectPet(saved.id);
    return { ...petsState(), saved: saved.id };
  } catch (err) {
    return { error: err.message };
  }
});
ipcMain.handle('pets-remove', async (_e, id) => {
  const pet = pets.getPet(id);
  if (!pet) return petsState();
  const { response } = await dialog.showMessageBox(customWin, {
    type: 'question',
    message: `Excluir "${pet.name}"?`,
    detail: 'O mascote vai para a Lixeira do computador.',
    buttons: ['Excluir', 'Cancelar'],
    defaultId: 1,
    cancelId: 1,
  });
  if (response === 0) {
    try {
      await shell.trashItem(pets.petDir(id));
    } catch (_) {
      return { error: 'Não consegui excluir o mascote.' };
    }
    if (settings.pet === id) selectPet(null);
  }
  return petsState();
});
ipcMain.handle('copy-text', (_e, text) => clipboard.writeText(String(text).slice(0, 10000)));
// põe a folha de exemplo em Downloads e mostra o arquivo, pronto para arrastar para o ChatGPT
ipcMain.handle('save-example', () => {
  const file = path.join(app.getPath('downloads'), 'claude-pet-folha-de-exemplo.png');
  try {
    fs.copyFileSync(path.join(__dirname, 'assets', 'exemplo-clawd.png'), file);
  } catch (_) {
    return { error: 'Não consegui salvar a folha de exemplo em Downloads.' };
  }
  shell.showItemInFolder(file);
  return {};
});
ipcMain.on('pets-folder', () => {
  fs.mkdirSync(pets.petsDir(), { recursive: true });
  shell.openPath(pets.petsDir());
});

function sendStatus() {
  if (!win || win.isDestroyed()) return;
  const snap = tracker.snapshot();
  if (!settings.notifications) snap.bubble = null;
  win.webContents.send('status', snap);
}
tracker.on('change', sendStatus);
setInterval(() => tracker.tick(), 500);

// ---------- servidor local (recebe os hooks do Claude Code) ----------
function startServer() {
  const server = http.createServer((req, res) => {
    const reply = (code, body) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.headers.origin) return reply(403, { error: 'forbidden' }); // bloqueia páginas web
    if (req.method === 'GET' && req.url === '/health') return reply(200, { ok: true, app: 'claude-pet' });
    if (req.method !== 'POST' || (req.url !== '/event' && req.url !== '/bubble')) return reply(404, { error: 'not found' });
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return reply(415, { error: 'json only' });

    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 32 * 1024) {
        reply(413, { error: 'too large' });
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (res.writableEnded) return;
      try {
        const ev = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (req.url === '/bubble') tracker.handle({ ...ev, event: 'Custom' });
        else tracker.handle(ev);
        reply(200, { ok: true });
      } catch (_) {
        reply(400, { error: 'bad json' });
      }
    });
  });
  server.on('error', (err) => {
    console.error('[mascote] servidor local indisponível:', err.code || err.message);
  });
  server.listen(PORT, '127.0.0.1');
}

// ---------- arrastar a janela ----------
// grab = ponto da janela onde o botão foi apertado. Medir pelo cursor aqui deixaria o
// mascote para trás num puxão rápido, porque o mouse já andou quando o arraste começa.
function startDrag(grab) {
  if (!win) return;
  const b = win.getBounds();
  if (!grab || !Number.isFinite(grab.x) || !Number.isFinite(grab.y)) {
    const cur = screen.getCursorScreenPoint();
    grab = { x: cur.x - b.x, y: cur.y - b.y };
  }
  dragging = { dx: grab.x, dy: grab.y, w: b.width, h: b.height };
  clearInterval(dragTimer);
  dragTimer = setInterval(() => {
    if (!dragging || !win) return;
    const p = screen.getCursorScreenPoint();
    win.setBounds({ x: Math.round(p.x - dragging.dx), y: Math.round(p.y - dragging.dy), width: dragging.w, height: dragging.h });
  }, 8);
}
function endDrag() {
  clearInterval(dragTimer);
  dragTimer = null;
  dragging = null;
  if (win) {
    const b = win.getBounds();
    settings.x = b.x;
    settings.y = b.y;
    saveSettings();
  }
}

// ---------- olhar para o cursor ----------
// A janela só percebe o mouse quando ele passa por cima dela. Os mascotes que olham em todas as
// direções precisam saber dele em volta também; a posição só vai para a própria janela.
// Só acompanha o mouse quando ele chega perto; longe, o pet volta às olhadas normais.
const LOOK_RADIUS = 320;
let lastCursor = null;
let cursorNear = false;
setInterval(() => {
  if (!lookAround || !win || win.isDestroyed() || !win.isVisible() || dragging) return;
  const p = screen.getCursorScreenPoint();
  if (lastCursor && p.x === lastCursor.x && p.y === lastCursor.y) return;
  lastCursor = p;
  const b = win.getBounds();
  const at = { x: p.x - b.x, y: p.y - b.y };
  const near = Math.hypot(at.x - b.width / 2, at.y - b.height / 2) < LOOK_RADIUS;
  if (near) win.webContents.send('cursor', at);
  else if (cursorNear) win.webContents.send('cursor', null);
  cursorNear = near;
}, 50);

// ---------- menus ----------
function toggleHidden() {
  if (!win) return;
  if (win.isVisible()) {
    win.hide();
    settings.hidden = true;
  } else {
    win.showInactive();
    settings.hidden = false;
  }
  saveSettings();
}

function restart() {
  settings.hidden = false; // quem reinicia quer ver o mascote
  writeSettings();
  app.relaunch();
  app.quit();
}

function buildMenu() {
  const sizeItems = Object.entries(SIZES).map(([label, value]) => ({
    label,
    type: 'radio',
    checked: Math.abs(settings.scale - value) < 0.01,
    click: () => applyScale(value),
  }));
  const demo = (label, mode, kind, text) => ({
    label,
    click: () => {
      if (!win) return;
      win.webContents.send('status', {
        mode,
        bubble: text ? { id: `demo${Date.now()}`, text, kind, sticky: kind === 'attention' } : null,
        sessions: 1,
      });
      setTimeout(sendStatus, 5000);
    },
  });
  const petItem = (label, id) => ({ label, type: 'radio', checked: current === id, click: () => selectPet(id) });
  const saved = pets.listPets();
  const current = saved.some((p) => p.id === settings.pet) ? settings.pet : null;
  return Menu.buildFromTemplate([
    { label: 'Claude Pet', enabled: false },
    { type: 'separator' },
    {
      label: 'Mascote',
      submenu: [
        petItem('Original', null),
        ...saved.map((p) => petItem(p.name.replace(/&/g, '&&'), p.id)),
        { type: 'separator' },
        { label: 'Personalizar…', click: openCustomize },
      ],
    },
    { label: 'Tamanho', submenu: sizeItems },
    {
      label: 'Balões de notificação',
      type: 'checkbox',
      checked: settings.notifications,
      click: (i) => {
        settings.notifications = i.checked;
        saveSettings();
        sendStatus();
      },
    },
    {
      label: 'Sempre no topo',
      type: 'checkbox',
      checked: settings.alwaysOnTop,
      click: (i) => {
        settings.alwaysOnTop = i.checked;
        if (win) win.setAlwaysOnTop(i.checked, 'screen-saver');
        saveSettings();
      },
    },
    {
      label: 'Iniciar com o Windows',
      type: 'checkbox',
      checked: app.getLoginItemSettings({ path: process.execPath, args: LOGIN_ARGS }).openAtLogin,
      click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked, path: process.execPath, args: LOGIN_ARGS }),
    },
    {
      label: 'Testar animações',
      submenu: [
        demo('Trabalhando (5 s)', 'working'),
        demo('Preciso de autorização (5 s)', 'attention', 'attention', SAY.permission),
        demo('Tenho uma pergunta (5 s)', 'attention', 'attention', SAY.question),
        demo('Terminei!', 'idle', 'done', SAY.done),
      ],
    },
    { type: 'separator' },
    { label: win && win.isVisible() ? 'Ocultar mascote' : 'Mostrar mascote', click: toggleHidden },
    { label: 'Reiniciar', click: restart },
    { label: 'Sair', click: () => app.quit() },
  ]);
}

// No Windows, o menu de uma janela que não recebe foco (focusable: false) não fecha quando
// se clica fora dele. Por isso a janela recebe foco só enquanto o menu está aberto.
function popupMenu() {
  if (!win) return;
  const menu = buildMenu();
  if (process.platform !== 'win32') return menu.popup({ window: win });
  const owner = win;
  const closeMenu = () => menu.closePopup(owner);
  owner.setFocusable(true);
  owner.setSkipTaskbar(true); // setFocusable pode recolocar a janela na barra de tarefas
  owner.focus();
  owner.once('blur', closeMenu);
  menu.popup({
    window: owner,
    callback: () => {
      if (owner.isDestroyed()) return;
      owner.removeListener('blur', closeMenu);
      owner.blur();
      owner.setFocusable(false);
      if (settings.alwaysOnTop) owner.setAlwaysOnTop(true, 'screen-saver');
    },
  });
}

function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png')).resize({ width: 20, height: 20 });
  tray = new Tray(img);
  tray.setToolTip('Claude Pet');
  tray.on('click', toggleHidden);
  tray.on('right-click', () => tray.popUpContextMenu(buildMenu()));
}

// ---------- IPC ----------
ipcMain.handle('get-init', () => ({ config: config(), status: tracker.snapshot(), layout }));
ipcMain.on('drag-start', (_e, grab) => startDrag(grab));
ipcMain.on('drag-end', endDrag);
ipcMain.on('set-ignore', (_e, ignore) => {
  if (win && !dragging) win.setIgnoreMouseEvents(!!ignore, { forward: true });
});
ipcMain.on('context-menu', popupMenu);
ipcMain.on('poke', () => {
  tracker.dismiss();
  sendStatus(); // fecha também os balões de "Testar animações", que não passam pelo tracker
  openClaude();
});

// Traz a janela do app Claude para a frente (ou abre o app, se estiver fechado).
function openClaude() {
  if (process.env.MASCOTE_NO_OPEN === '1') return;
  const run = (cmd, args) => {
    try {
      const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
      child.on('error', () => {});
      child.unref();
      return true;
    } catch (_) {
      return false;
    }
  };
  if (process.platform === 'darwin') return run('open', ['-a', 'Claude']);
  if (process.platform !== 'win32') return;
  // instalação antiga (fora da Microsoft Store); senão, o app da Store pelo ID dele
  const exe = path.join(process.env.LOCALAPPDATA || '', 'AnthropicClaude', 'claude.exe');
  if (fs.existsSync(exe)) return run(exe, []);
  run('explorer.exe', ['shell:AppsFolder\\Claude_pzs8sxrjxfjjc!Claude']);
}

// ---------- ciclo de vida ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win && !win.isVisible()) toggleHidden();
  });
  app.whenReady().then(() => {
    loadSettings();
    createWindow();
    createTray();
    startServer();
  });
  app.on('window-all-closed', () => app.quit());
}

'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { Tracker, SAY } = require('./state');

const PORT = Number(process.env.MASCOTE_PORT) || 47615;
const SPRITE_W = 120; // largura do corpo (px CSS) no tamanho "Médio"
const BODY_UNITS = 1107; // largura do corpo no sprite original (layout.json)
const CANVAS_UNITS_H = 1112; // altura da área de desenho, em unidades do sprite
const WIN_W = 300;
const BUBBLE_AREA = 150;
// entre aspas: o Windows recebe isto como linha de comando, e a pasta pode ter espaços
const LOGIN_ARGS = [`"${app.getAppPath()}"`];
const SIZES = { Pequeno: 0.8, Médio: 1, Grande: 1.4 };

const layout = JSON.parse(fs.readFileSync(path.join(__dirname, 'assets', 'layout.json'), 'utf8'));

let win = null;
let tray = null;
let settings = { x: null, y: null, scale: 1, notifications: true, alwaysOnTop: true, hidden: false };
let settingsFile = null;
let dragging = null;
let dragTimer = null;
let saveTimer = null;

const tracker = new Tracker();

// ---------- configurações ----------
function loadSettings() {
  settingsFile = path.join(app.getPath('userData'), 'settings.json');
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    settings = { ...settings, ...saved };
  } catch (_) {
    /* primeira execução */
  }
}
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
      fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2));
    } catch (_) {}
  }, 300);
}

function geometry() {
  const k = (SPRITE_W * settings.scale) / BODY_UNITS;
  const canvasH = Math.ceil(CANVAS_UNITS_H * k);
  const canvasW = Math.ceil(BODY_UNITS * k * 1.35);
  return { k, canvasW, canvasH, winW: WIN_W, winH: BUBBLE_AREA + canvasH, bubbleArea: BUBBLE_AREA };
}

function config() {
  return { scale: settings.scale, notifications: settings.notifications, ...geometry() };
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
    if (req.method === 'GET' && req.url === '/health') return reply(200, { ok: true, app: 'claude-mascote' });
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
  return Menu.buildFromTemplate([
    { label: 'Claude Mascote', enabled: false },
    { type: 'separator' },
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
  tray.setToolTip('Claude Mascote');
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
});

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

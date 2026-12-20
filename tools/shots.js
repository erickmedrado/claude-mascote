'use strict';
// Gera capturas do mascote em vários estados (usado só para conferir o visual).
// Uso: xvfb-run -a npx electron tools/shots.js --no-sandbox [pasta-saida]
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

app.commandLine.appendSwitch('force-device-scale-factor', '2');
app.disableHardwareAcceleration();
const OUT = process.argv.find((a, i) => i > 1 && !a.startsWith('-')) || path.join(__dirname, '..', 'shots');
fs.mkdirSync(OUT, { recursive: true });

const ROOT = path.join(__dirname, '..');
const layout = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'layout.json'), 'utf8'));
const SCALE = Number(process.env.SHOT_SCALE || 1.4);
const k = (120 * SCALE) / 1107;
const config = {
  scale: SCALE, notifications: true, k,
  canvasH: Math.ceil(1112 * k), canvasW: Math.ceil(1107 * k * 1.35),
  winW: 300, winH: 150 + Math.ceil(1112 * k), bubbleArea: 150,
};
ipcMain.handle('get-init', () => ({ config, status: { mode: 'idle', bubble: null, sessions: 0 }, layout }));
for (const ch of ['drag-start', 'drag-end', 'set-ignore', 'context-menu', 'poke']) ipcMain.on(ch, () => {});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: config.winW, height: config.winH, show: true, frame: false, transparent: true, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  await win.loadFile(path.join(ROOT, 'renderer', 'index.html'), { search: 'test=1' });
  await sleep(500);
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => {
    await sleep(120);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
  };
  // deixa o balão/transições CSS terminarem
  const settle = () => sleep(350);

  await js('mascotDebug.state.blink.next = 999; mascotDebug.state.nextLook = 999; mascotDebug.state.fidget.next = 999; mascotDebug.advance(0.5)');
  await shot('01_idle');

  await js('mascotDebug.state.blink.t = 0.085; mascotDebug.advance(0.017)');
  await shot('02_blink_closed');
  await js('mascotDebug.advance(0.5)');

  await js('mascotDebug.setCursor(10, 40); mascotDebug.advance(0.6)');
  await shot('03_look_cursor_upleft');
  await js('mascotDebug.setCursor(290, 250); mascotDebug.advance(0.6)');
  await shot('04_look_cursor_downright');
  await js('mascotDebug.state.cursor = null; mascotDebug.advance(1)');

  // correndo para a direita: 4 fases do ciclo
  for (let i = 0; i < 4; i++) {
    await js(`mascotDebug.setDrag(750, 0); mascotDebug.advance(${i === 0 ? 0.5 : 0.07})`);
    await shot(`10_run_right_${i}`);
  }
  for (let i = 0; i < 4; i++) {
    await js(`mascotDebug.setDrag(-750, 0); mascotDebug.advance(${i === 0 ? 0.5 : 0.07})`);
    await shot(`11_run_left_${i}`);
  }
  await js('mascotDebug.setDrag(0, 600); mascotDebug.advance(0.6)');
  await shot('12_dangle_down');
  await js('mascotDebug.setDrag(0, 0); mascotDebug.advance(0.6)');
  await shot('13_held');
  await js('mascotDebug.endDrag(); mascotDebug.advance(1)');

  await js("mascotDebug.setStatus({mode:'working', bubble:null}); mascotDebug.advance(0.3)");
  await shot('20_working_a');
  await js('mascotDebug.advance(0.2)');
  await shot('21_working_b');

  await js("mascotDebug.setStatus({mode:'attention', bubble:{id:'a1', text:'Apollo Planejamento: preciso da sua autorização', kind:'attention', sticky:true}}); mascotDebug.advance(0.25)");
  await settle();
  await shot('30_attention_air');
  await js('mascotDebug.advance(0.5)');
  await shot('31_attention_ground');

  await js("mascotDebug.setStatus({mode:'idle', bubble:{id:'d1', text:'Apollo Planejamento: terminei!', kind:'done', sticky:false}}); mascotDebug.advance(0.28)");
  await settle();
  await shot('40_done_hop');

  await js("mascotDebug.setStatus({mode:'idle', bubble:null}); mascotDebug.advance(3); mascotDebug.sleep(); mascotDebug.advance(0.5)");
  await shot('50_sleep');

  console.log('shots em', OUT);
  app.quit();
});

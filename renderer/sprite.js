'use strict';
/** Peças do mascote e troca de cor, usadas pelo mascote e pela janela de personalização. */
window.petSprite = (() => {
  const BASE = [253, 113, 35]; // laranja do corpo no sprite original
  const PARTS = ['body', 'leg1', 'leg2', 'leg3', 'leg4'];
  const lum = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

  function loadImage(src) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('Não consegui abrir a imagem.'));
      im.src = src;
    });
  }

  async function loadParts() {
    const imgs = await Promise.all(PARTS.map((n) => loadImage(`../assets/${n}.png`)));
    return Object.fromEntries(PARTS.map((n, i) => [n, imgs[i]]));
  }

  /** Copia a imagem trocando o laranja pela cor; sombras, brilho e contorno preto são mantidos. */
  function recolor(img, hex) {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height);
    const p = data.data;
    const to = rgb(hex);
    const baseLum = lum(BASE);
    for (let i = 0; i < p.length; i += 4) {
      if (!p[i + 3]) continue;
      const l = lum([p[i], p[i + 1], p[i + 2]]);
      const light = Math.max(0, (l - baseLum) / (1 - baseLum)); // mais claro que o corpo: puxa para o branco
      const dark = Math.min(1, l / baseLum);
      for (let j = 0; j < 3; j++) p[i + j] = to[j] * dark + (255 - to[j]) * light;
    }
    g.putImageData(data, 0, 0);
    return c;
  }

  /** Olhos claros em corpo escuro, para não sumirem. */
  const eyeColor = (hex) => (hex && lum(rgb(hex)) < 0.2 ? '#f5f5f5' : '#0b0b0b');

  return { loadImage, loadParts, recolor, eyeColor };
})();

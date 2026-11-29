// Builds every app logo asset from one hand-drawn wordmark: `npm run assets:app`.
// "hankki" in heavy rounded monoline letters; the dot of the i is lime.
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const out = (name) => `assets/app/${name}`;
const INK = '#191F28'; // colors.ink
const LIME = '#84CC16';
const stroke = 40;
const gap = 52;

// Lowercase letters on a baseline at y=160, x-height y=70, ascender y=0. Each returns [path, advance].
const letters = {
  h: (x) => [`M${x} 0V160M${x} 115a42 42 0 0 1 84 0V160`, 84],
  a: (x) => [`M${x + 88} 70V160M${x + 88} 115a44 45 0 1 0 0 0.1`, 88],
  n: (x) => [`M${x} 70V160M${x} 115a42 42 0 0 1 84 0V160`, 84],
  k: (x) => [`M${x} 0V160M${x + 60} 76L${x} 126M${x + 26} 106L${x + 64} 160`, 64],
};

let x = stroke / 2;
let d = '';
for (const c of 'hankk') {
  const [path, advance] = letters[c](x);
  d += path;
  x += advance + gap;
}
d += `M${x} 70V160`;
const dot = { cx: x, cy: 24, r: 21 };
// Bounds include the round caps.
const box = { x: 0, y: -stroke / 2, w: x + stroke / 2, h: 160 + stroke };

const word = (ink, offsetX = 0, offsetY = 0, scale = 1) =>
  `<g transform="translate(${offsetX} ${offsetY}) scale(${scale}) translate(0 ${-box.y})">
    <path d="${d}" fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${dot.cx}" cy="${dot.cy}" r="${dot.r}" fill="${LIME}"/>
  </g>`;

const svg = (w, h, body, background) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <title>hankki</title>
  ${background ? `<rect width="${w}" height="${h}" fill="${background}"/>` : ''}
  ${body}
</svg>
`;

// Wordmark for the in-app header (transparent).
const wordmark = svg(box.w, box.h, word(INK));
await writeFile(out('wordmark.svg'), wordmark);
await sharp(Buffer.from(wordmark), { density: 288 }).png().toFile(out('wordmark.png'));

// Square icons: the wordmark centred, sized to stay inside Android's adaptive-icon safe zone.
const square = (ink, background, width = 600) => {
  const scale = width / box.w;
  return svg(
    1024,
    1024,
    word(ink, (1024 - width) / 2, (1024 - box.h * scale) / 2, scale),
    background,
  );
};
const icon = square('#FFFFFF', INK);
await writeFile(out('icon.svg'), icon);
await sharp(Buffer.from(icon)).png().toFile(out('icon.png'));
// Android adaptive icon: transparent foreground over the ink background set in app.json.
await sharp(Buffer.from(square('#FFFFFF', null)))
  .png()
  .toFile(out('adaptive-icon.png'));
// Splash: dark wordmark on the light app background set in app.json.
await sharp(Buffer.from(square(INK, null, 880)))
  .resize(512)
  .png()
  .toFile(out('splash.png'));
// Favicon: just the "h" and the lime dot, legible at tab size.
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="-40 -40 250 250">
  <rect x="-40" y="-40" width="250" height="250" rx="56" fill="${INK}"/>
  <g transform="translate(25 0)"><path d="M20 0V160M20 115a42 42 0 0 1 84 0V160" fill="none" stroke="#FFFFFF" stroke-width="${stroke}" stroke-linecap="round"/>
  <circle cx="140" cy="24" r="21" fill="${LIME}"/></g>
</svg>`;
await sharp(Buffer.from(favicon)).resize(48).png().toFile(out('favicon.png'));
// Home-screen icons for the installed web app (PWA): public/ is copied into the web export.
// Opaque ink square, so iOS can round the corners itself and Android can mask it.
await mkdir('public/icons', { recursive: true });
for (const [name, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
])
  await sharp(Buffer.from(icon)).resize(size).png().toFile(`public/icons/${name}`);
console.log(`App assets written. Wordmark ratio ${(box.w / box.h).toFixed(3)}.`);

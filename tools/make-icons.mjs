// Erzeugt public/icon-192.png, public/icon-512.png und handball.ico aus tools/icon.svg
//   node tools/make-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const svg = fs.readFileSync(path.join(ROOT, 'tools/icon.svg'), 'utf8');
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true });
const page = await browser.newPage();

async function render(size, rounded) {
  await page.setViewportSize({ width: size, height: size });
  const s = rounded ? svg.replace('rx="0"', 'rx="96"').replace('fill="#0f1f33"/>', 'fill="#0f1f33"/>') : svg;
  await page.setContent(`<html><body style="margin:0;background:transparent">${s.replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body></html>`);
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

// Android/PWA: volle Fläche (maskable), Windows-Symbol: abgerundet
fs.writeFileSync(path.join(ROOT, 'public/icon-192.png'), await render(192, false));
fs.writeFileSync(path.join(ROOT, 'public/icon-512.png'), await render(512, false));

// ICO mit mehreren PNG-Größen
const sizes = [16, 32, 48, 256];
const pngs = [];
for (const s of sizes) pngs.push(await render(s, true));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(s === 256 ? 0 : s, e); header.writeUInt8(s === 256 ? 0 : s, e + 1);
  header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(pngs[i].length, e + 8); header.writeUInt32LE(offset, e + 12);
  offset += pngs[i].length;
});
fs.writeFileSync(path.join(ROOT, 'handball.ico'), Buffer.concat([header, ...pngs]));
await browser.close();
console.log('Symbole erzeugt');

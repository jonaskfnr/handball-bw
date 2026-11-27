// Lokaler Webserver mit automatischer Aktualisierung.
//   node serve.mjs   →  http://localhost:4400
// Aktualisiert die Daten beim Start (wenn älter als 1 Stunde) und danach alle UPDATE_HOURS Stunden (Standard: 3).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import os from 'node:os';

const ROOT = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const DIR = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
const PORT = process.env.PORT || 4400;
// --lan: auch im Heimnetz erreichbar (z. B. fürs Handy), sonst nur auf diesem PC
const LAN = process.argv.includes('--lan');

function lanUrls() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(n.address))
    .map((n) => `http://${n.address}:${PORT}`);
}
const EVERY_MS = (Number(process.env.UPDATE_HOURS) || 3) * 3600 * 1000;

// ---------- automatische Aktualisierung ----------
const status = { running: false, lastRun: null, lastError: null, next: null };
let timer = null;

function schedule(ms) {
  clearTimeout(timer);
  status.next = new Date(Date.now() + ms).toISOString();
  timer = setTimeout(runUpdate, ms);
}

function runUpdate() {
  if (status.running) return;
  status.running = true;
  status.next = null;
  console.log(`[${new Date().toLocaleString('de-DE')}] Aktualisierung startet …`);
  const child = spawn(process.execPath, [path.join(ROOT, 'update.mjs')], { cwd: ROOT });
  let errText = '';
  child.stdout.on('data', (d) => process.stdout.write('  ' + d.toString().replace(/\n(?=.)/g, '\n  ')));
  child.stderr.on('data', (d) => { errText += d; });
  child.on('close', (code) => {
    status.running = false;
    status.lastRun = new Date().toISOString();
    status.lastError = code === 0 ? null : (errText.trim().split('\n').pop() || `Exit-Code ${code}`);
    console.log(code === 0 ? '  Aktualisierung fertig.' : `  Aktualisierung fehlgeschlagen: ${status.lastError}`);
    schedule(EVERY_MS);
  });
}

function dataAgeMs() {
  try { return Date.now() - new Date(JSON.parse(fs.readFileSync(path.join(DIR, 'data/index.json'), 'utf8')).updated).getTime(); }
  catch { return Infinity; }
}

// ---------- Webserver ----------
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/api/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ...status, lan: LAN ? lanUrls() : [] }));
    return;
  }
  if (url === '/api/update' && req.method === 'POST') {
    runUpdate();
    res.writeHead(202, { 'Content-Type': 'application/json' }).end(JSON.stringify(status));
    return;
  }
  const rel = decodeURIComponent(url).replace(/^\/+/, '') || 'index.html';
  const file = path.join(DIR, rel);
  if (!file.startsWith(DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end('Nicht gefunden');
    return;
  }
  res.writeHead(200, { 'Content-Type': (TYPES[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`Port ${PORT} ist schon belegt – läuft die App vielleicht bereits? Dann einfach http://localhost:${PORT} öffnen.`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Handball BW läuft auf http://localhost:${PORT}  (Beenden mit Strg+C)`);
  if (LAN) console.log(`Im Heimnetz (Handy): ${lanUrls().join('  ') || 'keine Netzwerkadresse gefunden'}`);
  console.log(`Automatische Aktualisierung alle ${EVERY_MS / 3600000} Stunden.`);
  if (dataAgeMs() > 3600 * 1000) runUpdate();
  else schedule(Math.max(60 * 1000, EVERY_MS - dataAgeMs()));
});

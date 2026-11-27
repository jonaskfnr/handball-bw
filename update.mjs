// Holt alle Senioren-Ligen des Vereins für alle Saisons und schreibt public/data/*.json.
//   node update.mjs          → aktuelle Saison(s) neu laden, abgeschlossene aus dem Zwischenspeicher
//   node update.mjs --full   → alle Saisons neu von bwhv.org lesen
//   node update.mjs --offline→ nur vorhandene Daten neu auswerten (kein Internet)
import fs from 'node:fs';
import path from 'node:path';
import { openSite } from './scrape.mjs';
import { parseIcs, parseReport, pdfText } from './report.mjs';

const ROOT = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const CACHE = path.join(ROOT, 'cache');
const OUT = path.join(ROOT, 'public', 'data');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/club.json'), 'utf8'));
const FULL = process.argv.includes('--full');
const OFFLINE = process.argv.includes('--offline');
fs.mkdirSync(CACHE, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const log = (...a) => console.log(new Date().toLocaleTimeString('de-DE'), ...a);

async function download(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return false;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} bei ${url}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return true;
}

// "Sa, 20.09.25, 16:00h" → "2025-09-20T16:00"
function toIso(when) {
  const m = when.match(/(\d{2})\.(\d{2})\.(\d{2}),?\s*(\d{2}):(\d{2})/);
  if (!m) { const d = when.match(/(\d{2})\.(\d{2})\.(\d{2})/); return d ? `20${d[3]}-${d[2]}-${d[1]}T00:00` : null; }
  return `20${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}`;
}

function teamLabel(code, clubShort) {
  const n = (clubShort.match(/\s(\d)$/) || [])[1] || '1';
  return `${code.startsWith('F-') ? 'Damen' : 'Herren'} ${n}`;
}

// ---------- 1. Rohdaten von bwhv.org ----------
async function scrapeSeasons() {
  const site = await openSite();
  try {
    const seasons = await site.seasons(cfg.orgId);
    const newest = Math.max(...seasons.map((s) => s.id));
    for (const season of seasons) {
      const rawFile = path.join(CACHE, `raw-${season.id}.json`);
      const old = readJson(rawFile, null);
      const finished = old && old.leagues.length && old.leagues.every((l) => l.games.every((g) => g.result || g.note));
      if (old && !FULL && season.id !== newest && (finished || !old.leagues.length)) {
        log(`Saison ${season.label}: ${finished ? 'abgeschlossen' : 'ohne Daten'}, aus Zwischenspeicher`);
        continue;
      }
      // Der Verein kann je Saison unter einer anderen Kennung spielen (z. B. SG → Handballverein)
      const leagues = [];
      const names = [];
      for (const clubId of cfg.clubIds) {
        try {
          const r = await site.clubLeagues(cfg.orgId, clubId, season);
          const senior = r.leagues.filter((l) => /^[MF]-/.test(l.code) && !leagues.some((x) => x.id === l.id));
          if (senior.length) { leagues.push(...senior); if (r.name) names.push(r.name); }
        } catch { /* Verein in dieser Saison nicht vorhanden */ }
      }
      if (!leagues.length) log(`Saison ${season.label}: keine Senioren-Ligen gefunden`);
      const raw = { season, club: names.join(' / ') || null, scraped: new Date().toISOString(), leagues: [] };
      for (const lg of leagues) {
        try {
          const d = await site.league(lg, season);
          raw.leagues.push({ ...lg, ...d });
          log(`Saison ${season.label} ${lg.code}: ${d.games.length} Spiele, ${d.games.filter((g) => g.sgid).length} Berichte`);
        } catch (err) {
          log(`Saison ${season.label} ${lg.code}: nicht lesbar (${err.message.split('\n')[0]})`);
          const prev = old?.leagues.find((l) => l.id === lg.id);
          if (prev) raw.leagues.push(prev);
        }
      }
      if (!raw.leagues.length && old?.leagues.length) continue; // nichts verschlechtern
      fs.writeFileSync(rawFile, JSON.stringify(raw, null, 1));
    }
    return seasons;
  } finally {
    await site.close();
  }
}

// ---------- 2. Auswerten ----------
async function buildSeason(raw) {
  const out = { season: raw.season, club: raw.club || cfg.club, generated: new Date().toISOString(), leagues: [], games: {} };
  for (const lg of raw.leagues) {
    // Hallennamen aus dem Kalender-Export (wenn verfügbar)
    const venues = {};
    if (!OFFLINE) {
      try {
        const res = await fetch(`https://h4a.cloud.tricept.de/calendars/league?ca=1&cl=${lg.id}&cmd=ps&og=${lg.og}&p=${raw.season.id}`);
        if (res.ok) for (const ev of parseIcs(await res.text())) venues[ev.no] = ev.venue;
      } catch { /* optional */ }
    }
    const shortToFull = {};
    const games = [];
    let n = 0;
    for (const g of lg.games) {
      let detail = null;
      if (/^\d+$/.test(g.sgid || '')) {
        const pdf = path.join(CACHE, `r-${g.sgid}.pdf`);
        try {
          if (!OFFLINE && await download(`https://spo.handball4all.de/misc/sboPublicReports.php?sGID=${g.sgid}`, pdf)) await sleep(250);
          if (fs.existsSync(pdf)) detail = parseReport(pdfText(pdf));
        } catch (err) { log(`Bericht ${g.sgid} (${g.no}): ${err.message}`); }
      }
      if (detail?.home) { shortToFull[g.homeShort] = detail.home; shortToFull[g.awayShort] = detail.away; }
      const key = `${lg.id}-${g.no}`;
      if (detail) { out.games[key] = detail; n++; }
      const res = g.result.match(/(\d+)\s*:\s*(\d+)/);
      games.push({ key, no: g.no, date: toIso(g.when), venue: venues[g.no] || (g.hall ? `Halle ${g.hall}` : ''),
        homeShort: g.homeShort, awayShort: g.awayShort, hg: res ? +res[1] : null, ag: res ? +res[2] : null,
        note: g.note, half: detail?.half || null, sgid: /^\d+$/.test(g.sgid || '') ? g.sgid : null, hasReport: !!detail?.events?.length });
    }
    for (const g of games) { g.home = shortToFull[g.homeShort] || g.homeShort; g.away = shortToFull[g.awayShort] || g.awayShort; }
    const clubShort = games.map((g) => [g.homeShort, g.awayShort]).flat().find((t) => cfg.clubPattern && new RegExp(cfg.clubPattern, 'i').test(t)) || '';
    out.leagues.push({ id: lg.id, og: lg.og, code: lg.code, name: (lg.title || lg.code).replace(/^.*?(?=Männer|Frauen)/, ''), clubTeam: teamLabel(lg.code, clubShort),
      standings: lg.standings || [], games });
    log(`  ${lg.code}: ${games.length} Spiele, ${n} Berichte ausgewertet`);
  }
  // Sortierung: Herren vor Damen, dann Mannschaftsnummer
  const rank = (l) => (l.clubTeam.startsWith('Herren') ? 0 : 1) * 100 + parseInt(l.clubTeam.split(' ')[1] || '1', 10);
  out.leagues.sort((a, b) => rank(a) - rank(b) || b.games.length - a.games.length);
  return out;
}

// ---------- Ablauf ----------
let seasons;
if (OFFLINE) {
  seasons = readJson(path.join(OUT, 'index.json'), { seasons: [] }).seasons.map(({ id, label }) => ({ id, label }));
} else {
  seasons = await scrapeSeasons();
}
const index = { club: cfg.club, updated: new Date().toISOString(), seasons: [] };
for (const s of seasons) {
  const raw = readJson(path.join(CACHE, `raw-${s.id}.json`), null);
  const games = raw ? raw.leagues.reduce((a, l) => a + l.games.length, 0) : 0;
  index.seasons.push({ id: s.id, label: s.label, games });
  if (!raw || !games) { log(`Saison ${s.label}: keine Spiele`); continue; }
  const outFile = path.join(OUT, `season-${s.id}.json`);
  const rawFile = path.join(CACHE, `raw-${s.id}.json`);
  if (!OFFLINE && !FULL && fs.existsSync(outFile) && fs.statSync(outFile).mtimeMs > fs.statSync(rawFile).mtimeMs) {
    log(`Saison ${s.label}: unverändert`);
    continue;
  }
  log(`Saison ${s.label}: werte aus …`);
  fs.writeFileSync(outFile, JSON.stringify(await buildSeason(raw)));
}
index.seasons.sort((a, b) => b.id - a.id);
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
log('Fertig: public/data/ aktualisiert');

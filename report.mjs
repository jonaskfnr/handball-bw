// Auswertung von iCal-Kalendern und Spielbericht-PDFs (Handball4All)
import { execFileSync } from 'node:child_process';
const PDFTOTEXT = process.env.PDFTOTEXT ||
  (process.platform === 'win32' ? 'C:/Program Files/Git/mingw64/bin/pdftotext.exe' : 'pdftotext');

// ---------- iCal ----------
export function parseIcs(text) {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const events = [];
  for (const block of unfolded.split('BEGIN:VEVENT').slice(1)) {
    const get = (k) => (block.match(new RegExp(`^${k}[^:]*:(.*)$`, 'm')) || [])[1]?.trim() ?? '';
    const summary = get('SUMMARY');
    const m = summary.match(/^\[[^\]]+\]\s*(.+?)\s+-\s+(.+?)(?:\s+\((\d+):(\d+)\))?$/);
    if (!m) continue;
    const desc = get('DESCRIPTION').replace(/\\n/g, '\n');
    const start = get('DTSTART');
    const iso = start.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, '$1-$2-$3T$4:$5:$6Z');
    events.push({
      no: (desc.match(/Spielnummer:\s*(\d+)/) || [])[1] || '',
      date: iso,
      homeShort: m[1].trim(),
      awayShort: m[2].trim(),
      hg: m[3] != null ? +m[3] : null,
      ag: m[4] != null ? +m[4] : null,
      venue: get('LOCATION').replace(/\\,/g, ',').split(',')[0],
    });
  }
  return events;
}

// ---------- Spielbericht ----------
export function pdfText(file) {
  return execFileSync(PDFTOTEXT, ['-enc', 'UTF-8', '-layout', file, '-'], { encoding: 'utf8', maxBuffer: 1 << 24 });
}

export function parseReport(text) {
  const lines = text.split(/\r?\n/);
  const hg = text.match(/Heim - Gast\s+(.+?)\s+-\s+(.+?)\s*$/m);
  const end = text.match(/Endstand\s+(\d+):(\d+)\s*\((\d+):(\d+)\)/);
  const r = {
    home: hg ? hg[1].trim() : null,
    away: hg ? hg[2].trim() : null,
    final: end ? [+end[1], +end[2]] : null,
    half: end ? [+end[3], +end[4]] : null,
    spectators: (text.match(/Zuschauer:\s*(\d+)/) || [])[1] || null,
    rosters: { home: [], away: [] },
    events: [],
  };

  // Mannschaftslisten
  let side = null;
  for (const line of lines) {
    if (/^\s*Heim:/.test(line)) { side = 'home'; continue; }
    if (/^\s*Gast:/.test(line)) { side = 'away'; continue; }
    if (/Spielverlauf|Handball4all AG/.test(line)) { side = null; continue; }
    if (!side) continue;
    const m = line.match(/^\s{0,3}(\d{1,3}) +([A-Za-zÀ-ÿ][^\d(]*?)(?:\s+\((\d+)->(\d+)\))?(?:\s{2,}|$)/);
    if (m && !/^Name\b/.test(m[2])) r.rosters[side].push({ nr: m[4] || m[1], name: m[2].trim() });
  }

  // Spielverlauf
  const start = lines.findIndex((l) => /^Spielverlauf/.test(l.trim()));
  if (start < 0) return r;
  const raw = [];
  for (const line of lines.slice(start + 1)) {
    const m = line.match(/^\s*\d{2}:\d{2}:\d{2}\s+(\d{2}:\d{2})\s+(?:(\d+):(\d+)\s+)?(.+?)\s*$/);
    if (!m) continue;
    raw.push({ time: m[1], score: m[2] != null ? [+m[2], +m[3]] : null, text: m[4] });
  }

  // Kürzel -> Seite lernen: aus Auszeiten (voller Name) und Toren mit Spielstandwechsel
  const votes = {};
  const vote = (abbr, s) => { votes[abbr] ??= { home: 0, away: 0 }; votes[abbr][s]++; };
  let prev = [0, 0];
  for (const e of raw) {
    const pm = e.text.match(/\((?:\d+|[A-E]),\s*(.+)\)$/);
    if (e.score && /Tor durch/.test(e.text) && !/KEIN Tor/.test(e.text) && pm) {
      if (e.score[0] > prev[0] && e.score[1] === prev[1]) vote(pm[1], 'home');
      else if (e.score[1] > prev[1] && e.score[0] === prev[0]) vote(pm[1], 'away');
    }
    if (e.score) prev = e.score;
  }
  const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const inRoster = (side, name, nr) => r.rosters[side].some((p) => norm(p.name) === norm(name)) ||
    r.rosters[side].some((p) => p.nr === nr && norm(p.name).split(' ').pop() === norm(name).split(' ').pop());
  const sideOf = (abbr, name, nr) => {
    if (name) {
      const h = inRoster('home', name, nr), a = inRoster('away', name, nr);
      if (h !== a) return h ? 'home' : 'away';
    }
    const v = votes[abbr];
    if (v && v.home !== v.away) return v.home > v.away ? 'home' : 'away';
    const sim = (a, b) => { const x = a.toLowerCase().slice(0, 5); return b && b.toLowerCase().includes(x) ? 1 : 0; };
    if (sim(abbr, r.home) && !sim(abbr, r.away)) return 'home';
    if (sim(abbr, r.away) && !sim(abbr, r.home)) return 'away';
    return null;
  };

  for (const e of raw) {
    const t = e.text;
    let type = null;
    if (/^7m-Tor durch/.test(t)) type = 'goal7m';
    else if (/^7m, KEIN Tor/.test(t)) type = 'miss7m';
    else if (/^Tor durch/.test(t)) type = 'goal';
    else if (/^2-min Strafe/.test(t)) type = 'twoMin';
    else if (/^Verwarnung/.test(t)) type = 'yellow';
    else if (/^Disqualifikation/.test(t)) type = /Bericht/.test(t) ? 'blue' : 'red';
    else if (/^Auszeit/.test(t)) type = 'timeout';
    else continue;
    const ev = { time: e.time, type, score: e.score };
    if (type === 'timeout') {
      const team = t.replace(/^Auszeit\s+/, '');
      ev.side = team === r.home ? 'home' : team === r.away ? 'away' : null;
    } else {
      const pm = t.match(/(?:durch|für)\s+(.+?)\s+\((\d+|[A-E]),\s*(.+)\)$/);
      if (!pm) continue;
      ev.player = pm[1];
      ev.nr = pm[2];
      ev.side = sideOf(pm[3], pm[1], pm[2]);
      ev.official = /^[A-E]$/.test(pm[2]);
    }
    r.events.push(ev);
  }
  // fehlende Spielstände auffüllen
  let s = [0, 0];
  for (const ev of r.events) {
    if (ev.type === 'goal' || ev.type === 'goal7m') {
      if (ev.side === 'home') s = [s[0] + 1, s[1]];
      else if (ev.side === 'away') s = [s[0], s[1] + 1];
      ev.score = s;
    } else if (ev.score) s = ev.score;
  }
  return r;
}


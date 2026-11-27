'use strict';
let D = null;            // Daten der gewählten Saison
let INDEX = null;        // Saisonliste
let SID = null;          // gewählte Saison-ID
const seasonCache = {};
const $app = document.getElementById('app');
const href = (p) => `#/${SID}/${p}`;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isClub = (name) => /Stutensee/i.test(name || '');
const fmtDate = (iso) => new Date(iso).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit' });
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const league = (id) => D.leagues.find((l) => String(l.id) === String(id));
const played = (g) => g.hg != null && g.ag != null;
const enc = encodeURIComponent;

// ---------- Berechnungen ----------
function computeTable(lg) {
  const t = {};
  const row = (n) => (t[n] ??= { team: n, sp: 0, s: 0, u: 0, n: 0, tp: 0, tm: 0, pp: 0, pm: 0, form: [] });
  for (const g of lg.games) { row(g.home); row(g.away); }
  for (const g of lg.games.filter(played)) {
    const h = row(g.home), a = row(g.away);
    h.sp++; a.sp++; h.tp += g.hg; h.tm += g.ag; a.tp += g.ag; a.tm += g.hg;
    if (g.hg > g.ag) { h.s++; a.n++; h.pp += 2; a.pm += 2; h.form.push('S'); a.form.push('N'); }
    else if (g.hg < g.ag) { a.s++; h.n++; a.pp += 2; h.pm += 2; h.form.push('N'); a.form.push('S'); }
    else { h.u++; a.u++; h.pp++; a.pp++; h.pm++; a.pm++; h.form.push('U'); a.form.push('U'); }
  }
  return Object.values(t).sort((x, y) => y.pp - x.pp || x.pm - y.pm || (y.tp - y.tm) - (x.tp - x.tm) || y.tp - x.tp);
}

function computePlayers(lg) {
  const P = {};
  for (const g of lg.games) {
    const r = D.games[g.key];
    if (!r || !r.events?.length) continue;
    const teamOf = { home: g.home, away: g.away };
    const seen = new Set();
    const get = (side, name) => {
      const team = teamOf[side];
      const id = team + '|' + name;
      const p = (P[id] ??= { id, name, team, nr: '', games: 0, goals: 0, g7: 0, a7: 0, two: 0, yellow: 0, red: 0 });
      if (!seen.has(id)) { seen.add(id); p.games++; }
      return p;
    };
    for (const side of ['home', 'away']) for (const pl of r.rosters?.[side] || []) get(side, pl.name).nr = pl.nr;
    for (const e of r.events) {
      if (!e.player || !e.side || e.official) continue;
      const p = get(e.side, e.player);
      p.nr = p.nr || e.nr;
      if (e.type === 'goal') p.goals++;
      if (e.type === 'goal7m') { p.goals++; p.g7++; p.a7++; }
      if (e.type === 'miss7m') p.a7++;
      if (e.type === 'twoMin') p.two++;
      if (e.type === 'yellow') p.yellow++;
      if (e.type === 'red' || e.type === 'blue') p.red++;
    }
  }
  return Object.values(P);
}

function computeTeamStats(lg) {
  const T = {};
  for (const g of lg.games) {
    const r = D.games[g.key];
    for (const [side, team] of [['home', g.home], ['away', g.away]]) {
      const t = (T[team] ??= { team, sp: 0, goals: 0, against: 0, g7: 0, a7: 0, two: 0, yellow: 0, red: 0, half: 0, halfAgainst: 0, rep: 0 });
      if (!played(g)) continue;
      t.sp++;
      t.goals += side === 'home' ? g.hg : g.ag;
      t.against += side === 'home' ? g.ag : g.hg;
      if (g.half) { t.half += side === 'home' ? g.half[0] : g.half[1]; t.halfAgainst += side === 'home' ? g.half[1] : g.half[0]; }
      if (!r?.events?.length) continue;
      t.rep++;
      for (const e of r.events) {
        if (e.side !== side) continue;
        if (e.type === 'goal7m') { t.g7++; t.a7++; }
        if (e.type === 'miss7m') t.a7++;
        if (e.type === 'twoMin') t.two++;
        if (e.type === 'yellow') t.yellow++;
        if (e.type === 'red' || e.type === 'blue') t.red++;
      }
    }
  }
  return Object.values(T);
}

// ---------- Bausteine ----------
function gameRow(g, lg) {
  const r = played(g)
    ? `${g.hg}:${g.ag}${g.half ? `<small>(${g.half[0]}:${g.half[1]})</small>` : ''}`
    : `<span class="muted">${fmtTime(g.date)}</span>`;
  const club = isClub(g.home) || isClub(g.away) ? ' clubgame' : '';
  const b = (n) => (isClub(n) ? `<b>${esc(n)}</b>` : esc(n));
  return `<a class="game${club}" href="${href(`spiel/`)}${enc(g.key)}">
    <span class="date">${fmtDate(g.date)}${lg ? `<br><span class="muted">${esc(lg.code)}</span>` : ''}</span>
    <span class="h">${b(g.home)}</span><span class="score">${r}</span><span class="a">${b(g.away)}</span></a>`;
}

// offizielle Tabelle von bwhv.org (mit Form aus den Ergebnissen); sonst selbst berechnet
function standingsOf(lg) {
  const calc = computeTable(lg);
  if (!lg.standings?.length) return calc;
  const form = Object.fromEntries(calc.map((r) => [r.team, r.form]));
  return lg.standings.map((s) => {
    const [tp, tm] = s.goals.split(':').map(Number);
    const [pp, pm] = s.points.split(':').map(Number);
    return { team: s.team, pos: s.pos, sp: s.sp, s: s.s, u: s.u, n: s.n, tp, tm, pp, pm, form: form[s.team] || [] };
  });
}

function tableHtml(lg, { compact = false } = {}) {
  const rows = standingsOf(lg);
  const official = !!lg.standings?.length;
  return `<div class="scroll"><table>
    <tr><th class="num">#</th><th>Mannschaft</th><th class="num">Sp</th>${compact ? '' : '<th class="num">S</th><th class="num">U</th><th class="num">N</th>'}
    <th class="num">Tore</th><th class="num">Diff</th><th class="num">Punkte</th>${compact ? '' : '<th>Form</th>'}</tr>
    ${rows.map((r, i) => `<tr class="${isClub(r.team) ? 'club' : ''}">
      <td class="num">${esc(r.pos ?? i + 1)}</td><td><a href="${href(`team/`)}${lg.id}/${enc(r.team)}">${esc(r.team)}</a></td><td class="num">${r.sp}</td>
      ${compact ? '' : `<td class="num">${r.s}</td><td class="num">${r.u}</td><td class="num">${r.n}</td>`}
      <td class="num">${r.tp}:${r.tm}</td><td class="num">${r.tp - r.tm > 0 ? '+' : ''}${r.tp - r.tm}</td><td class="num"><b>${r.pp}:${r.pm}</b></td>
      ${compact ? '' : `<td>${r.form.slice(-5).map((f) => `<span class="res ${f}">${f}</span>`).join(' ')}</td>`}</tr>`).join('')}
  </table></div>
  <p class="muted" style="font-size:12px;margin:8px 0 0">${official ? 'Offizielle Tabelle laut bwhv.org.' : 'Berechnet aus den Ergebnissen (Punkte, dann Tordifferenz). Die offizielle Tabelle wertet bei Punktgleichheit den direkten Vergleich.'}</p>`;
}

// sortierbare Tabelle
function sortableTable(id, cols, rows, defaultKey) {
  const state = (sortableTable.state[id] ??= { key: defaultKey, dir: -1 });
  const sorted = [...rows].sort((a, b) => {
    const va = cols.find((c) => c.key === state.key).val(a), vb = cols.find((c) => c.key === state.key).val(b);
    return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * state.dir;
  });
  return `<div class="scroll"><table data-sort="${id}">
    <tr><th class="num">#</th>${cols.map((c) => `<th class="sortable ${c.num ? 'num' : ''} ${state.key === c.key ? 'sorted' : ''}" data-key="${c.key}" title="${esc(c.title || '')}">${c.label}${state.key === c.key ? (state.dir < 0 ? ' ▾' : ' ▴') : ''}</th>`).join('')}</tr>
    ${sorted.map((r, i) => `<tr class="${isClub(r.team) ? 'club' : ''}"><td class="num">${i + 1}</td>${cols.map((c) => `<td class="${c.num ? 'num' : ''}">${c.html ? c.html(r) : esc(c.val(r))}</td>`).join('')}</tr>`).join('')}
  </table></div>`;
}
sortableTable.state = {};
document.addEventListener('click', (ev) => {
  const th = ev.target.closest('th.sortable');
  if (!th) return;
  const id = th.closest('table').dataset.sort;
  const st = sortableTable.state[id];
  if (st.key === th.dataset.key) st.dir *= -1; else { st.key = th.dataset.key; st.dir = -1; }
  render();
});

const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '–');
const avg = (a, b) => (b ? (a / b).toFixed(1) : '–');

const playerCols = (withTeam) => [
  { key: 'name', label: 'Spieler', val: (p) => p.name, html: (p) => `${esc(p.name)} <span class="muted">${esc(p.nr)}</span>` },
  ...(withTeam ? [{ key: 'team', label: 'Team', val: (p) => p.team, html: (p) => `<span class="muted">${esc(p.team)}</span>` }] : []),
  { key: 'games', label: 'Sp', num: true, val: (p) => p.games, title: 'Spiele (im Spielbericht aufgeführt)' },
  { key: 'goals', label: 'Tore', num: true, val: (p) => p.goals, html: (p) => `<b>${p.goals}</b>` },
  { key: 'avg', label: 'Ø', num: true, val: (p) => (p.games ? p.goals / p.games : 0), html: (p) => avg(p.goals, p.games), title: 'Tore pro Spiel' },
  { key: 'field', label: 'Feld', num: true, val: (p) => p.goals - p.g7, title: 'Feldtore' },
  { key: 'g7', label: '7m', num: true, val: (p) => p.g7, html: (p) => `${p.g7}/${p.a7}`, title: '7m-Tore / Versuche' },
  { key: 'q7', label: '7m %', num: true, val: (p) => (p.a7 ? p.g7 / p.a7 : -1), html: (p) => pct(p.g7, p.a7) },
  { key: 'two', label: "2'", num: true, val: (p) => p.two, title: '2-Minuten-Strafen' },
  { key: 'yellow', label: 'Gelb', num: true, val: (p) => p.yellow },
  { key: 'red', label: 'Rot', num: true, val: (p) => p.red },
];

// ---------- Seiten ----------
function pageHome() {
  const teams = {};
  for (const lg of D.leagues) (teams[lg.clubTeam] ??= []).push(lg);
  const clubGames = D.leagues.flatMap((lg) => lg.games.filter((g) => isClub(g.home) || isClub(g.away)).map((g) => ({ g, lg })));
  const last = clubGames.filter(({ g }) => played(g)).sort((a, b) => b.g.date.localeCompare(a.g.date)).slice(0, 8);
  const now = new Date().toISOString().slice(0, 10);
  const next = clubGames.filter(({ g }) => !played(g) && g.date && g.date.slice(0, 10) >= now)
    .sort((a, b) => a.g.date.localeCompare(b.g.date)).slice(0, 6);
  return `<h1>${esc(D.club)}</h1><p class="sub">Senioren-Mannschaften · Saison ${esc(D.season.label)}</p>
    <div class="grid">${Object.entries(teams).map(([name, lgs]) => {
      const lg = mainLeague(lgs);
      const tbl = standingsOf(lg);
      const pos = tbl.findIndex((r) => isClub(r.team)) + 1;
      const me = tbl[pos - 1];
      return `<a class="card team-card" href="${href(`liga/`)}${lg.id}" style="color:inherit;text-decoration:none">
        <div class="label">${esc(name)}</div><div class="rank">${pos ? pos + '.' : '–'} <span class="muted" style="font-size:16px">von ${tbl.length}</span></div>
        <div class="league">${[...lgs].sort((x, y) => (x.games[0]?.date || '').localeCompare(y.games[0]?.date || '')).map((l) => esc(l.name)).join(' → ')}</div>
        ${me ? `<div style="margin-top:8px">${me.pp}:${me.pm} Punkte · ${me.tp}:${me.tm} Tore</div>
        <div style="margin-top:6px">${me.form.slice(-5).map((f) => `<span class="res ${f}">${f}</span>`).join(' ')}</div>` : ''}</a>`;
    }).join('')}</div>
    ${next.length ? `<div class="card"><h2>Nächste Spiele</h2>${next.map(({ g, lg }) => gameRow(g, lg)).join('')}</div>` : ''}
    <div class="card"><h2>Letzte Spiele</h2>${last.map(({ g, lg }) => gameRow(g, lg)).join('')}</div>`;
}

function pageLeague(id, tab = 'tabelle') {
  const lg = league(id);
  if (!lg) return '<p>Liga nicht gefunden.</p>';
  const tabs = [['tabelle', 'Tabelle'], ['spiele', 'Spiele'], ['torschuetzen', 'Torschützen'], ['teams', 'Teamstatistik']];
  let body = '';
  if (tab === 'tabelle') body = `<div class="card">${tableHtml(lg)}</div>`;
  if (tab === 'spiele') {
    const byMonth = {};
    for (const g of lg.games) (byMonth[new Date(g.date).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })] ??= []).push(g);
    body = Object.entries(byMonth).map(([m, gs]) => `<div class="card"><h2>${m}</h2>${gs.map((g) => gameRow(g)).join('')}</div>`).join('');
  }
  if (tab === 'torschuetzen') {
    const players = computePlayers(lg);
    const teams = [...new Set(players.map((p) => p.team))].sort();
    const f = pageLeague.filter[lg.id] || '';
    body = `<div class="card"><div class="filters"><select id="teamFilter"><option value="">Alle Mannschaften</option>
      ${teams.map((t) => `<option ${t === f ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      ${sortableTable('pl-' + lg.id, playerCols(true), players.filter((p) => !f || p.team === f), 'goals')}</div>`;
  }
  if (tab === 'teams') {
    const ts = computeTeamStats(lg);
    body = `<div class="card">${sortableTable('ts-' + lg.id, [
      { key: 'team', label: 'Mannschaft', val: (t) => t.team, html: (t) => `<a href="${href(`team/`)}${lg.id}/${enc(t.team)}">${esc(t.team)}</a>` },
      { key: 'sp', label: 'Sp', num: true, val: (t) => t.sp },
      { key: 'goals', label: 'Tore/Sp', num: true, val: (t) => (t.sp ? t.goals / t.sp : 0), html: (t) => avg(t.goals, t.sp) },
      { key: 'against', label: 'Gegentore/Sp', num: true, val: (t) => (t.sp ? -t.against / t.sp : 0), html: (t) => avg(t.against, t.sp) },
      { key: 'half', label: 'HZ-Tore/Sp', num: true, val: (t) => (t.sp ? t.half / t.sp : 0), html: (t) => avg(t.half, t.sp), title: 'Tore in der 1. Halbzeit pro Spiel' },
      { key: 'q7', label: '7m', num: true, val: (t) => (t.a7 ? t.g7 / t.a7 : 0), html: (t) => `${t.g7}/${t.a7} (${pct(t.g7, t.a7)})` },
      { key: 'two', label: "2'/Sp", num: true, val: (t) => (t.rep ? t.two / t.rep : 0), html: (t) => avg(t.two, t.rep), title: '2-Minuten-Strafen pro Spiel (nur Spiele mit Bericht)' },
      { key: 'yellow', label: 'Gelb', num: true, val: (t) => t.yellow },
      { key: 'red', label: 'Rot', num: true, val: (t) => t.red },
    ], ts, 'goals')}</div>`;
  }
  const siblings = D.leagues.filter((l) => l.clubTeam === lg.clubTeam);
  return `<h1>${esc(lg.name)}</h1><p class="sub">${esc(lg.code)} · Saison ${esc(D.season.label)} · ${esc(D.club)}: ${esc(lg.clubTeam)}</p>
    ${siblings.length > 1 ? `<div class="filters">${siblings.map((l) => `<a class="chip ${l === lg ? 'on' : ''}" href="${href('liga/')}${l.id}">${esc(l.name)}</a>`).join('')}</div>` : ''}
    <nav class="tabs">${tabs.map(([k, l]) => `<a href="${href(`liga/`)}${lg.id}/${k}" class="${k === tab ? 'on' : ''}">${l}</a>`).join('')}</nav>${body}`;
}
pageLeague.filter = {};
document.addEventListener('change', (ev) => {
  if (ev.target.id === 'teamFilter') { const id = location.hash.split('/')[3]; pageLeague.filter[id] = ev.target.value; render(); }
  if (ev.target.id === 'season') location.hash = `#/${ev.target.value}/`;
});

// Hauptliga einer Mannschaft = die mit den meisten Spielen
const mainLeague = (lgs) => [...lgs].sort((a, b) => b.games.length - a.games.length)[0];

function pageTeam(id, team) {
  const lg = league(id);
  if (!lg) return '<p>Liga nicht gefunden.</p>';
  const games = lg.games.filter((g) => g.home === team || g.away === team);
  const players = computePlayers(lg).filter((p) => p.team === team);
  const tbl = standingsOf(lg);
  const pos = tbl.findIndex((r) => r.team === team) + 1;
  const me = tbl[pos - 1] || {};
  return `<h1>${esc(team)}</h1><p class="sub"><a href="${href(`liga/`)}${lg.id}">${esc(lg.name)}</a> · Platz ${pos} · ${me.pp}:${me.pm} Punkte · ${me.tp}:${me.tm} Tore</p>
    <div class="card"><h2>Kader & Statistik</h2>${players.length ? sortableTable('team-' + lg.id + team, playerCols(false), players, 'goals') : '<p class="muted">Keine Spielberichte vorhanden.</p>'}</div>
    <div class="card"><h2>Spiele</h2>${games.map((g) => gameRow(g)).join('')}</div>`;
}

function flowChart(r) {
  const goals = r.events.filter((e) => e.type === 'goal' || e.type === 'goal7m');
  if (!goals.length) return '';
  const W = 640, H = 140, toMin = (t) => { const [m, s] = t.split(':').map(Number); return m + s / 60; };
  const pts = [[0, 0], ...goals.map((e) => [toMin(e.time), e.score[0] - e.score[1]])];
  const maxAbs = Math.max(3, ...pts.map((p) => Math.abs(p[1])));
  const x = (m) => 30 + (m / 60) * (W - 40), y = (d) => H / 2 - (d / maxAbs) * (H / 2 - 12);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Torverlauf">
    <line x1="30" x2="${W - 10}" y1="${H / 2}" y2="${H / 2}" stroke="var(--line)"/>
    <line x1="${x(30)}" x2="${x(30)}" y1="6" y2="${H - 6}" stroke="var(--line)" stroke-dasharray="3 3"/>
    <path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2"/>
    <text x="2" y="14">+${maxAbs}</text><text x="2" y="${H - 4}">−${maxAbs}</text>
    <text x="${x(30) + 4}" y="14">HZ</text><text x="${W - 30}" y="${H / 2 - 4}">60'</text>
  </svg><p class="muted" style="font-size:12px;margin:4px 0 0">Tordifferenz aus Sicht der Heimmannschaft (oben = Heim führt)</p>`;
}

function reportComplete(g, r) {
  const n = (side) => r.events.filter((e) => (e.type === 'goal' || e.type === 'goal7m') && e.side === side).length;
  return n('home') === g.hg && n('away') === g.ag;
}

function pageGame(key) {
  const lgId = key.split('-')[0];
  const lg = league(lgId);
  const g = lg?.games.find((x) => x.key === key);
  if (!g) return '<p>Spiel nicht gefunden.</p>';
  const r = D.games[key];
  const label = { goal: 'Tor', goal7m: '7m-Tor', miss7m: '7m verworfen', twoMin: '2 Min', yellow: 'Gelb', red: 'Rot', blue: 'Disq. m. Bericht', timeout: 'Auszeit' };
  const cls = { yellow: 'y', red: 'r', blue: 'r', twoMin: '', goal7m: 'm', miss7m: 'm' };
  const lineup = (side, team) => {
    const ps = computePlayers({ games: [g] }).filter((p) => p.team === team);
    return `<div class="card"><h2>${esc(team)}</h2>${ps.length ? sortableTable(`g-${key}-${side}`, playerCols(false).filter((c) => !['avg', 'games'].includes(c.key)), ps, 'goals') : '<p class="muted">Keine Daten</p>'}</div>`;
  };
  return `<p class="sub" style="margin-top:20px"><a href="${href(`liga/`)}${lg.id}/spiele">← ${esc(lg.name)}</a></p>
    <div class="card"><div class="scoreboard">
      <div class="team"><a href="${href(`team/`)}${lg.id}/${enc(g.home)}">${esc(g.home)}</a></div>
      <div><div class="big">${played(g) ? `${g.hg}:${g.ag}` : '–:–'}</div>${g.half ? `<div class="muted">Halbzeit ${g.half[0]}:${g.half[1]}</div>` : ''}</div>
      <div class="team"><a href="${href(`team/`)}${lg.id}/${enc(g.away)}">${esc(g.away)}</a></div></div>
      <p class="muted" style="text-align:center;margin:12px 0 0">${fmtDate(g.date)}, ${fmtTime(g.date)} Uhr · ${esc(g.venue)} · Spiel ${esc(g.no)}${r?.spectators ? ` · ${r.spectators} Zuschauer` : ''}
      ${/^\d+$/.test(g.sgid || '') ? ` · <a href="https://spo.handball4all.de/misc/sboPublicReports.php?sGID=${g.sgid}" target="_blank" rel="noopener">Spielbericht (PDF)</a>` : ''}</p></div>
    ${r?.events?.length && !reportComplete(g, r) ? '<div class="card muted">Hinweis: Der Spielbericht ist unvollständig. Die Ereignisse ergeben nicht genau den Endstand, deshalb können die Statistiken für dieses Spiel leicht abweichen.</div>' : ''}
    ${r?.events?.length ? `<div class="card"><h2>Torverlauf</h2>${flowChart(r)}</div>
      <div class="grid">${lineup('home', g.home)}${lineup('away', g.away)}</div>
      <div class="card"><h2>Spielverlauf</h2><ul class="events">${r.events.map((e) => `<li class="${e.side === 'away' ? 'away' : ''}">
        <span class="t muted">${e.time}</span><span class="s"><b>${e.score ? e.score.join(':') : ''}</b></span>
        <span class="x"><span class="tag ${cls[e.type] ?? ''}">${label[e.type]}</span>${e.player ? `${esc(e.player)} <span class="muted">(${esc(e.nr)})</span>` : esc(e.side === 'home' ? g.home : g.away)}</span></li>`).join('')}</ul></div>`
      : '<div class="card muted">Für dieses Spiel liegt kein ausgewerteter Spielbericht vor.</div>'}`;
}

// ---------- Router ----------
async function loadIndex() {
  INDEX = await (await fetch('data/index.json', { cache: 'no-store' })).json();
}
async function loadSeason(id, { fresh = false } = {}) {
  if (fresh || !seasonCache[id]) seasonCache[id] = await (await fetch(`data/season-${id}.json`, { cache: 'no-store' })).json();
  return seasonCache[id];
}
// aktuelle Saison = neueste mit Spielen
const defaultSeason = () => (INDEX.seasons.find((s) => s.games > 0) || INDEX.seasons[0])?.id;

async function render() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (!/^\d+$/.test(parts[0] || '')) { location.replace(`#/${defaultSeason()}/${parts.filter(Boolean).join('/')}`); return; }
  const [sid, page, a, b] = parts;
  const season = INDEX.seasons.find((s) => String(s.id) === sid);
  SID = sid;
  document.getElementById('seasonPick').innerHTML = `<select id="season" aria-label="Saison">${INDEX.seasons
    .map((s) => `<option value="${s.id}" ${String(s.id) === sid ? 'selected' : ''}>Saison ${esc(s.label)}${s.games ? '' : ' (keine Spiele)'}</option>`).join('')}</select>`;
  if (!season?.games) {
    D = null;
    document.getElementById('nav').innerHTML = '';
    $app.innerHTML = `<h1>Saison ${esc(season?.label || sid)}</h1><div class="card muted">Für diese Saison liegen auf bwhv.org (noch) keine Spiele vor.
      ${defaultSeason() ? `<a href="#/${defaultSeason()}/">Zur aktuellen Saison</a>` : ''}</div>`;
    return;
  }
  D = await loadSeason(sid);
  let html;
  if (page === 'liga') html = pageLeague(a, b || 'tabelle');
  else if (page === 'team') html = pageTeam(a, b);
  else if (page === 'spiel') html = pageGame(a);
  else html = pageHome();
  $app.innerHTML = html;
  const teams = {};
  for (const lg of D.leagues) (teams[lg.clubTeam] ??= []).push(lg);
  const activeTeam = (page === 'liga' || page === 'team') ? league(a)?.clubTeam : page === 'spiel' ? league(a.split('-')[0])?.clubTeam : null;
  document.getElementById('nav').innerHTML = `<a href="${href('')}" class="${!page ? 'on' : ''}">Verein</a>` +
    Object.entries(teams).map(([t, lgs]) => `<a href="${href('liga/')}${mainLeague(lgs).id}" class="${activeTeam === t ? 'on' : ''}">${esc(t)}</a>`).join('');
}

// ---------- Update-Status ----------
async function refreshStatus() {
  const foot = document.getElementById('foot');
  let st = null;
  if (!refreshStatus.static) {
    try {
      const res = await fetch('api/status', { cache: 'no-store' });
      if (res.ok && /json/.test(res.headers.get('content-type') || '')) st = await res.json();
      else refreshStatus.static = true;   // Online-Version: kein lokaler Server
    } catch { refreshStatus.static = true; }
  }
  const stand = INDEX?.updated ? new Date(INDEX.updated).toLocaleString('de-DE') : '–';
  foot.innerHTML = `Daten: Handball4All / BWHV · Stand ${stand}` + (st ? ` · ${st.running
    ? '<b>Aktualisierung läuft …</b>'
    : `nächste automatische Aktualisierung ${st.next ? new Date(st.next).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '–'} Uhr · <button id="updateNow" type="button">Jetzt aktualisieren</button>`}` +
    (st.lastError ? ` · <span style="color:var(--loss)">Letzte Aktualisierung fehlgeschlagen</span>` : '') +
    (st.lan?.length && /^(localhost|127\.)/.test(location.hostname) ? `<br>Auf dem Handy (gleiches WLAN): <b>${st.lan.map(esc).join(' oder ')}</b>` : '') : '');
  return st;
}
let wasRunning = false;
async function poll() {
  if (refreshStatus.static) {   // Online: alle 5 Minuten prüfen, ob es neue Daten gibt
    if (Date.now() - (poll.last || 0) < 5 * 60 * 1000) return;
    poll.last = Date.now();
    const before = INDEX?.updated;
    try { await loadIndex(); } catch { return; }
    if (INDEX.updated !== before) { for (const k of Object.keys(seasonCache)) delete seasonCache[k]; await render(); }
    await refreshStatus();
    return;
  }
  const st = await refreshStatus();
  if (wasRunning && st && !st.running) {   // Update fertig → Daten neu laden
    await loadIndex();
    for (const k of Object.keys(seasonCache)) delete seasonCache[k];
    await render();
    await refreshStatus();
  }
  wasRunning = !!st?.running;
}
document.addEventListener('click', async (ev) => {
  if (ev.target.id !== 'updateNow') return;
  ev.target.disabled = true;
  await fetch('api/update', { method: 'POST' });
  wasRunning = true;
  poll();
});

window.addEventListener('hashchange', async () => { await render(); window.scrollTo(0, 0); });
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js');
(async () => {
  await loadIndex();
  await render();
  await poll();
  setInterval(poll, 15000);
})();

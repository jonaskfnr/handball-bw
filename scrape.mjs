// Liest Saisons, Ligen, Spiele, Tabellen und Spielbericht-Nummern von der öffentlichen
// Ergebnisseite auf bwhv.org – so wie ein Besucher sie im Browser sieht (unsichtbarer Chrome/Edge).
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const PAGE = 'https://www.bwhv.org/spielbetrieb/ergebnisse/tabellen';
const BROWSERS = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',             // GitHub Actions (Ubuntu)
  '/usr/bin/chromium-browser',
].filter(Boolean);

export async function openSite() {
  const executablePath = BROWSERS.find((p) => fs.existsSync(p));
  if (!executablePath) throw new Error('Kein Chrome/Edge gefunden (CHROME_PATH setzen).');
  const browser = await chromium.launch({ executablePath, headless: true });
  const page = await browser.newPage();
  await page.goto(`${PAGE}#/schedule`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('select option[value="216"]', { state: 'attached', timeout: 60000 });

  async function go(hash, ready) {
    await page.evaluate((h) => { location.hash = h; }, hash);
    await page.waitForFunction(ready.fn, ready.arg, { timeout: 30000, polling: 300 });
    await page.waitForTimeout(500);
  }

  return {
    close: () => browser.close(),

    /** Saisons (nur Hallenrunden) aus der Auswahlliste */
    async seasons(og) {
      return page.evaluate(() => {
        const sel = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => /^\d\d\/\d\d$/.test(o.text.trim())));
        return [...sel.options].map((o) => ({ id: +o.value, label: o.text.trim() })).filter((s) => /^\d\d\/\d\d$/.test(s.label));
      });
    },

    /** Ligen des Vereins in einer Saison */
    async clubLeagues(og, clubId, season) {
      const year = `20${season.label.slice(0, 2)}/20${season.label.slice(3)}`;
      await go(`#/club?ogId=${og}&cId=${clubId}&pId=${season.id}`, {
        fn: ([y, c]) => location.hash.includes(`cId=${c}&`) && document.body.innerText.includes(`Hallenrunde ${y}`),
        arg: [year, clubId],
      });
      await page.waitForTimeout(2500); // Ligenliste nachladen lassen
      return page.evaluate(() => {
        const seen = new Map();
        for (const a of document.querySelectorAll('a[href*="#/league"]')) {
          const p = new URLSearchParams(a.getAttribute('href').split('?')[1]);
          seen.set(p.get('lId'), { id: +p.get('lId'), og: +p.get('ogId'), code: a.textContent.trim() });
        }
        const name = (document.body.innerText.match(/\n\s*([^\n]+?) \(\d+\) - Hallenrunde/) || [])[1] || null;
        return { name, leagues: [...seen.values()] };
      });
    },

    /** Spiele, offizielle Tabelle und Berichtsnummern einer Liga */
    async league(lg, season) {
      await go(`#/league?ogId=${lg.og}&pId=${season.id}&lId=${lg.id}&allGames=1`, {
        fn: (code) => [...document.querySelectorAll('td')].some((td) => td.textContent.trim() === code) &&
          document.body.innerText.includes('Aktueller Tabellenstand'),
        arg: lg.code,
      });
      return page.evaluate(() => {
        const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
        const title = [...document.querySelectorAll('h1,h2,h3,h4,h5,div,span')]
          .map(txt).find((t) => / - Hallenrunde \d{4}\/\d{4}$/.test(t) && t.length < 140) || '';
        const tables = [...document.querySelectorAll('table')];
        const games = [];
        let standings = [];
        for (const t of tables) {
          const head = txt(t.querySelector('tr'));
          if (/^Staffel Nr\./.test(head)) {
            for (const tr of [...t.querySelectorAll('tr')].slice(1)) {
              const td = [...tr.querySelectorAll('td')].map(txt);
              if (td.length < 7 || !/^\d+$/.test(td[1])) continue;
              const rep = tr.querySelector('a[href*="sboPublicReports"]');
              games.push({ no: td[1], when: td[2], hall: td[3], homeShort: td[4], awayShort: td[5], result: td[6], note: td[7] || '',
                sgid: rep ? rep.href.split('sGID=')[1] : null });
            }
          }
          if (/^Platz Mannschaft/.test(head)) {
            standings = [...t.querySelectorAll('tr')].slice(1).map((tr) => [...tr.querySelectorAll('td')].map(txt))
              .filter((c) => c.length >= 8)
              .map((c) => ({ pos: c[0], team: c[1], sp: +c[2], s: +c[3], u: +c[4], n: +c[5], goals: c[6], points: c[7] }));
          }
        }
        return { title: title.replace(/ - Hallenrunde.*$/, ''), games, standings };
      });
    },
  };
}

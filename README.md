# Handball BW – Ergebnisse & Statistiken

Schlichte, werbefreie Übersicht für alle Senioren-Mannschaften des **Handballverein Stutensee**
(bis 2025/26: SG Stutensee-Weingarten) –
jeweils mit der ganzen Liga, Tabellen, Spielen, Torschützen, Teamstatistik und Spielansicht.

## Starten

```powershell
node C:\Users\jonas\handball-bw\serve.mjs
```

Dann http://localhost:4400 öffnen. Das Terminal-Fenster offen lassen (Beenden mit Strg+C).

Voraussetzungen: Node.js, Google Chrome oder Microsoft Edge, Git für Windows (für `pdftotext`).
Einmalig im Ordner: `npm install`.

## Desktop-Verknüpfung

Doppelklick auf **„Handball BW“** (Desktop oder Startmenü). `HandballBW.vbs` startet den Server unsichtbar
(falls er nicht schon läuft) und öffnet die App als eigenes Chrome-Fenster. Der Server läuft danach im Hintergrund
weiter und aktualisiert die Daten.

Verknüpfungen neu anlegen: `.\install-shortcuts.ps1` – mit `-Autostart` startet der Server zusätzlich bei jeder Anmeldung.
Symbol neu erzeugen: `node tools/make-icons.mjs`.

## Online-Version (Handy, überall)

**https://jonaskfnr.github.io/handball-bw/**

GitHub aktualisiert die Daten alle 3 Stunden automatisch (Workflow `.github/workflows/update.yml`),
auch wenn der PC aus ist. Sofort aktualisieren: auf GitHub → Actions → „Daten aktualisieren & veröffentlichen“ → „Run workflow“.

Aufs Handy: Adresse in Chrome öffnen → ⋮ → **„App installieren“** bzw. „Zum Startbildschirm hinzufügen“.

## Handy im Heimnetz (ohne Internet-Hosting)

Über die Verknüpfung läuft der Server im Heimnetz-Modus (`--lan`). Unten auf der Seite steht dann
„Auf dem Handy (gleiches WLAN): http://192.168.…:4400“.

1. Handy im selben WLAN wie der PC, die Adresse in Chrome öffnen.
2. ⋮ → **„Zum Startbildschirm hinzufügen“** → „Handball BW“ erscheint als App-Symbol.

Funktioniert nur, wenn der PC an ist und beide im selben (privaten) WLAN sind. Beim ersten Start fragt die
Windows-Firewall eventuell, ob Node.js Verbindungen annehmen darf: nur **private Netzwerke** erlauben.
In öffentlichen WLANs (Uni, Café) ist der Zugriff vom Handy nicht möglich bzw. nicht gedacht.

## Saisons

Oben rechts lässt sich die Saison wählen. Die App öffnet automatisch die **neueste Saison mit Spielen**.
Sobald bwhv.org für eine neue Saison Spiele führt, springt sie von selbst dorthin.

Hinweis: bwhv.org führt die Saisons 24/25, 25/26 und 26/27. Für 24/25 (vor Gründung des BWHV) lassen sich
die Ligaseiten dort nicht öffnen.

Der Verein spielt je nach Saison unter verschiedenen Kennungen: ab 26/27 „Handballverein Stutensee“ (`cId=1362`),
davor „SG Stutensee-Weingarten“ (`cId=8366`). Beide stehen in `config/club.json` unter `clubIds`.

## Automatische Aktualisierung

Solange `serve.mjs` läuft, werden die Daten aktualisiert
- beim Start (wenn der Stand älter als 1 Stunde ist),
- danach alle 3 Stunden (änderbar: `$env:UPDATE_HOURS = 1` vor dem Start),
- oder sofort über „Jetzt aktualisieren“ unten auf der Seite.

Abgeschlossene Saisons werden aus dem Zwischenspeicher genommen, nur die aktuelle wird neu gelesen.

Manuell geht es auch:
```powershell
node C:\Users\jonas\handball-bw\update.mjs           # normal
node C:\Users\jonas\handball-bw\update.mjs --full    # alle Saisons neu lesen
node C:\Users\jonas\handball-bw\update.mjs --offline # nur neu auswerten, ohne Internet
```

## Woher die Daten kommen

| Was | Quelle |
|---|---|
| Saisons, Ligen, Spiele, Ergebnisse, offizielle Tabelle, Spielbericht-Nummern | Ergebnisseite auf bwhv.org, gelesen von einem unsichtbaren Chrome/Edge (`scrape.mjs`) |
| Hallennamen | iCal-Export je Liga |
| Spieler-Statistiken | Spielbericht-PDFs von Handball4All (`report.mjs`, Abschnitt „Spielverlauf“) |

Einige Spielberichte sind im Original unvollständig; die App weist im Spiel darauf hin.

## Dateien

- `serve.mjs` – Webserver + automatische Aktualisierung
- `update.mjs` – holt und wertet die Daten aus, schreibt `public/data/`
- `scrape.mjs` – liest bwhv.org; `report.mjs` – liest die PDFs
- `config/club.json` – Verein (für einen anderen Verein die `clubIds` aus der bwhv-URL `cId=` eintragen)
- `cache/` – Zwischenspeicher (darf gelöscht werden)

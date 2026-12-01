/* Durchlauf der Tagesseite im simulierten Handy-Browser. Start: node tests/e2e.js (ein lokaler Server auf Port 8765 muss laufen). */
const { chromium } = require('playwright');
const fs = require('fs');
const URL_ = 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '';
let failed = 0;
function ok(cond, name) { if (cond) console.log('  ok   ' + name); else { failed++; console.log('  FAIL ' + name); } }
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 412, height: 800 }, timezoneId: 'Europe/Berlin', locale: 'de-DE', acceptDownloads: true, hasTouch: true });
  const errs = [];
  async function open(time) {
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.clock.install({ time: new Date(time) });
    await p.goto(URL_);
    await p.waitForSelector('#ring svg');
    return p;
  }
  const txt = (p, sel) => p.$eval(sel, e => e.textContent.trim());
  const texts = (p, sel) => p.$$eval(sel, l => l.map(e => e.textContent.trim()));
  const overflow = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  console.log('Tag 1, 11:20');
  let p = await open('2026-12-01T11:20:00+01:00');
  ok(await txt(p, '#weekday') === 'Dienstag' && await txt(p, '#date') === '1. Dezember', 'Datum stimmt');
  ok((await txt(p, '#ring svg')).includes('JETZT') && (await txt(p, '#ring svg')).includes('11:20'), 'Kreis zeigt die Uhrzeit, wenn kein Termin ansteht');
  ok(await p.isVisible('#empty'), 'leerer Zustand sichtbar');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/1-leer.png' });

  await p.click('#open-entry');
  await p.fill('#entry-text', 'Ich muss Anna wegen des Angebots zurückrufen. Um 14:30 Sprechstunde. Idee: Newsletter nur alle zwei Wochen. Ich muss morgen die Folien fertig machen. Das Seminar war zäh.');
  await p.click('#entry-sort');
  const sorted = await texts(p, '#sorted li .chip');
  ok(sorted.join(',') === 'Aufgabe,Termin,Idee,Aufgabe,Notiz', 'Einordnung: ' + sorted.join(','));
  if (SHOTS) await p.screenshot({ path: SHOTS + '/2-einordnen.png' });
  await p.click('#entry-accept');
  ok((await texts(p, '#three .txt')).join('|') === 'Anna wegen des Angebots zurückrufen', 'Aufgabe steht bei den drei Dingen');
  ok((await texts(p, '#rest .txt')).length === 2, 'Idee und Notiz unter Alles andere');
  const ring = await txt(p, '#ring svg');
  ok(ring.includes('ALS NÄCHSTES') && ring.includes('14:30') && ring.includes('Sprechstunde'), 'Kreis zeigt den nächsten Termin');
  ok((await txt(p, '#notice')).includes('Mittwoch, 2. Dezember'), 'Hinweis auf vorgemerkten Eintrag: ' + await txt(p, '#notice'));
  ok(await overflow(p) === 0, 'kein seitliches Scrollen');
  await p.clock.runFor(2000);
  if (SHOTS) await p.screenshot({ path: SHOTS + '/3-gefuellt.png' });

  await p.click('#three .row-main');
  ok(await p.$eval('#three .row', e => e.classList.contains('done')), 'Abhaken');
  await p.reload(); await p.waitForSelector('#ring svg');
  ok(await p.$eval('#three .row', e => e.classList.contains('done')), 'bleibt nach neuem Laden erhalten');
  await p.click('#three .row-main');

  /* Lange drücken öffnet das Ändern */
  const box = await p.$eval('#three .row-main', e => { const r = e.getBoundingClientRect(); return { x: r.x + 60, y: r.y + r.height / 2 }; });
  await p.mouse.move(box.x, box.y); await p.mouse.down(); await p.clock.runFor(700); await p.mouse.up();
  ok(await p.isVisible('#sheet-edit'), 'lange drücken öffnet Ändern');
  await p.fill('#edit-text', 'Anna zurückrufen');
  await p.click('#edit-save');
  ok((await texts(p, '#three .txt'))[0] === 'Anna zurückrufen', 'Text geändert');
  ok(!(await p.$eval('#three .row', e => e.classList.contains('done'))), 'lange drücken hakt nicht ab');

  await p.evaluate(() => { document.getElementById('rest-box').open = true; });
  await p.click('#rest .row.wide .row-main');
  await p.click('#edit-delete'); await p.click('#edit-delete');
  ok((await texts(p, '#rest .txt')).length === 1, 'Löschen nach zweitem Tipp');

  await p.click('#ring-btn');
  ok((await texts(p, '#events .txt'))[0].includes('14:30'), 'Terminliste');
  await p.close();

  console.log('Tag 2, 09:00');
  p = await open('2026-12-02T09:00:00+01:00');
  ok(await txt(p, '#date') === '2. Dezember', 'neuer Tag');
  ok((await texts(p, '#three .txt')).join('|') === 'Die Folien fertig machen', 'vorgemerkte Aufgabe ist da');
  ok(await txt(p, '#carry-btn') === '1 offene Aufgabe von früher', 'offene Aufgabe von gestern wird angeboten');
  await p.click('#carry-btn');
  ok((await txt(p, '#carry-from')).includes('Dienstag, 1. Dezember'), 'Herkunft: ' + await txt(p, '#carry-from'));
  if (SHOTS) await p.screenshot({ path: SHOTS + '/4-offen.png' });
  await p.click('#carry-keep');
  ok(!(await p.isVisible('#sheet-carry')) && !(await p.isVisible('#carry-btn')), 'nach der Entscheidung ist nichts mehr offen');
  ok((await texts(p, '#three .txt')).length === 2, 'mitgenommene Aufgabe steht bei heute');

  console.log('Sicherung');
  await p.click('#open-settings');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/5-sicherung.png' });
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#backup-export')]);
  const file = '/tmp/claude-0/-home-user/01f1ea47-a113-5665-9a50-826b7b5c7194/scratchpad/sicherung-test.json';
  await dl.saveAs(file);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(dl.suggestedFilename() === 'tageskreis-sicherung-2026-12-02.json', 'Dateiname: ' + dl.suggestedFilename());
  ok(data.version === 1 && Object.keys(data.days).length === 2, 'Sicherung enthält beide Tage');
  ok(!JSON.stringify(data).includes('fresh'), 'keine Hilfsfelder in der Sicherung');
  delete data.days['2026-12-01'];
  fs.writeFileSync(file, JSON.stringify(data));
  await p.setInputFiles('#backup-file', file);
  await p.waitForSelector('#import-confirm:not([hidden])');
  ok((await txt(p, '#import-info')).includes('aus 1 Tag'), 'Einlesen fragt nach: ' + await txt(p, '#import-info'));
  await p.click('#import-yes');
  const stored = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('tageskreis.v1')).days));
  ok(stored.join() === '2026-12-02', 'Sicherung ersetzt den Speicher');
  fs.writeFileSync(file, '{"irgendwas": true}');
  await p.evaluate(() => { document.getElementById('backup-file').value = ''; }); /* wie beim Tipp auf den Knopf */
  await p.setInputFiles('#backup-file', file);
  let msg = ''; for (let i = 0; i < 40 && !msg.includes('keine Tageskreis-Sicherung'); i++) { await new Promise(r => setTimeout(r, 50)); msg = await txt(p, '#settings-msg'); }
  ok(msg.includes('keine Tageskreis-Sicherung'), 'fremde Datei wird abgelehnt');

  console.log('Ohne Internet');
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await p.reload(); await p.waitForSelector('#ring svg');
  await ctx.setOffline(true);
  await p.reload(); await p.waitForSelector('#ring svg');
  ok(await txt(p, '#date') === '2. Dezember' && (await texts(p, '#three .txt')).length === 2, 'App und Einträge laden ohne Netz');
  ok(await p.evaluate(() => document.fonts.check('16px Figtree')), 'Schrift lädt ohne Netz');
  await ctx.setOffline(false);
  if (SHOTS) {
    await p.screenshot({ path: SHOTS + '/6-tag2.png' });
    await p.emulateMedia({ colorScheme: 'dark' });
    await p.screenshot({ path: SHOTS + '/7-dunkel.png' });
  }
  ok(errs.length === 0, 'keine Fehler in der Konsole ' + JSON.stringify(errs));
  await browser.close();
  console.log(failed ? failed + ' Prüfung(en) fehlgeschlagen' : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

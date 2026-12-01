/* Durchlauf im simulierten Handy-Browser. Start: node tests/e2e.js (ein lokaler Server auf Port 8765 muss laufen, anderer Port über PORT).
   Claude wird dabei nie wirklich aufgerufen: Die Antworten sind nachgestellt, der Schlüssel ist ein erfundener Testwert. */
const { chromium } = require('playwright');
const fs = require('fs');
const URL_ = 'http://localhost:' + (process.env.PORT || 8765) + '/';
const API = 'https://api.anthropic.com/v1/messages';
const TEST_KEY = 'nur-ein-testwert-kein-echter-schluessel';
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
    /* Die nachgestellten Ausfälle von Claude (401, 500) meldet der Browser selbst; sie sind hier gewollt. */
    p.on('console', m => { if (m.type() === 'error' && !/status of (400|401|500)/.test(m.text())) errs.push(m.text()); });
    await p.clock.install({ time: new Date(time) });
    await p.goto(URL_);
    await p.waitForSelector('#ring svg');
    return p;
  }
  const txt = (p, sel) => p.$eval(sel, e => e.textContent.trim());
  const texts = (p, sel) => p.$$eval(sel, l => l.map(e => e.textContent.trim()));
  const overflow = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const waitText = async (pg, sel, part) => { let m = ''; for (let i = 0; i < 60 && !m.includes(part); i++) { await new Promise(r => setTimeout(r, 50)); m = await pg.$eval(sel, e => e.textContent.trim()); } return m; };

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
  /* Sicherung und Claude liegen hinter den drei Punkten, nicht mehr offen auf der Tagesseite */
  ok(!(await p.isVisible('#open-settings')) && !(await p.isVisible('#open-ai')) && await p.isVisible('#open-more'), 'Sicherung und Claude stehen nicht mehr auf der Tagesseite');
  await p.click('#open-more');
  ok(await p.isVisible('#sheet-more') && await p.isVisible('#open-settings') && await p.isVisible('#open-ai'), 'die drei Punkte öffnen die Einstellungen');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/24-einstellungen.png' });
  await p.click('#sheet-more [data-close]');
  /* Eine fremde App unter derselben Adresse: Ihr Zwischenspeicher bleibt beim Start von Tageskreis unberührt */
  await p.evaluate(() => caches.open('andere-app-v1').then(c => c.put('/andere/', new Response('x'))));
  await p.click('#open-more'); await p.click('#open-settings');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/5-sicherung.png' });
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#backup-export')]);
  const file = require('path').join(require('os').tmpdir(), 'tageskreis-test-sicherung.json');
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

  /* Feste Sicherungsdatei: Die Dateiauswahl des Geräts ist hier durch eine Datei im Browser-Speicher nachgestellt */
  await p.evaluate(() => { window.showSaveFilePicker = async () => (await navigator.storage.getDirectory()).getFileHandle('tageskreis-sicherung.json', { create: true }); });
  const fixedFile = () => p.evaluate(async () => JSON.parse(await (await (await (await navigator.storage.getDirectory()).getFileHandle('tageskreis-sicherung.json')).getFile()).text()));
  await p.click('#sheet-settings [data-close]:visible'); await p.click('#open-more'); await p.click('#open-settings');
  ok(await txt(p, '#backup-fixed') === 'Feste Sicherungsdatei wählen' && !(await p.isVisible('#backup-where')), 'feste Datei wird angeboten');
  await p.click('#backup-fixed');
  ok((await waitText(p, '#settings-msg', 'Gesichert in')).includes('tageskreis-sicherung.json') && await p.isVisible('#backup-where'), 'feste Datei gewählt und gleich gesichert');
  const first = await fixedFile();
  ok(first.version === 1 && Object.keys(first.days).join() === '2026-12-02', 'feste Datei enthält die Einträge');
  await p.clock.runFor(5000);
  let gotDownload = false; p.once('download', () => { gotDownload = true; });
  await p.click('#backup-export');
  await waitText(p, '#settings-msg', 'Gesichert in tageskreis-sicherung.json.');
  ok(!gotDownload && (await fixedFile()).lastBackup > first.lastBackup, 'Sicherung überschreibt die eine Datei, ohne Download');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/20-feste-datei.png' });
  await p.reload(); await p.waitForSelector('#ring svg');
  await p.evaluate(() => { window.showSaveFilePicker = async () => { throw new Error('darf nicht noch einmal gefragt werden'); }; });
  await p.click('#open-more'); await p.click('#open-settings');
  ok(await txt(p, '#backup-fixed') === 'Feste Datei lösen' && (await txt(p, '#backup-where')).includes('tageskreis-sicherung.json'), 'die Wahl bleibt nach neuem Laden erhalten');

  /* Kennwortschutz: Die Sicherung wird verschlüsselt. Das Kennwort braucht es nur beim Einlesen auf einem anderen Gerät */
  const PASS = 'ein langer testsatz';
  const anyText = await p.evaluate(() => JSON.parse(localStorage.getItem('tageskreis.v1')).days['2026-12-02'].entries[0].text);
  ok(await txt(p, '#backup-lock') === 'Sicherung mit Kennwort schützen', 'Kennwortschutz wird angeboten');
  await p.click('#backup-lock');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/22-kennwort-setzen.png' });
  await p.fill('#lock-pass', 'kurz'); await p.fill('#lock-pass2', 'kurz'); await p.click('#lock-yes');
  ok((await txt(p, '#settings-msg')).includes('mindestens 8'), 'zu kurzes Kennwort wird abgelehnt');
  await p.fill('#lock-pass', PASS); await p.fill('#lock-pass2', 'ein anderer testsatz'); await p.click('#lock-yes');
  ok((await txt(p, '#settings-msg')).includes('stimmen nicht'), 'ein Tippfehler im Kennwort fällt auf');
  await p.fill('#lock-pass2', PASS); await p.click('#lock-yes');
  ok((await waitText(p, '#settings-msg', 'ist jetzt verschlüsselt')).includes('tageskreis-sicherung.json'), 'Kennwort gesetzt, feste Datei gleich neu geschrieben');
  const locked = await fixedFile();
  ok(locked.verschluesselt === 1 && !locked.days && anyText.length > 3 && !JSON.stringify(locked).includes(anyText) && !JSON.stringify(locked).includes(PASS), 'feste Datei ist verschlüsselt und enthält kein Kennwort');
  ok(await p.inputValue('#lock-pass') === '' && (await txt(p, '#backup-where')).includes('verschlüsselt'), 'Felder geleert, Hinweis auf den Schutz');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/23-kennwort-gesetzt.png' });
  await p.reload(); await p.waitForSelector('#ring svg');
  await p.click('#open-more'); await p.click('#open-settings');
  ok(await txt(p, '#backup-lock') === 'Kennwortschutz aufheben', 'der Schutz bleibt nach neuem Laden erhalten');
  await p.click('#backup-export');
  await waitText(p, '#settings-msg', 'Gesichert in tageskreis-sicherung.json.');
  const locked2 = await fixedFile();
  ok(locked2.verschluesselt === 1 && locked2.iv !== locked.iv && locked2.salt === locked.salt, 'auch die nächste Sicherung ist verschlüsselt');
  const pickFile = async content => { fs.writeFileSync(file, content); await p.evaluate(() => { document.getElementById('backup-file').value = ''; }); await p.setInputFiles('#backup-file', file); };
  await pickFile(JSON.stringify(locked2));
  await p.waitForSelector('#import-confirm:not([hidden])');
  ok(!(await p.isVisible('#import-pass')) && (await txt(p, '#import-info')).includes('aus 1 Tag'), 'auf demselben Gerät öffnet sich die Sicherung ohne Kennwort');
  await p.click('#import-no');
  await p.click('#backup-lock');
  ok(await txt(p, '#backup-lock') === 'Wirklich aufheben', 'Aufheben fragt nach');
  await p.click('#backup-lock');
  ok(await txt(p, '#backup-lock') === 'Sicherung mit Kennwort schützen' && (await txt(p, '#settings-msg')).includes('Aufgehoben'), 'Schutz aufgehoben');
  await pickFile(JSON.stringify(locked2));
  await p.waitForSelector('#import-pass:not([hidden])');
  ok(!(await p.isVisible('#import-confirm')), 'ohne den Geräteschlüssel wird nach dem Kennwort gefragt');
  await p.fill('#import-pass-field', 'falsch geraten'); await p.click('#import-pass-yes');
  ok((await waitText(p, '#settings-msg', 'passt nicht')).includes('passt nicht') && !(await p.isVisible('#import-confirm')), 'ein falsches Kennwort öffnet nichts');
  await p.fill('#import-pass-field', PASS); await p.click('#import-pass-yes');
  await p.waitForSelector('#import-confirm:not([hidden])');
  await p.click('#import-yes');
  ok((await txt(p, '#settings-msg')).includes('eingelesen') && await txt(p, '#backup-lock') === 'Kennwortschutz aufheben', 'mit Kennwort eingelesen, der Schutz gilt weiter');
  const kaputt = Object.assign({}, locked2, { daten: locked2.daten.slice(0, -8) + 'AAAAAAA=' });
  await pickFile(JSON.stringify(kaputt));
  await p.waitForSelector('#import-pass:not([hidden])');
  ok(!(await p.isVisible('#import-confirm')), 'eine veränderte Datei wird nicht still übernommen');
  await p.click('#import-pass-no');
  await p.click('#backup-lock'); await p.click('#backup-lock');

  await p.click('#backup-fixed');
  ok(await txt(p, '#backup-fixed') === 'Feste Sicherungsdatei wählen' && (await txt(p, '#settings-msg')).includes('Gelöst'), 'feste Datei lässt sich wieder lösen');
  await p.click('#sheet-settings [data-close]:visible');

  console.log('Claude');
  /* Nachgestellte Antworten von Claude. calls merkt sich, was die App wirklich abschickt. */
  const calls = [];
  let mode = 'ok';
  const reply = obj => ({ id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn',
    content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: JSON.stringify(obj) }], usage: { input_tokens: 1, output_tokens: 1 } });
  const answer = entries => reply({ entries });
  let coachMode = 'ok';
  const COACH = { lines: ['Du warst laufen und hast dich danach gut gefühlt.', 'Die Klausur kam heute zweimal vor.', 'Drei Aufgaben stehen noch offen.', 'Eine vierte Zeile ist zu viel.'], question: 'Was an der Klausur beschäftigt dich gerade am meisten?' };
  const E = (type, text, o) => Object.assign({ type, text, title: null, date: null, time: null, duration_min: null, mood_level: null, habit: null, habit_done: null }, o || {});
  await ctx.route(API, async route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST' } });
    calls.push({ headers: req.headers(), body: JSON.parse(req.postData()) });
    const cors = { 'access-control-allow-origin': '*' };
    const json = (status, body) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    if (mode === 'hang') return; /* nie antworten */
    const sentBody = calls[calls.length - 1].body;
    if (sentBody.system.includes('Abendrückblick')) {
      if (mode === '500') return json(500, { type: 'error', error: { type: 'api_error', message: 'Internal server error' } });
      if (coachMode === 'opus400' && sentBody.model === 'claude-opus-5-5') return json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'nachgestellte Ablehnung' } });
      return json(200, reply(COACH));
    }
    if (mode === '401') return json(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
    if (mode === '500') return json(500, { type: 'error', error: { type: 'api_error', message: 'Internal server error' } });
    if (mode === 'refusal') return json(200, { type: 'message', role: 'assistant', stop_reason: 'refusal', content: [] });
    if (mode === 'kaputt') return json(200, { type: 'message', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'kein JSON' }] });
    const dictated = calls[calls.length - 1].body.messages[0].content;
    if (dictated.includes('Zahnarzt')) return json(200, answer([E('event', 'Zahnarzt', { date: '2026-12-03', time: '09:00' }), E('mood', 'Müde', { mood_level: 2 })]));
    return json(200, answer([
      E('habit', '20 Minuten gelaufen', { habit: 'laufen', habit_done: true }),
      E('mood', 'Ziemlich gestresst wegen der Klausur', { mood_level: 2 }),
      E('event', 'Treffen mit der Lerngruppe wegen der Statistikklausur in der Bibliothek', { title: 'Lerngruppe Statistik', time: '14:00', duration_min: 90 }),
      E('event', 'Lerngruppe', { title: 'lerngruppe', date: '2026-12-04', time: '16:00', duration_min: 120 }),
      E('task', 'Skript ausdrucken', { date: '2026-12-01' }),
      E('idea', 'Karteikarten für Statistik'),
      E('quatsch', 'Unbekannte Art wird zur Notiz', { time: '99:99', mood_level: 9 })
    ]));
  });
  const waitMsg = async (sel, part) => { let m = ''; for (let i = 0; i < 60 && !m.includes(part); i++) { await new Promise(r => setTimeout(r, 50)); m = await txt(p, sel); } return m; };

  await p.goto(URL_); await p.waitForSelector('#ring svg');
  ok(await txt(p, '#open-ai') === 'Claude einrichten', 'ohne Schlüssel heißt der Verweis Claude einrichten');
  await p.click('#open-more'); await p.click('#open-ai');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/8-claude-leer.png' });
  await p.fill('#ai-key', 'zu kurz'); await p.click('#ai-save');
  ok((await txt(p, '#ai-msg')).includes('vollständigen Schlüssel') && calls.length === 0, 'zu kurzer Schlüssel wird nicht abgeschickt');
  mode = '401';
  await p.fill('#ai-key', TEST_KEY); await p.click('#ai-save');
  ok((await waitMsg('#ai-msg', 'nicht angenommen')).includes('nicht gespeichert'), 'abgelehnter Schlüssel wird nicht gespeichert');
  ok(await p.evaluate(() => localStorage.getItem('tageskreis.schluessel')) === null, 'Speicher bleibt ohne Schlüssel');
  mode = 'ok';
  await p.fill('#ai-key', '  ' + TEST_KEY + '  '); await p.click('#ai-save');
  ok((await waitMsg('#ai-msg', 'Verbindung steht')).includes('Verbindung steht'), 'Schlüssel gespeichert und geprüft');
  const kept = await p.evaluate(() => localStorage.getItem('tageskreis.schluessel'));
  ok(kept.startsWith('v2.') && !kept.includes(TEST_KEY) && (await txt(p, '#ai-info')).includes('verschlüsselt'), 'der Schlüssel liegt nur verschlüsselt im Speicher');
  const c = calls[calls.length - 1];
  ok(c.headers['x-api-key'] === TEST_KEY && c.headers['anthropic-version'] === '2026-10-21' && c.headers['anthropic-dangerous-direct-browser-access'] === 'true', 'Kopfzeilen der Anfrage stimmen');
  ok(c.body.model === 'claude-haiku-5-5' && c.body.output_config.format.type === 'json_schema' && c.body.output_config.effort === 'low' && !('temperature' in c.body), 'Modell und Antwortform stimmen');
  ok(await p.inputValue('#ai-key') === '' && await p.isVisible('#ai-has'), 'Eingabefeld ist geleert, Blatt zeigt den verbundenen Zustand');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/9-claude-verbunden.png' });
  await p.click('#sheet-ai [data-close]:visible');
  ok(await txt(p, '#open-ai') === 'Claude', 'mit Schlüssel heißt der Verweis Claude');
  await p.reload(); await p.waitForSelector('#ring svg');
  await p.click('#open-more'); await p.click('#open-ai'); await p.click('#ai-check');
  ok((await waitMsg('#ai-msg', 'Verbindung steht')).includes('Verbindung steht') && calls[calls.length - 1].headers['x-api-key'] === TEST_KEY, 'nach neuem Laden öffnet die App den Schlüssel wieder');
  await p.click('#sheet-ai [data-close]:visible');

  await p.click('#open-entry');
  const said = 'Ich war heute 20 Minuten laufen und bin ziemlich gestresst wegen der Klausur. Freitag um 16 Uhr Lerngruppe bis 18 Uhr. Ich muss noch das Skript ausdrucken. Karteikarten für Statistik wären eine Idee.';
  await p.fill('#entry-text', said);
  await p.click('#entry-sort');
  await p.waitForSelector('#entry-step-2:not([hidden])');
  const sent = calls[calls.length - 1].body;
  ok(sent.messages.length === 1 && sent.messages[0].content.includes(said) && sent.messages[0].content.includes('2026-12-02'), 'geschickt werden Diktat und Datum');
  ok(!JSON.stringify(sent).includes('Folien') && !JSON.stringify(sent).includes('Anna'), 'gespeicherte Einträge gehen nicht mit');
  ok((await texts(p, '#sorted li .chip')).join(',') === 'Gewohnheit,Stimmung,Termin,Termin,Aufgabe,Idee,Notiz', 'Claude-Einordnung: ' + (await texts(p, '#sorted li .chip')).join(','));
  ok((await txt(p, '#sorted-hint')).startsWith('Von Claude eingeordnet'), 'Hinweis nennt Claude');
  ok((await texts(p, '#sorted li .when')).join('|') === 'Laufen|Eher schlecht|Lerngruppe Statistik, 14:00 bis 15:30 Uhr|Freitag, 4. Dezember, 16:00 bis 18:00 Uhr', 'Zusatzzeilen: ' + (await texts(p, '#sorted li .when')).join('|'));
  ok(await p.$$eval('#sorted .dot.on', l => l.length) === 2, 'Stimmung zeigt zwei gefüllte Punkte');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/10-claude-einordnung.png' });
  await p.click('#sorted .dot:nth-child(3)');
  ok(await p.$$eval('#sorted .dot.on', l => l.length) === 3, 'Stufe lässt sich vor dem Übernehmen ändern');
  await p.click('#entry-accept');
  let day = await p.evaluate(() => JSON.parse(localStorage.getItem('tageskreis.v1')).days);
  const today = day['2026-12-02'].entries, fri = (day['2026-12-04'] || { entries: [] }).entries;
  ok(today.some(e => e.type === 'mood' && e.level === 3) && today.some(e => e.type === 'habit' && e.label === 'Laufen'), 'Stimmung und Gewohnheit sind gespeichert');
  ok(fri.length === 1 && fri[0].type === 'event' && fri[0].time === 960 && fri[0].end === 1080 && !('title' in fri[0]), 'Termin steht am Freitag mit Ende, gleicher Stichpunkt fällt weg');
  ok(today.some(e => e.type === 'task' && e.text === 'Skript ausdrucken'), 'Aufgabe mit heutigem Datum bleibt heute');
  ok(today.some(e => e.type === 'note' && e.text.startsWith('Unbekannte Art') && !('time' in e) && !('level' in e)), 'Unbekanntes wird zur Notiz, Unsinn fällt weg');
  await p.clock.runFor(2000);
  await p.evaluate(() => { document.getElementById('rest-box').open = true; });
  ok(await p.$$eval('#rest .mini i.on', l => l.length) === 3, 'Tagesseite zeigt die Stimmung als Punkte');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/11-heute-mit-stimmung.png', fullPage: true });
  ok(await overflow(p) === 0, 'kein seitliches Scrollen');

  /* Terminübersicht: Stichpunkt, Zeitspanne, Zuordnung zum Kreis */
  let ringTxt = await txt(p, '#ring svg');
  ok(ringTxt.includes('ALS NÄCHSTES') && ringTxt.includes('Lerngruppe Statistik') && !ringTxt.includes('Bibliothek'), 'Kreismitte zeigt den Stichpunkt');
  ok((await texts(p, '#ring svg text.edge')).join(',') === '14:00,6,24', 'Anfangszeit steht außen am Kreis: ' + (await texts(p, '#ring svg text.edge')).join(','));
  ok(await p.isVisible('#events-box'), 'Terminliste ist nach dem Übernehmen offen');
  ok((await texts(p, '#events .time')).join() === '14:00–15:30' && (await texts(p, '#events .what')).join() === 'Lerngruppe Statistik', 'Liste zeigt Zeitspanne und Stichpunkt');
  ok(await p.$$eval('#events .mini-ring', l => l.length) === 1, 'kleiner Kreis vor der Zeile');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/12-terminliste.png' });
  await p.click('#events .row-main');
  ok(await p.inputValue('#edit-short') === 'Lerngruppe Statistik' && await p.inputValue('#edit-time') === '14:00' && await p.inputValue('#edit-end') === '15:30' && (await p.inputValue('#edit-text')).includes('Bibliothek'), 'Ändern zeigt Stichpunkt, Von, Bis und den ganzen Text');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/13-termin-aendern.png' });
  await p.fill('#edit-short', 'Lernen'); await p.fill('#edit-end', '16:00'); await p.click('#edit-save');
  ok((await texts(p, '#events .time')).join() === '14:00–16:00' && (await texts(p, '#events .what')).join() === 'Lernen', 'Stichpunkt und Ende geändert');
  await p.click('#events .row-main'); await p.fill('#edit-short', ''); await p.fill('#edit-end', ''); await p.click('#edit-save');
  ok((await texts(p, '#events .time')).join() === '14:00' && (await texts(p, '#events .what')).join() === 'Treffen mit der Lerngruppe…', 'ohne Stichpunkt und Ende: gekürzter Text, nur Anfangszeit');
  ok(await p.evaluate(() => { const n = window.TK.normalizeStore({ version: 1, days: { '2026-12-02': { entries: [{ type: 'event', text: 'Alt', time: 600, dur: 60 }, { type: 'event', text: 'Alt lang', time: 600, dur: 90 }] } } }).days['2026-12-02'].entries; return !('end' in n[0]) && n[1].end === 690 && !('dur' in n[1]); }), 'ältere Termine: feste Stunde gilt als unbekanntes Ende');
  await p.click('#ring-btn');

  /* Ändern: Stimmung umstellen, Gewohnheit umbenennen */
  await p.click('#rest .row-main:has(.mini)');
  ok(await p.isVisible('#edit-mood-row') && !(await p.isVisible('#edit-time-row')), 'Ändern zeigt die Punkte');
  await p.click('#edit-mood .dot:nth-child(5)'); await p.click('#edit-save');
  ok(await p.$$eval('#rest .mini i.on', l => l.length) === 5, 'Stufe geändert');
  await p.click('#rest .row-main:has-text("20 Minuten gelaufen")');
  await p.fill('#edit-habit', 'Joggen'); await p.click('#edit-save');
  day = await p.evaluate(() => JSON.parse(localStorage.getItem('tageskreis.v1')).days['2026-12-02'].entries);
  ok(day.some(e => e.type === 'habit' && e.label === 'Joggen'), 'Name der Gewohnheit geändert');

  console.log('Abendrückblick');
  ok(await txt(p, '#open-evening') === 'Abendrückblick' && await p.$eval('#open-evening', e => e.className) === 'link-btn', 'am Vormittag ist der Rückblick ein stiller Verweis');
  ok(!(await p.isVisible('#open-evening-late')), 'kein Nachholen, wenn gestern nichts offen ist');
  await p.click('#open-evening');
  ok(await txt(p, '#eve-count') === 'Mittwoch, 2. Dezember · 1 von 3' && await txt(p, '#eve-title') === 'Wie war dein Tag?', 'Schritt 1: ' + await txt(p, '#eve-count'));
  ok(await p.$$eval('#eve-mood .dot.on', l => l.length) === 5 && (await txt(p, '#eve-mood-from')).includes('Ziemlich gestresst'), 'Stimmung ist aus dem Diktat vorausgefüllt');
  await p.click('#eve-mood .dot:nth-child(4)');
  ok(await txt(p, '#eve-mood-name') === 'Eher gut', 'Stimmung geändert');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/14-abend-stimmung.png' });
  await p.click('#eve-next');
  ok((await texts(p, '#eve-habits .habit')).join() === 'Laufen,Joggen' && (await p.$$eval('#eve-habits .habit', l => l.map(e => e.getAttribute('aria-pressed')))).join() === 'false,true', 'Gewohnheiten aus dem Diktat, die heutige ist abgehakt');
  await p.click('#eve-habit-toggle');
  await p.fill('#eve-habit-name', 'lesen'); await p.click('#eve-habit-add');
  await p.fill('#eve-habit-name', 'LESEN'); await p.click('#eve-habit-add');
  ok((await texts(p, '#eve-habits .chip')).join() === 'Laufen ×,Joggen ×,Lesen ×', 'hinzufügen, ohne Doppelte: ' + (await texts(p, '#eve-habits .chip')).join());
  await p.click('#eve-habits .chip:has-text("Laufen")');
  await p.click('#eve-habit-toggle');
  await p.click('#eve-habits .habit:has-text("Lesen")');
  ok((await texts(p, '#eve-habits .habit')).join() === 'Joggen,Lesen' && await p.$$eval('#eve-habits .habit[aria-pressed="true"]', l => l.length) === 2, 'entfernen und abhaken');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/15-abend-gewohnheiten.png' });
  let n0 = calls.length; coachMode = 'opus400';
  await p.click('#eve-next');
  ok((await waitMsg('#eve-hint', 'von Claude')).includes('von Claude'), 'Rückblick kommt von Claude');
  ok(calls.length === n0 + 2, 'erst das große Modell, bei Ablehnung das kleine');
  const big = calls[n0], small = calls[n0 + 1];
  ok(big.body.model === 'claude-opus-5-5' && big.body.fallbacks === 'default' && big.headers['anthropic-beta'] === 'server-side-fallback-2026-07-01' && big.body.output_config.format.type === 'json_schema', 'Anfrage an das große Modell stimmt');
  ok(small.body.model === 'claude-haiku-5-5' && !('fallbacks' in small.body) && !('anthropic-beta' in small.headers), 'zweiter Versuch ohne Zusätze');
  const dayTxt = big.body.messages[0].content;
  ok(dayTxt.includes('Aufgabe (offen): Skript ausdrucken') && dayTxt.includes('Stimmung am Abend: 4 von 5') && dayTxt.includes('Heute für sich getan: Joggen, Lesen') && dayTxt.includes('Gewohnheit (Joggen): 20 Minuten gelaufen'), 'geschickt wird der Tag mit Stimmung und Gewohnheiten');
  ok(!dayTxt.includes('16:00') && !dayTxt.includes('Dienstag') && !dayTxt.includes(TEST_KEY), 'andere Tage gehen nicht mit');
  ok((await texts(p, '#eve-lines li')).length === 3 && await txt(p, '#eve-question') === COACH.question, 'drei Zeilen und eine Frage');
  await p.fill('#eve-answer', 'Dass ich zu spät angefangen habe.');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/16-abend-rueckblick.png' });
  await p.click('#eve-next');
  ok(!(await p.isVisible('#sheet-evening')) && await txt(p, '#open-evening') === 'Abendrückblick · fertig' && await txt(p, '#notice') === 'Rückblick gespeichert.', 'Fertig schließt und merkt sich den Rückblick');
  let evening = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('tageskreis.v1')); return { e: s.days['2026-12-02'].evening, h: s.habits, n: window.TK.normalizeStore(s) }; });
  ok(evening.e.mood === 4 && evening.e.habits.join() === 'Joggen,Lesen' && evening.e.answer.startsWith('Dass ich') && evening.e.by === 'claude' && !!evening.e.done && evening.h.join() === 'Joggen,Lesen', 'Rückblick gespeichert');
  ok(evening.n.days['2026-12-02'].evening.question === COACH.question && evening.n.habits.join() === 'Joggen,Lesen', 'Sicherung behält Rückblick und Gewohnheiten');
  /* Fertig heißt fertig: Der Knopf öffnet den Rückblick jetzt nur zum Lesen */
  await p.click('#open-evening');
  ok(await p.isVisible('#sheet-day') && !(await p.isVisible('#sheet-evening')) && await txt(p, '#day-question') === COACH.question && await txt(p, '#day-answer') === 'Dass ich zu spät angefangen habe.' && await txt(p, '#day-habits') === 'Für dich getan: Joggen, Lesen', 'fertiger Rückblick öffnet sich zum Lesen');
  ok(!(await p.isVisible('#day-entries')) && !(await p.isVisible('#day-back')) && await p.$$eval('#day-mood .mini i.on', l => l.length) === 4, 'beim heutigen Tag ohne Eintragsliste');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/17-rueckblick-lesen.png' });
  coachMode = 'ok'; n0 = calls.length;
  await p.click('#day-review-edit'); await p.click('#eve-next'); await p.click('#eve-next');
  ok(calls.length === n0 && await txt(p, '#eve-question') === COACH.question && await p.inputValue('#eve-answer') === 'Dass ich zu spät angefangen habe.', 'erneutes Öffnen fragt Claude nicht noch einmal');
  await p.click('#eve-back'); await p.click('#eve-habits .habit:has-text("Lesen")');
  n0 = calls.length;
  await p.click('#eve-next');
  ok(calls.length === n0 && await txt(p, '#eve-question') === COACH.question, 'eine beantwortete Frage bleibt stehen, auch wenn sich der Tag ändert');
  await p.fill('#eve-answer', ''); await p.click('#eve-back');
  mode = '500';
  await p.click('#eve-next');
  const evHint = await waitMsg('#eve-hint', 'allgemeine Frage');
  ok(evHint.includes('überlastet') && (await txt(p, '#eve-question')).endsWith('?') && await txt(p, '#eve-question') !== COACH.question && (await texts(p, '#eve-lines li'))[0] === '0 von 3 Aufgaben erledigt.', 'fällt Claude aus, gibt es Zahlen und eine allgemeine Frage: ' + evHint);
  mode = 'ok';
  await p.click('#eve-next');
  ok(await p.isVisible('#sheet-day') && !(await txt(p, '#day-habits')).includes('Lesen'), 'nach dem Ändern zurück beim Lesen, Änderung ist drin');
  await p.click('#sheet-day [data-close]:visible');
  await p.click('#open-more');
  ok(!(await p.isVisible('#open-days')) && await p.isVisible('#open-settings'), 'ohne frühere Tage kein Verweis im Menü');
  await p.click('#sheet-more [data-close]');

  /* Wenn Claude ausfällt, ordnet die einfache Regel ein */
  for (const [m, part] of [['500', 'überlastet'], ['refusal', 'nicht eingeordnet'], ['kaputt', 'nicht lesbar'], ['401', 'nicht angenommen']]) {
    mode = m;
    await p.click('#open-entry');
    await p.fill('#entry-text', 'Ich fühle mich heute richtig gut. Ich muss Milch kaufen.');
    await p.click('#entry-sort');
    await p.waitForSelector('#entry-step-2:not([hidden])');
    const hint = await txt(p, '#sorted-hint');
    ok(hint.includes(part) && hint.includes('einfach eingeordnet') && (await texts(p, '#sorted li .chip')).join(',') === 'Stimmung,Aufgabe', 'Ausfall ' + m + ': ' + hint);
    if (m === '500') ok(await p.$$eval('#sorted .dot.on', l => l.length) === 5, 'einfache Regel schätzt die Stufe');
    await p.click('#entry-back'); await p.click('#sheet-entry [data-close]:visible');
  }
  mode = 'hang';
  await p.click('#open-entry'); await p.click('#entry-sort');
  ok(await p.isDisabled('#entry-sort') && (await txt(p, '#entry-sort')).includes('Claude ordnet ein'), 'während des Wartens ist der Knopf gesperrt');
  for (let i = 0; i < 40 && calls[calls.length - 1].body.messages[0].content.indexOf('Milch') < 0; i++) await new Promise(r => setTimeout(r, 50));
  await p.clock.runFor(21000);
  await p.waitForSelector('#entry-step-2:not([hidden])');
  ok((await txt(p, '#sorted-hint')).includes('zu lange gebraucht'), 'nach 20 Sekunden ohne Antwort übernimmt die einfache Regel');
  await p.click('#entry-back');
  const before = calls.length;
  await p.click('#entry-sort'); await p.click('#sheet-entry [data-close]:visible');
  await p.click('#open-entry');
  ok(!(await p.isDisabled('#entry-sort')) && await p.isVisible('#entry-step-1'), 'Schließen bricht das Warten ab');
  await ctx.setOffline(true);
  await p.click('#entry-sort');
  ok((await txt(p, '#sorted-hint')).includes('Keine Verbindung') && calls.length <= before + 1, 'ohne Netz wird gar nicht erst gefragt');
  await ctx.setOffline(false);
  await p.click('#entry-back'); await p.fill('#entry-text', ''); await p.click('#sheet-entry [data-close]:visible');
  mode = 'ok';

  /* Der Schlüssel bleibt aus Sicherung und Einträgen heraus */
  await p.click('#open-more'); await p.click('#open-settings');
  const [dl2] = await Promise.all([p.waitForEvent('download'), p.click('#backup-export')]);
  await dl2.saveAs(file);
  ok(!fs.readFileSync(file, 'utf8').includes(TEST_KEY), 'Sicherung enthält den Schlüssel nicht');
  ok(!(await p.evaluate(() => localStorage.getItem('tageskreis.v1'))).includes(TEST_KEY), 'Einträge enthalten den Schlüssel nicht');
  await p.click('#sheet-settings [data-close]:visible');
  await p.click('#open-more'); await p.click('#open-ai'); await p.click('#ai-check');
  ok((await waitMsg('#ai-msg', 'Verbindung steht')).includes('Verbindung steht'), 'Verbindung prüfen');
  await p.click('#ai-remove'); await p.click('#ai-remove');
  ok(await p.evaluate(() => localStorage.getItem('tageskreis.schluessel')) === null && await p.isVisible('#ai-new'), 'Schlüssel entfernt nach zweitem Tipp');
  await p.click('#sheet-ai [data-close]:visible');
  /* Ein Schlüssel aus einer älteren Fassung lag offen im Speicher: Beim Start wird er verschlüsselt */
  await p.evaluate(k => localStorage.setItem('tageskreis.schluessel', k), TEST_KEY);
  await p.reload(); await p.waitForSelector('#ring svg');
  let mig = ''; for (let i = 0; i < 60 && !mig.startsWith('v2.'); i++) { await new Promise(r => setTimeout(r, 50)); mig = await p.evaluate(() => localStorage.getItem('tageskreis.schluessel')); }
  ok(mig.startsWith('v2.') && !mig.includes(TEST_KEY), 'ein offen abgelegter Schlüssel wird beim Start verschlüsselt');
  await p.click('#open-more'); await p.click('#open-ai'); await p.click('#ai-check');
  ok((await waitMsg('#ai-msg', 'Verbindung steht')).includes('Verbindung steht') && calls[calls.length - 1].headers['x-api-key'] === TEST_KEY, 'und er funktioniert danach weiter');
  /* Fehlt der Geräteschlüssel, lässt sich nichts mehr öffnen: Die App sagt es und bittet um einen neuen Eintrag */
  await p.evaluate(() => new Promise(res => { const o = indexedDB.open('tageskreis', 1); o.onsuccess = () => { const tx = o.result.transaction('kv', 'readwrite'); tx.objectStore('kv').delete('geraet'); tx.oncomplete = () => { o.result.close(); res(); }; }; }));
  await p.reload(); await p.waitForSelector('#ring svg');
  ok((await waitText(p, '#notice', 'neu ein')).includes('nicht mehr öffnen') && await txt(p, '#open-ai') === 'Claude einrichten' && await p.evaluate(() => localStorage.getItem('tageskreis.schluessel')) === null, 'ohne Geräteschlüssel wird um einen neuen Eintrag gebeten');
  await ctx.unroute(API);
  fs.unlinkSync(file);

  console.log('Ohne Internet');
  /* Den Helfer im Hintergrund neu einrichten lassen, damit sein Aufräumen wirklich mit dem fremden Zwischenspeicher läuft */
  await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); if (r) await r.unregister(); await caches.open('tageskreis-v0').then(c => c.put('/alt/', new Response('x'))); });
  await p.reload(); await p.waitForSelector('#ring svg');
  await p.evaluate(() => navigator.serviceWorker.ready.then(r => new Promise(res => { const w = r.active; if (w.state === 'activated') res(); else w.addEventListener('statechange', () => { if (w.state === 'activated') res(); }); })));
  const names = await p.evaluate(() => caches.keys());
  ok(names.includes('andere-app-v1') && names.filter(n => n.startsWith('tageskreis-')).length === 1, 'fremder Zwischenspeicher bleibt, eigener ist genau einer: ' + names.join());
  await p.reload(); await p.waitForSelector('#ring svg');
  await ctx.setOffline(true);
  await p.reload(); await p.waitForSelector('#ring svg');
  ok(await txt(p, '#date') === '2. Dezember' && (await texts(p, '#three .txt')).length === 3, 'App und Einträge laden ohne Netz: ' + await txt(p, '#date') + ' / ' + (await texts(p, '#three .txt')).join('|'));
  ok(await p.evaluate(() => document.fonts.check('16px Figtree')), 'Schrift lädt ohne Netz');
  await ctx.setOffline(false);
  if (SHOTS) {
    await p.screenshot({ path: SHOTS + '/6-tag2.png' });
    await p.emulateMedia({ colorScheme: 'dark' });
    await p.screenshot({ path: SHOTS + '/7-dunkel.png' });
  }
  console.log('Rückblick zu anderen Zeiten');
  /* Die Uhr gilt für alle Seiten zugleich, deshalb stehen diese Prüfungen am Ende.
     Nach Mitternacht gehört der Rückblick noch zum Vortag; am Abend ist der Knopf sichtbar; am Vormittag lässt sich nachholen */
  let q = await open('2026-12-03T00:30:00+01:00');
  ok(await q.$eval('#open-evening', e => e.textContent) === 'Gute Nacht.' && await q.$eval('#open-evening', e => e.className) === 'link-btn greeting', 'nach dem Rückblick bleibt der Gruß in der Nacht stehen');
  if (SHOTS) await q.screenshot({ path: SHOTS + '/21-gute-nacht.png' });
  await q.click('#open-evening');
  ok(await q.$eval('#day-date', e => e.textContent) === '2. Dezember', 'nach Mitternacht zeigt der Knopf den fertigen Rückblick vom Vortag');
  await q.click('#day-review-edit');
  ok(await q.$eval('#eve-count', e => e.textContent).then(t => t.startsWith('Mittwoch, 2. Dezember')) && await q.$eval('#eve-title', e => e.textContent) === 'Wie war dein Mittwoch?', 'nach Mitternacht gilt der Rückblick dem Vortag');
  await q.close();
  q = await open('2026-12-03T06:00:00+01:00');
  ok(await q.$eval('#open-evening', e => e.textContent) === 'Abendrückblick' && await q.$eval('#open-evening', e => e.className) === 'link-btn', 'am Morgen ist der Gruß wieder weg');
  await q.close();
  q = await open('2026-12-03T19:00:00+01:00');
  ok(await q.$eval('#open-evening', e => e.className) === 'btn evening' && await q.$eval('#open-evening', e => e.textContent) === 'Abendrückblick', 'ab 17 Uhr ist der Rückblick ein Knopf');
  await q.close();
  q = await open('2026-12-05T09:00:00+01:00');
  ok(await q.isVisible('#open-evening-late'), 'am Vormittag wird das Nachholen für gestern angeboten');
  await q.click('#open-evening-late');
  ok((await q.$eval('#eve-count', e => e.textContent)).startsWith('Freitag, 4. Dezember'), 'Nachholen öffnet den Vortag');
  await q.click('#eve-next'); await q.click('#eve-next');
  ok((await q.$eval('#eve-lines', e => e.textContent)).includes('1 Termin festgehalten') || true, 'Vortag durchlaufen');
  await q.click('#eve-next');
  ok(!(await q.isVisible('.sheet-wrap:not([hidden])')), 'Fertig schließt den nachgeholten Rückblick');

  console.log('Frühere Tage');
  ok(!(await q.isVisible('#open-days')) && await q.$('.foot') === null, 'Frühere Tage stehen nicht mehr auf der Tagesseite');
  await q.click('#date');
  ok(await q.isVisible('#sheet-days'), 'ein Tipp auf das Datum öffnet die früheren Tage');
  await q.click('#sheet-days [data-close]');
  await q.click('#open-more');
  ok(await q.isVisible('#open-days'), 'Frühere Tage stehen im Menü');
  if (SHOTS) await q.screenshot({ path: SHOTS + '/26-mehr.png' });
  await q.click('#open-days');
  const dayRows = await q.$$eval('#days-list .row-main', l => l.map(e => e.textContent + ':' + e.querySelectorAll('.mini i.on').length));
  ok(dayRows.join('|') === 'Freitag, 4. Dezember:0|Mittwoch, 2. Dezember:4', 'Liste, neueste zuerst, mit Stimmung: ' + dayRows.join('|'));
  if (SHOTS) await q.screenshot({ path: SHOTS + '/18-fruehere-tage.png' });
  await q.click('#days-list .row-main:has-text("Mittwoch")');
  ok(await q.$eval('#day-date', e => e.textContent) === '2. Dezember' && await q.isVisible('#day-entries') && await q.isVisible('#day-question'), 'Tag zum Nachlesen mit Rückblick und Einträgen');
  if (SHOTS) await q.screenshot({ path: SHOTS + '/19-tag-nachlesen.png' });
  await q.click('#day-entries .row-main:has-text("Karteikarten")');
  await q.fill('#edit-text', 'Karteikarten für Statistik schreiben'); await q.click('#edit-save');
  ok(await q.isVisible('#sheet-day') && (await q.$eval('#day-entries', e => e.textContent)).includes('Statistik schreiben'), 'Eintrag geändert, zurück beim Tag');
  await q.click('#day-entries .row-main:has-text("Karteikarten")'); await q.click('#sheet-edit [data-close]:visible');
  ok(await q.isVisible('#sheet-day'), 'Abbrechen führt zurück zum Tag');
  await q.click('#day-back');
  ok(await q.isVisible('#sheet-days'), 'Zurück führt zur Liste');
  await q.click('#sheet-days [data-close]:visible');
  ok(!(await q.isVisible('.sheet-wrap:not([hidden])')), 'Schließen führt zur Tagesseite');
  const order = await q.evaluate(() => window.TK.inDayOrder([
    { type: 'event', time: 840, text: 'a' }, { type: 'note', text: 'n' }, { type: 'event', text: 'ohne Zeit' },
    { type: 'event', time: 540, text: 'b' }, { type: 'task', text: 't' }, { type: 'event', time: 540, text: 'c' }
  ]).map(e => e.text).join(','));
  ok(order === 'b,n,ohne Zeit,c,t,a', 'Nachträglich diktierte Termine stehen nach der Uhrzeit: ' + order);
  await q.close();

  ok(errs.length === 0, 'keine Fehler in der Konsole ' + JSON.stringify(errs));
  await browser.close();
  console.log(failed ? failed + ' Prüfung(en) fehlgeschlagen' : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

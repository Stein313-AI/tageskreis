# Tageskreis

Ein ruhiges Bullet Journal als Web-App für das Handy. Alle Einträge bleiben im Speicher des Geräts.

Stand: Stufe 1 (Tagesseite mit Tageskreis, Einträge, Mitnehmen offener Aufgaben, Sicherung als Datei, ohne Internet nutzbar).

- `index.html`, `app.css`, `app.js`: die App, ohne Build-Schritt und ohne fremde Bibliotheken.
- `sw.js`, `manifest.webmanifest`, `icons/`: Installation auf dem Startbildschirm und Betrieb ohne Netz.
- `fonts/`: selbst ausgelieferte Schriften (SIL Open Font License, Lizenztexte liegen bei).
- `tests/e2e.js`: Durchlauf im simulierten Handy-Browser. Start: `python3 -m http.server 8765` und dann `node tests/e2e.js`.

# Tageskreis

Ein ruhiges Bullet Journal als Web-App für das Handy. Alle Einträge bleiben im Speicher des Geräts.

Stand: Stufe 2 (Tagesseite mit Tageskreis, Einträge, Mitnehmen offener Aufgaben, Sicherung als Datei, ohne Internet nutzbar; auf Wunsch ordnet Claude das Diktat ein und erkennt dabei auch Stimmung und Gewohnheiten).

## Claude und der Schlüssel

- Die Einordnung durch Claude ist freiwillig. Ohne Schlüssel, ohne Netz oder bei einem Fehler ordnet eine einfache Regel in der App ein.
- Den Schlüssel trägt man in der App unter "Claude einrichten" ein. Er liegt nur im Speicher des eigenen Geräts, getrennt von den Einträgen, und kommt in keine Sicherung. In dieser Ablage steht kein Schlüssel und darf nie einer stehen.
- An Anthropic geht nur der Text, der gerade diktiert wurde, zusammen mit Datum und Uhrzeit. Gespeicherte Einträge werden nie mitgeschickt.

## Dateien

- `index.html`, `app.css`, `app.js`: die App, ohne Build-Schritt und ohne fremde Bibliotheken.
- `sw.js`, `manifest.webmanifest`, `icons/`: Installation auf dem Startbildschirm und Betrieb ohne Netz.
- `fonts/`: selbst ausgelieferte Schriften (SIL Open Font License, Lizenztexte liegen bei).
- `tests/e2e.js`: Durchlauf im simulierten Handy-Browser. Start: `python3 -m http.server 8765` und dann `node tests/e2e.js`. Claude wird dabei nicht aufgerufen, die Antworten sind nachgestellt.

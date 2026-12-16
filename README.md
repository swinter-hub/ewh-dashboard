# Verbrauch Haus – Dashboard für EWH+

Web-App (PWA) für die Zählerstände aus der Android-App EWH+. Läuft komplett im Browser, auch offline.
Deine Daten verlassen das Gerät nicht: Die JSON-Datei wird nur lokal im Browser gespeichert.

## Benutzung
1. In EWH+ die Sicherung nach Google Drive exportieren (z. B. `Haus.json`).
2. App öffnen → **Haus.json laden** → in der Android-Dateiauswahl links Google Drive wählen → Datei antippen.
3. Am Handy in Chrome: Menü ⋮ → **Zum Startbildschirm hinzufügen** / **App installieren**.

## Einstellungen
Stehen direkt in `index.html` (oben im Kommentar aufgelistet, per Suche finden):
Einspeisevergütung, Grundpreis-Aufteilung, Unterzähler, Reihenfolge, Posten der Kostenübersicht.
Zählernamen müssen exakt wie in EWH+ geschrieben sein.

## Veröffentlichen mit GitHub Pages
Repository → Settings → Pages → Source: *Deploy from a branch* → Branch `main`, Ordner `/ (root)` → Save.
Nach ca. 1 Minute erreichbar unter `https://<dein-name>.github.io/<repository>/`.

Nach einer Änderung an den Dateien in `sw.js` die Zahl in `ewh-dashboard-v1` erhöhen, damit installierte Apps das Update sicher laden.

Enthält d3 v7 (ISC-Lizenz, siehe `d3-LICENSE.txt`).

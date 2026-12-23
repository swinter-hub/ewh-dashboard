# Verbrauch Haus – Dashboard für EWH+

Web-App (PWA) für die Zählerstände aus der Android-App EWH+. Läuft komplett im Browser, auch offline.
Deine Daten verlassen das Gerät nicht: Die JSON-Datei wird nur lokal im Browser gespeichert.

## Benutzung
1. In EWH+ die Sicherung nach Google Drive exportieren (z. B. `Haus.json`).
2. App öffnen → **Haus.json laden** → in der Android-Dateiauswahl links Google Drive wählen → Datei antippen.
3. Am Handy in Chrome: Menü ⋮ → **Zum Startbildschirm hinzufügen** / **App installieren**.

## Abrechnung für die Mietwohnung
Tab **Abrechnung** → Medium wählen (Strom, Wärme, Warmwasser, Kaltwasser) → Zähler, Zeitraum, Tarif(e) und Vorauszahlungen eintragen.
Bei Tarifwechsel **+ Tarifzeitraum**. Zählerstände zum Stichtag werden aus den Ablesungen berechnet (Ablesung am Stichtag zählt direkt).
Oben unter **Vermieter, Mieter & PDF-Export** Anschriften eintragen, Medien wählen und **PDF erstellen** – erzeugt ein Abrechnungsschreiben (Gesamtkosten, Verteilerschlüssel, Anteil, Vorauszahlungen, Zählerstände). Fehlende Stichtagsablesungen werden interpoliert bzw. hochgerechnet und gekennzeichnet. Eingaben bleiben nur auf dem Gerät.

## Einstellungen
Stehen direkt in `index.html` (oben im Kommentar aufgelistet, per Suche finden):
Einspeisevergütung, Grundpreis-Aufteilung, Unterzähler, Reihenfolge, Posten der Kostenübersicht.
Vorausgewählte Zähler der Abrechnung: `ABR_STANDARD_ZAEHLER` in `abrechnung.js`.
Zählernamen müssen exakt wie in EWH+ geschrieben sein.

## Veröffentlichen mit GitHub Pages
Repository → Settings → Pages → Source: *Deploy from a branch* → Branch `main`, Ordner `/ (root)` → Save.
Nach ca. 1 Minute erreichbar unter `https://<dein-name>.github.io/<repository>/`.

Nach einer Änderung an den Dateien in `sw.js` die Zahl in `ewh-dashboard-v3` erhöhen, damit installierte Apps das Update sicher laden.

Enthält d3 v7 (ISC-Lizenz, siehe `d3-LICENSE.txt`).

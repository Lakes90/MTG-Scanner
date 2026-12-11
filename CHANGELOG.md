# Changelog

## [1.2.0] – 2026-12-11 15:50
**Kartenerkennung grundlegend überarbeitet**

Geänderte Dateien: `app.js`, `index.html`, `style.css`, `sw.js`, `README.md`, `CHANGELOG.md`
Sicherung des Stands 1.1.0: `_backup/2026-12-11_1523/`

- Neue Bildaufbereitung für den Namensbalken: adaptiver Schwellwert (gleicht Lichtverlauf und farbige Balken aus),
  automatische Erkennung heller Schrift auf dunklem Rahmen, Rahmenlinien/Kartenkanten werden entfernt und nur die
  Schriftzeile an die Texterkennung gegeben. Größerer Ausschnitt → Verrutschen um ca. ±2 % der Kartenhöhe wird toleriert.
- Texterkennung liest nur noch Buchstaben (Whitelist) – weniger Müllzeichen
- Lokaler Abgleich mit allen ~35 000 Kartennamen (Scryfall-Katalog, 7 Tage gecacht) mit fehlertolerantem
  Vergleich (Levenshtein), Teilstücke werden geprüft, Reste von Manasymbolen ignoriert
- Automatischer Scan (Standard an, abschaltbar): liest laufend und zeigt die Karte, sobald derselbe Name
  zweimal gelesen wurde; dieselbe Karte wird erst wieder erkannt, wenn der Balken kurz leer war
- Deutsche Karten: Rückfall über die Scryfall-Suche; deutscher Druck wird automatisch vorausgewählt
- Manueller Scan probiert 5 Höhenpositionen auf einem Standbild
- „Foto wählen“ sucht die obere Bildhälfte streifenweise ab (schneller und genauer als vorher)
- Zoom-Regler (wo vom Handy unterstützt), Tippen aufs Bild löst Fokus neu aus, Vorschau „das sieht die Erkennung“
- Service Worker: Version 1.2.0, Kartennamen-Cache `mtg-data` bleibt bei Updates erhalten

Begründung: Rückmeldung „Karten und Schrift werden nicht erkannt“.
Getestet mit 9 Karten × 3 Schwierigkeitsstufen (gut / verrutscht+schräg / stark unscharf mit Spiegelung),
darunter eine deutsche Karte und eine mit heller Schrift auf dunklem Rahmen, über simulierte Handykamera:
- vorher (1.1.0): 4 von 27 richtig erkannt, 1 falsche Karte
- nachher (1.2.0, Knopf): 21 von 27 richtig – alle 18 „gut“/„verrutscht“ richtig, bei „stark unscharf“ 3 von 9;
  2 falsche Karten, beide nur bei stark unscharfen Bildern
- Automatik (Videostrom mit wechselnden Karten): jede Karte genau einmal pro Auftauchen erkannt,
  deutsche Llanowarelfen als deutscher Druck, keine Doppelerkennung
- Foto-Import: 5 von 5 Testfotos erkannt
- Scryfall-Anfragen: ein Wiederholversuch bei Netzfehler oder Drosselung (429); mehrsprachige Suche auf EN/DE begrenzt
Grenzen: sehr unscharfe Bilder bleiben schwierig; nicht im echten Handy-Browser getestet.

## [1.1.0] – 2026-12-03 14:57
**Neu: Excel-Export und -Import**

Geänderte Dateien: `index.html`, `style.css`, `app.js`, `sw.js`, `README.md`, `CHANGELOG.md`
Sicherung des Stands 1.0.0: `_backup/2026-12-03_1454/`

- Button „Excel exportieren“: formatierte .xlsx-Datei mit zwei Blättern
  - „Übersicht“: Kennzahlen (Karten, verschiedene Karten, Gesamtwert), Wert nach Edition, Top 10 wertvollste Karten – Formeln bleiben bei Änderungen in Excel aktuell
  - „Sammlung“: alle Einträge mit Kopfzeile, Zebra-Streifen, Euro-Format, Filter, fixierter Kopfzeile, Link zu Scryfall, Summenzeile (nur sichtbare Zeilen), Druck im Querformat
- Button „Excel importieren“: liest die eigene Exportdatei und auch selbst erstellte Listen
  (Spalten wie Name/Kartenname, Anzahl/Menge, Set, Nr., Sprache, Foil, Zustand, Scryfall-ID werden automatisch erkannt; Kopfzeile darf bis Zeile 20 stehen)
  - Abgleich mit Scryfall in Paketen zu 75, Rückfall auf Einzelsuche (auch deutsche Kartennamen)
  - Auswahl „Hinzufügen“ oder „Sammlung ersetzen“, danach Rückgängig möglich
  - Liste der nicht gefundenen Zeilen mit Zeilennummer
- Excel-Bibliothek (ExcelJS 4.4.0) wird erst beim ersten Gebrauch geladen und danach offline gecacht
- Service-Worker-Version auf 1.1.0 angehoben

Begründung: Wunsch nach schön formatiertem Excel-Export und Import der eigenen Datenbank.
Getestet: Import einer eigenen Liste (deutscher Name, Set-Code, Foil, Zustand, unbekannte Karte), Export, Re-Import mit „Ersetzen“ → identische Sammlung; Excel-Datei in LibreOffice geprüft.

## [1.0.0] – 2026-12-03 14:55
**Neu erstellt** – erste Version der Web-App.

Dateien: `index.html`, `style.css`, `app.js`, `sw.js`, `manifest.webmanifest`,
`icon-180.png`, `icon-192.png`, `icon-512.png`, `README.md`, `CHANGELOG.md`

- Kamera-Scan des Kartennamens mit Texterkennung (Tesseract.js, Englisch + Deutsch)
- Kartensuche über die Scryfall-API (unscharfe Suche, auch deutsche Namen)
- Auswahl von Edition/Druck, Foil, Zustand, Anzahl
- Lokale Sammlung mit Suche, Sortierung, Gesamtwert, Rückgängig beim Entfernen
- CSV-Export, JSON-Backup/-Import, Preisaktualisierung
- Installierbar als PWA, offline nutzbar (Service Worker)

Begründung: Wunsch nach einer Handy-App zum Scannen und Verwalten von MTG-Karten.
Getestet: Foto-Scan einer Karte (Llanowar Elves) im Headless-Browser → korrekt erkannt, 83 Drucke gefunden, Sammlung und Gesamtwert korrekt.

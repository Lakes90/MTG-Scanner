# Changelog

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

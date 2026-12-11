# MTG Kartenscanner (Web-App)

Magic-Karten mit der Handykamera scannen und die eigene Sammlung verwalten.
Läuft im Browser, lässt sich wie eine App auf den Startbildschirm legen.

## Funktionen
- **Live-Scan**: Kartennamen in den gelben Balken halten → „Karte scannen“
- **Foto wählen**: alternativ ein Foto aus der Galerie oder Kamera-App (Karte formatfüllend)
- **Namen eintippen** mit Vorschlägen, falls die Erkennung danebenliegt
- Englische **und deutsche** Kartennamen werden erkannt
- Edition/Druck auswählen (EN + DE), Foil, Zustand, Anzahl
- Sammlung: Suche, Sortierung, Gesamtwert (Cardmarket-Trendpreis in €), Mengen ändern, Rückgängig
- **Excel-Export** (formatiert, mit Übersichtsblatt, Summen und Filter) und **Excel-Import**
  – auch eigene Listen: Spalten wie *Name*, *Anzahl*, *Set*, *Nr.*, *Sprache*, *Foil*, *Zustand* werden automatisch erkannt
- Export als **CSV** (Semikolon), **Backup/Restore als JSON**, Preise aktualisieren
- Funktioniert offline (Sammlung ansehen); für Scan und Preise ist Internet nötig

## Online stellen mit GitHub Pages (kostenlos, ca. 5 Minuten)
Die Kamera funktioniert im Browser nur über **HTTPS** – deshalb muss die App einmal gehostet werden.

1. Auf <https://github.com> ein kostenloses Konto anlegen (falls noch keins vorhanden).
2. Oben rechts **„+“ → „New repository“**, Name z. B. `mtg-scanner`, **Public**, „Create repository“.
3. Auf der neuen Seite **„uploading an existing file“** anklicken und **alle Dateien aus dem ZIP**
   (nicht den Ordner selbst) hineinziehen → „Commit changes“.
4. Im Repository **Settings → Pages**: unter „Branch“ `main` und `/ (root)` wählen → „Save“.
5. Nach 1–2 Minuten ist die App erreichbar unter
   `https://<dein-github-name>.github.io/mtg-scanner/`

## Aufs Handy installieren
- **Android (Chrome)**: Adresse öffnen → Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“
- **iPhone (Safari)**: Adresse öffnen → Teilen-Symbol → „Zum Home-Bildschirm“
- Beim ersten Scan Kamerazugriff erlauben. Die Texterkennung lädt einmalig ca. 10 MB.

## Tipps für gute Scans
- Karte flach hinlegen, gleichmäßiges Licht, keine Spiegelung auf dem Namen
- Handy so halten, dass der Name den gestrichelten Balken ausfüllt
- Bei Android gibt es den Button „Licht“ (Taschenlampe)

## Wichtig: Datensicherung
Die Sammlung liegt **nur lokal im Browser des Handys**. Browserdaten löschen oder
App deinstallieren löscht auch die Sammlung → regelmäßig „Backup (JSON)“ machen.

## Technik
- `index.html`, `style.css`, `app.js` – die App (kein Build-Schritt nötig)
- `sw.js`, `manifest.webmanifest`, `icon-*.png` – Installation & Offline-Betrieb
- Texterkennung: [Tesseract.js](https://tesseract.projectnaptha.com/) 5.1.1 (lädt von jsDelivr)
- Kartendaten & Preise: [Scryfall API](https://scryfall.com/docs/api) – keine Anmeldung, kein API-Key nötig

Magic: The Gathering ist eine Marke von Wizards of the Coast. Diese App ist ein privates Hilfsmittel
und steht in keiner Verbindung zu Wizards of the Coast oder Scryfall.

# MTG Kartenscanner (Web-App)

Magic-Karten mit der Handykamera scannen und die eigene Sammlung verwalten.
Läuft im Browser, lässt sich wie eine App auf den Startbildschirm legen.

## Funktionen
- **Live-Scan mit Automatik**: Kartennamen in den gelben Balken halten – die Karte wird ohne Knopfdruck erkannt
  (abschaltbar über „Automatisch erkennen“; „Karte scannen“ funktioniert weiterhin)
- Unter dem Status zeigt ein kleiner Streifen, **was die Texterkennung gerade sieht**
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
- Handy so halten, dass der Name im gestrichelten Balken liegt – ein wenig Verrutschen ist kein Problem
- **Unscharf?** Handys stellen sehr nah oft nicht scharf. Etwas weiter weg halten und mit dem
  **Zoom-Regler** (Android) nachziehen. Tippen aufs Kamerabild löst den Fokus neu aus.
- Bei Android gibt es den Button „Licht“ (Taschenlampe)
- Zeigt der Vorschau-Streifen nur Kleckse, ist das Bild zu unscharf oder zu dunkel

## So funktioniert die Erkennung
1. Der Namensbalken wird ausgeschnitten, Lichtverlauf und farbiger Hintergrund werden ausgeglichen,
   helle Schrift auf dunklem Rahmen wird automatisch erkannt, Rahmenlinien werden entfernt.
2. Tesseract liest die Zeile (nur Buchstaben erlaubt).
3. Der gelesene Text wird mit allen ~35 000 englischen Kartennamen verglichen (einmal geladen, ca. 0,7 MB,
   eine Woche zwischengespeichert). Lesefehler wie „Llanowar Elvcs“ oder Reste der Manasymbole stören so kaum.
4. Im Automatikmodus muss derselbe Name zweimal gelesen werden (oder einmal sehr eindeutig), bevor die Karte erscheint.
5. Deutsche Namen werden über die Scryfall-Suche gefunden; der deutsche Druck wird dann vorausgewählt.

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

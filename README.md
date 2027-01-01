# song-sheet

Liedblatt – ein kostenloses Werkzeug für Akkord- und Textblätter im Browser: Akkorde über dem Text, Taktraster mit Zählzeiten und Taktarten, Griffbilder für Gitarre und Keyboard, Transponieren, Bilder und PDF-Export auf A4. Mit Easy- und Plus-Modus, auf Deutsch und Englisch.

Von Björn Lewin ([SpielbarEasyScores](https://www.etsy.com/shop/SpielbarEasyScores)) – „Musik mit Menschen – für Menschen“. Entwickelt mit Claude (KI von Anthropic).

Die Anwendung steckt jeweils in einer einzigen Datei (`index.html`). Sie braucht kein Konto und sendet keine Daten: Lieder werden nur im Browser der jeweiligen Person gespeichert (Sicherung über „Mehr …“). Als Web-App lässt sie sich installieren (iPhone/iPad: Teilen → „Zum Home-Bildschirm“; Windows: in Chrome oder Edge „App installieren“) und startet dann auch ohne Internet.

## Urheber und Namensnennung

© 2026 Björn Lewin (SpielbarEasyScores). Idee, Konzept und Gestaltung: Björn Lewin; Programmierung mit Claude (KI von Anthropic).

Der Name steht im Fuß der Seite, im Kopf des Quelltexts (`src/app/index.html`, `src/app/engine.js`, `src/build.py`) und in den Metadaten der Seite. Wer den Code weitergibt oder weiterentwickelt, behält diesen Urhebervermerk bitte bei.

Lizenz: MIT, siehe `LICENSE`. Der Urhebervermerk „Copyright (c) 2026 Björn Lewin“ muss bei jeder Weitergabe mitgeliefert werden. Drittkomponenten behalten ihre eigenen Lizenzen: jsPDF (MIT), Bravura (OFL 1.1, `licenses/`) und die unten genannten Schriften.

## Adressen

Öffentliche Fassung: https://bjoernlewin.de/song-sheet/

Fassung für den Bandkurs (mit Kurs-Liederliste, SCORM 1.2 für Lernplattformen): https://bjoernlewin.de/song-sheet/kurs/

## Kurs-Liederliste

`kurs/kursliste.json` enthält die Lieder, die im Bandkurs alle oben in der Liste unter „Kurs-Liederliste“ sehen. Erstellen: im eigenen Liedblatt bei den gewünschten Liedern „Für Kursliste: vormerken“ wählen, dann „Mehr … → Kursliste-Datei speichern“. Die Datei im Ordner `kurs` hochladen und die alte ersetzen („Add file → Upload files“).

Bitte nur eigene Lieder, gemeinfreie Lieder oder reine Akkordblätter hochladen – das Repository ist öffentlich.

## Schriften

Liedtext und Titel: Alegreya Sans und Alegreya (Juan Pablo del Peral, Huerta Tipográfica), Boogaloo (John Vargas Beltrán), LilyJAZZ (Torsten Hämmerle) – freie Schriften. Notenschrift: ein Ausschnitt aus Bravura (Steinberg Media Technologies), SIL Open Font License 1.1, siehe `licenses/Bravura-OFL.txt`. Oberfläche der itslearning-Seite: Lato (Łukasz Dziedzic), SIL Open Font License 1.1, siehe `licenses/Lato-OFL.txt`.

## Quelltext und Bauen

Die Seiten `index.html` und `kurs/index.html` werden gebaut, nicht von Hand bearbeitet. Der Quelltext liegt in `src/app`: `index.html` (Maske, Menüs, Hilfe, Übersetzung), `engine.js` (Satz, Griffbilder, Stimmführung, Notenbild, PDF, MusicXML), `fonts.js` (Schriften als Base64) und `jspdf.umd.min.js` (jsPDF, MIT-Lizenz).

Bauen im Repo-Ordner: `python3 src/build.py`. Das schreibt die öffentliche Seite, die Kursseite und die Manifeste neu und legt in `dist/` (nicht im Repository) die Offline-Datei „Liedblatt offline.html“ und das SCORM-Paket für Lernplattformen ab.

Prüfen mit Node.js im Ordner `src/test`: `node test.js oh-susanna.json test.pdf` setzt ein Lied als PDF, `node mx.js oh-susanna.json test.musicxml` schreibt MusicXML, `node par.js` zählt im Klaviersatz Quint- und Oktavparallelen und die Bewegung der Stimmen.


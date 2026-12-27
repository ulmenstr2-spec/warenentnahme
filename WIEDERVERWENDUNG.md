# Was sich aus warenentnahme wiederverwenden lässt

Geschrieben am 06.12.2026 für die **Inventur-App der Grünen Kombüse**.

Diese Datei ist eine Karte, keine Bibliothek. `app.html` hat 8.435 Zeilen
in einer Datei; hier steht, welche Stücke davon in einem anderen Projekt
etwas taugen, wo sie stehen, was sie brauchen — und was man besser liegen
lässt.

**Stand, auf den sich alle Zeilennummern beziehen:** `a25965a`.
Nach jedem Merge verschieben sie sich. Verlass dich auf die Namen, nicht
auf die Zahlen — such nach `function parseBNN`, nicht nach Zeile 602.

---

## Wie man am leichtesten rankommt

Das Repo ist **öffentlich**. Der kürzeste Weg in VS Code:

```bash
cd ~/projekte              # wo auch immer die Inventur-App liegt
git clone https://github.com/ulmenstr2-spec/warenentnahme.git
```

Dann im Ordner der Inventur-App Claude Code sagen:

> Lies `../warenentnahme/WIEDERVERWENDUNG.md`. Übernimm daraus
> `parseBNN` nach `src/import/bnn.js` und schreib eine Prüfung dazu.

Claude Code liest Dateien außerhalb des Projektordners nur, wenn der Pfad
erreichbar ist — ein Nachbarordner geht, ein Ordner oberhalb des
Arbeitsbereichs manchmal nicht. Im Zweifel beide Ordner als Arbeitsbereich
öffnen (**Datei → Ordner zum Arbeitsbereich hinzufügen**).

**Nicht per Copy-und-Paste aus dem Browser.** Die Datei ist zu groß, und
beim Ausschneiden geht genau der Kommentar verloren, der erklärt, warum
eine Stelle so aussieht, wie sie aussieht.

---

## Das Wertvollste zuerst

### 1. BNN-Import — `parseBNN`, app.html ab Zeile 602 (130 Zeilen)

Liest die Preislisten von Terra Naturkost und anderen BNN-Lieferanten und
macht daraus Artikel mit Name, Einheit, Preis, MwSt, Marke,
Lieferantenkürzel, **EAN** und Kategorie.

Für eine Inventur-App ist das der grösste Brocken fertige Arbeit: ohne
Stammdaten mit EAN kann man nicht scannen, und die von Hand zu erfassen
dauert Wochen.

Steckt drin, was man sonst mühsam nachbaut:
- CP850-Dekodierung (die Dateien kommen nicht als UTF-8)
- Gebinde-Erkennung: `12 FL 0,7` → Einzelstück, Preis je Stück
- zwei EAN-Felder, gefiltert auf 8–14 Ziffern
- `normUml` (Zeile 520) räumt kaputte Steuerzeichen weg

Daneben: `parseXLSX` (ab 732) und `parseCSV` (ab 791) für die Fälle, in
denen der Lieferant kein BNN liefert.

> **Die `.bnn`-Dateien im Repo nicht mitnehmen.** Das sind echte
> Lieferantenpreislisten mit Einkaufspreisen. Sie liegen dort zu Unrecht
> offen (siehe `TODO.md`) — nimm den Parser, nicht die Daten.

### 2. EAN-Scan — `ScanTab`, ab Zeile 3166 (270 Zeilen)

Live-Scan über `BarcodeDetector` (Chrome 88+, Android, Safari 17.4+) für
`ean_13`, `ean_8`, `upc_a`, `upc_e`, mit Rückfall auf manuelle Eingabe,
wenn der Browser es nicht kann.

Dazu gehört der `eanIndex` (ab 1722): ein flaches Objekt EAN → Artikel,
einmal aufgebaut, damit der Treffer beim Scannen sofort da ist.

Für eine Inventur ist das der Kern der Bedienung. Übernimm es früh und
prüfe es auf dem Gerät, auf dem gezählt wird — nicht am Rechner.

### 3. Artikelsuche — `SEARCH_SYNONYME` ab 3438, Bewertung ab 3472

Auf deutsche Lebensmittelnamen hin abgestimmt, und das merkt man:
- Synonymtabelle (`SEARCH_SYNONYME`)
- Umlaut-Normalisierung, damit „Käse" und „Kaese" dasselbe finden
- Bewertung nach Wortanfang und zusammengesetzten Wörtern, nicht nur
  `includes` — sonst steht „Frischkäse" vor „Käse"
- `VERARBEITET` schiebt Fertigprodukte nach hinten

Das ist Feinarbeit, die man nicht zweimal machen will.

### 4. Mengendialog — ab Zeile 3686

Umschalten zwischen Gebinde und Einzelstück, Preis je Stück, und die
Schrittweite richtet sich nach der Einheit (0,1 bei kg und Litern, 1 bei
Stück). Genau das braucht eine Inventur beim Zählen.

---

## Technischer Unterbau

### `useSt` — Zeile 895 (12 Zeilen)

`useState` mit localStorage dahinter, inklusive Behandlung von
`QuotaExceededError` über ein Fenster-Ereignis. Zwölf Zeilen, die man
sonst dreimal halb baut.

### Löschmerker — ab Zeile 534

`DEL_KEY`, `pruneDeleted`, `loadDeleted`, `markDeleted`.

Ohne sie holt eine Synchronisation gelöschte Einträge zurück: der Server
kennt sie noch, der Abgleich ergänzt alles, was lokal fehlt. Die Merker
altern nach 180 Tagen aus und reisen im Sync-Paket mit.

**Wenn die Inventur-App synchronisiert, nimm das mit.** Es ist der
unscheinbarste Teil und der, dessen Fehlen am teuersten ist.

### Geldfunktionen — ab Zeile 5538

`roundCurrency`, `calcNetFromGross`, `calcGrossFromNet`, `calcUstFromNet`.

`Math.round(betrag * 100) / 100` rundet halbe Cent falsch ab — 2,675 × 100
ist im Rechner 267.49999999999997. `roundCurrency` fängt das über
`toFixed(4)` ab und rundet vom Nullpunkt weg.

Dazu `pruefung/rechnen.mjs`: prüft die Funktionen gegen exakte
Bruchrechnung mit BigInt, 90.000 Werte je Rechenweg. **Nimm die Prüfung
mit, nicht nur die Funktionen** — ein Maßstab, der selbst mit
Gleitkommazahlen rechnet, bestätigt den Fehler, statt ihn zu finden.

### `formatNumberCSV` — Zeile 5513

Deutsches Excel liest bei Semikolon als Trennzeichen einen Punkt als
Datum: aus `4.57` wird „Apr 57". Es trifft nur Werte, deren ganzzahliger
Teil zwischen 1 und 12 liegt — die Tabelle sieht deshalb überwiegend
richtig aus. Eine Inventurliste in Excel läuft in genau dieselbe Falle.

### `triggerDownload` — Zeile 870

Blob herunterladen, mit Wartezeit vor dem Aufräumen, damit Android den
Download noch startet.

---

## Server und Betrieb

### `server/api.php` (564 Zeilen)

Registrierung mit E-Mail-Bestätigung, Anmeldung über PIN (bcrypt),
Token mit Ablauf, `push`/`pull` einer Momentaufnahme je Konto,
PIN-Reset. Vorbereitete Anweisungen durchgehend, keine SQL-Verkettung.

Zwei Dinge sind **nicht** drin und fehlen auch der Inventur-App, wenn du
es übernimmst: eine Begrenzung der Anmeldeversuche, und eine Versionierung
der Synchronisation. Der Server hält eine Momentaufnahme je Konto, die
letzte gewinnt — ein auf einem Gerät *geänderter* Eintrag erreicht das
andere nie, der Abgleich fügt nur hinzu, was fehlt. Bei einem Gerät je
Betrieb folgenlos, bei zwei nicht.

Beim Abgleich gilt: **eine leere Liste ist etwas anderes als keine
Liste.** Leer heisst „der Server hat davon nichts" und wird übernommen;
ein fehlender Schlüssel heisst „der Server weiss davon nichts" und lässt
das Gerät in Ruhe. Die Prüfung `d.meals?.length` behandelte beides gleich
und hat Gelöschtes zurückgebracht.

### PWA — `manifest.json`, `sw.js` (55 Zeilen)

Service Worker mit Cache und ausgenommenen Pfaden. **Nimm die Fassung
nach dem 17.09.2026**: davor stand dort `/app/api/` statt `/app/api.php`,
wodurch Aufrufe mit Einmalcodes in der Adresse im Cache landeten.

`start_url` und `scope` gehören auf den Unterordner, in dem die App
wirklich liegt — sonst öffnet die installierte App die Startseite.

### `.github/workflows/deploy.yml`

Zwei Arbeiten: `pruefung` läuft bei jedem Pull Request und bei jedem Push
auf `main`, `deploy` hängt über `needs:` daran. Schlägt eine Prüfung
fehl, bleibt der alte Stand stehen.

Der Deploy nimmt **nur ausdrücklich benannte Dateien** mit, ohne
Ausschlussliste. Umständlicher beim Hinzufügen, aber nichts gelangt
versehentlich auf den Server — kein `config.php`, keine Preisliste.

### `build.mjs` (40 Zeilen)

Übersetzt JSX mit esbuild und entfernt den Babel-Verweis, damit im
Betrieb kein Übersetzer im Browser läuft. **Schreibt die Datei an Ort und
Stelle um** — niemals direkt auf die Quelle anwenden.

---

## Das Muster, das mehr wert ist als jede einzelne Funktion

In `pruefung/` liegen dreizehn ausführbare Prüfungen. Nicht der Inhalt ist
übertragbar, sondern die Bauart:

**Die Prüfung zieht die echten Funktionen aus `app.html` und führt sie
aus**, statt sie nachzubauen. Wäre dort eine Kopie, prüfte sie die Kopie
und die App liefe unbemerkt daneben.

```js
const hol = (name) => { /* Funktion per Regex aus der Quelle schneiden */ };
const { roundCurrency } = new Function(hol('roundCurrency') + 'return {roundCurrency};')();
```

Für alles mit Oberfläche: ein kleiner `http.createServer`, der die gebaute
Datei und `lib/` ausliefert, React und React-DOM aus `node_modules`
eingespeist, und Playwright klickt. Siehe `pruefung/mahlzeiten-dubletten.mjs`
als kürzestes Beispiel, `pruefung/sync-loeschen.mjs` für zwei Geräte gegen
einen nachgebauten Server.

Drei Regeln, die hier teuer gelernt wurden:

1. **Eine Prüfung, die nicht fehlschlagen kann, prüft nichts.** Nach jeder
   neuen Prüfung den Fehler einmal wieder einbauen und zusehen, dass sie
   anspringt. `adressen-links.mjs` meldete monatelang „alles gut" — ohne
   laufenden Apache fand sie null Links und kam nie bis zu ihrer Schleife.
2. **Keine festen Pfade.** `/home/user/…` oder `/opt/pw-browsers/chromium`
   im Skript heisst: läuft nur auf diesem einen Rechner. Projektverzeichnis
   aus dem Ort des Skripts ableiten, Browser über
   `process.env.PLAYWRIGHT_CHROMIUM || undefined`.
3. **Selbstläufer im Blick behalten.** Die App lädt zwei Sekunden nach
   jeder Änderung von selbst hoch. Ein Test, der erst den Serverstand
   setzt und dann klickt, misst nichts.

---

## Was man liegen lässt

| | Warum |
|---|---|
| Stripe (`api-stripe-actions.php`, `stripe-webhook.php`) | Nur sinnvoll, wenn die Inventur-App verkauft wird |
| Rechtstexte, `recht/`, `rechtsstand.php` | Auf dieses Angebot zugeschnitten, anwaltlich darauf geprüft |
| Pauschbeträge, Sachbezugswerte, Freibetrag | Steuerrecht der Warenentnahme, in einer Inventur gegenstandslos |
| Die beiden Modi (Einzelunternehmen / GmbH) | Die Verdopplung der Mahlzeitenlogik ist eine Altlast, kein Vorbild |
| `app.html` als Ganzes | 8.435 Zeilen in einer Datei waren für den Anfang richtig und sind es für ein neues Projekt nicht |

---

## Ein Rat zur Bauweise

Dass hier alles in einer Datei liegt, war eine bewusste Entscheidung: kein
Bauwerkzeug, kein Paketbaum, im Browser lauffähig. Das hat die App
überhaupt erst entstehen lassen.

Bei 8.435 Zeilen trägt es nicht mehr. Fang die Inventur-App gleich mit
getrennten Dateien an — Import, Scan, Lager, Export, Sync. Der Code hier
zeigt, *was* zu tun ist, nicht *wie* es zu gliedern wäre.

Und richte die Prüfkette ein, bevor es viel zu prüfen gibt. Hier kam sie
zuletzt, und dazwischen lagen Fehler, die monatelang still mitliefen.

// Prueft die Bewertung einer Mahlzeit nach dem Jahr ihres Datums.
//
// Die Sachbezugswerte nach § 2 SvEV aendern sich zum 1. Januar. Bis zum
// 27.12.2026 stand in app.html ein einziger Satz Werte, und jede Mahlzeit
// bekam ihn — gleich an welchem Tag sie stattfand. Beim Jahreswechsel
// waere daraus eine still falsche Lohnabrechnung geworden: das im Januar
// nachgetragene Dezember-Essen mit dem neuen Wert, oder, bis jemand die
// Konstante hochzaehlt, das Januar-Essen mit dem alten.
//
// Gemessen wird hier beides: die Abfrage selbst, mit den Grenztagen des
// Jahreswechsels, und der Weg durch die Oberflaeche in beiden Modi —
// angeklickt, nicht gelesen. Die Werte im Code dienen dabei nicht als
// Massstab: die Erwartungen unten sind aus der 17. Verordnung zur
// Aenderung der SvEV (Bundesrat 16.10.2026) abgeschrieben. Eine Pruefung,
// die ihre Soll-Werte aus der Datei holt, die sie prueft, bestaetigt
// jeden Tippfehler.
import http from 'http'; import fs from 'fs';
import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const W = path.dirname(path.dirname(fileURLToPath(import.meta.url))) + '/';
const src = fs.readFileSync(W + 'app.html', 'utf8');
const erg = [];
const p = (n, ok, d = '') => erg.push({ n, ok, d });

// ── Die amtlichen Werte, von Hand aus den Verordnungen abgeschrieben.
//    Tageswerte je Person, in Euro.
const AMTLICH = {
  2026: { frueh: 2.37, mittag: 4.57, abend: 4.57 },  // 16. AendVO SvEV
  2027: { frueh: 2.43, mittag: 4.70, abend: 4.70 },  // 17. AendVO SvEV
};

// ── TEIL 1: die Abfrage selbst
//
// Die echten Funktionen aus app.html holen, nicht nachbauen. Ein Nachbau
// prueft den Nachbau.
const teile = [
  src.match(/const SACHBEZUGSWERTE = \{[\s\S]*?\n\};/),
  src.match(/const jahrAusDatum = datum => \{[\s\S]*?\n\};/),
  src.match(/const getSachbezugswert = \(datum, mahlzeit\) => \{[\s\S]*?\n\};/),
];
if (teile.some(t => !t)) {
  console.log('FEHLER │ SACHBEZUGSWERTE / jahrAusDatum / getSachbezugswert nicht in app.html gefunden');
  process.exit(1);
}
const { SACHBEZUGSWERTE, jahrAusDatum, getSachbezugswert } = new Function(
  teile.map(t => t[0]).join('\n') +
  '\nreturn { SACHBEZUGSWERTE, jahrAusDatum, getSachbezugswert };')();

// Die hinterlegten Werte gegen die Verordnungen.
for (const [jahr, soll] of Object.entries(AMTLICH)) {
  for (const [mahlzeit, wert] of Object.entries(soll)) {
    const ist = getSachbezugswert(`${jahr}-06-15`, mahlzeit);
    p(`${jahr} ${mahlzeit}: ${wert.toFixed(2)} €`, ist === wert,
      `app.html liefert ${ist} €, die Verordnung nennt ${wert} €`);
  }
}

// Vollverpflegung: die Summe, die auf dem Lohnzettel landet.
for (const [jahr, soll] of Object.entries(AMTLICH)) {
  const summe = Math.round((soll.frueh + soll.mittag + soll.abend) * 100) / 100;
  const ist = Math.round(['frueh', 'mittag', 'abend']
    .reduce((s, m) => s + getSachbezugswert(`${jahr}-06-15`, m), 0) * 100) / 100;
  p(`${jahr} Vollverpflegung: ${summe.toFixed(2)} €`, ist === summe,
    `app.html summiert auf ${ist} €`);
}

// ── Die Grenztage des Jahreswechsels.
//
// Der 1. Januar ist der gefaehrlichste Tag im Jahr: new Date('2027-01-01')
// legt UTC-Mitternacht an, und getFullYear() liefert westlich von
// Greenwich dann 2026. Genau der erste Tag der neuen Werte bekaeme die
// alten. Deshalb wird das Jahr aus dem String gelesen — und deshalb steht
// dieser Fall hier.
const grenzen = [
  ['2026-12-31', 'mittag', 4.57, 'letzter Tag des alten Werts'],
  ['2027-01-01', 'mittag', 4.70, 'erster Tag des neuen Werts'],
  ['2027-01-01', 'frueh', 2.43, 'erster Tag, Frühstück'],
  ['2026-12-31', 'frueh', 2.37, 'letzter Tag, Frühstück'],
];
for (const [datum, mahlzeit, soll, was] of grenzen) {
  const ist = getSachbezugswert(datum, mahlzeit);
  p(`${datum} ${mahlzeit} → ${soll.toFixed(2)} € (${was})`, ist === soll,
    `geliefert: ${ist} €`);
}

// Das Jahr darf nicht ueber new Date() laufen. Gegenprobe mit einer
// Zeitzone westlich von Greenwich: dort kippt new Date('2027-01-01')
// auf den 31.12.2026.
{
  const vorher = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  const ist = getSachbezugswert('2027-01-01', 'mittag');
  p('01.01.2027 auch in einer westlichen Zeitzone 4,70 €', ist === 4.70,
    `geliefert: ${ist} € — das Datum wird offenbar über new Date() ausgewertet und rutscht ins Vorjahr`);
  if (vorher === undefined) delete process.env.TZ; else process.env.TZ = vorher;
}

// Ein Jahr ohne Werte darf nichts liefern — kein Vorjahreswert, keine 0.
{
  const fehlJahr = Math.max(...Object.keys(SACHBEZUGSWERTE).map(Number)) + 1;
  const ist = getSachbezugswert(`${fehlJahr}-06-15`, 'mittag');
  p(`${fehlJahr} ohne hinterlegte Werte liefert null`, ist === null,
    `geliefert: ${ist} — ein Rückfall auf das Vorjahr wäre eine still falsche Lohnabrechnung`);
}
p('ein unbrauchbares Datum liefert null',
  getSachbezugswert('', 'mittag') === null &&
  getSachbezugswert('Unsinn', 'mittag') === null &&
  getSachbezugswert(undefined, 'mittag') === null);
p('jahrAusDatum liest das Jahr aus dem String',
  jahrAusDatum('2027-01-01') === 2027 && jahrAusDatum('2026-12-31') === 2026 &&
  jahrAusDatum('kaputt') === null);

// ── TEIL 2: der Weg durch die Oberflaeche
//
// Eine Schaltflaeche gilt erst als geprueft, wenn sie angeklickt wurde.
const APP = '/tmp/app-sbw.html';
fs.copyFileSync(W + 'app.html', APP);
execSync(`node ${W}build.mjs ${APP}`, { stdio: 'ignore' });
const REACT = fs.readFileSync(W + 'node_modules/react/umd/react.production.min.js');
const REACTDOM = fs.readFileSync(W + 'node_modules/react-dom/umd/react-dom.production.min.js');

const server = http.createServer((req, res) => {
  if (req.url.startsWith('/app/lib/')) {
    const f = W + 'lib/' + req.url.replace('/app/lib/', '').split('?')[0];
    if (!fs.existsSync(f)) { res.statusCode = 404; return res.end('404'); }
    res.setHeader('Content-Type', 'application/javascript'); return res.end(fs.readFileSync(f));
  }
  if (req.url.startsWith('/app/api.php')) {
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ ok: false, error: 'offline' }));
  }
  res.setHeader('Content-Type', 'text/html'); res.end(fs.readFileSync(APP));
});
await new Promise(r => server.listen(8104, r));
const b = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined });

async function start(rechtsform, zeitpunkt) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(zeitpunkt) });
  const js = []; page.on('pageerror', e => js.push(e.message));
  await page.route('**cdnjs.cloudflare.com/**', r => {
    const u = r.request().url();
    if (u.includes('/react/')) return r.fulfill({ contentType: 'application/javascript', body: REACT });
    if (u.includes('/react-dom/')) return r.fulfill({ contentType: 'application/javascript', body: REACTDOM });
    return r.fulfill({ contentType: 'application/javascript', body: '' });
  });
  await page.goto('http://localhost:8104/app/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => {
    const s = document.getElementById('splash');
    return !s || getComputedStyle(s).opacity === '0';
  }, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);
  const knopf = page.getByRole('button', { name: rechtsform }).first();
  if (await knopf.count() && await knopf.isVisible().catch(() => false)) {
    await knopf.click(); await page.waitForTimeout(600);
  }
  const ueber = page.getByRole('button', { name: /^Überspringen$/ }).first();
  if (await ueber.count() && await ueber.isVisible().catch(() => false)) {
    await ueber.click(); await page.waitForTimeout(500);
  }
  return { ctx, page, js };
}

// Das Datum wird nicht ueber ein Datumsfeld gewaehlt, sondern ueber eine
// Leiste der letzten 30 Tage. Index 0 ist heute, Index n ist n Tage
// zuvor — so kommt man auch ueber den Jahreswechsel zurueck.
async function waehleDatum(page, datum, heute) {
  const i = Math.round((new Date(heute + 'T12:00') - new Date(datum + 'T12:00')) / 86400000);
  const knoepfe = page.locator('div[style*="max-content"]').first().locator('button');
  await knoepfe.nth(i).click();
  await page.waitForTimeout(500);
  return i;
}

// Die Uhr steht im Januar 2027. Erfasst werden ein Tag aus dem alten und
// einer aus dem neuen Jahr — der Nachtrag fuer Dezember ist der Fall, der
// im Betrieb wirklich vorkommt.
for (const [modus, name, schluessel, feld] of [
  [/^Einzelunternehmen/, 'Einzelunternehmen', 'gt_meals', 'wert'],
  // Dieser Schluessel hat als einziger kein gt_-Praefix. Gewachsen so,
  // und nicht zu aendern, ohne die Daten vorhandener Geraete zu verlieren.
  [/^GmbH/, 'GmbH / UG', 'gmbh_meals', 'vorteil'],
]) {
  const { ctx, page, js } = await start(modus, '2027-01-15T09:00:00');
  p(`${name}: App startet ohne JS-Fehler`, js.length === 0, js.join(' | '));

  await page.getByRole('button', { name: 'Essen' }).first().click();
  await page.waitForTimeout(700);

  for (const [datum, erwartet] of [['2026-12-31', 4.57], ['2027-01-15', 4.70]]) {
    await waehleDatum(page, datum, '2027-01-15');
    const knopf = page.getByRole('button', { name: /Mittag/ }).first();
    if (!await knopf.count()) { p(`${name}: Schaltfläche Mittagessen gefunden`, false); continue; }
    await knopf.click();
    await page.waitForTimeout(600);

    const gespeichert = await page.evaluate(([k, f, d]) => {
      const roh = localStorage.getItem(k);
      if (!roh) return { fehlt: k };
      const liste = JSON.parse(roh).filter(m => m.datum === d && m.type === 'mittag');
      return { anzahl: liste.length, wert: liste.length ? liste[liste.length - 1][f] : null };
    }, [schluessel, feld, datum]);

    p(`${name}: Mittagessen am ${datum} wird mit ${erwartet.toFixed(2)} € gespeichert`,
      gespeichert.wert === erwartet,
      `gespeichert wurde ${JSON.stringify(gespeichert)} — ` +
      (datum < '2027-01-01'
        ? 'ein im Januar nachgetragenes Dezember-Essen muss den Wert des Vorjahres behalten'
        : 'ab dem 1. Januar gilt der neue Wert'));
  }

  // Die Oberflaeche muss denselben Preis zeigen, den sie speichert.
  for (const [datum, erwartet] of [['2026-12-31', '4,57'], ['2027-01-15', '4,70']]) {
    await waehleDatum(page, datum, '2027-01-15');
    const sichtbar = await page.evaluate(() => document.body.innerText);
    p(`${name}: Bildschirm nennt am ${datum} den Preis ${erwartet} €`,
      sichtbar.includes(erwartet),
      `auf der Seite steht dieser Betrag nicht — Anzeige und gespeicherter Wert gehen auseinander`);
  }

  await ctx.close();
}

// ── Gegenprobe: bestehende Eintraege aus 2026 bleiben unveraendert.
//
// Die Umstellung darf gespeicherte Werte nicht anfassen. Ein Eintrag
// traegt seinen Betrag bei sich; die Tabelle gilt nur fuer neue.
{
  const { ctx, page } = await start(/^Einzelunternehmen/, '2027-01-15T09:00:00');
  await page.evaluate(() => {
    localStorage.setItem('gt_meals', JSON.stringify([
      { id: 'alt1', type: 'mittag', datum: '2026-05-10', monat: '2026-05', wert: 4.57, label: 'Mittagessen' },
      { id: 'alt2', type: 'frueh', datum: '2026-05-10', monat: '2026-05', wert: 2.37, label: 'Frühstück' },
    ]));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const danach = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('gt_meals') || '[]')
      .filter(m => m.datum === '2026-05-10')
      .map(m => [m.type, m.wert]).sort());
  p('bestehende Einträge aus 2026 behalten ihren Betrag',
    JSON.stringify(danach) === JSON.stringify([['frueh', 2.37], ['mittag', 4.57]]),
    `nach dem Neuladen: ${JSON.stringify(danach)} — gespeicherte Werte dürfen nicht nachträglich umbewertet werden`);
  await ctx.close();
}

await b.close(); server.close();
const fehl = erg.filter(e => !e.ok);
console.log(erg.map(e => (e.ok ? '  ok   ' : 'FEHLER') + ' │ ' + e.n + (e.d && !e.ok ? '\n         ← ' + e.d : '')).join('\n'));
console.log(`\n${erg.length} Prüfungen, ${fehl.length} fehlgeschlagen`);
process.exit(fehl.length ? 1 : 0);

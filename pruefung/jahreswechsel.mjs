// Prueft, dass die App warnt, wenn fuer das laufende Jahr amtliche Werte
// fehlen — und dass sie nicht warnt, wenn sie vorliegen.
//
// Seit dem 27.12.2026 stehen die Werte je Kalenderjahr in zwei Tabellen,
// und die beiden Tabellen reichen verschieden weit: Sachbezugswerte gibt
// das Bundeskabinett im Oktober fuer das Folgejahr bekannt, die
// BMF-Pauschbetraege kommen erst um den Jahreswechsel. Es gibt deshalb
// einen Zustand, in dem die GmbH vollstaendig rechnen kann und das
// Einzelunternehmen nicht. Genau dieser Zustand wird hier gemessen —
// vorher verglich die Pruefung nur "Jahr groesser als WERTE_JAHR" und
// haette eine Warnung an der falschen Stelle nicht bemerkt.
//
// Die beiden Grenzjahre werden aus app.html gelesen, nicht hier
// hingeschrieben: sonst prueft der Test nach dem naechsten Update die
// Werte von vorgestern.
//
// Die Uhr des Browsers wird dafuer vorgestellt. Ein Test, der auf den
// Jahreswechsel wartet, ist kein Test.
import http from 'http'; import fs from 'fs';
import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';
const W=path.dirname(path.dirname(fileURLToPath(import.meta.url)))+'/';
const APP='/tmp/app-jahr.html';
fs.copyFileSync(W+'app.html', APP);
const { execSync } = await import('child_process');
execSync(`node ${W}build.mjs ${APP}`, {stdio:'ignore'});
const REACT=fs.readFileSync(W+'node_modules/react/umd/react.production.min.js');
const REACTDOM=fs.readFileSync(W+'node_modules/react-dom/umd/react-dom.production.min.js');

// Die Grenzjahre aus app.html lesen.
const src=fs.readFileSync(W+'app.html','utf8');

// Letztes Jahr mit Sachbezugswerten.
const sbBlock=src.match(/const SACHBEZUGSWERTE\s*=\s*\{([\s\S]*?)\n\};/);
if(!sbBlock) throw new Error('SACHBEZUGSWERTE nicht in app.html gefunden — heisst die Tabelle noch so?');
const sbJahre=[...sbBlock[1].matchAll(/^\s*(\d{4})\s*:/gm)].map(m=>parseInt(m[1]));
if(!sbJahre.length) throw new Error('SACHBEZUGSWERTE enthaelt kein Jahr');
const sbLetztes=Math.max(...sbJahre);

// Letztes Jahr mit Pauschbetraegen. Ein Jahr mit null zaehlt nicht mit:
// null heisst, dass das BMF-Schreiben noch aussteht.
const pbBlock=src.match(/const PAUSCHBETRAEGE\s*=\s*\{([\s\S]*?)\n\};/);
if(!pbBlock) throw new Error('PAUSCHBETRAEGE nicht in app.html gefunden — heisst die Tabelle noch so?');
const pbJahre=[...pbBlock[1].matchAll(/^\s*(\d{4})\s*:\s*([^,\n]+)/gm)]
  .filter(m=>m[2].trim()!=='null').map(m=>parseInt(m[1]));
if(!pbJahre.length) throw new Error('PAUSCHBETRAEGE enthaelt kein Jahr mit Werten');
const pbLetztes=Math.max(...pbJahre);

console.log(`Sachbezugswerte bis ${sbLetztes}, Pauschbetraege bis ${pbLetztes}`);
if(!(sbLetztes>=pbLetztes))
  throw new Error('Die Pauschbetraege reichen weiter als die Sachbezugswerte — dieser Test unterstellt das Gegenteil und muesste angepasst werden.');

const spaeter=`${sbLetztes+1}-03-10T09:00:00`;

const server=http.createServer((req,res)=>{
  if(req.url.startsWith('/app/lib/')){
    const f=W+'lib/'+req.url.replace('/app/lib/','').split('?')[0];
    if(!fs.existsSync(f)){res.statusCode=404;return res.end('404');}
    res.setHeader('Content-Type','application/javascript'); return res.end(fs.readFileSync(f));
  }
  if(req.url.startsWith('/app/api.php')){res.setHeader('Content-Type','application/json');
    return res.end(JSON.stringify({ok:false,error:'offline'}));}
  res.setHeader('Content-Type','text/html'); res.end(fs.readFileSync(APP));
});
await new Promise(r=>server.listen(8099,r));
const b=await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined});
const erg=[]; const p=(n,ok,d='')=>erg.push({n,ok,d});

async function start(rechtsform,zeitpunkt=spaeter,saat=null){
  const ctx=await b.newContext({viewport:{width:390,height:844}});
  const page=await ctx.newPage();
  // Uhr stellen, bevor irgendein Skript laeuft.
  await page.clock.install({time:new Date(zeitpunkt)});
  // Ohne Eintraege zeigt der Bericht keinen Zeitraum und damit auch keinen
  // Pauschbetrag — eine Pruefung auf "ausstehend" liefe dort ins Leere und
  // bestuende, ohne etwas gemessen zu haben.
  if(saat) await page.addInitScript(d=>{
    localStorage.setItem('gt_ents',JSON.stringify([{id:'e1',datum:d,name:'Testware',
      einheit:'kg',menge:1,preis:10,mwst:7,wert:10}]));
  }, saat);
  const js=[]; page.on('pageerror',e=>js.push(e.message));
  await page.route('**cdnjs.cloudflare.com/**',r=>{
    const u=r.request().url();
    if(u.includes('/react/'))     return r.fulfill({contentType:'application/javascript',body:REACT});
    if(u.includes('/react-dom/')) return r.fulfill({contentType:'application/javascript',body:REACTDOM});
    return r.fulfill({contentType:'application/javascript',body:''});
  });
  // Kein gt_onb_done setzen: die Rechtsform wird im Einstieg gewaehlt.
  // Wer den Einstieg ueberspringt, bleibt beim Einzelunternehmen — dann
  // pruefte dieser Test zweimal denselben Modus.
  await page.goto('http://localhost:8099/app/',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>{const s=document.getElementById('splash');
    return !s||getComputedStyle(s).opacity==='0';},{timeout:15000}).catch(()=>{});
  await page.waitForTimeout(600);
  const knopf=page.getByRole('button',{name:rechtsform}).first();
  if(await knopf.count()&&await knopf.isVisible().catch(()=>false)){await knopf.click();await page.waitForTimeout(600);}
  const ueber=page.getByRole('button',{name:/^Überspringen$/}).first();
  if(await ueber.count()&&await ueber.isVisible().catch(()=>false)){await ueber.click();await page.waitForTimeout(500);}
  return {ctx,page,js};
}

// ── 1. Ein Jahr ohne Sachbezugswerte: beide Modi muessen warnen.
for(const [modus,name,reiter,belegt] of [
  [/^Einzelunternehmen/,'Einzelunternehmen',['Essen','Bericht'],'Personalessen'],
  [/^GmbH/,            'GmbH / UG',        ['Essen','Bericht'],'GmbH Sachbezug'],
]){
  const {ctx,page,js}=await start(modus);
  p(`${name}: App startet ohne JS-Fehler`,js.length===0,js.join(' | '));
  // Belegen, dass wirklich der gemeinte Modus laeuft. Wer den Einstieg
  // versehentlich ueberspringt, prueft sonst zweimal das Einzelunternehmen
  // und haelt das Ergebnis fuer zwei Messungen.
  {
    const k=page.getByRole('button',{name:'Essen'}).first();
    if(await k.count()){await k.click();await page.waitForTimeout(700);}
    const t=await page.evaluate(()=>document.body.innerText);
    p(`${name}: läuft wirklich im Modus ${name}`,t.includes(belegt),
      `erwartet "${belegt}" im Kopf, gefunden: ${t.split('\n')[0]}`);
  }
  for(const r of reiter){
    const k=page.getByRole('button',{name:r}).first();
    if(await k.count()){await k.click();await page.waitForTimeout(700);}
    const befund=await page.evaluate(j=>{
      const t=document.body.innerText;
      return {gewarnt:/Werte fehlen/i.test(t)&&t.includes(String(j)),
              nenntSB:/Sachbezugswerte/.test(t.split('Werte fehlen')[1]||'')};
    },sbLetztes+1);
    p(`${name} · ${r}: warnt im Jahr ${sbLetztes+1} über fehlende Sachbezugswerte`,
      befund.gewarnt&&befund.nenntSB,
      `kein Hinweis auf der Seite oder er nennt die Sachbezugswerte nicht — Mahlzeiten würden mit einem geratenen Wert gebucht`);
  }
  await ctx.close();
}

// ── 2. Das Jahr, in dem nur die Pauschbetraege fehlen.
//
// Das Einzelunternehmen rechnet mit ihnen und muss warnen. Die GmbH
// rechnet nicht mit ihnen und darf gerade nicht warnen — eine Warnung
// ueber etwas, das den eigenen Modus nicht betrifft, erzieht zum
// Wegschauen.
if(pbLetztes<sbLetztes){
  const jahr=pbLetztes+1;
  {
    const {ctx,page}=await start(/^Einzelunternehmen/,`${jahr}-06-15T09:00:00`,`${jahr}-06-10`);
    const k=page.getByRole('button',{name:'Bericht'}).first();
    if(await k.count()){await k.click();await page.waitForTimeout(700);}
    const t=await page.evaluate(()=>document.body.innerText);
    p(`Einzelunternehmen · Bericht: warnt im Jahr ${jahr} über fehlende Pauschbeträge`,
      /Werte fehlen/i.test(t)&&/Pauschbeträge/.test(t),
      'kein Hinweis — der Jahresbetrag stünde kommentarlos auf 0 €');
    p(`Einzelunternehmen · Bericht: nennt im Jahr ${jahr} NICHT die Sachbezugswerte`,
      !/Sachbezugswerte/.test((t.split('Werte fehlen')[1]||'').split('\n')[0]||''),
      `die Sachbezugswerte für ${jahr} liegen vor — eine Warnung darüber wäre falsch`);
    p(`Einzelunternehmen · Bericht: Pauschbetrag steht als "ausstehend", nicht als 0 €`,
      /ausstehend/i.test(t),
      'ein fehlender Wert darf nicht als Betrag erscheinen');
    await ctx.close();
  }
  {
    const {ctx,page}=await start(/^GmbH/,`${jahr}-06-15T09:00:00`);
    let gewarnt=false, wo='';
    for(const r of ['Essen','Bericht','Waren']){
      const k=page.getByRole('button',{name:r}).first();
      if(await k.count()){await k.click();await page.waitForTimeout(700);}
      const t=await page.evaluate(()=>document.body.innerText);
      if(/Werte fehlen/i.test(t)){gewarnt=true;wo=r;}
    }
    p(`GmbH / UG: warnt im Jahr ${jahr} NICHT`,!gewarnt,
      `Hinweis auf dem Reiter "${wo}", obwohl die GmbH weder Pauschbeträge braucht noch bei den Sachbezugswerten eine Lücke hat`);
    await ctx.close();
  }
}

// ── 3. Gegenprobe: im Jahr mit vollstaendigen Werten darf nichts warnen.
// Eine Warnung, die immer steht, wird weggeschaut — dann nuetzt sie nichts
// mehr, wenn sie einmal wirklich zutrifft.
for(const [modus,name] of [[/^Einzelunternehmen/,'Einzelunternehmen'],[/^GmbH/,'GmbH / UG']]){
  const {ctx,page}=await start(modus,`${pbLetztes}-06-15T09:00:00`);
  let gewarnt=false;
  for(const r of ['Essen','Bericht']){
    const k=page.getByRole('button',{name:r}).first();
    if(await k.count()){await k.click();await page.waitForTimeout(700);}
    if(await page.evaluate(()=>/Werte fehlen|Werte prüfen|veraltet/i.test(document.body.innerText))) gewarnt=true;
  }
  p(`${name}: warnt im Jahr ${pbLetztes} nicht`,!gewarnt,
    'Hinweis erscheint, obwohl die hinterlegten Werte für dieses Jahr gelten');
  await ctx.close();
}

await b.close(); server.close();
const fehl=erg.filter(e=>!e.ok);
console.log(erg.map(e=>(e.ok?'  ok   ':'FEHLER')+' │ '+e.n+(e.d&&!e.ok?'\n         ← '+e.d:'')).join('\n'));
console.log(`\n${erg.length} Prüfungen, ${fehl.length} fehlgeschlagen`);
process.exit(fehl.length?1:0);

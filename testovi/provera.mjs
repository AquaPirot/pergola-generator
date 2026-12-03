/* PROVERA Pergola Pro — pokreće program u pravom pregledaču i prolazi kroz sve kombinacije.
   Pokretanje (iz korena projekta):  node testovi/provera.mjs
   Treba: PHP (lokalni server) i Playwright sa Chromium-om. Ništa ne šalje na pravi server —
   objavljivanje ponude je presretnuto. Izlaz: spisak provera; na kraju „SVE U REDU" ili broj grešaka. */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const KOREN = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8791, URL = `http://127.0.0.1:${PORT}/pergola-v2.html`;
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }

let greske = 0;
const ok = (uslov, opis, vise = '') => { if (!uslov) greske++; console.log((uslov ? '  ✓ ' : '  ✗ ') + opis + (uslov ? '' : '  → ' + vise)); };

/* 1) iza svakog dugmeta i polja mora da postoji funkcija */
{
  const h = readFileSync(resolve(KOREN, 'pergola-v2.html'), 'utf8');
  for (const m of h.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(m[1]);   // sintaksa
  const imena = new Set();
  for (const m of h.matchAll(/\bon(?:click|input|change)="([^"]*)"/g))
    for (const f of m[1].matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)) imena.add(f[1]);
  const fale = [...imena].filter(n => !['if', 'return', 'zoom', 'vt'].includes(n) && !new RegExp('function\\s+' + n + '\\b').test(h));
  console.log('Kod');
  ok(fale.length === 0, `sva dugmad i polja imaju svoju funkciju (${imena.size})`, 'nedostaju: ' + fale.join(', '));
}

const php = spawn('php', ['-S', `127.0.0.1:${PORT}`, '-t', KOREN], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 900));
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const lose = h => { const t = h.replace(/src="data:[^"]*"/g, '').replace(/<style>[\s\S]*?<\/style>/, '').replace(/<script>[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' '); const m = t.match(/.{0,40}(NaN|undefined|Infinity|\bnull\b|\[object).{0,30}/g); return m ? m.slice(0, 2).join(' ¦ ') : ''; };

async function strana(opts = {}, qmode = '1') {
  const ctx = await b.newContext(opts);
  const pg = await ctx.newPage();
  pg.gr = [];
  pg.on('pageerror', e => pg.gr.push('GREŠKA ' + String(e).slice(0, 200)));
  pg.on('dialog', async d => { pg.gr.push('PROZOR ' + d.message().slice(0, 120)); await d.dismiss(); });
  await pg.addInitScript(q => { try { localStorage.setItem('pg_syncKey', 'proba'); localStorage.setItem('ag_pin_do', String(Date.now() + 864e5)); if (!sessionStorage.getItem('i')) { sessionStorage.setItem('i', '1'); localStorage.setItem('pg_qmode', q); } } catch (e) { } }, qmode);
  await pg.goto(URL, { waitUntil: 'load' });
  await pg.waitForTimeout(900);
  await pg.evaluate(() => { window.pgApi = async (a, bd) => { window.__cap = bd; return { url: 'https://primer.rs/ponude/proba.html' }; }; });
  return pg;
}

try {
  /* 2) DETALJAN UNOS — svi tipovi × montaže × broj pergola × sa/bez visina */
  {
    console.log('Detaljan unos');
    const pg = await strana({ viewport: { width: 1400, height: 1000 } }, '0');
    let n = 0, lo = [];
    for (const type of ['bioklimatska', 'biofix', 'klasicna', 'ravna']) for (const mount of ['zid', 'uzobjekat', 'samostojeca']) for (const st of (mount === 'samostojeca' ? ['stubovi', 'celik'] : ['x'])) for (const count of [1, 2, 3]) for (const vis of [true, false]) {
      pg.gr = [];
      const r = await pg.evaluate(async ([type, mount, st, count, vis]) => {
        const o = {};
        try {
          pgSelectType(document.querySelector(`#pg_typeSel [data-type="${type}"]`));
          pgSelectCount(document.querySelector(`#pg_countSel [data-count="${count}"]`));
          pgSelectMount(document.querySelector(`#pg_mountSel [data-mount="${mount}"]`));
          if (mount === 'samostojeca') pgSelectSamoTip(document.querySelector(`#pg_samoTipSel [data-st="${st}"]`));
          for (let i = 0; i < count; i++) { document.getElementById('pw_' + i).value = 450 + i * 50; document.getElementById('pp_' + i).value = 350; }
          document.getElementById('pg_wallHeight').value = vis ? (type === 'klasicna' ? 285 : 250) : '';
          document.getElementById('pg_passHeight').value = vis ? (type === 'klasicna' ? 240 : 250) : '';
          document.getElementById('pg_priceFix').value = '5000'; document.getElementById('pg_showPrice').checked = true;
          window.__cap = null; generatePergola(); await generatePonuda(); await generateLink(); pgLinkClose();
          o.html = window.__cap ? window.__cap.html : null; if (pgSteel()) generateNalog();
        } catch (e) { o.err = String(e && e.stack || e).slice(0, 200); }
        return o;
      }, [type, mount, st, count, vis]);
      n++; const id = `${type}/${mount}/${st}/${count}/${vis ? 'vis' : 'bez'}`;
      if (r.err || pg.gr.length || !r.html || lose(r.html)) lo.push(id + ' ' + (r.err || pg.gr.join(' ') || (r.html ? lose(r.html) : 'nema ponude')));
    }
    ok(!lo.length, `${n} kombinacija: crtež, ponuda, link, radni nalog`, lo.slice(0, 3).join(' ¦ '));
    await pg.context().close();
  }

  /* 3) BRZI UPIT — modeli × montaža × broj sistema × mere */
  {
    console.log('Brzi upit');
    const pg = await strana({ viewport: { width: 1400, height: 1000 } });
    let n = 0, lo = [];
    for (const tip of ['klasicna', 'bioklimatska', 'biofix']) for (const qm of ['zid', 'samostojeca']) for (const ns of [1, 2, 3]) for (const w of [2, 4, 6.5, 10, 16, 25]) for (const d of [1, 2, 3, 4, 7]) {
      pg.gr = [];
      await pg.evaluate(([tip, qm, w, d, ns]) => { pgQType(document.querySelector(`#pg_qType [data-qt="${tip}"]`)); pgQMountSet(document.querySelector(`#pg_qMount [data-qm="${qm}"]`)); pgQNSet(document.querySelector(`#pg_qN [data-n="${ns}"]`)); document.getElementById('pg_qW').value = w; document.getElementById('pg_qD').value = d; pgQCalc(); }, [tip, qm, w, d, ns]);
      const treba = w / ns >= 2 && d >= (tip === 'klasicna' ? 1 : 2);
      const r = await pg.evaluate(async () => { window.__cap = null; const o = {}; try { if (!pgQApply()) return { stop: 1 }; await generatePonuda(); await generateLink(); pgLinkClose(); o.html = window.__cap && window.__cap.html; o.tw = pgTW(); o.c = pgS.count; } catch (e) { o.err = String(e.stack || e).slice(0, 200); } return o; });
      n++; const id = `${tip}/${qm}/${ns}sis/${w}×${d}`;
      if (r.stop) { if (treba) lo.push(id + ' odbijeno a ne treba'); continue; }
      if (!treba) { lo.push(id + ' prošlo a treba da odbije'); continue; }
      if (r.err || pg.gr.length || !r.html || lose(r.html) || r.tw !== Math.round(w * 100) || r.c !== ns) lo.push(id + ' ' + (r.err || pg.gr.join(' ') || (r.html ? lose(r.html) : 'nema ponude') || `mera ${r.tw}/${r.c}`));
    }
    ok(!lo.length, `${n} kombinacija: ponuda i link, najmanje mere, broj sistema`, lo.slice(0, 3).join(' ¦ '));
    await pg.context().close();
  }

  /* 4) BRZI UPIT NA TELEFONU — kucanje u polja */
  {
    console.log('Telefon');
    const pg = await strana({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const cena = () => pg.inputValue('#pg_qPrice');
    ok(!(await pg.$('.start-overlay.visible')) && await pg.evaluate(() => document.body.classList.contains('qmode')), 'otvara se pravo na brzi upit, bez prozora');
    ok(await cena() === '4100', 'početna cena 6 × 4 klasična = 4100', await cena());
    await pg.tap('#pg_qM2'); await pg.keyboard.type('187');
    await pg.tap('#pg_qZk [data-k="1"]'); ok(await cena() === '4488', 'cena po m²: 187 × 24 = 4488', await cena());
    await pg.tap('#pg_qZk [data-k="50"]'); ok(await cena() === '4500', 'zaokruži 50 → 4500', await cena());
    await pg.tap('#pg_qZk [data-k="10"]'); ok(await cena() === '4490', 'zaokruži 10 → 4490', await cena());
    ok(await pg.evaluate(() => document.querySelector('#pg_qZk button.on').dataset.k) === '10', 'izabrano zaokruživanje je označeno');
    await pg.fill('#pg_qW', '5.5'); ok(await cena() === '4110', 'promena mere čuva cenu po m² (22 × 187 = 4110)', await cena());
    await pg.fill('#pg_qM2', ''); ok(await cena() === '3950', 'prazno polje po m² vraća cenovnik (3950)', await cena());
    await pg.fill('#pg_qPrice', '4137'); await pg.tap('#pg_qZk [data-k="50"]'); ok(await cena() === '4150', 'ručna cena 4137, zaokruži 50 → 4150', await cena());
    await pg.tap('#pg_qZk [data-k="10"]');
    await pg.tap('#pg_qMount [data-qm="samostojeca"]'); await pg.fill('#pg_qSd', '500'); ok(await cena() === '4450', 'samostojeća: 3950 + 500 doplata = 4450', await cena());
    await pg.fill('#pg_qW', '16'); await pg.tap('#pg_qN [data-n="2"]'); ok(await cena() === '9900', '16 × 4 u 2 sistema: 2 × 4700 + 500 = 9900', await cena());
    // slanje
    await pg.fill('#pg_qTel', '064 123 4567');
    ok(await pg.evaluate(() => pgTelIntl()) === '381641234567', 'broj 064… → +381…');
    const nav = await pg.evaluate(async () => { let u = ''; window.pgPorukaViber = () => { u = 'viber://chat?number=%2B' + pgTelIntl() + '&draft=' + encodeURIComponent(pgPorukaTekst()); }; pgQApply(); await generateLink('viber'); return decodeURIComponent(u); });
    ok(nav.startsWith('viber://chat?number=+381641234567&draft=Poštovani') && nav.includes('16 × 4 m (2 spojena sistema)') && nav.includes('https://primer.rs/ponude/proba.html'), '„Pošalji na Viber" pravi link sa brojem, porukom i brojem sistema', nav.slice(0, 120));
    const h = await pg.evaluate(() => window.__cap.html);
    const od = await pg.evaluate(() => { const h = window.__cap.html, pr = window.__cap.pr; return { iza: /class="price">[\s\S]*?<\/div><\/div>\s*<div class="odg" id="odg"><h4>Šta mislite o ponudi\? /.test(h), n: (h.match(/onclick="odg\(this\)"/g) || []).length, prvo: !/class="p"/.test(h) && /<h4>Šta mislite o ponudi\? <small>\(kliknite na ponuđeni odgovor\)<\/small><\/h4>/.test(h), bes: h.includes('Vaš odgovor odmah stiže našem prodajnom timu. Kad prihvatite ponudu, 3D prikaz je besplatan.') && !/Aleksand|merenje i 3D/.test(h.replace(/<script>[\s\S]*?<\/script>/g, '')) && !/Aleksand/.test(h), tel: pr.tel, cena: pr.cena, rok: /Ponuda važi do (\d\d)\.(\d\d)\.(\d{4})\./.exec(h) }; });
    const dan = od.rok ? Math.round((new Date(+od.rok[3], od.rok[2] - 1, +od.rok[1]) - new Date(new Date().toDateString())) / 864e5) : -1;
    ok(od.iza && od.n === 5 && od.prvo && od.bes, 'ponuda: „Šta mislite o ponudi? (kliknite…)" ispod cene, 5 jednakih belih odgovora, bez imena, „3D prikaz je besplatan"', JSON.stringify(od).slice(0, 200));
    ok(od.tel === '+381641234567' && /EUR$/.test(od.cena) && dan === 15, 'za Telegram broj +381…, cena; ponuda važi 15 dana', JSON.stringify({ tel: od.tel, cena: od.cena, dan }));
    ok(/Spojeni sistemi<\/span><b>2 × 800 × 400 cm/.test(h) && h.includes('2 spojena sistema') && h.includes('samostojeća'), 'ponuda: spojeni sistemi i samostojeća pišu u specifikaciji');
    // prozor „Link za kupca" staje na ekran
    const m = await pg.evaluate(() => { const r = document.querySelector('#pg_linkOverlay .start-modal').getBoundingClientRect(); const z = [...document.querySelectorAll('#pg_linkOverlay .l2 .sm-btn')].map(x => x.getBoundingClientRect().bottom); return { top: r.top, bottom: Math.max(...z), vh: innerHeight, sw: document.documentElement.scrollWidth, vw: innerWidth }; });
    ok(m.top >= 0 && m.bottom <= m.vh, 'prozor „Link za kupca" ceo staje na ekran (vidi se i „Zatvori")', JSON.stringify(m));
    ok(await pg.evaluate(() => getComputedStyle(document.getElementById('pg_viberIzbor')).display) !== 'none', 'sa brojem se vidi rezervni put „sami birate kome"');
    // Viber na računaru prima samo 100 znakova kroz link — poruka ide u klipbord, uz uputstvo za Ctrl+V
    const rc = await pg.evaluate(() => { const s = Object.getOwnPropertyDescriptor(Navigator.prototype, 'userAgent'); const u = ua => { Object.defineProperty(navigator, 'userAgent', { get: () => ua, configurable: true }); return pgRacunar(); };
      const r = { win: u('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126'), tel: u('Mozilla/5.0 (Linux; Android 14; SM-S918B) Mobile'), tab: u('Mozilla/5.0 (Linux; Android 15; SM-X930) Chrome/126 Safari') }; delete navigator.userAgent; return r; });
    ok(rc.win && !rc.tel && !rc.tab, 'računar prepoznat; telefon i Galaxy tablet nisu računar', JSON.stringify(rc));
    const kp = await pg.evaluate(() => { let t = ''; const k = window.pgKopiraj; window.pgKopiraj = x => { t = x; }; window.pgRacunar = () => true; const T = pgPorukaTekst(); pgViberRacunar(''); window.pgKopiraj = k; const n = document.getElementById('pg_viberNap'); return { ceo: t === T && t.length > 100, vidi: !n.hidden && /Ctrl\+V/.test(n.textContent) }; });
    ok(kp.ceo && kp.vidi, 'računar: cela poruka (preko 100 znakova) ide u klipbord, vidi se uputstvo „Ctrl+V"', JSON.stringify(kp));
    // Novo iz prozora
    await pg.tap('#pg_linkOverlay .l2 .sm-btn.prep'); await pg.waitForTimeout(300);
    const s = await pg.evaluate(() => ({ ov: !!document.querySelector('.start-overlay.visible'), tel: document.getElementById('pg_qTel').value + pgS.tel, tip: pgQTip(), samo: pgQSamo(), n: pgQN(), w: document.getElementById('pg_qW').value, d: document.getElementById('pg_qD').value, cena: document.getElementById('pg_qPrice').value, dop: document.getElementById('pg_qSd').value, m2: document.getElementById('pg_qM2').value, dod: pgS.dodaci.length, v2: !!pgS.var2, cv: document.getElementById('canvasPonuda').style.display }));
    ok(!s.ov && s.tel === '' && s.tip === 'klasicna' && !s.samo && s.n === 1 && s.w === '6' && s.d === '4' && s.cena === '4100' && s.dop === '' && s.m2 === '' && !s.dod && !s.v2 && s.cv === 'none', '„Novo" u prozoru zatvara ga i vraća sve na početak', JSON.stringify(s));
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'nema pomeranja ekrana u stranu');
    ok(!pg.gr.length, 'bez grešaka i iskačućih prozora', pg.gr.join(' ¦ '));
    await pg.context().close();
  }

  /* 5) DVE VARIJANTE */
  {
    console.log('Dve varijante');
    const pg = await strana({ viewport: { width: 1400, height: 1000 } });
    await pg.evaluate(() => { document.getElementById('pg_qW').value = 4; document.getElementById('pg_qD').value = 3; pgQCalc(); });
    await pg.click('#pg_qVar [data-vadd]');
    const r = await pg.evaluate(async () => { pgQApply(); await generateLink(); const p = pgPorukaTekst(); pgLinkClose(); const h = window.__cap.html; return { v: pgLinkVar, cene: [...h.matchAll(/class="c">([^<]*)/g)].map(x => x[1]), red: (h.match(/<table class="raz">[\s\S]*?<\/table>/) || [''])[0].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), p, tip: pgS.type, og: (h.match(/og:title" content="([^"]*)/) || [])[1] }; });
    ok(r.v && r.v.join() === 'biofix,klasicna' && r.cene.join('|') === '2.450 EUR|3.200 EUR', 'jeftinija levo: BIOFIX 2.450, Klasična 3.200', JSON.stringify(r.cene));
    ok(r.red.includes('Za sva godišnja doba') && r.red.includes('✓ sa dimerom') && r.red.includes('3D Blockout cerada') && !/pokvari/.test(r.red), 'tabela razlika ima dogovorene tekstove');
    ok(r.p.includes('dve varijante — BIOFIX i Klasičnu pergolu') && r.og === 'Ponuda 4 × 3 m — BIOFIX ili Klasična' && r.tip === 'klasicna', 'poruka, naslov za Viber i vraćanje stanja', r.p.slice(0, 90));
    const ov = await pg.evaluate(() => { const h = window.__cap.html, pr = window.__cap.pr; return { blok: /<div class="vv">[\s\S]*?<\/div>\s*<div class="sec">\s*<div class="odg" id="odg">/.test(h), cta: h.includes('class="cta odgc"'), pon: (h.match(/var ODG_PON=("[^"]*")/) || [])[1], sis: pr.sistem, cena: pr.cena, dim: pr.dim }; });
    ok(ov.blok && ov.cta && ov.pon === '"BIOFIX ili Klasična, 4 × 3 m"' && ov.sis === 'BIOFIX ili Klasična' && ov.cena === 'BIOFIX 2.450 EUR, Klasična 3.200 EUR' && ov.dim === '4 × 3 m', 'dve varijante: „Šta mislite o ponudi?" ispod kartica; za Telegram obe cene', JSON.stringify(ov));
    ok(!pg.gr.length, 'bez grešaka', pg.gr.join(' ¦ '));
    // naši brendovi u ponudi
    const br = await pg.evaluate(async () => {
      pgDodAdd('zip'); pgQApply(); await generateLink(); pgLinkClose(); const h = window.__cap.html;
      pgS.lang = 'bg'; await generateLink(); pgLinkClose(); const hb = window.__cap.html; pgS.lang = 'sr';
      return { sr: [...h.matchAll(/<a class="br" href="([^"]*)"[\s\S]*?<b>([^<]*)<\/b>/g)].map(x => x[2] + ' ' + x[1]), zip: /ZIPZAVESE\.RS<\/b>[\s\S]{0,400}Deo toga je već u ovoj ponudi/.test(h), staklo: /STAKLENISISTEMI\.RS<\/b>[\s\S]{0,300}Deo toga/.test(h), foot: /<footer>[\s\S]*zipzavese\.rs[\s\S]*staklenisistemi\.rs/.test(h), bg: /class="br"/.test(hb) };
    });
    ok(br.sr.length === 2 && br.sr[0].startsWith('ZIPZAVESE.RS https://zipzavese.rs/?utm_source=ponuda') && br.sr[1].startsWith('STAKLENISISTEMI.RS https://staklenisistemi.rs/'), 'ponuda predlaže zipzavese.rs i staklenisistemi.rs (bez pergola.rs)', JSON.stringify(br.sr));
    ok(br.zip && !br.staklo, 'kad je ZIP u ponudi, na kartici ZIP piše „već u ovoj ponudi"');
    ok(br.foot && !br.bg, 'sva tri sajta u podnožju; bugarska ponuda bez srpskih brendova');
    await pg.context().close();
  }

  /* 6) TROŠAK I ZARADA — izmišljeni troškovi (pravi su samo na serveru, u cene-podaci.php); sve bez PDV */
  {
    console.log('Trošak i zarada');
    const pg = await strana({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    await pg.evaluate(() => {
      pgPrep = { mat: { pro: [3.5, 4], sir: [3.5, 4], t: [[1000, 1100], [1050, 1150]] },
        p: { motor: 100, ekipa: 200, montera: 3, nocenje: 25, km: 0.5, granica: 100, putDan: 1, d1: 30, d2: 50, radionica: 0, prag: 0.3, pdv: 0.2 } };
    });
    const tr = () => pg.evaluate(() => { const me = pgMesto(document.getElementById('pg_qMesto').value); const t = pgTrosak(pgQTip(), +document.getElementById('pg_qW').value, +document.getElementById('pg_qD').value, pgQN(), me && !me.nepoznato ? me : null); return t && Math.round(t.uk); });
    const set = async (w, d, m) => { await pg.fill('#pg_qW', String(w)); await pg.fill('#pg_qD', String(d)); await pg.fill('#pg_qMesto', m); };
    await set(4, 4, 'Pirot'); ok(await tr() === 1450, 'Pirot: materijal 1150 + motor 100 + ekipa 1 dan 200 = 1450', await tr());
    await set(4, 4, 'Niš'); ok(await tr() === 1522, 'Niš 72 km: + vozilo 144 × 0,5 = 1522 (ekipa i dalje 1 dan, bez noćenja)', await tr());
    await set(4, 4, 'beog'); ok(await tr() === 2035, 'Beograd 310 km: 1150 + 100 + ekipa 2 dana 400 + vozilo 310 + noćenje 75 = 2035', await tr());
    await set(4, 3, '0'); ok(await tr() === 1350, 'projekcija ispod tabele (3 m) — procena materijala 1050', await tr());
    await set(4, 4, 'Beograd');
    ok(await pg.$eval('#pg_qPrep', e => !e.querySelector('table') && /Trošak i zarada/.test(e.textContent) && !/\d/.test(e.textContent)), 'pregled je skupljen i bez brojeva dok se ne otvori');
    await pg.tap('#pg_qPrep .pr-t');
    const txt = await pg.$eval('#pg_qPrep', e => e.innerText.replace(/\s+/g, ' '));
    ok(txt.includes('Vaša cena (bez PDV) 3.450 EUR') && txt.includes('Trošak 2.035 EUR') && txt.includes('OSTAJE VAM (70 % na trošak) 1.415 EUR') && txt.includes('Preko firme, sa PDV 20 % 4.140 EUR'), 'otvoren: cena 3450 − trošak 2035 = ostaje 1415 (70 %), preko firme 4140', txt.slice(0, 200));
    await pg.fill('#pg_qPrice', '2300');
    ok(await pg.$eval('#pg_qPrep', e => !!e.querySelector('tr.lo') && !!e.querySelector('.dot.lo')), 'ispod 30 % zarade (2300 − 2035 = 13 %) pregled pocrveni');
    await pg.tap('#pg_qType [data-qt="bioklimatska"]');
    ok(await pg.$eval('#pg_qPrep', e => /nema podataka/.test(e.textContent) && !/OSTAJE VAM/.test(e.textContent)), 'bioklimatska bez troška materijala: ne prikazuje lažnu zaradu');
    await pg.tap('.qmode-btn.novo');
    ok(await pg.$eval('#pg_qPrep', e => !e.querySelector('table')), '„Novo" ponovo skuplja pregled');
    ok(await pg.evaluate(() => !document.querySelector('#pg_qPrep button')) && await pg.inputValue('#pg_qPrice') === '4100', 'nema više „preporučene cene" — cena ostaje vaša (cenovnik 4100)');
    ok(!pg.gr.length, 'bez grešaka', pg.gr.join(' ¦ '));
    await pg.context().close();
  }

  /* 6b) PONUDE DRUGIH BRENDOVA — ZIP zavese i stakleni sistemi bez pergole */
  {
    console.log('ZIP zavese i stakleni sistemi');
    const pg = await strana({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    await pg.tap('#pg_qProd [data-pr="zip"]');
    ok(await pg.evaluate(() => document.body.classList.contains('prod') && getComputedStyle(document.getElementById('pg_qW').closest('.form-row')).display === 'none' && getComputedStyle(document.getElementById('pg_qProdTot')).display !== 'none'), 'ZIP: polja pergole sakrivena, vidi se zbir');
    ok(await pg.evaluate(() => [...document.querySelectorAll('#pg_qDod [data-add]')].map(x => x.dataset.add).join()) === 'zip', 'ZIP: nudi se samo ZIP zavesa');
    const fill = async (i, f, v) => { await pg.fill(`#pg_qDod .dodr[data-i="${i}"] input[data-f="${f}"]`, String(v)); };
    await pg.tap('#pg_qDod [data-add="zip"]'); await pg.tap('#pg_qDod [data-add="zip"]');
    await fill(0, 'w', 550); await fill(0, 'h', 250); await fill(0, 'cm', 100);
    await fill(1, 'w', 700); await fill(1, 'h', 250);
    await pg.selectOption('#pg_qDod .dodr[data-i="1"] select', 'levo');
    ok(await pg.evaluate(() => pgDodaci()[1].w) === 700, 'promena strane ne prepisuje upisanu meru (700 ostaje)', await pg.evaluate(() => pgDodaci()[1].w));
    ok(/2 komada/.test(await pg.textContent('#pg_qDod .dodr[data-i="1"] .dt')), 'ZIP do 6 m: 700 cm = 2 komada');
    ok((await pg.textContent('#pg_qProdSum')) === '1.380' && /1 bez cene/.test(await pg.textContent('#pg_qProdNote')), 'zbir 13,75 m² × 100 = 1380, druga stavka bez cene', await pg.textContent('#pg_qProdSum'));
    await pg.fill('#pg_qTel', '064 123 4567');
    const r = await pg.evaluate(async () => { let u = ''; window.pgPorukaViber = () => { u = pgPorukaTekst(); }; await generateLinkProd('viber'); pgLinkClose(); const h = window.__cap.html; return { u, dom: (h.match(/class="dom">([^<]*)/) || [])[1], h2: (h.match(/<h2>([^<]*)/) || [])[1], cena: (h.match(/class="val">([^<]*)/) || [])[1], na: (h.match(/class="dp">na upit/g) || []).length, br: [...h.matchAll(/<a class="br" href="([^"?]*)/g)].map(x => x[1]).join(), og: (h.match(/og:image" content="([^"]*)/) || [])[1], gal: /galerija/.test(h.replace(/<script>[\s\S]*?<\/script>/g, '')) }; });
    ok(r.dom === 'ZIPZAVESE.RS' && r.h2 === 'ZIP zavese' && r.cena === '1.380 EUR' && r.na === 1, 'ponuda: ZIPZAVESE.RS, „ZIP zavese", 1.380 EUR, jedna stavka na upit', JSON.stringify(r).slice(0, 160));
    ok(r.br === 'https://pergola.rs/,https://staklenisistemi.rs/' && /img\/brend\/zipzavese\.jpg$/.test(r.og), 'predlaže pergola.rs i staklenisistemi.rs; slika za Viber je slika brenda');
    ok(r.u.includes('ZIP zavese, 550 × 250 cm + 700 × 250 cm') && r.u.includes('ZIPZAVESE.RS') && r.u.includes('https://primer.rs/ponude/proba.html'), 'poruka za Viber: model, mere, sajt i link', r.u.slice(0, 120));
    await pg.tap('#pg_qProd [data-pr="staklo"]');
    ok(await pg.evaluate(() => [...document.querySelectorAll('#pg_qDod [data-add]')].map(x => x.dataset.add).join()) === 'klizno,giljotina,fiksno,vrata' && await pg.evaluate(() => pgDodaci().length) === 0, 'staklo: klizno, giljotina, fiksno, vrata — posebna lista');
    await pg.tap('#pg_qDod [data-add="klizno"]'); await pg.tap('#pg_qDod [data-add="vrata"]');
    await fill(0, 'w', 400); await fill(0, 'h', 250); await fill(0, 'cm', 120);
    await fill(1, 'w', 100); await fill(1, 'h', 220);
    ok(await pg.evaluate(() => !document.querySelector('#pg_qDod .dodr[data-i="1"] input[data-f="cm"]')) && /rukohvat sa obe strane/.test(await pg.textContent('#pg_qDod .dodr[data-i="1"] .dt')), 'vrata: bez cene po m², rukohvat sa obe strane · brava');
    await fill(1, 'iznos', 650);
    ok((await pg.textContent('#pg_qProdSum')) === '1.850', 'zbir: klizno 10 m² × 120 + vrata 650 = 1850', await pg.textContent('#pg_qProdSum'));
    const s = await pg.evaluate(async () => { await generateLinkProd('kopiraj'); pgLinkClose(); const h = window.__cap.html; return { h2: (h.match(/<h2>([^<]*)/) || [])[1], gal: /\.\.\/galerija\/staklo\//.test(h), vr: /Vrata sa rukohvatom/.test(h) }; });
    ok(s.h2 === 'Klizno staklo i vrata' && s.gal && s.vr, 'ponuda stakla: „Klizno staklo i vrata", vrata u stavkama, galerija/staklo', JSON.stringify(s));
    const tx = await pg.evaluate(() => { const h = window.__cap.html, v = h.replace(/<script>[\s\S]*?<\/script>/g, '').replace(/<style>[\s\S]*?<\/style>/, ''); return { gilj: /giljotin/i.test(v), el: /Elektro/.test(v), rok: /Ponuda važi do \d\d\.\d\d\.\d{4}\. zbog rasporeda montaža\./.test(v), s200: v.includes('PREKO 200 MONTAŽA GODIŠNJE'), serv: v.includes('<div class="w"><b>SERVIS I REZERVNI DELOVI 5 GODINA, BILO GDE U SRBIJI</b><span>Garancija 2 godine na sve elemente. Posle garancije dolazimo na Vašu adresu sa delovima iz naše fabrike.</span>'), g2: /GARANCIJA 2 GODINE|PREKO 10 GODINA/.test(v), vid: v.includes('Proizvodimo u Pirotu, montiramo i servisiramo u celoj Srbiji.'), kup: v.includes('id="kupw"') && h.indexOf('id="kupw"') < h.indexOf('id="galwrap"'), pr: h.includes("var api='__PRACENJE__'"), tel: window.__cap.pr && window.__cap.pr.tel }; });
    ok(!tx.gilj && !tx.el, 'samo klizno i vrata: tekst ne pominje giljotinu ni elektro priključak', JSON.stringify(tx));
    ok(tx.rok && tx.s200 && tx.serv && !tx.g2 && tx.vid && tx.kup, 'rok sa razlogom, 200 montaža, široka kartica servisa, rečenica ispod videa, „Kažu naši kupci" iznad radova', JSON.stringify(tx));
    ok(tx.pr && tx.tel === '+381641234567', 'praćenje: mesto za adresu u ponudi, broj kupca ide serveru', JSON.stringify(tx));
    await pg.tap('#pg_qDod [data-add="giljotina"]'); await fill(2, 'w', 300); await fill(2, 'h', 200);
    const tg = await pg.evaluate(async () => { await generateLinkProd('kopiraj'); pgLinkClose(); const v = window.__cap.html.replace(/<script>[\s\S]*?<\/script>/g, ''); return /Elektro priključak do mesta montaže \(za motor giljotine\)/.test(v) && /Motor i daljinski upravljač za giljotinu/.test(v); });
    ok(tg, 'sa giljotinom: motor u „uključeno", elektro priključak u „nije uključeno"');
    await pg.evaluate(() => { pgDodaci().length = 0; pgDodRender(); });
    const pv = await pg.evaluate(() => { const o = pgProd, r = {}; for (const k of ['zip', 'staklo', null]) { pgProd = k; r[k || 'perg'] = pgPrviTekst(); } pgProd = o;
      let a = ''; const al = window.alert, t = pgS.tel; window.alert = x => { a = x; }; pgTelSet(''); pgPrviOdgovor(); window.alert = al; pgTelSet(t); return { r, a, vidi: getComputedStyle(document.getElementById('pg_qPrviBtn')).display !== 'none' }; });
    ok(pv.r.staklo.includes('za stakleni sistem') && pv.r.staklo.includes('koliko otvora želite da zastaklite') && pv.r.staklo.includes('fotografije terase') && pv.r.staklo.endsWith('STAKLENISISTEMI.RS')
      && pv.r.zip.includes('za ZIP zavese') && pv.r.zip.includes('da zatvorite') && pv.r.zip.endsWith('ZIPZAVESE.RS')
      && pv.r.perg.includes('za pergolu') && pv.r.perg.includes('mere terase') && pv.r.perg.endsWith('PERGOLA.RS') && !/undefined/.test(JSON.stringify(pv.r)), '„Prvi odgovor na upit": tekst za staklo, ZIP i pergolu sa sajtom brenda', JSON.stringify(pv.r).slice(0, 200));
    ok(pv.a.includes('broj kupca') && pv.vidi, 'bez broja traži broj; dugme se vidi', JSON.stringify(pv));
    await pg.tap('#pg_qProd [data-pr="perg"]');
    ok(await pg.inputValue('#pg_qPrice') === '4100' && await pg.evaluate(() => pgDodaci().length) === 0 && !(await pg.evaluate(() => document.body.classList.contains('prod'))), 'nazad na pergolu: sve kao pre, dodaci pergole netaknuti');
    ok(!pg.gr.length, 'bez grešaka', pg.gr.join(' ¦ '));
    await pg.context().close();
  }

  /* 6c) ODGOVORI KUPACA — spisak u programu (podaci sa servera su izmišljeni) */
  {
    console.log('Odgovori kupaca');
    const pg = await strana({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    const r = await pg.evaluate(async () => {
      const t = Math.floor(Date.now() / 1000); let ri = 0; const red = (k, n, ime, tel) => ({ id: 'id' + (ri++), otv: n ? t - 7200 : 0, url: 'https://primer.rs/ponude/aaaaaaaaaaaa.html', ime, tel, sistem: 'Klasična pergola sa padom', dim: '5 × 6 m', cena: '4.800 EUR', opis: '', n, odg: k ? [k, t - n] : null, napravljena: t - 99, istekla: false, poslednje: t - n });
      pgProdavac = 'Marko'; pgGalFoto = { klas: ['https://primer.rs/galerija/klas/2.jpg'] };
      window.pgApi = async a => a === 'odgovori' ? [red('budzet', 2, '', '+38163457518'), red('prihvatljivo', 4, 'Dejan', '+381641234567'), red(null, 0, '', ''), red(null, 5, '', '+381601112233')] : { url: 'x' };
      pgOdgVid = 0; await pgOdgUcitaj(false); const n = document.getElementById('pg_odgN').textContent;
      pgOdgOtvori(); await new Promise(z => setTimeout(z, 50));
      const L = [...document.querySelectorAll('#pg_odgL .odg-r')].map(x => x.innerText.replace(/\s+/g, ' '));
      const F = [...document.querySelectorAll('#pg_odgF button')].map(x => x.textContent).join('|');
      pgOdgFilter('prihvatljivo'); const f1 = document.querySelectorAll('#pg_odgL .odg-r').length; pgOdgFilter('sve');
      pgOdgFilter('gledali'); const fg = [...document.querySelectorAll('#pg_odgL .odg-r')].map(x => x.innerText.replace(/\s+/g, ' ')); pgOdgFilter('sve');
      // meni „Viber ▾": predlog prema odgovoru, popunjen tekst, slanje (Viber je presretnut)
      pgOdgMeniTgl(0); const m0 = [...document.querySelectorAll('#pg_odgL .odg-m button')].map(b => b.textContent);
      pgOdgMeniTgl(0); pgOdgMeniTgl(3); const m3 = document.querySelector('#pg_odgL .odg-m button').textContent; pgOdgMeniTgl(3);
      const sb = pgScenPopuni('budzet', pgOdgPod[0]), sn = pgScenPopuni('neotvorena', pgOdgPod[2]);
      let kop = ''; const k0 = window.pgKopiraj; window.pgKopiraj = x => { kop = x; }; window.pgRacunar = () => true;
      pgOdgPosalji(0, 'budzet'); window.pgKopiraj = k0;
      const pis = document.querySelector('#pg_odgL .odg-r .ps') ? document.querySelector('#pg_odgL .odg-r .ps').textContent : '', vn = document.getElementById('pg_odgNap').textContent;
      const tx = pgOdgTekst(pgOdgPod[1]);
      // scenario za kupca koji je otvorio 2+ puta i ćuti (red 3): korak 1 → 3 dana → 2 → (ponovo otvorio → zovi) → 5 dana → 3 → proleće
      const x = pgOdgPod[3], sc = () => (document.querySelectorAll('#pg_odgL .odg-r')[3].querySelector('.sc') || {}).textContent || '', dan = 86400, poruke = [];
      window.pgKopiraj = m => { poruke.push(m); };
      const s0 = sc(); pgScKorak(3); const s1 = sc();
      x.pis.forEach(p => p[1] -= 4 * dan); x.otv -= 5 * dan; pgOdgRender(); const s2 = sc(); pgScKorak(3);
      x.otv = Math.floor(Date.now() / 1000) + 5; pgOdgRender(); const s3 = sc();
      pgScOznaci(3, 'poziv'); x.pis.forEach(p => p[1] -= 6 * dan); x.otv -= 7 * dan; pgOdgRender(); const s4 = sc(); pgScKorak(3); const s5 = sc();
      x.napravljena -= 9 * dan; x.pis = []; const k1b = pgScenPopuni(pgScKorakPoruka(x, pgScStanje(x)), x); pgScOznaci(3, 'stop'); const s6 = sc();
      window.pgKopiraj = k0; pgOdgZatvori();
      const vok = ['Dejan Aćimović', 'Petar', 'Aleksandar', 'Ivana', 'Marko', ''].map(pgVokativ).join('|');
      return { n, L, F, f1, tx, fg, m0, m3, sb, sn, kop, pis, vn, s0, s1, s2, s3, s4, s5, s6, poruke, k1b, vok, pd: pgScenPopuni('gledali', pgOdgPod[1]), pb: pgScenPopuni('gledali', pgOdgPod[3]), pos: document.getElementById('pg_odgN').hidden, rok: document.getElementById('pg_rokDana').max, rd: (pgS.rokDana = 60, pgRokDana()) };
    });
    ok(r.n === '2 novih' && r.pos, 'dugme pokazuje 2 nova odgovora; posle pregleda nestaje', r.n);
    ok(r.L.length === 4 && /otvorena pre 2 h/.test(r.L[0]) && /Iznad budžeta/.test(r.L[0]) && /Prihvatljivo/.test(r.L[1]) && /Dejan · \+381641234567/.test(r.L[1]) && /otvorena 4 puta/.test(r.L[1]) && /Bez odgovora/.test(r.L[2]) && /još nije otvorena/.test(r.L[2]) && !/Pozovi/.test(r.L[2]), 'spisak: odgovor, ime i broj, sistem, otvaranja; bez broja nema Pozovi', JSON.stringify(r.L).slice(0, 250));
    ok(r.F === 'Svi 4|🔥 Otvorio 2+, ćuti 1|✅ Prihvatljivo 1|💰 Iznad budžeta 1|⏳ Bez odgovora 2' && r.f1 === 1, 'filteri po odgovoru i „Otvorio 2+, ćuti"', r.F);
    ok(r.fg.length === 1 && /otvorena 5 puta/.test(r.fg[0]), '„Otvorio 2+, ćuti": ponuda otvorena 5 puta bez odgovora', JSON.stringify(r.fg));
    ok(r.m0.length === 9 && r.m0[0] === '💰 Iznad budžeta — pitamo za iznos★ predlog' && r.m0[8].startsWith('Samo otvori') && r.m3.startsWith('🔥 Gledao, ćuti'), 'meni „Viber ▾": 8 poruka, predlog prema odgovoru na vrhu', JSON.stringify(r.m0).slice(0, 160) + ' / ' + r.m3);
    ok(r.sb.startsWith('Dobar dan, ovde Marko iz AG GROUP-a. Hvala na iskrenosti. Koji iznos') && !/[{}]/.test(r.sb) && r.sn.includes('https://primer.rs/ponude/') && r.sn.includes('pergolu 5×6 m') && !/otvorili|puta|pratimo/.test(r.sb + r.sn), 'tekst popunjen (pozdrav sa prodavcem, proizvod, mera, link); ne pominje praćenje', r.sb.slice(0, 120));
    ok(r.vok === 'Dejane|Petre|Aleksandre|Ivana|Marko|' && r.pd.startsWith('Dobar dan, Dejane, Marko iz AG GROUP-a. Da li Vam je ponuda za pergolu 5×6 m jasna') && r.pb.startsWith('Dobar dan, ovde Marko iz AG GROUP-a.'), 'obraćanje imenom (Dejane, Petre…); bez imena „Dobar dan, ovde Marko…"', r.vok + ' / ' + r.pd.slice(0, 70));
    ok(/Sledeći korak → 1\/3/.test(r.s0) && /Korak 2\/3 čeka do/.test(r.s1) && /Sledeći korak → 2\/3/.test(r.s2) && /Ponovo otvorio.*pozovite/.test(r.s3) && /Sledeći korak → 3\/3/.test(r.s4) && /Proleće/.test(r.s5) && /odgovorio/i.test(r.s6), 'scenario: korak 1 → čeka 3 dana → korak 2 → ponovo otvorio = zovi → korak 3 → proleće; „Odgovorio" zaustavlja', JSON.stringify([r.s0, r.s1, r.s2, r.s3, r.s4, r.s5, r.s6]).slice(0, 400));
    ok(r.poruke.length === 3 && r.poruke[0].includes('Da li Vam je ponuda za pergolu 5×6 m jasna') && r.poruke[1].includes('https://primer.rs/galerija/klas/2.jpg') && r.poruke[2].includes('da li da zatvorim ponudu ili da Vam se javim pred proleće') && r.k1b.includes('Rok iz ponude je prošao, ali mogu da Vam zadržim istu cenu do'), 'poruke koraka: pitanje → fotografija montaže → poslednja; ponuda starija od 7 dana → „rok prošao"', JSON.stringify(r.poruke).slice(0, 300));
    ok(r.kop === r.sb && /Ctrl\+V/.test(r.vn) && /pisali ste/.test(r.pis), 'slanje: poruka kopirana, uputstvo za računar, kartica pamti „pisali ste"', JSON.stringify({ vn: r.vn.slice(0, 40), pis: r.pis }));
    ok(r.tx.startsWith('✅ U NAČELU PRIHVATA PONUDU\nIme: Dejan\nTelefon: +381641234567\nOdgovor: U načelu mi je prihvatljivo') && r.tx.includes('Cena: 4.800 EUR') && r.tx.includes('Otvorena: 4 puta'), '„Prosledi": tekst za zaposlenog', r.tx);
    ok(r.rok === '20' && r.rd === 20, 'rok važenja najviše 20 dana');
    ok(!pg.gr.length, 'bez grešaka', pg.gr.join(' ¦ '));
    await pg.context().close();
  }

  /* 7) OSTALE STRANICE se učitavaju bez greške */
  {
    console.log('Ostale stranice');
    const lo = [];
    for (const u of ['index.html', 'alat.html', 'uputstvo-mere.html', 'dizajn-pergola.html', 'arhitekta.html', 'arhitekta.html?pro=1', 'arhitekta.html?kupac', '3d.html', 'projektant.html', 'demo/animacija.html', 'demo/animacija-bio.html', 'demo/mapa.html']) {
      const pg = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage(); const e = [];
      pg.on('pageerror', x => e.push(String(x).slice(0, 120)));
      await pg.addInitScript(() => { try { localStorage.setItem('ag_pin_do', String(Date.now() + 864e5)); } catch (e) { } });
      await pg.goto(`http://127.0.0.1:${PORT}/${u}`, { waitUntil: 'load' }).catch(x => e.push(String(x)));
      await pg.waitForTimeout(1500); if (e.length) lo.push(u + ': ' + e[0]); await pg.context().close();
    }
    ok(!lo.length, '12 stranica', lo.join(' ¦ '));
  }
} finally {
  await b.close(); php.kill();
}
console.log(greske ? `\n✗ GREŠAKA: ${greske}` : '\n✓ SVE U REDU');
process.exit(greske ? 1 : 0);

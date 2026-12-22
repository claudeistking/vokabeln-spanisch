// Baut docs/woerter.js (verschlüsselt) aus quelle/*.txt und stempelt den Service Worker.
// Aufruf:              VOKABEL_PASSWORT=... node werkzeug/build.mjs
// Quelle auspacken:    VOKABEL_PASSWORT=... node werkzeug/build.mjs auspacken
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const p = (...x) => path.join(root, ...x);

const passwort = process.env.VOKABEL_PASSWORT?.normalize('NFC').trim().toLowerCase();
if (!passwort) { console.error('VOKABEL_PASSWORT fehlt.'); process.exit(1); }
const RUNDEN = 1_000_000;
const oeffne = (t, key) => {
  const d = Buffer.from(t.daten, 'base64'), c = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(t.iv, 'base64'));
  c.setAuthTag(d.subarray(-16));
  return Buffer.concat([c.update(d.subarray(0, -16)), c.final()]).toString('utf8');
};
// Das Salz bleibt gleich, solange das Passwort gleich bleibt. Sonst müssten alle das Passwort neu eingeben.
function verschluessle(klar, alt) {
  if (alt) try {
    const key = crypto.pbkdf2Sync(passwort, Buffer.from(alt.salz, 'base64'), alt.runden, 32, 'sha256');
    if (oeffne(alt, key) === klar) return alt;
    return packe(klar, key, alt.salz, alt.runden);
  } catch {}
  const salz = crypto.randomBytes(16);
  return packe(klar, crypto.pbkdf2Sync(passwort, salz, RUNDEN, 32, 'sha256'), salz.toString('base64'), RUNDEN);
}
function packe(klar, key, salz, runden) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const daten = Buffer.concat([c.update(klar, 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
  return { salz, runden, iv: iv.toString('base64'), daten };
}
const liesJson = (f, vorn = '') => fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8').split('\n').filter(l => !l.startsWith('//')).join('').slice(vorn.length).replace(/;$/, '')) : null;

const paket = p('werkzeug', 'quelle.enc.json');
if (process.argv[2] === 'auspacken') {
  const t = liesJson(paket), inhalt = JSON.parse(oeffne(t, crypto.pbkdf2Sync(passwort, Buffer.from(t.salz, 'base64'), t.runden, 32, 'sha256')));
  fs.mkdirSync(p('quelle'), { recursive: true });
  for (const [f, x] of Object.entries(inhalt)) {
    if (fs.existsSync(p('quelle', f)) && fs.readFileSync(p('quelle', f), 'utf8') !== x) throw new Error(`quelle/${f} ist schon da und anders. Nichts überschrieben.`);
    fs.writeFileSync(p('quelle', path.basename(f)), x);
  }
  console.log('Ausgepackt:', Object.keys(inhalt).join(', '));
  process.exit();
}

// Jede Karte behält ihre Nummer für immer, denn Fortschritt und Backup-Codes hängen daran.
const idFile = p('quelle', 'ids.json');
const ids = fs.existsSync(idFile) ? JSON.parse(fs.readFileSync(idFile, 'utf8')) : {};
let next = Math.max(-1, ...Object.values(ids)) + 1;

const kapitel = [], karten = new Map();
let k, abschnitt, zeilen = 0;
for (const f of fs.readdirSync(p('quelle')).filter(f => f.endsWith('.txt')).sort()) {
  for (const [i, roh] of fs.readFileSync(p('quelle', f), 'utf8').split('\n').entries()) {
    const l = roh.trim();
    if (!l) continue;
    if (l.startsWith('## ')) { abschnitt = l.slice(3); continue; }
    if (l.startsWith('# ')) {
      const [n, es, de] = l.slice(2).split(' | ');
      kapitel.push({ n: k = +n, es, de });
      continue;
    }
    const t = l.split(' | ');
    if (t.length !== 2 || !t[0] || !t[1]) throw new Error(`${f}:${i + 1} ist keine "spanisch | deutsch"-Zeile: ${l}`);
    zeilen++;
    const key = t.join(' | ');
    if (!karten.has(key)) karten.set(key, { id: ids[key] ??= next++, es: t[0], de: t[1], k: [], a: abschnitt });
    const c = karten.get(key);
    if (!c.k.includes(k)) c.k.push(k);
  }
}
const liste = [...karten.values()].sort((a, b) => a.id - b.id);
fs.writeFileSync(idFile, JSON.stringify(ids, null, 0).replaceAll('","', '",\n"').replace(/(\d),"/g, '$1,\n"') + '\n');
const wf = p('docs', 'woerter.js');
const klar = JSON.stringify({ KAPITEL: kapitel, KARTEN: liste.map(c => [c.id, c.es, c.de, c.k, c.a]) });
fs.writeFileSync(wf, '// Verschlüsselt, erzeugt von werkzeug/build.mjs\nconst TRESOR = ' + JSON.stringify(verschluessle(klar, liesJson(wf, 'const TRESOR = '))) + ';\n');
const quelle = JSON.stringify(Object.fromEntries(fs.readdirSync(p('quelle')).sort().map(f => [f, fs.readFileSync(p('quelle', f), 'utf8')])));
fs.writeFileSync(paket, JSON.stringify(verschluessle(quelle, liesJson(paket))) + '\n');

// Service Worker: neue Version, sobald sich eine Datei ändert
const swf = p('docs', 'sw.js');
const dateien = fs.readdirSync(p('docs'), { recursive: true }).map(f => f.replaceAll('\\', '/'))
  .filter(f => f !== 'sw.js' && !f.startsWith('.') && fs.statSync(p('docs', f)).isFile()).sort();
const h = crypto.createHash('sha256');
for (const f of dateien) h.update(f).update(fs.readFileSync(p('docs', f)));
const sw = fs.readFileSync(swf, 'utf8')
  .replace(/const VERSION = .*/, `const VERSION = '${h.digest('hex').slice(0, 10)}';`)
  .replace(/const DATEIEN = .*/, `const DATEIEN = ${JSON.stringify(['./', ...dateien.filter(f => f !== 'index.html')])};`);
fs.writeFileSync(swf, sw);

console.log(`${zeilen} Zeilen, ${liste.length} Karten, höchste Nummer ${next - 1}`);
for (const x of kapitel) console.log(`  Unidad ${x.n}: ${liste.filter(c => c.k.includes(x.n)).length}`);

'use strict';
const $ = id => document.getElementById(id);

/* ---------- Passwort ---------- */
// Die Vokabeln liegen verschlüsselt in woerter.js (AES-GCM, Schlüssel per PBKDF2 aus dem Passwort).
// Gemerkt wird auf dem Gerät nur der abgeleitete Schlüssel, nicht das Passwort.
{
const MERK = 'vokabeln.schluessel';
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const text = b => btoa(String.fromCharCode(...new Uint8Array(b)));
async function oeffne(roh) {
  const key = await crypto.subtle.importKey('raw', roh, 'AES-GCM', false, ['decrypt']);
  const klar = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(TRESOR.iv) }, key, bytes(TRESOR.daten));
  return JSON.parse(new TextDecoder().decode(klar));
}
async function ausPasswort(pw) {
  const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFC').trim().toLowerCase()), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(TRESOR.salz), iterations: TRESOR.runden }, basis, 256);
}
async function sperre() {
  let gemerkt = null;
  try { gemerkt = localStorage.getItem(MERK); } catch {}
  if (gemerkt) { try { return starteApp(await oeffne(bytes(gemerkt))); } catch {} }
  $('sperre').hidden = false;
  if (!globalThis.crypto?.subtle) { $('sMeldung').textContent = 'Dieser Browser kann die Vokabeln nicht entschlüsseln. Öffne den Link mit https:// in einem aktuellen Browser.'; return; }
  $('sForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (!$('sPw').value.trim() || $('sAuf').disabled) return;
    $('sAuf').disabled = true; $('sAuf').textContent = 'Wird geöffnet …'; $('sMeldung').textContent = '';
    let daten = null;
    try {
      const roh = await ausPasswort($('sPw').value);
      daten = await oeffne(roh);
      try { localStorage.setItem(MERK, text(roh)); } catch {}
    } catch { $('sMeldung').textContent = 'Das Passwort stimmt nicht. Prüfe es und versuche es noch einmal.'; }
    $('sAuf').disabled = false; $('sAuf').textContent = 'Öffnen';
    if (daten) starteApp(daten); else $('sPw').select();
  });
}
addEventListener('DOMContentLoaded', sperre);
}

/* ---------- App ---------- */
function starteApp({ KAPITEL, KARTEN }) {
const OFFEN = 0, RICHTIG = 1, FALSCH = 2;
const karten = KARTEN.map(([id, es, de, k, a]) => ({ id, es, de, k, a }));
const nachId = new Map(karten.map(c => [c.id, c]));
const MAX = Math.max(...nachId.keys()) + 1;

/* ---------- Speicher ---------- */
// Drei getrennte Einträge: stand (je Karte 0/1/2), wahl (Einstellungen), runde (laufende Runde).
const PRE = 'vokabeln.';
const ram = {};
let speicherOk = true;
function lies(name) {
  // Der Arbeitsspeicher springt nur ein, wenn der Browser-Speicher nicht funktioniert.
  try { if (speicherOk) return localStorage.getItem(PRE + name); } catch { speicherOk = false; }
  return ram[name] ?? null;
}
function schreib(name, wert) {
  ram[name] = wert;
  try {
    if (wert === null) localStorage.removeItem(PRE + name); else localStorage.setItem(PRE + name, wert);
    speicherOk = true;
  } catch { speicherOk = false; }
}
function json(name, sonst) { try { return JSON.parse(lies(name)) ?? sonst; } catch { return sonst; } }

function ladeStand() {
  const s = lies('stand') ?? '';
  return Array.from({ length: Math.max(MAX, s.length) }, (_, i) => s[i] === '1' ? RICHTIG : s[i] === '2' ? FALSCH : OFFEN);
}
// Immer frisch laden und nur eine Karte ändern, damit zwei offene Tabs sich nicht überschreiben.
function merke(id, wert) {
  const s = ladeStand();
  s[id] = wert;
  schreib('stand', s.join(''));
}
function bitteBehalten() { try { navigator.storage?.persist?.().catch(() => {}); } catch {} }

const wahl = Object.assign({ dir: 'es', n: 20, kap: [], iosWeg: false }, json('wahl', {}));
wahl.kap = Array.isArray(wahl.kap) ? wahl.kap.filter(k => KAPITEL.some(x => x.n === k)) : [];
if (wahl.dir !== 'de') wahl.dir = 'es';
if (![20, 50, 0].includes(wahl.n)) wahl.n = 20;
const merkeWahl = () => schreib('wahl', JSON.stringify(wahl));

function ladeRunde() {
  const r = json('runde', null);
  if (!r || !Array.isArray(r.ids) || !Array.isArray(r.erg) || !r.ids.length || !r.ids.every(i => nachId.has(i)) || r.erg.length >= r.ids.length) return null;
  return r;
}
let runde = ladeRunde();
const merkeRunde = () => schreib('runde', runde ? JSON.stringify(runde) : null);

/* ---------- Zahlen ---------- */
function zaehle(liste, stand = ladeStand()) {
  let r = 0, f = 0;
  for (const c of liste) { if (stand[c.id] === RICHTIG) r++; else if (stand[c.id] === FALSCH) f++; }
  return { r, f, o: liste.length - r - f, alle: liste.length };
}
const quote = ({ r, f }) => r + f ? Math.round(100 * r / (r + f)) + ' %' : '–';
const zahl = n => n.toLocaleString('de-DE');
const auswahl = () => wahl.kap.length ? karten.filter(c => c.k.some(k => wahl.kap.includes(k))) : karten;
function balken(el, z) {
  el.querySelector('.r').style.width = 100 * z.r / z.alle + '%';
  el.querySelector('.f').style.width = 100 * z.f / z.alle + '%';
}

/* ---------- Übersicht ---------- */
const zeilen = [];
function baueKapitel() {
  const zeile = (wert, titel, unter, liste) => {
    const l = document.createElement('label');
    l.className = 'kap';
    l.innerHTML = '<input type="checkbox"><span><b></b><span class="de"></span></span><span class="q"></span><span class="detail"><span class="balken"><i class="r"></i><i class="f"></i></span><span class="zahlen"><span class="tr"></span><span class="tf"></span><span class="o"></span></span></span>';
    l.querySelector('b').textContent = titel;
    l.querySelector('.de').textContent = unter;
    const box = l.querySelector('input');
    box.addEventListener('change', () => {
      if (wert === 0) wahl.kap = [];
      else wahl.kap = box.checked ? [...wahl.kap, wert].sort() : wahl.kap.filter(k => k !== wert);
      if (wahl.kap.length === KAPITEL.length) wahl.kap = [];
      merkeWahl(); zeigeStart();
    });
    $('kapitel').append(l);
    zeilen.push({ l, box, wert, liste });
  };
  zeile(0, 'Alle Kapitel', 'Zufällig gemischt', karten);
  for (const k of KAPITEL) zeile(k.n, `Unidad ${k.n}: ${k.es}`, k.de, karten.filter(c => c.k.includes(k.n)));
}
function zeigeStart() {
  const stand = ladeStand(), g = zaehle(karten, stand);
  $('gQuote').textContent = quote(g);
  $('gR').textContent = zahl(g.r); $('gF').textContent = zahl(g.f); $('gO').textContent = zahl(g.o);
  balken($('gBalken'), g);
  for (const { l, box, wert, liste } of zeilen) {
    const z = zaehle(liste, stand);
    box.checked = wert === 0 ? !wahl.kap.length : wahl.kap.includes(wert);
    l.querySelector('.q').textContent = quote(z);
    l.querySelector('.tr').textContent = zahl(z.r) + ' richtig';
    l.querySelector('.tf').textContent = zahl(z.f) + ' falsch';
    l.querySelector('.o').textContent = `${zahl(z.o)} von ${zahl(z.alle)} offen`;
    balken(l, z);
  }
  const pool = auswahl(), z = zaehle(pool, stand);
  const n = wahl.n ? Math.min(wahl.n, pool.length) : pool.length;
  $('los').textContent = `${zahl(n)} Karten lernen`;
  $('losFalsch').textContent = z.f ? `Nur falsche (${zahl(z.f)})` : 'Keine falschen';
  $('losFalsch').disabled = !z.f;
  $('weiter').hidden = !runde;
  if (runde) $('weiter').textContent = `Runde fortsetzen: Karte ${zahl(runde.erg.length + 1)} von ${zahl(runde.ids.length)}`;
  document.querySelector(`[name=dir][value=${wahl.dir}]`).checked = true;
  document.querySelector(`[name=n][value="${wahl.n}"]`).checked = true;
  $('hinweisSpeicher').hidden = speicherOk;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const alsApp = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  $('hinweisIos').hidden = !ios || alsApp || wahl.iosWeg || !speicherOk;
  $('iosStand').hidden = !(g.r + g.f);
}

function ansicht(name) {
  for (const v of ['sperre', 'start', 'lernen', 'ende']) $(v).hidden = v !== name;
  scrollTo(0, 0);
}
// Die Zurück-Taste des Geräts führt zur Übersicht statt aus der Seite heraus.
function geheTief() { if (history.state?.tief) return; try { history.pushState({ tief: 1 }, ''); } catch {} }
function geheStart() {
  if (history.state?.tief) history.back();
  else { zeigeStart(); ansicht('start'); }
}
addEventListener('popstate', () => {
  if (history.state?.tief) { if (runde) { zeigeKarte(); ansicht('lernen'); } else history.back(); return; }
  zeigeStart(); ansicht('start');
});

/* ---------- Runde ---------- */
function mische(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function starte(nurFalsche) {
  const stand = ladeStand();
  let pool = mische([...auswahl()]);
  if (nurFalsche) pool = pool.filter(c => stand[c.id] === FALSCH);
  // Zufällig, aber noch nie gezeigte Karten zuerst: So kommt jede Vokabel dran, bevor sich etwas wiederholt.
  else pool = [...pool.filter(c => stand[c.id] === OFFEN), ...pool.filter(c => stand[c.id] !== OFFEN)];
  if (!pool.length) return zeigeStart();
  const ids = pool.slice(0, wahl.n || pool.length).map(c => c.id);
  // erg: Ergebnis je Karte, alt: Stand davor (zum Zurücknehmen)
  runde = { ids: mische(ids), erg: [], alt: [], dir: wahl.dir, falsch: !!nurFalsche };
  merkeRunde(); bitteBehalten();
  zeigeKarte(); ansicht('lernen'); geheTief();
  $('karte').focus({ preventScroll: true });
}

const teile = s => s.replace(/\([^)]*\)/g, '').replace(/hier: /, '').split(/[,;/]\s+/).map(x => x.trim()).filter(Boolean);
function auchRichtig(c, dir) {
  const von = dir, zu = dir === 'es' ? 'de' : 'es';
  const norm = s => dir === 'es' ? s.toLowerCase() : s;
  const frage = norm(teile(c[von]).join(', '));
  const treffer = karten.filter(x => x !== c && x[zu] !== c[zu] &&
    (norm(teile(x[von]).join(', ')) === frage || (dir === 'de' && teile(x.de).includes(frage))));
  return [...new Set(treffer.map(x => x[zu]))].slice(0, 4);
}
function wort(el, text, sprache) {
  el.textContent = text;
  el.lang = sprache;
  el.className = 'wort' + (text.length > 48 ? ' sehrlang' : text.length > 22 || /\S{15}/.test(text) ? ' lang' : '');
}
let offen = false;
function zeigeKarte() {
  const c = nachId.get(runde.ids[runde.erg.length]), dir = runde.dir, zu = dir === 'es' ? 'de' : 'es';
  const el = $('karte'), vorn = el.querySelector('.vorn'), hinten = el.querySelector('.hinten');
  offen = false;
  // Ohne Animation zurückdrehen, sonst blitzt die nächste Lösung kurz auf.
  el.classList.add('sofort'); el.classList.remove('um'); void el.offsetWidth; el.classList.remove('sofort');
  vorn.querySelector('.wo').textContent = `Unidad ${c.k[0]} · ${c.a === 'AB' ? 'Arbeitsbuch' : c.a}`;
  wort(vorn.querySelector('.wort'), c[dir], dir);
  wort(hinten.querySelector('.wort'), c[zu], zu);
  hinten.querySelector('.frage').textContent = c[dir]; hinten.querySelector('.frage').lang = dir;
  const auch = auchRichtig(c, dir);
  hinten.querySelector('.auch').textContent = auch.length ? 'Auch möglich: ' + auch.join(' · ') : '';
  hinten.setAttribute('aria-hidden', 'true'); vorn.removeAttribute('aria-hidden');
  for (const s of [vorn, hinten]) s.scrollTop = 0;
  $('ansage').textContent = c[dir]; $('ansage').lang = dir;
  const r = runde.erg.filter(x => x === RICHTIG).length;
  $('zaehler').textContent = `${zahl(runde.erg.length + 1)} von ${zahl(runde.ids.length)}`;
  $('lR').textContent = r + ' richtig'; $('lF').textContent = runde.erg.length - r + ' falsch';
  $('lBalken').firstElementChild.style.width = 100 * runde.erg.length / runde.ids.length + '%';
  $('drehen').hidden = false; $('urteil').hidden = true;
  $('zurueck').style.visibility = runde.erg.length ? 'visible' : 'hidden';
}
function drehe() {
  offen = !offen;
  const el = $('karte');
  el.classList.toggle('um', offen);
  el.querySelector(offen ? '.vorn' : '.hinten').setAttribute('aria-hidden', 'true');
  el.querySelector(offen ? '.hinten' : '.vorn').removeAttribute('aria-hidden');
  if (offen) {
    const w = el.querySelector('.hinten .wort');
    $('ansage').textContent = w.textContent; $('ansage').lang = w.lang;
    $('drehen').hidden = true; $('urteil').hidden = false;
  }
}
function antworte(wert) {
  if ($('urteil').hidden) return;
  const id = runde.ids[runde.erg.length];
  runde.alt.push(ladeStand()[id]);
  runde.erg.push(wert);
  merke(id, wert);
  if (runde.erg.length < runde.ids.length) { merkeRunde(); zeigeKarte(); if (document.activeElement === document.body) $('karte').focus({ preventScroll: true }); }
  else beendeRunde();
}
function nimmZurueck() {
  if (!runde?.erg.length) return;
  runde.erg.pop();
  merke(runde.ids[runde.erg.length], runde.alt.pop());
  merkeRunde(); zeigeKarte();
}
function beendeRunde() {
  const { ids, erg } = runde;
  runde = null; merkeRunde();
  const f = ids.filter((_, i) => erg[i] === FALSCH), z = { r: ids.length - f.length, f: f.length };
  $('eQuote').textContent = quote(z); $('eR').textContent = zahl(z.r); $('eF').textContent = zahl(z.f);
  const pool = auswahl(), falsche = zaehle(pool).f;
  $('eNochmal').textContent = 'Nächste Runde';
  $('eFalsch').textContent = `Nur falsche (${zahl(falsche)})`; $('eFalsch').hidden = !falsche;
  $('eListe').hidden = !f.length;
  $('eListe').querySelector('ul').replaceChildren(...f.map(id => {
    const c = nachId.get(id), li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span');
    b.lang = 'es'; b.textContent = c.es; s.textContent = c.de; li.append(b, s);
    return li;
  }));
  ansicht('ende');
}

/* ---------- Backup-Code ---------- */
// Fünf Karten (je 0/1/2) pro Byte, dann Base64 und eine Prüfsumme gegen Kopierfehler.
function pruef(bytes) {
  let h = 2166136261;
  for (const b of bytes) h = Math.imul(h ^ b, 16777619) >>> 0;
  return h.toString(36).padStart(7, '0');
}
function alsCode(stand) {
  const bytes = [];
  for (let i = 0; i < stand.length; i += 5) { let b = 0; for (let j = 4; j >= 0; j--) b = b * 3 + (stand[i + j] ?? 0); bytes.push(b); }
  while (bytes.length && !bytes.at(-1)) bytes.pop();
  return 'VK1.' + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '') + '.' + pruef(bytes);
}
function ausCode(text) {
  const m = text.replace(/\s+/g, '').match(/VK1\.([\w-]*)\.([0-9a-z]{7})/);
  if (!m) return null;
  try {
    const bytes = [...atob(m[1].replaceAll('-', '+').replaceAll('_', '/'))].map(c => c.charCodeAt(0));
    if (pruef(bytes) !== m[2] || bytes.some(b => b > 242)) return null;
    return bytes.flatMap(b => Array.from({ length: 5 }, () => { const t = b % 3; b = (b - t) / 3; return t; }));
  } catch { return null; }
}
let neu = null;
function zeigeBackup(meldung = '') {
  neu = null;
  $('bCode').value = alsCode(ladeStand());
  $('bEin').value = '';
  $('bMeldung').textContent = meldung;
  $('bKopieren').textContent = 'Code kopieren';
  $('bPruefen').hidden = false; $('bErsetzen').hidden = true;
  $('bReset').hidden = false; $('bResetJa').hidden = true;
  $('bVorher').hidden = lies('vorher') === null;
}
function ersetze(stand, meldung) {
  schreib('vorher', lies('stand') ?? '');
  schreib('stand', stand);
  runde = null; merkeRunde();
  zeigeStart(); zeigeBackup(meldung);
}
$('backupAuf').addEventListener('click', () => { zeigeBackup(); $('backup').showModal(); });
$('bZu').addEventListener('click', () => $('backup').close());
$('bCode').addEventListener('focus', e => e.target.select());
$('bKopieren').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('bCode').value); $('bKopieren').textContent = 'Kopiert'; }
  catch { $('bCode').focus(); $('bCode').select(); $('bKopieren').textContent = 'Markiert, jetzt kopieren'; }
});
$('bEin').addEventListener('input', () => { neu = null; $('bErsetzen').hidden = true; $('bPruefen').hidden = false; $('bMeldung').textContent = ''; });
$('bPruefen').addEventListener('click', () => {
  neu = ausCode($('bEin').value);
  if (!neu) { $('bMeldung').textContent = 'Dieser Code ist unvollständig oder falsch. Kopiere ihn noch einmal ganz, von „VK1“ bis zum Ende. Dein Stand ist unverändert.'; return; }
  const a = zaehle(karten, neu), b = zaehle(karten);
  $('bMeldung').textContent = `Im Code: ${zahl(a.r)} richtig, ${zahl(a.f)} falsch. Auf diesem Gerät: ${zahl(b.r)} richtig, ${zahl(b.f)} falsch.`;
  $('bPruefen').hidden = true; $('bErsetzen').hidden = false;
});
$('bErsetzen').addEventListener('click', () => { if (neu) ersetze(neu.join(''), 'Stand aus dem Code übernommen.'); });
$('bReset').addEventListener('click', () => { $('bReset').hidden = true; $('bResetJa').hidden = false; $('bResetJa').focus(); });
$('bResetJa').addEventListener('click', () => ersetze('', 'Alles steht wieder auf null.'));
$('bVorher').addEventListener('click', () => ersetze(lies('vorher') ?? '', 'Vorheriger Stand ist zurück.'));

/* ---------- Bedienung ---------- */
$('los').addEventListener('click', () => starte(false));
$('losFalsch').addEventListener('click', () => starte(true));
$('eNochmal').addEventListener('click', () => starte(false));
$('eFalsch').addEventListener('click', () => starte(true));
$('eStart').addEventListener('click', geheStart);
$('beenden').addEventListener('click', geheStart);
$('weiter').addEventListener('click', () => { zeigeKarte(); ansicht('lernen'); geheTief(); });
$('karte').addEventListener('click', drehe);
$('drehen').addEventListener('click', drehe);
$('bR').addEventListener('click', () => antworte(RICHTIG));
$('bF').addEventListener('click', () => antworte(FALSCH));
$('zurueck').addEventListener('click', nimmZurueck);
$('iosWeg').addEventListener('click', () => { wahl.iosWeg = true; merkeWahl(); zeigeStart(); });
for (const i of document.querySelectorAll('[name=dir]')) i.addEventListener('change', () => { wahl.dir = i.value; merkeWahl(); });
for (const i of document.querySelectorAll('[name=n]')) i.addEventListener('change', () => { wahl.n = +i.value; merkeWahl(); zeigeStart(); });
addEventListener('keydown', e => {
  if ($('lernen').hidden || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.key === ' ' || e.key === 'Enter') {
    // Auf einem anderen Knopf behält die Taste ihre normale Wirkung.
    if (document.activeElement?.tagName === 'BUTTON' && document.activeElement !== $('karte')) return;
    e.preventDefault(); drehe();
  }
  else if (e.key === 'ArrowRight') antworte(RICHTIG);
  else if (e.key === 'ArrowLeft') antworte(FALSCH);
  else if (e.key === 'Escape') geheStart();
});
addEventListener('storage', e => { if ((!e.key || e.key.startsWith(PRE)) && !$('start').hidden) { runde = ladeRunde(); zeigeStart(); } });

baueKapitel();
// Schreibprobe, damit ein gesperrter Speicher sofort auffällt und nicht erst nach der ersten Runde.
schreib('probe', '1'); schreib('probe', null);
try { if (history.state?.tief) history.replaceState(null, ''); } catch {}
zeigeStart(); ansicht('start');
if ('serviceWorker' in navigator && isSecureContext && document.querySelector('link[rel=manifest]'))
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

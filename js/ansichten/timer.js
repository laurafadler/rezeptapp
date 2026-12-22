// Küchentimer: hält die laufenden Timer, klingelt und zeichnet den Streifen über der Leiste.
// Ein Timer klingelt nur, solange die App offen ist: Web-Apps dürfen im Hintergrund nicht rechnen.
// Andere Ansichten (z. B. der Kochmodus) melden sich mit beobachteTimer an und bekommen jeden Takt mit.

import { ladeTimer, speichereTimer } from '../daten.js';
import { restText } from '../logik/anzeige.js';
import {
  anteilVon, istFertig, istPausiert, neuerTimer, pausiere, restVon, setzeFort, sortiereTimer, verlaengere,
} from '../logik/timer.js';
import { element } from './element.js';
import { symbol } from './symbole.js';

const KLINGELN = 60_000; // Danach verstummt der Ton, die Anzeige bleibt
const ALT = 60 * 60_000; // So lange nach dem Ende ist ein vergessener Timer uninteressant

let timer = ladeTimer().filter((eintrag) => istPausiert(eintrag) || eintrag.ende > Date.now() - ALT);
const beobachter = new Set();
const gemeldet = new Set(); // abgelaufene Timer, für die schon vibriert wurde
let takt = null;
let ton = null;
let letzterTon = 0;
let beimAntippen = () => {};

// ---------- Ton ----------

function piepse() {
  if (ton?.state !== 'running') return;
  for (const versatz of [0, 0.2, 0.4]) {
    const schwingung = ton.createOscillator();
    const lautstaerke = ton.createGain();
    const start = ton.currentTime + versatz;
    schwingung.frequency.value = 880;
    lautstaerke.gain.setValueAtTime(0.4, start);
    lautstaerke.gain.exponentialRampToValueAtTime(0.001, start + 0.15);
    schwingung.connect(lautstaerke).connect(ton.destination);
    schwingung.start(start);
    schwingung.stop(start + 0.16);
  }
}

/** Browser erlauben Ton nur nach einem Antippen, deshalb hier und nicht erst beim Klingeln. */
function bereiteTonVor() {
  try {
    ton ??= new AudioContext();
    ton.resume().catch(() => {});
  } catch {
    // Ohne Ton bleibt die Anzeige
  }
}

// ---------- Streifen über der Leiste ----------

const platz = document.querySelector('#timer');
const ziel = element('button', { type: 'button', className: 'streifen-ziel' });
const name = element('span', { className: 'name' });
const mehr = element('span', { className: 'mehr' });
const rest = element('strong', { className: 'rest' });
const ok = element('button', { type: 'button', className: 'streifen-ok' }, 'OK');
const balken = element('span', { className: 'balken', ariaHidden: 'true' });
const streifen = element('div', { className: 'streifen' }, ziel, ok, balken);
ziel.append(symbol('uhr'), name, mehr, rest);
let vorn = null;

ziel.addEventListener('click', () => {
  if (vorn) beimAntippen(vorn);
});
ok.addEventListener('click', () => {
  if (vorn) beendeTimer(vorn.id);
});

const setze = (knoten, text) => {
  if (knoten.textContent !== text) knoten.textContent = text;
};

function zeichneStreifen(jetzt) {
  const sortiert = sortiereTimer(timer, jetzt);
  vorn = sortiert[0] ?? null;
  document.body.classList.toggle('mit-timer', vorn !== null);
  if (!vorn) {
    platz.replaceChildren();
    return;
  }
  if (!streifen.isConnected) platz.replaceChildren(streifen);
  const fertig = istFertig(vorn, jetzt);
  streifen.classList.toggle('fertig', fertig);
  // Ansage für Vorleseprogramme nur beim Klingeln, nicht bei jeder Sekunde
  if (fertig) streifen.setAttribute('role', 'alert');
  else streifen.removeAttribute('role');
  setze(name, vorn.name);
  setze(mehr, sortiert.length > 1 ? `+${sortiert.length - 1}` : '');
  setze(rest, fertig ? 'fertig!' : `${restText(restVon(vorn, jetzt))}${istPausiert(vorn) ? ' Pause' : ''}`);
  ok.hidden = !fertig;
  ok.ariaLabel = `Timer beenden: ${vorn.name}`;
  balken.style.width = `${anteilVon(vorn, jetzt) * 100}%`;
}

// ---------- Takt ----------

function ticke() {
  const jetzt = Date.now();
  let klingelt = false;
  for (const eintrag of timer) {
    if (!istFertig(eintrag, jetzt)) continue;
    if (!gemeldet.has(eintrag.id)) {
      gemeldet.add(eintrag.id);
      navigator.vibrate?.([300, 150, 300]);
    }
    klingelt ||= jetzt - eintrag.ende < KLINGELN;
  }
  if (klingelt && jetzt - letzterTon >= 1200) {
    letzterTon = jetzt;
    piepse();
  }
  zeichneStreifen(jetzt);
  // Wer false zurückgibt, will nichts mehr hören (z. B. eine Ansicht, die nicht mehr zu sehen ist)
  for (const melde of beobachter) {
    if (melde(timer, jetzt) === false) beobachter.delete(melde);
  }
}

function uebernimm(neu) {
  timer = neu;
  speichereTimer(timer);
  clearInterval(takt);
  takt = timer.length > 0 ? setInterval(ticke, 250) : null;
  ticke();
}

// ---------- Für die Ansichten ----------

/** melde(timer, jetzt) kommt sofort und dann bei jedem Takt. Gibt melde false zurück, endet das. */
export function beobachteTimer(melde) {
  beobachter.add(melde);
  if (melde(timer, Date.now()) === false) beobachter.delete(melde);
}

/** Was beim Antippen des Streifens passiert, festgelegt von app.js. */
export function setzeBeimAntippen(aktion) {
  beimAntippen = aktion;
}

/** Startet einen Timer. Hat derselbe Schritt schon einen, wird er ersetzt. */
export function starteTimer({ rezept = null, schritt = null, name: text, minuten }) {
  bereiteTonVor();
  const andere = timer.filter((eintrag) => rezept === null || eintrag.rezept !== rezept || eintrag.schritt !== schritt);
  uebernimm([...andere, neuerTimer({ rezept, schritt, name: text, minuten }, Date.now())]);
}

const aendere = (id, wie) => {
  bereiteTonVor();
  uebernimm(timer.map((eintrag) => (eintrag.id === id ? wie(eintrag, Date.now()) : eintrag)));
};

export const pausiereTimer = (id) => aendere(id, pausiere);
export const setzeTimerFort = (id) => aendere(id, setzeFort);
export const verlaengereTimer = (id) => aendere(id, verlaengere);

export function beendeTimer(id) {
  uebernimm(timer.filter((eintrag) => eintrag.id !== id));
}

/** Alle Timer eines Rezepts, z. B. wenn es beendet wird. */
export function beendeTimerVon(rezept) {
  uebernimm(timer.filter((eintrag) => eintrag.rezept !== rezept));
}

// Nach einem Neuladen gibt erst das nächste Antippen den Ton wieder frei
if (timer.length > 0) document.addEventListener('pointerup', bereiteTonVor, { once: true });
uebernimm(timer);

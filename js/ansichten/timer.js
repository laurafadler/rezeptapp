// Küchentimer. Die Leiste liegt außerhalb der Ansichten und bleibt deshalb beim Blättern sichtbar.
// Ein Timer klingelt nur, solange die App offen ist: Web-Apps dürfen im Hintergrund nicht rechnen.

import { ladeTimer, speichereTimer } from '../daten.js';
import { restText } from '../logik/anzeige.js';
import { element } from './element.js';

const KLINGELN = 60_000; // Danach verstummt der Ton, die Anzeige bleibt
const ALT = 60 * 60_000; // So lange nach dem Ende ist ein vergessener Timer uninteressant

const leiste = document.querySelector('#timer');
let timer = ladeTimer().filter(({ ende }) => ende > Date.now() - ALT);
let zeilen = new Map();
let takt = null;
let ton = null;
let letzterTon = 0;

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

function ticke() {
  const jetzt = Date.now();
  let klingelt = false;
  for (const eintrag of timer) {
    const { rest, knopf, zeile } = zeilen.get(eintrag);
    const fertig = eintrag.ende <= jetzt;
    const text = fertig ? 'fertig!' : restText(eintrag.ende - jetzt);
    if (rest.textContent !== text) rest.textContent = text;
    if (fertig && !zeile.classList.contains('fertig')) {
      zeile.classList.add('fertig');
      zeile.setAttribute('role', 'alert');
      knopf.textContent = 'OK';
      navigator.vibrate?.([300, 150, 300]);
    }
    klingelt ||= fertig && jetzt - eintrag.ende < KLINGELN;
  }
  if (klingelt && jetzt - letzterTon >= 1200) {
    letzterTon = jetzt;
    piepse();
  }
}

function zeichne() {
  zeilen = new Map(timer.map((eintrag) => {
    const rest = element('strong', {});
    const knopf = element('button', { type: 'button', ariaLabel: `Timer beenden: ${eintrag.name}` }, 'Stopp');
    const zeile = element('p', {}, element('span', {}, `⏱️ ${eintrag.name}`), rest, knopf);
    knopf.addEventListener('click', () => {
      timer = timer.filter((anderer) => anderer !== eintrag);
      uebernimm();
    });
    return [eintrag, { rest, knopf, zeile }];
  }));
  leiste.replaceChildren(...[...zeilen.values()].map(({ zeile }) => zeile));
  clearInterval(takt);
  takt = timer.length > 0 ? setInterval(ticke, 250) : null;
  ticke();
}

function uebernimm() {
  speichereTimer(timer);
  zeichne();
}

export function starteTimer(name, minuten) {
  bereiteTonVor();
  timer = [...timer, { name, ende: Date.now() + minuten * 60_000 }];
  uebernimm();
}

// Nach einem Neuladen gibt erst das nächste Antippen den Ton wieder frei
if (timer.length > 0) document.addEventListener('pointerup', bereiteTonVor, { once: true });
zeichne();

// Start: „Heute“ mit drei Ideen für den Tag, die Anlass-Zeile und der Weg zu den Einstellungen.

import {
  gibtAuswahl, istEingerichtet, ladeBildAdresse, ladePerson, ladePersonen, ladeRezepte, ladeZutaten, laeuftAbgleich,
} from '../daten.js';
import { merkmale } from '../logik/anzeige.js';
import { dreiFuerHeute, saisonSammlung } from '../logik/heute.js';
import { hauptSymbol } from '../logik/zutaten.js';
import { element, rezeptBild } from './element.js';
import { ladeAlleSammlungen } from './sammlungen.js';
import { symbol } from './symbole.js';

const ZAHLWORT = ['keine Ideen', 'eine Idee', 'zwei Ideen', 'drei Ideen'];

// Welche Zeile aufgeklappt ist, bleibt erhalten, solange die App offen ist.
let offen = 0;

function kopf(datum, anzahl) {
  const wochentag = datum.toLocaleDateString('de-DE', { weekday: 'long' });
  const tag = datum.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
  return element('header', { className: 'start-kopf' },
    element('div', {},
      element('p', { className: 'label' }, `${wochentag} · ${tag}`),
      element('h1', {}, 'Heute'),
      element('p', { className: 'unterzeile' }, `${ZAHLWORT[anzahl]} für deine Küche`)),
    element('a', { className: 'rund', href: '#/einstellungen', ariaLabel: 'Einstellungen' }, symbol('einstellungen')));
}

/** Wischen nach oben ruft weiter(1), nach unten weiter(-1), kurzes Antippen tippen(). */
function beiWischen(flaeche, weiter, tippen) {
  let start = null;
  flaeche.addEventListener('pointerdown', (ereignis) => { start = ereignis; });
  flaeche.addEventListener('pointercancel', () => { start = null; });
  flaeche.addEventListener('pointerup', (ereignis) => {
    if (!start) return;
    const dx = ereignis.clientX - start.clientX;
    const dy = ereignis.clientY - start.clientY;
    start = null;
    // Erst nach dem Klick, den die Maus beim Loslassen auslöst, sonst träfe er die neu gezeichnete Liste
    if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx)) setTimeout(() => weiter(dy < 0 ? 1 : -1));
    else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) tippen();
  });
}

function ideenListe(rezepte, zutaten) {
  const liste = element('ol', { className: 'ideen', ariaLabel: 'Ideen für heute' });
  offen = Math.min(offen, rezepte.length - 1);

  const zeichne = (fokus = false) => {
    liste.replaceChildren(...rezepte.map((rezept, i) => zeile(rezept, i)));
    if (fokus) liste.querySelector('.offen .idee-titel')?.focus({ preventScroll: true });
  };
  const klappeAuf = (i, fokus) => {
    offen = (i + rezepte.length) % rezepte.length;
    zeichne(fokus);
  };

  const zeile = (rezept, i) => {
    const bild = rezeptBild(ladeBildAdresse(rezept), hauptSymbol(rezept, zutaten));
    const text = element('div', { className: 'idee-text' },
      element('a', { className: 'idee-titel', href: `#/rezept/${rezept.id}` }, rezept.titel),
      element('p', { className: 'merkmale' }, merkmale(rezept).join(' · ')));
    const nummer = element('span', { className: 'nummer', ariaHidden: 'true' }, String(i + 1).padStart(2, '0'));

    if (i === offen) {
      const punkte = element('div', { className: 'punkte', ariaHidden: 'true' },
        ...rezepte.map((_, j) => element('span', { className: j === offen ? 'aktiv' : '' })));
      const gross = element('div', { className: 'idee-bild' }, bild, rezepte.length > 1 ? punkte : null);
      beiWischen(gross, (richtung) => klappeAuf(offen + richtung, false), () => { location.hash = `#/rezept/${rezept.id}`; });
      return element('li', { className: 'idee offen' }, gross, element('div', { className: 'idee-zeile' }, nummer, text));
    }

    const klein = element('button', { type: 'button', className: 'idee-klein', ariaLabel: `${rezept.titel}: Bild zeigen` }, bild);
    const eintrag = element('li', { className: 'idee' }, element('div', { className: 'idee-zeile' }, nummer, text, klein));
    // Die ganze Zeile klappt auf, nur der Titel öffnet das Rezept
    eintrag.addEventListener('click', (ereignis) => {
      if (!ereignis.target.closest('a')) klappeAuf(i, ereignis.target.closest('button') !== null);
    });
    return eintrag;
  };

  zeichne();
  return liste;
}

function anlassZeile(sammlung) {
  if (!sammlung) return null;
  const { name, rezepte } = sammlung;
  return element('a', { className: 'anlass', href: `#/sammlung/${encodeURIComponent(name)}` },
    element('span', {}, `Bald ist ${name}`, element('em', {}, ` · ${rezepte.length} Rezepte`)),
    symbol('pfeil'));
}

export async function startAnsicht() {
  const heute = new Date();
  const [rezepte, zutaten, sammlungen, personen] = await Promise.all([
    ladeRezepte(), ladeZutaten(), ladeAlleSammlungen(), ladePersonen().catch(() => [])]);
  const person = ladePerson();
  const ohnePerson = personen.length > 0 && !personen.some(({ id }) => id === person);
  // Ideen nur aus der eigenen Auswahl, solange es dort etwas gibt
  const eigene = gibtAuswahl() ? rezepte.filter(({ meins }) => meins) : [];
  const ideen = dreiFuerHeute(eigene.length > 0 ? eigene : rezepte, heute);

  let inhalt;
  if (rezepte.length === 0 && laeuftAbgleich()) {
    inhalt = [element('p', { className: 'status' }, 'Rezepte werden geladen …')];
  } else if (rezepte.length === 0) {
    inhalt = [
      element('p', { className: 'status' }, 'Noch keine Rezepte. Leg dein erstes an.'),
      element('a', { className: 'knopf', href: '#/neu' }, symbol('plus'), 'Neues Rezept'),
    ];
  } else {
    inhalt = [ideenListe(ideen, zutaten), anlassZeile(saisonSammlung(sammlungen, heute))];
  }

  return {
    titel: 'Heute',
    inhalt: [
      kopf(heute, ideen.length),
      istEingerichtet()
        ? null
        : element('p', { className: 'hinweis-zeile' }, 'Das sind erfundene Beispiele. Deine eigenen Rezepte erscheinen, sobald du ',
          element('a', { href: '#/einstellungen' }, 'den Zugangsschlüssel eingibst'), '.'),
      ohnePerson
        ? element('p', { className: 'hinweis-zeile' }, 'Wer bist du? ',
          element('a', { href: '#/einstellungen' }, 'Einmal in den Einstellungen auswählen'), '.')
        : null,
      ...inhalt,
    ].filter(Boolean),
  };
}

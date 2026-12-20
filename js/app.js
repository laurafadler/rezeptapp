// Start der App. Wählt anhand der Adresse die passende Ansicht:
//   #/                 Startseite
//   #/rezept/<id>      Rezeptseite

import { element } from './ansichten/element.js';
import { rezeptAnsicht } from './ansichten/rezept.js';
import { startAnsicht } from './ansichten/start.js';

const inhalt = document.querySelector('#inhalt');
let aufruf = 0;

function waehleAnsicht() {
  const treffer = location.hash.match(/^#\/rezept\/([a-z0-9-]+)$/);
  return treffer ? rezeptAnsicht(treffer[1]) : startAnsicht();
}

async function zeige() {
  const dieser = ++aufruf;
  let ansicht;
  try {
    ansicht = await waehleAnsicht();
  } catch (fehler) {
    console.error(fehler);
    const nochmal = element('button', { type: 'button' }, 'Nochmal versuchen');
    nochmal.addEventListener('click', zeige);
    ansicht = {
      titel: 'Fehler',
      inhalt: [element('h1', {}, 'Die Rezepte konnten nicht geladen werden.'), nochmal],
    };
  }
  // Inzwischen wurde schon eine andere Seite geöffnet
  if (dieser !== aufruf) return;

  document.title = ansicht.titel;
  inhalt.replaceChildren(...ansicht.inhalt);
  window.scrollTo(0, 0);
  if (dieser > 1) {
    // Damit Vorleseprogramme den Seitenwechsel bemerken
    const ueberschrift = inhalt.querySelector('h1');
    ueberschrift.tabIndex = -1;
    ueberschrift.focus({ preventScroll: true });
  }
}

window.addEventListener('hashchange', zeige);
zeige();

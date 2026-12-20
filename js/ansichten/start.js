// Startseite: Karten mit Bild, Titel und Zeit.

import { bildAdresse, ladeRezepte } from '../daten.js';
import { zeitText } from '../logik/anzeige.js';
import { element, rezeptBild } from './element.js';

function karte(rezept) {
  return element('li', {},
    element('a', { className: 'karte', href: `#/rezept/${rezept.id}` },
      rezeptBild(bildAdresse(rezept)),
      element('h2', {}, rezept.titel),
      element('p', { className: 'neben' }, zeitText(rezept.zeit.gesamt))));
}

export async function startAnsicht() {
  const rezepte = await ladeRezepte();
  return {
    titel: 'Rezepte',
    inhalt: [
      element('h1', {}, 'Rezepte'),
      rezepte.length === 0
        ? element('p', { className: 'status' }, 'Noch keine Rezepte vorhanden.')
        : element('ul', { className: 'karten' }, ...rezepte.map(karte)),
    ],
  };
}

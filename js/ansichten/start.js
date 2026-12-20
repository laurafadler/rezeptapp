// Startseite: Karten mit Bild, Titel und Zeit.

import { istEingerichtet, ladeBildAdresse, ladeRezepte, laeuftAbgleich } from '../daten.js';
import { zeitText } from '../logik/anzeige.js';
import { element, rezeptBild } from './element.js';

function karte(rezept) {
  return element('li', {},
    element('a', { className: 'karte', href: `#/rezept/${rezept.id}` },
      rezeptBild(ladeBildAdresse(rezept)),
      element('h2', {}, rezept.titel),
      element('p', { className: 'neben' }, zeitText(rezept.zeit.gesamt))));
}

export async function startAnsicht() {
  const rezepte = await ladeRezepte();
  return {
    titel: 'Rezepte',
    inhalt: [
      element('header', { className: 'kopf' },
        element('h1', {}, 'Rezepte'),
        element('nav', {},
          istEingerichtet() ? element('a', { href: '#/ablegen' }, 'Ablegen') : null,
          element('a', { href: '#/einrichten' }, 'Einrichten'))),
      istEingerichtet()
        ? ''
        : element('p', { className: 'neben' },
          'Das sind erfundene Beispiele. Deine eigenen Rezepte erscheinen, sobald du unter „Einrichten“ den Zugangsschlüssel eingibst.'),
      rezepte.length === 0
        ? element('p', { className: 'status' },
          laeuftAbgleich() ? 'Rezepte werden geladen …' : 'Noch keine Rezepte vorhanden.')
        : element('ul', { className: 'karten' }, ...rezepte.map(karte)),
    ],
  };
}

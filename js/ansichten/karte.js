// Rezeptkarte mit Bild, Titel und Zeit, für Startseite und Sammlungen.

import { ladeBildAdresse } from '../daten.js';
import { zeitText } from '../logik/anzeige.js';
import { element, rezeptBild } from './element.js';

export function rezeptKarte(rezept) {
  const zeit = zeitText(rezept.zeit.gesamt);
  return element('li', {},
    element('a', { className: 'karte', href: `#/rezept/${rezept.id}` },
      rezeptBild(ladeBildAdresse(rezept)),
      rezept.favorit ? element('span', { className: 'herz', role: 'img', ariaLabel: 'Favorit' }, '❤️') : null,
      element('h2', {}, rezept.titel),
      element('p', { className: 'neben' }, zeit !== '' && rezept.zeit.geschaetzt ? `ca. ${zeit}` : zeit)));
}

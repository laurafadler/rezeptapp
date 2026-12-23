// Rezept als Kachel: Bild (sonst Emoji der Hauptzutat), Titel und Merkmale. Für „Rezepte“ und Sammlungen.

import { gibtAuswahl, ladeBildAdresse } from '../daten.js';
import { merkmale } from '../logik/anzeige.js';
import { hauptSymbol } from '../logik/zutaten.js';
import { element, rezeptBild } from './element.js';
import { symbol } from './symbole.js';

export function rezeptKachel(rezept, zutaten) {
  const bild = rezeptBild(ladeBildAdresse(rezept), hauptSymbol(rezept, zutaten), { spaeter: true });
  if (rezept.favorit) bild.append(element('span', { className: 'herz-marke', role: 'img', ariaLabel: 'Favorit' }, symbol('herz', { gefuellt: true })));
  return element('li', {},
    element('a', { className: 'rezept-kachel', href: `#/rezept/${rezept.id}` },
      bild,
      element('h2', {}, rezept.titel),
      element('p', { className: 'merkmale' }, merkmale(rezept).join(' · '))));
}

/** Liste von Kacheln, zwei nebeneinander, auf breiten Bildschirmen mehr. */
export const kachelRaster = (rezepte, zutaten) => element('ul', { className: 'raster' }, ...rezepte.map((rezept) => rezeptKachel(rezept, zutaten)));

/**
 * Kopf für „Rezepte“ und „Sammlungen“: Titel, Knopf rechts und der Umschalter
 * „Meine | Alle | Sammlungen“ (ohne gewählte Person nur „Alle | Sammlungen“).
 */
export function rezepteKopf(aktiv, knopf) {
  const reiter = (name, ziel) => {
    const link = element('a', { href: ziel }, name);
    if (name === aktiv) link.setAttribute('aria-current', 'page');
    return link;
  };
  return [
    element('header', { className: 'seiten-kopf' }, element('h1', {}, 'Rezepte'), knopf),
    element('nav', { className: 'umschalter', ariaLabel: 'Ansicht' },
      ...(gibtAuswahl() ? [reiter('Meine', '#/rezepte'), reiter('Alle', '#/alle')] : [reiter('Alle', '#/rezepte')]),
      reiter('Sammlungen', '#/sammlungen')),
  ];
}

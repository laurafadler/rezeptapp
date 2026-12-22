// Übersicht aller Sammlungen und die Seite einer einzelnen Sammlung.

import { ladeBildAdresse, ladeRezepte, ladeSammlungen, ladeZutaten, laeuftAbgleich } from '../daten.js';
import { bildeSammlungen } from '../logik/sammlungen.js';
import { element, rezeptBild, zurueckLink } from './element.js';
import { rezeptKarte } from './karte.js';

const anzahlText = (zahl) => (zahl === 1 ? '1 Rezept' : `${zahl} Rezepte`);
const titelText = ({ name, symbol }) => (symbol ? `${symbol} ${name}` : name);

/** Alle Sammlungen, „Favoriten“ zuerst. */
export async function ladeAlleSammlungen() {
  const [rezepte, definitionen, zutaten] = await Promise.all([ladeRezepte(), ladeSammlungen(), ladeZutaten()]);
  const favoriten = {
    name: 'Favoriten', symbol: '❤️', rezepte: rezepte.filter(({ favorit }) => favorit).map(({ id }) => id),
  };
  return bildeSammlungen(rezepte, [favoriten, ...definitionen], zutaten);
}

function sammlungsKarte(sammlung) {
  return element('li', {},
    element('a', { className: 'karte', href: `#/sammlung/${encodeURIComponent(sammlung.name)}` },
      rezeptBild(ladeBildAdresse(sammlung.titelrezept)),
      element('h2', {}, titelText(sammlung)),
      element('p', { className: 'neben' }, anzahlText(sammlung.rezepte.length))));
}

export async function sammlungenAnsicht() {
  const sammlungen = await ladeAlleSammlungen();
  return {
    titel: 'Sammlungen',
    inhalt: [
      zurueckLink(),
      element('h1', {}, 'Sammlungen'),
      sammlungen.length === 0
        ? element('p', { className: 'status' }, laeuftAbgleich() ? 'Sammlungen werden geladen …' : 'Noch keine Sammlungen vorhanden.')
        : element('ul', { className: 'karten sammlungen' }, ...sammlungen.map(sammlungsKarte)),
    ],
  };
}

export async function sammlungAnsicht(name) {
  const sammlung = (await ladeAlleSammlungen()).find((eintrag) => eintrag.name === name);
  const zurueck = zurueckLink('#/sammlungen', 'Alle Sammlungen');
  if (!sammlung) {
    return {
      titel: 'Sammlung',
      inhalt: [zurueck, element('h1', {}, laeuftAbgleich() ? 'Sammlung wird geladen …' : 'Diese Sammlung gibt es nicht oder sie ist leer.')],
    };
  }
  return {
    titel: sammlung.name,
    inhalt: [
      zurueck,
      element('h1', {}, titelText(sammlung)),
      element('p', { className: 'neben' }, anzahlText(sammlung.rezepte.length)),
      element('ul', { className: 'karten' }, ...sammlung.rezepte.map(rezeptKarte)),
    ],
  };
}

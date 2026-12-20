// Rezeptseite: Zutaten zum Abhaken, Schritte, Notizen und Quelle.

import { bildAdresse, ladeEinheiten, ladeHaekchen, ladeRezept, speichereHaekchen } from '../daten.js';
import { mengeText, schrittText, zeitText, zutatenGruppen } from '../logik/anzeige.js';
import { istSichererLink } from '../logik/pruefung.js';
import { element, rezeptBild } from './element.js';

const zurueck = () => element('a', { className: 'zurueck', href: '#/' }, '‹ Alle Rezepte');

function eckdaten(rezept) {
  const { menge, einheit } = rezept.portionen;
  const { aktiv, gesamt } = rezept.zeit;
  const teile = [
    menge === null ? '' : `${menge.toLocaleString('de-DE')} ${einheit}`,
    gesamt === null ? '' : `${zeitText(gesamt)} gesamt`,
    aktiv === null || aktiv === gesamt ? '' : `${zeitText(aktiv)} aktiv`,
  ];
  return element('p', { className: 'neben' }, teile.filter(Boolean).join(' · '));
}

function zutatenBereich(rezept, einheiten) {
  const haekchen = ladeHaekchen(rezept.id);
  const felder = [];
  const loeschen = element('button', { type: 'button', hidden: haekchen.size === 0 }, 'Häkchen entfernen');

  const zeile = ({ zutat, position }) => {
    // Ändert sich die Zutat später, passt das alte Häkchen nicht mehr und verschwindet.
    const schluessel = `${position}:${zutat.original}`;
    const feld = element('input', { type: 'checkbox', checked: haekchen.has(schluessel) });
    feld.addEventListener('change', () => {
      if (feld.checked) haekchen.add(schluessel);
      else haekchen.delete(schluessel);
      speichereHaekchen(rezept.id, haekchen);
      loeschen.hidden = haekchen.size === 0;
    });
    felder.push(feld);
    const menge = mengeText(zutat, einheiten);
    return element('li', {},
      element('label', {}, feld,
        element('span', {}, menge === '' ? null : element('strong', {}, menge), menge === '' ? null : ' ', zutat.name)));
  };

  loeschen.addEventListener('click', () => {
    haekchen.clear();
    speichereHaekchen(rezept.id, haekchen);
    for (const feld of felder) feld.checked = false;
    loeschen.hidden = true;
    felder[0]?.focus();
  });

  return element('section', { className: 'zutaten' },
    element('h2', {}, 'Zutaten'),
    ...zutatenGruppen(rezept.zutaten).flatMap(({ name, eintraege }) => [
      name === '' ? null : element('h3', {}, name),
      element('ul', {}, ...eintraege.map(zeile)),
    ]),
    loeschen);
}

function schritteBereich(rezept) {
  return element('section', { className: 'schritte' },
    element('h2', {}, 'Zubereitung'),
    element('ol', {}, ...rezept.schritte.map((schritt) => element('li', {}, schrittText(schritt)))));
}

function hinweisBereich(rezept) {
  if (rezept.pruefen.length === 0) return null;
  return element('section', { className: 'hinweis' },
    element('h2', {}, 'Bitte prüfen'),
    element('ul', {}, ...rezept.pruefen.map((punkt) => element('li', {}, punkt))));
}

function notizenBereich(rezept) {
  if (rezept.notizen === '') return null;
  return element('section', { className: 'notizen' },
    element('h2', {}, 'Notizen'),
    element('p', {}, rezept.notizen));
}

function quelleZeile({ typ, name, url }) {
  const text = name || typ;
  return element('p', { className: 'neben' }, 'Quelle: ',
    istSichererLink(url)
      ? element('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text)
      : text);
}

export async function rezeptAnsicht(id) {
  const [rezept, einheiten] = await Promise.all([ladeRezept(id), ladeEinheiten()]);
  if (!rezept) {
    return {
      titel: 'Nicht gefunden',
      inhalt: [zurueck(), element('h1', {}, 'Dieses Rezept gibt es nicht.')],
    };
  }
  const tags = Object.values(rezept.tags).flat();
  return {
    titel: rezept.titel,
    inhalt: [
      zurueck(),
      element('article', { className: 'rezept' },
        element('header', {},
          rezeptBild(bildAdresse(rezept)),
          element('div', {},
            element('h1', {}, rezept.titel),
            rezept.beschreibung === '' ? null : element('p', {}, rezept.beschreibung),
            eckdaten(rezept),
            tags.length === 0
              ? null
              : element('ul', { className: 'tags' }, ...tags.map((tag) => element('li', {}, tag))))),
        hinweisBereich(rezept),
        element('div', { className: 'spalten' },
          zutatenBereich(rezept, einheiten),
          schritteBereich(rezept)),
        notizenBereich(rezept),
        quelleZeile(rezept.quelle)),
    ],
  };
}

// Startseite: Suche, Filter, Sortierung und Karten mit Bild, Titel und Zeit.

import { istEingerichtet, ladeBildAdresse, ladeRezepte, ladeZutaten, laeuftAbgleich } from '../daten.js';
import { zeitText } from '../logik/anzeige.js';
import { FILTER_ARTEN, SORTIERUNGEN, findeRezepte, zufaelliges } from '../logik/suche.js';
import { element, rezeptBild } from './element.js';

// Bleibt erhalten, solange die App offen ist: Nach dem Zurückkommen von einem Rezept ist alles wie vorher.
const zustand = {
  eingabe: '',
  gewaehlteZutaten: new Set(),
  alleZutaten: false,
  auswahl: Object.fromEntries(FILTER_ARTEN.map(({ art }) => [art, new Set()])),
  sortierung: 'name',
  filterOffen: false,
};

const anzahlGewaehlt = () => Object.values(zustand.auswahl).reduce((summe, werte) => summe + werte.size, 0);

function karte(rezept) {
  const zeit = zeitText(rezept.zeit.gesamt);
  return element('li', {},
    element('a', { className: 'karte', href: `#/rezept/${rezept.id}` },
      rezeptBild(ladeBildAdresse(rezept)),
      element('h2', {}, rezept.titel),
      element('p', { className: 'neben' }, zeit !== '' && rezept.zeit.geschaetzt ? `ca. ${zeit}` : zeit)));
}

function kopf() {
  return element('header', { className: 'kopf' },
    element('h1', {}, 'Rezepte'),
    element('nav', {},
      istEingerichtet() ? element('a', { href: '#/ablegen' }, 'Ablegen') : null,
      element('a', { href: '#/einrichten' }, 'Einrichten')));
}

function suchBereich(rezepte, zutaten) {
  const feld = element('input', {
    type: 'search', id: 'suche', value: zustand.eingabe, autocomplete: 'off', enterKeyHint: 'search',
    placeholder: 'Titel oder Zutaten, z. B. feta spinat',
  });
  const filterKnopf = element('button', { type: 'button', className: 'filter-knopf' });
  const sortierung = element('select', { id: 'sortierung' },
    ...SORTIERUNGEN.map(({ wert, name }) => element('option', { value: wert, selected: wert === zustand.sortierung }, name)));
  const kacheln = element('div', { className: 'kacheln', id: 'kacheln' });
  const alleKnopf = element('button', { type: 'button', className: 'alle-zutaten' });
  const zutatenReihe = element('section', { className: 'zutaten-wahl' },
    element('div', { className: 'treffer' }, element('h2', {}, 'Was hast du da?'), alleKnopf), kacheln);
  const zufall = element('button', { type: 'button' }, 'Überrasch mich');
  const filter = element('div', { className: 'filter', id: 'filter' });
  const zuruecksetzen = element('button', { type: 'button', className: 'zuruecksetzen' }, 'Suche und Filter zurücksetzen');
  const anzahl = element('p', { className: 'neben', ariaLive: 'polite' });
  const liste = element('ul', { className: 'karten' });
  const leer = element('p', { className: 'status' }, 'Keine passenden Rezepte gefunden.');
  let gefunden = [];

  const zeichneKacheln = (liste) => {
    const fokus = kacheln.contains(document.activeElement) ? document.activeElement.dataset.zutat : null;
    kacheln.replaceChildren(...liste.map(({ zutat, name, symbol, gewaehlt, anzahl: zahl }) => {
      // Ohne Emoji steht der Anfangsbuchstabe da. Vorleseprogramme lesen nur Name und Anzahl.
      const bild = element('span', { className: symbol ? 'symbol' : 'symbol buchstabe', ariaHidden: 'true' }, symbol ?? name[0].toUpperCase());
      const knopf = element('button', { type: 'button', className: 'kachel', ariaPressed: String(gewaehlt) },
        bild, element('span', {}, name), ' ', element('small', {}, String(zahl)));
      knopf.dataset.zutat = zutat;
      knopf.addEventListener('click', () => {
        if (!zustand.gewaehlteZutaten.delete(zutat)) zustand.gewaehlteZutaten.add(zutat);
        aktualisiere();
        kacheln.scrollLeft = 0; // Gewählte stehen vorn
      });
      return knopf;
    }));
    zutatenReihe.hidden = liste.length === 0;
    kacheln.classList.toggle('alle', zustand.alleZutaten);
    alleKnopf.textContent = zustand.alleZutaten ? 'Weniger zeigen' : 'Alle zeigen';
    alleKnopf.ariaExpanded = String(zustand.alleZutaten);
    if (fokus) kacheln.querySelector(`[data-zutat="${CSS.escape(fokus)}"]`)?.focus({ preventScroll: true });
  };

  const zeichneFilter = (knoepfe) => {
    // Nach dem Neuzeichnen soll der Fokus auf demselben Knopf bleiben (wichtig für die Tastatur)
    const fokus = filter.contains(document.activeElement) ? document.activeElement.dataset.schluessel : null;
    filter.replaceChildren(...knoepfe.map(({ art, name, knoepfe: werte }) =>
      element('div', { className: 'filter-gruppe' },
        element('h3', {}, name),
        element('div', { className: 'chips' }, ...werte.map(({ wert, name: text, gewaehlt, anzahl: zahl }) => {
          const knopf = element('button', {
            type: 'button', className: 'chip', ariaPressed: String(gewaehlt), disabled: zahl === 0 && !gewaehlt,
          }, text, ' ', element('small', {}, String(zahl)));
          knopf.dataset.schluessel = `${art}:${wert}`;
          knopf.addEventListener('click', () => {
            const werteDerArt = zustand.auswahl[art];
            if (werteDerArt.has(wert)) werteDerArt.delete(wert);
            else werteDerArt.add(wert);
            aktualisiere();
          });
          return knopf;
        })))));
    if (fokus) filter.querySelector(`[data-schluessel="${CSS.escape(fokus)}"]`)?.focus();
  };

  const aktualisiere = () => {
    const ergebnis = findeRezepte(rezepte, zustand, zutaten);
    gefunden = ergebnis.rezepte;
    zeichneKacheln(ergebnis.kacheln);
    zeichneFilter(ergebnis.knoepfe);
    const gewaehlt = anzahlGewaehlt();
    filterKnopf.textContent = gewaehlt === 0 ? 'Filter' : `Filter (${gewaehlt})`;
    filterKnopf.ariaExpanded = String(zustand.filterOffen);
    filter.hidden = !zustand.filterOffen;
    zuruecksetzen.hidden = gewaehlt === 0 && zustand.gewaehlteZutaten.size === 0 && zustand.eingabe.trim() === '';
    zufall.disabled = gefunden.length === 0;
    anzahl.textContent = gefunden.length === rezepte.length
      ? `${rezepte.length} Rezepte`
      : `${gefunden.length} von ${rezepte.length} Rezepten`;
    liste.replaceChildren(...gefunden.map(karte));
    liste.hidden = gefunden.length === 0;
    leer.hidden = gefunden.length > 0;
  };

  feld.addEventListener('input', () => {
    zustand.eingabe = feld.value;
    aktualisiere();
  });
  // Eingabetaste schließt die Tastatur am Handy, damit man die Treffer sieht
  feld.addEventListener('keydown', (ereignis) => {
    if (ereignis.key === 'Enter') feld.blur();
  });
  alleKnopf.setAttribute('aria-controls', 'kacheln');
  alleKnopf.addEventListener('click', () => {
    zustand.alleZutaten = !zustand.alleZutaten;
    aktualisiere();
  });
  filterKnopf.setAttribute('aria-controls', 'filter');
  filterKnopf.addEventListener('click', () => {
    zustand.filterOffen = !zustand.filterOffen;
    aktualisiere();
  });
  sortierung.addEventListener('change', () => {
    zustand.sortierung = sortierung.value;
    aktualisiere();
  });
  zufall.addEventListener('click', () => {
    const rezept = zufaelliges(gefunden, Math.random());
    if (rezept) location.hash = `#/rezept/${rezept.id}`;
  });
  zuruecksetzen.addEventListener('click', () => {
    zustand.eingabe = '';
    feld.value = '';
    zustand.gewaehlteZutaten.clear();
    Object.values(zustand.auswahl).forEach((werte) => werte.clear());
    aktualisiere();
    filterKnopf.focus({ preventScroll: true }); // nicht ins Suchfeld, sonst springt am Handy die Tastatur auf
  });

  aktualisiere();
  return [
    element('div', { className: 'suche' },
      element('label', { className: 'unsichtbar', htmlFor: 'suche' }, 'Rezepte durchsuchen'),
      feld,
      zutatenReihe,
      element('div', { className: 'werkzeuge' },
        filterKnopf,
        element('label', { className: 'unsichtbar', htmlFor: 'sortierung' }, 'Sortieren'),
        sortierung,
        zufall),
      filter),
    element('div', { className: 'treffer' }, anzahl, zuruecksetzen),
    liste,
    leer,
  ];
}

export async function startAnsicht() {
  const [rezepte, zutaten] = await Promise.all([ladeRezepte(), ladeZutaten()]);
  return {
    titel: 'Rezepte',
    inhalt: [
      kopf(),
      istEingerichtet()
        ? ''
        : element('p', { className: 'neben' },
          'Das sind erfundene Beispiele. Deine eigenen Rezepte erscheinen, sobald du unter „Einrichten“ den Zugangsschlüssel eingibst.'),
      ...(rezepte.length === 0
        ? [element('p', { className: 'status' },
          laeuftAbgleich() ? 'Rezepte werden geladen …' : 'Noch keine Rezepte vorhanden.')]
        : suchBereich(rezepte, zutaten)),
    ],
  };
}

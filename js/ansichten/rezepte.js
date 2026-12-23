// Seite „Rezepte · Alle“: Suche, Zutaten zum Antippen, Filter als Blatt von unten, Sortieren und Kacheln.

import { gibtAuswahl, istEingerichtet, ladeRezepte, ladeZutaten, laeuftAbgleich } from '../daten.js';
import { FILTER_ARTEN, SORTIERUNGEN, findeRezepte } from '../logik/suche.js';
import { schalteZutat } from '../logik/zutaten.js';
import { oeffneBlatt } from './blatt.js';
import { element, zutatSymbol } from './element.js';
import { kachelRaster, rezepteKopf } from './karte.js';
import { symbol } from './symbole.js';

// Bleibt erhalten, solange die App offen ist: Nach dem Zurückkommen von einem Rezept ist alles wie vorher.
const zustand = {
  eingabe: '',
  gewaehlteZutaten: new Set(),
  auswahl: Object.fromEntries(FILTER_ARTEN.map(({ art }) => [art, new Set()])),
  sortierung: 'neu',
};

const anzahlGewaehlt = () => Object.values(zustand.auswahl).reduce((summe, werte) => summe + werte.size, 0);
const rezepteText = (zahl) => (zahl === 1 ? '1 Rezept' : `${zahl} Rezepte`);

/** Pille mit Text und Anzahl, für Sorten und Filter. */
function zahlPille(name, anzahl, gewaehlt) {
  return element('button', { type: 'button', className: 'pille', ariaPressed: String(gewaehlt) },
    name, element('span', { className: 'anzahl' }, ` ${anzahl}`));
}

/** Inhalt des Filterblatts: Gruppen mit Pillen, nur Werte mit Treffern. */
function filterGruppen(knoepfe, waehle) {
  return knoepfe.map(({ art, name, knoepfe: werte }) => {
    const sichtbar = werte.filter(({ anzahl, gewaehlt }) => anzahl > 0 || gewaehlt);
    if (sichtbar.length === 0) return null;
    return element('section', { className: 'filter-gruppe' },
      element('h3', {}, name),
      element('div', { className: 'pillen-umbruch' }, ...sichtbar.map(({ wert, name: text, gewaehlt, anzahl }) => {
        const knopf = zahlPille(text, anzahl, gewaehlt);
        knopf.dataset.schluessel = `${art}:${wert}`;
        knopf.addEventListener('click', () => waehle(art, wert));
        return knopf;
      })));
  }).filter(Boolean);
}

function suchBereich(rezepte, zutaten) {
  const feld = element('input', {
    type: 'search', id: 'suche', value: zustand.eingabe, autocomplete: 'off', enterKeyHint: 'search', placeholder: 'Titel oder Zutat',
  });
  const pillen = element('div', { className: 'pillen', role: 'group', ariaLabel: 'Zutaten' });
  const sorten = element('div', { className: 'sorten' });
  const filterKnopf = element('button', { type: 'button', className: 'pille filter-knopf' });
  const sortierung = element('select', { id: 'sortierung' },
    ...SORTIERUNGEN.map(({ wert, name }) => element('option', { value: wert, selected: wert === zustand.sortierung }, name)));
  const sortierKnopf = element('label', { className: 'pille sortieren' }, symbol('sortieren'), element('span', { className: 'unsichtbar' }, 'Sortieren'), sortierung);
  const zeigeSortierung = () => { sortierKnopf.dataset.wert = SORTIERUNGEN.find(({ wert }) => wert === zustand.sortierung).name; };
  const anzahl = element('p', { className: 'label treffer-zahl', ariaLive: 'polite' });
  const liste = element('div', {});
  let blatt = null;

  const ergebnis = () => findeRezepte(rezepte, zustand, zutaten);

  const fokusBleibt = (bereich, schluessel) => {
    const wert = bereich.contains(document.activeElement) ? document.activeElement.dataset[schluessel] : null;
    return () => wert && bereich.querySelector(`[data-${schluessel}="${CSS.escape(wert)}"]`)?.focus({ preventScroll: true });
  };

  const waehleZutat = (zutat) => {
    zustand.gewaehlteZutaten = schalteZutat(zustand.gewaehlteZutaten, zutat, zutaten);
    aktualisiere();
  };

  const zeichnePillen = (kacheln) => {
    const fokus = fokusBleibt(pillen, 'zutat');
    pillen.replaceChildren(...kacheln.map(({ zutat, name, symbol: emoji, gewaehlt }) => {
      const knopf = element('button', { type: 'button', className: 'pille zutat-pille', ariaPressed: String(gewaehlt) },
        zutatSymbol(emoji, name), name, gewaehlt ? symbol('schliessen') : null);
      knopf.dataset.zutat = zutat;
      knopf.addEventListener('click', () => {
        waehleZutat(zutat);
        pillen.scrollLeft = 0; // Gewählte stehen vorn
      });
      return knopf;
    }));
    pillen.hidden = kacheln.length === 0;
    fokus();
    // Gewählte Überkategorien lassen sich darunter eingrenzen: Käse → Feta
    const fokusSorten = fokusBleibt(sorten, 'zutat');
    sorten.replaceChildren(...kacheln.filter((kachel) => kachel.sorten.length > 0).map(({ name, sorten: liste }) =>
      element('div', { className: 'sorten-zeile', role: 'group', ariaLabel: `${name} eingrenzen` },
        element('span', { className: 'label' }, `${name}:`),
        ...liste.map((sorte) => {
          const knopf = zahlPille(sorte.name, sorte.anzahl, sorte.gewaehlt);
          knopf.classList.add('klein');
          knopf.dataset.zutat = sorte.zutat;
          knopf.addEventListener('click', () => waehleZutat(sorte.zutat));
          return knopf;
        }))));
    fokusSorten();
  };

  const zeichneBlatt = (knoepfe, treffer) => {
    if (!blatt) return;
    const fokus = fokusBleibt(blatt.inhalt, 'schluessel');
    blatt.inhalt.replaceChildren(...filterGruppen(knoepfe, (art, wert) => {
      const werte = zustand.auswahl[art];
      if (werte.has(wert)) werte.delete(wert);
      else werte.add(wert);
      aktualisiere();
    }));
    blatt.zeigen.textContent = `${rezepteText(treffer)} zeigen`;
    fokus();
  };

  const zuruecksetzen = () => {
    zustand.eingabe = '';
    feld.value = '';
    zustand.gewaehlteZutaten.clear();
    Object.values(zustand.auswahl).forEach((werte) => werte.clear());
    aktualisiere();
    filterKnopf.focus({ preventScroll: true }); // nicht ins Suchfeld, sonst springt am Handy die Tastatur auf
  };

  function aktualisiere() {
    const { rezepte: gefunden, knoepfe, kacheln } = ergebnis();
    zeichnePillen(kacheln);
    zeichneBlatt(knoepfe, gefunden.length);
    const gewaehlt = anzahlGewaehlt();
    filterKnopf.replaceChildren(symbol('filter'), gewaehlt === 0 ? 'Filter' : `Filter · ${gewaehlt}`);
    filterKnopf.ariaPressed = String(gewaehlt > 0);
    anzahl.textContent = rezepteText(gefunden.length);
    if (gefunden.length > 0) {
      liste.replaceChildren(kachelRaster(gefunden, zutaten));
    } else {
      const knopf = element('button', { type: 'button' }, 'Suche und Filter zurücksetzen');
      knopf.addEventListener('click', zuruecksetzen);
      const suche = zustand.eingabe.trim();
      liste.replaceChildren(element('div', { className: 'leer' },
        element('p', {}, suche === '' ? 'Nichts gefunden.' : `Nichts gefunden für „${suche}“.`), knopf));
    }
  }

  feld.addEventListener('input', () => {
    zustand.eingabe = feld.value;
    aktualisiere();
  });
  // Eingabetaste schließt die Tastatur am Handy, damit man die Treffer sieht
  feld.addEventListener('keydown', (ereignis) => {
    if (ereignis.key === 'Enter') feld.blur();
  });
  sortierung.addEventListener('change', () => {
    zustand.sortierung = sortierung.value;
    zeigeSortierung();
    aktualisiere();
  });
  filterKnopf.addEventListener('click', () => {
    const leeren = element('button', { type: 'button', className: 'text-knopf' }, 'Zurücksetzen');
    const zeigen = element('button', { type: 'button', className: 'knopf breit' });
    blatt = oeffneBlatt({ titel: 'Filter', aktion: leeren, fuss: zeigen, beiSchliessen: () => { blatt = null; filterKnopf.focus({ preventScroll: true }); } });
    blatt.zeigen = zeigen;
    leeren.addEventListener('click', () => {
      Object.values(zustand.auswahl).forEach((werte) => werte.clear());
      aktualisiere();
    });
    zeigen.addEventListener('click', blatt.schliesse);
    aktualisiere();
  });

  zeigeSortierung();
  aktualisiere();
  return [
    element('label', { className: 'suchfeld' }, symbol('suche'), element('span', { className: 'unsichtbar' }, 'Rezepte durchsuchen'), feld),
    pillen,
    sorten,
    element('div', { className: 'werkzeuge' },
      filterKnopf,
      sortierKnopf,
      anzahl),
    liste,
  ];
}

/** alle: alle Rezepte statt nur „Meine“. Ohne gewählte Person gibt es nur alle. */
export async function rezepteAnsicht({ alle = false } = {}) {
  const [alleRezepte, zutaten] = await Promise.all([ladeRezepte(), ladeZutaten()]);
  const meine = gibtAuswahl() && !alle;
  const rezepte = meine ? alleRezepte.filter(({ meins }) => meins) : alleRezepte;
  let inhalt;
  if (alleRezepte.length === 0) {
    inhalt = [element('p', { className: 'status' }, laeuftAbgleich() ? 'Rezepte werden geladen …' : 'Noch keine Rezepte vorhanden.')];
  } else if (rezepte.length === 0) {
    inhalt = [element('p', { className: 'status' }, 'Hier stehen deine Rezepte. Such dir welche unter ',
      element('a', { href: '#/alle' }, 'Alle'), ' aus und tippe dort auf „Zu meinen Rezepten“.')];
  } else {
    inhalt = suchBereich(rezepte, zutaten);
  }
  return {
    titel: 'Rezepte',
    inhalt: [
      ...rezepteKopf(meine ? 'Meine' : 'Alle', element('a', { className: 'pille', href: '#/neu' }, symbol('plus'), 'Neu')),
      istEingerichtet()
        ? null
        : element('p', { className: 'hinweis-zeile' }, 'Das sind erfundene Beispiele. ',
          element('a', { href: '#/einstellungen' }, 'Zugangsschlüssel eingeben')),
      ...inhalt,
    ].filter(Boolean),
  };
}

// Rezeptseite: Zutaten mit Portionsrechner, Schritte, Notizen und Quelle.

import { ladeBildAdresse, ladeRezept, ladeUmrechnung, ladeZutaten, setzeFavorit } from '../daten.js';
import { mengeText, schrittText, zeitText, zutatenGruppen } from '../logik/anzeige.js';
import { istSichererLink } from '../logik/pruefung.js';
import { symbolVon } from '../logik/zutaten.js';
import { rechneZutat } from '../logik/umrechnung.js';
import { element, rezeptBild, zurueckLink, zutatSymbol } from './element.js';

// Geschätzte Angaben stehen nicht in der Quelle. Sie bekommen „ca.“ und ein Schild.
export const geschaetztSchild = (angabe) => (angabe?.geschaetzt ? element('small', { className: 'geschaetzt' }, 'geschätzt') : null);
const ca = (angabe, text) => (angabe?.geschaetzt && text !== '' ? `ca. ${text}` : text);

function eckdaten(rezept) {
  const { portionen, zeit } = rezept;
  const { aktiv, gesamt } = zeit;
  const teile = [
    portionen.menge === null ? '' : ca(portionen, `${portionen.menge.toLocaleString('de-DE')} ${portionen.einheit}`),
    gesamt === null ? '' : ca(zeit, `${zeitText(gesamt)} gesamt`),
    aktiv === null || aktiv === gesamt ? '' : ca(zeit, `${zeitText(aktiv)} aktiv`),
  ];
  return element('p', { className: 'neben' }, teile.filter(Boolean).join(' · '),
    geschaetztSchild(portionen) ?? geschaetztSchild(zeit));
}

// Eine Zutatenzeile. Umgerechnete Mengen zeigen auf Antippen den Wortlaut der Quelle.
export function zutatZeile(zutat, faktor, umrechnung, zutaten) {
  const eintrag = zutaten[zutat.zutat];
  const symbol = zutatSymbol(symbolVon(zutat.zutat, zutaten), eintrag?.name ?? zutat.name);
  const ergebnis = rechneZutat(zutat, faktor, umrechnung);
  const text = mengeText(ergebnis, umrechnung.einheiten);
  const menge = text !== '' && (ergebnis.ungefaehr || zutat.geschaetzt) ? `ca. ${text}` : text;
  const name = [' ', zutat.name, geschaetztSchild(zutat)];
  if (menge === '') return element('li', {}, symbol, element('span', {}, zutat.name, geschaetztSchild(zutat)));
  if (!ergebnis.umgerechnet) return element('li', {}, symbol, element('span', {}, element('strong', {}, menge), ...name));

  const original = element('small', { className: 'original', hidden: true }, `Original: ${zutat.original}`);
  const knopf = element('button', { type: 'button', className: 'menge', ariaExpanded: 'false', title: 'Original zeigen' }, menge);
  knopf.addEventListener('click', () => {
    original.hidden = !original.hidden;
    knopf.ariaExpanded = String(!original.hidden);
  });
  return element('li', {}, symbol, element('span', {}, knopf, ...name), original);
}

// Gewählte Portionen je Rezept, solange die App offen ist. Der Kochmodus rechnet damit weiter.
const gewaehlt = new Map();

/** anzahl ist null, wenn das Rezept keine Portionen nennt. */
export function gewaehltePortionen({ id, portionen }) {
  if (portionen.menge === null) return { anzahl: null, faktor: 1 };
  const anzahl = gewaehlt.get(id) ?? portionen.menge;
  return { anzahl, faktor: anzahl / portionen.menge };
}

// − und + ändern die Portionen. Bei kleinen Mengen (z. B. 1 Springform) in halben Schritten.
function portionsRechner(rezept, beiAenderung) {
  const { id, portionen } = rezept;
  const schritt = portionen.menge < 2 ? 0.5 : 1;
  let { anzahl } = gewaehltePortionen(rezept);
  const anzeige = element('output', { ariaLive: 'polite' });
  const weniger = element('button', { type: 'button', ariaLabel: 'Weniger' }, '−');
  const mehr = element('button', { type: 'button', ariaLabel: 'Mehr' }, '+');
  const zurueck = element('button', { type: 'button', className: 'zuruecksetzen' }, 'Original');
  const zeige = () => {
    anzeige.value = `${anzahl.toLocaleString('de-DE')} ${portionen.einheit}`;
    weniger.disabled = anzahl <= schritt;
    zurueck.hidden = anzahl === portionen.menge;
    beiAenderung(anzahl / portionen.menge);
  };
  const aendere = (neu) => {
    anzahl = neu;
    if (neu === portionen.menge) gewaehlt.delete(id);
    else gewaehlt.set(id, neu);
    zeige();
  };
  weniger.addEventListener('click', () => aendere(Math.max(schritt, Math.ceil(anzahl / schritt - 1) * schritt)));
  mehr.addEventListener('click', () => aendere(Math.floor(anzahl / schritt + 1) * schritt));
  zurueck.addEventListener('click', () => aendere(portionen.menge));
  return { knoepfe: element('div', { className: 'portionen' }, weniger, anzeige, mehr, zurueck), zeige };
}

/** Alle Zutaten mit ihren Gruppen. */
export function zutatenListe(rezept, faktor, umrechnung, zutaten) {
  return element('div', { className: 'zutaten-zeilen' },
    ...zutatenGruppen(rezept.zutaten).flatMap(({ name, eintraege }) => [
      name === '' ? null : element('h3', {}, name),
      element('ul', {}, ...eintraege.map(({ zutat }) => zutatZeile(zutat, faktor, umrechnung, zutaten))),
    ].filter(Boolean)));
}

function zutatenBereich(rezept, umrechnung, zutaten) {
  const liste = element('div', {});
  const zeichne = (faktor) => liste.replaceChildren(zutatenListe(rezept, faktor, umrechnung, zutaten));

  // Ohne Portionsangabe gibt es nichts hochzurechnen, umgerechnet wird trotzdem.
  const rechner = rezept.portionen.menge === null ? null : portionsRechner(rezept, zeichne);
  if (rechner === null) zeichne(1);
  else rechner.zeige();
  return element('section', { className: 'zutaten' }, element('h2', {}, 'Zutaten'), rechner?.knoepfe ?? null, liste);
}

function schritteBereich(rezept) {
  return element('section', { className: 'schritte' },
    element('h2', {}, 'Zubereitung'),
    element('ol', {}, ...rezept.schritte.map((schritt) => element('li', {}, schrittText(schritt), geschaetztSchild(schritt)))));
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

function favoritKnopf(rezept) {
  let istFavorit = rezept.favorit;
  const knopf = element('button', { type: 'button', className: 'favorit' });
  const zeige = () => {
    knopf.textContent = istFavorit ? '❤️ Favorit' : '🤍 Favorit';
    knopf.ariaPressed = String(istFavorit);
  };
  knopf.addEventListener('click', () => {
    if (setzeFavorit(rezept.id, !istFavorit)) istFavorit = !istFavorit;
    zeige();
  });
  zeige();
  return knopf;
}

/** zurueck: Link zur Startseite oder zu der Sammlung, aus der man kam. */
export async function rezeptAnsicht(id, zurueck = zurueckLink()) {
  const [rezept, umrechnung, zutaten] = await Promise.all([ladeRezept(id), ladeUmrechnung(), ladeZutaten()]);
  if (!rezept) {
    return {
      titel: 'Nicht gefunden',
      inhalt: [zurueck, element('h1', {}, 'Dieses Rezept gibt es nicht.')],
    };
  }
  const tags = Object.values(rezept.tags).flat();
  return {
    titel: rezept.titel,
    inhalt: [
      zurueck,
      element('article', { className: 'rezept' },
        element('header', {},
          rezeptBild(ladeBildAdresse(rezept)),
          element('div', {},
            element('h1', {}, rezept.titel),
            rezept.beschreibung === '' ? null : element('p', {}, rezept.beschreibung),
            eckdaten(rezept),
            element('div', { className: 'aktionen' },
              element('a', { className: 'knopf wichtig', href: `#/kochen/${rezept.id}` }, '👩‍🍳 Kochmodus'),
              favoritKnopf(rezept)),
            tags.length === 0
              ? null
              : element('ul', { className: 'tags' }, ...tags.map((tag) => element('li', {}, tag))))),
        hinweisBereich(rezept),
        element('div', { className: 'spalten' },
          zutatenBereich(rezept, umrechnung, zutaten),
          schritteBereich(rezept)),
        notizenBereich(rezept),
        quelleZeile(rezept.quelle)),
    ],
  };
}

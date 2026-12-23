// Rezeptseite: großes Bild, Eckdaten, Zutaten mit Portionsrechner, Schritte mit Timer, Notizen und Quelle.

import {
  gibtAuswahl, gibtFavoriten, istEingerichtet, ladeBildAdresse, ladeRezept, ladeUmrechnung, ladeZutaten, setzeAuswahl,
  setzeFavorit,
} from '../daten.js';
import { kurzTitel, mengeText, restText, schrittText, zeitText, zutatenGruppen } from '../logik/anzeige.js';
import { istSichererLink } from '../logik/pruefung.js';
import { restVon, timerVon } from '../logik/timer.js';
import { rechneZutat } from '../logik/umrechnung.js';
import { hauptSymbol, symbolVon } from '../logik/zutaten.js';
import { aufDieListe } from './einkauf.js';
import { element, rezeptBild, zutatSymbol } from './element.js';
import { symbol } from './symbole.js';
import { beobachteTimer, starteTimer } from './timer.js';

// Geschätzte Angaben stehen nicht in der Quelle. Sie bekommen „ca.“ und ein Schild.
export const geschaetztSchild = (angabe) => (angabe?.geschaetzt ? element('small', { className: 'geschaetzt' }, 'geschätzt') : null);
const ca = (angabe, text) => (angabe?.geschaetzt && text !== '' ? `ca. ${text}` : text);

const QUELLEN = { instagram: 'Instagram', chefkoch: 'Chefkoch', kptncook: 'KptnCook', tiktok: 'TikTok', youtube: 'YouTube' };

function eckdaten({ portionen, zeit }) {
  const zelle = (wert, name) => element('div', {}, element('strong', {}, wert), element('span', { className: 'label' }, name));
  const zellen = [
    zeit.gesamt === null ? null : zelle(ca(zeit, zeitText(zeit.gesamt)), 'gesamt'),
    zeit.aktiv === null || zeit.aktiv === zeit.gesamt ? null : zelle(ca(zeit, zeitText(zeit.aktiv)), 'aktiv'),
    portionen.menge === null ? null : zelle(ca(portionen, portionen.menge.toLocaleString('de-DE')), portionen.einheit),
  ].filter(Boolean);
  if (zellen.length === 0) return null;
  return element('div', { className: 'eckdaten' }, ...zellen);
}

// Eine Zutatenzeile: Emoji, Menge, Name. Umgerechnete Mengen zeigen auf Antippen den Wortlaut der Quelle.
export function zutatZeile(zutat, faktor, umrechnung, zutaten) {
  const eintrag = zutaten[zutat.zutat];
  const emoji = zutatSymbol(symbolVon(zutat.zutat, zutaten), eintrag?.name ?? zutat.name);
  const ergebnis = rechneZutat(zutat, faktor, umrechnung);
  const text = mengeText(ergebnis, umrechnung.einheiten);
  const menge = text !== '' && (ergebnis.ungefaehr || zutat.geschaetzt) ? `ca. ${text}` : text;
  const name = element('span', { className: 'zutat-name' }, zutat.name, geschaetztSchild(zutat));
  if (!ergebnis.umgerechnet) return element('li', {}, emoji, element('strong', { className: 'menge' }, menge), name);

  const original = element('small', { className: 'original', hidden: true }, `Original: ${zutat.original}`);
  const knopf = element('button', { type: 'button', className: 'menge', ariaExpanded: 'false', title: 'Original zeigen' }, menge);
  knopf.addEventListener('click', () => {
    original.hidden = !original.hidden;
    knopf.ariaExpanded = String(!original.hidden);
  });
  return element('li', {}, emoji, knopf, name, original);
}

// Gewählte Portionen je Rezept, solange die App offen ist. Der Kochmodus übernimmt sie beim Start.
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
  const weniger = element('button', { type: 'button', ariaLabel: 'Weniger Portionen' }, '−');
  const mehr = element('button', { type: 'button', ariaLabel: 'Mehr Portionen' }, '+');
  const zeige = () => {
    anzeige.value = `${anzahl.toLocaleString('de-DE')} ${portionen.einheit}`;
    weniger.disabled = anzahl <= schritt;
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
  return { knoepfe: element('div', { className: 'portionen' }, weniger, anzeige, mehr), zeige };
}

/** Alle Zutaten mit ihren Gruppen. */
export function zutatenListe(rezept, faktor, umrechnung, zutaten) {
  return element('div', { className: 'zutaten-zeilen' },
    ...zutatenGruppen(rezept.zutaten).flatMap(({ name, eintraege }) => [
      name === '' ? null : element('h3', {}, name),
      element('ul', {}, ...eintraege.map(({ zutat }) => zutatZeile(zutat, faktor, umrechnung, zutaten))),
    ].filter(Boolean)));
}

/** beiAenderung(faktor) zeichnet, was sonst noch von den Portionen abhängt (die Mengen in den Schritten). */
function zutatenBereich(rezept, umrechnung, zutaten, beiAenderung) {
  const liste = element('div', {});
  const fussnote = element('p', { className: 'fussnote' }, '„ca.“ heißt umgerechnet. Antippen zeigt die Angabe der Quelle.');
  const zeichne = (faktor) => {
    liste.replaceChildren(zutatenListe(rezept, faktor, umrechnung, zutaten));
    fussnote.hidden = !liste.querySelector('button.menge');
    beiAenderung(faktor);
  };
  // Ohne Portionsangabe gibt es nichts hochzurechnen, umgerechnet wird trotzdem.
  const rechner = rezept.portionen.menge === null ? null : portionsRechner(rezept, zeichne);
  if (rechner === null) zeichne(1);
  else rechner.zeige();
  return element('section', { className: 'zutaten' },
    element('header', { className: 'abschnitt-kopf' }, element('h2', {}, 'Zutaten'), rechner?.knoepfe ?? null),
    liste, fussnote);
}

/** Knopf „Timer 15 Min.“, zeigt die Restzeit, solange der Timer läuft. */
export function timerKnopf(rezept, nummer) {
  const { minuten } = rezept.schritte[nummer];
  const beschriftung = element('span', {});
  const knopf = element('button', { type: 'button', className: 'pille klein timer-knopf' }, symbol('uhr'), beschriftung);
  knopf.addEventListener('click', () => starteTimer({
    rezept: rezept.id, schritt: nummer, name: `${kurzTitel(rezept.titel)} · Schritt ${nummer + 1}`, minuten,
  }));
  beobachteTimer((timer, jetzt) => {
    if (!knopf.isConnected && beschriftung.textContent !== '') return false;
    const laufend = timerVon(timer, rezept.id, nummer);
    const text = laufend ? `Timer läuft · ${restText(restVon(laufend, jetzt))}` : `Timer ${zeitText(minuten)}`;
    if (beschriftung.textContent !== text) beschriftung.textContent = text;
    return true;
  });
  return knopf;
}

/** Die Schritte mit Mengen für die gewählten Portionen. zeichne(faktor) rechnet sie neu. */
function schritteBereich(rezept, umrechnung) {
  const liste = element('ol', {});
  const zeichne = (faktor) => liste.replaceChildren(...rezept.schritte.map((schritt, nummer) => element('li', {},
    element('span', { className: 'schritt-nummer', ariaHidden: 'true' }, String(nummer + 1)),
    element('div', {},
      element('p', {}, schrittText(schritt, { faktor, umrechnung }), geschaetztSchild(schritt)),
      schritt.minuten === null ? null : timerKnopf(rezept, nummer)))));
  return { bereich: element('section', { className: 'schritte' }, element('h2', {}, 'Zubereitung'), liste), zeichne };
}

function hinweisBereich(rezept) {
  if (rezept.pruefen.length === 0) return null;
  return element('section', { className: 'pruefen' },
    symbol('hinweis'),
    element('div', {},
      element('h2', {}, 'Bitte prüfen'),
      element('ul', {}, ...rezept.pruefen.map((punkt) => element('li', {}, punkt)))));
}

function notizenBereich(rezept) {
  if (rezept.notizen === '') return null;
  return element('section', { className: 'notizen' }, element('h2', {}, 'Notizen'), element('p', {}, rezept.notizen));
}

function quelleZeile({ typ, name, url }) {
  // Eigene Rezepte ohne Angabe: keine Zeile
  if (typ === 'eigenes' && name === '' && url === '') return null;
  const ort = QUELLEN[typ] ?? '';
  const text = name && ort ? `${name} auf ${ort}` : name || ort || (typ === 'eigenes' ? 'Link' : typ);
  return element('p', { className: 'quelle' }, 'Quelle: ',
    istSichererLink(url) ? element('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text) : text);
}

function favoritKnopf(rezept) {
  let istFavorit = rezept.favorit;
  const knopf = element('button', { type: 'button', className: 'rund', ariaLabel: 'Favorit' });
  const zeige = () => {
    knopf.replaceChildren(symbol('herz', { gefuellt: istFavorit }));
    knopf.ariaPressed = String(istFavorit);
  };
  knopf.addEventListener('click', () => {
    if (setzeFavorit(rezept.id, !istFavorit)) istFavorit = !istFavorit;
    zeige();
  });
  zeige();
  return knopf;
}

/** „Zu meinen Rezepten“: nimmt das Rezept in die eigene Auswahl auf oder wieder heraus. */
function meineKnopf(rezept) {
  let istMeins = rezept.meins;
  const knopf = element('button', { type: 'button', className: 'pille meine-knopf' });
  const zeige = () => {
    knopf.replaceChildren(symbol(istMeins ? 'haken' : 'plus'), istMeins ? 'In meinen Rezepten' : 'Zu meinen Rezepten');
    knopf.ariaPressed = String(istMeins);
  };
  knopf.addEventListener('click', () => {
    if (setzeAuswahl(rezept.id, !istMeins)) istMeins = !istMeins;
    zeige();
  });
  zeige();
  return knopf;
}

function korbKnopf(rezept) {
  const knopf = element('button', { type: 'button', className: 'rund korb', ariaLabel: 'Auf die Einkaufsliste' }, symbol('einkauf'));
  knopf.addEventListener('click', () => aufDieListe(rezept, gewaehltePortionen(rezept)));
  return knopf;
}

/** zurueck: Adresse der Seite, aus der man kam (Rezepte, eine Sammlung oder Start). */
export async function rezeptAnsicht(id, zurueck = '#/rezepte') {
  const [rezept, umrechnung, zutaten] = await Promise.all([ladeRezept(id), ladeUmrechnung(), ladeZutaten()]);
  const zurueckKnopf = element('a', { className: 'rund', href: zurueck, ariaLabel: 'Zurück' }, symbol('zurueck'));
  if (!rezept) {
    return { titel: 'Nicht gefunden', inhalt: [zurueckKnopf, element('h1', {}, 'Dieses Rezept gibt es nicht.')] };
  }
  const art = [...(rezept.tags.gericht ?? []), ...(rezept.tags.ernaehrung ?? [])];
  const schritte = schritteBereich(rezept, umrechnung);
  return {
    titel: rezept.titel,
    inhalt: [
      element('div', { className: 'rezept-bild' },
        rezeptBild(ladeBildAdresse(rezept), hauptSymbol(rezept, zutaten)),
        element('div', { className: 'bild-knoepfe' }, zurueckKnopf,
          element('div', { className: 'bild-knoepfe-rechts' },
            istEingerichtet()
              ? element('a', { className: 'rund', href: `#/bearbeiten/${rezept.id}`, ariaLabel: 'Bearbeiten' }, symbol('stift'))
              : null,
            gibtFavoriten() ? favoritKnopf(rezept) : null))),
      element('article', { className: 'rezept' },
        element('header', {},
          art.length === 0 ? null : element('p', { className: 'label art' }, art.join(' · ')),
          element('h1', {}, rezept.titel),
          rezept.beschreibung === '' ? null : element('p', { className: 'beschreibung' }, rezept.beschreibung),
          eckdaten(rezept),
          geschaetztSchild(rezept.portionen) ?? geschaetztSchild(rezept.zeit)),
        element('div', { className: 'aktionen' },
          element('a', { className: 'knopf', href: `#/kochen/${rezept.id}` }, symbol('kochen'), 'Kochen starten'),
          korbKnopf(rezept)),
        gibtAuswahl() ? meineKnopf(rezept) : null,
        hinweisBereich(rezept),
        zutatenBereich(rezept, umrechnung, zutaten, schritte.zeichne),
        schritte.bereich,
        notizenBereich(rezept),
        quelleZeile(rezept.quelle)),
    ],
  };
}

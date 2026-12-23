// „Rezepte · Sammlungen“ und die Seite einer einzelnen Sammlung.

import {
  gibtFavoriten, ladeBildAdresse, ladeLieblinge, ladeRezepte, ladeSammlungen, ladeZutaten, laeuftAbgleich,
} from '../daten.js';
import { bildeSammlungen } from '../logik/sammlungen.js';
import { hauptSymbol } from '../logik/zutaten.js';
import { element, rezeptBild } from './element.js';
import { kachelRaster, rezepteKopf } from './karte.js';
import { symbol } from './symbole.js';

const FAVORITEN = 'Favoriten';
const anzahlText = (zahl) => (zahl === 1 ? '1 Rezept' : `${zahl} Rezepte`);

/**
 * Alle Sammlungen: „Favoriten“ immer zuerst, auch wenn sie leer ist (außer es ist niemand gewählt),
 * dann die Favoriten der anderen („Annas Lieblinge“), dann die aus daten/sammlungen.json.
 */
export async function ladeAlleSammlungen() {
  const [rezepte, definitionen, zutaten, lieblinge] = await Promise.all([
    ladeRezepte(), ladeSammlungen(), ladeZutaten(), ladeLieblinge().catch(() => [])]);
  const favoriten = { name: FAVORITEN, symbol: '❤️', rezepte: rezepte.filter(({ favorit }) => favorit).map(({ id }) => id) };
  const vergeben = new Set([FAVORITEN, ...lieblinge.map(({ name }) => name)]);
  const andere = (Array.isArray(definitionen) ? definitionen : []).filter(({ name }) => !vergeben.has(name));
  const sammlungen = bildeSammlungen(rezepte, [favoriten, ...lieblinge, ...andere], zutaten);
  if (gibtFavoriten() && sammlungen[0]?.name !== FAVORITEN) {
    sammlungen.unshift({ name: FAVORITEN, symbol: '❤️', zeitraum: null, automatisch: false, rezepte: [], titelrezept: null });
  }
  return gibtFavoriten() ? sammlungen : sammlungen.filter(({ name }) => name !== FAVORITEN);
}

function sammlungsKachel(sammlung, zutaten) {
  const { name, symbol: emoji, rezepte, titelrezept, automatisch } = sammlung;
  // Favoriten zeigen das Herz, die anderen das Foto des ersten Rezepts
  const bild = name === FAVORITEN || !titelrezept
    ? rezeptBild(Promise.resolve(null), emoji ?? '🍽️')
    : rezeptBild(ladeBildAdresse(titelrezept), emoji ?? hauptSymbol(titelrezept, zutaten), { spaeter: true });
  return element('li', {},
    element('a', { className: 'rezept-kachel', href: `#/sammlung/${encodeURIComponent(name)}` },
      bild,
      element('h2', {}, name),
      element('p', { className: 'merkmale' }, automatisch ? `${rezepte.length} · automatisch` : anzahlText(rezepte.length))));
}

export async function sammlungenAnsicht() {
  const [sammlungen, zutaten] = await Promise.all([ladeAlleSammlungen(), ladeZutaten()]);
  const nurFavoriten = sammlungen.length <= 1 && laeuftAbgleich();
  return {
    titel: 'Sammlungen',
    inhalt: [
      ...rezepteKopf('Sammlungen', null),
      element('ul', { className: 'raster' }, ...sammlungen.map((sammlung) => sammlungsKachel(sammlung, zutaten))),
      nurFavoriten ? element('p', { className: 'status' }, 'Sammlungen werden geladen …') : null,
    ].filter(Boolean),
  };
}

export async function sammlungAnsicht(name) {
  const [sammlungen, zutaten] = await Promise.all([ladeAlleSammlungen(), ladeZutaten()]);
  const sammlung = sammlungen.find((eintrag) => eintrag.name === name);
  const zurueck = element('a', { className: 'zurueck', href: '#/sammlungen' }, symbol('zurueck'), 'Sammlungen');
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
      element('h1', {}, sammlung.name),
      element('p', { className: 'label' }, sammlung.automatisch ? `${anzahlText(sammlung.rezepte.length)} · automatisch` : anzahlText(sammlung.rezepte.length)),
      sammlung.rezepte.length === 0
        ? element('p', { className: 'status' }, 'Tippe auf das Herz eines Rezepts, um es hier zu sammeln.')
        : kachelRaster(sammlung.rezepte, zutaten),
    ],
  };
}

// Leiste mit den vier Bereichen. Sie liegt außerhalb der Ansichten und bleibt beim Seitenwechsel stehen.
// Am Handy unten, ab 900 px Breite als schmale Spalte links (siehe stil.css).

import { element } from './element.js';
import { symbol } from './symbole.js';

const BEREICHE = [
  { bereich: 'start', name: 'Start', ziel: '#/' },
  { bereich: 'rezepte', name: 'Rezepte', ziel: '#/rezepte' },
  { bereich: 'kochen', name: 'Kochen', ziel: '#/kochen' },
  { bereich: 'einkauf', name: 'Einkauf', ziel: '#/einkauf' },
];

/** Zu welchem Bereich eine Adresse gehört, z. B. ein Rezept zu „Rezepte“. */
export function bereichVon(adresse) {
  if (/^#\/(rezepte|alle$|sammlungen|sammlung\/|rezept\/|ablegen|neu|bearbeiten\/)/.test(adresse)) return 'rezepte';
  if (adresse.startsWith('#/kochen')) return 'kochen';
  if (adresse.startsWith('#/einkauf')) return 'einkauf';
  return 'start';
}

const leiste = document.querySelector('#leiste');
const zaehler = element('span', { className: 'zaehler', hidden: true });
const links = BEREICHE.map(({ bereich, name, ziel }) => {
  const link = element('a', { href: ziel }, symbol(bereich), element('span', {}, name));
  link.dataset.bereich = bereich;
  return link;
});
links[2].append(zaehler);
leiste.replaceChildren(...links);

/**
 * Markiert den aktiven Bereich und zeigt am Kochen-Symbol, wie viele Rezepte laufen.
 * vollbild: Leiste und Timer-Streifen ausblenden (Kochmodus, Blätter von unten).
 */
export function aktualisiereRahmen({ adresse = location.hash, laufend = 0, vollbild = null } = {}) {
  const aktiv = bereichVon(adresse);
  for (const link of links) {
    if (link.dataset.bereich === aktiv) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  zaehler.hidden = laufend === 0;
  zaehler.textContent = laufend === 0 ? '' : String(laufend);
  links[2].ariaLabel = laufend === 0 ? 'Kochen' : `Kochen, ${laufend === 1 ? '1 Rezept läuft' : `${laufend} Rezepte laufen`}`;
  if (vollbild !== null) document.body.classList.toggle('vollbild', vollbild);
}

// Kochmodus: ein Schritt pro Seite in großer Schrift, der Bildschirm bleibt an.

import { halteBildschirmAn } from '../bildschirm.js';
import { ladeRezept, ladeUmrechnung, ladeZutaten } from '../daten.js';
import { schrittText, zeitText } from '../logik/anzeige.js';
import { zutatenImSchritt } from '../logik/schrittzutaten.js';
import { element, zurueckLink } from './element.js';
import { geschaetztSchild, gewaehltePortionen, zutatenListe, zutatZeile } from './rezept.js';
import { starteTimer } from './timer.js';

// Merkt sich den Schritt, falls man zwischendurch ins Rezept schaut oder ein Abgleich neu zeichnet.
let stand = { id: null, nummer: 0 };

export async function kochenAnsicht(id) {
  const [rezept, umrechnung, zutaten] = await Promise.all([ladeRezept(id), ladeUmrechnung(), ladeZutaten()]);
  if (!rezept) {
    return { titel: 'Nicht gefunden', inhalt: [zurueckLink(), element('h1', {}, 'Dieses Rezept gibt es nicht.')] };
  }
  if (stand.id !== id) stand = { id, nummer: 0 };
  const { schritte } = rezept;
  stand.nummer = Math.min(stand.nummer, schritte.length - 1);
  const { anzahl, faktor } = gewaehltePortionen(rezept);

  const zaehler = element('h2', {});
  const balken = element('progress', { max: schritte.length, ariaHidden: 'true' });
  const anleitung = element('p', { className: 'anleitung' });
  const timerPlatz = element('div', {});
  const passende = element('ul', { className: 'zutaten-zeilen' });
  const zurueck = element('button', { type: 'button' }, 'Zurück');
  const weiter = element('button', { type: 'button', className: 'wichtig' });
  const bildschirm = element('p', { className: 'neben' });
  const ansage = element('div', { className: 'koch-schritt', ariaLive: 'polite' }, zaehler, anleitung);

  const zeichne = () => {
    const schritt = schritte[stand.nummer];
    const text = schrittText(schritt);
    zaehler.textContent = `Schritt ${stand.nummer + 1} von ${schritte.length}`;
    balken.value = stand.nummer + 1;
    anleitung.replaceChildren(text, geschaetztSchild(schritt) ?? '');
    timerPlatz.replaceChildren();
    if (schritt.minuten !== null) {
      const knopf = element('button', { type: 'button', className: 'timer-start' }, `⏱️ Timer: ${zeitText(schritt.minuten)}`);
      const name = `${rezept.titel} · Schritt ${stand.nummer + 1}`;
      const nummer = stand.nummer;
      knopf.addEventListener('click', () => starteTimer({ rezept: id, schritt: nummer, name, minuten: schritt.minuten }));
      timerPlatz.append(knopf);
    }
    const genannt = zutatenImSchritt(text, rezept.zutaten, zutaten);
    passende.replaceChildren(...genannt.map((zutat) => zutatZeile(zutat, faktor, umrechnung, zutaten)));
    passende.hidden = genannt.length === 0;
    zurueck.disabled = stand.nummer === 0;
    weiter.textContent = stand.nummer === schritte.length - 1 ? 'Fertig' : 'Weiter';
  };

  zurueck.addEventListener('click', () => {
    stand.nummer -= 1;
    zeichne();
    window.scrollTo(0, 0);
  });
  weiter.addEventListener('click', () => {
    if (stand.nummer === schritte.length - 1) {
      stand = { id: null, nummer: 0 };
      location.hash = `#/rezept/${id}`;
      return;
    }
    stand.nummer += 1;
    zeichne();
    window.scrollTo(0, 0);
  });

  zeichne();
  halteBildschirmAn((bleibtAn) => {
    bildschirm.textContent = bleibtAn
      ? '☀️ Der Bildschirm bleibt an.'
      : 'Dein Gerät lässt den Bildschirm gerade nicht dauerhaft an. Schalte den Stromsparmodus aus oder stelle die automatische Sperre länger ein.';
  });

  return {
    titel: `Kochen: ${rezept.titel}`,
    kochmodus: true,
    inhalt: [
      zurueckLink(`#/rezept/${id}`, 'Kochmodus beenden'),
      element('article', { className: 'kochen' },
        element('h1', {}, rezept.titel),
        balken, ansage, timerPlatz, passende,
        element('details', {},
          element('summary', {}, anzahl === null ? 'Alle Zutaten' : `Alle Zutaten (${anzahl.toLocaleString('de-DE')} ${rezept.portionen.einheit})`),
          zutatenListe(rezept, faktor, umrechnung, zutaten)),
        bildschirm,
        element('div', { className: 'koch-knoepfe' }, zurueck, weiter)),
    ],
  };
}

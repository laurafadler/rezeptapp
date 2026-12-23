// Bereich „Kochen“: Übersicht „Am Herd“ mit allen laufenden Rezepten und der Kochmodus.
// Was läuft, steht im Kochstand (daten.js), damit nach einem Neuladen alles weiterläuft.

import { halteBildschirmAn } from '../bildschirm.js';
import { ladeBildAdresse, ladeKochstand, ladeRezept, ladeRezepte, ladeUmrechnung, ladeZutaten, speichereKochstand } from '../daten.js';
import { kurzTitel, restText, schrittText } from '../logik/anzeige.js';
import { beendeRezept, setzeSchritt, starteRezept, stichwort, tagText, wannText } from '../logik/kochstand.js';
import { zutatenImSchritt } from '../logik/schrittzutaten.js';
import { istFertig, istPausiert, restVon, timerVon } from '../logik/timer.js';
import { hauptSymbol } from '../logik/zutaten.js';
import { oeffneBlatt } from './blatt.js';
import { element, rezeptBild } from './element.js';
import { geschaetztSchild, gewaehltePortionen, timerKnopf, zutatenListe, zutatZeile } from './rezept.js';
import { symbol } from './symbole.js';
import {
  beendeTimer, beendeTimerVon, beobachteTimer, pausiereTimer, setzeTimerFort, verlaengereTimer,
} from './timer.js';

const aendereKochstand = (wie) => {
  const neu = wie(ladeKochstand());
  speichereKochstand(neu);
  return neu;
};

/** Fortschritt als Segmente, erledigte und der aktuelle Schritt gefüllt. */
const segmente = (anzahl, aktuell) => element('div', { className: 'segmente', ariaHidden: 'true' },
  ...Array.from({ length: anzahl }, (_, i) => element('span', { className: i <= aktuell ? 'erledigt' : '' })));

const schrittZeile = (rezept, schritt) => {
  const wort = stichwort(rezept.schritte[schritt]?.text ?? '');
  return `Schritt ${schritt + 1} von ${rezept.schritte.length}${wort ? ` · ${wort}` : ''}`;
};

/** Laufende Rezepte mit ihren Daten. Rezepte, die es nicht mehr gibt, fallen weg. */
async function laufendeRezepte() {
  const rezepte = await ladeRezepte();
  return ladeKochstand().laufend
    .map((eintrag) => ({ ...eintrag, rezept: rezepte.find(({ id }) => id === eintrag.id) }))
    .filter(({ rezept }) => rezept)
    .map((eintrag) => ({ ...eintrag, schritt: Math.min(eintrag.schritt, eintrag.rezept.schritte.length - 1) }));
}

// ---------- Übersicht „Am Herd“ ----------

/** Pille mit der Restzeit des Timers, der für dieses Rezept als nächstes klingelt. */
function timerPille(rezept) {
  const text = element('span', {});
  const pille = element('a', { className: 'pille timer-pille', href: `#/kochen/${rezept.id}`, hidden: true }, symbol('uhr'), text);
  beobachteTimer((timer, jetzt) => {
    if (!pille.isConnected && text.textContent !== '') return false;
    const eigene = timer.filter((eintrag) => eintrag.rezept === rezept.id).sort((a, b) => restVon(a, jetzt) - restVon(b, jetzt));
    pille.hidden = eigene.length === 0;
    const neu = eigene.length === 0 ? '–' : istFertig(eigene[0], jetzt) ? 'fertig!' : restText(restVon(eigene[0], jetzt));
    if (text.textContent !== neu) text.textContent = neu;
    return true;
  });
  return pille;
}

function herdKarte({ rezept, schritt }, zutaten, neuZeichnen) {
  const beenden = element('button', { type: 'button' }, 'Beenden');
  beenden.addEventListener('click', () => {
    aendereKochstand((stand) => beendeRezept(stand, rezept.id));
    beendeTimerVon(rezept.id);
    neuZeichnen();
  });
  return element('article', { className: 'herd-karte' },
    element('div', { className: 'herd-kopf' },
      rezeptBild(ladeBildAdresse(rezept), hauptSymbol(rezept, zutaten)),
      element('div', {},
        element('h2', {}, rezept.titel),
        element('p', { className: 'merkmale' }, schrittZeile(rezept, schritt)))),
    segmente(rezept.schritte.length, schritt),
    element('div', { className: 'herd-knoepfe' },
      timerPille(rezept),
      beenden,
      element('a', { className: 'knopf', href: `#/kochen/${rezept.id}` }, 'Weiter kochen', symbol('pfeil'))));
}

async function zuletztGekocht() {
  const rezepte = await ladeRezepte();
  const heute = new Date();
  const zeilen = ladeKochstand().zuletzt
    .map(({ id, datum }) => ({ rezept: rezepte.find((eintrag) => eintrag.id === id), datum }))
    .filter(({ rezept }) => rezept)
    .map(({ rezept, datum }) => element('li', {},
      element('a', { href: `#/rezept/${rezept.id}` }, element('span', {}, rezept.titel), element('span', { className: 'wann' }, wannText(datum, heute)))));
  if (zeilen.length === 0) return null;
  return element('section', { className: 'zuletzt' }, element('h3', {}, 'Zuletzt gekocht'), element('ul', {}, ...zeilen));
}

/** neuZeichnen: zeichnet die Seite neu, z. B. nach „Beenden“. */
export async function kochenUebersicht(neuZeichnen) {
  const [laufend, zutaten, zuletzt] = await Promise.all([laufendeRezepte(), ladeZutaten(), zuletztGekocht()]);
  const anzahl = laufend.length;
  return {
    titel: 'Am Herd',
    inhalt: [
      element('header', { className: 'herd-titel' },
        element('p', { className: 'label' }, anzahl === 0 ? 'Kochen' : anzahl === 1 ? '1 Rezept läuft' : `${anzahl} Rezepte laufen`),
        element('h1', {}, 'Am Herd')),
      ...(anzahl === 0
        ? [element('p', { className: 'status' }, 'Gerade ist nichts am Herd.')]
        : laufend.map((eintrag) => herdKarte(eintrag, zutaten, neuZeichnen))),
      zuletzt,
      anzahl === 0 ? element('a', { className: 'knopf', href: '#/rezepte' }, 'Rezept aussuchen') : null,
    ].filter(Boolean),
  };
}

// ---------- Kochmodus ----------

/** Timer des Schritts: Knopf zum Starten, laufend ein grüner Kasten mit Pause und +1 Min. */
function timerBereich(rezept, nummer) {
  const platz = element('div', { className: 'timer-platz' });
  const gross = element('strong', { className: 'timer-zeit' });
  const titel = element('p', { className: 'label' });
  const pause = element('button', { type: 'button' });
  const plus = element('button', { type: 'button', className: 'hell' }, '+1 Min.');
  const kasten = element('div', { className: 'timer-kasten', role: 'timer' },
    element('div', {}, titel, gross), element('div', { className: 'timer-knoepfe' }, pause, plus));
  let startKnopf = null;
  let aktuell = null;

  pause.addEventListener('click', () => {
    if (!aktuell) return;
    if (istFertig(aktuell, Date.now())) beendeTimer(aktuell.id);
    else if (istPausiert(aktuell)) setzeTimerFort(aktuell.id);
    else pausiereTimer(aktuell.id);
  });
  plus.addEventListener('click', () => aktuell && verlaengereTimer(aktuell.id));

  beobachteTimer((timer, jetzt) => {
    if (!platz.isConnected && platz.childElementCount > 0) return false;
    aktuell = timerVon(timer, rezept.id, nummer);
    if (!aktuell && (startKnopf === null || platz.firstChild !== startKnopf)) {
      // Jedes Mal ein neuer Knopf, damit er nach einem beendeten Timer wieder die Dauer zeigt
      startKnopf = timerKnopf(rezept, nummer);
      startKnopf.classList.remove('klein');
      platz.replaceChildren(startKnopf);
    }
    if (aktuell && platz.firstChild !== kasten) platz.replaceChildren(kasten);
    if (aktuell) {
      const fertig = istFertig(aktuell, jetzt);
      const angaben = [
        [titel, fertig ? 'Timer fertig' : istPausiert(aktuell) ? 'Timer pausiert' : 'Timer läuft'],
        [gross, restText(restVon(aktuell, jetzt))],
        [pause, fertig ? 'OK' : istPausiert(aktuell) ? 'Weiter' : 'Pause'],
      ];
      for (const [knoten, text] of angaben) if (knoten.textContent !== text) knoten.textContent = text;
      kasten.classList.toggle('fertig', fertig);
    }
    return true;
  });
  return platz;
}

/** Wischen nach links oder rechts blättert. */
function beiWischen(flaeche, weiter) {
  let start = null;
  flaeche.addEventListener('pointerdown', (ereignis) => { start = ereignis; });
  flaeche.addEventListener('pointercancel', () => { start = null; });
  flaeche.addEventListener('pointerup', (ereignis) => {
    if (!start) return;
    const dx = ereignis.clientX - start.clientX;
    const dy = ereignis.clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) setTimeout(() => weiter(dx < 0 ? 1 : -1));
  });
}

export async function kochmodusAnsicht(id) {
  const [rezept, umrechnung, zutaten] = await Promise.all([ladeRezept(id), ladeUmrechnung(), ladeZutaten()]);
  if (!rezept) {
    return {
      titel: 'Nicht gefunden',
      inhalt: [element('a', { className: 'zurueck', href: '#/kochen' }, symbol('zurueck'), 'Übersicht'), element('h1', {}, 'Dieses Rezept gibt es nicht.')],
    };
  }
  // „Kochen starten“ nimmt das Rezept mit den gerade gewählten Portionen auf
  aendereKochstand((stand) => starteRezept(stand, id, gewaehltePortionen(rezept).anzahl));
  const laufend = await laufendeRezepte();
  const eigener = laufend.find((eintrag) => eintrag.id === id);
  const { schritte, portionen } = rezept;
  const anzahl = eigener.portionen ?? portionen.menge;
  const faktor = portionen.menge === null || anzahl === null ? 1 : anzahl / portionen.menge;
  let nummer = eigener.schritt;

  const fortschritt = element('div', {});
  const zaehler = element('p', { className: 'label' });
  const text = element('p', { className: 'koch-text' });
  const passende = element('ul', { className: 'zutaten-zeilen' });
  const fuerSchritt = element('section', { className: 'fuer-schritt' }, element('h2', { className: 'label' }, 'Für diesen Schritt'), passende);
  const timerPlatz = element('div', {});
  const zurueck = element('button', { type: 'button' }, 'Zurück');
  const weiter = element('button', { type: 'button', className: 'wichtig' });
  const bildschirm = element('p', { className: 'bildschirm-hinweis' });

  const zeichne = () => {
    const schritt = schritte[nummer];
    const inhalt = schrittText(schritt, { faktor, umrechnung });
    fortschritt.replaceChildren(segmente(schritte.length, nummer));
    zaehler.textContent = `Schritt ${nummer + 1} von ${schritte.length}`;
    text.replaceChildren(inhalt, geschaetztSchild(schritt) ?? '');
    const genannt = zutatenImSchritt(inhalt, rezept.zutaten, zutaten);
    passende.replaceChildren(...genannt.map((zutat) => zutatZeile(zutat, faktor, umrechnung, zutaten)));
    fuerSchritt.hidden = genannt.length === 0;
    timerPlatz.replaceChildren(schritt.minuten === null ? '' : timerBereich(rezept, nummer));
    zurueck.disabled = nummer === 0;
    weiter.textContent = nummer === schritte.length - 1 ? 'Fertig' : 'Weiter';
  };
  const blaettere = (richtung) => {
    const neu = nummer + richtung;
    if (neu < 0 || neu >= schritte.length) return;
    nummer = neu;
    aendereKochstand((stand) => setzeSchritt(stand, id, nummer));
    zeichne();
    window.scrollTo(0, 0);
  };

  zurueck.addEventListener('click', () => blaettere(-1));
  weiter.addEventListener('click', () => {
    if (nummer < schritte.length - 1) {
      blaettere(1);
      return;
    }
    aendereKochstand((stand) => beendeRezept(stand, id, tagText(new Date())));
    beendeTimerVon(id);
    location.hash = '#/kochen';
  });

  const alleZutaten = element('button', { type: 'button', className: 'text-knopf' }, symbol('liste'), 'Alle Zutaten');
  alleZutaten.addEventListener('click', () => {
    const blatt = oeffneBlatt({ titel: 'Alle Zutaten', beiSchliessen: () => alleZutaten.focus({ preventScroll: true }) });
    blatt.inhalt.append(
      anzahl === null ? '' : element('p', { className: 'label' }, `${anzahl.toLocaleString('de-DE')} ${portionen.einheit}`),
      zutatenListe(rezept, faktor, umrechnung, zutaten));
  });

  const wechsel = laufend.length < 2 ? null : element('nav', { className: 'pillen koch-wechsel', ariaLabel: 'Laufende Rezepte' },
    ...laufend.map(({ rezept: anderes }) => {
      const link = element('a', { className: 'pille', href: `#/kochen/${anderes.id}` },
        element('span', { className: 'symbol', ariaHidden: 'true' }, hauptSymbol(anderes, zutaten)), kurzTitel(anderes.titel));
      if (anderes.id === id) link.setAttribute('aria-current', 'page');
      return link;
    }));

  const flaeche = element('article', { className: 'kochmodus' },
    fortschritt,
    element('div', { ariaLive: 'polite' }, zaehler, text),
    fuerSchritt,
    timerPlatz,
    bildschirm);
  beiWischen(flaeche, blaettere);

  zeichne();
  halteBildschirmAn((bleibtAn) => {
    bildschirm.replaceChildren(symbol('sonne'), bleibtAn
      ? 'Der Bildschirm bleibt an.'
      : 'Dein Gerät lässt den Bildschirm gerade nicht dauerhaft an. Schalte den Stromsparmodus aus oder stelle die automatische Sperre länger ein.');
  });

  return {
    titel: `Kochen: ${rezept.titel}`,
    kochmodus: true,
    inhalt: [
      element('header', { className: 'koch-kopf' },
        element('a', { className: 'text-knopf', href: '#/kochen' }, symbol('runter'), 'Übersicht'),
        alleZutaten),
      element('h1', { className: 'unsichtbar' }, rezept.titel),
      wechsel,
      flaeche,
      element('div', { className: 'koch-knoepfe' }, zurueck, weiter),
    ].filter(Boolean),
  };
}

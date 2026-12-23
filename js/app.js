// Start der App. Wählt anhand der Adresse die passende Ansicht:
//   #/                 Start
//   #/rezepte          meine Rezepte (Auswahl der gewählten Person) mit Suche und Filter, sonst alle
//   #/alle             alle Rezepte
//   #/sammlungen       alle Sammlungen
//   #/sammlung/<name>  eine Sammlung
//   #/rezept/<id>      Rezeptseite
//   #/kochen           Übersicht „Am Herd“
//   #/kochen/<id>      Kochmodus
//   #/einkauf          Einkaufsliste
//   #/einstellungen    Darstellung und Zugangsschlüssel (früher #/einrichten)
//   #/ablegen          Links, Text und Screenshots für später
//   #/neu              neues Rezept, auch aus dem Text des Claude-Chats
//   #/bearbeiten/<id>  Rezept ändern oder löschen
// Außerdem: Leiste und Timer-Streifen, Abgleich mit GitHub, Meldungen, Service Worker.

import { ablegenAnsicht } from './ansichten/ablegen.js';
import { einkaufAnsicht } from './ansichten/einkauf.js';
import { element } from './ansichten/element.js';
import { einstellungenAnsicht } from './ansichten/einstellungen.js';
import { bearbeitenAnsicht, neuAnsicht } from './ansichten/formular.js';
import { kochenUebersicht, kochmodusAnsicht } from './ansichten/kochen.js';
import { rezeptAnsicht } from './ansichten/rezept.js';
import { rezepteAnsicht } from './ansichten/rezepte.js';
import { sammlungAnsicht, sammlungenAnsicht } from './ansichten/sammlungen.js';
import { startAnsicht } from './ansichten/start.js';
import { aktualisiereRahmen } from './ansichten/rahmen.js';
import { setzeBeimAntippen } from './ansichten/timer.js';
import { gibBildschirmFrei } from './bildschirm.js';
import {
  gleicheAb, gleicheEinkaufAb, istEingerichtet, ladeFehlerhafte, ladeKochstand, ladeRezepte, speichereKochstand,
} from './daten.js';
import { wendeDarstellungAn } from './darstellung.js';
import { setzeSchritt } from './logik/kochstand.js';

wendeDarstellungAn();

const inhalt = document.querySelector('#inhalt');
const meldungen = document.querySelector('#meldungen');

// ---------- Ansichten ----------

let aufruf = 0;
let gezeigteAdresse = null;

// Seiten mit Eingabefeldern zeichnet der Abgleich nicht neu, auch nicht, während jemand sucht
// oder einen Schlüssel eingibt
// (nur auf der Seite selbst: Nach dem Speichern steht die alte Seite noch kurz da, die Adresse ist aber schon neu)
const hatEingabe = () => location.hash === '#/ablegen' || location.hash === '#/neu' || location.hash.startsWith('#/bearbeiten/')
  || (location.hash === '#/einstellungen'
    && (Boolean(document.querySelector('#schluessel')?.value) || document.querySelector('details[open]') !== null))
  || Boolean(document.activeElement?.matches('input, textarea, select'))
  || document.querySelector('dialog[open]') !== null;

/** Name der Sammlung aus der Adresse, sonst null. */
function sammlungAus(adresse) {
  if (!adresse?.startsWith('#/sammlung/')) return null;
  try {
    return decodeURIComponent(adresse.slice('#/sammlung/'.length));
  } catch {
    return ''; // Kaputte Adresse: führt zu „Diese Sammlung gibt es nicht“
  }
}

// Letzte Seite mit einer Rezeptliste, dorthin führt der Zurück-Link im Rezept
let herkunft = '#/';

function waehleAnsicht() {
  const sammlung = sammlungAus(location.hash);
  if (sammlung !== null) {
    herkunft = location.hash;
    return sammlungAnsicht(sammlung);
  }
  if (location.hash === '#/sammlungen') return sammlungenAnsicht();
  if (location.hash === '#/einrichten' || location.hash === '#/einstellungen') {
    return einstellungenAnsicht({ nachWechsel, fehler: abgleichFehler });
  }
  if (location.hash === '#/kochen') return kochenUebersicht(zeige);
  if (location.hash === '#/einkauf') return einkaufAnsicht();
  if (location.hash === '#/ablegen') return ablegenAnsicht();
  if (location.hash === '#/neu') return neuAnsicht();
  const bearbeiten = location.hash.match(/^#\/bearbeiten\/([a-z0-9-]+)$/);
  if (bearbeiten) return bearbeitenAnsicht(bearbeiten[1]);
  const kochen = location.hash.match(/^#\/kochen\/([a-z0-9-]+)$/);
  if (kochen) return kochmodusAnsicht(kochen[1]);
  const treffer = location.hash.match(/^#\/rezept\/([a-z0-9-]+)$/);
  if (treffer) return rezeptAnsicht(treffer[1], herkunft);
  if (location.hash === '#/rezepte' || location.hash === '#/alle') {
    herkunft = location.hash;
    return rezepteAnsicht({ alle: location.hash === '#/alle' });
  }
  herkunft = '#/';
  return startAnsicht();
}

async function zeige() {
  const dieser = ++aufruf;
  const adresse = location.hash;
  let ansicht;
  try {
    ansicht = await waehleAnsicht();
  } catch (fehler) {
    console.error(fehler);
    const nochmal = element('button', { type: 'button' }, 'Nochmal versuchen');
    nochmal.addEventListener('click', zeige);
    ansicht = {
      titel: 'Fehler',
      inhalt: [element('h1', {}, 'Die Rezepte konnten nicht geladen werden.'), nochmal],
    };
  }
  // Inzwischen wurde schon eine andere Seite geöffnet
  if (dieser !== aufruf) return;

  const neueSeite = adresse !== gezeigteAdresse;
  const ersteSeite = gezeigteAdresse === null;
  const position = window.scrollY;
  gezeigteAdresse = adresse;

  if (neueSeite) document.querySelectorAll('dialog.blatt[open]').forEach((blatt) => blatt.close());
  if (!ansicht.kochmodus) gibBildschirmFrei();
  aktualisiereRahmen({ adresse, laufend: ladeKochstand().laufend.length, vollbild: Boolean(ansicht.kochmodus) });
  document.title = ansicht.titel;
  inhalt.replaceChildren(...ansicht.inhalt);
  // Beim Aktualisieren derselben Seite an der gleichen Stelle bleiben
  window.scrollTo(0, neueSeite ? 0 : position);
  if (neueSeite && !ersteSeite) {
    // Damit Vorleseprogramme den Seitenwechsel bemerken
    const ueberschrift = inhalt.querySelector('h1');
    ueberschrift.tabIndex = -1;
    ueberschrift.focus({ preventScroll: true });
  }
}

/** Nach dem Abgleich neu zeichnen, aber nie eine halbfertige Eingabe überschreiben. */
function aktualisiere() {
  if (!hatEingabe()) zeige();
}

// ---------- Abgleich ----------

const PAUSE = 60_000;
let letzterVersuch = 0;
let abgleichFehler = null;
let neueVersion = false;

async function starteAbgleich() {
  if (istEingerichtet()) {
    letzterVersuch = Date.now();
    try {
      await gleicheAb(aktualisiere);
      abgleichFehler = null;
    } catch (fehler) {
      if (fehler.art === 'abgebrochen') return;
      if (!fehler.art) console.error(fehler);
      abgleichFehler = fehler;
    }
    // „Rezepte werden geladen …“ ersetzen, wenn nichts gekommen ist, und in den Einstellungen den Stand zeigen
    if (location.hash === '#/einstellungen' || (await ladeRezepte().catch(() => [])).length === 0) aktualisiere();
  } else {
    abgleichFehler = null;
  }
  await zeigeMeldungen();
}

/** Der Schlüssel wurde gespeichert, ersetzt oder entfernt. */
function nachWechsel() {
  starteAbgleich();
  location.hash = '#/';
}

async function zeigeMeldungen() {
  const zeilen = [];
  if (neueVersion) {
    const laden = element('button', { type: 'button' }, 'Neu laden');
    laden.addEventListener('click', () => location.reload());
    zeilen.push(element('p', {}, 'Es gibt eine neue Version der App.', laden));
  }
  if (abgleichFehler?.art === 'offline') {
    zeilen.push(element('p', {}, 'GitHub ist nicht erreichbar. Du siehst den zuletzt geladenen Stand.'));
  } else if (abgleichFehler) {
    const text = abgleichFehler.art ? abgleichFehler.message : 'Der Abgleich mit GitHub hat nicht geklappt.';
    zeilen.push(element('p', {}, `${text} Schon geladene Rezepte bleiben lesbar.`,
      ['schluessel', 'zugriff'].includes(abgleichFehler.art)
        ? element('a', { href: '#/einstellungen' }, 'Neuen Schlüssel eingeben')
        : null));
  }
  const fehlerhaft = await ladeFehlerhafte().catch(() => []);
  if (fehlerhaft.length > 0) {
    zeilen.push(element('p', {}, `Nicht lesbar und deshalb ausgeblendet: ${fehlerhaft.join(', ')}`));
  }
  meldungen.replaceChildren(...zeilen);
}

// ---------- Service Worker ----------

let anmeldung = null;

async function meldeServiceWorkerAn() {
  // In der lokalen Vorschau nicht, sonst zeigt sie Änderungen erst verspätet
  if (!('serviceWorker' in navigator) || location.hostname === 'localhost') return;
  const warSchonAktiv = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!warSchonAktiv) return;
    neueVersion = true;
    zeigeMeldungen();
  });
  try {
    anmeldung = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  } catch (fehler) {
    console.error(fehler);
  }
}

// ---------- Start ----------

// Antippen des Timer-Streifens öffnet den Kochmodus bei diesem Schritt
setzeBeimAntippen(({ rezept, schritt }) => {
  if (rezept === null) {
    location.hash = '#/kochen';
    return;
  }
  if (schritt !== null) speichereKochstand(setzeSchritt(ladeKochstand(), rezept, schritt));
  if (location.hash === `#/kochen/${rezept}`) zeige();
  else location.hash = `#/kochen/${rezept}`;
});

window.addEventListener('hashchange', zeige);
// Einkaufslisten: beim Start, mit Internet und beim Wechsel in den Vordergrund holen,
// beim Wechsel in den Hintergrund sofort speichern. Fehler zeigt die Seite „Einkauf“.
const gleicheListenAb = () => gleicheEinkaufAb().catch(() => {});

window.addEventListener('online', starteAbgleich);
window.addEventListener('online', gleicheListenAb);
document.addEventListener('visibilitychange', () => {
  gleicheListenAb();
  // Eine installierte App bleibt oft tagelang im Hintergrund offen
  if (document.visibilityState !== 'visible' || Date.now() - letzterVersuch < PAUSE) return;
  starteAbgleich();
  anmeldung?.update().catch(() => {});
});

starteAbgleich();
gleicheListenAb();
zeige();
meldeServiceWorkerAn();

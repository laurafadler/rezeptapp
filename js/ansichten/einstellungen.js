// Seite „Einstellungen“: Wer bist du?, Hell/Dunkel, Farbschema und Zugangsschlüssel.
// Person, Darstellung und Schema gelten nur auf diesem Gerät und wirken sofort.

import {
  MODI, SCHEMAS, entferneZugang, istEingerichtet, ladeDarstellung, ladePerson, ladePersonen, laeuftAbgleich,
  letzterAbgleich, richteEin, speichereDarstellung, waehlePerson,
} from '../daten.js';
import { wendeDarstellungAn } from '../darstellung.js';
import { seitText } from '../logik/anzeige.js';
import { element } from './element.js';
import { symbol } from './symbole.js';

const MODUS_NAMEN = { hell: 'Hell', dunkel: 'Dunkel', automatisch: 'Automatisch' };
const SCHEMA_NAMEN = { salbei: 'Salbei', terrakotta: 'Terrakotta', pflaume: 'Pflaume' };

const ueberschrift = (text) => element('h2', { className: 'label einstellungen-titel' }, text);
const notiz = (text) => element('p', { className: 'notiz' }, text);

/** Markiert in einer Gruppe von Knöpfen den gewählten. */
function markiere(knoepfe, gewaehlt) {
  for (const knopf of knoepfe) knopf.ariaPressed = String(knopf.dataset.wert === gewaehlt);
}

function waehle(aenderung, knoepfe, wert) {
  speichereDarstellung(aenderung);
  wendeDarstellungAn();
  markiere(knoepfe, wert);
}

function darstellungBereich() {
  const { modus } = ladeDarstellung();
  // Reihenfolge wie im Entwurf: Hell, Dunkel, Automatisch
  const knoepfe = ['hell', 'dunkel', 'automatisch'].filter((m) => MODI.includes(m)).map((wert) => {
    const knopf = element('button', { type: 'button' }, MODUS_NAMEN[wert]);
    knopf.dataset.wert = wert;
    return knopf;
  });
  for (const knopf of knoepfe) {
    knopf.addEventListener('click', () => waehle({ modus: knopf.dataset.wert }, knoepfe, knopf.dataset.wert));
  }
  markiere(knoepfe, modus);
  const gruppe = element('div', { className: 'umschalter darstellung', ariaLabel: 'Darstellung' }, ...knoepfe);
  gruppe.setAttribute('role', 'group');
  return [ueberschrift('Darstellung'), gruppe, notiz('Automatisch folgt der Einstellung deines Geräts.')];
}

function schemaBereich() {
  const { schema } = ladeDarstellung();
  const knoepfe = SCHEMAS.map((wert) => {
    const knopf = element('button', { type: 'button', className: 'wahl-zeile' },
      element('span', { className: `farbpunkte ${wert}`, ariaHidden: 'true' }, element('span'), element('span')),
      element('span', { className: 'wahl-name' }, SCHEMA_NAMEN[wert],
        wert === 'salbei' ? element('small', {}, 'Standard') : null),
      symbol('haken'));
    knopf.dataset.wert = wert;
    return knopf;
  });
  for (const knopf of knoepfe) {
    knopf.addEventListener('click', () => waehle({ schema: knopf.dataset.wert }, knoepfe, knopf.dataset.wert));
  }
  markiere(knoepfe, schema);
  const liste = element('div', { className: 'wahl-liste', ariaLabel: 'Farbschema' }, ...knoepfe);
  liste.setAttribute('role', 'group');
  return [
    ueberschrift('Farbschema'),
    liste,
    notiz('Gilt nur auf diesem Gerät.'),
  ];
}

/** Wer dieses Gerät benutzt. Erscheint erst, wenn daten/personen.json geladen ist. */
function personBereich(personen) {
  if (personen.length === 0) return [];
  const gewaehlt = ladePerson();
  const knoepfe = personen.map(({ id, name }) => {
    const knopf = element('button', { type: 'button', className: 'wahl-zeile' },
      element('span', { className: 'wahl-name' }, name), symbol('haken'));
    knopf.dataset.wert = id;
    knopf.addEventListener('click', () => {
      waehlePerson(id);
      markiere(knoepfe, id);
    });
    return knopf;
  });
  markiere(knoepfe, gewaehlt);
  const liste = element('div', { className: 'wahl-liste', ariaLabel: 'Wer bist du?' }, ...knoepfe);
  liste.setAttribute('role', 'group');
  return [
    ueberschrift('Wer bist du?'),
    liste,
    notiz(personen.some((person) => person.id === gewaehlt)
      ? 'Gilt nur auf diesem Gerät. Zum kurzen Wechseln einfach eine andere Person antippen.'
      : 'Bitte einmal auswählen. Gilt nur auf diesem Gerät.'),
  ];
}

/** Zeile mit Text links und Wert rechts, z. B. „Zugangsschlüssel … verbunden“. */
const zeile = (links, rechts, klasse = '') =>
  element('div', { className: 'einstellungen-zeile' }, element('span', {}, links), element('span', { className: `wert ${klasse}` }, rechts));

function schluesselStatus(fehler) {
  if (!istEingerichtet()) return zeile('Zugangsschlüssel', 'fehlt', 'neben');
  if (['schluessel', 'zugriff'].includes(fehler?.art)) return zeile('Zugangsschlüssel', 'abgelaufen oder gesperrt', 'fehler');
  if (fehler?.art === 'offline') return zeile('Zugangsschlüssel', 'gespeichert, gerade offline', 'neben');
  return zeile('Zugangsschlüssel', 'verbunden', 'gut');
}

function abgleichText() {
  if (laeuftAbgleich()) return 'läuft gerade …';
  const zeit = letzterAbgleich();
  return zeit === null ? 'noch nie' : seitText(zeit, new Date());
}

/** „vor 2 Min.“ bleibt aktuell, solange die Seite offen ist. */
function abgleichZeile() {
  const reihe = zeile('Zuletzt abgeglichen', abgleichText());
  const wert = reihe.querySelector('.wert');
  const uhr = setInterval(() => {
    if (!reihe.isConnected) clearInterval(uhr);
    else wert.textContent = abgleichText();
  }, 15_000);
  return reihe;
}

function formular(eingerichtet, beiWechsel) {
  const feld = element('input', {
    id: 'schluessel',
    type: 'password',
    autocomplete: 'current-password',
    autocapitalize: 'off',
    spellcheck: false,
    required: true,
    placeholder: 'github_pat_…',
  });
  const beschriftung = eingerichtet ? 'Schlüssel ersetzen' : 'Rezepte laden';
  const knopf = element('button', { type: 'submit', className: 'knopf breit' }, beschriftung);
  const meldung = element('p', { className: 'fehler' });
  meldung.setAttribute('role', 'alert');

  const form = element('form', { className: 'formular' },
    element('label', { htmlFor: 'schluessel' }, eingerichtet ? 'Neuer Zugangsschlüssel' : 'Zugangsschlüssel'),
    feld, knopf, meldung);

  form.addEventListener('submit', async (ereignis) => {
    ereignis.preventDefault();
    knopf.disabled = true;
    knopf.textContent = 'Wird geprüft …';
    meldung.textContent = '';
    try {
      await richteEin(feld.value);
      beiWechsel();
    } catch (fehler) {
      // Die Eingabe bleibt stehen, damit sie sich korrigieren lässt
      meldung.textContent = fehler.message;
    } finally {
      knopf.disabled = false;
      knopf.textContent = beschriftung;
    }
  });
  return form;
}

function installationsHinweis() {
  // navigator.standalone gibt es nur auf iPhone und iPad. false = im Browser geöffnet.
  if (navigator.standalone !== false) return null;
  return element('p', { className: 'hinweis-zeile' },
    element('strong', {}, 'Erst installieren, dann einrichten. '),
    'Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Öffne danach die App vom Home-Bildschirm '
    + 'und gib den Schlüssel dort ein. Safari und die installierte App speichern getrennt.');
}

function entfernenKnopf(beiWechsel) {
  const knopf = element('button', { type: 'button', className: 'einstellungen-zeile gefahr' }, 'Daten vom Gerät entfernen');
  knopf.addEventListener('click', async () => {
    if (!confirm('Den Schlüssel, alle geladenen Rezepte, die Favoriten und was gerade gekocht wird von diesem Gerät entfernen? '
      + 'Auf GitHub wird nichts gelöscht.')) return;
    await entferneZugang();
    beiWechsel();
  });
  return knopf;
}

function zugangBereich({ nachWechsel, fehler }) {
  const eingerichtet = istEingerichtet();
  if (!eingerichtet) {
    return [
      ueberschrift('Zugang und Abgleich'),
      schluesselStatus(fehler),
      installationsHinweis(),
      element('p', { className: 'einstellungen-text' }, 'Mit einem Zugangsschlüssel lädt die App die Rezepte aus dem privaten '
        + 'Repository auf GitHub. Er wird nur auf diesem Gerät gespeichert.'),
      formular(false, nachWechsel),
    ];
  }
  const ersetzen = element('details', { className: 'aufklappen', open: ['schluessel', 'zugriff'].includes(fehler?.art) },
    element('summary', { className: 'einstellungen-zeile' }, 'Neuen Schlüssel eingeben', symbol('runter')),
    formular(true, nachWechsel));
  return [
    ueberschrift('Zugang und Abgleich'),
    schluesselStatus(fehler),
    abgleichZeile(),
    ersetzen,
    entfernenKnopf(nachWechsel),
    notiz('Beim Entfernen wird auf GitHub nichts gelöscht. Rezepte, Favoriten und Einkaufslisten kommen nach dem nächsten Einrichten wieder.'),
  ];
}

/** nachWechsel: wird aufgerufen, wenn der Schlüssel gespeichert oder entfernt wurde. fehler: letzter Fehler beim Abgleich. */
export async function einstellungenAnsicht({ nachWechsel, fehler = null }) {
  const personen = await ladePersonen().catch(() => []);
  return {
    titel: 'Einstellungen',
    inhalt: [
      element('a', { className: 'zurueck', href: '#/' }, symbol('zurueck'), 'Start'),
      element('div', { className: 'einstellungen' },
        element('h1', {}, 'Einstellungen'),
        ...personBereich(personen),
        ...darstellungBereich(),
        ...schemaBereich(),
        ...zugangBereich({ nachWechsel, fehler })),
    ],
  };
}

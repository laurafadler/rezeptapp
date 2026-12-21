// Seite „Einrichten“: Zugangsschlüssel eingeben, ersetzen oder entfernen.

import { entferneZugang, istEingerichtet, letzterAbgleich, richteEin } from '../daten.js';
import { element, zurueckLink } from './element.js';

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
  const knopf = element('button', { type: 'submit', className: 'wichtig' },
    eingerichtet ? 'Schlüssel ersetzen' : 'Rezepte laden');
  const meldung = element('p', { className: 'fehler' });
  meldung.setAttribute('role', 'alert');

  const form = element('form', {},
    element('label', { htmlFor: 'schluessel' }, eingerichtet ? 'Neuer Zugangsschlüssel' : 'Zugangsschlüssel'),
    feld, knopf, meldung);

  form.addEventListener('submit', async (ereignis) => {
    ereignis.preventDefault();
    const beschriftung = knopf.textContent;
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
  return element('section', { className: 'hinweis' },
    element('h2', {}, 'Erst installieren, dann einrichten'),
    element('p', {}, 'Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Öffne danach die App '
      + 'vom Home-Bildschirm und gib den Schlüssel dort ein. Safari und die installierte App speichern getrennt.'));
}

function ablegenBereich() {
  return element('section', {},
    element('h2', {}, 'Für später ablegen'),
    element('p', {}, 'Links, Texte oder Screenshots für den nächsten Import hochladen. Der Schlüssel braucht dafür Schreibrecht.'),
    element('a', { href: '#/ablegen' }, 'Etwas ablegen'));
}

function entfernenBereich(beiWechsel) {
  const knopf = element('button', { type: 'button' }, 'Schlüssel und Rezepte entfernen');
  knopf.addEventListener('click', async () => {
    if (!confirm('Den Schlüssel, alle geladenen Rezepte und die Favoriten von diesem Gerät entfernen? Die Rezepte auf GitHub bleiben erhalten.')) return;
    await entferneZugang();
    beiWechsel();
  });
  return element('section', {},
    element('h2', {}, 'Von diesem Gerät entfernen'),
    element('p', {}, 'Auf GitHub wird dabei nichts gelöscht. Deine Favoriten gibt es bisher nur auf diesem Gerät, sie gehen verloren.'),
    knopf);
}

export async function einrichtenAnsicht(beiWechsel) {
  const eingerichtet = istEingerichtet();
  const zeit = letzterAbgleich();
  const stand = zeit === null
    ? 'noch nie'
    : zeit.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
  return {
    titel: 'Einrichten',
    inhalt: [
      zurueckLink(),
      element('div', { className: 'einrichten' },
        element('h1', {}, 'Einrichten'),
        installationsHinweis(),
        element('p', {}, eingerichtet
          ? `Dieses Gerät ist eingerichtet. Letzter Abgleich mit GitHub: ${stand}.`
          : 'Mit einem Zugangsschlüssel lädt die App die Rezepte aus dem privaten Repository. '
            + 'Er wird nur auf diesem Gerät gespeichert.'),
        formular(eingerichtet, beiWechsel),
        eingerichtet ? ablegenBereich() : null,
        eingerichtet ? entfernenBereich(beiWechsel) : null),
    ],
  };
}

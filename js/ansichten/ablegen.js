// Seite „Ablegen“: Links, Text und Screenshots für den nächsten Import speichern.

import { istEingerichtet, ladeEntwurf, neueAblage, speichereEntwurf } from '../daten.js';
import { element } from './element.js';
import { symbol } from './symbole.js';

function formular() {
  let speichere = neueAblage();

  const text = element('textarea', {
    id: 'ablage-text',
    value: ladeEntwurf(),
    placeholder: 'https://… oder die Beschreibung aus Instagram',
  });
  text.addEventListener('input', () => speichereEntwurf(text.value));

  const bilder = element('input', { id: 'ablage-bilder', type: 'file', accept: 'image/*', multiple: true });
  const knopf = element('button', { type: 'submit', className: 'knopf breit' }, 'Ablegen');
  const fehler = element('p', { className: 'fehler' });
  const erfolg = element('p', { className: 'erfolg' });
  fehler.setAttribute('role', 'alert');
  erfolg.setAttribute('role', 'status');

  const form = element('form', { className: 'formular' },
    element('label', { htmlFor: 'ablage-text' }, 'Link oder Text'),
    text,
    element('label', { htmlFor: 'ablage-bilder' }, 'Screenshots'),
    bilder,
    knopf, fehler, erfolg);

  form.addEventListener('submit', async (ereignis) => {
    ereignis.preventDefault();
    knopf.disabled = true;
    knopf.textContent = 'Wird gespeichert …';
    fehler.textContent = '';
    erfolg.textContent = '';
    try {
      await speichere({ text: text.value, bilder: [...bilder.files] });
      // Erfolgreich: Formular leeren und eine neue Ablage beginnen
      text.value = '';
      bilder.value = '';
      speichereEntwurf('');
      speichere = neueAblage();
      erfolg.textContent = 'Abgelegt. Beim nächsten „importiere“ wird daraus ein Rezept.';
    } catch (ursache) {
      console.error(ursache);
      // Eingaben bleiben stehen. Schon Gespeichertes wird beim nächsten Versuch nicht doppelt geladen.
      fehler.textContent = ursache.art === 'offline'
        ? 'Ohne Internet lässt sich nichts ablegen. Deine Eingaben bleiben hier stehen, versuch es gleich noch einmal.'
        : ursache.message ?? 'Das Ablegen hat nicht geklappt.';
    } finally {
      knopf.disabled = false;
      knopf.textContent = 'Ablegen';
    }
  });
  return form;
}

export async function ablegenAnsicht() {
  return {
    titel: 'Ablegen',
    inhalt: [
      element('a', { className: 'zurueck', href: '#/neu' }, symbol('zurueck'), 'Neues Rezept'),
      element('h1', {}, 'Ablegen'),
      istEingerichtet()
        ? element('p', { className: 'einstellungen-text' }, 'Füge einen Link oder Text ein, hänge Screenshots an oder beides. '
          + 'Was du zusammen ablegst, wird beim nächsten Import zu einem Rezept.')
        : element('p', { className: 'einstellungen-text' }, 'Zum Ablegen muss dieses Gerät erst einen Zugangsschlüssel haben.'),
      istEingerichtet() ? formular() : element('a', { className: 'knopf', href: '#/einstellungen' }, 'Zu den Einstellungen'),
    ],
  };
}

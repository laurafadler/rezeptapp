// Blatt von unten, z. B. für den Filter. Nutzt <dialog>: Der Browser dunkelt dahinter ab,
// hält den Fokus im Blatt und schließt es mit der Esc-Taste.
// Schließen auch durch Antippen daneben oder Wischen nach unten. Leiste und Timer-Streifen sind solange weg.

import { element } from './element.js';

/**
 * titel: Überschrift. aktion: Knopf oben rechts (z. B. „Zurücksetzen“). fuss: fester Bereich unten.
 * Gibt { blatt, inhalt, schliesse } zurück. inhalt lässt sich neu füllen, solange das Blatt offen ist.
 */
export function oeffneBlatt({ titel, aktion = null, fuss = null, beiSchliessen = () => {} }) {
  const griff = element('div', { className: 'griff', ariaHidden: 'true' });
  const kopf = element('header', { className: 'blatt-kopf' }, element('h2', {}, titel), aktion);
  const inhalt = element('div', { className: 'blatt-inhalt' });
  const blatt = element('dialog', { className: 'blatt', ariaLabel: titel },
    griff, kopf, inhalt, fuss ? element('div', { className: 'blatt-fuss' }, fuss) : null);

  const schliesse = () => blatt.open && blatt.close();
  blatt.addEventListener('close', () => {
    blatt.remove();
    if (!document.querySelector('dialog.blatt[open]')) document.body.classList.remove('blatt-offen');
    beiSchliessen();
  });
  // Antippen der abgedunkelten Fläche: Das Ereignis trifft dann das Dialog-Element selbst
  blatt.addEventListener('click', (ereignis) => {
    if (ereignis.target === blatt) schliesse();
  });

  // Nach unten ziehen, am Griff oder an der Überschrift
  let start = null;
  for (const flaeche of [griff, kopf]) {
    flaeche.addEventListener('pointerdown', (ereignis) => {
      if (ereignis.target.closest('button')) return;
      start = ereignis.clientY;
      flaeche.setPointerCapture(ereignis.pointerId);
    });
    flaeche.addEventListener('pointermove', (ereignis) => {
      if (start === null) return;
      blatt.style.transform = `translateY(${Math.max(0, ereignis.clientY - start)}px)`;
    });
    const loslassen = (ereignis) => {
      if (start === null) return;
      const weg = ereignis.clientY - start;
      start = null;
      blatt.style.transform = '';
      if (weg > 80) schliesse();
    };
    flaeche.addEventListener('pointerup', loslassen);
    flaeche.addEventListener('pointercancel', loslassen);
  }

  document.body.append(blatt);
  document.body.classList.add('blatt-offen');
  blatt.showModal();
  return { blatt, inhalt, schliesse };
}

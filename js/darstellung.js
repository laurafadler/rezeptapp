// Setzt Farbschema und Hell/Dunkel auf <html>, so wie tokens.css es erwartet:
//   data-schema = salbei | terrakotta | pflaume
//   data-modus  = hell | dunkel (bei „Automatisch“ nach der Einstellung des Geräts)

import { ladeDarstellung } from './daten.js';

const geraetDunkel = matchMedia('(prefers-color-scheme: dark)');

export function wendeDarstellungAn() {
  const { modus, schema } = ladeDarstellung();
  const wurzel = document.documentElement;
  wurzel.dataset.schema = schema;
  wurzel.dataset.modus = modus === 'automatisch' ? (geraetDunkel.matches ? 'dunkel' : 'hell') : modus;
  // Farbe der Browserleiste und der Statusleiste an den Hintergrund anpassen
  const farbe = getComputedStyle(wurzel).getPropertyValue('--farbe-grund').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', farbe);
}

geraetDunkel.addEventListener('change', wendeDarstellungAn);

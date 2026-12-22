// Symbole als SVG, gezeichnet mit der Textfarbe. Strichstärke 1,5 wie im Entwurf.
// Jedes Symbol ist eine Liste: Pfade („M…“) und Kreise („o x y r“, „O x y r“ gefüllt).

const FORMEN = {
  start: ['M3.5 10.5 12 4l8.5 6.5V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z'],
  rezepte: ['M6 3.5h12a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z', 'M8.5 8h7', 'M8.5 11.5h7', 'M5 16.5h14'],
  kochen: ['M4 11h16v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z', 'M2 11h20', 'M9 8c0-1 .8-1.5.8-2.5S9 4 9 3.5', 'M14 8c0-1 .8-1.5.8-2.5S14 4 14 3.5'],
  einkauf: ['M3 10h18l-1.6 8.3a2 2 0 0 1-2 1.7H6.6a2 2 0 0 1-2-1.7z', 'M7.5 10 10 4.5', 'M16.5 10 14 4.5'],
  einstellungen: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'o 15 7 2', 'o 9 17 2'],
  uhr: ['o 12 13.5 7.5', 'M12 13.5V10', 'M9.5 3h5', 'M12 3v3'],
  zurueck: ['M14.5 5.5 8 12l6.5 6.5'],
  runter: ['M5.5 9 12 15.5 18.5 9'],
  weiter: ['M9.5 5.5 16 12l-6.5 6.5'],
  pfeil: ['M5 12h14', 'M13 6l6 6-6 6'],
  suche: ['o 11 11 6.5', 'M16 16l4.5 4.5'],
  filter: ['M4 7h16', 'M7 12h10', 'M10 17h4'],
  sortieren: ['M8 4v16', 'M4.5 7.5 8 4l3.5 3.5', 'M16 20V4', 'M12.5 16.5 16 20l3.5-3.5'],
  plus: ['M12 5v14', 'M5 12h14'],
  schliessen: ['M6.5 6.5l11 11', 'M17.5 6.5l-11 11'],
  haken: ['M5 12.5l4.5 4.5L19 7.5'],
  herz: ['M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z'],
  liste: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'O 4.5 6 1', 'O 4.5 12 1', 'O 4.5 18 1'],
  sonne: ['o 12 12 3.5', 'M12 3v2', 'M12 19v2', 'M3 12h2', 'M19 12h2', 'M5.6 5.6l1.4 1.4', 'M17 17l1.4 1.4', 'M5.6 18.4 7 17', 'M17 7l1.4-1.4'],
  hinweis: ['o 12 12 8.5', 'M12 11v5.5', 'O 12 7.8 1'],
  stift: ['M4.5 19.5l1-4.5L16 4.5l3.5 3.5L9 18.5z', 'M13.5 7l3.5 3.5'],
  mehr: ['O 5.5 12 1.4', 'O 12 12 1.4', 'O 18.5 12 1.4'],
};

const NS = 'http://www.w3.org/2000/svg';

/** Ein Symbol als SVG. gefuellt: Fläche statt Linie (z. B. das Herz der Favoriten). */
export function symbol(name, { gefuellt = false } = {}) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `zeichen zeichen-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const form of FORMEN[name]) {
    const teil = form[0] === 'M' ? document.createElementNS(NS, 'path') : document.createElementNS(NS, 'circle');
    if (form[0] === 'M') {
      teil.setAttribute('d', form);
    } else {
      const [art, x, y, r] = form.split(' ');
      Object.entries({ cx: x, cy: y, r }).forEach(([schluessel, wert]) => teil.setAttribute(schluessel, wert));
      if (art === 'O') teil.setAttribute('class', 'voll');
    }
    if (gefuellt) teil.setAttribute('class', 'voll');
    svg.append(teil);
  }
  return svg;
}

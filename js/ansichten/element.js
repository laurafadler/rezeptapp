/**
 * Baut ein HTML-Element. Texte werden immer als Text eingesetzt, nie als HTML,
 * damit Inhalte aus Rezepten keinen Code ausführen können.
 */
export function element(name, eigenschaften = {}, ...kinder) {
  const knoten = Object.assign(document.createElement(name), eigenschaften);
  knoten.append(...kinder.filter((kind) => kind !== null && kind !== ''));
  return knoten;
}

export const zurueckLink = (ziel = '#/', text = 'Alle Rezepte') => element('a', { className: 'zurueck', href: ziel }, `‹ ${text}`);

/** Emoji einer Zutat, sonst ihr Anfangsbuchstabe. Nur Schmuck, Vorleseprogramme überspringen es. */
export function zutatSymbol(symbol, name) {
  return element('span', { className: symbol ? 'symbol' : 'symbol buchstabe', ariaHidden: 'true' }, symbol ?? name[0].toUpperCase());
}

/**
 * Rezeptbild oder Platzhalter. Das Bild ist Schmuck, der Titel steht immer daneben.
 * adresse ist ein Promise (Ergebnis, das später kommt), die Fläche ist sofort da.
 */
export function rezeptBild(adresse) {
  const bild = element('img', { className: 'bild', alt: '' });
  const platzhalter = () => {
    bild.onerror = null;
    bild.classList.add('platzhalter');
    bild.src = 'icons/topf.svg';
  };
  bild.onerror = platzhalter;
  adresse.then((url) => {
    if (url === null) platzhalter();
    else bild.src = url;
  });
  return bild;
}

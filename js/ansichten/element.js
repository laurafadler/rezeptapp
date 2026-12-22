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
 * Rezeptbild oder, solange es keins gibt, das Emoji der Hauptzutat auf farbiger Fläche.
 * Das Bild ist Schmuck, der Titel steht immer daneben.
 * adresse ist ein Promise (Ergebnis, das später kommt), die Fläche ist sofort da.
 * spaeter: Bild erst laden, wenn es in Sicht kommt (für lange Listen).
 */
export function rezeptBild(adresse, symbol = '🍽️', { spaeter = false } = {}) {
  const flaeche = element('div', { className: 'bildflaeche' }, element('span', { className: 'bild-symbol', ariaHidden: 'true' }, symbol));
  adresse.then((url) => {
    if (url === null) return;
    const bild = element('img', { className: 'bild', alt: '', decoding: 'async', loading: spaeter ? 'lazy' : 'eager' });
    bild.onerror = () => bild.remove();
    bild.src = url;
    flaeche.append(bild);
  });
  return flaeche;
}

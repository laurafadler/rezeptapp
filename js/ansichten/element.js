/**
 * Baut ein HTML-Element. Texte werden immer als Text eingesetzt, nie als HTML,
 * damit Inhalte aus Rezepten keinen Code ausführen können.
 */
export function element(name, eigenschaften = {}, ...kinder) {
  const knoten = Object.assign(document.createElement(name), eigenschaften);
  knoten.append(...kinder.filter((kind) => kind !== null && kind !== ''));
  return knoten;
}

/** Rezeptbild oder Platzhalter. Das Bild ist Schmuck, der Titel steht immer daneben. */
export function rezeptBild(adresse) {
  const bild = element('img', { className: 'bild', alt: '' });
  const platzhalter = () => {
    bild.onerror = null;
    bild.classList.add('platzhalter');
    bild.src = 'icons/topf.svg';
  };
  bild.onerror = platzhalter;
  if (adresse === null) platzhalter();
  else bild.src = adresse;
  return bild;
}

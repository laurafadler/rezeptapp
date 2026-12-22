// Favoriten auf allen Geräten: eine Datei daten/favoriten.json im privaten Repository,
//   { "rezepte": ["blaubeer-pancakes", …] }
// Wie bei den Einkaufslisten merkt sich jedes Gerät seine Handgriffe ({ id, wert: true/false })
// und spielt sie beim Speichern auf die neueste Fassung nach. Ein Handgriff darf doppelt ankommen,
// ohne doppelt zu wirken: Er setzt das Herz nur an oder aus.

const istText = (wert) => typeof wert === 'string' && wert.trim() !== '';

/** Liest die Datei aus GitHub und wirft weg, was nicht passt. Ergebnis: sortierte Liste der ids. */
export function bereinigeFavoriten(inhalt) {
  const liste = Array.isArray(inhalt?.rezepte) ? inhalt.rezepte.filter(istText) : [];
  return [...new Set(liste)].sort();
}

/** Liste nach den Handgriffen, in der Reihenfolge, in der sie passiert sind. */
export function spieleFavoritenNach(liste, handgriffe) {
  const favoriten = new Set(liste);
  for (const { id, wert } of handgriffe) {
    if (!istText(id)) continue;
    if (wert) favoriten.add(id);
    else favoriten.delete(id);
  }
  return [...favoriten].sort();
}

/** Inhalt der Datei daten/favoriten.json. */
export const favoritenDatei = (liste) => ({ rezepte: [...liste].sort() });

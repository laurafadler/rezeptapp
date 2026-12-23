// Zerlegt Zutatenzeilen wie „1 ½ Liter Milch“ oder „2 Ei(er)“ und ordnet sie der Zutatenliste zu.
// Wird beim Import genutzt und später beim Einfügen von Rezepten in der App.

const BRUECHE = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8, '⅕': 1 / 5 };
const BRUCHZEICHEN = Object.keys(BRUECHE).join('');
export const ZAHL = String.raw`(?:\d+\s*[${BRUCHZEICHEN}]|\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?|[${BRUCHZEICHEN}])`;
const ANFANG = new RegExp(String.raw`^\s*(${ZAHL})(?:\s*(?:-|–|bis|to)\s*(${ZAHL}))?\s*(.*)$`, 'is');

/** „1 1/2“ → 1.5, „1,5“ → 1.5, „½“ → 0.5, „2½“ → 2.5 */
export function leseZahl(text) {
  const t = text.trim();
  const bruchzeichen = t.match(new RegExp(`^(\\d*)\\s*([${BRUCHZEICHEN}])$`));
  if (bruchzeichen) return Number(bruchzeichen[1] || 0) + BRUECHE[bruchzeichen[2]];
  const gemischt = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (gemischt) return Number(gemischt[1] ?? 0) + Number(gemischt[2]) / Number(gemischt[3]);
  return Number(t.replace(',', '.'));
}

const normal = (text) => text.toLowerCase()
  .replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss');

/** Findet die Einheit am Anfang des Texts. Längste passende Schreibweise gewinnt („fl oz“ vor „oz“). */
export function findeEinheit(text, einheiten) {
  let bester = null;
  for (const [schluessel, { schreibweisen = [] }] of Object.entries(einheiten)) {
    for (const schreibweise of schreibweisen) {
      const passt = text.slice(0, schreibweise.length).toLowerCase() === schreibweise.toLowerCase()
        && /^(?:$|[\s.,)])/.test(text.slice(schreibweise.length));
      if (passt && schreibweise.length > (bester?.laenge ?? 0)) bester = { schluessel, laenge: schreibweise.length };
    }
  }
  return bester;
}

/**
 * „2 Ei(er)“ → { menge: 2, mengeBis: null, einheit: null, name: 'Eier' }
 * „1-2 EL Honig“ → { menge: 1, mengeBis: 2, einheit: 'el', name: 'Honig' }
 * Ohne Zahl am Anfang bleibt alles außer dem Namen leer.
 */
export function leseZutatenzeile(text, einheiten) {
  const zeile = text.replace(/\s+/g, ' ').trim();
  const treffer = zeile.match(ANFANG);
  let menge = null;
  let mengeBis = null;
  let rest = zeile;
  if (treffer) {
    menge = leseZahl(treffer[1]);
    mengeBis = treffer[2] ? leseZahl(treffer[2]) : null;
    rest = treffer[3];
    if (mengeBis !== null && mengeBis <= menge) mengeBis = null;
  }
  // Chefkoch schreibt „Zwiebel(n)“, „Ei(er)“, „Zehe/n“: Mehrzahl nur, wenn es mehrere sind
  const mehrere = (mengeBis ?? menge ?? 1) > 1;
  rest = rest.replace(/(\p{L})(?:\((n|en|e|er|s)\)|\/(n|en|e|er|s)\b)/gu,
    (_, buchstabe, klammer, strich) => buchstabe + (mehrere ? klammer ?? strich : ''));

  let einheit = null;
  if (menge !== null) {
    const gefunden = findeEinheit(rest, einheiten);
    if (gefunden) {
      einheit = gefunden.schluessel;
      rest = rest.slice(gefunden.laenge).replace(/^\.?\s*/, '');
    }
  }
  const name = rest.replace(/^of\s+/i, '').trim();
  return { menge, mengeBis, einheit, name: name || zeile };
}

/**
 * Sucht den passenden Eintrag aus daten/zutaten.json. Gibt den Schlüssel zurück oder null.
 * Vergleicht ganze Wörter und Wortanfänge/-enden („Cheddarkäse“ → cheddar, „Weizenmehl“ → weizenmehl).
 */
// „Apfelessig“ endet auf „essig“, „flüssig“ auch, ist aber kein zusammengesetztes Wort:
// Davor müssen mindestens vier Buchstaben stehen.
const istWortende = (wort, kandidat) => wort.endsWith(kandidat) && wort.length - kandidat.length >= 4;

export function findeZutat(name, zutaten) {
  const text = normal(name);
  const woerter = text.split(/[^a-z]+/).filter(Boolean);
  const treffer = new Map();
  for (const [schluessel, eintrag] of Object.entries(zutaten)) {
    const kandidaten = [schluessel.replaceAll('-', ' '), eintrag.name, ...(eintrag.synonyme ?? [])].map(normal);
    for (const kandidat of kandidaten) {
      const passt = kandidat.includes(' ')
        ? text.includes(kandidat)
        : woerter.some((wort) => wort === kandidat
          || (kandidat.length >= 4 && (wort.startsWith(kandidat) || istWortende(wort, kandidat))));
      if (passt) treffer.set(schluessel, Math.max(kandidat.length, treffer.get(schluessel) ?? 0));
    }
  }
  const laengster = (liste) => [...liste].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const bester = laengster(treffer);
  // „Feta-Käse“ passt auf beides, dann zählt die Sorte und nicht ihre Überkategorie
  return laengster([...treffer].filter(([schluessel]) => zutaten[schluessel].gehoertZu === bester)) ?? bester;
}

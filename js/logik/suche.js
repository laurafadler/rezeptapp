// Suche, Filter und Sortierung für die Startseite. Bekommt alle Daten als Parameter.

/** Kleinbuchstaben ohne Akzente, ß als ss: „Käse“ findet auch „kase“. */
export function normalisiere(text) {
  return text.toLocaleLowerCase('de-DE').replaceAll('ß', 'ss').normalize('NFD').replace(/\p{M}/gu, '');
}

/** Suchwörter aus der Eingabe, getrennt durch Leerzeichen oder Komma. */
export function suchwoerter(eingabe) {
  return normalisiere(eingabe).split(/[\s,;+]+/).filter(Boolean);
}

/** Alles, worin gesucht wird: Titel, Tags, Zutaten mit ihrem einheitlichen Namen und Synonymen. */
export function suchtext(rezept, zutaten = {}) {
  const teile = [rezept.titel, ...Object.values(rezept.tags).flat()];
  for (const { name, zutat } of rezept.zutaten) {
    const eintrag = zutaten[zutat];
    teile.push(name, ...(eintrag ? [eintrag.name, ...(eintrag.synonyme ?? [])] : []));
  }
  return normalisiere(teile.join(' | '));
}

// Kurze Wörter nur am Wortanfang, sonst findet „ei“ jedes Rezept mit Teig oder Weizenmehl.
// Ab 4 Buchstaben auch mitten im Wort: „sahne“ findet „Schlagsahne“.
function enthaelt(text, wort) {
  if (wort.length >= 4) return text.includes(wort);
  return new RegExp(`(^|[^\\p{L}\\p{N}])${wort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(text);
}

/** Jedes Suchwort muss vorkommen: „feta spinat“ findet Rezepte mit beidem. */
export function passtZurSuche(text, woerter) {
  return woerter.every((wort) => enthaelt(text, wort));
}

export const FILTER_ARTEN = [
  { art: 'gericht', name: 'Gericht' },
  { art: 'anlass', name: 'Anlass' },
  { art: 'ernaehrung', name: 'Ernährung' },
  { art: 'zeit', name: 'Zeit' },
];

export const ZEITEN = [
  { wert: '30', name: 'bis 30 Min.', minuten: 30 },
  { wert: '60', name: 'bis 1 Std.', minuten: 60 },
];

/** Die Werte eines Rezepts für eine Filterart, z. B. ['Snack', 'Vorspeise']. */
function werteVon(rezept, art) {
  if (art !== 'zeit') return rezept.tags[art] ?? [];
  const gesamt = rezept.zeit.gesamt;
  return gesamt === null ? [] : ZEITEN.filter(({ minuten }) => gesamt <= minuten).map(({ wert }) => wert);
}

/**
 * auswahl: { gericht: Set, anlass: Set, … }. Innerhalb einer Art reicht ein Treffer (Snack oder Dip),
 * zwischen den Arten muss alles passen (vegetarisch und bis 30 Min.).
 */
export function passtZumFilter(rezept, auswahl, ohneArt = null) {
  return Object.entries(auswahl).every(([art, werte]) =>
    art === ohneArt || werte.size === 0 || werteVon(rezept, art).some((wert) => werte.has(wert)));
}

/**
 * Alle Filterknöpfe mit der Zahl der Rezepte, die übrig blieben, wenn man den Knopf (zusätzlich) wählt.
 * rezepte sind schon nach der Suche gefiltert.
 */
export function filterKnoepfe(rezepte, auswahl) {
  return FILTER_ARTEN.map(({ art, name }) => {
    const passend = rezepte.filter((rezept) => passtZumFilter(rezept, auswahl, art));
    const werte = art === 'zeit'
      ? ZEITEN.map(({ wert, name: text }) => ({ wert, name: text }))
      : [...new Set(rezepte.flatMap((rezept) => rezept.tags[art] ?? []))]
        .sort((a, b) => a.localeCompare(b, 'de'))
        .map((wert) => ({ wert, name: wert }));
    const knoepfe = werte.map(({ wert, name: text }) => ({
      wert,
      name: text,
      gewaehlt: auswahl[art]?.has(wert) ?? false,
      anzahl: passend.filter((rezept) => werteVon(rezept, art).includes(wert)).length,
    }));
    return { art, name, knoepfe };
  }).filter(({ knoepfe }) => knoepfe.length > 0);
}

export const SORTIERUNGEN = [
  { wert: 'name', name: 'Name' },
  { wert: 'neu', name: 'Neueste zuerst' },
  { wert: 'schnell', name: 'Schnellste zuerst' },
];

const nachTitel = (a, b) => a.titel.localeCompare(b.titel, 'de');
const VERGLEICHE = {
  name: nachTitel,
  neu: (a, b) => b.hinzugefuegt.localeCompare(a.hinzugefuegt) || nachTitel(a, b),
  // Rezepte ohne Zeitangabe ans Ende
  schnell: (a, b) => (a.zeit.gesamt ?? Infinity) - (b.zeit.gesamt ?? Infinity) || nachTitel(a, b),
};

export function sortiere(rezepte, sortierung) {
  return [...rezepte].sort(VERGLEICHE[sortierung] ?? nachTitel);
}

/** Suche, Filter und Sortierung zusammen. */
export function findeRezepte(rezepte, { eingabe = '', auswahl = {}, sortierung = 'name' }, zutaten = {}) {
  const woerter = suchwoerter(eingabe);
  const gefunden = rezepte.filter((rezept) => passtZurSuche(suchtext(rezept, zutaten), woerter));
  return {
    rezepte: sortiere(gefunden.filter((rezept) => passtZumFilter(rezept, auswahl)), sortierung),
    knoepfe: filterKnoepfe(gefunden, auswahl),
  };
}

/** Ein zufälliges Rezept. zufall ist eine Zahl von 0 bis unter 1, z. B. aus Math.random(). */
export function zufaelliges(rezepte, zufall) {
  return rezepte.length === 0 ? null : rezepte[Math.floor(zufall * rezepte.length)];
}

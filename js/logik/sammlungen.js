// Sammlungen: feste Regeln, von Hand gewählte Rezepte und automatische Sammlungen pro Hauptzutat.
// Bekommt alle Daten als Parameter. Format siehe CLAUDE.md.

import { tagsVon } from './suche.js';
import { gehoertDazu, symbolVon } from './zutaten.js';

const AB_REZEPTEN = 3; // So viele Rezepte braucht eine Hauptzutat für eine eigene Sammlung.

const TESTS = {
  // „kaese“ meint auch alle Käsesorten
  zutat: (rezept, werte, zutaten) => rezept.zutaten.some(({ zutat }) => werte.some((wert) => gehoertDazu(zutat, wert, zutaten))),
  maxMinuten: (rezept, minuten) => rezept.zeit.gesamt !== null && rezept.zeit.gesamt <= minuten,
};
for (const art of ['gericht', 'anlass', 'ernaehrung', 'kueche']) {
  TESTS[art] = (rezept, werte) => tagsVon(rezept, art).some((wert) => werte.includes(wert));
}

const istText = (wert) => typeof wert === 'string' && wert.trim() !== '';
const istListe = (wert) => Array.isArray(wert) && wert.length > 0 && wert.every(istText);

/** Fehler in daten/sammlungen.json als Liste von Texten. Leer heißt: alles in Ordnung. */
export function pruefeSammlungen(sammlungen, { zutaten = null, ids = null } = {}) {
  if (!Array.isArray(sammlungen)) return ['muss eine Liste sein'];
  const fehler = [];
  const namen = new Set();
  sammlungen.forEach((sammlung, i) => {
    const ort = istText(sammlung?.name) ? `„${sammlung.name}“` : `Eintrag ${i + 1}`;
    if (!istText(sammlung?.name)) fehler.push(`${ort}: name fehlt`);
    else if (namen.has(sammlung.name)) fehler.push(`${ort}: Name kommt doppelt vor`);
    namen.add(sammlung?.name);

    const { regel, rezepte, zeitraum } = sammlung ?? {};
    const tag = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
    if (zeitraum !== undefined && !(tag.test(zeitraum?.von) && tag.test(zeitraum?.bis))) {
      fehler.push(`${ort}: zeitraum braucht von und bis im Format „MM-TT“, z. B. „12-01“`);
    }
    if ((regel === undefined) === (rezepte === undefined)) {
      fehler.push(`${ort}: braucht entweder regel oder rezepte`);
    } else if (rezepte !== undefined) {
      if (!istListe(rezepte)) fehler.push(`${ort}: rezepte muss eine Liste von ids sein`);
      else if (ids) rezepte.filter((id) => !ids.includes(id)).forEach((id) => fehler.push(`${ort}: Rezept „${id}“ gibt es nicht`));
    } else {
      const eintraege = Object.entries(regel ?? {});
      if (eintraege.length === 0) fehler.push(`${ort}: regel ist leer`);
      for (const [art, wert] of eintraege) {
        if (!Object.hasOwn(TESTS, art)) fehler.push(`${ort}: Regel „${art}“ ist unbekannt`);
        else if (art === 'maxMinuten' ? !(wert > 0) : !istListe(wert)) fehler.push(`${ort}: Wert von „${art}“ stimmt nicht`);
        else if (art === 'zutat' && zutaten) {
          wert.filter((schluessel) => !zutaten[schluessel]).forEach((schluessel) => fehler.push(`${ort}: Zutat „${schluessel}“ steht nicht in zutaten.json`));
        }
      }
    }
  });
  return fehler;
}

/** Innerhalb einer Regelart reicht ein Treffer, mehrere Arten müssen alle passen. */
const passt = (rezept, regel, zutaten) => Object.entries(regel).every(([art, wert]) => TESTS[art](rezept, wert, zutaten));

function automatische(rezepte, eigene, zutaten) {
  const anzahl = new Map();
  for (const rezept of rezepte) {
    for (const schluessel of new Set(rezept.zutaten.map(({ zutat }) => zutat))) {
      anzahl.set(schluessel, (anzahl.get(schluessel) ?? 0) + 1);
    }
  }
  // Was es schon als eigene Sammlung gibt, nicht doppelt anlegen
  const vorhanden = new Set(eigene.map(({ regel }) => JSON.stringify(regel)));
  const namen = new Set(eigene.map(({ name }) => name));
  return [...anzahl]
    .filter(([schluessel, zahl]) => zahl >= AB_REZEPTEN && zutaten[schluessel] && !zutaten[schluessel].grundzutat)
    .map(([schluessel]) => ({
      name: `Mit ${zutaten[schluessel].name}`,
      symbol: symbolVon(schluessel, zutaten),
      regel: { zutat: [schluessel] },
      automatisch: true,
    }))
    .filter(({ name, regel }) => !namen.has(name) && !vorhanden.has(JSON.stringify(regel)))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/**
 * Alle Sammlungen mit mindestens einem Rezept: { name, symbol, zeitraum, automatisch, rezepte, titelrezept }.
 * automatisch: von selbst entstanden, weil eine Hauptzutat in mindestens drei Rezepten vorkommt.
 * Fehlerhafte Einträge werden übergangen, damit die übrigen trotzdem erscheinen.
 */
export function bildeSammlungen(rezepte, definitionen, zutaten) {
  const eigene = (Array.isArray(definitionen) ? definitionen : []).filter((d) => pruefeSammlungen([d]).length === 0);
  const nachId = new Map(rezepte.map((rezept) => [rezept.id, rezept]));
  const schonGezeigt = new Set();
  return [...eigene, ...automatische(rezepte, eigene, zutaten)]
    .map(({ name, symbol = null, zeitraum = null, automatisch = false, regel, rezepte: ids }) => ({
      name,
      symbol,
      zeitraum,
      automatisch,
      rezepte: regel ? rezepte.filter((rezept) => passt(rezept, regel, zutaten)) : ids.map((id) => nachId.get(id)).filter(Boolean),
    }))
    .filter((sammlung) => sammlung.rezepte.length > 0)
    .map((sammlung) => {
      // Möglichst jede Karte mit einem anderen Bild
      const mitBild = sammlung.rezepte.filter(({ bild }) => bild !== null);
      const titelrezept = mitBild.find(({ id }) => !schonGezeigt.has(id)) ?? mitBild[0] ?? sammlung.rezepte[0];
      schonGezeigt.add(titelrezept.id);
      return { ...sammlung, titelrezept };
    });
}

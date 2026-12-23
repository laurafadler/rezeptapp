// Einkaufslisten: Handgriffe nachspielen, Zutaten übernehmen, gleiche Einträge zusammenzählen.
// Eine Liste ist eine Datei einkauf/<id>.json im privaten Repository:
//   { id, name, angelegt, personen, eintraege: [{ id, name, zutat, menge, einheit, rezept, erledigt }] }
// personen: wer die Liste sieht, z. B. ["anna", "ben"]. Fehlt das Feld (Listen von vor dem Teilen),
// gehört die Liste der ersten Person aus daten/personen.json. Das regelt nur die Anzeige, es schützt nichts.
// Jede Änderung ist ein Handgriff, z. B. { art: 'abhaken', ids: ['k3f9x2'], wert: true }.
// Beim Speichern holt das Gerät die neueste Fassung und spielt seine Handgriffe darauf nach.
// Deshalb darf ein Handgriff doppelt ankommen, ohne dass etwas doppelt passiert.

import { kurzTitel, mengeText } from './anzeige.js';
import { rechneZutat, rundeMenge } from './umrechnung.js';
import { ABTEILUNGEN, abteilungVon, symbolVon } from './zutaten.js';
import { findeZutat } from './zutatentext.js';

/** Kurze zufällige Kennung für Einträge, z. B. „k3f9x2“. zufall liefert Zahlen zwischen 0 und 1. */
export function neueId(zufall = Math.random) {
  return Array.from({ length: 6 }, () => '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(zufall() * 36)]).join('');
}

/** Dateiname einer neuen Liste aus ihrem Namen, z. B. „Party Samstag“ → „party-samstag“. Nie doppelt. */
export function listenId(name, vorhandene) {
  const basis = name.toLowerCase()
    .replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'liste';
  let id = basis;
  for (let nummer = 2; vorhandene.includes(id); nummer += 1) id = `${basis}-${nummer}`;
  return id;
}

const istText = (wert) => typeof wert === 'string' && wert.trim() !== '';
const istPerson = (id) => typeof id === 'string' && /^[a-z0-9-]+$/.test(id);
const personenListe = (wert) => [...new Set(Array.isArray(wert) ? wert.filter(istPerson) : [])].sort();

/** Wer die Liste sieht. erste: id der ersten Person aus daten/personen.json, für Listen ohne Feld personen. */
export const personenDerListe = (liste, erste) => (liste.personen.length > 0 ? liste.personen : [erste].filter(Boolean));
const zahlOderNull = (wert) => (Number.isFinite(wert) && wert > 0 ? wert : null);

/** Liest eine Liste aus GitHub und wirft weg, was nicht passt. null, wenn es keine Liste ist. */
export function bereinigeListe(inhalt, id) {
  if (inhalt === null || typeof inhalt !== 'object' || !Array.isArray(inhalt.eintraege)) return null;
  const gesehen = new Set();
  const eintraege = inhalt.eintraege.filter((eintrag) => {
    if (!istText(eintrag?.id) || !istText(eintrag.name) || gesehen.has(eintrag.id)) return false;
    gesehen.add(eintrag.id);
    return true;
  }).map(bereinigeEintrag);
  return {
    id,
    name: istText(inhalt.name) ? inhalt.name.trim() : id,
    angelegt: istText(inhalt.angelegt) ? inhalt.angelegt : '',
    personen: personenListe(inhalt.personen),
    eintraege,
  };
}

function bereinigeEintrag({ id, name, zutat, menge, einheit, rezept, erledigt }) {
  return {
    id,
    name: name.trim(),
    zutat: istText(zutat) ? zutat : null,
    menge: zahlOderNull(menge),
    einheit: istText(einheit) ? einheit : null,
    rezept: istText(rezept) ? rezept : null,
    erledigt: erledigt === true,
  };
}

/**
 * Wendet einen Handgriff auf eine Liste an und gibt die neue Liste zurück (die alte bleibt unverändert).
 * liste ist null, wenn es sie (noch) nicht gibt. Dann wirkt nur „anlegen“.
 *   anlegen     { name, angelegt, personen }   neue Liste, gibt es sie schon, bleibt sie, wie sie ist
 *   umbenennen  { name }
 *   teilen      { person, wert, erste }       wert true = Person sieht die Liste, false = nicht mehr;
 *                                             erste: wem die Liste gehört, solange sie kein Feld personen hat
 *   hinzufuegen { eintraege }        schon vorhandene ids werden übersprungen
 *   abhaken     { ids, wert }        wert true = erledigt, false = zurückholen
 *   entfernen   { ids }
 */
export function wendeAn(liste, handgriff) {
  if (handgriff.art === 'anlegen') {
    return liste ?? {
      id: handgriff.liste, name: handgriff.name, angelegt: handgriff.angelegt ?? '', personen: personenListe(handgriff.personen), eintraege: [],
    };
  }
  if (liste === null) return null;
  const ids = new Set(handgriff.ids ?? []);
  switch (handgriff.art) {
    case 'umbenennen':
      return istText(handgriff.name) ? { ...liste, name: handgriff.name.trim() } : liste;
    case 'teilen': {
      if (!istPerson(handgriff.person)) return liste;
      const andere = personenDerListe(liste, handgriff.erste).filter((id) => id !== handgriff.person);
      return { ...liste, personen: personenListe(handgriff.wert ? [...andere, handgriff.person] : andere) };
    }
    case 'hinzufuegen': {
      const vorhanden = new Set(liste.eintraege.map(({ id }) => id));
      const neu = handgriff.eintraege.filter(({ id }) => !vorhanden.has(id)).map(bereinigeEintrag);
      return { ...liste, eintraege: [...liste.eintraege, ...neu] };
    }
    case 'abhaken':
      return {
        ...liste,
        eintraege: liste.eintraege.map((eintrag) => (ids.has(eintrag.id) ? { ...eintrag, erledigt: handgriff.wert === true } : eintrag)),
      };
    case 'entfernen':
      return { ...liste, eintraege: liste.eintraege.filter(({ id }) => !ids.has(id)) };
    default:
      return liste;
  }
}

export const spieleNach = (liste, handgriffe) => handgriffe.reduce(wendeAn, liste);

/**
 * Einträge für die Zutaten eines Rezepts mit den gewählten Portionen.
 * nummern: Stellen in rezept.zutaten, die mitkommen. Mengen sind umgerechnet, aber ungerundet,
 * bei Spannen („2–3 Zehen“) zählt die obere Grenze.
 */
export function eintraegeAusRezept(rezept, faktor, nummern, { umrechnung, zutaten, neueKennung = neueId }) {
  return nummern.map((nummer) => {
    const zutat = rezept.zutaten[nummer];
    const { menge, mengeBis, einheit } = rechneZutat(zutat, faktor, umrechnung, { runden: false });
    const wert = mengeBis ?? menge;
    return {
      id: neueKennung(),
      name: zutaten[zutat.zutat]?.name ?? zutat.name,
      zutat: zutat.zutat ?? null,
      menge: wert === null ? null : Math.round(wert * 100) / 100,
      einheit: wert === null ? null : einheit,
      rezept: rezept.id,
      erledigt: false,
    };
  });
}

/** Zutaten, die beim Übernehmen zunächst abgewählt sind: Grundzutaten wie Salz und Öl. */
export const vorabAbgewaehlt = (rezept, zutaten) =>
  rezept.zutaten.flatMap((zutat, nummer) => (zutaten[zutat.zutat]?.grundzutat ? [nummer] : []));

/** Eigener Eintrag aus dem Eingabefeld. Erkennt bekannte Zutaten, damit „Milch“ ins Kühlregal kommt. */
export function eigenerEintrag(text, zutaten, neueKennung = neueId) {
  const name = text.trim().replace(/\s+/g, ' ');
  if (name === '') return null;
  return { id: neueKennung(), name, zutat: findeZutat(name, zutaten), menge: null, einheit: null, rezept: null, erledigt: false };
}

// Gramm und Milliliter werden zusammengezählt, auch über kg und l hinweg. EL, Stück, Packung … bleiben stehen.
const GRUNDEINHEIT = { g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], cl: ['ml', 10], l: ['ml', 1000] };

/** Gesamtmenge mehrerer Einträge als Text, z. B. „500 g“, „1,5 kg“ oder „200 g + 1 Packung“. */
export function mengeSumme(eintraege, einheiten) {
  const summen = new Map();
  for (const { menge, einheit } of eintraege) {
    if (menge === null) continue;
    const [grund, faktor] = GRUNDEINHEIT[einheit] ?? [einheit, 1];
    summen.set(grund, (summen.get(grund) ?? 0) + menge * faktor);
  }
  return [...summen].map(([einheit, wert]) => {
    // Erst in g oder ml runden, dann in kg oder l umstellen, sonst würden aus 1100 ml „1 l“
    const menge = rundeMenge(wert);
    const gross = { g: 'kg', ml: 'l' }[einheit];
    if (gross && menge >= 1000) return mengeText({ menge: menge / 1000, mengeBis: null, einheit: gross }, einheiten);
    return mengeText({ menge, mengeBis: null, einheit }, einheiten);
  }).join(' + ');
}

/** Gleiche Zutat oder gleicher eigener Text = eine Zeile. */
const schluesselVon = ({ zutat, name }) => zutat ?? `name:${name.toLowerCase()}`;

/**
 * Liste für die Anzeige: offene Zeilen nach Abteilung, erledigte am Ende.
 * titel: Map von Rezept-id zu Titel, für „Curry, Ofengemüse“ unter dem Namen.
 * Zeile: { schluessel, name, ids, menge, herkunft, erledigt }
 */
export function ordneListe(liste, { zutaten, einheiten, titel = new Map() }) {
  const zeilen = new Map();
  for (const eintrag of liste.eintraege) {
    const schluessel = `${eintrag.erledigt ? 'x' : 'o'}|${schluesselVon(eintrag)}`;
    if (!zeilen.has(schluessel)) zeilen.set(schluessel, []);
    zeilen.get(schluessel).push(eintrag);
  }
  const fertig = [...zeilen.values()].map((eintraege) => {
    const [erster] = eintraege;
    const herkunft = [...new Set(eintraege.map(({ rezept }) => (rezept === null ? 'eigener Eintrag' : kurzTitel(titel.get(rezept) ?? ''))))]
      .filter(Boolean);
    return {
      schluessel: schluesselVon(erster),
      name: erster.rezept !== null && erster.zutat ? (zutaten[erster.zutat]?.name ?? erster.name) : erster.name,
      ids: eintraege.map(({ id }) => id),
      menge: mengeSumme(eintraege, einheiten),
      herkunft: herkunft.join(', '),
      abteilung: erster.zutat ? abteilungVon(erster.zutat, zutaten) : 'Sonstiges',
      symbol: erster.zutat ? symbolVon(erster.zutat, zutaten) : null,
      erledigt: erster.erledigt,
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'de'));

  const offen = fertig.filter(({ erledigt }) => !erledigt);
  return {
    abteilungen: ABTEILUNGEN
      .map((abteilung) => ({ abteilung, zeilen: offen.filter((zeile) => zeile.abteilung === abteilung) }))
      .filter(({ zeilen: liste }) => liste.length > 0),
    erledigt: fertig.filter(({ erledigt }) => erledigt),
    anzahlOffen: offen.length,
  };
}

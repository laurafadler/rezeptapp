// Formular „Rezept anlegen und ändern“: macht aus einem Rezept die Felder des Formulars und zurück.
// Der Stand des Formulars ist ein einfaches Objekt, das sich als Entwurf speichern lässt:
//   { titel, beschreibung, portionenMenge, portionenEinheit, zeitAktiv, zeitGesamt,
//     zutaten: [{ text, vorlage }], schritte: [{ text, vorlage }], tags: { gericht, anlass, ernaehrung, kueche },
//     quelleName, quelleUrl, notizen, pruefen: [Text] }
// vorlage ist die Zutat oder der Schritt aus dem gespeicherten Rezept (null bei neuen Zeilen).
// Bleibt eine Zeile unverändert, wird die Vorlage unverändert übernommen, samt „original“ und „geschaetzt“.

import { pruefeRezept, istSichererLink } from './pruefung.js';
import { dauerInMinuten, leseRezepttext, markiereMengen, markiereTemperaturen, minutenAusText, neueRezeptId } from './rezepttext.js';
import { findeZutat, leseZahl, leseZutatenzeile } from './zutatentext.js';

export const TAG_ARTEN = [
  { art: 'gericht', name: 'Gericht' },
  { art: 'anlass', name: 'Anlass' },
  { art: 'ernaehrung', name: 'Ernährung' },
  { art: 'kueche', name: 'Küche' },
];

/** Vorschläge, auch wenn noch kein Rezept diesen Tag trägt. */
export const TAG_VORSCHLAEGE = {
  gericht: ['Hauptgericht', 'Vorspeise', 'Beilage', 'Salat', 'Suppe', 'Snack', 'Dip', 'Dessert', 'Kuchen', 'Frühstück'],
  anlass: ['Party', 'Weihnachten', 'Grillen'],
  ernaehrung: ['vegetarisch', 'vegan'],
  kueche: [],
};

/** Alle Tags je Art aus Vorschlägen und vorhandenen Rezepten, alphabetisch. */
export function tagAuswahl(rezepte) {
  const auswahl = {};
  for (const { art } of TAG_ARTEN) {
    const werte = new Set(TAG_VORSCHLAEGE[art]);
    for (const rezept of rezepte) (rezept.tags[art] ?? []).forEach((tag) => werte.add(tag));
    auswahl[art] = [...werte].sort((a, b) => a.localeCompare(b, 'de'));
  }
  return auswahl;
}

const zahlText = (zahl) => zahl.toLocaleString('de-DE', { maximumFractionDigits: 3, useGrouping: false });
const normal = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim();

/** Einheiten mit ihren angezeigten Namen als zusätzliche Schreibweisen, damit „1,5 cups (US) Mehl“ wieder lesbar ist. */
function lesbareEinheiten(einheiten) {
  return Object.fromEntries(Object.entries(einheiten).map(([schluessel, einheit]) => [schluessel,
    { ...einheit, schreibweisen: [...(einheit.schreibweisen ?? []), einheit.name, einheit.mehrzahl].filter(Boolean) }]));
}

/** Eine Zutat als Zeile im Formular, z. B. „1,5 cups (US) Weizenmehl (Type 405)“ oder „2-3 Zehen Knoblauch“. */
export function zutatZeilenText({ menge, mengeBis, einheit, name }, einheiten) {
  const teile = [];
  if (menge !== null) teile.push(mengeBis === null ? zahlText(menge) : `${zahlText(menge)}-${zahlText(mengeBis)}`);
  if (einheit !== null) {
    const { name: einzahl, mehrzahl } = einheiten[einheit] ?? { name: einheit, mehrzahl: einheit };
    teile.push((mengeBis ?? menge ?? 1) > 1 ? mehrzahl : einzahl);
  }
  teile.push(name);
  return teile.join(' ');
}

/** Ein Schritt als Text im Formular: Temperaturen und Mengen stehen wieder so da wie in der Quelle. */
export function schrittEingabeText({ text, temperaturen, mengen = [] }) {
  return text
    .replace(/\{t(\d+)\}/g, (platzhalter, nummer) => temperaturen[nummer - 1]?.original ?? platzhalter)
    .replace(/\{m(\d+)\}/g, (platzhalter, nummer) => mengen[nummer - 1]?.original ?? platzhalter);
}

/** „Teig:“ beginnt eine Gruppe. Zeilen mit Menge („2 Eier:“) zählen nicht dazu. */
export function gruppeVon(zeile) {
  const text = zeile.trim();
  if (!/:$/.test(text) || /^[\d½¼¾⅓⅔⅛]/.test(text)) return null;
  return text.slice(0, -1).trim() || null;
}

export function leeresFormular() {
  return {
    titel: '', beschreibung: '', portionenMenge: '', portionenEinheit: 'Portionen', zeitAktiv: '', zeitGesamt: '',
    zutaten: [{ text: '', vorlage: null }], schritte: [{ text: '', vorlage: null }],
    tags: { gericht: [], anlass: [], ernaehrung: [], kueche: [] },
    quelleName: '', quelleUrl: '', notizen: '', pruefen: [],
  };
}

/** Felder des Formulars für ein gespeichertes Rezept. */
export function formularAusRezept(rezept, einheiten) {
  const zutaten = [];
  let gruppe = null;
  for (const zutat of rezept.zutaten) {
    if ((zutat.gruppe ?? null) !== gruppe && zutat.gruppe) zutaten.push({ text: `${zutat.gruppe}:`, vorlage: null });
    gruppe = zutat.gruppe ?? null;
    zutaten.push({ text: zutatZeilenText(zutat, einheiten), vorlage: zutat });
  }
  return {
    titel: rezept.titel,
    beschreibung: rezept.beschreibung,
    portionenMenge: rezept.portionen.menge === null ? '' : zahlText(rezept.portionen.menge),
    portionenEinheit: rezept.portionen.einheit,
    zeitAktiv: rezept.zeit.aktiv === null ? '' : String(rezept.zeit.aktiv),
    zeitGesamt: rezept.zeit.gesamt === null ? '' : String(rezept.zeit.gesamt),
    zutaten,
    schritte: rezept.schritte.map((schritt) => ({ text: schrittEingabeText(schritt), vorlage: schritt })),
    tags: Object.fromEntries(TAG_ARTEN.map(({ art }) => [art, [...(rezept.tags[art] ?? [])]])),
    quelleName: rezept.quelle.name,
    quelleUrl: rezept.quelle.url,
    notizen: rezept.notizen,
    pruefen: [...rezept.pruefen],
  };
}

/** Felder des Formulars aus dem Text, den der Claude-Chat liefert (siehe ANWEISUNG in rezepttext.js). */
export function formularAusText(text) {
  const gelesen = leseRezepttext(text);
  const zeilen = (liste) => (liste.length > 0 ? liste : ['']).map((eintrag) => ({ text: eintrag, vorlage: null }));
  return {
    ...leeresFormular(),
    titel: gelesen.titel,
    beschreibung: gelesen.beschreibung,
    portionenMenge: gelesen.portionen ? zahlText(gelesen.portionen.menge) : '',
    portionenEinheit: gelesen.portionen?.einheit ?? 'Portionen',
    zeitAktiv: gelesen.zeitAktiv === null ? '' : String(gelesen.zeitAktiv),
    zeitGesamt: gelesen.zeitGesamt === null ? '' : String(gelesen.zeitGesamt),
    zutaten: zeilen(gelesen.zutaten),
    schritte: zeilen(gelesen.schritte),
    tags: gelesen.tags,
    quelleName: gelesen.quelle.name,
    quelleUrl: gelesen.quelle.url,
    notizen: gelesen.notizen,
    pruefen: gelesen.pruefen,
  };
}

/**
 * Was die App in einer Zutatenzeile erkennt, für den Hinweis unter dem Feld.
 * { istGruppe: true, gruppe } für Gruppenzeilen, sonst { original, menge, mengeBis, einheit, name, zutat } (zutat '', wenn unbekannt).
 */
export function erkenneZutat(zeile, { einheiten, zutaten }) {
  const text = zeile.text.trim();
  if (text === '') return null;
  const gruppe = gruppeVon(text);
  if (gruppe) return { istGruppe: true, gruppe };
  return leseZutat(zeile, { einheiten, zutaten });
}

function leseZutat({ text, vorlage }, { einheiten, zutaten }) {
  const eingabe = text.trim();
  if (vorlage && eingabe === zutatZeilenText(vorlage, einheiten)) return { ...vorlage };
  const gelesen = leseZutatenzeile(eingabe, lesbareEinheiten(einheiten));
  // Gleicher Name: Zuordnung behalten (sie wurde beim Import von Hand geprüft)
  const gleicherName = vorlage && normal(gelesen.name) === normal(vorlage.name);
  const zutat = gleicherName ? vorlage.zutat : (findeZutat(gelesen.name, zutaten) ?? '');
  // Dieselbe Zutat mit anderer Menge: Wortlaut der Quelle bleibt. Sonst ist die Eingabe der neue Wortlaut.
  const original = vorlage && zutat !== '' && zutat === vorlage.zutat ? vorlage.original : eingabe;
  return { original, menge: gelesen.menge, mengeBis: gelesen.mengeBis, einheit: gelesen.einheit, name: gelesen.name, zutat };
}

/** Zutaten aus den Zeilen des Formulars. unbekannt: Namen ohne Eintrag in zutaten.json. */
export function leseZutaten(zeilen, { einheiten, zutaten }) {
  const ergebnis = [];
  const unbekannt = [];
  let gruppe = null;
  for (const zeile of zeilen) {
    if (zeile.text.trim() === '') continue;
    const neueGruppe = gruppeVon(zeile.text);
    if (neueGruppe) {
      gruppe = neueGruppe;
      continue;
    }
    const zutat = leseZutat(zeile, { einheiten, zutaten });
    if (zutat.zutat === '') unbekannt.push(zutat.name);
    ergebnis.push({ gruppe, ...Object.fromEntries(Object.entries(zutat).filter(([feld]) => feld !== 'gruppe')) });
  }
  return { zutaten: ergebnis, unbekannt };
}

/** Was die App in einem Schritt erkennt: { temperaturen: [Text], mengen: [Text], minuten }. */
export function erkenneSchritt(zeile, einheiten) {
  const schritt = leseSchritt(zeile, einheiten);
  if (!schritt) return null;
  const originale = (liste = []) => liste.map(({ original }) => original);
  return { temperaturen: originale(schritt.temperaturen), mengen: originale(schritt.mengen), minuten: schritt.minuten };
}

function leseSchritt({ text, vorlage }, einheiten) {
  const eingabe = text.trim();
  if (eingabe === '') return null;
  if (vorlage && eingabe === schrittEingabeText(vorlage)) return vorlage;
  const { text: ohneTemperaturen, temperaturen } = markiereTemperaturen(eingabe);
  const { text: markiert, mengen } = markiereMengen(ohneTemperaturen, einheiten);
  // Die Art (Ofen, Kern) einer Temperatur, die schon da war, bleibt
  for (const temperatur of temperaturen) {
    const alt = vorlage?.temperaturen.find(({ original }) => original === temperatur.original);
    if (alt) temperatur.art = alt.art;
  }
  // ebenso „pro Stück“ an einer Menge
  for (const menge of mengen) {
    if (vorlage?.mengen?.some(({ original, fest }) => fest && original === menge.original)) menge.fest = true;
  }
  let minuten = minutenAusText(eingabe);
  if (minuten === null && vorlage?.minuten && eingabe.includes(String(vorlage.minuten))) minuten = vorlage.minuten;
  // Mengen im Text rechnet der Portionsrechner mit (Liste nur, wenn es welche gibt)
  return { text: markiert, minuten, temperaturen, ...(mengen.length ? { mengen } : {}) };
}

export const leseSchritte = (zeilen, einheiten) => zeilen.map((zeile) => leseSchritt(zeile, einheiten)).filter(Boolean);

const HINWEIS_NEUE_ZUTAT = 'Neue Zutat „';
const hinweisNeueZutat = (name) => `${HINWEIS_NEUE_ZUTAT}${name}“: wird beim nächsten Import am Laptop eingeordnet.`;

/** Zahl aus dem Formular: leer → null, sonst eine Zahl größer als 0 oder NaN. */
function zahlAus(text) {
  const eingabe = String(text).trim();
  if (eingabe === '') return null;
  const zahl = leseZahl(eingabe);
  return Number.isFinite(zahl) && zahl > 0 ? zahl : Number.NaN;
}

function minutenAus(text) {
  if (String(text).trim() === '') return null;
  return dauerInMinuten(text) ?? Number.NaN;
}

const QUELLEN = [
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)chefkoch\.de$/, 'chefkoch'],
  [/kptncook/, 'kptncook'],
  [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
];

/** Art der Quelle aus dem Link, z. B. „instagram“. null ohne Link. */
export function quelleTyp(url) {
  if (!istSichererLink(url)) return null;
  const host = new URL(url).hostname.toLowerCase();
  return QUELLEN.find(([muster]) => muster.test(host))?.[1] ?? 'webseite';
}

/**
 * Macht aus dem Formular ein Rezept im vereinbarten Format.
 * alt: das gespeicherte Rezept beim Ändern, sonst null. ids: vorhandene ids (für neue Rezepte).
 * bild: Dateiname des Bilds, null ohne Bild oder 'neu' für ein neues Foto (wird zu „<id>.jpg“). heute: „JJJJ-MM-TT“.
 * Ergebnis: { rezept, fehler: [verständliche Meldung] }. Bei Fehlern ist rezept null.
 */
export function rezeptAusFormular(stand, { alt = null, einheiten, zutaten, heute, ids = [], bild = null }) {
  const fehler = [];
  const titel = stand.titel.trim();
  if (titel === '') fehler.push('Bitte einen Titel eingeben.');

  const portionenMenge = zahlAus(stand.portionenMenge);
  if (Number.isNaN(portionenMenge)) fehler.push('Portionen: Bitte eine Zahl eingeben, z. B. 4.');
  const aktiv = minutenAus(stand.zeitAktiv);
  const gesamt = minutenAus(stand.zeitGesamt);
  if (Number.isNaN(aktiv)) fehler.push('Arbeitszeit: Bitte die Minuten als Zahl eingeben, z. B. 20.');
  if (Number.isNaN(gesamt)) fehler.push('Gesamtzeit: Bitte die Minuten als Zahl eingeben, z. B. 45.');
  if (aktiv > 0 && gesamt > 0 && aktiv > gesamt) fehler.push('Die Arbeitszeit ist länger als die Gesamtzeit.');

  const { zutaten: zutatenListe, unbekannt } = leseZutaten(stand.zutaten, { einheiten, zutaten });
  if (zutatenListe.length === 0) fehler.push('Bitte mindestens eine Zutat eingeben.');
  const schritte = leseSchritte(stand.schritte, einheiten);
  if (schritte.length === 0) fehler.push('Bitte mindestens einen Schritt eingeben.');

  const url = stand.quelleUrl.trim();
  if (url !== '' && !istSichererLink(url)) fehler.push('Der Link zur Quelle muss mit https:// beginnen.');
  if (fehler.length > 0) return { rezept: null, fehler };

  const portionen = { menge: portionenMenge, einheit: stand.portionenEinheit.trim() || 'Portionen' };
  if (alt?.portionen.geschaetzt && alt.portionen.menge === portionen.menge && alt.portionen.einheit === portionen.einheit) {
    portionen.geschaetzt = true;
  }
  const zeit = { aktiv, gesamt };
  if (alt?.zeit.geschaetzt && alt.zeit.aktiv === aktiv && alt.zeit.gesamt === gesamt) zeit.geschaetzt = true;

  const typ = alt && alt.quelle.url === url ? alt.quelle.typ : (quelleTyp(url) ?? alt?.quelle.typ ?? 'eigenes');
  const tags = Object.fromEntries(TAG_ARTEN.map(({ art }) =>
    [art, [...new Set((stand.tags[art] ?? []).map((tag) => tag.trim()).filter(Boolean))]]));
  const pruefen = [
    ...stand.pruefen.filter((punkt) => !punkt.startsWith(HINWEIS_NEUE_ZUTAT)),
    ...[...new Set(unbekannt)].map(hinweisNeueZutat),
  ];

  const id = alt?.id ?? neueRezeptId(titel, ids);
  const rezept = {
    id,
    titel,
    beschreibung: stand.beschreibung.trim(),
    portionen,
    zeit,
    bild: bild === 'neu' ? `${id}.jpg` : bild,
    quelle: { typ, name: stand.quelleName.trim(), url },
    tags,
    zutaten: zutatenListe,
    schritte,
    notizen: stand.notizen.trim(),
    pruefen,
    hinzugefuegt: alt?.hinzugefuegt ?? heute,
  };
  // Sicherheitsnetz: Was das Formular durchlässt, muss auch das Format erfüllen
  const formatFehler = pruefeRezept(rezept, { einheiten });
  if (formatFehler.length > 0) return { rezept: null, fehler: formatFehler };
  return { rezept, fehler: [] };
}

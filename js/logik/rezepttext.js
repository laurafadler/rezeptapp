// Liest Rezepte aus Text: Temperaturen und Zeiten in Schritten, Dauerangaben und das Textformat,
// das der Claude-Chat für „Rezept einfügen“ liefert. Genutzt von der App und vom Import am Laptop.

import { findeEinheit, leseZahl, ZAHL } from './zutatentext.js';

/** Dateiname aus dem Titel, z. B. „Blätterteig Pizza - Schnecken“ → „blaetterteig-pizza-schnecken“. */
export function alsId(titel) {
  const id = titel.toLowerCase()
    .replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (id.length <= 60) return id;
  return id.slice(0, 60).replace(/-[^-]*$/, '');
}

/** Wie alsId, aber nie eine, die es schon gibt: „pancakes“, „pancakes-2“, … */
export function neueRezeptId(titel, vorhandene) {
  const basis = alsId(titel) || 'rezept';
  let id = basis;
  for (let nummer = 2; vorhandene.includes(id); nummer += 1) id = `${basis}-${nummer}`;
  return id;
}

/** Ersetzt Temperaturen im Text durch {t1}, {t2} … */
export function markiereTemperaturen(schritt) {
  const temperaturen = [];
  const art = /kern/i.test(schritt) ? 'kern'
    : /ofen|back|umluft|ober-|unterhitze|grill|oven|bake|roast/i.test(schritt) ? 'ofen' : 'sonstige';
  const ergebnis = schritt.replace(/(\d{1,3})\s*(?:°\s*([CF])\b|°|Grad(?:\s+Celsius)?|degrees\s*([CF])\b)/g,
    (original, wert, einheitZeichen, einheitWort) => {
      temperaturen.push({ original: original.trim(), wert: Number(wert), einheit: einheitZeichen ?? einheitWort ?? 'C', art });
      return `{t${temperaturen.length}}`;
    });
  return { text: ergebnis, temperaturen };
}

// Eine Zahl, die nicht Teil eines Worts, einer anderen Zahl oder eines Platzhalters wie {t1} ist
const MENGE_IM_TEXT = new RegExp(String.raw`(?<![\p{L}\p{N}{.,/])(${ZAHL})(?:\s*(?:-|–|bis)\s*(${ZAHL}))?\s*`, 'gu');
// „in 4 Stücke schneiden“ ist keine Menge
const NICHT_IN_SCHRITTEN = new Set(['stueck']);

/**
 * Ersetzt Mengen mit Einheit („2 EL“, „60 ml“, „1–2 Prisen“) durch {m1}, {m2} …, damit der Portionsrechner
 * sie mitrechnet. Zahlen ohne Einheit („2 Eier“, „1 cm“) bleiben stehen.
 */
export function markiereMengen(schritt, einheiten) {
  const mengen = [];
  let ergebnis = '';
  let bisher = 0;
  for (const treffer of schritt.matchAll(MENGE_IM_TEXT)) {
    const nachZahl = treffer.index + treffer[0].length;
    const einheit = findeEinheit(schritt.slice(nachZahl), einheiten);
    if (!einheit || NICHT_IN_SCHRITTEN.has(einheit.schluessel)) continue;
    const ende = nachZahl + einheit.laenge;
    const menge = leseZahl(treffer[1]);
    const bis = treffer[2] ? leseZahl(treffer[2]) : null;
    mengen.push({
      original: schritt.slice(treffer.index, ende), menge, mengeBis: bis !== null && bis > menge ? bis : null, einheit: einheit.schluessel,
    });
    ergebnis += `${schritt.slice(bisher, treffer.index)}{m${mengen.length}}`;
    bisher = ende;
  }
  return { text: ergebnis + schritt.slice(bisher), mengen };
}

const ZEITZAHL = String.raw`(\d+(?:[.,]\d+)?|½)`;
const STUNDEN = String.raw`Stunden|Stunde|Std\.?|hours?|hrs?\.?|h`;
const MINUTEN = String.raw`Minuten|Minute|Min\.?|minutes?|mins?\.?`;
const ZEITANGABE = new RegExp(
  String.raw`${ZEITZAHL}(?:\s*(?:-|–|bis|to)\s*${ZEITZAHL})?\s*(${STUNDEN}|${MINUTEN})(?![\p{L}])`, 'giu');

const zeitZahl = (text) => (text === '½' ? 0.5 : leseZahl(text));
const istStunde = (einheit) => new RegExp(`^(?:${STUNDEN})$`, 'i').test(einheit);

/** Alle Zeitangaben im Text: [{ minuten, start, ende }]. Bei Spannen („10–15 Minuten“) zählt der kleinere Wert. */
function zeitangaben(text) {
  return [...text.matchAll(ZEITANGABE)].map((treffer) => ({
    minuten: zeitZahl(treffer[1]) * (istStunde(treffer[3]) ? 60 : 1),
    start: treffer.index,
    ende: treffer.index + treffer[0].length,
  }));
}

/**
 * Minuten für den Timer eines Schritts, z. B. „20 Minuten backen“ → 20, „1 Stunde 30 Minuten“ → 90.
 * Nennt der Schritt mehrere getrennte Zeiten, ist unklar, welche gemeint ist: dann null.
 */
export function minutenAusText(text) {
  const angaben = zeitangaben(text);
  if (angaben.length === 1) return Math.round(angaben[0].minuten) || null;
  if (angaben.length === 2 && /^\s*(?:und\s*)?$/i.test(text.slice(angaben[0].ende, angaben[1].start))) {
    return Math.round(angaben[0].minuten + angaben[1].minuten) || null;
  }
  return null;
}

/** Dauer wie „1 Std. 10 Min.“, „45 Minuten“ oder nur „45“ (Minuten). null, wenn nichts zu lesen ist. */
export function dauerInMinuten(text) {
  const eingabe = String(text ?? '').trim();
  if (/^\d+(?:[.,]\d+)?$/.test(eingabe)) return Math.round(leseZahl(eingabe)) || null;
  const summe = zeitangaben(eingabe).reduce((gesamt, { minuten }) => gesamt + minuten, 0);
  return Math.round(summe) || null;
}

// ---------- Textformat für „Rezept einfügen“ ----------

/** Anweisung für den Claude-Chat. Die App kopiert sie, eingefügt wird sie im Chat zusammen mit dem Screenshot. */
export const ANWEISUNG = `Lies das Rezept aus dem Bild, Video oder Text, das ich dir schicke. Gib es genau in diesem Format zurück, als reinen Text in einem Codeblock, ohne weitere Erklärungen:

Titel: …
Beschreibung: ein kurzer Satz
Portionen: 4 Portionen
Arbeitszeit: 20 Minuten
Gesamtzeit: 45 Minuten
Gericht: Hauptgericht
Anlass: …
Ernährung: vegetarisch
Küche: italienisch
Quelle: Name des Accounts oder der Seite, Link

Zutaten
Für den Teig:
1 1/2 cups Weizenmehl
1 Prise Salz

Zubereitung
1. …
2. …

Notizen
…

Unklar
- …

Regeln:
- Übersetze alles ins Deutsche. Mengen und Einheiten der Zutaten bleiben aber genau wie in der Quelle (z. B. „1 1/2 cups“, „2 tbsp“, „1 stick“). Nicht umrechnen, die App rechnet selbst.
- Achte auf falsche Freunde: baking soda = Natron, baking powder = Backpulver, cornstarch = Speisestärke, heavy cream = Schlagsahne, cilantro = Koriandergrün.
- Eine Zutat pro Zeile, die Menge zuerst. Spannen als „2-3 Zehen Knoblauch“. Eine Gruppe beginnt mit einer Zeile, die mit Doppelpunkt endet.
- Schritte knapp in eigenen Worten, in der Reihenfolge, in der man kocht. Temperaturen mit Zahl und Einheit (180 °C oder 350 °F), Kerntemperaturen als „Kerntemperatur 74 °C“, Zeiten mit „Minuten“ oder „Stunden“. Jede Menge gehört in die Zutatenliste. Braucht ein Schritt nur einen Teil, nenne ihn mit Zahl und Einheit (z. B. „2 EL Milch“), die App rechnet ihn mit.
- Erfinde nichts. Fehlt eine Angabe, lass die Zeile weg und schreib unter „Unklar“, was fehlt oder unsicher ist. Bei Fleisch, Geflügel, Fisch und Eiern Sicherheitshinweise vollständig angeben.
- Gericht ist eins oder mehrere von: Hauptgericht, Vorspeise, Beilage, Salat, Suppe, Snack, Dip, Dessert, Kuchen, Frühstück, Brot, Getränk. Mehrere mit Komma trennen, ebenso bei Anlass, Ernährung und Küche.
- Tipps aus der Quelle kommen unter „Notizen“.`;

const ABSCHNITTE = {
  zutaten: 'zutaten',
  zubereitung: 'schritte',
  schritte: 'schritte',
  anleitung: 'schritte',
  notizen: 'notizen',
  tipps: 'notizen',
  unklar: 'pruefen',
  'bitte pruefen': 'pruefen',
  'offene punkte': 'pruefen',
};

const KOPFFELDER = {
  titel: 'titel',
  name: 'titel',
  beschreibung: 'beschreibung',
  portionen: 'portionen',
  ergibt: 'portionen',
  arbeitszeit: 'zeitAktiv',
  'aktive zeit': 'zeitAktiv',
  zubereitungszeit: 'zeitAktiv',
  gesamtzeit: 'zeitGesamt',
  zeit: 'zeitGesamt',
  gericht: 'gericht',
  anlass: 'anlass',
  ernaehrung: 'ernaehrung',
  kueche: 'kueche',
  quelle: 'quelle',
  link: 'link',
};

const schluesselwort = (text) => text.toLowerCase().trim()
  .replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss');

/** Markdown-Schmuck entfernen: „## Zutaten“, „**Titel:**“, Aufzählungszeichen. */
const ohneSchmuck = (zeile) => zeile.replace(/\*\*|__/g, '').replace(/^\s*#+\s*/, '').trim();
const ohneAufzaehlung = (zeile) => zeile.replace(/^\s*(?:[-•*·]|\u2013)\s+/, '').trim();

const liste = (text) => text.split(/\s*[,;]\s*/).map((teil) => teil.trim()).filter(Boolean);

/**
 * Liest ein Rezept im Textformat der ANWEISUNG. Verzeiht vieles: Markdown, Aufzählungszeichen,
 * Schritte mit oder ohne Nummern. Ohne Überschriften wird die erste Zeile zum Titel.
 * Ergebnis: { titel, beschreibung, portionen: { menge, einheit } | null, zeitAktiv, zeitGesamt,
 *   tags: { gericht, anlass, ernaehrung, kueche }, quelle: { name, url }, zutaten: [Zeile], schritte: [Text],
 *   notizen, pruefen: [Text] }
 */
export function leseRezepttext(eingabe) {
  const ergebnis = {
    titel: '', beschreibung: '', portionen: null, zeitAktiv: null, zeitGesamt: null,
    tags: { gericht: [], anlass: [], ernaehrung: [], kueche: [] },
    quelle: { name: '', url: '' }, zutaten: [], schritte: [], notizen: '', pruefen: [],
  };
  const zeilen = eingabe.replace(/\r/g, '').split('\n').filter((zeile) => !/^\s*```/.test(zeile)).map(ohneSchmuck);
  let abschnitt = 'kopf';
  const notizen = [];

  for (const zeile of zeilen) {
    if (zeile === '') {
      // Leerzeile trennt Schritte ohne Nummern
      if (abschnitt === 'schritte' && ergebnis.schritte.at(-1) !== '') ergebnis.schritte.push('');
      continue;
    }
    const ueberschrift = ABSCHNITTE[schluesselwort(zeile.replace(/:\s*$/, ''))];
    if (ueberschrift) {
      abschnitt = ueberschrift;
      continue;
    }
    if (abschnitt === 'kopf') {
      const feld = zeile.match(/^([^:]{2,25}):\s*(.*)$/);
      const art = feld ? KOPFFELDER[schluesselwort(feld[1])] : null;
      if (!art) {
        if (ergebnis.titel === '') ergebnis.titel = zeile;
        else ergebnis.beschreibung = [ergebnis.beschreibung, zeile].filter(Boolean).join(' ');
        continue;
      }
      const wert = feld[2].trim();
      if (art === 'titel' || art === 'beschreibung') ergebnis[art] = wert;
      else if (art === 'portionen') {
        const treffer = wert.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
        ergebnis.portionen = treffer
          ? { menge: leseZahl(treffer[1]), einheit: treffer[2].trim() || 'Portionen' }
          : null;
      } else if (art === 'zeitAktiv' || art === 'zeitGesamt') ergebnis[art] = dauerInMinuten(wert);
      else if (art === 'quelle' || art === 'link') {
        const url = wert.match(/https?:\/\/\S+/)?.[0] ?? '';
        if (url) ergebnis.quelle.url = url;
        const name = wert.replace(url, '').replace(/[\s,;–-]+$/, '').replace(/^[\s,;–-]+/, '').trim();
        if (art === 'quelle' && name) ergebnis.quelle.name = name;
      } else ergebnis.tags[art] = liste(wert);
      continue;
    }
    if (abschnitt === 'zutaten') ergebnis.zutaten.push(ohneAufzaehlung(zeile));
    else if (abschnitt === 'notizen') notizen.push(ohneAufzaehlung(zeile));
    else if (abschnitt === 'pruefen') ergebnis.pruefen.push(ohneAufzaehlung(zeile));
    else if (abschnitt === 'schritte') {
      const nummer = zeile.match(/^\s*(?:Schritt\s*)?\d+\s*[.):]\s*(.*)$/i);
      const text = nummer ? nummer[1] : ohneAufzaehlung(zeile);
      const neu = nummer || /^\s*[-•*·]\s/.test(zeile) || ergebnis.schritte.length === 0 || ergebnis.schritte.at(-1) === '';
      if (neu) {
        if (ergebnis.schritte.at(-1) === '') ergebnis.schritte.pop();
        ergebnis.schritte.push(text);
      } else {
        ergebnis.schritte[ergebnis.schritte.length - 1] += ` ${text}`;
      }
    }
  }
  ergebnis.schritte = ergebnis.schritte.map((schritt) => schritt.trim()).filter(Boolean);
  ergebnis.pruefen = ergebnis.pruefen.filter((punkt) => !/^(?:-|–|…|keine?s?|nichts)\.?$/i.test(punkt));
  ergebnis.notizen = notizen.join('\n');
  return ergebnis;
}

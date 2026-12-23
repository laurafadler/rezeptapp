// Prüft, ob ein Rezept das vereinbarte Format hat.
// Bekommt alle Daten als Parameter und läuft deshalb in der App, in Skripten und in Tests.

import { markiereMengen } from './rezepttext.js';

const FELDER = {
  rezept: ['id', 'titel', 'beschreibung', 'portionen', 'zeit', 'bild', 'quelle', 'tags',
    'zutaten', 'schritte', 'notizen', 'pruefen', 'hinzugefuegt'],
  portionen: ['menge', 'einheit'],
  zeit: ['aktiv', 'gesamt'],
  quelle: ['typ', 'name', 'url'],
  tags: ['gericht', 'anlass', 'ernaehrung', 'kueche'],
  zutat: ['gruppe', 'original', 'menge', 'mengeBis', 'einheit', 'name', 'zutat'],
  schritt: ['text', 'minuten', 'temperaturen'],
  temperatur: ['original', 'wert', 'einheit', 'art'],
  menge: ['original', 'menge', 'mengeBis', 'einheit'],
};

// Dürfen fehlen. „geschaetzt: true“ heißt: Die Angabe steht nicht in der Quelle, sondern wurde geschätzt.
// „fest: true“ an einer Menge im Schritt: gilt pro Stück („90 g Teig pro Brötchen“), wächst nicht mit den Portionen.
const OPTIONAL = {
  portionen: ['geschaetzt'], zeit: ['geschaetzt'], zutat: ['geschaetzt'], schritt: ['geschaetzt', 'mengen'], menge: ['fest'],
};

const istObjekt = (wert) => typeof wert === 'object' && wert !== null && !Array.isArray(wert);
const istText = (wert) => typeof wert === 'string';
const istGefuellt = (wert) => istText(wert) && wert.trim() !== '';
const istPositiv = (wert) => Number.isFinite(wert) && wert > 0;
const istTextliste = (wert) => Array.isArray(wert) && wert.every(istGefuellt);

/** Nur Links mit http:// oder https:// sind erlaubt. */
export function istSichererLink(url) {
  return istText(url) && /^https?:\/\/[^\s]+$/i.test(url);
}

function istDatum(wert) {
  if (!istText(wert) || !/^\d{4}-\d{2}-\d{2}$/.test(wert)) return false;
  const datum = new Date(`${wert}T00:00:00Z`);
  return !Number.isNaN(datum.getTime()) && datum.toISOString().startsWith(wert);
}

/**
 * Gibt eine Liste verständlicher Fehlermeldungen zurück. Leere Liste = alles in Ordnung.
 * einheiten: Objekt aus app/daten/umrechnung.json, zutaten: Objekt aus daten/zutaten.json.
 * Ohne zutaten wird nicht geprüft, ob die Zutatennamen bekannt sind.
 */
export function pruefeRezept(rezept, { einheiten, zutaten }) {
  const fehler = [];
  const verlange = (bedingung, meldung) => {
    if (!bedingung) fehler.push(meldung);
  };

  // Prüft auf fehlende und unbekannte Felder. Gibt false zurück, wenn es kein Objekt ist.
  const pruefeFelder = (objekt, art, ort) => {
    if (!istObjekt(objekt)) {
      fehler.push(`${ort}: muss ein Objekt { … } sein`);
      return false;
    }
    for (const feld of FELDER[art]) {
      verlange(Object.hasOwn(objekt, feld), `${ort}: Feld „${feld}“ fehlt`);
    }
    const optional = OPTIONAL[art] ?? [];
    for (const feld of Object.keys(objekt)) {
      verlange(FELDER[art].includes(feld) || optional.includes(feld), `${ort}: unbekanntes Feld „${feld}“`);
    }
    if (optional.includes('geschaetzt') && Object.hasOwn(objekt, 'geschaetzt')) {
      verlange(objekt.geschaetzt === true, `${ort}: geschaetzt darf nur true sein oder fehlen`);
    }
    return true;
  };

  if (!pruefeFelder(rezept, 'rezept', 'Rezept')) return fehler;

  verlange(istText(rezept.id) && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(rezept.id),
    'id: nur Kleinbuchstaben a–z, Ziffern und Bindestriche erlaubt');
  verlange(istGefuellt(rezept.titel), 'titel: darf nicht leer sein');
  verlange(istText(rezept.beschreibung), 'beschreibung: muss Text sein');
  verlange(istText(rezept.notizen), 'notizen: muss Text sein');
  verlange(istTextliste(rezept.pruefen), 'pruefen: muss eine Liste von Texten sein');
  verlange(istDatum(rezept.hinzugefuegt), 'hinzugefuegt: muss ein Datum wie 2026-12-20 sein');
  verlange(
    rezept.bild === null ||
      ['jpg', 'jpeg', 'png', 'webp', 'svg'].some((endung) => rezept.bild === `${rezept.id}.${endung}`),
    'bild: muss null sein oder so heißen wie die id, z. B. „id.jpg“');

  if (pruefeFelder(rezept.portionen, 'portionen', 'portionen')) {
    const { menge, einheit } = rezept.portionen;
    verlange(menge === null || istPositiv(menge), 'portionen.menge: muss null oder größer als 0 sein');
    verlange(istGefuellt(einheit), 'portionen.einheit: darf nicht leer sein');
  }

  if (pruefeFelder(rezept.zeit, 'zeit', 'zeit')) {
    const { aktiv, gesamt } = rezept.zeit;
    verlange(aktiv === null || istPositiv(aktiv), 'zeit.aktiv: muss null oder größer als 0 sein');
    verlange(gesamt === null || istPositiv(gesamt), 'zeit.gesamt: muss null oder größer als 0 sein');
    verlange(!(istPositiv(aktiv) && istPositiv(gesamt)) || aktiv <= gesamt,
      'zeit: die aktive Zeit ist länger als die Gesamtzeit');
  }

  if (pruefeFelder(rezept.quelle, 'quelle', 'quelle')) {
    const { typ, name, url } = rezept.quelle;
    verlange(istGefuellt(typ), 'quelle.typ: darf nicht leer sein');
    verlange(istText(name), 'quelle.name: muss Text sein');
    verlange(url === '' || istSichererLink(url),
      'quelle.url: muss leer sein oder mit https:// oder http:// beginnen');
  }

  if (pruefeFelder(rezept.tags, 'tags', 'tags')) {
    for (const art of FELDER.tags) {
      verlange(istTextliste(rezept.tags[art]), `tags.${art}: muss eine Liste von Texten sein`);
    }
  }

  if (!Array.isArray(rezept.zutaten) || rezept.zutaten.length === 0) {
    fehler.push('zutaten: muss eine Liste mit mindestens einer Zutat sein');
  } else {
    rezept.zutaten.forEach((zutat, i) => {
      const ort = `Zutat ${i + 1}`;
      if (!pruefeFelder(zutat, 'zutat', ort)) return;
      const { gruppe, original, menge, mengeBis, einheit, name } = zutat;
      verlange(gruppe === null || istText(gruppe), `${ort}: gruppe muss Text oder null sein`);
      verlange(istGefuellt(original), `${ort}: original darf nicht leer sein`);
      verlange(istGefuellt(name), `${ort}: name darf nicht leer sein`);
      verlange(menge === null || istPositiv(menge), `${ort}: menge muss null oder größer als 0 sein`);
      verlange(mengeBis === null || (istPositiv(mengeBis) && menge !== null && !(mengeBis <= menge)),
        `${ort}: mengeBis muss null oder größer als menge sein`);
      verlange(einheit === null || (istText(einheit) && Object.hasOwn(einheiten, einheit)),
        `${ort}: Einheit „${einheit}“ steht nicht in umrechnung.json`);
      verlange(einheit === null || menge !== null, `${ort}: Einheit ohne Menge`);
      verlange(istText(zutat.zutat) && (!zutaten || Object.hasOwn(zutaten, zutat.zutat)),
        `${ort}: „${zutat.zutat}“ steht nicht in zutaten.json`);
    });
  }

  // Mengen im Schritt ({m1}, {m2} …): Der Portionsrechner rechnet sie mit.
  const pruefeMengen = ({ text, mengen = [] }, ort) => {
    if (!Array.isArray(mengen)) {
      fehler.push(`${ort}: mengen muss eine Liste sein`);
      return;
    }
    mengen.forEach((menge, j) => {
      const ortM = `${ort}, Menge ${j + 1}`;
      if (!pruefeFelder(menge, 'menge', ortM)) return;
      verlange(istGefuellt(menge.original), `${ortM}: original darf nicht leer sein`);
      if (Object.hasOwn(menge, 'fest')) verlange(menge.fest === true, `${ortM}: fest darf nur true sein oder fehlen`);
      verlange(istPositiv(menge.menge), `${ortM}: menge muss eine Zahl größer als 0 sein`);
      verlange(menge.mengeBis === null || (istPositiv(menge.mengeBis) && menge.mengeBis > menge.menge),
        `${ortM}: mengeBis muss null oder größer als menge sein`);
      verlange(einheiten[menge.einheit] !== undefined, `${ortM}: Einheit „${menge.einheit}“ steht nicht in umrechnung.json`);
      verlange(!istText(text) || text.includes(`{m${j + 1}}`), `${ortM}: {m${j + 1}} fehlt im Text`);
    });
    if (!istText(text)) return;
    for (const [platzhalter, nummer] of text.matchAll(/\{m(\d+)\}/g)) {
      verlange(Number(nummer) >= 1 && Number(nummer) <= mengen.length, `${ort}: zu ${platzhalter} fehlt der Eintrag in mengen`);
    }
  };

  if (!Array.isArray(rezept.schritte) || rezept.schritte.length === 0) {
    fehler.push('schritte: muss eine Liste mit mindestens einem Schritt sein');
  } else {
    rezept.schritte.forEach((schritt, i) => {
      const ort = `Schritt ${i + 1}`;
      if (!pruefeFelder(schritt, 'schritt', ort)) return;
      const { text, minuten, temperaturen } = schritt;
      verlange(istGefuellt(text), `${ort}: text darf nicht leer sein`);
      verlange(minuten === null || istPositiv(minuten), `${ort}: minuten muss null oder größer als 0 sein`);
      verlange(!istText(text) || !/\d\s*(°|Grad\b)/i.test(text),
        `${ort}: Temperatur steht als Zahl im Text, dort gehört {t1} hin`);
      if (!Array.isArray(temperaturen)) {
        fehler.push(`${ort}: temperaturen muss eine Liste sein`);
        return;
      }
      temperaturen.forEach((temperatur, j) => {
        const ortT = `${ort}, Temperatur ${j + 1}`;
        if (!pruefeFelder(temperatur, 'temperatur', ortT)) return;
        verlange(istGefuellt(temperatur.original), `${ortT}: original darf nicht leer sein`);
        verlange(Number.isFinite(temperatur.wert), `${ortT}: wert muss eine Zahl sein`);
        verlange(['C', 'F'].includes(temperatur.einheit), `${ortT}: einheit muss C oder F sein`);
        verlange(['ofen', 'kern', 'sonstige'].includes(temperatur.art),
          `${ortT}: art muss ofen, kern oder sonstige sein`);
        verlange(!istText(text) || text.includes(`{t${j + 1}}`), `${ortT}: {t${j + 1}} fehlt im Text`);
      });
      if (istText(text)) {
        for (const [platzhalter, nummer] of text.matchAll(/\{t(\d+)\}/g)) {
          verlange(Number(nummer) >= 1 && Number(nummer) <= temperaturen.length,
            `${ort}: zu ${platzhalter} fehlt der Eintrag in temperaturen`);
        }
      }
      pruefeMengen(schritt, ort);
    });
  }

  return fehler;
}

/**
 * Mengen, die noch als Zahl in einem Schritt stehen und deshalb nicht mitgerechnet werden,
 * z. B. ["Schritt 2: 60 ml"]. Prüft nur der Laptop (npm run pruefen): Die App zeigt solche Rezepte trotzdem.
 */
export function mengenImText(rezept, einheiten) {
  return (rezept.schritte ?? []).flatMap(({ text }, i) => (istText(text)
    ? markiereMengen(text, einheiten).mengen.map(({ original }) => `Schritt ${i + 1}: ${original}`)
    : []));
}

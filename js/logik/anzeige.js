// Macht aus Rezeptdaten lesbare Texte. Gerechnet wird in umrechnung.js.

import { rechneTemperatur, rechneZutat } from './umrechnung.js';

const GESCHUETZTES_LEERZEICHEN = '\u00a0';

function zahlText(zahl) {
  return zahl.toLocaleString('de-DE', { maximumFractionDigits: 2 });
}

/** z. B. „1,5 cups (US)“, „2–3 Zehen“ oder „“, wenn es keine Menge gibt. */
export function mengeText({ menge, mengeBis, einheit }, einheiten) {
  if (menge === null) return '';
  const zahl = mengeBis === null ? zahlText(menge) : `${zahlText(menge)}–${zahlText(mengeBis)}`;
  if (einheit === null) return zahl;
  const { name, mehrzahl } = einheiten[einheit] ?? { name: einheit, mehrzahl: einheit };
  return zahl + GESCHUETZTES_LEERZEICHEN + ((mengeBis ?? menge) > 1 ? mehrzahl : name);
}

/** z. B. „45 Min.“ oder „1 Std. 15 Min.“ */
export function zeitText(minuten) {
  if (minuten === null) return '';
  const stunden = Math.floor(minuten / 60);
  const rest = minuten % 60;
  const teile = [];
  if (stunden > 0) teile.push(`${stunden}${GESCHUETZTES_LEERZEICHEN}Std.`);
  if (rest > 0) teile.push(`${rest}${GESCHUETZTES_LEERZEICHEN}Min.`);
  return teile.join(' ');
}

const SUESS = ['Dessert', 'Kuchen', 'Süßes'];

/** Süß ist, was einen dieser Tags trägt, egal in welcher Art. */
export const istSuess = (rezept) => Object.values(rezept.tags).flat().some((tag) => SUESS.includes(tag));

/**
 * Kurze Merkmale für Listen und Kacheln, z. B. ["45 Min.", "vegetarisch"] oder ["süß", "1 Std. 10 Min."].
 * Die Oberfläche setzt sie in Großbuchstaben.
 */
export function merkmale(rezept) {
  const zeit = zeitText(rezept.zeit.gesamt);
  const dauer = zeit !== '' && rezept.zeit.geschaetzt ? `ca. ${zeit}` : zeit;
  if (istSuess(rezept)) return ['süß', dauer].filter(Boolean);
  const ernaehrung = rezept.tags.ernaehrung ?? [];
  const art = ernaehrung.includes('vegan') ? 'vegan' : ernaehrung[0] ?? rezept.tags.gericht?.[0];
  return [dauer, art].filter(Boolean);
}

/** Kurzer Titel für Timer und Kochmodus: „Rote Linsensuppe mit Kokosmilch“ → „Rote Linsensuppe“. */
export function kurzTitel(titel) {
  const vorn = titel.split(/,|\(|\s(?:mit|und|nach|auf|aus|vom|von|im|in|à)\s/)[0].trim();
  return vorn.length >= 4 ? vorn : titel;
}

const gradText =({ wert, einheit }) => `${zahlText(wert)}${GESCHUETZTES_LEERZEICHEN}°${einheit}`;

/** Restzeit eines Timers, z. B. „11:32“ oder „1:05:00“. Rundet auf, damit 0:00 erst beim Klingeln erscheint. */
export function restText(millisekunden) {
  const sekunden = Math.max(0, Math.ceil(millisekunden / 1000));
  const zwei = (zahl) => String(zahl).padStart(2, '0');
  const stunden = Math.floor(sekunden / 3600);
  const minuten = Math.floor(sekunden / 60) % 60;
  return `${stunden > 0 ? `${stunden}:${zwei(minuten)}` : minuten}:${zwei(sekunden % 60)}`;
}

/** Text einer Menge im Schritt, hochgerechnet wie in der Zutatenliste. Umgerechnete mit dem Original in Klammern. */
function schrittMenge(menge, faktor, umrechnung, davor) {
  if (!umrechnung) return menge.original;
  // „90 g Teig pro Brötchen“ bleibt bei mehr Portionen gleich, wird aber umgerechnet
  const ergebnis = rechneZutat(menge, menge.fest ? 1 : faktor, umrechnung);
  const text = mengeText(ergebnis, umrechnung.einheiten);
  // „Ca. 60 ml Nudelwasser“: kein zweites „ca.“
  const mitCa = ergebnis.ungefaehr && !/\bca\.\s*$/i.test(davor) ? `ca. ${text}` : text;
  return ergebnis.umgerechnet ? `${mitCa} (${menge.original})` : mitCa;
}

/**
 * Setzt Mengen und Temperaturen in den Text eines Schritts ein.
 * {m1}, {m2} … werden für faktor-mal so viele Portionen gerechnet (ohne umrechnung: Wortlaut der Quelle),
 * {t1}, {t2} … mit °F umgerechnet und dem Original in Klammern.
 */
export function schrittText({ text, temperaturen, mengen = [] }, { faktor = 1, umrechnung = null } = {}) {
  return text.replace(/\{m(\d+)\}/g, (platzhalter, nummer, stelle, ganz) => {
    const menge = mengen[nummer - 1];
    return menge ? schrittMenge(menge, faktor, umrechnung, ganz.slice(0, stelle)) : platzhalter;
  }).replace(/\{t(\d+)\}/g, (platzhalter, nummer) => {
    const temperatur = temperaturen[nummer - 1];
    if (!temperatur) return platzhalter;
    const celsius = rechneTemperatur(temperatur);
    return celsius.umgerechnet ? `${gradText(celsius)} (${gradText(temperatur)})` : gradText(temperatur);
  });
}

/** Fasst aufeinanderfolgende Zutaten mit gleicher Gruppe zusammen und merkt sich ihre Position. */
export function zutatenGruppen(zutaten) {
  const gruppen = [];
  zutaten.forEach((zutat, position) => {
    const name = zutat.gruppe ?? '';
    if (gruppen.at(-1)?.name !== name) gruppen.push({ name, eintraege: [] });
    gruppen.at(-1).eintraege.push({ zutat, position });
  });
  return gruppen;
}

/**
 * Wie lange etwas her ist, z. B. „gerade eben“, „vor 2 Min.“, „vor 3 Std.“, „gestern, 18:05“ oder „12.12.2026“.
 * zeit und jetzt sind Date-Objekte, gerechnet wird in der Zeitzone des Geräts.
 */
export function seitText(zeit, jetzt) {
  const minuten = Math.floor((jetzt - zeit) / 60000);
  if (minuten < 1) return 'gerade eben';
  if (minuten < 60) return `vor${GESCHUETZTES_LEERZEICHEN}${minuten}${GESCHUETZTES_LEERZEICHEN}Min.`;
  const tag = (datum) => new Date(datum.getFullYear(), datum.getMonth(), datum.getDate()).getTime();
  const tage = Math.round((tag(jetzt) - tag(zeit)) / 86400000);
  const uhrzeit = `${zeit.getHours()}:${String(zeit.getMinutes()).padStart(2, '0')}`;
  if (tage === 0) return `vor${GESCHUETZTES_LEERZEICHEN}${Math.floor(minuten / 60)}${GESCHUETZTES_LEERZEICHEN}Std.`;
  if (tage === 1) return `gestern, ${uhrzeit}`;
  return `${zeit.getDate()}.${zeit.getMonth() + 1}.${zeit.getFullYear()}`;
}

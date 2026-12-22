// Macht aus Rezeptdaten lesbare Texte. Gerechnet wird in umrechnung.js.

import { rechneTemperatur } from './umrechnung.js';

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

/** Setzt die Temperaturen an die Stelle von {t1}, {t2} …, °F umgerechnet mit dem Original in Klammern. */
export function schrittText({ text, temperaturen }) {
  return text.replace(/\{t(\d+)\}/g, (platzhalter, nummer) => {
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

// Macht aus Rezeptdaten lesbare Texte. Zeigt Mengen und Temperaturen so, wie sie in der
// Quelle stehen; die Umrechnung kommt in Schritt 4 dazu.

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

/** Setzt die Temperaturen an die Stelle von {t1}, {t2} … */
export function schrittText({ text, temperaturen }) {
  return text.replace(/\{t(\d+)\}/g, (platzhalter, nummer) => {
    const temperatur = temperaturen[nummer - 1];
    if (!temperatur) return platzhalter;
    return `${zahlText(temperatur.wert)}${GESCHUETZTES_LEERZEICHEN}°${temperatur.einheit}`;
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

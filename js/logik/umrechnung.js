// Rechnet Mengen auf andere Portionen und in Gramm, Milliliter und °C um.
// Reihenfolge nach CLAUDE.md: erst hochrechnen, dann umrechnen, ganz am Ende runden.
// Alle Werte kommen als Parameter aus app/daten/umrechnung.json.

const ML_PRO_CUP_US = 240;

/** Rundet nach Größe: unter 1 auf 0,1; unter 10 auf 0,5; bis 50 auf 1; bis 250 auf 5; darüber auf 10. */
export function rundeMenge(wert) {
  if (wert <= 0) return wert;
  const stufe = wert < 1 ? 0.1 : wert < 10 ? 0.5 : wert <= 50 ? 1 : wert <= 250 ? 5 : 10;
  const gerundet = Number((Math.round(wert / stufe) * stufe).toFixed(1));
  return gerundet === 0 ? 0.1 : gerundet; // Eine vorhandene Menge wird nie zu 0.
}

/** Faktor und Zieleinheit für eine Zutat, oder null, wenn die Einheit stehen bleibt. */
function zielFuer({ einheit, zutat }, { einheiten, grammProCupUs }) {
  const quelle = einheiten[einheit];
  const ziel = quelle?.umrechnen;
  if (!ziel) return null;
  // Feste Zutaten mit Richtwert in Gramm statt Milliliter
  if (ziel === 'ml' && grammProCupUs[zutat] !== undefined) {
    return { einheit: 'g', faktor: (quelle.ml * grammProCupUs[zutat]) / ML_PRO_CUP_US };
  }
  const maß = quelle.ml && einheiten[ziel].ml ? 'ml' : 'g';
  return { einheit: ziel, faktor: quelle[maß] / einheiten[ziel][maß] };
}

/**
 * Menge einer Zutat für faktor-mal so viele Portionen.
 * umgerechnet: Die Einheit hat sich geändert. ungefaehr: Die Zahl ist gerundet oder umgerechnet.
 * runden: false für Mengen, mit denen noch weitergerechnet wird (Einkaufsliste zählt zusammen).
 */
export function rechneZutat(zutat, faktor, umrechnung, { runden = true } = {}) {
  const { menge, mengeBis, einheit } = zutat;
  const ziel = zielFuer(zutat, umrechnung);
  if (menge === null || (ziel === null && faktor === 1)) {
    return { menge, mengeBis, einheit, umgerechnet: false, ungefaehr: false };
  }
  const gesamtFaktor = faktor * (ziel?.faktor ?? 1);
  const genau = [menge, mengeBis].map((wert) => (wert === null ? null : wert * gesamtFaktor));
  const [neu, neuBis] = genau.map((wert) => (wert === null || !runden ? wert : rundeMenge(wert)));
  const gerundet = Math.abs(neu - genau[0]) > 1e-9 || (neuBis !== null && Math.abs(neuBis - genau[1]) > 1e-9);
  return {
    menge: neu,
    mengeBis: neuBis,
    einheit: ziel?.einheit ?? einheit,
    umgerechnet: ziel !== null,
    ungefaehr: ziel !== null || gerundet,
  };
}

/** °F in °C. Ofen auf 5 °C, Kerntemperatur immer aufrunden, sonstige auf ganze Grad. */
export function rechneTemperatur({ wert, einheit, art }) {
  if (einheit !== 'F') return { wert, einheit, umgerechnet: false };
  const celsius = ((wert - 32) * 5) / 9;
  const gerundet =
    art === 'ofen' ? Math.round(celsius / 5) * 5
      : art === 'kern' ? Math.ceil(celsius - 1e-9)
        : Math.round(celsius);
  return { wert: gerundet, einheit: 'C', umgerechnet: true };
}

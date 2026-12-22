// Welche Rezepte gerade gekocht werden und was zuletzt gekocht wurde. Reine Daten, Format siehe daten.js.

const ZULETZT = 10; // So viele Einträge merkt sich „Zuletzt gekocht“

/** Nimmt ein Rezept in die laufenden auf. Läuft es schon, bleibt sein Schritt erhalten. */
export function starteRezept(stand, id, portionen = null) {
  if (stand.laufend.some((eintrag) => eintrag.id === id)) return stand;
  return { ...stand, laufend: [...stand.laufend, { id, schritt: 0, portionen }] };
}

/** Springt zu einem Schritt und nimmt das Rezept dafür nötigenfalls auf. */
export function setzeSchritt(stand, id, schritt, portionen = null) {
  const mit = starteRezept(stand, id, portionen);
  return { ...mit, laufend: mit.laufend.map((eintrag) => (eintrag.id === id ? { ...eintrag, schritt } : eintrag)) };
}

/** Nimmt ein Rezept aus den laufenden. Mit datum („JJJJ-MM-TT“) steht es danach vorn in „Zuletzt gekocht“. */
export function beendeRezept(stand, id, datum = null) {
  const laufend = stand.laufend.filter((eintrag) => eintrag.id !== id);
  if (datum === null) return { ...stand, laufend };
  const zuletzt = [{ id, datum }, ...stand.zuletzt.filter((eintrag) => eintrag.id !== id)].slice(0, ZULETZT);
  return { laufend, zuletzt };
}

/** Datum als „JJJJ-MM-TT“ in der Zeitzone des Geräts. */
export function tagText(datum) {
  const zwei = (zahl) => String(zahl).padStart(2, '0');
  return `${datum.getFullYear()}-${zwei(datum.getMonth() + 1)}-${zwei(datum.getDate())}`;
}

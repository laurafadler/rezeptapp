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

const HILFSVERBEN = new Set(['lassen', 'werden', 'sollen', 'können', 'müssen', 'dürfen']);

/**
 * Kurzes Stichwort zu einem Schritt für die Übersicht „Am Herd“, z. B. „köcheln“.
 * Rezepte nennen das Verb meist am Ende eines Satzteils: „Kokosmilch einrühren und offen köcheln lassen, …“.
 * Gibt '' zurück, wenn sich keins findet.
 */
export function stichwort(text) {
  const satzteil = text.replace(/\{[tm]\d+\}/g, '').split(/[.,;:!?(]/)[0];
  const woerter = satzteil.match(/[\p{L}-]+/gu) ?? [];
  const verben = woerter.filter((wort) => wort.length >= 5 && wort[0] === wort[0].toLocaleLowerCase('de-DE')
    && /(?:en|ern|eln)$/.test(wort) && !HILFSVERBEN.has(wort));
  return verben.at(-1) ?? '';
}

/** Wann zuletzt gekocht, z. B. „heute“, „gestern“, „Sonntag“, „vor 2 Wochen“. datum ist „JJJJ-MM-TT“. */
export function wannText(datum, heute) {
  const [jahr, monat, tag] = datum.split('-').map(Number);
  const damals = new Date(jahr, monat - 1, tag);
  const tage = Math.round((new Date(heute.getFullYear(), heute.getMonth(), heute.getDate()) - damals) / 86_400_000);
  if (tage <= 0) return 'heute';
  if (tage === 1) return 'gestern';
  if (tage < 7) return damals.toLocaleDateString('de-DE', { weekday: 'long' });
  if (tage < 14) return 'vor 1 Woche';
  if (tage < 60) return `vor ${Math.floor(tage / 7)} Wochen`;
  return damals.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', ...(jahr === heute.getFullYear() ? {} : { year: 'numeric' }) });
}

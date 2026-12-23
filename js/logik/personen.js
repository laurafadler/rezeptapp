// Personen der Familie: daten/personen.json im privaten Repository,
//   [{ "id": "anna", "name": "Anna" }, { "id": "ben", "name": "Ben" }]
// Alle Schlüssel stammen von demselben GitHub-Konto. Wer ein Gerät benutzt, wählt man deshalb in der App,
// nicht über den Schlüssel. Die Wahl regelt nur die Anzeige, sie schützt nichts.

const ID = /^[a-z0-9-]+$/;
const istText = (wert) => typeof wert === 'string' && wert.trim() !== '';

/** Fehler in daten/personen.json als Liste von Sätzen (leer = alles gut). */
export function pruefePersonen(personen) {
  if (!Array.isArray(personen)) return ['Die Datei muss eine Liste sein.'];
  const fehler = [];
  const gesehen = new Set();
  personen.forEach((person, i) => {
    const stelle = `Eintrag ${i + 1}`;
    if (!ID.test(person?.id ?? '')) fehler.push(`${stelle}: „id“ fehlt oder enthält mehr als Kleinbuchstaben, Ziffern und Bindestriche.`);
    else if (gesehen.has(person.id)) fehler.push(`${stelle}: Die id „${person.id}“ gibt es doppelt.`);
    else gesehen.add(person.id);
    if (!istText(person?.name)) fehler.push(`${stelle}: „name“ fehlt.`);
  });
  return fehler;
}

/** Nur die brauchbaren Einträge, in der Reihenfolge der Datei. */
export function bereinigePersonen(personen) {
  if (!Array.isArray(personen)) return [];
  const gesehen = new Set();
  return personen
    .filter((person) => ID.test(person?.id ?? '') && istText(person?.name) && !gesehen.has(person.id) && gesehen.add(person.id))
    .map(({ id, name }) => ({ id, name: name.trim() }));
}

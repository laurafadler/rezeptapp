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

// ---------- Eigene Datei jeder Person ----------
// personen/<id>.json im privaten Repository:
//   { "auswahl": ["blaubeer-pancakes", …], "favoriten": ["blaubeer-pancakes", …] }
// auswahl: Rezepte, die die Person unter „Meine“ sieht. favoriten: ihre Herzen.
// Wie bei den Einkaufslisten merkt sich jedes Gerät seine Handgriffe
// ({ art: "favorit" oder "auswahl", id, wert: true/false }) und spielt sie beim Speichern auf die neueste
// Fassung nach. Ein Handgriff darf doppelt ankommen, ohne doppelt zu wirken: Er setzt nur an oder aus.

const LISTEN = { favorit: 'favoriten', auswahl: 'auswahl' };
const sortiert = (liste) => [...new Set(Array.isArray(liste) ? liste.filter(istText) : [])].sort();

/** Inhalt der Datei mit sortierten Listen ohne Doppelte. Fehlt die Datei (null), sind beide leer. */
export function bereinigePersonDatei(inhalt) {
  return { auswahl: sortiert(inhalt?.auswahl), favoriten: sortiert(inhalt?.favoriten) };
}

/** Fehler in personen/<id>.json als Liste von Sätzen (leer = alles gut). */
export function pruefePersonDatei(inhalt) {
  if (inhalt === null || typeof inhalt !== 'object' || Array.isArray(inhalt)) return ['Die Datei muss ein Objekt sein.'];
  return Object.values(LISTEN)
    .filter((name) => name in inhalt && !(Array.isArray(inhalt[name]) && inhalt[name].every(istText)))
    .map((name) => `„${name}“ muss eine Liste von Rezept-ids sein.`);
}

/** Stand nach den Handgriffen, in der Reihenfolge, in der sie passiert sind. Ohne art: Favorit (frühere Versionen). */
export function spielePersonNach(inhalt, handgriffe) {
  const listen = { auswahl: new Set(inhalt.auswahl), favoriten: new Set(inhalt.favoriten) };
  for (const { art = 'favorit', id, wert } of handgriffe) {
    const liste = listen[LISTEN[art]];
    if (!liste || !istText(id)) continue;
    if (wert) liste.add(id);
    else liste.delete(id);
  }
  return bereinigePersonDatei({ auswahl: [...listen.auswahl], favoriten: [...listen.favoriten] });
}

/** Name der Sammlung mit den Favoriten einer anderen Person: „Annas Lieblinge“, „Max’ Lieblinge“. */
export const lieblingeName = (name) => `${name}${/[sßxz]$/i.test(name) ? '’' : 's'} Lieblinge`;

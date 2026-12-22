// Überkategorien: In zutaten.json zeigt gehoertZu von einer Sorte auf ihre Überkategorie,
// z. B. feta → kaese. Es gibt nur diese eine Ebene. Bekommt alle Daten als Parameter.

export const ueberkategorieVon = (schluessel, zutaten) => zutaten[schluessel]?.gehoertZu ?? null;

/** Ist die Zutat die gesuchte oder eine Sorte davon? Feta ist auch Käse, Käse aber nicht unbedingt Feta. */
export const gehoertDazu = (schluessel, gesucht, zutaten) =>
  schluessel === gesucht || ueberkategorieVon(schluessel, zutaten) === gesucht;

/** Eigenes Emoji oder das der Überkategorie. null, wenn es keins gibt. */
export const symbolVon = (schluessel, zutaten) =>
  zutaten[schluessel]?.symbol ?? zutaten[ueberkategorieVon(schluessel, zutaten)]?.symbol ?? null;

/** Emoji für ein Rezept ohne Foto: das der ersten Zutat mit Emoji, Grundzutaten wie Salz zuletzt. */
export function hauptSymbol(rezept, zutaten) {
  const reihenfolge = [...rezept.zutaten].sort((a, b) => Boolean(zutaten[a.zutat]?.grundzutat) - Boolean(zutaten[b.zutat]?.grundzutat));
  for (const { zutat } of reihenfolge) {
    const symbol = symbolVon(zutat, zutaten);
    if (symbol) return symbol;
  }
  return '🍽️';
}

/** Fehler in den Überkategorien als Liste von Texten. */
export function pruefeZutaten(zutaten) {
  return Object.entries(zutaten).flatMap(([schluessel, { gehoertZu }]) => {
    if (gehoertZu === undefined) return [];
    if (!Object.hasOwn(zutaten, gehoertZu)) return [`„${schluessel}“: Überkategorie „${gehoertZu}“ gibt es nicht`];
    if (zutaten[gehoertZu].gehoertZu !== undefined) return [`„${schluessel}“: „${gehoertZu}“ gehört selbst zu einer Überkategorie`];
    if (zutaten[gehoertZu].grundzutat) return [`„${schluessel}“: Die Überkategorie „${gehoertZu}“ darf keine Grundzutat sein`];
    return [];
  });
}

/** Abteilungen im Laden, in der Reihenfolge der Einkaufsliste. */
export const ABTEILUNGEN = ['Obst & Gemüse', 'Kühlregal', 'Brot & Backwaren', 'Vorrat', 'Tiefkühl', 'Getränke', 'Drogerie', 'Sonstiges'];

/** Abteilung einer Zutat: eigene, sonst die der Überkategorie, sonst „Sonstiges“. */
export function abteilungVon(schluessel, zutaten) {
  const eintrag = zutaten[schluessel];
  return eintrag?.abteilung ?? zutaten[eintrag?.gehoertZu]?.abteilung ?? 'Sonstiges';
}

/** Jede Zutat ohne Überkategorie braucht eine Abteilung, Sorten erben sie. Nur bekannte Namen. */
export function pruefeAbteilungen(zutaten) {
  return Object.entries(zutaten).flatMap(([schluessel, { abteilung, gehoertZu }]) => {
    if (abteilung !== undefined && !ABTEILUNGEN.includes(abteilung)) {
      return [`„${schluessel}“: Abteilung „${abteilung}“ gibt es nicht (erlaubt: ${ABTEILUNGEN.join(', ')})`];
    }
    if (abteilung === undefined && gehoertZu === undefined) return [`„${schluessel}“: Abteilung fehlt`];
    return [];
  });
}

const zaehle = (rezepte, schluesselVon) => {
  const anzahl = new Map();
  for (const rezept of rezepte) {
    for (const schluessel of new Set(rezept.zutaten.map(({ zutat }) => schluesselVon(zutat)).filter(Boolean))) {
      anzahl.set(schluessel, (anzahl.get(schluessel) ?? 0) + 1);
    }
  }
  return anzahl;
};

/**
 * Kacheln zum Antippen, gewählte zuerst, dann die häufigsten. Grundzutaten wie Salz fehlen.
 * Sorten stecken in ihrer Überkategorie, sobald es in alleRezepte mindestens zwei verschiedene gibt.
 * Eine gewählte Überkategorie nennt in sorten, wie sie sich eingrenzen lässt.
 * rezepte sind die gerade gezeigten, deshalb führt jede Kachel zu mindestens einem Treffer.
 */
export function zutatenKacheln(rezepte, gewaehlt, zutaten, alleRezepte = rezepte) {
  const zeigbar = (schluessel) => Boolean(zutaten[schluessel]) && !zutaten[schluessel].grundzutat;
  const vorhanden = new Set(alleRezepte.flatMap((rezept) => rezept.zutaten.map(({ zutat }) => zutat)).filter(zeigbar));
  const verschiedene = new Map();
  for (const schluessel of vorhanden) {
    const oben = ueberkategorieVon(schluessel, zutaten) ?? schluessel;
    verschiedene.set(oben, (verschiedene.get(oben) ?? 0) + 1);
  }
  const kachelVon = (schluessel) => {
    if (!zeigbar(schluessel)) return null;
    const oben = ueberkategorieVon(schluessel, zutaten);
    return oben !== null && verschiedene.get(oben) >= 2 ? oben : schluessel;
  };

  const einzeln = zaehle(rezepte, (schluessel) => (zeigbar(schluessel) ? schluessel : null));
  const oben = zaehle(rezepte, kachelVon);
  // Gewählte bleiben sichtbar, auch ohne Treffer, damit man sie wieder abwählen kann
  for (const schluessel of gewaehlt) {
    const kachel = kachelVon(schluessel);
    if (kachel !== null && !oben.has(kachel)) oben.set(kachel, 0);
  }

  const eintrag = (schluessel, anzahl, istGewaehlt) => ({
    zutat: schluessel, name: zutaten[schluessel].name, symbol: symbolVon(schluessel, zutaten), anzahl, gewaehlt: istGewaehlt,
  });
  const reihenfolge = (a, b) => b.gewaehlt - a.gewaehlt || b.anzahl - a.anzahl || a.name.localeCompare(b.name, 'de');

  return [...oben].map(([schluessel, anzahl]) => {
    const istGewaehlt = [...gewaehlt].some((wahl) => kachelVon(wahl) === schluessel);
    const sorten = istGewaehlt
      ? [...vorhanden]
        .filter((sorte) => sorte !== schluessel && kachelVon(sorte) === schluessel)
        .map((sorte) => eintrag(sorte, einzeln.get(sorte) ?? 0, gewaehlt.has(sorte)))
        .filter((sorte) => sorte.anzahl > 0 || sorte.gewaehlt)
        .sort(reihenfolge)
      : [];
    return { ...eintrag(schluessel, anzahl, istGewaehlt), sorten };
  }).sort(reihenfolge);
}

/** Neue Auswahl nach dem Antippen. Wer Käse abwählt, wählt auch Feta ab. */
export function schalteZutat(gewaehlt, schluessel, zutaten) {
  const betroffen = [...gewaehlt].filter((wahl) => gehoertDazu(wahl, schluessel, zutaten));
  if (betroffen.length > 0) return new Set([...gewaehlt].filter((wahl) => !betroffen.includes(wahl)));
  return new Set([...gewaehlt, schluessel]);
}

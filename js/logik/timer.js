// Küchentimer als reine Daten: starten, pausieren, verlängern, sortieren.
// Zeiten in Millisekunden. jetzt kommt immer als Parameter, damit sich alles testen lässt.
//
// Ein Timer: { id, rezept, schritt, name, dauer, ende, pause }
//   rezept, schritt  zu welchem Rezept und Schritt (Nummer ab 0) er gehört, sonst null
//   dauer            ganze Laufzeit, auch mit „+1 Min.“, für den Balken
//   ende             Zeitpunkt, an dem er klingelt (gilt nur, solange er nicht pausiert)
//   pause            Restzeit während einer Pause, sonst null

const MINUTE = 60_000;

export function neuerTimer({ rezept = null, schritt = null, name, minuten }, jetzt) {
  const dauer = minuten * MINUTE;
  return { id: `${rezept ?? 'timer'}-${schritt ?? 0}-${jetzt}`, rezept, schritt, name, dauer, ende: jetzt + dauer, pause: null };
}

/** Timer aus älteren Versionen der App kannten nur name und ende. */
export function ergaenzeTimer(timer, jetzt) {
  const pause = Number.isFinite(timer.pause) ? timer.pause : null;
  const rest = pause ?? timer.ende - jetzt;
  return {
    id: timer.id ?? `timer-${timer.ende}`,
    rezept: timer.rezept ?? null,
    schritt: Number.isInteger(timer.schritt) ? timer.schritt : null,
    name: timer.name,
    dauer: Number.isFinite(timer.dauer) && timer.dauer > 0 ? timer.dauer : Math.max(rest, MINUTE),
    ende: timer.ende,
    pause,
  };
}

export const istPausiert = (timer) => timer.pause !== null;

/** Restzeit, nie unter 0. */
export const restVon = (timer, jetzt) => Math.max(0, istPausiert(timer) ? timer.pause : timer.ende - jetzt);

export const istFertig = (timer, jetzt) => !istPausiert(timer) && timer.ende <= jetzt;

/** Wie viel schon abgelaufen ist, von 0 bis 1. */
export const anteilVon = (timer, jetzt) => Math.min(1, Math.max(0, 1 - restVon(timer, jetzt) / timer.dauer));

export const pausiere = (timer, jetzt) => (istPausiert(timer) || istFertig(timer, jetzt)
  ? timer
  : { ...timer, pause: timer.ende - jetzt });

export const setzeFort = (timer, jetzt) => (istPausiert(timer)
  ? { ...timer, ende: jetzt + timer.pause, pause: null }
  : timer);

/** „+1 Min.“: verlängert, auch in der Pause. Ein schon abgelaufener Timer läuft noch einmal eine Minute. */
export function verlaengere(timer, jetzt, minuten = 1) {
  const dazu = minuten * MINUTE;
  if (istPausiert(timer)) return { ...timer, pause: timer.pause + dazu, dauer: timer.dauer + dazu };
  if (istFertig(timer, jetzt)) return { ...timer, ende: jetzt + dazu, dauer: dazu };
  return { ...timer, ende: timer.ende + dazu, dauer: timer.dauer + dazu };
}

/** Wichtigster zuerst: abgelaufene, dann laufende nach Restzeit, pausierte zuletzt. */
export function sortiereTimer(liste, jetzt) {
  const rang = (timer) => (istFertig(timer, jetzt) ? 0 : istPausiert(timer) ? 2 : 1);
  return [...liste].sort((a, b) => rang(a) - rang(b) || restVon(a, jetzt) - restVon(b, jetzt));
}

/** Der Timer eines Schritts, falls einer läuft. */
export const timerVon = (liste, rezept, schritt) => liste.find((timer) => timer.rezept === rezept && timer.schritt === schritt) ?? null;

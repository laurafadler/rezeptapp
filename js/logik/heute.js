// „Drei für heute“ auf der Startseite und die Anlass-Zeile. Bekommt alle Daten als Parameter.
//
// Die Auswahl hängt nur vom Datum ab, so sehen alle in der Familie dieselben drei.
// Jedes Rezept bekommt einen festen Platz in einer gemischten Reihe, jeden Tag rückt das Fenster weiter.
// So wiederholt sich nichts vom Vortag, solange es mindestens 4 herzhafte und 2 süße Rezepte gibt.

import { istSuess } from './anzeige.js';

/** Tage seit dem 1.1.1970 nach dem Kalender des Geräts. */
export function tagNummer(datum) {
  return Math.round(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate()) / 86_400_000);
}

/** Zufallszahlen, die bei gleicher Saat immer gleich sind (Verfahren „mulberry32“). */
function zufallAus(saat) {
  let wert = saat >>> 0;
  return () => {
    wert = (wert + 0x6d2b79f5) >>> 0;
    let t = wert;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Immer gleich gemischt, unabhängig von der Reihenfolge, in der die Rezepte kommen. */
function mische(rezepte) {
  const liste = [...rezepte].sort((a, b) => (a.id < b.id ? -1 : 1));
  const zufall = zufallAus(20261222);
  for (let i = liste.length - 1; i > 0; i--) {
    const j = Math.floor(zufall() * (i + 1));
    [liste[i], liste[j]] = [liste[j], liste[i]];
  }
  return liste;
}

/** anzahl Rezepte ab Platz start, am Ende geht es vorn weiter. */
function fenster(liste, anzahl, start) {
  return Array.from({ length: Math.min(anzahl, liste.length) }, (_, i) => liste[(start + i) % liste.length]);
}

/** Zwei herzhafte und ein süßes Rezept. Fehlt eine Sorte, füllt die andere auf. */
export function dreiFuerHeute(rezepte, datum) {
  const tag = tagNummer(datum);
  const herzhaft = mische(rezepte.filter((rezept) => !istSuess(rezept)));
  const suess = mische(rezepte.filter(istSuess));
  if (suess.length === 0) return fenster(herzhaft, 3, 3 * tag);
  if (herzhaft.length === 0) return fenster(suess, 3, 3 * tag);
  if (herzhaft.length === 1) return [...herzhaft, ...fenster(suess, 2, 2 * tag)];
  return [...fenster(herzhaft, 2, 2 * tag), ...fenster(suess, 1, tag)];
}

/** Liegt das Datum im Zeitraum { von: "12-01", bis: "12-26" }? Auch über den Jahreswechsel. */
export function inZeitraum({ von, bis }, datum) {
  const zwei = (zahl) => String(zahl).padStart(2, '0');
  const heute = `${zwei(datum.getMonth() + 1)}-${zwei(datum.getDate())}`;
  return von <= bis ? von <= heute && heute <= bis : heute >= von || heute <= bis;
}

/** Die erste Sammlung, die gerade Saison hat und mindestens drei Rezepte enthält, sonst null. */
export function saisonSammlung(sammlungen, datum) {
  return sammlungen.find(({ zeitraum, rezepte }) => zeitraum && rezepte.length >= 3 && inZeitraum(zeitraum, datum)) ?? null;
}

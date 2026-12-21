// Findet die Zutaten, die in einem Zubereitungsschritt vorkommen, für den Kochmodus.
// Das ist nur eine Hilfe: Der Kochmodus zeigt immer auch die vollständige Liste.

import { normalisiere } from './suche.js';
import { ueberkategorieVon } from './zutaten.js';

const ENDUNGEN = ['', 'e', 'n', 'en', 's', 'es', 'er', 'ern'];
const woerterVon = (text) => normalisiere(text).match(/[\p{L}]+(?:-[\p{L}]+)*/gu) ?? [];

/** Gleiches Wort in Einzahl oder Mehrzahl: Aubergine und Auberginen, Ei und Eier. */
function istGleich(a, b) {
  const [kurz, lang] = a.length <= b.length ? [a, b] : [b, a];
  return lang.startsWith(kurz) && ENDUNGEN.includes(lang.slice(kurz.length));
}

// „Creme“ meint fast immer die fertige Mischung, nicht die Nuss-Nougat-Creme
const MEHRDEUTIG = new Set(['creme']);

/** „Biskuits“ meint Löffelbiskuits, „Hähnchen“ meint Hähnchenbrust. */
function istTeil(wort, begriff) {
  if (MEHRDEUTIG.has(wort) || begriff.length <= wort.length) return false;
  if (wort.length >= 7 && begriff.startsWith(wort)) return true;
  return wort.length >= 5 && ENDUNGEN.some((endung) => (begriff + endung).endsWith(wort) || begriff.endsWith(wort + endung));
}

const letztesWort = (text) => woerterVon(text).at(-1);

/** Zutaten (Einträge aus rezept.zutaten), die im Text des Schritts genannt sind. */
export function zutatenImSchritt(text, rezeptZutaten, zutaten = {}) {
  const begriffe = rezeptZutaten.map((zutat) => {
    const eintrag = zutaten[zutat.zutat];
    // „Feta am Stück“, „Salz nach Geschmack“, „Tomate, in Scheiben“: nur der vordere Teil ist die Zutat
    const eigener = [letztesWort(zutat.name.split(/[,(]|\s(?:am|im|in|aus|zum|zur|für|nach|oder|mit)\s/)[0])].filter(Boolean);
    const alle = [...eigener, ...[eintrag?.name, ...(eintrag?.synonyme ?? [])].filter(Boolean).map(letztesWort)];
    const oben = zutaten[ueberkategorieVon(zutat.zutat, zutaten)]?.name;
    return { zutat, eigener, alle, oben: oben ? letztesWort(oben) : null };
  });
  // Vom genauesten zum ungenauesten Vergleich, der erste mit Treffern gilt:
  // „Eigelb“ findet so nicht auch Eiweiß und „Zucker“ nicht auch Puderzucker.
  const stufen = [
    (wort) => (eintrag) => eintrag.eigener.some((begriff) => istGleich(wort, begriff)),
    (wort) => (eintrag) => eintrag.alle.some((begriff) => istGleich(wort, begriff)),
    (wort) => (eintrag) => eintrag.alle.some((begriff) => istTeil(wort, begriff)),
    // „den Käse darüberstreuen“ meint den Emmentaler
    (wort) => (eintrag) => eintrag.oben !== null && istGleich(wort, eintrag.oben),
  ];
  const gefunden = new Set();
  for (const wort of woerterVon(text)) {
    const treffer = stufen.map((stufe) => begriffe.filter(stufe(wort))).find((liste) => liste.length > 0) ?? [];
    treffer.forEach(({ zutat }) => gefunden.add(zutat));
  }
  return rezeptZutaten.filter((zutat) => gefunden.has(zutat));
}

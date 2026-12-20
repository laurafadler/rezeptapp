// Einziger Zugriff auf Rezepte und Speicher. Die Oberfläche weiß nicht, woher die Daten kommen.
// Zurzeit: die Beispielrezepte aus app/beispiele/. Ab Schritt 2: das private Repository.

const BEISPIELE = new URL('../beispiele/', import.meta.url);
const UMRECHNUNG = new URL('../daten/umrechnung.json', import.meta.url);

let rezepte = null;
let einheiten = null;

async function ladeJson(adresse) {
  const antwort = await fetch(adresse);
  if (!antwort.ok) throw new Error(`Datei nicht ladbar (${antwort.status}): ${adresse.pathname}`);
  return antwort.json();
}

/** Alle Rezepte, nach Titel sortiert. Wird pro Seitenaufruf nur einmal geladen. */
export async function ladeRezepte() {
  if (!rezepte) {
    const ids = await ladeJson(new URL('index.json', BEISPIELE));
    const geladen = await Promise.all(ids.map((id) => ladeJson(new URL(`${id}.json`, BEISPIELE))));
    rezepte = geladen.sort((a, b) => a.titel.localeCompare(b.titel, 'de'));
  }
  return rezepte;
}

/** Ein Rezept oder undefined, wenn es die id nicht gibt. */
export async function ladeRezept(id) {
  return (await ladeRezepte()).find((rezept) => rezept.id === id);
}

export async function ladeEinheiten() {
  einheiten ??= (await ladeJson(UMRECHNUNG)).einheiten;
  return einheiten;
}

/** Adresse des Rezeptbilds oder null, wenn es keins gibt. */
export function bildAdresse(rezept) {
  return rezept.bild === null ? null : new URL(`bilder/${rezept.bild}`, BEISPIELE).href;
}

// Häkchen an den Zutaten: nur auf diesem Gerät. Ist der Speicher gesperrt, gelten sie
// nur, solange die Rezeptseite offen ist.

const haekchenSchluessel = (id) => `haekchen:${id}`;

export function ladeHaekchen(id) {
  try {
    return new Set(JSON.parse(localStorage.getItem(haekchenSchluessel(id))) ?? []);
  } catch {
    return new Set();
  }
}

export function speichereHaekchen(id, haekchen) {
  try {
    if (haekchen.size === 0) localStorage.removeItem(haekchenSchluessel(id));
    else localStorage.setItem(haekchenSchluessel(id), JSON.stringify([...haekchen]));
  } catch {
    // Ohne Speicher geht nur das Merken verloren, die Seite funktioniert weiter.
  }
}

// Einziger Zugriff auf Rezepte und Speicher. Die Oberfläche weiß nicht, woher die Daten kommen.
// Ohne Zugangsschlüssel: Beispielrezepte aus app/beispiele/.
// Mit Zugangsschlüssel: privates GitHub-Repository, lokal gespeichert in IndexedDB.

import { vergleiche } from './logik/abgleich.js';
import { pruefeRezept } from './logik/pruefung.js';
import { ergaenzeTimer } from './logik/timer.js';

const BEISPIELE = new URL('../beispiele/', import.meta.url);
const UMRECHNUNG = new URL('../daten/umrechnung.json', import.meta.url);
const BEISPIEL_ZUTATEN = new URL('../daten/beispiel-zutaten.json', import.meta.url);
const BEISPIEL_SAMMLUNGEN = new URL('../daten/beispiel-sammlungen.json', import.meta.url);

const API = 'https://api.github.com';
const REPOSITORY = 'rezepte';
const ZWEIG = 'main';
const ABLAGE = 'eingang/handy';

// Namen im localStorage
const ZUGANG = 'rezeptapp:zugang';
const ABGLEICH = 'rezeptapp:abgleich';
const ENTWURF = 'rezeptapp:ablage-entwurf';
const FAVORITEN = 'rezeptapp:favoriten';
const TIMER = 'rezeptapp:timer';
const KOCHEN = 'rezeptapp:kochen';
const DARSTELLUNG = 'rezeptapp:darstellung';

// Frühere Versionen haben Häkchen an den Zutaten gespeichert. Die werden nicht mehr gebraucht.
try {
  for (const name of Object.keys(localStorage)) {
    if (name.startsWith('haekchen:')) localStorage.removeItem(name);
  }
} catch {
  // Ohne Speicher gibt es nichts aufzuräumen.
}

const BILDTYPEN = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml',
};

// Welche Dateien des Repositorys in welchem lokalen Speicher landen
const BEREICHE = [
  { speicher: 'rezepte', muster: /^rezepte\/([^/]+\.json)$/ },
  // Zutaten (mit Synonymen für die Suche) und Sammlungen, vor den großen Bildern
  { speicher: 'daten', muster: /^daten\/((?:zutaten|sammlungen)\.json)$/ },
  { speicher: 'bilder', muster: /^rezepte\/bilder\/([^/]+\.(?:jpe?g|png|webp|svg))$/ },
];

/**
 * Fehler mit verständlicher Meldung. Enthält nie den Schlüssel.
 * art: offline, schluessel, zugriff, github, speicher, eingabe oder abgebrochen
 */
export class DatenFehler extends Error {
  constructor(art, meldung) {
    super(meldung);
    this.art = art;
  }
}

// ---------- Zugang ----------

function liesZugang() {
  try {
    return JSON.parse(localStorage.getItem(ZUGANG));
  } catch {
    return null;
  }
}

export function istEingerichtet() {
  return liesZugang() !== null;
}

/** Zeitpunkt des letzten vollständigen Abgleichs oder null. */
export function letzterAbgleich() {
  try {
    const zeit = localStorage.getItem(ABGLEICH);
    return zeit === null ? null : new Date(zeit);
  } catch {
    return null;
  }
}

/** Prüft den Schlüssel bei GitHub und merkt ihn sich erst, wenn er funktioniert. */
export async function richteEin(eingabe) {
  const schluessel = eingabe.trim();
  if (!/^github_pat_[A-Za-z0-9_]+$/.test(schluessel)) {
    throw new DatenFehler('eingabe',
      'Das ist kein passender Schlüssel. Er muss mit „github_pat_“ beginnen und darf keine Leerzeichen enthalten.');
  }
  const { login: besitzer } = await frageGithub('/user', schluessel);
  await ladeDateiliste({ schluessel, besitzer });

  if (liesZugang()?.besitzer !== besitzer) await leereSpeicher();
  brichAbgleichAb();
  try {
    localStorage.setItem(ZUGANG, JSON.stringify({ schluessel, besitzer }));
  } catch {
    throw new DatenFehler('speicher',
      'Der Schlüssel lässt sich auf diesem Gerät nicht speichern. Ist der private Modus eingeschaltet?');
  }
  vergissGeladenes();
  // Bitte an den Browser, die Rezepte bei Platzmangel nicht zu löschen
  navigator.storage?.persist?.().catch(() => {});
}

/** Entfernt den Schlüssel und alle geladenen Rezepte von diesem Gerät. */
export async function entferneZugang() {
  brichAbgleichAb();
  localStorage.removeItem(ZUGANG);
  localStorage.removeItem(ABGLEICH);
  localStorage.removeItem(ENTWURF);
  localStorage.removeItem(FAVORITEN);
  localStorage.removeItem(TIMER);
  localStorage.removeItem(KOCHEN);
  vergissGeladenes();
  await leereSpeicher();
}

// ---------- GitHub ----------

async function frageGithub(pfad, schluessel, { roh = false, methode = 'GET', inhalt } = {}) {
  const schreiben = methode !== 'GET';
  let antwort;
  try {
    antwort = await fetch(API + pfad, {
      method: methode,
      cache: 'no-store',
      // Bilder hochladen dauert über das Handynetz länger
      signal: AbortSignal.timeout(schreiben ? 120_000 : 30_000),
      headers: {
        Accept: roh ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        Authorization: `Bearer ${schluessel}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(inhalt ? { 'Content-Type': 'application/json' } : {}),
      },
      body: inhalt ? JSON.stringify(inhalt) : undefined,
    });
    if (antwort.ok) return roh ? await antwort.arrayBuffer() : await antwort.json();
  } catch {
    throw new DatenFehler('offline', 'GitHub ist gerade nicht erreichbar. Besteht eine Internetverbindung?');
  }
  if (antwort.status === 401) {
    throw new DatenFehler('schluessel', 'Der Zugangsschlüssel ist falsch, abgelaufen oder gesperrt.');
  }
  if (antwort.status === 429 || antwort.headers.get('x-ratelimit-remaining') === '0') {
    throw new DatenFehler('github', 'Zu viele Anfragen an GitHub. Bitte in einer Stunde noch einmal versuchen.');
  }
  if (schreiben && (antwort.status === 403 || antwort.status === 404)) {
    throw new DatenFehler('schreibrecht',
      'Der Zugangsschlüssel darf nur lesen. Stelle bei GitHub für diesen Schlüssel „Contents“ auf „Read and write“.');
  }
  if (antwort.status === 403 || antwort.status === 404) {
    throw new DatenFehler('zugriff',
      `Der Zugangsschlüssel darf das Repository „${REPOSITORY}“ nicht lesen. Er braucht dafür die Berechtigung „Contents“.`);
  }
  throw new DatenFehler('github', `GitHub meldet einen Fehler (${antwort.status}). Bitte später noch einmal versuchen.`);
}

async function ladeDateiliste({ schluessel, besitzer }) {
  const antwort = await frageGithub(
    `/repos/${besitzer}/${REPOSITORY}/git/trees/${ZWEIG}?recursive=1`, schluessel);
  // Eine abgeschnittene Liste würde vorhandene Rezepte als gelöscht erscheinen lassen
  if (antwort.truncated) throw new DatenFehler('github', 'Die Dateiliste von GitHub ist unvollständig.');
  return antwort.tree.filter((eintrag) => eintrag.type === 'blob');
}

// ---------- Lokaler Speicher (IndexedDB) ----------
// Beide Speicher nutzen den Schlüssel [datei, sha]. So lassen sich die Prüfsummen lesen,
// ohne die Bilder selbst zu laden.

let datenbank = null;

function oeffneDatenbank() {
  datenbank ??= new Promise((fertig, fehler) => {
    // Version 2: Speicher „daten“ dazugekommen. Fehlende Speicher werden beim Öffnen angelegt.
    const anfrage = indexedDB.open('rezeptapp', 2);
    anfrage.onupgradeneeded = () => {
      for (const { speicher } of BEREICHE) {
        if (!anfrage.result.objectStoreNames.contains(speicher)) {
          anfrage.result.createObjectStore(speicher, { keyPath: ['datei', 'sha'] });
        }
      }
    };
    anfrage.onsuccess = () => {
      anfrage.result.onclose = () => { datenbank = null; };
      // Will eine neuere Version der App den Speicher umbauen, nicht im Weg stehen
      anfrage.result.onversionchange = () => { anfrage.result.close(); datenbank = null; };
      fertig(anfrage.result);
    };
    anfrage.onerror = () => fehler(anfrage.error);
  });
  return datenbank;
}

async function imSpeicher(speicher, modus, arbeit) {
  try {
    const verbindung = await oeffneDatenbank();
    return await new Promise((fertig, fehler) => {
      const vorgang = verbindung.transaction(speicher, modus);
      const anfrage = arbeit(vorgang.objectStore(speicher));
      vorgang.oncomplete = () => fertig(anfrage?.result);
      vorgang.onabort = () => fehler(vorgang.error);
    });
  } catch (ursache) {
    if (ursache instanceof DatenFehler) throw ursache;
    console.error(ursache);
    datenbank = null;
    throw new DatenFehler('speicher',
      'Der Speicher auf diesem Gerät ist nicht verfügbar. Vielleicht ist er voll oder der private Modus ist eingeschaltet.');
  }
}

const alleStaende = (datei) => IDBKeyRange.bound([datei], [datei, []]);

async function leereSpeicher() {
  for (const { speicher } of BEREICHE) {
    await imSpeicher(speicher, 'readwrite', (ablage) => ablage.clear());
  }
}

// ---------- Abgleich ----------

let runde = 0;
let laufend = null;

function brichAbgleichAb() {
  runde += 1;
  laufend = null;
}

export function laeuftAbgleich() {
  return laufend !== null;
}

/**
 * Gleicht den lokalen Stand mit GitHub ab. beiAenderung wird aufgerufen, sobald neue Daten
 * bereitliegen: nach den Rezepten, nach Zutaten und Sammlungen und nach den Bildern.
 */
export function gleicheAb(beiAenderung) {
  if (laufend) return laufend;
  const dieser = fuehreAbgleichDurch(beiAenderung).finally(() => {
    if (laufend === dieser) laufend = null;
  });
  laufend = dieser;
  return dieser;
}

async function fuehreAbgleichDurch(beiAenderung) {
  const zugang = liesZugang();
  if (!zugang) return;
  const meineRunde = runde;
  // Wurde der Schlüssel inzwischen entfernt oder ersetzt, darf nichts mehr gespeichert werden
  const pruefeRunde = () => {
    if (runde !== meineRunde) throw new DatenFehler('abgebrochen', 'Der Abgleich wurde abgebrochen.');
  };

  const dateiliste = await ladeDateiliste(zugang);

  for (const { speicher, muster } of BEREICHE) {
    const quelle = new Map();
    for (const { path, sha } of dateiliste) {
      const treffer = path.match(muster);
      if (treffer) quelle.set(treffer[1], sha);
    }
    const lokal = new Map(await imSpeicher(speicher, 'readonly', (ablage) => ablage.getAllKeys()));
    const { laden, loeschen } = vergleiche(quelle, lokal);
    const geaendert = [];

    const ersetze = async (datei, neu) => {
      await imSpeicher(speicher, 'readwrite', (ablage) => {
        pruefeRunde();
        ablage.delete(alleStaende(datei));
        if (neu) ablage.put(neu);
      });
      geaendert.push(datei);
    };

    try {
      for (const datei of loeschen) await ersetze(datei, null);
      await mehrereGleichzeitig(laden, async (datei) => {
        const sha = quelle.get(datei);
        const daten = await frageGithub(
          `/repos/${zugang.besitzer}/${REPOSITORY}/git/blobs/${sha}`, zugang.schluessel, { roh: true });
        await ersetze(datei, { datei, sha, inhalt: speicher === 'bilder' ? daten : liesJson(daten) });
      });
    } finally {
      // Auch nach einem Abbruch das zeigen, was schon angekommen ist
      if (geaendert.length > 0 && runde === meineRunde) {
        if (speicher === 'rezepte') bestand = null;
        else if (speicher === 'daten') zusatzdaten.clear();
        else geaendert.forEach(vergissBild);
        beiAenderung();
      }
    }
  }

  pruefeRunde();
  localStorage.setItem(ABGLEICH, new Date().toISOString());
}

/** null, wenn die Datei kein gültiges JSON ist. Die Prüfung meldet sie dann als fehlerhaft. */
function liesJson(daten) {
  try {
    return JSON.parse(new TextDecoder().decode(daten));
  } catch {
    return null;
  }
}

async function mehrereGleichzeitig(aufgaben, arbeit) {
  const offen = [...aufgaben];
  const arbeiter = Array.from({ length: 6 }, async () => {
    try {
      while (offen.length > 0) await arbeit(offen.shift());
    } catch (fehler) {
      offen.length = 0;
      throw fehler;
    }
  });
  const fehlgeschlagen = (await Promise.allSettled(arbeiter)).find(({ status }) => status === 'rejected');
  if (fehlgeschlagen) throw fehlgeschlagen.reason;
}

// ---------- Rezepte ----------

let bestand = null;
let umrechnung = null;

async function ladeJson(adresse) {
  const antwort = await fetch(adresse);
  if (!antwort.ok) throw new Error(`Datei nicht ladbar (${antwort.status}): ${adresse.pathname}`);
  return antwort.json();
}

// ---------- Zutaten und Sammlungen ----------

const zusatzdaten = new Map();

/** Eine Datei aus daten/ im privaten Repository, oder ersatz, solange es sie nicht gibt. */
function ladeZusatz(datei, ersatz) {
  if (!zusatzdaten.has(datei)) {
    const dieser = imSpeicher('daten', 'readonly', (ablage) => ablage.getAll(alleStaende(datei)))
      .then((eintraege) => eintraege[0]?.inhalt ?? ersatz)
      .catch(() => ersatz);
    zusatzdaten.set(datei, dieser);
  }
  return zusatzdaten.get(datei);
}

/** Inhalt von daten/zutaten.json: einheitliche Namen, Emojis und Synonyme. */
export function ladeZutaten() {
  return istEingerichtet() ? ladeZusatz('zutaten.json', {}) : ladeJson(BEISPIEL_ZUTATEN).catch(() => ({}));
}

/** Inhalt von daten/sammlungen.json: Regeln und von Hand gewählte Rezepte. */
export function ladeSammlungen() {
  return istEingerichtet() ? ladeZusatz('sammlungen.json', []) : ladeJson(BEISPIEL_SAMMLUNGEN).catch(() => []);
}

/** Lädt nur einmal und merkt sich das Ergebnis, bis ein Abgleich etwas ändert. */
function ladeBestand() {
  if (!bestand) {
    const dieser = istEingerichtet() ? leseGespeicherte() : leseBeispiele();
    bestand = dieser;
    dieser.catch(() => {
      if (bestand === dieser) bestand = null;
    });
  }
  return bestand;
}

const nachTitel = (a, b) => a.titel.localeCompare(b.titel, 'de');

async function leseBeispiele() {
  const ids = await ladeJson(new URL('index.json', BEISPIELE));
  const rezepte = await Promise.all(ids.map((id) => ladeJson(new URL(`${id}.json`, BEISPIELE))));
  return { rezepte: rezepte.sort(nachTitel), fehlerhaft: [] };
}

async function leseGespeicherte() {
  const [eintraege, erlaubt] = await Promise.all([
    imSpeicher('rezepte', 'readonly', (ablage) => ablage.getAll()),
    ladeEinheiten(),
  ]);
  const istGueltig = ({ datei, inhalt }) =>
    pruefeRezept(inhalt, { einheiten: erlaubt }).length === 0 && datei === `${inhalt.id}.json`;
  return {
    rezepte: eintraege.filter(istGueltig).map(({ inhalt }) => inhalt).sort(nachTitel),
    fehlerhaft: eintraege.filter((eintrag) => !istGueltig(eintrag)).map(({ datei }) => datei),
  };
}

/** Alle Rezepte, nach Titel sortiert. favorit: ob es auf diesem Gerät ein Herz hat. */
export async function ladeRezepte() {
  const favoriten = new Set(liesListe(FAVORITEN));
  return (await ladeBestand()).rezepte.map((rezept) => ({ ...rezept, favorit: favoriten.has(rezept.id) }));
}

/** Setzt oder entfernt das Herz. Gilt bis Schritt 6 nur auf diesem Gerät. false, wenn es sich nicht speichern ließ. */
export function setzeFavorit(id, istFavorit) {
  const andere = liesListe(FAVORITEN).filter((eintrag) => eintrag !== id);
  return schreibeListe(FAVORITEN, istFavorit ? [...andere, id] : andere);
}

/** Ein Rezept oder undefined, wenn es die id nicht gibt. */
export async function ladeRezept(id) {
  return (await ladeRezepte()).find((rezept) => rezept.id === id);
}

/** Namen der Dateien, die nicht dem Rezeptformat entsprechen und deshalb fehlen. */
export async function ladeFehlerhafte() {
  return (await ladeBestand()).fehlerhaft;
}

/** Inhalt von app/daten/umrechnung.json: Einheiten und Gramm-Richtwerte. */
export async function ladeUmrechnung() {
  umrechnung ??= await ladeJson(UMRECHNUNG);
  return umrechnung;
}

export async function ladeEinheiten() {
  return (await ladeUmrechnung()).einheiten;
}

// ---------- Bilder ----------

const bildAdressen = new Map();

/** Adresse des Rezeptbilds oder null, wenn es keins gibt oder es noch nicht geladen ist. */
export async function ladeBildAdresse({ bild }) {
  if (bild === null) return null;
  if (!istEingerichtet()) return new URL(`bilder/${bild}`, BEISPIELE).href;
  if (!bildAdressen.has(bild)) bildAdressen.set(bild, leseBild(bild));
  return bildAdressen.get(bild);
}

async function leseBild(datei) {
  try {
    const eintrag = await imSpeicher('bilder', 'readonly', (ablage) => ablage.get(alleStaende(datei)));
    if (!eintrag) return null;
    return URL.createObjectURL(new Blob([eintrag.inhalt], { type: BILDTYPEN[datei.split('.').at(-1)] }));
  } catch {
    return null;
  }
}

function vergissBild(datei) {
  bildAdressen.get(datei)?.then((adresse) => adresse && URL.revokeObjectURL(adresse));
  bildAdressen.delete(datei);
}

function vergissGeladenes() {
  bestand = null;
  zusatzdaten.clear();
  [...bildAdressen.keys()].forEach(vergissBild);
}

// ---------- Für später ablegen ----------
// Links, Texte und Screenshots landen in eingang/handy/<Zeitpunkt>/ im privaten Repository.
// Beim nächsten „importiere“ verarbeitet Claude sie.

const BILDENDUNGEN = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/heic': 'heic', 'image/gif': 'gif' };

function alsBase64(bytes) {
  let zeichen = '';
  for (let i = 0; i < bytes.length; i += 0x8000) zeichen += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(zeichen);
}

/**
 * Beginnt eine neue Ablage. Gibt eine Funktion zurück, die Text und Bilder speichert.
 * Bricht das Speichern ab, lädt der nächste Versuch nur noch, was fehlt.
 */
export function neueAblage() {
  const jetzt = new Date();
  const zahl = (wert) => String(wert).padStart(2, '0');
  const ordner = `${jetzt.getFullYear()}-${zahl(jetzt.getMonth() + 1)}-${zahl(jetzt.getDate())}-`
    + `${zahl(jetzt.getHours())}${zahl(jetzt.getMinutes())}${zahl(jetzt.getSeconds())}-`
    + Math.random().toString(36).slice(2, 6);
  const gespeichert = new Set();

  return async function speichere({ text, bilder }) {
    const zugang = liesZugang();
    if (!zugang) throw new DatenFehler('eingabe', 'Zum Ablegen muss das Gerät eingerichtet sein.');
    const teile = [];
    if (text.trim() !== '') teile.push({ name: 'text.txt', lies: async () => new TextEncoder().encode(`${text.trim()}\n`) });
    bilder.forEach((bild, i) => teile.push({
      name: `bild-${i + 1}.${BILDENDUNGEN[bild.type] ?? 'bild'}`,
      lies: async () => new Uint8Array(await bild.arrayBuffer()),
    }));
    if (teile.length === 0) throw new DatenFehler('eingabe', 'Bitte einen Link, Text oder Screenshot angeben.');

    for (const teil of teile) {
      if (gespeichert.has(teil.name)) continue;
      await frageGithub(`/repos/${zugang.besitzer}/${REPOSITORY}/contents/${ABLAGE}/${ordner}/${teil.name}`, zugang.schluessel, {
        methode: 'PUT',
        inhalt: { message: 'Für später abgelegt', content: alsBase64(await teil.lies()), branch: ZWEIG },
      });
      gespeichert.add(teil.name);
    }
  };
}

/** Halb getippter Text bleibt erhalten, auch wenn die App geschlossen wird. */
export function ladeEntwurf() {
  try {
    return localStorage.getItem(ENTWURF) ?? '';
  } catch {
    return '';
  }
}

export function speichereEntwurf(text) {
  try {
    if (text === '') localStorage.removeItem(ENTWURF);
    else localStorage.setItem(ENTWURF, text);
  } catch {
    // Ohne Speicher bleibt der Text nur, solange die Seite offen ist.
  }
}

// ---------- Kleine Listen auf diesem Gerät ----------

function liesListe(name) {
  try {
    const liste = JSON.parse(localStorage.getItem(name));
    return Array.isArray(liste) ? liste : [];
  } catch {
    return [];
  }
}

function schreibeListe(name, liste) {
  try {
    localStorage.setItem(name, JSON.stringify(liste));
    return true;
  } catch {
    return false;
  }
}

/** Laufende Timer, Format siehe logik/timer.js. So überstehen sie ein Neuladen der App. */
export function ladeTimer() {
  const jetzt = Date.now();
  return liesListe(TIMER)
    .filter(({ name, ende } = {}) => typeof name === 'string' && Number.isFinite(ende))
    .map((timer) => ergaenzeTimer(timer, jetzt));
}

export function speichereTimer(liste) {
  return schreibeListe(TIMER, liste);
}

// ---------- Einstellungen und Kochen auf diesem Gerät ----------

function liesObjekt(name) {
  try {
    const wert = JSON.parse(localStorage.getItem(name));
    return wert !== null && typeof wert === 'object' && !Array.isArray(wert) ? wert : {};
  } catch {
    return {};
  }
}

function schreibeObjekt(name, wert) {
  try {
    localStorage.setItem(name, JSON.stringify(wert));
    return true;
  } catch {
    return false;
  }
}

export const MODI = ['automatisch', 'hell', 'dunkel'];
export const SCHEMAS = ['salbei', 'terrakotta', 'pflaume'];

/** Hell, Dunkel oder Automatisch und das Farbschema. Gilt nur auf diesem Gerät. */
export function ladeDarstellung() {
  const { modus, schema } = liesObjekt(DARSTELLUNG);
  return { modus: MODI.includes(modus) ? modus : 'automatisch', schema: SCHEMAS.includes(schema) ? schema : 'salbei' };
}

export function speichereDarstellung(darstellung) {
  return schreibeObjekt(DARSTELLUNG, { ...ladeDarstellung(), ...darstellung });
}

/**
 * Was gerade gekocht wird und was zuletzt gekocht wurde:
 * { laufend: [{ id, schritt, portionen }], zuletzt: [{ id, datum }] }
 * schritt zählt ab 0, portionen ist null, wenn das Rezept keine nennt, datum ist „JJJJ-MM-TT“.
 */
export function ladeKochstand() {
  const { laufend, zuletzt } = liesObjekt(KOCHEN);
  const liste = (wert) => (Array.isArray(wert) ? wert.filter((eintrag) => typeof eintrag?.id === 'string') : []);
  return {
    laufend: liste(laufend).map(({ id, schritt, portionen }) => ({
      id, schritt: Number.isInteger(schritt) && schritt >= 0 ? schritt : 0, portionen: Number.isFinite(portionen) ? portionen : null,
    })),
    zuletzt: liste(zuletzt).filter(({ datum }) => typeof datum === 'string').map(({ id, datum }) => ({ id, datum })),
  };
}

export function speichereKochstand(stand) {
  return schreibeObjekt(KOCHEN, stand);
}

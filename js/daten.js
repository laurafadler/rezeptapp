// Einziger Zugriff auf Rezepte und Speicher. Die Oberfläche weiß nicht, woher die Daten kommen.
// Ohne Zugangsschlüssel: Beispielrezepte aus app/beispiele/.
// Mit Zugangsschlüssel: privates GitHub-Repository, lokal gespeichert in IndexedDB.

import { vergleiche } from './logik/abgleich.js';
import {
  bereinigeListe, listenId, personenDerListe, spieleNach,
} from './logik/einkauf.js';
import {
  bereinigePersonDatei, bereinigePersonen, lieblingeName, spielePersonNach,
} from './logik/personen.js';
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
const EINKAUF = 'einkauf';

// Namen im localStorage
const ZUGANG = 'rezeptapp:zugang';
const ABGLEICH = 'rezeptapp:abgleich';
const ENTWURF = 'rezeptapp:ablage-entwurf';
const FAVORITEN = 'rezeptapp:favoriten'; // bis Version 20: Herzen nur auf diesem Gerät
const FAVORITEN_STAND = 'rezeptapp:favoriten-stand'; // bis Version 23: gemeinsame Herzen aller
const STAND = 'rezeptapp:stand:'; // + id der Person: ihre Favoriten und Auswahl
const FORMULAR = 'rezeptapp:formular:'; // + „neu“ oder die id: halb ausgefülltes Formular
const TIMER = 'rezeptapp:timer';
const KOCHEN = 'rezeptapp:kochen';
const DARSTELLUNG = 'rezeptapp:darstellung';
const EINKAUF_LISTE = 'rezeptapp:einkauf-liste';
const PERSON = 'rezeptapp:person';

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
  // Zutaten (mit Synonymen für die Suche), Sammlungen, Personen und ihre Listen, vor den großen Bildern
  { speicher: 'daten', muster: /^daten\/((?:zutaten|sammlungen|personen)\.json)$|^(personen\/[a-z0-9-]+\.json)$/ },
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
  localStorage.removeItem(FAVORITEN_STAND);
  for (const name of Object.keys(localStorage)) if (name.startsWith(FORMULAR) || name.startsWith(STAND)) localStorage.removeItem(name);
  localStorage.removeItem(TIMER);
  localStorage.removeItem(KOCHEN);
  localStorage.removeItem(EINKAUF_LISTE);
  localStorage.removeItem(PERSON);
  vergissGeladenes();
  await leereSpeicher();
}

// ---------- GitHub ----------

/**
 * Anfrage an die GitHub-API. Fehler werden zu verständlichen DatenFehlern.
 * erlaubt: Statuscodes, die kein Fehler sind (z. B. 404 „gibt es nicht“, 409 „inzwischen geändert“).
 * etag: Fingerabdruck der letzten Antwort. Hat sich nichts geändert, antwortet GitHub mit 304.
 * ganz: { status, daten, etag } statt nur der Daten zurückgeben.
 */
async function frageGithub(pfad, schluessel, {
  roh = false, methode = 'GET', inhalt, etag = null, erlaubt = [], ganz = false,
} = {}) {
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
        ...(etag ? { 'If-None-Match': etag } : {}),
      },
      body: inhalt ? JSON.stringify(inhalt) : undefined,
    });
    if (antwort.ok) {
      const daten = roh ? await antwort.arrayBuffer() : await antwort.json();
      return ganz ? { status: antwort.status, daten, etag: antwort.headers.get('etag') } : daten;
    }
    if (erlaubt.includes(antwort.status)) return { status: antwort.status, daten: null, etag: null };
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
    // Version 2: Speicher „daten“, Version 3: „einkauf“. Fehlende Speicher werden beim Öffnen angelegt.
    const anfrage = indexedDB.open('rezeptapp', 3);
    anfrage.onupgradeneeded = () => {
      for (const { speicher } of BEREICHE) {
        if (!anfrage.result.objectStoreNames.contains(speicher)) {
          anfrage.result.createObjectStore(speicher, { keyPath: ['datei', 'sha'] });
        }
      }
      if (!anfrage.result.objectStoreNames.contains('einkauf')) anfrage.result.createObjectStore('einkauf', { keyPath: 'id' });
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
  for (const speicher of [...BEREICHE.map(({ speicher: name }) => name), 'einkauf']) {
    await imSpeicher(speicher, 'readwrite', (ablage) => ablage.clear());
  }
  einkaufEtag = null;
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
      if (treffer) quelle.set(treffer[1] ?? treffer[2], sha);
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
  // Favoriten und Auswahl zuletzt: Ein Fehler dabei soll das Laden der Rezepte nicht aufhalten
  const person = wessen();
  if (person) {
    await bereiteStandVor(person);
    const sha = dateiliste.find(({ path }) => path === personDatei(person))?.sha ?? null;
    if (await gleicheEigenesAb(person, sha).catch((fehler) => { console.error(fehler); return false; })) beiAenderung();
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

/** Personen aus daten/personen.json: [{ id, name }]. Ohne Schlüssel gibt es keine. */
export async function ladePersonen() {
  return istEingerichtet() ? bereinigePersonen(await ladeZusatz('personen.json', [])) : [];
}

/** id der Person, die dieses Gerät benutzt, oder null. Gilt nur auf diesem Gerät. */
export function ladePerson() {
  try {
    return localStorage.getItem(PERSON);
  } catch {
    return null;
  }
}

export function waehlePerson(id) {
  try {
    localStorage.setItem(PERSON, id);
    return true;
  } catch {
    return false;
  }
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

/**
 * Alle Rezepte, nach Titel sortiert. favorit: ob es bei der gewählten Person ein Herz hat.
 * meins: ob es in ihrer Auswahl („Meine“) steht.
 */
export async function ladeRezepte() {
  const person = wessen();
  if (person) await bereiteStandVor(person);
  const { favoriten, auswahl } = person ? aktuellerStand(person) : bereinigePersonDatei(null);
  const herzen = new Set(favoriten);
  const meine = new Set(auswahl);
  return (await ladeBestand()).rezepte.map((rezept) => ({ ...rezept, favorit: herzen.has(rezept.id), meins: meine.has(rezept.id) }));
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

// ---------- Einkaufslisten ----------
// Eine Datei pro Liste: einkauf/<id>.json im privaten Repository, gemeinsam für alle Geräte.
// Auf dem Gerät (IndexedDB, Speicher „einkauf“) liegt je Liste:
//   { id, liste, sha, handgriffe, loeschen }
// liste und sha sind der zuletzt von GitHub bekannte Stand (null, solange es die Datei nicht gibt),
// handgriffe sind die eigenen, noch nicht gespeicherten Änderungen (Format siehe logik/einkauf.js).
// Gezeigt wird immer liste mit den Handgriffen nachgespielt. Beim Speichern ebenso: Hat jemand
// anderes inzwischen gespeichert, holt das Gerät die neueste Fassung und spielt noch einmal nach.
// Ohne Zugangsschlüssel bleiben die Listen nur auf diesem Gerät.
// Jede Person sieht nur ihre Listen und die mit ihr geteilten (Feld personen, siehe logik/einkauf.js).
// Mit Schlüssel, aber ohne gewählte Person gibt es keine Listen.

let einkaufEtag = null;
let einkaufFehler = null;
let einkaufKette = Promise.resolve();
let speicherUhr = null;
const einkaufBeobachter = new Set();

/** melde wird aufgerufen, wenn sich Listen geändert haben. Gibt eine Funktion zum Abmelden zurück. */
export function beobachteEinkauf(melde) {
  einkaufBeobachter.add(melde);
  return () => einkaufBeobachter.delete(melde);
}

function meldeEinkauf() {
  for (const melde of einkaufBeobachter) melde();
}

const alleListenEintraege = () => imSpeicher('einkauf', 'readonly', (ablage) => ablage.getAll());

/** Liest einen Eintrag und schreibt, was aendere daraus macht, in einem Zug. null löscht ihn. */
function aendereListenEintrag(id, aendere) {
  return imSpeicher('einkauf', 'readwrite', (ablage) => {
    const anfrage = ablage.get(id);
    anfrage.onsuccess = () => {
      const neu = aendere(anfrage.result ?? null);
      if (neu === null) ablage.delete(id);
      else if (neu !== undefined) ablage.put(neu);
    };
  });
}

/** Ob es Einkaufslisten gibt: ohne Schlüssel immer (nur auf diesem Gerät), mit Schlüssel nur mit gewählter Person. */
export const gibtEinkaufslisten = () => wessen() !== null;

/** id der ersten Person aus daten/personen.json. Ihr gehören Listen ohne Feld personen. */
async function erstePerson() {
  return istEingerichtet() ? ((await ladePersonen().catch(() => []))[0]?.id ?? null) : null;
}

/**
 * Listen der gewählten Person mit den eigenen Änderungen, in der Reihenfolge, in der sie angelegt wurden.
 * personen ist immer ausgefüllt (auch bei Listen ohne das Feld), ohne Schlüssel leer.
 */
export async function ladeEinkaufslisten() {
  const person = wessen();
  if (person === null) return [];
  const erste = await erstePerson();
  return (await alleListenEintraege().catch(() => []))
    .filter(({ loeschen }) => !loeschen)
    .map(({ liste, handgriffe }) => spieleNach(liste, handgriffe))
    .filter(Boolean)
    .map((liste) => ({ ...liste, personen: personenDerListe(liste, erste) }))
    .filter((liste) => person === VORSCHAU || liste.personen.includes(person))
    .sort((a, b) => a.angelegt.localeCompare(b.angelegt) || a.name.localeCompare(b.name, 'de'));
}

/** Wie viele Listen noch nicht bei GitHub gespeichert sind und was zuletzt schiefging. */
export async function ladeEinkaufStand() {
  const offen = (await alleListenEintraege().catch(() => [])).filter(({ handgriffe, loeschen }) => loeschen || handgriffe.length > 0);
  return { ausstehend: offen.length, fehler: einkaufFehler, gemeinsam: istEingerichtet() };
}

/** Zuletzt benutzte Liste auf diesem Gerät, für die Vorauswahl. */
export function ladeGewaehlteListe() {
  try {
    return localStorage.getItem(EINKAUF_LISTE);
  } catch {
    return null;
  }
}

export function merkeGewaehlteListe(id) {
  try {
    localStorage.setItem(EINKAUF_LISTE, id);
  } catch {
    // Ohne Speicher ist eben die erste Liste vorgewählt.
  }
}

/** Speichert einen Handgriff auf dem Gerät. Bei GitHub landet er kurz danach (gesammelt). */
export async function aendereEinkauf(listeId, handgriff) {
  await aendereListenEintrag(listeId, (eintrag) => {
    const neu = eintrag ?? { id: listeId, liste: null, sha: null, handgriffe: [], loeschen: false };
    return { ...neu, handgriffe: [...neu.handgriffe, { ...handgriff, liste: listeId }] };
  });
  meldeEinkauf();
  planeEinkaufSpeichern();
}

/** Legt eine Liste an und gibt ihre id zurück. */
export async function legeListeAn(name) {
  const vorhanden = (await alleListenEintraege().catch(() => [])).map(({ id }) => id);
  const id = listenId(name, vorhanden);
  const person = wessen();
  const personen = person && person !== VORSCHAU ? [person] : [];
  await aendereEinkauf(id, { art: 'anlegen', name: name.trim(), angelegt: new Date().toISOString(), personen });
  merkeGewaehlteListe(id);
  return id;
}

/** Teilt eine Liste mit einer Person (wert true) oder nimmt sie wieder heraus, auch sich selbst („Liste verlassen“). */
export async function teileListe(id, person, wert) {
  await aendereEinkauf(id, { art: 'teilen', person, wert, erste: await erstePerson() });
}

export async function loescheListe(id) {
  await aendereListenEintrag(id, (eintrag) => (eintrag ? { ...eintrag, loeschen: true } : undefined));
  meldeEinkauf();
  planeEinkaufSpeichern(0);
}

/** Speichern etwas aufschieben, damit mehrere Handgriffe hintereinander nur einmal gespeichert werden. */
function planeEinkaufSpeichern(verzug = 3000) {
  if (!istEingerichtet()) return;
  clearTimeout(speicherUhr);
  speicherUhr = setTimeout(() => gleicheEinkaufAb().catch(() => {}), verzug);
}

/**
 * Holt Änderungen von GitHub und speichert die eigenen. Läuft nie zweimal gleichzeitig.
 * Ergebnis: true, wenn sich etwas an den Listen geändert hat.
 */
export function gleicheEinkaufAb() {
  const dieser = einkaufKette.then(fuehreEinkaufAbgleichDurch);
  einkaufKette = dieser.catch(() => {});
  return dieser;
}

async function fuehreEinkaufAbgleichDurch() {
  const zugang = liesZugang();
  if (!zugang) return false;
  const meineRunde = runde;
  const pruefeRunde = () => {
    if (runde !== meineRunde) throw new DatenFehler('abgebrochen', 'Der Abgleich wurde abgebrochen.');
  };
  const vorher = einkaufFehler;
  try {
    const geholt = await holeEinkauf(zugang, pruefeRunde);
    const gesendet = await sendeEinkauf(zugang, pruefeRunde);
    einkaufFehler = null;
    if (geholt || gesendet || vorher) meldeEinkauf();
    return geholt || gesendet;
  } catch (fehler) {
    if (fehler.art === 'abgebrochen') return false;
    einkaufFehler = fehler;
    meldeEinkauf();
    throw fehler;
  }
}

const einkaufPfad = ({ besitzer }, datei = '') => `/repos/${besitzer}/${REPOSITORY}/contents/${EINKAUF}${datei ? `/${datei}` : ''}`;

/** Inhalt einer Datei aus der Antwort von …/contents/…: base64 mit Zeilenumbrüchen. */
const ausBase64 = (text) => Uint8Array.from(atob(text.replace(/\s/g, '')), (zeichen) => zeichen.charCodeAt(0));

async function holeEinkauf(zugang, pruefeRunde) {
  const antwort = await frageGithub(`${einkaufPfad(zugang)}?ref=${ZWEIG}`, zugang.schluessel,
    { etag: einkaufEtag, erlaubt: [304, 404], ganz: true });
  if (antwort.status === 304) return false;
  const dateien = antwort.status === 404 ? [] : antwort.daten.filter(({ type, name }) => type === 'file' && name.endsWith('.json'));
  const quelle = new Map(dateien.map(({ name, sha }) => [name.slice(0, -'.json'.length), sha]));
  let geaendert = false;

  for (const eintrag of await alleListenEintraege()) {
    if (eintrag.sha === null || quelle.has(eintrag.id)) continue;
    // Fehlt in der Dateiliste: einzeln nachfragen, die Liste könnte nur verzögert sein
    const einzeln = await holeListe(zugang, eintrag.id);
    pruefeRunde();
    if (einzeln.sha === null) {
      // Auf einem anderen Gerät gelöscht: hier auch weg, samt eigener Änderungen
      await aendereListenEintrag(eintrag.id, () => null);
      geaendert = true;
    } else if (einzeln.sha !== eintrag.sha) {
      await aendereListenEintrag(eintrag.id, (alt) => (alt ? { ...alt, ...einzeln } : undefined));
      geaendert = true;
    }
  }
  const lokal = new Map((await alleListenEintraege()).map((eintrag) => [eintrag.id, eintrag]));
  for (const [id, sha] of quelle) {
    if (lokal.get(id)?.sha === sha) continue;
    const roh = await frageGithub(`/repos/${zugang.besitzer}/${REPOSITORY}/git/blobs/${sha}`, zugang.schluessel, { roh: true });
    const liste = bereinigeListe(liesJson(roh), id);
    pruefeRunde();
    await aendereListenEintrag(id, (eintrag) => ({ ...(eintrag ?? { id, handgriffe: [], loeschen: false }), liste, sha }));
    geaendert = true;
  }
  einkaufEtag = antwort.etag;
  return geaendert;
}

async function sendeEinkauf(zugang, pruefeRunde) {
  let geaendert = false;
  for (const { id } of (await alleListenEintraege()).filter(({ handgriffe, loeschen }) => loeschen || handgriffe.length > 0)) {
    geaendert = (await sendeListe(zugang, id, pruefeRunde)) || geaendert;
  }
  return geaendert;
}

/** Neueste Fassung einer Liste von GitHub: { liste, sha } oder beides null, wenn es sie nicht gibt. */
async function holeListe(zugang, id) {
  const antwort = await frageGithub(`${einkaufPfad(zugang, `${id}.json`)}?ref=${ZWEIG}`, zugang.schluessel, { erlaubt: [404], ganz: true });
  if (antwort.status === 404) return { liste: null, sha: null };
  return { liste: bereinigeListe(liesJson(ausBase64(antwort.daten.content)), id), sha: antwort.daten.sha };
}

async function sendeListe(zugang, id, pruefeRunde) {
  const pfad = einkaufPfad(zugang, `${id}.json`);
  for (let versuch = 0; versuch < 5; versuch += 1) {
    const eintrag = (await alleListenEintraege()).find((kandidat) => kandidat.id === id);
    if (!eintrag) return false;

    if (eintrag.loeschen) {
      const { sha } = eintrag.sha === null ? await holeListe(zugang, id) : eintrag;
      if (sha !== null) {
        const antwort = await frageGithub(pfad, zugang.schluessel, {
          methode: 'DELETE', inhalt: { message: `Einkauf: ${eintrag.liste?.name ?? id} gelöscht`, sha, branch: ZWEIG }, erlaubt: [404, 409, 422], ganz: true,
        });
        if (antwort.status === 409 || antwort.status === 422) {
          const neu = await holeListe(zugang, id);
          pruefeRunde();
          await aendereListenEintrag(id, (alt) => (alt ? { ...alt, ...neu } : undefined));
          continue;
        }
      }
      pruefeRunde();
      await aendereListenEintrag(id, () => null);
      einkaufEtag = null;
      return true;
    }

    const anzahl = eintrag.handgriffe.length;
    const neu = spieleNach(eintrag.liste, eintrag.handgriffe);
    if (neu === null) {
      // Die Liste gibt es nicht mehr (auf einem anderen Gerät gelöscht): Änderungen verwerfen
      pruefeRunde();
      await aendereListenEintrag(id, () => null);
      return true;
    }
    const antwort = await frageGithub(pfad, zugang.schluessel, {
      methode: 'PUT',
      inhalt: {
        message: `Einkauf: ${neu.name}`,
        content: alsBase64(new TextEncoder().encode(`${JSON.stringify(neu, null, 2)}\n`)),
        branch: ZWEIG,
        ...(eintrag.sha ? { sha: eintrag.sha } : {}),
      },
      erlaubt: [409, 422],
      ganz: true,
    });
    pruefeRunde();
    if (antwort.status === 409 || antwort.status === 422) {
      // Inzwischen hat jemand anderes gespeichert: neueste Fassung holen und noch einmal nachspielen
      const aktuell = await holeListe(zugang, id);
      pruefeRunde();
      await aendereListenEintrag(id, (alt) => (alt ? { ...alt, ...aktuell } : undefined));
      continue;
    }
    // Was während des Speicherns dazukam, bleibt für das nächste Mal
    await aendereListenEintrag(id, (alt) => (alt
      ? { ...alt, liste: neu, sha: antwort.daten.content.sha, handgriffe: alt.handgriffe.slice(anzahl) }
      : undefined));
    einkaufEtag = null;
    return true;
  }
  throw new DatenFehler('github', 'Die Einkaufsliste ließ sich gerade nicht speichern. Die Änderungen bleiben auf dem Gerät.');
}

// ---------- Dateien im Repository schreiben ----------
// Über die Inhalte-Schnittstelle von GitHub: Jede Änderung ist ein eigener Commit.
// sha ist die Prüfsumme des bekannten Stands. Passt sie nicht mehr, antwortet GitHub mit 409
// (bei fehlender Prüfsumme und vorhandener Datei mit 422), statt etwas zu überschreiben.

const inhaltPfad = ({ besitzer }, datei) =>
  `/repos/${besitzer}/${REPOSITORY}/contents/${datei.split('/').map(encodeURIComponent).join('/')}`;

/** Neueste Fassung einer Datei: { sha, daten } oder beides null, wenn es sie nicht gibt. */
async function holeDatei(zugang, datei) {
  const antwort = await frageGithub(`${inhaltPfad(zugang, datei)}?ref=${ZWEIG}`, zugang.schluessel, { erlaubt: [404], ganz: true });
  if (antwort.status === 404) return { sha: null, daten: null };
  return { sha: antwort.daten.sha, daten: ausBase64(antwort.daten.content ?? '') };
}

/** Speichert eine Datei. Ergebnis: { konflikt: true } oder { sha } des neuen Stands. */
async function schreibeDatei(zugang, datei, bytes, { sha = null, nachricht }) {
  const antwort = await frageGithub(inhaltPfad(zugang, datei), zugang.schluessel, {
    methode: 'PUT',
    inhalt: { message: nachricht, content: alsBase64(bytes), branch: ZWEIG, ...(sha ? { sha } : {}) },
    erlaubt: [409, 422],
    ganz: true,
  });
  if (antwort.status === 409 || antwort.status === 422) return { konflikt: true };
  return { sha: antwort.daten.content.sha };
}

/** Löscht eine Datei. Ergebnis: { konflikt: true } oder {} (auch wenn es sie schon nicht mehr gab). */
async function loescheDatei(zugang, datei, { sha, nachricht }) {
  const antwort = await frageGithub(inhaltPfad(zugang, datei), zugang.schluessel, {
    methode: 'DELETE', inhalt: { message: nachricht, sha, branch: ZWEIG }, erlaubt: [404, 409, 422], ganz: true,
  });
  return antwort.status === 409 || antwort.status === 422 ? { konflikt: true } : {};
}

const alsJsonBytes = (wert) => new TextEncoder().encode(`${JSON.stringify(wert, null, 2)}\n`);

/** Prüfsumme der Datei, wie dieses Gerät sie zuletzt geladen hat, oder null. */
async function bekannterSha(speicher, datei) {
  const schluessel = await imSpeicher(speicher, 'readonly', (ablage) => ablage.getAllKeys(alleStaende(datei))).catch(() => []);
  return schluessel[0]?.[1] ?? null;
}

/** Legt den neuen Stand gleich lokal ab, damit er sofort zu sehen ist und der nächste Abgleich nichts lädt. */
async function merkeLokal(speicher, datei, eintrag) {
  await imSpeicher(speicher, 'readwrite', (ablage) => {
    ablage.delete(alleStaende(datei));
    if (eintrag) ablage.put({ datei, ...eintrag });
  });
  if (speicher === 'rezepte') bestand = null;
  if (speicher === 'daten') zusatzdaten.delete(datei);
  if (speicher === 'bilder') vergissBild(datei);
}

// ---------- Rezepte anlegen, ändern, löschen ----------

/** Fassung des Rezepts auf diesem Gerät. Wer ein Rezept ändert, merkt sie sich, um Konflikte zu erkennen. */
export function ladeRezeptVersion(id) {
  return istEingerichtet() ? bekannterSha('rezepte', `${id}.json`) : Promise.resolve(null);
}

const konfliktFehler = () => new DatenFehler('konflikt',
  'Dieses Rezept wurde inzwischen auf einem anderen Gerät geändert.');

/** Lädt ein Bild hoch und überschreibt dabei eine vorhandene Fassung (das Foto stammt immer von hier). */
async function schreibeBild(zugang, datei, bytes, nachricht) {
  let sha = await bekannterSha('bilder', datei);
  for (let versuch = 0; versuch < 3; versuch += 1) {
    const ergebnis = await schreibeDatei(zugang, `rezepte/bilder/${datei}`, bytes, { sha, nachricht });
    if (!ergebnis.konflikt) return ergebnis.sha;
    ({ sha } = await holeDatei(zugang, `rezepte/bilder/${datei}`));
  }
  throw new DatenFehler('github', 'Das Foto ließ sich gerade nicht speichern.');
}

async function loescheBild(zugang, datei, nachricht) {
  let sha = await bekannterSha('bilder', datei);
  for (let versuch = 0; versuch < 3; versuch += 1) {
    sha ??= (await holeDatei(zugang, `rezepte/bilder/${datei}`)).sha;
    if (sha === null) break;
    if (!(await loescheDatei(zugang, `rezepte/bilder/${datei}`, { sha, nachricht })).konflikt) break;
    sha = null;
  }
  await merkeLokal('bilder', datei, null);
}

/**
 * Speichert ein Rezept bei GitHub und auf dem Gerät, ein neues auch in der Auswahl der gewählten Person. Gibt das gespeicherte Rezept zurück
 * (bei neuen Rezepten kann die id ein „-2“ bekommen haben, wenn es sie inzwischen gibt).
 * neu: true für ein neues Rezept. version: Fassung, auf der die Änderung beruht (ladeRezeptVersion).
 * foto: undefined = Bild bleibt, Blob = neues Foto (JPEG), null = Bild entfernen.
 * altesBild: Dateiname des bisherigen Bilds oder null.
 * ueberschreiben: auch speichern, wenn jemand anderes das Rezept inzwischen geändert hat.
 * Fehler mit art „konflikt“: Das Rezept wurde inzwischen geändert, nichts wurde gespeichert.
 * Klappt nur das Foto nicht, hat der Fehler das Feld „gespeichert“ mit dem schon gespeicherten Rezept.
 */
export async function speichereRezept(rezept, { neu = false, version = null, foto, altesBild = null, ueberschreiben = false }) {
  const zugang = liesZugang();
  if (!zugang) throw new DatenFehler('eingabe', 'Zum Speichern muss dieses Gerät einen Zugangsschlüssel haben.');
  let gespeichert = rezept;
  let sha = null;

  for (let nummer = 2; ; nummer += 1) {
    const basis = ueberschreiben ? (await holeDatei(zugang, `rezepte/${gespeichert.id}.json`)).sha : version;
    const ergebnis = await schreibeDatei(zugang, `rezepte/${gespeichert.id}.json`, alsJsonBytes(gespeichert), {
      sha: basis, nachricht: `${neu ? 'Neues Rezept' : 'Rezept geändert'}: ${gespeichert.titel}`,
    });
    if (!ergebnis.konflikt) {
      ({ sha } = ergebnis);
      break;
    }
    // Ein neues Rezept mit dieser id gibt es schon (eben auf einem anderen Gerät angelegt): andere id nehmen
    if (!neu || nummer > 20) throw konfliktFehler();
    const id = `${rezept.id}-${nummer}`;
    gespeichert = { ...rezept, id, bild: rezept.bild === null ? null : `${id}.jpg` };
  }
  await merkeLokal('rezepte', `${gespeichert.id}.json`, { sha, inhalt: gespeichert });
  // Wer ein Rezept anlegt, hat es gleich unter „Meine“
  if (neu) setzeAuswahl(gespeichert.id, true);

  try {
    if (foto && gespeichert.bild) {
      const bytes = new Uint8Array(await foto.arrayBuffer());
      const bildSha = await schreibeBild(zugang, gespeichert.bild, bytes, `Foto: ${gespeichert.titel}`);
      await merkeLokal('bilder', gespeichert.bild, { sha: bildSha, inhalt: bytes.buffer });
    }
    if (altesBild && altesBild !== gespeichert.bild) await loescheBild(zugang, altesBild, `Foto entfernt: ${gespeichert.titel}`);
  } catch (ursache) {
    const fehler = new DatenFehler(ursache.art ?? 'github',
      `Das Rezept ist gespeichert, das Foto aber noch nicht. ${ursache.art === 'offline' ? 'Es fehlt die Internetverbindung. ' : ''}Bitte noch einmal speichern.`);
    fehler.gespeichert = gespeichert;
    throw fehler;
  }
  return gespeichert;
}

/**
 * Löscht ein Rezept samt Bild. version: Fassung, die gelöscht werden soll.
 * Fehler mit art „konflikt“, wenn es inzwischen geändert wurde, außer bei trotzdem: true.
 */
export async function loescheRezept(rezept, { version, trotzdem = false }) {
  const zugang = liesZugang();
  if (!zugang) throw new DatenFehler('eingabe', 'Zum Löschen muss dieses Gerät einen Zugangsschlüssel haben.');
  const datei = `rezepte/${rezept.id}.json`;
  const sha = trotzdem ? (await holeDatei(zugang, datei)).sha : version;
  if (sha !== null) {
    const ergebnis = await loescheDatei(zugang, datei, { sha, nachricht: `Rezept gelöscht: ${rezept.titel}` });
    if (ergebnis.konflikt) throw konfliktFehler();
  }
  await merkeLokal('rezepte', `${rezept.id}.json`, null);
  if (rezept.bild) await loescheBild(zugang, rezept.bild, `Foto gelöscht: ${rezept.titel}`).catch(() => {});
  const person = wessen();
  if (!person) return;
  const { favoriten, auswahl } = aktuellerStand(person);
  if (favoriten.includes(rezept.id)) setzeFavorit(rezept.id, false);
  if (auswahl.includes(rezept.id)) setzeAuswahl(rezept.id, false);
}

/** Halb ausgefülltes Formular („neu“ oder die id des Rezepts), bleibt auch ohne Internet und nach dem Schließen. */
export function ladeFormularEntwurf(schluessel) {
  const entwurf = liesObjekt(FORMULAR + schluessel);
  return Object.keys(entwurf).length === 0 ? null : entwurf;
}

/** null löscht den Entwurf. false, wenn es sich nicht speichern ließ (z. B. Speicher voll durch das Foto). */
export function speichereFormularEntwurf(schluessel, entwurf) {
  if (entwurf === null) {
    try {
      localStorage.removeItem(FORMULAR + schluessel);
    } catch {
      // Dann gibt es auch nichts zu löschen.
    }
    return true;
  }
  return schreibeObjekt(FORMULAR + schluessel, entwurf);
}


// ---------- Favoriten und Auswahl ----------
// Pro Person in personen/<id>.json, abgeglichen mit Handgriffen wie die Einkaufslisten
// (siehe logik/personen.js). Auf dem Gerät pro Person { inhalt, sha, handgriffe } im localStorage.
// Ohne Zugangsschlüssel (Vorschau) bleiben die Herzen nur auf diesem Gerät.

const VORSCHAU = 'vorschau';
const personDatei = (person) => `personen/${person}.json`;

let eigenesKette = Promise.resolve();
let eigenesUhr = null;

/** Wessen Favoriten und Auswahl gelten: die gewählte Person, in der Vorschau „vorschau“, sonst null. */
function wessen() {
  if (!istEingerichtet()) return VORSCHAU;
  const person = ladePerson();
  return /^[a-z0-9-]+$/.test(person ?? '') ? person : null;
}

/** Ob es auf diesem Gerät Herzen gibt (ja, außer es ist noch niemand gewählt). */
export const gibtFavoriten = () => wessen() !== null;

/** Ob es „Meine“ und „Alle“ gibt: nur mit Schlüssel und gewählter Person. */
export const gibtAuswahl = () => istEingerichtet() && wessen() !== null;

function liesStand(person) {
  const stand = liesObjekt(STAND + person);
  if (stand.inhalt && Array.isArray(stand.handgriffe)) {
    return { inhalt: bereinigePersonDatei(stand.inhalt), sha: stand.sha ?? null, handgriffe: stand.handgriffe };
  }
  return { inhalt: bereinigePersonDatei(null), sha: null, handgriffe: [] };
}

const aktuellerStand = (person) => {
  const { inhalt, handgriffe } = liesStand(person);
  return spielePersonNach(inhalt, handgriffe);
};

/**
 * Bevor eine Person ihre Listen zum ersten Mal auf diesem Gerät braucht: den zuletzt geladenen Stand
 * aus dem Speicher nehmen, damit nach dem Wechseln gleich alles da ist. Herzen aus früheren Versionen
 * (gemeinsam für alle oder nur auf diesem Gerät) kommen als Handgriffe dazu.
 */
async function bereiteStandVor(person) {
  const bisherigeHerzen = () => {
    const alt = liesObjekt(FAVORITEN_STAND);
    // Die gemeinsame Liste von GitHub steckt schon in personen/<id>.json, nur Ungespeichertes zählt
    const offen = Array.isArray(alt.handgriffe) ? alt.handgriffe : [];
    const nurHier = person === VORSCHAU && Array.isArray(alt.liste) ? alt.liste.map((id) => ({ id, wert: true })) : [];
    return [...nurHier, ...offen, ...liesListe(FAVORITEN).map((id) => ({ id, wert: true }))]
      .map(({ id, wert }) => ({ art: 'favorit', id, wert }));
  };
  const alteSchluessel = () => {
    try {
      return localStorage.getItem(FAVORITEN_STAND) !== null || localStorage.getItem(FAVORITEN) !== null;
    } catch {
      return false;
    }
  };

  const ohneStand = () => Object.keys(liesObjekt(STAND + person)).length === 0;
  if (person !== VORSCHAU && ohneStand()) {
    const datei = personDatei(person);
    const [inhalt, sha] = await Promise.all([ladeZusatz(datei, null), bekannterSha('daten', datei)]);
    // Ein gleichzeitiger Aufruf kann den Stand inzwischen angelegt haben
    if (inhalt && sha && ohneStand()) schreibeObjekt(STAND + person, { inhalt: bereinigePersonDatei(inhalt), sha, handgriffe: [] });
  }
  if (alteSchluessel()) {
    const stand = liesStand(person);
    if (schreibeObjekt(STAND + person, { ...stand, handgriffe: [...stand.handgriffe, ...bisherigeHerzen()] })) {
      localStorage.removeItem(FAVORITEN_STAND);
      localStorage.removeItem(FAVORITEN);
    }
  }
}

function setzeEigenes(art, id, wert) {
  const person = wessen();
  if (!person || (art === 'auswahl' && person === VORSCHAU)) return false;
  const stand = liesStand(person);
  const handgriff = { art, id, wert };
  const neu = person === VORSCHAU
    ? { ...stand, inhalt: spielePersonNach(stand.inhalt, [handgriff]) }
    : { ...stand, handgriffe: [...stand.handgriffe, handgriff] };
  if (!schreibeObjekt(STAND + person, neu)) return false;
  if (person !== VORSCHAU) {
    clearTimeout(eigenesUhr);
    eigenesUhr = setTimeout(() => gleicheEigenesAb(person).catch(() => {}), 2000);
  }
  return true;
}

/** Setzt oder entfernt das Herz der gewählten Person, auf allen Geräten. false, wenn es nicht ging. */
export const setzeFavorit = (id, istFavorit) => setzeEigenes('favorit', id, istFavorit);

/** Nimmt ein Rezept in „Meine“ der gewählten Person auf oder heraus. false, wenn es nicht ging. */
export const setzeAuswahl = (id, istMeins) => setzeEigenes('auswahl', id, istMeins);

/** Favoriten der anderen Personen: [{ name: "Annas Lieblinge", rezepte: [ids] }], leere weggelassen. */
export async function ladeLieblinge() {
  if (!istEingerichtet()) return [];
  const ich = wessen();
  const andere = (await ladePersonen()).filter(({ id }) => id !== ich);
  const dateien = await Promise.all(andere.map(({ id }) => ladeZusatz(personDatei(id), null)));
  return andere
    .map(({ name }, i) => ({ name: lieblingeName(name), rezepte: bereinigePersonDatei(dateien[i]).favoriten }))
    .filter(({ rezepte }) => rezepte.length > 0);
}

/**
 * Holt die Datei der Person von GitHub und speichert ihre Handgriffe. Läuft nie zweimal gleichzeitig.
 * shaAufGithub: Prüfsumme aus der Dateiliste (null = es gibt die Datei nicht), undefined = unbekannt.
 * Ergebnis: true, wenn sich an Herzen oder Auswahl etwas geändert hat.
 */
function gleicheEigenesAb(person, shaAufGithub) {
  const dieser = eigenesKette.then(() => fuehreEigenesAbgleichDurch(person, shaAufGithub));
  eigenesKette = dieser.catch(() => {});
  return dieser;
}

async function fuehreEigenesAbgleichDurch(person, shaAufGithub) {
  const zugang = liesZugang();
  if (!zugang) return false;
  const datei = personDatei(person);
  const meineRunde = runde;
  const vorher = JSON.stringify(aktuellerStand(person));
  const merke = (aendere) => {
    if (runde !== meineRunde) throw new DatenFehler('abgebrochen', 'Der Abgleich wurde abgebrochen.');
    schreibeObjekt(STAND + person, aendere(liesStand(person)));
  };
  const lies = (daten) => bereinigePersonDatei(liesJson(daten));

  if (shaAufGithub !== undefined && shaAufGithub !== liesStand(person).sha) {
    const inhalt = shaAufGithub === null ? bereinigePersonDatei(null) : lies(await frageGithub(
      `/repos/${zugang.besitzer}/${REPOSITORY}/git/blobs/${shaAufGithub}`, zugang.schluessel, { roh: true }));
    merke((stand) => ({ ...stand, inhalt, sha: shaAufGithub }));
  }

  for (let versuch = 0; liesStand(person).handgriffe.length > 0; versuch += 1) {
    if (versuch === 5) throw new DatenFehler('github', 'Favoriten und Auswahl ließen sich gerade nicht speichern.');
    const stand = liesStand(person);
    const anzahl = stand.handgriffe.length;
    const neu = spielePersonNach(stand.inhalt, stand.handgriffe);
    let { sha } = stand;
    if (sha === null || JSON.stringify(neu) !== JSON.stringify(stand.inhalt)) {
      const ergebnis = await schreibeDatei(zugang, datei, alsJsonBytes(neu), { sha, nachricht: `Favoriten und Auswahl (${person})` });
      if (ergebnis.konflikt) {
        // Ein anderes Gerät hat inzwischen gespeichert: dessen Fassung holen und nachspielen
        const aktuell = await holeDatei(zugang, datei);
        merke((alt) => ({ ...alt, inhalt: aktuell.sha === null ? bereinigePersonDatei(null) : lies(aktuell.daten), sha: aktuell.sha }));
        continue;
      }
      ({ sha } = ergebnis);
      await merkeLokal('daten', datei, { sha, inhalt: neu }).catch(() => {});
    }
    merke((alt) => ({ inhalt: neu, sha, handgriffe: alt.handgriffe.slice(anzahl) }));
  }
  return JSON.stringify(aktuellerStand(person)) !== vorher;
}

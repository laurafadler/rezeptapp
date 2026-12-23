// Service Worker: speichert die Dateien der App, damit sie ohne Internet startet.
// Rezepte und Antworten der GitHub-API landen hier nie, die verwaltet js/daten.js.

// Bei jeder Änderung an der App erhöhen, sonst bleiben Geräte auf dem alten Stand.
const VERSION = 23;

// Muss alle Dateien der App enthalten. tests/app-dateien.test.js prüft das.
const DATEIEN = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/tokens.css',
  'css/stil.css',
  'js/app.js',
  'js/bild.js',
  'js/bildschirm.js',
  'js/daten.js',
  'js/darstellung.js',
  'js/ansichten/ablegen.js',
  'js/ansichten/blatt.js',
  'js/ansichten/einkauf.js',
  'js/ansichten/einstellungen.js',
  'js/ansichten/element.js',
  'js/ansichten/formular.js',
  'js/ansichten/karte.js',
  'js/ansichten/kochen.js',
  'js/ansichten/rahmen.js',
  'js/ansichten/rezept.js',
  'js/ansichten/rezepte.js',
  'js/ansichten/sammlungen.js',
  'js/ansichten/start.js',
  'js/ansichten/symbole.js',
  'js/ansichten/timer.js',
  'js/logik/abgleich.js',
  'js/logik/anzeige.js',
  'js/logik/einkauf.js',
  'js/logik/favoriten.js',
  'js/logik/formular.js',
  'js/logik/heute.js',
  'js/logik/kochstand.js',
  'js/logik/personen.js',
  'js/logik/pruefung.js',
  'js/logik/rezepttext.js',
  'js/logik/sammlungen.js',
  'js/logik/schrittzutaten.js',
  'js/logik/suche.js',
  'js/logik/timer.js',
  'js/logik/umrechnung.js',
  'js/logik/zutaten.js',
  'js/logik/zutatentext.js',
  'daten/umrechnung.json',
  'daten/beispiel-sammlungen.json',
  'daten/beispiel-zutaten.json',
  'icons/topf.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'beispiele/index.json',
  'beispiele/blaubeer-pancakes.json',
  'beispiele/ofenlachs-mit-kartoffeln.json',
  'beispiele/rote-linsensuppe.json',
  'beispiele/bilder/blaubeer-pancakes.svg',
  'beispiele/bilder/ofenlachs-mit-kartoffeln.svg',
];

const PRAEFIX = 'rezeptapp-v';
const CACHE = PRAEFIX + VERSION;

self.addEventListener('install', (ereignis) => {
  ereignis.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(DATEIEN.map((datei) => new Request(datei, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (ereignis) => {
  ereignis.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(PRAEFIX) && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (ereignis) => {
  const { request } = ereignis;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  ereignis.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(request, { ignoreSearch: true })) ?? fetch(request);
  })());
});

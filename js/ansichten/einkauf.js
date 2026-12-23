// Einkauf: mehrere Listen, Einträge nach Abteilung, abhaken und zurückholen, „Teilen mit …“.
// Dazu das Blatt „Auf die Einkaufsliste“ für die Rezeptseite.
// Jede Änderung ist ein Handgriff (siehe logik/einkauf.js), daten.js speichert und gleicht ab.

import {
  aendereEinkauf, beobachteEinkauf, gibtEinkaufslisten, gleicheEinkaufAb, ladeEinkaufStand, ladeEinkaufslisten, ladeGewaehlteListe,
  ladePerson, ladePersonen, ladeRezepte, ladeUmrechnung, ladeZutaten, legeListeAn, loescheListe, merkeGewaehlteListe, teileListe,
} from '../daten.js';
import { kurzTitel, mengeText } from '../logik/anzeige.js';
import {
  eigenerEintrag, eintraegeAusRezept, ordneListe, vorabAbgewaehlt,
} from '../logik/einkauf.js';
import { rechneZutat } from '../logik/umrechnung.js';
import { symbolVon } from '../logik/zutaten.js';
import { oeffneBlatt } from './blatt.js';
import { element, zutatSymbol } from './element.js';
import { symbol } from './symbole.js';

const ERSTE_LISTE = 'Zuhause';
const ABGLEICH_ALLE = 20_000;

/** Gewählte Liste: zuletzt benutzte, sonst die erste. null, wenn es noch keine gibt. */
function gewaehlteAus(listen) {
  const gemerkt = ladeGewaehlteListe();
  return listen.find(({ id }) => id === gemerkt) ?? listen[0] ?? null;
}

/** Gibt es noch keine Liste, entsteht beim ersten Eintrag „Zuhause“. */
async function listeFuerEintrag(liste) {
  return liste?.id ?? legeListeAn(ERSTE_LISTE);
}

// ---------- Kurzer Hinweis unten, z. B. „6 Zutaten auf Zuhause · Rückgängig“ ----------

let hinweisUhr = null;

export function zeigeKurzHinweis(text, { knopf = null, aktion = null } = {}) {
  document.querySelector('.kurz-hinweis')?.remove();
  clearTimeout(hinweisUhr);
  const kasten = element('div', { className: 'kurz-hinweis' }, element('span', {}, text));
  kasten.setAttribute('role', 'status');
  if (knopf) {
    const rueckgaengig = element('button', { type: 'button', className: 'text-knopf' }, knopf);
    rueckgaengig.addEventListener('click', () => {
      kasten.remove();
      aktion();
    });
    kasten.append(rueckgaengig);
  }
  document.body.append(kasten);
  hinweisUhr = setTimeout(() => kasten.remove(), 6000);
}

// ---------- Seite „Einkauf“ ----------

const ohnePersonHinweis = () => element('p', { className: 'hinweis-zeile' }, 'Wer bist du? ',
  element('a', { href: '#/einstellungen' }, 'Einmal in den Einstellungen auswählen'), ', dann erscheinen deine Einkaufslisten.');

/** Die anderen Personen, die die Liste sehen, als Namen in der Reihenfolge von daten/personen.json. */
function andereNamen(liste, personen) {
  const ich = ladePerson();
  return personen.filter(({ id }) => id !== ich && liste.personen.includes(id)).map(({ name }) => name);
}

const aufzaehlung = (namen) => (namen.length < 2 ? namen.join('') : `${namen.slice(0, -1).join(', ')} und ${namen.at(-1)}`);

/** Blatt „Teilen mit …“: alle Personen außer mir, das Häkchen wirkt sofort. */
function teilenBlatt(liste, personen) {
  const ich = ladePerson();
  const { inhalt } = oeffneBlatt({ titel: 'Teilen mit …' });
  const zeilen = personen.filter(({ id }) => id !== ich).map(({ id, name }) => {
    const kasten = element('input', { type: 'checkbox', checked: liste.personen.includes(id), id: `teilen-${id}` });
    kasten.addEventListener('change', () => teileListe(liste.id, id, kasten.checked));
    return element('li', {}, element('label', { className: 'auswahl-zeile teilen-zeile', htmlFor: `teilen-${id}` },
      kasten, element('span', {}, name)));
  });
  inhalt.append(
    element('p', { className: 'notiz' }, `Wer hier angehakt ist, sieht „${liste.name}“ auf den eigenen Geräten und kann abhaken und eintragen.`),
    element('ul', { className: 'auswahl-liste' }, ...zeilen));
}

function zeile(eintrag, listeId) {
  const knopf = element('button', { type: 'button', className: `einkauf-zeile${eintrag.erledigt ? ' erledigt' : ''}`, ariaPressed: String(eintrag.erledigt) },
    element('span', { className: 'haken-kreis', ariaHidden: 'true' }, eintrag.erledigt ? symbol('haken') : null),
    zutatSymbol(eintrag.symbol, eintrag.name),
    element('span', { className: 'einkauf-text' },
      element('span', { className: 'einkauf-name' }, eintrag.name),
      eintrag.herkunft ? element('small', {}, eintrag.herkunft) : null),
    eintrag.menge ? element('span', { className: 'einkauf-menge' }, eintrag.menge) : null);
  knopf.dataset.schluessel = eintrag.schluessel;
  knopf.addEventListener('click', () => aendereEinkauf(listeId, { art: 'abhaken', ids: eintrag.ids, wert: !eintrag.erledigt }));
  return element('li', {}, knopf);
}

function standZeile({ fehler, gemeinsam }) {
  if (!gemeinsam) return element('p', { className: 'notiz' }, 'Ohne Zugangsschlüssel bleiben die Listen nur auf diesem Gerät.');
  if (fehler?.art === 'offline') return element('p', { className: 'hinweis-zeile' }, 'Offline · Änderungen werden später abgeglichen');
  if (fehler) return element('p', { className: 'hinweis-zeile' }, `${fehler.message} Deine Änderungen bleiben auf diesem Gerät.`);
  return null;
}

function listenPillen(listen, gewaehlt, offen) {
  const pillen = listen.map((liste) => {
    const pille = element('button', { type: 'button', className: 'pille', ariaPressed: String(liste.id === gewaehlt?.id) },
      liste.name, element('span', { className: 'anzahl' }, String(offen.get(liste.id))));
    pille.addEventListener('click', () => {
      merkeGewaehlteListe(liste.id);
      zeichneNeu();
    });
    return pille;
  });
  const neu = element('button', { type: 'button', className: 'pille neue-liste' }, symbol('plus'), 'Neue Liste');
  neu.addEventListener('click', () => namensBlatt({ titel: 'Neue Liste', knopf: 'Anlegen', speichere: legeListeAn }));
  return element('div', { className: 'pillen' }, ...pillen, neu);
}

/** Blatt mit einem Namensfeld, für „Neue Liste“ und „Umbenennen“. */
function namensBlatt({ titel, knopf, wert = '', speichere }) {
  const feld = element('input', { id: 'listen-name', type: 'text', value: wert, required: true, maxLength: 40, placeholder: 'z. B. Party Samstag', autocomplete: 'off' });
  const form = element('form', { className: 'formular' },
    element('label', { htmlFor: 'listen-name' }, 'Name'), feld,
    element('button', { type: 'submit', className: 'knopf breit' }, knopf));
  const { inhalt, schliesse } = oeffneBlatt({ titel });
  inhalt.append(form);
  form.addEventListener('submit', async (ereignis) => {
    ereignis.preventDefault();
    if (feld.value.trim() === '') return;
    await speichere(feld.value.trim());
    schliesse();
    zeichneNeu();
  });
  feld.focus();
}

function mehrBlatt(liste, ansicht, personen) {
  const { inhalt, schliesse } = oeffneBlatt({ titel: liste.name });
  const punkt = (text, aktion, klasse = '') => {
    const knopf = element('button', { type: 'button', className: `einstellungen-zeile ${klasse}` }, text);
    knopf.addEventListener('click', async () => {
      schliesse();
      await aktion();
    });
    return knopf;
  };
  const alle = liste.eintraege.map(({ id }) => id);
  const erledigt = liste.eintraege.filter((eintrag) => eintrag.erledigt).map(({ id }) => id);
  const ich = ladePerson();
  const andere = andereNamen(liste, personen);
  const kannTeilen = personen.some(({ id }) => id === ich) && personen.length > 1;
  inhalt.append(...[
    kannTeilen ? punkt('Teilen mit …', () => teilenBlatt(liste, personen)) : null,
    punkt('Umbenennen', () => namensBlatt({
      titel: 'Liste umbenennen', knopf: 'Speichern', wert: liste.name, speichere: (name) => aendereEinkauf(liste.id, { art: 'umbenennen', name }),
    })),
    erledigt.length > 0 ? punkt('Erledigte entfernen', () => aendereEinkauf(liste.id, { art: 'entfernen', ids: erledigt })) : null,
    alle.length > 0 ? punkt('Liste leeren', async () => {
      if (confirm(`Alle ${alle.length} Einträge aus „${liste.name}“ entfernen?`)) await aendereEinkauf(liste.id, { art: 'entfernen', ids: alle });
    }) : null,
    // Eine geteilte Liste löscht niemand für die anderen: verlassen, erst die Letzte löscht sie
    andere.length > 0 ? punkt('Liste verlassen', async () => {
      if (confirm(`Die Liste „${liste.name}“ verlassen? Bei ${aufzaehlung(andere)} bleibt sie.`)) await teileListe(liste.id, ich, false);
    }, 'gefahr') : punkt('Liste löschen', async () => {
      if (!confirm(`Die Liste „${liste.name}“ löschen? Sie verschwindet auf allen Geräten.`)) return;
      await loescheListe(liste.id);
      ansicht.querySelector('#einkauf-eintrag')?.focus();
    }, 'gefahr'),
  ].filter(Boolean));
}

function listenBereich(liste, geordnet) {
  if (liste === null || liste.eintraege.length === 0) {
    return element('div', { className: 'leer' },
      element('p', {}, 'Die Liste ist leer.'),
      element('p', { className: 'notiz' }, 'Aus einem Rezept übernehmen oder oben etwas eintragen.'));
  }
  const teile = geordnet.abteilungen.map(({ abteilung, zeilen }) => element('section', { className: 'abteilung' },
    element('h2', { className: 'label' }, abteilung),
    element('ul', { className: 'einkauf-liste' }, ...zeilen.map((eintrag) => zeile(eintrag, liste.id)))));

  if (geordnet.anzahlOffen === 0) {
    const entfernen = element('button', { type: 'button', className: 'knopf' }, 'Erledigte entfernen');
    entfernen.addEventListener('click', () => aendereEinkauf(liste.id, { art: 'entfernen', ids: liste.eintraege.map(({ id }) => id) }));
    teile.push(element('div', { className: 'leer' }, element('p', {}, 'Alles erledigt.'), entfernen));
  }
  if (geordnet.erledigt.length > 0) {
    const zurueck = element('button', { type: 'button', className: 'text-knopf' }, 'Alle zurückholen');
    zurueck.addEventListener('click', () => aendereEinkauf(liste.id, { art: 'abhaken', ids: geordnet.erledigt.flatMap(({ ids }) => ids), wert: false }));
    teile.push(element('section', { className: 'abteilung erledigt-bereich' },
      element('div', { className: 'abschnitt-kopf' }, element('h2', { className: 'label' }, `Erledigt · ${geordnet.erledigt.length}`), zurueck),
      element('ul', { className: 'einkauf-liste' }, ...geordnet.erledigt.map((eintrag) => zeile(eintrag, liste.id)))));
  }
  return element('div', {}, ...teile);
}

// Die offene Seite zeichnet sich bei Änderungen selbst neu, das Eingabefeld bleibt dabei stehen.
let zeichneNeu = () => {};

export async function einkaufAnsicht() {
  const [zutaten, umrechnung, rezepte, personen] = await Promise.all([
    ladeZutaten(), ladeUmrechnung(), ladeRezepte().catch(() => []), ladePersonen().catch(() => [])]);
  const titel = new Map(rezepte.map(({ id, titel: name }) => [id, name]));
  let gewaehlt = null;

  const mehr = element('button', { type: 'button', className: 'rund', ariaLabel: 'Mehr zur Liste' }, symbol('mehr'));
  const kopf = element('div', { className: 'seiten-kopf' }, element('h1', {}, 'Einkauf'), mehr);
  const oben = element('div');
  const unten = element('div', { className: 'einkauf' });

  const feld = element('input', { id: 'einkauf-eintrag', type: 'text', placeholder: 'Eintrag, z. B. Küchenrolle', autocomplete: 'off', enterKeyHint: 'done' });
  const plus = element('button', { type: 'submit', className: 'rund voll', ariaLabel: 'Hinzufügen' }, symbol('plus'));
  const form = element('form', { className: 'eintrag-zeile' }, feld, plus);
  form.addEventListener('submit', async (ereignis) => {
    ereignis.preventDefault();
    const eintrag = eigenerEintrag(feld.value, zutaten);
    if (!eintrag) return;
    feld.value = '';
    const id = await listeFuerEintrag(gewaehlt);
    await aendereEinkauf(id, { art: 'hinzufuegen', eintraege: [eintrag] });
    feld.focus();
  });

  const ansicht = element('div', {}, kopf, oben, form, unten);

  let zeichnung = 0;
  zeichneNeu = async () => {
    // Laufen zwei Neuzeichnungen gleichzeitig, gilt nur die jüngste
    const diese = ++zeichnung;
    const [listen, stand] = await Promise.all([ladeEinkaufslisten(), ladeEinkaufStand()]);
    if (diese !== zeichnung) return;
    form.hidden = !gibtEinkaufslisten();
    if (form.hidden) {
      mehr.hidden = true;
      oben.replaceChildren(ohnePersonHinweis());
      unten.replaceChildren();
      return;
    }
    gewaehlt = gewaehlteAus(listen);
    const geteilt = gewaehlt ? andereNamen(gewaehlt, personen) : [];
    const offen = new Map(listen.map((liste) => [liste.id, ordneListe(liste, { zutaten, einheiten: umrechnung.einheiten, titel }).anzahlOffen]));
    mehr.hidden = gewaehlt === null;
    oben.replaceChildren(listenPillen(listen, gewaehlt, offen),
      geteilt.length > 0 ? element('p', { className: 'notiz geteilt' }, `Geteilt mit ${aufzaehlung(geteilt)}`) : '',
      standZeile(stand) ?? '');
    unten.replaceChildren(listenBereich(gewaehlt, gewaehlt && ordneListe(gewaehlt, { zutaten, einheiten: umrechnung.einheiten, titel })));
  };
  mehr.addEventListener('click', () => gewaehlt && mehrBlatt(gewaehlt, ansicht, personen));

  // Solange die Seite offen ist: bei Änderungen neu zeichnen und regelmäßig abgleichen
  const melde = () => {
    if (!ansicht.isConnected) return false;
    zeichneNeu();
    return true;
  };
  const abmelden = beobachteEinkauf(() => {
    if (!melde()) abmelden();
  });
  const uhr = setInterval(() => {
    if (!ansicht.isConnected) clearInterval(uhr);
    else if (document.visibilityState === 'visible') gleicheEinkaufAb().catch(() => {});
  }, ABGLEICH_ALLE);
  gleicheEinkaufAb().catch(() => {});

  await zeichneNeu();
  return { titel: 'Einkauf', inhalt: [ansicht] };
}

// ---------- Blatt „Auf die Einkaufsliste“ auf der Rezeptseite ----------

/** faktor und anzahl: die gerade gewählten Portionen (anzahl ist null, wenn das Rezept keine nennt). */
export async function aufDieListe(rezept, { faktor, anzahl }) {
  if (!gibtEinkaufslisten()) {
    zeigeKurzHinweis('Wer bist du? Erst in den Einstellungen auswählen.', {
      knopf: 'Einstellungen',
      aktion: () => { window.location.hash = '#/einstellungen'; },
    });
    return;
  }
  const [zutaten, umrechnung, listen] = await Promise.all([ladeZutaten(), ladeUmrechnung(), ladeEinkaufslisten()]);
  let liste = gewaehlteAus(listen);
  const abgewaehlt = new Set(vorabAbgewaehlt(rezept, zutaten));

  const knopf = element('button', { type: 'button', className: 'knopf breit' });
  const zaehle = () => {
    const anzahlGewaehlt = rezept.zutaten.length - abgewaehlt.size;
    knopf.textContent = anzahlGewaehlt === 1 ? '1 Zutat hinzufügen' : `${anzahlGewaehlt} Zutaten hinzufügen`;
    knopf.disabled = anzahlGewaehlt === 0;
  };
  const { inhalt, schliesse } = oeffneBlatt({ titel: 'Auf die Einkaufsliste', fuss: knopf });

  const unterzeile = anzahl === null ? kurzTitel(rezept.titel) : `${kurzTitel(rezept.titel)} · ${anzahl.toLocaleString('de-DE')} ${rezept.portionen.einheit}`;
  const listenWahl = listen.length === 0
    ? element('p', { className: 'notiz' }, `Kommt auf die neue Liste „${ERSTE_LISTE}“.`)
    : element('div', { className: 'pillen-umbruch' }, ...listen.map((kandidat) => {
      const pille = element('button', { type: 'button', className: 'pille klein', ariaPressed: String(kandidat.id === liste.id) }, kandidat.name);
      pille.addEventListener('click', () => {
        liste = kandidat;
        for (const andere of pille.parentElement.children) andere.ariaPressed = String(andere === pille);
      });
      return pille;
    }));

  const zeilen = rezept.zutaten.map((zutat, nummer) => {
    const menge = mengeText(rechneZutat(zutat, faktor, umrechnung), umrechnung.einheiten);
    const kasten = element('input', { type: 'checkbox', checked: !abgewaehlt.has(nummer), id: `zutat-${nummer}` });
    kasten.addEventListener('change', () => {
      if (kasten.checked) abgewaehlt.delete(nummer);
      else abgewaehlt.add(nummer);
      zaehle();
    });
    return element('li', {}, element('label', { className: 'auswahl-zeile', htmlFor: `zutat-${nummer}` },
      kasten,
      zutatSymbol(symbolVon(zutat.zutat, zutaten), zutaten[zutat.zutat]?.name ?? zutat.name),
      element('strong', { className: 'menge' }, menge),
      element('span', {}, zutat.name)));
  });
  inhalt.append(
    element('p', { className: 'notiz' }, unterzeile),
    element('h3', {}, 'Liste'), listenWahl,
    element('h3', {}, 'Zutaten'),
    element('p', { className: 'notiz' }, 'Abwählen, was schon da ist.'),
    element('ul', { className: 'auswahl-liste' }, ...zeilen));
  zaehle();

  knopf.addEventListener('click', async () => {
    knopf.disabled = true;
    const nummern = rezept.zutaten.map((_, nummer) => nummer).filter((nummer) => !abgewaehlt.has(nummer));
    const eintraege = eintraegeAusRezept(rezept, faktor, nummern, { umrechnung, zutaten });
    const id = await listeFuerEintrag(liste);
    await aendereEinkauf(id, { art: 'hinzufuegen', eintraege });
    merkeGewaehlteListe(id);
    schliesse();
    const name = liste?.name ?? ERSTE_LISTE;
    zeigeKurzHinweis(`${eintraege.length === 1 ? '1 Zutat' : `${eintraege.length} Zutaten`} auf ${name}`, {
      knopf: 'Rückgängig',
      aktion: () => aendereEinkauf(id, { art: 'entfernen', ids: eintraege.map(({ id: eintrag }) => eintrag) }),
    });
  });
}

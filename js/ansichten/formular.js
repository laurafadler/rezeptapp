// Seiten „Neues Rezept“ und „Rezept bearbeiten“: Formular mit Foto, Zutaten als Zeilen, Schritten,
// Merkmalen und Quelle. „Rezept einfügen“ füllt es aus dem Text, den der Claude-Chat liefert.
// Jede Eingabe landet sofort als Entwurf auf dem Gerät, damit ohne Internet nichts verloren geht.

import { alsText, ausText, verkleinereFoto } from '../bild.js';
import {
  gleicheAb, istEingerichtet, ladeBildAdresse, ladeEinheiten, ladeFormularEntwurf, ladeRezept, ladeRezepte,
  ladeRezeptVersion, ladeZutaten, loescheRezept, speichereFormularEntwurf, speichereRezept,
} from '../daten.js';
import { mengeText, zeitText } from '../logik/anzeige.js';
import {
  erkenneSchritt, erkenneZutat, formularAusRezept, formularAusText, leeresFormular, rezeptAusFormular, TAG_ARTEN, tagAuswahl,
} from '../logik/formular.js';
import { ANWEISUNG } from '../logik/rezepttext.js';
import { symbolVon } from '../logik/zutaten.js';
import { element, zutatSymbol } from './element.js';
import { symbol } from './symbole.js';

const heute = () => {
  const jetzt = new Date();
  const zwei = (zahl) => String(zahl).padStart(2, '0');
  return `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}`;
};

/** Fehlermeldungen werden vorgelesen, sobald sie erscheinen. */
function alarm(knoten) {
  knoten.setAttribute('role', 'alert');
  return knoten;
}

const hatInhalt = (stand) => stand.titel.trim() !== ''
  || stand.zutaten.some(({ text }) => text.trim() !== '') || stand.schritte.some(({ text }) => text.trim() !== '');

/** Textfeld mit Beschriftung. */
function feld(name, beschriftung, wert, beiEingabe, { mehrzeilig = false, ...eigenschaften } = {}) {
  const eingabe = element(mehrzeilig ? 'textarea' : 'input', { id: `feld-${name}`, name, value: wert, ...eigenschaften });
  if (mehrzeilig) eingabe.rows = 2;
  eingabe.addEventListener('input', () => beiEingabe(eingabe.value));
  return { eingabe, beschriftung: element('label', { htmlFor: eingabe.id }, beschriftung) };
}

/** Textfeld, das mit seinem Inhalt wächst. */
function waechst(feldElement) {
  const passe = () => {
    feldElement.style.height = 'auto';
    feldElement.style.height = `${feldElement.scrollHeight + 2}px`;
  };
  feldElement.addEventListener('input', passe);
  requestAnimationFrame(passe);
  return feldElement;
}

function entfernenKnopf(beschriftung, beiKlick) {
  const knopf = element('button', { type: 'button', className: 'rund klein', ariaLabel: beschriftung }, symbol('schliessen'));
  knopf.addEventListener('click', beiKlick);
  return knopf;
}

/**
 * Bearbeitbare Liste von Zeilen (Zutaten oder Schritte).
 * zeilen: Array aus { text, vorlage }, wird direkt verändert. hinweis(zeile) → Element oder null.
 */
function zeilenListe({ zeilen, art, mehrzeilig, platzhalter, hinweis, beiAenderung }) {
  const liste = element(mehrzeilig ? 'ol' : 'ul', { className: `zeilen ${art}` });
  const nachName = art === 'zutaten' ? 'Zutat' : 'Schritt';

  const zeichne = (fokus = null) => {
    liste.replaceChildren(...zeilen.map((zeile, nummer) => {
      const eingabe = element(mehrzeilig ? 'textarea' : 'input', {
        value: zeile.text,
        placeholder: nummer === 0 ? platzhalter : '',
        ariaLabel: `${nachName} ${nummer + 1}`,
        enterKeyHint: mehrzeilig ? 'enter' : 'next',
      });
      if (mehrzeilig) {
        eingabe.rows = 2;
        waechst(eingabe);
      }
      const unten = element('small', { className: 'erkannt' });
      const zeigeHinweis = () => unten.replaceChildren(...[hinweis(zeile)].filter(Boolean));
      zeigeHinweis();

      eingabe.addEventListener('input', () => {
        zeile.text = eingabe.value;
        zeigeHinweis();
        beiAenderung();
      });
      eingabe.addEventListener('keydown', (ereignis) => {
        // Zutaten: Enter beginnt eine neue Zeile, Löschen in einer leeren Zeile entfernt sie
        if (mehrzeilig) return;
        if (ereignis.key === 'Enter') {
          ereignis.preventDefault();
          zeilen.splice(nummer + 1, 0, { text: '', vorlage: null });
          beiAenderung();
          zeichne(nummer + 1);
        } else if (ereignis.key === 'Backspace' && eingabe.value === '' && zeilen.length > 1) {
          ereignis.preventDefault();
          zeilen.splice(nummer, 1);
          beiAenderung();
          zeichne(Math.max(0, nummer - 1));
        }
      });
      // Mehrere Zeilen einfügen (z. B. eine ganze Zutatenliste): je Zeile ein Eintrag
      eingabe.addEventListener('paste', (ereignis) => {
        const text = ereignis.clipboardData?.getData('text') ?? '';
        const teile = text.split(/\r?\n/).map((teil) => teil.trim()).filter(Boolean);
        if (teile.length < 2) return;
        ereignis.preventDefault();
        const neu = teile.map((teil) => ({ text: teil.replace(/^(?:[-•*·]|\d+[.)])\s+/, ''), vorlage: null }));
        if (eingabe.value.trim() === '') zeilen.splice(nummer, 1, ...neu);
        else zeilen.splice(nummer + 1, 0, ...neu);
        beiAenderung();
        zeichne(nummer + neu.length - (eingabe.value.trim() === '' ? 1 : 0));
      });

      const entfernen = entfernenKnopf(`${nachName} ${nummer + 1} entfernen`, () => {
        zeilen.splice(nummer, 1);
        if (zeilen.length === 0) zeilen.push({ text: '', vorlage: null });
        beiAenderung();
        zeichne(Math.min(nummer, zeilen.length - 1));
      });
      return element('li', {},
        mehrzeilig ? element('span', { className: 'schritt-nummer', ariaHidden: 'true' }, String(nummer + 1)) : null,
        element('div', { className: 'zeile-feld' }, eingabe, unten),
        entfernen);
    }));
    if (fokus !== null) liste.children[fokus]?.querySelector('input, textarea')?.focus();
  };
  zeichne();

  const dazu = element('button', { type: 'button', className: 'pille klein dazu' }, symbol('plus'), nachName);
  dazu.addEventListener('click', () => {
    zeilen.push({ text: '', vorlage: null });
    beiAenderung();
    zeichne(zeilen.length - 1);
  });
  return { knoten: element('div', {}, liste, dazu), zeichne };
}

/** Pillen zum An- und Abwählen, dazu ein Feld für eigene Werte. */
function tagAuswahlBereich(art, name, auswahl, gewaehlt, beiAenderung) {
  const werte = [...new Set([...auswahl, ...gewaehlt])];
  const pillen = element('div', { className: 'pillen-umbruch' });
  const pille = (wert) => {
    const knopf = element('button', { type: 'button', className: 'pille klein' }, wert);
    const zeige = () => { knopf.ariaPressed = String(gewaehlt.includes(wert)); };
    knopf.addEventListener('click', () => {
      const stelle = gewaehlt.indexOf(wert);
      if (stelle >= 0) gewaehlt.splice(stelle, 1);
      else gewaehlt.push(wert);
      zeige();
      beiAenderung();
    });
    zeige();
    return knopf;
  };
  const eigenes = element('input', { className: 'tag-neu', placeholder: '+ eigener', ariaLabel: `${name}: eigener Wert`, enterKeyHint: 'done' });
  const uebernimm = () => {
    const wert = eigenes.value.trim();
    eigenes.value = '';
    if (wert === '') return;
    if (!gewaehlt.includes(wert)) gewaehlt.push(wert);
    if (!werte.includes(wert)) {
      werte.push(wert);
      pillen.insertBefore(pille(wert), eigenes);
    }
    [...pillen.querySelectorAll('button')].forEach((knopf) => {
      knopf.ariaPressed = String(gewaehlt.includes(knopf.textContent));
    });
    beiAenderung();
  };
  eigenes.addEventListener('keydown', (ereignis) => {
    if (ereignis.key !== 'Enter') return;
    ereignis.preventDefault();
    uebernimm();
  });
  eigenes.addEventListener('change', uebernimm);
  pillen.append(...werte.map(pille), eigenes);
  return element('fieldset', { className: 'tags' }, element('legend', {}, name), pillen);
}

async function formular({ alt, version: bekannteVersion }) {
  const [rezepte, einheiten, zutaten] = await Promise.all([ladeRezepte(), ladeEinheiten(), ladeZutaten()]);
  let schluessel = alt ? alt.id : 'neu';
  const entwurf = ladeFormularEntwurf(schluessel);
  let stand = entwurf?.stand ?? (alt ? formularAusRezept(alt, einheiten) : leeresFormular());
  // Ein Entwurf beruht auf der Fassung, die beim Bearbeiten galt. So fällt auf, wenn jemand anderes inzwischen geändert hat.
  let version = entwurf ? entwurf.version ?? null : bekannteVersion;
  // Foto: behalten, entfernen oder neu (dann als JPEG-Blob und als Text für den Entwurf)
  let foto = { art: 'behalten', blob: null, text: null };
  if (entwurf?.foto === 'entfernen') foto = { art: 'entfernen', blob: null, text: null };
  else if (typeof entwurf?.foto === 'string' && entwurf.foto !== 'behalten') {
    foto = { art: 'neu', blob: ausText(entwurf.foto), text: entwurf.foto };
  }

  const merke = () => {
    const daten = { stand, version, foto: foto.art === 'neu' ? foto.text : foto.art };
    // Zu groß für den Speicher: dann wenigstens die Texte
    if (!speichereFormularEntwurf(schluessel, daten)) speichereFormularEntwurf(schluessel, { ...daten, foto: 'behalten' });
  };

  const bereich = element('div', { className: 'formular rezept-formular' });

  // ---------- Foto ----------
  const vorschau = element('div', { className: 'bildflaeche foto-vorschau' },
    element('span', { className: 'bild-symbol', ariaHidden: 'true' }, '📷'));
  let vorschauAdresse = null;
  const fotoEingabe = element('input', { id: 'foto', type: 'file', accept: 'image/*', className: 'unsichtbar' });
  const fotoWaehlen = element('label', { htmlFor: 'foto', className: 'pille klein' });
  const fotoEntfernen = element('button', { type: 'button', className: 'pille klein' }, 'Foto entfernen');
  const fotoFehler = alarm(element('p', { className: 'fehler' }));
  const zeigeFoto = async () => {
    vorschau.querySelector('img')?.remove();
    if (vorschauAdresse) URL.revokeObjectURL(vorschauAdresse);
    vorschauAdresse = null;
    let adresse = null;
    if (foto.art === 'neu') {
      vorschauAdresse = URL.createObjectURL(foto.blob);
      adresse = vorschauAdresse;
    } else if (foto.art === 'behalten' && alt?.bild) {
      adresse = await ladeBildAdresse(alt);
    }
    if (adresse) vorschau.append(element('img', { className: 'bild', alt: '', src: adresse }));
    const hatFoto = adresse !== null;
    fotoWaehlen.replaceChildren(symbol('plus'), hatFoto ? 'Anderes Foto' : 'Foto wählen');
    fotoEntfernen.hidden = !hatFoto;
  };
  fotoEingabe.addEventListener('change', async () => {
    const [datei] = fotoEingabe.files;
    fotoEingabe.value = '';
    if (!datei) return;
    fotoFehler.textContent = '';
    try {
      const blob = await verkleinereFoto(datei);
      foto = { art: 'neu', blob, text: await alsText(blob) };
      merke();
      await zeigeFoto();
    } catch (fehler) {
      console.error(fehler);
      fotoFehler.textContent = 'Dieses Foto lässt sich nicht lesen. Versuch es mit einem anderen.';
    }
  });
  fotoEntfernen.addEventListener('click', async () => {
    foto = { art: alt?.bild ? 'entfernen' : 'behalten', blob: null, text: null };
    merke();
    await zeigeFoto();
  });
  await zeigeFoto();

  // ---------- Felder ----------
  const zeichneFelder = () => {
    const titel = feld('titel', 'Titel', stand.titel, (wert) => { stand.titel = wert; merke(); }, { autocomplete: 'off' });
    const beschreibung = feld('beschreibung', 'Beschreibung', stand.beschreibung, (wert) => { stand.beschreibung = wert; merke(); },
      { mehrzeilig: true, placeholder: 'Ein Satz, worum es geht' });
    waechst(beschreibung.eingabe);
    const menge = feld('portionen', 'Portionen', stand.portionenMenge, (wert) => { stand.portionenMenge = wert; merke(); },
      { inputMode: 'decimal', placeholder: '4' });
    const einheit = feld('portionen-einheit', 'Einheit', stand.portionenEinheit, (wert) => { stand.portionenEinheit = wert; merke(); },
      { placeholder: 'Portionen' });
    const aktiv = feld('zeit-aktiv', 'Arbeitszeit (Min.)', stand.zeitAktiv, (wert) => { stand.zeitAktiv = wert; merke(); },
      { inputMode: 'numeric', placeholder: '20' });
    const gesamt = feld('zeit-gesamt', 'Gesamtzeit (Min.)', stand.zeitGesamt, (wert) => { stand.zeitGesamt = wert; merke(); },
      { inputMode: 'numeric', placeholder: '45' });

    const zutatenListe = zeilenListe({
      zeilen: stand.zutaten,
      art: 'zutaten',
      mehrzeilig: false,
      platzhalter: 'z. B. 200 g Butter',
      beiAenderung: merke,
      hinweis: (zeile) => {
        const erkannt = erkenneZutat(zeile, { einheiten, zutaten });
        if (!erkannt) return null;
        if (erkannt.istGruppe) return element('span', {}, `Gruppe „${erkannt.gruppe}“`);
        const eintrag = zutaten[erkannt.zutat];
        const name = eintrag?.name ?? erkannt.name;
        const teile = [eintrag ? name : `${name} · neue Zutat`, mengeText(erkannt, einheiten)].filter(Boolean);
        const original = erkannt.original && erkannt.original !== zeile.text.trim() ? `Quelle: ${erkannt.original}` : '';
        return element('span', { className: eintrag ? '' : 'unbekannt' },
          zutatSymbol(symbolVon(erkannt.zutat, zutaten), name), teile.join(' · '),
          original ? element('span', { className: 'original' }, original) : null);
      },
    });
    const schritteListe = zeilenListe({
      zeilen: stand.schritte,
      art: 'schritte',
      mehrzeilig: true,
      platzhalter: 'z. B. Im Ofen bei 180 °C 20 Minuten backen.',
      beiAenderung: merke,
      hinweis: (zeile) => {
        const erkannt = erkenneSchritt(zeile, einheiten);
        if (!erkannt) return null;
        const teile = [
          ...erkannt.temperaturen.map((temperatur) => `🌡 ${temperatur}`),
          erkannt.mengen.length === 0 ? null : `⚖ rechnet mit: ${erkannt.mengen.join(', ')}`,
          erkannt.minuten === null ? null : `⏱ Timer ${zeitText(erkannt.minuten)}`,
        ].filter(Boolean);
        return teile.length === 0 ? null : element('span', {}, teile.join(' · '));
      },
    });

    const auswahl = tagAuswahl(rezepte);
    const quelleName = feld('quelle-name', 'Quelle', stand.quelleName, (wert) => { stand.quelleName = wert; merke(); },
      { placeholder: 'z. B. Name des Accounts' });
    const quelleUrl = feld('quelle-url', 'Link', stand.quelleUrl, (wert) => { stand.quelleUrl = wert; merke(); },
      { type: 'url', inputMode: 'url', placeholder: 'https://…', autocomplete: 'off' });
    const notizen = feld('notizen', 'Notizen', stand.notizen, (wert) => { stand.notizen = wert; merke(); }, { mehrzeilig: true });
    waechst(notizen.eingabe);

    const pruefenListe = element('ul', {});
    const zeichnePruefen = () => {
      pruefenListe.replaceChildren(...stand.pruefen.map((punkt, nummer) => {
        const erledigt = element('button', { type: 'button', className: 'pille klein' }, symbol('haken'), 'Erledigt');
        erledigt.addEventListener('click', () => {
          stand.pruefen.splice(nummer, 1);
          merke();
          zeichnePruefen();
        });
        return element('li', {}, element('span', {}, punkt), erledigt);
      }));
      pruefenBereich.hidden = stand.pruefen.length === 0;
    };
    const pruefenBereich = element('section', { className: 'pruefen formular-pruefen' },
      symbol('hinweis'), element('div', {}, element('h2', {}, 'Bitte prüfen'), pruefenListe));
    zeichnePruefen();

    bereich.replaceChildren(
      element('section', { className: 'foto-bereich' }, vorschau,
        element('div', { className: 'foto-knoepfe' }, fotoWaehlen, fotoEntfernen, fotoEingabe), fotoFehler),
      titel.beschriftung, titel.eingabe,
      beschreibung.beschriftung, beschreibung.eingabe,
      element('div', { className: 'feld-paar' },
        element('div', {}, menge.beschriftung, menge.eingabe), element('div', {}, einheit.beschriftung, einheit.eingabe)),
      element('div', { className: 'feld-paar' },
        element('div', {}, aktiv.beschriftung, aktiv.eingabe), element('div', {}, gesamt.beschriftung, gesamt.eingabe)),
      element('h2', { className: 'formular-titel' }, 'Zutaten'),
      element('p', { className: 'notiz' }, 'Eine Zutat pro Zeile, die Menge zuerst. Eine Zeile mit Doppelpunkt am Ende beginnt eine Gruppe, z. B. „Teig:“.'),
      zutatenListe.knoten,
      element('h2', { className: 'formular-titel' }, 'Zubereitung'),
      element('p', { className: 'notiz' }, 'Temperaturen wie „180 °C“ und Zeiten wie „20 Minuten“ erkennt die App, daraus wird ein Timer.'),
      schritteListe.knoten,
      element('h2', { className: 'formular-titel' }, 'Merkmale'),
      ...TAG_ARTEN.map(({ art, name }) => tagAuswahlBereich(art, name, auswahl[art], stand.tags[art], merke)),
      element('h2', { className: 'formular-titel' }, 'Quelle und Notizen'),
      quelleName.beschriftung, quelleName.eingabe,
      quelleUrl.beschriftung, quelleUrl.eingabe,
      notizen.beschriftung, notizen.eingabe,
      pruefenBereich);
  };
  zeichneFelder();

  // ---------- Rezept einfügen (nur bei neuen Rezepten) ----------
  let einfuegen = null;
  if (!alt) {
    const kopieren = element('button', { type: 'button', className: 'pille klein' }, 'Anweisung kopieren');
    const anweisung = element('textarea', { className: 'anweisung', value: ANWEISUNG, readOnly: true, hidden: true, ariaLabel: 'Anweisung für Claude' });
    kopieren.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(ANWEISUNG);
        kopieren.replaceChildren(symbol('haken'), 'Kopiert');
      } catch {
        // Ohne Zugriff auf die Zwischenablage: Text zeigen und markieren, dann „Kopieren“ aus dem Menü
        anweisung.hidden = false;
        anweisung.select();
      }
    });
    const text = element('textarea', { id: 'einfuegen-text', placeholder: 'Antwort von Claude hier einfügen' });
    const uebernehmen = element('button', { type: 'button', className: 'knopf' }, 'Ins Formular übernehmen');
    const meldung = alarm(element('p', { className: 'fehler' }));
    uebernehmen.addEventListener('click', () => {
      const neu = formularAusText(text.value);
      if (neu.titel === '' && neu.zutaten.every(({ text: zeile }) => zeile === '')) {
        meldung.textContent = 'Darin steht kein Rezept. Hast du die ganze Antwort von Claude eingefügt?';
        return;
      }
      if (hatInhalt(stand) && !window.confirm('Das Formular ist schon ausgefüllt. Mit dem eingefügten Rezept ersetzen?')) return;
      meldung.textContent = '';
      stand = neu;
      text.value = '';
      merke();
      zeichneFelder();
      einfuegen.open = false;
      bereich.scrollIntoView({ block: 'start' });
    });
    einfuegen = element('details', { className: 'aufklappen einfuegen' },
      element('summary', { className: 'pille' }, 'Rezept einfügen', symbol('runter')),
      element('div', { className: 'formular' },
        element('ol', { className: 'anleitung' },
          element('li', {}, 'Anweisung kopieren.'),
          element('li', {}, 'Im Claude-Chat einfügen, dazu den Screenshot oder Text des Rezepts schicken.'),
          element('li', {}, 'Die Antwort kopieren und hier einfügen.')),
        element('div', {}, kopieren), anweisung,
        element('label', { htmlFor: 'einfuegen-text' }, 'Antwort von Claude'),
        text, uebernehmen, meldung,
        element('p', { className: 'notiz' }, 'Lieber später am Laptop importieren? ',
          element('a', { href: '#/ablegen' }, 'Für später ablegen'))));
  }

  // ---------- Speichern und Löschen ----------
  const fehler = alarm(element('div', { className: 'fehler' }));
  const konflikt = element('div', { className: 'hinweis-zeile konflikt', hidden: true });
  const speichern = element('button', { type: 'submit', className: 'knopf breit' }, 'Speichern');

  const speichere = async ({ ueberschreiben = false } = {}) => {
    fehler.replaceChildren();
    konflikt.hidden = true;
    const bild = foto.art === 'neu' ? 'neu' : foto.art === 'entfernen' ? null : alt?.bild ?? null;
    const ergebnis = rezeptAusFormular(stand, { alt, einheiten, zutaten, heute: heute(), ids: rezepte.map(({ id }) => id), bild });
    if (ergebnis.fehler.length > 0) {
      fehler.replaceChildren(element('ul', {}, ...ergebnis.fehler.map((meldung) => element('li', {}, meldung))));
      fehler.scrollIntoView({ block: 'center' });
      return;
    }
    speichern.disabled = true;
    speichern.textContent = 'Wird gespeichert …';
    try {
      const gespeichert = await speichereRezept(ergebnis.rezept, {
        neu: !alt,
        version,
        foto: foto.art === 'neu' ? foto.blob : foto.art === 'entfernen' ? null : undefined,
        altesBild: alt?.bild ?? null,
        ueberschreiben,
      });
      speichereFormularEntwurf(schluessel, null);
      location.hash = `#/rezept/${gespeichert.id}`;
    } catch (ursache) {
      if (ursache.gespeichert) {
        // Das Rezept ist schon da, nur das Foto fehlt: ab jetzt ist es ein Ändern
        speichereFormularEntwurf(schluessel, null);
        alt = ursache.gespeichert;
        schluessel = alt.id;
        version = await ladeRezeptVersion(alt.id);
        merke();
        history.replaceState(null, '', `#/bearbeiten/${alt.id}`);
      }
      if (ursache.art === 'konflikt') {
        konflikt.hidden = false;
        konflikt.scrollIntoView({ block: 'center' });
      } else {
        if (!ursache.art) console.error(ursache);
        fehler.textContent = ursache.art === 'offline'
          ? 'Ohne Internet lässt sich nichts speichern. Deine Eingaben bleiben hier, auch wenn du die App schließt. Versuch es später noch einmal.'
          : ursache.message ?? 'Das Speichern hat nicht geklappt.';
        fehler.scrollIntoView({ block: 'center' });
      }
    } finally {
      speichern.disabled = false;
      speichern.textContent = 'Speichern';
    }
  };

  // Konflikt: Wer bearbeitet, entscheidet, welche Fassung bleibt
  const meineFassung = element('button', { type: 'button', className: 'knopf' }, 'Meine Fassung speichern');
  const andereFassung = element('button', { type: 'button', className: 'pille' }, 'Andere Fassung ansehen');
  meineFassung.addEventListener('click', () => speichere({ ueberschreiben: true }));
  andereFassung.addEventListener('click', async () => {
    if (!window.confirm('Deine Änderungen an diesem Rezept verwerfen und die andere Fassung zeigen?')) return;
    speichereFormularEntwurf(schluessel, null);
    andereFassung.disabled = true;
    await gleicheAb(() => {}).catch(() => {});
    location.hash = `#/rezept/${alt.id}`;
  });
  konflikt.append(
    element('p', {}, element('strong', {}, 'Dieses Rezept wurde inzwischen auf einem anderen Gerät geändert. '),
      'Speicherst du deine Fassung, ersetzt sie die andere. Die andere bleibt in der Versionsgeschichte bei GitHub erhalten.'),
    element('div', { className: 'konflikt-knoepfe' }, meineFassung, andereFassung));

  const form = element('form', { className: 'rezept-formular-rahmen', noValidate: true },
    bereich, fehler, konflikt, speichern);
  form.addEventListener('submit', (ereignis) => {
    ereignis.preventDefault();
    speichere();
  });
  // Enter in einem einzeiligen Feld soll nicht gleich speichern
  form.addEventListener('keydown', (ereignis) => {
    if (ereignis.key === 'Enter' && ereignis.target.matches('input')) ereignis.preventDefault();
  });

  let loeschen = null;
  if (alt) {
    loeschen = element('button', { type: 'button', className: 'text-knopf gefahr' }, 'Rezept löschen');
    loeschen.addEventListener('click', async () => {
      if (!window.confirm(`„${alt.titel}“ wirklich löschen? Es verschwindet auf allen Geräten.`)) return;
      loeschen.disabled = true;
      fehler.replaceChildren();
      try {
        try {
          await loescheRezept(alt, { version });
        } catch (ursache) {
          if (ursache.art !== 'konflikt') throw ursache;
          if (!window.confirm('Das Rezept wurde inzwischen auf einem anderen Gerät geändert. Trotzdem löschen?')) return;
          await loescheRezept(alt, { version, trotzdem: true });
        }
        speichereFormularEntwurf(schluessel, null);
        location.hash = '#/rezepte';
      } catch (ursache) {
        fehler.textContent = ursache.art === 'offline'
          ? 'Ohne Internet lässt sich nichts löschen.'
          : ursache.message ?? 'Das Löschen hat nicht geklappt.';
      } finally {
        loeschen.disabled = false;
      }
    });
  }

  // Hinweis auf einen Entwurf von vorhin
  let entwurfHinweis = null;
  if (entwurf) {
    const verwerfen = element('button', { type: 'button', className: 'text-knopf' }, 'Verwerfen');
    entwurfHinweis = element('p', { className: 'hinweis-zeile entwurf' }, 'Noch nicht gespeicherte Eingaben von vorhin. ', verwerfen);
    verwerfen.addEventListener('click', async () => {
      if (!window.confirm('Die Eingaben von vorhin verwerfen?')) return;
      speichereFormularEntwurf(schluessel, null);
      stand = alt ? formularAusRezept(alt, einheiten) : leeresFormular();
      version = bekannteVersion;
      foto = { art: 'behalten', blob: null, text: null };
      entwurfHinweis.remove();
      zeichneFelder();
      await zeigeFoto();
    });
  }

  return [entwurfHinweis, einfuegen, form, loeschen].filter(Boolean);
}

function ohneSchluessel(zurueck) {
  return [
    zurueck,
    element('h1', {}, 'Rezept anlegen'),
    element('p', { className: 'einstellungen-text' }, 'Zum Anlegen und Ändern muss dieses Gerät erst einen Zugangsschlüssel haben.'),
    element('a', { className: 'knopf', href: '#/einstellungen' }, 'Zu den Einstellungen'),
  ];
}

export async function neuAnsicht() {
  const zurueck = element('a', { className: 'zurueck', href: '#/rezepte' }, symbol('zurueck'), 'Rezepte');
  if (!istEingerichtet()) return { titel: 'Neues Rezept', inhalt: ohneSchluessel(zurueck) };
  return {
    titel: 'Neues Rezept',
    inhalt: [zurueck, element('h1', {}, 'Neues Rezept'), ...await formular({ alt: null, version: null })],
  };
}

export async function bearbeitenAnsicht(id) {
  const zurueck = element('a', { className: 'zurueck', href: `#/rezept/${id}` }, symbol('zurueck'), 'Rezept');
  if (!istEingerichtet()) return { titel: 'Rezept bearbeiten', inhalt: ohneSchluessel(zurueck) };
  const [rezept, version] = await Promise.all([ladeRezept(id), ladeRezeptVersion(id)]);
  if (!rezept) return { titel: 'Nicht gefunden', inhalt: [zurueck, element('h1', {}, 'Dieses Rezept gibt es nicht.')] };
  // „favorit“ gehört nicht ins Rezeptformat, es kommt aus den Favoriten
  const { favorit, ...alt } = rezept;
  return {
    titel: `${rezept.titel} bearbeiten`,
    inhalt: [zurueck, element('h1', {}, 'Rezept bearbeiten'), ...await formular({ alt, version })],
  };
}

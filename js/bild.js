// Verkleinert ein Foto im Browser auf höchstens 1200 px Breite und speichert es als JPEG.
// Weil das Bild neu gezeichnet wird, fallen dabei alle Metadaten weg, auch der GPS-Ort.

const BREITE = 1200;
const QUALITAET = 0.85;

/** Datei aus Kamera oder Mediathek → JPEG-Blob. Fehler, wenn der Browser das Bild nicht lesen kann. */
export async function verkleinereFoto(datei) {
  const adresse = URL.createObjectURL(datei);
  try {
    const bild = new Image();
    bild.src = adresse;
    await bild.decode();
    // Der Browser dreht das Bild beim Zeichnen schon richtig herum (Ausrichtung aus den Metadaten)
    const faktor = Math.min(1, BREITE / bild.naturalWidth);
    const leinwand = document.createElement('canvas');
    leinwand.width = Math.round(bild.naturalWidth * faktor);
    leinwand.height = Math.round(bild.naturalHeight * faktor);
    leinwand.getContext('2d').drawImage(bild, 0, 0, leinwand.width, leinwand.height);
    const blob = await new Promise((fertig) => leinwand.toBlob(fertig, 'image/jpeg', QUALITAET));
    if (!blob) throw new Error('Das Foto ließ sich nicht umwandeln.');
    return blob;
  } finally {
    URL.revokeObjectURL(adresse);
  }
}

/** Blob → Text, damit ein Foto im Entwurf (localStorage) die App überlebt. */
export async function alsText(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let zeichen = '';
  for (let i = 0; i < bytes.length; i += 0x8000) zeichen += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(zeichen);
}

export function ausText(text) {
  return new Blob([Uint8Array.from(atob(text), (zeichen) => zeichen.charCodeAt(0))], { type: 'image/jpeg' });
}

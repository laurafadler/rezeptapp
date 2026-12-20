/**
 * Vergleicht zwei Stände. Beide sind Maps: Dateiname → Prüfsumme (sha).
 * laden: neue und geänderte Dateien, loeschen: Dateien, die es in der Quelle nicht mehr gibt.
 */
export function vergleiche(quelle, lokal) {
  return {
    laden: [...quelle.keys()].filter((datei) => lokal.get(datei) !== quelle.get(datei)),
    loeschen: [...lokal.keys()].filter((datei) => !quelle.has(datei)),
  };
}

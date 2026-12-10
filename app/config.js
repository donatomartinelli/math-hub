// MATH-HUB // CONFIGURAZIONE DELLE SORGENTI
// I dati arrivano dalla CI di math-tex e stanno nella radice del sito, accanto ad app/:
//  - data/catalog.json                          -> scritto dal bot in questo repo
//  - library/manifest.json + library/pdf/*.pdf  -> PDF completi, copiati qui dalla CI (math-pdf e' privato)
export const CATALOG_URL = new URL('../data/catalog.json', import.meta.url).href;
// Per provare in locale con un'altra cartella di PDF: localStorage.setItem('mathHubPdfBase', 'http://localhost:8131/')
const override = (() => { try { return localStorage.getItem('mathHubPdfBase'); } catch { return null; } })();
export const PDF_BASE_URL = override || new URL('../library/', import.meta.url).href;

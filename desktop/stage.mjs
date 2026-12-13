// Prepara i file da mettere nel programma per Windows: l'app, i font, il catalogo e tutte le dispense.
// Sono gli stessi del sito, nella stessa disposizione, quindi i percorsi relativi (../library/, ../data/) restano validi.
import { cp, rm, mkdir, readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const dist = join(here, 'dist');

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
for (const dir of ['app', 'data', 'fonts', 'library']) await cp(join(root, dir), join(dist, dir), { recursive: true });
// nel programma i file sono gia' tutti sul disco: il service worker del sito non serve
for (const f of ['sw.js', 'manifest.webmanifest']) await rm(join(dist, 'app', f));

// un installer senza una dispensa sarebbe rotto in silenzio: meglio fermarsi qui
const manifest = JSON.parse(await readFile(join(dist, 'library', 'manifest.json'), 'utf8'));
for (const p of manifest.pdfs) {
    const { size } = await stat(join(dist, 'library', 'pdf', p.file));
    if (size !== p.bytes) throw new Error(`${p.file}: ${size} byte, il manifest ne dichiara ${p.bytes}`);
}
console.log(`pronte ${manifest.pdfs.length} dispense (${manifest.generatedAt})`);

/**
 * Produit une version AUTONOME de l'observatoire : un seul fichier HTML
 * (JavaScript, styles et contours géographiques intégrés) qui s'ouvre par
 * double-clic dans Edge, Chrome ou Firefox, sans Node.js, sans serveur et sans droits admin.
 *
 * Usage : npm run autonome   (enchaîne « vite build » puis ce script)
 * Sortie : autonome/Observatoire-IT-commande-publique.html
 */
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(racine, 'dist');
const sortieDir = join(racine, 'autonome');
const sortie = join(sortieDir, 'Observatoire-IT-commande-publique.html');

// Dans un <script> en ligne, « </script » fermerait la balise : on l'échappe en « <\/script »
// (équivalent dans une chaîne, un gabarit ou une expression régulière JS).
// « <!-- » peut aussi perturber l'analyseur HTML : on refuse plutôt que de deviner.
function sansFinDeScript(txt, nom) {
  if (txt.includes('<!--')) throw new Error(`« <!-- » présent dans ${nom} : intégration en ligne non sûre`);
  return txt.replace(/<\/(script)/gi, '<\\/$1');
}

let html = await readFile(join(dist, 'index.html'), 'utf8');
const assets = await readdir(join(dist, 'assets'));
const scripts = assets.filter((f) => f.endsWith('.js'));
const styles = assets.filter((f) => f.endsWith('.css'));
if (scripts.length !== 1) {
  throw new Error(`Un seul fichier JavaScript attendu dans dist/assets, trouvé : ${scripts.join(', ') || 'aucun'}`);
}

const js = await readFile(join(dist, 'assets', scripts[0]), 'utf8');
const css = (await Promise.all(styles.map((f) => readFile(join(dist, 'assets', f), 'utf8')))).join('\n');
const regions = JSON.parse(await readFile(join(dist, 'geo', 'regions.json'), 'utf8'));
const departements = JSON.parse(await readFile(join(dist, 'geo', 'departements.json'), 'utf8'));

// Retire les références externes (script module, feuilles de style, modulepreload)
html = html
  .replace(/<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>\s*/g, '')
  .replace(/<link\b[^>]*rel="(?:stylesheet|modulepreload)"[^>]*>\s*/g, '');

const geo = sansFinDeScript(JSON.stringify({ regions, departements }), 'les contours');
const blocTete = `<style>\n${css.replace(/<\/(style)/gi, '<\\/$1')}\n</style>\n<script>window.__OBS_GEO__=${geo};</script>\n`;
const blocCorps = `<script type="module">\n${sansFinDeScript(js, scripts[0])}\n</script>\n`;

// Fonctions de remplacement : aucun motif « $& » ou « $1 » du contenu n'est interprété
html = html.replace('</head>', () => `${blocTete}</head>`).replace('</body>', () => `${blocCorps}</body>`);

await mkdir(sortieDir, { recursive: true });
await writeFile(sortie, html, 'utf8');
const ko = (n) => `${Math.round(n / 1024)} Ko`;
console.log(`Version autonome écrite : ${sortie}`);
console.log(`  JS ${ko(js.length)} · CSS ${ko(css.length)} · contours ${ko(geo.length)} · total ${ko(Buffer.byteLength(html))}`);

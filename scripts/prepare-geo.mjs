/**
 * Prépare les contours administratifs utilisés par la carte.
 *
 * Source : Etalab — contours administratifs 2024, simplification 1000 m
 *   https://etalab-datasets.geo.data.gouv.fr/contours-administratifs/2024/geojson/regions-1000m.geojson
 *   https://etalab-datasets.geo.data.gouv.fr/contours-administratifs/2024/geojson/departements-1000m.geojson
 *
 * Usage : node scripts/prepare-geo.mjs <dossier contenant les deux .geojson bruts>
 *
 * - ne conserve que la France métropolitaine + les 5 DROM (exclut les COM : 975, 977, 978, 98x)
 * - arrondit les coordonnées à 3 décimales (~100 m) pour alléger les fichiers
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const srcDir = process.argv[2];
if (!srcDir) {
  console.error('Usage : node scripts/prepare-geo.mjs <dossier des geojson bruts>');
  process.exit(1);
}

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'geo');
mkdirSync(outDir, { recursive: true });

const DROM_REGIONS = new Set(['01', '02', '03', '04', '06']);
const DROM_DEPTS = new Set(['971', '972', '973', '974', '976']);

const round = (coords) =>
  typeof coords[0] === 'number'
    ? [Math.round(coords[0] * 1000) / 1000, Math.round(coords[1] * 1000) / 1000]
    : coords.map(round);

function prepare(file, keep, outName) {
  const geo = JSON.parse(readFileSync(join(srcDir, file), 'utf-8'));
  const features = geo.features
    .filter((f) => keep(f.properties.code))
    .map((f) => ({
      type: 'Feature',
      properties: f.properties,
      geometry: { type: f.geometry.type, coordinates: round(f.geometry.coordinates) },
    }));
  const out = JSON.stringify({ type: 'FeatureCollection', features });
  writeFileSync(join(outDir, outName), out);
  console.log(`${outName} : ${features.length} entités, ${(out.length / 1024).toFixed(0)} Ko`);
}

prepare('regions-1000m.geojson', (c) => c.length === 2 && (Number(c) > 10 || DROM_REGIONS.has(c)), 'regions.json');
prepare('departements-1000m.geojson', (c) => c.length <= 2 || c.length === 2 || DROM_DEPTS.has(c), 'departements.json');

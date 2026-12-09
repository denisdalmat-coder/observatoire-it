/**
 * Produit le paquet de l'application Teams « Observatoire IT » (observatoire-teams.zip) :
 * manifeste, icône couleur (192 px) et icône contour (32 px), à l'adresse réelle du site.
 *
 * L'application ajoute l'observatoire :
 *   - comme onglet d'un canal ou d'une conversation (page de configuration teams-config.html :
 *     choix de la vue d'ouverture) ;
 *   - comme application personnelle dans la barre latérale de Teams.
 *
 * Exécuté par la mise à jour nocturne après la construction du site : le paquet est publié
 * à côté de l'observatoire (…/observatoire-teams.zip), prêt à être chargé dans Teams.
 * Aucune dépendance : PNG et ZIP sont écrits ici, avec la compression de Node.js.
 *
 * Variables d'environnement :
 *   SITE_URL           adresse du site publié (obligatoire), ex. https://compte.github.io/depot/
 *   SORTIE             dossier de sortie (défaut : dist)
 *   GITHUB_REPOSITORY  fourni par GitHub Actions : identifiant stable de l'application, lien vers le dépôt
 *   GITHUB_SERVER_URL  fourni par GitHub Actions
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { deflateSync, deflateRawSync } from 'node:zlib';

// À augmenter quand le manifeste change : Teams ne met à jour une application que si sa version augmente
const VERSION = '1.0.0';

const racine = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
if (!env.SITE_URL) {
  console.error('SITE_URL manquant : adresse du site publié, ex. https://compte.github.io/depot/');
  process.exit(1);
}
const site = new URL(env.SITE_URL.replace(/\/?$/, '/'));
if (site.protocol !== 'https:') {
  console.error(`Teams n'accepte que des adresses https : ${site.href}`);
  process.exit(1);
}
const SORTIE = resolve(env.SORTIE || join(racine, 'dist'));
const depot = env.GITHUB_REPOSITORY ? `${env.GITHUB_SERVER_URL || 'https://github.com'}/${env.GITHUB_REPOSITORY}` : null;

/* ——— Identifiant stable : le même à chaque nuit, propre à ce dépôt ——— */

const empreinte = createHash('sha1').update(`observatoire-it|${env.GITHUB_REPOSITORY || site.href}`).digest('hex');
const id = [
  empreinte.slice(0, 8),
  empreinte.slice(8, 12),
  `5${empreinte.slice(13, 16)}`,
  ((parseInt(empreinte.slice(16, 18), 16) & 0x3f) | 0x80).toString(16) + empreinte.slice(18, 20),
  empreinte.slice(20, 32),
].join('-');

/* ——— Manifeste ——— */

const manifeste = {
  $schema: 'https://developer.microsoft.com/json-schemas/teams/v1.17/MicrosoftTeams.schema.json',
  manifestVersion: '1.17',
  version: VERSION,
  id,
  developer: {
    name: 'Observatoire IT',
    websiteUrl: site.href,
    privacyUrl: depot ? `${depot}#readme` : site.href,
    termsOfUseUrl: depot ? `${depot}#readme` : site.href,
  },
  name: { short: 'Observatoire IT', full: 'Observatoire IT de la commande publique' },
  description: {
    short: 'Marchés publics informatiques : carte, renouvellements, acheteurs',
    full:
      'Observatoire des marchés publics informatiques et infrastructure (France métropolitaine et DROM), ' +
      'à partir des données essentielles de la commande publique (DECP), mises à jour chaque nuit : ' +
      'carte des marchés, radar des renouvellements à venir (sourcing, publication imminente), ' +
      'fiches acheteurs avec coordonnées (Annuaire de l’administration, BOAMP, SIRENE), tendances et cadre réglementaire. ' +
      'Uniquement des données publiques ; aucune donnée Teams n’est lue.',
  },
  icons: { color: 'color.png', outline: 'outline.png' },
  accentColor: '#0B1F3A',
  configurableTabs: [
    {
      configurationUrl: new URL('teams-config.html', site).href,
      canUpdateConfiguration: true,
      scopes: ['team', 'groupChat'],
      context: ['channelTab', 'privateChatTab'],
    },
  ],
  staticTabs: [
    {
      entityId: 'observatoire',
      name: 'Observatoire',
      contentUrl: new URL('?teams=1', site).href,
      websiteUrl: site.href,
      scopes: ['personal'],
    },
  ],
  validDomains: [site.host],
};

/* ——— CRC-32 (PNG et ZIP) ——— */

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const o of buf) c = TABLE[(c ^ o) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/* ——— Icônes : un radar (anneaux, balayage, échos), dessiné avec anticrénelage ——— */

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const anneau = (cx, cy, r, ep) => (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) <= ep / 2;
const disque = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) <= r;
const trait = (x1, y1, x2, y2, ep) => (x, y) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - x1 - t * dx, y - y1 - t * dy) <= ep / 2;
};
const secteur = (cx, cy, r, de, a) => (x, y) => {
  if (Math.hypot(x - cx, y - cy) > r) return false;
  const angle = (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
  return angle >= de && angle <= a;
};

/** Calques peints dans l'ordre (opérateur « over »), 4 × 4 échantillons par pixel. */
function dessiner(taille, calques, fond = null) {
  const px = Buffer.alloc(taille * taille * 4);
  const N = 4;
  for (let y = 0; y < taille; y++) {
    for (let x = 0; x < taille; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const X = x + (sx + 0.5) / N;
          const Y = y + (sy + 0.5) / N;
          let c = fond ? [...fond, 1] : [0, 0, 0, 0];
          for (const k of calques) {
            if (!k.forme(X, Y)) continue;
            const al = k.alpha ?? 1;
            const sortie = al + c[3] * (1 - al);
            c = [0, 1, 2].map((i) => (k.couleur[i] * al + c[i] * c[3] * (1 - al)) / sortie).concat(sortie);
          }
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      }
      const i = (y * taille + x) * 4;
      if (a > 0) {
        px[i] = Math.round(r / a);
        px[i + 1] = Math.round(g / a);
        px[i + 2] = Math.round(b / a);
        px[i + 3] = Math.round((a / (N * N)) * 255);
      }
    }
  }
  return png(taille, taille, px);
}

function png(l, h, rgba) {
  const brut = Buffer.alloc((l * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(brut, y * (l * 4 + 1) + 1, y * l * 4, (y + 1) * l * 4);
  const morceau = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    const longueur = Buffer.alloc(4);
    longueur.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
    return Buffer.concat([longueur, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(l, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // 8 bits par canal
  ihdr[9] = 6; // RVBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    morceau('IHDR', ihdr),
    morceau('IDAT', deflateSync(brut, { level: 9 })),
    morceau('IEND', Buffer.alloc(0)),
  ]);
}

const NAVY = hex('#0B1F3A');
const CYAN = hex('#22D3EE');
const BLANC = [255, 255, 255];
const rad = (d) => (d * Math.PI) / 180;
const polaire = (c, r, deg) => [c + r * Math.cos(rad(deg)), c + r * Math.sin(rad(deg))];

// Couleur, 192 px : symbole dans la zone centrale (≈ 110 px), fond plein
const c1 = 96;
const [bx1, by1] = polaire(c1, 50, -35);
const [ex1, ey1] = polaire(c1, 39, 145);
const couleur = dessiner(
  192,
  [
    { forme: secteur(c1, c1, 50, -95, -35), couleur: CYAN, alpha: 0.28 },
    { forme: anneau(c1, c1, 28, 6), couleur: CYAN, alpha: 0.55 },
    { forme: anneau(c1, c1, 52, 7), couleur: CYAN },
    { forme: trait(c1, c1, bx1, by1, 6), couleur: BLANC },
    { forme: disque(c1, c1, 7), couleur: BLANC },
    { forme: disque(ex1, ey1, 7), couleur: CYAN },
  ],
  NAVY,
);

// Contour, 32 px : blanc sur fond transparent (exigence Teams)
const c2 = 16;
const [bx2, by2] = polaire(c2, 13, -35);
const [ex2, ey2] = polaire(c2, 10, 145);
const contour = dessiner(32, [
  { forme: anneau(c2, c2, 13.5, 2), couleur: BLANC },
  { forme: anneau(c2, c2, 6.5, 1.6), couleur: BLANC },
  { forme: trait(c2, c2, bx2, by2, 2), couleur: BLANC },
  { forme: disque(c2, c2, 2.2), couleur: BLANC },
  { forme: disque(ex2, ey2, 1.8), couleur: BLANC },
]);

/* ——— ZIP (fichiers à la racine, comme l'exige Teams) ——— */

function zip(fichiers) {
  const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // date fixe : paquet identique d'une nuit à l'autre
  const locaux = [];
  const central = [];
  let position = 0;
  for (const { nom, donnees } of fichiers) {
    const n = Buffer.from(nom, 'utf8');
    const comp = deflateRawSync(donnees, { level: 9 });
    const crc = crc32(donnees);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(20, 4);
    l.writeUInt16LE(0x0800, 6); // noms en UTF-8
    l.writeUInt16LE(8, 8); // deflate
    l.writeUInt16LE(0, 10);
    l.writeUInt16LE(DATE, 12);
    l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(comp.length, 18);
    l.writeUInt32LE(donnees.length, 22);
    l.writeUInt16LE(n.length, 26);
    l.writeUInt16LE(0, 28);
    locaux.push(l, n, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt16LE(0, 12);
    c.writeUInt16LE(DATE, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(comp.length, 20);
    c.writeUInt32LE(donnees.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(position, 42);
    central.push(c, n);
    position += 30 + n.length + comp.length;
  }
  const repertoire = Buffer.concat(central);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(fichiers.length, 8);
  fin.writeUInt16LE(fichiers.length, 10);
  fin.writeUInt32LE(repertoire.length, 12);
  fin.writeUInt32LE(position, 16);
  return Buffer.concat([...locaux, repertoire, fin]);
}

await mkdir(SORTIE, { recursive: true });
const paquet = zip([
  { nom: 'manifest.json', donnees: Buffer.from(JSON.stringify(manifeste, null, 2), 'utf8') },
  { nom: 'color.png', donnees: couleur },
  { nom: 'outline.png', donnees: contour },
]);
await writeFile(join(SORTIE, 'observatoire-teams.zip'), paquet);
console.log(`Application Teams : ${join(SORTIE, 'observatoire-teams.zip')} (${Math.round(paquet.length / 1024)} Ko, id ${id}, ${site.href})`);

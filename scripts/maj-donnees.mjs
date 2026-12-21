/**
 * Mise à jour automatique des données partagées (exécutée chaque nuit par GitHub Actions).
 *
 *  1. Télécharge les marchés IT des DECP officielles (data.economie.gouv.fr) : jeu actuel et ancien format
 *     (2018-2023), plus les marchés informatiques déclarés sous un autre code CPV (repérés par l'objet).
 *  2. Récupère les consultations en cours (BOAMP, TED) et les projets d'achat de l'État.
 *  3. Complète noms, catégories d'entreprise et positions (SIRENE), en repartant de ce qui a déjà
 *     été trouvé les nuits précédentes (relu dans les données publiées la veille).
 *  4. Complète les coordonnées des acheteurs (Annuaire de l'administration).
 *  5. Écrit, dans le dossier de sortie :
 *     - donnees.json  : lu par l'observatoire à l'ouverture (tout le monde voit les mêmes données),
 *                       marchés en colonnes (src/lib/compact.js) pour un téléchargement plus court ;
 *     - donnees-historique.json : marchés de l'ancien format échus, lus seulement quand on remonte le temps
 *                       (horizon « Tout », Tendances) ;
 *     - consultations.json : appels d'offres ouverts et projets d'achat (onglet « Consultations en cours ») ;
 *     - donnees-version.json : quelques octets, pour savoir sans rien télécharger si la copie du poste est à jour ;
 *     - radar.csv     : marchés actifs (Excel : Données > À partir du web) ;
 *     - acheteurs.csv : une ligne par acheteur, avec ses coordonnées ;
 *     - resume.json   : chiffres clés et renouvellements prioritaires (message Teams).
 *
 * Variables d'environnement (toutes facultatives) :
 *   SITE_URL         adresse du site publié, pour relire les données de la veille
 *   SORTIE           dossier de sortie (défaut : public, copié dans le site par « vite build »)
 *   BUDGET_MINUTES   temps maximal consacré aux noms par exécution (défaut 90 ; le reste la nuit suivante)
 *   ATTENTE_MINUTES  attente maximale quand la source est en cours de rechargement (défaut 60)
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { geoCentroid } from 'd3-geo';
import { infosJeu, telechargerMarchesIT } from '../src/lib/dataEconomie.js';
import { resoudre, estConnu, exporterCache, importerCache, appliquerSirene, nomPropre } from '../src/lib/sirene.js';
import { telechargerConsultations, FORMAT_CONSULTATIONS } from '../src/lib/consultations.js';
import { coordonneesAnnuaire, coordonneesConnues, exporterAnnuaire, importerAnnuaire, fusionner } from '../src/lib/coordonnees.js';
import { enrichir, aujourdhui, dansHorizon, syntheseAcheteurs, indicateurs, parseDate, addMonths, diffDays } from '../src/lib/metier.js';
import { versCSV, COLONNES_RADAR, COLONNES_ACHETEURS } from '../src/lib/csv.js';
import { isoDate } from '../src/lib/format.js';
import { FORMAT } from '../src/lib/stockage.js';
import { compacter, marchesDe } from '../src/lib/compact.js';

const racine = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const SORTIE = resolve(env.SORTIE || join(racine, 'public'));
const minutes = (v, defaut) => (Number(v) > 0 ? Number(v) : defaut) * 60000;
const BUDGET_NOMS = minutes(env.BUDGET_MINUTES, 90);
const ATTENTE_MAX = minutes(env.ATTENTE_MINUTES, 60);
const debut = Date.now();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const journal = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);
const avecSiteUrl = (fichier) => new URL(fichier, env.SITE_URL.replace(/\/?$/, '/')).href;

/* ——— 1. Contours (mêmes index que l'application) ——— */

const lireGeo = async (f) => JSON.parse(await readFile(join(racine, 'public', 'geo', f), 'utf8'));
const regions = await lireGeo('regions.json');
const departements = await lireGeo('departements.json');
const geo = { regions, departements, depVersRegion: new Map(), centroidesDep: new Map(), nomsDep: new Map() };
for (const f of departements.features) {
  geo.depVersRegion.set(f.properties.code, f.properties.region);
  geo.centroidesDep.set(f.properties.code, geoCentroid(f));
  geo.nomsDep.set(f.properties.code, f.properties.nom);
}
geo.centroidesRegion = new Map(regions.features.map((f) => [f.properties.code, geoCentroid(f)]));

/* ——— 2. Données de la veille : noms et coordonnées déjà trouvés ——— */

let veille = null;
let marchesVeille = null;
if (env.SITE_URL) {
  try {
    const r = await fetch(avecSiteUrl('donnees.json'));
    if (r.ok) {
      veille = await r.json();
      marchesVeille = marchesDe(veille); // ancien encodage (objets) ou nouveau (colonnes)
    }
    journal(r.ok ? `Données de la veille relues (${marchesVeille?.length ?? 0} marchés)` : `Pas de données de la veille (${r.status}) : premier passage`);
  } catch (e) {
    journal(`Données de la veille illisibles : ${e.message}`);
  }
}
if (veille) {
  // Noms et coordonnées restent valables même si le format des marchés a changé
  journal(`Noms repris : ${importerCache(veille.sirene)} · coordonnées reprises : ${importerAnnuaire(veille.annuaire)}`);
}
const veilleUtilisable = veille?.format === FORMAT && marchesVeille?.length > 0 && veille.complet !== false;

/* ——— 3. DECP officielles ——— */

let infos = await infosJeu();
while (!infos.complet && Date.now() - debut < ATTENTE_MAX) {
  journal(`Source en cours de rechargement (${infos.presents} enregistrements sur ${infos.attendus}) : nouvel essai dans 5 min`);
  await pause(5 * 60000);
  infos = await infosJeu();
}

let marches = null;
let historique = null;
let stats = null;
let miseAJour = infos.modifie?.toISOString() ?? null;
let complet = infos.complet;
if (infos.complet) {
  // Les serveurs de la source ne sont pas toujours synchrones : on vérifie que l'export est entier
  for (let essai = 1; essai <= 3; essai++) {
    let res;
    try {
      res = await telechargerMarchesIT(geo);
    } catch (e) {
      journal(`Téléchargement ${essai} en échec : ${e.message}`);
      marches = null;
      await pause(2 * 60000);
      continue;
    }
    const a = res.stats.ancienFormat;
    journal(
      `Téléchargement ${essai} : ${res.stats.lignesIT} lignes IT lues pour ${infos.total} annoncées, ${res.marches.length} marchés retenus ` +
        `(dont ${res.stats.motsCles} repérés par l'objet, ${a.actifs} de l'ancien format encore actifs) · historique : ${a.historique} marchés (${a.doublons} doublons écartés)`,
    );
    marches = res.marches;
    historique = res.historique;
    stats = res.stats;
    if (!infos.total || res.stats.lignesIT >= infos.total * 0.95) break;
    marches = null;
    await pause(2 * 60000);
  }
  complet = marches != null;
}
// Historique de la veille, quand les marchés de la veille sont conservés
const historiqueVeille = async () => {
  if (!env.SITE_URL) return null;
  try {
    const r = await fetch(avecSiteUrl('donnees-historique.json'));
    const d = r.ok ? await r.json() : null;
    if (d?.format !== FORMAT) return null;
    importerCache(d.sirene);
    return marchesDe(d);
  } catch {
    return null;
  }
};
if (!marches && veilleUtilisable) {
  journal('Source incomplète : les marchés de la veille sont conservés');
  marches = marchesVeille;
  historique = await historiqueVeille();
  stats = veille.stats ?? null;
  miseAJour = veille.miseAJour;
  complet = true;
} else if (!marches) {
  journal('Source incomplète et pas de données de la veille : publication de données partielles');
  const res = await telechargerMarchesIT(geo);
  marches = res.marches;
  historique = res.historique;
  stats = res.stats;
  complet = false;
} else if (veilleUtilisable && marches.length < marchesVeille.length * 0.8) {
  journal(`Baisse anormale (${marches.length} marchés contre ${marchesVeille.length} la veille) : marchés de la veille conservés`);
  marches = marchesVeille;
  historique = await historiqueVeille();
  stats = veille.stats ?? null;
  miseAJour = veille.miseAJour;
}
historique ??= [];

/* ——— Consultations en cours (BOAMP, TED) et projets d'achat de l'État ——— */

let consultations = null;
try {
  consultations = await telechargerConsultations({ signal: AbortSignal.timeout(10 * 60000) });
  const s = consultations.sources;
  const etat = (n, x) => (x.ok ? `${n} ${x.n}` : `${n} en échec (${x.erreur})`);
  journal(`Consultations : ${consultations.avis.length} avis ouverts, ${consultations.projets.length} projets · ${etat('BOAMP', s.boamp)}, ${etat('TED', s.ted)}, ${etat('projets', s.projets)}`);
} catch (e) {
  journal(`Consultations indisponibles : ${e.message}`);
}

/* ——— 4. Noms (SIRENE), du plus utile au moins utile ——— */

const today = aujourdhui();
const poids = new Map();
for (const m of marches) {
  const fin = addMonths(parseDate(m.dateNotification), m.dureeMois);
  const p = (m.montant || 1) * (diffDays(fin, today) >= -183 ? 10 : 1);
  for (const s of [m.acheteur?.siren, m.titulaireSiren]) if (s) poids.set(s, (poids.get(s) ?? 0) + p);
}
// Historique : après les marchés en cours ; acheteurs des projets d'achat : en premier (peu nombreux)
const poidsHistorique = new Map();
for (const m of historique) for (const s of [m.acheteur?.siren, m.titulaireSiren]) if (s && !poids.has(s)) poidsHistorique.set(s, (poidsHistorique.get(s) ?? 0) + (m.montant || 1));
const sirensProjets = [...new Set((consultations?.projets ?? []).map((p) => p.acheteurSiren).filter(Boolean))];
const file = [
  ...new Set([
    ...sirensProjets,
    ...[...poids.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s),
    ...[...poidsHistorique.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s),
  ]),
];
const avant = file.filter(estConnu).length;
journal(`Noms : ${avant} connus sur ${file.length}, recherche des autres pendant ${Math.round(BUDGET_NOMS / 60000)} min au plus`);
try {
  let dernier = 0;
  await resoudre(file, {
    signal: AbortSignal.timeout(BUDGET_NOMS),
    onProgression: (n) => {
      if (n - dernier >= 250) journal(`  … ${(dernier = n)} nouveaux noms`);
    },
  });
} catch (e) {
  if (e.name !== 'AbortError' && e.name !== 'TimeoutError') journal(`Noms interrompus : ${e.message}`);
}
const nomsConnus = file.filter(estConnu).length;
journal(`Noms : ${nomsConnus} connus sur ${file.length} (+${nomsConnus - avant})`);

/* ——— 5. Coordonnées des acheteurs (Annuaire de l'administration) ——— */

const enrichis = marches.map((m) => enrichir(appliquerSirene(m, geo), today));
const acheteurs = new Map();
for (const m of enrichis) if (m.acheteur.siren && !acheteurs.has(m.acheteur.siren)) acheteurs.set(m.acheteur.siren, { siren: m.acheteur.siren, siret: m.acheteur.siret, nom: m.acheteur.nom });
try {
  await coordonneesAnnuaire([...acheteurs.values()]);
} catch (e) {
  journal(`Annuaire interrompu : ${e.message}`);
}
const avecCoordonnees = [...acheteurs.keys()].filter((s) => coordonneesConnues(s).annuaire).length;
journal(`Coordonnées : ${avecCoordonnees} acheteurs trouvés dans l'annuaire sur ${acheteurs.size}`);

/* ——— 6. Écriture ——— */

await mkdir(SORTIE, { recursive: true });
const generee = new Date().toISOString();
const ecrire = async (nom, contenu) => {
  await writeFile(join(SORTIE, nom), contenu, 'utf8');
  journal(`${nom} : ${Math.round(Buffer.byteLength(contenu) / 1024)} Ko`);
};

// Coordonnées arrondies au mètre (5 décimales) : les 15 chiffres d'origine n'apportent rien à la carte
const auMetre = (x) => (typeof x === 'number' ? Math.round(x * 1e5) / 1e5 : x);
const arrondir = (liste) => liste.map((m) => (m.acheteur?.lat == null ? m : { ...m, acheteur: { ...m.acheteur, lat: auMetre(m.acheteur.lat), lon: auMetre(m.acheteur.lon) } }));
const marchesPublies = arrondir(marches);
const sirenePour = (sirens) => Object.fromEntries(Object.entries(exporterCache(sirens)).map(([s, v]) => [s, v.la == null ? v : { ...v, la: auMetre(v.la), lo: auMetre(v.lo) }]));
// Chaque fichier porte les noms de ses propres marchés : l'historique n'alourdit pas l'ouverture
const sirenePubliee = sirenePour([...poids.keys()]);

// Historique (ancien format, marchés échus) : lu à la demande
const donneesHistorique = JSON.stringify({
  format: FORMAT,
  type: 'historique',
  encodage: 'colonnes',
  generee: null, // complété plus bas (même valeur que donnees.json)
  source: 'DECP 2018-2023, ancien format (data.economie.gouv.fr)',
  compact: compacter(arrondir(historique)),
  sirene: sirenePour([...poidsHistorique.keys()]),
});
const donnees = JSON.stringify({
  format: FORMAT,
  type: 'partage',
  encodage: 'colonnes',
  generee,
  miseAJour,
  complet,
  source: 'DECP officielles (data.economie.gouv.fr)',
  stats,
  compact: compacter(marchesPublies),
  sirene: sirenePubliee,
  annuaire: exporterAnnuaire([...acheteurs.keys()]),
});
await ecrire('donnees.json', donnees);
const texteHistorique = donneesHistorique.replace('"generee":null', `"generee":${JSON.stringify(generee)}`);
await ecrire('donnees-historique.json', texteHistorique);

// Consultations : noms des acheteurs des projets d'achat (SIRENE), sinon « SIREN … »
let consultationsInfo = null;
if (consultations) {
  const nomDe = (siren) => {
    const e = exporterCache([siren])[siren];
    return e?.n && !e.x ? nomPropre(e.n) : `SIREN ${siren}`;
  };
  for (const p of consultations.projets) p.acheteur = p.acheteurSiren ? nomDe(p.acheteurSiren) : 'Acheteur non renseigné';
  const texte = JSON.stringify({ format: FORMAT_CONSULTATIONS, generee, ...consultations });
  await ecrire('consultations.json', texte);
  consultationsInfo = { avis: consultations.avis.length, projets: consultations.projets.length, octets: Buffer.byteLength(texte) };
} else if (env.SITE_URL) {
  // Sources injoignables cette nuit : les consultations de la veille restent en ligne (dates limites filtrées à l'affichage)
  try {
    const r = await fetch(avecSiteUrl('consultations.json'));
    if (r.ok) await ecrire('consultations.json', await r.text());
  } catch {
    /* rien à republier */
  }
}

// Lu à chaque ouverture (jamais en cache) : la copie gardée sur le poste sert tant que « generee » n'a pas changé
await ecrire(
  'donnees-version.json',
  JSON.stringify({
    generee,
    miseAJour,
    complet,
    octets: Buffer.byteLength(donnees),
    historique: { marches: historique.length, octets: Buffer.byteLength(texteHistorique) },
    consultations: consultationsInfo,
  }),
);

const ORDRE = { publication: 0, sourcing: 1, preparer: 2, veille: 3, echu: 4 };
const actifs = enrichis.filter((m) => dansHorizon(m, 'actifs', today)).sort((a, b) => ORDRE[a.statut] - ORDRE[b.statut] || a.joursAvantFin - b.joursAvantFin);
await ecrire('radar.csv', versCSV(COLONNES_RADAR, actifs));
const synthese = syntheseAcheteurs(actifs).sort((a, b) => b.montantAnnuel - a.montantAnnuel);
await ecrire('acheteurs.csv', versCSV(COLONNES_ACHETEURS, synthese.map((s) => ({ s, c: fusionner(coordonneesConnues(s.acheteur.siren)) }))));

const k = indicateurs(actifs, today);
const enCours = enrichis.filter((m) => m.statut !== 'echu');
const dans6mois = enCours.filter((m) => m.fin <= addMonths(today, 6));
await ecrire(
  'resume.json',
  JSON.stringify(
    {
      generee,
      miseAJour,
      complet,
      marchesEnCours: enCours.length,
      volumeAnnuel: Math.round(enCours.reduce((t, m) => t + (m.montantAnnuel ?? 0), 0)),
      partAccordsCadres: k.partAccordsCadres,
      echeances6mois: dans6mois.length,
      sourcingOuvert: enCours.filter((m) => m.statut === 'sourcing' || m.statut === 'publication').length,
      acheteurs: synthese.length,
      consultationsOuvertes: consultations?.avis.length ?? null,
      noms: { connus: nomsConnus, total: file.length },
      prioritaires: enCours
        .filter((m) => m.statut === 'publication' || m.statut === 'sourcing')
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map((m) => ({ acheteur: m.acheteur.nom, objet: m.objet, fin: isoDate(m.fin), montant: Math.round(m.montant), plafond: m.nature === 'AC', statut: m.statut })),
    },
    null,
    1,
  ),
);
journal(`Terminé en ${Math.round((Date.now() - debut) / 60000)} min`);
// Les minuteries d'écriture différée des caches (navigateur) n'ont pas d'objet ici
process.exit(0);

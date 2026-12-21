/**
 * Mise à jour directe depuis la source officielle des DECP.
 *
 * Jeu : « Données Essentielles de la Commande Publique (DECP) – Arrêté du 22/12/2022 – Marchés »
 * publié par les ministères économiques et financiers (DAJ) sur data.economie.gouv.fr, consolidé
 * à partir des données déclarées sur data.gouv.fr et repris dans les « fichiers consolidés » de data.gouv.fr.
 *
 * L'API (Opendatasoft, explore v2.1) filtre côté serveur : seuls les marchés IT (codes CPV, plus quelques
 * mots de l'objet hors de ces codes) sont téléchargés, soit environ 20 Mo pour les deux jeux (actuel et
 * ancien format 2018-2023) au lieu de plusieurs centaines de Mo pour les fichiers nationaux.
 * Accès public, sans clé ni compte.
 */
import Papa from 'papaparse';
import { importerEnregistrements } from './decpImport.js';

const JEU = 'decp-2022-marches-valides';
const API = `https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/${JEU}`;
export const PAGE_JEU = `https://data.economie.gouv.fr/explore/dataset/${JEU}/information/`;
export const PAGE_DATAGOUV = 'https://www.data.gouv.fr/fr/datasets/donnees-essentielles-de-la-commande-publique-fichiers-consolides/';

/** Divisions CPV du périmètre informatique & infrastructure (affinées ensuite par segment). */
const CPV_IT = ['30', '32', '48', '503', '642', '72'];
const FILTRE_IT = `(${CPV_IT.map((p) => `startswith(codecpv, "${p}")`).join(' or ')})`;
const CHAMPS = [
  'id',
  'acheteur_id',
  'objet',
  'codecpv',
  'montant',
  'datenotification',
  'dureemois',
  'titulaire_id_1',
  'procedure',
  'nature',
  'techniques', // « Accord-cadre » : le montant publié est alors un plafond
  'considerationsenvironnementales',
  'offresrecues',
  'lieuexecution_code',
  'lieuexecution_typecode',
].join(',');

async function lireJson(url, signal) {
  const r = await fetch(url, { signal, cache: 'no-store' }); // état de la source toujours frais
  if (!r.ok) throw new Error(`data.economie.gouv.fr a répondu ${r.status}`);
  return r.json();
}

/**
 * Date de dernière mise à jour du jeu, nombre de marchés IT disponibles et état de l'index.
 * Après chaque publication, la source est rechargée pendant un moment : l'API ne renvoie alors
 * qu'une partie des enregistrements (constaté : 150 000 sur 751 650). `complet` = false dans ce cas.
 */
export async function infosJeu(signal) {
  const [meta, compte, indexe] = await Promise.all([
    lireJson(API, signal),
    lireJson(`${API}/records?${new URLSearchParams({ where: FILTRE_IT, limit: '0' })}`, signal),
    lireJson(`${API}/records?${new URLSearchParams({ limit: '0' })}`, signal),
  ]);
  const m = meta?.metas?.default ?? {};
  const modifie = m.data_processed ?? m.modified;
  const attendus = m.records_count ?? null;
  const presents = indexe?.total_count ?? null;
  return {
    modifie: modifie ? new Date(modifie) : null,
    total: compte?.total_count ?? null,
    attendus,
    presents,
    complet: !attendus || presents == null || presents >= attendus * 0.98,
  };
}

/** Date de dernière publication seule (vérification légère à l'ouverture, pour signaler du nouveau). */
export async function datePublication(signal) {
  const m = (await lireJson(API, signal))?.metas?.default ?? {};
  const d = m.data_processed ?? m.modified;
  return d ? new Date(d) : null;
}

/**
 * Tranches de dates de notification, téléchargées en parallèle : le serveur produit chaque export à ~1 Mo/s,
 * soit ~15 s d'un seul bloc contre ~5 s en tranches (mesurés au même moment en décembre 2026).
 * Un semestre par tranche depuis 2024 (au plus 8), tout ce qui précède dans une seule ; la dernière prend
 * aussi les dates postérieures et absentes : rien n'échappe au découpage.
 */
export function tranchesDeDates(maintenant = new Date()) {
  const jour = maintenant.toISOString().slice(0, 10);
  const debuts = [];
  for (let a = 2024; a <= maintenant.getUTCFullYear(); a++) debuts.push(`${a}-01-01`, `${a}-07-01`);
  const semestres = debuts.filter((d) => d <= jour).slice(-8);
  return [
    `datenotification < date'${semestres[0]}'`,
    ...semestres.map((d, i) =>
      i < semestres.length - 1
        ? `datenotification >= date'${d}' and datenotification < date'${semestres[i + 1]}'`
        : `datenotification >= date'${d}' or datenotification is null`,
    ),
  ];
}

/*
 * Marchés informatiques déclarés sous un code CPV d'un autre domaine (conseil, formation, travaux…) :
 * présélectionnés côté serveur par quelques mots de l'objet (≈ 3 500 lignes, 1 Mo), puis triés finement
 * à la lecture (decpImport.detecterParMots).
 */
const FAMILLES_SANS_RAPPORT = ['03', '09', '14', '15', '16', '18', '19', '22', '24', '33', '34', '37', '39', '43', '44', '55', '60', '66', '70', '77', '85', '90', '92', '98'];
const MOTS_SERVEUR = [
  'informatique', 'informatiques', 'logiciel', 'logiciels', 'progiciel', 'progiciels', 'infogérance', 'cybersécurité', 'SIRH', 'TMA', 'datacenter', 'téléphonie',
  "systèmes d'information", "système d'information", 'wifi', 'cloud', 'dématérialisation', 'visioconférence', 'ordinateurs',
];
const FILTRE_MOTS = `not ${FILTRE_IT} and not (${FAMILLES_SANS_RAPPORT.map((p) => `startswith(codecpv, "${p}")`).join(' or ')}) and (${MOTS_SERVEUR.map((m) => `search(objet, "${m}")`).join(' or ')})`;

/*
 * Marchés notifiés de 2018 à 2023 : jeu « DECP – Arrêté du 22/03/2019 » (ancien format, plus alimenté depuis 2024),
 * même producteur, même API. Les deux jeux se recouvrent sur 2019-2023 (≈ 6 000 marchés IT déclarés deux fois,
 * avec des identifiants différents) : rapprochés par acheteur, montant, date de notification et durée.
 */
const JEU_2019 = 'decp-v3-marches-valides';
const API_2019 = `https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/${JEU_2019}`;
export const PAGE_JEU_2019 = `https://data.economie.gouv.fr/explore/dataset/${JEU_2019}/information/`;
const CHAMPS_2019 = CHAMPS.replace('techniques', 'technique') + ',acheteur_nom';
const TRANCHES_2019 = [
  `datenotification < date'2020-01-01'`,
  `datenotification >= date'2020-01-01' and datenotification < date'2021-01-01'`,
  `datenotification >= date'2021-01-01' and datenotification < date'2022-01-01'`,
  `datenotification >= date'2022-01-01' and datenotification < date'2023-01-01'`,
  `datenotification >= date'2023-01-01' or datenotification is null`,
];
export const SOURCE = 'DECP officielles (data.economie.gouv.fr)';
export const SOURCE_2019 = 'DECP 2018-2023, ancien format (data.economie.gouv.fr)';
// Marché encore utile au radar : échu depuis moins de 6 mois (comme l'horizon « Actifs »)
const JOURS_ACTIF = 183;

const finDe = (m) => {
  const d = new Date(`${m.dateNotification}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + m.dureeMois);
  return d;
};
const cleRapprochement = (m) => `${m.acheteur.siren ?? m.acheteur.id}|${Math.round(m.montant)}|${m.dateNotification}|${m.dureeMois}`;

/**
 * Télécharge les marchés informatiques des deux jeux DECP puis les normalise comme un import de fichier.
 * Rend `marches` (tout le jeu actuel + les marchés de l'ancien format encore actifs, utiles au radar)
 * et `historique` (marchés de l'ancien format échus, chargés à la demande par l'observatoire).
 * @param {object} geo index géographiques (useGeo)
 * @param {{signal?: AbortSignal, onProgression?: (etape: string, octets?: number) => void, maintenant?: Date}} options
 */
export async function telechargerMarchesIT(geo, { signal, onProgression, maintenant = new Date() } = {}) {
  // Une tranche en échec arrête les autres ; un arrêt demandé les arrête toutes
  const ctrl = new AbortController();
  const arreter = () => ctrl.abort(signal.reason);
  signal?.addEventListener('abort', arreter, { once: true });
  let recu = 0;
  const exporter = async (api, where, select) => {
    const r = await fetch(`${api}/exports/csv?${new URLSearchParams({ where, select, limit: '-1', delimiter: ';' })}`, { signal: ctrl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error(`data.economie.gouv.fr a répondu ${r.status}`);
    if (!r.body?.getReader) return r.text();
    // Lecture en flux pour afficher la progression (la taille totale n'est pas annoncée par le serveur)
    const morceaux = [];
    const lecteur = r.body.getReader();
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      morceaux.push(value);
      recu += value.length;
      onProgression?.('telechargement', recu);
    }
    return new Blob(morceaux).text();
  };
  let textes;
  try {
    textes = await Promise.all([
      Promise.all(tranchesDeDates(maintenant).map((t) => exporter(API, `${FILTRE_IT} and (${t})`, CHAMPS))),
      exporter(API, FILTRE_MOTS, CHAMPS),
      Promise.all(TRANCHES_2019.map((t) => exporter(API_2019, `${FILTRE_IT} and (${t})`, CHAMPS_2019))),
      exporter(API_2019, FILTRE_MOTS, CHAMPS_2019),
    ]);
  } catch (e) {
    ctrl.abort();
    throw e;
  } finally {
    signal?.removeEventListener('abort', arreter);
  }

  onProgression?.('analyse', recu);
  await new Promise((ok) => setTimeout(ok, 0)); // laisse l'interface afficher l'étape
  let erreur = null;
  const lire = (liste) => {
    const data = [];
    for (const texte of [liste].flat()) {
      const res = Papa.parse(texte, { header: true, skipEmptyLines: true, delimiter: ';' });
      for (const ligne of res.data) data.push(ligne);
      erreur ??= res.errors?.[0]?.message ?? null;
    }
    return data;
  };
  const [it, mots, it2019, mots2019] = textes.map(lire);
  if (!it.length) throw new Error(erreur ?? 'réponse vide');

  const actuel = importerEnregistrements([...it, ...mots], geo, { source: SOURCE });
  const ancien = importerEnregistrements([...it2019, ...mots2019], geo, { source: SOURCE_2019 });
  // Ancien format : sans les marchés déjà déclarés dans le jeu actuel ; actifs → radar, échus → historique
  const connus = new Set(actuel.marches.map(cleRapprochement));
  const ids = new Set(actuel.marches.map((m) => m.id));
  const limite = new Date(maintenant.getTime() - JOURS_ACTIF * 86400000);
  const actifs = [];
  const historique = [];
  let doublons = 0;
  for (const m of ancien.marches) {
    if (connus.has(cleRapprochement(m))) {
      doublons++;
      continue;
    }
    if (ids.has(m.id)) m.id = `${m.id}~a`;
    (finDe(m) >= limite ? actifs : historique).push(m);
  }
  const marches = [...actuel.marches, ...actifs];
  return {
    marches,
    historique,
    stats: {
      ...actuel.stats,
      lignesIT: it.length,
      retenus: marches.length,
      ancienFormat: { lignes: ancien.stats.lignes, retenus: ancien.stats.retenus, doublons, actifs: actifs.length, historique: historique.length, motsCles: ancien.stats.motsCles },
    },
  };
}

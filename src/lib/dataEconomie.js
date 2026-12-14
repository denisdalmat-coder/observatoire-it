/**
 * Mise à jour directe depuis la source officielle des DECP.
 *
 * Jeu : « Données Essentielles de la Commande Publique (DECP) – Arrêté du 22/12/2022 – Marchés »
 * publié par les ministères économiques et financiers (DAJ) sur data.economie.gouv.fr, consolidé
 * à partir des données déclarées sur data.gouv.fr et repris dans les « fichiers consolidés » de data.gouv.fr.
 *
 * L'API (Opendatasoft, explore v2.1) filtre côté serveur : seuls les marchés IT (codes CPV) sont
 * téléchargés, soit environ 6 Mo au lieu de plusieurs centaines de Mo pour le fichier national.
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

/**
 * Télécharge les marchés IT puis les normalise comme un import de fichier.
 * @param {object} geo index géographiques (useGeo)
 * @param {{signal?: AbortSignal, onProgression?: (etape: string, octets?: number) => void}} options
 */
export async function telechargerMarchesIT(geo, { signal, onProgression } = {}) {
  // Une tranche en échec arrête les autres ; un arrêt demandé les arrête toutes
  const ctrl = new AbortController();
  const arreter = () => ctrl.abort(signal.reason);
  signal?.addEventListener('abort', arreter, { once: true });
  let recu = 0;
  let textes;
  try {
    textes = await Promise.all(
      tranchesDeDates().map(async (tranche) => {
        const where = `${FILTRE_IT} and (${tranche})`;
        const r = await fetch(`${API}/exports/csv?${new URLSearchParams({ where, select: CHAMPS, limit: '-1', delimiter: ';' })}`, { signal: ctrl.signal, cache: 'no-store' });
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
      }),
    );
  } catch (e) {
    ctrl.abort();
    throw e;
  } finally {
    signal?.removeEventListener('abort', arreter);
  }

  onProgression?.('analyse', recu);
  await new Promise((ok) => setTimeout(ok, 0)); // laisse l'interface afficher l'étape
  const data = [];
  let erreur = null;
  for (const texte of textes) {
    const res = Papa.parse(texte, { header: true, skipEmptyLines: true, delimiter: ';' });
    for (const ligne of res.data) data.push(ligne);
    erreur ??= res.errors?.[0]?.message ?? null;
  }
  if (!data.length) throw new Error(erreur ?? 'réponse vide');
  return importerEnregistrements(data, geo, { source: 'DECP officielles (data.economie.gouv.fr)' });
}

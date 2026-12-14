/**
 * Mémorise sur le poste la dernière source chargée (DECP officielles ou fichier importé),
 * pour la retrouver à la réouverture sans la retélécharger.
 * IndexedDB plutôt que localStorage : plusieurs dizaines de Mo, et localStorage est limité à ~5 Mo.
 */

const BASE = 'observatoire-it';
const MAGASIN = 'sources';
const CLE = 'derniere';
// Date de la dernière source, à part : décider à l'ouverture sans relire des dizaines de milliers de marchés
const CLE_INFO = 'derniere-info';
// Copie des données partagées du site (texte de donnees.json), réutilisée tant qu'elles n'ont pas changé
const CLE_PARTAGE = 'partage';
// À incrémenter si la forme des marchés normalisés change : une sauvegarde plus ancienne est alors ignorée
// 2 : nature « AC » (accords-cadres) et nombre de déclarations d'un même marché
// 3 : SIRET du service acheteur, SIREN de l'UGAP corrigé
export const FORMAT = 3;

function ouvrir() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('Stockage local indisponible dans ce navigateur'));
    const req = indexedDB.open(BASE, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(MAGASIN);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Stockage local inaccessible'));
    req.onblocked = () => reject(new Error('Stockage local bloqué par un autre onglet'));
  });
}

async function transaction(mode, action) {
  const db = await ouvrir();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(MAGASIN, mode);
      const req = action(tx.objectStore(MAGASIN));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error ?? new Error('Écriture locale impossible'));
      tx.onabort = () => reject(tx.error ?? new Error('Écriture locale interrompue (espace disque ?)'));
    });
  } finally {
    db.close();
  }
}

/**
 * @param {{marches: object[], mode: 'remplacer'|'ajouter', nom: string, libelle: string, officiel: boolean, miseAJour: Date|null}} source
 * @returns {Promise<Date>} date d'enregistrement
 */
export async function sauverSource(source) {
  const enregistreLe = new Date();
  await transaction('readwrite', (s) => {
    s.put({ format: FORMAT, enregistreLe }, CLE_INFO);
    return s.put({ ...source, format: FORMAT, enregistreLe }, CLE);
  });
  return enregistreLe;
}

/** Dernière source enregistrée, ou null (aucune, format périmé, ou stockage indisponible). */
export async function lireSource() {
  const s = await transaction('readonly', (st) => st.get(CLE));
  return s && s.format === FORMAT && Array.isArray(s.marches) && s.marches.length ? s : null;
}

/**
 * Date de la dernière source enregistrée, sans relire ses marchés : { enregistreLe } ou null.
 * Sauvegarde plus ancienne, sans cette date à part : relue en entier (et rendue dans `source`).
 */
export async function infoSource() {
  const info = await transaction('readonly', (st) => st.get(CLE_INFO));
  if (info) return info.format === FORMAT ? { enregistreLe: info.enregistreLe } : null;
  const source = await lireSource();
  return source ? { enregistreLe: source.enregistreLe, source } : null;
}

export async function effacerSource() {
  await transaction('readwrite', (s) => {
    s.delete(CLE_INFO);
    return s.delete(CLE);
  });
}

/** Garde sur le poste le texte des données partagées : la prochaine ouverture n'aura rien à télécharger. */
export async function garderCopiePartage({ generee, texte }) {
  await transaction('readwrite', (s) => s.put({ generee, texte }, CLE_PARTAGE));
}

/** Copie des données partagées gardée sur le poste ({ generee, texte }), ou null. */
export async function lireCopiePartage() {
  const c = await transaction('readonly', (s) => s.get(CLE_PARTAGE));
  return c?.generee && typeof c.texte === 'string' ? c : null;
}

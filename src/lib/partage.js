/**
 * Données partagées : quand l'observatoire est publié sur un site (GitHub Pages…), une tâche planifiée
 * dépose chaque nuit à côté de lui un fichier donnees.json (scripts/maj-donnees.mjs) avec les marchés,
 * les noms et les coordonnées déjà complétés. Tout le monde ouvre alors les mêmes données, sans attente.
 * Fichier ouvert par double-clic (file://) : pas de données partagées, fonctionnement habituel.
 */
import { FORMAT } from './stockage.js';
import { importerCache } from './sirene.js';
import { importerAnnuaire } from './coordonnees.js';

/** Données partagées publiées à côté de l'observatoire, ou null (absentes, illisibles, format périmé). */
export async function lirePartage(signal) {
  if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return null;
  // no-cache : revalidation auprès du serveur (réponse 304 sans retéléchargement si rien n'a changé)
  const r = await fetch(`${import.meta.env.BASE_URL}donnees.json`, { signal, cache: 'no-cache' });
  if (!r.ok || !/json/i.test(r.headers.get('content-type') ?? '')) return null;
  const d = await r.json();
  return d?.format === FORMAT && Array.isArray(d.marches) && d.marches.length ? d : null;
}

/** Les noms et coordonnées déjà trouvés rejoignent les caches du poste (rien à rechercher). */
export function appliquerPartage(d) {
  importerCache(d.sirene);
  importerAnnuaire(d.annuaire);
}

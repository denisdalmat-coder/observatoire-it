/**
 * Données partagées : quand l'observatoire est publié sur un site (GitHub Pages…), une tâche planifiée
 * dépose chaque nuit à côté de lui un fichier donnees.json (scripts/maj-donnees.mjs) avec les marchés,
 * les noms et les coordonnées déjà complétés. Tout le monde ouvre alors les mêmes données, sans attente.
 * Fichier ouvert par double-clic (file://) : pas de données partagées, fonctionnement habituel.
 *
 * Pour ouvrir vite : une copie est gardée sur le poste, et seul donnees-version.json (quelques octets)
 * est lu à chaque ouverture. Les données ne sont retéléchargées que lorsqu'elles ont changé (une fois par nuit).
 */
import { FORMAT, lireCopiePartage } from './stockage.js';
import { marchesDe } from './compact.js';
import { importerCache } from './sirene.js';
import { importerAnnuaire } from './coordonnees.js';

const surUnSite = () => typeof location !== 'undefined' && /^https?:$/.test(location.protocol);

/** Contenu utilisable (marchés décodés), ou null (format périmé, aucun marché). */
function valider(d) {
  if (d?.format !== FORMAT) return null;
  const marches = marchesDe(d);
  return marches?.length ? { ...d, marches, compact: undefined } : null;
}

/** Version publiée : { generee, octets… }, null (site joignable, pas de version publiée) ou undefined (hors ligne). */
async function versionPubliee(signal) {
  try {
    // Paramètre unique : ni le cache du navigateur ni celui du réseau de diffusion ne servent une version périmée
    const r = await fetch(`${import.meta.env.BASE_URL}donnees-version.json?t=${Date.now()}`, { signal, cache: 'no-store' });
    if (!r.ok || !/json/i.test(r.headers.get('content-type') ?? '')) return null;
    return (await r.json()) ?? null;
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    return undefined;
  }
}

/** Corps de la réponse, en signalant les octets reçus (total : taille annoncée par la version publiée). */
async function lireTexte(r, total, onProgression) {
  if (!onProgression || !r.body?.getReader) return r.text();
  const lecteur = r.body.getReader();
  const morceaux = [];
  let recu = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    morceaux.push(value);
    recu += value.length;
    onProgression(recu, total);
  }
  return new Blob(morceaux).text();
}

/**
 * Données partagées publiées à côté de l'observatoire, ou null (absentes, illisibles, format périmé).
 * Copie du poste si elle est à jour (`depuisPoste`), sinon téléchargement : `texte` est alors rendu pour garder une copie.
 * @param {AbortSignal} signal
 * @param {{onProgression?: (octetsRecus: number, octetsTotal: number|null) => void}} options
 */
export async function lirePartage(signal, { onProgression } = {}) {
  if (!surUnSite()) return null;
  const [version, copie] = await Promise.all([versionPubliee(signal), lireCopiePartage().catch(() => null)]);
  // Copie du poste : la même que celle publiée, ou la seule disponible hors ligne
  if (copie && (version === undefined || copie.generee === version?.generee)) {
    try {
      const d = valider(JSON.parse(copie.texte));
      if (d) return { ...d, depuisPoste: true };
    } catch {
      /* copie illisible : retéléchargement */
    }
  }
  const v = version?.generee;
  // Adresse propre à chaque version : le cache peut la resservir telle quelle ; sans version, revalidation
  const r = await fetch(`${import.meta.env.BASE_URL}donnees.json${v ? `?v=${encodeURIComponent(v)}` : ''}`, { signal, cache: v ? 'default' : 'no-cache' });
  if (!r.ok || !/json/i.test(r.headers.get('content-type') ?? '')) return null;
  const texte = await lireTexte(r, version?.octets ?? null, onProgression);
  const d = valider(JSON.parse(texte));
  return d ? { ...d, texte } : null;
}

/**
 * Marchés de l'historique (ancien format, échus), publiés à part pour ne pas ralentir l'ouverture.
 * Lus seulement quand on remonte le temps ; l'adresse change à chaque publication (le cache du navigateur sert ensuite).
 * Rend null si l'historique n'est pas publié (fichier ouvert hors site, première nuit pas encore passée).
 */
export async function lireHistorique(generee, signal) {
  if (!surUnSite()) return null;
  const r = await fetch(`${import.meta.env.BASE_URL}donnees-historique.json${generee ? `?v=${encodeURIComponent(generee)}` : ''}`, { signal, cache: generee ? 'default' : 'no-cache' });
  if (r.status === 404 || !/json/i.test(r.headers.get('content-type') ?? '')) return null;
  if (!r.ok) throw new Error(`le site a répondu ${r.status}`);
  const d = await r.json();
  if (d?.format !== FORMAT) return null;
  importerCache(d.sirene);
  return marchesDe(d) ?? [];
}

/** Consultations en cours (appels d'offres ouverts, projets d'achat), publiées chaque nuit ; null hors site ou non publiées. */
export async function lireConsultations(signal) {
  if (!surUnSite()) return null;
  const r = await fetch(`${import.meta.env.BASE_URL}consultations.json`, { signal, cache: 'no-cache' });
  if (r.status === 404 || !/json/i.test(r.headers.get('content-type') ?? '')) return null;
  if (!r.ok) throw new Error(`le site a répondu ${r.status}`);
  return r.json();
}

/** Les noms et coordonnées déjà trouvés rejoignent les caches du poste (rien à rechercher). */
export function appliquerPartage(d) {
  importerCache(d.sirene);
  importerAnnuaire(d.annuaire);
}

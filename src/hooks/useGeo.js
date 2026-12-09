import { useEffect, useState } from 'react';
import { geoCentroid } from 'd3-geo';

/** Prépare les index utiles à la carte et à l'import DECP. */
function indexer(regions, departements) {
  const depVersRegion = new Map();
  const centroidesDep = new Map();
  const nomsDep = new Map();
  for (const f of departements.features) {
    depVersRegion.set(f.properties.code, f.properties.region);
    centroidesDep.set(f.properties.code, geoCentroid(f));
    nomsDep.set(f.properties.code, f.properties.nom);
  }
  const centroidesRegion = new Map(regions.features.map((f) => [f.properties.code, geoCentroid(f)]));
  return { regions, departements, depVersRegion, centroidesDep, centroidesRegion, nomsDep };
}

/**
 * Contours Etalab simplifiés (1000 m).
 * - Version autonome (fichier HTML unique) : contours embarqués dans la page (window.__OBS_GEO__),
 *   aucun appel réseau, fonctionne en ouvrant le fichier par double-clic.
 * - Version serveur (npm run dev / build) : contours servis depuis /public/geo.
 */
export function useGeo() {
  const [etat, setEtat] = useState(() => {
    const embarque = typeof window !== 'undefined' ? window.__OBS_GEO__ : null;
    return embarque ? { geo: indexer(embarque.regions, embarque.departements), erreur: null } : { geo: null, erreur: null };
  });

  useEffect(() => {
    if (etat.geo) return undefined;
    let annule = false;
    const base = import.meta.env.BASE_URL;
    Promise.all([
      fetch(`${base}geo/regions.json`).then((r) => r.json()),
      fetch(`${base}geo/departements.json`).then((r) => r.json()),
    ])
      .then(([regions, departements]) => !annule && setEtat({ geo: indexer(regions, departements), erreur: null }))
      .catch((e) => !annule && setEtat({ geo: null, erreur: e.message }));
    return () => {
      annule = true;
    };
    // Chargement unique au montage
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return etat;
}

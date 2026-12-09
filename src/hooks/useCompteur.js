import { useEffect, useRef, useState } from 'react';

const animationsReduites = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Valeur numérique qui défile de l'ancienne valeur vers la nouvelle (effet compteur).
 * Sans animation si le système demande de les limiter, ou si la valeur n'est pas un nombre.
 */
export function useCompteur(cible, duree = 700) {
  const [valeur, setValeur] = useState(() => (Number.isFinite(cible) && !animationsReduites() ? 0 : cible));
  const affichee = useRef(valeur);

  useEffect(() => {
    if (!Number.isFinite(cible) || animationsReduites()) {
      affichee.current = cible;
      setValeur(cible);
      return undefined;
    }
    const depart = Number.isFinite(affichee.current) ? affichee.current : 0;
    if (depart === cible) return undefined;
    // Le temps part de la première image : son horodatage peut précéder l'instant où l'effet s'exécute
    let t0 = null;
    let image;
    const pas = (t) => {
      t0 ??= t;
      const p = Math.min(1, Math.max(0, (t - t0) / duree));
      const v = depart + (cible - depart) * (1 - (1 - p) ** 3);
      affichee.current = v;
      setValeur(v);
      if (p < 1) image = requestAnimationFrame(pas);
    };
    image = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(image);
  }, [cible, duree]);

  return valeur;
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resoudre, estConnu } from '../lib/sirene.js';
import { parseDate, addMonths, diffDays } from '../lib/metier.js';

/** SIREN à résoudre, du plus utile au moins utile : marchés en cours d'abord, puis par montant. */
function prioriser(marches, today) {
  const poids = new Map();
  const ajouter = (siren, p) => siren && poids.set(siren, (poids.get(siren) ?? 0) + p);
  for (const m of marches) {
    if (!m.acheteur?.siren && !m.titulaireSiren) continue;
    const fin = addMonths(parseDate(m.dateNotification), m.dureeMois);
    const p = (m.montant || 1) * (diffDays(fin, today) >= -183 ? 10 : 1);
    ajouter(m.acheteur?.siren, p);
    ajouter(m.titulaireSiren, p);
  }
  return [...poids.entries()].sort((a, b) => b[1] - a[1]).map(([siren]) => siren);
}

// Rafraîchissement de l'affichage pendant la résolution : par lots (évite de figer l'interface)
const PAS_MAJ_MS = 15000;
const PAS_MAJ_NOMS = 40;

/**
 * Complète en tâche de fond les noms des acheteurs et titulaires identifiés par SIRET
 * (démarrage automatique au chargement d'une source, pause / reprise possibles).
 * `version` change à chaque lot résolu : à utiliser comme dépendance pour réappliquer les noms.
 */
export function useSirene(marches, today) {
  const file = useMemo(() => prioriser(marches, today), [marches, today]);
  const [etat, setEtat] = useState({ version: 0, connus: 0, enCours: false, erreur: null });
  const ctrlRef = useRef(null);

  const compterConnus = useCallback(() => file.reduce((n, s) => n + (estConnu(s) ? 1 : 0), 0), [file]);

  const lancer = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const depart = compterConnus();
    setEtat((e) => ({ ...e, enCours: true, erreur: null, connus: depart }));
    let derniereMaj = Date.now();
    let dernierN = 0;
    let erreur = null;
    try {
      await resoudre(file, {
        signal: ctrl.signal,
        onProgression: (n, immediat = false) => {
          if (!immediat && Date.now() - derniereMaj < PAS_MAJ_MS && n - dernierN < PAS_MAJ_NOMS) return;
          derniereMaj = Date.now();
          dernierN = n;
          setEtat((e) => ({ ...e, version: e.version + 1, connus: depart + n }));
        },
      });
    } catch (e) {
      if (e.name !== 'AbortError') erreur = /fetch|network|réseau/i.test(e.message) ? 'API Recherche d’entreprises injoignable (accès internet ou proxy ?)' : e.message;
    }
    // Une exécution remplacée par une autre ne touche plus à l'état
    if (ctrlRef.current === ctrl) setEtat((e) => ({ ...e, enCours: false, erreur, version: e.version + 1, connus: compterConnus() }));
  }, [file, compterConnus]);

  const arreter = useCallback(() => {
    ctrlRef.current?.abort();
    setEtat((e) => ({ ...e, enCours: false }));
  }, []);

  useEffect(() => {
    setEtat((e) => ({ ...e, connus: compterConnus(), erreur: null }));
    if (file.some((s) => !estConnu(s))) lancer();
    return () => ctrlRef.current?.abort();
  }, [file, compterConnus, lancer]);

  return { ...etat, total: file.length, lancer, arreter };
}

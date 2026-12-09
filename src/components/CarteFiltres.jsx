import { useMemo } from 'react';
import { SlidersHorizontal, X, Briefcase } from 'lucide-react';
import { STATUTS, CATEGORIES_ENTREPRISE } from '../data/referentiels.js';
import { normaliser, nombre } from '../lib/format.js';
import { StatutBadge } from './ui.jsx';

/**
 * Filtres propres à l'onglet Carte : urgence commerciale, département, montant, titulaire sortant et sa taille.
 * Ils s'ajoutent aux filtres du panneau latéral et s'appliquent à la carte, à la liste voisine et aux indicateurs.
 */

const CATEGORIES = ['GE', 'ETI', 'PME', 'ND'];

export const MONTANTS_MIN = [
  { id: 0, label: 'Tous les montants' },
  { id: 100_000, label: '≥ 100 k€' },
  { id: 500_000, label: '≥ 500 k€' },
  { id: 1_000_000, label: '≥ 1 M€' },
  { id: 5_000_000, label: '≥ 5 M€' },
];

export const FILTRES_CARTE_INITIAUX = {
  statuts: STATUTS.map((s) => s.id),
  departement: null,
  montantMin: 0,
  categories: CATEGORIES,
  titulaire: '',
};

// Titulaires inconnus ou réduits à leur SIRET : écartés des suggestions et des classements
export const titulaireIdentifie = (t) => Boolean(t) && t !== 'Titulaire non renseigné' && !/^SIRET\s/.test(t);

// Noms de titulaires normalisés une seule fois (quelques milliers de noms pour des dizaines de milliers de marchés)
const NOMS = new Map();
const nomNormalise = (t) => {
  let n = NOMS.get(t);
  if (n === undefined) {
    n = normaliser(t);
    NOMS.set(t, n);
  }
  return n;
};

export function filtresCarteActifs(f) {
  return (
    f.statuts.length !== STATUTS.length ||
    Boolean(f.departement) ||
    f.montantMin > 0 ||
    f.categories.length !== CATEGORIES.length ||
    Boolean(f.titulaire.trim())
  );
}

export function filtrerCarte(marches, f, { ignorerDepartement = false } = {}) {
  const q = normaliser(f.titulaire.trim());
  const tousStatuts = f.statuts.length === STATUTS.length;
  const toutesCategories = f.categories.length === CATEGORIES.length;
  const dep = ignorerDepartement ? null : f.departement;
  if (tousStatuts && toutesCategories && !f.montantMin && !q && !dep) return marches;
  return marches.filter((m) => {
    if (!tousStatuts && !f.statuts.includes(m.statut)) return false;
    if (!toutesCategories && !f.categories.includes(m.categorieTitulaire)) return false;
    if (f.montantMin && m.montant < f.montantMin) return false;
    if (dep && m.acheteur.dep !== dep) return false;
    if (q && !nomNormalise(m.titulaire).includes(q)) return false;
    return true;
  });
}

// Corse (2A, 2B) entre le 19 et le 21, comme dans la liste officielle
const ordreDep = (code) => code.replace(/^2([AB])$/, '20$1');

const basculer = (liste, id) => (liste.includes(id) ? liste.filter((x) => x !== id) : [...liste, id]);

const CHAMP = 'rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100';

export default function CarteFiltres({ filtres, setFiltres, marches, geo, region, onDepartement }) {
  const maj = (patch) => setFiltres((f) => ({ ...f, ...patch }));

  // Comptes par urgence sur la sélection courante, avant le filtre d'urgence lui-même
  const comptes = useMemo(() => {
    const c = {};
    for (const m of filtrerCarte(marches, { ...filtres, statuts: FILTRES_CARTE_INITIAUX.statuts })) c[m.statut] = (c[m.statut] ?? 0) + 1;
    return c;
  }, [marches, filtres]);

  // Départements proposés : ceux de la région choisie, sinon tous (métropole puis DROM)
  const departements = useMemo(() => {
    if (!geo) return [];
    return [...geo.nomsDep.entries()]
      .filter(([code]) => !region || geo.depVersRegion.get(code) === region)
      .sort((a, b) => ordreDep(a[0]).localeCompare(ordreDep(b[0]), 'fr', { numeric: true }));
  }, [geo, region]);

  // Suggestions : les 300 titulaires identifiés les plus importants de la sélection
  const suggestions = useMemo(() => {
    const montants = new Map();
    for (const m of marches) if (titulaireIdentifie(m.titulaire)) montants.set(m.titulaire, (montants.get(m.titulaire) ?? 0) + (m.montantNet ?? m.montant));
    return [...montants.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 300)
      .map(([t]) => t);
  }, [marches]);

  const actifs = filtresCarteActifs(filtres);

  return (
    <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm" aria-label="Filtres de la carte">
      <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
        <SlidersHorizontal className="size-3.5 text-cyan-600" aria-hidden="true" /> Filtres de la carte
      </span>

      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Urgence commerciale">
        {STATUTS.map((s) => {
          const actif = filtres.statuts.includes(s.id);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setFiltres((f) => ({ ...f, statuts: basculer(f.statuts, s.id) }))}
              aria-pressed={actif}
              title={`${s.aide} Cliquer pour ${actif ? 'masquer' : 'afficher'}.`}
              className={`flex items-center gap-1 rounded-full border px-0.5 py-0.5 pr-2 text-[11px] transition ${actif ? 'border-slate-300 bg-white' : 'border-transparent bg-slate-100 opacity-45'}`}
            >
              <StatutBadge statut={s.id} compact />
              <span className="text-slate-600 tabular">{nombre(comptes[s.id] ?? 0)}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select value={filtres.departement ?? ''} onChange={(e) => onDepartement(e.target.value || null)} className={CHAMP} aria-label="Département">
          <option value="">{region ? 'Tous les départements de la région' : 'Tous les départements'}</option>
          {departements.map(([code, nom]) => (
            <option key={code} value={code}>
              {code} · {nom}
            </option>
          ))}
        </select>

        <select value={filtres.montantMin} onChange={(e) => maj({ montantMin: Number(e.target.value) })} className={CHAMP} aria-label="Montant minimum du marché">
          {MONTANTS_MIN.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5" role="group" aria-label="Taille du titulaire sortant">
          {CATEGORIES.map((c) => {
            const actif = filtres.categories.includes(c);
            return (
              <button
                key={c}
                type="button"
                onClick={() => setFiltres((f) => ({ ...f, categories: basculer(f.categories, c) }))}
                aria-pressed={actif}
                title={`Titulaire sortant : ${CATEGORIES_ENTREPRISE[c]}`}
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${actif ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-400 line-through hover:text-slate-600'}`}
              >
                {c === 'ND' ? 'n.d.' : c}
              </button>
            );
          })}
        </div>

        <label className="relative">
          <Briefcase className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            list="carte-titulaires"
            value={filtres.titulaire}
            onChange={(e) => maj({ titulaire: e.target.value })}
            placeholder="Titulaire sortant (concurrent)…"
            aria-label="Titulaire sortant"
            className={`${CHAMP} w-56 pl-7`}
          />
          <datalist id="carte-titulaires">
            {suggestions.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </label>
      </div>

      {actifs && (
        <button
          type="button"
          onClick={() => setFiltres(FILTRES_CARTE_INITIAUX)}
          className="ml-auto flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200 hover:text-slate-900"
        >
          <X className="size-3" aria-hidden="true" /> Effacer les filtres de la carte
        </button>
      )}
    </section>
  );
}

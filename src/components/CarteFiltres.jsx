import { useMemo } from 'react';
import { SlidersHorizontal, X, Briefcase, CalendarClock } from 'lucide-react';
import { STATUTS, CATEGORIES_ENTREPRISE } from '../data/referentiels.js';
import { normaliser, nombre } from '../lib/format.js';
import { aujourdhui, addMonths } from '../lib/metier.js';
import { StatutBadge } from './ui.jsx';

/**
 * Filtres propres à l'onglet Carte : urgence commerciale, fin de marché, département, montant, titulaire sortant et sa taille.
 * Ils s'ajoutent aux filtres du panneau latéral et s'appliquent à la carte, à la liste voisine et aux indicateurs.
 */

// Fin de marché : positions du curseur, au mois près sur la première année puis plus espacées ; la dernière = sans limite
const PALIERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 18, 21, 24, 30, 36, 42, 48];
const SANS_LIMITE = PALIERS.length;
const REPERES = [0, 3, 6, 12, 24, 36, null];
const indexMois = (mois) => (mois == null ? SANS_LIMITE : PALIERS.indexOf(mois));

/** Libellé de la plage de fin de marché, après « Fin » (ex. « dans 1 à 12 mois »). */
export function libelleEcheance(e) {
  if (!e) return 'toutes échéances';
  if (e.a == null) return `dans plus de ${e.de} mois`;
  if (e.de === 0) return `d’ici ${e.a} mois`;
  return `dans ${e.de} à ${e.a} mois`;
}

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
  // Plage de fin de marché en mois à partir d'aujourd'hui : { de, a } (a null = sans limite), ou null pour toutes
  echeance: null,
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
    Boolean(f.echeance) ||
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
  const ech = f.echeance;
  if (tousStatuts && toutesCategories && !f.montantMin && !q && !dep && !ech) return marches;
  const t = ech ? aujourdhui() : null;
  const finMin = ech ? addMonths(t, ech.de) : null;
  const finMax = ech && ech.a != null ? addMonths(t, ech.a) : null;
  return marches.filter((m) => {
    if (!tousStatuts && !f.statuts.includes(m.statut)) return false;
    if (ech && (m.fin < finMin || (finMax && m.fin > finMax))) return false;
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

      <FiltreEcheance valeur={filtres.echeance} onChange={(echeance) => maj({ echeance })} />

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

// Position d'une graduation sur le curseur (le centre des poignées de 14 px va de 7 px à largeur − 7 px)
const position = (i) => `calc(7px + (100% - 14px) * ${i / SANS_LIMITE})`;
const texteMois = (i) => (i === SANS_LIMITE ? 'sans limite' : `${PALIERS[i]} mois`);

/** Fin de marché : curseur à deux poignées, de « aujourd'hui » à « sans limite ». */
function FiltreEcheance({ valeur, onChange }) {
  const iDe = valeur ? indexMois(valeur.de) : 0;
  const iA = valeur ? indexMois(valeur.a) : SANS_LIMITE;
  // Toute la plage = pas de filtre : l'horizon de renouvellement s'applique alors
  const fixer = (de, a) => onChange(de === 0 && a === SANS_LIMITE ? null : { de: PALIERS[de], a: a === SANS_LIMITE ? null : PALIERS[a] });

  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-1"
      role="group"
      aria-label="Fin de marché"
      title="Marchés dont la fin tombe dans cette plage, en mois à partir d’aujourd’hui. Tant qu’il est réglé, ce filtre remplace l’horizon de renouvellement sur la carte."
    >
      <span className="flex items-center gap-1 text-[11px] font-medium whitespace-nowrap text-slate-600">
        <CalendarClock className="size-3.5 text-cyan-600" aria-hidden="true" /> Fin de marché
      </span>
      <div className="w-44 pt-1 sm:w-52">
        <div className="double-curseur">
          <div className="absolute top-[5px] right-[7px] left-[7px] h-1 rounded-full bg-slate-200" />
          <div
            className={`absolute top-[5px] h-1 rounded-full ${valeur ? 'bg-cyan-500' : 'bg-slate-300'}`}
            style={{ left: position(iDe), width: `calc((100% - 14px) * ${(iA - iDe) / SANS_LIMITE})` }}
          />
          <input
            type="range"
            min={0}
            max={SANS_LIMITE}
            step={1}
            value={iDe}
            onChange={(e) => fixer(Math.min(Number(e.target.value), iA - 1), iA)}
            aria-label="Fin de marché : à partir de"
            aria-valuetext={iDe === 0 ? 'aujourd’hui' : `dans ${texteMois(iDe)}`}
            // Poignée basse au-dessus quand elle approche de la fin : sinon la poignée haute la recouvre
            style={{ zIndex: iDe >= SANS_LIMITE - 2 ? 3 : 1 }}
          />
          <input
            type="range"
            min={0}
            max={SANS_LIMITE}
            step={1}
            value={iA}
            onChange={(e) => fixer(iDe, Math.max(Number(e.target.value), iDe + 1))}
            aria-label="Fin de marché : jusqu’à"
            aria-valuetext={iA === SANS_LIMITE ? 'sans limite' : `dans ${texteMois(iA)}`}
            style={{ zIndex: 2 }}
          />
        </div>
        <div className="relative mt-0.5 h-3 text-[9px] leading-3 text-slate-400 tabular" aria-hidden="true">
          {REPERES.map((m) => (
            <span key={m ?? 'max'} className="absolute -translate-x-1/2" style={{ left: position(indexMois(m)) }}>
              {m == null ? '∞' : m}
            </span>
          ))}
        </div>
      </div>
      {/* Lecture et retrait gardés ensemble : sur écran étroit, ils passent à la ligne d'un bloc */}
      <span className="flex items-center gap-1">
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap tabular ${valeur ? 'bg-cyan-50 text-cyan-800 ring-1 ring-cyan-200' : 'text-slate-400'}`}
          aria-live="polite"
        >
          {libelleEcheance(valeur)}
        </span>
        {valeur && (
          <button type="button" onClick={() => onChange(null)} className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Retirer le filtre de fin de marché" title="Retirer le filtre de fin de marché">
            <X className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </span>
    </div>
  );
}

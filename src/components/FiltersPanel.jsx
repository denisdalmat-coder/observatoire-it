import { useMemo } from 'react';
import { Search, RotateCcw, Funnel, Leaf } from 'lucide-react';
import { SEGMENTS, TYPES_ACHETEUR, TRANCHES, HORIZONS, REGIONS } from '../data/referentiels.js';
import { FILTRES_INITIAUX } from '../lib/metier.js';
import { SegmentIcon, TypeIcon } from './ui.jsx';

function Groupe({ titre, aide, children, action }) {
  return (
    // min-w-0 : un fieldset ne rétrécit pas sous son contenu par défaut (menu « Territoire » au libellé long)
    <fieldset className="min-w-0 border-t border-slate-100 px-4 py-3">
      <div className="mb-2 flex items-center justify-between">
        <legend className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">{titre}</legend>
        {action}
      </div>
      {aide && <p className="-mt-1 mb-2 text-[11px] leading-snug text-slate-400">{aide}</p>}
      {children}
    </fieldset>
  );
}

function Case({ coche, onChange, children, compte }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition ${coche ? 'text-slate-800' : 'text-slate-400'} hover:bg-slate-50`}>
      <input type="checkbox" checked={coche} onChange={onChange} className="size-3.5 accent-cyan-600" />
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {compte != null && <span className="text-[11px] text-slate-400 tabular">{compte}</span>}
    </label>
  );
}

const basculer = (liste, id) => (liste.includes(id) ? liste.filter((x) => x !== id) : [...liste, id]);

// avecRecherche : false quand la recherche est déjà proposée ailleurs (barre du haut)
export default function FiltersPanel({ filtres, setFiltres, marchesBase, avecRecherche = true, noteHorizon = null }) {
  const maj = (patch) => setFiltres((f) => ({ ...f, ...patch }));

  // Comptes indicatifs sur le jeu complet (hors filtres)
  const comptes = useMemo(() => {
    const c = { segment: {}, type: {}, tranche: {} };
    for (const m of marchesBase) {
      c.segment[m.segment] = (c.segment[m.segment] ?? 0) + 1;
      c.type[m.acheteur.type] = (c.type[m.acheteur.type] ?? 0) + 1;
      c.tranche[m.tranche] = (c.tranche[m.tranche] ?? 0) + 1;
    }
    return c;
  }, [marchesBase]);

  const iHorizon = HORIZONS.findIndex((h) => h.id === filtres.horizon);
  const tout = (cle, ref) => (
    <button type="button" className="text-[11px] font-medium text-cyan-700 hover:underline" onClick={() => maj({ [cle]: filtres[cle].length === ref.length ? [] : ref.map((x) => x.id) })}>
      {filtres[cle].length === ref.length ? 'Aucun' : 'Tous'}
    </button>
  );

  return (
    <aside className="thin-scroll flex h-full w-full flex-col overflow-y-auto bg-white" aria-label="Filtres">
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Funnel className="size-4 text-cyan-600" aria-hidden="true" />
          Filtres
        </h2>
        <button type="button" onClick={() => setFiltres(FILTRES_INITIAUX)} className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
          <RotateCcw className="size-3.5" aria-hidden="true" /> Réinitialiser
        </button>
      </div>

      {avecRecherche && (
        <div className="px-4 pb-3">
          <label className="relative block">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={filtres.recherche}
              onChange={(e) => maj({ recherche: e.target.value })}
              placeholder="Acheteur, titulaire, objet, CPV…"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-2 pl-8 text-sm outline-none placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:ring-2 focus:ring-cyan-100"
            />
          </label>
        </div>
      )}

      <Groupe titre="Renouvellements" aide="Échéance = date de notification + durée (DECP).">
        <input
          type="range"
          min={0}
          max={HORIZONS.length - 1}
          step={1}
          value={iHorizon}
          onChange={(e) => maj({ horizon: HORIZONS[Number(e.target.value)].id })}
          className="horizon w-full"
          aria-valuetext={HORIZONS[iHorizon].label}
          aria-label="Horizon de renouvellement"
        />
        <div className="mt-1 grid grid-cols-6 text-center text-[10px] leading-tight text-slate-400">
          {HORIZONS.map((h, i) => (
            <button key={h.id} type="button" onClick={() => maj({ horizon: h.id })} className={i === iHorizon ? 'font-semibold text-cyan-700' : 'hover:text-slate-700'}>
              {h.court}
            </button>
          ))}
        </div>
        <div className="mt-2 rounded-md bg-cyan-50 px-2 py-1 text-xs font-medium text-cyan-800">{HORIZONS[iHorizon].label}</div>
        {noteHorizon && <p className="mt-1.5 text-[11px] leading-snug text-slate-500">{noteHorizon}</p>}
      </Groupe>

      <Groupe titre="Segment d’infrastructure" action={tout('segments', SEGMENTS)}>
        {SEGMENTS.map((s) => (
          <Case key={s.id} coche={filtres.segments.includes(s.id)} onChange={() => maj({ segments: basculer(filtres.segments, s.id) })} compte={comptes.segment[s.id] ?? 0}>
            <SegmentIcon segment={s.id} className="size-4 shrink-0" />
            <span className="truncate" title={s.detail}>
              {s.label}
            </span>
          </Case>
        ))}
      </Groupe>

      <Groupe titre="Type d’acheteur" action={tout('types', TYPES_ACHETEUR)}>
        {TYPES_ACHETEUR.map((t) => (
          <Case key={t.id} coche={filtres.types.includes(t.id)} onChange={() => maj({ types: basculer(filtres.types, t.id) })} compte={comptes.type[t.id] ?? 0}>
            <TypeIcon type={t.id} className="size-4 shrink-0" />
            {t.label}
          </Case>
        ))}
      </Groupe>

      <Groupe titre="Tranche budgétaire" aide="Seuils 2026-2027 appliqués au renouvellement." action={tout('tranches', TRANCHES)}>
        {TRANCHES.map((t) => (
          <Case key={t.id} coche={filtres.tranches.includes(t.id)} onChange={() => maj({ tranches: basculer(filtres.tranches, t.id) })} compte={comptes.tranche[t.id] ?? 0}>
            <span title={t.aide}>
              <span className="font-medium">{t.label}</span> <span className="text-[11px] text-slate-400">{t.detail}</span>
            </span>
          </Case>
        ))}
      </Groupe>

      <Groupe titre="Territoire">
        <select
          value={filtres.region ?? ''}
          onChange={(e) => maj({ region: e.target.value || null })}
          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-700"
          aria-label="Région"
        >
          <option value="">France entière (métropole + DROM)</option>
          {Object.entries(REGIONS)
            .sort((a, b) => a[1].localeCompare(b[1], 'fr'))
            .map(([code, nom]) => (
              <option key={code} value={code}>
                {nom}
              </option>
            ))}
        </select>
      </Groupe>

      <Groupe titre="Achat responsable">
        <Case coche={filtres.envSeulement} onChange={() => maj({ envSeulement: !filtres.envSeulement })}>
          <Leaf className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
          Avec critère environnemental
        </Case>
      </Groupe>

      <p className="mt-auto border-t border-slate-100 px-4 py-3 text-[10px] leading-snug text-slate-400">
        Comptes indicatifs sur l’ensemble du jeu de données, avant filtres.
      </p>
    </aside>
  );
}

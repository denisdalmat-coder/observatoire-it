import { useState } from 'react';
import { ChevronDown, ChevronUp, Leaf } from 'lucide-react';
import { PROCEDURES, NATURES, CRITERE_BY_ID, TRANCHES } from '../data/referentiels.js';
import { euroCompact, dateFr, relatifJours } from '../lib/format.js';
import { noteMontant } from '../lib/metier.js';
import { StatutBadge, SegmentBadge, CategorieBadge } from './ui.jsx';

const TRANCHE_LABEL = Object.fromEntries(TRANCHES.map((t) => [t.id, t.label]));

function Ligne({ label, children }) {
  return (
    <>
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-slate-800">{children}</dd>
    </>
  );
}

export default function MarcheCard({ m, ouvertParDefaut = false, afficherAcheteur = false, onAcheteur }) {
  const [ouvert, setOuvert] = useState(ouvertParDefaut);
  return (
    <article className="rounded-lg border border-slate-200 bg-white">
      <button type="button" onClick={() => setOuvert((o) => !o)} className="w-full p-3 text-left" aria-expanded={ouvert}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatutBadge statut={m.statut} />
            <SegmentBadge segment={m.segment} detection={m.detection} />
          </div>
          {ouvert ? <ChevronUp className="size-4 shrink-0 text-slate-400" /> : <ChevronDown className="size-4 shrink-0 text-slate-400" />}
        </div>
        {afficherAcheteur && <div className="mt-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{m.acheteur.nom}</div>}
        <div className={`mt-1 text-sm leading-snug font-medium text-slate-900 ${ouvert ? '' : 'line-clamp-3'}`} title={ouvert ? undefined : m.objet}>
          {m.objet}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular">
          <span className="font-semibold text-slate-900" title={noteMontant(m) || undefined}>
            {m.nature === 'AC' && <span className="font-normal text-slate-500">max. </span>}
            {euroCompact(m.montant)} HT
            {m.declarations > 1 && <span className="font-normal text-slate-500"> · publié {m.declarations} fois</span>}
          </span>
          <span>
            Fin {dateFr(m.fin)} <span className="text-slate-400">({relatifJours(m.joursAvantFin)})</span>
          </span>
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
          <span className="text-slate-400">Titulaire sortant :</span> {m.titulaire} <CategorieBadge categorie={m.categorieTitulaire} />
        </div>
      </button>
      {ouvert && (
        <div className="border-t border-slate-100 px-3 pt-2 pb-3">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs tabular">
            <Ligne label="Procédure">{m.procedureLibelle ?? PROCEDURES[m.procedure]}</Ligne>
            <Ligne label="Nature">{NATURES[m.nature] ?? m.nature}</Ligne>
            <Ligne label="CPV">{m.cpv || '—'}</Ligne>
            <Ligne label="Notification">{dateFr(m.debut)} · {m.dureeMois} mois</Ligne>
            <Ligne label="Tranche 2026-27">
              {TRANCHE_LABEL[m.tranche]} <span className="text-slate-400">(seuil UE {euroCompact(m.seuilUE)})</span>
            </Ligne>
            <Ligne label="Dépense">{m.depense === 'opex' ? 'OpEx (service)' : 'CapEx (acquisition)'}</Ligne>
            <Ligne label="Offres reçues">{m.nbOffres ?? 'n.d.'}</Ligne>
            <Ligne label="Publication estimée">
              {dateFr(m.publication)} <span className="text-slate-400">({relatifJours(m.joursAvantPublication)})</span>
            </Ligne>
            <Ligne label="Sourcing (J-180)">
              {dateFr(m.sourcing)} <span className="text-slate-400">({relatifJours(m.joursAvantSourcing)})</span>
            </Ligne>
            <Ligne label="Score opportunité">
              <span className="font-semibold">{m.score}</span>/100{' '}
              <span className="text-slate-400">
                (valeur {m.scoreDetail.valeur} · timing {m.scoreDetail.timing} · concurrence {m.scoreDetail.concurrence})
              </span>
            </Ligne>
          </dl>
          <div className="mt-2 flex flex-wrap gap-1">
            {m.criteresEnv.length ? (
              m.criteresEnv.map((c) => (
                <span key={c} className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-800">
                  <Leaf className="size-3" aria-hidden="true" />
                  {CRITERE_BY_ID[c]?.label ?? c}
                </span>
              ))
            ) : (
              <span className="text-[11px] text-slate-400">Aucun critère environnemental déclaré</span>
            )}
          </div>
          {onAcheteur && (
            <button type="button" onClick={() => onAcheteur(m.acheteur.id)} className="mt-2 text-xs font-medium text-cyan-700 hover:underline">
              Voir la fiche acheteur →
            </button>
          )}
          <div className="mt-2 text-[10px] text-slate-400">Source : {m.source}</div>
        </div>
      )}
    </article>
  );
}

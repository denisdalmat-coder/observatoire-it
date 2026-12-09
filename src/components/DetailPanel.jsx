import { useMemo } from 'react';
import { X, MapPin, CalendarClock, BookUser } from 'lucide-react';
import { TYPE_BY_ID, REGIONS } from '../data/referentiels.js';
import { parAcheteur } from '../lib/metier.js';
import { euroCompact } from '../lib/format.js';
import { TypeIcon } from './ui.jsx';
import MarcheCard from './MarcheCard.jsx';

const ORDRE_STATUT = { sourcing: 0, publication: 1, preparer: 2, veille: 3, echu: 4 };

export default function DetailPanel({ marches, marchesFiche = marches, acheteurActif, onAcheteur, onFiche, regionActive }) {
  const fiche = useMemo(
    () => (acheteurActif ? parAcheteur(marchesFiche.filter((m) => m.acheteur.id === acheteurActif))[0] : null),
    [marchesFiche, acheteurActif],
  );

  const prochains = useMemo(
    () =>
      marches
        .filter((m) => m.statut !== 'echu' && m.statut !== 'veille')
        .sort((a, b) => ORDRE_STATUT[a.statut] - ORDRE_STATUT[b.statut] || b.score - a.score)
        .slice(0, 12),
    [marches],
  );

  if (fiche) {
    const a = fiche.acheteur;
    const actifs = fiche.marches.filter((m) => m.statut !== 'echu');
    return (
      <div className="flex h-full flex-col">
        <div className="border-b border-slate-100 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 rounded-lg bg-navy-900 p-2 text-cyan-300">
                <TypeIcon type={a.type} className="size-5" />
              </span>
              <div>
                <h2 className="text-base leading-tight font-semibold text-slate-900">{a.nom}</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {TYPE_BY_ID[a.type]?.label} · {a.sousType}
                </p>
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                  <MapPin className="size-3" aria-hidden="true" /> {a.ville}
                  {a.dep ? ` (${a.dep})` : ''} · {REGIONS[a.region] ?? 'Région n.d.'}
                </p>
              </div>
            </div>
            <button type="button" onClick={() => onAcheteur(null)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Fermer la fiche">
              <X className="size-4" />
            </button>
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 p-2">
              <dt className="text-[10px] tracking-wide text-slate-500 uppercase">Marchés</dt>
              <dd className="text-sm font-semibold tabular">{fiche.marches.length}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-2">
              <dt className="text-[10px] tracking-wide text-slate-500 uppercase">Montant</dt>
              <dd className="text-sm font-semibold tabular">{euroCompact(fiche.montant)}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-2">
              <dt className="text-[10px] tracking-wide text-slate-500 uppercase">Actifs</dt>
              <dd className="text-sm font-semibold tabular">{actifs.length}</dd>
            </div>
          </dl>
          {onFiche && (
            <button
              type="button"
              onClick={() => onFiche(a.id)}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-300 bg-cyan-50 px-3 py-2 text-xs font-semibold text-cyan-900 hover:bg-cyan-100"
            >
              <BookUser className="size-4" aria-hidden="true" /> Fiche complète et coordonnées
            </button>
          )}
        </div>
        <div className="thin-scroll flex-1 space-y-2 overflow-y-auto p-3">
          {fiche.marches.map((m, i) => (
            <MarcheCard key={m.id} m={m} ouvertParDefaut={i === 0} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-100 p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <CalendarClock className="size-4 text-cyan-600" aria-hidden="true" />
          Opportunités prioritaires
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          {regionActive ? REGIONS[regionActive] : 'France entière'} · fenêtres de sourcing ouvertes ou proches, triées par score. Cliquer un marqueur pour la fiche acheteur.
        </p>
      </div>
      <div className="thin-scroll flex-1 space-y-2 overflow-y-auto p-3">
        {prochains.length ? (
          prochains.map((m) => <MarcheCard key={m.id} m={m} afficherAcheteur onAcheteur={onAcheteur} />)
        ) : (
          <p className="p-4 text-center text-sm text-slate-500">Aucune échéance proche dans la sélection.</p>
        )}
      </div>
    </div>
  );
}

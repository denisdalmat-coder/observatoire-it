import {
  Cloud,
  Network,
  Server,
  Laptop,
  Wrench,
  ShieldCheck,
  Landmark,
  Building,
  HeartPulse,
  ShoppingCart,
  OctagonExclamationPoint,
  Radar,
  Hourglass,
  Eye,
  Archive,
  AppWindow,
} from 'lucide-react';
import { STATUT_BY_ID, TYPE_BY_ID, SEGMENT_BY_ID, CATEGORIES_ENTREPRISE } from '../data/referentiels.js';

export const SEGMENT_ICONES = { cloud: Cloud, reseau: Network, serveurs: Server, postes: Laptop, infogerance: Wrench, cyber: ShieldCheck, logiciels: AppWindow };
export const TYPE_ICONES = { etat: Landmark, collectivite: Building, sante: HeartPulse, centrale: ShoppingCart };
const STATUT_ICONES = { publication: OctagonExclamationPoint, sourcing: Radar, preparer: Hourglass, veille: Eye, echu: Archive };

export function SegmentIcon({ segment, className = 'size-4' }) {
  const Icon = SEGMENT_ICONES[segment] ?? Server;
  return <Icon className={className} aria-hidden="true" />;
}

export function TypeIcon({ type, className = 'size-4' }) {
  const Icon = TYPE_ICONES[type] ?? Building;
  return <Icon className={className} aria-hidden="true" />;
}

/** Statut commercial : couleur de statut + icône + libellé (jamais la couleur seule). */
export function StatutBadge({ statut, compact = false }) {
  const s = STATUT_BY_ID[statut];
  if (!s) return null;
  const Icon = STATUT_ICONES[statut];
  return (
    <span
      title={s.aide}
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap"
      style={{ backgroundColor: s.couleur, color: s.encre }}
    >
      <Icon className="size-3" aria-hidden="true" />
      {compact ? s.label.replace(' imminente', '').replace(' ouvert', '') : s.label}
    </span>
  );
}

export function TypeBadge({ type }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
      <TypeIcon type={type} className="size-3" />
      {TYPE_BY_ID[type]?.court ?? type}
    </span>
  );
}

/** Segment ; `detection` = 'mots' : marché rattaché par les mots de son objet (code CPV d'un autre domaine). */
export function SegmentBadge({ segment, detection }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md bg-cyan-50 px-1.5 py-0.5 text-[11px] font-medium text-cyan-800 ring-1 ring-cyan-200/60"
      title={detection === 'mots' ? 'Déclaré sous un code CPV d’un autre domaine : rattaché à l’informatique par les mots de son objet' : undefined}
    >
      <SegmentIcon segment={segment} className="size-3" />
      {SEGMENT_BY_ID[segment]?.court ?? segment}
      {detection === 'mots' && <span className="font-normal text-cyan-700/80">· mots-clés</span>}
    </span>
  );
}

export function CategorieBadge({ categorie }) {
  const styles = {
    GE: 'bg-slate-100 text-slate-700',
    ETI: 'bg-indigo-50 text-indigo-800',
    PME: 'bg-emerald-50 text-emerald-800',
    ND: 'bg-slate-50 text-slate-500',
  };
  return (
    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${styles[categorie] ?? styles.ND}`} title={CATEGORIES_ENTREPRISE[categorie]}>
      {categorie === 'ND' ? 'n.d.' : categorie}
    </span>
  );
}

export function Carte({ titre, sousTitre, actions, children, className = '' }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white shadow-sm ${className}`}>
      {(titre || actions) && (
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            {titre && <h2 className="text-sm font-semibold text-slate-900">{titre}</h2>}
            {sousTitre && <p className="mt-0.5 text-xs text-slate-500">{sousTitre}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function Segmented({ options, valeur, onChange, taille = 'sm', label }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-slate-100 p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={valeur === o.id}
          onClick={() => onChange(o.id)}
          className={`rounded-md px-2.5 ${taille === 'xs' ? 'py-0.5 text-[11px]' : 'py-1 text-xs'} font-medium transition ${
            valeur === o.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

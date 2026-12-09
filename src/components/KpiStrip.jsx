import { Euro, FileSpreadsheet, CalendarClock, Users, Leaf, Cloud } from 'lucide-react';
import { euroCompact, pct, nombre } from '../lib/format.js';
import { useCompteur } from '../hooks/useCompteur.js';

const entier = (v) => nombre(Math.round(v));

function Tuile({ icon: Icon, label, valeur, format, detail, titre, onClick }) {
  // Les chiffres défilent jusqu'à leur valeur à l'ouverture d'une vue et à chaque changement de filtre
  const v = useCompteur(valeur);
  const Balise = onClick ? 'button' : 'div';
  return (
    <Balise
      {...(onClick ? { type: 'button', onClick } : {})}
      className={`carte-vivante flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-left shadow-sm ${onClick ? 'cursor-pointer' : ''}`}
      title={titre}
    >
      <span className="flex items-center gap-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-cyan-50 text-cyan-700 ring-1 ring-cyan-100">
          <Icon className="size-3.5" aria-hidden="true" />
        </span>
        <span className="text-[11px] leading-tight font-medium text-slate-500">{label}</span>
      </span>
      <span className="text-[22px] leading-none font-semibold tracking-tight text-slate-900 tabular">{format(v)}</span>
      {detail && <span className="text-[11px] leading-tight text-slate-500">{detail}</span>}
    </Balise>
  );
}

export default function KpiStrip({ k, onEcheances }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <Tuile
        icon={Euro}
        label="Volume annuel (HT)"
        valeur={k.montantAnnuel}
        format={(v) => `${euroCompact(v)}/an`}
        detail={k.partAccordsCadres ? `dont ${pct(k.partAccordsCadres)} en plafonds d’accords-cadres` : 'montants ramenés à 12 mois'}
        titre={[
          'Somme des montants ramenés à 12 mois (montant × 12 / durée en mois).',
          `Un marché publié plusieurs fois (groupement de commandes, accord-cadre à plusieurs titulaires) n’est compté qu’une fois${k.declarationsMultiples ? ` (${nombre(k.declarationsMultiples)} lignes concernées)` : ''}.`,
          'Pour un accord-cadre, le montant publié est un plafond : la dépense réelle est souvent inférieure.',
          `Valeur totale sur toute la durée des marchés : ${euroCompact(k.montant)} HT.`,
        ].join(' ')}
      />
      <Tuile icon={FileSpreadsheet} label="Marchés" valeur={k.nombre} format={entier} detail={`${k.sourcingOuvert} en sourcing / publication`} />
      <Tuile
        icon={CalendarClock}
        label="Échéances ≤ 12 mois"
        valeur={k.renouvellements12}
        format={entier}
        detail={euroCompact(k.montantRenouvellements12)}
        onClick={onEcheances}
        titre={onEcheances ? 'Ouvrir le radar des renouvellements' : undefined}
      />
      <Tuile icon={Users} label="Titulaires PME / ETI" valeur={k.partPmeEtiNombre} format={pct} detail={`${pct(k.partPmeEtiMontant)} du montant`} />
      <Tuile icon={Leaf} label="Critère environnemental" valeur={k.partEnv} format={pct} detail="des marchés" />
      <Tuile icon={Cloud} label="Part OpEx (services)" valeur={k.partOpex} format={pct} detail="du montant attribué" />
    </div>
  );
}

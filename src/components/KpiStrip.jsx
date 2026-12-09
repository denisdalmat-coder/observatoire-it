import { Euro, FileSpreadsheet, CalendarClock, Users, Leaf, Cloud } from 'lucide-react';
import { euroCompact, pct, nombre } from '../lib/format.js';

function Tuile({ icon: Icon, label, valeur, detail, titre }) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 shadow-sm" title={titre}>
      <span className="rounded-lg bg-cyan-50 p-1.5 text-cyan-700">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <div className="text-[11px] leading-tight font-medium text-slate-500">{label}</div>
        <div className="text-lg leading-tight font-semibold text-slate-900">{valeur}</div>
        {detail && <div className="text-[11px] leading-tight text-slate-500">{detail}</div>}
      </div>
    </div>
  );
}

export default function KpiStrip({ k }) {
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
      <Tuile
        icon={Euro}
        label="Volume annuel (HT)"
        valeur={`${euroCompact(k.montantAnnuel)}/an`}
        detail={k.partAccordsCadres ? `dont ${pct(k.partAccordsCadres)} en plafonds d’accords-cadres` : 'montants ramenés à 12 mois'}
        titre={[
          'Somme des montants ramenés à 12 mois (montant × 12 / durée en mois).',
          `Un marché publié plusieurs fois (groupement de commandes, accord-cadre à plusieurs titulaires) n’est compté qu’une fois${k.declarationsMultiples ? ` (${nombre(k.declarationsMultiples)} lignes concernées)` : ''}.`,
          'Pour un accord-cadre, le montant publié est un plafond : la dépense réelle est souvent inférieure.',
          `Valeur totale sur toute la durée des marchés : ${euroCompact(k.montant)} HT.`,
        ].join(' ')}
      />
      <Tuile icon={FileSpreadsheet} label="Marchés" valeur={nombre(k.nombre)} detail={`${k.sourcingOuvert} en sourcing / publication`} />
      <Tuile icon={CalendarClock} label="Échéances ≤ 12 mois" valeur={nombre(k.renouvellements12)} detail={euroCompact(k.montantRenouvellements12)} />
      <Tuile icon={Users} label="Titulaires PME / ETI" valeur={pct(k.partPmeEtiNombre)} detail={`${pct(k.partPmeEtiMontant)} du montant`} />
      <Tuile icon={Leaf} label="Critère environnemental" valeur={pct(k.partEnv)} detail="des marchés" />
      <Tuile icon={Cloud} label="Part OpEx (services)" valeur={pct(k.partOpex)} detail="du montant attribué" />
    </div>
  );
}

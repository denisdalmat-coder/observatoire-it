import { useMemo, useState } from 'react';
import { Download, ChevronUp, ChevronDown, ChevronsUpDown, Info } from 'lucide-react';
import { STATUTS, TRANCHES, SOURCING_JOURS } from '../data/referentiels.js';
import { euroCompact, dateFr, relatifJours, isoDate } from '../lib/format.js';
import { noteMontant } from '../lib/metier.js';
import { versCSV, telecharger, COLONNES_RADAR } from '../lib/csv.js';
import { StatutBadge, SegmentBadge, TypeBadge, CategorieBadge } from './ui.jsx';
import MarcheCard from './MarcheCard.jsx';

const TRANCHE_LABEL = Object.fromEntries(TRANCHES.map((t) => [t.id, t.label]));
const ORDRE_STATUT = { publication: 0, sourcing: 1, preparer: 2, veille: 3, echu: 4 };

const COLONNES = [
  { id: 'statut', titre: 'Urgence', tri: (m) => ORDRE_STATUT[m.statut] * 1e6 + m.joursAvantFin },
  { id: 'score', titre: 'Score', tri: (m) => -m.score, aide: 'Score d’opportunité indicatif /100 : valeur (40) + timing (35) + concurrence (25)' },
  { id: 'fin', titre: 'Échéance', tri: (m) => m.fin.getTime() },
  { id: 'sourcing', titre: 'Sourcing J-180', tri: (m) => m.sourcing.getTime() },
  { id: 'acheteur', titre: 'Acheteur', tri: (m) => m.acheteur.nom },
  { id: 'objet', titre: 'Objet', tri: (m) => m.objet },
  { id: 'titulaire', titre: 'Titulaire sortant', tri: (m) => m.titulaire },
  { id: 'montant', titre: 'Montant HT', tri: (m) => -m.montant, droite: true },
];

const PAR_PAGE = 200;

export default function RadarView({ marches, today, onFiche }) {
  const [tri, setTri] = useState({ col: 'statut', asc: true });
  const [statuts, setStatuts] = useState(STATUTS.map((s) => s.id));
  const [ouvert, setOuvert] = useState(null);
  // Affichage progressif : le tableau reste fluide avec des dizaines de milliers de marchés
  const [limite, setLimite] = useState({ cle: null, n: PAR_PAGE });

  const comptes = useMemo(() => {
    const c = {};
    for (const m of marches) c[m.statut] = (c[m.statut] ?? 0) + 1;
    return c;
  }, [marches]);

  const lignes = useMemo(() => {
    const col = COLONNES.find((c) => c.id === tri.col);
    const sel = marches.filter((m) => statuts.includes(m.statut));
    return [...sel].sort((a, b) => {
      const va = col.tri(a);
      const vb = col.tri(b);
      const r = typeof va === 'string' ? va.localeCompare(vb, 'fr') : va - vb;
      return tri.asc ? r : -r;
    });
  }, [marches, tri, statuts]);

  // Revient à la première page quand le tri, les statuts ou la sélection changent
  // (clé stable pendant que les noms se complètent en tâche de fond)
  const cleAffichage = `${tri.col}|${tri.asc}|${statuts.join()}|${lignes.length}`;
  const nAffiches = limite.cle === cleAffichage ? limite.n : PAR_PAGE;
  const visibles = lignes.length > nAffiches ? lignes.slice(0, nAffiches) : lignes;

  const exporter = () => {
    telecharger(versCSV(COLONNES_RADAR, lignes), `radar-renouvellements-it_${isoDate(today)}.csv`);
  };

  const basculerStatut = (id) => setStatuts((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrer par urgence">
          {STATUTS.map((s) => {
            const actif = statuts.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => basculerStatut(s.id)}
                aria-pressed={actif}
                title={s.aide}
                className={`flex items-center gap-1.5 rounded-full border px-1 py-0.5 pr-2.5 text-xs transition ${actif ? 'border-slate-300 bg-white' : 'border-transparent bg-slate-100 opacity-50'}`}
              >
                <StatutBadge statut={s.id} />
                <span className="text-slate-600 tabular">{comptes[s.id] ?? 0}</span>
              </button>
            );
          })}
        </div>
        <button type="button" onClick={exporter} className="flex items-center gap-2 rounded-lg bg-navy-900 px-3 py-2 text-xs font-semibold text-white hover:bg-navy-800">
          <Download className="size-4" aria-hidden="true" />
          Exporter CSV ({lignes.length})
        </button>
      </div>

      <p className="flex items-start gap-2 px-1 text-[11px] leading-snug text-slate-500">
        <Info className="mt-0.5 size-3.5 shrink-0 text-cyan-600" aria-hidden="true" />
        Échéance = date de notification + durée. Publication estimée = échéance − délai de procédure (1 mois en dispense, 4 en MAPA, 9 en procédure formalisée, 12 au-delà de 10 M€ ou en négociation/dialogue, 3 pour un marché subséquent). La
        fenêtre de sourcing s’ouvre J-{SOURCING_JOURS} avant la publication estimée.
      </p>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="thin-scroll max-h-[calc(100vh-330px)] min-h-[300px] overflow-auto">
          <table className="w-full min-w-[1100px] text-left text-xs tabular">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] text-slate-500 shadow-[0_1px_0_#e2e8f0]">
              <tr>
                {COLONNES.map((c) => (
                  <th key={c.id} scope="col" className={`px-3 py-2 font-medium ${c.droite ? 'text-right' : ''}`} title={c.aide} aria-sort={tri.col === c.id ? (tri.asc ? 'ascending' : 'descending') : 'none'}>
                    <button
                      type="button"
                      onClick={() => setTri((t) => ({ col: c.id, asc: t.col === c.id ? !t.asc : true }))}
                      className={`inline-flex items-center gap-1 hover:text-slate-900 ${tri.col === c.id ? 'text-slate-900' : ''}`}
                    >
                      {c.titre}
                      {tri.col === c.id ? tri.asc ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" /> : <ChevronsUpDown className="size-3 opacity-40" />}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibles.map((m) => (
                <FragmentLigne key={m.id} m={m} ouvert={ouvert === m.id} onToggle={() => setOuvert((o) => (o === m.id ? null : m.id))} onFiche={onFiche} />
              ))}
              {visibles.length < lignes.length && (
                <tr>
                  <td colSpan={COLONNES.length} className="px-3 py-3 text-center">
                    <button
                      type="button"
                      onClick={() => setLimite({ cle: cleAffichage, n: nAffiches + PAR_PAGE })}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-cyan-400 hover:text-cyan-800"
                    >
                      Afficher {Math.min(PAR_PAGE, lignes.length - visibles.length)} de plus
                    </button>
                    <span className="ml-2 text-[11px] text-slate-400">
                      {visibles.length.toLocaleString('fr-FR')} affichés sur {lignes.length.toLocaleString('fr-FR')} · l’export CSV contient tout
                    </span>
                  </td>
                </tr>
              )}
              {!lignes.length && (
                <tr>
                  <td colSpan={COLONNES.length} className="p-10 text-center text-sm text-slate-500">
                    Aucun marché ne correspond aux filtres.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function FragmentLigne({ m, ouvert, onToggle, onFiche }) {
  return (
    <>
      <tr onClick={onToggle} className={`cursor-pointer border-b border-slate-100 align-top hover:bg-cyan-50/40 ${ouvert ? 'bg-cyan-50/60' : ''}`}>
        <td className="px-3 py-2.5">
          <StatutBadge statut={m.statut} />
        </td>
        <td className="px-3 py-2.5">
          <div className="flex items-center gap-2">
            <div className="h-1.5 w-10 rounded-full bg-slate-100">
              <div className="h-1.5 rounded-full bg-[#257de0]" style={{ width: `${m.score}%` }} />
            </div>
            <span className="font-semibold text-slate-800">{m.score}</span>
          </div>
        </td>
        <td className="px-3 py-2.5 whitespace-nowrap">
          <div className="font-medium text-slate-800">{dateFr(m.fin)}</div>
          <div className="text-[11px] text-slate-400">{relatifJours(m.joursAvantFin)}</div>
        </td>
        <td className="px-3 py-2.5 whitespace-nowrap">
          <div className="text-slate-700">{dateFr(m.sourcing)}</div>
          <div className="text-[11px] text-slate-400">publi. ~{dateFr(m.publication)}</div>
        </td>
        <td className="max-w-[220px] px-3 py-2.5">
          {onFiche ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFiche(m.acheteur.id);
              }}
              title="Ouvrir la fiche de l’acheteur (coordonnées, marchés, avis)"
              className="text-left font-medium text-slate-800 hover:text-cyan-800 hover:underline"
            >
              {m.acheteur.nom}
            </button>
          ) : (
            <div className="font-medium text-slate-800">{m.acheteur.nom}</div>
          )}
          <div className="mt-0.5">
            <TypeBadge type={m.acheteur.type} />
          </div>
        </td>
        <td className="max-w-[320px] px-3 py-2.5">
          <div className="text-slate-800">{m.objet}</div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <SegmentBadge segment={m.segment} detection={m.detection} />
            <span className="text-[11px] text-slate-400">{TRANCHE_LABEL[m.tranche]}</span>
          </div>
        </td>
        <td className="max-w-[180px] px-3 py-2.5">
          <span className="text-slate-700">{m.titulaire}</span> <CategorieBadge categorie={m.categorieTitulaire} />
        </td>
        <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap text-slate-900" title={noteMontant(m) || undefined}>
          {m.nature === 'AC' && <span className="text-[11px] font-normal text-slate-500">max. </span>}
          {euroCompact(m.montant)}
          {m.declarations > 1 && <div className="text-[11px] font-normal text-slate-500">publié {m.declarations} fois</div>}
        </td>
      </tr>
      {ouvert && (
        <tr className="border-b border-slate-200 bg-slate-50/70">
          <td colSpan={COLONNES.length} className="px-3 py-3">
            <div className="max-w-3xl">
              <MarcheCard m={m} ouvertParDefaut afficherAcheteur />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

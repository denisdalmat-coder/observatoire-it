import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ChevronUp, ChevronDown, ChevronsUpDown, Info, Phone, Mail, Globe, Megaphone, BookUser, LoaderCircle, Square, MapPin } from 'lucide-react';
import { syntheseAcheteurs } from '../lib/metier.js';
import { coordonneesAnnuaire, coordonneesConnues, annuaireCherche, fusionner } from '../lib/coordonnees.js';
import { versCSV, telecharger, COLONNES_ACHETEURS } from '../lib/csv.js';
import { euroCompact, dateFr, relatifJours, isoDate, nombre } from '../lib/format.js';
import { StatutBadge, TypeBadge, CategorieBadge } from './ui.jsx';

const COLONNES = [
  { id: 'acheteur', titre: 'Acheteur', tri: (s) => s.acheteur.nom },
  { id: 'actifs', titre: 'Marchés en cours', tri: (s) => -s.actifs * 1e4 - s.nombre, droite: true },
  { id: 'volume', titre: 'Volume annuel', tri: (s) => -s.montantAnnuel, droite: true, aide: 'Somme des montants ramenés à 12 mois (plafonds pour les accords-cadres)' },
  { id: 'echeance', titre: 'Prochaine échéance', tri: (s) => s.prochain?.fin.getTime() ?? Infinity },
  { id: 'titulaire', titre: 'Titulaire principal', tri: (s) => s.titulairePrincipal?.titulaire ?? '' },
  { id: 'contact', titre: 'Coordonnées', aide: 'Connues sur ce poste : téléphone, courriel, site, profil d’acheteur' },
];

const PAR_PAGE = 100;

function Pastille({ icon: Icon, ok, titre }) {
  return (
    <span title={titre} className={`inline-flex size-6 items-center justify-center rounded-md ${ok ? 'bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200' : 'text-slate-300'}`}>
      <Icon className="size-3.5" aria-hidden="true" />
      <span className="sr-only">{titre}</span>
    </span>
  );
}

export default function AcheteursView({ marches, today, onFiche }) {
  const [tri, setTri] = useState({ col: 'volume', asc: true });
  const [limite, setLimite] = useState({ cle: null, n: PAR_PAGE });
  // Recherche groupée dans l'annuaire : { fait, total } pendant, { erreur } en cas d'échec
  const [complement, setComplement] = useState(null);
  const [version, setVersion] = useState(0);
  const ctrl = useRef(null);
  useEffect(() => () => ctrl.current?.abort(), []);

  const synthese = useMemo(() => syntheseAcheteurs(marches), [marches]);
  const lignes = useMemo(() => {
    const col = COLONNES.find((c) => c.id === tri.col);
    return [...synthese].sort((a, b) => {
      const va = col.tri(a);
      const vb = col.tri(b);
      const r = typeof va === 'string' ? va.localeCompare(vb, 'fr') : va - vb;
      return tri.asc ? r : -r;
    });
  }, [synthese, tri]);

  const cleAffichage = `${tri.col}|${tri.asc}|${lignes.length}`;
  const nAffiches = limite.cle === cleAffichage ? limite.n : PAR_PAGE;
  const visibles = lignes.length > nAffiches ? lignes.slice(0, nAffiches) : lignes;

  // version : relit le cache après une recherche groupée
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const avecSiren = useMemo(() => synthese.filter((s) => s.acheteur.siren), [synthese, version]);
  const aChercher = avecSiren.filter((s) => !annuaireCherche(s.acheteur.siren));
  const enCours = complement && complement.total != null && !complement.fini;

  const completer = async () => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    // Les plus gros acheteurs d'abord : utile même si l'on arrête en route
    const liste = [...aChercher].sort((a, b) => b.montantAnnuel - a.montantAnnuel).map((s) => ({ siren: s.acheteur.siren, siret: s.acheteur.siret, nom: s.acheteur.nom }));
    setComplement({ fait: 0, total: liste.length });
    try {
      await coordonneesAnnuaire(liste, {
        signal: c.signal,
        onProgression: (fait, total) => {
          setComplement({ fait, total });
          setVersion((v) => v + 1);
        },
      });
      setComplement({ fait: liste.length, total: liste.length, fini: true });
    } catch (e) {
      setComplement(e.name === 'AbortError' ? null : { erreur: /fetch|network/i.test(e.message) ? 'annuaire injoignable (accès internet ou proxy ?)' : e.message });
    }
    setVersion((v) => v + 1);
  };

  const exporter = () => {
    const donnees = lignes.map((s) => ({ s, c: fusionner(coordonneesConnues(s.acheteur.siren)) }));
    telecharger(versCSV(COLONNES_ACHETEURS, donnees), `acheteurs-it_${isoDate(today)}.csv`);
  };

  const actifs = synthese.filter((s) => s.actifs > 0).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="text-sm text-slate-700">
          <strong className="text-slate-900 tabular">{nombre(synthese.length)}</strong> acheteurs · <span className="tabular">{nombre(actifs)}</span> avec au moins un marché en cours
          {avecSiren.length > 0 && (
            <span className="text-slate-500">
              {' '}
              · coordonnées cherchées pour <span className="tabular">{nombre(avecSiren.length - aChercher.length)}</span> / <span className="tabular">{nombre(avecSiren.length)}</span>
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {enCours ? (
            <button
              type="button"
              onClick={() => ctrl.current?.abort()}
              className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LoaderCircle className="size-4 animate-spin text-cyan-600" aria-hidden="true" />
              <span className="tabular">
                Annuaire {nombre(complement.fait)} / {nombre(complement.total)}
              </span>
              <Square className="size-3 fill-current" aria-hidden="true" /> Arrêter
            </button>
          ) : (
            aChercher.length > 0 && (
              <button
                type="button"
                onClick={completer}
                title="Interroge l’Annuaire de l’administration (Service-Public) par lots de 50 : adresse, téléphone, courriel et site des organismes. Résultats mémorisés 30 jours sur ce poste."
                className="flex items-center gap-2 rounded-lg border border-cyan-300 bg-cyan-50 px-3 py-2 text-xs font-semibold text-cyan-900 hover:bg-cyan-100"
              >
                <BookUser className="size-4" aria-hidden="true" />
                Compléter les coordonnées ({nombre(aChercher.length)})
              </button>
            )
          )}
          <button type="button" onClick={exporter} className="flex items-center gap-2 rounded-lg bg-navy-900 px-3 py-2 text-xs font-semibold text-white hover:bg-navy-800">
            <Download className="size-4" aria-hidden="true" />
            Exporter CSV ({nombre(lignes.length)})
          </button>
        </div>
      </div>

      {complement?.erreur && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">Coordonnées : {complement.erreur}. Celles déjà trouvées sont conservées.</p>}

      <p className="flex items-start gap-2 px-1 text-[11px] leading-snug text-slate-500">
        <Info className="mt-0.5 size-3.5 shrink-0 text-cyan-600" aria-hidden="true" />
        Cliquer sur un acheteur ouvre sa fiche : coordonnées, activité informatique, marchés et avis BOAMP récents. L’Annuaire de l’administration couvre les mairies, départements, régions,
        intercommunalités et services de l’État ; pour les hôpitaux, syndicats et établissements publics, la fiche donne le siège et le profil d’acheteur trouvé dans les avis BOAMP. Seules les
        coordonnées des organismes sont reprises, jamais celles des agents.
      </p>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="thin-scroll max-h-[calc(100vh-330px)] min-h-[300px] overflow-auto">
          <table className="w-full min-w-[980px] text-left text-xs tabular">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] text-slate-500 shadow-[0_1px_0_#e2e8f0]">
              <tr>
                {COLONNES.map((c) => (
                  <th
                    key={c.id}
                    scope="col"
                    className={`px-3 py-2 font-medium ${c.droite ? 'text-right' : ''}`}
                    title={c.aide}
                    aria-sort={c.tri ? (tri.col === c.id ? (tri.asc ? 'ascending' : 'descending') : 'none') : undefined}
                  >
                    {c.tri ? (
                      <button
                        type="button"
                        onClick={() => setTri((t) => ({ col: c.id, asc: t.col === c.id ? !t.asc : true }))}
                        className={`inline-flex items-center gap-1 hover:text-slate-900 ${tri.col === c.id ? 'text-slate-900' : ''}`}
                      >
                        {c.titre}
                        {tri.col === c.id ? tri.asc ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" /> : <ChevronsUpDown className="size-3 opacity-40" />}
                      </button>
                    ) : (
                      c.titre
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibles.map((s) => (
                <Ligne key={s.acheteur.id} s={s} onFiche={onFiche} />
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
                      {nombre(visibles.length)} affichés sur {nombre(lignes.length)} · l’export CSV contient tout
                    </span>
                  </td>
                </tr>
              )}
              {!lignes.length && (
                <tr>
                  <td colSpan={COLONNES.length} className="p-10 text-center text-sm text-slate-500">
                    Aucun acheteur ne correspond aux filtres.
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

function Ligne({ s, onFiche }) {
  const a = s.acheteur;
  const { annuaire, boamp } = coordonneesConnues(a.siren);
  const cherche = a.siren && annuaireCherche(a.siren);
  const p = s.prochain;
  return (
    <tr onClick={() => onFiche(a.id)} className="cursor-pointer border-b border-slate-100 align-top hover:bg-cyan-50/40">
      <td className="max-w-[300px] px-3 py-2.5">
        <button type="button" onClick={(e) => {
            e.stopPropagation();
            onFiche(a.id);
          }} className="text-left font-medium text-slate-800 hover:text-cyan-800 hover:underline">
          {a.nom}
        </button>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
          <TypeBadge type={a.type} />
          <span className="inline-flex items-center gap-0.5">
            <MapPin className="size-3" aria-hidden="true" /> {a.ville}
            {a.dep ? ` (${a.dep})` : ''}
          </span>
        </div>
      </td>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        <span className="font-semibold text-slate-900">{s.actifs}</span>
        <span className="text-slate-400"> / {s.nombre}</span>
      </td>
      <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap text-slate-900">{euroCompact(s.montantAnnuel)}/an</td>
      <td className="px-3 py-2.5">
        {p ? (
          <>
            <div className="flex items-center gap-2 whitespace-nowrap">
              <StatutBadge statut={p.statut} compact />
              <span className="font-medium text-slate-800">{dateFr(p.fin)}</span>
              <span className="text-[11px] text-slate-400">{relatifJours(p.joursAvantFin)}</span>
            </div>
            <div className="mt-0.5 line-clamp-1 max-w-[280px] text-[11px] text-slate-500" title={p.objet}>
              {p.objet}
            </div>
          </>
        ) : (
          <span className="text-slate-400">Aucun marché en cours</span>
        )}
      </td>
      <td className="max-w-[200px] px-3 py-2.5">
        {s.titulairePrincipal && (
          <>
            <span className="text-slate-700">{s.titulairePrincipal.titulaire}</span> <CategorieBadge categorie={s.titulairePrincipal.categorie} />
          </>
        )}
      </td>
      <td className="px-3 py-2.5 whitespace-nowrap">
        {!a.siren ? (
          <span className="text-[11px] text-slate-400" title="Acheteur du jeu de démonstration">
            démo
          </span>
        ) : (
          <div className="flex items-center gap-0.5">
            <Pastille icon={Phone} ok={!!annuaire?.telephone} titre={annuaire?.telephone ? `Tél. ${annuaire.telephone}` : 'Téléphone non connu'} />
            <Pastille icon={Mail} ok={!!annuaire?.courriel} titre={annuaire?.courriel ?? 'Courriel non connu'} />
            <Pastille icon={Globe} ok={!!(annuaire?.site || boamp?.site)} titre={annuaire?.site || boamp?.site || 'Site non connu'} />
            <Pastille icon={Megaphone} ok={!!boamp?.profil} titre={boamp?.profil ? `Profil d’acheteur : ${boamp.profil}` : 'Profil d’acheteur : ouvrir la fiche pour le chercher'} />
            {!cherche && <span className="ml-1 text-[10px] text-slate-400">à compléter</span>}
          </div>
        )}
      </td>
    </tr>
  );
}

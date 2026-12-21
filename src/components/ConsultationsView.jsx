import { useEffect, useMemo, useState } from 'react';
import { Download, ExternalLink, Info, LoaderCircle, TriangleExclamationPoint, Megaphone, CalendarClock, Landmark } from 'lucide-react';
import { REGIONS } from '../data/referentiels.js';
import { dateFr, isoDate, nombre, normaliser, relatifJours } from '../lib/format.js';
import { lireConsultations } from '../lib/partage.js';
import { versCSV, telecharger } from '../lib/csv.js';
import { SegmentBadge, Segmented } from './ui.jsx';

const enDate = (s) => (s ? new Date(`${s}T00:00:00Z`) : null);
const jours = (s, today) => (s ? Math.round((enDate(s) - today) / 86400000) : null);
const PAR_PAGE = 150;

const ECHEANCES = [
  { id: 'toutes', label: 'Toutes' },
  { id: '7', label: '≤ 7 jours' },
  { id: '30', label: '≤ 30 jours' },
];

const COLONNES_AVIS = [
  { titre: 'Date limite', valeur: (a) => a.dateLimite ?? '' },
  { titre: 'Acheteur', valeur: (a) => a.acheteur },
  { titre: 'Département', valeur: (a) => a.dep ?? (a.deps ?? []).join(' ') },
  { titre: 'Objet', valeur: (a) => a.objet },
  { titre: 'Segment', valeur: (a) => a.segment },
  { titre: 'Nature', valeur: (a) => a.nature ?? '' },
  { titre: 'Procédure', valeur: (a) => a.procedure ?? '' },
  { titre: 'Périmètre', valeur: (a) => a.perimetre ?? '' },
  { titre: 'Source', valeur: (a) => a.source },
  { titre: 'Publication', valeur: (a) => a.datePublication ?? '' },
  { titre: 'Lien', valeur: (a) => a.url },
];
const COLONNES_PROJETS = [
  { titre: 'Publication prévue', valeur: (p) => p.datePublication ?? '' },
  { titre: 'Remise des offres visée', valeur: (p) => p.dateLimite ?? '' },
  { titre: 'Acheteur', valeur: (p) => p.acheteur },
  { titre: 'SIREN', valeur: (p) => p.acheteurSiren ?? '' },
  { titre: 'Objet', valeur: (p) => p.objet },
  { titre: 'Description', valeur: (p) => p.description ?? '' },
  { titre: 'Segment', valeur: (p) => p.segment },
  { titre: 'Montant estimé', valeur: (p) => p.montant ?? '' },
  { titre: 'Durée (mois)', valeur: (p) => p.dureeMois ?? '' },
  { titre: 'Procédure', valeur: (p) => p.procedure ?? '' },
  { titre: 'Lien', valeur: (p) => p.url },
];

/**
 * Consultations en cours : appels d'offres informatiques ouverts (BOAMP, TED) et projets d'achat de l'État,
 * publiés chaque nuit dans consultations.json. Filtrés par la recherche, la région et les segments du panneau.
 */
export default function ConsultationsView({ filtres, geo, today, acheteursConnus, onFiche, onCompte }) {
  const [etat, setEtat] = useState({ statut: 'chargement' });
  const [vue, setVue] = useState('avis');
  const [sources, setSources] = useState(['BOAMP', 'TED']);
  const [echeance, setEcheance] = useState('toutes');
  const [limite, setLimite] = useState(PAR_PAGE);

  useEffect(() => {
    const ctrl = new AbortController();
    lireConsultations(ctrl.signal)
      .then((d) => setEtat(d ? { statut: 'ok', d } : { statut: 'absent' }))
      .catch((e) => e.name !== 'AbortError' && setEtat({ statut: 'erreur', message: e.message }));
    return () => ctrl.abort();
  }, []);

  const jour = isoDate(today);
  const regionDe = (x) => [x.dep, ...(x.deps ?? [])].filter(Boolean).map((d) => geo?.depVersRegion.get(d));
  const garder = (x) => {
    if (filtres.segments.length && !filtres.segments.includes(x.segment)) return false;
    if (filtres.region && !regionDe(x).includes(filtres.region)) return false;
    if (filtres.recherche) {
      const q = normaliser(filtres.recherche);
      if (!normaliser(`${x.objet} ${x.acheteur} ${x.description ?? ''} ${x.dep ?? ''}`).includes(q)) return false;
    }
    return true;
  };

  const avis = useMemo(() => {
    if (etat.statut !== 'ok') return [];
    return (etat.d.avis ?? []).filter((a) => !a.dateLimite || a.dateLimite >= jour).filter(garder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etat, jour, filtres, geo]);
  const projets = useMemo(() => {
    if (etat.statut !== 'ok') return [];
    const depuis = isoDate(new Date(today.getTime() - 30 * 86400000));
    return (etat.d.projets ?? []).filter((p) => !p.datePublication || p.datePublication >= depuis).filter(garder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etat, today, filtres, geo]);

  const avisVisibles = useMemo(() => {
    const max = echeance === 'toutes' ? null : Number(echeance);
    return avis.filter((a) => sources.includes(a.source) && (max == null || (a.dateLimite && jours(a.dateLimite, today) <= max)));
  }, [avis, sources, echeance, today]);
  const lignes = vue === 'avis' ? avisVisibles : projets;
  const visibles = lignes.slice(0, limite);

  // Badge de la navigation : avis ouverts de la sélection
  useEffect(() => {
    if (etat.statut === 'ok') onCompte?.(avis.length);
  }, [avis.length, etat.statut, onCompte]);

  const parSource = useMemo(() => {
    const c = { BOAMP: 0, TED: 0 };
    for (const a of avis) c[a.source] = (c[a.source] ?? 0) + 1;
    return c;
  }, [avis]);
  const sous7 = avis.filter((a) => a.dateLimite && jours(a.dateLimite, today) <= 7).length;

  if (etat.statut === 'chargement')
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin" /> Chargement des consultations…
      </div>
    );
  if (etat.statut !== 'ok')
    return (
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        <Info className="mt-0.5 size-4 shrink-0 text-cyan-600" aria-hidden="true" />
        <p>
          {etat.statut === 'erreur' ? `Consultations indisponibles pour l’instant (${etat.message}).` : 'Les consultations en cours sont publiées chaque nuit avec les données partagées du site.'} Elles
          s’affichent sur le site publié (pas à l’ouverture du fichier hors ligne) : appels d’offres informatiques du BOAMP et de TED dont la date limite n’est pas passée, et projets
          d’achat annoncés par l’État.
        </p>
      </div>
    );

  const s = etat.d.sources ?? {};
  const exporter = () =>
    vue === 'avis'
      ? telecharger(versCSV(COLONNES_AVIS, avisVisibles), `consultations-it-ouvertes_${jour}.csv`)
      : telecharger(versCSV(COLONNES_PROJETS, projets), `projets-achat-etat-it_${jour}.csv`);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Chiffre icon={Megaphone} valeur={nombre(avis.length)} libelle="appels d’offres ouverts" detail={`${nombre(parSource.BOAMP)} BOAMP · ${nombre(parSource.TED)} TED seulement`} />
        <Chiffre icon={CalendarClock} valeur={nombre(sous7)} libelle="clôturent sous 7 jours" detail="date limite de remise des offres" />
        <Chiffre icon={Landmark} valeur={nombre(projets.length)} libelle="projets d’achat de l’État" detail="annoncés avant publication" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Liste affichée"
            valeur={vue}
            onChange={(v) => {
              setVue(v);
              setLimite(PAR_PAGE);
            }}
            options={[
              { id: 'avis', label: `Appels d’offres (${nombre(avisVisibles.length)})` },
              { id: 'projets', label: `Projets de l’État (${nombre(projets.length)})` },
            ]}
          />
          {vue === 'avis' && (
            <>
              <div className="flex items-center gap-1.5" role="group" aria-label="Sources">
                {['BOAMP', 'TED'].map((src) => {
                  const actif = sources.includes(src);
                  return (
                    <button
                      key={src}
                      type="button"
                      aria-pressed={actif}
                      onClick={() => setSources((l) => (actif ? l.filter((x) => x !== src) : [...l, src]))}
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${actif ? 'border-cyan-300 bg-cyan-50 text-cyan-900' : 'border-slate-200 bg-slate-50 text-slate-400'}`}
                      title={src === 'TED' ? 'Avis européens absents du BOAMP (les autres sont fusionnés avec leur avis BOAMP)' : 'Bulletin officiel des annonces des marchés publics'}
                    >
                      {src} <span className="tabular opacity-70">{nombre(parSource[src] ?? 0)}</span>
                    </button>
                  );
                })}
              </div>
              <select value={echeance} onChange={(e) => setEcheance(e.target.value)} aria-label="Date limite" className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700">
                {ECHEANCES.map((e) => (
                  <option key={e.id} value={e.id}>
                    Date limite : {e.label}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
        <button type="button" onClick={exporter} className="flex items-center gap-2 rounded-lg bg-navy-900 px-3 py-2 text-xs font-semibold text-white hover:bg-navy-800">
          <Download className="size-4" aria-hidden="true" />
          Exporter CSV ({nombre(lignes.length)})
        </button>
      </div>

      <p className="flex items-start gap-2 px-1 text-[11px] leading-snug text-slate-500">
        <Info className="mt-0.5 size-3.5 shrink-0 text-cyan-600" aria-hidden="true" />
        <span>
          Relevé du {dateFr(new Date(etat.d.generee))} : avis de marché informatiques dont la date limite n’est pas passée (BOAMP, et TED pour les avis européens absents du BOAMP), et
          projets d’achat de l’État dont la publication est prévue (ou passée depuis moins d’un mois). La recherche, la région et les segments du panneau s’appliquent.
          {['boamp', 'ted', 'projets']
            .filter((k) => s[k] && !s[k].ok)
            .map((k) => (
              <span key={k} className="ml-1 inline-flex items-center gap-1 text-amber-800">
                <TriangleExclamationPoint className="size-3" /> {k === 'boamp' ? 'BOAMP' : k === 'ted' ? 'TED' : 'Projets d’achat'} injoignable cette nuit.
              </span>
            ))}
        </span>
      </p>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="thin-scroll max-h-[calc(100vh-330px)] min-h-[300px] overflow-auto">
          <table className="w-full min-w-[960px] text-left text-xs tabular">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] text-slate-500 shadow-[0_1px_0_#e2e8f0]">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  {vue === 'avis' ? 'Date limite' : 'Publication prévue'}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Acheteur
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Objet
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {vue === 'avis' ? 'Procédure' : 'Montant estimé'}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Avis
                </th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((x) => (
                <Ligne key={x.id} x={x} vue={vue} today={today} geo={geo} acheteursConnus={acheteursConnus} onFiche={onFiche} />
              ))}
              {visibles.length < lignes.length && (
                <tr>
                  <td colSpan={5} className="px-3 py-3 text-center">
                    <button
                      type="button"
                      onClick={() => setLimite((n) => n + PAR_PAGE)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-cyan-400 hover:text-cyan-800"
                    >
                      Afficher {Math.min(PAR_PAGE, lignes.length - visibles.length)} de plus
                    </button>
                  </td>
                </tr>
              )}
              {!lignes.length && (
                <tr>
                  <td colSpan={5} className="p-10 text-center text-sm text-slate-500">
                    Aucune consultation ne correspond aux filtres.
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

function Chiffre({ icon: Icon, valeur, libelle, detail }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-cyan-50 text-cyan-700 ring-1 ring-cyan-100">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[13px] text-slate-600">
          <strong className="text-xl font-semibold text-slate-900 tabular">{valeur}</strong> {libelle}
        </p>
        <p className="truncate text-[11px] text-slate-500">{detail}</p>
      </div>
    </div>
  );
}

function Ligne({ x, vue, today, geo, acheteursConnus, onFiche }) {
  const date = vue === 'avis' ? x.dateLimite : x.datePublication;
  const j = jours(date, today);
  const urgent = vue === 'avis' && j != null && j <= 7;
  const lieu = x.dep ? `${geo?.nomsDep.get(x.dep) ?? x.ville ?? ''} (${x.dep})` : x.deps?.length >= 90 ? 'France entière' : x.deps?.length ? `${x.deps.length} départements` : (x.ville ?? 'Lieu non précisé');
  const region = x.dep && geo ? REGIONS[geo.depVersRegion.get(x.dep)] : null;
  // Acheteur déjà présent dans les marchés : sa fiche (marchés en cours, titulaires sortants, coordonnées)
  const idConnu = (x.acheteurSiren && acheteursConnus.has(x.acheteurSiren) && x.acheteurSiren) || acheteursConnus.get(normaliser(x.acheteur ?? ''));
  return (
    <tr className="border-b border-slate-100 align-top hover:bg-cyan-50/40">
      <td className="px-3 py-2.5 whitespace-nowrap">
        <div className={`font-medium ${urgent ? 'text-red-700' : 'text-slate-800'}`}>{date ? dateFr(enDate(date)) : '—'}</div>
        {j != null && <div className={`text-[11px] ${urgent ? 'font-semibold text-red-700' : 'text-slate-400'}`}>{relatifJours(j)}</div>}
      </td>
      <td className="max-w-[230px] px-3 py-2.5">
        {idConnu && onFiche ? (
          <button type="button" onClick={() => onFiche(idConnu)} title="Ouvrir la fiche de l’acheteur (marchés en cours, titulaires, coordonnées)" className="text-left font-medium text-slate-800 hover:text-cyan-800 hover:underline">
            {x.acheteur}
          </button>
        ) : (
          <div className="font-medium text-slate-800">{x.acheteur}</div>
        )}
        <div className="mt-0.5 text-[11px] text-slate-500" title={region ?? undefined}>
          {lieu}
        </div>
      </td>
      <td className="max-w-[420px] px-3 py-2.5">
        <div className="text-slate-800" title={x.description}>
          {x.objet}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <SegmentBadge segment={x.segment} />
          {x.nature && <span className="text-[11px] text-slate-400">{x.nature}</span>}
          {x.perimetre && <span className="text-[11px] text-slate-400">· {x.perimetre}</span>}
        </div>
      </td>
      <td className="max-w-[180px] px-3 py-2.5 text-slate-600">
        {vue === 'avis' ? (
          x.procedure ?? '—'
        ) : (
          <>
            <div className="font-medium text-slate-800">{x.montant ?? '—'}</div>
            {x.dureeMois ? <div className="text-[11px] text-slate-400">{x.dureeMois} mois</div> : null}
            {x.procedure && <div className="text-[11px] text-slate-400">{x.procedure}</div>}
          </>
        )}
      </td>
      <td className="px-3 py-2.5 whitespace-nowrap">
        <a href={x.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-cyan-700 hover:underline">
          {x.source === 'Projet État' ? 'Projet' : x.source} <ExternalLink className="size-3" />
        </a>
        {x.urlTed && (
          <a href={x.urlTed} target="_blank" rel="noreferrer" className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 hover:text-cyan-700 hover:underline">
            TED <ExternalLink className="size-2.5" />
          </a>
        )}
      </td>
    </tr>
  );
}

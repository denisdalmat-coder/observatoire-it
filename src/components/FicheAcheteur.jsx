import { useEffect, useMemo, useRef, useState } from 'react';
import { X, MapPin, Phone, Mail, Globe, ExternalLink, Copy, Check, Download, LoaderCircle, Megaphone, Users, CalendarClock, Map as MapIcon, Landmark, Info } from 'lucide-react';
import { TYPE_BY_ID, REGIONS, SEGMENT_BY_ID } from '../data/referentiels.js';
import { syntheseAcheteurs } from '../lib/metier.js';
import { coordonneesAnnuaire, avisBoamp, organisme, fusionner, pageAnnuaireEntreprises } from '../lib/coordonnees.js';
import { versCSV, telecharger, COLONNES_RADAR } from '../lib/csv.js';
import { euroCompact, dateFr, relatifJours, pct, isoDate, nombre } from '../lib/format.js';
import { TypeIcon, CategorieBadge, SegmentIcon } from './ui.jsx';
import MarcheCard from './MarcheCard.jsx';

const lien = 'inline-flex items-center gap-1 text-cyan-800 hover:underline break-all';

function Section({ icon: Icon, titre, droite, children }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Icon className="size-4 text-cyan-600" aria-hidden="true" /> {titre}
        </h3>
        {droite}
      </div>
      {children}
    </section>
  );
}

function Champ({ icon: Icon, label, children, source }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
      <div className="min-w-0">
        <div className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{label}</div>
        <div className="text-sm text-slate-800">{children ?? <span className="text-slate-400">non trouvé</span>}</div>
        {source && <div className="text-[10px] text-slate-400">{source}</div>}
      </div>
    </div>
  );
}

/** Suit une requête asynchrone : { etat: 'chargement' | 'ok' | 'erreur' | 'sans', v, message } */
function useDonnee(charger, cle) {
  const [etat, setEtat] = useState({ etat: 'chargement' });
  useEffect(() => {
    if (!cle) {
      setEtat({ etat: 'sans' });
      return undefined;
    }
    const ctrl = new AbortController();
    setEtat({ etat: 'chargement' });
    charger(ctrl.signal)
      .then((v) => setEtat({ etat: 'ok', v }))
      .catch((e) => e.name !== 'AbortError' && setEtat({ etat: 'erreur', message: /fetch|network/i.test(e.message) ? 'source injoignable (accès internet ou proxy ?)' : e.message }));
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle]);
  return etat;
}

export default function FicheAcheteur({ id, marches, today, onClose, onVoirCarte }) {
  const s = useMemo(() => syntheseAcheteurs(marches.filter((m) => m.acheteur.id === id))[0] ?? null, [marches, id]);
  const a = s?.acheteur;
  const siren = a?.siren ?? null;
  const panneau = useRef(null);
  const [copie, setCopie] = useState(false);
  const [voirEchus, setVoirEchus] = useState(false);

  const annuaire = useDonnee((signal) => coordonneesAnnuaire([{ siren, siret: a?.siret, nom: a?.nom }], { signal }).then((r) => r.get(siren) ?? null), siren);
  const boamp = useDonnee((signal) => avisBoamp(siren, signal), siren);
  const entreprise = useDonnee((signal) => organisme(siren, signal), siren);

  // Échap ferme la fiche ; le focus va au panneau à l'ouverture et à chaque changement d'acheteur
  const fermer = useRef(onClose);
  fermer.current = onClose;
  useEffect(() => {
    const touche = (e) => e.key === 'Escape' && fermer.current();
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, []);
  useEffect(() => {
    panneau.current?.focus();
    panneau.current?.scrollTo(0, 0);
    setVoirEchus(false);
  }, [id]);

  if (!s) return null;

  const c = fusionner({ annuaire: annuaire.v, boamp: boamp.v, entreprise: entreprise.v });
  const chargement = [annuaire, boamp, entreprise].some((x) => x.etat === 'chargement');
  const erreurs = [
    ['Annuaire de l’administration', annuaire],
    ['BOAMP', boamp],
    ['Annuaire des entreprises', entreprise],
  ].filter(([, x]) => x.etat === 'erreur');

  const actifs = s.marches.filter((m) => m.statut !== 'echu').sort((x, y) => x.fin - y.fin);
  const echus = s.marches.filter((m) => m.statut === 'echu').sort((x, y) => y.fin - x.fin);
  // Volume des seuls marchés en cours (l'historique échu gonflerait le rythme de dépense)
  const annuelEnCours = actifs.reduce((t, m) => t + (m.montantAnnuel ?? 0), 0);
  const partAC = annuelEnCours ? actifs.filter((m) => m.nature === 'AC').reduce((t, m) => t + (m.montantAnnuel ?? 0), 0) / annuelEnCours : null;
  const avis = boamp.v?.avis ?? [];
  const avisTries = [...avis.filter((x) => x.it), ...avis.filter((x) => !x.it)].slice(0, 8);
  const enCours = (x) => x.limite && new Date(x.limite) >= today;

  const copier = async () => {
    const lignes = [
      a.nom,
      siren && `SIREN ${siren}`,
      c.adresse,
      c.telephone && `Tél. ${c.telephone}`,
      c.courriel,
      c.site,
      c.profil && `Profil d’acheteur : ${c.profil}`,
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lignes.join('\n'));
      setCopie(true);
      setTimeout(() => setCopie(false), 2000);
    } catch {
      /* presse-papiers refusé : rien à faire */
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="fiche-titre">
      <div className="absolute inset-0 bg-navy-950/45" onClick={onClose} />
      <div ref={panneau} tabIndex={-1} className="thin-scroll relative flex h-full w-full max-w-3xl flex-col overflow-y-auto bg-slate-50 shadow-2xl outline-none">
        {/* En-tête */}
        <header className="sticky top-0 z-10 bg-navy-900 px-5 py-4 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 rounded-lg bg-white/10 p-2 text-cyan-300">
                <TypeIcon type={a.type} className="size-5" />
              </span>
              <div className="min-w-0">
                <h2 id="fiche-titre" className="text-lg leading-tight font-semibold">
                  {a.nom}
                </h2>
                <p className="mt-0.5 text-xs text-slate-300">
                  {TYPE_BY_ID[a.type]?.label} · {a.sousType}
                  {siren ? ` · SIREN ${siren}` : ''}
                </p>
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-300">
                  <MapPin className="size-3" aria-hidden="true" /> {a.ville}
                  {a.dep ? ` (${a.dep})` : ''} · {REGIONS[a.region] ?? 'Région n.d.'}
                </p>
              </div>
            </div>
            <button type="button" onClick={onClose} className="rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white" aria-label="Fermer la fiche">
              <X className="size-5" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={copier} disabled={!siren} className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium ring-1 ring-white/15 hover:bg-white/15 disabled:opacity-40">
              {copie ? <Check className="size-3.5 text-emerald-300" /> : <Copy className="size-3.5" />} {copie ? 'Copié' : 'Copier les coordonnées'}
            </button>
            <button
              type="button"
              onClick={() => telecharger(versCSV(COLONNES_RADAR, s.marches), `marches-it_${siren ?? id}_${isoDate(today)}.csv`)}
              className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium ring-1 ring-white/15 hover:bg-white/15"
            >
              <Download className="size-3.5" /> Ses marchés (CSV)
            </button>
            {a.lat != null && (
              <button type="button" onClick={() => onVoirCarte(id)} className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium ring-1 ring-white/15 hover:bg-white/15">
                <MapIcon className="size-3.5" /> Voir sur la carte
              </button>
            )}
          </div>
        </header>

        <div className="space-y-3 p-4">
          {/* Coordonnées */}
          <Section icon={Phone} titre="Coordonnées de l’organisme" droite={chargement && <LoaderCircle className="size-4 animate-spin text-slate-400" aria-label="Chargement" />}>
            {!siren ? (
              <p className="text-sm text-slate-500">Acheteur du jeu de démonstration : pas de coordonnées. Chargez les DECP officielles (« Mettre à jour ») pour des fiches réelles.</p>
            ) : (
              <>
                <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  <Champ icon={MapPin} label="Adresse" source={c.sourceAdresse}>
                    {c.adresse}
                  </Champ>
                  <Champ icon={Phone} label="Téléphone (standard)" source={c.telephone && 'Annuaire de l’administration'}>
                    {c.telephone && (
                      <a className={lien} href={`tel:${c.telephone.replace(/\s/g, '')}`}>
                        {c.telephone}
                      </a>
                    )}
                  </Champ>
                  <Champ icon={Mail} label="Courriel (accueil)" source={c.courriel && 'Annuaire de l’administration'}>
                    {c.courriel ? (
                      <a className={lien} href={`mailto:${c.courriel}`}>
                        {c.courriel}
                      </a>
                    ) : c.formulaire ? (
                      <a className={lien} href={c.formulaire} target="_blank" rel="noreferrer">
                        Formulaire de contact <ExternalLink className="size-3" />
                      </a>
                    ) : null}
                  </Champ>
                  <Champ icon={Globe} label="Site internet">
                    {c.site && (
                      <a className={lien} href={c.site} target="_blank" rel="noreferrer">
                        {c.site.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')} <ExternalLink className="size-3" />
                      </a>
                    )}
                  </Champ>
                  <Champ icon={Megaphone} label="Profil d’acheteur (consultations)" source={c.profil && 'D’après ses avis BOAMP'}>
                    {c.profil && (
                      <a className={lien} href={c.profil} target="_blank" rel="noreferrer">
                        {c.profil.replace(/^https?:\/\//, '').replace(/\/$/, '')} <ExternalLink className="size-3" />
                      </a>
                    )}
                  </Champ>
                  <Champ icon={Users} label="Effectif" source={entreprise.v?.anneeEffectif && `Annuaire des entreprises, ${entreprise.v.anneeEffectif}`}>
                    {entreprise.v?.effectif}
                    {entreprise.v?.creation && <span className="text-slate-500"> · créé en {entreprise.v.creation.slice(0, 4)}</span>}
                  </Champ>
                </div>
                {c.service && (
                  <p className="mt-3 text-[11px] text-slate-500">
                    Adresse, téléphone et courriel : fiche « <span className="font-medium text-slate-700">{c.service}</span> » de l’Annuaire de l’administration.
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs">
                  {c.servicePublic && (
                    <a className={lien} href={c.servicePublic} target="_blank" rel="noreferrer">
                      Fiche Service-Public (horaires, accès) <ExternalLink className="size-3" />
                    </a>
                  )}
                  <a className={lien} href={pageAnnuaireEntreprises(siren)} target="_blank" rel="noreferrer">
                    Annuaire des entreprises <ExternalLink className="size-3" />
                  </a>
                </div>
                {erreurs.length > 0 && (
                  <p className="mt-2 text-xs text-amber-800">
                    {erreurs.map(([nom, x]) => `${nom} : ${x.message}`).join(' · ')}
                  </p>
                )}
                <p className="mt-2 flex items-start gap-1.5 text-[11px] text-slate-500">
                  <Info className="mt-px size-3 shrink-0" aria-hidden="true" />
                  Coordonnées de l’organisme uniquement. Le correspondant de chaque consultation (nom, courriel direct) figure dans l’avis BOAMP correspondant.
                </p>
              </>
            )}
          </Section>

          {/* Activité IT */}
          <Section icon={Landmark} titre="Activité informatique">
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ['Marchés en cours', nombre(s.actifs), `sur ${nombre(s.nombre)} au total (échus compris)`],
                ['Volume annuel en cours', `${euroCompact(annuelEnCours)}/an`],
                ['dont plafonds d’accords-cadres', pct(partAC)],
                ['Prochaine échéance', s.prochain ? dateFr(s.prochain.fin) : '—', s.prochain && relatifJours(s.prochain.joursAvantFin)],
              ].map(([label, valeur, detail]) => (
                <div key={label} className="rounded-lg bg-slate-50 p-2.5">
                  <dt className="text-[10px] tracking-wide text-slate-500 uppercase">{label}</dt>
                  <dd className="text-base font-semibold text-slate-900 tabular">{valeur}</dd>
                  {detail && <dd className="text-[11px] text-slate-500">{detail}</dd>}
                </div>
              ))}
            </dl>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <h4 className="mb-2 text-xs font-semibold text-slate-700">Segments</h4>
                <ul className="space-y-1.5">
                  {s.segments.map((g) => (
                    <li key={g.segment} className="text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-slate-700">
                          <SegmentIcon segment={g.segment} className="size-3.5 text-slate-500" /> {SEGMENT_BY_ID[g.segment]?.court ?? g.segment}
                        </span>
                        <span className="text-slate-500 tabular">{pct(g.part)}</span>
                      </div>
                      <div className="mt-0.5 h-1.5 rounded-full bg-slate-100">
                        <div className="h-1.5 rounded-full bg-[#257de0]" style={{ width: `${Math.max(2, g.part * 100)}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="mb-2 text-xs font-semibold text-slate-700">Titulaires (sortants et en cours)</h4>
                <ul className="space-y-1.5">
                  {s.titulaires.slice(0, 6).map((t) => (
                    <li key={t.titulaire} className="flex items-start justify-between gap-2 text-xs">
                      <span className="min-w-0 text-slate-700">
                        {t.titulaire} <CategorieBadge categorie={t.categorie} />
                      </span>
                      <span className="shrink-0 text-slate-500 tabular">
                        {t.nombre} · {euroCompact(t.montant)}
                      </span>
                    </li>
                  ))}
                </ul>
                {s.titulaires.length > 6 && <p className="mt-1 text-[11px] text-slate-400">+ {s.titulaires.length - 6} autres titulaires</p>}
              </div>
            </div>
          </Section>

          {/* Marchés */}
          <Section icon={CalendarClock} titre={`Marchés en cours (${actifs.length})`}>
            <div className="space-y-2">
              {actifs.length ? actifs.map((m, i) => <MarcheCard key={m.id} m={m} ouvertParDefaut={i === 0} />) : <p className="text-sm text-slate-500">Aucun marché en cours.</p>}
            </div>
            {echus.length > 0 && (
              <div className="mt-3">
                <button type="button" onClick={() => setVoirEchus((v) => !v)} className="text-xs font-medium text-cyan-800 hover:underline">
                  {voirEchus ? 'Masquer' : 'Afficher'} les {echus.length} marchés échus
                </button>
                {voirEchus && (
                  <div className="mt-2 space-y-2">
                    {echus.map((m) => (
                      <MarcheCard key={m.id} m={m} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </Section>

          {/* Avis BOAMP */}
          {siren && (
            <Section
              icon={Megaphone}
              titre="Avis publiés au BOAMP"
              droite={boamp.v && <span className="text-xs text-slate-500">{nombre(boamp.v.total)} avis au total</span>}
            >
              {boamp.etat === 'chargement' && <p className="text-sm text-slate-500">Recherche des avis…</p>}
              {boamp.etat === 'erreur' && <p className="text-sm text-amber-800">BOAMP : {boamp.message}</p>}
              {boamp.etat === 'ok' && !avisTries.length && <p className="text-sm text-slate-500">Aucun avis trouvé pour ce SIREN.</p>}
              <ul className="divide-y divide-slate-100">
                {avisTries.map((x) => (
                  <li key={x.id} className="py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-500">
                      <span className="tabular">{dateFr(new Date(x.date))}</span>
                      <span>· {x.nature}</span>
                      {x.publications > 1 && <span title="Avis initial et rectificatifs de la même consultation">· {x.publications} publications</span>}
                      {x.it && <span className="rounded bg-cyan-50 px-1.5 py-px font-medium text-cyan-800 ring-1 ring-cyan-200">IT</span>}
                      {enCours(x) && (
                        <span className="rounded bg-emerald-50 px-1.5 py-px font-medium text-emerald-800 ring-1 ring-emerald-200">
                          réponse jusqu’au {dateFr(new Date(x.limite))}
                        </span>
                      )}
                    </div>
                    <a href={x.url} target="_blank" rel="noreferrer" className="mt-0.5 line-clamp-2 text-slate-800 hover:text-cyan-800 hover:underline">
                      {x.objet} <ExternalLink className="inline size-3" />
                    </a>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <p className="px-1 pb-2 text-[10px] text-slate-400">
            Sources : DECP (marchés), Annuaire de l’administration – Service-Public, BOAMP – DILA, Annuaire des entreprises (SIRENE). Coordonnées mémorisées 30 jours sur ce poste.
          </p>
        </div>
      </div>
    </div>
  );
}

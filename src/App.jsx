import { useEffect, useMemo, useRef, useState } from 'react';
import { Map as MapIcon, ChartColumn, Radar, BookOpen, CloudDownload, FlaskConical, Database, RotateCcw, LoaderCircle, SlidersHorizontal, X, IdCard, Pause, Play, Building2 } from 'lucide-react';
import { DEMO_MARCHES } from './data/demo.js';
import { REGIONS } from './data/referentiels.js';
import { enrichir, filtrer, indicateurs, aujourdhui, FILTRES_INITIAUX } from './lib/metier.js';
import { appliquerSirene, dureeEstimee, empreinteSirene } from './lib/sirene.js';
import { datePublication } from './lib/dataEconomie.js';
import { lireSource, sauverSource, effacerSource } from './lib/stockage.js';
import { lirePartage, appliquerPartage } from './lib/partage.js';
import { dateFr, nombre } from './lib/format.js';
import { useGeo } from './hooks/useGeo.js';
import { useSirene } from './hooks/useSirene.js';
import FiltersPanel from './components/FiltersPanel.jsx';
import KpiStrip from './components/KpiStrip.jsx';
import FranceMap from './components/FranceMap.jsx';
import DetailPanel from './components/DetailPanel.jsx';
import TrendsView from './components/TrendsView.jsx';
import RadarView from './components/RadarView.jsx';
import CadreView from './components/CadreView.jsx';
import ImportDialog from './components/ImportDialog.jsx';
import AcheteursView from './components/AcheteursView.jsx';
import FicheAcheteur from './components/FicheAcheteur.jsx';
import CarteFiltres, { FILTRES_CARTE_INITIAUX, filtrerCarte, filtresCarteActifs } from './components/CarteFiltres.jsx';

const ONGLETS = [
  { id: 'carte', label: 'Carte', icon: MapIcon },
  { id: 'tendances', label: 'Tendances', icon: ChartColumn },
  { id: 'radar', label: 'Radar des renouvellements', icon: Radar },
  { id: 'acheteurs', label: 'Acheteurs', icon: Building2 },
  { id: 'cadre', label: 'Cadre réglementaire', icon: BookOpen },
];

// Vue d'ouverture demandée dans l'adresse (?vue=radar), par exemple par un onglet Teams
const ongletDepuisAdresse = () => {
  const vue = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('vue');
  return ONGLETS.some((o) => o.id === vue) ? vue : 'carte';
};

const dureeTexte = (ms) => {
  const min = Math.ceil(ms / 60000);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
};

const SOURCE_DEMO = { type: 'demo', marches: DEMO_MARCHES, libelle: 'Jeu de démonstration' };

/** Source affichée à partir de ce qui a été chargé (ou relu sur le poste). */
const sourceDepuis = ({ marches, mode, nom, officiel = false, miseAJour = null, partage = false }) => ({
  type: mode === 'ajouter' ? 'mixte' : 'import',
  marches: mode === 'ajouter' ? [...DEMO_MARCHES, ...marches] : marches,
  libelle: `${nom} · ${nombre(marches.length)} marchés${officiel && miseAJour ? ` · màj ${dateFr(miseAJour)}` : ''}`,
  officiel,
  miseAJour,
  partage,
});

const heureFr = (d) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export default function App() {
  const today = useMemo(() => aujourdhui(), []);
  const { geo, erreur } = useGeo();
  const [source, setSource] = useState(SOURCE_DEMO);
  // Sauvegarde locale de la dernière source : lecture | ecriture | ok (le) | vide | erreur (message)
  // ou partage (le, complet) : données partagées publiées chaque nuit à côté de l'observatoire
  const [memoire, setMemoire] = useState({ etat: 'lecture' });
  const [nouvellePublication, setNouvellePublication] = useState(null);
  const chargementManuel = useRef(false);
  const [filtres, setFiltres] = useState(FILTRES_INITIAUX);
  // Filtres propres à l'onglet Carte (urgence, département, montant, titulaire sortant)
  const [filtresCarte, setFiltresCarte] = useState(FILTRES_CARTE_INITIAUX);
  const [onglet, setOnglet] = useState(ongletDepuisAdresse);
  const [acheteurActif, setAcheteurActif] = useState(null);
  // Fiche acheteur ouverte (identifiant), par-dessus n'importe quel onglet
  const [fiche, setFiche] = useState(null);
  const [importOuvert, setImportOuvert] = useState(false);
  const [filtresMobile, setFiltresMobile] = useState(false);

  // Noms, types et positions complétés en tâche de fond à partir des SIRET (DECP 2022)
  const sirene = useSirene(source.marches, today);
  // Recalcul incrémental : seuls les marchés dont un nom vient d'arriver sont ré-enrichis
  const enrichis = useRef(new WeakMap());
  const base = useMemo(
    () =>
      source.marches.map((m) => {
        const cle = `${empreinteSirene(m)}|${geo ? 1 : 0}`;
        const prec = enrichis.current.get(m);
        if (prec && prec.cle === cle) return prec.r;
        const r = enrichir(appliquerSirene(m, geo), today);
        enrichis.current.set(m, { cle, r });
        return r;
      }),
    // sirene.version : réapplique les noms à chaque lot résolu
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source, today, geo, sirene.version],
  );
  const filtres_ = useMemo(() => filtrer(base, filtres, today), [base, filtres, today]);
  const pourTendances = useMemo(() => filtrer(base, filtres, today, { ignorerHorizon: true }), [base, filtres, today]);
  // La carte garde toutes les régions visibles : la région filtrée est mise en avant, les autres estompées.
  const pourCarte = useMemo(() => filtrer(base, filtres, today, { ignorerRegion: true }), [base, filtres, today]);
  // Onglet Carte : ses propres filtres s'ajoutent (la carte garde aussi tous les départements visibles)
  const surCarte = onglet === 'carte';
  const carteFiltree = filtresCarteActifs(filtresCarte);
  const listeCarte = useMemo(() => filtrerCarte(filtres_, filtresCarte), [filtres_, filtresCarte]);
  const fondCarte = useMemo(() => filtrerCarte(pourCarte, filtresCarte, { ignorerDepartement: true }), [pourCarte, filtresCarte]);
  const selection = surCarte ? listeCarte : filtres_;
  const kpis = useMemo(() => indicateurs(selection, today), [selection, today]);

  const setRegion = (region) => setFiltres((f) => ({ ...f, region }));
  // Un département d'une autre région que celle filtrée fait passer le filtre de région sur la sienne
  const setDepartement = (departement) => {
    const regionDep = departement ? geo?.depVersRegion.get(departement) : null;
    if (regionDep && filtres.region && filtres.region !== regionDep) setRegion(regionDep);
    setFiltresCarte((f) => ({ ...f, departement }));
  };
  // Région changée depuis le panneau ou la carte : le département retenu doit en faire partie
  useEffect(() => {
    if (!filtres.region || !filtresCarte.departement || !geo) return;
    if (geo.depVersRegion.get(filtresCarte.departement) !== filtres.region) setFiltresCarte((f) => ({ ...f, departement: null }));
  }, [filtres.region, filtresCarte.departement, geo]);
  const choisirAcheteur = (id) => {
    setAcheteurActif(id);
    if (id && onglet !== 'carte') setOnglet('carte');
  };
  // Depuis le Top 10 des titulaires : la carte montre les marchés de ce titulaire
  const voirTitulaire = (titulaire) => {
    setFiltresCarte({ ...FILTRES_CARTE_INITIAUX, titulaire });
    setAcheteurActif(null);
    setOnglet('carte');
  };
  const voirSurCarte = (id) => {
    setFiche(null);
    choisirAcheteur(id);
  };

  const afficher = (entree) => {
    setSource(sourceDepuis(entree));
    // Source officielle (volumineuse) : on ouvre sur les marchés actifs, cœur du radar ; fichier : tout l'historique
    setFiltres({ ...FILTRES_INITIAUX, horizon: entree.officiel ? 'actifs' : 'tous' });
    setFiltresCarte(FILTRES_CARTE_INITIAUX);
    setAcheteurActif(null);
    setFiche(null);
  };

  const charger = (marches, mode, nom, { officiel = false, miseAJour = null } = {}) => {
    const entree = { marches, mode, nom, officiel, miseAJour };
    chargementManuel.current = true;
    afficher(entree);
    setNouvellePublication(null);
    setImportOuvert(false);
    // Conservée sur le poste : rouverte telle quelle la prochaine fois, sans retéléchargement
    setMemoire({ etat: 'ecriture' });
    sauverSource(entree)
      .then((le) => setMemoire({ etat: 'ok', le }))
      .catch((e) => setMemoire({ etat: 'erreur', message: e?.message ?? String(e) }));
  };

  const revenirDemo = () => {
    chargementManuel.current = true;
    setSource(SOURCE_DEMO);
    setFiltres(FILTRES_INITIAUX);
    setFiltresCarte(FILTRES_CARTE_INITIAUX);
    setFiche(null);
    setNouvellePublication(null);
    effacerSource()
      .then(() => setMemoire({ etat: 'vide' }))
      .catch(() => setMemoire({ etat: 'vide' }));
  };

  // À l'ouverture : données partagées du site (mises à jour chaque nuit) ou dernière source enregistrée sur ce poste,
  // la plus récente des deux (un chargement fait ici après la mise à jour nocturne reste prioritaire jusqu'à la suivante)
  useEffect(() => {
    let annule = false;
    const ctrl = new AbortController();
    Promise.all([lireSource().catch((e) => ({ erreur: e?.message ?? String(e) })), lirePartage(ctrl.signal).catch(() => null)]).then(([local, partage]) => {
      if (annule || chargementManuel.current) return;
      const enregistree = local && !local.erreur ? local : null;
      if (partage && !(enregistree && new Date(enregistree.enregistreLe) > new Date(partage.generee))) {
        appliquerPartage(partage);
        afficher({
          marches: partage.marches,
          mode: 'remplacer',
          nom: 'Données partagées',
          officiel: true,
          miseAJour: partage.miseAJour ? new Date(partage.miseAJour) : null,
          partage: true,
        });
        setMemoire({ etat: 'partage', le: new Date(partage.generee), complet: partage.complet !== false });
        return;
      }
      if (local?.erreur) return setMemoire({ etat: 'erreur', message: local.erreur });
      if (!enregistree) return setMemoire({ etat: 'vide' });
      afficher(enregistree);
      setMemoire({ etat: 'ok', le: enregistree.enregistreLe });
    });
    return () => {
      annule = true;
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Données officielles affichées : une publication plus récente est-elle sortie depuis ?
  useEffect(() => {
    if (!source.officiel || !source.miseAJour) return;
    const ctrl = new AbortController();
    datePublication(ctrl.signal)
      .then((d) => setNouvellePublication(d && d.getTime() > new Date(source.miseAJour).getTime() ? d : null))
      .catch(() => {}); // hors ligne : rien à signaler, les données enregistrées restent utilisables
    return () => ctrl.abort();
  }, [source]);

  const filtresActifs =
    filtres.recherche ||
    filtres.region ||
    filtres.envSeulement ||
    filtres.segments.length !== FILTRES_INITIAUX.segments.length ||
    filtres.types.length !== FILTRES_INITIAUX.types.length ||
    filtres.tranches.length !== FILTRES_INITIAUX.tranches.length;

  return (
    <div className="flex h-full flex-col">
      {/* En-tête */}
      <header className="bg-navy-900 text-white shadow-md">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 lg:px-6">
          <div className="flex items-center gap-3">
            <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
              <rect width="32" height="32" rx="8" fill="#12305a" />
              <path d="M8 22l5-12 4 8 3-5 4 9" stroke="#22d3ee" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <div>
              <h1 className="text-[15px] leading-tight font-semibold">Observatoire IT de la commande publique</h1>
              <p className="text-[11px] text-slate-300">Informatique & infrastructure · France métropolitaine et DROM · au {dateFr(today)}</p>
            </div>
          </div>

          <nav className="order-3 flex w-full gap-1 overflow-x-auto lg:order-none lg:w-auto" aria-label="Vues">
            {ONGLETS.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setOnglet(o.id)}
                aria-current={onglet === o.id ? 'page' : undefined}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition ${
                  onglet === o.id ? 'bg-white/12 text-white ring-1 ring-cyan-400/50' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <o.icon className={`size-4 ${onglet === o.id ? 'text-cyan-300' : ''}`} aria-hidden="true" />
                {o.label}
              </button>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            {source.type === 'demo' && memoire.etat === 'lecture' ? (
              <span className="hidden items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-200 ring-1 ring-white/15 sm:inline-flex" role="status">
                <LoaderCircle className="size-3.5 animate-spin" /> Ouverture des données enregistrées…
              </span>
            ) : (
              <span
                className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium sm:inline-flex ${
                  source.type === 'demo'
                    ? 'bg-amber-400/15 text-amber-200 ring-1 ring-amber-300/30'
                    : memoire.etat === 'erreur' || (memoire.etat === 'partage' && !memoire.complet)
                      ? 'bg-amber-400/15 text-amber-100 ring-1 ring-amber-300/40'
                      : 'bg-emerald-400/15 text-emerald-200 ring-1 ring-emerald-300/30'
                }`}
                title={
                  source.type === 'demo'
                    ? 'Marchés fictifs générés pour la démonstration'
                    : memoire.etat === 'partage'
                      ? `Données partagées, mises à jour automatiquement chaque nuit (dernière mise à jour le ${dateFr(memoire.le)} à ${heureFr(memoire.le)})${
                          memoire.complet ? '' : ' — la source officielle était en cours de rechargement : données partielles'
                        }`
                      : memoire.etat === 'ok'
                      ? `Enregistrées sur ce poste le ${dateFr(memoire.le)} à ${heureFr(memoire.le)} : rouvertes automatiquement, sans retéléchargement`
                      : memoire.etat === 'ecriture'
                        ? 'Enregistrement sur ce poste…'
                        : memoire.etat === 'erreur'
                          ? `Non enregistrées sur ce poste (${memoire.message}) : il faudra les recharger à la prochaine ouverture`
                          : 'Données chargées'
                }
              >
                {source.type === 'demo' ? <FlaskConical className="size-3.5" /> : <Database className="size-3.5" />}
                {source.type === 'demo' ? 'Données simulées' : source.libelle}
              </span>
            )}
            {source.type !== 'demo' && (
              <button
                type="button"
                onClick={revenirDemo}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                title="Revenir au jeu de démonstration (oublie les données enregistrées sur ce poste)"
                aria-label="Revenir au jeu de démonstration"
              >
                <RotateCcw className="size-4" />
              </button>
            )}
            {sirene.total > 0 && (
              <button
                type="button"
                onClick={sirene.enCours ? sirene.arreter : sirene.lancer}
                disabled={!sirene.enCours && sirene.connus >= sirene.total}
                className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium md:inline-flex ${
                  sirene.erreur ? 'bg-red-400/15 text-red-200 ring-1 ring-red-300/30' : 'bg-white/10 text-slate-200 ring-1 ring-white/15 hover:bg-white/15'
                } disabled:cursor-default disabled:hover:bg-white/10`}
                title={
                  sirene.erreur
                    ? `Noms : ${sirene.erreur} — cliquer pour réessayer`
                    : sirene.enCours
                      ? `Noms, catégories (PME/ETI/GE) et positions complétés en tâche de fond, des plus gros marchés actifs aux plus petits (API publique limitée à ~30 requêtes/min ; noms mémorisés sur ce poste). Reste environ ${dureeTexte(dureeEstimee(sirene.total - sirene.connus))}. Cliquer pour mettre en pause.`
                      : sirene.connus < sirene.total
                        ? 'Cliquer pour reprendre la recherche des noms'
                        : 'Tous les noms sont connus (mémorisés sur ce poste)'
                }
              >
                {sirene.enCours ? <LoaderCircle className="size-3.5 animate-spin" /> : <IdCard className="size-3.5" />}
                <span className="tabular">
                  Noms {nombre(sirene.connus)} / {nombre(sirene.total)}
                </span>
                {sirene.enCours ? <Pause className="size-3" /> : sirene.connus < sirene.total ? <Play className="size-3" /> : null}
              </button>
            )}
            <button
              type="button"
              disabled={!geo}
              onClick={() => setImportOuvert(true)}
              title={
                nouvellePublication
                  ? `Nouvelle publication des DECP le ${dateFr(nouvellePublication)} (données affichées : ${dateFr(source.miseAJour)}) — cliquer pour mettre à jour`
                  : 'Télécharger les DECP officielles ou importer un fichier'
              }
              className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-[13px] font-semibold text-navy-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <CloudDownload className="size-4" aria-hidden="true" /> Mettre à jour
              {nouvellePublication && <span className="rounded bg-amber-300 px-1.5 py-px text-[10px] font-bold tracking-wide text-navy-950 uppercase">nouveau</span>}
            </button>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Filtres (latéral sur grand écran, tiroir sur mobile) */}
        <div className={`${filtresMobile ? 'fixed inset-0 z-40 flex' : 'hidden'} lg:static lg:z-auto lg:flex lg:w-72 lg:shrink-0 lg:border-r lg:border-slate-200`}>
          <div className="relative h-full w-80 max-w-[85vw] shadow-xl lg:w-full lg:max-w-none lg:shadow-none">
            <button type="button" onClick={() => setFiltresMobile(false)} className="absolute top-3.5 right-3 z-10 rounded p-1 text-slate-500 lg:hidden" aria-label="Fermer les filtres">
              <X className="size-4" />
            </button>
            <FiltersPanel filtres={filtres} setFiltres={setFiltres} marchesBase={base} />
          </div>
          <div className="flex-1 bg-navy-950/40 lg:hidden" onClick={() => setFiltresMobile(false)} />
        </div>

        <main className="thin-scroll flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-3 lg:p-4">
          <div className="flex items-center justify-between gap-2 lg:hidden">
            <button type="button" onClick={() => setFiltresMobile(true)} className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700">
              <SlidersHorizontal className="size-4" /> Filtres
            </button>
            {source.type === 'demo' && <span className="text-[11px] font-medium text-amber-700">Données simulées</span>}
          </div>

          {onglet !== 'cadre' && <KpiStrip k={kpis} />}

          {(filtresActifs || (surCarte && carteFiltree)) && onglet !== 'cadre' && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>
                <strong className="text-slate-900">{nombre(selection.length)}</strong> marchés sur {nombre(base.length)}
              </span>
              {filtres.region && (
                <button type="button" onClick={() => setRegion(null)} className="inline-flex items-center gap-1 rounded-full bg-cyan-100 px-2 py-0.5 font-medium text-cyan-900 hover:bg-cyan-200">
                  {REGIONS[filtres.region]} <X className="size-3" />
                </button>
              )}
              {surCarte && filtresCarte.departement && (
                <button type="button" onClick={() => setDepartement(null)} className="inline-flex items-center gap-1 rounded-full bg-cyan-100 px-2 py-0.5 font-medium text-cyan-900 hover:bg-cyan-200">
                  {filtresCarte.departement} · {geo?.nomsDep.get(filtresCarte.departement)} <X className="size-3" />
                </button>
              )}
              {surCarte && filtresCarte.titulaire.trim() && (
                <button
                  type="button"
                  onClick={() => setFiltresCarte((f) => ({ ...f, titulaire: '' }))}
                  className="inline-flex items-center gap-1 rounded-full bg-cyan-100 px-2 py-0.5 font-medium text-cyan-900 hover:bg-cyan-200"
                >
                  Titulaire : {filtresCarte.titulaire.trim()} <X className="size-3" />
                </button>
              )}
            </div>
          )}

          {onglet === 'carte' && <CarteFiltres filtres={filtresCarte} setFiltres={setFiltresCarte} marches={filtres_} geo={geo} region={filtres.region} onDepartement={setDepartement} />}

          {onglet === 'carte' && (
            // Écran étroit (carte puis liste empilées) : hauteur du contenu, pour que le pied de page ne chevauche pas la liste
            <div className="grid min-h-[560px] shrink-0 gap-3 xl:flex-1 xl:shrink xl:grid-cols-[minmax(0,1fr)_360px]">
              <section className="relative min-h-[520px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="Carte">
                {geo ? (
                  <FranceMap
                    geo={geo}
                    marches={fondCarte}
                    today={today}
                    regionActive={filtres.region}
                    onRegion={setRegion}
                    depActif={filtresCarte.departement}
                    onDepartement={setDepartement}
                    acheteurActif={acheteurActif}
                    onAcheteur={choisirAcheteur}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-500">
                    {erreur ? (
                      `Impossible de charger les contours : ${erreur}`
                    ) : (
                      <>
                        <LoaderCircle className="size-4 animate-spin" /> Chargement de la carte…
                      </>
                    )}
                  </div>
                )}
              </section>
              <section className="max-h-[calc(100vh-200px)] min-h-[420px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <DetailPanel
                  marches={listeCarte}
                  marchesFiche={fondCarte}
                  acheteurActif={acheteurActif}
                  onAcheteur={choisirAcheteur}
                  onFiche={setFiche}
                  lieu={filtresCarte.departement ? `${geo?.nomsDep.get(filtresCarte.departement) ?? filtresCarte.departement} (${filtresCarte.departement})` : filtres.region ? REGIONS[filtres.region] : 'France entière'}
                />
              </section>
            </div>
          )}

          {onglet === 'tendances' && <TrendsView marches={pourTendances} onTitulaire={voirTitulaire} />}
          {onglet === 'radar' && <RadarView marches={filtres_} today={today} onFiche={setFiche} />}
          {onglet === 'acheteurs' && <AcheteursView marches={filtres_} today={today} onFiche={setFiche} />}
          {onglet === 'cadre' && <CadreView />}

          <footer className="pt-1 pb-2 text-center text-[10px] text-slate-400">
            {source.type === 'demo'
              ? 'Démonstration : marchés fictifs (objets, montants, dates et attributions inventés). Contours : Etalab, contours administratifs 2024.'
              : `Source : ${source.libelle}${
                  memoire.etat === 'ok' ? ` (enregistrée sur ce poste le ${dateFr(memoire.le)})` : memoire.etat === 'partage' ? ` (mise à jour automatique du ${dateFr(memoire.le)})` : ''
                }${sirene.total ? ' · noms et catégories d’entreprises : API Recherche d’entreprises (SIRENE)' : ''}. Contours : Etalab, contours administratifs 2024.`}
          </footer>
        </main>
      </div>

      {importOuvert && geo && <ImportDialog geo={geo} onClose={() => setImportOuvert(false)} onImport={charger} />}
      {fiche && <FicheAcheteur id={fiche} marches={base} today={today} onClose={() => setFiche(null)} onVoirCarte={voirSurCarte} />}
    </div>
  );
}

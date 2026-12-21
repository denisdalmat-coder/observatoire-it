import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as MapIcon,
  ChartColumn,
  Radar,
  BookOpen,
  CloudDownload,
  FlaskConical,
  Database,
  RotateCcw,
  LoaderCircle,
  Menu,
  X,
  IdCard,
  Pause,
  Play,
  Building2,
  Search,
  ChevronRight,
  CalendarClock,
  Trophy,
  Megaphone,
  History,
  TriangleExclamationPoint,
} from 'lucide-react';
import { DEMO_MARCHES } from './data/demo.js';
import { REGIONS, HORIZONS } from './data/referentiels.js';
import { enrichir, filtrer, indicateurs, aujourdhui, FILTRES_INITIAUX } from './lib/metier.js';
import { appliquerSirene, dureeEstimee, empreinteSirene } from './lib/sirene.js';
import { datePublication } from './lib/dataEconomie.js';
import { lireSource, infoSource, sauverSource, effacerSource, garderCopiePartage } from './lib/stockage.js';
import { lirePartage, appliquerPartage, lireHistorique } from './lib/partage.js';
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
import ConsultationsView from './components/ConsultationsView.jsx';
import { normaliser } from './lib/format.js';
import FicheAcheteur from './components/FicheAcheteur.jsx';
import { Segmented } from './components/ui.jsx';
import CarteFiltres, { FILTRES_CARTE_INITIAUX, filtrerCarte, filtresCarteActifs, libelleEcheance } from './components/CarteFiltres.jsx';

// Navigation latérale, regroupée par usage
const SECTIONS = [
  {
    titre: 'Analyse',
    onglets: [
      { id: 'carte', label: 'Carte', icon: MapIcon },
      { id: 'tendances', label: 'Tendances', icon: ChartColumn, description: 'Évolutions par année de notification : bascule vers les services, critères environnementaux, titulaires.' },
    ],
  },
  {
    titre: 'Prospection',
    onglets: [
      { id: 'radar', label: 'Radar des renouvellements', icon: Radar, description: 'Marchés à renouveler, fenêtres de sourcing et export de la sélection.' },
      { id: 'acheteurs', label: 'Acheteurs', icon: Building2, description: 'Acheteurs publics de la sélection, leurs volumes et leurs prochaines échéances.' },
      {
        id: 'consultations',
        label: 'Consultations en cours',
        icon: Megaphone,
        description: 'Appels d’offres informatiques ouverts (BOAMP, TED) et projets d’achat annoncés par l’État, relevés chaque nuit.',
      },
    ],
  },
  {
    titre: 'Référence',
    onglets: [{ id: 'cadre', label: 'Cadre réglementaire', icon: BookOpen, description: 'Seuils, procédures et obligations applicables aux achats informatiques.' }],
  },
];
const ONGLETS = SECTIONS.flatMap((s) => s.onglets.map((o) => ({ ...o, section: s.titre })));

// Vues où l'horizon de renouvellement s'applique (les tendances portent sur tout l'historique)
const AVEC_HORIZON = new Set(['carte', 'radar', 'acheteurs']);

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
const sourceDepuis = ({ marches, mode, nom, officiel = false, miseAJour = null, partage = false, generee = null }) => ({
  type: mode === 'ajouter' ? 'mixte' : 'import',
  marches: mode === 'ajouter' ? [...DEMO_MARCHES, ...marches] : marches,
  libelle: `${nom} · ${nombre(marches.length)} marchés${officiel && miseAJour ? ` · màj ${dateFr(miseAJour)}` : ''}`,
  officiel,
  miseAJour,
  partage,
  // Publication des données partagées : désigne aussi l'historique et les consultations de la même nuit
  generee,
});

const heureFr = (d) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const mo = (octets) => `${(octets / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
const dateLongue = (d) => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export default function App() {
  const today = useMemo(() => aujourdhui(), []);
  const { geo, erreur } = useGeo();
  const [source, setSource] = useState(SOURCE_DEMO);
  // Sauvegarde locale de la dernière source : lecture | ecriture | ok (le) | vide | erreur (message)
  // ou partage (le, complet) : données partagées publiées chaque nuit à côté de l'observatoire
  const [memoire, setMemoire] = useState({ etat: 'lecture' });
  // Téléchargement des données partagées à l'ouverture (octets reçus / attendus), null sinon
  const [telechargement, setTelechargement] = useState(null);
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
  // Écran étroit : navigation et filtres dans un tiroir
  const [menuOuvert, setMenuOuvert] = useState(false);
  const champRecherche = useRef(null);
  const zoneContenu = useRef(null);

  // Historique 2018-2023 (données partagées) : chargé seulement quand on remonte le temps
  // absent | chargement | ok (marches) | indisponible | erreur (message)
  const [historique, setHistorique] = useState({ etat: 'absent' });
  const besoinHistorique = source.partage && (filtres.horizon === 'tous' || onglet === 'tendances');
  useEffect(() => {
    if (!besoinHistorique || historique.etat !== 'absent') return;
    const pour = source.generee;
    setHistorique({ etat: 'chargement', pour });
    // Résultat ignoré si d'autres données ont été ouvertes entre-temps (afficher remet l'état à « absent »)
    const ranger = (etat) => setHistorique((h) => (h.etat === 'chargement' && h.pour === pour ? { ...etat, pour } : h));
    lireHistorique(pour)
      .then((marches) => ranger(marches?.length ? { etat: 'ok', marches } : { etat: 'indisponible' }))
      .catch((e) => ranger({ etat: 'erreur', message: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [besoinHistorique, historique.etat]);
  const historiqueValide = historique.pour === source.generee && source.partage;
  const marchesSource = useMemo(
    () => (historiqueValide && historique.marches ? source.marches.concat(historique.marches) : source.marches),
    [source, historique, historiqueValide],
  );

  // Noms, types et positions complétés en tâche de fond à partir des SIRET (DECP 2022)
  const sirene = useSirene(source.marches, today);
  // Recalcul incrémental : seuls les marchés dont un nom vient d'arriver sont ré-enrichis
  const enrichis = useRef(new WeakMap());
  const base = useMemo(
    () =>
      marchesSource.map((m) => {
        const cle = `${empreinteSirene(m)}|${geo ? 1 : 0}`;
        const prec = enrichis.current.get(m);
        if (prec && prec.cle === cle) return prec.r;
        const r = enrichir(appliquerSirene(m, geo), today);
        enrichis.current.set(m, { cle, r });
        return r;
      }),
    // sirene.version : réapplique les noms à chaque lot résolu
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [marchesSource, today, geo, sirene.version],
  );
  const filtres_ = useMemo(() => filtrer(base, filtres, today), [base, filtres, today]);
  const pourTendances = useMemo(() => filtrer(base, filtres, today, { ignorerHorizon: true }), [base, filtres, today]);
  // Fin de marché réglée sur la carte : plus fine que l'horizon de renouvellement, elle le remplace sur la carte
  const echeanceCarte = Boolean(filtresCarte.echeance);
  // La carte garde toutes les régions visibles : la région filtrée est mise en avant, les autres estompées.
  const pourCarte = useMemo(
    () => filtrer(base, filtres, today, { ignorerRegion: true, ignorerHorizon: echeanceCarte }),
    [base, filtres, today, echeanceCarte],
  );
  // Onglet Carte : ses propres filtres s'ajoutent (la carte garde aussi tous les départements visibles)
  const surCarte = onglet === 'carte';
  const carteFiltree = filtresCarteActifs(filtresCarte);
  const baseCarte = echeanceCarte ? pourTendances : filtres_;
  const listeCarte = useMemo(() => filtrerCarte(baseCarte, filtresCarte), [baseCarte, filtresCarte]);
  const fondCarte = useMemo(() => filtrerCarte(pourCarte, filtresCarte, { ignorerDepartement: true }), [pourCarte, filtresCarte]);
  const selection = surCarte ? listeCarte : filtres_;
  const kpis = useMemo(() => indicateurs(selection, today), [selection, today]);
  const nbAcheteurs = useMemo(() => new Set(selection.map((m) => m.acheteur.id)).size, [selection]);
  // Avis ouverts de la sélection (connu une fois l'onglet Consultations ouvert)
  const [nbConsultations, setNbConsultations] = useState(null);
  // Acheteurs des consultations déjà présents dans les marchés : SIREN ou nom exact → identifiant (fiche)
  const acheteursConnus = useMemo(() => {
    const c = new Map();
    if (onglet !== 'consultations') return c;
    for (const m of base) {
      if (m.acheteur.siren) c.set(m.acheteur.siren, m.acheteur.id);
      c.set(normaliser(m.acheteur.nom), m.acheteur.id);
    }
    return c;
  }, [base, onglet]);

  const allerA = (id) => {
    setOnglet(id);
    setMenuOuvert(false);
    zoneContenu.current?.scrollTo({ top: 0 });
  };
  const setRegion = (region) => setFiltres((f) => ({ ...f, region }));
  // Un département d'une autre région que celle filtrée fait passer le filtre de région sur la sienne
  const setDepartement = (departement) => {
    const regionDep = departement ? geo?.depVersRegion.get(departement) : null;
    if (regionDep && filtres.region && filtres.region !== regionDep) setRegion(regionDep);
    setFiltresCarte((f) => ({ ...f, departement }));
  };
  // Le dernier choix l'emporte : un horizon choisi (en-tête ou panneau) retire la plage de fin de marché de la carte
  const horizonPrecedent = useRef(filtres.horizon);
  useEffect(() => {
    if (horizonPrecedent.current === filtres.horizon) return;
    horizonPrecedent.current = filtres.horizon;
    setFiltresCarte((f) => (f.echeance ? { ...f, echeance: null } : f));
  }, [filtres.horizon]);
  // Région changée depuis le panneau ou la carte : le département retenu doit en faire partie
  useEffect(() => {
    if (!filtres.region || !filtresCarte.departement || !geo) return;
    if (geo.depVersRegion.get(filtresCarte.departement) !== filtres.region) setFiltresCarte((f) => ({ ...f, departement: null }));
  }, [filtres.region, filtresCarte.departement, geo]);
  const choisirAcheteur = (id) => {
    setAcheteurActif(id);
    if (id && onglet !== 'carte') allerA('carte');
  };
  // Depuis le Top 10 des titulaires : la carte montre les marchés de ce titulaire
  const voirTitulaire = (titulaire) => {
    setFiltresCarte({ ...FILTRES_CARTE_INITIAUX, titulaire });
    setAcheteurActif(null);
    allerA('carte');
  };
  const voirSurCarte = (id) => {
    setFiche(null);
    choisirAcheteur(id);
  };

  const afficher = (entree) => {
    setSource(sourceDepuis(entree));
    setHistorique({ etat: 'absent' });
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

  // Contours prêts (ou en échec) : les marchés ouverts n'attendent qu'eux, pour n'être préparés qu'une fois (positions comprises)
  const geoPret = useRef(null);
  if (!geoPret.current) {
    let signaler;
    geoPret.current = { promesse: new Promise((ok) => (signaler = ok)), signaler };
  }
  useEffect(() => {
    if (geo || erreur) geoPret.current.signaler();
  }, [geo, erreur]);

  // À l'ouverture : données partagées du site (mises à jour chaque nuit) ou dernière source enregistrée sur ce poste,
  // la plus récente des deux (un chargement fait ici après la mise à jour nocturne reste prioritaire jusqu'à la suivante).
  // Les données partagées viennent de la copie du poste quand elles n'ont pas changé : rien à télécharger.
  useEffect(() => {
    let annule = false;
    const ctrl = new AbortController();
    let derniereMaj = 0;
    const progression = (recu, total) => {
      const t = performance.now();
      if (annule || t - derniereMaj < 200) return; // quelques rafraîchissements par seconde suffisent
      derniereMaj = t;
      setTelechargement({ recu, total });
    };
    Promise.all([
      infoSource().catch((e) => ({ erreur: e?.message ?? String(e) })),
      lirePartage(ctrl.signal, { onProgression: progression }).catch(() => null),
    ]).then(async ([local, partage]) => {
      await Promise.race([geoPret.current.promesse, new Promise((ok) => setTimeout(ok, 5000))]);
      if (annule || chargementManuel.current) return;
      setTelechargement(null);
      const enregistreLe = local && !local.erreur ? local.enregistreLe : null;
      if (partage && !(enregistreLe && new Date(enregistreLe) > new Date(partage.generee))) {
        appliquerPartage(partage);
        afficher({
          marches: partage.marches,
          mode: 'remplacer',
          nom: 'Données partagées',
          officiel: true,
          miseAJour: partage.miseAJour ? new Date(partage.miseAJour) : null,
          partage: true,
          generee: partage.generee,
        });
        setMemoire({ etat: 'partage', le: new Date(partage.generee), complet: partage.complet !== false });
        // Copie gardée sur le poste une fois l'affichage fait : la prochaine ouverture n'aura rien à télécharger
        if (partage.texte) setTimeout(() => garderCopiePartage({ generee: partage.generee, texte: partage.texte }).catch(() => {}), 3000);
        return;
      }
      if (local?.erreur) return setMemoire({ etat: 'erreur', message: local.erreur });
      if (!enregistreLe) return setMemoire({ etat: 'vide' });
      const enregistree = local.source ?? (await lireSource().catch(() => null));
      if (annule || chargementManuel.current) return;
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

  // Raccourcis clavier : Ctrl+K (ou Cmd+K) pour chercher, Échap pour fermer le tiroir de navigation
  useEffect(() => {
    const clavier = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        champRecherche.current?.focus();
        champRecherche.current?.select();
      } else if (e.key === 'Escape') {
        setMenuOuvert(false);
      }
    };
    addEventListener('keydown', clavier);
    return () => removeEventListener('keydown', clavier);
  }, []);

  const filtresActifs =
    filtres.recherche ||
    filtres.region ||
    filtres.envSeulement ||
    filtres.segments.length !== FILTRES_INITIAUX.segments.length ||
    filtres.types.length !== FILTRES_INITIAUX.types.length ||
    filtres.tranches.length !== FILTRES_INITIAUX.tranches.length;

  // Ouverture en cours (copie du poste ou téléchargement des données partagées) : avancement de 0 à 1 si connu
  const ouverture = source.type === 'demo' && memoire.etat === 'lecture';
  const avancementOuverture = telechargement?.total ? Math.min(1, telechargement.recu / telechargement.total) : null;

  const vue = ONGLETS.find((o) => o.id === onglet);
  const badges = { radar: kpis.renouvellements12 || null, acheteurs: nbAcheteurs || null, consultations: nbConsultations || null };
  const avecMarches = onglet !== 'cadre' && onglet !== 'consultations';
  const salutation = new Date().getHours() < 18 ? 'Bonjour' : 'Bonsoir';
  const avancementNoms = sirene.total ? Math.min(1, sirene.connus / sirene.total) : 0;

  const raccourcis = [
    { id: 'radar', titre: 'Échéances ≤ 12 mois', detail: `${nombre(kpis.renouvellements12)} marchés à préparer`, icon: CalendarClock, action: () => allerA('radar') },
    { id: 'tendances', titre: 'Top 10 des titulaires', detail: 'qui remporte les marchés', icon: Trophy, action: () => allerA('tendances') },
    { id: 'acheteurs', titre: 'Acheteurs actifs', detail: `${nombre(nbAcheteurs)} dans la sélection`, icon: Building2, action: () => allerA('acheteurs') },
    {
      id: 'maj',
      titre: 'Mettre à jour les DECP',
      detail: nouvellePublication ? `publication du ${dateFr(nouvellePublication)}` : 'source officielle',
      icon: CloudDownload,
      action: () => setImportOuvert(true),
      desactive: !geo,
    },
    { id: 'cadre', titre: 'Cadre réglementaire', detail: 'seuils et procédures', icon: BookOpen, action: () => allerA('cadre') },
  ];

  return (
    <div className="flex h-full">
      {/* Navigation et filtres (latéral sur grand écran, tiroir sur écran étroit) */}
      {menuOuvert && <div className="fixed inset-0 z-30 bg-navy-950/50 lg:hidden" onClick={() => setMenuOuvert(false)} aria-hidden="true" />}
      <aside
        className={`zone-sombre barre-laterale fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] flex-col transition-transform duration-300 ease-out lg:static lg:z-auto lg:max-w-none lg:translate-x-0 ${
          menuOuvert ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Navigation et filtres"
      >
        <div className="flex items-center gap-3 px-4 pt-4 pb-2">
          <svg viewBox="0 0 32 32" className="size-9 shrink-0" aria-hidden="true">
            <defs>
              <linearGradient id="logo-fond" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#5a6ff2" />
                <stop offset="1" stopColor="#3644c9" />
              </linearGradient>
            </defs>
            <rect width="32" height="32" rx="9" fill="url(#logo-fond)" />
            <path d="M8 22l5-12 4 8 3-5 4 9" stroke="#ffffff" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div className="min-w-0">
            <p className="text-[14px] leading-tight font-semibold text-white">Observatoire IT</p>
            <p className="truncate text-[11px] leading-tight text-slate-500">Commande publique · informatique</p>
          </div>
          <button type="button" onClick={() => setMenuOuvert(false)} className="ml-auto rounded-lg p-1.5 text-slate-500 hover:bg-white/10 hover:text-white lg:hidden" aria-label="Fermer le menu">
            <X className="size-4" />
          </button>
        </div>

        <nav className="px-3" aria-label="Vues">
          {SECTIONS.map((s) => (
            <div key={s.titre} className="mt-3">
              <p className="px-2.5 pb-1 text-[10px] font-semibold tracking-[0.14em] text-slate-400 uppercase">{s.titre}</p>
              {s.onglets.map((o) => {
                const actif = onglet === o.id;
                const badge = badges[o.id];
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => allerA(o.id)}
                    aria-current={actif ? 'page' : undefined}
                    className={`group mb-0.5 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors duration-200 ${
                      actif ? 'lien-nav-actif text-white' : 'text-slate-600 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <o.icon className={`size-4 shrink-0 transition-colors ${actif ? 'text-white' : 'text-slate-500 group-hover:text-white'}`} aria-hidden="true" />
                    <span className="truncate">{o.label}</span>
                    {badge != null && (
                      <span className={`ml-auto rounded-full px-1.5 py-px text-[10px] font-semibold tabular ${actif ? 'bg-white/20 text-white' : 'bg-white/[0.08] text-slate-600'}`}>
                        {nombre(badge)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="mt-3 min-h-0 flex-1 border-t border-white/[0.07]">
          <FiltersPanel
            filtres={filtres}
            setFiltres={setFiltres}
            marchesBase={base}
            avecRecherche={false}
            noteHorizon={
              surCarte && echeanceCarte ? `Sur la carte, remplacé par le filtre « Fin de marché » (fin ${libelleEcheance(filtresCarte.echeance)}). Choisir un horizon le retire.` : null
            }
          />
        </div>

        {/* État des données : source et noms d'entreprises complétés en tâche de fond */}
        <div className="m-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3">
          <p className="flex items-center gap-2 text-[11px] font-medium text-slate-800">
            <span className={`point-direct size-2 shrink-0 rounded-full ${source.type === 'demo' ? 'bg-amber-400' : 'bg-emerald-400'}`} aria-hidden="true" />
            <span className="truncate" title={source.libelle}>
              {source.type === 'demo' ? 'Données simulées' : source.libelle}
            </span>
          </p>
          {sirene.total > 0 && (
            <div className="mt-2.5">
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                <span>Noms d’entreprises</span>
                <button
                  type="button"
                  onClick={sirene.enCours ? sirene.arreter : sirene.lancer}
                  disabled={!sirene.enCours && sirene.connus >= sirene.total}
                  className={`inline-flex items-center gap-1 rounded-md px-1 tabular hover:text-white disabled:cursor-default disabled:hover:text-slate-500 ${sirene.erreur ? 'text-red-700' : ''}`}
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
                  {sirene.enCours ? <LoaderCircle className="size-3 animate-spin" /> : <IdCard className="size-3" />}
                  {nombre(sirene.connus)} / {nombre(sirene.total)}
                  {sirene.enCours ? <Pause className="size-2.5" /> : sirene.connus < sirene.total ? <Play className="size-2.5" /> : null}
                </button>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Noms d’entreprises connus" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(avancementNoms * 100)}>
                <div className="h-full rounded-full bg-gradient-to-r from-[#5a6ff2] to-[#a3b1fb] transition-[width] duration-700 ease-out" style={{ width: `${avancementNoms * 100}%` }} />
              </div>
            </div>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Barre du haut : recherche, état de la source, mise à jour */}
        <header className="zone-sombre relative flex items-center gap-2 px-3 py-2.5 lg:pr-4 lg:pl-1">
          {/* Ouverture des données : fine barre de progression, visible sur tous les écrans */}
          {ouverture && (
            <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden" aria-hidden="true">
              <div
                className={`h-full bg-cyan-400 transition-[width] duration-300 ease-out ${avancementOuverture == null ? 'w-1/3 animate-pulse' : ''}`}
                style={avancementOuverture == null ? undefined : { width: `${avancementOuverture * 100}%` }}
              />
            </div>
          )}
          <button type="button" onClick={() => setMenuOuvert(true)} className="rounded-xl p-2 text-slate-700 hover:bg-white/10 hover:text-white lg:hidden" aria-label="Ouvrir le menu et les filtres">
            <Menu className="size-5" />
          </button>
          <label className="relative flex min-w-0 flex-1 items-center md:max-w-lg">
            <Search className="pointer-events-none absolute left-3 size-4 text-slate-400" aria-hidden="true" />
            <input
              ref={champRecherche}
              type="search"
              value={filtres.recherche}
              onChange={(e) => setFiltres((f) => ({ ...f, recherche: e.target.value }))}
              placeholder="Rechercher un acheteur, un titulaire, un objet, un CPV…"
              aria-label="Rechercher dans les marchés"
              className="w-full rounded-full border border-white/10 bg-white/[0.06] py-2 pr-3 pl-9 text-[13px] text-slate-900 outline-none placeholder:text-slate-400 transition focus:border-cyan-400 focus:bg-white/[0.1] sm:pr-16"
            />
            <kbd className="pointer-events-none absolute right-3 hidden rounded-md border border-white/15 px-1.5 py-px text-[10px] font-medium text-slate-400 sm:block">Ctrl K</kbd>
          </label>

          <div className="ml-auto flex items-center gap-2">
            {ouverture ? (
              <span className="hidden items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-700 ring-1 ring-white/15 tabular md:inline-flex" role="status">
                <LoaderCircle className="size-3.5 animate-spin" />
                {telechargement
                  ? `Téléchargement des données… ${avancementOuverture == null ? mo(telechargement.recu) : `${Math.round(avancementOuverture * 100)} %`}`
                  : 'Ouverture des données…'}
              </span>
            ) : (
              <span
                className={`hidden max-w-[22rem] items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium xl:inline-flex ${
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
                {source.type === 'demo' ? <FlaskConical className="size-3.5 shrink-0" /> : <Database className="size-3.5 shrink-0" />}
                <span className="truncate">{source.type === 'demo' ? 'Données simulées' : source.libelle}</span>
              </span>
            )}
            {source.type !== 'demo' && (
              <button
                type="button"
                onClick={revenirDemo}
                className="rounded-xl p-2 text-slate-500 hover:bg-white/10 hover:text-white"
                title="Revenir au jeu de démonstration (oublie les données enregistrées sur ce poste)"
                aria-label="Revenir au jeu de démonstration"
              >
                <RotateCcw className="size-4" />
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
              className="bouton-accent flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-semibold disabled:opacity-50 sm:px-4"
            >
              <CloudDownload className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Mettre à jour</span>
              {nouvellePublication && <span className="rounded-full bg-amber-300 px-1.5 py-px text-[10px] font-bold tracking-wide text-navy-950 uppercase">nouveau</span>}
            </button>
          </div>
        </header>

        {/* Espace de travail */}
        <main ref={zoneContenu} className="espace-clair thin-scroll flex min-w-0 flex-1 flex-col overflow-y-auto rounded-t-[22px] lg:mr-2 lg:mb-2 lg:rounded-[24px]">
          <div className="flex min-h-full flex-col gap-4 p-4 lg:p-6">
            {/* En-tête de la vue */}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  Observatoire <ChevronRight className="size-3" aria-hidden="true" /> {vue.section}
                </p>
                <p className="mt-2 text-[10px] font-semibold tracking-[0.14em] text-slate-500 uppercase">
                  {dateLongue(today)}
                  {source.type === 'demo' && <span className="ml-2 rounded-full bg-amber-100 px-1.5 py-px tracking-normal text-amber-800 normal-case">données simulées</span>}
                </p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 lg:text-[28px]">
                  {onglet === 'carte' ? (
                    <>
                      {salutation},{' '}
                      {kpis.renouvellements12 ? (
                        <>
                          <span className="text-cyan-600">{nombre(kpis.renouvellements12)} échéances</span> à préparer
                        </>
                      ) : (
                        <span className="text-cyan-600">aucune échéance sous 12 mois</span>
                      )}
                    </>
                  ) : (
                    vue.label
                  )}
                </h1>
                <p className="mt-1 text-[13px] text-slate-600">
                  {onglet === 'carte'
                    ? `${nombre(kpis.sourcingOuvert)} en sourcing ou publication · ${nombre(nbAcheteurs)} acheteurs · ${nombre(selection.length)} marchés dans la sélection`
                    : vue.description}
                </p>
              </div>
              {AVEC_HORIZON.has(onglet) && (
                <div
                  className={`hidden transition-opacity md:block ${surCarte && echeanceCarte ? 'opacity-45 hover:opacity-100' : ''}`}
                  title={surCarte && echeanceCarte ? 'Sur la carte, le filtre « Fin de marché » remplace l’horizon. Choisir un horizon retire ce filtre.' : undefined}
                >
                  <Segmented
                    label="Horizon de renouvellement"
                    valeur={filtres.horizon}
                    onChange={(horizon) => {
                      setFiltres((f) => ({ ...f, horizon }));
                      // Le dernier choix l'emporte : un horizon choisi sur la carte retire la plage de fin de marché
                      if (surCarte) setFiltresCarte((f) => ({ ...f, echeance: null }));
                    }}
                    options={HORIZONS.map((h) => ({ id: h.id, label: h.court }))}
                  />
                </div>
              )}
            </div>

            {/* Raccourcis */}
            {onglet === 'carte' && (
              // shrink-0 : une rangée défilante peut sinon être écrasée par la colonne flexible
              <div className="thin-scroll -mx-1 -my-1 flex shrink-0 gap-2 overflow-x-auto px-1 py-1">
                {raccourcis.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={r.action}
                    disabled={r.desactive}
                    className="carte-vivante flex min-w-[11.5rem] flex-1 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left shadow-sm disabled:opacity-50"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-cyan-50 text-cyan-700 ring-1 ring-cyan-100">
                      <r.icon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[12px] font-semibold text-slate-900">{r.titre}</span>
                      <span className="block truncate text-[11px] text-slate-500">{r.detail}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Contenu de la vue : rejoué à chaque changement de vue (apparition des blocs, compteurs) */}
            <div key={onglet} className="entree-vue flex flex-1 flex-col gap-4">
              {avecMarches && <KpiStrip k={kpis} onEcheances={onglet !== 'radar' ? () => allerA('radar') : undefined} />}

              {/* Historique 2018-2023 : lu à la demande (horizon « Tout », Tendances) */}
              {avecMarches && besoinHistorique && historiqueValide && ['chargement', 'erreur'].includes(historique.etat) && (
                <div
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${historique.etat === 'erreur' ? 'bg-amber-50 text-amber-900 ring-1 ring-amber-200' : 'bg-cyan-50 text-cyan-900 ring-1 ring-cyan-100'}`}
                  role="status"
                >
                  {historique.etat === 'chargement' ? <LoaderCircle className="size-3.5 animate-spin" /> : <TriangleExclamationPoint className="size-3.5" />}
                  {historique.etat === 'chargement'
                    ? 'Ajout de l’historique 2018-2023 (marchés échus de l’ancien format)…'
                    : `Historique 2018-2023 indisponible (${historique.message}) : seuls les marchés depuis 2024 et ceux encore en cours sont affichés.`}
                </div>
              )}
              {avecMarches && besoinHistorique && historiqueValide && historique.etat === 'ok' && (
                <p className="-mt-2 flex items-center gap-1.5 px-1 text-[11px] text-slate-500">
                  <History className="size-3.5 text-cyan-600" aria-hidden="true" />
                  Historique inclus : {nombre(historique.marches.length)} marchés échus notifiés de 2018 à 2023 (ancien format des DECP).
                </p>
              )}

              {(filtresActifs || (surCarte && carteFiltree)) && avecMarches && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span>
                    <strong className="text-slate-900">{nombre(selection.length)}</strong> marchés sur {nombre(base.length)}
                  </span>
                  {filtres.recherche && (
                    <button
                      type="button"
                      onClick={() => setFiltres((f) => ({ ...f, recherche: '' }))}
                      className="inline-flex items-center gap-1 rounded-full bg-cyan-100 px-2 py-0.5 font-medium text-cyan-900 hover:bg-cyan-200"
                    >
                      « {filtres.recherche} » <X className="size-3" />
                    </button>
                  )}
                  {filtres.region && (
                    <button type="button" onClick={() => setRegion(null)} className="inline-flex items-center gap-1 rounded-full bg-cyan-100 px-2 py-0.5 font-medium text-cyan-900 hover:bg-cyan-200">
                      {REGIONS[filtres.region]} <X className="size-3" />
                    </button>
                  )}
                  {surCarte && filtresCarte.echeance && (
                    <button
                      type="button"
                      onClick={() => setFiltresCarte((f) => ({ ...f, echeance: null }))}
                      className="inline-flex items-center gap-1 rounded-full bg-cyan-100 px-2 py-0.5 font-medium text-cyan-900 hover:bg-cyan-200"
                    >
                      Fin {libelleEcheance(filtresCarte.echeance)} <X className="size-3" />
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

              {onglet === 'carte' && <CarteFiltres filtres={filtresCarte} setFiltres={setFiltresCarte} marches={baseCarte} geo={geo} region={filtres.region} onDepartement={setDepartement} />}

              {onglet === 'carte' && (
                // Écran étroit (carte puis liste empilées) : hauteur du contenu, pour que le pied de page ne chevauche pas la liste
                <div className="grid min-h-[560px] shrink-0 gap-4 xl:flex-1 xl:shrink xl:grid-cols-[minmax(0,1fr)_370px]">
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
                  {/* Opportunités : panneau bleu nuit, recalculé à chaque filtre ou clic sur la carte */}
                  <section className="zone-sombre panneau-direct relative max-h-[calc(100vh-140px)] min-h-[420px] overflow-hidden rounded-2xl" aria-label="Opportunités prioritaires">
                    {!acheteurActif && (
                      <span
                        className="absolute top-4 right-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-300/25"
                        title="Liste recalculée en direct à chaque filtre ou clic sur la carte (données DECP mises à jour chaque nuit)"
                      >
                        <span className="point-direct size-1.5 rounded-full bg-emerald-400" aria-hidden="true" /> En direct
                      </span>
                    )}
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
              {onglet === 'consultations' && (
                <ConsultationsView filtres={filtres} geo={geo} today={today} acheteursConnus={acheteursConnus} onFiche={setFiche} onCompte={setNbConsultations} />
              )}
              {onglet === 'cadre' && <CadreView />}
            </div>

            <footer className="pt-1 text-center text-[10px] text-slate-500">
              {source.type === 'demo'
                ? 'Démonstration : marchés fictifs (objets, montants, dates et attributions inventés). Contours : Etalab, contours administratifs 2024.'
                : `Source : ${source.libelle}${
                    memoire.etat === 'ok' ? ` (enregistrée sur ce poste le ${dateFr(memoire.le)})` : memoire.etat === 'partage' ? ` (mise à jour automatique du ${dateFr(memoire.le)})` : ''
                  }${sirene.total ? ' · noms et catégories d’entreprises : API Recherche d’entreprises (SIRENE)' : ''}. Contours : Etalab, contours administratifs 2024.`}
            </footer>
          </div>
        </main>
      </div>

      {importOuvert && geo && <ImportDialog geo={geo} sourceActuelle={source} onClose={() => setImportOuvert(false)} onImport={charger} />}
      {fiche && <FicheAcheteur id={fiche} marches={base} today={today} onClose={() => setFiche(null)} onVoirCarte={voirSurCarte} />}
    </div>
  );
}

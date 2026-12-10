import { useEffect, useMemo, useRef, useState } from 'react';
import { geoConicConformal, geoMercator, geoPath } from 'd3-geo';
import { scaleQuantile, scaleSqrt } from 'd3-scale';
import { zoom as d3zoom, zoomIdentity } from 'd3-zoom';
import { select } from 'd3-selection';
import { ZoomIn, ZoomOut, Maximize2, MapPin, Globe2, CornerLeftUp, MousePointerClick } from 'lucide-react';
import { DROM, DROM_REGIONS, REGIONS, STATUTS, TYPE_BY_ID } from '../data/referentiels.js';
import { parZone, parAcheteur } from '../lib/metier.js';
import { euroCompact, dateFr, nombre } from '../lib/format.js';
import { useCompteur } from '../hooks/useCompteur.js';
import { Segmented, StatutBadge } from './ui.jsx';

const W = 980;
const H = 780;
const INSET = { x: 12, y: 12, w: 170, h: 136, gap: 12 };
const METRO_BOX = [
  [205, 16],
  [W - 16, H - 16],
];
// Bord gauche de la métropole visible (à droite des encarts DROM)
const X_METRO = INSET.x + INSET.w + 8;
// Rampe séquentielle bleue pour fond clair (une seule teinte : faibles valeurs claires, fortes valeurs foncées)
const RAMPE = ['#cce3fd', '#84b9f3', '#338ced', '#1b64be', '#0e3d7e'];
const RAMPE_PAR_CLASSES = { 1: [2], 2: [1, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4] };
const VIDE = '#eef2f7';
const ENCRE_MARQUEUR = '#0b1f3a';
const SEPARATION = '#ffffff';
const SELECTION = '#06b6d4';

// Marqueurs colorés selon l'urgence de la prochaine échéance de l'acheteur (mêmes teintes que les pastilles de statut)
const STATUT_COULEUR = Object.fromEntries(STATUTS.map((s) => [s.id, s.couleur]));
const COULEUR_MARQUEUR = { ...STATUT_COULEUR, veille: '#ffffff', echu: '#94a3b8' };
const MARQUEUR_NEUTRE = new Set(['veille', 'echu']);
const PRIORITE = { publication: 3, sourcing: 2, preparer: 1 };

const METRIQUES = [
  { id: 'montant', label: 'Montant attribué' },
  { id: 'opportunites', label: 'Opportunités à travailler', aide: 'Marchés en publication imminente, en sourcing ouvert ou dont le sourcing s’ouvre dans moins de 6 mois.' },
  { id: 'renouvellements', label: 'Renouvellements ≤ 24 mois' },
  { id: 'nombre', label: 'Nombre de marchés' },
];

const MAX_MARQUEURS = 600;
// Zoom maximal : de quoi cadrer Paris ou les petits départements de la petite couronne
const MAX_ZOOM = 40;
// À partir de ce zoom, les noms des principaux acheteurs et des départements s'affichent
const SEUIL_ETIQUETTES = 1.8;
const MAX_ETIQUETTES = 10;

// Codes DROM : les codes de région 01 à 06 sont aussi des codes de département de métropole (Ain, Aisne…)
const estDrom = (code, niv) => (niv === 'region' ? DROM_REGIONS.has(code) : String(code).startsWith('97'));
const mouvementReduit = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const tronquer = (texte, max) => (texte.length > max ? `${texte.slice(0, max - 1).trimEnd()}…` : texte);
const rangFr = (n) => `${n}${n === 1 ? 'er' : 'e'}`;

export default function FranceMap({ geo, marches, today, regionActive, onRegion, depActif = null, onDepartement, acheteurActif, onAcheteur }) {
  const [niveau, setNiveau] = useState('region');
  const [metrique, setMetrique] = useState('montant');
  const [inclureCentrales, setInclureCentrales] = useState(false);
  const [transform, setTransform] = useState(zoomIdentity);
  const [tip, setTip] = useState(null);
  const [pxParUnite, setPxParUnite] = useState(0.7);
  const svgRef = useRef(null);
  const zoomRef = useRef(null);
  const conteneurRef = useRef(null);
  // Maille choisie avant le passage automatique aux départements (rétablie quand la sélection est retirée)
  const niveauAvantZoom = useRef(null);

  /* ——— Projections : métropole (conique conforme) + 5 encarts DROM (Mercator) ——— */
  const { metroProj, metroPath, encarts } = useMemo(() => {
    const metro = { type: 'FeatureCollection', features: geo.regions.features.filter((f) => !DROM_REGIONS.has(f.properties.code)) };
    const metroProj = geoConicConformal().parallels([44, 49]).rotate([-3, 0]).fitExtent(METRO_BOX, metro);
    const encarts = DROM.map((d, i) => {
      const feature = geo.regions.features.find((f) => f.properties.code === d.region);
      const x = INSET.x;
      const y = INSET.y + i * (INSET.h + INSET.gap);
      const proj = geoMercator().fitExtent(
        [
          [x + 12, y + 26],
          [x + INSET.w - 12, y + INSET.h - 10],
        ],
        feature,
      );
      return { ...d, x, y, w: INSET.w, h: INSET.h, proj, path: geoPath(proj) };
    });
    return { metroProj, metroPath: geoPath(metroProj), encarts };
  }, [geo]);

  const encartParRegion = useMemo(() => new Map(encarts.map((e) => [e.region, e])), [encarts]);
  const encartParDep = useMemo(() => new Map(encarts.map((e) => [e.dep, e])), [encarts]);
  // Centres des départements de métropole (coordonnées de la carte), pour leurs noms au zoom
  const centresDep = useMemo(
    () => geo.departements.features.filter((f) => !estDrom(f.properties.code, 'dep')).map((f) => ({ code: f.properties.code, nom: f.properties.nom, c: metroPath.centroid(f) })),
    [geo, metroPath],
  );

  /* ——— Zone sélectionnée : département, sinon région ——— */
  const featureDep = useMemo(() => (depActif ? (geo.departements.features.find((f) => f.properties.code === depActif) ?? null) : null), [geo, depActif]);
  const featureRegion = useMemo(() => (regionActive ? (geo.regions.features.find((f) => f.properties.code === regionActive) ?? null) : null), [geo, regionActive]);
  const zone = featureDep ? { f: featureDep, niv: 'dep' } : featureRegion ? { f: featureRegion, niv: 'region' } : null;
  const cleZone = zone ? `${zone.niv}:${zone.f.properties.code}` : '';

  /* ——— Zoom (métropole uniquement) ——— */
  useEffect(() => {
    const z = d3zoom()
      .scaleExtent([1, MAX_ZOOM])
      .clickDistance(5) // tolère un léger mouvement entre appui et relâchement : le clic reste un clic
      .extent([
        [0, 0],
        [W, H],
      ])
      .translateExtent([
        [0, 0],
        [W, H],
      ])
      .on('zoom', (e) => setTransform(e.transform));
    zoomRef.current = z;
    const svg = svgRef.current;
    select(svg).call(z).on('dblclick.zoom', null);
    return () => select(svg).on('.zoom', null);
  }, []);

  // Taille réelle d'une unité de la carte à l'écran : les textes gardent une taille lisible quel que soit l'écran
  useEffect(() => {
    const svg = svgRef.current;
    const mesurer = () => {
      const r = svg.getBoundingClientRect();
      const e = Math.min(r.width / W, r.height / H);
      if (e > 0) setPxParUnite(e);
    };
    mesurer();
    const ro = new ResizeObserver(mesurer);
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);
  const u = (px) => px / pxParUnite;

  const animer = (t, duree) => {
    const sel = select(svgRef.current);
    if (mouvementReduit()) sel.call(zoomRef.current.transform, t);
    else sel.transition().duration(duree).call(zoomRef.current.transform, t);
  };

  // Cadrage de la zone sélectionnée : elle remplit la partie métropole de la carte, avec une marge
  const cadrageZone = () => {
    if (!zone || estDrom(zone.f.properties.code, zone.niv)) return zoomIdentity;
    const [[x0, y0], [x1, y1]] = metroPath.bounds(zone.f);
    const marge = 40;
    const k = Math.min(MAX_ZOOM, 0.92 * Math.min((W - X_METRO - 2 * marge) / Math.max(1, x1 - x0), (H - 2 * marge) / Math.max(1, y1 - y0)));
    return zoomIdentity
      .translate((X_METRO + W) / 2, H / 2)
      .scale(Math.max(1, k))
      .translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
  };

  // Sélection d'un département ou d'une région (carte, liste ou panneau) : zoom animé dessus, vue France sinon
  useEffect(() => {
    animer(cadrageZone(), zone ? 750 : 600);
    // Dans une zone, la maille départements donne la vue détaillée ; la maille d'origine revient ensuite
    if (zone && niveau === 'region') {
      niveauAvantZoom.current = 'region';
      setNiveau('dep');
    } else if (!zone && niveauAvantZoom.current) {
      setNiveau(niveauAvantZoom.current);
      niveauAvantZoom.current = null;
    }
    // Ne se rejoue qu'au changement de zone
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleZone, metroPath]);

  const choisirNiveau = (n) => {
    niveauAvantZoom.current = null;
    setNiveau(n);
  };
  const zoomer = (facteur) => select(svgRef.current).transition().duration(250).call(zoomRef.current.scaleBy, facteur);
  const recentrer = () => animer(cadrageZone(), 450);
  const franceEntiere = () => {
    onDepartement?.(null);
    onRegion(null);
  };

  /* ——— Données ——— */
  const features = niveau === 'region' ? geo.regions.features : geo.departements.features;
  const valeurs = useMemo(() => parZone(marches, niveau, metrique, today, inclureCentrales), [marches, niveau, metrique, today, inclureCentrales]);

  const { echelle, legende } = useMemo(() => {
    const vals = [...valeurs.values()].map((v) => v.valeur).filter((v) => v > 0);
    const nClasses = Math.min(5, new Set(vals).size);
    if (!nClasses) return { echelle: () => VIDE, legende: [] };
    const couleurs = RAMPE_PAR_CLASSES[nClasses].map((i) => RAMPE[i]);
    const q = scaleQuantile().domain(vals).range(couleurs);
    const seuils = q.quantiles();
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const bornes = [min, ...seuils, max];
    const fmt = metrique === 'montant' ? euroCompact : (v) => nombre(Math.round(v));
    const legende = couleurs.map((c, i) => ({ couleur: c, libelle: `${fmt(bornes[i])} – ${fmt(bornes[i + 1])}` }));
    return { echelle: q, legende };
  }, [valeurs, metrique]);

  // Synthèse de la zone sélectionnée : chiffres clés et rang parmi les zones de même maille
  const synthese = useMemo(() => {
    if (!zone) return null;
    const { niv } = zone;
    const code = zone.f.properties.code;
    const parZoneNiv = parZone(marches, niv, metrique, today, inclureCentrales);
    const classement = [...parZoneNiv.entries()].filter(([, v]) => v.valeur > 0).sort((a, b) => b[1].valeur - a[1].valeur);
    const v = parZoneNiv.get(code) ?? { montant: 0, nombre: 0, renouvellements: 0, opportunites: 0 };
    const ids = new Set();
    for (const m of marches) {
      if (!inclureCentrales && m.acheteur.type === 'centrale') continue;
      if ((niv === 'dep' ? m.acheteur.dep : m.acheteur.region) === code) ids.add(m.acheteur.id);
    }
    const nbDeps = niv === 'region' ? geo.departements.features.filter((f) => f.properties.region === code).length : 0;
    return {
      ...v,
      niv,
      acheteurs: ids.size,
      rang: classement.findIndex(([c]) => c === code) + 1,
      total: classement.length,
      nom: niv === 'dep' ? `${zone.f.properties.nom} (${code})` : REGIONS[code],
      sousTitre: niv === 'dep' ? REGIONS[zone.f.properties.region] : `Région · ${nbDeps} département${nbDeps > 1 ? 's' : ''}`,
    };
  }, [cleZone, marches, metrique, today, inclureCentrales, geo]); // eslint-disable-line react-hooks/exhaustive-deps

  const estompe = (a) => Boolean((regionActive && a.acheteur.region !== regionActive) || (depActif && a.acheteur.dep !== depActif));

  const acheteurs = useMemo(
    () =>
      parAcheteur(marches)
        .filter((a) => a.acheteur.lat != null && a.acheteur.region)
        .sort((a, b) => b.montant - a.montant),
    [marches],
  );
  // Échelle plafonnée au 2 % des plus gros (les accords-cadres nationaux, valeur maximale de plusieurs Md€, écraseraient sinon tous les autres)
  const rayon = useMemo(() => {
    const ref = acheteurs[Math.min(acheteurs.length - 1, Math.floor(acheteurs.length * 0.02))]?.montant || 1;
    return scaleSqrt().domain([0, ref]).range([3.5, 19]).clamp(true);
  }, [acheteurs]);
  // Lisibilité et fluidité : au plus MAX_MARQUEURS acheteurs. Dans une zone sélectionnée, tous ses acheteurs
  // sont gardés en priorité (vue complète du département), complétés par les plus gros montants ailleurs.
  const affiches = useMemo(() => {
    if (acheteurs.length <= MAX_MARQUEURS) return acheteurs;
    const dansZone = (a) => (depActif ? a.acheteur.dep === depActif : regionActive ? a.acheteur.region === regionActive : false);
    const deLaZone = depActif || regionActive ? acheteurs.filter(dansZone).slice(0, MAX_MARQUEURS) : [];
    const gardes = new Set(deLaZone.map((a) => a.acheteur.id));
    const ailleurs = acheteurs.filter((a) => !gardes.has(a.acheteur.id)).slice(0, Math.max(0, MAX_MARQUEURS - deLaZone.length));
    const liste = [...deLaZone, ...ailleurs];
    if (acheteurActif && !liste.some((a) => a.acheteur.id === acheteurActif)) {
      const actif = acheteurs.find((a) => a.acheteur.id === acheteurActif);
      if (actif) liste.push(actif);
    }
    return liste;
  }, [acheteurs, acheteurActif, depActif, regionActive]);
  // Ordre de tracé : zone sélectionnée au-dessus, puis les petits sur les gros (aucun marqueur masqué), les plus urgents devant à taille égale
  const ordonnes = useMemo(
    () =>
      [...affiches].sort(
        (a, b) =>
          Number(estompe(b)) - Number(estompe(a)) ||
          rayon(b.montant) - rayon(a.montant) ||
          (PRIORITE[a.prochain?.statut] ?? 0) - (PRIORITE[b.prochain?.statut] ?? 0),
      ),
    [affiches, rayon, depActif, regionActive], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const projeter = (a) => {
    const enc = encartParRegion.get(a.acheteur.region);
    return enc ? enc.proj([a.acheteur.lon, a.acheteur.lat]) : metroProj([a.acheteur.lon, a.acheteur.lat]);
  };

  const cheminZone = (f) => {
    const code = f.properties.code;
    if (estDrom(code, niveau)) return (niveau === 'region' ? encartParRegion.get(code) : encartParDep.get(code))?.path(f);
    return metroPath(f);
  };

  /* ——— Infobulle ——— */
  const placerTip = (e, contenu) => {
    const r = conteneurRef.current.getBoundingClientRect();
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, largeur: r.width, contenu });
  };

  const tipZone = (e, f) => {
    const code = f.properties.code;
    const v = valeurs.get(code);
    const regionCode = niveau === 'region' ? code : f.properties.region;
    const parDep = niveau === 'dep' && onDepartement;
    const dejaActive = parDep ? depActif === code : regionActive === regionCode;
    placerTip(
      e,
      <div className="space-y-1">
        <div className="font-semibold">
          {f.properties.nom}
          {niveau === 'dep' && <span className="font-normal text-slate-300"> ({code}) · {REGIONS[regionCode]}</span>}
        </div>
        {v ? (
          <div className="grid grid-cols-[auto_auto] gap-x-3 text-[12px] text-slate-200 tabular">
            <span>Montant attribué</span>
            <span className="text-right font-semibold text-white">{euroCompact(v.montant)}</span>
            <span>Marchés</span>
            <span className="text-right">{nombre(v.nombre)}</span>
            <span>Opportunités à travailler</span>
            <span className="text-right">{nombre(v.opportunites)}</span>
            <span>Renouvellements ≤ 24 mois</span>
            <span className="text-right">{nombre(v.renouvellements)}</span>
          </div>
        ) : (
          <div className="text-[12px] text-slate-300">Aucun marché dans la sélection</div>
        )}
        <div className="pt-1 text-[11px] text-cyan-300">
          {dejaActive ? 'Cliquer pour retirer la sélection' : `Cliquer pour zoomer sur ${parDep ? 'le département' : 'la région'}`}
        </div>
      </div>,
    );
  };

  const tipAcheteur = (e, a) => {
    const p = a.prochain;
    placerTip(
      e,
      <div className="space-y-1.5">
        <div>
          <div className="font-semibold leading-tight">{a.acheteur.nom}</div>
          <div className="text-[11px] text-slate-300">
            {TYPE_BY_ID[a.acheteur.type]?.label} · {a.acheteur.ville}
            {a.acheteur.dep ? ` (${a.acheteur.dep})` : ''}
          </div>
        </div>
        <div className="text-[12px] text-slate-200 tabular">
          {a.marches.length} marché{a.marches.length > 1 ? 's' : ''} · <span className="font-semibold text-white">{euroCompact(a.montant)}</span>
        </div>
        {p && (
          <div className="rounded-md bg-white/10 p-2 text-[12px]">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-[11px] uppercase tracking-wide text-slate-300">Prochaine échéance</span>
              <StatutBadge statut={p.statut} compact />
            </div>
            <div className="leading-snug text-white">{p.objet}</div>
            <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-slate-200 tabular">
              <span className="text-slate-400">Titulaire sortant</span>
              <span>{p.titulaire}</span>
              <span className="text-slate-400">Montant</span>
              <span>{euroCompact(p.montant)} HT</span>
              <span className="text-slate-400">Fin</span>
              <span>{dateFr(p.fin)}</span>
            </div>
          </div>
        )}
        <div className="text-[11px] text-cyan-300">Cliquer pour ouvrir la fiche acheteur</div>
      </div>,
    );
  };

  const k = transform.k;
  // Au zoom, les marqueurs grossissent un peu (jusqu'à × 1,8) : plus visibles et plus faciles à cliquer
  const grossissement = Math.min(1.8, 1 + Math.log2(k) * 0.2);
  const zonesMetro = features.filter((f) => !estDrom(f.properties.code, niveau));
  const zonesDrom = features.filter((f) => estDrom(f.properties.code, niveau));
  const codeRegionDe = (f) => (niveau === 'region' ? f.properties.code : f.properties.region);

  // Zone mise en avant : le département sélectionné, sinon la région sélectionnée ; les autres sont estompées
  const enAvant = (f) => {
    if (depActif) return niveau === 'dep' ? f.properties.code === depActif : f.properties.code === featureDep?.properties.region;
    if (regionActive) return codeRegionDe(f) === regionActive;
    return null;
  };

  const dessinerZone = (f) => {
    const code = f.properties.code;
    const v = valeurs.get(code);
    const actif = enAvant(f);
    return (
      <path
        key={code}
        d={cheminZone(f)}
        fill={v && v.valeur > 0 ? echelle(v.valeur) : VIDE}
        stroke={SEPARATION}
        strokeWidth={niveau === 'region' ? 1.2 : 0.6}
        opacity={actif === false ? 0.42 : 1}
        className="cursor-pointer transition-opacity duration-300 hover:opacity-80"
        onMouseMove={(e) => tipZone(e, f)}
        onMouseLeave={() => setTip(null)}
        onClick={() =>
          niveau === 'dep' && onDepartement
            ? onDepartement(depActif === code ? null : code)
            : onRegion(regionActive === codeRegionDe(f) ? null : codeRegionDe(f))
        }
      />
    );
  };

  // Contour de la sélection : liseré blanc sous un trait foncé, lisible sur toutes les teintes de la carte
  const contour = (d, cle, epais) =>
    d && (
      <g key={cle} pointerEvents="none">
        <path d={d} fill="none" stroke="#ffffff" strokeWidth={epais ? 6 : 4.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <path d={d} fill="none" stroke={ENCRE_MARQUEUR} strokeWidth={epais ? 2.6 : 1.8} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </g>
    );
  const contoursMetro = [
    featureRegion && !estDrom(regionActive, 'region') && contour(metroPath(featureRegion), 'reg', false),
    featureDep && !estDrom(depActif, 'dep') && contour(metroPath(featureDep), 'dep', true),
  ];
  const contoursEncart = (enc) => [
    featureRegion && regionActive === enc.region && contour(enc.path(featureRegion), 'reg', false),
    featureDep && depActif === enc.dep && contour(enc.path(featureDep), 'dep', true),
  ];

  const dessinerMarqueur = (a, echelleK = 1) => {
    const pt = projeter(a);
    if (!pt) return null;
    const r = (rayon(a.montant) * (echelleK > 1 ? grossissement : 1)) / echelleK;
    const actif = acheteurActif === a.acheteur.id;
    const centrale = a.acheteur.type === 'centrale';
    const statut = a.prochain?.statut;
    const neutre = !statut || MARQUEUR_NEUTRE.has(statut);
    const props = {
      fill: COULEUR_MARQUEUR[statut] ?? '#ffffff',
      stroke: actif ? SELECTION : neutre ? ENCRE_MARQUEUR : '#ffffff',
      strokeWidth: actif ? 3 : neutre ? 1.25 : 1.5,
      vectorEffect: 'non-scaling-stroke',
    };
    return (
      <g
        key={a.acheteur.id}
        transform={`translate(${pt[0]},${pt[1]})`}
        opacity={estompe(a) ? 0.3 : 1}
        className="cursor-pointer"
        onMouseMove={(e) => tipAcheteur(e, a)}
        onMouseLeave={() => setTip(null)}
        onClick={(e) => {
          e.stopPropagation();
          onAcheteur(a.acheteur.id);
        }}
      >
        {/* zone de clic plus large que la marque */}
        <circle r={Math.max(r, 7 / echelleK)} fill="transparent" />
        {centrale ? (
          <path d={`M0,${-r * 1.25} L${r * 1.25},0 L0,${r * 1.25} L${-r * 1.25},0 Z`} {...props} />
        ) : (
          <circle r={r} {...props} fillOpacity={0.95} />
        )}
      </g>
    );
  };

  const acheteursMetro = ordonnes.filter((a) => !DROM_REGIONS.has(a.acheteur.region));
  const acheteursDrom = ordonnes.filter((a) => DROM_REGIONS.has(a.acheteur.region));

  /* ——— Étiquettes au zoom : noms des principaux acheteurs et des départements visibles, sans chevauchement ——— */
  const etiquettes = { acheteurs: [], deps: [] };
  if (k >= SEUIL_ETIQUETTES) {
    const boites = [];
    const libre = (b) => !boites.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
    const dansCadre = (x, y) => x > X_METRO + u(6) && x < W - u(6) && y > u(6) && y < H - u(6);
    const largeurTexte = (texte, fs, gras) => texte.length * fs * (gras ? 0.6 : 0.55);
    const placerDep = (d) => {
      const [x, y] = transform.apply(d.c);
      if (!dansCadre(x, y)) return;
      const fs = u(10.5);
      const w = largeurTexte(d.nom, fs, false);
      const b = { x0: x - w / 2, x1: x + w / 2, y0: y - fs * 0.7, y1: y + fs * 0.7 };
      if (!libre(b)) return;
      boites.push(b);
      etiquettes.deps.push({ ...d, x, y, fs });
    };

    const fs = u(11.5);
    const candidats = acheteursMetro
      .filter((a) => !estompe(a))
      .map((a) => {
        const pt = projeter(a);
        return pt ? { a, x: transform.applyX(pt[0]), y: transform.applyY(pt[1]) } : null;
      })
      .filter((c) => c && dansCadre(c.x, c.y))
      .sort((p, q) => q.a.montant - p.a.montant)
      .slice(0, 60);
    for (const c of candidats) {
      if (etiquettes.acheteurs.length >= MAX_ETIQUETTES) break;
      const nom = tronquer(c.a.acheteur.nom, 30);
      const w = largeurTexte(nom, fs, true);
      const r = rayon(c.a.montant) * grossissement * (c.a.acheteur.type === 'centrale' ? 1.25 : 1) + u(4);
      let x0 = c.x + r;
      if (x0 + w > W - u(4)) x0 = c.x - r - w;
      // Ni à droite ni à gauche sans sortir du cadre (écran étroit) : pas d'étiquette plutôt qu'un nom coupé
      if (x0 < X_METRO + u(4)) continue;
      const b = { x0, x1: x0 + w, y0: c.y - fs * 0.65, y1: c.y + fs * 0.65 };
      if (!libre(b)) continue;
      boites.push(b);
      etiquettes.acheteurs.push({ ...c, nom, x0, fs });
    }

    // Le département sélectionné est déjà nommé dans le bandeau : on nomme ses voisins pour se repérer
    if (niveau === 'dep') for (const d of centresDep) if (d.code !== depActif) placerDep(d);
  }
  const halo = { stroke: '#ffffff', strokeWidth: u(3), strokeLinejoin: 'round', paintOrder: 'stroke' };

  const metriqueCourante = METRIQUES.find((m) => m.id === metrique);

  return (
    <div className="flex h-full min-h-[420px] w-full flex-col">
      {/* Contrôles : bandeau au-dessus de la carte, pour ne jamais masquer le nord du territoire */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2">
        <Segmented
          label="Maille"
          valeur={niveau}
          onChange={choisirNiveau}
          options={[
            { id: 'region', label: 'Régions' },
            { id: 'dep', label: 'Départements' },
          ]}
        />
        <select
          aria-label="Indicateur de la carte"
          value={metrique}
          onChange={(e) => setMetrique(e.target.value)}
          title={metriqueCourante.aide ?? ''}
          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
        >
          {METRIQUES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-[11px] text-slate-600" title="Les centrales d’achat portent des marchés à portée nationale : les compter gonfle fortement leur département.">
          <input type="checkbox" checked={inclureCentrales} onChange={(e) => setInclureCentrales(e.target.checked)} className="accent-cyan-600" />
          Inclure les centrales d’achat
        </label>
        {!zone && (
          <span className="ml-auto hidden items-center gap-1.5 text-[11px] text-slate-500 lg:inline-flex">
            <MousePointerClick className="size-3.5 text-cyan-600" aria-hidden="true" /> Cliquez sur une région ou un département pour zoomer dessus
          </span>
        )}
      </div>

      {/* Zone sélectionnée : chiffres clés, rang, retour */}
      {synthese && (
        <div key={cleZone} className="apparition flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-cyan-100 bg-cyan-50/70 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-cyan-600 text-white shadow-sm">
              <MapPin className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[14px] font-semibold text-slate-900">{synthese.nom}</div>
              <div className="truncate text-[11px] text-slate-500">{synthese.sousTitre}</div>
            </div>
          </div>
          <dl className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Chiffre label="Montant attribué" valeur={synthese.montant} format={euroCompact} />
            <Chiffre label="Marchés" valeur={synthese.nombre} />
            <Chiffre label="Acheteurs" valeur={synthese.acheteurs} />
            <Chiffre label="Opportunités" valeur={synthese.opportunites} accent titre={METRIQUES[1].aide} />
            <Chiffre label="Renouv. ≤ 24 mois" valeur={synthese.renouvellements} />
          </dl>
          {synthese.rang > 0 && (
            <span className="rounded-full bg-white px-2.5 py-1 text-[11px] text-slate-600 ring-1 ring-slate-200" title={`Classement selon l’indicateur « ${metriqueCourante.label} »`}>
              <strong className="text-slate-900">{rangFr(synthese.rang)}</strong> / {synthese.total} {synthese.niv === 'dep' ? 'départements' : 'régions'} · {metriqueCourante.label.toLowerCase()}
            </span>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            {depActif && regionActive && (
              <button
                type="button"
                onClick={() => onDepartement?.(null)}
                className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
              >
                <CornerLeftUp className="size-3.5" aria-hidden="true" /> {REGIONS[regionActive]}
              </button>
            )}
            <button
              type="button"
              onClick={franceEntiere}
              className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
            >
              <Globe2 className="size-3.5" aria-hidden="true" /> France entière
            </button>
          </div>
        </div>
      )}

      <div ref={conteneurRef} className="relative min-h-0 flex-1 overflow-hidden">
        {/* Zoom (coin nord-est : hors territoire) */}
        <div className="absolute top-3 right-3 z-10">
          <div className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
            <button type="button" onClick={() => zoomer(1.6)} className="p-1.5 text-slate-600 hover:bg-slate-50" aria-label="Zoomer" title="Zoomer">
              <ZoomIn className="size-4" />
            </button>
            <button type="button" onClick={() => zoomer(1 / 1.6)} className="border-t border-slate-100 p-1.5 text-slate-600 hover:bg-slate-50" aria-label="Dézoomer" title="Dézoomer">
              <ZoomOut className="size-4" />
            </button>
            <button
              type="button"
              onClick={recentrer}
              className="border-t border-slate-100 p-1.5 text-slate-600 hover:bg-slate-50"
              aria-label={zone ? 'Recentrer sur la sélection' : 'Recentrer sur la France'}
              title={zone ? 'Recentrer sur la sélection' : 'Recentrer sur la France'}
            >
              <Maximize2 className="size-4" />
            </button>
          </div>
        </div>

        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="map-area h-full w-full touch-none select-none" role="img" aria-label="Carte de France des marchés publics IT">
          <defs>
            <clipPath id="clip-metro">
              <rect x={X_METRO} y={0} width={W - X_METRO} height={H} />
            </clipPath>
          </defs>

          {/* Métropole (zoomable) */}
          <g clipPath="url(#clip-metro)">
            <g transform={transform.toString()}>
              {zonesMetro.map(dessinerZone)}
              {contoursMetro}
              {acheteursMetro.map((a) => dessinerMarqueur(a, k))}
            </g>
            {/* Noms, à taille constante à l'écran */}
            <g pointerEvents="none">
              {etiquettes.deps.map((d) => (
                <text
                  key={`nd-${d.code}`}
                  x={d.x}
                  y={d.y}
                  fontSize={d.fs}
                  fontWeight={500}
                  fill="#334155"
                  textAnchor="middle"
                  dominantBaseline="central"
                  {...halo}
                >
                  {d.nom}
                </text>
              ))}
            </g>
            <g>
              {etiquettes.acheteurs.map((e) => (
                <text
                  key={`na-${e.a.acheteur.id}`}
                  x={e.x0}
                  y={e.y}
                  fontSize={e.fs}
                  fontWeight={600}
                  fill={ENCRE_MARQUEUR}
                  dominantBaseline="central"
                  className="cursor-pointer"
                  onMouseMove={(ev) => tipAcheteur(ev, e.a)}
                  onMouseLeave={() => setTip(null)}
                  onClick={() => onAcheteur(e.a.acheteur.id)}
                  {...halo}
                >
                  {e.nom}
                </text>
              ))}
            </g>
          </g>

          {/* Encarts DROM (échelles différentes, non zoomables) */}
          {encarts.map((enc) => {
            const zones = zonesDrom.filter((f) => (niveau === 'region' ? f.properties.code === enc.region : f.properties.code === enc.dep));
            const selectionne = regionActive === enc.region || depActif === enc.dep;
            return (
              <g key={enc.region}>
                <rect x={enc.x} y={enc.y} width={enc.w} height={enc.h} rx={10} fill="#f8fafc" stroke={selectionne ? ENCRE_MARQUEUR : '#e2e8f0'} strokeWidth={selectionne ? 2 : 1} />
                <text x={enc.x + 10} y={enc.y + 20} fontSize={15} fontWeight={600} fill={selectionne ? ENCRE_MARQUEUR : '#64748b'}>
                  {enc.nom}
                </text>
                {zones.map(dessinerZone)}
                {contoursEncart(enc)}
                {acheteursDrom.filter((a) => a.acheteur.region === enc.region).map((a) => dessinerMarqueur(a, 1))}
              </g>
            );
          })}
        </svg>

        {/* Infobulle */}
        {tip && (
          <div
            className="pointer-events-none absolute z-20 max-w-[300px] rounded-lg bg-navy-900/95 px-3 py-2 text-[13px] text-white shadow-xl ring-1 ring-white/10"
            style={{
              left: tip.x + 300 + 16 > tip.largeur ? tip.x - 300 - 12 : tip.x + 14,
              top: Math.max(8, tip.y - 20),
            }}
          >
            {tip.contenu}
          </div>
        )}
      </div>

      {/* Légende (sous la carte, pour ne masquer aucun territoire) */}
      <div className="space-y-1.5 border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold text-slate-800">
            {metriqueCourante.label}
            <span className="font-normal text-slate-500"> · par {niveau === 'region' ? 'région' : 'département'}</span>
          </span>
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular">
            {legende.map((l) => (
              <li key={l.couleur} className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-4 rounded-sm" style={{ backgroundColor: l.couleur }} />
                {l.libelle}
              </li>
            ))}
            <li className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-4 rounded-sm ring-1 ring-slate-200" style={{ backgroundColor: VIDE }} />
              Aucun marché
            </li>
          </ul>
          {!inclureCentrales && <span className="text-[10px] text-slate-400">Hors centrales d’achat (marchés à portée nationale).</span>}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold text-slate-800">
            Acheteurs
            <span className="font-normal text-slate-500"> · taille = montant · couleur = prochaine échéance</span>
          </span>
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {STATUTS.map((s) => (
              <li key={s.id} className="flex items-center gap-1.5">
                <svg width="12" height="12" aria-hidden="true">
                  <circle cx="6" cy="6" r="4.5" fill={COULEUR_MARQUEUR[s.id]} stroke={MARQUEUR_NEUTRE.has(s.id) ? ENCRE_MARQUEUR : 'none'} strokeWidth="1.25" />
                </svg>
                {s.label}
              </li>
            ))}
            <li className="flex items-center gap-1.5">
              <svg width="13" height="13" aria-hidden="true">
                <path d="M6.5,1 L12,6.5 L6.5,12 L1,6.5 Z" fill="#ffffff" stroke={ENCRE_MARQUEUR} strokeWidth="1.25" />
              </svg>
              Centrale d’achat
            </li>
          </ul>
          {acheteurs.length > affiches.length && (
            <span className="text-[10px] text-slate-400">
              {nombre(affiches.length)} affichés sur {nombre(acheteurs.length)}
              {zone ? ' (tous ceux de la zone sélectionnée, puis les plus gros montants)' : ' (les plus gros montants)'}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Chiffre clé du bandeau de zone : la valeur défile jusqu'à sa cible. */
function Chiffre({ label, valeur, format = (v) => nombre(Math.round(v)), accent = false, titre }) {
  const v = useCompteur(valeur);
  return (
    <div className="leading-tight" title={titre}>
      <dt className="text-[10px] font-medium tracking-wide text-slate-500 uppercase">{label}</dt>
      <dd className={`text-[14px] font-semibold tabular ${accent ? 'text-cyan-700' : 'text-slate-900'}`}>{format(v)}</dd>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { geoConicConformal, geoMercator, geoPath } from 'd3-geo';
import { scaleQuantile, scaleSqrt } from 'd3-scale';
import { zoom as d3zoom, zoomIdentity } from 'd3-zoom';
import { select } from 'd3-selection';
import { ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';
import { DROM, DROM_REGIONS, REGIONS, TYPE_BY_ID } from '../data/referentiels.js';
import { parZone, parAcheteur } from '../lib/metier.js';
import { euroCompact, dateFr, nombre } from '../lib/format.js';
import { Segmented, StatutBadge } from './ui.jsx';

const W = 980;
const H = 780;
const INSET = { x: 12, y: 12, w: 170, h: 136, gap: 12 };
const METRO_BOX = [
  [205, 16],
  [W - 16, H - 16],
];
// Rampe séquentielle bleue pour fond sombre (une seule teinte : faibles valeurs foncées, fortes valeurs claires)
const RAMPE = ['#0f4a96', '#1b64be', '#338ced', '#6aabf1', '#b6d5f8'];
const RAMPE_PAR_CLASSES = { 1: [2], 2: [1, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4] };
const VIDE = '#243149';
const ENCRE_MARQUEUR = '#0b1f3a';
const COULEUR_CENTRALE = '#f47230';
const SEPARATION = '#081427';
const SELECTION = '#22d3ee';

const METRIQUES = [
  { id: 'montant', label: 'Montant attribué' },
  { id: 'renouvellements', label: 'Renouvellements ≤ 24 mois' },
  { id: 'nombre', label: 'Nombre de marchés' },
];

const MAX_MARQUEURS = 600;

const estDrom = (code) => DROM_REGIONS.has(code) || String(code).startsWith('97');

export default function FranceMap({ geo, marches, today, regionActive, onRegion, depActif = null, onDepartement, acheteurActif, onAcheteur }) {
  const [niveau, setNiveau] = useState('region');
  const [metrique, setMetrique] = useState('montant');
  const [inclureCentrales, setInclureCentrales] = useState(false);
  const [transform, setTransform] = useState(zoomIdentity);
  const [tip, setTip] = useState(null);
  const svgRef = useRef(null);
  const zoomRef = useRef(null);
  const conteneurRef = useRef(null);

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

  /* ——— Zoom (métropole uniquement) ——— */
  useEffect(() => {
    const z = d3zoom()
      .scaleExtent([1, 10])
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
    select(svgRef.current).call(z).on('dblclick.zoom', null);
    return () => select(svgRef.current).on('.zoom', null);
  }, []);

  const zoomer = (facteur) => select(svgRef.current).transition().duration(250).call(zoomRef.current.scaleBy, facteur);
  const reinitialiser = () => select(svgRef.current).transition().duration(300).call(zoomRef.current.transform, zoomIdentity);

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

  const acheteurs = useMemo(
    () =>
      parAcheteur(marches)
        .filter((a) => a.acheteur.lat != null && a.acheteur.region)
        .sort((a, b) => b.montant - a.montant),
    [marches],
  );
  // Lisibilité et fluidité : au plus MAX_MARQUEURS acheteurs (les plus gros montants) + l'acheteur sélectionné
  const affiches = useMemo(() => {
    if (acheteurs.length <= MAX_MARQUEURS) return acheteurs;
    const top = acheteurs.slice(0, MAX_MARQUEURS);
    const actif = acheteurActif && !top.some((a) => a.acheteur.id === acheteurActif) ? acheteurs.find((a) => a.acheteur.id === acheteurActif) : null;
    return actif ? [...top, actif] : top;
  }, [acheteurs, acheteurActif]);
  // Échelle plafonnée au 2 % des plus gros (les accords-cadres nationaux, valeur maximale de plusieurs Md€, écraseraient sinon tous les autres)
  const rayon = useMemo(() => {
    const ref = acheteurs[Math.min(acheteurs.length - 1, Math.floor(acheteurs.length * 0.02))]?.montant || 1;
    return scaleSqrt().domain([0, ref]).range([3.5, 19]).clamp(true);
  }, [acheteurs]);

  const projeter = (a) => {
    const enc = encartParRegion.get(a.acheteur.region);
    return enc ? enc.proj([a.acheteur.lon, a.acheteur.lat]) : metroProj([a.acheteur.lon, a.acheteur.lat]);
  };

  const cheminZone = (f) => {
    const code = f.properties.code;
    if (niveau === 'region' && DROM_REGIONS.has(code)) return encartParRegion.get(code)?.path(f);
    if (niveau === 'dep' && estDrom(code)) return encartParDep.get(code)?.path(f);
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
            <span className="text-right">{v.nombre}</span>
            <span>Renouvellements ≤ 24 mois</span>
            <span className="text-right">{v.renouvellements}</span>
          </div>
        ) : (
          <div className="text-[12px] text-slate-300">Aucun marché dans la sélection</div>
        )}
        <div className="pt-1 text-[11px] text-cyan-300">
          {niveau === 'dep' && onDepartement
            ? `Cliquer pour ${depActif === code ? 'retirer le filtre' : 'filtrer sur le département'}`
            : `Cliquer pour ${regionActive === regionCode ? 'retirer le filtre' : 'filtrer sur la région'}`}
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
  const zonesMetro = features.filter((f) => !estDrom(f.properties.code));
  const zonesDrom = features.filter((f) => estDrom(f.properties.code));
  const codeRegionDe = (f) => (niveau === 'region' ? f.properties.code : f.properties.region);

  // Zone mise en avant : le département filtré (en maille départements), sinon la région filtrée
  const enAvant = (f) => {
    if (depActif && niveau === 'dep') return f.properties.code === depActif;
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
        opacity={actif === false ? 0.45 : 1}
        className="cursor-pointer transition-opacity hover:opacity-80"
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

  const contourActif = (liste, chemin) =>
    (regionActive || depActif) &&
    liste
      .filter((f) => (regionActive && codeRegionDe(f) === regionActive) || (niveau === 'dep' && depActif && f.properties.code === depActif))
      .map((f) => (
        <path
          key={`sel-${f.properties.code}`}
          d={chemin(f)}
          fill="none"
          stroke={SELECTION}
          strokeWidth={niveau === 'dep' && f.properties.code === depActif ? 3 : 2.2}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ));

  // Département filtré, entouré aussi en maille régions
  const contourDep = (encart) => {
    if (!depActif || niveau === 'dep') return null;
    const f = geo.departements.features.find((d) => d.properties.code === depActif);
    if (!f || Boolean(encart) !== estDrom(depActif) || (encart && encart.dep !== depActif)) return null;
    const d = encart ? encart.path(f) : metroPath(f);
    return <path key={`dep-${depActif}`} d={d} fill="none" stroke={SELECTION} strokeWidth={2.5} strokeDasharray="4 2" vectorEffect="non-scaling-stroke" pointerEvents="none" />;
  };

  const dessinerMarqueur = (a, echelleK = 1) => {
    const pt = projeter(a);
    if (!pt) return null;
    const r = rayon(a.montant) / echelleK;
    const actif = acheteurActif === a.acheteur.id;
    const centrale = a.acheteur.type === 'centrale';
    const estompe = (regionActive && a.acheteur.region !== regionActive) || (depActif && a.acheteur.dep !== depActif);
    const props = {
      fill: centrale ? COULEUR_CENTRALE : '#ffffff',
      stroke: actif ? SELECTION : centrale ? '#ffffff' : ENCRE_MARQUEUR,
      strokeWidth: actif ? 3 : 1.5,
      vectorEffect: 'non-scaling-stroke',
    };
    return (
      <g
        key={a.acheteur.id}
        transform={`translate(${pt[0]},${pt[1]})`}
        opacity={estompe ? 0.35 : 1}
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
          <circle r={r} {...props} fillOpacity={0.92} />
        )}
      </g>
    );
  };

  const acheteursMetro = affiches.filter((a) => !DROM_REGIONS.has(a.acheteur.region));
  const acheteursDrom = affiches.filter((a) => DROM_REGIONS.has(a.acheteur.region));

  return (
    <div className="flex h-full min-h-[420px] w-full flex-col">
      {/* Contrôles : bandeau au-dessus de la carte, pour ne jamais masquer le nord du territoire */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2">
          <Segmented
            label="Maille"
            valeur={niveau}
            onChange={setNiveau}
            options={[
              { id: 'region', label: 'Régions' },
              { id: 'dep', label: 'Départements' },
            ]}
          />
          <select
            aria-label="Indicateur de la carte"
            value={metrique}
            onChange={(e) => setMetrique(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
          >
            {METRIQUES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        <label className="flex items-center gap-2 text-[11px] text-slate-600">
          <input type="checkbox" checked={inclureCentrales} onChange={(e) => setInclureCentrales(e.target.checked)} className="accent-cyan-600" />
          Inclure les centrales d’achat dans la choroplèthe
        </label>
      </div>

      <div ref={conteneurRef} className="relative min-h-0 flex-1 overflow-hidden">
      {/* Zoom (coin nord-est : hors territoire) */}
      <div className="absolute top-3 right-3 z-10">
        <div className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <button type="button" onClick={() => zoomer(1.6)} className="p-1.5 text-slate-600 hover:bg-slate-50" aria-label="Zoomer">
            <ZoomIn className="size-4" />
          </button>
          <button type="button" onClick={() => zoomer(1 / 1.6)} className="border-t border-slate-100 p-1.5 text-slate-600 hover:bg-slate-50" aria-label="Dézoomer">
            <ZoomOut className="size-4" />
          </button>
          <button type="button" onClick={reinitialiser} className="border-t border-slate-100 p-1.5 text-slate-600 hover:bg-slate-50" aria-label="Recentrer">
            <Maximize2 className="size-4" />
          </button>
        </div>
      </div>

      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="map-area h-full w-full touch-none select-none" role="img" aria-label="Carte de France des marchés publics IT">
        <defs>
          <clipPath id="clip-metro">
            <rect x={INSET.x + INSET.w + 8} y={0} width={W - INSET.w - INSET.x - 8} height={H} />
          </clipPath>
        </defs>

        {/* Métropole (zoomable) */}
        <g clipPath="url(#clip-metro)">
          <g transform={transform.toString()}>
            {zonesMetro.map(dessinerZone)}
            {contourActif(zonesMetro, metroPath)}
            {contourDep(null)}
            {acheteursMetro.map((a) => dessinerMarqueur(a, k))}
          </g>
        </g>

        {/* Encarts DROM (échelles différentes, non zoomables) */}
        {encarts.map((enc) => {
          const zones = zonesDrom.filter((f) => (niveau === 'region' ? f.properties.code === enc.region : f.properties.code === enc.dep));
          return (
            <g key={enc.region}>
              <rect x={enc.x} y={enc.y} width={enc.w} height={enc.h} rx={10} fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.12)" />
              <text x={enc.x + 10} y={enc.y + 20} fontSize={15} fontWeight={600} fill="#93a3ba">
                {enc.nom}
              </text>
              {zones.map(dessinerZone)}
              {contourActif(zones, enc.path)}
              {contourDep(enc)}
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
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-600">
        <span className="font-semibold text-slate-800">
          {METRIQUES.find((m) => m.id === metrique).label}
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
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <svg width="14" height="14" aria-hidden="true">
              <circle cx="7" cy="7" r="5" fill="#fff" stroke={ENCRE_MARQUEUR} strokeWidth="1.5" />
            </svg>
            Acheteur (taille = montant)
            {acheteurs.length > MAX_MARQUEURS && (
              <span className="text-slate-400">
                {' '}
                · {nombre(MAX_MARQUEURS)} plus gros sur {nombre(acheteurs.length)}
              </span>
            )}
          </span>
          <span className="flex items-center gap-1.5">
            <svg width="14" height="14" aria-hidden="true">
              <path d="M7,1 L13,7 L7,13 L1,7 Z" fill={COULEUR_CENTRALE} />
            </svg>
            Centrale d’achat
          </span>
        </span>
        {!inclureCentrales && <span className="text-[10px] text-slate-400">Choroplèthe hors centrales d’achat (marchés à portée nationale).</span>}
      </div>
    </div>
  );
}

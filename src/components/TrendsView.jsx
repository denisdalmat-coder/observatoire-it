import { useMemo, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LineChart, Line, ReferenceLine, Cell, LabelList } from 'recharts';
import { Info } from 'lucide-react';
import { parAnnee, topTitulaires, repartitionCategories, frequenceCriteres, parSegment, concentrationParSegment } from '../lib/metier.js';
import { euroCompact, pct, nombre } from '../lib/format.js';
import { CATEGORIES_ENTREPRISE, SEGMENTS } from '../data/referentiels.js';
import { Carte, Segmented, SegmentIcon } from './ui.jsx';
import { titulaireIdentifie } from './CarteFiltres.jsx';

const TOP_INITIAL = { mesure: 'montant', categorie: 'toutes', segment: 'tous', annee: 'toutes', identifies: true };
const CHAMP = 'rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700';

// Palette catégorielle validée pour fond sombre (ordre fixe ; gris « non déterminé » séparé par la luminosité)
const SERIE = { s1: '#338ced', s2: '#e76624', s3: '#00a888' };
const COULEUR_CATEGORIE = { GE: SERIE.s1, ETI: SERIE.s2, PME: SERIE.s3, ND: '#b4bcc8' };
const AXE = { fontSize: 11, fill: '#93a3ba' };
const GRILLE = 'rgba(255,255,255,0.08)';
const LIGNE_AXE = { stroke: 'rgba(255,255,255,0.22)' };
const CURSEUR = { fill: 'rgba(255,255,255,0.06)' };
// Couleur de la surface (verre sur bleu nuit) : séparation entre segments empilés
const SURFACE = '#172640';
const ETIQUETTE = '#e2e8f0';
const ETIQUETTE_SUR_BARRE = '#0b1424';

function InfoBulle({ children }) {
  return <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg tabular">{children}</div>;
}

function Legende({ items }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm" style={{ backgroundColor: i.couleur }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

function Titre({ titre, valeur, detail }) {
  return (
    <div>
      <div className="text-sm font-semibold text-slate-900">{titre}</div>
      {valeur && (
        <div className="mt-0.5 text-xs text-slate-500">
          <span className="font-semibold text-slate-800">{valeur}</span> {detail}
        </div>
      )}
    </div>
  );
}

function niveauHHI(h) {
  if (h == null) return { label: '—', classe: 'text-slate-400' };
  if (h < 1500) return { label: 'Peu concentré', classe: 'text-emerald-700' };
  if (h < 2500) return { label: 'Modérément concentré', classe: 'text-amber-700' };
  return { label: 'Fortement concentré', classe: 'text-red-700' };
}

export default function TrendsView({ marches, onTitulaire }) {
  const [mesureOpex, setMesureOpex] = useState('montant');
  const [top, setTop] = useState(TOP_INITIAL);
  const majTop = (patch) => setTop((t) => ({ ...t, ...patch }));
  const annees = useMemo(() => parAnnee(marches), [marches]);
  const anneesTop = useMemo(() => [...new Set(marches.map((m) => m.anneeNotification))].sort((a, b) => b - a), [marches]);
  // Top 10 des titulaires, selon ses propres critères (taille, segment, année, mesure)
  const classement = useMemo(() => {
    const sel = marches.filter(
      (m) =>
        (top.categorie === 'toutes' || m.categorieTitulaire === top.categorie) &&
        (top.segment === 'tous' || m.segment === top.segment) &&
        (top.annee === 'toutes' || m.anneeNotification === Number(top.annee)) &&
        (!top.identifies || titulaireIdentifie(m.titulaire)),
    );
    const tous = topTitulaires(sel, Infinity);
    if (top.mesure === 'nombre') tous.sort((a, b) => b.nombre - a.nombre || b.montant - a.montant);
    const liste = tous.slice(0, 10);
    const total = sel.reduce((s, m) => s + (m.montantNet ?? m.montant), 0);
    const part = top.mesure === 'nombre' ? (sel.length ? liste.reduce((s, t) => s + t.nombre, 0) / sel.length : null) : total ? liste.reduce((s, t) => s + t.montant, 0) / total : null;
    return { liste, nbTitulaires: tous.length, part };
  }, [marches, top]);
  const titulaires = classement.liste;
  const valeurTop = (v) => (top.mesure === 'nombre' ? `${nombre(v)} marché${v > 1 ? 's' : ''}` : euroCompact(v));
  const topModifie = JSON.stringify(top) !== JSON.stringify(TOP_INITIAL);
  const categories = useMemo(() => repartitionCategories(marches), [marches]);
  const criteres = useMemo(() => frequenceCriteres(marches), [marches]);
  const segments = useMemo(() => parSegment(marches), [marches]);
  const concentration = useMemo(() => new Map(concentrationParSegment(marches).map((c) => [c.segment, c])), [marches]);

  const donneesOpex = annees.map((a) => ({
    annee: String(a.annee),
    CapEx: mesureOpex === 'montant' ? 1 - a.partOpexMontant : 1 - a.partOpexNombre,
    OpEx: mesureOpex === 'montant' ? a.partOpexMontant : a.partOpexNombre,
    capex: a.capex,
    opex: a.opex,
    nbCapex: a.nbCapex,
    nbOpex: a.nbOpex,
  }));
  const premier = donneesOpex[0];
  const dernier = donneesOpex[donneesOpex.length - 1];
  const donneesEnv = annees.map((a) => ({ annee: String(a.annee), part: a.partEnv, nb: a.nbEnv, total: a.nombre }));
  const envDernier = donneesEnv[donneesEnv.length - 1];

  if (!marches.length) {
    return <div className="p-10 text-center text-sm text-slate-500">Aucun marché ne correspond aux filtres.</div>;
  }

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-lg bg-white px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200">
        <Info className="mt-0.5 size-3.5 shrink-0 text-cyan-600" aria-hidden="true" />
        Tendances calculées par année de notification, sur tous les marchés de la sélection (filtres appliqués, hors horizon de renouvellement).
      </p>

      <div className="grid gap-4 xl:grid-cols-2">
        {/* 1. CapEx → OpEx */}
        <Carte>
          <div className="flex items-start justify-between gap-3 px-4 pt-4">
            <Titre
              titre="Bascule CapEx → OpEx"
              valeur={premier && dernier ? `${pct(premier.OpEx)} → ${pct(dernier.OpEx)}` : null}
              detail={`de part OpEx entre ${premier?.annee} et ${dernier?.annee} (${mesureOpex === 'montant' ? 'en montant' : 'en nombre'})`}
            />
            <Segmented
              taille="xs"
              label="Mesure"
              valeur={mesureOpex}
              onChange={setMesureOpex}
              options={[
                { id: 'montant', label: 'Montant' },
                { id: 'nombre', label: 'Nombre' },
              ]}
            />
          </div>
          <div className="px-4 pt-2">
            <Legende
              items={[
                { label: 'CapEx — acquisition (matériel, licences)', couleur: SERIE.s1 },
                { label: 'OpEx — services (cloud, infogérance, DaaS)', couleur: SERIE.s2 },
              ]}
            />
          </div>
          <div className="h-64 px-2 pb-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={donneesOpex} margin={{ top: 12, right: 12, bottom: 0, left: 0 }} barCategoryGap="28%">
                <CartesianGrid vertical={false} stroke={GRILLE} />
                <XAxis dataKey="annee" tick={AXE} tickLine={false} axisLine={LIGNE_AXE} />
                <YAxis tickFormatter={(v) => pct(v)} tick={AXE} tickLine={false} axisLine={false} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} width={44} />
                <Tooltip
                  cursor={CURSEUR}
                  content={({ active, payload, label }) =>
                    active && payload?.length ? (
                      <InfoBulle>
                        <div className="mb-1 font-semibold">{label}</div>
                        <div>
                          <span style={{ color: SERIE.s2 }}>■</span> OpEx : {pct(payload[0].payload.OpEx)} · {euroCompact(payload[0].payload.opex)} · {payload[0].payload.nbOpex} marchés
                        </div>
                        <div>
                          <span style={{ color: SERIE.s1 }}>■</span> CapEx : {pct(payload[0].payload.CapEx)} · {euroCompact(payload[0].payload.capex)} · {payload[0].payload.nbCapex} marchés
                        </div>
                      </InfoBulle>
                    ) : null
                  }
                />
                <Bar dataKey="CapEx" stackId="a" fill={SERIE.s1} stroke={SURFACE} strokeWidth={1} isAnimationActive={false} />
                <Bar dataKey="OpEx" stackId="a" fill={SERIE.s2} stroke={SURFACE} strokeWidth={1} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  <LabelList dataKey="OpEx" position="insideTop" formatter={(v) => (v >= 0.12 ? pct(v) : '')} style={{ fill: ETIQUETTE_SUR_BARRE, fontSize: 10, fontWeight: 600 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Carte>

        {/* 2. Critères environnementaux */}
        <Carte>
          <div className="px-4 pt-4">
            <Titre
              titre="Marchés intégrant un critère environnemental"
              valeur={envDernier ? pct(envDernier.part) : null}
              detail={`des marchés notifiés en ${envDernier?.annee} · obligation légale depuis le 21 août 2026`}
            />
          </div>
          <div className="h-64 px-2 pt-2 pb-3">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={donneesEnv} margin={{ top: 16, right: 20, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={GRILLE} />
                <XAxis dataKey="annee" tick={AXE} tickLine={false} axisLine={LIGNE_AXE} />
                <YAxis tickFormatter={(v) => pct(v)} tick={AXE} tickLine={false} axisLine={false} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} width={44} />
                <ReferenceLine x="2026" stroke={SERIE.s3} strokeDasharray="4 3" label={{ value: 'Loi Climat & Résilience (art. 35)', position: 'insideTopRight', fill: '#6ee7b7', fontSize: 10 }} />
                <Tooltip
                  content={({ active, payload, label }) =>
                    active && payload?.length ? (
                      <InfoBulle>
                        <div className="font-semibold">{label}</div>
                        <div>
                          {pct(payload[0].payload.part)} · {payload[0].payload.nb} / {payload[0].payload.total} marchés
                        </div>
                      </InfoBulle>
                    ) : null
                  }
                />
                <Line type="monotone" dataKey="part" stroke={SERIE.s1} strokeWidth={2} dot={{ r: 4, fill: SERIE.s1, stroke: SURFACE, strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Carte>

        {/* 3. Critères RSE les plus utilisés */}
        <Carte>
          <div className="px-4 pt-4">
            <Titre titre="Critères « numérique responsable » utilisés" valeur={criteres[0]?.label} detail="est le critère le plus fréquent" />
          </div>
          <div className="px-2 pt-2 pb-3" style={{ height: Math.max(160, criteres.length * 38 + 30) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={criteres} layout="vertical" margin={{ top: 4, right: 48, bottom: 0, left: 8 }}>
                <CartesianGrid horizontal={false} stroke={GRILLE} />
                <XAxis type="number" tick={AXE} tickLine={false} axisLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="label" tick={AXE} tickLine={false} axisLine={false} width={210} />
                <Tooltip
                  cursor={CURSEUR}
                  content={({ active, payload }) =>
                    active && payload?.length ? (
                      <InfoBulle>
                        <div className="font-semibold">{payload[0].payload.label}</div>
                        <div>
                          {payload[0].payload.nombre} marchés · {pct(payload[0].payload.part)} de la sélection
                        </div>
                      </InfoBulle>
                    ) : null
                  }
                />
                <Bar dataKey="nombre" fill={SERIE.s3} radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false}>
                  <LabelList dataKey="nombre" position="right" style={{ fill: ETIQUETTE, fontSize: 11 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Carte>

        {/* 4. Top titulaires */}
        <Carte>
          <div className="px-4 pt-4">
            <div className="flex items-start justify-between gap-3">
              <Titre
                titre="Top 10 des titulaires"
                valeur={titulaires[0]?.titulaire}
                detail={titulaires[0] ? `en tête avec ${valeurTop(titulaires[0][top.mesure])}` : null}
              />
              <Segmented
                taille="xs"
                label="Classer par"
                valeur={top.mesure}
                onChange={(mesure) => majTop({ mesure })}
                options={[
                  { id: 'montant', label: 'Montant' },
                  { id: 'nombre', label: 'Nombre' },
                ]}
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtres du Top 10">
              <select value={top.categorie} onChange={(e) => majTop({ categorie: e.target.value })} className={CHAMP} aria-label="Taille du titulaire">
                <option value="toutes">Toutes tailles</option>
                {['GE', 'ETI', 'PME', 'ND'].map((c) => (
                  <option key={c} value={c}>
                    {c === 'GE' ? 'Grandes entreprises' : c === 'ND' ? 'Taille non déterminée' : c}
                  </option>
                ))}
              </select>
              <select value={top.segment} onChange={(e) => majTop({ segment: e.target.value })} className={CHAMP} aria-label="Segment">
                <option value="tous">Tous segments</option>
                {SEGMENTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.court}
                  </option>
                ))}
              </select>
              <select value={top.annee} onChange={(e) => majTop({ annee: e.target.value })} className={CHAMP} aria-label="Année de notification">
                <option value="toutes">Toutes années</option>
                {anneesTop.map((a) => (
                  <option key={a} value={a}>
                    Notifiés en {a}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-600" title="Écarte les titulaires sans nom publié ou réduits à leur numéro SIRET">
                <input type="checkbox" checked={top.identifies} onChange={(e) => majTop({ identifies: e.target.checked })} className="accent-cyan-600" />
                Titulaires identifiés
              </label>
              {topModifie && (
                <button type="button" onClick={() => setTop(TOP_INITIAL)} className="text-[11px] font-medium text-cyan-700 hover:underline">
                  Réinitialiser
                </button>
              )}
            </div>
            <div className="mt-2">
              <Legende items={['GE', 'ETI', 'PME', 'ND'].map((c) => ({ label: CATEGORIES_ENTREPRISE[c], couleur: COULEUR_CATEGORIE[c] }))} />
            </div>
          </div>
          {titulaires.length ? (
            <>
              <div className="px-2 pt-2" style={{ height: Math.max(140, titulaires.length * 30 + 30) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={titulaires} layout="vertical" margin={{ top: 4, right: 72, bottom: 0, left: 8 }}>
                    <CartesianGrid horizontal={false} stroke={GRILLE} />
                    <XAxis type="number" tickFormatter={top.mesure === 'nombre' ? nombre : euroCompact} tick={AXE} tickLine={false} axisLine={false} allowDecimals={false} />
                    <YAxis type="category" dataKey="titulaire" tick={AXE} tickLine={false} axisLine={false} width={170} />
                    <Tooltip
                      cursor={CURSEUR}
                      content={({ active, payload }) =>
                        active && payload?.length ? (
                          <InfoBulle>
                            <div className="font-semibold">{payload[0].payload.titulaire}</div>
                            <div>
                              {CATEGORIES_ENTREPRISE[payload[0].payload.categorie] ?? CATEGORIES_ENTREPRISE.ND} · {euroCompact(payload[0].payload.montant)} · {nombre(payload[0].payload.nombre)} marchés
                            </div>
                            {onTitulaire && <div className="mt-1 text-cyan-700">Cliquer pour voir ses marchés sur la carte</div>}
                          </InfoBulle>
                        ) : null
                      }
                    />
                    <Bar
                      dataKey={top.mesure}
                      radius={[0, 4, 4, 0]}
                      barSize={16}
                      isAnimationActive={false}
                      cursor={onTitulaire ? 'pointer' : undefined}
                      onClick={(d) => onTitulaire?.(d?.titulaire ?? d?.payload?.titulaire)}
                    >
                      {titulaires.map((t) => (
                        <Cell key={t.titulaire} fill={COULEUR_CATEGORIE[t.categorie] ?? COULEUR_CATEGORIE.ND} />
                      ))}
                      <LabelList dataKey={top.mesure} position="right" formatter={top.mesure === 'nombre' ? nombre : euroCompact} style={{ fill: ETIQUETTE, fontSize: 11 }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="px-4 pt-1 pb-3 text-[10px] text-slate-400">
                Ces {titulaires.length} titulaires réunissent {pct(classement.part)} {top.mesure === 'nombre' ? 'des marchés' : 'du montant'} de la sélection ({nombre(classement.nbTitulaires)} titulaires au total).
                {onTitulaire && ' Cliquer une barre pour voir les marchés du titulaire sur la carte.'}
              </p>
            </>
          ) : (
            <p className="px-4 pt-6 pb-8 text-center text-xs text-slate-500">Aucun titulaire ne correspond à ces critères.</p>
          )}
        </Carte>

        {/* 5. PME / ETI / GE */}
        <Carte>
          <div className="px-4 pt-4">
            <Titre
              titre="Grands comptes vs PME / ETI"
              valeur={pct((categories[1]?.PME ?? 0) + (categories[1]?.ETI ?? 0))}
              detail={`des marchés remportés par des PME / ETI, mais ${pct((categories[0]?.PME ?? 0) + (categories[0]?.ETI ?? 0))} du montant`}
            />
            <div className="mt-2">
              <Legende items={['GE', 'ETI', 'PME', 'ND'].map((c) => ({ label: CATEGORIES_ENTREPRISE[c], couleur: COULEUR_CATEGORIE[c] }))} />
            </div>
          </div>
          <div className="h-36 px-2 pt-2 pb-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categories} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }} barCategoryGap="30%">
                <XAxis type="number" domain={[0, 1]} tickFormatter={(v) => pct(v)} tick={AXE} tickLine={false} axisLine={false} ticks={[0, 0.25, 0.5, 0.75, 1]} />
                <YAxis type="category" dataKey="mesure" tick={AXE} tickLine={false} axisLine={false} width={70} />
                <Tooltip
                  cursor={CURSEUR}
                  content={({ active, payload, label }) =>
                    active && payload?.length ? (
                      <InfoBulle>
                        <div className="mb-1 font-semibold">En {String(label).toLowerCase()}</div>
                        {['GE', 'ETI', 'PME', 'ND'].map((c) => (
                          <div key={c}>
                            <span style={{ color: COULEUR_CATEGORIE[c] }}>■</span> {CATEGORIES_ENTREPRISE[c]} : {pct(payload[0].payload[c])}
                          </div>
                        ))}
                      </InfoBulle>
                    ) : null
                  }
                />
                {['GE', 'ETI', 'PME', 'ND'].map((c, i, arr) => (
                  <Bar key={c} dataKey={c} stackId="cat" fill={COULEUR_CATEGORIE[c]} stroke={SURFACE} strokeWidth={1} radius={i === arr.length - 1 ? [0, 4, 4, 0] : 0} isAnimationActive={false}>
                    <LabelList dataKey={c} position="center" formatter={(v) => (v >= 0.08 ? pct(v) : '')} style={{ fill: ETIQUETTE_SUR_BARRE, fontSize: 10, fontWeight: 600 }} />
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Carte>

        {/* 6. Segments : volume, concurrence, concentration */}
        <Carte>
          <div className="px-4 pt-4">
            <Titre titre="Segments : volume, concurrence et concentration" valeur={segments[0]?.label} detail={`concentre le plus gros volume (${euroCompact(segments[0]?.montant)})`} />
          </div>
          <div className="overflow-x-auto px-4 pt-3 pb-4">
            <table className="w-full text-xs tabular">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] text-slate-500">
                  <th className="py-1.5 font-medium">Segment</th>
                  <th className="py-1.5 font-medium">Montant</th>
                  <th className="py-1.5 text-right font-medium">Marchés</th>
                  <th className="py-1.5 text-right font-medium" title="Nombre moyen d'offres reçues">Offres moy.</th>
                  <th className="py-1.5 pl-3 font-medium" title="Indice de Herfindahl-Hirschman des titulaires (en montant)">Concentration (HHI)</th>
                </tr>
              </thead>
              <tbody>
                {segments.map((s) => {
                  const c = concentration.get(s.segment);
                  const n = niveauHHI(c?.hhi);
                  const max = segments[0].montant || 1;
                  return (
                    <tr key={s.segment} className="border-b border-slate-100 last:border-0">
                      <td className="py-2">
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                          <SegmentIcon segment={s.segment} className="size-3.5 text-slate-500" />
                          {s.label}
                        </span>
                      </td>
                      <td className="py-2">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-24 rounded-full bg-slate-100">
                            <div className="h-2 rounded-full bg-[#338ced]" style={{ width: `${(s.montant / max) * 100}%` }} />
                          </div>
                          <span>{euroCompact(s.montant)}</span>
                        </div>
                      </td>
                      <td className="py-2 text-right">{nombre(s.nombre)}</td>
                      <td className="py-2 text-right">{s.offresMoy ? s.offresMoy.toFixed(1).replace('.', ',') : '—'}</td>
                      <td className="py-2 pl-3">
                        <span className={`font-medium ${n.classe}`}>{c?.hhi != null ? nombre(c.hhi) : '—'}</span> <span className="text-slate-400">{n.label}</span>
                        {c?.leader && (
                          <div className="text-[10px] text-slate-400">
                            1er : {c.leader} ({pct(c.partLeader)})
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-[10px] text-slate-400">HHI &lt; 1 500 : peu concentré · 1 500–2 500 : modérément · &gt; 2 500 : fortement concentré.</p>
          </div>
        </Carte>
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LineChart, Line, ReferenceLine, Cell, LabelList } from 'recharts';
import { Info } from 'lucide-react';
import { parAnnee, topTitulaires, repartitionCategories, frequenceCriteres, parSegment, concentrationParSegment } from '../lib/metier.js';
import { euroCompact, pct, nombre } from '../lib/format.js';
import { CATEGORIES_ENTREPRISE } from '../data/referentiels.js';
import { Carte, Segmented, SegmentIcon } from './ui.jsx';

// Palette catégorielle validée (ordre fixe) + séquentielle bleue
const SERIE = { s1: '#257de0', s2: '#f47230', s3: '#00b894' };
const COULEUR_CATEGORIE = { GE: SERIE.s1, ETI: SERIE.s2, PME: SERIE.s3, ND: '#c2c2c2' };
const AXE = { fontSize: 11, fill: '#666666' };
const GRILLE = '#e7e7e7';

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

export default function TrendsView({ marches }) {
  const [mesureOpex, setMesureOpex] = useState('montant');
  const annees = useMemo(() => parAnnee(marches), [marches]);
  const titulaires = useMemo(() => topTitulaires(marches, 10), [marches]);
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
                <XAxis dataKey="annee" tick={AXE} tickLine={false} axisLine={{ stroke: '#c2c2c2' }} />
                <YAxis tickFormatter={(v) => pct(v)} tick={AXE} tickLine={false} axisLine={false} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} width={44} />
                <Tooltip
                  cursor={{ fill: 'rgba(15,23,42,0.04)' }}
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
                <Bar dataKey="CapEx" stackId="a" fill={SERIE.s1} stroke="#ffffff" strokeWidth={1} isAnimationActive={false} />
                <Bar dataKey="OpEx" stackId="a" fill={SERIE.s2} stroke="#ffffff" strokeWidth={1} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  <LabelList dataKey="OpEx" position="insideTop" formatter={(v) => (v >= 0.12 ? pct(v) : '')} style={{ fill: '#0b0b0b', fontSize: 10, fontWeight: 600 }} />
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
                <XAxis dataKey="annee" tick={AXE} tickLine={false} axisLine={{ stroke: '#c2c2c2' }} />
                <YAxis tickFormatter={(v) => pct(v)} tick={AXE} tickLine={false} axisLine={false} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} width={44} />
                <ReferenceLine x="2026" stroke="#00b894" strokeDasharray="4 3" label={{ value: 'Loi Climat & Résilience (art. 35)', position: 'insideTopRight', fill: '#047857', fontSize: 10 }} />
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
                <Line type="monotone" dataKey="part" stroke={SERIE.s1} strokeWidth={2} dot={{ r: 4, fill: SERIE.s1, stroke: '#fff', strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={false} />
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
                  cursor={{ fill: 'rgba(15,23,42,0.04)' }}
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
                <Bar dataKey="nombre" fill="#00b894" radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false}>
                  <LabelList dataKey="nombre" position="right" style={{ fill: '#191919', fontSize: 11 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Carte>

        {/* 4. Top titulaires */}
        <Carte>
          <div className="px-4 pt-4">
            <Titre titre="Top 10 des titulaires" valeur={titulaires[0]?.titulaire} detail={`en tête avec ${euroCompact(titulaires[0]?.montant)}`} />
            <div className="mt-2">
              <Legende items={['GE', 'ETI', 'PME'].map((c) => ({ label: CATEGORIES_ENTREPRISE[c], couleur: COULEUR_CATEGORIE[c] }))} />
            </div>
          </div>
          <div className="h-80 px-2 pt-2 pb-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={titulaires} layout="vertical" margin={{ top: 4, right: 64, bottom: 0, left: 8 }}>
                <CartesianGrid horizontal={false} stroke={GRILLE} />
                <XAxis type="number" tickFormatter={euroCompact} tick={AXE} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="titulaire" tick={AXE} tickLine={false} axisLine={false} width={170} />
                <Tooltip
                  cursor={{ fill: 'rgba(15,23,42,0.04)' }}
                  content={({ active, payload }) =>
                    active && payload?.length ? (
                      <InfoBulle>
                        <div className="font-semibold">{payload[0].payload.titulaire}</div>
                        <div>
                          {CATEGORIES_ENTREPRISE[payload[0].payload.categorie]} · {euroCompact(payload[0].payload.montant)} · {payload[0].payload.nombre} marchés
                        </div>
                      </InfoBulle>
                    ) : null
                  }
                />
                <Bar dataKey="montant" radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false}>
                  {titulaires.map((t) => (
                    <Cell key={t.titulaire} fill={COULEUR_CATEGORIE[t.categorie] ?? COULEUR_CATEGORIE.ND} />
                  ))}
                  <LabelList dataKey="montant" position="right" formatter={euroCompact} style={{ fill: '#191919', fontSize: 11 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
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
                  cursor={{ fill: 'rgba(15,23,42,0.04)' }}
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
                  <Bar key={c} dataKey={c} stackId="cat" fill={COULEUR_CATEGORIE[c]} stroke="#ffffff" strokeWidth={1} radius={i === arr.length - 1 ? [0, 4, 4, 0] : 0} isAnimationActive={false}>
                    <LabelList dataKey={c} position="center" formatter={(v) => (v >= 0.08 ? pct(v) : '')} style={{ fill: c === 'GE' ? '#ffffff' : '#0b0b0b', fontSize: 10, fontWeight: 600 }} />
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
                            <div className="h-2 rounded-full bg-[#257de0]" style={{ width: `${(s.montant / max) * 100}%` }} />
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

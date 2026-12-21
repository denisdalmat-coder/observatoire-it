/**
 * Logique métier : échéances, tranches de procédure, statut commercial, score d'opportunité,
 * filtres et agrégations. Toutes les dates sont manipulées en UTC (jour civil).
 */
import {
  SEUILS,
  TYPE_BY_ID,
  TITULAIRES,
  DELAI_PUBLICATION_MOIS,
  SOURCING_JOURS,
  SEGMENTS,
  TYPES_ACHETEUR,
  TRANCHES,
  CRITERES_ENV,
} from '../data/referentiels.js';
import { normaliser } from './format.js';

const JOUR = 86_400_000;

export function parseDate(s) {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d || 1));
}
export function addMonths(date, n) {
  const d = new Date(date);
  const jour = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const dernier = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(jour, dernier));
  return d;
}
export const addDays = (date, n) => new Date(date.getTime() + n * JOUR);
export const diffDays = (a, b) => Math.round((a - b) / JOUR);
export function aujourdhui() {
  const n = new Date();
  return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const seuilUE = (acheteur) => acheteur.seuilUE ?? TYPE_BY_ID[acheteur.type]?.seuilUE ?? SEUILS.ueAutres;

/** Tranche calculée avec les seuils applicables au renouvellement (2026-2027). */
export function tranche(montant, seuil) {
  if (montant < SEUILS.dispense) return 'dispense';
  if (montant < seuil) return 'mapa';
  return 'formalisee';
}

function delaiPublicationMois(m, tr) {
  if (m.procedure === 'MS' || m.nature === 'MS') return DELAI_PUBLICATION_MOIS.subsequent;
  if (tr === 'dispense') return DELAI_PUBLICATION_MOIS.dispense;
  if (tr === 'mapa') return DELAI_PUBLICATION_MOIS.mapa;
  if (m.montant >= 10e6 || m.procedure === 'DC' || m.procedure === 'PCN') return DELAI_PUBLICATION_MOIS.formaliseeComplexe;
  return DELAI_PUBLICATION_MOIS.formalisee;
}

/**
 * Score d'opportunité indicatif (0-100) :
 *  - valeur (40 pts) : montant, échelle logarithmique de 40 k€ à 50 M€
 *  - timing (35 pts) : maximal quand la publication estimée tombe dans les 6 prochains mois
 *  - concurrence (25 pts) : peu d'offres reçues au dernier tour = marché peu disputé
 */
export function scoreOpportunite(m, today) {
  const lmin = Math.log10(40_000);
  const lmax = Math.log10(50e6);
  const valeur = clamp((Math.log10(Math.max(m.montant, 1)) - lmin) / (lmax - lmin), 0, 1) * 40;
  const moisAvantPublication = diffDays(m.publication, today) / 30.44;
  let timing;
  if (m.statut === 'echu') timing = 6;
  else if (moisAvantPublication < 0) timing = 14;
  else if (moisAvantPublication <= 6) timing = 35;
  else if (moisAvantPublication <= 12) timing = 30;
  else if (moisAvantPublication <= 24) timing = 18;
  else timing = 8;
  const n = m.nbOffres ?? 3;
  const concurrence = n <= 2 ? 25 : n <= 4 ? 16 : 8;
  return { total: Math.round(valeur + timing + concurrence), valeur: Math.round(valeur), timing, concurrence };
}

export function enrichir(m, today) {
  const debut = parseDate(m.dateNotification);
  const fin = addMonths(debut, m.dureeMois);
  const seuil = seuilUE(m.acheteur);
  const tr = tranche(m.montant, seuil);
  const publication = addMonths(fin, -delaiPublicationMois(m, tr));
  const sourcing = addDays(publication, -SOURCING_JOURS);

  let statut;
  if (fin < today) statut = 'echu';
  else if (today >= publication) statut = 'publication';
  else if (today >= sourcing) statut = 'sourcing';
  else if (diffDays(sourcing, today) <= 183) statut = 'preparer';
  else statut = 'veille';

  // Montant compté dans les totaux : partagé entre les déclarations d'un même marché (groupement, multi-titulaires)
  const montantNet = m.montant / (m.declarations ?? 1);
  const r = {
    ...m,
    montantNet,
    // Ramené à 12 mois (un marché de moins d'un an compte pour son montant)
    montantAnnuel: (montantNet * 12) / Math.max(m.dureeMois, 12),
    debut,
    fin,
    seuilUE: seuil,
    tranche: tr,
    publication,
    sourcing,
    statut,
    categorieTitulaire: m.categorieTitulaire ?? TITULAIRES[m.titulaire] ?? 'ND',
    joursAvantFin: diffDays(fin, today),
    joursAvantPublication: diffDays(publication, today),
    joursAvantSourcing: diffDays(sourcing, today),
    anneeNotification: debut.getUTCFullYear(),
    envOk: (m.criteresEnv?.length ?? 0) > 0,
    // Texte de recherche normalisé une fois pour toutes (recherche fluide sur des dizaines de milliers de marchés)
    texte: normaliser(`${m.objet} ${m.acheteur.nom} ${m.titulaire} ${m.acheteur.ville} ${m.cpv} ${m.acheteur.siren ?? ''} ${m.titulaireSiren ?? ''}`),
  };
  r.scoreDetail = scoreOpportunite(r, today);
  r.score = r.scoreDetail.total;
  return r;
}

/* ———————————————————————————— Filtres ———————————————————————————— */

export const FILTRES_INITIAUX = {
  recherche: '',
  segments: SEGMENTS.map((s) => s.id),
  types: TYPES_ACHETEUR.map((t) => t.id),
  tranches: TRANCHES.map((t) => t.id),
  horizon: 'actifs',
  region: null,
  envSeulement: false,
};

export function dansHorizon(m, horizon, today) {
  switch (horizon) {
    case 'tous':
      return true;
    case 'actifs':
      return m.joursAvantFin >= -183;
    case '6m':
      return m.fin >= today && m.fin <= addMonths(today, 6);
    case '12m':
      return m.fin >= today && m.fin <= addMonths(today, 12);
    case '24m':
      return m.fin >= today && m.fin <= addMonths(today, 24);
    case '2027-2030': {
      const y = m.fin.getUTCFullYear();
      return y >= 2027 && y <= 2030;
    }
    default:
      return true;
  }
}

export function filtrer(marches, f, today, { ignorerHorizon = false, ignorerRegion = false } = {}) {
  const q = normaliser(f.recherche.trim());
  return marches.filter((m) => {
    if (!f.segments.includes(m.segment)) return false;
    if (!f.types.includes(m.acheteur.type)) return false;
    if (!f.tranches.includes(m.tranche)) return false;
    if (!ignorerRegion && f.region && m.acheteur.region !== f.region) return false;
    if (f.envSeulement && !m.envOk) return false;
    if (!ignorerHorizon && !dansHorizon(m, f.horizon, today)) return false;
    if (q && !m.texte.includes(q)) return false;
    return true;
  });
}

/* ———————————————————————————— Agrégations ———————————————————————————— */

/** Explication du montant d'un marché (infobulle) : plafond d'accord-cadre, déclarations multiples. */
export function noteMontant(m) {
  return [
    m.nature === 'AC' ? 'Accord-cadre : montant maximum sur toute la durée, la dépense réelle est souvent inférieure' : null,
    m.declarations > 1 ? `Même marché publié ${m.declarations} fois (groupement de commandes ou plusieurs titulaires) : compté une seule fois dans les totaux` : null,
  ]
    .filter(Boolean)
    .join('. ');
}

const somme = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
// Tous les totaux utilisent le montant partagé : un marché déclaré plusieurs fois n'est compté qu'une fois
const net = (m) => m.montantNet ?? m.montant;

export function indicateurs(marches, today) {
  const total = somme(marches, net);
  const limite12 = addMonths(today, 12);
  const renouv = marches.filter((m) => m.fin >= today && m.fin <= limite12);
  const pmeEti = marches.filter((m) => m.categorieTitulaire === 'PME' || m.categorieTitulaire === 'ETI');
  const opex = marches.filter((m) => m.depense === 'opex');
  const annuel = somme(marches, (m) => m.montantAnnuel ?? 0);
  return {
    nombre: marches.length,
    montant: total,
    montantAnnuel: annuel,
    // Part des plafonds d'accords-cadres (dépense réelle inconnue, souvent inférieure)
    partAccordsCadres: annuel ? somme(marches.filter((m) => m.nature === 'AC'), (m) => m.montantAnnuel ?? 0) / annuel : null,
    declarationsMultiples: marches.filter((m) => m.declarations > 1).length,
    renouvellements12: renouv.length,
    montantRenouvellements12: somme(renouv, net),
    partPmeEtiNombre: marches.length ? pmeEti.length / marches.length : null,
    partPmeEtiMontant: total ? somme(pmeEti, net) / total : null,
    partEnv: marches.length ? marches.filter((m) => m.envOk).length / marches.length : null,
    partOpex: total ? somme(opex, net) / total : null,
    sourcingOuvert: marches.filter((m) => m.statut === 'sourcing' || m.statut === 'publication').length,
  };
}

/** Valeur par zone (code région ou département) pour la choroplèthe. */
export function parZone(marches, niveau, metrique, today, inclureCentrales) {
  const limite24 = addMonths(today, 24);
  const res = new Map();
  for (const m of marches) {
    if (!inclureCentrales && m.acheteur.type === 'centrale') continue;
    const code = niveau === 'region' ? m.acheteur.region : m.acheteur.dep;
    if (!code) continue;
    const z = res.get(code) ?? { montant: 0, nombre: 0, renouvellements: 0, opportunites: 0 };
    z.montant += net(m);
    z.nombre += 1;
    if (m.fin >= today && m.fin <= limite24) z.renouvellements += 1;
    // Opportunités à travailler : publication imminente, sourcing ouvert ou qui s'ouvre dans moins de 6 mois
    if (m.statut === 'publication' || m.statut === 'sourcing' || m.statut === 'preparer') z.opportunites += 1;
    res.set(code, z);
  }
  const valeurs = new Map();
  for (const [code, z] of res) valeurs.set(code, { ...z, valeur: z[metrique] });
  return valeurs;
}

/** Regroupe les marchés par acheteur (marqueurs de la carte). */
export function parAcheteur(marches) {
  const res = new Map();
  for (const m of marches) {
    const key = m.acheteur.id;
    const a = res.get(key) ?? { acheteur: m.acheteur, marches: [], montant: 0 };
    a.marches.push(m);
    a.montant += net(m);
    res.set(key, a);
  }
  for (const a of res.values()) {
    a.marches.sort((x, y) => x.fin - y.fin);
    a.prochain = a.marches.find((m) => m.statut !== 'echu') ?? a.marches[a.marches.length - 1];
  }
  return [...res.values()];
}

/**
 * Synthèse par acheteur (fiches et onglet Acheteurs) : volume, marchés en cours,
 * prochaine échéance, titulaires et segments principaux.
 */
export function syntheseAcheteurs(marches) {
  const res = new Map();
  for (const m of marches) {
    let a = res.get(m.acheteur.id);
    if (!a) {
      a = { acheteur: m.acheteur, marches: [], nombre: 0, actifs: 0, montant: 0, montantAnnuel: 0, prochain: null, scoreMax: 0, titulaires: new Map(), segments: new Map() };
      res.set(m.acheteur.id, a);
    }
    a.marches.push(m);
    a.nombre += 1;
    a.montant += net(m);
    a.montantAnnuel += m.montantAnnuel ?? 0;
    if (m.statut !== 'echu') {
      a.actifs += 1;
      a.scoreMax = Math.max(a.scoreMax, m.score ?? 0);
      if (!a.prochain || m.fin < a.prochain.fin) a.prochain = m;
    }
    const t = a.titulaires.get(m.titulaire) ?? { titulaire: m.titulaire, categorie: m.categorieTitulaire, montant: 0, nombre: 0 };
    t.montant += net(m);
    t.nombre += 1;
    a.titulaires.set(m.titulaire, t);
    a.segments.set(m.segment, (a.segments.get(m.segment) ?? 0) + net(m));
  }
  return [...res.values()].map((a) => {
    const titulaires = [...a.titulaires.values()].sort((x, y) => y.montant - x.montant);
    const segments = [...a.segments.entries()].map(([segment, montant]) => ({ segment, montant, part: a.montant ? montant / a.montant : 0 })).sort((x, y) => y.montant - x.montant);
    return { ...a, titulaires, segments, titulairePrincipal: titulaires[0] ?? null };
  });
}

export function parAnnee(marches) {
  const res = new Map();
  for (const m of marches) {
    const y = m.anneeNotification;
    const a = res.get(y) ?? { annee: y, capex: 0, opex: 0, nbCapex: 0, nbOpex: 0, nombre: 0, nbEnv: 0 };
    if (m.depense === 'opex') {
      a.opex += net(m);
      a.nbOpex += 1;
    } else {
      a.capex += net(m);
      a.nbCapex += 1;
    }
    a.nombre += 1;
    if (m.envOk) a.nbEnv += 1;
    res.set(y, a);
  }
  // Années presque vides (quelques marchés notifiés bien avant l'obligation de publier) : écartées des tendances
  const plancher = Math.max(0, ...[...res.values()].map((a) => a.nombre)) * 0.05;
  return [...res.values()]
    .filter((a) => a.nombre >= plancher)
    .sort((a, b) => a.annee - b.annee)
    .map((a) => ({
      ...a,
      partOpexMontant: a.capex + a.opex ? a.opex / (a.capex + a.opex) : 0,
      partOpexNombre: a.nombre ? a.nbOpex / a.nombre : 0,
      partEnv: a.nombre ? a.nbEnv / a.nombre : 0,
    }));
}

export function topTitulaires(marches, n = 10) {
  const res = new Map();
  for (const m of marches) {
    const t = res.get(m.titulaire) ?? { titulaire: m.titulaire, categorie: m.categorieTitulaire, montant: 0, nombre: 0 };
    t.montant += net(m);
    t.nombre += 1;
    res.set(m.titulaire, t);
  }
  return [...res.values()].sort((a, b) => b.montant - a.montant).slice(0, n);
}

export function repartitionCategories(marches) {
  const cats = ['GE', 'ETI', 'PME', 'ND'];
  const total = somme(marches, net) || 1;
  const nb = marches.length || 1;
  const ligne = (mesure) => {
    const o = { mesure };
    for (const c of cats) {
      const sel = marches.filter((m) => m.categorieTitulaire === c);
      o[c] = mesure === 'Montant' ? somme(sel, net) / total : sel.length / nb;
    }
    return o;
  };
  return [ligne('Montant'), ligne('Nombre')];
}

export function parSegment(marches) {
  return SEGMENTS.map((s) => {
    const sel = marches.filter((m) => m.segment === s.id);
    const avecOffres = sel.filter((m) => m.nbOffres != null);
    return {
      segment: s.id,
      label: s.court,
      montant: somme(sel, net),
      nombre: sel.length,
      offresMoy: avecOffres.length ? somme(avecOffres, (m) => m.nbOffres) / avecOffres.length : null,
    };
  }).sort((a, b) => b.montant - a.montant);
}

export function frequenceCriteres(marches) {
  const nb = marches.length || 1;
  return CRITERES_ENV.map((c) => {
    const n = marches.filter((m) => m.criteresEnv?.includes(c.id)).length;
    return { id: c.id, label: c.label, nombre: n, part: n / nb };
  })
    .filter((c) => c.nombre > 0)
    .sort((a, b) => b.nombre - a.nombre);
}

/** Indice de Herfindahl-Hirschman (0-10 000) des titulaires, par segment, en montant. */
export function concentrationParSegment(marches) {
  return SEGMENTS.map((s) => {
    const sel = marches.filter((m) => m.segment === s.id);
    const total = somme(sel, net);
    if (!total) return { segment: s.id, label: s.court, hhi: null, leader: null, partLeader: null };
    const parts = new Map();
    for (const m of sel) parts.set(m.titulaire, (parts.get(m.titulaire) ?? 0) + net(m));
    const tri = [...parts.entries()].sort((a, b) => b[1] - a[1]);
    const hhi = Math.round([...parts.values()].reduce((h, v) => h + ((v / total) * 100) ** 2, 0));
    return { segment: s.id, label: s.court, hhi, leader: tri[0][0], partLeader: tri[0][1] / total };
  });
}

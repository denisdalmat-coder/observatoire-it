/**
 * Noms et caractéristiques des acheteurs et titulaires à partir de leur SIREN.
 *
 * Les DECP au format de l'arrêté du 22/12/2022 ne publient que des identifiants (SIRET).
 * On interroge l'API Recherche d'entreprises (DINUM, gratuite, sans clé) pour obtenir :
 * nom, catégorie d'entreprise (PME / ETI / GE), nature juridique (→ type d'acheteur)
 * et coordonnées du siège (→ position sur la carte).
 *
 * Les réponses sont mémorisées sur le poste (localStorage) : seuls les nouveaux SIREN
 * sont interrogés lors des mises à jour suivantes.
 */
import { normaliser } from './format.js';
import { typeAcheteur, sousTypeAcheteur } from './decpImport.js';

const API = 'https://recherche-entreprises.api.gouv.fr/search';
const API_COMMUNES = 'https://geo.api.gouv.fr/communes?fields=nom,siren,codeDepartement,centre&format=json';
const API_EPCI = 'https://geo.api.gouv.fr/epcis?fields=nom,code,centre,codesDepartements&format=json';
const CLE_CACHE = 'observatoire-it.sirene.v1';
const DUREE_VIE_JOURS = 180;
// La limite de débit n'est pas publiée. Mesuré (déc. 2026) : rafale d'une vingtaine de requêtes,
// puis environ 30 requêtes/minute. Rythme adaptatif : ralentit à chaque refus (429),
// réaccélère doucement après une série de succès.
const INTERVALLE_MIN_MS = 1000;
const INTERVALLE_MAX_MS = 5000;

/* ——— Cache local ——— */

let cache = null; // Map siren → { n, c, j, la, lo, d, v, t } (trouvé) ou { x: 1, t } (introuvable)

function memoire() {
  if (cache) return cache;
  cache = new Map();
  try {
    const limite = Date.now() - DUREE_VIE_JOURS * 864e5;
    const brut = JSON.parse(localStorage.getItem(CLE_CACHE) || '{}');
    for (const [k, v] of Object.entries(brut)) if (v?.t > limite) cache.set(k, v);
  } catch {
    /* stockage indisponible ou illisible : cache en mémoire seulement */
  }
  return cache;
}

let minuterie = null;
function sauverPlusTard() {
  clearTimeout(minuterie);
  minuterie = setTimeout(() => {
    try {
      localStorage.setItem(CLE_CACHE, JSON.stringify(Object.fromEntries(memoire())));
    } catch {
      /* quota dépassé : le cache reste valable pour la session */
    }
  }, 1500);
}

export const estConnu = (siren) => memoire().has(siren);
export const tailleCache = () => memoire().size;

/** Entrées connues pour ces SIREN (données partagées : écrites par la mise à jour nocturne). */
export function exporterCache(sirens) {
  const c = memoire();
  const res = {};
  for (const s of sirens) if (c.has(s)) res[s] = c.get(s);
  return res;
}

/** Ajoute des entrées partagées, sans remplacer une information plus récente déjà connue ici. */
export function importerCache(entrees) {
  const c = memoire();
  const limite = Date.now() - DUREE_VIE_JOURS * 864e5;
  let n = 0;
  for (const [s, v] of Object.entries(entrees ?? {})) {
    if (!(v?.t > limite) || (c.get(s)?.t ?? 0) >= v.t) continue;
    c.set(s, v);
    n++;
  }
  if (n) sauverPlusTard();
  return n;
}

export function viderCache() {
  memoire().clear();
  try {
    localStorage.removeItem(CLE_CACHE);
  } catch {
    /* rien */
  }
}

/* ——— Interrogation de l'API ——— */

const attendre = (ms, signal) =>
  new Promise((ok, ko) => {
    const t = setTimeout(ok, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        ko(new DOMException('Arrêt demandé', 'AbortError'));
      },
      { once: true },
    );
  });

const rythme = { intervalle: 1000, succes: 0 };

/** Durée estimée (ms) pour résoudre n SIREN au rythme actuel. */
export const dureeEstimee = (n) => n * Math.max(rythme.intervalle, 2000);

/** Fiche brute de l'API Recherche d'entreprises pour un SIREN (null si inconnu), avec reprise sur saturation. */
async function chercher(siren, signal) {
  for (let essai = 0; essai < 6; essai++) {
    const r = await fetch(`${API}?${new URLSearchParams({ q: siren, page: '1', per_page: '1' })}`, { signal });
    if (r.status === 429 || r.status >= 500) {
      rythme.intervalle = Math.min(INTERVALLE_MAX_MS, Math.round(rythme.intervalle * 1.5));
      rythme.succes = 0;
      await attendre(1500 * 2 ** essai, signal);
      continue;
    }
    if (++rythme.succes >= 25) {
      rythme.intervalle = Math.max(INTERVALLE_MIN_MS, Math.round(rythme.intervalle * 0.9));
      rythme.succes = 0;
    }
    if (!r.ok) throw new Error(`API Recherche d’entreprises : réponse ${r.status}`);
    return ((await r.json()).results ?? []).find((x) => x.siren === siren) ?? null;
  }
  throw new Error('API Recherche d’entreprises saturée (trop de requêtes) : réessayez plus tard.');
}

// Tranches d'effectif salarié (codes INSEE)
const TRANCHES_EFFECTIF = {
  '00': '0 salarié', '01': '1 ou 2 salariés', '02': '3 à 5 salariés', '03': '6 à 9 salariés', 11: '10 à 19 salariés', 12: '20 à 49 salariés',
  21: '50 à 99 salariés', 22: '100 à 199 salariés', 31: '200 à 249 salariés', 32: '250 à 499 salariés', 41: '500 à 999 salariés',
  42: '1 000 à 1 999 salariés', 51: '2 000 à 4 999 salariés', 52: '5 000 à 9 999 salariés', 53: '10 000 salariés et plus',
};

/** Siège, effectif et date de création d'un organisme (fiche acheteur). */
export async function detailsOrganisme(siren, signal) {
  const e = await chercher(siren, signal);
  if (!e) return null;
  const s = e.siege ?? {};
  return {
    nom: e.nom_complet || e.nom_raison_sociale || null,
    siret: s.siret || null,
    adresse: s.adresse || null,
    effectif: TRANCHES_EFFECTIF[e.tranche_effectif_salarie] ?? null,
    anneeEffectif: e.annee_tranche_effectif_salarie || null,
    creation: e.date_creation || null,
    natureJuridique: e.nature_juridique || null,
    finess: Boolean(e.complements?.est_finess),
  };
}

async function interroger(siren, signal) {
  const e = await chercher(siren, signal);
  if (!e) return { x: 1, t: Date.now() };
  const s = e.siege ?? {};
  const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
  return {
    n: e.nom_complet || e.nom_raison_sociale || null,
    c: e.categorie_entreprise || null,
    j: e.nature_juridique || null,
    la: num(s.latitude),
    lo: num(s.longitude),
    d: s.departement || null,
    v: s.libelle_commune || null,
    t: Date.now(),
  };
}

/**
 * Résout une liste de SIREN dans l'ordre donné (les plus utiles d'abord), en ignorant ceux déjà connus.
 * @param {string[]} sirens
 * @param {{signal?: AbortSignal, onProgression?: (nouveaux: number) => void}} options
 */
export async function resoudre(sirens, { signal, onProgression } = {}) {
  const c = memoire();
  let nouveaux = 0;

  // 1. En masse via geo.api.gouv.fr (un appel chacun) : communes (SIREN 21…, ≈ 40 % des acheteurs)
  //    et intercommunalités (SIREN 20… / 24…, ≈ 20 %). En cas d'échec, l'API Recherche d'entreprises prend le relais.
  const enMasse = async (prefixes, url, versEntree) => {
    const voulus = new Set(sirens.filter((s) => prefixes.some((p) => s.startsWith(p)) && !c.has(s)));
    if (!voulus.size) return;
    try {
      const delai = AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(30000)].filter(Boolean)) : signal;
      const r = await fetch(url, { signal: delai });
      if (!r.ok) return;
      for (const el of await r.json()) {
        const e = versEntree(el);
        if (!e || !voulus.has(e.siren)) continue;
        c.set(e.siren, { ...e.infos, t: Date.now() });
        nouveaux++;
      }
      sauverPlusTard();
      onProgression?.(nouveaux, true);
    } catch (e) {
      if (signal?.aborted) throw e;
    }
  };
  const point = (centre) => {
    const [lo, la] = centre?.coordinates ?? [];
    return { la: la ?? null, lo: lo ?? null };
  };
  await enMasse(['21'], API_COMMUNES, (co) => ({
    siren: co.siren,
    infos: { n: nomCommune(co.nom), c: null, j: '7210', ...point(co.centre), d: co.codeDepartement ?? null, v: co.nom },
  }));
  await enMasse(['20', '24'], API_EPCI, (ep) => ({
    siren: ep.code,
    infos: { n: ep.nom, c: null, j: /^m[ée]tropole/i.test(ep.nom) ? '7344' : '7346', ...point(ep.centre), d: ep.codesDepartements?.[0] ?? null, v: null },
  }));

  // 2. Les autres, un par un, au rythme toléré par l'API
  for (const siren of sirens) {
    if (signal?.aborted) break;
    if (c.has(siren)) continue;
    const debut = Date.now();
    c.set(siren, await interroger(siren, signal));
    nouveaux++;
    sauverPlusTard();
    onProgression?.(nouveaux);
    const reste = rythme.intervalle - (Date.now() - debut);
    if (reste > 0) await attendre(reste, signal);
  }
  return nouveaux;
}

/** « Sartrouville » → « Commune de Sartrouville », « Le Mans » → « Commune du Mans », « Avignon » → « Commune d’Avignon ». */
function nomCommune(nom) {
  if (/^Les /.test(nom)) return `Commune des ${nom.slice(4)}`;
  if (/^Le /.test(nom)) return `Commune du ${nom.slice(3)}`;
  return /^[AEIOUYÂÀÉÈÊÎÔ]/.test(nom) ? `Commune d’${nom}` : `Commune de ${nom}`;
}

/* ——— Mise en forme ——— */

const PETITS_MOTS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'sur', 'sous', 'aux', 'au', 'a', 'pour', 'par', 'l', 'd']);
const SIGLES = new Set(
  ('SA SAS SASU SARL EURL SNC SCA SCOP SCIC SEM SPL GIP GIE GCS CHU CHI GHT SDIS SIVU SIVOM CCAS CIAS OPH UGAP RESAH UNIHA CANUT ' +
    'IBM CGI NGE HP HPE DXC IT SI TI DSI ESN EDF ENS IUT UFR CEA CNES CNRS ONF OFB IGN ARS CAF CPAM MSA AXA BNP SNCF RATP TDF ' +
    'INRAE INRIA INSEE INSERM URSSAF AP HM PME ETI AFPA SAP NTT SII UGECAM CNAM CROUS CNOUS IRD IFREMER ONERA BRGM CEREMA ANSSI DINUM DGFIP')
    .split(' '),
);

/** « COMMUNE DE SAINT-DENIS (SEHV) » → « Commune de Saint-Denis (SEHV) ». Sigles courts conservés. */
export function nomPropre(nomBrut) {
  if (!nomBrut) return nomBrut;
  // Retire les longues listes entre parenthèses (« SCC FRANCE (SCC, SCC DIRECT, SCC STORE…) »), garde les sigles courts
  const nom = nomBrut.replace(/\s*\(([^)]{25,})\)/g, '').trim() || nomBrut;
  if (nom !== nom.toUpperCase()) return nom; // déjà en casse mixte
  let premier = true;
  return nom.replace(/\(([^)]*)\)|[^\s()]+/g, (mot, entreParentheses) => {
    if (entreParentheses !== undefined) return mot; // sigle entre parenthèses : inchangé
    const res = mot
      .split('-')
      .map((partie) =>
        partie
          .split(/(['’])/)
          .map((p, i, tab) => {
            if (p === "'" || p === '’') return p;
            const bas = p.toLowerCase();
            const elision = tab[i + 1] === "'" || tab[i + 1] === '’';
            if (elision && (bas === 'l' || bas === 'd')) return bas;
            if (!premier && PETITS_MOTS.has(bas)) return bas;
            // Sigles : liste connue, mots sans voyelle (SCC, SFR) ou contenant des chiffres
            if (/\d/.test(p) || SIGLES.has(p) || (/^[A-Z]{2,5}$/.test(p) && !/[AEIOUY]/.test(p) && p !== 'ST')) return p;
            return bas.charAt(0).toUpperCase() + bas.slice(1);
          })
          .join(''),
      )
      .join('-');
    premier = false;
    return res;
  });
}

/* ——— Type d'acheteur d'après la nature juridique (catégories juridiques INSEE) ——— */

const SOUS_TYPES_NJ = {
  7210: 'Commune',
  7220: 'Département',
  7225: 'Collectivité d’outre-mer',
  7229: 'Collectivité territoriale',
  7230: 'Région',
  7344: 'Métropole',
  7343: 'Intercommunalité',
  7346: 'Intercommunalité',
  7347: 'Intercommunalité',
  7348: 'Intercommunalité',
  7345: 'Syndicat / établissement local',
  7353: 'Syndicat / établissement local',
  7354: 'Syndicat / établissement local',
  7355: 'Syndicat / établissement local',
  7372: 'SDIS',
  7113: 'Ministère',
  7120: 'Ministère',
  7383: 'Université',
};

function typeDepuisNJ(nj, nom, typeParDefaut) {
  const n = normaliser(nom);
  const c = String(nj ?? '');
  const parNom = typeAcheteur(nom);
  if (parNom === 'centrale') return 'centrale';
  if (['7364', '7365', '7470'].includes(c) || parNom === 'sante') return 'sante';
  if (c.startsWith('71') || c.startsWith('81') || ['7382', '7383', '7384', '7385', '7389', '4110'].includes(c)) return 'etat';
  if (c.startsWith('72') || c.startsWith('73') || c.startsWith('412') || c.startsWith('414')) return 'collectivite';
  if (/(ministere|prefecture|universite)/.test(n)) return 'etat';
  return typeParDefaut ?? parNom;
}

/** Empreinte des informations SIRENE connues pour un marché (change quand un nom arrive). */
export function empreinteSirene(m) {
  const c = memoire();
  return `${(m.acheteur?.siren && c.get(m.acheteur.siren)?.t) || ''}|${(m.titulaireSiren && c.get(m.titulaireSiren)?.t) || ''}`;
}

/* ——— Mise en forme mémorisée : ~8 000 SIREN pour 20 000 marchés, chacun n'est traité qu'une fois ——— */

const nomsPropres = new Map(); // nom brut → nom mis en forme
const nomPropreMemo = (brut) => {
  if (!brut) return brut;
  let nom = nomsPropres.get(brut);
  if (nom === undefined) nomsPropres.set(brut, (nom = nomPropre(brut)));
  return nom;
};

const champsAcheteurs = new Map(); // SIREN, date de l'information, type par défaut → champs de l'acheteur
function champsAcheteur(sa, acheteur, geo) {
  const cle = `${acheteur.siren}|${sa.t}|${acheteur.type}|${geo ? 1 : 0}`;
  let c = champsAcheteurs.get(cle);
  if (c) return c;
  const nom = nomPropreMemo(sa.n);
  const type = typeDepuisNJ(sa.j, nom, acheteur.type);
  const sousType = type === 'collectivite' || type === 'etat' ? (SOUS_TYPES_NJ[sa.j] ?? sousTypeAcheteur(nom, type)) : sousTypeAcheteur(nom, type);
  const region = sa.d && geo ? geo.depVersRegion.get(sa.d) : null;
  c = {
    champs: {
      nom,
      type,
      sousType,
      ...(region && sa.la != null && sa.lo != null ? { lat: sa.la, lon: sa.lo, dep: sa.d, region } : {}),
      ...(/\bugap\b/.test(normaliser(nom)) ? { seuilUE: 140000 } : {}),
    },
    // Ville du siège quand la position vient de SIRENE (sinon celle de l'acheteur reste)
    avecPosition: Boolean(region && sa.la != null && sa.lo != null),
    ville: nomPropreMemo(sa.v),
  };
  champsAcheteurs.set(cle, c);
  return c;
}

/**
 * Applique les informations SIRENE connues à un marché (nom, type et position de l'acheteur ;
 * nom et catégorie du titulaire). Sans information, le marché est renvoyé tel quel.
 */
export function appliquerSirene(m, geo) {
  const c = memoire();
  const sa = m.acheteur?.siren ? c.get(m.acheteur.siren) : null;
  const st = m.titulaireSiren ? c.get(m.titulaireSiren) : null;
  const okA = sa && !sa.x && sa.n;
  const okT = st && !st.x && st.n;
  if (!okA && !okT) return m;

  let acheteur = m.acheteur;
  if (okA) {
    const ca = champsAcheteur(sa, acheteur, geo);
    acheteur = ca.avecPosition ? { ...acheteur, ...ca.champs, ville: ca.ville ?? acheteur.ville } : { ...acheteur, ...ca.champs };
  }
  return {
    ...m,
    acheteur,
    ...(okT ? { titulaire: nomPropreMemo(st.n), categorieTitulaire: st.c ?? m.categorieTitulaire } : {}),
  };
}

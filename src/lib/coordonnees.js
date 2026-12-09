/**
 * Coordonnées des acheteurs publics, à partir de sources ouvertes :
 *  - Annuaire de l'administration (Service-Public) : adresse, téléphone, courriel, site de l'organisme ;
 *  - BOAMP : profil d'acheteur (plateforme où il publie ses consultations) et avis récents ;
 *  - Annuaire des entreprises (API Recherche d'entreprises) : siège, effectif, création.
 *
 * Seules les coordonnées de l'ORGANISME sont reprises. Les avis BOAMP nomment aussi des agents
 * (nom, courriel, téléphone personnels) : ces données personnelles ne sont pas extraites,
 * le lien vers l'avis suffit pour les consulter.
 *
 * Résultats mémorisés sur le poste 30 jours (localStorage).
 */
import { detailsOrganisme } from './sirene.js';
import { normaliser } from './format.js';

const API_ANNUAIRE = 'https://api-lannuaire.service-public.fr/api/explore/v2.1/catalog/datasets/api-lannuaire-administration/records';
const API_BOAMP = 'https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records';
export const pageAnnuaireEntreprises = (siren) => `https://annuaire-entreprises.data.gouv.fr/entreprise/${siren}`;

const CLE_CACHE = 'observatoire-it.coordonnees.v1';
const DUREE_VIE_MS = 30 * 864e5;

/* ——— Cache local : { [siren]: { an, anT, bo, boT, en, enT } } (0 = cherché, rien trouvé) ——— */

let cache = null;
function memoire() {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(CLE_CACHE) || '{}');
  } catch {
    cache = {};
  }
  return cache;
}
let minuteur = null;
function sauverPlusTard() {
  clearTimeout(minuteur);
  minuteur = setTimeout(() => {
    try {
      localStorage.setItem(CLE_CACHE, JSON.stringify(cache));
    } catch {
      /* quota dépassé : les coordonnées restent en mémoire pour la session */
    }
  }, 800);
}
function lireCache(siren, cle) {
  const e = memoire()[siren];
  return e && e[`${cle}T`] && Date.now() - e[`${cle}T`] < DUREE_VIE_MS ? e[cle] : undefined;
}
function ecrireCache(siren, cle, valeur) {
  const c = memoire();
  c[siren] = { ...(c[siren] ?? {}), [cle]: valeur, [`${cle}T`]: Date.now() };
  sauverPlusTard();
}

/** Ce qui est déjà connu sur le poste pour un SIREN, sans appel réseau (tableau, export). */
export function coordonneesConnues(siren) {
  if (!siren) return { annuaire: null, boamp: null, entreprise: null };
  return { annuaire: lireCache(siren, 'an') || null, boamp: lireCache(siren, 'bo') || null, entreprise: lireCache(siren, 'en') || null };
}
export const annuaireCherche = (siren) => siren != null && lireCache(siren, 'an') !== undefined;

/** Coordonnées de l'annuaire connues pour ces SIREN (données partagées : écrites par la mise à jour nocturne). */
export function exporterAnnuaire(sirens) {
  const c = memoire();
  const res = {};
  for (const s of sirens) if (c[s]?.anT && Date.now() - c[s].anT < DUREE_VIE_MS) res[s] = { an: c[s].an, anT: c[s].anT };
  return res;
}

/** Ajoute des coordonnées partagées, sans remplacer une recherche plus récente faite sur ce poste. */
export function importerAnnuaire(entrees) {
  const c = memoire();
  let n = 0;
  for (const [s, v] of Object.entries(entrees ?? {})) {
    if (!v?.anT || Date.now() - v.anT >= DUREE_VIE_MS || (c[s]?.anT ?? 0) >= v.anT) continue;
    c[s] = { ...(c[s] ?? {}), an: v.an, anT: v.anT };
    n++;
  }
  if (n) sauverPlusTard();
  return n;
}

async function lireJson(url, signal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`${new URL(url).host} a répondu ${r.status}`);
  return r.json();
}
const json = (v) => {
  if (v == null || typeof v !== 'string') return v ?? null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};

/* ——— Annuaire de l'administration ——— */

const CHAMPS_ANNUAIRE = 'siren,siret,nom,pivot,adresse,telephone,adresse_courriel,site_internet,formulaire_contact,url_service_public';
// Pour un même SIREN, l'annuaire liste aussi des services (archives, médiathèque…) : on préfère l'accueil principal
const RANG_SERVICE = { mairie: 0, cg: 0, cr: 0, epci: 0, prefecture: 1, sous_pref: 2 };
const typeService = (r) => json(r.pivot)?.[0]?.type_service_local ?? null;
const rang = (r) => RANG_SERVICE[typeService(r)] ?? 5;
const mots = (s) => new Set(normaliser(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2));
// Mots communs entre le nom de l'acheteur (DECP / SIRENE) et celui du service de l'annuaire
const proximite = (r, nom) => {
  const ref = mots(nom);
  return [...mots(r.nom)].filter((w) => ref.has(w)).length;
};

/** Parmi les services d'un même SIREN : l'accueil principal, sinon l'établissement acheteur, sinon le nom le plus proche. */
function choisir(enregistrements, siret, nom) {
  if (!enregistrements?.length) return null;
  return [...enregistrements].sort(
    (a, b) =>
      rang(a) - rang(b) ||
      Number(b.siret === siret) - Number(a.siret === siret) ||
      proximite(b, nom) - proximite(a, nom) ||
      (a.nom?.length ?? 99) - (b.nom?.length ?? 99),
  )[0];
}

function versCoordonnees(r) {
  const adresses = json(r.adresse) ?? [];
  const a = adresses.find((x) => x.type_adresse === 'Adresse') ?? adresses[0];
  const ligne = a ? [a.numero_voie, a.complement1, a.complement2, a.service_distribution].map((x) => x?.trim()).filter(Boolean).join(', ') : '';
  const premier = (liste) => (json(liste) ?? []).map((x) => x?.valeur?.trim()).find(Boolean) ?? null;
  return {
    nom: r.nom?.replace(/\s+/g, ' ').trim() || null,
    adresse: ligne || null,
    cp: a?.code_postal || null,
    ville: a?.nom_commune || null,
    telephone: premier(r.telephone),
    courriel: String(r.adresse_courriel ?? '').split(/[;,\s]+/).find((x) => x.includes('@')) ?? null,
    site: premier(r.site_internet),
    formulaire: /^https?:\/\//.test(r.formulaire_contact ?? '') ? r.formulaire_contact : null,
    url: r.url_service_public ?? null,
  };
}

/**
 * Coordonnées de l'annuaire pour une liste d'acheteurs ({siren, siret, nom}), par lots de 50 SIREN.
 * @returns {Promise<Map<string, object|null>>}
 */
export async function coordonneesAnnuaire(acheteurs, { signal, onProgression } = {}) {
  const res = new Map();
  const aChercher = new Map();
  for (const a of acheteurs) {
    if (!a.siren) continue;
    const c = lireCache(a.siren, 'an');
    if (c !== undefined) res.set(a.siren, c || null);
    else aChercher.set(a.siren, a);
  }
  const sirens = [...aChercher.keys()];
  for (let i = 0; i < sirens.length; i += 50) {
    const lot = sirens.slice(i, i + 50);
    const where = `siren in (${lot.map((s) => `"${s}"`).join(',')})`;
    const trouves = [];
    for (let offset = 0; offset < 10000; offset += 100) {
      const r = await lireJson(`${API_ANNUAIRE}?${new URLSearchParams({ where, select: CHAMPS_ANNUAIRE, limit: '100', offset: String(offset) })}`, signal);
      trouves.push(...(r.results ?? []));
      if ((r.results ?? []).length < 100) break;
    }
    const parSiren = new Map();
    for (const r of trouves) parSiren.set(r.siren, [...(parSiren.get(r.siren) ?? []), r]);
    for (const s of lot) {
      const choix = choisir(parSiren.get(s), aChercher.get(s).siret, aChercher.get(s).nom);
      const c = choix ? versCoordonnees(choix) : null;
      ecrireCache(s, 'an', c ?? 0);
      res.set(s, c);
    }
    onProgression?.(Math.min(i + lot.length, sirens.length), sirens.length);
  }
  return res;
}

/* ——— BOAMP : profil d'acheteur et avis récents ——— */

const CHAMPS_AVIS = 'idweb,dateparution,objet,nature_libelle,url_avis,datelimitereponse,descripteur_libelle,type_marche,nomacheteur';
// « réseau » seul est trop large (voirie et réseaux divers, réseau de chaleur) : on exige un contexte numérique
const RE_IT_OBJET =
  /informatiq|informatis|logiciel|progiciel|t[ée]l[ée]com|t[ée]l[ée]phon|r[ée]seaux? (informatique|local|t[ée]l[ée]com|wan|lan|wifi)|wi-?fi|fibre optique|num[ée]rique|infog[ée]rance|cloud|h[ée]bergement (de |des |d.|du )?(donn|appli|site|serveur|logiciel|syst)|cyber|serveur|ordinateur|imprimante|copieur|multifonction|syst[èe]mes? d.information|licence|saas|data ?center|sauvegarde|stockage de donn/i;
// « informatiq » et non « informati » : « information » (abonnements, signalétique) n'est pas de l'IT
const RE_IT_DESCRIPTEUR = /informatiq|logiciel|progiciel|t[ée]l[ée]com|t[ée]l[ée]phon|bureautique|internet/i;

/** Avis informatique ? Objet explicite, ou descripteur informatique hors marché de travaux. */
export function estAvisIT(objet, descripteurs = [], typesMarche = []) {
  return RE_IT_OBJET.test(objet ?? '') || (!typesMarche.includes('TRAVAUX') && descripteurs.some((d) => RE_IT_DESCRIPTEUR.test(d)));
}

function aplatir(o, p = '', acc = []) {
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) aplatir(v, p ? `${p}.${k}` : k, acc);
  else if (o != null && o !== '') acc.push([p, String(o).trim()]);
  return acc;
}
const estUrl = (v) => /^https?:\/\/\S+$/i.test(v);
const origine = (v) => {
  try {
    return `${new URL(v).origin}/`;
  } catch {
    return null;
  }
};

/** Profil d'acheteur et site internet de l'organisme, d'après le contenu d'un avis (tous formulaires BOAMP). */
function lireDonnees(d, siren) {
  if (!d) return {};
  const plat = aplatir(d);
  let profil = plat.find(([k, v]) => /(urlProfilAcheteur|BuyerProfileURI)$/i.test(k) && estUrl(v))?.[1] ?? null;
  // À défaut : la plateforme qui héberge le dossier de consultation
  if (!profil) {
    const doc = plat.find(([k, v]) => /(urlDocConsul|CallForTendersDocumentReference\..*cbc:URI|adressesComplt\..*coord\.url)$/i.test(k) && estUrl(v))?.[1];
    profil = doc ? origine(doc) : null;
  }
  // Formulaires européens (eForms) : l'organisation dont l'identifiant contient le SIREN est l'acheteur
  let site = null;
  const org = plat.find(([k, v]) => /efac:Organization.*PartyIdentification.*cbc:ID/.test(k) && v.replace(/\s/g, '').includes(siren));
  if (org) {
    const prefixe = org[0].slice(0, org[0].indexOf('efac:Company'));
    site = plat.find(([k, v]) => k.startsWith(prefixe) && /WebsiteURI$/.test(k) && estUrl(v))?.[1] ?? null;
  }
  return { profil, site };
}

/** Avis BOAMP de l'acheteur (les plus récents) et son profil d'acheteur. */
export async function avisBoamp(siren, signal) {
  const c = lireCache(siren, 'bo');
  if (c !== undefined) return c || null;
  const where = `search("${siren}")`;
  const contenus = (w) => lireJson(`${API_BOAMP}?${new URLSearchParams({ where: w, order_by: 'dateparution desc', limit: '3', select: 'donnees' })}`, signal);
  const [liste, avisDeMarche] = await Promise.all([
    lireJson(`${API_BOAMP}?${new URLSearchParams({ where, order_by: 'dateparution desc', limit: '40', select: CHAMPS_AVIS })}`, signal),
    // Le profil d'acheteur figure surtout dans les avis de marché (pas toujours dans les résultats)
    contenus(`${where} and nature="APPEL_OFFRE"`),
  ]);
  const details = avisDeMarche.results?.length ? avisDeMarche : await contenus(where);
  let profil = null;
  let site = null;
  for (const d of details.results ?? []) {
    const lu = lireDonnees(json(d.donnees), siren);
    profil ??= lu.profil;
    site ??= lu.site;
  }
  // Un avis de marché et ses rectificatifs portent le même objet : une seule ligne (la plus récente),
  // avec la date limite la plus tardive et le nombre de publications
  const parObjet = new Map();
  for (const a of liste.results ?? []) {
    const objet = String(a.objet ?? '').trim();
    const cle = normaliser(objet).replace(/[^a-z0-9]+/g, ' ').trim() || a.idweb;
    const vu = parObjet.get(cle);
    if (vu) {
      vu.publications += 1;
      if (a.datelimitereponse && (!vu.limite || a.datelimitereponse > vu.limite)) vu.limite = a.datelimitereponse;
      continue;
    }
    parObjet.set(cle, {
      id: a.idweb,
      date: a.dateparution,
      objet: objet.slice(0, 300),
      nature: a.nature_libelle,
      url: a.url_avis,
      limite: a.datelimitereponse,
      publications: 1,
      it: estAvisIT(objet, [a.descripteur_libelle ?? []].flat(), [a.type_marche ?? []].flat()),
    });
  }
  const avis = [...parObjet.values()];
  const res = { total: liste.total_count ?? avis.length, avis, profil, site };
  ecrireCache(siren, 'bo', res);
  return res;
}

/* ——— Annuaire des entreprises ——— */

export async function organisme(siren, signal) {
  const c = lireCache(siren, 'en');
  if (c !== undefined) return c || null;
  const d = await detailsOrganisme(siren, signal);
  ecrireCache(siren, 'en', d ?? 0);
  return d;
}

/** Coordonnées fusionnées (meilleure source pour chaque champ), pour l'affichage et l'export. */
export function fusionner({ annuaire, boamp, entreprise }) {
  return {
    adresse: annuaire?.adresse ? `${annuaire.adresse}, ${[annuaire.cp, annuaire.ville].filter(Boolean).join(' ')}` : entreprise?.adresse ?? null,
    sourceAdresse: annuaire?.adresse ? 'Annuaire de l’administration' : entreprise?.adresse ? 'Siège (annuaire des entreprises)' : null,
    // Service de l'annuaire dont viennent adresse, téléphone et courriel (parfois un service rattaché, pas l'accueil général)
    service: annuaire?.nom ?? null,
    telephone: annuaire?.telephone ?? null,
    courriel: annuaire?.courriel ?? null,
    site: annuaire?.site ?? boamp?.site ?? null,
    profil: boamp?.profil ?? null,
    formulaire: annuaire?.formulaire ?? null,
    servicePublic: annuaire?.url ?? null,
  };
}

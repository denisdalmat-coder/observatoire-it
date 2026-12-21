/**
 * Consultations en cours : appels d'offres informatiques publiés et pas encore attribués,
 * plus les projets d'achat annoncés par l'État. Récupérés chaque nuit (scripts/maj-donnees.mjs)
 * et publiés dans consultations.json, lu par l'onglet « Consultations en cours ».
 *
 * Sources publiques, sans clé ni compte :
 *  - BOAMP (DILA, boamp-datadila.opendatasoft.com) : avis nationaux et européens publiés en France ;
 *  - TED (Office des publications de l'UE, api.ted.europa.eu) : avis européens des acheteurs français,
 *    dont la plupart figurent aussi au BOAMP (rapprochés par date limite et mots de l'objet) ;
 *  - Projets d'achats publics (DAE, data.economie.gouv.fr) : achats de l'État prévus, avant publication.
 */
import { normaliser } from './format.js';
import { segmenter, detecterParMots, objetInformatique, segmentDepuisObjet, casseObjet } from './decpImport.js';

export const FORMAT_CONSULTATIONS = 1;

const BOAMP = 'https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp';
const TED = 'https://api.ted.europa.eu/v3/notices/search';
const PROJETS = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/projets-dachats-publics';
export const PAGE_PROJETS = 'https://data.economie.gouv.fr/explore/dataset/projets-dachats-publics/table/';

// Descripteurs BOAMP du domaine informatique → segment (à défaut de mots plus précis dans l'objet)
const DESCRIPTEURS = [
  [/logiciel|site internet/i, 'logiciels'],
  [/t[ée]l[ée]communications/i, 'reseau'],
  [/informatique \(mat[ée]riel\)|consommables informatiques/i, 'postes'],
  [/informatique/i, 'infogerance'],
];
const MOTS_BOAMP = ['informatique', 'informatiques', 'logiciel', 'logiciels', 'progiciel', 'infogérance', 'cybersécurité', 'téléphonie', 'SIRH', 'TMA', 'cloud', 'datacenter'];

// NUTS 3 (2021) → département, pour le lieu d'exécution des avis TED
const NUTS = {
  FR101: '75', FR102: '77', FR103: '78', FR104: '91', FR105: '92', FR106: '93', FR107: '94', FR108: '95',
  FRB01: '18', FRB02: '28', FRB03: '36', FRB04: '37', FRB05: '41', FRB06: '45',
  FRC11: '21', FRC12: '58', FRC13: '71', FRC14: '89', FRC21: '25', FRC22: '39', FRC23: '70', FRC24: '90',
  FRD11: '14', FRD12: '50', FRD13: '61', FRD21: '27', FRD22: '76',
  FRE11: '59', FRE12: '62', FRE21: '02', FRE22: '60', FRE23: '80',
  FRF11: '67', FRF12: '68', FRF21: '08', FRF22: '10', FRF23: '51', FRF24: '52', FRF31: '54', FRF32: '55', FRF33: '57', FRF34: '88',
  FRG01: '44', FRG02: '49', FRG03: '53', FRG04: '72', FRG05: '85',
  FRH01: '22', FRH02: '29', FRH03: '35', FRH04: '56',
  FRI11: '24', FRI12: '33', FRI13: '40', FRI14: '47', FRI15: '64', FRI21: '19', FRI22: '23', FRI23: '87', FRI31: '16', FRI32: '17', FRI33: '79', FRI34: '86',
  FRJ11: '11', FRJ12: '30', FRJ13: '34', FRJ14: '48', FRJ15: '66', FRJ21: '09', FRJ22: '12', FRJ23: '31', FRJ24: '32', FRJ25: '46', FRJ26: '65', FRJ27: '81', FRJ28: '82',
  FRK11: '03', FRK12: '15', FRK13: '43', FRK14: '63', FRK21: '01', FRK22: '07', FRK23: '26', FRK24: '38', FRK25: '42', FRK26: '69', FRK27: '73', FRK28: '74',
  FRL01: '04', FRL02: '05', FRL03: '06', FRL04: '13', FRL05: '83', FRL06: '84',
  FRM01: '2A', FRM02: '2B',
  FRY10: '971', FRY20: '972', FRY30: '973', FRY40: '974', FRY50: '976',
};

const jour = (d) => (d ? String(d).slice(0, 10) : null);
const mots = (t) => new Set(normaliser(t).split(/[^a-z0-9]+/).filter((m) => m.length >= 4));
const proches = (a, b) => {
  let communs = 0;
  for (const m of a) if (b.has(m)) communs++;
  return communs / Math.max(1, Math.min(a.size, b.size));
};
const premier = (v) => (Array.isArray(v) ? v[0] : v) ?? null;
const texteLangue = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? premier(v.fra ?? v.FRA ?? Object.values(v)[0]) : premier(v));

async function lireJson(url, options = {}) {
  const r = await fetch(url, { cache: 'no-store', ...options });
  if (!r.ok) throw new Error(`${new URL(url).host} a répondu ${r.status}${r.status === 400 ? ` (${(await r.text()).slice(0, 160)})` : ''}`);
  return r.json();
}

/* ——— BOAMP ——— */

async function avisBoamp(signal) {
  const it = `(${['informatique', 'logiciel', 'télécommunications', 'site internet'].map((d) => `search(descripteur_libelle, "${d}")`).join(' or ')})`;
  const objet = `(${MOTS_BOAMP.map((m) => `search(objet, "${m}")`).join(' or ')})`;
  const where = `nature_categorise_libelle like "Avis de marché*" and datelimitereponse >= now() and (${it} or ${objet})`;
  const select = 'idweb,objet,nomacheteur,code_departement,code_departement_prestation,dateparution,datelimitereponse,famille_libelle,type_marche,procedure_libelle,descripteur_libelle,url_avis';
  const lignes = await lireJson(`${BOAMP}/exports/json?${new URLSearchParams({ where, select, limit: '-1' })}`, { signal });
  const avis = [];
  for (const l of lignes) {
    const desc = [l.descripteur_libelle ?? ''].flat().join(' ');
    const parDescripteur = DESCRIPTEURS.find(([re]) => re.test(desc));
    // Hors descripteur informatique : retenu seulement si l'objet est sans ambiguïté
    if (!parDescripteur && !objetInformatique(l.objet)) continue;
    const deps = [l.code_departement_prestation || l.code_departement || []].flat().join(' ').split(/[\s,]+/).filter(Boolean);
    const nature = [l.type_marche ?? []].flat().map((t) => String(t).charAt(0) + String(t).slice(1).toLowerCase()).join(', ');
    avis.push({
      id: `BOAMP-${l.idweb}`,
      source: 'BOAMP',
      objet: casseObjet(l.objet ?? ''),
      acheteur: l.nomacheteur ?? 'Acheteur non renseigné',
      dep: deps.length === 1 ? deps[0].padStart(2, '0') : null,
      deps: deps.length > 1 ? deps : undefined,
      segment: segmenter(l.objet ?? '', '') ?? parDescripteur?.[1] ?? segmentDepuisObjet(l.objet ?? ''),
      dateLimite: jour(l.datelimitereponse),
      datePublication: jour(l.dateparution),
      procedure: l.procedure_libelle ?? null,
      nature: nature || null,
      perimetre: premier(l.famille_libelle),
      descripteurs: [desc].flat().join(', ') || undefined,
      url: l.url_avis ?? `https://www.boamp.fr/pages/avis/?q=idweb:${l.idweb}`,
    });
  }
  return avis;
}

/* ——— TED ——— */

async function avisTed(signal, maintenant) {
  const cpv = '30200000 32400000 32500000 48000000 50300000 64200000 72000000';
  const date = jour(maintenant.toISOString()).replace(/-/g, '');
  const query = `buyer-country=FRA AND classification-cpv IN (${cpv}) AND notice-type IN (cn-standard cn-social cn-desg) AND deadline-receipt-tender-date-lot>=${date}`;
  const fields = ['publication-number', 'notice-title', 'buyer-name', 'organisation-city-buyer', 'place-of-performance', 'deadline-receipt-tender-date-lot', 'publication-date', 'classification-cpv', 'procedure-type'];
  const avis = [];
  let lus = 0;
  for (let page = 1; page <= 20; page++) {
    const r = await lireJson(TED, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, fields, limit: 100, page, scope: 'ACTIVE', paginationMode: 'PAGE_NUMBER' }),
    });
    for (const n of r.notices ?? []) {
      // Titre TED : « <libellé du code CPV> – <intitulé de l'acheteur> »
      const brut = String(texteLangue(n['notice-title']) ?? '').replace(/^France\s*[–-]\s*/, '');
      const titre = brut.includes(' – ') ? brut.slice(brut.indexOf(' – ') + 3) : brut;
      const cpvs = [n['classification-cpv']].flat().filter(Boolean);
      const segment =
        cpvs.map((c) => segmenter(titre, c)).find(Boolean) ?? (objetInformatique(titre) || objetInformatique(brut) ? segmentDepuisObjet(`${titre} ${brut}`) : null);
      // Code informatique secondaire seulement (ex. lot annexe d'un marché de bâtiment) : écarté
      if (!segment) continue;
      const limites = [n['deadline-receipt-tender-date-lot']].flat().map(jour).filter(Boolean).sort();
      const dateLimite = limites.find((d) => d >= jour(maintenant.toISOString())) ?? limites.at(-1) ?? null;
      const lieux = [n['place-of-performance']].flat().filter((c) => /^FR[A-Z0-9]{3}$/.test(c ?? ''));
      const deps = [...new Set(lieux.map((c) => NUTS[c]).filter(Boolean))];
      avis.push({
        id: `TED-${n['publication-number']}`,
        source: 'TED',
        objet: casseObjet(titre),
        acheteur: texteLangue(n['buyer-name']) ?? 'Acheteur non renseigné',
        ville: texteLangue(n['organisation-city-buyer']) ?? undefined,
        dep: deps.length === 1 ? deps[0] : null,
        deps: deps.length > 1 ? deps : undefined,
        segment,
        cpv: cpvs[0] ?? undefined,
        dateLimite,
        datePublication: jour(n['publication-date']),
        procedure: { open: 'Procédure ouverte', restricted: 'Procédure restreinte', 'neg-w-call': 'Procédure avec négociation', comp_dial: 'Dialogue compétitif', innovation: 'Partenariat d’innovation' }[n['procedure-type']] ?? null,
        perimetre: 'Marchés européens (TED)',
        url: `https://ted.europa.eu/fr/notice/-/detail/${n['publication-number']}`,
      });
    }
    lus += r.notices?.length ?? 0;
    if (!r.notices?.length || lus >= (r.totalNoticeCount ?? 0)) break;
  }
  return avis;
}

/* ——— Projets d'achat de l'État ——— */

async function projetsEtat(signal, maintenant) {
  const depuis = jour(new Date(maintenant.getTime() - 30 * 86400000).toISOString());
  const where = `date_previsionnelle_de_publication >= date'${depuis}'`;
  const select = 'code,libelle,description,siren_de_l_entite_acheteuse,categorie_d_achat,code_s_cpv,date_previsionnelle_de_publication,date_cible_de_remise_des_offres,type_de_procedure,lien_vers_la_consultation,montant_estime_du_marche,duree_previsionnelle_du_marche,departement_s_d_execution_du_marche';
  const lignes = await lireJson(`${PROJETS}/exports/json?${new URLSearchParams({ where, select, limit: '-1' })}`, { signal });
  const projets = [];
  for (const l of lignes) {
    const cpv = String(l.code_s_cpv ?? '').split(/[|,;\s]+/)[0] ?? '';
    const texte = `${l.libelle ?? ''}`;
    let segment = cpv ? segmenter(texte, cpv) ?? detecterParMots(texte, cpv) : null;
    // Sans code CPV (fréquent) : libellé ou description sans ambiguïté
    if (!segment && !cpv && (objetInformatique(texte) || /^TIC/.test(l.description ?? ''))) segment = segmentDepuisObjet(texte);
    if (!segment) continue;
    const deps = String(l.departement_s_d_execution_du_marche ?? '').split(/[\s,;|]+/).filter(Boolean);
    projets.push({
      id: `PROJET-${l.code}`,
      source: 'Projet État',
      objet: casseObjet(texte),
      description: l.description ? String(l.description).slice(0, 400) : undefined,
      acheteur: null,
      acheteurSiren: l.siren_de_l_entite_acheteuse ? String(l.siren_de_l_entite_acheteuse).padStart(9, '0') : null,
      dep: deps.length === 1 ? deps[0].padStart(2, '0') : null,
      deps: deps.length > 1 ? deps : undefined,
      segment,
      cpv: cpv || undefined,
      dateLimite: jour(l.date_cible_de_remise_des_offres),
      datePublication: jour(l.date_previsionnelle_de_publication),
      procedure: l.type_de_procedure ?? null,
      nature: l.categorie_d_achat ?? null,
      montant: l.montant_estime_du_marche ?? undefined,
      dureeMois: l.duree_previsionnelle_du_marche ?? undefined,
      url: l.lien_vers_la_consultation || `${PAGE_PROJETS}?q=${l.code}`,
    });
  }
  return projets;
}

/**
 * Avis ouverts (BOAMP, TED) et projets d'achat de l'État dans le domaine informatique.
 * Une source en échec n'empêche pas les autres : son état est rendu dans `sources`.
 */
export async function telechargerConsultations({ signal, maintenant = new Date() } = {}) {
  const [boamp, ted, projets] = await Promise.allSettled([avisBoamp(signal), avisTed(signal, maintenant), projetsEtat(signal, maintenant)]);
  const sources = {};
  const lire = (nom, res) => {
    sources[nom] = res.status === 'fulfilled' ? { ok: true, n: res.value.length } : { ok: false, erreur: res.reason?.message ?? String(res.reason) };
    return res.status === 'fulfilled' ? res.value : [];
  };
  const avisB = lire('boamp', boamp);
  const avisT = lire('ted', ted);
  const listeP = lire('projets', projets);

  // BOAMP : un même avis peut figurer deux fois (rectificatif publié comme un nouvel avis)
  const retenus = [];
  const parLimite = new Map();
  const ajouter = (a) => {
    const memeJour = parLimite.get(a.dateLimite) ?? [];
    const m = mots(`${a.objet} ${a.acheteur}`);
    const double = memeJour.find((b) => proches(m, b.mots) >= 0.6);
    if (double) {
      if (a.source === 'TED' && double.avis.source === 'BOAMP') double.avis.urlTed ??= a.url;
      return false;
    }
    memeJour.push({ mots: m, avis: a });
    parLimite.set(a.dateLimite, memeJour);
    retenus.push(a);
    return true;
  };
  for (const a of avisB) ajouter(a);
  let tedSeuls = 0;
  for (const a of avisT) if (ajouter(a)) tedSeuls++;
  if (sources.ted.ok) sources.ted.absentsDuBoamp = tedSeuls;
  retenus.sort((a, b) => (a.dateLimite ?? '9999').localeCompare(b.dateLimite ?? '9999'));
  listeP.sort((a, b) => (a.datePublication ?? '9999').localeCompare(b.datePublication ?? '9999'));
  return { avis: retenus, projets: listeP, sources };
}

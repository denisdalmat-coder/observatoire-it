/**
 * Import de Données Essentielles de la Commande Publique (DECP).
 *
 * Formats acceptés :
 *  - JSON DECP (arrêté du 22/12/2022 modifié) : { marches: { marche: [...] } } ou { marches: [...] } ou tableau
 *  - CSV consolidé (data.gouv.fr / decp.info) ou CSV « maison », séparateur « ; » ou « , »
 *
 * Les colonnes sont reconnues par alias (insensibles à la casse, aux accents et à la ponctuation),
 * y compris les champs imbriqués aplatis (ex. « titulaires.0.titulaire.id »).
 * Seuls les marchés informatiques sont conservés : CPV 30, 32, 48, 50.3, 64.2, 72 (affinés par segment),
 * ou objet sans ambiguïté informatique sous un code CPV d'un autre domaine (marqués detection: 'mots').
 */
import Papa from 'papaparse';
import { REGIONS } from '../data/referentiels.js';
import { normaliser } from './format.js';

const cle = (k) => normaliser(k).replace(/[^a-z0-9]/g, '');

function aplatir(obj, prefixe = '', out = {}) {
  if (obj === null || obj === undefined) return out;
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => aplatir(v, `${prefixe}${i}.`, out));
    return out;
  }
  if (typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) aplatir(v, `${prefixe}${k}.`, out);
    return out;
  }
  out[cle(prefixe.slice(0, -1))] = obj;
  return out;
}

/** Valeur du premier alias trouvé (exact), puis du premier champ commençant par un alias « préfixe ». */
function lire(plat, exacts, prefixes = []) {
  for (const a of exacts) {
    const v = plat[a];
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
  }
  for (const p of prefixes) {
    for (const [k, v] of Object.entries(plat)) {
      if (k.startsWith(p) && v !== null && String(v).trim() !== '') return String(v).trim();
    }
  }
  return null;
}

const tousCommencantPar = (plat, prefixe) =>
  Object.entries(plat)
    .filter(([k, v]) => k.startsWith(prefixe) && v != null)
    .map(([, v]) => String(v))
    .join(' ');

/* ——— Segmentation ——— */

const MOTS_CLES = [
  ['cyber', /(cyber|securite (des|du|informatique)|\bsoc\b|\bedr\b|\bxdr\b|pare-?feu|firewall|intrusion|pentest|\bsiem\b|antivirus|\bpki\b|cyberdefense)/],
  ['cloud', /(cloud|hebergement|\biaas\b|\bpaas\b|datacenter|data ?center|colocation|secnumcloud|\bhds\b|infonuagique)/],
  ['postes', /(postes? de travail|ordinateurs?|portables?|\bpc\b|tablettes?|terminaux|ecrans?|smartphones?|micro-?informatique|peripheriques)/],
  ['serveurs', /(serveurs?|stockage|hyperconverg|\bhci\b|baies? de stockage|\bsan\b|\bnas\b|sauvegarde|virtualisation|calcul haute)/],
  ['infogerance', /(infogerance|\bmco\b|maintien en condition|tierce maintenance|support (aux )?utilisateurs|centre de services|helpdesk|exploitation (informatique|des infrastructures|du si)|assistance informatique|maintenance informatique)/],
  ['reseau', /(reseau|telecom|fibre|\bwan\b|sd-?wan|wi-?fi|\blan\b|telephonie|acces internet|liaisons?|operateur)/],
];

// Préfixes CPV → segment (null = hors périmètre infra sauf mot-clé explicite). Du plus long au plus court.
const CPV_SEGMENTS = [
  ['48730', 'cyber'], ['48732', 'cyber'], ['48760', 'cyber'], ['48761', 'cyber'], ['72212730', 'cyber'],
  ['72317', 'cloud'], ['72415', 'cloud'], ['72416', 'cloud'], ['72400', 'cloud'], ['72300', 'cloud'], ['72310', 'cloud'], ['72320', 'cloud'],
  ['48820', 'serveurs'], ['48800', 'serveurs'], ['30233', 'serveurs'], ['30211', 'serveurs'], ['30234', 'serveurs'],
  ['30213', 'postes'], ['30231', 'postes'], ['30232', 'postes'], ['30236', 'postes'], ['30237', 'postes'], ['30200', 'postes'], ['32250', 'postes'], ['30210', 'postes'],
  ['72514', 'infogerance'], ['72253', 'infogerance'], ['72250', 'infogerance'], ['72510', 'infogerance'], ['72500', 'infogerance'], ['72600', 'infogerance'], ['72610', 'infogerance'], ['50312', 'infogerance'], ['50300', 'infogerance'], ['50320', 'infogerance'],
  ['72700', 'reseau'], ['72710', 'reseau'], ['72720', 'reseau'], ['32412', 'reseau'], ['32420', 'reseau'], ['32400', 'reseau'], ['32500', 'reseau'], ['32520', 'reseau'], ['32550', 'reseau'], ['32552', 'reseau'], ['642', 'reseau'], ['50330', 'reseau'],
  // Logiciels, développement, conseil et AMOA des systèmes d'information
  ['722', 'logiciels'], ['48', 'logiciels'], ['30', null], ['32', null], ['72', 'infogerance'],
];

const PERIMETRE_IT = /^(30|32|48|503|642|72)/;
const MOTS_LOGICIELS = /(logiciel|progiciel|\bsaas\b|applicati|\btma\b|\bsirh\b|\berp\b|\bged\b|dematerialisation|systemes? d.information|site (internet|web)|portail (internet|web|numerique))/;

export function segmenter(objet, cpv) {
  const o = normaliser(objet);
  const c = (cpv ?? '').replace(/\D/g, '');
  const dansPerimetre = c ? PERIMETRE_IT.test(c) : true;
  if (!dansPerimetre) return null;
  for (const [seg, re] of MOTS_CLES) if (re.test(o)) return seg;
  if (!c) return MOTS_LOGICIELS.test(o) ? 'logiciels' : null; // sans CPV, on exige un mot-clé explicite
  for (const [p, seg] of CPV_SEGMENTS) if (c.startsWith(p)) return seg;
  return null;
}

/*
 * Marchés informatiques déclarés sous un code CPV d'un autre domaine (conseil, formation, travaux…) :
 * repérés par des termes sans ambiguïté au début de l'objet. Les familles CPV sans rapport (hôtellerie,
 * restauration, santé, assurances…) sont écartées, et les travaux ou l'ingénierie ne sont retenus que pour
 * le câblage ou l'assistance à maîtrise d'ouvrage du système d'information.
 */
const MOTS_FORTS = new RegExp(
  [
    'informatique', 'logiciel', 'progiciel', 'infogerance', 'cyber ?securite', 'systemes? d.information', '\\bsirh\\b', '\\berp\\b', '\\btma\\b',
    'tierce maintenance applicative', 'data ?center', '\\bcloud\\b', '\\bsaas\\b', 'serveurs? (informatique|virtuel|de (donnees|fichiers|stockage|messagerie))',
    'baies? de stockage', 'virtualisation', 'hyperconverg', 'messagerie (electronique|collaborative)', 'licences? (logiciel|microsoft|oracle|adobe|vmware|antivirus|office)',
    'microsoft', '\\bged\\b', 'gestion electronique des documents', 'dematerialisation', 'parapheur electronique', 'signature electronique', 'site (internet|web)',
    'portail (internet|web|numerique)', 'application (mobile|web|metier)', 'developpement (d.une application|applicatif|logiciel|web)', 'pare-?feu', 'firewall',
    'antivirus', 'pentest', 'tests? d.intrusion', 'reseaux? (informatique|local|wan|lan|wifi|de telecommunications|telecom)', 'wi-?fi', 'sd-?wan', 'fibre optique',
    'telephonie', 'autocom', '\\bipbx\\b', '\\btoip\\b', 'visioconference', 'postes? de travail', 'ordinateurs?', 'tablettes? numeriques?', 'ecrans? interactifs?',
    'espaces? numeriques? de travail', 'transformation numerique', 'schema directeur (du si|informatique|numerique)',
    'hebergement (des donnees|de donnees|informatique|applicatif|d.applications?|de serveurs|du site|web|des sites)', 'sauvegarde (des donnees|informatique|externalisee)',
    'cablage (informatique|reseau|vdi)',
  ].join('|'),
);
const CPV_SANS_RAPPORT = /^(03|09|14|15|16|18|19|22|24|33|34|37|39|43|44|55|60|66|70|77|85|90|92|98)/;
const CPV_RESTREINTS = /^(45|71)/; // travaux, architecture et ingénierie
const OBJET_RESTREINT = /(cablage|courants faibles|reseau informatique|assistance a maitrise d.ouvrage|\bamoa?\b).{0,80}(informati|systemes? d.information|numerique|reseau|telecom|vdi)|(informati|systemes? d.information).{0,40}(cablage|amoa?)/;
const OBJET_SANS_RAPPORT = /(assurance|interim|nettoyage|restauration|transport de|demenagement|travaux d.amenagement|eclairage public|spectrometre|radiotherapie|imagerie medicale|scanner medical|\birm\b)/;

/** Objet sans ambiguïté informatique (termes forts en tête, aucun terme d'un autre domaine). */
export function objetInformatique(objet) {
  const o = normaliser(objet).replace(/^"?inx\s*[-–]?\s*/, '');
  return MOTS_FORTS.test(o.slice(0, 110)) && !OBJET_SANS_RAPPORT.test(o.slice(0, 140));
}

/** Segment d'un marché informatique déclaré hors des codes CPV informatiques, ou null. */
export function detecterParMots(objet, cpv) {
  const c = (cpv ?? '').replace(/\D/g, '');
  if (!c || PERIMETRE_IT.test(c) || CPV_SANS_RAPPORT.test(c)) return null;
  // Préfixe de certains profils d'acheteurs (« INX ») retiré ; seul le début de l'objet compte
  const o = normaliser(objet).replace(/^"?inx\s*[-–]?\s*/, '');
  if (CPV_RESTREINTS.test(c) && !OBJET_RESTREINT.test(o)) return null;
  return objetInformatique(objet) ? segmentDepuisObjet(objet) : null;
}

/** Segment d'après l'objet seul (objet déjà reconnu comme informatique). */
export function segmentDepuisObjet(objet) {
  const seg = segmenter(objet, '');
  if (seg) return seg;
  const o = normaliser(objet);
  if (/cablage|courants faibles/.test(o)) return 'reseau';
  return /materiels? informatiques?|equipements? informatiques?/.test(o) ? 'postes' : 'logiciels';
}

/* ——— Acheteurs ——— */

// Union des groupements d'achats publics (UGAP)
const SIREN_UGAP = '776056467';

/** SIREN (9 chiffres) à partir d'un SIRET ou d'un SIREN, sinon null. */
export function sirenDe(id) {
  let s = String(id ?? '').replace(/\D/g, '');
  // SIRET publié comme un nombre : le zéro de tête est perdu
  if (s.length === 13) s = `0${s}`;
  return s.length === 14 || s.length === 9 ? s.slice(0, 9) : null;
}

/**
 * Type d'acheteur deviné d'après le SIREN, quand le nom est absent (DECP 2022 : identifiants seuls).
 * Les SIREN des personnes publiques commencent par 1 (État, établissements publics nationaux)
 * ou 2 (collectivités et établissements publics locaux). Affiné ensuite par la nature juridique.
 */
export function typeDepuisSiren(siren) {
  if (!siren) return null;
  if (siren === SIREN_UGAP) return { type: 'centrale', sousType: "Centrale d'achat" };
  if (siren.startsWith('1')) return { type: 'etat', sousType: 'État / opérateur' };
  const SOUS = { 21: 'Commune', 22: 'Département', 23: 'Région', 20: 'Intercommunalité', 24: 'Intercommunalité', 25: 'Syndicat / établissement local', 26: 'Établissement public local' };
  if (siren.startsWith('2')) return { type: 'collectivite', sousType: SOUS[siren.slice(0, 2)] ?? 'Collectivité' };
  return null;
}

export function typeAcheteur(nom) {
  const n = normaliser(nom);
  if (/(ugap|resah|uniha|\bcanut\b|\bcaih\b|sipperec|approlys|centrale d.?achat|centrale d.?achats)/.test(n)) return 'centrale';
  if (/(\bchu\b|\bchr\b|\bght\b|hopita|hospitali|ap-hp|ap-hm|hospices|centre hospitalier|\bsante\b|ehpad|groupement hospitalier)/.test(n)) return 'sante';
  if (/(ministere|prefecture|\bdinum\b|rectorat|universite|secretariat general|\bdgfip\b|direction (generale|regionale|departementale|interministerielle)|agence nationale|caisse nationale|france travail|\bcnrs\b|\binserm\b|\betat\b|ecole nationale|tribunal|cour d.appel|gendarmerie|police nationale)/.test(n)) return 'etat';
  return 'collectivite';
}

export function sousTypeAcheteur(nom, type) {
  const n = normaliser(nom);
  if (type === 'centrale') return "Centrale d'achat";
  if (type === 'sante') return /\bght\b/.test(n) ? 'GHT' : /\bchu\b|\bchr\b/.test(n) ? 'CHU' : 'Établissement de santé';
  if (type === 'etat') return /universite/.test(n) ? 'Université' : /ministere/.test(n) ? 'Ministère' : "État / opérateur";
  if (/^region|conseil regional/.test(n)) return 'Région';
  if (/departement|conseil departemental/.test(n)) return 'Département';
  if (/metropole/.test(n)) return 'Métropole';
  if (/communaute|agglomeration/.test(n)) return 'Intercommunalité';
  if (/syndicat|\bsdis\b/.test(n)) return 'Syndicat / établissement local';
  if (/commune|ville|mairie/.test(n)) return 'Commune';
  return 'Collectivité';
}

/** Code département à partir du lieu d'exécution (code département, code postal ou code commune). */
function departement(code, typeCode) {
  if (!code) return null;
  const c = String(code).trim().toUpperCase().replace(/\s/g, '');
  const t = normaliser(typeCode);
  if (/^\d{5}$/.test(c) || /^2[AB]\d{3}$/.test(c)) {
    if (c.startsWith('97')) return c.slice(0, 3);
    if (/^20\d{3}$/.test(c)) return Number(c) < 20200 ? '2A' : '2B';
    return c.slice(0, 2);
  }
  if (/^97[1-6]$/.test(c) || /^2[AB]$/.test(c) || /^\d{2}$/.test(c)) return t.includes('region') ? null : c;
  if (/^\d$/.test(c)) return `0${c}`;
  return null;
}

// Sigles conservés en majuscules quand un objet saisi tout en capitales est remis en casse normale
const SIGLES_OBJET = new Set(
  ('SI SIC SIRH SIG TIC NTIC IT DSI DNUM PC PCS ENT ERP GED GMAO CRM SAAS PAAS IAAS HDS SOC EDR XDR SIEM PKI VPN DNS LAN WAN SDWAN ' +
    'MCO MCS TMA AMOA AMO MOE HCI SAN NAS UPS DATACENTER WIFI ADSL VDSL FTTH FTTO RIP TOIP VOIP IPBX PABX GSM 4G 5G LTE OS ' +
    'UGAP RESAH UNIHA CANUT CAIH CHU CHR GHT EHPAD SDIS CCAS AP HP HM CNRS INSERM SNCF RATP UE CCAG CCTP DCE BPU DQE AC MS ' +
    'MAPA AOO PSE HT TTC TVA RGPD RGAA ANSSI SECNUMCLOUD ISO ITIL').split(' '),
);

/** « FOURNITURE DE PC ET DE SERVEURS POUR LE SDIS » → « Fourniture de PC et de serveurs pour le SDIS ». */
export function casseObjet(texte) {
  if (!texte) return texte;
  // Apostrophe typographique mal encodée à la source (« d¿écrans ») : ¿ n'existe pas en français
  texte = texte.replace(/¿/g, '’');
  const lettres = texte.replace(/[^A-Za-zÀ-ÿ]/g, '');
  const majuscules = lettres.replace(/[^A-ZÀ-Þ]/g, '').length;
  if (lettres.length < 12 || majuscules / lettres.length < 0.85) return texte; // déjà en casse normale
  const bas = texte.toLowerCase().replace(/[a-zà-ÿ0-9]+(?:-[a-zà-ÿ0-9]+)*/g, (mot) => (SIGLES_OBJET.has(mot.toUpperCase().replace(/-/g, '')) ? mot.toUpperCase() : mot));
  return bas.replace(/^[^A-Za-zÀ-ÿ]*[a-zà-ÿ]/, (d) => d.toUpperCase());
}

const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
};

/* ——— Normalisation d'un enregistrement ——— */

function procedureCode(p) {
  const n = normaliser(p);
  if (!n) return 'AUTRE';
  if (n.includes('subsequent')) return 'MS';
  if (n.includes('sans publicite') || n.includes('dispense') || n.includes('sans mise en concurrence')) return 'DISP';
  if (n.includes('adapt')) return 'MAPA';
  if (n.includes('restreint')) return 'AOR';
  if (n.includes('ouvert')) return 'AOO';
  if (n.includes('dialogue')) return 'DC';
  if (n.includes('negoci')) return 'PCN';
  return 'AUTRE';
}

function natureCode(n) {
  const v = normaliser(n);
  if (v.includes('subsequent')) return 'MS';
  if (v.includes('accord')) return 'AC';
  return 'M';
}

function categorieEntreprise(v) {
  const n = normaliser(v);
  if (!n) return null;
  if (/\bpme\b|petite|moyenne|micro/.test(n)) return 'PME';
  if (/\beti\b|intermediaire/.test(n)) return 'ETI';
  if (/\bge\b|grande/.test(n)) return 'GE';
  return null;
}

function normaliserDate(v) {
  if (!v) return null;
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

const nombreFr = (v) => {
  if (v == null) return NaN;
  return Number(String(v).replace(/\s| | |€/g, '').replace(',', '.'));
};

function normaliserEnregistrement(brut, geo, stats, source) {
  const p = aplatir(brut);
  const objet = casseObjet(lire(p, ['objet', 'objetmarche', 'intitule']) ?? '');
  const cpv = lire(p, ['codecpv', 'cpv', 'codecpvprincipal']);
  let segment = segmenter(objet, cpv);
  // Code CPV d'un autre domaine : retenu seulement si l'objet est sans ambiguïté informatique
  const parMots = segment ? null : detecterParMots(objet, cpv);
  segment ??= parMots;
  if (!segment) {
    stats.horsPerimetre++;
    return null;
  }
  const dateNotification = normaliserDate(lire(p, ['datenotification', 'datedenotification', 'datenotif']));
  const dureeMois = Math.round(nombreFr(lire(p, ['dureemois', 'duree', 'dureeenmois'])));
  const montant = nombreFr(lire(p, ['montant', 'montantht', 'montantmarche', 'montantinitial']));
  if (!dateNotification || !(dureeMois > 0) || !(montant > 0) || montant > 5e9) {
    stats.incomplets++;
    return null;
  }

  const acheteurId = lire(p, ['acheteurid', 'acheteursiret', 'siretacheteur', 'idacheteur']);
  const acheteurSiren = sirenDe(acheteurId);
  const acheteurNomLu = lire(p, ['acheteurnom', 'acheteurdenominationsociale', 'nomacheteur', 'acheteur', 'acheteurname']);
  const acheteurNom = acheteurNomLu ?? (acheteurId ? `SIRET ${acheteurId}` : 'Acheteur non renseigné');
  const lieuCode = lire(p, ['lieuexecutioncode', 'codelieuexecution', 'lieuexecutioncodelieu', 'lieuexecution', 'departement', 'codedepartement']);
  const lieuType = lire(p, ['lieuexecutiontypecode', 'lieuexecutiontype', 'typecodelieuexecution']) ?? '';
  let dep = departement(lieuCode, lieuType);
  let region = dep ? geo.depVersRegion.get(dep) ?? null : null;
  if (!region && lieuCode && normaliser(lieuType).includes('region') && REGIONS[String(lieuCode).padStart(2, '0')]) {
    region = String(lieuCode).padStart(2, '0');
  }
  if (!region) {
    dep = null;
    stats.sansLieu++;
  }
  const centre = dep ? geo.centroidesDep.get(dep) : region ? geo.centroidesRegion.get(region) : null;
  // Un acheteur = une entité juridique (SIREN) : ses différents SIRET (services) sont regroupés
  const idAch = acheteurSiren ?? acheteurId ?? cle(acheteurNom);
  const jitter = (k) => (hash(idAch + k) - 0.5) * 0.12;
  const devine = acheteurNomLu ? null : typeDepuisSiren(acheteurSiren);
  const type = devine?.type ?? typeAcheteur(acheteurNom);

  const titulaireNom = lire(
    p,
    ['titulairenom', 'titulairedenominationsociale', 'nomtitulaire', 'titulaire', 'titulairesnom', 'titulaire1denominationsociale', 'titulaireraisonsociale'],
    ['titulaires0titulairedenominationsociale', 'titulaires0denominationsociale'],
  );
  const titulaireId = lire(p, ['titulaireid1', 'titulaireid', 'titulairesiret', 'sirettitulaire'], ['titulaires0titulaireid', 'titulaires0id']);
  const titulaire = titulaireNom ?? (titulaireId ? `SIRET ${titulaireId}` : 'Titulaire non renseigné');

  const env = normaliser(lire(p, ['considerationsenvironnementales', 'considerationenvironnementale']) ?? tousCommencantPar(p, 'considerationsenvironnementales'));
  const envOk = env && !env.includes('pas de') && !env.includes('aucune') && env.trim() !== 'non';

  const offres = nombreFr(lire(p, ['offresrecues', 'nombreoffres', 'nboffres', 'offres']));
  const procedureBrute = lire(p, ['procedure', 'typeprocedure']) ?? '';
  // Format DECP 2022 : nature = « Marché » ; l'accord-cadre est indiqué dans « techniques »
  const natureLue = natureCode(lire(p, ['nature', 'naturemarche']) ?? '');
  const techniques = normaliser(lire(p, ['techniques', 'technique', 'techniquesachat']) ?? '');
  const nature = natureLue === 'M' && techniques.includes('accord') ? 'AC' : natureLue;
  const id = lire(p, ['id', 'idmarche', 'uid', 'numero']) ?? `import-${stats.lignes}`;

  return {
    id: `DECP-${idAch}-${id}`,
    source,
    acheteur: {
      id: idAch,
      siren: acheteurSiren,
      // SIRET du service acheteur (établissement) : sert à retrouver le bon service dans l'annuaire
      siret: /^\d{14}$/.test(String(acheteurId ?? '').replace(/\s/g, '')) ? String(acheteurId).replace(/\s/g, '') : null,
      nom: acheteurNom,
      type,
      sousType: devine?.sousType ?? sousTypeAcheteur(acheteurNom, type),
      ...(acheteurSiren === SIREN_UGAP ? { seuilUE: 140000 } : {}),
      ville: dep ? geo.nomsDep.get(dep) ?? '' : region ? REGIONS[region] : 'Lieu non renseigné',
      dep,
      region,
      lat: centre ? centre[1] + jitter('lat') : null,
      lon: centre ? centre[0] + jitter('lon') : null,
    },
    objet: objet || '(objet non renseigné)',
    segment,
    cpv: cpv ?? '',
    montant,
    dateNotification,
    dureeMois,
    titulaire,
    titulaireSiren: titulaireNom ? null : sirenDe(titulaireId),
    categorieTitulaire: categorieEntreprise(lire(p, ['titulairecategorie', 'categorieentreprise', 'titulairecategorieentreprise', 'categorietitulaire'])) ?? undefined,
    procedure: nature === 'MS' ? 'MS' : procedureCode(procedureBrute),
    procedureLibelle: procedureBrute || undefined,
    nature,
    depense:
      segment === 'cloud' ||
      segment === 'infogerance' ||
      ((segment === 'cyber' || segment === 'logiciels') && !(cpv ?? '').startsWith('48')) ||
      (segment === 'reseau' && (cpv ?? '').startsWith('64'))
        ? 'opex'
        : 'capex',
    criteresEnv: envOk ? ['nonPrecise'] : [],
    nbOffres: Number.isFinite(offres) && offres > 0 ? Math.round(offres) : null,
    // Rattaché par les mots de l'objet (code CPV d'un autre domaine)
    ...(parMots ? { detection: 'mots' } : {}),
  };
}

function finaliser(enregistrements, geo, stats, source = 'DECP importées') {
  const vus = new Set();
  const parId = new Map();
  const marches = [];
  for (const brut of enregistrements) {
    stats.lignes++;
    const m = normaliserEnregistrement(brut, geo, stats, source);
    if (!m) continue;
    const k = `${m.id}|${m.dateNotification}|${m.montant}`;
    if (vus.has(k)) {
      stats.doublons++;
      continue;
    }
    vus.add(k);
    // Même identifiant pour des marchés distincts (numérotation générique de certains acheteurs) : on suffixe
    const n = (parId.get(m.id) ?? 0) + 1;
    parId.set(m.id, n);
    if (n > 1) m.id = `${m.id}~${n}`;
    if (m.detection) stats.motsCles++;
    marches.push(m);
  }
  compterDeclarations(marches, stats);
  stats.retenus = marches.length;
  return marches;
}

/**
 * Un même marché peut être publié plusieurs fois avec le montant complet :
 *  - groupement de commandes : chaque membre le déclare ;
 *  - accord-cadre à plusieurs titulaires : une ligne par titulaire.
 * Les lignes sont gardées (chaque acheteur et titulaire reste visible), mais `declarations` = nombre
 * de lignes du même marché : les totaux partagent le montant entre elles pour ne le compter qu'une fois.
 * Même marché = même objet, même montant, même durée, notifié la même année.
 */
function compterDeclarations(marches, stats) {
  const cle = (m) => {
    const objet = normaliser(m.objet).replace(/[^a-z0-9]/g, '');
    // Objet absent ou trop générique : pas de rapprochement possible
    return objet.length < 15 ? null : `${objet.slice(0, 80)}|${m.montant}|${m.dureeMois}|${String(m.dateNotification).slice(0, 4)}`;
  };
  const effectifs = new Map();
  for (const m of marches) {
    const k = cle(m);
    if (k) effectifs.set(k, (effectifs.get(k) ?? 0) + 1);
  }
  for (const m of marches) {
    const n = effectifs.get(cle(m)) ?? 1;
    if (n > 1) {
      m.declarations = n;
      stats.declarationsMultiples++;
    }
  }
}

const statsVides = () => ({ lignes: 0, retenus: 0, horsPerimetre: 0, incomplets: 0, sansLieu: 0, doublons: 0, declarationsMultiples: 0, motsCles: 0 });

/** Normalise des enregistrements déjà lus (lignes CSV ou objets JSON), ex. téléchargés depuis une API. */
export function importerEnregistrements(liste, geo, { source } = {}) {
  const stats = statsVides();
  return { marches: finaliser(liste, geo, stats, source), stats };
}

/**
 * @param {File} fichier
 * @param {{depVersRegion: Map, centroidesDep: Map, centroidesRegion: Map, nomsDep: Map}} geo
 * @returns {Promise<{marches: object[], stats: object}>}
 */
export async function importerFichier(fichier, geo) {
  const stats = statsVides();
  const nom = fichier.name.toLowerCase();
  if (nom.endsWith('.json')) {
    const data = JSON.parse(await fichier.text());
    const liste = Array.isArray(data)
      ? data
      : Array.isArray(data?.marches)
        ? data.marches
        : Array.isArray(data?.marches?.marche)
          ? data.marches.marche
          : Array.isArray(data?.marche)
            ? data.marche
            : Array.isArray(data?.data)
              ? data.data
              : [];
    if (!liste.length) throw new Error('Aucun marché trouvé : structure JSON non reconnue (attendu : marches.marche[] ou un tableau).');
    return { marches: finaliser(liste, geo, stats), stats };
  }
  // CSV (lecture en flux : supporte des fichiers volumineux)
  const lignes = [];
  await new Promise((resolve, reject) => {
    Papa.parse(fichier, {
      header: true,
      skipEmptyLines: true,
      step: (r) => lignes.push(r.data),
      complete: resolve,
      error: reject,
    });
  });
  if (!lignes.length) throw new Error('Fichier CSV vide ou illisible.');
  return { marches: finaliser(lignes, geo, stats), stats };
}

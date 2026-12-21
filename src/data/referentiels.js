/**
 * Référentiels métier de la commande publique IT.
 * Les seuils sont ceux applicables au 1er janvier 2026 (règlements délégués UE d'octobre 2025)
 * et le seuil national de dispense relevé au 1er avril 2026 (décret n° 2025-1386 du 29 décembre 2025).
 */

export const SEUILS = {
  dispense: 60_000, // R. 2122-8 CCP — fournitures & services, depuis le 01/04/2026 (40 000 € auparavant)
  dispenseTravaux: 100_000,
  ueEtat: 140_000, // autorités publiques centrales (2026-2027 ; 143 000 € en 2024-2025)
  ueAutres: 216_000, // collectivités, établissements de santé, autres pouvoirs adjudicateurs (221 000 € en 2024-2025)
  ueEntitesAdjudicatrices: 432_000,
  ueTravaux: 5_404_000,
  decpNormal: 40_000, // déclaration des données essentielles (régime normal)
  decpSimplifie: 25_000,
};

export const SEGMENTS = [
  { id: 'cloud', label: 'Cloud souverain & hébergement', court: 'Cloud', detail: 'IaaS/PaaS, SecNumCloud, HDS, colocation' },
  { id: 'reseau', label: 'Réseaux & télécoms', court: 'Réseau', detail: 'Fibre, SD-WAN, Wi-Fi, téléphonie' },
  { id: 'serveurs', label: 'Serveurs & stockage (HCI)', court: 'Serveurs', detail: 'Hyperconvergence, stockage, sauvegarde' },
  { id: 'postes', label: 'Postes de travail & terminaux', court: 'Postes', detail: 'PC, portables, tablettes, mobiles' },
  { id: 'infogerance', label: 'Infogérance & MCO', court: 'Infogérance', detail: 'Exploitation, support, maintien en condition opérationnelle' },
  { id: 'cyber', label: "Cybersécurité d'infrastructure", court: 'Cyber', detail: 'SOC, EDR, pare-feu, audits' },
  { id: 'logiciels', label: 'Logiciels & applications', court: 'Logiciels', detail: 'Progiciels, SaaS, TMA, développement, AMOA' },
];
export const SEGMENT_BY_ID = Object.fromEntries(SEGMENTS.map((s) => [s.id, s]));

export const TYPES_ACHETEUR = [
  { id: 'etat', label: 'État & opérateurs', court: 'État', seuilUE: SEUILS.ueEtat },
  { id: 'collectivite', label: 'Collectivités territoriales', court: 'Collectivités', seuilUE: SEUILS.ueAutres },
  { id: 'sante', label: 'Santé (CHU, GHT)', court: 'Santé', seuilUE: SEUILS.ueAutres },
  { id: 'centrale', label: "Centrales d'achat", court: 'Centrales', seuilUE: SEUILS.ueAutres },
];
export const TYPE_BY_ID = Object.fromEntries(TYPES_ACHETEUR.map((t) => [t.id, t]));

export const TRANCHES = [
  { id: 'dispense', label: 'Dispense', detail: `< 60 k€ HT`, aide: 'Sans publicité ni mise en concurrence préalables (R. 2122-8)' },
  { id: 'mapa', label: 'MAPA', detail: '60 k€ → seuil UE', aide: 'Procédure adaptée, jusqu’au seuil européen applicable' },
  { id: 'formalisee', label: 'Formalisée', detail: '≥ 140 k€ (État) / 216 k€', aide: 'Appel d’offres, négociation, dialogue compétitif' },
];

export const HORIZONS = [
  { id: 'tous', label: 'Tout l’historique', court: 'Tout' },
  { id: 'actifs', label: 'Marchés actifs (+ échus < 6 mois)', court: 'Actifs' },
  { id: '6m', label: 'Échéance ≤ 6 mois', court: '6 mois' },
  { id: '12m', label: 'Échéance ≤ 12 mois', court: '12 mois' },
  { id: '24m', label: 'Échéance ≤ 24 mois', court: '24 mois' },
  { id: '2027-2030', label: 'Échéance 2027 – 2030', court: '2027-30' },
];

export const PROCEDURES = {
  AOO: 'Appel d’offres ouvert',
  AOR: 'Appel d’offres restreint',
  PCN: 'Procédure avec négociation',
  DC: 'Dialogue compétitif',
  MAPA: 'Procédure adaptée (MAPA)',
  MS: 'Marché subséquent (accord-cadre / centrale)',
  DISP: 'Sans publicité ni mise en concurrence',
  AUTRE: 'Autre procédure',
};

export const NATURES = { AC: 'Accord-cadre', M: 'Marché', MS: 'Marché subséquent' };

export const CRITERES_ENV = [
  { id: 'reemploi', label: 'Réemploi / matériel reconditionné' },
  { id: 'reparabilite', label: 'Indice de réparabilité / durabilité' },
  { id: 'pue', label: 'PUE & efficacité énergétique des datacenters' },
  { id: 'ecoconception', label: 'Sobriété & écoconception numérique' },
  { id: 'deee', label: 'Fin de vie / filière DEEE' },
  { id: 'carbone', label: 'Bilan carbone / ACV' },
  { id: 'nonPrecise', label: 'Considération environnementale (DECP)' },
];
export const CRITERE_BY_ID = Object.fromEntries(CRITERES_ENV.map((c) => [c.id, c]));

export const CATEGORIES_ENTREPRISE = {
  GE: 'Grande entreprise',
  ETI: 'ETI',
  PME: 'PME',
  ND: 'Non déterminée',
};

/** Catégorie des titulaires (taille au sens INSEE ; filiales de grands groupes classées GE). */
export const TITULAIRES = {
  'Orange Business': 'GE',
  'Orange Cyberdefense': 'GE',
  'SFR Business': 'GE',
  'Bouygues Telecom Entreprises': 'GE',
  'Sopra Steria': 'GE',
  Capgemini: 'GE',
  Atos: 'GE',
  Inetum: 'GE',
  Econocom: 'GE',
  'Computacenter France': 'GE',
  'Spie ICS': 'GE',
  Axians: 'GE',
  Thales: 'GE',
  Stormshield: 'GE',
  Outscale: 'GE',
  Scaleway: 'GE',
  'SCC France': 'ETI',
  'Inmac Wstore': 'ETI',
  NXO: 'ETI',
  OVHcloud: 'ETI',
  'Cloud Temple': 'ETI',
  'Normandie Infra Services': 'ETI',
  // PME locales — dénominations fictives du jeu de démonstration
  'Garonne IT Services': 'PME',
  'Kerlann Systèmes': 'PME',
  'Alsatech Réseaux': 'PME',
  'Ventoux Data': 'PME',
  'Rhône Cyber Défense': 'PME',
  'Ligérienne d’Informatique': 'PME',
  'Corsica Réseaux Numériques': 'PME',
  'Caraïbes Connect': 'PME',
  'Océan Indien Numérique': 'PME',
  'Arvernes Data': 'PME',
  'Atlantique Cyber': 'PME',
  'Armor Cyber': 'PME',
  'Bourgogne Systèmes': 'PME',
  'Limousin Numérique': 'PME',
  'Guyane Informatique Services': 'PME',
  'Vendée Réseaux Services': 'PME',
  'Recyclerie Numérique du Centre': 'PME',
  'Lorraine Réemploi Informatique': 'PME',
};

export const REGIONS = {
  '01': 'Guadeloupe',
  '02': 'Martinique',
  '03': 'Guyane',
  '04': 'La Réunion',
  '06': 'Mayotte',
  11: 'Île-de-France',
  24: 'Centre-Val de Loire',
  27: 'Bourgogne-Franche-Comté',
  28: 'Normandie',
  32: 'Hauts-de-France',
  44: 'Grand Est',
  52: 'Pays de la Loire',
  53: 'Bretagne',
  75: 'Nouvelle-Aquitaine',
  76: 'Occitanie',
  84: 'Auvergne-Rhône-Alpes',
  93: 'Provence-Alpes-Côte d’Azur',
  94: 'Corse',
};

/** Ordre et libellés des encarts ultramarins sur la carte. */
export const DROM = [
  { region: '01', dep: '971', nom: 'Guadeloupe' },
  { region: '02', dep: '972', nom: 'Martinique' },
  { region: '03', dep: '973', nom: 'Guyane' },
  { region: '04', dep: '974', nom: 'La Réunion' },
  { region: '06', dep: '976', nom: 'Mayotte' },
];
export const DROM_REGIONS = new Set(DROM.map((d) => d.region));

/**
 * Délais indicatifs entre la publication de l'avis de renouvellement et l'échéance du marché sortant
 * (préparation du DCE déjà faite) — en mois.
 */
export const DELAI_PUBLICATION_MOIS = {
  dispense: 1,
  mapa: 4,
  formalisee: 9,
  formaliseeComplexe: 12, // ≥ 10 M€ ou dialogue compétitif / négociation
  subsequent: 3,
};

/** Fenêtre de sourcing (R. 2111-1 CCP) ouverte J-180 avant la publication estimée. */
export const SOURCING_JOURS = 180;

export const STATUTS = [
  { id: 'publication', label: 'Publication imminente', aide: 'La consultation de renouvellement devrait être publiée : le sourcing est quasi clos.', couleur: '#dc3c3d', encre: '#ffffff' },
  { id: 'sourcing', label: 'Sourcing ouvert', aide: 'Fenêtre J-180 ouverte : c’est le moment de rencontrer l’acheteur.', couleur: '#f18a59', encre: '#0b0b0b' },
  { id: 'preparer', label: 'Sourcing < 6 mois', aide: 'La fenêtre de sourcing s’ouvre dans moins de 6 mois : préparer l’approche.', couleur: '#fbb315', encre: '#0b0b0b' },
  { id: 'veille', label: 'Veille', aide: 'Échéance lointaine : suivre le marché.', couleur: '#cbd5e1', encre: '#0f172a' },
  { id: 'echu', label: 'Échu', aide: 'Marché arrivé à échéance : vérifier relance, avenant ou prolongation.', couleur: '#475569', encre: '#ffffff' },
];
export const STATUT_BY_ID = Object.fromEntries(STATUTS.map((s) => [s.id, s]));

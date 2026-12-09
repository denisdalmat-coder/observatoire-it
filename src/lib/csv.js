import { SEGMENT_BY_ID, TYPE_BY_ID, STATUT_BY_ID, PROCEDURES, NATURES, CRITERE_BY_ID, REGIONS, CATEGORIES_ENTREPRISE, TRANCHES } from '../data/referentiels.js';
import { isoDate } from './format.js';

const echapper = (v) => {
  const s = v == null ? '' : String(v);
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV compatible Excel FR : séparateur « ; », BOM UTF-8, fins de ligne CRLF. */
export function versCSV(colonnes, lignes) {
  const entete = colonnes.map((c) => echapper(c.titre)).join(';');
  const corps = lignes.map((l) => colonnes.map((c) => echapper(c.valeur(l))).join(';'));
  return '﻿' + [entete, ...corps].join('\r\n');
}

export function telecharger(contenu, nomFichier, type = 'text/csv;charset=utf-8') {
  const blob = new Blob([contenu], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomFichier;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const TRANCHE_LABEL = Object.fromEntries(TRANCHES.map((t) => [t.id, t.label]));

export const COLONNES_RADAR = [
  { titre: 'Statut', valeur: (m) => STATUT_BY_ID[m.statut]?.label },
  { titre: 'Score opportunité', valeur: (m) => m.score },
  { titre: 'Date de fin', valeur: (m) => isoDate(m.fin) },
  { titre: 'Jours avant échéance', valeur: (m) => m.joursAvantFin },
  { titre: 'Publication estimée', valeur: (m) => isoDate(m.publication) },
  { titre: 'Ouverture sourcing (J-180)', valeur: (m) => isoDate(m.sourcing) },
  { titre: 'Acheteur', valeur: (m) => m.acheteur.nom },
  { titre: 'Type acheteur', valeur: (m) => TYPE_BY_ID[m.acheteur.type]?.label },
  { titre: 'Région', valeur: (m) => REGIONS[m.acheteur.region] ?? '' },
  { titre: 'Département', valeur: (m) => m.acheteur.dep ?? '' },
  { titre: 'Objet', valeur: (m) => m.objet },
  { titre: 'Segment', valeur: (m) => SEGMENT_BY_ID[m.segment]?.label },
  { titre: 'CPV', valeur: (m) => m.cpv },
  { titre: 'Montant HT (€)', valeur: (m) => Math.round(m.montant) },
  { titre: 'Montant = plafond (accord-cadre)', valeur: (m) => (m.nature === 'AC' ? 'oui' : 'non') },
  { titre: 'Publications du même marché', valeur: (m) => m.declarations ?? 1 },
  { titre: 'Montant compté dans les totaux (€)', valeur: (m) => Math.round(m.montantNet ?? m.montant) },
  { titre: 'Tranche (seuils 2026-2027)', valeur: (m) => TRANCHE_LABEL[m.tranche] },
  { titre: 'Titulaire sortant', valeur: (m) => m.titulaire },
  { titre: 'Catégorie titulaire', valeur: (m) => CATEGORIES_ENTREPRISE[m.categorieTitulaire] },
  { titre: 'Procédure', valeur: (m) => m.procedureLibelle ?? PROCEDURES[m.procedure] },
  { titre: 'Nature', valeur: (m) => NATURES[m.nature] ?? m.nature },
  { titre: 'Date de notification', valeur: (m) => isoDate(m.debut) },
  { titre: 'Durée (mois)', valeur: (m) => m.dureeMois },
  { titre: 'Critères environnementaux', valeur: (m) => m.criteresEnv.map((c) => CRITERE_BY_ID[c]?.label ?? c).join(' | ') },
  { titre: 'Offres reçues', valeur: (m) => m.nbOffres ?? '' },
  { titre: 'Source', valeur: (m) => m.source },
];

/**
 * Fiches acheteurs (onglet Acheteurs). Chaque ligne : { s: synthèse de syntheseAcheteurs, c: coordonnées fusionnées }.
 * Coordonnées de l'organisme uniquement (aucun contact nominatif).
 */
export const COLONNES_ACHETEURS = [
  { titre: 'Acheteur', valeur: ({ s }) => s.acheteur.nom },
  { titre: 'SIREN', valeur: ({ s }) => s.acheteur.siren ?? '' },
  { titre: 'Type', valeur: ({ s }) => TYPE_BY_ID[s.acheteur.type]?.label },
  { titre: 'Sous-type', valeur: ({ s }) => s.acheteur.sousType ?? '' },
  { titre: 'Ville', valeur: ({ s }) => s.acheteur.ville ?? '' },
  { titre: 'Département', valeur: ({ s }) => s.acheteur.dep ?? '' },
  { titre: 'Région', valeur: ({ s }) => REGIONS[s.acheteur.region] ?? '' },
  { titre: 'Marchés en cours', valeur: ({ s }) => s.actifs },
  { titre: 'Marchés (total)', valeur: ({ s }) => s.nombre },
  { titre: 'Volume annuel HT (€/an)', valeur: ({ s }) => Math.round(s.montantAnnuel) },
  { titre: 'Montant compté HT (€)', valeur: ({ s }) => Math.round(s.montant) },
  { titre: 'Prochaine échéance', valeur: ({ s }) => isoDate(s.prochain?.fin) },
  { titre: 'Statut prochaine échéance', valeur: ({ s }) => (s.prochain ? STATUT_BY_ID[s.prochain.statut]?.label : '') },
  { titre: 'Objet prochaine échéance', valeur: ({ s }) => s.prochain?.objet ?? '' },
  { titre: 'Segment principal', valeur: ({ s }) => SEGMENT_BY_ID[s.segments[0]?.segment]?.label ?? '' },
  { titre: 'Titulaire principal', valeur: ({ s }) => s.titulairePrincipal?.titulaire ?? '' },
  { titre: 'Service de l’annuaire', valeur: ({ c }) => c.service ?? '' },
  { titre: 'Adresse', valeur: ({ c }) => c.adresse ?? '' },
  { titre: 'Téléphone (standard)', valeur: ({ c }) => c.telephone ?? '' },
  { titre: 'Courriel (accueil)', valeur: ({ c }) => c.courriel ?? '' },
  { titre: 'Site internet', valeur: ({ c }) => c.site ?? '' },
  { titre: 'Profil d’acheteur', valeur: ({ c }) => c.profil ?? '' },
  { titre: 'Fiche Service-Public', valeur: ({ c }) => c.servicePublic ?? '' },
  { titre: 'Annuaire des entreprises', valeur: ({ s }) => (s.acheteur.siren ? `https://annuaire-entreprises.data.gouv.fr/entreprise/${s.acheteur.siren}` : '') },
];

/** Modèle CSV d'import (colonnes reconnues). */
export function modeleImportCSV() {
  const entetes = ['id', 'acheteur_nom', 'acheteur_id', 'objet', 'codeCPV', 'montant', 'dateNotification', 'dureeMois', 'titulaire_nom', 'titulaire_categorie', 'procedure', 'nature', 'lieuExecution_code', 'lieuExecution_typeCode', 'considerationsEnvironnementales', 'offresRecues'];
  const exemple = ['2025-0042', 'Département de Saône-et-Loire', '22710001700015', 'Infogérance des infrastructures serveurs', '72514000-1', '850000', '2025-03-15', '48', 'Exemple Services', 'PME', 'Appel d’offres ouvert', 'Accord-cadre', '71', 'Code département', 'Critère environnemental', '4'];
  return '﻿' + [entetes.join(';'), exemple.map(echapper).join(';')].join('\r\n');
}

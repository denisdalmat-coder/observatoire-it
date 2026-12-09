/**
 * Publie le résumé de la veille dans un canal Teams (carte adaptative), après la mise à jour nocturne.
 *
 * Réception côté Teams : un workflow « Publier dans un canal lorsqu'une requête webhook est reçue »
 * (application Workflows de Teams), dont l'adresse est rangée dans le secret GitHub TEAMS_WEBHOOK_URL.
 *
 * Contenu : chiffres clés, renouvellements prioritaires (sourcing ouvert / publication imminente)
 * et consultations informatiques ouvertes publiées au BOAMP dans les 7 derniers jours.
 *
 * Variables d'environnement :
 *   TEAMS_WEBHOOK_URL  adresse du workflow Teams (sans elle, rien n'est envoyé)
 *   SITE_URL           adresse de l'observatoire publié (boutons de la carte)
 *   SORTIE             dossier contenant resume.json (défaut : public)
 *   JOURS              jours d'envoi, 1 = lundi … 7 = dimanche, séparés par des virgules (défaut : 1)
 *   FORCER             « true » : envoie quel que soit le jour (lancement manuel)
 *   APERCU             « true » : affiche la carte au lieu de l'envoyer (essai)
 */
import { readFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { estAvisIT } from '../src/lib/coordonnees.js';
import { euroCompact, dateFr, nombre, pct } from '../src/lib/format.js';
import { STATUT_BY_ID } from '../src/data/referentiels.js';

const racine = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const SORTIE = resolve(env.SORTIE || join(racine, 'public'));
const apercu = env.APERCU === 'true';

const jourIso = ((new Date().getUTCDay() + 6) % 7) + 1;
const jours = (env.JOURS || '1').split(',').map((j) => Number(j.trim()));
if (!apercu && env.FORCER !== 'true' && !jours.includes(jourIso)) {
  console.log(`Pas d'envoi aujourd'hui (jour ${jourIso}, envoi les jours ${jours.join(', ')})`);
  process.exit(0);
}
if (!apercu && !env.TEAMS_WEBHOOK_URL) {
  console.log('Secret TEAMS_WEBHOOK_URL absent : pas de message Teams');
  process.exit(0);
}

const r = JSON.parse(await readFile(join(SORTIE, 'resume.json'), 'utf8'));
const site = env.SITE_URL ? env.SITE_URL.replace(/\/?$/, '/') : null;
const date = (iso) => (iso ? dateFr(new Date(iso)) : '—');

/* ——— Consultations informatiques ouvertes, publiées au BOAMP ces 7 derniers jours ——— */

const DESCRIPTEURS_IT = [
  'Informatique (prestations de services)',
  'Informatique (matériel)',
  'Informatique (maintenance serveurs et réseaux)',
  'Informatique (assistance)',
  'Logiciel',
  'Télécommunications',
];
let avis = [];
let totalAvis = 0;
try {
  const depuis = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const where = `nature="APPEL_OFFRE" and dateparution >= date'${depuis}' and datelimitereponse >= now() and descripteur_libelle in (${DESCRIPTEURS_IT.map((d) => `"${d}"`).join(',')})`;
  const url = `https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records?${new URLSearchParams({
    where,
    order_by: 'dateparution desc',
    limit: '100',
    select: 'idweb,dateparution,objet,nomacheteur,datelimitereponse,descripteur_libelle,type_marche,url_avis',
  })}`;
  const rep = await fetch(url);
  if (!rep.ok) throw new Error(`BOAMP a répondu ${rep.status}`);
  const json = await rep.json();
  avis = (json.results ?? []).filter((a) => estAvisIT(a.objet, [a.descripteur_libelle ?? []].flat(), [a.type_marche ?? []].flat()));
  // Au-delà de 100 avis (une seule page lue), le total annoncé par le BOAMP sert d'ordre de grandeur
  totalAvis = (json.total_count ?? 0) > 100 ? json.total_count : avis.length;
} catch (e) {
  console.log(`Avis BOAMP indisponibles : ${e.message}`);
}

/* ——— Carte adaptative ——— */

// Une seule ligne (un retour à la ligne casse les liens Markdown de Teams), crochets neutralisés
const court = (texte, n) => {
  const t = String(texte ?? '').replace(/\s+/g, ' ').replace(/[[\]]/g, '').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const titre = (texte) => ({ type: 'TextBlock', text: texte, weight: 'Bolder', spacing: 'Medium', wrap: true });
const ligne = (texte) => ({ type: 'TextBlock', text: texte, wrap: true, spacing: 'Small' });

const corps = [
  { type: 'TextBlock', text: 'Observatoire IT de la commande publique', weight: 'Bolder', size: 'Medium', wrap: true },
  {
    type: 'TextBlock',
    text: `Veille du ${dateFr(new Date())} · DECP publiées le ${date(r.miseAJour)}${r.complet ? '' : ' (données partielles)'}`,
    isSubtle: true,
    spacing: 'None',
    wrap: true,
  },
  {
    type: 'FactSet',
    facts: [
      { title: 'Marchés IT en cours', value: nombre(r.marchesEnCours) },
      { title: 'Volume annuel', value: `${euroCompact(r.volumeAnnuel)}/an (dont ${pct(r.partAccordsCadres)} de plafonds d’accords-cadres)` },
      { title: 'Échéances à 6 mois', value: nombre(r.echeances6mois) },
      { title: 'Sourcing ouvert ou publication imminente', value: nombre(r.sourcingOuvert) },
    ],
  },
];
if (r.prioritaires?.length) {
  corps.push(titre('Renouvellements prioritaires'));
  for (const p of r.prioritaires) {
    corps.push(ligne(`**${p.acheteur}** — ${court(p.objet, 110)} · fin ${date(p.fin)} · ${p.plafond ? 'max. ' : ''}${euroCompact(p.montant)} · _${STATUT_BY_ID[p.statut]?.label ?? p.statut}_`));
  }
}
if (avis.length) {
  corps.push(titre(`Consultations informatiques ouvertes publiées au BOAMP cette semaine (${nombre(totalAvis)})`));
  for (const a of avis.slice(0, 8)) {
    const lien = a.url_avis || `https://www.boamp.fr/pages/avis/?q=idweb:${a.idweb}`;
    corps.push(ligne(`[${court(a.objet, 110)}](${lien}) — ${court(a.nomacheteur, 60)} · réponse avant le ${date(a.datelimitereponse)}`));
  }
}
const carte = {
  $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
  type: 'AdaptiveCard',
  version: '1.4',
  msteams: { width: 'Full' },
  body: corps,
  actions: site
    ? [
        { type: 'Action.OpenUrl', title: 'Ouvrir l’observatoire', url: site },
        { type: 'Action.OpenUrl', title: 'Radar (CSV)', url: `${site}radar.csv` },
        { type: 'Action.OpenUrl', title: 'Acheteurs (CSV)', url: `${site}acheteurs.csv` },
      ]
    : [],
};
const message = { type: 'message', attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', contentUrl: null, content: carte }] };

if (apercu) {
  console.log(JSON.stringify(message, null, 1));
  process.exit(0);
}
const envoi = await fetch(env.TEAMS_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(message) });
if (!envoi.ok) {
  console.error(`Teams a refusé le message : ${envoi.status} ${(await envoi.text()).slice(0, 300)}`);
  process.exit(1);
}
console.log(`Message Teams envoyé (${envoi.status})`);

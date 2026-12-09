import { Scale, Leaf, Cloud, ShieldCheck, Database, Recycle, CalendarClock } from 'lucide-react';
import { SEUILS, SOURCING_JOURS, DELAI_PUBLICATION_MOIS } from '../data/referentiels.js';
import { euro } from '../lib/format.js';
import { Carte } from './ui.jsx';

function Bloc({ icon: Icon, titre, children }) {
  return (
    <Carte>
      <div className="p-4">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <span className="rounded-lg bg-cyan-50 p-1.5 text-cyan-700">
            <Icon className="size-4" aria-hidden="true" />
          </span>
          {titre}
        </h2>
        <div className="space-y-2 text-[13px] leading-relaxed text-slate-700">{children}</div>
      </div>
    </Carte>
  );
}

const SEUILS_TABLE = [
  ['Dispense de publicité et de mise en concurrence — fournitures & services', SEUILS.dispense, 'Depuis le 01/04/2026 (40 000 € auparavant) — décret n° 2025-1386'],
  ['Dispense — travaux', SEUILS.dispenseTravaux, 'Seuil pérennisé'],
  ['Procédure formalisée — État (autorités centrales), fournitures & services', SEUILS.ueEtat, '143 000 € en 2024-2025'],
  ['Procédure formalisée — collectivités, santé, autres pouvoirs adjudicateurs', SEUILS.ueAutres, '221 000 € en 2024-2025'],
  ['Procédure formalisée — entités adjudicatrices, fournitures & services', SEUILS.ueEntitesAdjudicatrices, '443 000 € en 2024-2025'],
  ['Procédure formalisée — travaux et concessions', SEUILS.ueTravaux, '5 538 000 € en 2024-2025'],
];

export default function CadreView() {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Carte className="xl:col-span-2">
        <div className="p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <span className="rounded-lg bg-cyan-50 p-1.5 text-cyan-700">
              <Scale className="size-4" aria-hidden="true" />
            </span>
            Seuils applicables au 1er janvier 2026 (période 2026-2027, montants HT)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] tabular">
              <tbody>
                {SEUILS_TABLE.map(([libelle, montant, note]) => (
                  <tr key={libelle} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 pr-4 text-slate-700">{libelle}</td>
                    <td className="py-2 pr-4 text-right font-semibold whitespace-nowrap text-slate-900">{euro(montant)}</td>
                    <td className="py-2 text-xs text-slate-500">{note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Les seuils européens sont révisés tous les deux ans (valeur de l’euro en droits de tirage spéciaux). Dans l’observatoire, la tranche d’un marché est calculée avec ces seuils, c’est-à-dire ceux qui
            s’appliqueront à son renouvellement. Le montant pris en compte est la valeur maximale estimée sur toute la durée (reconductions incluses).
          </p>
        </div>
      </Carte>

      <Bloc icon={Leaf} titre="Critère environnemental obligatoire">
        <p>
          Depuis le <strong>21 août 2026</strong> (loi n° 2021-1104 « Climat et Résilience », art. 35), les marchés publics doivent en principe comporter au moins un <strong>critère d’attribution</strong> prenant en compte
          les caractéristiques environnementales de l’offre, ainsi que des conditions d’exécution environnementales (exceptions prévues par le code).
        </p>
        <p className="text-xs text-slate-500">Dans l’app : part des marchés avec critère environnemental (KPI, tendances) et filtre « Achat responsable ».</p>
      </Bloc>

      <Bloc icon={Recycle} titre="Numérique responsable (AGEC, REEN)">
        <p>
          Loi AGEC (art. 58) : une part des achats annuels de matériels informatiques doit être issue du <strong>réemploi</strong>, de la réutilisation ou intégrer des matières recyclées (décret n° 2021-254). Loi
          REEN (2021) : sobriété et allongement de la durée de vie des terminaux.
        </p>
        <p className="text-xs text-slate-500">Critères suivis : réemploi / reconditionné, indice de réparabilité, PUE des datacenters, écoconception, filière DEEE, bilan carbone.</p>
      </Bloc>

      <Bloc icon={Cloud} titre="Cloud souverain">
        <p>
          Doctrine « Cloud au centre » de l’État et loi SREN (2024, art. 31) : les données d’une sensibilité particulière des administrations doivent être hébergées sur des offres protégées contre les accès
          extra-européens (qualification <strong>SecNumCloud</strong>). Les données de santé requièrent un hébergeur certifié <strong>HDS</strong>.
        </p>
      </Bloc>

      <Bloc icon={ShieldCheck} titre="Cybersécurité (NIS 2)">
        <p>
          La directive (UE) 2022/2555 « NIS 2 » étend les obligations de cybersécurité à de nombreuses entités publiques (dont des collectivités et établissements de santé). Sa transposition française (projet de
          loi « Résilience ») est en cours d’examen au Parlement : <strong>à vérifier sur Légifrance</strong> avant toute utilisation juridique.
        </p>
        <p className="text-xs text-slate-500">Effet attendu : hausse des besoins en SOC, EDR, gestion des vulnérabilités et audits.</p>
      </Bloc>

      <Bloc icon={Database} titre="Données essentielles (DECP)">
        <p>
          Les acheteurs publient les données essentielles de leurs marchés sur <strong>data.gouv.fr</strong> depuis le 1er janvier 2024 (arrêtés du 22 décembre 2022 modifiés) : régime normal à partir de 40 000 €
          HT, régime simplifié à partir de 25 000 € HT. Le relèvement du seuil de dispense à 60 000 € n’a pas modifié ces seuils de déclaration.
        </p>
        <p className="text-xs text-slate-500">Bouton « Importer » : chargez un export DECP (CSV consolidé ou JSON) pour remplacer le jeu de démonstration.</p>
      </Bloc>

      <Bloc icon={CalendarClock} titre="Méthode du radar des renouvellements">
        <ul className="list-disc space-y-1 pl-5">
          <li>Échéance = date de notification + durée en mois (champs DECP).</li>
          <li>
            Publication estimée = échéance − {DELAI_PUBLICATION_MOIS.dispense} mois (dispense), {DELAI_PUBLICATION_MOIS.mapa} (MAPA), {DELAI_PUBLICATION_MOIS.formalisee} (formalisée),{' '}
            {DELAI_PUBLICATION_MOIS.formaliseeComplexe} (≥ 10 M€, négociation ou dialogue), {DELAI_PUBLICATION_MOIS.subsequent} (marché subséquent).
          </li>
          <li>Fenêtre de sourcing (R. 2111-1 CCP) ouverte J-{SOURCING_JOURS} avant la publication estimée.</li>
          <li>Score d’opportunité indicatif : valeur (40 pts, échelle log.), timing (35 pts), concurrence au dernier tour (25 pts).</li>
        </ul>
        <p className="text-xs text-slate-500">Hypothèses de planification, ajustables dans src/data/referentiels.js.</p>
      </Bloc>
    </div>
  );
}

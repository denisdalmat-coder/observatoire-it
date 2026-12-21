import { useEffect, useRef, useState } from 'react';
import { X, Upload, FileSpreadsheet, Download, ExternalLink, LoaderCircle, CloudDownload, Landmark, TriangleExclamationPoint, CircleCheck } from 'lucide-react';
import { importerFichier } from '../lib/decpImport.js';
import { infosJeu, datePublication, telechargerMarchesIT, PAGE_JEU, PAGE_DATAGOUV } from '../lib/dataEconomie.js';
import { modeleImportCSV, telecharger } from '../lib/csv.js';
import { nombre, dateFr } from '../lib/format.js';

const mo = (octets) => `${(octets / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;

export default function ImportDialog({ geo, sourceActuelle = null, onClose, onImport }) {
  const [etat, setEtat] = useState({ statut: 'attente' });
  const [mode, setMode] = useState('remplacer');
  const [survol, setSurvol] = useState(false);
  const [jeu, setJeu] = useState({ statut: 'chargement' });
  const inputRef = useRef(null);
  const ctrlRef = useRef(null);

  // Date de mise à jour, volume et état (complet / en cours de rechargement) de la source officielle
  const verifierRef = useRef(null);
  const verifier = () => {
    verifierRef.current?.abort();
    const ctrl = new AbortController();
    verifierRef.current = ctrl;
    setJeu({ statut: 'chargement' });
    // Date de publication d'abord (réponse immédiate, le comptage peut prendre plusieurs secondes) :
    // elle suffit à dire si les données affichées sont à jour
    datePublication(ctrl.signal)
      .then((modifie) => setJeu((j) => (j.statut === 'chargement' ? { ...j, modifie } : j)))
      .catch(() => {});
    infosJeu(ctrl.signal)
      .then((infos) => setJeu({ statut: 'ok', ...infos }))
      .catch((e) => e.name !== 'AbortError' && setJeu({ statut: 'erreur', message: e.message }));
  };
  useEffect(() => {
    verifier();
    return () => {
      verifierRef.current?.abort();
      ctrlRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [forcer, setForcer] = useState(false);
  const enRechargement = jeu.statut === 'ok' && !jeu.complet;
  // Données affichées déjà issues de la dernière publication : retélécharger n'apporterait rien
  const dejaAJour =
    Boolean(jeu.modifie && sourceActuelle?.officiel && sourceActuelle.miseAJour) &&
    jeu.modifie.getTime() <= new Date(sourceActuelle.miseAJour).getTime();

  const traiter = async (fichier) => {
    if (!fichier) return;
    setEtat({ statut: 'lecture', nom: fichier.name });
    try {
      const res = await importerFichier(fichier, geo);
      setEtat({ statut: 'ok', nom: fichier.name, origine: 'fichier', ...res });
    } catch (e) {
      setEtat({ statut: 'erreur', nom: fichier.name, message: e.message });
    }
  };

  const telechargerOfficiel = async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const nom = 'DECP officielles';
    setEtat({ statut: 'telechargement', nom, octets: 0 });
    try {
      const res = await telechargerMarchesIT(geo, {
        signal: ctrl.signal,
        onProgression: (etape, octets) => setEtat({ statut: etape === 'analyse' ? 'analyse' : 'telechargement', nom, octets }),
      });
      setMode('remplacer');
      // Chargés ici en une fois : marchés en cours et historique 2018-2023 (l'horizon fait le tri)
      setEtat({ statut: 'ok', nom, origine: 'api', partiel: enRechargement, ...res, marches: [...res.marches, ...res.historique] });
    } catch (e) {
      if (e.name === 'AbortError') return setEtat({ statut: 'attente' });
      const reseau = e instanceof TypeError || /fetch|network/i.test(e.message);
      setEtat({
        statut: 'erreur',
        nom,
        message: reseau ? 'connexion impossible à data.economie.gouv.fr (accès internet ou proxy de l’entreprise ?). Vous pouvez importer un fichier ci-dessous.' : e.message,
      });
    }
  };

  const occupe = ['lecture', 'telechargement', 'analyse'].includes(etat.statut);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="titre-import">
      <div className="thin-scroll max-h-[calc(100vh-2rem)] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 id="titre-import" className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <CloudDownload className="size-5 text-cyan-600" aria-hidden="true" /> Mettre à jour les données
          </h2>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Fermer">
            <X className="size-5" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4 text-sm text-slate-700">
          {/* 1. Source officielle */}
          <section className="rounded-xl border border-cyan-200 bg-cyan-50/50 p-4" aria-labelledby="titre-officiel">
            <div className="flex items-start gap-3">
              <Landmark className="mt-0.5 size-5 shrink-0 text-cyan-700" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h3 id="titre-officiel" className="font-semibold text-slate-900">
                  Source officielle : DECP consolidées
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Ministères économiques et financiers, à partir des données publiées par les acheteurs sur data.gouv.fr. Seuls les marchés informatiques sont téléchargés : codes CPV 30,
                  32, 48, 50.3, 64.2, 72, objets sans ambiguïté informatiques déclarés sous un autre code, et marchés 2018-2023 de l’ancien format.
                </p>
                <p className="mt-1.5 text-xs text-slate-700 tabular">
                  {jeu.statut === 'chargement' && (
                    <span className="inline-flex flex-wrap items-center gap-1.5 text-slate-500">
                      {jeu.modifie && (
                        <span className="text-slate-700">
                          Mise à jour le <strong>{dateFr(jeu.modifie)}</strong> ·
                        </span>
                      )}
                      <LoaderCircle className="size-3 animate-spin" /> {jeu.modifie ? 'comptage des marchés IT…' : 'Interrogation de la source…'}
                    </span>
                  )}
                  {jeu.statut === 'ok' && (
                    <>
                      Mise à jour le <strong>{jeu.modifie ? dateFr(jeu.modifie) : '—'}</strong> · <strong>{jeu.total != null ? nombre(jeu.total) : '—'}</strong> marchés IT disponibles
                    </>
                  )}
                  {jeu.statut === 'erreur' && <span className="text-amber-800">Source injoignable pour l’instant : vérifiez l’accès internet, ou importez un fichier.</span>}
                </p>
                {dejaAJour && (
                  <div className="mt-2 flex items-start gap-2 rounded-lg bg-emerald-50 px-2.5 py-2 text-[11px] leading-snug text-emerald-900 ring-1 ring-emerald-200" role="status">
                    <CircleCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Les données affichées sont <strong>déjà celles de cette publication</strong>
                      {sourceActuelle.partage ? ', noms et coordonnées compris' : ''} : inutile de les retélécharger.
                    </span>
                  </div>
                )}
                {enRechargement && (
                  <div className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-snug text-amber-900 ring-1 ring-amber-200" role="status">
                    <TriangleExclamationPoint className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      La source est <strong>en cours de rechargement</strong> après sa dernière mise à jour : {nombre(jeu.presents)} enregistrements disponibles sur {nombre(jeu.attendus)}.
                      Un téléchargement maintenant serait incomplet. Réessayez dans quelques minutes.{' '}
                      <button type="button" onClick={verifier} className="font-semibold text-amber-950 underline">
                        Revérifier
                      </button>
                      {' · '}
                      <button type="button" onClick={() => setForcer(true)} className="underline">
                        Télécharger quand même
                      </button>
                    </span>
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={telechargerOfficiel}
                    disabled={occupe || (enRechargement && !forcer)}
                    className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50 ${
                      dejaAJour && !occupe ? 'bg-white text-cyan-800 ring-1 ring-cyan-200 hover:bg-cyan-50' : 'bg-cyan-600 text-white hover:bg-cyan-700'
                    }`}
                  >
                    {etat.statut === 'telechargement' || etat.statut === 'analyse' ? <LoaderCircle className="size-4 animate-spin" /> : <CloudDownload className="size-4" />}
                    {etat.statut === 'telechargement'
                      ? `Téléchargement… ${mo(etat.octets ?? 0)}`
                      : etat.statut === 'analyse'
                        ? 'Analyse des marchés…'
                        : dejaAJour
                          ? 'Retélécharger quand même'
                          : 'Télécharger les marchés IT'}
                  </button>
                  <a href={PAGE_JEU} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-cyan-800 hover:underline">
                    Voir le jeu de données <ExternalLink className="size-3" />
                  </a>
                </div>
                <p className="mt-2 text-[11px] leading-snug text-slate-500">
                  Ces données ne contiennent que les numéros SIRET : les <strong>noms</strong> des acheteurs et titulaires, la taille des entreprises (PME / ETI / GE) et la position des acheteurs
                  sont ensuite complétés automatiquement via l’API Recherche d’entreprises, puis mémorisés sur ce poste.
                </p>
              </div>
            </div>
          </section>

          {/* 2. Fichier local */}
          <section aria-labelledby="titre-fichier">
            <h3 id="titre-fichier" className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <FileSpreadsheet className="size-3.5" aria-hidden="true" /> Ou importer un fichier
            </h3>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setSurvol(true);
              }}
              onDragLeave={() => setSurvol(false)}
              onDrop={(e) => {
                e.preventDefault();
                setSurvol(false);
                traiter(e.dataTransfer.files?.[0]);
              }}
              onClick={() => !occupe && inputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-5 text-center transition ${
                survol ? 'border-cyan-500 bg-cyan-50' : 'border-slate-200 bg-slate-50 hover:border-cyan-400'
              }`}
            >
              {etat.statut === 'lecture' ? <LoaderCircle className="size-6 animate-spin text-cyan-600" /> : <Upload className="size-6 text-cyan-600" aria-hidden="true" />}
              <div className="font-medium text-slate-800">{etat.statut === 'lecture' ? `Lecture de ${etat.nom}…` : 'Déposer un fichier DECP .csv ou .json, ou cliquer'}</div>
              <div className="text-xs text-slate-500">Lecture locale dans le navigateur : le fichier n’est envoyé nulle part.</div>
              <input ref={inputRef} type="file" accept=".csv,.json,text/csv,application/json" className="hidden" onChange={(e) => traiter(e.target.files?.[0])} />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
              <a href={PAGE_DATAGOUV} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-cyan-700 hover:underline">
                Fichiers consolidés sur data.gouv.fr <ExternalLink className="size-3" />
              </a>
              <button type="button" onClick={() => telecharger(modeleImportCSV(), 'modele-import-decp.csv')} className="inline-flex items-center gap-1 text-cyan-700 hover:underline">
                <Download className="size-3" /> Modèle CSV
              </button>
            </div>
          </section>

          {etat.statut === 'erreur' && (
            <div className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">
              <TriangleExclamationPoint className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>
                Import impossible ({etat.nom}) : {etat.message}
              </span>
            </div>
          )}

          {etat.statut === 'ok' && (
            <div className="rounded-lg border border-slate-200 p-3 text-xs" aria-live="polite">
              <div className="mb-2 font-semibold text-slate-800">{etat.origine === 'api' ? 'DECP officielles (data.economie.gouv.fr)' : etat.nom}</div>
              {etat.partiel && <div className="mb-2 text-amber-800">Téléchargé pendant le rechargement de la source : données probablement incomplètes.</div>}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 tabular">
                <dt className="text-slate-500">Lignes lues</dt>
                <dd>{nombre(etat.stats.lignes)}</dd>
                <dt className="text-slate-500">Marchés IT retenus</dt>
                <dd className="font-semibold text-emerald-700">{nombre(etat.marches.length)}</dd>
                {etat.stats.motsCles > 0 && (
                  <>
                    <dt className="text-slate-500" title="Déclarés sous un code CPV d’un autre domaine (conseil, formation, travaux…), objet sans ambiguïté informatique">
                      dont repérés par l’objet (autre code CPV)
                    </dt>
                    <dd>{nombre(etat.stats.motsCles + (etat.stats.ancienFormat?.motsCles ?? 0))}</dd>
                  </>
                )}
                {etat.stats.ancienFormat && (
                  <>
                    <dt className="text-slate-500" title="Jeu « DECP – arrêté du 22/03/2019 », sans les marchés déjà déclarés au nouveau format">
                      dont 2018-2023, ancien format
                    </dt>
                    <dd>{nombre(etat.stats.ancienFormat.actifs + etat.stats.ancienFormat.historique)}</dd>
                  </>
                )}
                <dt className="text-slate-500">Hors périmètre IT (fournitures de bureau, carburant…)</dt>
                <dd>{nombre(etat.stats.horsPerimetre)}</dd>
                <dt className="text-slate-500">Incomplets (date, durée, montant)</dt>
                <dd>{nombre(etat.stats.incomplets)}</dd>
                <dt className="text-slate-500">Doublons écartés</dt>
                <dd>{nombre(etat.stats.doublons)}</dd>
                <dt className="text-slate-500" title="Groupements de commandes, accords-cadres à plusieurs titulaires : lignes gardées, montant compté une seule fois">
                  Marchés publiés plusieurs fois (comptés une fois)
                </dt>
                <dd>{nombre(etat.stats.declarationsMultiples ?? 0)}</dd>
                <dt className="text-slate-500">Lieu à compléter (via le siège de l’acheteur)</dt>
                <dd>{nombre(etat.stats.sansLieu)}</dd>
              </dl>
              <div className="mt-3 flex items-center gap-4">
                <label className="flex items-center gap-1.5">
                  <input type="radio" name="mode" checked={mode === 'remplacer'} onChange={() => setMode('remplacer')} className="accent-cyan-600" /> Remplacer la démo
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="radio" name="mode" checked={mode === 'ajouter'} onChange={() => setMode('ajouter')} className="accent-cyan-600" /> Ajouter à la démo
                </label>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">Les marchés chargés sont enregistrés sur ce poste et rouverts automatiquement à la prochaine ouverture.</p>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">
            Annuler
          </button>
          <button
            type="button"
            disabled={etat.statut !== 'ok' || !etat.marches.length}
            onClick={() => onImport(etat.marches, mode, etat.origine === 'api' ? 'DECP officielles' : etat.nom, { officiel: etat.origine === 'api', miseAJour: jeu.modifie })}
            className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Charger {etat.statut === 'ok' ? `${nombre(etat.marches.length)} marchés` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}

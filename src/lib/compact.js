/**
 * Encodage compact des marchés partagés (donnees.json) : une colonne par champ plutôt qu'un objet par marché,
 * et les valeurs répétées (acheteurs, titulaires, procédures, segments…) écrites une seule fois dans un dictionnaire.
 * Sans perte : decompacter(compacter(marches)) redonne les mêmes marchés, champs absents et valeurs nulles compris.
 * Mesuré sur 20 000 marchés : 17 Mo → 7 Mo à lire, 3,3 Mo → 1,8 Mo à télécharger (compression comprise).
 */

const ABSENT = -1;

/** @param {object[]} marches @returns {{lignes: number, colonnes: object[]}} */
export function compacter(marches) {
  const n = marches.length;
  const cles = [];
  const vues = new Set();
  for (const m of marches) {
    for (const k of Object.keys(m)) {
      if (m[k] !== undefined && !vues.has(k)) {
        vues.add(k);
        cles.push(k);
      }
    }
  }
  const colonnes = cles.map((k) => {
    const rangs = new Map(); // valeur (texte JSON) → rang dans le dictionnaire
    const dico = [];
    const i = new Array(n);
    for (let r = 0; r < n; r++) {
      const v = marches[r][k];
      if (v === undefined) {
        i[r] = ABSENT;
        continue;
      }
      const cle = JSON.stringify(v);
      let rang = rangs.get(cle);
      if (rang === undefined) {
        rang = dico.length;
        rangs.set(cle, rang);
        dico.push(v);
      }
      i[r] = rang;
    }
    // Peu de valeurs différentes : dictionnaire + rangs ; sinon valeurs en clair (rangs des absents à part)
    if (dico.length * 2 <= n) return { k, d: dico, i };
    const v = new Array(n);
    const a = [];
    for (let r = 0; r < n; r++) {
      if (i[r] === ABSENT) {
        a.push(r);
        v[r] = null;
      } else v[r] = dico[i[r]];
    }
    return a.length ? { k, v, a } : { k, v };
  });
  return { lignes: n, colonnes };
}

/** Marchés reconstitués. Les valeurs d'un dictionnaire (acheteurs…) sont partagées entre marchés : ne pas les modifier. */
export function decompacter({ lignes, colonnes }) {
  const marches = Array.from({ length: lignes }, () => ({}));
  for (const c of colonnes) {
    if (c.d) {
      for (let r = 0; r < lignes; r++) {
        const x = c.i[r];
        if (x !== ABSENT) marches[r][c.k] = c.d[x];
      }
    } else {
      const absents = c.a?.length ? new Set(c.a) : null;
      for (let r = 0; r < lignes; r++) if (!absents?.has(r)) marches[r][c.k] = c.v[r];
    }
  }
  return marches;
}

/** Marchés d'un fichier de données partagées, quel que soit son encodage (null si aucun). */
export function marchesDe(d) {
  if (Array.isArray(d?.marches)) return d.marches;
  if (Array.isArray(d?.compact?.colonnes)) return decompacter(d.compact);
  return null;
}

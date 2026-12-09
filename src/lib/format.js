const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/** 12,5 M€ · 850 k€ · 1,2 Md€ */
export function euroCompact(v) {
  if (v == null || Number.isNaN(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e9) return `${nf1.format(v / 1e9)} Md€`;
  if (a >= 1e6) return `${nf1.format(v / 1e6)} M€`;
  if (a >= 1e3) return `${nf0.format(v / 1e3)} k€`;
  return `${nf0.format(v)} €`;
}

export const euro = (v) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v);

export const nombre = (v) => nf0.format(v);

// Espace insécable avant « % » : le pourcentage ne se coupe jamais en fin de ligne (ni dans les étiquettes de graphiques)
export const pct = (v) => (v == null || Number.isNaN(v) ? '—' : `${nf0.format(v * 100)} %`);

export const dateFr = (d) =>
  d ? d.toLocaleDateString('fr-FR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

export const moisAnnee = (d) =>
  d ? d.toLocaleDateString('fr-FR', { timeZone: 'UTC', month: 'short', year: 'numeric' }) : '—';

/** « dans 45 j », « il y a 12 j » */
export function relatifJours(j) {
  if (j === 0) return 'aujourd’hui';
  if (j < 0) return `il y a ${nf0.format(-j)} j`;
  return `dans ${nf0.format(j)} j`;
}

export const normaliser = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

export const isoDate = (d) => (d ? d.toISOString().slice(0, 10) : '');

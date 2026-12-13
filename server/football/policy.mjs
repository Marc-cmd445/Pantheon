// Combien de temps une réponse reste valable. C'est ici que se joue l'économie de requêtes :
// les données ne peuvent pas changer quand aucun match n'est en cours, il est donc inutile de les redemander.
//
// - équipes et effectifs : 24 h ;
// - meilleurs buteurs    : 3 h ;
// - matchs               : 2 min pendant un match, sinon jusqu'à 5 min avant le prochain coup d'envoi (6 h au plus) ;
// - direct               : 30 s (le navigateur n'interroge que pendant les créneaux de match, voir hooks.js).
// Un fournisseur à quota serré (API-Football : 100 requêtes/jour) impose un plancher plus long.
export const MIN = 60_000;
export const HOUR = 3_600_000;

export const BEFORE_KICKOFF = 5 * MIN; // le créneau s'ouvre 5 minutes avant le coup d'envoi
export const MATCH_SPAN = 3 * HOUR; // et dure au plus 3 h (prolongations, retard de mise à jour compris)

const FLOOR = {
  'api-football': { matches: 15 * MIN, scorers: 6 * HOUR, live: 10 * MIN },
};
const floor = (provider, resource, ms) => Math.max(ms, FLOOR[provider]?.[resource] ?? 0);

// Un match est « actif » s'il est en cours, ou si son coup d'envoi est passé depuis moins de 3 h sans résultat final.
export function isActive(m, now = Date.now()) {
  if (m.status === 'LIVE') return true;
  if (m.status !== 'SCHEDULED') return false;
  const kickoff = Date.parse(m.date);
  return kickoff - BEFORE_KICKOFF <= now && now < kickoff + MATCH_SPAN;
}

export function matchesTtl(matches, now = Date.now(), { activeMs = 2 * MIN, maxMs = 6 * HOUR } = {}) {
  if (matches.some((m) => isActive(m, now))) return activeMs;
  let next = Infinity;
  for (const m of matches) {
    if (m.status !== 'SCHEDULED') continue;
    const opens = Date.parse(m.date) - BEFORE_KICKOFF;
    if (opens > now && opens < next) next = opens;
  }
  return Math.min(maxMs, Math.max(activeMs, next - now));
}

export const ttl = {
  matches: (v, now) => floor(v.provider, 'matches', matchesTtl(v.data, now)),
  scorers: (v) => floor(v.provider, 'scorers', 3 * HOUR),
  live: (v) => floor(v.provider, 'live', 30_000),
  // Des équipes dérivées des matchs (repli) sont revérifiées chaque heure : la source complète a peut-être repris.
  teams: (v) => (v.derived ? HOUR : 24 * HOUR),
};

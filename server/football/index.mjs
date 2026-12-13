import { createFailover, UnsupportedError, withFailover } from './failover.mjs';
import { loadProviders, windowFor } from './providers.mjs';
import { createCache } from './cache.mjs';
import { ttl } from './policy.mjs';

// Appels directs, sans cache : utiles pour les tests et les scripts.
export const getMatches = (league, providers = loadProviders(), failover = withFailover) =>
  failover(providers, (p, key) => p.matches(key, league, windowFor()));
export const getScorers = (league, providers = loadProviders(), failover = withFailover) =>
  failover(providers, (p, key) => p.scorers(key, league));

const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const newTeam = (league, name) => ({ id: `d-${league}-${slug(name)}`, name, leagueId: league, squad: [] });

// Équipes déduites des matchs (repli quand la source des effectifs est inaccessible).
export function teamsFromMatches(league, matches) {
  const byName = new Map();
  for (const m of matches) for (const name of [m.home, m.away]) if (!byName.has(name)) byName.set(name, newTeam(league, name));
  return [...byName.values()];
}

// Ajoute les meilleurs buteurs aux effectifs : ce sont les seuls joueurs connus quand la source ne donne pas d'effectifs.
export function fillSquads(teams, scorers, league) {
  const byName = new Map(teams.map((t) => [t.name, t]));
  for (const s of scorers) {
    let t = byName.get(s.teamName);
    if (!t) {
      t = newTeam(league, s.teamName);
      byName.set(s.teamName, t);
      teams.push(t);
    }
    if (!t.squad.some((p) => p.id === s.id)) t.squad.push({ id: s.id, name: s.name, pos: s.pos, dob: s.dob });
  }
  return teams;
}

// Le service que l'interface interroge : chaque ressource passe par le cache, puis par la bascule de fournisseurs.
// Chaque méthode renvoie { provider, data, at, ttlLeft, cache }.
export function createService({ providers = loadProviders(), failover = createFailover(), cache = createCache(), now = Date.now } = {}) {
  // Un fournisseur qui ne propose pas la ressource est simplement sauté, sans pause ni erreur.
  const run = (resource, league, fn) =>
    failover(providers, (p, key) => (p[resource] ? fn(p, key) : Promise.reject(new UnsupportedError())), `${resource}:${league}`);

  async function loadTeams(league) {
    try {
      const out = await run('teams', league, (p, key) => p.teams(key, league));
      if (out.data.some((t) => t.squad.length)) return out;
      // Clubs sans effectifs (forfait limité) : on complète avec les meilleurs buteurs, déjà en cache ou à peu de frais.
      const s = await service.scorers(league).catch(() => null);
      return s ? { ...out, data: fillSquads(out.data, s.data, league) } : out;
    } catch (e) {
      const [m, s] = await Promise.allSettled([service.matches(league), service.scorers(league)]);
      if (m.status !== 'fulfilled' && s.status !== 'fulfilled') throw e;
      const base = m.status === 'fulfilled' ? teamsFromMatches(league, m.value.data) : [];
      const data = fillSquads(base, s.status === 'fulfilled' ? s.value.data : [], league);
      return { provider: `${(m.status === 'fulfilled' ? m.value : s.value).provider}+derive`, data, derived: true };
    }
  }

  const service = {
    matches: (league) => cache.get(`matches:${league}`, () => run('matches', league, (p, key) => p.matches(key, league, windowFor(now()))), ttl.matches),
    scorers: (league) => cache.get(`scorers:${league}`, () => run('scorers', league, (p, key) => p.scorers(key, league)), ttl.scorers),
    live: () => cache.get('live', () => run('live', '', (p, key) => p.live(key)), ttl.live),
    teams: (league) => cache.get(`teams:${league}`, () => loadTeams(league), ttl.teams),
    state: () => failover.state?.() ?? [],
  };
  return service;
}

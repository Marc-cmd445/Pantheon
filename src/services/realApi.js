// Vraies données : même contrat que mockApi.js, alimenté par /api/football (voir server/football).
// `get(resource, league?)` renvoie les données d'une ressource du serveur.
//
// Économie : l'interface n'a besoin que de 4 ressources — teams, matches, scorers, live. Tout le reste est calculé ici
// à partir d'elles : recherche, effectifs, fiche joueur, anniversaires... Aucune requête supplémentaire, et la réponse
// « teams » (clubs + effectifs de tout un championnat en un seul appel) est conservée une heure.
import { LEAGUES } from '../data/leagues.js';
import { buildDirectory, byPosition, mergeMatches, nextBirthday, searchByName } from './derive.js';

const ALL = LEAGUES.map((l) => l.id);

export function createRealApi(get, now = Date.now) {
  let dir = null;

  // Annuaire : un appel par championnat, en parallèle. Si l'un échoue, on garde les autres et on réessaiera vite.
  function directory() {
    if (dir && now() - dir.at < dir.ttl) return dir.promise;
    const entry = { at: now(), ttl: 3_600_000 };
    entry.promise = Promise.allSettled(ALL.map((league) => get('teams', league).then((teams) => ({ league, teams })))).then((rs) => {
      const ok = rs.filter((r) => r.status === 'fulfilled').map((r) => r.value);
      if (!ok.length) throw rs[0].reason;
      if (ok.length < ALL.length) entry.ttl = 30_000;
      return buildDirectory(ok);
    });
    entry.promise.catch(() => { if (dir === entry) dir = null; });
    dir = entry;
    return entry.promise;
  }

  const finish = (p) => ({ ...p, ...nextBirthday(p.dob) });

  return {
    leagues: async () => LEAGUES,
    teams: async (leagueId) => (await directory()).teams.filter((t) => (leagueId === 'CL' ? t.cl : t.leagueId === leagueId)),
    searchTeams: async (q) => searchByName((await directory()).teams, q, 8),
    squad: async (team) => (await directory()).players.filter((p) => p.teamName === team).sort(byPosition),
    live: () => get('live'),
    players: (leagueId) => get('scorers', leagueId),
    // Fiche joueur : identité depuis l'annuaire, statistiques depuis les meilleurs buteurs de son championnat si il y figure.
    // Sinon les statistiques restent inconnues (null) : aucune donnée inventée.
    player: async (id) => {
      const base = (await directory().catch(() => ({ players: [] }))).players.find((p) => p.id === id);
      const leagues = base ? [base.leagueId] : ALL;
      const lists = await Promise.all(leagues.map((l) => get('scorers', l).catch(() => [])));
      const hit = lists.flat().find((s) => s.id === id);
      if (hit) return finish({ ...base, ...hit, pos: hit.pos ?? base?.pos ?? null, dob: hit.dob ?? base?.dob ?? null });
      return base ? finish(base) : null;
    },
    search: async (q) => searchByName((await directory()).players, q, 6),
    matches: async (leagueId) => {
      const rs = await Promise.allSettled((leagueId ? [leagueId] : ALL).map((l) => get('matches', l)));
      const ok = rs.filter((r) => r.status === 'fulfilled').map((r) => r.value);
      if (!ok.length) throw rs[0].reason;
      return mergeMatches(ok);
    },
    birthdays: async (days = 30) =>
      (await directory()).players
        .map(finish)
        .filter((p) => p.daysUntil !== null && p.daysUntil <= days)
        .sort((a, b) => a.daysUntil - b.daysUntil),
  };
}

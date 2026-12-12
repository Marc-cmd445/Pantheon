// Un fournisseur = { name, keys, matches(key, league), scorers(key, league) } vers un format commun.
import { QuotaError } from './failover.mjs';

const FD = { PL: 'PL', PD: 'PD', SA: 'SA', FL1: 'FL1', CL: 'CL' }; // codes football-data.org
const AF = { PL: 39, PD: 140, SA: 135, FL1: 61, CL: 2 }; // identifiants API-Football
const list = (v) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const season = (d = new Date()) => (d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1);
const untilMidnight = (d = new Date()) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - d.getTime();
const toPos = (s = '') => (/keeper|gardien/i.test(s) ? 'GK' : /defen|back/i.test(s) ? 'DF' : /mid/i.test(s) ? 'MF' : 'FW');

async function getJson(url, headers) {
  const res = await fetch(url, { headers });
  if (res.status === 429) throw new QuotaError('quota dépassé', (Number(res.headers.get('retry-after')) || 60) * 1000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const footballData = {
  name: 'football-data',
  matches: async (key, league) => {
    const d = await getJson(`https://api.football-data.org/v4/competitions/${FD[league]}/matches`, { 'X-Auth-Token': key });
    return d.matches.map((m) => ({
      id: `fd-${m.id}`, leagueId: league, date: m.utcDate, home: m.homeTeam.name, away: m.awayTeam.name,
      score: m.status === 'FINISHED' ? [m.score.fullTime.home, m.score.fullTime.away] : null,
    }));
  },
  scorers: async (key, league) => {
    const d = await getJson(`https://api.football-data.org/v4/competitions/${FD[league]}/scorers?limit=50`, { 'X-Auth-Token': key });
    return d.scorers.map((s) => ({
      id: `fd-${s.player.id}`, name: s.player.name, teamName: s.team.name, leagueId: league,
      dob: s.player.dateOfBirth, pos: toPos(s.player.section ?? s.player.position),
      stats: { apps: s.playedMatches ?? 0, goals: s.goals ?? 0, assists: s.assists ?? 0 },
    }));
  },
};

async function af(path, key) {
  const d = await getJson(`https://v3.football.api-sports.io/${path}`, { 'x-apisports-key': key });
  const err = Array.isArray(d.errors) ? d.errors[0] : Object.values(d.errors ?? {})[0];
  if (!err) return d;
  const msg = String(err);
  throw /limit/i.test(msg) ? new QuotaError(msg, /minute/i.test(msg) ? 60_000 : untilMidnight()) : new Error(msg);
}

const apiFootball = {
  name: 'api-football',
  matches: async (key, league) => {
    const d = await af(`fixtures?league=${AF[league]}&season=${season()}`, key);
    return d.response.map((f) => ({
      id: `af-${f.fixture.id}`, leagueId: league, date: f.fixture.date, home: f.teams.home.name, away: f.teams.away.name,
      score: ['FT', 'AET', 'PEN'].includes(f.fixture.status.short) ? [f.goals.home, f.goals.away] : null,
    }));
  },
  scorers: async (key, league) => {
    const d = await af(`players/topscorers?league=${AF[league]}&season=${season()}`, key);
    return d.response.map(({ player: p, statistics: [s] }) => ({
      id: `af-${p.id}`, name: p.name, teamName: s.team.name, leagueId: league, dob: p.birth?.date, pos: toPos(s.games.position),
      stats: {
        apps: s.games.appearences ?? 0, minutes: s.games.minutes ?? 0, goals: s.goals.total ?? 0, assists: s.goals.assists ?? 0,
        yellow: s.cards.yellow ?? 0, red: s.cards.red ?? 0, rating: Number(s.games.rating) || null,
      },
    }));
  },
};

// FOOTBALL_PROVIDERS fixe l'ordre de bascule ; chaque fournisseur accepte plusieurs clés séparées par des virgules.
export function loadProviders(env = process.env) {
  const all = {
    'football-data': { ...footballData, keys: list(env.FOOTBALL_DATA_KEYS) },
    'api-football': { ...apiFootball, keys: list(env.API_FOOTBALL_KEYS) },
  };
  return list(env.FOOTBALL_PROVIDERS ?? 'football-data,api-football').map((n) => all[n]).filter((p) => p?.keys.length);
}

// Un fournisseur = { name, keys, matches, scorers, teams?, live? } vers un format commun.
//   matches(key, league, { from, to }) -> [{ id, leagueId, date, home, away, status, score }]
//   scorers(key, league)               -> [{ id, name, teamName, leagueId, dob, pos, stats }]
//   teams(key, league)                 -> [{ id, name, leagueId, squad: [{ id, name, pos, dob }] }]
//   live(key)                          -> [{ id, leagueId, date, home, away, status: 'LIVE', minute, score }]
// status : 'SCHEDULED' | 'LIVE' | 'FINISHED' | 'OFF' (reporté, annulé, suspendu). score n'est renseigné que pour FINISHED (ou LIVE dans `live`).
import { DeniedError, QuotaError } from './failover.mjs';

const FD = { PL: 'PL', PD: 'PD', SA: 'SA', FL1: 'FL1', CL: 'CL' }; // codes football-data.org
const AF = { PL: 39, PD: 140, SA: 135, FL1: 61, CL: 2 }; // identifiants API-Football
const AF_LEAGUE = Object.fromEntries(Object.entries(AF).map(([code, id]) => [id, code]));
const list = (v) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const season = (d = new Date()) => (d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1);
const untilMidnight = (d = new Date()) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - d.getTime();
const toPos = (s) => (!s ? null : /keeper|gardien/i.test(s) ? 'GK' : /defen|back/i.test(s) ? 'DF' : /mid/i.test(s) ? 'MF' : 'FW');
const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

// Fenêtre de matchs servie à l'interface : 8 jours en arrière (résultats), 35 jours en avant (prochains matchs).
// Une fenêtre bornée garde les réponses légères et évite de télécharger toute la saison.
export const PAST_DAYS = 8;
export const FUTURE_DAYS = 35;
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
export const windowFor = (now = Date.now()) => ({ from: ymd(now - PAST_DAYS * 864e5), to: ymd(now + FUTURE_DAYS * 864e5) });
const inWindow = (iso, { from, to }) => { const d = day(iso); return d !== null && d >= from && d <= to; };

// Respecte le quota par minute d'une clé : on patiente un court instant plutôt que d'essuyer un refus (429).
// Au-delà de `maxWaitMs`, on déclare la clé momentanément saturée et la suivante prend le relais.
export function createLimiter({ perMinute, maxWaitMs = 8_000, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const calls = [];
  return async function take() {
    for (;;) {
      const t = now();
      while (calls.length && calls[0] <= t - 60_000) calls.shift();
      if (calls.length < perMinute) {
        calls.push(t);
        return;
      }
      const wait = calls[0] + 60_000 - t;
      if (wait > maxWaitMs) throw new QuotaError('limite par minute atteinte', wait);
      await sleep(wait);
    }
  };
}

async function getJson(url, headers) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(8_000) });
  if (res.status === 429) throw new QuotaError('quota dépassé', (Number(res.headers.get('retry-after')) || 60) * 1000);
  if (res.status === 401) throw new DeniedError('clé refusée (401)', 3_600_000, true);
  if (res.status === 403) throw new DeniedError('accès refusé (403) : ressource hors forfait ?');
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res.json();
}

// --- football-data.org (gratuit : 10 requêtes par minute) ---
const FD_STATUS = { IN_PLAY: 'LIVE', PAUSED: 'LIVE', LIVE: 'LIVE', FINISHED: 'FINISHED', POSTPONED: 'OFF', CANCELLED: 'OFF', SUSPENDED: 'OFF', AWARDED: 'OFF' };
const fdStatus = (s) => FD_STATUS[s] ?? 'SCHEDULED'; // SCHEDULED et TIMED

function makeFootballData(take) {
  const get = async (path, key) => {
    await take(key);
    return getJson(`https://api.football-data.org/v4/${path}`, { 'X-Auth-Token': key });
  };
  return {
    name: 'football-data',
    matches: async (key, league, win) => {
      let d;
      try {
        d = await get(`competitions/${FD[league]}/matches?dateFrom=${win.from}&dateTo=${win.to}`, key);
      } catch (e) {
        if (e.status !== 400) throw e;
        d = await get(`competitions/${FD[league]}/matches`, key); // plage refusée : on filtre nous-mêmes
      }
      return d.matches
        .filter((m) => m.homeTeam?.name && m.awayTeam?.name && inWindow(m.utcDate, win)) // tirages de Ligue des champions pas encore faits : noms vides
        .map((m) => {
          const status = fdStatus(m.status);
          return {
            id: `fd-${m.id}`, leagueId: league, date: m.utcDate, home: m.homeTeam.name, away: m.awayTeam.name, status,
            score: status === 'FINISHED' ? [m.score.fullTime.home, m.score.fullTime.away] : null,
          };
        });
    },
    scorers: async (key, league) => {
      const d = await get(`competitions/${FD[league]}/scorers?limit=50`, key);
      return d.scorers.map((s) => ({
        id: `fd-${s.player.id}`, name: s.player.name, teamName: s.team.name, leagueId: league,
        dob: day(s.player.dateOfBirth), pos: toPos(s.player.section ?? s.player.position),
        stats: { apps: s.playedMatches ?? null, minutes: null, goals: s.goals ?? 0, assists: s.assists ?? null, yellow: null, red: null, rating: null },
      }));
    },
    // Une seule requête par championnat renvoie tous les clubs avec leur effectif : base des équipes, joueurs, recherche et anniversaires.
    teams: async (key, league) => {
      const d = await get(`competitions/${FD[league]}/teams`, key);
      return d.teams.filter((t) => t.name).map((t) => ({
        id: `fd-t${t.id}`, name: t.name, leagueId: league,
        squad: (t.squad ?? []).filter((p) => p.name).map((p) => ({ id: `fd-${p.id}`, name: p.name, pos: toPos(p.position), dob: day(p.dateOfBirth) })),
      }));
    },
    // Un seul appel pour tous les championnats ; on ne garde que les nôtres.
    live: async (key) => {
      const d = await get('matches?status=LIVE', key);
      return d.matches
        .filter((m) => FD[m.competition?.code] && m.homeTeam?.name && m.awayTeam?.name)
        .map((m) => ({
          id: `fd-${m.id}`, leagueId: m.competition.code, date: m.utcDate, home: m.homeTeam.name, away: m.awayTeam.name,
          status: 'LIVE', minute: m.minute ?? null, score: [m.score?.fullTime?.home ?? 0, m.score?.fullTime?.away ?? 0],
        }));
    },
  };
}

// --- API-Football (gratuit : 100 requêtes par jour, relais en cas de problème sur football-data) ---
const AF_LIVE = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'SUSP', 'INT', 'LIVE']);
const AF_OFF = new Set(['PST', 'CANC', 'ABD', 'AWD', 'WO']);
const afStatus = (s) => (AF_LIVE.has(s) ? 'LIVE' : ['FT', 'AET', 'PEN'].includes(s) ? 'FINISHED' : AF_OFF.has(s) ? 'OFF' : 'SCHEDULED'); // NS, TBD

function makeApiFootball(take) {
  async function af(path, key) {
    await take(key);
    const d = await getJson(`https://v3.football.api-sports.io/${path}`, { 'x-apisports-key': key });
    const err = Array.isArray(d.errors) ? d.errors[0] : Object.values(d.errors ?? {})[0];
    if (!err) return d;
    const msg = String(err);
    if (/limit/i.test(msg)) throw new QuotaError(msg, /minute/i.test(msg) ? 60_000 : untilMidnight());
    if (/token|key|suspend|account/i.test(msg)) throw new DeniedError(msg, 3_600_000, true);
    if (/plan|access|season/i.test(msg)) throw new DeniedError(msg); // ex. saison hors forfait gratuit
    throw new Error(msg);
  }
  return {
    name: 'api-football',
    matches: async (key, league, win) => {
      const d = await af(`fixtures?league=${AF[league]}&season=${season()}&from=${win.from}&to=${win.to}`, key);
      return d.response
        .filter((f) => f.teams?.home?.name && f.teams?.away?.name)
        .map((f) => {
          const status = afStatus(f.fixture.status.short);
          return {
            id: `af-${f.fixture.id}`, leagueId: league, date: f.fixture.date, home: f.teams.home.name, away: f.teams.away.name, status,
            score: status === 'FINISHED' ? [f.goals.home, f.goals.away] : null,
          };
        });
    },
    scorers: async (key, league) => {
      const d = await af(`players/topscorers?league=${AF[league]}&season=${season()}`, key);
      return d.response.map(({ player: p, statistics: [s] }) => ({
        id: `af-${p.id}`, name: p.name, teamName: s.team.name, leagueId: league, dob: day(p.birth?.date), pos: toPos(s.games.position),
        stats: {
          apps: s.games.appearences ?? 0, minutes: s.games.minutes ?? 0, goals: s.goals.total ?? 0, assists: s.goals.assists ?? 0,
          yellow: s.cards.yellow ?? 0, red: s.cards.red ?? 0, rating: Number(s.games.rating) || null,
        },
      }));
    },
    // Un seul appel pour tous les championnats suivis. Pas de `teams` ici : API-Football facture une requête par club.
    live: async (key) => {
      const d = await af(`fixtures?live=${Object.values(AF).join('-')}`, key);
      return d.response
        .filter((f) => AF_LEAGUE[f.league?.id] && f.teams?.home?.name && f.teams?.away?.name)
        .map((f) => ({
          id: `af-${f.fixture.id}`, leagueId: AF_LEAGUE[f.league.id], date: f.fixture.date, home: f.teams.home.name, away: f.teams.away.name,
          status: 'LIVE', minute: f.fixture.status.elapsed ?? null, score: [f.goals.home ?? 0, f.goals.away ?? 0],
        }));
    },
  };
}

// FOOTBALL_PROVIDERS fixe l'ordre de bascule ; chaque fournisseur accepte plusieurs clés séparées par des virgules.
// Les limiteurs de débit vivent avec l'objet renvoyé : on le crée une seule fois par instance du serveur.
export function loadProviders(env = process.env, { now, sleep } = {}) {
  const limiters = new Map();
  const taker = (name, perMinute) => (key) => {
    const id = `${name}:${key}`;
    if (!limiters.has(id)) limiters.set(id, createLimiter({ perMinute, now, sleep }));
    return limiters.get(id)();
  };
  const all = {
    'football-data': { ...makeFootballData(taker('football-data', 10)), keys: list(env.FOOTBALL_DATA_KEYS) },
    'api-football': { ...makeApiFootball(taker('api-football', 10)), keys: list(env.API_FOOTBALL_KEYS) },
  };
  return list(env.FOOTBALL_PROVIDERS ?? 'football-data,api-football').map((n) => all[n]).filter((p) => p?.keys.length);
}

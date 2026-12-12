// Contrat de données unique pour l'interface. Pour brancher une vraie API, on remplace
// uniquement ces fonctions par des appels à /api/football : les pages ne changent pas.
import { LEAGUES, PLAYERS, MATCHES, TEAMS, LIVE } from '../data/mock';

const wait = (v) => new Promise((r) => setTimeout(() => r(v), 120));

const nextBirthday = (dob) => {
  const [y, m, d] = dob.split('-').map(Number);
  const n = new Date();
  const t0 = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  let next = new Date(t0.getFullYear(), m - 1, d);
  if (next < t0) next = new Date(t0.getFullYear() + 1, m - 1, d);
  return { daysUntil: Math.round((next - t0) / 864e5), turns: next.getFullYear() - y };
};

const formFor = (p) => {
  let s = ([...p.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 2147483646) + 1;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const { goals, assists, apps } = p.stats;
  return Array.from({ length: 8 }, () => ({
    rating: +(5.5 + r() * 3.5).toFixed(1),
    goals: r() < goals / apps ? 1 : 0,
    assists: r() < assists / apps ? 1 : 0,
  }));
};

const hashOf = (id) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 100003, 7);
const INJURIES = ['Ischio-jambiers', 'Cheville', 'Genou (ligaments)', 'Cuisse', 'Mollet', 'Adducteurs', 'Épaule'];

// Environ 1 joueur sur 8 est blessé : { type, since, returnDate } ou null (démonstration).
const injuryFor = (p) => {
  const h = hashOf(p.id);
  if (h % 8) return null;
  const t0 = new Date().setHours(0, 0, 0, 0);
  return { type: INJURIES[h % INJURIES.length], since: new Date(t0 - ((h % 20) + 2) * 864e5).toISOString(), returnDate: new Date(t0 + ((h % 40) + 5) * 864e5).toISOString() };
};

const liveScore = (m, min) => {
  const h = hashOf(m.id);
  return [Math.floor((min * (1 + (h % 3))) / 55), Math.floor((min * (1 + ((h >> 3) % 2))) / 70)];
};

export const api = {
  leagues: () => wait(LEAGUES),
  teams: (leagueId) => wait(TEAMS.filter((t) => (leagueId === 'CL' ? t.cl : t.leagueId === leagueId))),
  searchTeams: (q) => wait(TEAMS.filter((t) => t.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8)),
  squad: (team) => wait(PLAYERS.filter((p) => p.teamName === team)),
  live: () => {
    const minute = (Math.floor(Date.now() / 6e4) % 90) + 1;
    return wait(LIVE.map((m) => ({ ...m, date: new Date().toISOString(), status: 'LIVE', minute, score: liveScore(m, minute) })));
  },
  players: (leagueId) => wait(PLAYERS.filter((p) => (leagueId === 'CL' ? p.cl : p.leagueId === leagueId))),
  player: (id) => {
    const p = PLAYERS.find((x) => x.id === id);
    return wait(p ? { ...p, ...nextBirthday(p.dob), form: formFor(p), injury: injuryFor(p) } : null);
  },
  search: (q) => wait(PLAYERS.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 6)),
  matches: (leagueId) => wait(leagueId ? MATCHES.filter((m) => m.leagueId === leagueId) : MATCHES),
  birthdays: (days = 30) =>
    wait(
      PLAYERS.map((p) => ({ ...p, ...nextBirthday(p.dob) }))
        .filter((p) => p.daysUntil <= days)
        .sort((a, b) => a.daysUntil - b.daysUntil),
    ),
};

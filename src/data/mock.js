// Données de démonstration (clubs et joueurs fictifs), générées de façon déterministe.
let seed = 42;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (a) => a[int(0, a.length - 1)];
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export const LEAGUES = [
  { id: 'CL', name: 'Champions League', hue: 225 },
  { id: 'PL', name: 'Premier League', hue: 285 },
  { id: 'PD', name: 'La Liga', hue: 28 },
  { id: 'SA', name: 'Serie A', hue: 155 },
  { id: 'FL1', name: 'Ligue 1', hue: 48 },
];

const CITIES = {
  PL: ['Northbridge', 'Eastwick', 'Redhaven', 'Kingsford', 'Ashmoor', 'Stonegate', 'Blackmere', 'Oakham'],
  PD: ['Valmora', 'Castellar', 'Sierra Nova', 'Montearo', 'Costabrava', 'Ribera', 'Altozano', 'Mirador'],
  SA: ['Montalto', 'Castelrosso', 'Portovivo', 'Valdarno', 'Sanmarco', 'Riviera', 'Torrenova', 'Lagoverde'],
  FL1: ['Beaulieu', 'Montvert', 'Rivemont', 'Saint-Aubin', 'Clairval', 'Hautefort', 'Valmy', 'Lacroix'],
};
const FIRST = ['Adam', 'Bruno', 'Carlos', 'Diego', 'Elias', 'Felix', 'Gabriel', 'Hugo', 'Ivan', 'Jonas', 'Karim', 'Luca', 'Mateo', 'Nico', 'Omar', 'Paulo', 'Rafael', 'Samuel', 'Théo', 'Yanis'];
const LAST = ['Alves', 'Bernard', 'Costa', 'Dubois', 'Esposito', 'Fernandez', 'Garcia', 'Haddad', 'Ito', 'Jensen', 'Keita', 'Lopez', 'Moreau', 'Novak', 'Okafor', 'Petit', 'Rossi', 'Silva', 'Traoré', 'Weber'];
const SHAPE = ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW', 'FW', 'FW'];
const CAP = { GK: [0, 1], DF: [4, 6], MF: [9, 12], FW: [22, 10] }; // [buts max, passes max]

export const TEAMS = [];
export const PLAYERS = [];
for (const [leagueId, cities] of Object.entries(CITIES)) {
  cities.forEach((city, i) => {
    const team = { id: `${leagueId}-${i}`, name: `${city} FC`, leagueId, cl: i < 3 };
    TEAMS.push(team);
    SHAPE.forEach((pos) => {
      const apps = int(12, 34);
      PLAYERS.push({
        id: `p${PLAYERS.length + 1}`, name: `${pick(FIRST)} ${pick(LAST)}`, pos,
        teamName: team.name, leagueId, cl: team.cl,
        dob: iso(int(1989, 2006), int(1, 12), int(1, 28)),
        stats: {
          apps, minutes: apps * int(55, 90), goals: int(0, CAP[pos][0]), assists: int(0, CAP[pos][1]),
          yellow: int(0, 9), red: rnd() < 0.08 ? 1 : 0, rating: +(6 + rnd() * 2.2).toFixed(1),
        },
      });
    });
  });
}

// Quelques anniversaires proches pour que la démo montre les alertes.
const now = new Date();
[0, 0, 1, 3, 9, 20].forEach((off, k) => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off);
  PLAYERS[10 + k * 41].dob = iso(int(1992, 2004), d.getMonth() + 1, d.getDate());
});

const day = (n, h, m) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d; };
export const MATCHES = [];
const round = (leagueId, pool, offset) => {
  const t = [...pool].sort(() => rnd() - 0.5);
  for (let i = 0; i + 1 < t.length; i += 2) {
    const date = day(offset + int(0, 1), int(15, 20), pick([0, 30]));
    MATCHES.push({
      id: `${leagueId}-${offset}-${i}`, leagueId, date: date.toISOString(),
      home: t[i].name, away: t[i + 1].name, score: date < new Date() ? [int(0, 4), int(0, 3)] : null,
    });
  }
};
for (const l of LEAGUES.slice(1)) for (const o of [-14, -7, 0, 7, 14, 21]) round(l.id, TEAMS.filter((t) => t.leagueId === l.id), o);
for (const o of [-8, 6, 20]) round('CL', TEAMS.filter((t) => t.cl), o);
MATCHES.sort((a, b) => a.date.localeCompare(b.date));

// Matchs « en direct » de démonstration : la minute et le score avancent avec l'horloge (voir api.js).
export const LIVE = LEAGUES.slice(1).flatMap((l) => {
  const t = TEAMS.filter((x) => x.leagueId === l.id);
  return [[0, 1], [2, 3]].map(([a, b]) => ({ id: `${l.id}-live-${a}`, leagueId: l.id, home: t[a].name, away: t[b].name }));
});

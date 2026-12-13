// Fonctions pures de la couche de données : aucune dépendance à React ni à Vite, donc testables avec `npm test`.

// Minuscules sans accents : « Théo » et « theo » se retrouvent.
export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Prochain anniversaire. Date de naissance inconnue (certaines sources ne la donnent pas) : valeurs nulles, jamais de plantage.
export function nextBirthday(dob, today = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob ?? '')) return { daysUntil: null, turns: null };
  const [y, m, d] = dob.split('-').map(Number);
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let next = new Date(t0.getFullYear(), m - 1, d);
  if (next < t0) next = new Date(t0.getFullYear() + 1, m - 1, d);
  return { daysUntil: Math.round((next - t0) / 864e5), turns: next.getFullYear() - y };
}

// Statistiques inconnues = null (l'interface affiche « — » ou masque le bloc), jamais 0 : un 0 serait une information fausse.
export const noStats = () => ({ apps: null, minutes: null, goals: null, assists: null, yellow: null, red: null, rating: null });

const POS_ORDER = { GK: 0, DF: 1, MF: 2, FW: 3 };
export const byPosition = (a, b) => (POS_ORDER[a.pos] ?? 4) - (POS_ORDER[b.pos] ?? 4) || a.name.localeCompare(b.name);

// Annuaire des clubs et joueurs, fusionné à partir d'une réponse « teams » par championnat.
// Un club est rattaché à son championnat national (la Ligue des champions ne fait qu'ajouter l'indicateur `cl`).
export function buildDirectory(parts) {
  const teams = new Map();
  const players = new Map();
  const ordered = [...parts].sort((a, b) => (a.league === 'CL') - (b.league === 'CL'));
  for (const { league, teams: list } of ordered) {
    for (const t of list) {
      let team = teams.get(t.name);
      if (!team) {
        team = { id: t.id, name: t.name, leagueId: league, cl: league === 'CL' };
        teams.set(t.name, team);
      } else if (league === 'CL') team.cl = true;
      for (const p of t.squad ?? []) {
        if (!players.has(p.id)) players.set(p.id, { id: p.id, name: p.name, pos: p.pos ?? null, dob: p.dob ?? null, teamName: t.name, stats: noStats() });
      }
    }
  }
  for (const p of players.values()) {
    const team = teams.get(p.teamName);
    p.leagueId = team.leagueId;
    p.cl = team.cl;
  }
  return { teams: [...teams.values()], players: [...players.values()] };
}

// Recherche insensible aux accents et à la casse. Classement : le nom commence par la saisie, puis un mot du nom
// commence par la saisie, puis le reste ; à égalité, ordre alphabétique.
export function searchByName(items, q, limit = 6) {
  const needle = fold(q);
  if (!needle) return [];
  const tier = (name) => {
    const n = fold(name);
    if (n.startsWith(needle)) return 0;
    if (n.split(/[\s'’.-]+/).some((w) => w.startsWith(needle))) return 1;
    return n.includes(needle) ? 2 : -1;
  };
  return items
    .map((item) => ({ item, t: tier(item.name) }))
    .filter((x) => x.t >= 0)
    .sort((a, b) => a.t - b.t || a.item.name.localeCompare(b.item.name))
    .slice(0, limit)
    .map((x) => x.item);
}

// Axes du radar : seulement ceux dont la statistique existe (un axe inventé fausserait le dessin).
// Moins de 3 axes : pas de radar (un polygone à 2 points ne veut rien dire).
export function playerAxes(s) {
  const has = (...keys) => keys.every((k) => s[k] != null);
  const axes = [];
  if (has('goals')) axes.push({ label: 'Buts', value: s.goals / 22 });
  if (has('assists')) axes.push({ label: 'Passes', value: s.assists / 12 });
  if (has('minutes')) axes.push({ label: 'Temps de jeu', value: s.minutes / 3000 });
  if (has('rating')) axes.push({ label: 'Note', value: (s.rating - 5) / 4 });
  if (has('yellow', 'red')) axes.push({ label: 'Discipline', value: 1 - (s.yellow + 3 * s.red) / 12 });
  return axes.length >= 3 ? axes : [];
}

// Match pas encore commencé (ni en cours, ni terminé, ni reporté). La démonstration n'a pas de statut : sans résultat = à venir.
export const isUpcoming = (m) => !m.score && (!m.status || m.status === 'SCHEDULED');

export const mergeMatches = (lists) => lists.flat().sort((a, b) => Date.parse(a.date) - Date.parse(b.date));

// Y a-t-il un match en cours, ou susceptible de l'être (de 10 min avant le coup d'envoi à 3 h après, sans résultat final) ?
// Sert à n'interroger le direct que pendant les créneaux utiles.
export function hasActiveMatch(matches = [], now = Date.now()) {
  return matches.some((m) => {
    if (m.status === 'LIVE') return true;
    if (m.score || (m.status && m.status !== 'SCHEDULED')) return false;
    const kickoff = Date.parse(m.date);
    return kickoff - 10 * 60_000 <= now && now < kickoff + 3 * 3_600_000;
  });
}

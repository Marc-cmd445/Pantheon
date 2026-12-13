import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDirectory, fold, hasActiveMatch, isUpcoming, nextBirthday, playerAxes, searchByName } from './derive.js';
import { createRealApi } from './realApi.js';

const squad = (...players) => players.map(([id, name, pos, dob]) => ({ id, name, pos, dob }));

// Ce que renvoie le serveur pour « teams » (voir server/football), par championnat.
const TEAMS = {
  PL: [
    { id: 'fd-t1', name: 'Arsenal FC', squad: squad(['fd-10', 'Bukayo Saka', 'FW', '2001-09-05'], ['fd-11', 'David Raya', 'GK', '1995-09-15'], ['fd-12', 'Sans Naissance', null, null]) },
    { id: 'fd-t2', name: 'Chelsea FC', squad: squad(['fd-20', 'Cole Palmer', 'MF', '2002-05-06']) },
  ],
  FL1: [{ id: 'fd-t3', name: 'Paris Saint-Germain FC', squad: squad(['fd-30', 'Ousmane Dembélé', 'FW', '1997-05-15']) }],
  PD: [],
  SA: [],
  CL: [
    { id: 'fd-t1', name: 'Arsenal FC', squad: squad(['fd-10', 'Bukayo Saka', 'FW', '2001-09-05']) },
    { id: 'fd-t9', name: 'Benfica', squad: squad(['fd-90', 'Ángel Di María', 'FW', '1988-02-14']) },
  ],
};
const SCORERS = {
  PL: [{ id: 'fd-10', name: 'Bukayo Saka', teamName: 'Arsenal FC', leagueId: 'PL', dob: '2001-09-05', pos: 'FW', stats: { apps: 15, minutes: null, goals: 9, assists: 6, yellow: null, red: null, rating: null } }],
};

function harness(overrides = {}) {
  const calls = [];
  const get = async (resource, league) => {
    calls.push(league ? `${resource}:${league}` : resource);
    if (overrides[`${resource}:${league}`]) return overrides[`${resource}:${league}`]();
    if (resource === 'teams') return TEAMS[league];
    if (resource === 'scorers') return SCORERS[league] ?? [];
    if (resource === 'matches') return [{ id: `m-${league}`, leagueId: league, date: '2026-12-13T15:00:00Z', home: 'A', away: 'B', status: 'SCHEDULED', score: null }];
    if (resource === 'live') return [];
  };
  return { api: createRealApi(get), calls };
}

test('l\'annuaire n\'est construit qu\'avec un appel par championnat, quel que soit le nombre de questions posées', async () => {
  const { api, calls } = harness();
  await Promise.all([api.teams('PL'), api.search('saka'), api.squad('Arsenal FC'), api.birthdays(400), api.searchTeams('ars')]);
  await api.player('fd-11');
  assert.equal(calls.filter((c) => c.startsWith('teams:')).length, 5);
});

test('équipes : un club est rattaché à son championnat national ; la Ligue des champions ajoute seulement l\'indicateur', async () => {
  const { api } = harness();
  const pl = await api.teams('PL');
  assert.deepEqual(pl.map((t) => [t.name, t.leagueId, t.cl]), [['Arsenal FC', 'PL', true], ['Chelsea FC', 'PL', false]]);
  const cl = await api.teams('CL');
  assert.deepEqual(cl.map((t) => [t.name, t.leagueId]).sort(), [['Arsenal FC', 'PL'], ['Benfica', 'CL']]);
});

test('effectif : triés gardien → défenseur → milieu → attaquant, joueur sans poste en dernier', async () => {
  const { api } = harness();
  const s = await api.squad('Arsenal FC');
  assert.deepEqual(s.map((p) => p.name), ['David Raya', 'Bukayo Saka', 'Sans Naissance']);
  assert.equal(s[0].leagueId, 'PL');
  assert.equal(s[0].cl, true);
});

test('recherche : insensible aux accents et à la casse', async () => {
  const { api } = harness();
  assert.deepEqual((await api.search('dembele')).map((p) => p.name), ['Ousmane Dembélé']);
  assert.deepEqual((await api.search('DI MARIA')).map((p) => p.name), ['Ángel Di María']);
  assert.deepEqual((await api.searchTeams('paris saint')).map((t) => t.name), ['Paris Saint-Germain FC']);
  assert.deepEqual(await api.search(''), []);
});

test('fiche joueur : statistiques des meilleurs buteurs si présent, sinon inconnues (null) et non nulles à zéro', async () => {
  const { api } = harness();
  const saka = await api.player('fd-10');
  assert.equal(saka.stats.goals, 9);
  assert.equal(saka.stats.minutes, null);
  assert.equal(saka.teamName, 'Arsenal FC');
  assert.equal(typeof saka.daysUntil, 'number');
  const raya = await api.player('fd-11');
  assert.deepEqual(Object.values(raya.stats), [null, null, null, null, null, null, null]);
  assert.equal(raya.form, undefined); // pas de « forme » ni de « blessure » inventées
  assert.equal(raya.injury, undefined);
  assert.equal(await api.player('inconnu'), null);
});

test('fiche joueur : un joueur absent de l\'annuaire est cherché dans les meilleurs buteurs de tous les championnats', async () => {
  const { api } = harness({ 'teams:PL': async () => { throw new Error('403'); }, 'teams:FL1': async () => { throw new Error('403'); }, 'teams:CL': async () => { throw new Error('403'); } });
  // PD et SA répondent (vides) : l'annuaire existe mais ne connaît pas fd-10
  const p = await api.player('fd-10');
  assert.equal(p.name, 'Bukayo Saka');
  assert.equal(p.stats.goals, 9);
});

test('anniversaires : date de naissance inconnue ignorée, tri par proximité', async () => {
  const { api } = harness();
  const all = await api.birthdays(366);
  assert.ok(all.every((p) => p.daysUntil !== null));
  assert.equal(all.some((p) => p.name === 'Sans Naissance'), false);
  assert.deepEqual(all.map((p) => p.daysUntil), [...all.map((p) => p.daysUntil)].sort((a, b) => a - b));
});

test('calendrier : fusion des championnats triée par date ; un championnat en panne n\'efface pas les autres', async () => {
  const { api } = harness({ 'matches:SA': async () => { throw new Error('503'); } });
  const ms = await api.matches('');
  assert.equal(ms.length, 4);
  assert.deepEqual(await api.matches('PL').then((m) => m.map((x) => x.id)), ['m-PL']);
});

test('calendrier : tous les championnats en panne = erreur (l\'interface affiche le bandeau)', async () => {
  const boom = async () => { throw Object.assign(new Error('503'), { status: 503 }); };
  const { api } = harness({ 'matches:PL': boom, 'matches:PD': boom, 'matches:SA': boom, 'matches:FL1': boom, 'matches:CL': boom });
  await assert.rejects(() => api.matches(''), /503/);
});

test('annuaire partiel (un championnat en panne) : réessayé rapidement ; annuaire complet : gardé', async () => {
  let t = 0;
  let down = true;
  const calls = [];
  const get = async (resource, league) => {
    calls.push(league);
    if (resource === 'teams' && league === 'SA' && down) throw new Error('503');
    return TEAMS[league] ?? [];
  };
  const api = createRealApi(get, () => t);
  await api.teams('PL');
  assert.equal(calls.length, 5);
  await api.teams('PL'); // encore valable : pas de nouvel appel
  assert.equal(calls.length, 5);
  t += 31_000;
  down = false;
  await api.teams('PL'); // l'annuaire partiel a expiré : on redemande
  assert.equal(calls.length, 10);
  t += 31_000;
  await api.teams('PL'); // complet : valable une heure
  assert.equal(calls.length, 10);
});

// --- fonctions pures ---
test('nextBirthday : prochain anniversaire, âge atteint, valeurs nulles si inconnue', () => {
  const today = new Date(2026, 11, 13);
  assert.deepEqual(nextBirthday('2001-12-13', today), { daysUntil: 0, turns: 25 });
  assert.deepEqual(nextBirthday('2001-12-20', today), { daysUntil: 7, turns: 25 });
  assert.deepEqual(nextBirthday('2001-12-12', today), { daysUntil: 364, turns: 26 });
  assert.deepEqual(nextBirthday(null), { daysUntil: null, turns: null });
  assert.deepEqual(nextBirthday('pas une date'), { daysUntil: null, turns: null });
});

test('fold et searchByName : début de nom d\'abord', () => {
  assert.equal(fold('  Ÿann Éloï '), 'yann eloi');
  const items = [{ name: 'Jo Cosilva' }, { name: 'Marc Silva' }, { name: 'Silvano Dos' }, { name: 'Ana Silvestre' }];
  assert.deepEqual(searchByName(items, 'silv').map((x) => x.name), ['Silvano Dos', 'Ana Silvestre', 'Marc Silva', 'Jo Cosilva']);
});

test('buildDirectory : doublons de joueurs fusionnés entre championnat national et Ligue des champions', () => {
  const dir = buildDirectory(Object.entries(TEAMS).map(([league, teams]) => ({ league, teams })));
  assert.equal(dir.players.filter((p) => p.id === 'fd-10').length, 1);
  assert.equal(dir.teams.filter((t) => t.name === 'Arsenal FC').length, 1);
});

test('hasActiveMatch : créneau de match (10 min avant → 3 h après), résultat final = fini', () => {
  const now = Date.parse('2026-12-13T15:30:00Z');
  const m = (date, extra = {}) => ({ date, status: 'SCHEDULED', score: null, ...extra });
  assert.equal(hasActiveMatch([m('2026-12-13T15:00:00Z')], now), true);
  assert.equal(hasActiveMatch([m('2026-12-13T15:35:00Z')], now), true); // coup d'envoi dans 5 min
  assert.equal(hasActiveMatch([m('2026-12-13T16:00:00Z')], now), false);
  assert.equal(hasActiveMatch([m('2026-12-13T11:00:00Z')], now), false); // commencé il y a plus de 3 h
  assert.equal(hasActiveMatch([m('2026-12-13T15:00:00Z', { status: 'FINISHED', score: [1, 0] })], now), false);
  assert.equal(hasActiveMatch([m('2026-12-13T11:00:00Z', { status: 'LIVE' })], now), true);
  assert.equal(hasActiveMatch([m('2026-12-13T15:00:00Z', { status: undefined })], now), true); // démonstration : pas de statut
  assert.equal(hasActiveMatch(undefined, now), false);
});

test('playerAxes : seuls les axes dont la statistique existe, radar absent sous 3 axes', () => {
  const full = playerAxes({ goals: 11, assists: 6, minutes: 1500, rating: 7, yellow: 3, red: 0 });
  assert.deepEqual(full.map((a) => a.label), ['Buts', 'Passes', 'Temps de jeu', 'Note', 'Discipline']);
  assert.equal(full[0].value, 0.5);
  assert.equal(full[3].value, 0.5);
  // football-data ne fournit que buts et passes : deux axes ne font pas un radar, rien n'est inventé.
  assert.deepEqual(playerAxes({ goals: 9, assists: 6, minutes: null, rating: null, yellow: null, red: null }), []);
  // Trois axes disponibles : radar partiel, sans l'axe manquant. Les zéros sont des valeurs réelles.
  const three = playerAxes({ goals: 0, assists: 0, minutes: 900, rating: null, yellow: null, red: null });
  assert.deepEqual(three.map((a) => a.label), ['Buts', 'Passes', 'Temps de jeu']);
  // La discipline exige les deux compteurs.
  assert.ok(!playerAxes({ goals: 1, assists: 1, minutes: 1, rating: 6, yellow: 2, red: null }).some((a) => a.label === 'Discipline'));
});

test('isUpcoming : à venir = sans résultat et sans statut de progression ; la démonstration n\'a pas de statut', () => {
  assert.equal(isUpcoming({ score: null }), true);
  assert.equal(isUpcoming({ score: null, status: 'SCHEDULED' }), true);
  assert.equal(isUpcoming({ score: [1, 0], status: 'FINISHED' }), false);
  assert.equal(isUpcoming({ score: null, status: 'LIVE' }), false);
  assert.equal(isUpcoming({ score: null, status: 'OFF' }), false); // reporté
});

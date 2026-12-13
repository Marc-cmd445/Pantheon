import test from 'node:test';
import assert from 'node:assert/strict';
import { createService, fillSquads, teamsFromMatches } from './index.mjs';
import { createHandler } from './handler.mjs';
import { createCache } from './cache.mjs';
import { createFailover } from './failover.mjs';
import { loadProviders, windowFor } from './providers.mjs';

const NOW = Date.parse('2026-12-13T12:00:00Z');
const iso = (ms) => new Date(NOW + ms).toISOString();
const H = 3_600_000;

// Faux serveurs : réponses au format réel de football-data.org (v4) et d'API-Football (v3).
function fakeFetch(handlers) {
  const calls = [];
  const fn = async (url) => {
    const u = String(url);
    calls.push(u);
    for (const [needle, reply] of handlers) if (u.includes(needle)) return typeof reply === 'function' ? reply(u) : reply;
    return new Response('{}', { status: 404 });
  };
  fn.calls = calls;
  return fn;
}
const json = (body, init) => Response.json(body, init);

const fdMatches = {
  matches: [
    { id: 1, utcDate: iso(-2 * 864e5), status: 'FINISHED', homeTeam: { name: 'Arsenal FC' }, awayTeam: { name: 'Chelsea FC' }, score: { fullTime: { home: 2, away: 1 } } },
    { id: 2, utcDate: iso(3 * H), status: 'TIMED', homeTeam: { name: 'Arsenal FC' }, awayTeam: { name: 'Everton FC' }, score: { fullTime: { home: null, away: null } } },
    { id: 3, utcDate: iso(5 * 864e5), status: 'TIMED', homeTeam: { name: null }, awayTeam: { name: null }, score: { fullTime: {} } }, // tirage pas encore fait
    { id: 4, utcDate: iso(-400 * 864e5), status: 'FINISHED', homeTeam: { name: 'Old' }, awayTeam: { name: 'Match' }, score: { fullTime: { home: 0, away: 0 } } }, // hors fenêtre
  ],
};
const fdTeams = {
  teams: [
    { id: 57, name: 'Arsenal FC', squad: [{ id: 10, name: 'Bukayo Saka', position: 'Offence', dateOfBirth: '2001-09-05' }, { id: 11, name: 'David Raya', position: 'Goalkeeper', dateOfBirth: '1995-09-15' }, { id: 12, name: 'Sans Position', position: null, dateOfBirth: null }] },
    { id: 61, name: 'Chelsea FC', squad: [] },
  ],
};
const fdScorers = {
  scorers: [{ player: { id: 10, name: 'Bukayo Saka', position: 'Offence', dateOfBirth: '2001-09-05' }, team: { name: 'Arsenal FC' }, playedMatches: 15, goals: 9, assists: 6 }],
};
const fdLive = {
  matches: [
    { id: 90, utcDate: iso(-30 * 60_000), competition: { code: 'PL' }, homeTeam: { name: 'Arsenal FC' }, awayTeam: { name: 'Chelsea FC' }, minute: 31, score: { fullTime: { home: 1, away: 0 } } },
    { id: 91, utcDate: iso(-30 * 60_000), competition: { code: 'BL1' }, homeTeam: { name: 'Bayern' }, awayTeam: { name: 'BVB' }, score: { fullTime: { home: 0, away: 0 } } }, // championnat non suivi
  ],
};

const withFetch = async (fetchImpl, fn) => {
  const real = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try { return await fn(); } finally { globalThis.fetch = real; }
};
const svc = (env, extra = {}) => createService({ providers: loadProviders(env), failover: createFailover(), cache: createCache(), now: () => NOW, ...extra });

test('football-data : matchs normalisés, fenêtre respectée, tirages sans noms ignorés, statut conservé', async () => {
  const f = fakeFetch([['/competitions/PL/matches', json(fdMatches)]]);
  await withFetch(f, async () => {
    const out = await svc({ FOOTBALL_DATA_KEYS: 'k' }).matches('PL');
    assert.equal(out.provider, 'football-data');
    assert.deepEqual(out.data.map((m) => [m.id, m.status, m.score]), [['fd-1', 'FINISHED', [2, 1]], ['fd-2', 'SCHEDULED', null]]);
    const { from, to } = windowFor(NOW);
    assert.match(f.calls[0], new RegExp(`dateFrom=${from}&dateTo=${to}`));
  });
});

test('football-data : si la plage de dates est refusée (400), on redemande la saison et on filtre nous-mêmes', async () => {
  let n = 0;
  const f = fakeFetch([['/competitions/PL/matches', () => (n++ === 0 ? new Response('{}', { status: 400 }) : json(fdMatches))]]);
  await withFetch(f, async () => {
    const out = await svc({ FOOTBALL_DATA_KEYS: 'k' }).matches('PL');
    assert.equal(out.data.length, 2);
    assert.equal(f.calls.length, 2);
  });
});

test('économie : 20 lectures de la même ressource = 1 seul appel à l\'API', async () => {
  const f = fakeFetch([['/competitions/PL/matches', json(fdMatches)]]);
  await withFetch(f, async () => {
    const s = svc({ FOOTBALL_DATA_KEYS: 'k' });
    await Promise.all(Array.from({ length: 20 }, () => s.matches('PL')));
    await s.matches('PL');
    assert.equal(f.calls.length, 1);
  });
});

test('équipes : un seul appel par championnat donne clubs et effectifs (position inconnue = null)', async () => {
  const f = fakeFetch([['/competitions/PL/teams', json(fdTeams)], ['/competitions/PL/scorers', json(fdScorers)]]);
  await withFetch(f, async () => {
    const out = await svc({ FOOTBALL_DATA_KEYS: 'k' }).teams('PL');
    const arsenal = out.data.find((t) => t.name === 'Arsenal FC');
    assert.deepEqual(arsenal.squad.map((p) => [p.id, p.pos, p.dob]), [['fd-10', 'FW', '2001-09-05'], ['fd-11', 'GK', '1995-09-15'], ['fd-12', null, null]]);
    assert.equal(f.calls.filter((u) => u.includes('/teams')).length, 1);
  });
});

test('équipes : source inaccessible (403 hors forfait) → reconstitution depuis les matchs et les buteurs, sans erreur', async () => {
  const f = fakeFetch([
    ['/competitions/PL/teams', new Response('{}', { status: 403 })],
    ['/competitions/PL/matches', json(fdMatches)],
    ['/competitions/PL/scorers', json(fdScorers)],
  ]);
  await withFetch(f, async () => {
    const out = await svc({ FOOTBALL_DATA_KEYS: 'k' }).teams('PL');
    assert.equal(out.derived, true);
    assert.deepEqual(out.data.map((t) => t.name).sort(), ['Arsenal FC', 'Chelsea FC', 'Everton FC']);
    assert.deepEqual(out.data.find((t) => t.name === 'Arsenal FC').squad.map((p) => p.id), ['fd-10']);
  });
});

test('équipes : clubs sans effectifs (forfait limité) → complétés avec les meilleurs buteurs', async () => {
  const f = fakeFetch([
    ['/competitions/PL/teams', json({ teams: [{ id: 57, name: 'Arsenal FC', squad: [] }] })],
    ['/competitions/PL/scorers', json(fdScorers)],
  ]);
  await withFetch(f, async () => {
    const out = await svc({ FOOTBALL_DATA_KEYS: 'k' }).teams('PL');
    assert.deepEqual(out.data[0].squad.map((p) => p.name), ['Bukayo Saka']);
  });
});

test('direct : un seul appel pour tous les championnats, seuls les nôtres sont gardés', async () => {
  const f = fakeFetch([['/matches?status=LIVE', json(fdLive)]]);
  await withFetch(f, async () => {
    const out = await svc({ FOOTBALL_DATA_KEYS: 'k' }).live();
    assert.deepEqual(out.data, [{ id: 'fd-90', leagueId: 'PL', date: iso(-30 * 60_000), home: 'Arsenal FC', away: 'Chelsea FC', status: 'LIVE', minute: 31, score: [1, 0] }]);
  });
});

test('direct : API-Football prend le relais, minute et score lus au bon endroit', async () => {
  const f = fakeFetch([
    ['football-data.org', new Response('{}', { status: 500 })],
    ['fixtures?live=39-140-135-61-2', json({ errors: [], response: [{ fixture: { id: 5, date: iso(-1_000), status: { short: '2H', elapsed: 63 } }, league: { id: 140 }, teams: { home: { name: 'Real' }, away: { name: 'Barça' } }, goals: { home: 1, away: 1 } }] })],
  ]);
  await withFetch(f, async () => {
    const out = await svc({ FOOTBALL_DATA_KEYS: 'k', API_FOOTBALL_KEYS: 'z' }).live();
    assert.equal(out.provider, 'api-football');
    assert.deepEqual(out.data[0], { id: 'af-5', leagueId: 'PD', date: iso(-1_000), home: 'Real', away: 'Barça', status: 'LIVE', minute: 63, score: [1, 1] });
  });
});

test('API-Football n\'a pas de ressource équipes : aucune requête gaspillée, repli sur matchs + buteurs', async () => {
  const f = fakeFetch([
    ['fixtures?league=39', json({ errors: [], response: [{ fixture: { id: 7, date: iso(-86_400_000), status: { short: 'FT' } }, teams: { home: { name: 'Arsenal' }, away: { name: 'Chelsea' } }, goals: { home: 2, away: 1 } }] })],
    ['players/topscorers?league=39', json({ errors: [], response: [{ player: { id: 9, name: 'B. Saka', birth: { date: '2001-09-05' } }, statistics: [{ team: { name: 'Arsenal' }, games: { appearences: 15, minutes: 1200, position: 'Attacker', rating: '7.4' }, goals: { total: 9, assists: 6 }, cards: { yellow: 1, red: 0 } }] }] })],
  ]);
  await withFetch(f, async () => {
    const out = await svc({ FOOTBALL_PROVIDERS: 'api-football', API_FOOTBALL_KEYS: 'z' }).teams('PL');
    assert.equal(out.derived, true);
    assert.equal(out.provider, 'api-football+derive');
    assert.deepEqual(out.data.map((t) => t.name).sort(), ['Arsenal', 'Chelsea']);
    assert.equal(f.calls.some((u) => /\/teams/.test(u)), false);
    assert.equal(f.calls.length, 2); // une pour les matchs, une pour les buteurs, rien pour « teams »
  });
});

test('API-Football : saison hors forfait gratuit = refus durable (pas de réessai chaque seconde)', async () => {
  const f = fakeFetch([['v3.football.api-sports.io', json({ errors: { plan: 'Free plans do not have access to this season, try from 2021 to 2023.' }, response: [] })]]);
  await withFetch(f, async () => {
    const s = svc({ FOOTBALL_PROVIDERS: 'api-football', API_FOOTBALL_KEYS: 'z' });
    await assert.rejects(() => s.matches('PL'), /Free plans/);
    await assert.rejects(() => s.matches('PL'), /en pause/);
    assert.equal(f.calls.length, 1);
    assert.ok(s.state()[0].secondsLeft > 3_000);
  });
});

test('helpers : équipes depuis les matchs et effectifs depuis les buteurs, sans doublons', () => {
  const teams = teamsFromMatches('PL', [{ home: 'A', away: 'B' }, { home: 'B', away: 'A' }]);
  assert.equal(teams.length, 2);
  const s = { id: 'fd-1', name: 'X', teamName: 'A', pos: 'FW', dob: null };
  fillSquads(teams, [s, s, { ...s, id: 'fd-2', teamName: 'Nouveau FC' }], 'PL');
  assert.equal(teams.find((t) => t.name === 'A').squad.length, 1);
  assert.equal(teams.find((t) => t.name === 'Nouveau FC').squad.length, 1);
});

// --- couche HTTP ---
const request = (qs, init = {}) => new Request(`https://site.test/api/football${qs}`, init);
const fakeService = (out) => ({
  matches: async () => out,
  scorers: async () => out,
  teams: async () => out,
  live: async () => out,
});

test('http : paramètres invalides, méthode interdite', async () => {
  const handle = createHandler(fakeService({}));
  for (const qs of ['', '?resource=matches', '?resource=matches&league=XX', '?resource=nope&league=PL', '?resource=live&league=PL', '?resource=matches&league=PL%27%3B--']) {
    assert.equal((await handle(request(qs))).status, 400, qs);
  }
  assert.equal((await handle(request('?resource=live', { method: 'POST' }))).status, 405);
});

test('http : en-têtes de cache calés sur la durée de vie restante, ETag, 304', async () => {
  const handle = createHandler(fakeService({ provider: 'football-data', data: [1], at: NOW, ttlLeft: 7_200_000 }));
  const res = await handle(request('?resource=matches&league=PL'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), 'public, max-age=60, stale-while-revalidate=600');
  assert.equal(res.headers.get('Netlify-CDN-Cache-Control'), 'public, durable, max-age=7200, stale-while-revalidate=600');
  assert.equal(res.headers.get('Netlify-Vary'), 'query=resource|league');
  assert.deepEqual(await res.json(), { provider: 'football-data', data: [1], at: NOW });
  const etag = res.headers.get('ETag');
  const again = await handle(request('?resource=matches&league=PL', { headers: { 'If-None-Match': etag } }));
  assert.equal(again.status, 304);
});

test('http : réponse de secours (périmée) : courte durée, pas de revalidation différée, signalée', async () => {
  const handle = createHandler(fakeService({ provider: 'p', data: [], at: NOW, ttlLeft: 30_000, stale: true }));
  const res = await handle(request('?resource=live'));
  assert.equal(res.headers.get('Cache-Control'), 'public, max-age=15');
  assert.equal((await res.json()).stale, true);
});

test('http : panne totale = 503 jamais mise en cache, sans détail sensible', async () => {
  const handle = createHandler({ matches: async () => { throw new Error('Aucune source disponible (football-data#1: HTTP 500)'); } });
  const res = await handle(request('?resource=matches&league=PL'));
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.doesNotMatch(JSON.stringify(await res.json()), /X-Auth-Token|apikey/i);
});

test('http : de bout en bout avec de faux fournisseurs', async () => {
  const f = fakeFetch([['/competitions/PL/matches', json(fdMatches)]]);
  await withFetch(f, async () => {
    const handle = createHandler(svc({ FOOTBALL_DATA_KEYS: 'k' }));
    const res = await handle(request('?resource=matches&league=PL'));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.provider, 'football-data');
    assert.equal(body.data.length, 2);
    // 2e visiteur : servi par le cache, aucun nouvel appel
    await handle(request('?resource=matches&league=PL&utm=autre'));
    assert.equal(f.calls.length, 1);
  });
});

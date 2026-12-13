import test from 'node:test';
import assert from 'node:assert/strict';
import { createFailover, QuotaError } from './failover.mjs';
import { loadProviders } from './providers.mjs';
import { getMatches } from './index.mjs';

test('passe à la clé suivante puis au fournisseur suivant quand le quota est épuisé', async () => {
  const calls = [];
  const out = await createFailover()([{ name: 'A', keys: ['a1', 'a2'] }, { name: 'B', keys: ['b1'] }], async (p, key) => {
    calls.push(key);
    if (key !== 'b1') throw new QuotaError('quota');
    return 'ok';
  });
  assert.deepEqual(calls, ['a1', 'a2', 'b1']);
  assert.equal(out.provider, 'B');
});

test('une clé en pause est sautée, puis réessayée après le délai', async () => {
  let t = 0;
  const f = createFailover(() => t);
  const ps = [{ name: 'A', keys: ['a1'] }, { name: 'B', keys: ['b1'] }];
  const calls = [];
  const run = async (p, key) => {
    calls.push(key);
    if (key === 'a1' && t < 61_000) throw new QuotaError('quota', 60_000);
    return key;
  };
  await f(ps, run);
  await f(ps, run);
  assert.deepEqual(calls, ['a1', 'b1', 'b1']);
  t = 61_000;
  assert.equal((await f(ps, run)).provider, 'A');
});

test('échoue clairement quand toutes les sources sont indisponibles', async () => {
  await assert.rejects(
    createFailover()([{ name: 'A', keys: ['a1'] }], async () => { throw new Error('HTTP 500'); }),
    /Aucune source disponible/,
  );
});

test('football-data en quota (429) : api-football prend le relais, données normalisées', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('football-data.org')) return new Response('{}', { status: 429, headers: { 'retry-after': '30' } });
    return Response.json({
      errors: [],
      response: [{ fixture: { id: 7, date: '2026-12-12T20:00:00+00:00', status: { short: 'FT' } }, teams: { home: { name: 'A FC' }, away: { name: 'B FC' } }, goals: { home: 2, away: 1 } }],
    });
  };
  try {
    const providers = loadProviders({ FOOTBALL_PROVIDERS: 'football-data,api-football', FOOTBALL_DATA_KEYS: 'k1,k2', API_FOOTBALL_KEYS: 'z1' });
    const out = await getMatches('PL', providers, createFailover());
    assert.equal(out.provider, 'api-football');
    assert.deepEqual(out.data[0], { id: 'af-7', leagueId: 'PL', date: '2026-12-12T20:00:00+00:00', home: 'A FC', away: 'B FC', status: 'FINISHED', score: [2, 1] });
  } finally {
    globalThis.fetch = realFetch;
  }
});

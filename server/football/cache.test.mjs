import test from 'node:test';
import assert from 'node:assert/strict';
import { createCache, layeredStore, memoryStore } from './cache.mjs';
import { QuotaError, DeniedError, UnsupportedError, createFailover } from './failover.mjs';
import { createLimiter } from './providers.mjs';

const clock = (start = 1_000_000) => {
  let t = start;
  return { now: () => t, advance: (ms) => (t += ms) };
};

test('cache : la deuxième demande ne rappelle pas l\'API tant que la réponse est fraîche', async () => {
  const c = clock();
  const cache = createCache({ now: c.now });
  let calls = 0;
  const load = async () => ({ provider: 'p', data: [++calls] });
  const a = await cache.get('k', load, () => 60_000);
  c.advance(59_000);
  const b = await cache.get('k', load, () => 60_000);
  assert.equal(calls, 1);
  assert.deepEqual(b.data, [1]);
  assert.equal(a.cache, 'miss');
  assert.equal(b.cache, 'hit');
  assert.equal(b.ttlLeft, 1_000);
  c.advance(2_000);
  const d = await cache.get('k', load, () => 60_000);
  assert.equal(calls, 2);
  assert.deepEqual(d.data, [2]);
});

test('cache : 50 demandes simultanées provoquent un seul appel amont', async () => {
  const cache = createCache();
  let calls = 0;
  const load = async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 20));
    return { provider: 'p', data: ['x'] };
  };
  const out = await Promise.all(Array.from({ length: 50 }, () => cache.get('k', load, () => 60_000)));
  assert.equal(calls, 1);
  assert.ok(out.every((o) => o.data[0] === 'x'));
});

test('cache : un chargement qui échoue n\'est pas gardé en mémoire (la demande suivante réessaie)', async () => {
  const cache = createCache();
  let calls = 0;
  const load = async () => {
    if (++calls === 1) throw new Error('panne');
    return { provider: 'p', data: [calls] };
  };
  await assert.rejects(() => cache.get('k', load, () => 60_000), /panne/);
  const ok = await cache.get('k', load, () => 60_000);
  assert.deepEqual(ok.data, [2]);
});

test('cache : si l\'API tombe, on sert la dernière réponse connue, marquée périmée', async () => {
  const c = clock();
  const cache = createCache({ now: c.now });
  await cache.get('k', async () => ({ provider: 'p', data: ['ancien'] }), () => 1_000);
  c.advance(10_000);
  const out = await cache.get('k', async () => { throw new Error('quota'); }, () => 1_000);
  assert.deepEqual(out.data, ['ancien']);
  assert.equal(out.stale, true);
  assert.equal(out.cache, 'stale');
  assert.equal(out.ttlLeft, 30_000);
  // Au-delà de 7 jours, on préfère l'erreur à une donnée trop ancienne.
  c.advance(8 * 864e5);
  await assert.rejects(() => cache.get('k', async () => { throw new Error('quota'); }, () => 1_000), /quota/);
});

test('cache : une panne du magasin durable est ignorée', async () => {
  const broken = { get: async () => { throw new Error('blobs down'); }, set: async () => { throw new Error('blobs down'); } };
  const cache = createCache({ store: layeredStore(memoryStore(), broken) });
  const out = await cache.get('k', async () => ({ provider: 'p', data: [1] }), () => 60_000);
  assert.deepEqual(out.data, [1]);
  const again = await cache.get('k', async () => assert.fail('ne doit pas rappeler'), () => 60_000);
  assert.equal(again.cache, 'hit');
});

test('magasin à deux étages : une instance à froid retrouve ce qu\'une autre a stocké', async () => {
  const c = clock();
  const shared = memoryStore();
  const a = createCache({ store: layeredStore(memoryStore(), shared, c.now), now: c.now });
  const b = createCache({ store: layeredStore(memoryStore(), shared, c.now), now: c.now });
  await a.get('k', async () => ({ provider: 'p', data: ['depuis A'] }), () => 60_000);
  const out = await b.get('k', async () => assert.fail('B ne doit pas appeler l\'API'), () => 60_000);
  assert.deepEqual(out.data, ['depuis A']);
});

test('magasin à deux étages : l\'entrée la plus récente l\'emporte sur une entrée périmée en mémoire', async () => {
  const c = clock();
  const fast = memoryStore();
  const slow = memoryStore();
  fast.set('k', { value: { provider: 'p', data: ['vieux'] }, at: c.now() - 100_000, ttl: 1_000 });
  slow.set('k', { value: { provider: 'p', data: ['récent'] }, at: c.now() - 10, ttl: 60_000 });
  const cache = createCache({ store: layeredStore(fast, slow, c.now), now: c.now });
  const out = await cache.get('k', async () => assert.fail('pas d\'appel'), () => 1);
  assert.deepEqual(out.data, ['récent']);
});

test('magasin mémoire : borné, les entrées les moins récemment lues partent en premier', () => {
  const s = memoryStore(2);
  s.set('a', 1);
  s.set('b', 2);
  s.get('a');
  s.set('c', 3);
  assert.equal(s.get('b'), null);
  assert.equal(s.get('a'), 1);
  assert.equal(s.get('c'), 3);
});

// --- bascule : pauses ciblées ---
const provider = (name, keys) => ({ name, keys });

test('bascule : un 403 sur une ressource ne met pas les autres ressources de la clé en pause', async () => {
  const c = clock();
  const failover = createFailover(c.now);
  const fd = provider('fd', ['k1']);
  const run = (resource) => (p) => (resource === 'teams' ? Promise.reject(new DeniedError('hors forfait')) : Promise.resolve('ok'));
  await assert.rejects(() => failover([fd], run('teams'), 'teams:PL'), /hors forfait/);
  assert.equal((await failover([fd], run('matches'), 'matches:PL')).data, 'ok');
  // et la ressource refusée n'est pas redemandée avant une heure
  let called = false;
  await assert.rejects(() => failover([fd], () => { called = true; }, 'teams:PL'), /en pause/);
  assert.equal(called, false);
  c.advance(3_600_001);
  assert.equal((await failover([fd], () => 'ok', 'teams:PL')).data, 'ok');
});

test('bascule : un 401 met toute la clé en pause', async () => {
  const failover = createFailover(clock().now);
  const fd = provider('fd', ['k1']);
  await assert.rejects(() => failover([fd], () => Promise.reject(new DeniedError('clé refusée', 3_600_000, true)), 'a:PL'));
  await assert.rejects(() => failover([fd], () => 'ok', 'b:SA'), /en pause/);
});

test('bascule : une ressource non proposée est sautée sans pause ni pénalité', async () => {
  const failover = createFailover(clock().now);
  const a = provider('a', ['k1', 'k2']);
  const b = provider('b', ['z1']);
  const seen = [];
  const out = await failover([a, b], (p, key) => {
    seen.push(key);
    if (p.name === 'a') throw new UnsupportedError();
    return 'ok';
  }, 'teams:PL');
  assert.equal(out.provider, 'b');
  assert.deepEqual(seen, ['k1', 'z1']); // k2 n'est pas essayée : même fournisseur
  assert.equal(failover.state().length, 0);
});

test('bascule : les pannes répétées doublent la pause (10 s, 20 s...) et un succès la remet à zéro', async () => {
  const c = clock();
  const failover = createFailover(c.now);
  const fd = provider('fd', ['k1']);
  const boom = () => Promise.reject(new Error('HTTP 500'));
  await assert.rejects(() => failover([fd], boom, 'm:PL'));
  assert.equal(failover.state()[0].secondsLeft, 10);
  c.advance(10_001);
  await assert.rejects(() => failover([fd], boom, 'm:PL'));
  assert.equal(failover.state()[0].secondsLeft, 20);
  c.advance(20_001);
  assert.equal((await failover([fd], () => 'ok', 'm:PL')).data, 'ok');
  await assert.rejects(() => failover([fd], boom, 'm:PL'));
  assert.equal(failover.state()[0].secondsLeft, 10);
});

test('bascule : sans aucune clé, le message dit quoi configurer', async () => {
  await assert.rejects(() => createFailover()([], () => 'x'), /FOOTBALL_DATA_KEYS/);
});

// --- limiteur de débit ---
test('limiteur : au-delà du quota par minute on patiente, puis on laisse passer', async () => {
  const c = clock();
  const slept = [];
  const take = createLimiter({ perMinute: 2, maxWaitMs: 60_000, now: c.now, sleep: async (ms) => { slept.push(ms); c.advance(ms); } });
  await take();
  c.advance(1_000);
  await take();
  c.advance(1_000);
  await take(); // 3e appel : attend que le premier sorte de la fenêtre d'une minute
  assert.deepEqual(slept, [58_000]);
});

test('limiteur : si l\'attente dépasse le plafond, la clé est déclarée saturée (la suivante prend le relais)', async () => {
  const c = clock();
  const take = createLimiter({ perMinute: 1, maxWaitMs: 8_000, now: c.now, sleep: async () => assert.fail('ne doit pas dormir') });
  await take();
  await assert.rejects(() => take(), (e) => e instanceof QuotaError && e.waitMs === 60_000);
});

// Cache partagé par tous les visiteurs : une seule requête amont par ressource et par période,
// quel que soit le nombre de personnes connectées.
//
// - Frais : tant que la durée de vie (ttl) n'est pas écoulée, on répond sans rien demander à l'API.
// - Requêtes simultanées regroupées : 50 personnes qui arrivent ensemble provoquent UN seul appel amont.
// - Secours : si l'API est en panne ou en quota, on sert la dernière réponse connue (jusqu'à 7 jours) plutôt qu'une erreur.
// - Le magasin est interchangeable (mémoire, Netlify Blobs...) et ses pannes sont ignorées : le cache n'est jamais vital.

export const memoryStore = (max = 200) => {
  const m = new Map();
  return {
    get: (k) => {
      const v = m.get(k);
      if (v === undefined) return null;
      m.delete(k); // on remet l'entrée en fin de liste : les plus récemment lues survivent
      m.set(k, v);
      return v;
    },
    set: (k, v) => {
      m.delete(k);
      m.set(k, v);
      while (m.size > max) m.delete(m.keys().next().value);
    },
  };
};

// Toute erreur du magasin devient « pas dans le cache ».
const guarded = (store) => ({
  get: async (k) => { try { return (await store.get(k)) ?? null; } catch { return null; } },
  set: async (k, v) => { try { await store.set(k, v); } catch { /* ignoré volontairement */ } },
});

// Deux étages : mémoire de l'instance (instantanée), puis magasin durable partagé entre instances.
// On prend l'entrée la plus récente des deux.
export function layeredStore(fast, slow, now = Date.now) {
  const fresh = (e) => e && now() < e.at + e.ttl;
  return {
    async get(k) {
      const a = await fast.get(k);
      if (fresh(a)) return a;
      const b = await slow.get(k);
      if (b && (!a || b.at > a.at)) {
        await fast.set(k, b);
        return b;
      }
      return a ?? null;
    },
    async set(k, v) {
      await fast.set(k, v);
      await slow.set(k, v);
    },
  };
}

export function createCache({ store = memoryStore(), now = Date.now, staleMs = 7 * 864e5, staleRetryMs = 30_000 } = {}) {
  const s = guarded(store);
  const inflight = new Map();
  const view = (e, t, extra) => ({ ...e.value, at: e.at, ttlLeft: Math.max(0, e.at + e.ttl - t), ...extra });

  return {
    // load() -> { provider, data } ; ttlOf(valeur, maintenant) -> durée de vie en ms.
    // Renvoie { provider, data, at, ttlLeft, cache: 'hit' | 'miss' | 'stale' }.
    async get(key, load, ttlOf) {
      const t = now();
      const hit = await s.get(key);
      if (hit && t < hit.at + hit.ttl) return view(hit, t, { cache: 'hit' });
      if (inflight.has(key)) return inflight.get(key);
      // Promise.resolve().then(...) : l'enregistrement dans `inflight` est fait avant que le chargement ne puisse se terminer.
      const job = Promise.resolve().then(async () => {
        try {
          const value = await load();
          const at = now();
          const entry = { value, at, ttl: Math.max(1_000, ttlOf(value, at)) };
          await s.set(key, entry);
          return view(entry, at, { cache: 'miss' });
        } catch (e) {
          if (hit && t < hit.at + staleMs) return { ...hit.value, at: hit.at, ttlLeft: staleRetryMs, stale: true, cache: 'stale' };
          throw e;
        } finally {
          inflight.delete(key);
        }
      });
      inflight.set(key, job);
      return job;
    },
    // Lecture sans effet : la valeur encore fraîche, ou null. Ne déclenche jamais d'appel amont.
    async peek(key) {
      const e = await s.get(key);
      return e && now() < e.at + e.ttl ? e.value : null;
    },
  };
}

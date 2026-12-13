// Bascule automatique : si une clé est épuisée ou en panne, elle est mise en pause
// et la clé suivante, puis le fournisseur suivant, prend le relais.
//
// Chaque type d'échec a sa propre pause, pour ne jamais « marteler » une source qui ne répondra pas :
// - QuotaError  (429, limite du jour)   : toute la clé est en pause jusqu'au délai annoncé ;
// - DeniedError (401/403, hors forfait) : pause d'une heure, sur la clé entière (401) ou sur la seule ressource (403) ;
// - UnsupportedError                    : le fournisseur ne propose pas cette ressource, on passe au suivant sans le pénaliser ;
// - autre erreur (5xx, réseau)          : pause sur la ressource, qui double à chaque échec de suite (10 s, 20 s... 5 min).
export class QuotaError extends Error {
  constructor(message, waitMs = 60_000) {
    super(message);
    this.waitMs = waitMs;
  }
}

export class DeniedError extends Error {
  constructor(message, waitMs = 3_600_000, wholeKey = false) {
    super(message);
    this.waitMs = waitMs;
    this.wholeKey = wholeKey;
  }
}

export class UnsupportedError extends Error {}

export function createFailover(now = Date.now) {
  const pausedUntil = new Map();
  const failures = new Map();
  const pause = (id, ms) => pausedUntil.set(id, now() + ms);
  const isPaused = (id) => (pausedUntil.get(id) ?? 0) > now();

  // `scope` (ex. « matches:PL ») limite la pause d'une panne à la ressource concernée.
  async function withFailover(providers, run, scope = '') {
    if (!providers.length) throw new Error('Aucune clé API configurée (FOOTBALL_DATA_KEYS ou API_FOOTBALL_KEYS)');
    const errors = [];
    for (const p of providers) {
      for (const [i, key] of p.keys.entries()) {
        const id = `${p.name}#${i + 1}`;
        const sid = scope ? `${id}|${scope}` : id;
        if (isPaused(id) || isPaused(sid)) {
          errors.push(`${id}: en pause`);
          continue;
        }
        try {
          const data = await run(p, key);
          failures.delete(sid);
          return { provider: p.name, data };
        } catch (e) {
          if (e instanceof UnsupportedError) {
            errors.push(`${p.name}: ressource non proposée`);
            break; // inutile d'essayer les autres clés de ce fournisseur
          }
          if (e instanceof QuotaError) pause(id, e.waitMs);
          else if (e instanceof DeniedError) pause(e.wholeKey ? id : sid, e.waitMs);
          else {
            const n = (failures.get(sid) ?? 0) + 1;
            failures.set(sid, n);
            pause(sid, Math.min(10_000 * 2 ** (n - 1), 300_000));
          }
          errors.push(`${id}: ${e.message}`);
        }
      }
    }
    throw new Error(`Aucune source disponible (${errors.join(' ; ')})`);
  }

  // Pour le diagnostic (scripts/check-api.mjs) : ce qui est actuellement en pause, et pour combien de temps.
  withFailover.state = () =>
    [...pausedUntil].filter(([, t]) => t > now()).map(([id, t]) => ({ id, secondsLeft: Math.ceil((t - now()) / 1000) }));
  return withFailover;
}

export const withFailover = createFailover();

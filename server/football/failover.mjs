// Bascule automatique : si une clé est épuisée ou en panne, elle est mise en pause
// et la clé suivante, puis le fournisseur suivant, prend le relais.
export class QuotaError extends Error {
  constructor(message, waitMs = 60_000) {
    super(message);
    this.waitMs = waitMs;
  }
}

export function createFailover(now = Date.now) {
  const pausedUntil = new Map();
  return async function withFailover(providers, run) {
    const errors = [];
    for (const p of providers) {
      for (const [i, key] of p.keys.entries()) {
        const id = `${p.name}#${i + 1}`;
        if ((pausedUntil.get(id) ?? 0) > now()) {
          errors.push(`${id}: en pause`);
          continue;
        }
        try {
          return { provider: p.name, data: await run(p, key) };
        } catch (e) {
          pausedUntil.set(id, now() + (e instanceof QuotaError ? e.waitMs : 10_000));
          errors.push(`${id}: ${e.message}`);
        }
      }
    }
    throw new Error(`Aucune source disponible (${errors.join(' ; ')})`);
  };
}

export const withFailover = createFailover();

// Couche HTTP, indépendante de l'hébergeur : prend une Request, renvoie une Response.
// Appel : /api/football?resource=matches|scorers|teams&league=PL|PD|SA|FL1|CL   ou   /api/football?resource=live
import { createHash } from 'node:crypto';
import { createService } from './index.mjs';
import { createCache, layeredStore, memoryStore } from './cache.mjs';
import { loadProviders } from './providers.mjs';

const LEAGUES = ['PL', 'PD', 'SA', 'FL1', 'CL'];
const PER_LEAGUE = ['matches', 'scorers', 'teams'];
// Durée maximale de conservation dans le navigateur (secondes) : assez courte pour rester à jour pendant les matchs.
const BROWSER_MAX = { live: 15, matches: 60, scorers: 600, teams: 3600 };

const text = (body, status, extra = {}) => new Response(body, { status, headers: { 'Cache-Control': 'no-store', ...extra } });

export function createHandler(service) {
  return async function handle(req) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return text('Méthode non autorisée', 405, { Allow: 'GET, HEAD' });
    const q = new URL(req.url).searchParams;
    const resource = q.get('resource');
    const league = q.get('league');
    const valid = resource === 'live' ? league === null : PER_LEAGUE.includes(resource) && LEAGUES.includes(league);
    if (!valid) return text('Requête invalide', 400);

    let out;
    try {
      out = resource === 'live' ? await service.live() : await service[resource](league);
    } catch (e) {
      return Response.json({ error: e.message }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    const { provider, data, at, ttlLeft, stale } = out;
    const body = JSON.stringify({ provider, data, at, ...(stale ? { stale: true } : {}) });
    const etag = `"${createHash('sha1').update(body).digest('base64url')}"`;
    // Le CDN garde la réponse exactement le temps qu'il lui reste à vivre côté serveur ; passé ce délai il la sert
    // encore (au plus 10 min) pendant qu'il en demande une nouvelle en arrière-plan : personne n'attend.
    const left = Math.max(1, Math.floor(ttlLeft / 1000));
    const swr = stale ? '' : `, stale-while-revalidate=${Math.min(left, 600)}`;
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      ETag: etag,
      'Cache-Control': `public, max-age=${Math.min(left, BROWSER_MAX[resource])}${swr}`,
      'Netlify-CDN-Cache-Control': `public, durable, max-age=${left}${swr}`,
      'Netlify-Vary': 'query=resource|league', // un paramètre en trop ne crée pas une nouvelle entrée de cache
      'X-Content-Type-Options': 'nosniff',
    };
    if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
    return new Response(req.method === 'HEAD' ? null : body, { headers });
  };
}

// Raccourci : lit les clés dans `env` (variables d'environnement) et construit le service.
// `durable` = magasin partagé entre instances (Netlify Blobs), facultatif.
export function createHandlerFromEnv(env = process.env, { durable } = {}) {
  const memory = memoryStore();
  const store = durable ? layeredStore(memory, durable) : memory;
  return createHandler(createService({ providers: loadProviders(env), cache: createCache({ store }) }));
}

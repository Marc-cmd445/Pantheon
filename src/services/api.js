// Contrat de données unique pour l'interface (les pages n'importent que `api`).
//   - démonstration : mockApi.js (hors ligne)                    -> VITE_DATA_SOURCE=mock, défaut en développement
//   - vraies données : realApi.js via /api/football (server/)     -> VITE_DATA_SOURCE=api,  défaut en production
// Le choix est figé à la compilation (voir vite.config.js) : en production le code de démonstration n'est pas livré.
import { createRealApi } from './realApi.js';

export const isDemo = __DATA_SOURCE__ === 'mock';

// --- État des données, affiché par l'interface (bandeau d'erreur, mention de la source) ---
let status = { error: false, providers: [] };
const listeners = new Set();
export const dataStatus = {
  get: () => status,
  subscribe: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
  report(patch) {
    const next = { ...status, ...patch };
    if (next.error === status.error && next.providers.join() === status.providers.join()) return;
    status = next;
    listeners.forEach((fn) => fn());
  },
};

// Requête vers notre serveur. Les demandes identiques en cours sont regroupées en une seule ;
// le reste de l'économie se joue côté serveur (cache partagé) et dans les en-têtes HTTP (cache du navigateur et du CDN).
const inflight = new Map();
function fetchResource(resource, league) {
  const url = `/api/football?resource=${resource}${league ? `&league=${league}` : ''}`;
  if (!inflight.has(url)) {
    const job = (async () => {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw Object.assign(new Error(`Données indisponibles (${res.status})`), { status: res.status });
      const body = await res.json();
      // « football-data » ou « api-football », éventuellement suivi de « +derive » : on retient la source pour la mention en bas de page.
      const name = String(body.provider).split('+')[0];
      if (!status.providers.includes(name)) dataStatus.report({ providers: [...status.providers, name] });
      return body.data;
    })().finally(() => inflight.delete(url));
    inflight.set(url, job);
  }
  return inflight.get(url);
}

const METHODS = ['leagues', 'teams', 'searchTeams', 'squad', 'live', 'players', 'player', 'search', 'matches', 'birthdays'];
const target = isDemo ? import('./mockApi.js').then((m) => m.api) : Promise.resolve(createRealApi(fetchResource));
export const api = Object.fromEntries(METHODS.map((name) => [name, async (...args) => (await target)[name](...args)]));

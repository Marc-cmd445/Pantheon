// Adaptateur Netlify : la logique est dans server/football (indépendante de l'hébergeur).
// Appel : /api/football?resource=matches|scorers|teams&league=PL|PD|SA|FL1|CL   ou   /api/football?resource=live
import { createHandlerFromEnv } from '../../server/football/handler.mjs';

// Magasin durable partagé entre toutes les instances de la fonction (Netlify Blobs) : une instance qui démarre à froid
// retrouve ce qu'une autre a déjà demandé à l'API. Facultatif : sans lui, le cache reste en mémoire (voir cache.mjs).
async function blobs() {
  try {
    const { getStore } = await import('@netlify/blobs');
    return getStore('football-cache');
  } catch {
    return null;
  }
}
const durable = {
  get: async (key) => (await blobs())?.get(key, { type: 'json' }),
  set: async (key, value) => (await blobs())?.setJSON(key, value),
};

const handle = createHandlerFromEnv(process.env, { durable });
export default (req) => handle(req);

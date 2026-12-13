import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// En développement (`npm run dev`), sert /api/football avec le même code que la fonction Netlify :
// les clés de .env (FOOTBALL_DATA_KEYS...) restent côté Node, jamais envoyées au navigateur.
function footballDevApi(env) {
  return {
    name: 'football-dev-api',
    configureServer(server) {
      let handle;
      server.middlewares.use('/api/football', async (req, res) => {
        try {
          handle ??= (await import('./server/football/handler.mjs')).createHandlerFromEnv(env);
          const out = await handle(new Request(`http://localhost${req.originalUrl}`, { method: req.method, headers: req.headers }));
          res.statusCode = out.status;
          out.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await out.arrayBuffer()));
        } catch (e) {
          res.statusCode = 500;
          res.end(String(e.message));
        }
      });
    },
  };
}

// Source des données de l'interface : « api » (vraies données, via /api/football) ou « mock » (démonstration, hors ligne).
// Par défaut : mock en développement, api en production. Pour forcer : VITE_DATA_SOURCE=api ou mock.
// La valeur est figée à la compilation : en production, le code de démonstration n'est même pas livré.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const source = env.VITE_DATA_SOURCE === 'api' || env.VITE_DATA_SOURCE === 'mock' ? env.VITE_DATA_SOURCE : mode === 'production' ? 'api' : 'mock';
  return {
    plugins: [react(), footballDevApi(env)],
    define: { __DATA_SOURCE__: JSON.stringify(source) },
    // Firebase et GSAP dans des fichiers à part : mieux mis en cache, premier chargement plus léger.
    build: { rollupOptions: { output: { manualChunks: { firebase: ['firebase/app', 'firebase/app-check', 'firebase/auth', 'firebase/firestore'], gsap: ['gsap'] } } } },
  };
});

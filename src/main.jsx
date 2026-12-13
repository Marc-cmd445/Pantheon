import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { AuthProvider } from './auth';
import { dataStatus } from './services/api';
import { hasActiveMatch } from './services/derive';
import './styles.css';

// Les réponses du serveur sont déjà mises en cache (serveur, CDN, navigateur) : on ne les redemande pas plus souvent que nécessaire.
// Erreurs 4xx : jamais de nouvel essai. Autres erreurs : deux essais au plus.
const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,
      gcTime: 30 * 60_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => count < 2 && !(error?.status >= 400 && error?.status < 500),
    },
  },
});
client.setQueryDefaults(['leagues'], { staleTime: Infinity });
// Calendrier : à jour chaque minute au plus ; pendant un match, rafraîchi toutes les 2 minutes.
client.setQueryDefaults(['matches'], { staleTime: 60_000, refetchInterval: (query) => (hasActiveMatch(query.state.data) ? 120_000 : false) });
for (const key of ['teams', 'squad', 'search', 'players', 'player', 'birthdays']) client.setQueryDefaults([key], { staleTime: 30 * 60_000 });

// Une donnée qui n'a jamais pu être chargée = bandeau « données indisponibles » (au lieu d'un « Aucun match » trompeur).
client.getQueryCache().subscribe(() => {
  dataStatus.report({ error: client.getQueryCache().findAll({ predicate: (q) => q.state.status === 'error' && q.state.data === undefined }).length > 0 });
});

createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>,
);

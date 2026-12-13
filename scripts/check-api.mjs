// Diagnostic des clés API, à lancer à la main : npm run check:api   (lit les clés dans .env, jamais affichées)
// Interroge chaque ressource UNE fois pour la ligue indiquée et dit ce qui marche. Consomme quelques requêtes du quota :
// football-data ≈ 4 sur 10 par minute ; API-Football ≈ 3 sur 100 par jour (c'est ce qui compte).
//   npm run check:api            → Premier League (PL)
//   npm run check:api -- SA      → une autre ligue : PL, PD, SA, FL1, CL
import { createService } from '../server/football/index.mjs';
import { loadProviders } from '../server/football/providers.mjs';

const league = (process.argv[2] ?? 'PL').toUpperCase();
if (!['PL', 'PD', 'SA', 'FL1', 'CL'].includes(league)) {
  console.error(`Ligue inconnue : ${league}. Valeurs : PL, PD, SA, FL1, CL.`);
  process.exit(2);
}

const providers = loadProviders();
if (!providers.length) {
  console.error('Aucune clé trouvée. Renseigne FOOTBALL_DATA_KEYS et/ou API_FOOTBALL_KEYS dans .env (voir .env.example).');
  process.exit(2);
}
console.log(`Fournisseurs configurés : ${providers.map((p) => `${p.name ?? '?'} (${p.keys.length} clé${p.keys.length > 1 ? 's' : ''})`).join(', ')}`);

const service = createService({ providers });
const steps = [
  ['matches', () => service.matches(league), (d) => `${d.length} matchs, dont ${d.filter((m) => m.status === 'FINISHED').length} terminés et ${d.filter((m) => m.status === 'SCHEDULED').length} à venir`],
  ['scorers', () => service.scorers(league), (d) => `${d.length} buteurs${d[0] ? `, premier : ${d[0].name} (${d[0].stats?.goals ?? '?'} buts)` : ''}`],
  ['teams', () => service.teams(league), (d) => `${d.length} équipes, ${d.reduce((n, t) => n + t.squad.length, 0)} joueurs en effectif`],
  ['live', () => service.live(), (d) => `${d.length} match(s) en direct (0 est normal hors des heures de match)`],
];

let failed = 0;
for (const [name, run, describe] of steps) {
  const t0 = Date.now();
  try {
    const out = await run();
    console.log(`✓ ${name.padEnd(8)} via ${out.provider}${out.derived ? ' (déduit)' : ''} en ${Date.now() - t0} ms : ${describe(out.data)}`);
  } catch (e) {
    failed += 1;
    console.log(`✗ ${name.padEnd(8)} ${e.message}`);
  }
}
const paused = service.state();
if (paused.length) console.log('Pauses en cours :', paused.map((p) => `${p.id} ${p.secondsLeft}s`).join(', '));
console.log(failed ? `\n${failed} ressource(s) en échec. Voir les messages ci-dessus.` : '\nTout répond.');
process.exit(failed ? 1 : 0);

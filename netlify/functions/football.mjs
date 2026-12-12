// Adaptateur Netlify : la logique est dans server/football (indépendante de l'hébergeur).
// Appel : /api/football?resource=matches|scorers&league=PL|PD|SA|FL1|CL
import { getMatches, getScorers } from '../../server/football/index.mjs';

const LEAGUES = ['PL', 'PD', 'SA', 'FL1', 'CL'];

export default async (req) => {
  const q = new URL(req.url).searchParams;
  const league = q.get('league');
  const resource = q.get('resource');
  if (!LEAGUES.includes(league) || !['matches', 'scorers'].includes(resource)) return new Response('Requête invalide', { status: 400 });
  try {
    const out = await (resource === 'matches' ? getMatches(league) : getScorers(league));
    return Response.json(out, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=600' } });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 503 });
  }
};

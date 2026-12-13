import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import gsap from 'gsap';
import { api } from '../services/api';
import { playerAxes } from '../services/derive';
import Radar from '../components/Radar';
import { saveFavorites, useFavoriteId } from '../hooks';
import Health from '../components/Health';

const POS = { GK: 'Gardien', DF: 'Défenseur', MF: 'Milieu', FW: 'Attaquant' };
const fmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

export default function Player() {
  const { id } = useParams();
  const { data: p, isLoading } = useQuery({ queryKey: ['player', id], queryFn: () => api.player(id) });
  const box = useRef(null);
  const nav = useNavigate();
  const fav = useFavoriteId();
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    if (!p) return;
    const ctx = gsap.context(() => gsap.from('[data-radar]', { scale: 0, svgOrigin: '130 130', duration: 0.9, ease: 'power3.out' }), box);
    return () => ctx.revert();
  }, [p]);

  if (isLoading) return <p className="state">Chargement…</p>;
  if (!p) return <p className="state">Joueur introuvable. <Link to="/league/PL">Retour aux ligues</Link></p>;

  const s = p.stats;
  // Selon la source de données, certaines statistiques ou la date de naissance n'existent pas : on les masque, on ne les invente pas.
  const age = p.turns != null ? p.turns - (p.daysUntil === 0 ? 0 : 1) : null;
  const axes = playerAxes(s);
  const facts = [['Matchs', s.apps], ['Buts', s.goals], ['Passes décisives', s.assists], ['Minutes', s.minutes], ['Cartons jaunes', s.yellow], ['Cartons rouges', s.red], ['Note moyenne', s.rating]].filter(([, v]) => v != null);
  const next = p.daysUntil === 0 ? `Anniversaire aujourd'hui : ${p.turns} ans.` : p.daysUntil === 1 ? 'Anniversaire demain.' : `Prochain anniversaire dans ${p.daysUntil} jours.`;

  return (
    <article ref={box}>
      <h1>{p.name}</h1>
      <p className="sub">{p.teamName}, {(POS[p.pos] ?? 'Joueur').toLowerCase()}{age != null ? `, ${age} ans, né le ${fmt.format(new Date(`${p.dob}T12:00:00`))}` : ''}.</p>
      {p.daysUntil != null && <p className={p.daysUntil === 0 ? 'hb' : 'sub'}>{next}</p>}
      {p.injury !== undefined && <Health injury={p.injury} />}
      {fav === p.id ? (
        <Link to="/favorite" className="btn">Voir mon joueur</Link>
      ) : (
        <button className="btn" onClick={async () => {
          setSaveFailed(false);
          try {
            await saveFavorites({ leagueId: p.leagueId, team: p.teamName, playerId: p.id });
            nav('/favorite', { state: { celebrate: true } });
          } catch (e) {
            console.error(e);
            setSaveFailed(true);
          }
        }}>
          Choisir comme joueur préféré
        </button>
      )}
      {saveFailed && <p className="err" role="alert">Enregistrement impossible. Réessaie dans un instant.</p>}
      {facts.length > 0 ? (
        <div className="grid">
          <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {axes.length > 0 && <Radar axes={axes} />}
        </div>
      ) : (
        <p className="sub">Statistiques détaillées indisponibles pour ce joueur.</p>
      )}
    </article>
  );
}

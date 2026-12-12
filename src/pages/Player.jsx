import { useEffect, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import gsap from 'gsap';
import { api } from '../services/api';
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

  useEffect(() => {
    if (!p) return;
    const ctx = gsap.context(() => gsap.from('[data-radar]', { scale: 0, svgOrigin: '130 130', duration: 0.9, ease: 'power3.out' }), box);
    return () => ctx.revert();
  }, [p]);

  if (isLoading) return <p className="state">Chargement…</p>;
  if (!p) return <p className="state">Joueur introuvable. <Link to="/league/PL">Retour aux ligues</Link></p>;

  const s = p.stats;
  const age = p.turns - (p.daysUntil === 0 ? 0 : 1);
  const axes = [
    { label: 'Buts', value: s.goals / 22 },
    { label: 'Passes', value: s.assists / 12 },
    { label: 'Temps de jeu', value: s.minutes / 3000 },
    { label: 'Note', value: (s.rating - 5) / 4 },
    { label: 'Discipline', value: 1 - (s.yellow + 3 * s.red) / 12 },
  ];
  const facts = [['Matchs', s.apps], ['Buts', s.goals], ['Passes décisives', s.assists], ['Minutes', s.minutes], ['Cartons jaunes', s.yellow], ['Cartons rouges', s.red], ['Note moyenne', s.rating]];
  const next = p.daysUntil === 0 ? `Anniversaire aujourd'hui : ${p.turns} ans.` : p.daysUntil === 1 ? 'Anniversaire demain.' : `Prochain anniversaire dans ${p.daysUntil} jours.`;

  return (
    <article ref={box}>
      <h1>{p.name}</h1>
      <p className="sub">{p.teamName}, {POS[p.pos].toLowerCase()}, {age} ans, né le {fmt.format(new Date(`${p.dob}T12:00:00`))}.</p>
      <p className={p.daysUntil === 0 ? 'hb' : 'sub'}>{next}</p>
      <Health injury={p.injury} />
      {fav === p.id ? (
        <Link to="/favorite" className="btn">Voir mon joueur</Link>
      ) : (
        <button className="btn" onClick={() => {
          saveFavorites({ leagueId: p.leagueId, team: p.teamName, playerId: p.id });
          nav('/favorite', { state: { celebrate: true } });
        }}>
          Choisir comme joueur préféré
        </button>
      )}
      <div className="grid">
        <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <Radar axes={axes} />
      </div>
    </article>
  );
}

import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';
import { useAccent, useLeagues, useStagger } from '../hooks';
import { Avatar } from '../components/Badges';
import Chips from '../components/Chips';
import Icon from '../components/Icons';

const METRICS = { goals: 'Buts', assists: 'Passes', rating: 'Note', minutes: 'Minutes', yellow: 'Jaunes' };
const POSITIONS = { '': 'Tous', GK: 'Gardiens', DF: 'Défenseurs', MF: 'Milieux', FW: 'Attaquants' };

export default function League() {
  const { id } = useParams();
  const league = useLeagues().find((l) => l.id === id);
  const { data: players = [], isLoading } = useQuery({ queryKey: ['players', id], queryFn: () => api.players(id) });
  const [q, setQ] = useState('');
  const [pos, setPos] = useState('');
  const [metric, setMetric] = useState('goals');
  useAccent(league?.hue);

  const rows = useMemo(
    () =>
      players
        .filter((p) => (!pos || p.pos === pos) && p.name.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => b.stats[metric] - a.stats[metric])
        .slice(0, 25),
    [players, q, pos, metric],
  );
  const max = rows[0]?.stats[metric] || 1;
  const ref = useStagger(`${id}${metric}${pos}${isLoading}`);
  const podium = rows.length >= 3 ? [rows[1], rows[0], rows[2]] : [];
  const rest = podium.length ? rows.slice(3) : rows;
  const first = podium.length ? 4 : 1;

  return (
    <section ref={ref}>
      <div className="lhero">
        <Icon name="trophy" size={144} />
        <p className="sub">Meilleurs joueurs</p>
        <h1>{league?.name ?? ''}</h1>
      </div>
      <Chips label="Critère" options={METRICS} value={metric} onChange={setMetric} />
      <Chips label="Poste" options={POSITIONS} value={pos} onChange={setPos} />
      <input className="finder" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrer par nom" aria-label="Filtrer par nom" />
      {isLoading ? (
        <p className="state">Chargement…</p>
      ) : rows.length === 0 ? (
        <p className="state">Aucun joueur ne correspond. Modifiez le nom ou le poste.</p>
      ) : (
        <>
          {podium.length > 0 && (
            <ol className="podium">
              {podium.map((p) => {
                const rank = rows.indexOf(p) + 1;
                return (
                  <li key={p.id} data-in className={`pod r${rank}`}>
                    <Link to={`/player/${p.id}`}>
                      <span className="medal">{rank}</span>
                      <Avatar name={p.name} big />
                      <b className="pn">{p.name}</b>
                      <small>{p.teamName}</small>
                      <strong className="val">{p.stats[metric]}</strong>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
          <ol className="board" start={first}>
            {rest.map((p, i) => (
              <li key={p.id} data-in>
                <Link to={`/player/${p.id}`}>
                  <span className="rank">{i + first}</span>
                  <Avatar name={p.name} />
                  <span className="who">{p.name}<small>{p.teamName}, {p.pos}</small></span>
                  <span className="bar"><i style={{ width: `${(p.stats[metric] / max) * 100}%` }} /></span>
                  <strong className="val">{p.stats[metric]}</strong>
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

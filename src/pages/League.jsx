import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';
import { fold } from '../services/derive';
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

  // Seuls les critères réellement fournis par la source de données sont proposés (ex. pas de « Note » ni de « Jaunes » sans eux).
  const metrics = useMemo(() => {
    const ok = Object.fromEntries(Object.entries(METRICS).filter(([k]) => players.some((p) => p.stats[k] != null)));
    return Object.keys(ok).length ? ok : { goals: METRICS.goals };
  }, [players]);
  const active = metrics[metric] ? metric : Object.keys(metrics)[0];

  const rows = useMemo(
    () =>
      players
        .filter((p) => p.stats[active] != null && (!pos || p.pos === pos) && fold(p.name).includes(fold(q)))
        .sort((a, b) => b.stats[active] - a.stats[active])
        .slice(0, 25),
    [players, q, pos, active],
  );
  const max = rows[0]?.stats[active] || 1;
  const ref = useStagger(`${id}${active}${pos}${isLoading}`);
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
      <Chips label="Critère" options={metrics} value={active} onChange={setMetric} />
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
                      <strong className="val">{p.stats[active]}</strong>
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
                  <span className="who">{p.name}<small>{p.teamName}{p.pos ? `, ${p.pos}` : ''}</small></span>
                  <span className="bar"><i style={{ width: `${(p.stats[active] / max) * 100}%` }} /></span>
                  <strong className="val">{p.stats[active]}</strong>
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

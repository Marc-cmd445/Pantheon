import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';
import { isUpcoming } from '../services/derive';
import { useLive } from '../hooks';
import { Avatar, Crest } from './Badges';

const fmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const when = (n) => (n === 0 ? "Aujourd'hui" : n === 1 ? 'Demain' : `Dans ${n} jours`);

// Colonne de droite sur grand écran : l'essentiel du moment.
export default function Rail() {
  const { data: bd = [] } = useQuery({ queryKey: ['birthdays', 7], queryFn: () => api.birthdays(7) });
  const { data: ms = [] } = useQuery({ queryKey: ['matches', ''], queryFn: () => api.matches('') });
  const live = useLive();
  const next = ms.filter(isUpcoming).slice(0, 4);
  return (
    <aside className="rail" aria-label="En ce moment">
      {live.length > 0 && (
        <section className="card">
          <h2><i className="livedot" />En direct</h2>
          <ul>
            {live.slice(0, 4).map((m) => (
              <li key={m.id}><Link to="/live"><span>{m.home} {m.score[0]} - {m.score[1]} {m.away}{m.minute != null && <small>{m.minute}'</small>}</span></Link></li>
            ))}
          </ul>
        </section>
      )}
      <section className="card">
        <h2>Anniversaires</h2>
        <ul>
          {bd.slice(0, 4).map((p) => (
            <li key={p.id}><Link to={`/player/${p.id}`}><Avatar name={p.name} /><span>{p.name}<small>{when(p.daysUntil)}</small></span></Link></li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2>Prochains matchs</h2>
        <ul>
          {next.map((m) => (
            <li key={m.id}><Crest name={m.home} size={24} /><Crest name={m.away} size={24} /><span>{m.home} contre {m.away}<small>{fmt.format(new Date(m.date))}</small></span></li>
          ))}
        </ul>
      </section>
    </aside>
  );
}

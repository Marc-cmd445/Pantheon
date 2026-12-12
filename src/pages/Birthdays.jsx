import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';
import { useStagger } from '../hooks';
import { Avatar } from '../components/Badges';

const when = (p) => (p.daysUntil === 0 ? `Aujourd'hui, ${p.turns} ans` : p.daysUntil === 1 ? `Demain, ${p.turns} ans` : `Dans ${p.daysUntil} jours, ${p.turns} ans`);

export default function Birthdays() {
  const { data = [], isLoading } = useQuery({ queryKey: ['birthdays', 30], queryFn: () => api.birthdays(30) });
  const [perm, setPerm] = useState(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  const ref = useStagger(data.length);

  return (
    <section ref={ref}>
      <h1>Anniversaires</h1>
      <p className="sub">Joueurs qui fêtent leur anniversaire dans les 30 prochains jours.</p>
      {perm === 'default' && (
        <button className="btn" onClick={async () => setPerm(await Notification.requestPermission())}>
          Activer les notifications du jour
        </button>
      )}
      {perm === 'granted' && <p className="state">Notifications activées : une alerte s'affiche à l'ouverture de l'app chaque jour d'anniversaire.</p>}
      {perm === 'denied' && <p className="state">Notifications bloquées. Autorisez-les dans les réglages du navigateur.</p>}
      {isLoading ? (
        <p className="state">Chargement…</p>
      ) : data.length === 0 ? (
        <p className="state">Aucun anniversaire dans les 30 prochains jours.</p>
      ) : (
        <ul className="births">
          {data.map((p) => (
            <li key={p.id} data-in className={p.daysUntil === 0 ? 'today' : ''}>
              <Link to={`/player/${p.id}`}><Avatar name={p.name} /><span>{p.name}<small>{p.teamName}</small></span></Link>
              <span>{when(p)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

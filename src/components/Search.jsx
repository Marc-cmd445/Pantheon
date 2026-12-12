import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';

export default function Search() {
  const [q, setQ] = useState('');
  const { data = [], isSuccess } = useQuery({ queryKey: ['search', q], queryFn: () => api.search(q), enabled: q.length > 1 });
  return (
    <div className="search">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un joueur" aria-label="Rechercher un joueur" />
      {q.length > 1 && isSuccess && (
        <ul className="results">
          {data.length ? (
            data.map((p) => (
              <li key={p.id}>
                <Link to={`/player/${p.id}`} onClick={() => setQ('')}>{p.name}<small>{p.teamName}</small></Link>
              </li>
            ))
          ) : (
            <li className="empty">Aucun joueur trouvé</li>
          )}
        </ul>
      )}
    </div>
  );
}

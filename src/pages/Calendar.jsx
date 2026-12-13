import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';
import { useLeagues, useStagger } from '../hooks';
import { Crest } from '../components/Badges';
import Chips from '../components/Chips';

const wd = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' });
const long = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const hm = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const key = (d) => new Date(d).toDateString();

export default function Calendar() {
  const [league, setLeague] = useState('');
  const [picked, setPicked] = useState(null);
  const leagues = useLeagues();
  const { data = [], isLoading } = useQuery({ queryKey: ['matches', league], queryFn: () => api.matches(league) });

  // 22 jours : 7 passés, aujourd'hui, 14 à venir.
  const days = useMemo(() => Array.from({ length: 22 }, (_, i) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + i - 7);
    return d;
  }), []);
  const busy = useMemo(() => new Set(data.map((m) => key(m.date))), [data]);
  const day = picked ?? days.slice(7).find((d) => busy.has(key(d))) ?? days[7];
  const list = data.filter((m) => key(m.date) === key(day));
  const byLeague = list.reduce((a, m) => ((a[m.leagueId] ??= []).push(m), a), {});
  const name = (id) => leagues.find((l) => l.id === id);

  const strip = useRef(null);
  useEffect(() => { strip.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [key(day), isLoading]);
  const ref = useStagger(`${league}${key(day)}${isLoading}`);

  return (
    <section ref={ref}>
      <h1>Calendrier</h1>
      <div className="strip" ref={strip} role="group" aria-label="Choisir un jour">
        {days.map((d) => (
          <button key={key(d)} className={`dayp${key(d) === new Date().toDateString() ? ' today' : ''}`} aria-pressed={key(d) === key(day)} onClick={() => setPicked(d)}>
            <small>{wd.format(d)}</small><b>{d.getDate()}</b><i className={busy.has(key(d)) ? 'has' : ''} />
          </button>
        ))}
      </div>
      <Chips label="Ligue" options={{ '': 'Toutes', ...Object.fromEntries(leagues.map((l) => [l.id, l.name])) }} value={league} onChange={setLeague} />
      <h2 className="dayh">{long.format(day)}</h2>
      {isLoading ? (
        <p className="state">Chargement…</p>
      ) : list.length === 0 ? (
        <p className="state">Aucun match ce jour-là. Choisissez un jour marqué d'un point.</p>
      ) : (
        Object.entries(byLeague).map(([id, ms]) => (
          <div key={id} data-in>
            <h3 className="lgh"><i className="ld" style={{ '--h': name(id)?.hue }} />{name(id)?.name}</h3>
            <ul className="matches">
              {ms.map((m) => (
                <li key={m.id} className="match">
                  <div className="tm"><Crest name={m.home} /><span>{m.home}</span></div>
                  <div className="mid">
                    <b className="sc">{m.score ? `${m.score[0]} - ${m.score[1]}` : hm.format(new Date(m.date))}</b>
                    <small>{m.score ? 'Terminé' : m.status === 'LIVE' ? 'En cours' : m.status === 'OFF' ? 'Reporté' : 'À venir'}</small>
                  </div>
                  <div className="tm"><Crest name={m.away} /><span>{m.away}</span></div>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

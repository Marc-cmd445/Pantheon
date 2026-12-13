import { useAuth } from '../auth';
import { useLeagues, useLive, useStagger } from '../hooks';
import { Crest } from '../components/Badges';

function Group({ title, hue, ms }) {
  return (
    <div data-in>
      <h3 className="lgh">{hue != null && <i className="ld" style={{ '--h': hue }} />}{title}</h3>
      <ul className="matches">
        {ms.map((m) => (
          <li key={m.id} className="match">
            <div className="tm"><Crest name={m.home} /><span>{m.home}</span></div>
            <div className="mid">
              <b key={`${m.score[0]}-${m.score[1]}`} className="sc pop">{m.score[0]} - {m.score[1]}</b>
              <small className="min"><i className="livedot" />{m.minute != null ? `${m.minute}'` : 'En cours'}</small>
            </div>
            <div className="tm"><Crest name={m.away} /><span>{m.away}</span></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Live() {
  const leagues = useLeagues();
  const live = useLive();
  const team = useAuth().profile?.favoriteTeam;
  const ref = useStagger(live.length);
  const mine = live.filter((m) => m.home === team || m.away === team);
  const groups = leagues.map((l) => [l, live.filter((m) => m.leagueId === l.id && !mine.includes(m))]).filter(([, ms]) => ms.length);
  return (
    <section ref={ref}>
      <h1>En direct</h1>
      <p className="sub">Les scores se rafraîchissent toutes les 30 secondes.</p>
      {live.length === 0 && <p className="state">Aucun match en cours.</p>}
      {mine.length > 0 && <Group title={`Ton équipe : ${team}`} ms={mine} />}
      {groups.map(([l, ms]) => <Group key={l.id} hue={l.hue} title={l.name} ms={ms} />)}
    </section>
  );
}

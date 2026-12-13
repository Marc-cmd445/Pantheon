import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import gsap from 'gsap';
import { api } from '../services/api';
import { saveFavorites, useAuth } from '../auth';
import { reduced, useAccent, useLeagues, useStagger } from '../hooks';
import { Avatar, Crest } from '../components/Badges';
import Icon from '../components/Icons';
import Pitch from '../components/Pitch';

const TITLES = [
  ['Ton championnat préféré', 'Celui que tu ne rates jamais.'],
  ['Ton équipe', 'Choisis-la dans la liste, ou cherche son nom : elle vient, dans n\'importe quel championnat.'],
  ['Ton meilleur joueur', 'Celui avec qui tu vas vivre chaque match. Cherche-le si tu ne le vois pas.'],
];
const POS = { GK: 'Gardien', DF: 'Défenseur', MF: 'Milieu', FW: 'Attaquant' };

// Parcours d'accueil : championnat, puis équipe, puis joueur. Enregistré dans le profil, puis entrée en scène du joueur.
export default function Welcome() {
  const nav = useNavigate();
  const { user, profile } = useAuth();
  const leagues = useLeagues();
  const [step, setStep] = useState(0);
  const [pick, setPick] = useState({});
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const search = q.trim().length > 1;
  useAccent(leagues.find((l) => l.id === pick.leagueId)?.hue);

  const teams = useQuery({ queryKey: ['teams', pick.leagueId, q], queryFn: () => (search ? api.searchTeams(q.trim()) : api.teams(pick.leagueId)), enabled: step === 1 });
  const squad = useQuery({ queryKey: ['squad', pick.team, q], queryFn: () => (search ? api.search(q.trim()) : api.squad(pick.team)), enabled: step === 2 });
  const list = step === 0 ? leagues : (step === 1 ? teams : squad).data ?? [];
  const ref = useStagger(`${step}${list.length}`);
  const first = (profile?.username || profile?.name || user?.displayName || '').split(' ')[0];

  // Petit « bump » sur la tuile choisie avant de passer à l'étape suivante.
  const choose = (e, next) => {
    if (reduced()) return next();
    gsap.timeline({ onComplete: next })
      .to(e.currentTarget, { scale: 1.08, duration: 0.12, ease: 'power2.out' })
      .to(e.currentTarget, { scale: 1, duration: 0.2, ease: 'back.out(3)' });
  };
  const go = (n) => { setStep(n); setQ(''); };
  const finish = async (p) => {
    setBusy(true);
    setErr('');
    try {
      await saveFavorites(p);
      nav('/favorite', { replace: true, state: p.playerId ? { celebrate: true } : null });
    } catch (e) {
      console.error(e);
      setErr("Enregistrement impossible. Réessaie dans un instant.");
      setBusy(false);
    }
  };

  return (
    <>
      <div className="world" aria-hidden="true">
        <Pitch />
        <i className="beam" style={{ left: '22%', '--r': '16deg' }} /><i className="beam" style={{ left: '78%', '--r': '-16deg' }} />
      </div>
      <section ref={ref}>
        <p className="sub" data-in>Bienvenue{first ? `, ${first}` : ''}. Étape {step + 1} sur 3</p>
        <ol className="steps" aria-hidden="true">{[0, 1, 2].map((i) => <li key={i} className={i <= step ? 'on' : ''} />)}</ol>
        <h1 data-in>{TITLES[step][0]}</h1>
        <p className="sub" data-in>{TITLES[step][1]}</p>
        {step > 0 && (
          <input className="finder" type="search" value={q} onChange={(e) => setQ(e.target.value)}
            placeholder={step === 1 ? 'Chercher une équipe' : 'Chercher un joueur'} aria-label={step === 1 ? 'Chercher une équipe' : 'Chercher un joueur'} />
        )}
        <ul className="picks">
          {step === 0 && leagues.map((l) => (
            <li key={l.id} data-in>
              <button className="card pick" style={{ '--h': l.hue }} onClick={(e) => choose(e, () => { setPick({ leagueId: l.id }); go(1); })}>
                <Icon name="trophy" size={28} /><b>{l.name}</b>
              </button>
            </li>
          ))}
          {step === 1 && list.map((t) => (
            <li key={t.id} data-in>
              <button className="card pick" onClick={(e) => choose(e, () => { setPick({ leagueId: search ? t.leagueId : pick.leagueId, team: t.name }); go(2); })}>
                <Crest name={t.name} size={34} /><b>{t.name}</b>
              </button>
            </li>
          ))}
          {step === 2 && list.map((p) => (
            <li key={p.id} data-in>
              <button className="card pick" disabled={busy} onClick={(e) => choose(e, () => finish({ leagueId: search ? p.leagueId : pick.leagueId, team: p.teamName, playerId: p.id }))}>
                <Avatar name={p.name} /><span><b>{p.name}</b><small>{POS[p.pos] ?? 'Joueur'}{search ? `, ${p.teamName}` : ''}</small></span>
              </button>
            </li>
          ))}
        </ul>
        {step > 0 && !(step === 1 ? teams : squad).isLoading && list.length === 0 && <p className="state">Aucun résultat.</p>}
        {err && <p className="err" role="alert">{err}</p>}
        {step > 0 && (
          <div className="actions">
            <button className="btn ghost" onClick={() => go(step - 1)}>Retour</button>
            <button className="btn ghost" disabled={busy} onClick={() => finish(pick)}>Passer pour l'instant</button>
          </div>
        )}
      </section>
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import gsap from 'gsap';
import { api } from '../services/api';
import { isUpcoming, playerAxes } from '../services/derive';
import { reduced, setFavorite, useAccent, useFavoriteId, useLeagues, useLive, useStagger } from '../hooks';
import Radar from '../components/Radar';
import Health from '../components/Health';
import Pitch from '../components/Pitch';

const POS = { GK: 'Gardien', DF: 'Défenseur', MF: 'Milieu', FW: 'Attaquant' };
const COUNTERS = [['goals', 'Buts'], ['assists', 'Passes décisives'], ['minutes', 'Minutes'], ['apps', 'Matchs'], ['yellow', 'Cartons jaunes'], ['rating', 'Note moyenne', 1]];
const dateFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

// Entrée en scène : terrain tracé, projecteurs, nom qui jaillit, onde de choc, étincelles, puis iris vers la page.
function Intro({ p, onDone }) {
  const el = useRef(null);
  const tl = useRef(null);

  useEffect(() => {
    if (reduced()) return onDone();
    document.body.style.overflow = 'hidden';
    const skip = () => tl.current?.timeScale(4);
    const onKey = (e) => e.key === 'Escape' && skip();
    window.addEventListener('keydown', onKey);
    const ctx = gsap.context(() => {
      gsap.set('.beam', { xPercent: -50 });
      const t = (tl.current = gsap.timeline({ onComplete: onDone }));
      t.to('.pitch *', { strokeDashoffset: 0, duration: 1.4, stagger: 0.12, ease: 'power2.inOut' })
        .fromTo('.beam', { opacity: 0, rotation: (i) => (i ? 40 : -40) }, { opacity: 1, rotation: (i) => (i ? -14 : 14), duration: 2.4, ease: 'sine.inOut' }, 0.2)
        .from('.kick', { opacity: 0, y: 12, duration: 0.6 }, 0.9)
        .from('.ltr', { yPercent: 120, rotate: 8, opacity: 0, duration: 0.7, stagger: 0.045, ease: 'back.out(1.8)' }, 1.1)
        .to('.name', { scale: 1.12, duration: 2.4, ease: 'none' }, 1.1)
        .fromTo('.ring', { scale: 0, opacity: 0.9 }, { scale: 5, opacity: 0, duration: 1.2, ease: 'power2.out' }, 1.9)
        .fromTo('.flash', { opacity: 0.7 }, { opacity: 0, duration: 0.5 }, 1.9)
        .fromTo('.spark', { x: 0, y: 0, opacity: 1, scale: 1 }, {
          x: () => Math.cos(Math.random() * 6.283) * gsap.utils.random(160, 560),
          y: () => Math.sin(Math.random() * 6.283) * gsap.utils.random(120, 420),
          scale: () => gsap.utils.random(0.4, 2.2), opacity: 0, duration: () => gsap.utils.random(1, 1.9), ease: 'power3.out',
        }, 1.9)
        .from('.team', { opacity: 0, y: 14, duration: 0.6 }, 2.3)
        .addLabel('iris', 3.6)
        .to(el.current, { clipPath: 'circle(0% at 50% 50%)', duration: 0.9, ease: 'power4.inOut' }, 'iris');
    }, el);
    return () => { ctx.revert(); window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, []);

  return (
    <div className="intro" ref={el} onClick={() => tl.current?.timeScale(4)} aria-hidden="true">
      <Pitch />
      <i className="beam" style={{ left: '28%' }} /><i className="beam" style={{ left: '72%' }} />
      <i className="ring" /><i className="flash" />
      {Array.from({ length: 70 }, (_, i) => <i key={i} className="spark" />)}
      <div className="stage">
        <p className="kick">Il entre au Panthéon</p>
        <h1 className="name">
          {[...p.name].map((c, i) => <span key={i} className="lw"><span className="ltr">{c === ' ' ? '\u00A0' : c}</span></span>)}
        </h1>
        <p className="team">{p.teamName}</p>
      </div>
      <small className="skip">Touchez pour passer</small>
    </div>
  );
}

function Counter({ to, dec = 0, label, go }) {
  const el = useRef(null);
  useEffect(() => {
    if (!go) return;
    const o = { v: reduced() ? to : 0 };
    const set = () => (el.current.textContent = o.v.toFixed(dec));
    set();
    const t = gsap.to(o, { v: to, duration: 1.8, ease: 'power3.out', onUpdate: set });
    return () => t.kill();
  }, [go, to, dec]);
  return <div data-in><dt>{label}</dt><dd ref={el}>0</dd></div>;
}

function Form({ form }) {
  const w = 36, h = 120;
  return (
    <svg viewBox={`0 0 ${form.length * w} ${h + 22}`} className="form" role="img" aria-label="Notes sur les 8 derniers matchs, un point blanc indique un but">
      {form.map((m, i) => {
        const bh = (m.rating / 10) * h;
        return (
          <g key={i} transform={`translate(${i * w + 6} 0)`}>
            <rect className="fbar" x="0" y={h - bh} width="24" height={bh} rx="4" />
            {m.goals > 0 && <circle className="fgoal" cx="12" cy={h - bh - 9} r="4" />}
            <text className="radar-label" x="12" y={h + 15} textAnchor="middle">{m.rating}</text>
          </g>
        );
      })}
    </svg>
  );
}

export default function Favorite() {
  const id = useFavoriteId();
  const nav = useNavigate();
  const { state } = useLocation();
  const leagues = useLeagues();
  const live = useLive();
  const { data: p } = useQuery({ queryKey: ['player', id], queryFn: () => api.player(id), enabled: !!id });
  const { data: matches = [] } = useQuery({ queryKey: ['matches', ''], queryFn: () => api.matches('') });
  const [intro, setIntro] = useState(Boolean(state?.celebrate));
  const ref = useStagger(`${id}${intro}`);
  useAccent(leagues.find((l) => l.id === p?.leagueId)?.hue);

  useEffect(() => {
    if (intro || !p || reduced()) return;
    const ctx = gsap.context(() => gsap.from('.fbar', { scaleY: 0, transformOrigin: '50% 100%', stagger: 0.06, duration: 0.8, ease: 'back.out(1.4)', delay: 0.3 }), ref);
    return () => ctx.revert();
  }, [intro, p]);

  if (!id) return <p className="state">Aucun joueur préféré pour l'instant. <Link to="/welcome">Choisir mon joueur</Link></p>;
  if (!p) return <p className="state">Chargement…</p>;

  const s = p.stats;
  const onAir = live.find((m) => m.home === p.teamName || m.away === p.teamName);
  const [first, ...rest] = p.name.split(' ');
  const upcoming = matches.filter((m) => isUpcoming(m) && (m.home === p.teamName || m.away === p.teamName)).slice(0, 3);
  // Selon la source de données, certaines statistiques (minutes, cartons, note, forme, santé) n'existent pas : on les masque, on ne les invente pas.
  const counters = COUNTERS.filter(([k]) => s[k] != null);
  const axes = playerAxes(s);
  const tilt = (e) => {
    if (reduced()) return;
    const r = e.currentTarget.getBoundingClientRect();
    gsap.to('.big', { rotationY: ((e.clientX - r.left) / r.width - 0.5) * 10, rotationX: -((e.clientY - r.top) / r.height - 0.5) * 8, transformPerspective: 800, duration: 0.5, ease: 'power2.out' });
  };

  return (
    <>
      <div className="stage-bg" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => <i key={i} className="mote" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${-((i * 1.7) % 14)}s`, animationDuration: `${10 + (i % 5) * 3}s` }} />)}
      </div>
      {intro && <Intro p={p} onDone={() => { setIntro(false); nav('.', { replace: true, state: null }); }} />}
      <article ref={ref}>
        <div onMouseMove={tilt} onMouseLeave={() => gsap.to('.big', { rotationX: 0, rotationY: 0, duration: 0.6 })}>
          <p className="sub" data-in>{p.teamName}, {(POS[p.pos] ?? 'Joueur').toLowerCase()}</p>
          <h1 className="big" data-in><span className="first">{first}</span> <span className="last">{rest.join(' ')}</span></h1>
        </div>
        {p.injury !== undefined && <div data-in><Health injury={p.injury} /></div>}
        {onAir && (
          <Link to="/live" className="livebar" data-in>
            <i className="livedot" />EN DIRECT{onAir.minute != null ? ` ${onAir.minute}'` : ''} : {onAir.home} {onAir.score[0]} - {onAir.score[1]} {onAir.away}
          </Link>
        )}
        {counters.length > 0 ? (
          <dl className="meter">
            {counters.map(([k, label, dec]) => <Counter key={k} go={!intro} to={s[k]} dec={dec} label={label} />)}
          </dl>
        ) : (
          <p className="sub" data-in>Statistiques détaillées indisponibles pour ce joueur.</p>
        )}
        {(axes.length > 0 || p.form) && (
          <div className="duo" data-in>
            {axes.length > 0 && <Radar axes={axes} />}
            {p.form && (
              <div>
                <h2>Forme sur 8 matchs</h2>
                <Form form={p.form} />
                <p className="sub">Note de chaque match. Un point blanc marque un but.</p>
              </div>
            )}
          </div>
        )}
        <section data-in>
          <h2>Prochains matchs de {p.teamName}</h2>
          {upcoming.length === 0 ? <p className="sub">Aucun match programmé.</p> : (
            <ul className="next">
              {upcoming.map((m) => <li key={m.id}><span>{m.home} contre {m.away}</span><small>{dateFmt.format(new Date(m.date))}</small></li>)}
            </ul>
          )}
          {p.daysUntil != null && (
            <p className={p.daysUntil === 0 ? 'hb' : 'sub'}>
              {p.daysUntil === 0 ? `C'est son anniversaire aujourd'hui : ${p.turns} ans.` : `Anniversaire dans ${p.daysUntil} jours (${p.turns} ans).`}
            </p>
          )}
        </section>
        <div className="actions" data-in>
          <button className="btn" onClick={() => setIntro(true)}>Revoir l'entrée</button>
          <Link className="btn ghost" to="/welcome">Changer de joueur</Link>
          <button className="btn ghost" onClick={() => setFavorite(null)}>Retirer</button>
        </div>
      </article>
    </>
  );
}

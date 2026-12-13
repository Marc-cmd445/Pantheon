import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import gsap from 'gsap';
import { logout, useAuth } from '../auth';
import { reduced, useBirthdayAlerts, useDataStatus, useLeagues, useLive, useSpotlight } from '../hooks';
import { Avatar } from './Badges';
import Icon from './Icons';
import Logo from './Logo';
import Rail from './Rail';
import Search from './Search';

const NAV = [['/favorite', 'star', 'Mon joueur'], ['/live', 'live', 'En direct'], ['/calendar', 'calendar', 'Calendrier'], ['/birthdays', 'gift', 'Anniversaires'], ['/invite', 'userPlus', 'Inviter des proches']];

const SOURCES = { 'football-data': 'football-data.org', 'api-football': 'API-Football' };
const footnote = ({ demo, providers }) =>
  demo
    ? 'Données de démonstration : clubs et joueurs fictifs.'
    : `Données : ${(providers.length ? providers : Object.keys(SOURCES)).map((p) => SOURCES[p] ?? p).join(' et ')}. Les scores peuvent avoir quelques minutes de retard.`;

const Brand = ({ cls = '' }) => (
  <Link to="/" className={`brand ${cls}`}><Logo size={30} /><span>Panthéon</span></Link>
);

// Coque minimale (connexion, parcours d'accueil) : pas de menus tant que l'utilisateur n'est pas entré.
export function Bare({ children }) {
  useSpotlight();
  return (
    <div className="bare">
      <header className="bare-top"><Brand /></header>
      <main>{children}</main>
    </div>
  );
}

// Même contenu pour la colonne fixe (ordinateur) et le tiroir (mobile, tablette).
function Menu({ leagues, user, name, onClose }) {
  return (
    <div className="menu">
      <div className="menu-head" data-in>
        <Brand />
        {onClose && <button className="icon-btn" onClick={onClose} aria-label="Fermer le menu"><Icon name="close" /></button>}
      </div>
      {user ? (
        <div className="me" data-in>
          <Avatar name={name || user.email || 'Supporter'} />
          <span><b>{name || 'Supporter'}</b><small>{user.email}</small></span>
        </div>
      ) : (
        <Link className="btn" to="/login" data-in>Connexion ou création de compte</Link>
      )}
      {NAV.map(([to, icon, label]) => <NavLink key={to} to={to} data-in><Icon name={icon} size={20} />{label}</NavLink>)}
      <h3 data-in>Ligues</h3>
      {leagues.map((l) => <NavLink key={l.id} to={`/league/${l.id}`} data-in><i className="ld" style={{ '--h': l.hue }} />{l.name}</NavLink>)}
      {user && <button className="mi" onClick={logout} data-in><Icon name="logout" size={20} />Déconnexion</button>}
    </div>
  );
}

export default function Layout({ children }) {
  const leagues = useLeagues();
  const today = useBirthdayAlerts();
  useSpotlight();
  const live = useLive();
  const { user, profile } = useAuth();
  const data = useDataStatus();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState(false);

  useEffect(() => { setOpen(false); setFind(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    if (!reduced()) gsap.from('.drawer [data-in]', { x: 24, opacity: 0, duration: 0.4, stagger: 0.035, ease: 'power2.out', delay: 0.12, clearProps: 'all' });
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const on = (p) => (pathname.startsWith(p) ? ' on' : '');
  const name = profile?.username || user?.displayName; // le pseudo unique, sinon le nom du compte
  const initial = (name || user?.email || '?')[0].toUpperCase();

  return (
    <div className={`shell${open ? ' open-drawer' : ''}`}>
      <aside className="side"><Menu leagues={leagues} user={user} name={name} /></aside>
      <div className="col">
        <header className="topbar">
          <Brand cls="only-small" />
          <div className={`find${find ? ' open' : ''}`}><Search /></div>
          <div className="acts">
            <button className="icon-btn only-small" onClick={() => setFind(!find)} aria-label="Rechercher" aria-expanded={find}><Icon name="search" /></button>
            <Link className="icon-btn" to="/birthdays" aria-label="Anniversaires du jour">
              <Icon name="bell" />{today.length > 0 && <b className="dot">{today.length}</b>}
            </Link>
            {user ? <button className="avatar" onClick={() => setOpen(true)} aria-label="Ouvrir le menu">{initial}</button> : <Link className="pill" to="/login">Connexion</Link>}
          </div>
        </header>
        <main>
          {data.error && <p className="banner" role="status">Les données sportives sont momentanément indisponibles. Nouvelle tentative automatique.</p>}
          {children}
        </main>
        <footer className="foot">{footnote(data)}</footer>
      </div>
      <Rail />
      <nav className="tabs" aria-label="Navigation principale">
        <Link className={`tab${on('/league')}`} to={`/league/${profile?.favoriteLeagueId ?? 'PL'}`}><Icon name="home" /><span>Ligues</span></Link>
        <Link className={`tab${on('/calendar')}`} to="/calendar"><Icon name="calendar" /><span>Calendrier</span></Link>
        <Link className={`tab hero${on('/favorite')}`} to="/favorite"><span className="orb"><Icon name="star" size={26} /></span><span>Mon joueur</span></Link>
        <Link className={`tab${on('/live')}`} to="/live">
          <span className="ic"><Icon name="live" />{live.length > 0 && <b className="dot">{live.length}</b>}</span><span>Direct</span>
        </Link>
        <button className="tab" onClick={() => setOpen(true)} aria-expanded={open}><Icon name="menu" /><span>Menu</span></button>
      </nav>
      <div className="scrim" onClick={() => setOpen(false)} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Menu" inert={!open}>
        <Menu leagues={leagues} user={user} name={name} onClose={() => setOpen(false)} />
      </aside>
    </div>
  );
}

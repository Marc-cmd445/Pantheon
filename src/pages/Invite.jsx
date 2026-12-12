import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../services/firebase';
import { useAuth } from '../auth';

const MSG = 'Rejoins-moi sur Panthéon : suis ton joueur préféré et vis chaque match avec lui.';

export default function Invite() {
  const { user } = useAuth();
  const [friends, setFriends] = useState([]);
  const [copied, setCopied] = useState(false);
  useEffect(
    () => onSnapshot(collection(db, 'users', user.uid, 'referrals'), (s) => setFriends(s.docs.map((d) => d.data().name)), console.error),
    [user.uid],
  );
  // Le lien utilise le domaine courant : il suit le site s'il change d'hébergeur.
  const link = `${window.location.origin}/?ref=${user.uid}`;
  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <section>
      <h1>Invite tes proches</h1>
      <p className="sub">Chacun crée son compte et choisit son joueur. Ce lien est personnel.</p>
      <input className="link" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Ton lien d'invitation" />
      <div className="actions">
        <button className="btn" onClick={copy}>{copied ? 'Lien copié' : 'Copier le lien'}</button>
        <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(`${MSG} ${link}`)}`} target="_blank" rel="noreferrer">WhatsApp</a>
        {typeof navigator.share === 'function' && (
          <button className="btn ghost" onClick={() => navigator.share({ title: 'Panthéon', text: MSG, url: link }).catch(() => {})}>Partager…</button>
        )}
      </div>
      <h2 className="dayh">Arrivés grâce à toi : {friends.length}</h2>
      <ul className="next">{friends.map((n, i) => <li key={i}>{n}</li>)}</ul>
    </section>
  );
}

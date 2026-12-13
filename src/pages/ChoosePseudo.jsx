import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { firebaseReady } from '../services/firebase';
import { useStagger } from '../hooks';
import Logo from '../components/Logo';
import Pitch from '../components/Pitch';
import PseudoField from '../components/PseudoField';
import { DbUnavailable, claimPseudo, logout, useAuth } from '../auth';
import { suggestPseudo } from '../username';

const MESSAGES = {
  'pseudo/taken': 'Ce pseudo vient d\'être pris. Choisis-en un autre.',
  'pseudo/already-set': 'Ton pseudo est déjà choisi.',
  'permission-denied': 'Enregistrement refusé. Réessaie ; si cela continue, déconnecte-toi puis reconnecte-toi.',
  unavailable: 'Service momentanément indisponible. Réessaie dans un instant.',
};

// Étape obligatoire : tout compte a un pseudo unique. Arrivent ici les comptes Google, les anciens comptes sans pseudo,
// et les inscriptions dont le pseudo a été pris entre-temps.
export default function ChoosePseudo() {
  const { user, profile, loading, dbError } = useAuth();
  const { state } = useLocation();
  const nav = useNavigate();
  const [typed, setValue] = useState(null); // null = rien tapé : on propose un pseudo tiré du nom du compte (ex. Google)
  const value = typed ?? suggestPseudo(user?.displayName);
  const [status, setStatus] = useState('idle');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useStagger(Boolean(user));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await claimPseudo(value);
      nav(state?.from ?? '/', { replace: true });
    } catch (x) {
      if (!MESSAGES[x.code] && x.code !== 'pseudo/invalid') console.error(x);
      setErr(MESSAGES[x.code] ?? (x.code === 'pseudo/invalid' ? x.message : 'Enregistrement impossible. Réessaie dans un instant.'));
      setBusy(false);
    }
  };

  if (!firebaseReady) return <Navigate to="/" replace />;
  if (loading) return <p className="state">Chargement…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.emailVerified) return <Navigate to="/verify-email" replace />;
  if (dbError) return <DbUnavailable code={dbError} />;
  if (profile?.usernameKey) return <Navigate to={state?.from ?? '/'} replace />;

  return (
    <>
      <div className="world" aria-hidden="true">
        <Pitch />
        <i className="beam" style={{ left: '22%', '--r': '16deg' }} /><i className="beam" style={{ left: '78%', '--r': '-16deg' }} />
      </div>
      <section ref={ref}>
        <div className="hero-logo" data-in><Logo size={72} /></div>
        <h1 data-in>Choisis ton pseudo</h1>
        <p className="sub" data-in>C'est le nom que verront tes proches. Il est unique et ne pourra plus être changé.</p>
        <form className="auth card" onSubmit={submit} data-in>
          <PseudoField value={value} onChange={setValue} onState={setStatus} disabled={busy} autoFocus />
          <button className="btn" disabled={busy || status === 'invalid' || status === 'taken' || status === 'idle'}>Valider mon pseudo</button>
        </form>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="link-btn" onClick={logout}>Utiliser un autre compte</button>
      </section>
    </>
  );
}

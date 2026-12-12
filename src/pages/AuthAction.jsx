import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { applyActionCode, checkActionCode, confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { auth, firebaseReady } from '../services/firebase';
import { useStagger } from '../hooks';
import Logo from '../components/Logo';
import Pitch from '../components/Pitch';
import { MIN_PW, passwordProblems, useAuth } from '../auth';

// Page ouverte par les liens des e-mails Firebase : vérification d'adresse, nouveau mot de passe, annulation d'un changement d'e-mail.
// À renseigner dans la console : Authentication, Modèles, « Personnaliser l'URL d'action » → https://<votre-site>/auth/action
const read = () => {
  const q = new URLSearchParams(window.location.search);
  return { mode: q.get('mode'), code: q.get('oobCode') };
};

export default function AuthAction() {
  const nav = useNavigate();
  const { refresh } = useAuth();
  const [{ mode, code }] = useState(read);
  const [status, setStatus] = useState('loading'); // loading | done | form | reset-done | error
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const ref = useStagger(status);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // Le code est à usage unique : on le retire de la barre d'adresse (historique, copier-coller).
    window.history.replaceState(null, '', window.location.pathname);
    if (!firebaseReady || !code) return setStatus('error');
    (async () => {
      try {
        await auth.authStateReady();
        if (mode === 'verifyEmail') {
          await applyActionCode(auth, code);
          await refresh().catch(() => {}); // si la personne est connectée sur cet appareil, son compte passe en « vérifié »
          setStatus('done');
        } else if (mode === 'recoverEmail') {
          const info = await checkActionCode(auth, code);
          await applyActionCode(auth, code);
          setEmail(info.data.email ?? '');
          setStatus('done');
        } else if (mode === 'resetPassword') {
          setEmail(await verifyPasswordResetCode(auth, code));
          setStatus('form');
        } else {
          setStatus('error');
        }
      } catch (e) {
        console.error(e);
        setStatus('error');
      }
    })();
  }, [mode, code, refresh]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const missing = await passwordProblems(pw);
      if (missing.length) { setErr(`Le mot de passe doit contenir : ${missing.join(', ')}.`); return; }
      await confirmPasswordReset(auth, code, pw);
      setStatus('reset-done');
    } catch (x) {
      console.error(x);
      setErr(['auth/weak-password', 'auth/password-does-not-meet-requirements'].includes(x.code)
        ? 'Le mot de passe ne respecte pas les exigences de sécurité.'
        : 'Ce lien a expiré ou a déjà été utilisé. Refais une demande depuis la page de connexion.');
    } finally {
      setBusy(false);
    }
  };

  const toApp = () => nav(auth.currentUser?.emailVerified ? '/' : '/login', { replace: true });
  const recover = mode === 'recoverEmail';

  return (
    <>
      <div className="world" aria-hidden="true">
        <Pitch />
        <i className="beam" style={{ left: '22%', '--r': '16deg' }} /><i className="beam" style={{ left: '78%', '--r': '-16deg' }} />
      </div>
      <section ref={ref}>
        <div className="hero-logo" data-in><Logo size={72} /></div>
        {status === 'loading' && <p className="state" data-in>Vérification du lien…</p>}
        {status === 'done' && (
          <>
            <h1 data-in>{recover ? 'Adresse e-mail restaurée' : 'E-mail confirmé'}</h1>
            <p className="sub" data-in>
              {recover
                ? `Ton adresse est de nouveau ${email}. Si ce changement n'était pas de toi, change aussi ton mot de passe.`
                : 'Ton compte est activé. Bienvenue dans Panthéon.'}
            </p>
            <div className="actions" data-in><button className="btn" onClick={toApp}>{auth?.currentUser?.emailVerified ? 'Continuer' : 'Se connecter'}</button></div>
          </>
        )}
        {status === 'form' && (
          <>
            <h1 data-in>Nouveau mot de passe</h1>
            <p className="sub" data-in>Compte : <b>{email}</b></p>
            <form className="auth card" onSubmit={submit} data-in>
              <input required type="password" minLength={MIN_PW} placeholder="Nouveau mot de passe" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
              <small className="sub">Au moins {MIN_PW} caractères, avec une majuscule, une minuscule et un chiffre.</small>
              <button className="btn" disabled={busy}>Enregistrer</button>
            </form>
            {err && <p className="err" role="alert">{err}</p>}
          </>
        )}
        {status === 'reset-done' && (
          <>
            <h1 data-in>Mot de passe modifié</h1>
            <p className="sub" data-in>Tu peux maintenant te connecter avec ton nouveau mot de passe.</p>
            <div className="actions" data-in><button className="btn" onClick={() => nav('/login', { replace: true })}>Se connecter</button></div>
          </>
        )}
        {status === 'error' && (
          <>
            <h1 data-in>Lien invalide ou expiré</h1>
            <p className="sub" data-in>Ce lien a déjà été utilisé ou n'est plus valable. Connecte-toi : on pourra t'en renvoyer un nouveau.</p>
            <div className="actions" data-in><button className="btn" onClick={() => nav('/login', { replace: true })}>Retour à la connexion</button></div>
          </>
        )}
      </section>
    </>
  );
}

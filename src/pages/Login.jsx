import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { firebaseReady } from '../services/firebase';
import { useStagger } from '../hooks';
import Logo from '../components/Logo';
import Pitch from '../components/Pitch';
import PseudoField from '../components/PseudoField';
import { MIN_PW, hasInvite, passwordProblems, resetPassword, signInEmail, signInGoogle, signUpEmail, useAuth } from '../auth';

const MESSAGES = {
  'auth/invalid-credential': 'E-mail ou mot de passe incorrect.',
  'auth/email-already-in-use': 'Un compte existe déjà avec cet e-mail. Connecte-toi, ou utilise « Mot de passe oublié » si tu ne te souviens plus du mot de passe.',
  'auth/account-exists-with-different-credential': 'Un compte existe déjà avec cet e-mail. Connecte-toi avec la méthode utilisée à la création.',
  'pseudo/taken': 'Ce pseudo est déjà pris. Choisis-en un autre.',
  'pseudo/unavailable': 'Impossible de vérifier le pseudo pour le moment. Réessaie dans un instant.',
  'permission-denied': "Accès refusé par la base de données : les règles Firestore sont-elles déployées ? (firebase deploy --only firestore:rules)",
  'auth/weak-password': 'Mot de passe trop faible.',
  'auth/password-does-not-meet-requirements': 'Le mot de passe ne respecte pas les exigences de sécurité.',
  'auth/invalid-email': 'Adresse e-mail invalide.',
  'auth/too-many-requests': 'Trop de tentatives. Réessaie dans quelques minutes.',
  'auth/user-disabled': 'Ce compte a été désactivé.',
  'auth/popup-blocked': 'Le navigateur a bloqué la fenêtre Google. Autorise-la puis réessaie.',
  'auth/network-request-failed': 'Réseau indisponible. Réessaie.',
  // Messages de mise en place (à retirer ou à rendre génériques avant la mise en ligne).
  'auth/operation-not-allowed': "Cette méthode de connexion n'est pas activée dans Firebase.",
  'auth/configuration-not-found': "Authentication n'est pas démarré dans Firebase : ouvrez Authentication et cliquez sur Commencer.",
  'auth/unauthorized-domain': "Ce domaine n'est pas autorisé dans Firebase (Authentication, Paramètres).",
  'auth/invalid-api-key': 'Clé API Firebase invalide : vérifiez les variables VITE_FIREBASE_*.',
};
const TITLES = { in: 'Connexion', up: 'Créer ton compte', reset: 'Mot de passe oublié' };
const IGNORED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'];
// Erreurs qui ne révèlent rien sur l'existence d'un compte : seules celles-ci sont montrées pour « mot de passe oublié ».
const RESET_SHOWN = ['auth/invalid-email', 'auth/too-many-requests', 'auth/network-request-failed'];

export default function Login() {
  const { user } = useAuth();
  const { state } = useLocation();
  const nav = useNavigate();
  const [mode, setMode] = useState(hasInvite() ? 'up' : 'in');
  const [f, setF] = useState({ name: '', email: '', pw: '' });
  const [pseudo, setPseudo] = useState('idle');
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useStagger(mode);
  const set = (k) => (e) => { const v = e.target.value; setF((cur) => ({ ...cur, [k]: v })); };
  const switchTo = (m) => { setMode(m); setErr(''); setInfo(''); };

  const after = () => nav(state?.from ?? '/', { replace: true });
  const run = async (fn) => {
    setBusy(true);
    setErr('');
    setInfo('');
    try { await fn(); }
    catch (e) {
      if (IGNORED.includes(e.code)) return;
      if (!MESSAGES[e.code] && !String(e.code).startsWith('pseudo/')) console.error(e);
      setErr(MESSAGES[e.code] ?? e.message);
    }
    finally { setBusy(false); }
  };

  const submit = (e) => {
    e.preventDefault();
    const email = f.email.trim();
    run(async () => {
      if (mode === 'reset') {
        await resetPassword(email).catch((x) => { if (RESET_SHOWN.includes(x.code)) throw x; });
        setInfo("Si un compte existe pour cette adresse, un e-mail pour choisir un nouveau mot de passe vient d'être envoyé.");
        return;
      }
      if (mode === 'in') {
        await signInEmail(email, f.pw);
        return after();
      }
      const missing = await passwordProblems(f.pw);
      if (missing.length) { setErr(`Le mot de passe doit contenir : ${missing.join(', ')}.`); return; }
      const sendError = await signUpEmail(f.name, email, f.pw);
      nav('/verify-email', { replace: true, state: { sendError } });
    });
  };

  if (user && !busy) return <Navigate to={state?.from ?? '/'} replace />;
  return (
    <>
      <div className="world" aria-hidden="true">
        <Pitch />
        <i className="beam" style={{ left: '22%', '--r': '16deg' }} /><i className="beam" style={{ left: '78%', '--r': '-16deg' }} />
      </div>
    <section ref={ref}>
      <div className="hero-logo" data-in><Logo size={84} /></div>
      <h1 data-in>{TITLES[mode]}</h1>
      <p className="sub" data-in>
        {mode === 'reset'
          ? "Entre ton adresse e-mail : on t'envoie un lien pour choisir un nouveau mot de passe."
          : "Un compte est nécessaire pour entrer dans Panthéon : ton championnat, ton équipe et ton joueur t'y attendent."}
      </p>
      {!firebaseReady && <p className="err">Firebase n'est pas configuré : renseignez les variables VITE_FIREBASE_* (voir .env.example).</p>}
      <div className="auth card" data-in>
        {mode !== 'reset' && (
          <button className="btn" disabled={busy || !firebaseReady} onClick={() => run(async () => { await signInGoogle(); after(); })}>Continuer avec Google</button>
        )}
        <form className="auth" onSubmit={submit}>
          {mode === 'up' && <PseudoField value={f.name} onChange={(name) => setF((cur) => ({ ...cur, name }))} onState={setPseudo} disabled={busy} />}
          <input required type="email" placeholder="E-mail" value={f.email} onChange={set('email')} autoComplete="email" />
          {mode !== 'reset' && (
            <input required type="password" minLength={mode === 'up' ? MIN_PW : undefined} placeholder="Mot de passe" value={f.pw} onChange={set('pw')} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
          )}
          {mode === 'up' && <small className="sub">Au moins {MIN_PW} caractères, avec une majuscule, une minuscule et un chiffre.</small>}
          <button className="btn" disabled={busy || !firebaseReady || (mode === 'up' && (pseudo === 'invalid' || pseudo === 'taken'))}>
            {mode === 'in' ? 'Se connecter' : mode === 'up' ? 'Créer mon compte' : 'Envoyer le lien'}
          </button>
        </form>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      {info && <p className="good" role="status">{info}</p>}
      {mode === 'in' && <button className="link-btn" onClick={() => switchTo('reset')}>Mot de passe oublié ?</button>}
      <br />
      <button className="link-btn" onClick={() => switchTo(mode === 'in' ? 'up' : 'in')}>
        {mode === 'in' ? 'Pas encore de compte ? Créer un compte' : mode === 'up' ? 'Déjà un compte ? Se connecter' : 'Retour à la connexion'}
      </button>
    </section>
    </>
  );
}

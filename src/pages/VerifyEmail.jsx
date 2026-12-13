import { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { firebaseReady } from '../services/firebase';
import { useStagger } from '../hooks';
import Logo from '../components/Logo';
import Pitch from '../components/Pitch';
import { logout, sendVerification, useAuth } from '../auth';

const SEND_ERRORS = {
  'auth/too-many-requests': 'Trop de demandes. Attends quelques minutes avant de renvoyer l\'e-mail.',
  'auth/network-request-failed': "Réseau indisponible : l'e-mail n'est pas parti. Clique sur « Renvoyer l'e-mail ».",
  'auth/unauthorized-continue-uri': "Domaine non autorisé dans Firebase (Authentication, Paramètres, Domaines autorisés).",
};
const COOLDOWN = 60; // secondes entre deux envois (Firebase limite aussi de son côté)

// Page d'attente après l'inscription : le compte n'entre dans l'app qu'une fois l'e-mail confirmé.
export default function VerifyEmail() {
  const { user, loading, refresh } = useAuth();
  const sendError = useLocation().state?.sendError; // code d'erreur si l'envoi à l'inscription a échoué
  const [left, setLeft] = useState(sendError ? 0 : 30); // sinon l'e-mail vient juste de partir
  const [msg, setMsg] = useState(sendError ? { ok: false, text: SEND_ERRORS[sendError] ?? `L'e-mail n'a pas pu être envoyé (${sendError}). Clique sur « Renvoyer l'e-mail ».` } : null);
  const [busy, setBusy] = useState(false);
  const ref = useStagger(Boolean(user));

  const check = useCallback(async (manual) => {
    try {
      const ok = await refresh();
      if (!ok && manual) setMsg({ ok: false, text: "Pas encore confirmé. Ouvre le lien reçu par e-mail, puis reviens ici." });
    } catch (e) {
      console.error(e);
      if (manual) setMsg({ ok: false, text: 'Vérification impossible. Réessaie dans un instant.' });
    }
  }, [refresh]);

  // Compte à rebours du bouton « Renvoyer ».
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  // Quand on revient sur l'onglet après avoir cliqué sur le lien, on revérifie tout seul.
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && check(false);
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => { window.removeEventListener('focus', back); document.removeEventListener('visibilitychange', back); };
  }, [check]);

  const resend = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await sendVerification();
      setLeft(COOLDOWN);
      setMsg({ ok: true, text: `E-mail renvoyé à ${user.email}.` });
    } catch (e) {
      console.error(e);
      setMsg({ ok: false, text: SEND_ERRORS[e.code] ?? `Envoi impossible (${e.code ?? 'erreur inconnue'}). Réessaie dans un instant.` });
    } finally {
      setBusy(false);
    }
  };

  if (!firebaseReady) return <Navigate to="/" replace />;
  if (loading) return <p className="state">Chargement…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.emailVerified) return <Navigate to="/" replace />;

  return (
    <>
      <div className="world" aria-hidden="true">
        <Pitch />
        <i className="beam" style={{ left: '22%', '--r': '16deg' }} /><i className="beam" style={{ left: '78%', '--r': '-16deg' }} />
      </div>
      <section ref={ref}>
        <div className="hero-logo" data-in><Logo size={72} /></div>
        <h1 data-in>Vérifie ton e-mail</h1>
        <p className="sub" data-in>{sendError ? 'Le lien de confirmation doit être envoyé à' : 'Nous avons envoyé un lien de confirmation à'} <b>{user.email}</b>. Ouvre-le pour activer ton compte, puis reviens ici.</p>
        <div className="auth card" data-in>
          <button className="btn" onClick={() => check(true)}>J'ai confirmé mon e-mail</button>
          <button className="btn ghost" disabled={busy || left > 0} onClick={resend}>
            {left > 0 ? `Renvoyer l'e-mail (${left} s)` : "Renvoyer l'e-mail"}
          </button>
        </div>
        {msg && <p className={msg.ok ? 'good' : 'err'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
        <p className="sub" data-in>Rien reçu ? Regarde dans les courriers indésirables.</p>
        <button className="link-btn" onClick={logout}>Utiliser une autre adresse</button>
      </section>
    </>
  );
}

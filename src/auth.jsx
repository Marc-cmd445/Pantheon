import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import {
  GoogleAuthProvider, createUserWithEmailAndPassword, onAuthStateChanged, sendEmailVerification,
  sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile, validatePassword,
} from 'firebase/auth';
import { deleteField, doc, getDoc, onSnapshot, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { auth, db, firebaseReady } from './services/firebase';
import { checkPseudo } from './username';

// Longueur minimale côté interface. La vraie règle est la politique de mot de passe de la console Firebase (appliquée par le serveur).
export const MIN_PW = 10;

// localStorage peut être indisponible (navigation privée, stockage bloqué) : l'invitation est un bonus, jamais une cause d'échec.
const ls = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignoré */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* ignoré */ } },
};
const fail = (code, message) => Object.assign(new Error(message), { code });

// Lien d'invitation : /?ref=<uid>. On retient l'invitant jusqu'à la création du compte (même format que dans firestore.rules).
const INVITER = /^[A-Za-z0-9]{20,40}$/;
const storedInviter = () => { const v = ls.get('ref'); return v && INVITER.test(v) ? v : null; };
const invitedRef = new URLSearchParams(window.location.search).get('ref');
if (invitedRef && INVITER.test(invitedRef)) ls.set('ref', invitedRef);
export const hasInvite = () => Boolean(storedInviter());

const Ctx = createContext({ user: null, profile: null, loading: false, dbError: null, refresh: async () => false });
export const useAuth = () => useContext(Ctx);
export const useFavoriteId = () => useAuth().profile?.favoritePlayerId ?? null;

// Le pseudo est-il libre ? Lecture publique d'un seul document (voir firestore.rules) : possible avant même d'avoir un compte.
// Lance une erreur quand la vérification est impossible (réseau, règles non déployées).
export async function isPseudoFree(key) {
  return !(await getDoc(doc(db, 'usernames', key))).exists();
}

// Réserve un pseudo pour le compte connecté et crée (ou complète) son profil, en UNE écriture atomique : tout passe ou rien.
// L'unicité est garantie par les règles Firestore (créer deux fois le même document est refusé, même simultanément), pas par ce code.
export async function claimPseudo(raw) {
  const user = auth.currentUser;
  const p = checkPseudo(raw);
  if (!p.ok) throw fail('pseudo/invalid', p.error);
  const me = doc(db, 'users', user.uid);
  const claim = doc(db, 'usernames', p.key);
  const profile = await getDoc(me);
  const current = profile.data();
  if (current?.usernameKey) {
    if (current.usernameKey === p.key) return p.display;
    throw fail('pseudo/already-set', 'Ton pseudo est déjà choisi.');
  }
  const inviter = storedInviter();
  const invitedBy = inviter && inviter !== user.uid ? inviter : null;
  const fields = { username: p.display, usernameKey: p.key, name: p.display };
  const batch = writeBatch(db);
  batch.set(claim, { at: serverTimestamp() }); // aucun identifiant de compte dans la réservation (elle est lisible par tous)
  if (profile.exists()) batch.update(me, fields); // ancien profil sans pseudo : on le complète
  else batch.set(me, { ...fields, createdAt: serverTimestamp(), invitedBy });
  try {
    await batch.commit();
  } catch (e) {
    if (e.code !== 'permission-denied') throw e;
    // Refus. Deux demandes simultanées (ex. première connexion + page /pseudo) : la première a gagné, le profil porte déjà ce pseudo.
    if ((await getDoc(me).catch(() => null))?.data()?.usernameKey === p.key) return p.display;
    // Sinon, le plus souvent : pseudo pris entre la vérification et l'envoi.
    if ((await getDoc(claim).catch(() => null))?.exists()) throw fail('pseudo/taken', 'Ce pseudo est déjà pris.');
    throw e; // règles non déployées, ou jeton pas à jour
  }
  if (!profile.exists() && invitedBy) await creditReferral(user.uid, invitedBy, p.display);
  else ls.del('ref');
  return p.display;
}

// Parrainage : écriture à part, jamais bloquante (le compte existe déjà). Panne passagère : on garde l'invitation pour la prochaine
// connexion (voir bootstrap). Refus définitif (parrain inconnu, déjà crédité) : inutile de réessayer.
async function creditReferral(uid, inviter, name) {
  try {
    await setDoc(doc(db, 'users', inviter, 'referrals', uid), { name, at: serverTimestamp() });
    ls.del('ref');
  } catch (e) {
    if (e.code === 'permission-denied') ls.del('ref');
  }
}

// Premier passage après vérification de l'e-mail. Inscription par mot de passe : le pseudo choisi dans le formulaire (gardé dans
// displayName) est réservé ici. Compte Google, ancien profil ou pseudo pris entre-temps : on laisse la page /pseudo faire choisir.
async function bootstrap(user) {
  const snap = await getDoc(doc(db, 'users', user.uid));
  if (snap.exists()) {
    // Profil déjà là : on termine seulement un parrainage resté en attente (panne au moment de l'inscription).
    const { invitedBy, username } = snap.data();
    if (invitedBy && username && storedInviter() === invitedBy) await creditReferral(user.uid, invitedBy, username);
    return;
  }
  if (!user.providerData.every((p) => p.providerId === 'password')) return;
  if (!checkPseudo(user.displayName).ok) return;
  await claimPseudo(user.displayName).catch((e) => { if (e.code !== 'pseudo/taken') console.error(e); });
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!firebaseReady);
  const [profile, setProfile] = useState(null);
  const [booted, setBooted] = useState(false);
  const [dbError, setDbError] = useState(null); // code d'erreur Firestore quand le profil est illisible (réseau, base non créée, règles)
  const [, setRev] = useState(0);

  useEffect(() => {
    if (!firebaseReady) return;
    return onAuthStateChanged(auth, (u) => { setUser(u); setReady(true); });
  }, []);

  // Le profil n'est créé et lu qu'une fois l'e-mail vérifié (les comptes Google le sont d'office).
  const verified = Boolean(user?.emailVerified);
  useEffect(() => {
    setProfile(null);
    setBooted(false);
    setDbError(null);
    if (!user || !verified) return;
    let live = true;
    bootstrap(user).catch(console.error).finally(() => { if (live) setBooted(true); });
    const off = onSnapshot(
      doc(db, 'users', user.uid),
      (s) => { setDbError(null); setProfile(s.data() ?? {}); },
      // Profil illisible ≠ profil absent : on ne renvoie pas vers /pseudo, on signale que la base est injoignable.
      (e) => { console.error(e); setDbError(e.code || 'unknown'); setProfile({}); },
    );
    return () => { live = false; off(); };
  }, [user?.uid, verified]);

  // Après un clic sur le lien reçu par e-mail : recharge le compte et renouvelle le jeton (il porte email_verified, utile aux règles).
  const refresh = useCallback(async () => {
    const u = auth?.currentUser;
    if (!u) return false;
    await u.reload();
    if (!u.emailVerified) return false;
    await u.getIdToken(true);
    setRev((n) => n + 1);
    return true;
  }, []);

  // « booted » : on attend la fin du premier passage, sinon on afficherait /pseudo une fraction de seconde avant la création du profil.
  const loading = !ready || (Boolean(user) && verified && (profile === null || !booted));
  return <Ctx.Provider value={{ user, profile, loading, dbError, refresh }}>{children}</Ctx.Provider>;
}

// Affiché quand Firestore est injoignable : mieux qu'une redirection trompeuse vers /pseudo.
export function DbUnavailable({ code }) {
  return (
    <section>
      <h1>Base de données injoignable</h1>
      <p className="sub">Impossible de joindre Firestore pour le moment{code ? ` (${code})` : ''}. Vérifie ta connexion, désactive un éventuel bloqueur de publicité ou VPN, puis réessaie.</p>
      <div className="actions"><button className="btn" onClick={() => window.location.reload()}>Réessayer</button></div>
      <button className="link-btn" onClick={logout}>Se déconnecter</button>
    </section>
  );
}

// Compte obligatoire pour tout le site : e-mail vérifié, pseudo choisi (/pseudo), puis parcours d'accueil (/welcome).
// Sans configuration Firebase le garde est désactivé : on peut développer sans compte.
export function RequireAuth({ children, onboarding = false }) {
  const { user, profile, loading, dbError } = useAuth();
  const loc = useLocation();
  if (!firebaseReady) return children;
  if (loading) return <p className="state">Chargement…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (!user.emailVerified) return <Navigate to="/verify-email" replace />;
  if (dbError) return <DbUnavailable code={dbError} />;
  if (!profile?.usernameKey) return <Navigate to="/pseudo" replace state={{ from: loc.pathname }} />;
  const done = Boolean(profile?.onboarded || profile?.favoritePlayerId);
  return done || onboarding ? children : <Navigate to="/welcome" replace />;
}

// Problèmes du mot de passe, en français (liste vide = conforme). Reprend la politique de la console quand elle est lisible.
export async function passwordProblems(pw) {
  const s = await validatePassword(auth, pw).catch(() => null);
  const min = Math.max(MIN_PW, s?.passwordPolicy?.customStrengthOptions?.minPasswordLength ?? 0);
  const out = [];
  if (pw.length < min) out.push(`au moins ${min} caractères`);
  if (!/[a-z]/.test(pw)) out.push('une minuscule');
  if (!/[A-Z]/.test(pw)) out.push('une majuscule');
  if (!/[0-9]/.test(pw)) out.push('un chiffre');
  if (s?.containsNonAlphanumericCharacter === false) out.push('un caractère spécial');
  return out;
}

export const signInGoogle = () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
};
export const signInEmail = (email, pw) => signInWithEmailAndPassword(auth, email, pw);
// Inscription (renvoie le code d'erreur d'envoi de l'e-mail, ou null s'il est parti) : le pseudo est contrôlé AVANT de créer le compte (pas de compte inutile pour un pseudo pris). Il est mémorisé dans
// displayName, puis réservé pour de bon quand l'e-mail est vérifié (bootstrap) : la réservation exige un compte vérifié.
export const signUpEmail = async (name, email, pw) => {
  const p = checkPseudo(name);
  if (!p.ok) throw fail('pseudo/invalid', p.error);
  let free;
  try {
    free = await isPseudoFree(p.key);
  } catch (e) {
    throw e.code === 'permission-denied' ? e : fail('pseudo/unavailable', 'Impossible de vérifier le pseudo pour le moment. Réessaie.');
  }
  if (!free) throw fail('pseudo/taken', 'Ce pseudo est déjà pris.');
  const { user } = await createUserWithEmailAndPassword(auth, email, pw);
  await updateProfile(user, { displayName: p.display }).catch(console.error);
  // Si l'envoi échoue, le compte existe quand même : /verify-email affiche l'erreur et permet de renvoyer le message.
  return sendEmailVerification(user).then(() => null, (e) => { console.error(e); return e.code || 'unknown'; });
};
export const sendVerification = () => sendEmailVerification(auth.currentUser);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);
export const logout = () => signOut(auth);
export const setFavorite = (id) =>
  setDoc(doc(db, 'users', auth.currentUser.uid), { favoritePlayerId: id ?? deleteField() }, { merge: true });
// Championnat, équipe et joueur préférés (seuls les champs fournis sont modifiés).
export const saveFavorites = ({ leagueId, team, playerId }) => {
  const data = { onboarded: true };
  if (leagueId) data.favoriteLeagueId = leagueId;
  if (team) data.favoriteTeam = team;
  if (playerId) data.favoritePlayerId = playerId;
  return setDoc(doc(db, 'users', auth.currentUser.uid), data, { merge: true });
};

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import {
  GoogleAuthProvider, createUserWithEmailAndPassword, onAuthStateChanged, sendEmailVerification,
  sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile, validatePassword,
} from 'firebase/auth';
import { deleteField, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, firebaseReady } from './services/firebase';

// Longueur minimale côté interface. La vraie règle est la politique de mot de passe de la console Firebase (appliquée par le serveur).
export const MIN_PW = 10;

// Lien d'invitation : /?ref=<uid>. On retient l'invitant jusqu'à la création du compte.
const invitedRef = new URLSearchParams(window.location.search).get('ref');
if (invitedRef && /^[A-Za-z0-9]{20,40}$/.test(invitedRef)) localStorage.setItem('ref', invitedRef);

const Ctx = createContext({ user: null, profile: null, loading: false, refresh: async () => false });
export const useAuth = () => useContext(Ctx);
export const useFavoriteId = () => useAuth().profile?.favoritePlayerId ?? null;

// Premier passage (après vérification de l'e-mail) : crée le profil et crédite la personne qui a invité.
async function bootstrap(user) {
  const me = doc(db, 'users', user.uid);
  if ((await getDoc(me)).data()?.createdAt) return;
  const name = user.displayName || user.email?.split('@')[0] || 'Supporter';
  const inviter = localStorage.getItem('ref');
  const invitedBy = inviter && inviter !== user.uid ? inviter : null;
  await setDoc(me, { name, createdAt: serverTimestamp(), invitedBy }, { merge: true });
  if (invitedBy) await setDoc(doc(db, 'users', invitedBy, 'referrals', user.uid), { name, at: serverTimestamp() }).catch(() => {});
  localStorage.removeItem('ref');
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!firebaseReady);
  const [profile, setProfile] = useState(null);
  const [, setRev] = useState(0);

  useEffect(() => {
    if (!firebaseReady) return;
    return onAuthStateChanged(auth, (u) => { setUser(u); setReady(true); });
  }, []);

  // Le profil n'est créé et lu qu'une fois l'e-mail vérifié (les comptes Google le sont d'office).
  const verified = Boolean(user?.emailVerified);
  useEffect(() => {
    setProfile(null);
    if (!user || !verified) return;
    bootstrap(user).catch(console.error);
    return onSnapshot(
      doc(db, 'users', user.uid),
      (s) => setProfile(s.data() ?? {}),
      (e) => { console.error(e); setProfile({}); },
    );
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

  const loading = !ready || (Boolean(user) && verified && profile === null);
  return <Ctx.Provider value={{ user, profile, loading, refresh }}>{children}</Ctx.Provider>;
}

// Compte obligatoire pour tout le site, avec e-mail vérifié. Tant que le parcours d'accueil (/welcome) n'est pas fait, on y est renvoyé.
// Sans configuration Firebase le garde est désactivé : on peut développer sans compte.
export function RequireAuth({ children, onboarding = false }) {
  const { user, profile, loading } = useAuth();
  const loc = useLocation();
  if (!firebaseReady) return children;
  if (loading) return <p className="state">Chargement…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (!user.emailVerified) return <Navigate to="/verify-email" replace />;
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
export const signUpEmail = async (name, email, pw) => {
  const { user } = await createUserWithEmailAndPassword(auth, email, pw);
  await updateProfile(user, { displayName: name.trim().slice(0, 40) }).catch(console.error);
  // Si l'envoi échoue, le compte existe quand même : /verify-email permet de renvoyer le message.
  await sendEmailVerification(user).catch(console.error);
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

import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const env = import.meta.env;

// Sans configuration, le site reste consultable : seuls les comptes sont désactivés.
export const firebaseReady = Boolean(env.VITE_FIREBASE_API_KEY);

const app = firebaseReady
  ? initializeApp({
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    })
  : null;

export const auth = app && getAuth(app);
// E-mails de Firebase (vérification, mot de passe oublié) en français.
if (auth) auth.languageCode = 'fr';
export const db = app && getFirestore(app);

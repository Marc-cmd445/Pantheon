import { initializeApp } from 'firebase/app';
import { ReCaptchaV3Provider, initializeAppCheck } from 'firebase/app-check';
import { getAuth } from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';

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

// App Check (facultatif) : prouve à Firebase que les requêtes viennent bien de ce site et pas d'un script. À activer avec
// VITE_APPCHECK_SITE_KEY (clé reCAPTCHA v3), puis « Appliquer » dans la console quand le trafic légitime est validé.
// Doit être initialisé avant le premier appel Auth/Firestore. En développement, VITE_APPCHECK_DEBUG_TOKEN (ou « true »)
// évite reCAPTCHA : le jeton de débogage s'enregistre dans la console, App Check, Applications, Gérer les jetons de débogage.
if (app && env.VITE_APPCHECK_SITE_KEY) {
  if (env.DEV && env.VITE_APPCHECK_DEBUG_TOKEN) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = env.VITE_APPCHECK_DEBUG_TOKEN === 'true' ? true : env.VITE_APPCHECK_DEBUG_TOKEN;
  }
  initializeAppCheck(app, { provider: new ReCaptchaV3Provider(env.VITE_APPCHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
}

export const auth = app && getAuth(app);
// E-mails de Firebase (vérification, mot de passe oublié) en français.
if (auth) auth.languageCode = 'fr';
// Détection automatique du long polling : certains réseaux, VPN, antivirus et bloqueurs de publicité coupent le flux WebChannel
// de Firestore, ce qui donne l'erreur « unavailable » (« service momentanément indisponible »). Le long polling passe partout.
export const db = app && initializeFirestore(app, { experimentalAutoDetectLongPolling: true });

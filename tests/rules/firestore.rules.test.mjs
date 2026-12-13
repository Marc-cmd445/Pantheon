// Tests des règles Firestore, exécutés contre l'émulateur : npm run test:rules (Java requis, voir README).
// ⚠ Écrits sans pouvoir être lancés là où le projet a été préparé (l'émulateur n'était pas téléchargeable) : premier passage à faire.
// Un refus d'écriture peut aussi venir d'une règle qui plante : d'où les « témoins » (une écriture voisine qui doit réussir).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

// Identifiants de 28 caractères alphanumériques, comme ceux de Firebase.
const ALICE = 'alice'.padEnd(28, 'x');
const BOB = 'bob'.padEnd(28, 'y');
const EVE = 'eve'.padEnd(28, 'z');
const GHOST = 'ghost'.padEnd(28, 'q'); // n'a pas de profil

let env;
let contexts;
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-pantheon', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
after(() => env.cleanup());
beforeEach(async () => {
  contexts = new Map();
  await env.clearFirestore();
});

// Une seule instance Firestore par compte et par test : un lot d'écritures et ses références doivent venir de la même.
const as = (uid, verified = true) => {
  const k = `${uid}:${verified}`;
  if (!contexts.has(k)) contexts.set(k, env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: verified }).firestore());
  return contexts.get(k);
};
const anon = () => {
  if (!contexts.has('anon')) contexts.set('anon', env.unauthenticatedContext().firestore());
  return contexts.get('anon');
};

// Inscription complète : réservation du pseudo + profil, en une écriture groupée (comme claimPseudo dans src/auth.jsx).
function signup(db, uid, pseudo, { profile = {}, claim = {} } = {}) {
  const key = pseudo.toLowerCase();
  const b = writeBatch(db);
  b.set(doc(db, 'usernames', key), { at: serverTimestamp(), ...claim });
  b.set(doc(db, 'users', uid), { username: pseudo, usernameKey: key, name: pseudo, createdAt: serverTimestamp(), invitedBy: null, ...profile });
  return b.commit();
}
const seed = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));

describe('pseudos', () => {
  it('un compte vérifié réserve un pseudo et crée son profil', async () => {
    await assertSucceeds(signup(as(ALICE), ALICE, 'Alice_99'));
    await assertSucceeds(getDoc(doc(as(ALICE), 'users', ALICE)));
  });

  it('bornes du format : 3 caractères, 20 caractères, ponctuation autorisée', async () => {
    await assertSucceeds(signup(as(ALICE), ALICE, 'abc'));
    await assertSucceeds(signup(as(BOB), BOB, 'a'.repeat(20)));
    await assertSucceeds(signup(as(EVE), EVE, 'a.b-c_d'));
  });

  it('un compte non vérifié ou un visiteur ne peut rien réserver (témoin : le compte vérifié réussit)', async () => {
    await assertFails(signup(as(ALICE, false), ALICE, 'Alice_99'));
    await assertFails(signup(anon(), ALICE, 'Alice_99'));
    await assertSucceeds(signup(as(ALICE), ALICE, 'Alice_99'));
  });

  it('le même pseudo, même avec une autre casse, est refusé à la deuxième personne', async () => {
    await assertSucceeds(signup(as(ALICE), ALICE, 'Neo'));
    await assertFails(signup(as(BOB), BOB, 'NEO'));
    await assertFails(signup(as(BOB), BOB, 'neo'));
    await assertSucceeds(signup(as(BOB), BOB, 'Neo2')); // témoin : un autre pseudo passe
  });

  it('deux demandes simultanées pour le même pseudo : une seule réussit', async () => {
    const r = await Promise.allSettled([signup(as(ALICE), ALICE, 'Neo'), signup(as(BOB), BOB, 'NEO')]);
    assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
  });

  it('pseudos invalides ou réservés refusés', async () => {
    for (const p of ['ab', 'a'.repeat(21), 'Zoé', 'two words', '_start', 'Admin', 'support', 'Pantheon', 'le_pantheon_fr']) {
      await assertFails(signup(as(ALICE), ALICE, p));
    }
    await assertSucceeds(signup(as(ALICE), ALICE, 'Alice_99')); // témoin
  });

  it('la réservation ne contient que sa date (aucun identifiant de compte)', async () => {
    await assertFails(signup(as(ALICE), ALICE, 'Alice_99', { claim: { uid: ALICE } }));
    await assertSucceeds(signup(as(ALICE), ALICE, 'Alice_99'));
    await assertFails(signup(as(BOB), BOB, 'Bob_01', { claim: { at: new Date() } })); // date fournie par le client
  });

  it('on ne peut pas réserver un autre pseudo que celui de son profil', async () => {
    const db = as(EVE);
    const b = writeBatch(db);
    b.set(doc(db, 'usernames', 'victime'), { at: serverTimestamp() });
    b.set(doc(db, 'users', EVE), { username: 'Eve_01', usernameKey: 'eve_01', name: 'Eve_01', createdAt: serverTimestamp(), invitedBy: null });
    await assertFails(b.commit());
  });

  it('un compte ne peut avoir qu\'un seul pseudo', async () => {
    await assertSucceeds(signup(as(ALICE), ALICE, 'Alice_99'));
    const db = as(ALICE);
    // Réservation seule : le profil ne porte pas ce pseudo.
    const only = writeBatch(db);
    only.set(doc(db, 'usernames', 'autre'), { at: serverTimestamp() });
    await assertFails(only.commit());
    // Réservation + changement du pseudo du profil.
    const swap = writeBatch(db);
    swap.set(doc(db, 'usernames', 'autre'), { at: serverTimestamp() });
    swap.update(doc(db, 'users', ALICE), { username: 'Autre', usernameKey: 'autre', name: 'Autre' });
    await assertFails(swap.commit());
  });

  it('réserver sans profil correspondant, ou créer un profil sans réserver, est refusé', async () => {
    await assertFails(setDoc(doc(as(ALICE), 'usernames', 'orphelin'), { at: serverTimestamp() }));
    await assertFails(setDoc(doc(as(ALICE), 'users', ALICE), { username: 'Pirate', usernameKey: 'pirate', name: 'Pirate', createdAt: serverTimestamp(), invitedBy: null }));
  });

  it('un pseudo est lisible individuellement par tous, mais non listable', async () => {
    await assertSucceeds(signup(as(ALICE), ALICE, 'Alice_99'));
    await assertSucceeds(getDoc(doc(anon(), 'usernames', 'alice_99')));
    const snap = await getDoc(doc(anon(), 'usernames', 'alice_99'));
    assert.equal(snap.exists(), true);
    assert.equal(snap.data().uid, undefined);
    await assertFails(getDocs(collection(anon(), 'usernames')));
    await assertFails(getDocs(collection(as(ALICE), 'usernames')));
  });

  it('un pseudo ne se modifie ni ne se supprime', async () => {
    await assertSucceeds(signup(as(ALICE), ALICE, 'Alice_99'));
    await assertFails(setDoc(doc(as(ALICE), 'usernames', 'alice_99'), { at: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as(ALICE), 'usernames', 'alice_99')));
  });
});

describe('profils', () => {
  beforeEach(() => signup(as(ALICE), ALICE, 'Alice_99'));

  it('lisible seulement par son propriétaire, jamais en liste', async () => {
    await assertSucceeds(getDoc(doc(as(ALICE), 'users', ALICE)));
    await assertFails(getDoc(doc(as(BOB), 'users', ALICE)));
    await assertFails(getDoc(doc(anon(), 'users', ALICE)));
    await assertFails(getDocs(collection(as(ALICE), 'users')));
  });

  it('création : champs exacts, parrain valide, date serveur', async () => {
    await assertSucceeds(signup(as(BOB), BOB, 'Bob_01', { profile: { invitedBy: ALICE } })); // témoin
    await assertFails(signup(as(EVE), EVE, 'Eve_01', { profile: { admin: true } }));
    await assertFails(signup(as(EVE), EVE, 'Eve_01', { profile: { invitedBy: EVE } }));
    await assertFails(signup(as(EVE), EVE, 'Eve_01', { profile: { invitedBy: 'court' } }));
    await assertFails(signup(as(EVE), EVE, 'Eve_01', { profile: { invitedBy: 'x'.repeat(41) } }));
    await assertFails(signup(as(EVE), EVE, 'Eve_01', { profile: { invitedBy: 12345 } }));
    await assertFails(signup(as(EVE), EVE, 'Eve_01', { profile: { createdAt: new Date() } }));
    await assertFails(signup(as(EVE), EVE, 'Eve_01', { profile: { usernameKey: 'Eve_01' } })); // clé non minuscule
    await assertFails(signup(as(EVE), EVE, 'Eve_01', { profile: { name: 'Autre' } }));
    await assertFails(signup(as(EVE), EVE, 'Eve_01', { profile: { username: 'Eve_02' } })); // incohérent avec la clé
    // invitedBy absent
    const db = as(EVE);
    const b = writeBatch(db);
    b.set(doc(db, 'usernames', 'eve_01'), { at: serverTimestamp() });
    b.set(doc(db, 'users', EVE), { username: 'Eve_01', usernameKey: 'eve_01', name: 'Eve_01', createdAt: serverTimestamp() });
    await assertFails(b.commit());
  });

  it('favoris modifiables, avec validation (témoin : une valeur valide passe)', async () => {
    const me = doc(as(ALICE), 'users', ALICE);
    await assertSucceeds(setDoc(me, { favoriteLeagueId: 'PL', favoriteTeam: 'Arsenal FC', favoritePlayerId: 'fd-10', onboarded: true }, { merge: true }));
    await assertFails(setDoc(me, { favoriteLeagueId: 'XX' }, { merge: true }));
    await assertFails(setDoc(me, { favoritePlayerId: 12 }, { merge: true }));
    await assertFails(setDoc(me, { favoritePlayerId: 'x'.repeat(65) }, { merge: true }));
    await assertFails(setDoc(me, { favoriteTeam: 'x'.repeat(101) }, { merge: true }));
    await assertFails(setDoc(me, { onboarded: 'oui' }, { merge: true }));
  });

  it('retirer le joueur préféré (setFavorite(null)) est accepté', async () => {
    const me = doc(as(ALICE), 'users', ALICE);
    await assertSucceeds(setDoc(me, { favoritePlayerId: 'fd-10' }, { merge: true }));
    await assertSucceeds(setDoc(me, { favoritePlayerId: deleteField() }, { merge: true }));
  });

  it('pseudo, date de création et parrain sont figés, y compris par suppression du champ', async () => {
    const me = doc(as(ALICE), 'users', ALICE);
    await assertFails(updateDoc(me, { username: 'Autre' }));
    await assertFails(updateDoc(me, { usernameKey: 'autre', username: 'Autre', name: 'Autre' }));
    await assertFails(updateDoc(me, { createdAt: serverTimestamp() }));
    await assertFails(updateDoc(me, { invitedBy: BOB }));
    await assertFails(updateDoc(me, { role: 'admin' }));
    for (const f of ['usernameKey', 'username', 'name', 'createdAt', 'invitedBy']) await assertFails(updateDoc(me, { [f]: deleteField() }));
  });

  it('modifier un profil qui n\'existe pas (écriture fusionnée) est refusé', async () => {
    await assertFails(setDoc(doc(as(BOB), 'users', BOB), { onboarded: true }, { merge: true }));
  });

  it('un profil ne se supprime pas', async () => {
    await assertFails(deleteDoc(doc(as(ALICE), 'users', ALICE)));
  });

  it('un compte non vérifié ne lit ni n\'écrit rien', async () => {
    await assertFails(getDoc(doc(as(ALICE, false), 'users', ALICE)));
    await assertFails(setDoc(doc(as(ALICE, false), 'users', ALICE), { onboarded: true }, { merge: true }));
  });
});

describe('anciens profils sans pseudo', () => {
  beforeEach(() => seed((db) => setDoc(doc(db, 'users', BOB), { name: 'Bob', createdAt: new Date(), invitedBy: null })));

  const migrate = (db, uid, pseudo) => {
    const b = writeBatch(db);
    b.set(doc(db, 'usernames', pseudo.toLowerCase()), { at: serverTimestamp() });
    b.update(doc(db, 'users', uid), { username: pseudo, usernameKey: pseudo.toLowerCase(), name: pseudo });
    return b.commit();
  };

  it('peuvent recevoir un pseudo, une seule fois', async () => {
    await assertSucceeds(migrate(as(BOB), BOB, 'Bob_01'));
    await assertFails(migrate(as(BOB), BOB, 'Bob_02'));
    await assertFails(updateDoc(doc(as(BOB), 'users', BOB), { username: 'Bob_02', usernameKey: 'bob_02', name: 'Bob_02' }));
  });

  it('ne peuvent pas prendre un pseudo déjà pris', async () => {
    await seed((db) => setDoc(doc(db, 'usernames', 'bob_01'), { at: new Date() }));
    await assertFails(migrate(as(BOB), BOB, 'Bob_01'));
    await assertSucceeds(migrate(as(BOB), BOB, 'Bob_02')); // témoin
  });

  it('ne peuvent pas s\'attribuer un pseudo sans le réserver', async () => {
    await assertFails(updateDoc(doc(as(BOB), 'users', BOB), { username: 'Bob_01', usernameKey: 'bob_01', name: 'Bob_01' }));
  });

  it('une vieille valeur hors format ne bloque ni la migration ni les modifications suivantes', async () => {
    await seed((db) => setDoc(doc(db, 'users', BOB), { favoriteLeagueId: 'ZZ' }, { merge: true }));
    await assertSucceeds(migrate(as(BOB), BOB, 'Bob_01'));
    await assertSucceeds(updateDoc(doc(as(BOB), 'users', BOB), { favoriteTeam: 'Arsenal FC' }));
    await assertFails(updateDoc(doc(as(BOB), 'users', BOB), { favoriteLeagueId: 'YY' })); // mais une nouvelle valeur doit être valide
  });
});

describe('parrainage', () => {
  beforeEach(() => signup(as(ALICE), ALICE, 'Alice_99'));
  const referral = (db, inviter, uid, data) => setDoc(doc(db, 'users', inviter, 'referrals', uid), data);

  it('le filleul s\'enregistre chez son parrain, qui peut le lire', async () => {
    await assertSucceeds(signup(as(BOB), BOB, 'Bob_01', { profile: { invitedBy: ALICE } }));
    await assertSucceeds(referral(as(BOB), ALICE, BOB, { name: 'Bob_01', at: serverTimestamp() }));
    await assertSucceeds(getDocs(collection(as(ALICE), 'users', ALICE, 'referrals')));
    await assertFails(getDocs(collection(as(EVE), 'users', ALICE, 'referrals')));
    await assertFails(getDocs(collectionGroup(as(ALICE), 'referrals')));
  });

  it('refusé : sans parrain dans le profil, faux nom, champ en trop, date client, compte non vérifié', async () => {
    await assertSucceeds(signup(as(BOB), BOB, 'Bob_01'));
    await assertFails(referral(as(BOB), ALICE, BOB, { name: 'Bob_01', at: serverTimestamp() })); // profil sans parrain
    await assertSucceeds(signup(as(EVE), EVE, 'Eve_01', { profile: { invitedBy: ALICE } }));
    await assertFails(referral(as(EVE), ALICE, EVE, { name: 'Autre', at: serverTimestamp() }));
    await assertFails(referral(as(EVE), ALICE, EVE, { name: 'Eve_01', at: serverTimestamp(), extra: 1 }));
    await assertFails(referral(as(EVE), ALICE, EVE, { name: 'Eve_01', at: new Date() }));
    await assertFails(referral(as(EVE, false), ALICE, EVE, { name: 'Eve_01', at: serverTimestamp() }));
    await assertSucceeds(referral(as(EVE), ALICE, EVE, { name: 'Eve_01', at: serverTimestamp() })); // témoin
  });

  it('personne ne crée un parrainage pour un autre, ni chez un autre parrain', async () => {
    await assertSucceeds(signup(as(BOB), BOB, 'Bob_01', { profile: { invitedBy: ALICE } }));
    await assertSucceeds(signup(as(EVE), EVE, 'Eve_01'));
    await assertFails(referral(as(EVE), ALICE, BOB, { name: 'Bob_01', at: serverTimestamp() })); // pour un autre
    await assertFails(referral(as(BOB), EVE, BOB, { name: 'Bob_01', at: serverTimestamp() })); // chez un autre parrain
  });

  it('parrain inconnu, doublon et suppression refusés', async () => {
    await assertSucceeds(signup(as(BOB), BOB, 'Bob_01', { profile: { invitedBy: GHOST } }));
    await assertFails(referral(as(BOB), GHOST, BOB, { name: 'Bob_01', at: serverTimestamp() }));
    await assertSucceeds(signup(as(EVE), EVE, 'Eve_01', { profile: { invitedBy: ALICE } }));
    await assertSucceeds(referral(as(EVE), ALICE, EVE, { name: 'Eve_01', at: serverTimestamp() }));
    await assertFails(referral(as(EVE), ALICE, EVE, { name: 'Eve_01', at: serverTimestamp() })); // 2e écriture = modification
    await assertFails(deleteDoc(doc(as(EVE), 'users', ALICE, 'referrals', EVE)));
    await assertFails(deleteDoc(doc(as(ALICE), 'users', ALICE, 'referrals', EVE)));
  });
});

describe('le reste est interdit', () => {
  it('collections inconnues et jetons (non utilisés)', async () => {
    await assertSucceeds(signup(as(ALICE), ALICE, 'Alice_99')); // témoin : le compte est en règle
    await assertFails(setDoc(doc(as(ALICE), 'autre', 'x'), { a: 1 }));
    await assertFails(getDoc(doc(as(ALICE), 'autre', 'x')));
    await assertFails(setDoc(doc(as(ALICE), 'users', ALICE, 'tokens', 't1'), { at: serverTimestamp() }));
    await assertFails(getDoc(doc(as(ALICE), 'users', ALICE, 'tokens', 't1')));
  });
});

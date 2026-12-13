import test from 'node:test';
import assert from 'node:assert/strict';
import { RESERVED, checkPseudo, isReserved, suggestPseudo } from './username.js';

test('pseudo valide : la clé est en minuscules, l\'affichage garde la casse', () => {
  const c = checkPseudo('  Neo_99  ');
  assert.deepEqual(c, { ok: true, display: 'Neo_99', key: 'neo_99', error: '' });
});

test('« Neo » et « NEO » donnent la même clé (donc le même pseudo)', () => {
  assert.equal(checkPseudo('Neo').key, checkPseudo('NEO').key);
});

test('refuse vide, trop court, trop long', () => {
  assert.equal(checkPseudo('').ok, false);
  assert.equal(checkPseudo(null).ok, false);
  assert.match(checkPseudo('ab').error, /Au moins 3/);
  assert.equal(checkPseudo('a'.repeat(20)).ok, true);
  assert.match(checkPseudo('a'.repeat(21)).error, /20 caractères/);
});

test('refuse accents, espaces, emoji et lettres d\'autres alphabets (usurpation)', () => {
  for (const p of ['Zoé', 'jean dupont', 'sam😀', 'аdmin' /* a cyrillique */, 'ｆｕｌｌ', 'tab\tz']) {
    assert.equal(checkPseudo(p).ok, false, p);
  }
});

test('doit commencer par une lettre ou un chiffre', () => {
  for (const p of ['_neo', '.neo', '-neo']) assert.match(checkPseudo(p).error, /Commence/);
  assert.equal(checkPseudo('9neo').ok, true);
});

test('pseudos réservés, quelle que soit la casse, et tout ce qui contient « pantheon »', () => {
  for (const r of RESERVED) assert.equal(checkPseudo(r.toUpperCase()).ok, false, r);
  assert.equal(checkPseudo('Pantheon').ok, false);
  assert.equal(checkPseudo('le_pantheon_fr').ok, false);
  assert.equal(checkPseudo('administrator2').ok, true); // seul le nom exact est réservé
  assert.equal(isReserved('pantheon'), true);
});

test('la clé respecte exactement le format des règles Firestore', () => {
  const rule = /^[a-z0-9][a-z0-9_.-]{2,19}$/;
  for (const p of ['Abc', 'a.b-c_d', '123', 'X'.repeat(20)]) assert.match(checkPseudo(p).key, rule);
});

test('suggestPseudo : accents retirés, espaces en tiret bas, rien de valable → chaîne vide', () => {
  assert.equal(suggestPseudo('Zoé Dupont'), 'Zoe_Dupont');
  assert.equal(suggestPseudo('  Éric  '), 'Eric');
  assert.equal(suggestPseudo('François-Xavier de la Tour Eiffel'), 'Francois-Xavier_de_l'); // coupé à 20 caractères
  assert.equal(suggestPseudo('李雷'), '');
  assert.equal(suggestPseudo('ab'), '');
  assert.equal(suggestPseudo('Admin'), '');
  assert.equal(suggestPseudo(undefined), '');
});

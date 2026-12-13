import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN, HOUR, isActive, matchesTtl, ttl } from './policy.mjs';

const NOW = Date.parse('2026-12-13T12:00:00Z');
const at = (ms) => new Date(NOW + ms).toISOString();
const match = (status, kickoffOffset, extra = {}) => ({ id: 'x', status, date: at(kickoffOffset), score: null, ...extra });

test('un match en cours est actif, quelle que soit son heure', () => {
  assert.equal(isActive(match('LIVE', -5 * HOUR), NOW), true);
});

test('un match programmé est actif de 5 min avant le coup d\'envoi jusqu\'à 3 h après', () => {
  assert.equal(isActive(match('SCHEDULED', 6 * MIN), NOW), false);
  assert.equal(isActive(match('SCHEDULED', 4 * MIN), NOW), true);
  assert.equal(isActive(match('SCHEDULED', -2 * HOUR), NOW), true); // commencé, résultat pas encore publié
  assert.equal(isActive(match('SCHEDULED', -3 * HOUR - 1), NOW), false);
});

test('terminé, reporté ou annulé : jamais actif', () => {
  assert.equal(isActive(match('FINISHED', -10 * MIN), NOW), false);
  assert.equal(isActive(match('OFF', -10 * MIN), NOW), false);
});

test('pendant un match : on rafraîchit toutes les 2 minutes', () => {
  assert.equal(matchesTtl([match('LIVE', -30 * MIN), match('SCHEDULED', 2 * HOUR)], NOW), 2 * MIN);
});

test('aucun match avant longtemps : la réponse vit jusqu\'à 5 min avant le prochain coup d\'envoi', () => {
  assert.equal(matchesTtl([match('FINISHED', -1 * HOUR), match('SCHEDULED', 90 * MIN)], NOW), 85 * MIN);
});

test('prochain match très lointain : plafonné à 6 h', () => {
  assert.equal(matchesTtl([match('SCHEDULED', 3 * 864e5)], NOW), 6 * HOUR);
  assert.equal(matchesTtl([], NOW), 6 * HOUR);
});

test('coup d\'envoi imminent : jamais moins de 2 minutes', () => {
  assert.equal(matchesTtl([match('SCHEDULED', 6 * MIN + 1_000)], NOW), 2 * MIN);
});

test('un match reporté dont la date est passée ne déclenche pas de rafraîchissements en boucle', () => {
  assert.equal(matchesTtl([match('OFF', -1 * HOUR), match('SCHEDULED', -10 * HOUR)], NOW), 6 * HOUR);
});

test('durées de vie par ressource', () => {
  assert.equal(ttl.teams({ provider: 'football-data', data: [] }), 24 * HOUR);
  assert.equal(ttl.teams({ provider: 'x+derive', derived: true, data: [] }), HOUR);
  assert.equal(ttl.scorers({ provider: 'football-data' }), 3 * HOUR);
  assert.equal(ttl.live({ provider: 'football-data' }), 30_000);
});

test('API-Football (100 requêtes/jour) impose des durées plus longues', () => {
  assert.equal(ttl.live({ provider: 'api-football' }), 10 * MIN);
  assert.equal(ttl.scorers({ provider: 'api-football' }), 6 * HOUR);
  assert.equal(ttl.matches({ provider: 'api-football', data: [match('LIVE', -MIN)] }, NOW), 15 * MIN);
});

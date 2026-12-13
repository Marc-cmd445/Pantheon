import { useEffect, useState } from 'react';
import { firebaseReady } from '../services/firebase';
import { isPseudoFree } from '../auth';
import { PSEUDO_HELP, PSEUDO_MAX, checkPseudo } from '../username';

// Champ « pseudo » : validation du format à la frappe, puis « disponible / déjà pris » (0,45 s après la dernière frappe).
// C'est un confort : le refus définitif vient des règles Firestore au moment de la réservation.
// onState reçoit : idle | invalid | checking | free | taken | error
export default function PseudoField({ value, onChange, onState, disabled = false, autoFocus = false }) {
  const check = checkPseudo(value);
  const [seen, setSeen] = useState({ key: null, state: null }); // dernier résultat de disponibilité reçu

  useEffect(() => {
    if (!check.ok || !firebaseReady) return;
    let live = true;
    const t = setTimeout(async () => {
      let state;
      try { state = (await isPseudoFree(check.key)) ? 'free' : 'taken'; } catch { state = 'error'; }
      if (live) setSeen({ key: check.key, state });
    }, 450);
    return () => { live = false; clearTimeout(t); };
  }, [check.ok, check.key]);

  const state = !value.trim() ? 'idle' : !check.ok ? 'invalid' : !firebaseReady ? 'free' : seen.key === check.key ? seen.state : 'checking';
  useEffect(() => { onState?.(state); }, [state, onState]);

  const text = {
    idle: PSEUDO_HELP,
    invalid: check.error,
    checking: 'Vérification…',
    free: '✓ Pseudo disponible',
    taken: 'Ce pseudo est déjà pris. Essaie-en un autre.',
    error: 'Disponibilité impossible à vérifier pour le moment : on la contrôlera à la validation.',
  }[state];
  const tone = state === 'free' ? 'ok' : state === 'taken' || state === 'invalid' ? 'ko' : '';

  return (
    <>
      <input
        required
        maxLength={PSEUDO_MAX}
        placeholder="Pseudo"
        aria-label="Pseudo"
        aria-invalid={state === 'invalid' || state === 'taken'}
        aria-describedby="pseudo-hint"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        autoFocus={autoFocus}
        autoComplete="nickname"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      <p id="pseudo-hint" className={`hint ${tone}`} aria-live="polite">{text}</p>
    </>
  );
}

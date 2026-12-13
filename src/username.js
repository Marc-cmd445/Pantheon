// Règles des pseudos. Pur, sans dépendance : testé dans username.test.js.
//
// ⚠ Ces règles existent en DEUX endroits qui doivent rester identiques :
//   - ici (confort : message immédiat dans le formulaire) ;
//   - firestore.rules, fonction validPseudo() (la seule qui protège vraiment : le navigateur est modifiable).
// Format : 3 à 20 caractères ASCII, ^[A-Za-z0-9][A-Za-z0-9_.-]{2,19}$
// Clé d'unicité : le pseudo en minuscules (« Neo » et « neo » sont le même pseudo).
// ASCII seulement : ni accents ni lettres « jumelles » d'autres alphabets, qui permettraient d'usurper un pseudo existant.

export const PSEUDO_MIN = 3;
export const PSEUDO_MAX = 20;
export const PSEUDO_HELP = `${PSEUDO_MIN} à ${PSEUDO_MAX} caractères : lettres sans accent, chiffres, point, tiret, tiret bas.`;

const FORMAT = /^[A-Za-z0-9][A-Za-z0-9_.-]{2,19}$/;
const FORBIDDEN_CHARS = /[^A-Za-z0-9_.-]/;

// Noms qui laisseraient croire à un message officiel. Tout pseudo contenant « pantheon » est aussi refusé.
export const RESERVED = [
  'admin', 'administrator', 'administrateur', 'moderator', 'moderateur', 'support', 'staff', 'root', 'system',
  'officiel', 'official', 'contact', 'help', 'aide', 'null', 'undefined', 'anonymous', 'anonyme',
];

export const isReserved = (key) => RESERVED.includes(key) || key.includes('pantheon');

// → { ok, display, key, error }. `display` : ce qu'on affiche ; `key` : ce qu'on compare (minuscules).
export function checkPseudo(raw) {
  const display = String(raw ?? '').trim();
  const bad = (error) => ({ ok: false, display, key: '', error });
  if (!display) return bad('Choisis un pseudo.');
  if (FORBIDDEN_CHARS.test(display)) return bad("Lettres sans accent, chiffres, point, tiret et tiret bas seulement (pas d'espace).");
  if (display.length < PSEUDO_MIN) return bad(`Au moins ${PSEUDO_MIN} caractères.`);
  if (display.length > PSEUDO_MAX) return bad(`${PSEUDO_MAX} caractères au maximum.`);
  if (!FORMAT.test(display)) return bad('Commence par une lettre ou un chiffre.');
  const key = display.toLowerCase();
  if (isReserved(key)) return bad('Ce pseudo est réservé.');
  return { ok: true, display, key, error: '' };
}

// Propose un pseudo valide à partir d'un nom (ex. celui de Google) : « Zoé Dupont » → « Zoe_Dupont ». Chaîne vide si rien de valable.
export function suggestPseudo(name) {
  const base = String(name ?? '')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .trim().replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9_.-]/g, '')
    .replace(/^[_.-]+/, '')
    .slice(0, PSEUDO_MAX);
  const c = checkPseudo(base);
  return c.ok ? c.display : '';
}

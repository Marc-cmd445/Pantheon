const hueOf = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
const initials = (n) => n.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

// Avatar rond d'un joueur (initiales, couleur propre à chaque nom).
export function Avatar({ name, big }) {
  const h = hueOf(name);
  return (
    <span className={big ? 'av big' : 'av'} style={{ background: `linear-gradient(135deg, hsl(${h} 70% 55%), hsl(${(h + 40) % 360} 70% 38%))` }}>
      {initials(name)}
    </span>
  );
}

// Écusson de club généré à partir du nom.
export function Crest({ name, size = 36 }) {
  const h = hueOf(name);
  return (
    <svg className="crest" width={size} height={size * 1.12} viewBox="0 0 32 36" role="img" aria-label={name}>
      <path d="M16 1 2 6v12c0 9 6 14 14 17 8-3 14-8 14-17V6z" fill={`hsl(${h} 60% 38%)`} stroke={`hsl(${h} 80% 70%)`} strokeWidth="1.5" />
      <text x="16" y="23" textAnchor="middle" fontSize="12" fontWeight="800" fill="#fff" fontFamily="Bricolage Grotesque, sans-serif">{name.slice(0, 2).toUpperCase()}</text>
    </svg>
  );
}

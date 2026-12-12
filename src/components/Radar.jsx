// Radar SVG : chaque axe a une valeur entre 0 et 1.
export default function Radar({ axes, size = 260 }) {
  const c = size / 2, r = c - 40, n = axes.length;
  const pt = (i, v) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [c + Math.cos(a) * r * v, c + Math.sin(a) * r * v];
  };
  const poly = (vs) => vs.map((v, i) => pt(i, v).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="radar" role="img" aria-label="Profil du joueur">
      {[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={poly(axes.map(() => k))} className="radar-grid" />)}
      <polygon points={poly(axes.map((a) => Math.min(1, Math.max(0, a.value))))} className="radar-shape" data-radar />
      {axes.map((a, i) => {
        const [x, y] = pt(i, 1.2);
        return <text key={a.label} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="radar-label">{a.label}</text>;
      })}
    </svg>
  );
}

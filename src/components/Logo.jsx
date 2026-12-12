import { useId } from 'react';

// Logo Panthéon : un temple dont les colonnes sont des jauges de performance (statistiques, podium),
// et une étincelle dans le fronton (le joueur préféré). Les couleurs suivent --hue : la ligue affichée teinte le logo.
export default function Logo({ size = 30 }) {
  const g = useId().replace(/[^a-zA-Z0-9]/g, '');
  const fill = `url(#${g})`;
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'hsl(var(--hue) 95% 80%)' }} />
          <stop offset="1" style={{ stopColor: 'hsl(calc(var(--hue) + 55) 85% 60%)' }} />
        </linearGradient>
      </defs>
      <path d="M24 3 45 16H3z" fill={fill} />
      <rect x="6" y="19" width="36" height="3" rx="1.5" fill={fill} />
      <rect x="5" y="43" width="38" height="3" rx="1.5" fill={fill} />
      {[[9, 10], [21, 16], [33, 12]].map(([x, h]) => (
        <g key={x}>
          <rect x={x} y="25" width="6" height="16" rx="2" fill="none" stroke={fill} strokeWidth="1.6" />
          <rect x={x} y={41 - h} width="6" height={h} rx="2" fill={fill} />
        </g>
      ))}
      <path d="M24 7.5l1.3 2.7 2.7 1.3-2.7 1.3L24 15.5l-1.3-2.7L20 11.5l2.7-1.3z" style={{ fill: 'var(--bg)' }} />
    </svg>
  );
}

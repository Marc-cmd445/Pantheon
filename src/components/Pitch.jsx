// Terrain tracé en traits (pathLength=1 : les traits se dessinent par stroke-dashoffset, en CSS ou avec GSAP).
export default function Pitch() {
  return (
    <svg className="pitch" viewBox="0 0 1000 640" preserveAspectRatio="xMidYMid slice">
      <rect x="40" y="40" width="920" height="560" pathLength="1" />
      <line x1="500" y1="40" x2="500" y2="600" pathLength="1" />
      <circle cx="500" cy="320" r="90" pathLength="1" />
      <rect x="40" y="170" width="150" height="300" pathLength="1" />
      <rect x="810" y="170" width="150" height="300" pathLength="1" />
      <rect x="40" y="250" width="55" height="140" pathLength="1" />
      <rect x="905" y="250" width="55" height="140" pathLength="1" />
    </svg>
  );
}

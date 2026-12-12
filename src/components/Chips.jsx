export default function Chips({ options, value, onChange, label }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {Object.entries(options).map(([k, v]) => (
        <button key={k} className="chip" aria-pressed={value === k} onClick={() => onChange(k)}>{v}</button>
      ))}
    </div>
  );
}

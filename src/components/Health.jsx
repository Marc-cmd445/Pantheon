const fmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
const DAY = 864e5;

// État de santé du joueur : apte, ou blessé avec la nature de la blessure, la date de retour estimée et une jauge de guérison.
export default function Health({ injury }) {
  if (!injury) {
    return <div className="health ok"><i /><span><b>Apte</b><small>Aucune blessure : il est disponible pour le prochain match.</small></span></div>;
  }
  const a = new Date(injury.since).getTime();
  const b = new Date(injury.returnDate).getTime();
  const left = Math.max(0, Math.ceil((b - Date.now()) / DAY));
  const pct = Math.round(Math.min(100, Math.max(0, ((Date.now() - a) / (b - a)) * 100)));
  const duration = left >= 14 ? `${Math.round(left / 7)} semaines` : `${left} jour${left > 1 ? 's' : ''}`;
  return (
    <div className="health hurt">
      <i />
      <span>
        <b>Blessé : {injury.type}</b>
        <small>Depuis le {fmt.format(a)}. Retour estimé le {fmt.format(b)}, dans environ {duration}.</small>
      </span>
      <span className="heal" role="img" aria-label={`Guérison estimée à ${pct} %`}><em style={{ width: `${pct}%` }} /></span>
    </div>
  );
}

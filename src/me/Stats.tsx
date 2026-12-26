// Three large numbers on the page itself, split by thin lines, each its own way in. Home and the profile.
import './stats.css';

export function Stats({ label, stats }: { label: string; stats: [to: string, value: number, name: string][] }) {
  return (
    <ul className="stats" aria-label={label}>
      {stats.map(([to, value, name]) => (
        <li key={to}><a href={to}><span>{name}</span> <b className="num">{value.toLocaleString('en-US')}</b></a></li>
      ))}
    </ul>
  );
}

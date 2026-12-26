import './portrait.css';

/** The profile picture, or the first letter of the name until there is one. */
export function Portrait({ photo, name, className = '' }: { photo?: string; name: string; className?: string }) {
  return (
    <span className={`portrait ${className}`} aria-hidden>
      {photo ? <img src={photo} alt="" /> : [...name.trim()][0]?.toUpperCase()}
    </span>
  );
}

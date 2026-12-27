// "Keep a living note" on a project or a person: makes the page once, then opens it.
import { Button } from '../components';
import { useAppData } from '../core/data-context';
import { href, navigate } from '../core/router';
import type { PageKind } from './types';

export function KeepButton({ kind, title, about, names }: { kind: PageKind; title: string; about: string; names?: string[] }) {
  const { dispatch } = useAppData();
  const keep = async () => {
    const result = await dispatch({ type: 'living.create', kind, title, ref: about, names });
    if (result.ok) navigate(href('notes', 'living', result.id!));
  };
  return (
    <Button onClick={() => void keep()}>
      Keep a living note<span className="visually-hidden"> on {title}</span>
    </Button>
  );
}

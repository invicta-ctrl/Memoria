// The small map: a note and what it is joined to, drawn as Mind draws its graph, and still. A press opens that
// thing. The same links are the list above it, which is the way with a keyboard.
import { useEffect, useMemo, useRef } from 'react';
import { useAppData } from '../../core/data-context';
import { navigate } from '../../core/router';
import { useThemeName } from '../../core/theme';
import { recordHref } from '../mind/logic';
import { neighbourhood, subjectHref } from './logic';

export function NoteMap({ noteId }: { noteId: string }) {
  const { data } = useAppData();
  const host = useRef<HTMLDivElement>(null);
  const theme = useThemeName();
  const id = `note:${noteId}`;
  const mind = data!.mind;
  const near = useMemo(() => neighbourhood(mind, id), [mind, id]);
  const links = near.nodes.length - 1;

  useEffect(() => {
    if (!links) return;
    let live = true;
    let view: { dispose(): void } | undefined;
    // As in Mind, the host carries its view, so a browser test can ask where each node is.
    const box = host.current as HTMLDivElement & { graph?: unknown };
    // The drawing loads after the words, and a note without it still has its list.
    import('../mind/graph-view').then(({ createGraph }) => {
      if (!live) return;
      const made = createGraph(box, (pressed) => {
        const node = near.nodes.find((n) => n.id === pressed);
        if (node && node.id !== id) navigate(recordHref(node, mind) ?? subjectHref(node.id));
      });
      made.set({ ...near, lit: null, selected: id, still: true, onePan: false, fixed: true });
      box.graph = view = made;
    }, () => undefined);
    return () => {
      live = false;
      view?.dispose();
      delete box.graph;
    };
  }, [near, links, mind, id, theme]);

  if (!links) return null;
  return <div className="notes-map card" ref={host} role="img" aria-label={`Map of this note and ${links === 1 ? 'its link' : `its ${links} links`}, listed above`} />;
}

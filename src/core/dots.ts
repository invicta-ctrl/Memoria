// A view that draws records as dots offers itself here, so that search can fly to a result's dot and not leave the view.

/** null when the view has no dot with this id. Else what to do once nothing covers the view; it gives what to focus. */
export type Fly = (id: string) => (() => HTMLElement | null) | null;

let open: Fly | null = null;

export function offerDots(fly: Fly): () => void {
  open = fly;
  return () => {
    if (open === fly) open = null;
  };
}

export const flyToDot: Fly = (id) => open?.(id) ?? null;

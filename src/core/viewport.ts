let held: { box: HTMLInputElement; from: Element | null } | null = null;

/**
 * An iPhone opens its keyboard only for a focus that happens within the tap. A sheet's text box exists a moment later,
 * so the tap focuses an unseen box, and the keyboard is already up when the focus moves on to the real one.
 */
export function holdKeyboard(): void {
  if (held || !window.matchMedia('(pointer: coarse)').matches) return;
  const box = document.createElement('input');
  box.tabIndex = -1;
  box.setAttribute('aria-label', 'Note');
  box.className = 'keyboard-hold';
  held = { box, from: document.activeElement };
  box.addEventListener('blur', () => { held = null; box.remove(); }, { once: true });
  document.body.append(box);
  box.focus({ preventScroll: true });
}

/** What had the focus before a sheet opened, looking past the unseen box. */
export const openedFrom = (): Element | null => (held && document.activeElement === held.box ? held.from : document.activeElement);

/** Publishes the height the on-screen keyboard covers as --vv-keyboard-offset, and data-keyboard while it is open. */
export function watchKeyboard(): () => void {
  const viewport = window.visualViewport;
  if (!viewport) return () => undefined;
  const root = document.documentElement;
  const update = () => {
    // Pinch zoom also shrinks the visual viewport, so only an unzoomed difference counts.
    const covered = viewport.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
    root.style.setProperty('--vv-keyboard-offset', `${covered}px`);
    root.toggleAttribute('data-keyboard', covered > 120);
  };
  update();
  viewport.addEventListener('resize', update);
  viewport.addEventListener('scroll', update);
  return () => {
    viewport.removeEventListener('resize', update);
    viewport.removeEventListener('scroll', update);
  };
}

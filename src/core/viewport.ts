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

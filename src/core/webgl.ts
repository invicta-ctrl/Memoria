let supported: boolean | undefined;

/** Whether a 3D view can be drawn. Three needs WebGL 2; without it a region shows its 2D view. */
export function hasWebGL(): boolean {
  if (supported === undefined) {
    const context = document.createElement('canvas').getContext('webgl2');
    supported = context !== null;
    // Browsers allow only a few live contexts, so the probe gives its one back.
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return supported;
}

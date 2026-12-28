let found: { any: boolean; quick: boolean } | undefined;

function probe() {
  const context = document.createElement('canvas').getContext('webgl2');
  if (!context) return { any: false, quick: false };
  const names = context.getExtension('WEBGL_debug_renderer_info');
  const drawnBy = names ? String(context.getParameter(names.UNMASKED_RENDERER_WEBGL)) : '';
  // Browsers allow only a few live contexts, so the probe gives its one back.
  context.getExtension('WEBGL_lose_context')?.loseContext();
  return { any: true, quick: !/swiftshader|llvmpipe|software|basic render/i.test(drawnBy) };
}

/** Whether a 3D view can be drawn. Three needs WebGL 2; without it a region shows its 2D view. */
export const hasWebGL = (): boolean => (found ??= probe()).any;

/** Whether a graphics chip draws it. Without one 3D takes the processor from the rest of the page, so what only decorates stays a picture. */
export const hasQuickWebGL = (): boolean => (found ??= probe()).quick;

// Reading the code from the PC's screen with the camera. It waits for the owner's yes to a small decoder (docs/sync/
// link.md): until then there is none, its button does not show, and typing the code is the way. When it comes, the
// camera also has to be allowed in public/_headers.
export function scanner(): (() => Promise<string | null>) | null {
  return null;
}

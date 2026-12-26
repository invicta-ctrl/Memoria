// Whether this device is signed out. Small and apart from account.ts, because the first load needs it.

/** Set while this device is signed out, so the saved app does not open by itself. */
const SIGNED_OUT = 'memoria:signed-out';
export const mark = (out: boolean) => {
  try {
    if (out) localStorage.setItem(SIGNED_OUT, '1');
    else localStorage.removeItem(SIGNED_OUT);
  } catch {
    // Storage is blocked, and then nothing is saved on this device either.
  }
};
export const isSignedOut = (): boolean => {
  try {
    return localStorage.getItem(SIGNED_OUT) !== null;
  } catch {
    return false;
  }
};

/** Leaves for the sign-in page, which comes back to the same screen. */
export const goToSignIn = () => window.location.replace(`/signin${window.location.hash}`);

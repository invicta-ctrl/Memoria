// At the start: is this device still signed in, and is the owner's profile on it? Loaded after the first screen.
import { getAccount, getProfile } from './account';
import type { useAppData } from './data-context';
import { asPerson, sameProfile } from './profile';
import { navigate, parseHash } from './router';
import { goToSignIn } from './signed-out';
import type { AppData } from './types';

/** Offline, or without a server, the app simply stays open with what this device has. */
export async function checkOwner(data: AppData, dispatch: ReturnType<typeof useAppData>['dispatch'], read: ReturnType<typeof useAppData>['read']): Promise<void> {
  // A voice note still without words sends itself. It waits for nothing below, which needs a connection.
  if (data.notes.some((n) => n.source === 'voice' && !n.private && !n.blocks[0]?.text && !n.blocks.some((b) => b.kind === 'derived'))) void import('./words').then((w) => w.sendWords(dispatch, read), () => undefined);
  const account = await getAccount();
  if (!account.ok) return;
  if (!account.value.signedIn) return goToSignIn();
  const saved = await getProfile();
  if (!saved.ok) return;
  if (!saved.value.confirmed) return parseHash(window.location.hash).setup ? undefined : navigate('#/setup');
  // Checked on another device, or this one was reset: bring the profile here. Only the setup edits it, so the server's copy wins.
  const me = data.people.find((p) => p.is_self);
  if (me && saved.value.profile?.name && !sameProfile(me, saved.value.profile)) await dispatch({ type: 'person.save', person: asPerson(me, saved.value.profile) });
}

// What kind of device this is, for the sign-in, the sync and the "new device" email. Imports nothing that runs.
import type { DeviceKind } from './account-api';

/** An iPad says that it is a Mac, and only its touch points give it away. */
export function deviceKind({ userAgent, maxTouchPoints }: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator): DeviceKind {
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'tablet';
  if (/Android/.test(userAgent)) return /Mobile/.test(userAgent) ? 'phone' : 'tablet';
  return /iPhone|iPod|Mobi/.test(userAgent) ? 'phone' : 'pc';
}

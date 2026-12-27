// What kind of device this is, for the list of devices and for whether the PC comes first.
import type { DeviceInfo } from '../core/account-api';

/** An iPad says that it is a Mac, so touch tells them apart. A Windows computer is a PC, touch screen or not. */
export function deviceOf(agent: string, touchPoints: number, fingerOnly: boolean): DeviceInfo {
  if (/iPhone|iPod/.test(agent)) return { kind: 'phone', name: 'iPhone' };
  if (/iPad/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1)) return { kind: 'tablet', name: 'iPad' };
  if (/Android/.test(agent)) return /Mobi/.test(agent) ? { kind: 'phone', name: 'Android phone' } : { kind: 'tablet', name: 'Android tablet' };
  if (/Mobi/.test(agent)) return { kind: 'phone', name: 'Phone' };
  if (/Windows/.test(agent)) return { kind: 'pc', name: 'Windows PC' };
  if (/Macintosh/.test(agent)) return { kind: 'pc', name: 'Mac' };
  if (/CrOS/.test(agent)) return { kind: 'pc', name: 'Chromebook' };
  // An Android tablet can ask for desktop pages and call itself Linux.
  return fingerOnly ? { kind: 'tablet', name: 'Tablet' } : { kind: 'pc', name: /Linux/.test(agent) ? 'Linux PC' : 'Computer' };
}

export const thisDevice = (): DeviceInfo => deviceOf(navigator.userAgent, navigator.maxTouchPoints, window.matchMedia('(hover: none) and (pointer: coarse)').matches);

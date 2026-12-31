/** The link code in what a QR code or an address says: it ends in #link=CODE. Only the code is used, never the address. */
export const linkIn = (text: string): string => /#link=([A-Za-z0-9-]{8,20})$/.exec(text)?.[1] ?? '';

/** Whether this browser can offer its camera at all. The person is asked by the browser when the screen opens. */
export const canScan = (): boolean => typeof navigator.mediaDevices?.getUserMedia === 'function';

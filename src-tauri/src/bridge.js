// Runs in the desktop app before the page's own scripts. The web app is unchanged: its requests to /api go to Rust,
// which sends them to the one server with the token the page never sees (net.rs).
(() => {
  if (window.top !== window) return;
  const direct = window.fetch.bind(window);

  window.fetch = async (input, init) => {
    const request = new Request(input instanceof Request ? input : new URL(input, location.href), init);
    const url = new URL(request.url);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return direct(request);

    const signal = init?.signal ?? (input instanceof Request ? input.signal : null);
    // Listened for before anything is waited for, or an abort in between would be missed.
    signal?.throwIfAborted();
    const aborted = signal && new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    aborted?.catch(() => {});
    const headers = { 'x-method': request.method, 'x-path': url.pathname + url.search };
    for (const name of ['content-type', 'x-audio-seconds']) {
      const value = request.headers.get(name);
      if (value) headers[name] = value;
    }
    const body = new Uint8Array(await request.arrayBuffer());
    const sent = window.__TAURI_INTERNALS__.invoke('api_request', body, { headers }).catch((error) => {
      // As a browser says it when a request does not get through.
      throw new TypeError(String(error));
    });
    const answer = await (aborted ? Promise.race([sent, aborted]) : sent);
    const empty = request.method === 'HEAD' || [204, 205, 304].includes(answer.status);
    return new Response(empty ? null : answer.body, { status: answer.status, headers: answer.headers });
  };

  // There is no live connection here: one that never opens leaves sync on its 30-second look.
  const Socket = window.WebSocket;
  window.WebSocket = function (address, protocols) {
    const url = new URL(address, location.href);
    if (url.hostname === location.hostname && url.pathname.startsWith('/api/')) return { readyState: 3, send() {}, close() {} };
    return new Socket(address, protocols);
  };

  // The files are inside the app, so a service worker could only keep old ones after an update.
  delete window.Navigator.prototype.serviceWorker;
})();

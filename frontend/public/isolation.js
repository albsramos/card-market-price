// Part of the service worker. Adds the headers that let the models use several CPU threads, for hosts such as GitHub
// Pages that can't send them.
const respondWith = FetchEvent.prototype.respondWith;

FetchEvent.prototype.respondWith = function (response) {
  respondWith.call(this, Promise.resolve(response).then(withIsolation));
};

function withIsolation(response) {
  // Only our own files need them. Answers from other sites pass through untouched.
  if (new URL(response.url || self.location.href).origin !== self.location.origin || response.type === 'opaque') {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// Network-only navigation: never persist customer, account, payment or admin data.
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(fetch(req).catch(() => new Response(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nimra Properties | Offline</title><style>body{font:16px system-ui,sans-serif;background:#faf7ef;color:#123b34;display:grid;place-items:center;min-height:90vh;padding:24px}main{max-width:420px}a{display:inline-block;background:#123b34;color:white;padding:12px 20px;border-radius:8px;text-decoration:none}</style></head><body><main><h1>You’re offline</h1><p>Connect to the internet to view current properties, bookings and account details. No changes were submitted.</p><a href="/">Try again</a></main></body></html>',
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  )));
});

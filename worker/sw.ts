import { accessCookie, identify, verifyAccessToken } from "./auth";

// The service worker script (`/sw.js`), which the browser fetches to look for app updates.
//
// A device whose Access login has expired runs its cached copy of the app, and Access redirects its
// requests, so it never gets an update. A device stuck on an older build that cannot reach the login
// (its service worker answers every page, the login's own callback included) stays stuck.
//
// So `/sw.js` bypasses Access (docs/cloudflare-setup.md, A6) and the Worker decides: a logged-in
// device (a valid Access JWT, in the header or the login cookie) gets the real service worker; any
// other device gets RESET_SW, which removes the service worker and its caches and reloads the page,
// so the next visit goes through the login and loads the app afresh. Without the bypass, Access only
// lets logged-in devices through and nothing changes.

export const RESET_SW = `// Not logged in: forget the cached app, so the next visit goes through the login.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      await self.registration.unregister();
      for (const key of await caches.keys()) await caches.delete(key);
      for (const client of await self.clients.matchAll({ type: "window" })) {
        client.navigate(client.url).catch(() => {});
      }
    })(),
  );
});
`;

export async function serviceWorker(req: Request, env: Env): Promise<Response> {
  const email = (await identify(req, env)) ?? (await verifyAccessToken(accessCookie(req), env));
  if (email) return env.ASSETS.fetch(req);
  return new Response(RESET_SW, {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" },
  });
}

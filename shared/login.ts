// Logging in again when the Cloudflare Access session has expired. The app sends the browser to
// `/api/login?to=<where it was>`: the service worker never answers `/api/`, so the navigation reaches
// Access, which shows its login page; once logged in, the Worker sends the browser back to `to`.

export const LOGIN_PATH = "/api/login";

/** A path inside the app to return to; anything else (another site, `//host`, the API) is `/`. */
export function appPath(to: string | null | undefined): string {
  if (!to?.startsWith("/") || to.startsWith("//") || /[\\\s]/.test(to)) return "/";
  if (/^\/api(?:[/?#]|$)/.test(to)) return "/";
  return to;
}

/** The login URL that returns to `here` (a path with its query). */
export const loginUrl = (here: string) => `${LOGIN_PATH}?to=${encodeURIComponent(appPath(here))}`;

/** Least time between two automatic trips to the login, so a broken setup cannot loop. */
export const LOGIN_RETRY_MS = 60_000;

/** Whether to go to the login automatically, given when it last did (ms, or null). */
export const shouldAutoLogin = (last: number | null, now: number) =>
  last === null || now < last || now - last >= LOGIN_RETRY_MS;
